# Crescent

A private baby tracker for two parents, installed on both iPhones with **Add to Home Screen**. It costs €0 to run.

- **App:** plain HTML/CSS/JavaScript with no build step (`index.html`, `app.js`, `js/`, `styles.css`)
- **Database and login:** [Supabase](https://supabase.com) free plan (Postgres + email/password auth), EU (Frankfurt)
- **Hosting:** GitHub Pages, from this repository's `main` branch

The design, security model and roadmap are in [DESIGN.md](DESIGN.md).

## Two Supabase projects

| Project | Used by | Data |
|---|---|---|
| **crescent** (real) | the live app on GitHub Pages | Amara's real data |
| **crescent-test** | the app when it runs on a Mac (`localhost`) | made-up test data |

`config.js` picks the project automatically. When the app uses the test project it shows a yellow **Test data** label at the top.
Both projects get the same SQL files, test project first.

## Database files

Run each file once, in order, in **Supabase → SQL Editor → New query → Run**:

1. `supabase/schema.sql` — families, members, children, milestones and their security rules
2. `supabase/002_logs.sql` — the `logs` table for feeds, diapers and sleep (later growth and health)
3. `supabase/003_nara_import.sql` — the one-time import from Nara

## Trying changes on your Mac

```bash
python3 -m http.server 8000
```
Then open http://localhost:8000. This uses the **test** project, so nothing you do touches real data. Press Ctrl+C to stop.

## Publishing an update

1. In `sw.js`, increase `VERSION` (e.g. `v3` → `v4`) so the phones fetch the new files.
2. If the update has a new SQL file, run it in **crescent-test** first, check the app locally, then run it in the **real** project.
3. Commit and push to `main` (GitHub Desktop: **Commit to main**, then **Push origin**). GitHub Pages is live about a minute later.
4. On each iPhone, swipe Crescent closed and open it again.

## Good to know

- **Free-plan pause:** Supabase pauses free projects after **7 days with no activity**. Logging something at least once a week keeps the real project awake. If it pauses, nothing is lost: open the Supabase dashboard and click **Restore project**. The test project may pause too; restore it the same way when you need it.
- **Backups:** the free plan has no automatic backups. Until the in-app backup button arrives, export the tables from **Table Editor → Export → CSV** every month or so.
- **Syncing:** when either of you opens the app, it pulls in the other's new entries. Running timers (sleep, breastfeed) show on both phones.
- **Forgot password:** an in-app version is on the roadmap. Until then, reset it from the Supabase dashboard.
- **New sign-ups are switched off** in the real project (Authentication → Sign In / Providers), so nobody else can create an account.

## Project files

```
index.html             app shell
app.js                 start-up, sign-in, family setup, tab bar, Settings
js/ui.js               shared building blocks (elements, icons, bottom sheet, toast)
js/dates.js            date, time and age helpers
js/store.js            Supabase connection and shared state
js/logs.js             loading/saving logs, day lists, running timers
js/feed.js             Feed tab (bottle, breastfeed timer, solids, pumping)
js/diaper.js           Diaper tab
js/sleep.js            Sleep tab
js/firsts.js           Baby Firsts tab (milestones)
js/nara.js             one-time import of Nara's CSV export (Settings)
styles.css             look and feel (light + dark mode)
config.js              Supabase URL + publishable key (real and test)
sw.js                  service worker (fast start, home-screen app)
manifest.webmanifest   app name/icon for "Add to Home Screen"
icons/                 app icons
supabase/              database files, run in order
```
