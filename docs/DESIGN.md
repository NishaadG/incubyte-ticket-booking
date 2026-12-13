# Design brief

Decided in the design session on 13 Dec (ASSUMPTIONS #38). Every screen follows this.

## Direction

**Clean and light, with one coral accent.** Calm, businesslike surfaces; colour comes from the coral accent and from each event's category gradient, nowhere else.

## Colour

| Role | Value | Use |
|---|---|---|
| Page background | `slate-50` | Behind everything |
| Surfaces | `white`, `slate-200` border, `shadow-sm` | Cards, forms, dialogs |
| Text | `slate-900` headings, `slate-600` body, `slate-500` hints | |
| **Coral accent** | `coral-700` `#C2412D` (buttons, links: 5.1:1 on white), `coral-500` `#F26B4F` (decoration only), `coral-50` `#FFF4F0` (tints) | Primary actions, focus rings, active states |
| Success | `emerald-700` text on `emerald-50` | "Confirmed" |
| Neutral status | `slate-600` text on `slate-100` | "Cancelled", "Started" |
| Danger | `red-700` text, `red-600` button | Delete, errors |

Text and controls meet WCAG AA contrast (4.5:1). Coral-500 is never used for text. Status is always shown as **text**, never by colour alone.

## Category look

Events have no images, so each category gets its own gradient and icon (Lucide icons):

| Category | Gradient | Icon |
|---|---|---|
| Concert | `violet-500 → fuchsia-500` | `Music` |
| Conference | `sky-500 → indigo-500` | `Presentation` |
| Sports | `emerald-500 → lime-500` | `Trophy` |
| Theatre | `rose-500 → amber-500` | `Drama` |

## Type and shape

- System font stack (no web fonts to load). Headings `font-semibold`, tight tracking. Prices and dates use tabular numbers.
- Corners: `rounded-2xl` for cards and dialogs, `rounded-lg` for buttons and inputs.
- Spacing on a 4 px grid. Content max width `max-w-6xl`, centred.

## Key screens

- **Login:** two columns on desktop, one on phones. On the left, a coral gradient panel with the app name and a one-line description (A#14); on the right, the form, a link to register and the "Log in as demo user" button on the live site. While `/api/health` hasn't answered, a calm banner says "Waking the server up, about a minute…" and the form waits (A#37).
- **Events:** search and filters in a bar above a **card grid** (1 column on phones, 2 on tablets, 3 on desktop). Each card has a category gradient header with its icon and a date badge, then the name, venue, price in ₹, seats left, and a coral **Book** button. "Sold out" and "Started" show as labels, and Book is disabled.
- **Booking dialog:** ticket count stepper (1 to seats available), the total in ₹, then confirm (A#35).
- **My Bookings:** grouped by event, groups ordered by newest booking (A#35). Each booking shows a status label, tickets, total and booking time; Cancel only where allowed; the organiser-cancelled note where it applies.
- **Admin:** create and edit forms with no seats field when editing, add seats, delete with a confirmation warning that confirmed bookings will be cancelled (A#35), and a "show past events" toggle.

## Interaction

- Every control is reachable by keyboard and shows a visible `coral-700` focus ring.
- Loading shows skeleton cards, never a blank page. Errors show the server's message next to the right field (`errors[].field`), or as a toast for whole-request problems.
- Layout checked at 375, 768, 1024 and 1440 px with no horizontal scrolling (S6-22).
