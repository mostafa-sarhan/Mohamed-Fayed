/** Shared by the cards: a label and a value, as the design lays them out. */
export function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 nav:justify-start">
      <dt className="w-[108px] flex-none text-[14px] text-muted">{label}</dt>
      <dd className="m-0 min-w-0 flex-1 text-end text-[14px] font-medium text-ink nav:text-start">
        {children}
      </dd>
    </div>
  );
}
