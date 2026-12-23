# Owner sign-in and setup: design reference

Reference only. Never import these files or copy their markup into `src`.
Open the PNGs for the look and the HTML for exact sizes. Phone is below 900px, desktop from 900px up.

This folder replaced `designs/auth/admin-sign-in.html`, which has been deleted. The "Admin" badge in that file is gone: nobody is signed in yet on these pages.

| Screen | Route and state | Files | States shown |
| --- | --- | --- | --- |
| 1 Sign in | `/admin/login`, password step | `1-sign-in-*` | dark |
| 2 Code | `/admin/login`, code step | `2-code-*` | wrong code, dark |
| 3 Recovery code | `/admin/login`, recovery step | `3-recovery-code-*` | wrong code, dark |
| 4 Password | `/admin/setup`, step 1 of 3 | `4-setup-password-*` | rules met, dark |
| 5 Authenticator | `/admin/setup`, step 2 of 3 | `5-setup-authenticator-*` | wrong code, QR open (phone), dark |
| 6 Recovery codes | `/admin/setup`, step 3 of 3 | `6-setup-recovery-codes-*` | box ticked, dark |

## When the files disagree

1. `client/src/styles/tokens.css` wins on colour.
2. The existing components in `client/src/components/auth/` win on fields, buttons, banners and notes, so these pages look like the student sign-in.
3. Where desktop and phone wording differ, use the desktop wording on both. Screen 5 is the exception (below).
4. Wrong recovery code: use the text under the field, as on phone, not the banner.
5. Submit buttons are disabled until the form can be sent. Some desktop pictures show them active.

## Screen 5 is different on phone, on purpose

Someone on a phone cannot scan a code shown on that same phone.

- Desktop: the QR code is on the page, with the key under it.
- Phone: "Open authenticator app" (the `otpauth://` link) comes first, then "Copy key" and "Show QR code". The QR opens in a bottom sheet, for people whose app is on another phone.

## Sample data

The code, key, QR and recovery codes in the pictures are made up.
