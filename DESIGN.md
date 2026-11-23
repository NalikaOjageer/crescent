# Crescent: design

## Goal
A private, free baby tracker for two parents on two iPhones. It's inspired by the feature set of all-in-one baby apps, with our own name, look and content. Feature 1 is a **milestone tracker**.

## Decisions

| Question | Decision | Why |
|---|---|---|
| Native app or web app? | **Installable web app (PWA)** | €0, no App Store, no €99/yr developer account, works on both iPhones, easy to update |
| Backend | **Supabase free plan, EU (Frankfurt)** | Real Postgres + login + Row-Level Security, data stays in the EU |
| Hosting | **Netlify free plan** | HTTPS by default, drag-and-drop deploys |
| Framework | **None** (plain JS modules) | No build tools to install or maintain; easy to read |
| Login | **Email + password** | Magic links open in Safari, not the home-screen app, which is awkward on iOS |

## Security model
1. **Everything is locked by default.** Row-Level Security is on for every table. Visitors who aren't logged in get no access at all.
2. **Family boundary.** You can only read or change rows whose `family_id` belongs to a family you're a member of (`is_family_member()`).
3. **Joining requires a code.** The second parent joins with a 10-character invite code. A family is capped at 2 members (adjustable in `join_family`).
4. **Sign-ups switched off** once you both have accounts (README step 9).
5. **Integrity rules.** A milestone can only point at a child in the same family (composite foreign key). `logged_by` is always set to the person saving it and can't be edited afterwards (column-level grants).
6. **No secrets in the app.** The publishable key is safe to ship; the secret key is never used.
7. **EU data residency** (Frankfurt). All traffic is HTTPS.

All of these rules were tested against a local Postgres: outsider access, a wrong invite code, a third person joining, editing `logged_by`, and anonymous access.

## Data model
```
families        id, name, invite_code
family_members  family_id → families, user_id → auth.users, display_name
children        id, family_id → families, name, birth_date
milestones      id, family_id, child_id → children(same family),
                title, achieved_on (date), note, logged_by, created_at, updated_at
```
Future logs (feeds, sleep, diapers…) will follow the same pattern: a table with `family_id` and `child_id`, plus the same four RLS policies.

## Feature 1: Milestones (built)
- Timeline grouped by age band (0–3 months … 12–18 months, 18–24 months, 2 years…)
- Each milestone has a title, date, an optional note and **who logged it**
- Shows her age when it happened ("at 14 months")
- Summary: total, this month, time since the latest
- Add, edit and delete from a bottom sheet
- Settings: your name, her name and birthday, invite code, sign out
- Light and dark mode, safe-area aware for the iPhone notch and home bar

## Roadmap ideas
1. Feeding log + timer (breast L/R, bottle ml, solids)
2. Sleep log (start/stop)
3. Diaper log (one tap)
4. Home screen with quick-log buttons and "last fed / last slept" times
5. Growth (weight, length, head) with charts
6. Photos on milestones (Supabase Storage, private bucket)
7. CSV export / backup button, in-app password reset
8. Live sync between phones (Supabase Realtime)
