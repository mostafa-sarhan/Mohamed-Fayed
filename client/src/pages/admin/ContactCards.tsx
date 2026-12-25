import { useEffect, useState } from "react";
import { describeAccountError } from "../../features/admin/account-errors";
import {
  getSiteForEditing,
  putSettings,
  type SavedSettings,
  type SettingsSave,
} from "../../features/admin/site.api";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * The six accounts, in the order the footer draws them.
 *
 * Their names are names: Instagram is Instagram on an Arabic page, which is
 * also how the design writes them, so they are not in the dictionaries.
 */
const PLATFORMS = [
  { key: "INSTAGRAM", label: "Instagram" },
  { key: "TIKTOK", label: "TikTok" },
  { key: "YOUTUBE", label: "YouTube" },
  { key: "FACEBOOK", label: "Facebook" },
  { key: "X", label: "X" },
  { key: "LINKEDIN", label: "LinkedIn" },
] as const;

const REPLY_TIMES = ["FEW_HOURS", "WITHIN_24_HOURS", ""] as const;

/**
 * Where students reach the owner, how they pay, and whether they may join.
 *
 * Saved together rather than field by field. These settings are read as a
 * group by the site — the footer draws the socials, the join buttons read
 * whether sign-ups are open and which payment ways exist — and a half-applied
 * change is a site that contradicts itself in public.
 */
export function ContactCards() {
  const { t } = useI18n();
  const words = t.admin.settings;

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
          address: site.settings.address,
          instapayHandle: site.settings.instapayHandle,
          replyTime: site.settings.replyTime,
          isRegistrationOpen: site.settings.isRegistrationOpen,
          isCardPaymentOn: site.settings.isCardPaymentOn,
          isInstapayOn: site.settings.isInstapayOn,
          // Only what has a box on this page. A row nobody can see or change
          // here must never be able to stop the save.
          socials: PLATFORMS.flatMap(({ key }) => {
            const url = site.settings.socials.find((s) => s.platform === key)?.url.trim() ?? "";
            return url === "" || url === "#" ? [] : [{ platform: key, url }];
          }),
        });
      } catch (thrown) {
        if (alive)
          setProblem(
            describeAccountError(thrown, t.admin.errors).message ?? t.admin.errors.generic,
          );
      }
    })();

    return () => {
      alive = false;
    };
  }, [t.admin.errors]);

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

    const whatsappNumber = internationalNumber(draft.whatsappNumber ?? "");
    if (whatsappNumber === undefined) {
      setProblem(words.contact.badWhatsapp);
      return;
    }

    // Named, because there are six boxes.
    const wrong = draft.socials.filter(
      (social) => !social.url.toLowerCase().startsWith("https://"),
    );
    if (wrong.length > 0) {
      const names = wrong.map(
        (social) => PLATFORMS.find((p) => p.key === social.platform)?.label ?? social.platform,
      );
      setProblem(words.socials.badUrls(names.join(words.socials.and)));
      return;
    }

    setSaving(true);
    try {
      const answer = await putSettings({
        ...draft,
        whatsappNumber,
        supportEmail: emptyToNull(draft.supportEmail),
        instapayHandle: emptyToNull(draft.instapayHandle),
      });
      setSettings(answer);
      change((current) => ({ ...current, whatsappNumber: answer.whatsappNumber }));
      setSaved(true);
    } catch (thrown) {
      setProblem(describeAccountError(thrown, t.admin.errors).message ?? words.failed);
    } finally {
      setSaving(false);
    }
  }

  if (draft === null) {
    return (
      <p className="text-[14px] text-muted">{problem === null ? words.loading : problem}</p>
    );
  }

  return (
    <>
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="m-0 text-[17px] font-semibold text-ink">{words.contact.title}</h2>
        <p className="mt-1.5 text-[14px] text-muted">{words.contact.description}</p>

        <div className="mt-5 grid gap-4">
          <Field
            id="whatsapp"
            label={words.contact.whatsapp}
            placeholder={words.contact.whatsappPlaceholder}
            hint={words.contact.whatsappHint}
            value={draft.whatsappNumber ?? ""}
            onChange={(whatsappNumber) => change((c) => ({ ...c, whatsappNumber }))}
          />
          <Field
            id="support-email"
            label={words.contact.email}
            placeholder={words.contact.emailPlaceholder}
            type="email"
            value={draft.supportEmail ?? ""}
            onChange={(supportEmail) => change((c) => ({ ...c, supportEmail }))}
          />

          {/*
            * The address, in each language, and both optional.
            *
            * Two boxes rather than one, because this appears on an Arabic
            * page and an English one and a single box would put the wrong
            * script on one of them. Either may be left empty: an empty one
            * draws nothing on that language's page, which is how an owner
            * who does not want an address published says so.
            */}
          {(["en", "ar"] as const).map((which) => (
            <Field
              key={which}
              id={`address-${which}`}
              label={which === "en" ? words.contact.addressEn : words.contact.addressAr}
              {...(which === "en" ? { hint: words.contact.addressHint } : {})}
              value={draft.address[which]}
              onChange={(value) =>
                change((c) => ({ ...c, address: { ...c.address, [which]: value } }))
              }
            />
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="m-0 text-[17px] font-semibold text-ink">{words.instapay.title}</h2>
        <p className="mt-1.5 text-[14px] text-muted">{words.instapay.description}</p>

        <div className="mt-5 grid gap-4">
          <Field
            id="instapay"
            label={words.instapay.address}
            placeholder={words.instapay.addressPlaceholder}
            value={draft.instapayHandle ?? ""}
            onChange={(instapayHandle) => change((c) => ({ ...c, instapayHandle }))}
          />

          <div className="grid gap-1.5">
            <label htmlFor="reply-time" className="text-[13px] font-semibold text-ink">
              {words.instapay.replyTime}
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
                <option key={choice} value={choice}>
                  {replyTimeName(choice, words.instapay)}
                </option>
              ))}
            </select>
            <span id="reply-time-hint" className="text-[13px] text-muted">
              {words.instapay.replyTimeHint}
            </span>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="m-0 text-[17px] font-semibold text-ink">{words.socials.title}</h2>
        <p className="mt-1.5 text-[14px] text-muted">{words.socials.description}</p>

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
        <h2 className="m-0 text-[17px] font-semibold text-ink">{words.open.title}</h2>
        <p className="mt-1.5 text-[14px] text-muted">{words.open.description}</p>

        <div className="mt-5 grid gap-3">
          <Toggle
            label={words.open.joining}
            detail={words.open.joiningHint}
            on={draft.isRegistrationOpen}
            onChange={(isRegistrationOpen) => change((c) => ({ ...c, isRegistrationOpen }))}
          />
          <Toggle
            label={words.open.card}
            detail={words.open.cardHint}
            on={draft.isCardPaymentOn}
            onChange={(isCardPaymentOn) => change((c) => ({ ...c, isCardPaymentOn }))}
          />
          <Toggle
            label={words.open.instapay}
            detail={words.open.instapayHint}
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
              {words.open.noWayToPay}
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
          {saving ? t.admin.common.saving : words.saveContact}
        </button>
        <p role="status" className="m-0 min-h-5 text-[13px] text-ok">
          {saved && !saving ? words.saved : "\u00A0"}
        </p>
      </div>
    </>
  );
}

/** The chosen reply time, in whichever language the page is being read in. */
function replyTimeName(
  choice: (typeof REPLY_TIMES)[number],
  words: { fewHours: string; within24: string; noTime: string },
): string {
  switch (choice) {
    case "FEW_HOURS":
      return words.fewHours;
    case "WITHIN_24_HOURS":
      return words.within24;
    case "":
      return words.noTime;
  }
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
      {/* A number, an address or a handle: Latin whatever the page is set
          in, and `dir="auto"` leaves an empty box to the page. */}
      <input
        dir="auto"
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

/**
 * The number as wa.me needs it: "01012345678" is what an Egyptian writes, and
 * "+201012345678" is what is saved. Null for an empty box, undefined for
 * something that is not a number.
 */
function internationalNumber(typed: string): string | null | undefined {
  const bare = typed.replace(/[\s().-]/gu, "");
  if (bare === "") return null;
  const number = bare.replace(/^00/u, "+").replace(/^0(?=1\d{9}$)/u, "+20").replace(/^20(?=1\d{9}$)/u, "+20");
  return /^\+[1-9]\d{6,14}$/u.test(number) ? number : undefined;
}
