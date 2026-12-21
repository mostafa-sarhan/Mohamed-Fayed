import { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

/**
 * Reads the `token` from the address, then takes it out of the address.
 *
 * A one-time link is a credential for as long as it is unused, and leaving it
 * in the URL leaves it in three places it does not belong: the browser's
 * history, where it outlives the tab; the `Referer` header of anything this
 * page goes on to request; and whatever a screenshot or a pasted "look at this
 * page" link carries. None of that matters once the token has been spent, and
 * all of it matters in the seconds before.
 *
 * So it is captured on the first render and the address is rewritten on the
 * first effect — a replacing navigation, which is `history.replaceState`
 * underneath, so no new entry is pushed and the one that is there loses the
 * token. The value this returns is the captured one and does not change when
 * the address does.
 *
 * Returns null when there was no token, which the pages treat exactly as they
 * treat one that does not work: a link with no token is a broken link.
 */
export function useLinkToken(): string | null {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  // The initialiser runs once, before the effect below rewrites anything.
  const [token] = useState(() => params.get("token"));

  useEffect(() => {
    if (!params.has("token")) return;

    const remaining = new URLSearchParams(params);
    remaining.delete("token");
    const search = remaining.toString();

    void navigate(
      { pathname: location.pathname, search: search ? `?${search}` : "" },
      // Replace, so the entry carrying the token is the one that goes. State
      // is carried across because a page may have been sent here with some.
      { replace: true, state: location.state as unknown },
    );
  }, [params, navigate, location.pathname, location.state]);

  return token;
}
