import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DeviceList } from "../components/auth/DeviceList";
import { Spinner } from "../components/auth/Spinner";
import { LanguageButton } from "../components/layout/LanguageButton";
import { SiteThemeToggle } from "../components/layout/SiteThemeToggle";
import { SOCIALS } from "../config/site";
import { joinCourse } from "../features/auth/destinations";
import { useAuth } from "../features/auth/useAuth";
import { fetchPayments } from "../features/learn/learn.api";
import type { StudentPayment } from "../features/learn/learn.types";
import { useCourse } from "../features/learn/use-course";
import { useI18n } from "../i18n/useI18n";
import { ApiError } from "../lib/api";
import { usePageTitle } from "../lib/use-page-title";
import { useLinks } from "../routes/use-links";

/**
 * Everything about this account, on one page.
 *
 * The account is identified by its email address alone. No name, no
 * initials, no avatar built from either — not here, not in the bar, not in
 * the menu. The only mark of who a student is on any screen they can see is
 * the address itself.
 */
export function AccountPage() {
  const { t } = useI18n();
  usePageTitle(t.account.title);

  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { to } = useLinks();
  const [leaving, setLeaving] = useState(false);

  // RequireAuth does not render this without a session.
  if (!user) return null;

  async function onSignOut(): Promise<void> {
    setLeaving(true);
    await signOut();
    await navigate(to("login"), { replace: true });
  }

  const whatsapp = SOCIALS.find((social) => social.name === "whatsapp")?.href ?? null;

  return (
    <div className="min-h-svh bg-bg text-fg">
      <header className="border-b border-line">
        <div className="mx-auto flex h-[78px] max-w-[1280px] items-center justify-between gap-4 px-5 nav:px-10">
          <Link to={to("home")} className="text-[19px] font-bold">
            {t.common.brand}
          </Link>
          <CarryOnButton />
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-5 pb-20 nav:px-10">
        <h1 className="pt-12 text-[clamp(44px,6vw,76px)] font-bold leading-[1.02] tracking-[-0.03em] nav:pt-16">
          {t.account.heading}
        </h1>

        <CarryOnCard />

        <Section heading={t.account.signIn.heading}>
          <Row
            icon={<MailIcon />}
            title={<bdi dir="ltr">{user.email}</bdi>}
            detail={
              <span className={user.emailVerified ? "text-accent" : "text-muted"}>
                {user.emailVerified ? t.account.signIn.confirmed : t.account.signIn.unconfirmed}
              </span>
            }
          />
          <Row
            icon={<LockIcon />}
            title={t.account.signIn.password}
            detail={t.account.signIn.passwordDetail}
            action={
              <Link
                to={to("forgotPassword")}
                className="rounded-[10px] bg-chip px-4 py-2 text-[14px] font-semibold hover:bg-line"
              >
                {t.account.signIn.changePassword}
              </Link>
            }
          />
        </Section>

        <Section heading={t.account.devices.heading} detail={t.account.devices.detail}>
          <DeviceList />
        </Section>

        <Payments />

        <Section heading={t.account.look.heading}>
          <Row
            title={t.account.look.language}
            action={<LanguageButton />}
          />
          <Row title={t.account.look.theme} action={<SiteThemeToggle />} />
        </Section>

        {whatsapp !== null && (
          <Section heading={t.account.help.heading}>
            <Row
              icon={<ChatIcon />}
              title={t.account.help.whatsapp}
              detail={t.account.help.detail}
              action={
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="rounded-[10px] bg-chip px-4 py-2 text-[14px] font-semibold hover:bg-line"
                >
                  {t.account.help.action}
                </a>
              }
            />
          </Section>
        )}

        <button
          type="button"
          onClick={() => void onSignOut()}
          disabled={leaving}
          className="mt-14 flex items-center gap-2.5 text-[15px] font-semibold text-danger hover:underline disabled:opacity-50"
        >
          {leaving ? <Spinner className="h-[18px] w-[18px]" /> : <LeaveIcon />}
          {leaving ? t.account.signingOut : t.account.signOut}
        </button>
      </main>
    </div>
  );

  /** "Continue" in the bar, only for somebody who has the course. */
  function CarryOnButton() {
    if (user === null || !user.isEnrolled) return null;
    return (
      <Link
        to={to("learn")}
        className="flex items-center gap-2.5 rounded-[12px] bg-accent py-2.5 text-[15px] font-semibold text-white hover:bg-accent-2 ltr:pl-5 ltr:pr-2.5 rtl:pr-5 rtl:pl-2.5"
      >
        {t.account.carryOn.action}
        <span className="grid h-8 w-8 place-items-center rounded-[8px] bg-white/15">
          <ArrowIcon />
        </span>
      </Link>
    );
  }
}

/**
 * The black card at the top: where the student stopped, and the way back in.
 *
 * It fetches the outline, so it is a component rather than part of the page —
 * somebody who has not bought the course never mounts it and never makes the
 * request.
 */
function CarryOnCard() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const { to } = useLinks();
  const enrolled = user?.isEnrolled === true;
  // Nothing is asked of the course for somebody who has not bought it.
  const course = useCourse({ enabled: enrolled });

  if (!enrolled) {
    return (
      <section className="mt-9 rounded-[18px] border border-line bg-surface p-7">
        <p className="text-[17px] font-semibold">{t.account.notYours.label}</p>
        <Link
          to={joinCourse({ user: user ?? null, lang })}
          className="mt-5 inline-block rounded-[12px] bg-accent px-5 py-3 text-[15px] font-semibold text-white hover:bg-accent-2"
        >
          {t.account.notYours.action}
        </Link>
      </section>
    );
  }

  // The card keeps its height while the numbers arrive, so nothing below it
  // moves when they do.
  const outline = course.outline;
  const percent = outline?.progressPercent ?? 0;

  return (
    <section className="relative mt-9 overflow-hidden rounded-[18px] bg-black p-7 text-white nav:p-10">
      <img
        src="/home/work-2.jpg"
        alt=""
        width={1280}
        height={720}
        loading="lazy"
        decoding="async"
        className="pointer-events-none absolute inset-y-0 w-[56%] object-cover ltr:right-0 rtl:left-0 rtl:scale-x-[-1]"
      />
      {/* Dark enough under the words to read them, clear enough on the far
          side to see what the picture is. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-black via-black/75 to-transparent rtl:bg-gradient-to-l"
      />

      <div className="relative min-h-[180px] nav:min-h-[230px]">
        <p className="text-[15px] text-white/70">{t.account.carryOn.label}</p>

        <div className="mt-12 flex max-w-[520px] items-center gap-4 nav:mt-20">
          <span className="shrink-0 text-[14px] tabular-nums text-white/85">
            {outline === null
              ? "\u00a0"
              : t.account.carryOn.lessons(outline.lessonsCompleted, outline.lessonsTotal)}
          </span>
          <span aria-hidden="true" className="h-[5px] min-w-0 flex-1 rounded-full bg-white/20">
            <span
              className="block h-full rounded-full bg-white transition-[width] duration-700 motion-reduce:transition-none"
              style={{ width: `${percent}%` }}
            />
          </span>
          <span className="shrink-0 text-[14px] tabular-nums text-white/85">
            {outline === null ? "\u00a0" : t.account.carryOn.percent(percent)}
          </span>
        </div>

        {outline !== null && outline.lessonsTotal === 0 ? (
          <p className="mt-5 text-[15px] text-white/70">{t.account.carryOn.nothingYet}</p>
        ) : (
          <Link
            to={to("learn")}
            className="mt-5 inline-flex items-center gap-3 rounded-[12px] bg-accent py-3 text-[16px] font-semibold text-white hover:bg-accent-2 ltr:pl-6 ltr:pr-3 rtl:pr-6 rtl:pl-3"
          >
            {t.account.carryOn.action}
            <span className="grid h-9 w-9 place-items-center rounded-[9px] bg-white text-accent">
              <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
                <path d="M5 3v14l12-7z" />
              </svg>
            </span>
          </Link>
        )}
      </div>
    </section>
  );
}

/** What this account has paid. Read-only; nothing can be started from here. */
function Payments() {
  const { t, locale } = useI18n();
  const [payments, setPayments] = useState<StudentPayment[] | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    let alive = true;

    void fetchPayments(abort.signal)
      .then((answer) => {
        /*
         * The answer's shape is checked, not assumed.
         *
         * This section is a small, optional part of a page the student needs
         * for other things — their devices, their password, the way back
         * into the course. A body that is not what this expects must leave
         * the rest of the page standing, and `answer.payments.length` on an
         * undefined would take the whole page down with it.
         */
        if (alive) setPayments(Array.isArray(answer?.payments) ? answer.payments : []);
      })
      .catch((error: unknown) => {
        // A session ending is the guard's business, not this section's.
        if (alive && !(error instanceof ApiError && error.status === 401)) setPayments([]);
      });

    return () => {
      alive = false;
      abort.abort();
    };
  }, []);

  // Nothing at all until the answer arrives, and nothing afterwards if there
  // is nothing to show: an empty Payments heading on a page belonging to
  // somebody who was given the course reads as a missing receipt.
  if (payments === null || payments.length === 0) return null;

  const money = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long" });

  return (
    <Section heading={t.account.payments.heading}>
      {payments.map((payment) => (
        <Row
          key={payment.id}
          icon={<CardIcon />}
          title={payment.courseTitle}
          detail={t.account.payments.line(
            howPaid(payment.provider, t),
            date.format(new Date(payment.paidAt)),
          )}
          action={
            <span className="text-[15px] font-medium tabular-nums">
              {payment.currency} {money.format(payment.amountCents / 100)}
            </span>
          }
        />
      ))}
    </Section>
  );
}

function howPaid(provider: string, t: ReturnType<typeof useI18n>["t"]): string {
  if (provider === "INSTAPAY") return t.account.payments.instapay;
  if (provider === "MANUAL") return t.account.payments.manual;
  return t.account.payments.card;
}

/* -- the page's two shapes -------------------------------------------------- */

function Section({
  heading,
  detail,
  children,
}: {
  heading: string;
  detail?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-14 border-t border-line pt-10 nav:grid nav:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] nav:gap-10">
      <div>
        <h2 className="text-[clamp(24px,2.4vw,32px)] font-bold leading-[1.2]">{heading}</h2>
        {detail !== undefined && (
          <p className="mt-3 max-w-[320px] text-[15px] leading-[1.6] text-muted">{detail}</p>
        )}
      </div>
      <div className="mt-6 nav:mt-0">{children}</div>
    </section>
  );
}

function Row({
  icon,
  title,
  detail,
  action,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  detail?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-4 border-b border-line py-4">
      {icon !== undefined && <span className="shrink-0 text-muted">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-fg">{title}</span>
        {detail !== undefined && <span className="mt-0.5 block text-[14px] text-muted">{detail}</span>}
      </span>
      {action !== undefined && <span className="shrink-0">{action}</span>}
    </div>
  );
}

/* -- icons ------------------------------------------------------------------ */

const stroke = {
  width: 18,
  height: 18,
  viewBox: "0 0 20 20",
  "aria-hidden": true,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
} as const;

const MailIcon = () => (
  <svg {...stroke}>
    <rect x="2.5" y="4.5" width="15" height="11" rx="1.6" />
    <path d="m3 5.5 7 5 7-5" />
  </svg>
);

const LockIcon = () => (
  <svg {...stroke}>
    <rect x="4" y="8.5" width="12" height="8" rx="1.6" />
    <path d="M7 8.5V6.6a3 3 0 0 1 6 0v1.9" />
  </svg>
);

const CardIcon = () => (
  <svg {...stroke}>
    <rect x="2.5" y="5" width="15" height="10" rx="1.6" />
    <path d="M2.5 8.5h15" />
  </svg>
);

const ChatIcon = () => (
  <svg {...stroke}>
    <path d="M17 9.5a6.5 6.5 0 0 1-9.4 5.8L3 16.5l1.3-4.4A6.5 6.5 0 1 1 17 9.5z" />
  </svg>
);

const LeaveIcon = () => (
  <svg {...stroke}>
    <path d="M12 14.5v2H4v-13h8v2M8.5 10h8m0 0-2.5-2.5M16.5 10 14 12.5" />
  </svg>
);

const ArrowIcon = () => (
  <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" className="rtl:rotate-180">
    <path d="M4 10h11M11 6l4 4-4 4" />
  </svg>
);
