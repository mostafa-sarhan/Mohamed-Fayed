import type { PageKey } from "../../routes/paths";

/**
 * One policy, as the page needs it.
 *
 * The three documents differ in three ways and no more: which words they
 * carry, what is drawn beside the heading, and which tab is current. The page
 * component takes this and knows nothing else about them.
 */
export type PolicyDoc = {
  /** Which of the three, and so which route and which tab. */
  page: Extract<PageKey, "refund" | "terms" | "privacy">;
  /** The tab, the browser title and the shared link. */
  title: string;
  heading: string;
  subtitle: string;
  description: string;
  /** The one thing that explains the page, beside the heading. */
  aside: React.ReactNode;
  /** The index and the sections, in reading order. */
  answers: { id: string; question: string; answer: string }[];
};
