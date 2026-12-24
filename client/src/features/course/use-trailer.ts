import { useEffect, useState } from "react";
import { getSite } from "../home/site.api";

/** The trailer, and the still that stands in for it. */
export type Trailer = {
  src: string | null;
  poster: string | null;
  /** False until the site has answered, so nothing is drawn too early. */
  known: boolean;
};

/**
 * The trailer the home page shows, for the course page to borrow.
 *
 * It is the same film and the same still, read from the same public
 * `/api/site` the home page reads — not a second upload the owner would have
 * to remember to keep in step. The server sends `max-age=60`, so on a reader
 * who arrived from the home page this costs no request at all.
 *
 * Both halves are optional and each means something different. A film and a
 * still is a door you can press. A still alone is a picture, and the course
 * page draws it with nothing to press, because a play button over a film
 * that does not exist is a promise the page cannot keep. Neither, and the
 * page shows no films section at all rather than an empty frame.
 */
export function useTrailer(): Trailer {
  const [trailer, setTrailer] = useState<Trailer>({ src: null, poster: null, known: false });

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const site = await getSite(controller.signal);
        setTrailer({
          src: site.home.trailerSrc,
          poster: site.home.trailerPosterSrc,
          known: true,
        });
      } catch {
        /*
         * Known, with nothing in it.
         *
         * A failed request is not "wait and see": leaving `known` false would
         * hold the films section in a loading state for ever. The honest
         * answer is that this page has no trailer to show, which draws
         * nothing — the same as an owner who has not uploaded one.
         */
        setTrailer({ src: null, poster: null, known: true });
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  return trailer;
}
