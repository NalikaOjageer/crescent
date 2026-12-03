// Sleep tab: start a nap or night sleep timer, tap "Woke up" to stop it,
// or add a past sleep. A running timer shows on both phones.
import { h, icons, openSheet, segmented, sheetForm, toast } from './ui.js';
import { app, nameFor } from './store.js';
import { formatDuration, formatTime, toLocalInput } from './dates.js';
import { loadLogs, addLog, updateLog, deleteLog, done, field, timeInput, noteInput, readTime, dayList, stats, ticking, isToday, failed } from './logs.js';

let items = [];
let days = 7;

export const tab = {
  id: 'sleep', label: 'Sleep', icon: icons.moon,
  async load() { items = await loadLogs(['sleep'], days); },
  render,
};

const TYPES = [['nap', 'Nap'], ['night', 'Night sleep']];
const typeName = (v) => (v === 'night' ? 'Night sleep' : 'Nap');
const guessType = () => { const hr = new Date().getHours(); return hr >= 18 || hr < 6 ? 'night' : 'nap'; };
const length = (it) => (it.ended_at ? new Date(it.ended_at) : new Date()) - new Date(it.started_at);

/** How much of a sleep falls inside the last 24 hours. */
function overlap24h(it) {
  const from = Date.now() - 86400000;
  const start = Math.max(+new Date(it.started_at), from);
  const end = it.ended_at ? +new Date(it.ended_at) : Date.now();
  return Math.max(0, end - start);
}

async function start(type) {
  try {
    await addLog('sleep', { details: { type } });
    toast(`${typeName(type)} started`);
    await app.refresh();
  } catch (e) { failed(e); }
}

async function wokeUp(log) {
  try {
    await updateLog(log.id, { ended_at: new Date() });
    toast(`${typeName(log.details.type)}: ${formatDuration(length({ ...log, ended_at: new Date() }))}`);
    await app.refresh();
  } catch (e) { failed(e); }
}

function render() {
  const running = items.find((i) => !i.ended_at);
  const lastNight = items.find((i) => i.ended_at && i.details.type === 'night');
  const napsToday = items.filter((i) => i.details.type === 'nap' && isToday(i.started_at)).length;
  const total24 = items.reduce((t, i) => t + overlap24h(i), 0);

  const top = running
    ? h('div', { class: 'timer-card sleep' },
        h('div', { class: 'timer-label' }, `${typeName(running.details.type)} in progress · started by ${nameFor(running.logged_by)} at ${formatTime(running.started_at)}`),
        h('div', { class: 'timer-big' }, ticking(running.started_at)),
        h('button', { class: 'btn-primary', type: 'button', onclick: (e) => { e.currentTarget.disabled = true; wokeUp(running); } }, 'Woke up'),
        h('button', { class: 'btn-ghost', type: 'button', onclick: () => sleepSheet(running) }, 'Edit'))
    : h('div', {},
        h('div', { class: 'big-buttons two' },
          h('button', { type: 'button', onclick: (e) => { e.currentTarget.disabled = true; start('nap'); } }, h('span', { html: icons.sun }), 'Start nap'),
          h('button', { type: 'button', onclick: (e) => { e.currentTarget.disabled = true; start('night'); } }, h('span', { html: icons.moon }), 'Start night sleep')),
        h('button', { class: 'btn-ghost add-past', type: 'button', onclick: () => sleepSheet() }, 'Add a past sleep'));

  return h('div', {},
    stats(
      [lastNight ? formatDuration(length(lastNight)) : '—', 'last night'],
      [napsToday, napsToday === 1 ? 'nap today' : 'naps today'],
      [formatDuration(total24), 'last 24 hours'],
    ),
    top,
    dayList({
      items: items.filter((i) => i !== running),
      emptyText: 'No sleep logged in the last week.',
      dayTotal: (list) => formatDuration(list.reduce((t, i) => t + length(i), 0)),
      row: (it) => ({
        icon: it.details.type === 'night' ? icons.moon : icons.sun,
        title: typeName(it.details.type),
        sub: `${formatTime(it.started_at)} – ${formatTime(it.ended_at)}`,
        right: formatDuration(length(it)),
      }),
      onOpen: sleepSheet,
      onMore: async () => { days += 7; await app.refresh(); },
    }),
  );
}

function sleepSheet(existing) {
  const isRunning = existing && !existing.ended_at;
  const type = segmented(TYPES, existing?.details.type || guessType());
  const startIn = timeInput(existing?.started_at || new Date(Date.now() - 60 * 60000));
  const endIn = h('input', { type: 'datetime-local', required: !isRunning, value: existing?.ended_at ? toLocalInput(existing.ended_at) : isRunning ? '' : toLocalInput(new Date()) });
  const note = noteInput(existing?.note);

  openSheet(isRunning ? 'Running sleep' : existing ? 'Edit sleep' : 'Add a past sleep',
    sheetForm({
      fields: [
        h('label', {}, 'Type'), type.el,
        ...field('Fell asleep', startIn),
        ...field(isRunning ? 'Woke up (leave empty if still asleep)' : 'Woke up', endIn),
        ...field('Note (optional)', note),
      ],
      saveLabel: existing ? 'Save changes' : 'Save sleep',
      save: async () => {
        const s = readTime(startIn, 'Fell asleep');
        const e = endIn.value ? readTime(endIn, 'Woke up') : null;
        if (!e && !isRunning) throw new Error('Woke up time is missing.');
        if (e && e < s) throw new Error('Woke up must be after fell asleep.');
        const row = { started_at: s, ended_at: e, details: { ...(existing?.details || {}), type: type.value }, note: note.value.trim() || null };
        if (existing) await updateLog(existing.id, row); else await addLog('sleep', row);
        await done(existing ? 'Saved' : 'Sleep logged');
      },
      remove: existing && (async () => { await deleteLog(existing.id); await done('Deleted'); }),
      removeLabel: isRunning ? 'Discard this sleep' : 'Delete sleep',
    }));
}
