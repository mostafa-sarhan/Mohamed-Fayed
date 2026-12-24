import { useMemo } from "react";
import { PolicyPage } from "../features/policies/PolicyPage";
import { TwoDevices } from "../features/policies/TwoDevices";
import type { PolicyDoc } from "../features/policies/policy.types";
import { useI18n } from "../i18n/useI18n";

/** The terms of use, with the two-devices drawing beside them. */
export function TermsPage() {
  const { t } = useI18n();
  const words = t.policies.terms;

  const doc: PolicyDoc = useMemo(
    () => ({
      page: "terms",
      title: words.title,
      heading: words.heading,
      subtitle: words.subtitle,
      description: words.description,
      aside: <TwoDevices />,
      answers: words.answers,
    }),
    [words],
  );

  return <PolicyPage doc={doc} />;
}
