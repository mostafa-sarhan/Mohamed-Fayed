/**
 * The only code that talks to XPay over the network.
 *
 * One small object with three methods, swappable with `setXpayClient`, which
 * is what lets the whole payment flow be tested without a network: the fake
 * in the tests implements this interface and nothing else has to know. It is
 * also the one file to read when XPay changes something.
 *
 * **Written against XPay's own documentation**, read on 2026-12-24, not
 * against any description of it. Where the two disagreed, the docs won; the
 * differences are listed in the report. The ones that shaped this file:
 *
 * - The envelope of a webhook event is snake_case (`api_version`, `livemode`)
 *   while the objects inside it are camelCase (`paymentStatus`, `amountTotal`).
 *   That is not a mistake here; it is what the docs show.
 * - `status: "complete"` does **not** mean paid. Only `paymentStatus: "paid"`
 *   does, and the third possible value is `no_payment_required`.
 * - Expiry is read from `isExpired`, which the docs say explicitly must not be
 *   re-derived by comparing `expiresAt` with the local clock.
 * - Amounts are "minor units" in the docs' words. For EGP that is piastres,
 *   which is what we store, so no conversion happens anywhere.
 */

import { env } from "../../../config/env.js";

/** Where XPay's API lives. Test and live are told apart by the key, not here. */
const API_BASE = "https://api.xpay.app";

/** What we ask XPay to put on the page and charge. */
export type SessionRequest = {
  /** Piastres. Decided by the server from its own price, never by a browser. */
  amountCents: number;
  currency: string;
  /** The line the student reads on XPay's page. */
  productName: string;
  /** Where XPay sends them afterwards. Carries `{CHECKOUT_SESSION_ID}`. */
  returnUrl: string;
  /** Where XPay sends them if they give up. */
  cancelUrl: string;
  /** Put in the email box on XPay's page, where the student can change it. */
  email: string;
  /** Our payment id, handed back to us on the webhook. */
  paymentId: string;
  /** Retrying the same attempt must not create a second session. */
  idempotencyKey: string;
  /** Which language XPay's own page is in. */
  locale: "ar" | "en";
};

/**
 * A checkout session, cut down to the fields a decision is made on.
 *
 * Deliberately not the whole object: the docs list some sixty fields, and
 * carrying them all would mean every one of them looks like something this
 * application might depend on. These are the ones it does.
 */
export type XpaySession = {
  id: string;
  /** "open" | "complete" | "expired". Never on its own a reason to fulfil. */
  status: string;
  /** "paid" | "unpaid" | "no_payment_required". `paid` is the only one. */
  paymentStatus: string;
  /** XPay's own word on whether the session has run out. Not re-derived. */
  isExpired: boolean;
  amountTotal: number | null;
  currency: string | null;
  /** True for a session made with a live key. Checked against ours. */
  livemode: boolean;
  /** Where to send the student. */
  url: string | null;
  /** What we attached: `{ paymentId }`. */
  metadata: Record<string, unknown> | null;
  /** The charge, once there is one, for the dispute trail. */
  paymentIntentId: string | null;
};

export type XpayClient = {
  createSession(request: SessionRequest): Promise<XpaySession>;
  /** Reads a session back, for the return page and the sweep. */
  getSession(id: string): Promise<XpaySession>;
  /** Ends a session early, so an abandoned attempt cannot be paid later. */
  expireSession(id: string): Promise<void>;
};

/**
 * What XPay said went wrong, cut down to what is safe to write down.
 *
 * Three fields and no more. `code` and `param` name the rule that was broken
 * and the field that broke it — "amount_too_small", "unitAmount" — which is
 * the difference between a student reporting "it did not go through" and the
 * owner knowing why. `requestId` is what XPay's own support asks for.
 *
 * Everything else is deliberately dropped. An error body from a payment
 * provider echoes the request back, headers included, and those headers carry
 * the secret key; the human-readable message can quote the cardholder's
 * details. None of that may reach a log, so none of it is kept here — there
 * is no field on this type to put it in.
 */
export type XpayFault = {
  code: string | null;
  param: string | null;
  requestId: string | null;
};

/** Reads the three safe fields out of a refusal body, and nothing else. */
function readFault(body: unknown, requestIdHeader: string | null): XpayFault {
  const str = (value: unknown): string | null =>
    typeof value === "string" && value !== "" ? value : null;

  const raw = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const error = typeof raw["error"] === "object" && raw["error"] !== null
    ? (raw["error"] as Record<string, unknown>)
    : {};

  return {
    code: str(error["code"]),
    param: str(error["param"]),
    // The envelope's own field when there is one, else the header XPay sets
    // on every answer.
    requestId: str(raw["request_id"]) ?? requestIdHeader,
  };
}

export class XpayError extends Error {
  readonly status: number;
  /** Null unless XPay refused with a body that named a reason. */
  readonly fault: XpayFault | null;
  constructor(message: string, status: number, fault: XpayFault | null = null) {
    super(message);
    this.name = "XpayError";
    this.status = status;
    this.fault = fault;
  }
}

/** The three fields as one short line, for a log. Never anything else. */
export function faultLine(fault: XpayFault | null): string {
  if (fault === null) return "no reason given";
  return [
    `code=${fault.code ?? "-"}`,
    `param=${fault.param ?? "-"}`,
    `request_id=${fault.requestId ?? "-"}`,
  ].join(" ");
}

function secretKey(): string {
  const key = env.XPAY_SECRET_KEY;
  if (key === undefined) {
    // Reaching here is a programming error, not a configuration one: every
    // route that could get here is already behind `isCardProviderReady`.
    throw new XpayError("Card payment is not configured on this server.", 500);
  }
  return key;
}

/**
 * Reads a session out of whatever XPay answered.
 *
 * Defensive on purpose. This is the one place a provider's JSON becomes our
 * types, and a field that is missing or a different shape than the docs
 * promise must produce a refusal here rather than `undefined` travelling
 * into a decision about whether somebody has paid.
 */
function readSession(body: unknown): XpaySession {
  if (typeof body !== "object" || body === null) {
    throw new XpayError("XPay did not answer with a checkout session.", 502);
  }
  const raw = body as Record<string, unknown>;
  const id = raw["id"];
  const status = raw["status"];
  const paymentStatus = raw["paymentStatus"];

  if (typeof id !== "string" || typeof status !== "string" || typeof paymentStatus !== "string") {
    throw new XpayError("XPay's checkout session is missing its status.", 502);
  }

  const metadata = raw["metadata"];

  return {
    id,
    status,
    paymentStatus,
    isExpired: raw["isExpired"] === true,
    amountTotal: typeof raw["amountTotal"] === "number" ? raw["amountTotal"] : null,
    currency: typeof raw["currency"] === "string" ? raw["currency"] : null,
    livemode: raw["livemode"] === true,
    url: typeof raw["url"] === "string" ? raw["url"] : null,
    // An array is a documented shape for an empty metadata object, and is not
    // a record. Treated as nothing rather than coerced into one.
    metadata:
      typeof metadata === "object" && metadata !== null && !Array.isArray(metadata)
        ? (metadata as Record<string, unknown>)
        : null,
    paymentIntentId:
      typeof raw["paymentIntentId"] === "string" ? raw["paymentIntentId"] : null,
  };
}

async function call(
  path: string,
  init: { method: string; body?: unknown; idempotencyKey?: string },
): Promise<unknown> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey()}`,
    Accept: "application/json",
  };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.idempotencyKey !== undefined) headers["Idempotency-Key"] = init.idempotencyKey;

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: init.method,
      headers,
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      // A student is waiting on this request with a spinner in front of them.
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    // The reason is deliberately not included: a fetch failure can carry the
    // request's own headers in its message, and those headers hold the key.
    throw new XpayError("Could not reach XPay.", 502);
  }

  if (!response.ok) {
    /*
     * The status, and the three fields that say why. Nothing else.
     *
     * The body is read and immediately thrown away but for `error.code`,
     * `error.param` and the request id — see `readFault`, which is the only
     * thing that ever touches it. The message itself stays free of all of
     * it, because this message ends up in a log and the body it came from
     * can echo the request's own headers, key included.
     *
     * A body that is not JSON, or an answer with none at all, is not an
     * error on top of an error: the status alone is still the refusal.
     */
    const fault = readFault(
      await response.json().catch(() => null),
      response.headers.get("request-id"),
    );
    throw new XpayError(`XPay refused the request (${response.status}).`, 502, fault);
  }

  return response.json().catch(() => {
    throw new XpayError("XPay's answer was not JSON.", 502);
  });
}

/** The real client. */
export const liveXpayClient: XpayClient = {
  async createSession(request) {
    const body = await call("/checkout/sessions", {
      method: "POST",
      idempotencyKey: request.idempotencyKey,
      body: {
        afterCompletion: {
          type: "redirect",
          redirect: { url: request.returnUrl },
        },
        cancelUrl: request.cancelUrl,
        customerDetails: { email: request.email },
        locale: request.locale,
        lineItems: [
          {
            quantity: 1,
            priceData: {
              currency: request.currency,
              // Minor units, which for EGP is piastres — the unit we store.
              unitAmount: request.amountCents,
              productData: { name: request.productName },
            },
          },
        ],
        metadata: { paymentId: request.paymentId },
      },
    });
    return readSession(body);
  },

  async getSession(id) {
    return readSession(await call(`/checkout/sessions/${encodeURIComponent(id)}`, { method: "GET" }));
  },

  async expireSession(id) {
    await call(`/checkout/sessions/${encodeURIComponent(id)}/expire`, { method: "POST" });
  },
};

let client: XpayClient = liveXpayClient;

/** The client in use. Everything that talks to XPay goes through this. */
export function xpay(): XpayClient {
  return client;
}

/** Puts a fake in its place, for the tests. Returns the one it replaced. */
export function setXpayClient(next: XpayClient): XpayClient {
  const previous = client;
  client = next;
  return previous;
}
