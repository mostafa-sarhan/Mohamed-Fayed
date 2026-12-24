import { useMemo } from "react";
import { PolicyPage } from "../features/policies/PolicyPage";
import { RefundCalculator } from "../features/policies/RefundCalculator";
import type { PolicyDoc } from "../features/policies/policy.types";
import { REFUND_DAYS, REFUND_WATCHED_PERCENT } from "../features/policies/refund-rule";
import { useI18n } from "../i18n/useI18n";

/** The refund policy, with the panel that works a case out beside it. */
export function RefundPage() {
  const { t } = useI18n();
  const words = t.policies.refund;

  const doc: PolicyDoc = useMemo(
    () => ({
      page: "refund",
      title: words.title,
      heading: words.heading(REFUND_DAYS),
      subtitle: words.subtitle,
      description: words.description(REFUND_DAYS, REFUND_WATCHED_PERCENT),
      aside: <RefundCalculator />,
      answers: words.answers.map((answer) => ({
        id: answer.id,
        question: answer.question,
        answer: answer.answer(REFUND_DAYS, REFUND_WATCHED_PERCENT),
      })),
    }),
    [words],
  );

  return <PolicyPage doc={doc} />;
}
