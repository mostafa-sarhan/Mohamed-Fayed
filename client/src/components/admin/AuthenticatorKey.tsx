import { useState } from "react";
import { copyText } from "../../lib/clipboard";
import { useI18n } from "../../i18n/useAdminI18n";
import { keyGroups } from "./secret-key";

/**
 * The two ways of handing a secret to an authenticator app.
 *
 * Shown in three places — the setup page, the sheet behind its "Show QR code"
 * button, and the dialog for moving to a new phone — so they live here rather
 * than being typed out again each time with slightly different padding.
 */

const COPIED_FOR_MS = 2000;

/**
 * The QR code, on a white mat whatever the theme.
 *
 * A QR code is read by contrast. Inverted for dark mode it becomes a picture
 * of a QR code that no camera will accept, so the mat is white in both
 * themes and the border carries the theme instead.
 */
export function QrImage({ src, size = 180 }: { src: string; size?: number }) {
  const { t } = useI18n();

  return (
    <img
      src={src}
      alt={t.admin.door.setup.authenticator.qrAlt}
      width={size}
      height={size}
      className="rounded-[14px] border border-line bg-white p-2.5"
    />
  );
}

/**
 * The key in a chip, with a button that copies it.
 *
 * What goes on the clipboard is the key as the server sent it, not the spaced
 * version on screen: most apps strip spaces, some do not, and one that does
 * not refuses the key without saying why.
 */
export function SecretKeyChip({ secret }: { secret: string }) {
  const { t } = useI18n();
  const words = t.admin.door.setup.authenticator;

  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState(false);

  async function onCopy(): Promise<void> {
    const ok = await copyText(secret);
    setCopied(ok);
    setProblem(!ok);
    if (ok) setTimeout(() => setCopied(false), COPIED_FOR_MS);
  }

  return (
    <>
      {/* The key itself is Latin and reads left to right whatever the page
          is set in, so the chip around it is laid out logically and the code
          inside carries its own direction. */}
      <div className="flex items-center gap-2 rounded-[12px] bg-chip py-2 ps-4 pe-2">
        {/* Four groups to a row. A real key is thirty-two characters and has
            to wrap; left to itself it breaks wherever the width runs out and
            strands a group or two on the second line. */}
        <code
          dir="ltr"
          className="grid flex-1 grid-cols-[repeat(4,max-content)] gap-x-2.5 gap-y-0.5 font-mono text-[13px] tracking-[0.06em] text-ink"
        >
          {keyGroups(secret).map((group, index) => (
            <span key={`${group}-${String(index)}`}>{group}</span>
          ))}
        </code>

        <button
          type="button"
          onClick={() => void onCopy()}
          className="h-8 flex-none cursor-pointer rounded-[8px] border-0 bg-transparent px-2.5 text-[13px] font-semibold text-muted transition-colors duration-200 hover:bg-line hover:text-ink"
        >
          {copied ? t.admin.common.copied : words.copyShort}
        </button>
      </div>

      {problem ? (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {words.copyFailed}
        </p>
      ) : null}
    </>
  );
}

/** The same key laid out to be read aloud or typed, with no chip around it. */
export function SecretKeyLines({ secret }: { secret: string }) {
  return (
    <p
      dir="ltr"
      className="mx-auto grid w-fit grid-cols-4 gap-x-3 gap-y-1 font-mono text-[15px] font-medium tracking-[0.08em] text-ink"
    >
      {keyGroups(secret).map((group, index) => (
        <span key={`${group}-${String(index)}`}>{group}</span>
      ))}
    </p>
  );
}
