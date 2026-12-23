import { useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { AUTH_HEADING, AUTH_SUBHEADING } from "../../components/auth/auth-text";
import { ERROR_TEXT } from "../../components/auth/field-styles";
import { SubmitButton } from "../../components/auth/SubmitButton";
import { CodeInput } from "../../components/admin/CodeInput";
import { PillButton } from "../../components/admin/PillButton";
import { QrSheet } from "../../components/admin/QrSheet";
import { keyGroups } from "../../components/admin/secret-key";
import { StepProgress } from "../../components/admin/StepProgress";
import { describeAdminError, isApiCode } from "../../features/admin/admin-errors";
import type { TotpEnrolment } from "../../features/admin/admin.api";
import { copyText } from "../../lib/clipboard";

const COPIED_FOR_MS = 2000;

/** The numbered dot beside each step, on desktop only. */
function Marker({ children }: { children: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid h-6 w-6 flex-none place-items-center rounded-full bg-chip text-[12px] font-semibold text-ink"
    >
      {children}
    </span>
  );
}

function DesktopStep({ number, title, children }: { number: string; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-3.5">
      <Marker>{number}</Marker>
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function SetupAuthenticatorStep({
  enrolment,
  heading,
  onConfirmed,
  onExpired,
  onRestart,
  confirm,
}: {
  enrolment: TotpEnrolment;
  heading: RefObject<HTMLHeadingElement>;
  onConfirmed: (recoveryCodes: string[]) => void;
  onExpired: () => void;
  /** The server has no pending secret for us; ask for a new one. */
  onRestart: () => void;
  confirm: (code: string) => Promise<string[]>;
}) {
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const codeField = useRef<HTMLInputElement>(null);

  async function onCopy(): Promise<void> {
    // The key as the server sent it, not the spaced version on screen: some
    // authenticator apps refuse a key with spaces in it.
    const ok = await copyText(enrolment.secret);
    setCopied(ok);

    if (ok) setTimeout(() => setCopied(false), COPIED_FOR_MS);
    else setMessage("Couldn’t copy. Select the key and copy it by hand.");
  }

  async function submit(value: string): Promise<void> {
    if (pending || value.length < 6) return;

    setPending(true);
    setMessage(null);

    try {
      onConfirmed(await confirm(value));
    } catch (error) {
      if (error instanceof Error && error.name === "SetupLinkInvalid") {
        onExpired();
        return;
      }

      // The pending secret is gone — a second tab started this step again, or
      // the account was reset underneath us. Asking for a new one is the only
      // thing that helps, and it beats a page that looks broken.
      if (isApiCode(error, "NO_PENDING_TOTP")) {
        onRestart();
        return;
      }

      setCode("");
      setMessage(describeAdminError(error, "code"));
      codeField.current?.focus();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <StepProgress step={2} />

      <h1 ref={heading} tabIndex={-1} className={`${AUTH_HEADING} focus:outline-none`}>
        Connect your authenticator app
      </h1>

      {/*
        The two layouts differ in more than width, which makes this page the
        one place the wording is not the same on both.

        Nobody can scan a QR code with the phone that is showing it. On a
        phone the `otpauth://` link is the whole answer — it hands the account
        straight to the app already installed — so it leads, and the QR goes
        into a sheet for whoever keeps their authenticator on a second device.
        On a desktop the QR is the answer and that link would open nothing.
      */}
      <p className={`${AUTH_SUBHEADING} nav:hidden`}>
        Add this account to Google Authenticator or Microsoft Authenticator.
      </p>
      <p className={`${AUTH_SUBHEADING} hidden nav:block`}>
        You&rsquo;ll type a 6-digit code from this app every time you sign in.
      </p>

      {/* -- connecting the app, on a phone ------------------------------- */}
      <div className="nav:hidden">
        <a
          href={enrolment.otpauthUrl}
          className="mt-8 flex h-[52px] w-full items-center justify-center rounded-full bg-accent text-[15px] font-semibold text-on-accent transition-colors duration-200 hover:bg-accent-2"
        >
          Open authenticator app
        </a>

        <div className="mt-2.5 flex gap-2.5">
          <PillButton onClick={() => void onCopy()}>{copied ? "Copied" : "Copy key"}</PillButton>
          <PillButton onClick={() => setSheetOpen(true)}>Show QR code</PillButton>
        </div>

        <hr className="mb-7 mt-8 border-0 border-t border-line" />
      </div>

      {/* -- connecting the app, on a desktop ----------------------------- */}
      <div className="mt-8 hidden flex-col gap-6 nav:flex">
        <DesktopStep number="1" title="Install an authenticator app">
          <p className="mt-1 text-[14px] leading-[1.5] text-muted">
            Google Authenticator or Microsoft Authenticator, free on iPhone and Android.
          </p>
        </DesktopStep>

        <DesktopStep number="2" title="Scan this code with the app">
          <img
            src={enrolment.qrDataUrl}
            alt="QR code for your authenticator app"
            width={180}
            height={180}
            // A white mat whatever the theme: a QR code is read by contrast,
            // and an inverted one is a picture of a QR code that no camera
            // will accept.
            className="mt-3.5 rounded-[14px] border border-line bg-white p-2.5"
          />

          <p className="mt-3.5 text-[13px] text-muted">
            Can&rsquo;t scan? Enter this key in the app instead:
          </p>

          <div className="mt-2 flex items-center gap-2 rounded-[12px] bg-chip py-2 pl-4 pr-2">
            {/* Four groups to a row. A real key is thirty-two characters and
                has to wrap; left to itself it breaks wherever the width runs
                out and strands a group or two on the second line. */}
            <code className="grid flex-1 grid-cols-[repeat(4,max-content)] gap-x-2.5 gap-y-0.5 font-mono text-[13px] tracking-[0.06em] text-ink">
              {keyGroups(enrolment.secret).map((group, index) => (
                <span key={`${group}-${String(index)}`}>{group}</span>
              ))}
            </code>
            <button
              type="button"
              onClick={() => void onCopy()}
              className="h-8 flex-none cursor-pointer rounded-[8px] border-0 bg-transparent px-2.5 text-[13px] font-semibold text-muted transition-colors duration-200 hover:bg-line hover:text-ink"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </DesktopStep>
      </div>

      {/* -- the code, once, for both ------------------------------------- */}
      <h2 className="mb-3 text-[15px] font-semibold text-ink nav:hidden">
        Then enter the code it shows
      </h2>

      <div className="mt-6 hidden items-center gap-3.5 nav:flex">
        <Marker>3</Marker>
        <h2 className="text-[15px] font-semibold text-ink">Enter the 6-digit code it shows</h2>
      </div>

      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void submit(code);
        }}
        noValidate
      >
        {/* Lined up under the step's text on desktop: the marker is 24px and
            the gap beside it 14px. The button stays full width. */}
        <div className="nav:ml-[38px] nav:mt-3.5">
          <CodeInput
            id="setup-code"
            ref={codeField}
            label="6-digit code from the app"
            value={code}
            onChange={setCode}
            onComplete={(value) => void submit(value)}
            invalid={message !== null}
            describedBy="setup-code-message"
          />
        </div>

        {/* The height is held either way, so a refused code does not shove
            the button up the page under the thumb reaching for it. */}
        <p id="setup-code-message" role="alert" className={`${ERROR_TEXT} mb-4 min-h-5`}>
          {message}
        </p>

        <SubmitButton pending={pending} pendingLabel="Checking…" disabled={code.length < 6}>
          Verify and continue
        </SubmitButton>
      </form>

      {sheetOpen ? (
        <QrSheet
          qrDataUrl={enrolment.qrDataUrl}
          secret={enrolment.secret}
          onClose={() => setSheetOpen(false)}
        />
      ) : null}
    </>
  );
}
