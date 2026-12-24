import type { ReactNode } from "react";
import type { StudentAccess } from "../../features/admin/students.api";
import { initialsOf } from "./initials";

/**
 * The small pill that says where a student stands.
 *
 * A dot and a word, never colour alone: about one man in twelve cannot tell
 * the green pill from the red one, and "Enrolled" and "Suspended" are not a
 * distinction to leave to hue.
 */
export function Tag({
  tone,
  children,
}: {
  tone: "ok" | "danger" | "warn" | "muted";
  children: ReactNode;
}) {
  const colours = {
    ok: "bg-ok-bg text-ok",
    danger: "bg-danger-bg text-danger",
    warn: "bg-warn-bg text-warn",
    muted: "bg-chip text-muted",
  }[tone];

  return (
    <span
      className={`inline-flex h-7 w-fit flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold ${colours}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 flex-none rounded-full bg-current" />
      {children}
    </span>
  );
}

const ACCESS: Record<StudentAccess, { tone: "ok" | "danger" | "muted"; label: string }> = {
  enrolled: { tone: "ok", label: "Enrolled" },
  unpaid: { tone: "muted", label: "Unpaid" },
  suspended: { tone: "danger", label: "Suspended" },
};

export function AccessTag({ access }: { access: StudentAccess }) {
  const { tone, label } = ACCESS[access];
  return <Tag tone={tone}>{label}</Tag>;
}

export function FlaggedTag() {
  return <Tag tone="warn">Flagged</Tag>;
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size <= 36 ? 12 : 16 }}
      className="grid flex-none place-items-center rounded-full bg-chip font-semibold text-ink"
    >
      {initialsOf(name)}
    </span>
  );
}
