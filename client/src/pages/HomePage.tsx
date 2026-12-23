import { useEffect } from "react";
import { useI18n } from "../i18n/useI18n";
import { SECTION_IDS } from "../routes/sections";

/**
 * The home page is empty until its sections are built. The anchors stay so
 * the links in the chrome scroll somewhere and the active-section highlight
 * has something to watch.
 *
 * Its title is the brand on its own — no "page — brand", because this is the
 * page the brand names. It is still set from the dictionary rather than left
 * to the one in index.html, which is Latin: an Arabic page should say
 * "محمد فايد" in the tab.
 */
export function HomePage() {
  const { t } = useI18n();
  const brand = t.common.brand;

  useEffect(() => {
    const previous = document.title;
    document.title = brand;
    return () => {
      document.title = previous;
    };
  }, [brand]);

  return (
    <>
      {SECTION_IDS.map((id) => (
        <section key={id} id={id} />
      ))}
    </>
  );
}
