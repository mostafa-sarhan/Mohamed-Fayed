import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useI18n } from "../i18n/useI18n";
import { formatNumber } from "../lib/relative-time";
import { usePageMeta } from "../lib/use-page-meta";
import { useAuth } from "../features/auth/useAuth";
import { isLearner, joinCourse } from "../features/auth/destinations";
import { useLinks } from "../routes/use-links";
import { BuyBar } from "../features/course/BuyBar";
import { Doors, DOORS, type PlayRequest } from "../features/course/Doors";
import { Pay } from "../features/course/Pay";
import { Way } from "../features/course/Way";
import { recallCheckout, rememberCheckout, type PayMethod } from "../features/course/checkout-memory";
import { useCoupon } from "../features/course/use-coupon";
import { useWay } from "../features/course/use-outline";
import { usePaySettings } from "../features/course/use-pay-settings";
import { useTrailer } from "../features/course/use-trailer";
import "../features/course/course.css";

/**
 * The course page: everything inside the course, the free lessons, and the
 * way to buy it.
 *
 * Five things, in the order the design puts them: the title and one
 * sentence, the free lessons as doors, the way through the course, the green
 * payment section, and a bar at the foot of a phone. Each is its own
 * component because each has its own behaviour; this file is only the order
 * they come in and the few facts they share — the coupon, the way to pay,
 * and where "Join the course" goes.
 *
 * **Nothing here needs an account.** A visitor reads all of it, watches the
 * free lessons and tries a coupon; the first thing that asks who they are is
 * the button at the end. Somebody already enrolled sees the course and a way
 * back into it, and none of the selling: no doors, no price, no bar.
 */
export function CoursePage() {
  const { t, lang, locale } = useI18n();
  const { user } = useAuth();
  const { to } = useLinks();
  const enrolled = isLearner(user);

  usePageMeta({
    title: t.course.meta.title,
    description: t.course.meta.description,
    page: "course",
  });

  const way = useWay(lang);
  const settings = usePaySettings();
  const trailer = useTrailer();

  /* The way to pay, remembered across signing up and coming back. */
  const [method, setMethodState] = useState<PayMethod | null>(() => recallCheckout().method);
  const setMethod = (next: PayMethod): void => {
    setMethodState(next);
    // The code is written by `useCoupon`, which owns it; this only changes
    // the way to pay, so the code already in memory is carried across.
    rememberCheckout({ code: recallCheckout().code, method: next });
  };

  const coupon = useCoupon(method);

  /** Which free lesson the module list has asked the doors to play. */
  const [request, setRequest] = useState<PlayRequest | null>(null);

  /*
   * Arriving from the content page with a lesson named: "/ar/course?lesson=…".
   *
   * The content page lists every lesson in the course, and a free one there
   * has to be watchable — the alternative is sending somebody to this page
   * and leaving them to find the right door themselves.
   *
   * The id is checked against the free lessons before anything happens with
   * it, so a made-up or a paid id in the address opens nothing: it is a
   * request to the doors, which only ever play a lesson the server has
   * already said is free. It is not a key, and there is no route here that
   * would take one.
   */
  const [params] = useSearchParams();
  const wanted = params.get("lesson");
  /* A boolean, not the list: `freeLessons` is built fresh on every render,
     so depending on it would raise a new request every frame and restart
     the film under the person watching it. */
  const wantedIsFree =
    wanted !== null && way.freeLessons.some((lesson) => lesson.id === wanted);
  useEffect(() => {
    if (wanted === null || !wantedIsFree) return;
    setRequest({ lessonId: wanted, at: Date.now() });
  }, [wanted, wantedIsFree]);

  const joinTarget = joinCourse({ user, lang });

  /*
   * Landing on #pay with a coupon still applied.
   *
   * The browser scrolls to a hash before React has drawn the section, so on
   * the way back from signing up the page would settle at the top with the
   * coupon silently applied and nothing to show for it. One scroll once the
   * section exists puts them where they were told they were going.
   */
  useEffect(() => {
    if (window.location.hash !== "#pay" || !settings.known) return;
    document.getElementById("pay")?.scrollIntoView({ block: "start" });
  }, [settings.known]);

  const free = way.freeLessons;

  return (
    <main className="cp" data-page="course">
      <header className="cp-top cp-wide">
        <div>
          <h1>{t.course.title}</h1>
        </div>
        <div>
          {/*
            * What the course is, and then what you can watch of it for
            * nothing — one paragraph, as the design has it.
            *
            * The second sentence counts the free lessons there really are,
            * and is left out entirely when there are none. A page that
            * promises three free lessons and then shows none is worse than
            * one that promises nothing.
            *
            * It is left out for a student who has the course too. "Watch 3
            * lessons for free before you pay" is an offer, and they have
            * already paid; there are no doors on their page to watch them
            * in either.
            */}
          <p>
            {t.course.lead}
            {free.length > 0 && !enrolled
              ? ` ${t.course.freeLessons(free.length, formatNumber(free.length, locale))}`
              : ""}
          </p>

          {enrolled ? (
            <Link className="cp-join" to={to("learn")}>
              <span>{t.course.continueLearning}</span>
              <i aria-hidden="true">
                <ArrowGlyph />
              </i>
            </Link>
          ) : (
            <Link className="cp-join" to={joinTarget}>
              <span>{t.course.join}</span>
              <i aria-hidden="true">
                <ArrowGlyph />
              </i>
            </Link>
          )}
        </div>
      </header>

      {/* The free lessons, and only for somebody who has not bought it: a
          student has the real player, where their place is kept. */}
      {enrolled ? null : (
        <Doors
          lessons={free.slice(0, DOORS)}
          lessonsTotal={way.lessonsTotal}
          joinHref={joinTarget}
          request={request}
          trailer={trailer}
        />
      )}

      <Way way={way} onPlay={enrolled ? () => undefined : setRequest} />

      {enrolled ? (
        <section className="cp-pay">
          <div className="cp-wide">
            <h2>{t.course.enrolled.heading}</h2>
            <p className="cp-note" style={{ maxWidth: "46ch", marginBottom: 28 }}>
              {t.course.enrolled.detail}
            </p>
            <Link className="cp-join cp-buy" to={to("learn")} style={{ maxWidth: 420 }}>
              <span>{t.course.continueLearning}</span>
              <i aria-hidden="true">
                <ArrowGlyph />
              </i>
            </Link>
          </div>
        </section>
      ) : (
        <Pay coupon={coupon} settings={settings} method={method} setMethod={setMethod} />
      )}

      {enrolled ? null : <BuyBar joinHref={joinTarget} />}
    </main>
  );
}

function ArrowGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
    </svg>
  );
}
