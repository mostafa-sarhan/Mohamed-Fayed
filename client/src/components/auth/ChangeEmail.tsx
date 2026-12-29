import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { signInSchema, type SignInValues } from "../../features/auth/auth.schemas";
import { isAlreadyConfirmed, isWrongPassword, postChangeEmail } from "../../features/auth/email.api";
import {
  useLocalisedResolver,
  useRevalidateOnLanguageChange,
} from "../../features/auth/use-localised-form";
import { useAuth } from "../../features/auth/useAuth";
import { useServerError } from "../../features/auth/use-server-error";
import { useI18n } from "../../i18n/useI18n";
import { ErrorBanner } from "./ErrorBanner";
import { PasswordField } from "./PasswordField";
import { SubmitButton } from "./SubmitButton";
import { TextField } from "./TextField";
import { oweSpamNotice } from "../../features/auth/spam-notice";

/**
 * Correcting an address that was typed wrong, while nobody has confirmed it.
 *
 * The password is asked for again although the person is signed in: whoever
 * controls the address controls the account. Once the server has moved it,
 * the session is read again, so every place that names the address follows.
 */
export function ChangeEmail({ email, onClose }: { email: string; onClose: () => void }) {
  const { t } = useI18n();
  const { refresh } = useAuth();
  const { capture, clear, banner, fieldError } = useServerError();
  const [refusal, setRefusal] = useState<"wrongPassword" | "alreadyConfirmed" | null>(null);
  const id = useId();
  const words = t.join.changeEmail;

  const {
    register,
    handleSubmit,
    trigger,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<SignInValues>({
    resolver: useLocalisedResolver<SignInValues>(signInSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: { email, password: "" },
  });
  useRevalidateOnLanguageChange(trigger, isSubmitted);

  const onSubmit = handleSubmit(async (values) => {
    clear();
    setRefusal(null);
    try {
      const corrected = values.email.trim();
      await postChangeEmail(corrected, values.password);
      // A second confirmation email, to a different address: a new notice,
      // not a repeat of the one the first address got.
      oweSpamNotice(corrected);
      await refresh();
      onClose();
    } catch (error) {
      if (isWrongPassword(error)) setRefusal("wrongPassword");
      else if (isAlreadyConfirmed(error)) {
        setRefusal("alreadyConfirmed");
        await refresh();
      } else capture(error);
    }
  });

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      onChange={() => {
        clear();
        setRefusal(null);
      }}
      noValidate
      aria-label={words.heading}
      className="grid w-full gap-3.5 text-start"
    >
      <ErrorBanner message={refusal === "alreadyConfirmed" ? words.alreadyConfirmed : banner} />
      <TextField
        id={`${id}-email`}
        label={words.email}
        type="email"
        autoComplete="email"
        error={errors.email?.message ?? fieldError("email")}
        {...register("email")}
      />
      <PasswordField
        id={`${id}-password`}
        label={words.password}
        autoComplete="current-password"
        error={
          errors.password?.message ??
          (refusal === "wrongPassword" ? words.wrongPassword : fieldError("password"))
        }
        {...register("password")}
      />
      <div className="grid grid-cols-[1fr_auto] items-center gap-2">
        <SubmitButton pending={isSubmitting} pendingLabel={words.saving}>
          {words.save}
        </SubmitButton>
        <button
          type="button"
          onClick={onClose}
          className="h-[52px] cursor-pointer border-0 bg-transparent px-4 text-[15px] font-semibold text-muted hover:text-ink"
        >
          {words.cancel}
        </button>
      </div>
    </form>
  );
}
