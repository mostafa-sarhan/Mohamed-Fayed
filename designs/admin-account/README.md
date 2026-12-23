# Dashboard frame and Account page: design reference

Reference only. Never import these files or copy their markup into `src`.
Phone is below 900px, desktop from 900px up.

| Files | What |
| --- | --- |
| `1-account-*` | The dashboard frame (sidebar, top bar) and the Account page |
| `2-change-password-*` | The dialog: centred on desktop, a bottom sheet on phone |
| `3-menu-phone` | The sidebar as a drawer on phone |

## Where the pictures are wrong

The pictures were drawn before the server. Follow this list instead.

1. **Name and email are read only.** There is no endpoint that changes them. Show them as text, not as inputs.
2. **"Google Authenticator" becomes "Authenticator app".** The server does not know which app is used.
3. **The code is asked for at every sign-in**, not only on a new device. Text: "A 6-digit code from your phone every time you sign in."
4. **No city on devices.** The server does not store one. Show: "Signed in 21 Dec · active 2 hours ago".
5. **No Undo.** None of these actions can be undone.
6. **The new password field has Show**, using the existing `PasswordField`.
7. **Only sections that work appear in the sidebar.** For now that is Account. Student search, the Payments count and the other sections come with their own stages.

## Not drawn

"Move to a new phone", "Make new codes" and the confirmation for "Sign out everywhere else" use the same dialog as "Change password": same width, header, close button, fields and button row, and the same bottom sheet on phone. Reuse the setup screens' QR, key, code field and recovery-code list inside them.

## New colours

Add only these to `client/src/styles/tokens.css` and `tailwind.config.ts`. Everything else already exists.

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--canvas` | `#F3F3F1` | `#0A0A09` | Behind the panel and the phone page |
| `--soft` | `#F8F8F6` | `#161614` | The authenticator row |
| `--ok` | `#067647` | `#47CD89` | "On" text and dot |
| `--ok-bg` | `#ECFDF3` | `rgba(71,205,137,.12)` | "On" background |
| `--overlay` | `rgba(17,17,16,.32)` | `rgba(0,0,0,.6)` | Behind dialogs and the drawer |

`--scrim` in the HTML files is this overlay. The site's own `--scrim` is a different colour with a different job, so do not reuse or change it.

Names, dates and devices in the pictures are samples.
