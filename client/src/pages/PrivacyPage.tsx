import { useMemo } from "react";
import { PolicyPage } from "../features/policies/PolicyPage";
import { WhatWeKnow } from "../features/policies/WhatWeKnow";
import type { PolicyDoc } from "../features/policies/policy.types";
import { useI18n } from "../i18n/useI18n";

/** The privacy policy, with what we know and what we do not beside it. */
export function PrivacyPage() {
  const { t } = useI18n();
  const words = t.policies.privacy;

  const doc: PolicyDoc = useMemo(
    () => ({
      page: "privacy",
      title: words.title,
      heading: words.heading,
      subtitle: words.subtitle,
      description: words.description,
      aside: <WhatWeKnow />,
      answers: words.answers,
    }),
    [words],
  );

  return <PolicyPage doc={doc} />;
}
