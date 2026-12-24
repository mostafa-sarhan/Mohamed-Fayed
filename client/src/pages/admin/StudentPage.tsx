import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { AccessTag, Avatar, FlaggedTag } from "../../components/admin/StatusTag";
import { Spinner } from "../../components/auth/Spinner";
import { describeAccountError } from "../../features/admin/account-errors";
import { formatLastSeen, formatShortDay } from "../../features/admin/format-date";
import { getStudent, type StudentDetail } from "../../features/admin/students.api";
import { isMissing } from "../../features/admin/useStudentList";
import { useI18n } from "../../i18n/useI18n";
import { GrantAccessDialog } from "./GrantAccessDialog";
import { RemoveAccessDialog } from "./RemoveAccessDialog";
import { ResetDevicesDialog } from "./ResetDevicesDialog";
import { StudentAccessCard } from "./StudentAccessCard";
import { StudentActivityCard } from "./StudentActivityCard";
import { StudentDevicesCard } from "./StudentDevicesCard";
import { SuspendDialog } from "./SuspendDialog";

type OpenDialog = "grant" | "remove" | "suspend" | "reset" | null;

/**
 * One student, and everything the owner can do about them.
 *
 * Every action here answers with the whole student as they now are, and this
 * page replaces its state with that answer. Nothing is updated optimistically
 * — these are suspensions and payments, and a screen that shows the hoped-for
 * outcome before the server has agreed is a screen that will eventually lie
 * about one of them.
 */
export function StudentPage() {
  const { t, locale } = useI18n();
  const words = t.admin.students.one;
  const clock = t.admin.time;

  const { studentId = "" } = useParams();
  const { search } = useLocation();

  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [message, setMessage] = useState<string | null>(null);

  const heading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async (): Promise<void> => {
    try {
      const answer = await getStudent(studentId);
      if (!mounted.current) return;
      setStudent(answer);
      setProblem(null);
      setMissing(false);
    } catch (thrown) {
      if (!mounted.current) return;
      // A student who is not there is not a failure to retry: it is a page
      // that says so. And it must never be read as "signed out" — `http.ts`
      // only ends the session on a second 401, which is what makes this safe.
      if (isMissing(thrown)) setMissing(true);
      else
        setProblem(
          describeAccountError(thrown, t.admin.errors).message ?? t.admin.errors.generic,
        );
    }
  }, [studentId, t.admin.errors]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * What every action does with its answer.
   *
   * The server returns the student it has just changed, so there is one
   * source for what is on screen, and the two-tabs case needs no special
   * handling: whatever the other tab did is in this answer.
   */
  const applied = useCallback((updated: StudentDetail, said: string) => {
    setStudent(updated);
    setDialog(null);
    setMessage(said);
  }, []);

  /**
   * The other tab got there first.
   *
   * A stale page would otherwise show a generic failure for something that is
   * not the owner's fault and that they cannot act on. Saying what happened
   * and reloading the student leaves them looking at the truth.
   */
  const clashed = useCallback(
    (said: string) => {
      setDialog(null);
      setMessage(said);
      void load();
    },
    [load],
  );

  const backToList = { pathname: "/admin/students", search };

  if (missing) {
    return (
      <div className="pt-4 nav:pt-5">
        <BackLink to={backToList} label={words.back} />
        <h1
          tabIndex={-1}
          className="m-0 mt-4 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none rtl:tracking-normal"
        >
          {words.notFound}
        </h1>
        <p className="mt-3 max-w-[52ch] text-[14px] leading-relaxed text-muted">
          {words.notFoundBody}
        </p>
      </div>
    );
  }

  if (problem !== null) {
    return (
      <div className="pt-4 nav:pt-5">
        <BackLink to={backToList} label={words.back} />
        <h1
          tabIndex={-1}
          className="m-0 mt-4 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none rtl:tracking-normal"
        >
          {words.heading}
        </h1>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="flex-1 text-[14px] text-danger">
            {problem}
          </p>
          <button
            type="button"
            onClick={() => {
              setProblem(null);
              void load();
            }}
            className="h-11 cursor-pointer rounded-full border-0 bg-chip px-4 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line nav:h-[34px]"
          >
            {t.admin.common.tryAgain}
          </button>
        </div>
      </div>
    );
  }

  if (student === null) {
    return (
      <div className="pt-4 nav:pt-5">
        <BackLink to={backToList} label={words.back} />
        <h1
          tabIndex={-1}
          className="m-0 mt-4 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none rtl:tracking-normal"
        >
          {words.heading}
        </h1>
        <p className="mt-4 flex items-center gap-2.5 text-[14px] text-muted">
          <Spinner className="h-4 w-4" />
          {words.loading}
        </p>
      </div>
    );
  }

  const suspended = student.access === "suspended";

  return (
    <div className="pt-4 nav:pt-5">
      <BackLink to={backToList} label={words.back} />

      {/* Every success and failure is read out once, from one place. */}
      <p role="status" aria-live="polite" className="sr-only">
        {message ?? ""}
      </p>

      {/* -- who they are --------------------------------------------- */}
      <div className="mt-4 flex flex-wrap items-start gap-4 nav:flex-nowrap nav:items-center">
        <Avatar name={student.name} size={56} />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1
              ref={heading}
              tabIndex={-1}
              dir="auto"
              className="m-0 break-words text-start text-[26px] font-medium leading-tight tracking-[-0.04em] text-ink focus:outline-none rtl:tracking-normal nav:text-[30px]"
            >
              {student.name}
            </h1>
            <AccessTag access={student.access} />
            {student.flagged && <FlaggedTag />}
          </div>

          <p className="mt-1.5 break-words text-start text-[14px] text-muted">
            <span dir="ltr">{student.email}</span>
            {!student.emailConfirmed && (
              <span className="ms-2 inline-flex h-6 items-center rounded-full bg-warn-bg px-2.5 text-[12px] font-semibold text-warn">
                {words.emailNotConfirmed}
              </span>
            )}
            <span className="hidden nav:inline">
              {words.separator}
              {words.joined(formatShortDay(student.joinedAt, locale) ?? clock.recently)}
              {words.separator}
              {student.lastActiveAt === null
                ? clock.neverSignedIn
                : clock.lastActive(formatLastSeen(student.lastActiveAt, locale, clock))}
            </span>
          </p>
        </div>

        <div className="flex w-full flex-wrap gap-2 nav:w-auto nav:flex-none">
          {student.access === "unpaid" && (
            <ActionButton tone="primary" onClick={() => setDialog("grant")}>
              {words.grantAccess}
            </ActionButton>
          )}

          {!suspended && (
            <ActionButton tone="quiet" onClick={() => setDialog("reset")}>
              {words.resetDevices}
            </ActionButton>
          )}

          {suspended ? (
            <ActionButton
              tone="quiet"
              onClick={() => {
                setDialog("suspend");
              }}
            >
              {words.liftSuspension}
            </ActionButton>
          ) : (
            <ActionButton tone="danger" onClick={() => setDialog("suspend")}>
              {words.suspend}
            </ActionButton>
          )}
        </div>
      </div>

      {/* -- the cards -------------------------------------------------- */}
      <div className="mt-5 grid gap-4 nav:grid-cols-2 nav:items-start">
        <div className="flex flex-col gap-4">
          <StudentAccessCard student={student} onRemove={() => setDialog("remove")} />
          <StudentDevicesCard
            student={student}
            onChanged={applied}
            onClash={clashed}
            onMessage={setMessage}
          />
        </div>

        <StudentActivityCard student={student} />
      </div>

      {dialog === "grant" && (
        <GrantAccessDialog
          student={student}
          onClose={() => setDialog(null)}
          onDone={applied}
          onClash={clashed}
        />
      )}

      {dialog === "remove" && (
        <RemoveAccessDialog
          student={student}
          onClose={() => setDialog(null)}
          onDone={applied}
          onClash={clashed}
        />
      )}

      {dialog === "suspend" && (
        <SuspendDialog
          student={student}
          onClose={() => setDialog(null)}
          onDone={applied}
          onClash={clashed}
        />
      )}

      {dialog === "reset" && (
        <ResetDevicesDialog
          student={student}
          onClose={() => setDialog(null)}
          onDone={applied}
          onClash={clashed}
        />
      )}
    </div>
  );
}

function BackLink({
  to,
  label,
}: {
  to: { pathname: string; search: string };
  label: string;
}) {
  const arrow = useI18n().t.admin.common.backArrow;

  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1.5 rounded-[6px] text-[14px] text-muted transition-colors duration-200 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      {/* Decoration, and it points the way the reader came from — which is
          the other way round in Arabic, so the character is in the
          dictionary rather than here. */}
      <span aria-hidden="true">{arrow}</span> {label}
    </Link>
  );
}

function ActionButton({
  tone,
  onClick,
  children,
}: {
  tone: "primary" | "quiet" | "danger";
  onClick: () => void;
  children: React.ReactNode;
}) {
  const colours = {
    primary: "bg-ink text-surface hover:opacity-90",
    quiet: "bg-chip text-ink hover:bg-line",
    danger: "bg-transparent text-danger shadow-[inset_0_0_0_1px_var(--danger)] hover:bg-danger-bg",
  }[tone];

  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-11 flex-1 cursor-pointer whitespace-nowrap rounded-full border-0 px-4 text-[13px] font-semibold transition-colors duration-200 nav:h-[38px] nav:flex-none ${colours}`}
    >
      {children}
    </button>
  );
}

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

