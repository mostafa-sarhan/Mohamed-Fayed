import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useI18n } from "../../i18n/useAdminI18n";
import { describeAccountError } from "./account-errors";
import {
  getPayments,
  PAYMENT_TABS,
  type PaymentList,
  type PaymentQuery,
  type PaymentTab,
} from "./overview.api";

/** How long to wait after the last keystroke before asking the server. */
const TYPING_PAUSE = 300;

function readTab(raw: string | null): PaymentTab {
  return PAYMENT_TABS.includes(raw as PaymentTab) ? (raw as PaymentTab) : "all";
}

function readPage(raw: string | null): number {
  const page = Number.parseInt(raw ?? "1", 10);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/**
 * The payments list, driven by the address bar.
 *
 * The same bargain the students list makes, for the same reasons: the query
 * lives in the URL and nowhere else, so reload, Back, Forward and a pasted
 * link all work without a line of code about any of them. Typing waits a
 * third of a second before it becomes a request, and every request carries a
 * sequence number so a slow answer for "sa" cannot replace a fast one for
 * "sara".
 */
export function usePaymentList() {
  const { t } = useI18n();
  const words = t.admin.errors;

  const [params, setParams] = useSearchParams();

  const tab = readTab(params.get("tab"));
  const page = readPage(params.get("page"));
  const q = params.get("q") ?? "";

  const [typed, setTyped] = useState(q);

  const lastQ = useRef(q);
  useEffect(() => {
    if (lastQ.current !== q) {
      lastQ.current = q;
      setTyped(q);
    }
  }, [q]);

  const [result, setResult] = useState<PaymentList | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);

  const latest = useRef(0);
  const inFlight = useRef<AbortController | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(
    async (query: PaymentQuery): Promise<void> => {
      const ticket = (latest.current += 1);

      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;

      setLoading(true);

      try {
        const answer = await getPayments(query, controller.signal);
        if (ticket !== latest.current) return;
        setResult(answer);
        setProblem(null);
      } catch (thrown) {
        // An abort is this hook's own doing, not a failure to report.
        if (controller.signal.aborted || ticket !== latest.current) return;
        setProblem(describeAccountError(thrown, words).message ?? words.generic);
      } finally {
        if (ticket === latest.current) setLoading(false);
      }
    },
    [words],
  );

  useEffect(() => {
    void load({ tab, q, page });
  }, [load, tab, q, page, reloadKey]);

  useEffect(() => () => inFlight.current?.abort(), []);

  const put = useCallback(
    (next: Partial<PaymentQuery>, options: { replace?: boolean } = {}) => {
      const merged: PaymentQuery = { tab, q, page, ...next };
      const updated = new URLSearchParams();
      if (merged.tab !== "all") updated.set("tab", merged.tab);
      if (merged.q !== "") updated.set("q", merged.q);
      if (merged.page !== 1) updated.set("page", String(merged.page));

      lastQ.current = merged.q;
      setParams(updated, { replace: options.replace ?? false });
    },
    [tab, q, page, setParams],
  );

  useEffect(() => {
    if (typed === q) return;

    const timer = setTimeout(() => {
      put({ q: typed, page: 1 }, { replace: true });
    }, TYPING_PAUSE);

    return () => {
      clearTimeout(timer);
    };
  }, [typed, q, put]);

  return {
    tab,
    page,
    q,
    typed,
    setTyped,
    result,
    loading,
    problem,
    setTab: (next: PaymentTab) => {
      put({ tab: next, page: 1 });
    },
    setPage: (next: number) => {
      put({ page: next });
    },
    retry: () => {
      setReloadKey((key) => key + 1);
    },
  };
}
