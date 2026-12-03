// Everything the Feed, Diaper and Sleep tabs share: loading and saving
// rows in the "logs" table, the list grouped by day, and running timers.
import { db, state, must, nameFor, app } from './store.js';
import { h, closeSheet, toast, friendly, heroArt } from './ui.js';
import { isoDay, startOfDay, dayLabel, formatTime, formatClock, toLocalInput, fromLocalInput } from './dates.js';

const COLUMNS = 'id, kind, started_at, ended_at, details, note, logged_by';

/**
 * Load one tab's logs: everything from the last `days` days, plus any timer
 * that is still running (however long ago it started). Newest first.
 */
export async function loadLogs(kinds, days) {
  const from = startOfDay();
  from.setDate(from.getDate() - (days - 1));
  // Supabase sends at most 1000 rows per request, so fetch page by page.
  const PAGE = 1000;
  const all = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await must(
      db.from('logs').select(COLUMNS)
        .eq('child_id', state.child.id)
        .in('kind', kinds)
        // Only sleeps and breastfeeds have timers; a missing end time means "still running".
        .or(`started_at.gte."${from.toISOString()}",and(ended_at.is.null,kind.in.(sleep,breast))`)
        .order('started_at', { ascending: false })
        .order('id')
        .range(offset, offset + PAGE - 1)
    );
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}

export async function addLog(kind, { started_at = new Date(), ended_at = null, details = {}, note = null } = {}) {
  const rows = await must(db.from('logs').insert({
    family_id: state.family.id, child_id: state.child.id, kind,
    started_at: new Date(started_at).toISOString(),
    ended_at: ended_at ? new Date(ended_at).toISOString() : null,
    details, note,
  }).select(COLUMNS));
  return rows[0];
}

export async function updateLog(id, changes) {
  const row = { ...changes };
  for (const k of ['started_at', 'ended_at']) if (row[k] instanceof Date) row[k] = row[k].toISOString();
  await must(db.from('logs').update(row).eq('id', id));
}

export async function deleteLog(id) {
  await must(db.from('logs').delete().eq('id', id));
}

/** Close the sheet, reload the screen and show a short message. */
export async function done(message) {
  closeSheet();
  await app.refresh();
  if (message) toast(message);
}

/**
 * Something tapped outside a form failed (for example the other parent
 * already started that timer). Explain it, then reload so the screen
 * shows what is really in the database.
 */
export function failed(e) {
  closeSheet();
  toast(friendly(e));
  app.refresh();
}

// ---------------------------------------------------------------------
// Form helpers shared by the add/edit sheets
// ---------------------------------------------------------------------

let fieldId = 0;
/** Label + input pair. Returns [label, input] so it can be spread into a form. */
export function field(label, input) {
  input.id ||= `f${++fieldId}`;
  return [h('label', { for: input.id }, label), input];
}

export const timeInput = (value = new Date()) =>
  h('input', { type: 'datetime-local', required: true, value: toLocalInput(value), max: toLocalInput(new Date(Date.now() + 5 * 60000)) });

export const noteInput = (value) => {
  const t = h('textarea', { maxlength: 2000, placeholder: 'Anything to remember?', rows: 3 });
  t.value = value || '';
  return t;
};

/** Read a datetime-local input; refuse empty or future times. */
export function readTime(input, what = 'Time') {
  const d = fromLocalInput(input.value);
  if (!d || isNaN(d)) throw new Error(`${what} is missing.`);
  if (d - Date.now() > 5 * 60000) throw new Error(`${what} is in the future.`);
  return d;
}

export const numberInput = (value, attrs = {}) =>
  h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: value ?? '', ...attrs });

export function readNumber(input) {
  if (input.value === '') return null;
  const n = Number(input.value);
  if (!Number.isFinite(n) || n < 0) throw new Error('Please enter a valid number.');
  return Math.round(n * 10) / 10;
}

// ---------------------------------------------------------------------
// The list of entries, grouped by day
// ---------------------------------------------------------------------

/**
 * items:   log rows, newest first
 * row:     (item) => ({ icon, title, sub, right })
 * onOpen:  (item) => open the edit sheet
 * dayTotal (optional): (itemsOfThatDay) => text shown next to the day
 */
export function dayList({ items, row, onOpen, dayTotal, onMore, emptyText }) {
  if (!items.length) {
    return h('div', { class: 'empty-small' }, emptyText);
  }
  const groups = new Map();
  for (const it of items) {
    const key = isoDay(new Date(it.started_at));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }
  return h('div', {},
    [...groups].map(([day, list]) => [
      h('div', { class: 'day-head' },
        h('span', {}, dayLabel(day)),
        dayTotal ? h('span', {}, dayTotal(list)) : null),
      h('ul', { class: 'entries' }, list.map((it) => {
        const r = row(it);
        return h('li', {},
          h('button', { class: 'entry', type: 'button', onclick: () => onOpen(it) },
            h('span', { class: 'entry-icon', html: r.icon }),
            h('span', { class: 'entry-main' },
              h('span', { class: 'entry-title' }, r.title),
              h('span', { class: 'entry-sub' }, [r.sub, `by ${nameFor(it.logged_by)}`].filter(Boolean).join(' · '))),
            h('span', { class: 'entry-right' }, r.right ?? formatTime(it.started_at)),
          ));
      })),
    ]),
    onMore ? h('button', { class: 'btn-ghost more', type: 'button', onclick: onMore }, 'Show older') : null,
  );
}

/** Summary at the top of a tab: a big card with a little landscape, then two small cards. */
export const stats = (...items) =>
  h('div', { class: 'stats' }, items.map(([value, label], i) =>
    h('div', { class: 'stat' },
      i === 0 ? h('div', { class: 'hero-art', html: heroArt() }) : null,
      h('b', {}, value), h('span', {}, label))));

/** Quick-add buttons under the summary. */
export const quickRow = (...buttons) =>
  h('div', { class: 'quick' }, buttons.map(([label, icon, onclick]) =>
    h('button', { type: 'button', onclick }, h('span', { html: icon }), label)));

// ---------------------------------------------------------------------
// Running timers: any element with data-since ticks every second.
// data-base (ms) is added on top, for timers that were paused before.
// ---------------------------------------------------------------------

export const ticking = (sinceISO, baseMs = 0) =>
  h('span', { 'data-since': sinceISO || '', 'data-base': baseMs }, formatClock(baseMs + (sinceISO ? Date.now() - new Date(sinceISO) : 0)));

setInterval(() => {
  for (const el of document.querySelectorAll('[data-since]')) {
    const base = Number(el.dataset.base) || 0;
    const run = el.dataset.since ? Date.now() - new Date(el.dataset.since) : 0;
    el.textContent = formatClock(base + run);
  }
}, 1000);

/** Sum of a field across items, ignoring empty values. */
export const sum = (items, f) => items.reduce((t, it) => t + (Number(f(it)) || 0), 0);

export const isToday = (d) => isoDay(new Date(d)) === isoDay(new Date());
