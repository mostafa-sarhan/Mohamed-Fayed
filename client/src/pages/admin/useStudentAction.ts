import { useRef, useState } from "react";
import { describeAccountError } from "../../features/admin/account-errors";
import { useI18n } from "../../i18n/useAdminI18n";
import type { AdminDictionary } from "../../i18n/types";
import { ApiError } from "../../lib/http";
import type { StudentDetail } from "../../features/admin/students.api";

/**
 * The refusals that mean "somebody else got there first".
 *
 * These are not failures to apologise for. The owner has two tabs open, or
 * came back to a page they left open yesterday: the thing they asked for has
 * already happened, or can no longer happen, and the honest answer is to say
 * so plainly and show them the student as they now are.
 */
function clashFor(
  code: string,
  words: AdminDictionary["admin"]["students"]["clashes"],
): ((name: string) => string) | undefined {
  switch (code) {
    case "ALREADY_ENROLLED":
      return words.alreadyEnrolled;
    case "NOT_ENROLLED":
      return words.notEnrolled;
    case "STUDENT_SUSPENDED":
      return words.suspended;
    case "DEVICE_NOT_FOUND":
      return () => words.deviceGone;
    case "STUDENT_NOT_FOUND":
      return words.gone;
    default:
      return undefined;
  }
}

export type StudentActionState = {
  pending: boolean;
  /** What to put under the fields, when it is the owner's to fix. */
  problem: string | null;
  run: (
    action: () => Promise<StudentDetail>,
    said: string | ((updated: StudentDetail) => string),
  ) => Promise<void>;
};

/**
 * One action, run once.
 *
 * `inFlight` is a ref rather than state because it has to be true for the
 * next line, not the next render: two clicks arrive in the same tick, and a
 * `pending` flag set by `setState` would still read false on the second.
 */
export function useStudentAction(options: {
  studentName: string;
  onDone: (updated: StudentDetail, said: string) => void;
  onClash: (said: string) => void;
}): StudentActionState {
  const { t } = useI18n();

  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function run(
    action: () => Promise<StudentDetail>,
    said: string | ((updated: StudentDetail) => string),
  ): Promise<void> {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setProblem(null);

    try {
      const updated = await action();
      options.onDone(updated, typeof said === "function" ? said(updated) : said);
    } catch (thrown) {
      const clash =
        thrown instanceof ApiError
          ? clashFor(thrown.code, t.admin.students.clashes)
          : undefined;

      if (clash) options.onClash(clash(options.studentName));
      else
        setProblem(
          describeAccountError(thrown, t.admin.errors).message ?? t.admin.errors.generic,
        );
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return { pending, problem, run };
}
