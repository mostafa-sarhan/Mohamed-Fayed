import { useRef, useState } from "react";
import { describeAccountError } from "../../features/admin/account-errors";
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
const CLASHES: Record<string, (name: string) => string> = {
  ALREADY_ENROLLED: (name) => `${name} already has access.`,
  NOT_ENROLLED: (name) => `${name} does not have access.`,
  STUDENT_SUSPENDED: (name) => `${name} is suspended, so access cannot be given yet.`,
  DEVICE_NOT_FOUND: () => "That device was already signed out.",
  STUDENT_NOT_FOUND: (name) => `${name} is no longer there.`,
};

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
        thrown instanceof ApiError ? CLASHES[thrown.code] : undefined;

      if (clash) options.onClash(clash(options.studentName));
      else setProblem(describeAccountError(thrown).message ?? "Something went wrong.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return { pending, problem, run };
}
