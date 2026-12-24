import { useI18n } from "../../i18n/useI18n";
import type { PaySettings } from "./use-pay-settings";

/**
 * The owner's own ways of being reached, for when there is nothing to sell.
 *
 * Only what is in the dashboard Settings: no address is written into this
 * file, and one that is not filled in is not drawn. With neither filled in
 * there is no row at all.
 */
export function Reach({ settings }: { settings: PaySettings }) {
  const { t } = useI18n();
  if (settings.whatsappHref === null && settings.emailHref === null) return null;

  return (
    <div className="cs-reach">
      {settings.whatsappHref === null ? null : (
        <a href={settings.whatsappHref} target="_blank" rel="noreferrer noopener">
          {t.join.notNow.onWhatsApp}
        </a>
      )}
      {settings.emailHref === null ? null : (
        <a href={settings.emailHref}>{t.join.notNow.byEmail}</a>
      )}
    </div>
  );
}
