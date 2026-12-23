import type { ReactNode } from "react";

/**
 * The card the dashboard's sections sit in, and the two rows that go inside
 * one.
 *
 * Small on purpose. The Account page has three cards with the same border,
 * radius and header, and two rows — a label with a button opposite it, a
 * label with a value under it — that repeat five times between them.
 */

export function Card({ children }: { children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[18px] border border-line bg-surface">
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 p-5 pb-4 nav:flex-row nav:items-start nav:justify-between nav:gap-4">
      <div className="min-w-0">
        <h2 className="m-0 text-[16px] font-semibold tracking-[-0.02em] text-ink">{title}</h2>
        <p className="mt-1 text-[13.5px] leading-[1.45] text-muted">{description}</p>
      </div>
      {action}
    </div>
  );
}

/** A read-only value with its label above it, drawn like a filled field. */
export function ReadOnlyValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[13.5px] font-medium text-ink">{label}</p>
      {/*
        Text in a bordered box, not a disabled input. The design drew inputs,
        and there is no endpoint that changes either of these — a field that
        accepts typing and then has nowhere to send it is a promise the
        server cannot keep. The box keeps the design's shape; `break-all`
        stops a long address pushing the card wide.
      */}
      <p className="flex min-h-11 items-center break-all rounded-[12px] border border-field bg-surface px-3.5 py-2.5 text-[14px] text-ink">
        {value}
      </p>
    </div>
  );
}

/**
 * A label and a note with a button opposite: "Password / Changed 21 Dec" and
 * "Recovery codes / 8 of 10 left".
 *
 * Stacked on a phone, where the design puts the button on its own line under
 * the pair, and side by side from 900px up.
 */
export function SettingRow({
  title,
  note,
  children,
  divided = true,
}: {
  title: string;
  note: string;
  /** The button. */
  children: ReactNode;
  divided?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-3 nav:flex-row nav:items-center nav:justify-between nav:gap-4 ${
        divided ? "mt-4 border-t border-line pt-4" : ""
      }`}
    >
      <div className="min-w-0">
        <p className="text-[14px] font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-[13px] text-muted">{note}</p>
      </div>
      {children}
    </div>
  );
}

/** The quiet pill the cards use for their actions. */
export function CardButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      // Full width and 44px on a phone, where it is a thumb target under the
      // text it belongs to; the design's 34px pill from 900px up.
      className="h-11 w-full flex-none cursor-pointer whitespace-nowrap rounded-full border-0 bg-chip px-3.5 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line nav:h-[34px] nav:w-auto"
    >
      {children}
    </button>
  );
}

/**
 * A card heading on its own.
 *
 * `CardHeader` above always carries a line of explanation, because the
 * Account page's cards are about things the owner does rarely and may need
 * reminding of. The student cards are the opposite: "Access" and "Signed-in
 * devices" explain themselves, and a sentence under each would be noise on a
 * page that already holds a lot.
 */
export function CardTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="m-0 text-[16px] font-semibold tracking-[-0.02em] text-ink">{children}</h2>
  );
}
