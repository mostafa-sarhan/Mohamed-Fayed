import { useEffect, useMemo, useRef } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import type { FieldValues, Resolver, UseFormTrigger } from "react-hook-form";
import type { ZodType } from "zod";
import { useI18n } from "../../i18n/useI18n";
import type { Dictionary } from "../../i18n/types";

/**
 * A resolver whose messages are in the language being read.
 *
 * `build` is called again whenever the language changes, so the schema always
 * complains in the right one.
 */
export function useLocalisedResolver<TValues extends FieldValues>(
  build: (messages: Dictionary["auth"]["validation"]) => ZodType,
): Resolver<TValues> {
  const { t } = useI18n();
  const messages = t.auth.validation;

  return useMemo(
    // The cast is the seam between two generic systems: zodResolver wants the
    // schema's own inferred shape, and this helper is handed one builder per
    // form. Each caller names its own TValues, which is what keeps the form
    // itself type-safe either side of this line.
    () => zodResolver(build(messages) as never) as unknown as Resolver<TValues>,
    // `build` is a module-level function in every caller, so it is stable;
    // listing it would be noise, and listing it wrongly would rebuild the
    // resolver on every render and throw away the form's state with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages],
  );
}

/**
 * Re-runs validation when the language changes, but only once a form has been
 * submitted.
 *
 * Without this, a message already on screen would keep the wording it was
 * born with: react-hook-form stores the string the resolver produced, not a
 * key, so swapping the resolver alone changes nothing until the next submit.
 * Someone who fills a form in, gets "Enter a valid email address.", then
 * presses the language button would be left with an English complaint under
 * an Arabic label.
 *
 * Nothing happens before the first submit, which is the rule the forms
 * already follow: nothing is wrong until you have tried to send it.
 */
export function useRevalidateOnLanguageChange<TValues extends FieldValues>(
  trigger: UseFormTrigger<TValues>,
  submitted: boolean,
): void {
  const { lang } = useI18n();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (submitted) void trigger();
    // Deliberately keyed on the language alone: this runs when the language
    // changes, not every time the form is re-validated.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
}
