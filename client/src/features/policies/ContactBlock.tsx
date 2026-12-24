import { useI18n } from "../../i18n/useI18n";
import { useContactDetails } from "../home/use-site-settings";

/**
 * "Still have a question?" — the owner's own details, under every policy.
 *
 * Three rows in the design, and each appears only once it has something in
 * it. With none of them filled in the block is not drawn at all: a heading
 * saying "write to us" over an empty table is worse than no invitation, and
 * three labels with blanks beside them read as a page that is broken rather
 * than as a site that has not been set up yet. The same rule the footer's
 * social row already follows.
 *
 * The two details come from `use-site-settings`, which is where the footer
 * reads them from as well — one place that turns a saved setting into a
 * link, so the policy block and the footer cannot come to different
 * conclusions about the same number.
 *
 * The address joined them when the home page editor landed, and took the
 * single line its row was left waiting for. Like the other two it is drawn
 * only when it has something in it, and like the other two it is read per
 * language: an address given in English only does not appear on the Arabic
 * page.
 */
export function ContactBlock() {
  const { t } = useI18n();
  const { whatsappNumber, whatsappHref, supportEmail, emailHref, address } = useContactDetails();
  const words = t.policies.contact;

  const rows = [
    {
      key: "phone",
      label: words.phone,
      value: whatsappNumber,
      action:
        whatsappHref === null
          ? null
          : { href: whatsappHref, label: words.whatsapp, external: true },
    },
    {
      key: "email",
      label: words.email,
      value: supportEmail,
      action:
        emailHref === null ? null : { href: emailHref, label: words.sendEmail, external: false },
    },
    {
      key: "address",
      label: words.address,
      value: address,
      action: null,
    },
  ].filter((row): row is typeof row & { value: string } => row.value !== null);

  if (rows.length === 0) return null;

  return (
    <section className="pl-wide">
      <div className="pl-contact">
        <div>
          <h2>{words.heading}</h2>
          <p>{words.lead}</p>
        </div>

        <dl>
          {rows.map((row) => (
            <div key={row.key}>
              <dt>{row.label}</dt>
              {/* A number and an address are read left to right, inside an
                  Arabic line that is not. */}
              <dd>
                <bdi>{row.value}</bdi>
              </dd>
              {row.action === null ? (
                <span />
              ) : (
                <a
                  href={row.action.href}
                  {...(row.action.external
                    ? { target: "_blank", rel: "noreferrer noopener" }
                    : {})}
                >
                  {row.action.label}
                </a>
              )}
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
