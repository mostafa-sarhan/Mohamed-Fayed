import { useEffect, useState } from "react";
import { ERROR_TEXT } from "../auth/field-styles";
import { BRAND_NAME } from "../layout/nav-links";
import { copyText, downloadText } from "../../lib/clipboard";
import { PillButton } from "./PillButton";

/**
 * Ten codes, the two ways of saving them, and the box that says they are
 * saved.
 *
 * Shown twice in the dashboard's life: at the end of setup, and whenever the
 * owner asks for a new set. Both times it is the only screen on the site
 * showing something nobody can ever see again — the codes are in this
 * component's props and nowhere else, not in storage, not in the URL, and on
 * the server only as hashes.
 *
 * That has a consequence this component is built around rather than around:
 * a reload loses them. So the tick box cannot be skipped, the browser's own
 * "leave site?" prompt sits behind it, and whatever renders this is expected
 * to refuse to close until `saved` is true.
 */

const FILENAME = "mohamed-fayed-recovery-codes.txt";
const COPIED_FOR_MS = 2000;

const LEAVE_WARNING =
  "Your recovery codes are on this page and will not be shown again. Save them first.";

/** What goes in the file: the codes, and enough around them to be found later. */
function recoveryCodesFile(codes: string[]): string {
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

export function RecoveryCodes({
  codes,
  saved,
  onSavedChange,
  compact = false,
}: {
  codes: string[];
  saved: boolean;
  onSavedChange: (saved: boolean) => void;
  /** Tighter spacing, for inside a dialog rather than down a setup page. */
  compact?: boolean;
}) {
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
      <ul
        className={[
          "grid list-none grid-cols-2 gap-x-6 rounded-[16px] border border-line bg-surface",
          "font-mono font-medium tracking-[0.08em] text-ink",
          compact ? "gap-y-2 px-4 py-4 text-[14px]" : "mt-6 gap-y-2.5 px-6 py-5 text-[15px]",
        ].join(" ")}
      >
        {codes.map((code) => (
          <li key={code}>{code.toUpperCase()}</li>
        ))}
      </ul>

      <div className="mt-3 flex gap-2.5">
        <PillButton onClick={() => void onCopyAll()} icon={<CopyIcon />}>
          {copied ? "Copied" : "Copy all"}
        </PillButton>
        <PillButton
          onClick={() => downloadText(FILENAME, recoveryCodesFile(codes))}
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
      <label
        className={`flex cursor-pointer items-start gap-3 text-[14px] leading-[1.45] text-ink ${
          compact ? "mt-4" : "mt-[22px]"
        }`}
      >
        <input
          type="checkbox"
          checked={saved}
          onChange={(event) => onSavedChange(event.target.checked)}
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
    </>
  );
}

function CopyIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true" className="flex-none">
      <rect
        x="6.5"
        y="6.5"
        width="10"
        height="10"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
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
