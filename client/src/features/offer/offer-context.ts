import { createContext } from "react";
import type { PublicOffer } from "./offer.api";

/**
 * The price, shared by everything that says it out loud.
 *
 * Its own file so `OfferProvider.tsx` exports a component and nothing else,
 * which is what keeps fast refresh working — the same split as `AuthProvider`
 * and `useAuth`.
 *
 * `null` means "not known yet", and every reader treats it the same way: keep
 * the space, say nothing. A price is the one number on this site that must
 * never be guessed at.
 */
export const OfferContext = createContext<PublicOffer | null>(null);
