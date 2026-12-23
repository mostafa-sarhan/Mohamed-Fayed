import { useState, type RefObject } from "react";
import { AUTH_HEADING, AUTH_SUBHEADING } from "../../components/auth/auth-text";
import { SubmitButton } from "../../components/auth/SubmitButton";
import { RecoveryCodes } from "../../components/admin/RecoveryCodes";
import { StepProgress } from "../../components/admin/StepProgress";

/**
 * The last step of setup.
 *
 * Everything about showing and saving the codes lives in `RecoveryCodes`,
 * which the Account page's "Make new codes" dialog uses as well. What is left
 * here is the shape of a setup step: the progress bar, the heading focus
 * moves to, and the button that ends the flow.
 */
export function SetupRecoveryCodesStep({
  codes,
  heading,
  onFinish,
}: {
  codes: string[];
  heading: RefObject<HTMLHeadingElement>;
  onFinish: () => void;
}) {
  const [saved, setSaved] = useState(false);

  return (
    <>
      <StepProgress step={3} />

      <h1 ref={heading} tabIndex={-1} className={`${AUTH_HEADING} focus:outline-none`}>
        Save your recovery codes
      </h1>
      <p className={AUTH_SUBHEADING}>
        If you lose your phone, each code signs you in once. We&rsquo;ll only show them now
        &mdash; keep them somewhere safe, away from your phone.
      </p>

      <RecoveryCodes codes={codes} saved={saved} onSavedChange={setSaved} />

      <div className="mt-6">
        <SubmitButton
          type="button"
          pending={false}
          pendingLabel=""
          disabled={!saved}
          onClick={onFinish}
        >
          Finish setup
        </SubmitButton>
      </div>
    </>
  );
}
