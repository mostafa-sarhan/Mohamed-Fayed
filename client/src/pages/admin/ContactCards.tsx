import { useEffect, useState } from "react";
import { describeAccountError } from "../../features/admin/account-errors";
import {
  getSiteForEditing,
  putSettings,
  type SavedSettings,
  type SettingsSave,
} from "../../features/admin/site.api";

const PLATFORMS = [
  { key: "INSTAGRAM", label: "Instagram" },
  { key: "TIKTOK", label: "TikTok" },
  { key: "YOUTUBE", label: "YouTube" },
  { key: "FACEBOOK", label: "Facebook" },
  { key: "X", label: "X" },
  { key: "LINKEDIN", label: "LinkedIn" },
] as const;

const REPLY_TIMES = [
  { key: "FEW_HOURS", label: "A few hours" },
  { key: "WITHIN_24_HOURS", label: "Within 24 hours" },
  { key: "", label: "Do not show a time" },
] as const;

/**
 * Where students reach the owner, how they pay, and whether they may join.
 *
 * Saved together rather than field by field. These settings are read as a
 * group by the site — the footer draws the socials, the join buttons read
 * whether sign-ups are open and which payment ways exist — and a half-applied
 * change is a site that contradicts itself in public.
 */
export function ContactCards() {
  const [settings, setSettings] = useState<SavedSettings | null>(null);
  const [draft, setDraft] = useState<SettingsSave | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;

    void (async () => {
      try {
        const site = await getSiteForEditing();
        if (!alive) return;
        setSettings(site.settings);
        setDraft({
          whatsappNumber: site.settings.whatsappNumber,
          supportEmail: site.settings.supportEmail,
          instapayHandle: site.settings.instapayHandle,
          replyTime: site.settings.replyTime,
          isRegistrationOpen: site.settings.isRegistrationOpen,
          isCardPaymentOn: site.settings.isCardPaymentOn,
          isInstapayOn: site.settings.isInstapayOn,
          /*
           * A row with no address is not a link.
           *
           * The seed makes one row per platform so the order is already
           * decided, each with an empty address. Carrying those into the
           * draft would put empty strings through the https check and
           * refuse to save a page the owner has not touched.
           */
          socials: site.settings.socials
            .filter((s) => s.url.trim() !== "")
            .map((s) => ({ platform: s.platform, url: s.url })),
        });
      } catch (thrown) {
        if (alive) setProblem(describeAccountError(thrown).message ?? "Something went wrong.");
      }
    })();

    return () => {
      alive = false;
    };
  }, []);

  function change(make: (current: SettingsSave) => SettingsSave): void {
    setDraft((current) => (current === null ? current : make(current)));
    setSaved(false);
    setProblem(null);
  }

  /** One platform's address, or nothing. An empty box removes the link. */
  function urlFor(platform: string): string {
    return draft?.socials.find((s) => s.platform === platform)?.url ?? "";
  }

  function setUrl(platform: string, url: string): void {
    change((current) => {
      const rest = current.socials.filter((s) => s.platform !== platform);
      // An empty box is not an empty link: it means this account is not
      // shown, and the footer leaves the icon out rather than linking nowhere.
      return url.trim() === ""
        ? { ...current, socials: rest }
        : { ...current, socials: [...rest, { platform, url: url.trim() }] };
    });
  }

  async function save(): Promise<void> {
    if (draft === null) return;

    // Named, because there are six boxes and "a social link" is not an
    // address. The seed fills these with "#", so this is the first thing a
    // new owner meets here.
    const wrong = draft.socials.filter(
      (social) => !social.url.toLowerCase().startsWith("https://"),
    );
    if (wrong.length > 0) {
      const names = wrong.map(
        (social) => PLATFORMS.find((p) => p.key === social.platform)?.label ?? social.platform,
      );
      setProblem(
        `${names.join(" and ")} must be a full address starting with https://, or empty.`,
      );
      return;
    }

    setSaving(true);
    try {
      const answer = await putSettings({
        ...draft,
        whatsappNumber: emptyToNull(draft.whatsappNumber),
        supportEmail: emptyToNull(draft.supportEmail),
        instapayHandle: emptyToNull(draft.instapayHandle),
      });
      setSettings(answer);
      setSaved(true);
    } catch (thrown) {
      setProblem(describeAccountError(thrown).message ?? "That didn’t save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  if (draft === null) {
    return (
      <p className="text-[14px] text-muted">{problem === null ? "Loading…" : problem}</p>
    );
  }

  return (
    <>
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="m-0 text-[17px] font-semibold text-ink">WhatsApp and email</h2>
        <p className="mt-1.5 text-[14px] text-muted">Where students reach you.</p>

        <div className="mt-5 grid gap-4">
          <Field
            id="whatsapp"
            label="WhatsApp number"
            placeholder="+20 10 1234 5678"
            hint="In international form, with the country code. That is the only form wa.me understands."
            value={draft.whatsappNumber ?? ""}
            onChange={(whatsappNumber) => change((c) => ({ ...c, whatsappNumber }))}
          />
          <Field
            id="support-email"
            label="Support email"
            placeholder="hello@yourdomain.com"
            type="email"
            value={draft.supportEmail ?? ""}
            onChange={(supportEmail) => change((c) => ({ ...c, supportEmail }))}
          />
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="m-0 text-[17px] font-semibold text-ink">InstaPay</h2>
        <p className="mt-1.5 text-[14px] text-muted">Sent to the student on WhatsApp.</p>

        <div className="mt-5 grid gap-4">
          <Field
            id="instapay"
            label="InstaPay address"
            placeholder="name@instapay"
            value={draft.instapayHandle ?? ""}
            onChange={(instapayHandle) => change((c) => ({ ...c, instapayHandle }))}
          />

          <div className="grid gap-1.5">
            <label htmlFor="reply-time" className="text-[13px] font-semibold text-ink">
              What you usually reply in
            </label>
            <select
              id="reply-time"
              aria-describedby="reply-time-hint"
              value={draft.replyTime ?? ""}
              onChange={(event) =>
                change((c) => ({
                  ...c,
                  replyTime:
                    event.target.value === ""
                      ? null
                      : (event.target.value as "FEW_HOURS" | "WITHIN_24_HOURS"),
                }))
              }
              className="h-11 rounded-xl border border-line bg-bg px-3 text-[14px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {REPLY_TIMES.map((choice) => (
                <option key={choice.key} value={choice.key}>
                  {choice.label}
                </option>
              ))}
            </select>
            <span id="reply-time-hint" className="text-[13px] text-muted">
              A promise you cannot keep is worse than none, so one of these is “do not show a
              time”.
            </span>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="m-0 text-[17px] font-semibold text-ink">Social links</h2>
        <p className="mt-1.5 text-[14px] text-muted">An empty one is hidden from the footer.</p>

        <div className="mt-5 grid gap-4">
          {PLATFORMS.map((platform) => (
            <Field
              key={platform.key}
              id={`social-${platform.key.toLowerCase()}`}
              label={platform.label}
              placeholder={`https://${platform.label.toLowerCase()}.com/…`}
              value={urlFor(platform.key)}
              onChange={(url) => setUrl(platform.key, url)}
            />
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="m-0 text-[17px] font-semibold text-ink">Open or closed</h2>
        <p className="mt-1.5 text-[14px] text-muted">
          For a pause, without taking the site down.
        </p>

        <div className="mt-5 grid gap-3">
          <Toggle
            label="New students can join"
            detail="When off, the join buttons say the course is closed."
            on={draft.isRegistrationOpen}
            onChange={(isRegistrationOpen) => change((c) => ({ ...c, isRegistrationOpen }))}
          />
          <Toggle
            label="Card payment"
            detail="When off, only InstaPay shows."
            on={draft.isCardPaymentOn}
            onChange={(isCardPaymentOn) => change((c) => ({ ...c, isCardPaymentOn }))}
          />
          <Toggle
            label="InstaPay"
            detail="When off, only card shows."
            on={draft.isInstapayOn}
            onChange={(isInstapayOn) => change((c) => ({ ...c, isInstapayOn }))}
          />

          {/*
            Both off leaves a student with nothing to press. Said here rather
            than refused, because closing both for an afternoon is a real
            thing an owner might mean to do.
          */}
          {!draft.isCardPaymentOn && !draft.isInstapayOn ? (
            <p role="status" className="m-0 text-[13px] text-warn">
              With both off there is no way to pay, so the join buttons will say the course is
              closed.
            </p>
          ) : null}
        </div>
      </section>

      {problem === null ? null : (
        <p role="alert" className="m-0 text-[14px] text-danger">
          {problem}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={saving || settings === null}
          onClick={() => void save()}
          className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-[13px] font-semibold text-bg transition-opacity duration-200 hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50 nav:h-[38px]"
        >
          {saving ? "Saving…" : "Save contact details"}
        </button>
        <p role="status" className="m-0 min-h-5 text-[13px] text-ok">
          {saved && !saving ? "Saved." : "\u00A0"}
        </p>
      </div>
    </>
  );
}

const emptyToNull = (value: string | null): string | null =>
  value === null || value.trim() === "" ? null : value.trim();

function Field({
  id,
  label,
  placeholder,
  hint,
  type = "text",
  value,
  onChange,
}: {
  id: string;
  label: string;
  placeholder?: string;
  hint?: string;
  type?: string;
  value: string;
  onChange: (next: string) => void;
}) {
  /*
   * The hint sits outside the `<label>`, pointed at by `aria-describedby`.
   *
   * Inside it, the box's name would be the label and the hint run together —
   * "WhatsApp number In international form, with the country code. That is
   * the only form wa.me understands." — which is a sentence, not a name.
   */
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold text-ink">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        aria-describedby={hint === undefined ? undefined : `${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 rounded-xl border border-line bg-bg px-3 text-[14px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      />
      {hint === undefined ? null : (
        <span id={`${id}-hint`} className="text-[13px] text-muted">
          {hint}
        </span>
      )}
    </div>
  );
}

function Toggle({
  label,
  detail,
  on,
  onChange,
}: {
  label: string;
  detail: string;
  on: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl bg-chip p-4">
      <div>
        <p className="m-0 text-[14px] font-semibold text-ink">{label}</p>
        <p className="mt-0.5 text-[13px] text-muted">{detail}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => onChange(!on)}
        className={`relative inline-flex h-6 w-11 flex-none items-center rounded-full transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
          on ? "bg-ink" : "bg-line"
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute h-[18px] w-[18px] rounded-full bg-surface transition-[inset-inline-start] duration-200 ${
            on ? "start-[23px]" : "start-[3px]"
          }`}
        />
      </button>
    </div>
  );
}
