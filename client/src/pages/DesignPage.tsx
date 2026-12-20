import { useEffect, useState, type ReactNode } from "react";
import { Accordion } from "../components/ui/Accordion";
import { Button } from "../components/ui/Button";
import { Field } from "../components/ui/Field";
import { StatusBadge, type StatusTone } from "../components/ui/StatusBadge";
import { TextLink } from "../components/ui/TextLink";
import { ThemeToggle } from "../components/layout/ThemeToggle";
import { apiGet } from "../lib/api";

type ColourToken = { name: string; usage: string; onDark?: boolean };

const COLOUR_TOKENS: ColourToken[] = [
  { name: "bg", usage: "Page ground in every view." },
  { name: "surface", usage: "The one raised field per page." },
  { name: "ink", usage: "Primary text, icons and strong rules." },
  { name: "muted", usage: "Secondary text: kickers, captions, metadata." },
  { name: "line", usage: "Light dividers. Decorative only, never a control border." },
  { name: "rule-strong", usage: "The footer's top rule. A hairline, not a control border." },
  { name: "control", usage: "Control borders: inputs, ghost button outline, accordion rows. \u22653:1 in both themes." },
  { name: "chip", usage: "Quiet pills and round buttons: nav hover, socials, back to top." },
  { name: "frame", usage: "Empty media: video and image frames, skeletons." },
  { name: "green", usage: "Primary action only. Never text colour, never decoration." },
  { name: "green-2", usage: "Hover and pressed state of a green button." },
  { name: "on-green", usage: "Label on green.", onDark: true },
  { name: "positive", usage: "Status text for paid, active, ready." },
  { name: "danger", usage: "Errors: failed payment, invalid field, revoked access." },
  { name: "pending", usage: "Waiting states: payment awaiting review, video processing." },
  { name: "inverse", usage: "The one dark band on marketing pages." },
  { name: "on-inverse", usage: "Primary text on inverse.", onDark: true },
  { name: "on-inverse-muted", usage: "Secondary text on inverse.", onDark: true },
  { name: "rule-inverse", usage: "Hairlines on inverse.", onDark: true },
  { name: "shadow", usage: "The toggle knob and the phone menu sheet. Nothing else." },
  { name: "scrim", usage: "Behind the phone menu sheet and, later, dialogs." },
  { name: "focus", usage: "2px focus outline, 3px offset, on every interactive element." },
];

const TYPE_STYLES: { name: string; spec: string; sample: string }[] = [
  { name: "display", spec: "clamp(36–76px) · 500 · -0.05em", sample: "From zero to professional product commercials." },
  { name: "figure", spec: "clamp(64–120px) · 500 · tabular", sample: "320+" },
  { name: "h2", spec: "clamp(34–56px) · 500 · -0.045em", sample: "Six modules, from tools to clients." },
  { name: "module-title", spec: "clamp(26–44px) · 500 · -0.045em", sample: "AI video" },
  { name: "h3", spec: "clamp(24–32px) · 500 · -0.035em", sample: "Beginners" },
  { name: "intro", spec: "clamp(17–20px) · 400 · graphite", sample: "A complete, step-by-step course covering creative concepts and AI video." },
  { name: "body", spec: "17px / 1.5 · 400", sample: "Every lesson ends in something real you can offer to a client." },
  { name: "ui", spec: "15px / 1.3 · 600", sample: "Enrol in the course" },
  { name: "label", spec: "14px / 1.35 · 500 · graphite", sample: "Curriculum" },
  { name: "small", spec: "13px / 1.35 · 400", sample: "Video to be supplied" },
];

const STATUS_TONES: { tone: StatusTone; label: string }[] = [
  { tone: "positive", label: "Paid" },
  { tone: "pending", label: "Awaiting review" },
  { tone: "danger", label: "Payment failed" },
  { tone: "neutral", label: "Not started" },
];

const ACCORDION_ITEMS = [
  {
    id: "tools",
    title: "Tools and setup",
    body: "What you install, how the files are organised, and the habits that keep a project moving.",
  },
  {
    id: "concepts",
    title: "Creative concepts",
    body: "Turning a brief into an idea you can shoot, and an idea into a shot list.",
  },
  {
    id: "ai-video",
    title: "AI video",
    body: "Generating, grading and cutting AI footage so it sits beside real footage without standing out.",
  },
];

function Section({ kicker, title, children }: { kicker: string; title: string; children: ReactNode }) {
  return (
    <section className="border-t border-rule-strong pt-space-5 pb-space-8">
      <p className="fy-label">{kicker}</p>
      <h2 className="fy-h2 mt-space-2 mb-space-7">{title}</h2>
      {children}
    </section>
  );
}

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-space-4 border-t border-line py-space-5 md:grid-cols-[180px_minmax(0,1fr)] md:gap-space-5">
      <p className="fy-label md:pt-space-2">{title}</p>
      <div className="flex flex-wrap items-center gap-space-4">{children}</div>
    </div>
  );
}

export function DesignPage() {
  const [apiState, setApiState] = useState<"checking" | "ok" | "no-db" | "down">("checking");

  useEffect(() => {
    let cancelled = false;
    apiGet<{ ok: boolean; db: boolean }>("/health")
      .then((health) => {
        if (!cancelled) setApiState(health.db ? "ok" : "no-db");
      })
      .catch(() => {
        if (!cancelled) setApiState("down");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const apiStatus: Record<typeof apiState, { tone: StatusTone; label: string }> = {
    checking: { tone: "neutral", label: "Checking the API" },
    ok: { tone: "positive", label: "API and database reachable" },
    "no-db": { tone: "pending", label: "API up, database unreachable" },
    down: { tone: "danger", label: "API unreachable" },
  };
  const status = apiStatus[apiState];

  return (
    <main className="fy-root min-h-screen">
      <div className="mx-auto w-full max-w-page px-[max(5vw,16px)] py-space-7">
        <header className="flex flex-wrap items-start justify-between gap-space-5 pb-space-8">
          <div>
            <p className="fy-label">Fayed course platform</p>
            <h1 className="fy-display mt-space-2">Design system</h1>
            <p className="fy-intro mt-space-4 max-w-measure">
              Every colour token, the type scale and every component, in both themes. Square corners,
              green on the primary action only, no shadows.
            </p>
            <p className="mt-space-4">
              <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
            </p>
          </div>
          <ThemeToggle />
        </header>

        <Section kicker="Colour" title="One set of tokens, two themes.">
          <div className="grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {COLOUR_TOKENS.map((token) => (
              <div key={token.name} className="bg-surface p-space-4">
                <div
                  className="h-20 w-full border border-control"
                  style={{ background: `var(--${token.name})` }}
                  aria-hidden="true"
                />
                <p className="fy-ui mt-space-3">{token.name}</p>
                <p className="fy-small mt-space-1 text-muted">{token.usage}</p>
              </div>
            ))}
          </div>
          <div className="mt-space-5 bg-inverse p-space-5">
            <p className="fy-label" style={{ color: "var(--on-inverse-muted)" }}>
              Inverse band
            </p>
            <p className="fy-h3 mt-space-2" style={{ color: "var(--on-inverse)" }}>
              The one dark band on marketing pages.
            </p>
            <hr className="my-space-4 h-px border-0" style={{ background: "var(--rule-inverse)" }} />
            <p className="fy-body" style={{ color: "var(--on-inverse-muted)" }}>
              Secondary text on inverse sits at 7.3:1 or better in both themes.
            </p>
          </div>
        </Section>

        <Section kicker="Type" title="Instrument Sans, ten steps.">
          <div className="grid gap-space-7">
            {TYPE_STYLES.map((style) => (
              <div key={style.name} className="border-t border-line pt-space-4">
                <p className="fy-label">
                  {style.name} — {style.spec}
                </p>
                <p className={`fy-${style.name} mt-space-3 max-w-measure`}>{style.sample}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section kicker="Components" title="Every state, nothing hidden.">
          <h3 className="fy-h3 mb-space-4">Button</h3>
          <Row title="Primary">
            <Button>Enrol in the course</Button>
            <Button size="sm">Continue</Button>
          </Row>
          <Row title="Ghost">
            <Button variant="ghost">Watch the trailer</Button>
            <Button variant="ghost" size="sm">
              Preview lesson
            </Button>
          </Row>
          <Row title="Rolling label">
            <Button rollingLabel="Start today">Enrol in the course</Button>
          </Row>
          <Row title="Busy">
            <Button busy>Enrol in the course</Button>
            <Button variant="ghost" busy>
              Watch the trailer
            </Button>
          </Row>
          <Row title="Disabled">
            <Button disabled>Enrol in the course</Button>
            <Button variant="ghost" disabled>
              Watch the trailer
            </Button>
          </Row>
          <Row title="As a link">
            <Button href="https://example.com" target="_blank" rel="noreferrer">
              Open the syllabus
            </Button>
            <Button href="https://example.com" variant="ghost" aria-disabled="true">
              Unavailable
            </Button>
          </Row>
          <div className="grid gap-space-4 border-y border-line py-space-5 md:grid-cols-[180px_minmax(0,1fr)] md:gap-space-5">
            <p className="fy-label md:pt-space-2">Block</p>
            <div className="max-w-sm">
              <Button block rollingLabel="Start today">
                Enrol in the course
              </Button>
            </div>
          </div>

          <h3 className="fy-h3 mb-space-4 mt-space-8">Text link</h3>
          <Row title="Internal and external">
            <TextLink href="/design">Back to the style guide</TextLink>
            <TextLink href="https://example.com" target="_blank" rel="noreferrer">
              Read the syllabus
            </TextLink>
          </Row>

          <h3 className="fy-h3 mb-space-4 mt-space-8">Status badge</h3>
          <Row title="All four tones">
            {STATUS_TONES.map((entry) => (
              <StatusBadge key={entry.tone} tone={entry.tone}>
                {entry.label}
              </StatusBadge>
            ))}
          </Row>

          <h3 className="fy-h3 mb-space-4 mt-space-8">Field</h3>
          <div className="grid max-w-md gap-space-6 border-y border-line py-space-5">
            <Field label="Email address" type="email" placeholder="you@example.com" autoComplete="email" />
            <Field
              label="Mobile number"
              type="tel"
              placeholder="01xx xxx xxxx"
              help="We only use this to confirm your payment."
            />
            <Field
              label="Email address"
              type="email"
              defaultValue="not-an-email"
              error="Enter an email address we can reach you on."
            />
            <Field label="Voucher code" defaultValue="AUTUMN" disabled help="Applied at checkout." />
          </div>

          <h3 className="fy-h3 mb-space-4 mt-space-8">Accordion</h3>
          <Accordion items={ACCORDION_ITEMS} />
          <p className="fy-small mt-space-3 text-muted">
            Enter or space opens a row; arrow keys, home and end move between rows.
          </p>

          <h3 className="fy-h3 mb-space-4 mt-space-8">Theme toggle</h3>
          <Row title="Light and dark">
            <ThemeToggle />
            <span className="fy-small text-muted">
              Stored under “fy-theme”, set before first paint, 320ms colour cross-fade.
            </span>
          </Row>
        </Section>

        <footer className="border-t border-rule-strong py-space-5">
          <p className="fy-small text-muted">
            Foundation step: design system only. No auth, payments, video or data models yet.
          </p>
        </footer>
      </div>
    </main>
  );
}
