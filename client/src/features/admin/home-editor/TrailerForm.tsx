import { useRef } from "react";
import { homeContent } from "../../home/default-content";
import { useI18n } from "../../../i18n/useI18n";
import type { FileState, HomeSave } from "../site.api";
import { Drop, FileInput, FilmState, FilmThumb, Problem, TextButton } from "./pieces";
import { sentFilm } from "./rows";
import { useUpload } from "./useUpload";

type Home = HomeSave["home"];

const NO_FILM: FileState = {
  fileId: null,
  src: null,
  posterSrc: null,
  state: "ready",
  percent: 100,
};

/** The trailer: the first thing on the page, and so the first thing here. */
export function TrailerForm({
  home,
  change,
  say,
}: {
  home: Home;
  change: (make: (home: Home) => Home) => void;
  say: (text: string) => void;
}) {
  const { t, lang } = useI18n();
  const words = t.admin.home.opening;
  const input = useRef<HTMLInputElement>(null);
  const still = useUpload("poster", (result, file) => {
    change((now) => ({
      ...now,
      trailerPosterAssetId: result.assetId,
      trailerPosterSrc: URL.createObjectURL(file),
    }));
    say(t.admin.home.upload.done);
  });

  const has = home.trailerAssetId !== null;
  const shown: FileState = {
    ...home.trailer,
    posterSrc:
      home.trailerPosterSrc ??
      home.trailer.posterSrc ??
      (has ? null : homeContent(lang).trailer.poster),
  };

  return (
    <div>
      <div className="mb-3 flex items-center gap-4">
        <FilmThumb film={shown} className="h-[84px] w-[132px] flex-none rounded-xl" />
        <div className="min-w-0">
          <p className="m-0 text-[15px] font-semibold text-ink">{words.trailer}</p>
          <p className="m-0 mt-0.5 text-[14px] leading-snug text-muted">
            {has ? words.trailerOn : words.trailerNone}
          </p>
          <div className="mt-0.5 flex flex-wrap gap-x-4">
            <TextButton onClick={() => input.current?.click()}>{words.still}</TextButton>
            {has ? (
              <TextButton
                onClick={() =>
                  change((now) => ({ ...now, trailerAssetId: null, trailer: NO_FILM }))
                }
              >
                {words.remove}
              </TextButton>
            ) : null}
          </div>
        </div>
      </div>
      <Problem text={still.problem} />
      <FileInput slot="poster" label={words.still} inputRef={input} onFile={still.send} />

      <Drop
        slot="trailer"
        label={has ? words.replace : words.upload}
        onUploaded={(result, file) => {
          change((now) => ({
            ...now,
            trailerAssetId: result.assetId,
            trailer: sentFilm(result, file),
          }));
          say(t.admin.home.upload.done);
        }}
      />
      <FilmState film={home.trailer} />
    </div>
  );
}
