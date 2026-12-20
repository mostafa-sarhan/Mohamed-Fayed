import { SECTION_IDS } from "../components/layout/nav-links";

/** The enrol buttons point here; it has no section of its own yet. */
const SECTION_ANCHORS = [...SECTION_IDS, "pricing"] as const;

/**
 * The home page is empty until its sections are built. The anchors stay so the
 * nav links scroll somewhere and the active-section logic has something to watch.
 */
export function HomePage() {
  return (
    <>
      {SECTION_ANCHORS.map((id) => (
        <section key={id} id={id} />
      ))}
    </>
  );
}
