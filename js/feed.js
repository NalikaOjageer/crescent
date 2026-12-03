// Feed tab: bottles, breastfeeds (with a left/right timer), solids and pumping.
import { h, icons, openSheet, segmented, sheetForm, toast } from './ui.js';
import { nameFor, app } from './store.js';
import { since, formatDuration } from './dates.js';
import {
  loadLogs, addLog, updateLog, deleteLog, done, field, timeInput, noteInput, readTime,
  numberInput, readNumber, dayList, stats, quickRow, ticking, sum, isToday, failed,
} from './logs.js';

const KINDS = ['bottle', 'breast', 'solids', 'pump'];
let items = [];
let days = 7;

export const tab = {
  id: 'feed', label: 'Feed', icon: icons.bottle,
  async load() { items = await loadLogs(KINDS, days); },
  render,
};

const MILK = [['formula', 'Formula'], ['breast', 'Breast milk'], ['mixed', 'Mixed']];
const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack']];
const milkName = (v) => MILK.find(([k]) => k === v)?.[1] || 'Bottle';
const mealName = (v) => MEALS.find(([k]) => k === v)?.[1] || 'Solids';
const SIDES = { left: 'Left', right: 'Right' };

// ---------------------------------------------------------------------
// Breastfeed timer. details = { left_s, right_s, side, since, first }
//   side/since: which side is running right now and since when (null = paused)
// ---------------------------------------------------------------------

function sideSeconds(d, now = Date.now()) {
  const t = { left: d.left_s || 0, right: d.right_s || 0 };
  if (d.side && d.since) t[d.side] += Math.max(0, (now - new Date(d.since)) / 1000);
  return t;
}

/** Stop the running side and add its time to that side's total. */
function settle(d) {
  const t = sideSeconds(d);
  return { ...d, left_s: Math.round(t.left), right_s: Math.round(t.right), side: null, since: null };
}

async function startBreast(side) {
  await addLog('breast', { details: { left_s: 0, right_s: 0, side, since: new Date().toISOString(), first: side } });
  await done(`${SIDES[side]} side started`);
}

async function tapSide(log, side) {
  const d = log.details;
  // Tapping the running side pauses it; tapping the other side switches to it.
  const next = d.side === side ? settle(d) : { ...settle(d), side, since: new Date().toISOString() };
  await updateLog(log.id, { details: next });
  await done();
}

async function finishBreast(log) {
  await updateLog(log.id, { details: settle(log.details), ended_at: new Date() });
  await done('Breastfeed saved');
}

function timerCard(log) {
  const d = log.details;
  const t = sideSeconds(d);
  const sideBtn = (side) => {
    const running = d.side === side;
    const base = (running ? d[`${side}_s`] || 0 : t[side]) * 1000;
    return h('button', {
      type: 'button', class: `side${running ? ' running' : ''}`, 'aria-pressed': String(running),
      onclick: () => tapSide(log, side).catch((e) => failed(e)),
    },
      h('span', { class: 'side-name' }, SIDES[side]),
      ticking(running ? d.since : null, base),
      h('span', { class: 'side-hint' }, running ? 'Tap to pause' : d.side ? 'Tap to switch' : 'Tap to start'));
  };
  return h('div', { class: 'timer-card' },
    h('div', { class: 'timer-label' }, `Breastfeed in progress · started by ${nameFor(log.logged_by)}`),
    h('div', { class: 'sides' }, sideBtn('left'), sideBtn('right')),
    h('button', { class: 'btn-primary', type: 'button', onclick: () => finishBreast(log).catch((e) => failed(e)) }, 'Done'),
  );
}

// ---------------------------------------------------------------------
// The tab
// ---------------------------------------------------------------------

function render() {
  const running = items.find((i) => i.kind === 'breast' && !i.ended_at);
  const feeds = items.filter((i) => i.kind !== 'pump');
  const today = feeds.filter((i) => isToday(i.started_at));
  const mlToday = sum(items.filter((i) => i.kind === 'bottle' && isToday(i.started_at)), (i) => i.details.ml);

  return h('div', {},
    stats(
      [running ? 'Now' : feeds[0] ? since(feeds[0].started_at) : '—', 'since last feed'],
      [`${mlToday} ml`, 'bottles today'],
      [today.length, today.length === 1 ? 'feed today' : 'feeds today'],
    ),
    running ? timerCard(running) : null,
    quickRow(
      ['Bottle', icons.bottle, () => bottleSheet()],
      ['Breast', icons.breast, () => (running ? toast('A breastfeed is already running') : breastSheet())],
      ['Solids', icons.bowl, () => solidsSheet()],
      ['Pump', icons.pump, () => pumpSheet()],
    ),
    dayList({
      items,
      emptyText: 'No feeds in the last week. Tap a button above to log one.',
      dayTotal: (list) => {
        const ml = sum(list.filter((i) => i.kind === 'bottle'), (i) => i.details.ml);
        return ml ? `${ml} ml` : '';
      },
      row: describe,
      onOpen: (it) => ({ bottle: bottleSheet, breast: breastSheet, solids: solidsSheet, pump: pumpSheet })[it.kind](it),
      onMore: async () => { days += 7; await app.refresh(); },
    }),
  );
}

function describe(it) {
  const d = it.details;
  switch (it.kind) {
    case 'bottle':
      return { icon: icons.bottle, title: `${milkName(d.milk)}${d.ml != null ? ` ${d.ml} ml` : ''}`, sub: d.brand };
    case 'breast': {
      const t = sideSeconds(d);
      const parts = ['left', 'right'].filter((s) => t[s] >= 30).map((s) => `${SIDES[s]} ${formatDuration(t[s] * 1000)}`);
      return { icon: icons.breast, title: it.ended_at ? 'Breastfeed' : 'Breastfeed (running)', sub: parts.join(', ') };
    }
    case 'solids':
      return { icon: icons.bowl, title: mealName(d.meal), sub: d.food };
    case 'pump':
      return {
        icon: icons.pump, title: `Pump${d.ml != null ? ` ${d.ml} ml` : ''}`,
        sub: it.ended_at ? formatDuration(new Date(it.ended_at) - new Date(it.started_at)) : null,
      };
  }
}

// ---------------------------------------------------------------------
// Add / edit sheets
// ---------------------------------------------------------------------

function bottleSheet(existing) {
  const d = existing?.details || {};
  const lastBrand = items.find((i) => i.kind === 'bottle' && i.details.brand)?.details.brand || '';
  const time = timeInput(existing?.started_at);
  const ml = numberInput(d.ml, { placeholder: 'ml', required: true, max: 1000 });
  const brand = h('input', { maxlength: 60, placeholder: 'Formula brand', value: d.brand ?? lastBrand });
  const brandField = field('Formula brand', brand);
  const showBrand = (v) => brandField.forEach((el) => (el.hidden = v === 'breast'));
  const milk = segmented(MILK, d.milk || 'formula', showBrand);
  showBrand(milk.value);
  const note = noteInput(existing?.note);

  const presets = h('div', { class: 'presets' }, [60, 90, 120, 150, 180, 210].map((n) =>
    h('button', { type: 'button', onclick: () => { ml.value = n; } }, n)));

  openSheet(existing ? 'Edit bottle' : 'Bottle',
    sheetForm({
      fields: [
        h('label', {}, 'Milk'), milk.el,
        ...field('Amount (ml)', ml), presets,
        ...brandField,
        ...field('Time', time),
        ...field('Note (optional)', note),
      ],
      saveLabel: existing ? 'Save changes' : 'Save bottle',
      save: async () => {
        const amount = readNumber(ml);
        if (amount == null) throw new Error('Please enter the amount.');
        const details = { milk: milk.value, ml: amount, ...(milk.value !== 'breast' && brand.value.trim() ? { brand: brand.value.trim() } : {}) };
        const row = { started_at: readTime(time), details, note: note.value.trim() || null };
        if (existing) await updateLog(existing.id, row); else await addLog('bottle', row);
        await done(existing ? 'Saved' : 'Bottle logged');
      },
      remove: existing && (async () => { await deleteLog(existing.id); await done('Deleted'); }),
      removeLabel: 'Delete bottle',
    }));
}

function breastSheet(existing) {
  // A running feed: only the start time and note can change here.
  if (existing && !existing.ended_at) {
    const time = timeInput(existing.started_at);
    const note = noteInput(existing.note);
    return openSheet('Running breastfeed',
      h('p', { class: 'small muted' }, 'Use the Left and Right buttons on the Feed tab to switch sides, and Done to finish.'),
      sheetForm({
        fields: [...field('Started at', time), ...field('Note (optional)', note)],
        saveLabel: 'Save changes',
        save: async () => {
          await updateLog(existing.id, { started_at: readTime(time), note: note.value.trim() || null });
          await done('Saved');
        },
        remove: async () => { await deleteLog(existing.id); await done('Discarded'); },
        removeLabel: 'Discard this feed',
      }));
  }

  const t = existing ? sideSeconds(existing.details) : { left: 0, right: 0 };
  const left = numberInput(existing ? Math.round(t.left / 60) : '', { placeholder: 'minutes', max: 180 });
  const right = numberInput(existing ? Math.round(t.right / 60) : '', { placeholder: 'minutes', max: 180 });
  const time = timeInput(existing?.started_at);
  const note = noteInput(existing?.note);

  const form = sheetForm({
    fields: [
      ...field('Left (minutes)', left),
      ...field('Right (minutes)', right),
      ...field('Started at', time),
      ...field('Note (optional)', note),
    ],
    saveLabel: existing ? 'Save changes' : 'Save feed',
    save: async () => {
      const l = (readNumber(left) || 0) * 60, r = (readNumber(right) || 0) * 60;
      if (!l && !r) throw new Error('Enter minutes for at least one side.');
      const start = readTime(time);
      const details = { ...(existing?.details || {}), left_s: Math.round(l), right_s: Math.round(r), side: null, since: null };
      const row = { started_at: start, ended_at: new Date(+start + (l + r) * 1000), details, note: note.value.trim() || null };
      if (existing) await updateLog(existing.id, row); else await addLog('breast', row);
      await done(existing ? 'Saved' : 'Breastfeed logged');
    },
    remove: existing && (async () => { await deleteLog(existing.id); await done('Deleted'); }),
    removeLabel: 'Delete feed',
  });

  if (existing) return openSheet('Edit breastfeed', form);
  openSheet('Breastfeed',
    h('p', { class: 'small muted' }, 'Start a timer on the side she begins with:'),
    h('div', { class: 'sides start' },
      h('button', { type: 'button', class: 'side', onclick: () => startBreast('left').catch((e) => failed(e)) }, h('span', { class: 'side-name' }, 'Start left')),
      h('button', { type: 'button', class: 'side', onclick: () => startBreast('right').catch((e) => failed(e)) }, h('span', { class: 'side-name' }, 'Start right'))),
    h('h3', { class: 'or' }, 'Or add a past feed'),
    form);
}

function solidsSheet(existing) {
  const d = existing?.details || {};
  const hour = new Date().getHours();
  const guess = hour < 10 ? 'breakfast' : hour < 15 ? 'lunch' : hour >= 17 && hour < 21 ? 'dinner' : 'snack';
  const meal = segmented(MEALS, d.meal || guess);
  const food = h('input', { maxlength: 200, placeholder: 'Pasta, peas, banana', value: d.food || '' });
  const time = timeInput(existing?.started_at);
  const note = noteInput(existing?.note);

  openSheet(existing ? 'Edit solids' : 'Solids',
    sheetForm({
      fields: [h('label', {}, 'Meal'), meal.el, ...field('What she ate', food), ...field('Time', time), ...field('Note (optional)', note)],
      saveLabel: existing ? 'Save changes' : 'Save meal',
      save: async () => {
        const details = { meal: meal.value, ...(food.value.trim() ? { food: food.value.trim() } : {}) };
        const row = { started_at: readTime(time), details, note: note.value.trim() || null };
        if (existing) await updateLog(existing.id, row); else await addLog('solids', row);
        await done(existing ? 'Saved' : 'Meal logged');
      },
      remove: existing && (async () => { await deleteLog(existing.id); await done('Deleted'); }),
      removeLabel: 'Delete meal',
    }));
}

function pumpSheet(existing) {
  const d = existing?.details || {};
  const mins = existing?.ended_at ? Math.round((new Date(existing.ended_at) - new Date(existing.started_at)) / 60000) : '';
  const ml = numberInput(d.ml, { placeholder: 'ml', max: 1000 });
  const duration = numberInput(mins, { placeholder: 'minutes', max: 180 });
  const time = timeInput(existing?.started_at);
  const note = noteInput(existing?.note);

  openSheet(existing ? 'Edit pumping' : 'Pumping',
    sheetForm({
      fields: [...field('Total amount (ml)', ml), ...field('Duration (minutes)', duration), ...field('Started at', time), ...field('Note (optional)', note)],
      saveLabel: existing ? 'Save changes' : 'Save pumping',
      save: async () => {
        const start = readTime(time);
        const m = readNumber(duration);
        const amount = readNumber(ml);
        const details = { ...(d.left_ml != null ? { left_ml: d.left_ml, right_ml: d.right_ml } : {}), ...(amount != null ? { ml: amount } : {}) };
        const row = { started_at: start, ended_at: m ? new Date(+start + m * 60000) : null, details, note: note.value.trim() || null };
        if (existing) await updateLog(existing.id, row); else await addLog('pump', row);
        await done(existing ? 'Saved' : 'Pumping logged');
      },
      remove: existing && (async () => { await deleteLog(existing.id); await done('Deleted'); }),
      removeLabel: 'Delete pumping',
    }));
}
