# Crescent

A private milestone tracker for our daughter. It's a web app that you install on both iPhones with **Add to Home Screen**. It costs €0 to run.

- **App:** plain HTML/CSS/JavaScript with no build step (`index.html`, `app.js`, `styles.css`)
- **Database and login:** [Supabase](https://supabase.com) free plan (Postgres + email/password auth)
- **Hosting:** [Netlify](https://www.netlify.com) free plan

The design, security model and roadmap are in [DESIGN.md](DESIGN.md).

---

## One-time setup (about 30 minutes)

Supabase's and Netlify's screens change now and then, so a button name might be slightly different from what's written here.

### 1. Create the Supabase project
1. Go to **supabase.com** and sign up for the free plan.
2. Click **New project**.
   - Name: `crescent`
   - Database password: click *Generate* and save it in your password manager. The app never needs it.
   - **Region: Central EU (Frankfurt)**, so your daughter's data stays in the EU.
3. Wait about 2 minutes while it starts up.

### 2. Create the tables and security rules
1. In the left sidebar, open **SQL Editor** and click **New query**.
2. Open `supabase/schema.sql` from this folder, copy all of it, paste it in and press **Run**.
3. You should see *"Success. No rows returned."*
4. Optional check: go to **Table Editor**. You should see `families`, `family_members`, `children` and `milestones`, each marked as RLS-enabled.

### 3. Connect the app to Supabase
1. Go to **Project Settings → API Keys** (on some versions it's **API**).
2. Copy the **Project URL** and the **publishable key**. On older projects it's called the `anon` `public` key.
3. Paste both into `config.js`:
   ```js
   export const SUPABASE_URL = 'https://abcdefgh.supabase.co';
   export const SUPABASE_KEY = 'sb_publishable_...';
   ```
   ⚠️ Never use the **secret** / `service_role` key here.

### 4. Try it on your Mac first (optional)
Open Terminal, `cd` into this folder, then run:
```bash
python3 -m http.server 8000
```
Open http://localhost:8000 in Safari. Press Ctrl+C in Terminal to stop it.

### 5. Put it online with Netlify
1. Sign up at **netlify.com** (free).
2. Go to **app.netlify.com/drop** and drag the whole `crescent` folder onto the page.
3. In **Site configuration → Change site name**, pick something hard to guess, e.g. `crescent-k7q2`. Your app now lives at `https://crescent-k7q2.netlify.app`.

To publish changes later, open your site in Netlify, go to the **Deploys** tab and drag the folder in again. Also bump `VERSION` in `sw.js` (e.g. `v1` → `v2`) so the phones fetch the new files.

### 6. Tell Supabase where the app lives
In Supabase, go to **Authentication → URL Configuration**:
- **Site URL:** your Netlify address (e.g. `https://crescent-k7q2.netlify.app`)
- **Redirect URLs:** add the same address

This makes the "confirm your email" link take you back to the app.

### 7. Install on your iPhone
1. Open your Netlify address in **Safari**.
2. Tap **Share → Add to Home Screen → Add**.
3. Open **Crescent** from the home screen and tap **Create account**.
4. Confirm your email from the link in your inbox, then **sign in from the home-screen app**.
5. Choose **Start new**, enter your name, her name and her birthday.
6. Open ⚙️ **Settings** to find the **invite code**.

### 8. Install on your husband's iPhone
Do steps 7.1 to 7.4 on his phone. Then he taps **Join partner** and enters the invite code.

### 9. Lock the door 🔒
Once you're both in, go to **Authentication → Sign In / Providers** in Supabase (sometimes under *Settings*) and **turn off "Allow new users to sign up"**. After that, nobody else can even create an account.

---

## Good to know

- **Free-plan pause:** Supabase pauses free projects after **7 days with no activity**. Logging something at least once a week keeps it awake. If it does pause, nothing is lost: open the Supabase dashboard and click **Restore project**.
- **Backups:** the free plan has no automatic backups. Every month or so, go to **Table Editor → milestones → Export → CSV**. An in-app export button is on the roadmap.
- **Syncing:** when either of you opens the app, it pulls in the other's new entries.
- **Forgot password:** use **Authentication → Users → ⋯ → Send password recovery** in Supabase. An in-app version is on the roadmap.

## Project files

```
index.html             app shell
app.js                 all app logic (screens, Supabase calls)
styles.css             look and feel (light + dark mode)
config.js              your Supabase URL + publishable key
sw.js                  service worker (fast start, home-screen app)
manifest.webmanifest   app name/icon for "Add to Home Screen"
icons/                 app icons
supabase/schema.sql    database tables + security rules
```
