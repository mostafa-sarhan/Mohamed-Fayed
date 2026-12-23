# Students: design reference

Reference only. Never import these files or copy their markup into `src`.
Phone is below 900px, desktop from 900px up. The frame around the page already exists: do not rebuild it from these files.

| Files | What |
| --- | --- |
| `1-students-*` | The list, with filters and search |
| `2-student-*` | One student: enrolled and flagged, unpaid, suspended |
| `3-suspend-*` | The suspend dialog |

## Where the pictures are wrong

1. **Flagged means more than 3 different devices in 30 days** (4 or more), signed in or refused.
2. **The warning is softer.** Clearing cookies or a private window also looks like a new device. Text: "5 different devices and 7 refused sign-ins in 30 days. This account may be shared."
3. **No Undo** in the messages that appear after an action. Suspending is undone with "Lift suspension".
4. **"Reset devices" asks for confirmation** and says what it does: signs the student out everywhere and lets them sign in on new devices without the 7-day wait.
5. **An unpaid student has a "Grant access" button.** It opens a dialog (below) instead of acting at once.
6. **The Payments count in the sidebar stays out** until the Payments stage.
7. Show "Email not confirmed" next to the email when that is the case.

## Not drawn: Grant access

Same dialog as "Suspend". It asks how the student got access:

- **Paid by InstaPay**: amount in EGP (starts with the course price when there is one) and the InstaPay reference number.
- **Free access**: no amount, optional note.

Enrolled students get a quiet "Remove access" action in the Access card. It asks for confirmation and a reason, and says that the payment record stays.

## New colours

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--warn` | `#B54708` | `#FDB022` | Flagged, cooldown, the warning text |
| `--warn-bg` | `#FFFAEB` | `rgba(253,176,34,.12)` | Their background |

## States not drawn

Loading, no students yet, no results for a search or filter, an error with "Try again", and a student who does not exist. Keep them plain and in the same style.

People, dates and amounts in the pictures are samples.
