import { useEffect, useRef } from "react";
import { SubmitButton } from "../auth/SubmitButton";
import { keyGroups } from "./secret-key";

/**
 * The bottom sheet holding the QR code, for a phone.
 *
 * It exists because of a problem the desktop page does not have: you cannot
 * scan a code with the phone that is showing it. On a phone the page leads
 * with "Open authenticator app", and this is the way out for someone whose
 * authenticator lives on a second phone or a tablet.
 *
 * A real modal, so it behaves like one: focus goes into it on open, Tab stays
 * inside it, Escape closes it, and focus goes back to whatever opened it. The
 * page behind is marked `aria-hidden` by being under an `aria-modal` dialog,
 * and the scrim is clickable because a sheet that can only be closed by one
 * small button is a trap on a touch screen.
 */
export function QrSheet({
  qrDataUrl,
  secret,
  onClose,
}: {
  qrDataUrl: string;
  secret: string;
  onClose: () => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const titleId = "qr-sheet-title";

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const panel = sheet.current;

    function focusable(): HTMLElement[] {
      if (!panel) return [];
      return [...panel.querySelectorAll<HTMLElement>("button, [href], input, [tabindex]")].filter(
        (element) => !element.hasAttribute("disabled"),
      );
    }

    // Into the sheet, not onto the first thing on the page behind it.
    focusable()[0]?.focus();

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab") return;

      const items = focusable();
      if (items.length === 0) return;

      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;

      // Wrap at both ends. Without this, Tab walks out of the sheet and into
      // the page underneath, which is still there and still focusable.
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      opener?.focus();
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      {/* Decoration and a hit area. The dialog below carries the semantics,
          so this needs no role of its own. */}
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 cursor-default border-0 bg-scrim"
      />

      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-[480px] rounded-t-[28px] bg-surface px-5 pb-8 pt-7 shadow-[0_-8px_40px_var(--shadow)]"
      >
        <h2 id={titleId} className="m-0 text-[22px] font-medium tracking-[-0.03em] text-ink">
          Scan from your other phone
        </h2>

        <div className="mt-6 flex justify-center">
          <img
            src={qrDataUrl}
            alt="QR code for your authenticator app"
            width={240}
            height={240}
            className="rounded-[14px] border border-line bg-white p-3"
          />
        </div>

        <p className="mt-5 text-center text-[13px] text-muted">Or type this key into the app</p>

        {/*
          A grid of four columns rather than one wrapping line. A real key is
          thirty-two characters — eight groups — and left to wrap it breaks
          wherever the width happens to run out, which on a narrow phone
          strands one group on a line of its own. Four to a row always falls
          evenly and is easier to read off while typing into another device.
        */}
        <p className="mx-auto mt-1.5 grid w-fit grid-cols-4 gap-x-3 gap-y-1 font-mono text-[15px] font-medium tracking-[0.08em] text-ink">
          {keyGroups(secret).map((group, index) => (
            <span key={`${group}-${String(index)}`}>{group}</span>
          ))}
        </p>

        <div className="mt-6">
          <SubmitButton type="button" pending={false} pendingLabel="" onClick={onClose}>
            Done
          </SubmitButton>
        </div>
      </div>
    </div>
  );
}
