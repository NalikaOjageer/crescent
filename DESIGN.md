# Crescent: design

## Goal
A private, free baby tracker for two parents on two iPhones. It covers the same ground as all-in-one baby apps, with our own name, look and content.

## Decisions

| Question | Decision | Why |
|---|---|---|
| Native app or web app? | **Installable web app (PWA)** | €0, no App Store, no €99/yr developer account, works on both iPhones, easy to update |
| Backend | **Supabase free plan, EU (Frankfurt)** | Real Postgres + login + Row-Level Security, data stays in the EU |
| Hosting | **GitHub Pages** | Free, HTTPS, updates are a git push |
| Testing | **A second Supabase project (crescent-test)** | Local runs never touch real data |
| Framework | **None** (plain JS modules) | No build tools to install or maintain; easy to read |
| Login | **Email + password** | Magic links open in Safari, not the home-screen app, which is awkward on iOS |
| Logs storage | **One `logs` table** with a `kind` and a `details` field | One set of security rules for every log type; fits Nara's export |
| Milestones | **Kept in their own table** | Dates only, a written title, few rows; logs are timestamped, numeric and many |

## Security model
1. **Everything is locked by default.** Row-Level Security is on for every table. Visitors who aren't logged in get no access at all.
2. **Family boundary.** You can only read or change rows whose `family_id` belongs to a family you're a member of (`is_family_member()`).
3. **Joining requires a code.** The second parent joins with a 10-character invite code. A family is capped at 2 members (adjustable in `join_family`).
4. **Sign-ups switched off** in the real project once you both have accounts.
5. **Integrity rules.** Milestones and logs can only point at a child in the same family (composite foreign key). `logged_by` is always set to the person saving it and can't be edited afterwards (column-level grants). Only one sleep and one breastfeed timer can run at a time per child.
6. **No secrets in the app.** The publishable keys are safe to ship; secret keys are never used.
7. **EU data residency** (Frankfurt). All traffic is HTTPS.

The milestones rules were tested against a local Postgres. The logs rules were tested against the crescent-test project with two parents and an outsider family: the outsider couldn't read, add, edit or delete, logged-out visitors were refused, `logged_by` couldn't be faked or changed, a log couldn't point at another family's child, and a second running sleep was refused.

## Data model
```
families        id, name, invite_code
family_members  family_id → families, user_id → auth.users, display_name
children        id, family_id → families, name, birth_date
milestones      id, family_id, child_id → children (same family),
                title, achieved_on (date), note, logged_by, created_at, updated_at
logs            id, family_id, child_id → children (same family),
                kind, started_at, ended_at (empty = timer running),
                details (json), note, logged_by, source, source_key,
                created_at, updated_at
```
`families.nara_imported_at` records when the one-time Nara import finished. Milestones also have `source` / `source_key` so imported firsts can't be added twice.

`details` per kind:

| kind | details |
|---|---|
| bottle | `milk` (formula / breast / mixed), `ml`, `brand` |
| breast | `left_s`, `right_s`, `side` + `since` while running, `first` |
| solids | `meal` (breakfast / lunch / dinner / snack), `food` |
| pump | `ml` (duration = ended_at − started_at) |
| diaper | `type` (wet / dirty / both / dry), `color`, `texture`, `rash`, `blowout` |
| sleep | `type` (nap / night) |
| growth | `weight_kg`, `height_cm`, `head_cm` |
| medicine / vaccine | `name` |
| temperature | `c` (°C) |

## Built
- **Baby Firsts** (version 1): timeline grouped by age band, age at each first, who logged it.
- **Release A** (version 2):
  - Tab bar: Feed · Diaper · Sleep · Firsts (12px labels, 22px icons, fits a 375pt iPhone)
  - **Feed:** bottles with one-tap amounts, a shared left/right breastfeed timer, solids, pumping
  - **Diaper:** one tap logs Wet / Dirty / Both / Dry; details can be added afterwards
  - **Sleep:** nap and night sleep timers shared between both phones, past sleeps
  - Each tab: summary boxes, entries by day with daily totals, last 7 days with "Show older", edit and delete

- **Nara import** (one time, Settings): reads Nara's CSV on the phone, converts each entry, and sends batches to `import_nara()`, which re-checks the family, skips anything already imported (Nara's own id), and refuses once `finish_nara_import()` has run. Routine entries and photo attachments are left out. Nara doesn't label sleeps, so a sleep starting 19:00–06:00 (or after 18:00 and 3h+) counts as night. Growth and health entries are imported now and appear when those tabs arrive. Tested on crescent-test: batches, repeats skipped, oversized batch refused, outsider can only import into their own family, the lock can't be undone from the app, logged-out visitors refused.

## Next
- **Redesign** of the look and feel
- **Release B:** Growth (weight, height, head, with charts) and Health (medicine, temperature, symptoms, doctor visits, vaccines) tabs
- **Release C:** forgot / change password, backup download, pin the Supabase library version and serve it from the site
- Later: photos on firsts, live sync (Supabase Realtime)
