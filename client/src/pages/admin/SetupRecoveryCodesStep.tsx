import { useEffect, useState, type RefObject } from "react";
import { AUTH_HEADING, AUTH_SUBHEADING } from "../../components/auth/auth-text";
import { ERROR_TEXT } from "../../components/auth/field-styles";
import { SubmitButton } from "../../components/auth/SubmitButton";
import { PillButton } from "../../components/admin/PillButton";
import { StepProgress } from "../../components/admin/StepProgress";
import { BRAND_NAME } from "../../components/layout/nav-links";
import { copyText, downloadText } from "../../lib/clipboard";

const FILENAME = "mohamed-fayed-recovery-codes.txt";
const COPIED_FOR_MS = 2000;

const LEAVE_WARNING =
  "Your recovery codes are on this page and will not be shown again. Save them first.";

/** What goes in the file: the codes, and enough around them to be found later. */
function fileContents(codes: string[]): string {
  return [
    `${BRAND_NAME} — dashboard recovery codes`,
    "",
    "Each code signs you in once if you lose your phone.",
    "Keep this file somewhere other than your phone.",
    "",
    ...codes.map((code) => code.toUpperCase()),
    "",
  ].join("\n");
}

/**
 * The last step of setup, and the only screen on the site that shows
 * something nobody can ever see again.
 *
 * The codes exist in this component's props and nowhere else: not in
 * `sessionStorage`, not in the URL, not on the server in any readable form.
 * That is the right place for them and it has a consequence worth being
 * deliberate about — a reload here loses them. Hence the tick box, which
 * cannot be skipped, and the browser's own "leave site?" prompt behind it.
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
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Until they say they have the codes, closing the tab is a mistake the
  // browser can still talk them out of.
  useEffect(() => {
    if (saved) return;

    function warn(event: BeforeUnloadEvent): void {
      event.preventDefault();
      // Browsers show their own wording and ignore this, but a non-empty
      // value is still what some of them check for.
      event.returnValue = LEAVE_WARNING;
    }

    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved]);

  async function onCopyAll(): Promise<void> {
    const ok = await copyText(codes.map((code) => code.toUpperCase()).join("\n"));
    setCopied(ok);

    if (ok) {
      setProblem(null);
      setTimeout(() => setCopied(false), COPIED_FOR_MS);
    } else {
      setProblem("Couldn’t copy. Download the file instead, or write the codes down.");
    }
  }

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

      <ul className="mt-6 grid list-none grid-cols-2 gap-x-6 gap-y-2.5 rounded-[16px] border border-line bg-surface px-6 py-5 font-mono text-[15px] font-medium tracking-[0.08em] text-ink">
        {codes.map((code) => (
          <li key={code}>{code.toUpperCase()}</li>
        ))}
      </ul>

      <div className="mt-3 flex gap-2.5">
        <PillButton onClick={() => void onCopyAll()} icon={<CopyIcon />}>
          {copied ? "Copied" : "Copy all"}
        </PillButton>
        <PillButton
          onClick={() => downloadText(FILENAME, fileContents(codes))}
          icon={<DownloadIcon />}
        >
          Download .txt
        </PillButton>
      </div>

      {problem ? (
        <p role="alert" className={ERROR_TEXT}>
          {problem}
        </p>
      ) : null}

      {/* A real checkbox, visually replaced. A div with role="checkbox" would
          need its own keyboard handling and would still not be in the form. */}
      <label className="mt-[22px] flex cursor-pointer items-start gap-3 text-[14px] leading-[1.45] text-ink">
        <input
          type="checkbox"
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="grid h-[22px] w-[22px] flex-none place-items-center rounded-[7px] border-[1.5px] border-field bg-surface text-bg transition-[background-color,border-color] duration-200 peer-checked:border-ink peer-checked:bg-ink peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-[3px] peer-focus-visible:outline-ink"
        >
          <svg width="10" height="10" viewBox="0 0 12 12" className={saved ? "" : "invisible"}>
            <path
              d="m2.5 6.2 2.3 2.3 4.7-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        I&rsquo;ve saved these codes somewhere safe. I understand they won&rsquo;t be shown again.
      </label>

      <div className="mt-6">
        <SubmitButton type="button" pending={false} pendingLabel="" disabled={!saved} onClick={onFinish}>
          Finish setup
        </SubmitButton>
      </div>
    </>
  );
}

function CopyIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true" className="flex-none">
      <rect x="6.5" y="6.5" width="10" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M13.5 4V3.5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 3.5V11A1.5 1.5 0 0 0 5 12.5h.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true" className="flex-none">
      <path
        d="M10 3v10m-4-4 4 4 4-4M4 16.5h12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
