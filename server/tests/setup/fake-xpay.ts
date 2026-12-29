/**
 * The fake XPay, which is the whole network in the tests.
 *
 * One object implementing `XpayClient`, so nothing in the application knows
 * it is talking to a test. It keeps the sessions it has made in a map, which
 * means a test can say "now XPay thinks this one is paid" and then let the
 * real code path read it back — rather than reaching into the database and
 * asserting on a state no provider ever produced.
 */

import {
  setXpayClient,
  XpayError,
  type SessionRequest,
  type XpayClient,
  type XpaySession,
} from "../../src/lib/payments/xpay/client.js";

export type FakeXpay = {
  /** Every session made, newest last. */
  readonly sessions: XpaySession[];
  /** Every request we sent, so a test can check what was asked for. */
  readonly requests: SessionRequest[];
  /** The idempotency keys seen, in order. */
  readonly idempotencyKeys: string[];
  /** Mark a session paid, as XPay would after a card went through. */
  pay(sessionId: string, options?: { amountTotal?: number; currency?: string }): void;
  /** Finished on XPay's page with a Fawry code, which is not paid yet. */
  takeFawryCode(sessionId: string): void;
  /** Mark a session expired. */
  expire(sessionId: string): void;
  session(sessionId: string): XpaySession;
  /** Make the next call fail, as an unreachable provider would. */
  failNext(message?: string): void;
  restore(): void;
};

export function useFakeXpay(): FakeXpay {
  const sessions = new Map<string, XpaySession>();
  const made: XpaySession[] = [];
  const requests: SessionRequest[] = [];
  const idempotencyKeys: string[] = [];
  let failures = 0;
  let counter = 0;

  /**
   * The next call fails, as an unreachable provider would.
   *
   * Returns a rejected promise rather than throwing, because that is what the
   * real client does and the difference matters: a `.catch()` on the returned
   * value never sees a synchronous throw. A fake that threw would let a
   * caller which only guards against rejection pass here and fall over in
   * production.
   */
  function failure(): Promise<never> | null {
    if (failures > 0) {
      failures -= 1;
      return Promise.reject(new XpayError("Could not reach XPay.", 502));
    }
    return null;
  }

  const client: XpayClient = {
    createSession(request) {
      const failed = failure();
      if (failed !== null) return failed;
      requests.push(request);
      idempotencyKeys.push(request.idempotencyKey);

      /*
       * The same key gives the same session back.
       *
       * XPay's production checklist says a retry with the same
       * `Idempotency-Key` returns the original session, so the fake does
       * too — otherwise a test of "pressing pay twice" would pass here and
       * fail against the real thing.
       */
      const already = made.find(
        (session) => requests[made.indexOf(session)]?.idempotencyKey === request.idempotencyKey,
      );
      if (already !== undefined) return Promise.resolve(already);

      counter += 1;
      const id = `cs_test_${String(counter).padStart(4, "0")}`;
      const session: XpaySession = {
        id,
        status: "open",
        paymentStatus: "unpaid",
        isExpired: false,
        amountTotal: request.amountCents,
        currency: request.currency,
        livemode: false,
        url: `https://checkout.xpay.app/c/${id}`,
        metadata: { paymentId: request.paymentId },
        paymentIntentId: null,
      };
      sessions.set(id, session);
      made.push(session);
      return Promise.resolve(session);
    },

    getSession(id) {
      const failed = failure();
      if (failed !== null) return failed;
      const session = sessions.get(id);
      if (session === undefined) {
        return Promise.reject(new XpayError("XPay refused the request (404).", 502));
      }
      return Promise.resolve(session);
    },

    expireSession(id) {
      const failed = failure();
      if (failed !== null) return failed;
      const session = sessions.get(id);
      if (session === undefined) {
        return Promise.reject(new XpayError("XPay refused the request (404).", 502));
      }
      sessions.set(id, { ...session, status: "expired", isExpired: true });
      return Promise.resolve();
    },
  };

  const previous = setXpayClient(client);

  return {
    get sessions() {
      return made.map((session) => sessions.get(session.id) ?? session);
    },
    requests,
    idempotencyKeys,
    pay(sessionId, options = {}) {
      const session = sessions.get(sessionId);
      if (session === undefined) throw new Error(`No fake session ${sessionId}`);
      sessions.set(sessionId, {
        ...session,
        status: "complete",
        paymentStatus: "paid",
        paymentIntentId: `pi_test_${sessionId.slice(-4)}`,
        ...(options.amountTotal === undefined ? {} : { amountTotal: options.amountTotal }),
        ...(options.currency === undefined ? {} : { currency: options.currency }),
      });
    },
    takeFawryCode(sessionId) {
      const session = sessions.get(sessionId);
      if (session === undefined) throw new Error(`No fake session ${sessionId}`);
      sessions.set(sessionId, { ...session, status: "complete", paymentStatus: "unpaid" });
    },
    expire(sessionId) {
      const session = sessions.get(sessionId);
      if (session === undefined) throw new Error(`No fake session ${sessionId}`);
      sessions.set(sessionId, { ...session, status: "expired", isExpired: true });
    },
    session(sessionId) {
      const session = sessions.get(sessionId);
      if (session === undefined) throw new Error(`No fake session ${sessionId}`);
      return session;
    },
    failNext(_message) {
      failures += 1;
    },
    restore() {
      setXpayClient(previous);
    },
  };
}
