import { useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { AUTH_HEADING, AUTH_SUBHEADING } from "../../components/auth/auth-text";
import { ERROR_TEXT } from "../../components/auth/field-styles";
import { SubmitButton } from "../../components/auth/SubmitButton";
import { QrImage, SecretKeyChip } from "../../components/admin/AuthenticatorKey";
import { CodeInput } from "../../components/admin/CodeInput";
import { ExpiredQrNotice } from "../../components/admin/ExpiredQrNotice";
import { PillButton } from "../../components/admin/PillButton";
import { QrSheet } from "../../components/admin/QrSheet";
import { StepProgress } from "../../components/admin/StepProgress";
import { describeAdminError, isApiCode } from "../../features/admin/admin-errors";
import type { TotpEnrolment } from "../../features/admin/admin.api";
import { useI18n } from "../../i18n/useAdminI18n";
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
  rescan,
  confirm,
}: {
  enrolment: TotpEnrolment;
  heading: RefObject<HTMLHeadingElement>;
  /**
   * True when this QR code replaced one that expired.
   *
   * Without it the page looks identical: a new code appears where the old one
   * was, the owner carries on typing from the entry already in their app, and
   * every code is refused with nothing to explain it. The app is not wrong —
   * it is faithfully showing codes for a secret the server has thrown away.
   */
  rescan: boolean;
  onConfirmed: (recoveryCodes: string[]) => void;
  onExpired: () => void;
  /** The server has no pending secret for us; ask for a new one. */
  onRestart: () => void;
  confirm: (code: string) => Promise<string[]>;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.door.setup.authenticator;
  const numbers = new Intl.NumberFormat(locale);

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
    else setMessage(words.copyFailed);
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
      setMessage(describeAdminError(error, "code", t.admin.errors));
      codeField.current?.focus();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <StepProgress step={2} />

      <h1 ref={heading} tabIndex={-1} className={`${AUTH_HEADING} focus:outline-none`}>
        {words.title}
      </h1>

      {rescan ? (
        <div className="mt-5">
          <ExpiredQrNotice>{words.expiredQr}</ExpiredQrNotice>
        </div>
      ) : null}

      {/*
        The two layouts differ in more than width, which makes this page the
        one place the wording is not the same on both.

        Nobody can scan a QR code with the phone that is showing it. On a
        phone the `otpauth://` link is the whole answer — it hands the account
        straight to the app already installed — so it leads, and the QR goes
        into a sheet for whoever keeps their authenticator on a second device.
        On a desktop the QR is the answer and that link would open nothing.
      */}
      <p className={`${AUTH_SUBHEADING} nav:hidden`}>{words.subtitlePhone}</p>
      <p className={`${AUTH_SUBHEADING} hidden nav:block`}>{words.subtitleDesktop}</p>

      {/* -- connecting the app, on a phone ------------------------------- */}
      <div className="nav:hidden">
        <a
          href={enrolment.otpauthUrl}
          className="mt-8 flex h-[52px] w-full items-center justify-center rounded-full bg-accent text-[15px] font-semibold text-on-accent transition-colors duration-200 hover:bg-accent-2"
        >
          {words.openApp}
        </a>

        <div className="mt-2.5 flex gap-2.5">
          <PillButton onClick={() => void onCopy()}>
            {copied ? t.admin.common.copied : words.copyKey}
          </PillButton>
          <PillButton onClick={() => setSheetOpen(true)}>{words.showQr}</PillButton>
        </div>

        <hr className="mb-7 mt-8 border-0 border-t border-line" />
      </div>

      {/* -- connecting the app, on a desktop ----------------------------- */}
      <div className="mt-8 hidden flex-col gap-6 nav:flex">
        <DesktopStep number={numbers.format(1)} title={words.installTitle}>
          <p className="mt-1 text-[14px] leading-[1.5] text-muted">{words.installBody}</p>
        </DesktopStep>

        <DesktopStep number={numbers.format(2)} title={words.scanTitle}>
          <div className="mt-3.5">
            <QrImage src={enrolment.qrDataUrl} />
          </div>

          <p className="mt-3.5 text-[13px] text-muted">{words.cantScan}</p>

          <div className="mt-2">
            <SecretKeyChip secret={enrolment.secret} />
          </div>
        </DesktopStep>
      </div>

      {/* -- the code, once, for both ------------------------------------- */}
      <h2 className="mb-3 text-[15px] font-semibold text-ink nav:hidden">{words.enterPhone}</h2>

      <div className="mt-6 hidden items-center gap-3.5 nav:flex">
        <Marker>{numbers.format(3)}</Marker>
        <h2 className="text-[15px] font-semibold text-ink">{words.enterDesktop}</h2>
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
        {/* Lined up under the step's text, so it follows the writing
            direction the markers are laid out in. */}
        <div className="nav:ms-[38px] nav:mt-3.5">
          <CodeInput
            id="setup-code"
            ref={codeField}
            label={words.codeLabel}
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

        <SubmitButton
          pending={pending}
          pendingLabel={t.admin.door.login.checking}
          disabled={code.length < 6}
        >
          {words.submit}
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
