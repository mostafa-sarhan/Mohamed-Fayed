import { useCallback, useEffect, useState } from "react";
import { useI18n } from "../../i18n/useAdminI18n";
import { describeAccountError } from "./account-errors";
import { getCoupons, patchCoupon, postCoupon, type Coupon, type NewCoupon } from "./pricing.api";

/**
 * The coupons, and the two things that can be done to them.
 *
 * The list is replaced from the server's answer after every change rather
 * than patched in place. A coupon's use count and the price it produces are
 * both computed on the server from live data, so guessing at them here is how
 * a table ends up disagreeing with the database it is showing.
 */
export function useCoupons() {
  const { t } = useI18n();
  const words = t.admin.errors;

  const [coupons, setCoupons] = useState<Coupon[] | null>(null);
  const [currentPriceCents, setCurrentPriceCents] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const answer = await getCoupons();

      /*
       * Trust the shape only as far as it has been checked.
       *
       * `answer` is typed, which says what the server promises, not what
       * arrived. A body without a `coupons` array — a proxy's error page, a
       * route that moved — would otherwise reach `coupons.length` in the
       * table and take the whole dashboard down with it, when the honest
       * outcome is an empty list and the message below.
       */
      setCoupons(Array.isArray(answer.coupons) ? answer.coupons : []);
      setCurrentPriceCents(
        typeof answer.currentPriceCents === "number" ? answer.currentPriceCents : null,
      );
      setProblem(null);
    } catch (error) {
      setProblem(describeAccountError(error, words).message ?? words.generic);
    }
  }, [words]);

  useEffect(() => {
    void load();
  }, [load]);

  const add = useCallback(
    async (coupon: NewCoupon) => {
      await postCoupon(coupon);
      await load();
    },
    [load],
  );

  const setActive = useCallback(
    async (id: string, isActive: boolean) => {
      setBusyId(id);
      try {
        const updated = await patchCoupon(id, isActive);
        setCoupons((rows) =>
          rows === null ? rows : rows.map((row) => (row.id === id ? updated : row)),
        );
        setProblem(null);
      } catch (error) {
        setProblem(describeAccountError(error, words).message ?? words.generic);
      } finally {
        setBusyId(null);
      }
    },
    [words],
  );

  return { coupons, currentPriceCents, problem, busyId, add, setActive, reload: load };
}
