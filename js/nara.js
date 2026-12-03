// One-time import of Nara's CSV export (Settings → Import from Nara).
// The file is read on the phone; converted entries go to Supabase in
// batches through import_nara (supabase/003_nara_import.sql), which checks
// everything again and skips anything already imported.
import { h, openSheet, closeSheet, friendly, toast } from './ui.js';
import { db, state, must, loadFamily, app } from './store.js';

const BATCH = 1000;
const ML_PER_FLOZ = 29.5735;

// ---------------------------------------------------------------------
// Reading the CSV (handles quotes, commas and line breaks inside fields)
// ---------------------------------------------------------------------

export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const header = (rows.shift() || []).map((x) => x.replace(/^﻿/, ''));
  return rows
    .filter((r) => r.some((x) => x !== ''))
    .map((r) => Object.fromEntries(header.map((k, i) => [k, r[i] ?? ''])));
}

// ---------------------------------------------------------------------
// Converting one Nara row into Crescent entries
// ---------------------------------------------------------------------

const num = (s) => { const n = parseFloat(s); return Number.isFinite(n) ? n : null; };
const round1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const toMl = (v, unit) => { const n = num(v); return n == null ? null : round1(unit === 'FLOZ' ? n * ML_PER_FLOZ : n); };
const lower = (s) => (s || '').trim().toLowerCase() || undefined;
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));

/** Date parts of a moment in the time zone it was logged in. */
function local(ms, tz) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
  } catch {
    const d = new Date(ms);
    return { day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, hour: d.getHours() };
  }
}

const MILK = { 'Formula': 'formula', 'Breast Milk': 'breast', 'Breast Milk Formula': 'mixed' };
const DIAPER = { 'Wet': 'wet', 'Dirty': 'dirty', 'Dirty Wet': 'both', 'Dry': 'dry' };

function bottleDetails(r, p) {
  const breast = toMl(r[`[${p}] Breast Milk Volume`], r[`[${p}] Breast Milk Volume Unit`]);
  const formula = toMl(r[`[${p}] Formula Volume`], r[`[${p}] Formula Volume Unit`]);
  const total = toMl(r[`[${p}] Volume`], r[`[${p}] Volume Unit`]) ?? (breast != null || formula != null ? round1((breast || 0) + (formula || 0)) : null);
  const milk = MILK[r[`[${p}] Type`]];
  return clean({
    milk, ml: total, brand: r[`[${p}] Formula Name`] || undefined,
    ...(milk === 'mixed' ? { breast_ml: breast, formula_ml: formula } : {}),
  });
}

function breastDetails(r, p) {
  return clean({
    left_s: Math.round(num(r[`[${p}] Left Duration (Seconds)`]) || 0),
    right_s: Math.round(num(r[`[${p}] Right Duration (Seconds)`]) || 0),
    first: lower(r[`[${p}] Begin Side`]),
  });
}

/**
 * Returns { logs: [...], firsts: [...], skip: 'reason' | null } for one row.
 * who: user id this row's caregiver maps to.
 */
export function convert(r, who) {
  if (r['Type'] === 'Profile') return { logs: [], firsts: [], skip: null }; // her profile: we already have her details
  const start = num(r['Start Date/time (Epoch)']);
  const key = r['_activityKey'];
  if (!key || start == null) return { logs: [], firsts: [], skip: 'Missing date' };
  const tz = r['Time Zone'];
  const iso = (ms) => new Date(ms).toISOString();
  const note = r['Note'] || null;
  const log = (kind, details, extra = {}) => ({
    kind, started_at: iso(start), ended_at: extra.ended_at ?? null, details, note,
    logged_by: who, source_key: extra.key || key,
  });

  switch (r['Type']) {
    case 'Bottle Feed':
      return { logs: [log('bottle', bottleDetails(r, 'Bottle Feed'))], firsts: [] };

    case 'Breastfeed': {
      const d = breastDetails(r, 'Breastfeed');
      return { logs: [log('breast', d, { ended_at: iso(start + ((d.left_s || 0) + (d.right_s || 0)) * 1000) })], firsts: [] };
    }

    case 'Combo Feed': { // a breastfeed followed by a top-up bottle
      const d = breastDetails(r, 'Combo Feed');
      const logs = [log('breast', d, { key: `${key}#breast`, ended_at: iso(start + ((d.left_s || 0) + (d.right_s || 0)) * 1000) })];
      const b = bottleDetails(r, 'Combo Feed');
      if (b.ml != null || b.milk) logs.push(log('bottle', b, { key: `${key}#bottle` }));
      return { logs, firsts: [] };
    }

    case 'Solid Feed':
      return { logs: [log('solids', clean({ meal: lower(r['[Solid Feed] Meal']), food: r['[Solid Feed] Food'] || undefined }))], firsts: [] };

    case 'Pump': {
      const end = num(r['[Pump] End Date/time (Epoch)']) ?? (num(r['[Pump] Duration (Seconds)']) != null ? start + num(r['[Pump] Duration (Seconds)']) * 1000 : null);
      return {
        logs: [log('pump', clean({
          ml: toMl(r['[Pump] Total Volume'], r['[Pump] Total Volume Unit']),
          left_ml: toMl(r['[Pump] Left Volume'], r['[Pump] Left Volume Unit']),
          right_ml: toMl(r['[Pump] Right Volume'], r['[Pump] Right Volume Unit']),
        }), { ended_at: end != null && end >= start ? iso(end) : null })],
        firsts: [],
      };
    }

    case 'Diaper': {
      const detail = r['[Diaper] Detail'];
      return {
        logs: [log('diaper', clean({
          type: DIAPER[r['[Diaper] Type']] || lower(r['[Diaper] Type']),
          color: lower(r['[Diaper] Dirty Color']),
          texture: lower(r['[Diaper] Dirty Texture']),
          rash: detail === 'Rash' || undefined,
          blowout: detail === 'Blowout' || undefined,
        }))],
        firsts: [],
      };
    }

    case 'Sleep': {
      const end = num(r['[Sleep] End Date/time (Epoch)']) ?? (start + (num(r['[Sleep] Duration (Seconds)']) || 0) * 1000);
      const hours = (end - start) / 3600000;
      const { hour } = local(start, tz);
      // Nara doesn't say nap or night: evening/overnight starts count as night.
      const night = hour >= 19 || hour < 6 || (hour >= 18 && hours >= 3);
      return { logs: [log('sleep', { type: night ? 'night' : 'nap' }, { ended_at: iso(Math.max(end, start)) })], firsts: [] };
    }

    case 'Growth': {
      const w = num(r['[Growth] Weight']), ht = num(r['[Growth] Height']), hd = num(r['[Growth] Head Size']);
      const kg = w == null ? null : r['[Growth] Weight Unit'] === 'LB' ? w * 0.453592 : w;
      const cm = (v, u) => (v == null ? null : u === 'IN' ? v * 2.54 : v);
      return {
        logs: [log('growth', clean({
          weight_kg: kg == null ? null : Math.round(kg * 1000) / 1000,
          height_cm: round1(cm(ht, r['[Growth] Height Unit'])),
          head_cm: round1(cm(hd, r['[Growth] Head Size Unit'])),
        }))],
        firsts: [],
      };
    }

    case 'Medical': {
      const t = num(r['[Medical] Temperature']);
      if (t != null) {
        const c = r['[Medical] Temperature Unit'] === 'F' ? (t - 32) * 5 / 9 : t;
        return { logs: [log('temperature', { c: round1(c) })], firsts: [] };
      }
      if (r['[Medical] Medication']) return { logs: [log('medicine', { name: r['[Medical] Medication'] })], firsts: [] };
      return { logs: [log('symptom', {})], firsts: [] };
    }

    case 'Vaccine':
      return { logs: [log('vaccine', { name: (r['[Vaccine] Vaccine'] || '').split(/\s*\n\s*/).filter(Boolean).join(', ') })], firsts: [] };

    case 'Baby First':
      return {
        logs: [],
        firsts: [{ title: r['[Baby First] Baby First'], achieved_on: local(start, tz).day, note, logged_by: who, source_key: key }],
      };

    case 'Routine': return { logs: [], firsts: [], skip: 'Routines (not used in Crescent)' };
    default: return { logs: [], firsts: [], skip: `Unknown type "${r['Type']}"` };
  }
}

// Which Crescent section each kind shows up in, for the preview.
const SECTION = {
  bottle: 'Feed', breast: 'Feed', solids: 'Feed', pump: 'Feed', diaper: 'Diaper', sleep: 'Sleep',
  growth: 'Growth (tab coming soon)', medicine: 'Health (tab coming soon)', temperature: 'Health (tab coming soon)',
  symptom: 'Health (tab coming soon)', doctor: 'Health (tab coming soon)', vaccine: 'Health (tab coming soon)',
};

// ---------------------------------------------------------------------
// The import screen
// ---------------------------------------------------------------------

export function openNaraImport() {
  const fileInput = h('input', { type: 'file', accept: '.csv,text/csv', id: 'nara-file' });
  const body = h('div', {});
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    try {
      const rows = parseCSV(await file.text());
      if (!rows.length || !('_activityKey' in rows[0]) || !('Type' in rows[0])) {
        throw new Error("This doesn't look like a Nara export. Use the CSV file Nara made, not the Numbers file.");
      }
      body.replaceChildren(preview(rows));
    } catch (e) {
      body.replaceChildren(h('p', { class: 'form-error' }, friendly(e)));
    }
  });

  openSheet('Import from Nara',
    h('p', { class: 'small muted' },
      'This brings everything from your Nara export into Crescent, once. Afterwards this option disappears for both of you.'),
    h('ol', { class: 'steps small' },
      h('li', {}, 'In Nara, export your data as a CSV file and save it to Files.'),
      h('li', {}, 'Choose that file below. Nothing is saved until you tap Import.')),
    h('label', { for: 'nara-file' }, 'Nara export (.csv)'), fileInput,
    body);
}

function preview(rows) {
  // Caregivers in the file → people in this family.
  const caregivers = [...new Set(rows.map((r) => r['Created By Caregiver']).filter(Boolean))];
  const pickers = caregivers.map((name) => {
    const s = h('select', {},
      h('option', { value: '' }, 'Choose…'),
      state.members.map((m) => h('option', { value: m.user_id }, m.display_name)));
    const match = state.members.find((m) => m.display_name.trim().toLowerCase() === name.trim().toLowerCase());
    if (match) s.value = match.user_id;
    return { name, select: s };
  });

  // Convert once with a placeholder to count what will come over.
  const counts = new Map();
  const skipped = new Map();
  let first = Infinity, last = -Infinity;
  for (const r of rows) {
    const c = convert(r, null);
    if (c.skip) skipped.set(c.skip, (skipped.get(c.skip) || 0) + 1);
    for (const l of c.logs) {
      const k = SECTION[l.kind];
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    if (c.firsts.length) counts.set('Firsts', (counts.get('Firsts') || 0) + c.firsts.length);
    const t = Number(r['Start Date/time (Epoch)']);
    if (Number.isFinite(t) && r['Type'] !== 'Profile') { first = Math.min(first, t); last = Math.max(last, t); }
  }
  const photos = rows.filter((r) => r['Photo']).length;
  if (photos) skipped.set('Photo attachments (the entries still come over)', photos);
  const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const daysOld = Math.floor((Date.now() - last) / 86400000);

  const err = h('p', { class: 'form-error' });
  const progress = h('progress', { max: 1, value: 0, hidden: true });
  const status = h('p', { class: 'small muted' });
  const go = h('button', { class: 'btn-primary', type: 'button' }, 'Import');

  go.addEventListener('click', async () => {
    err.textContent = '';
    const map = Object.fromEntries(pickers.map((p) => [p.name, p.select.value]));
    if (pickers.some((p) => !p.select.value)) { err.textContent = 'Choose who each Nara caregiver is.'; return; }
    if (!confirm('Import everything now? This can only be done once.')) return;
    go.disabled = true;
    pickers.forEach((p) => (p.select.disabled = true));
    try {
      await runImport(rows, map, progress, status);
      closeSheet();
      await loadFamily();
      await app.refresh();
      toast('Nara data imported 🎉');
    } catch (e) {
      err.textContent = `${friendly(e)} Nothing is lost: tap Import again to carry on where it stopped.`;
      go.disabled = false;
      pickers.forEach((p) => (p.select.disabled = false));
    }
  });

  return h('div', {},
    h('div', { class: 'settings-section' },
      h('label', {}, 'What will come over'),
      h('p', { class: 'small muted' }, `${fmt.format(first)} to ${fmt.format(last)}`),
      h('ul', { class: 'member-list' }, [...counts].map(([k, n]) => h('li', { class: 'count-row' }, h('span', {}, k), h('b', {}, n.toLocaleString('en-GB'))))),
      skipped.size ? [
        h('label', {}, 'Left out'),
        h('ul', { class: 'member-list' }, [...skipped].map(([k, n]) => h('li', { class: 'count-row' }, h('span', {}, k), h('b', {}, n)))),
      ] : null,
    ),
    daysOld >= 2 ? h('p', { class: 'banner' },
      `The newest entry in this file is from ${fmt.format(last)}. Anything logged in Nara after that isn't included. Export again from Nara first if you've kept using it.`) : null,
    h('div', { class: 'settings-section' },
      h('label', {}, 'Who is who'),
      h('p', { class: 'small muted' }, 'Nara entries will show "Logged by" the person you choose.'),
      pickers.map((p) => [h('label', {}, `"${p.name}" in Nara is`), p.select]),
    ),
    err, progress, status,
    h('div', { class: 'actions' }, go));
}

async function runImport(rows, map, progress, status) {
  const logs = [], firsts = [];
  for (const r of rows) {
    const c = convert(r, map[r['Created By Caregiver']] || state.session.user.id);
    logs.push(...c.logs);
    firsts.push(...c.firsts);
  }
  const total = logs.length + firsts.length;
  progress.hidden = false;
  progress.max = total;
  let done = 0, added = 0;

  // Firsts go with the first batch; then logs in batches of BATCH.
  const batches = [];
  for (let i = 0; i < Math.max(logs.length, 1); i += BATCH) {
    batches.push({ logs: logs.slice(i, i + BATCH), firsts: i === 0 ? firsts : [] });
  }
  for (const b of batches) {
    status.textContent = `Importing… ${done.toLocaleString('en-GB')} of ${total.toLocaleString('en-GB')}`;
    added += await must(db.rpc('import_nara', { p_logs: b.logs, p_firsts: b.firsts }));
    done += b.logs.length + b.firsts.length;
    progress.value = done;
  }
  await must(db.rpc('finish_nara_import'));
  status.textContent = `Done: ${added.toLocaleString('en-GB')} entries added.`;
}
