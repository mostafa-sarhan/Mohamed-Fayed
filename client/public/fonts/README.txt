Instrument Sans — variable weight 400-700, Latin, woff2.
IBM Plex Sans Arabic — 400, 500 and 600, Arabic subset, woff2.

Licences
--------
IBM Plex Sans Arabic: SIL Open Font License 1.1. The full text is in
IBMPlexSansArabic-OFL.txt beside these files, and must stay with them.
Copyright 2017 IBM Corp., with Reserved Font Name "Plex".

Instrument Sans: SIL Open Font License 1.1, Copyright 2022 The Instrument
Sans Project Authors.

The Arabic files
----------------
These three carry the Arabic ranges only. Latin text on an Arabic page — an
email address, a price, "Bonus" — falls through to Instrument Sans, the next
family in the stack, which is the face the rest of the site is set in. That is
deliberate: it keeps one Latin face across both languages and keeps these
files to about 35 KB each.

Declared in src/styles/globals.css and used only under html[lang="ar"], so an
English visitor never downloads them. index.html preloads the 400 weight when
the address is an Arabic one.

The Latin files
---------------
Shipped as woff2 rather than the ttf they arrived as, and with the width axis
pinned. Both together took the preloaded face from 190 KB to 46 KB, 76% off,
with all 343 glyphs and the whole 400-700 weight range kept — the site sets
text at 400, 500, 600 and 700, so the weight axis stays variable.

The width axis went because nothing on this site or in the dashboard sets
font-stretch or font-variation-settings; it was a second axis of outline data
being downloaded on every page to be left at its default.

To rebuild either from an original ttf:

  pip install fonttools brotli
  python - <<'END'
  from fontTools.ttLib import TTFont
  from fontTools.varLib.instancer import instantiateVariableFont
  f = TTFont("InstrumentSans-Variable.ttf")
  instantiateVariableFont(f, {"wdth": 100}, inplace=True, updateFontNames=False)
  f.flavor = "woff2"
  f.save("InstrumentSans-Variable.woff2")
  END
