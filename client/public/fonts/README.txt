IBM Plex Sans Arabic — 400, 500 and 600, Arabic subset, woff2.

Licence: SIL Open Font License 1.1. The full text is in
IBMPlexSansArabic-OFL.txt beside these files, and must stay with them.
Copyright 2017 IBM Corp., with Reserved Font Name "Plex".

These three files carry the Arabic ranges only. Latin text on an Arabic page
— an email address, a price, "Bonus" — falls through to Instrument Sans, the
next family in the stack, which is the face the rest of the site is set in.
That is deliberate: it keeps one Latin face across both languages and keeps
these files to about 35 KB each.

Declared in src/styles/globals.css and used only under html[lang="ar"], so an
English visitor never downloads them. index.html preloads the 400 weight when
the address is an Arabic one.
