// Baby Firsts tab (the milestones from version 1), grouped by age.
import { h, icons, openSheet, sheetForm } from './ui.js';
import { db, state, must, nameFor } from './store.js';
import { todayISO, formatDate, formatAge, ageGroup, relativeDays } from './dates.js';
import { done } from './logs.js';

let milestones = [];

export const tab = {
  id: 'firsts', label: 'Firsts', icon: icons.star,
  async load() {
    milestones = await must(
      db.from('milestones')
        .select('id, title, achieved_on, note, logged_by, created_at')
        .eq('child_id', state.child.id)
        .order('achieved_on', { ascending: false })
        .order('created_at', { ascending: false })
    );
  },
  render,
};

function render() {
  const child = state.child;
  const today = todayISO();
  const list = milestones;
  const add = h('div', { class: 'quick single' },
    h('button', { type: 'button', onclick: () => openEditor() }, h('span', { html: icons.plus }), 'Add a first'));

  if (!list.length) {
    return h('div', {},
      add,
      h('div', { class: 'empty' },
        h('h2', {}, 'No firsts yet'),
        h('p', { class: 'muted' }, 'First smile, first word, first wobbly steps. Tap the button above to log the first one.')));
  }

  const thisMonth = list.filter((m) => m.achieved_on.slice(0, 7) === today.slice(0, 7)).length;

  // Group by age band (or by year if there's no birth date).
  const groups = new Map();
  for (const m of list) {
    const key = child?.birth_date ? ageGroup(child.birth_date, m.achieved_on) : m.achieved_on.slice(0, 4);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }

  return h('div', {},
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('b', {}, list.length), h('span', {}, list.length === 1 ? 'first' : 'firsts')),
      h('div', { class: 'stat' }, h('b', {}, thisMonth), h('span', {}, 'this month')),
      h('div', { class: 'stat' }, h('b', {}, relativeDays(list[0].achieved_on)), h('span', {}, 'latest')),
    ),
    add,
    [...groups].map(([title, items]) => [
      h('h3', { class: 'group-title' }, title),
      h('ul', { class: 'timeline' }, items.map(card)),
    ]),
  );
}

function card(m) {
  const age = state.child?.birth_date ? formatAge(state.child.birth_date, m.achieved_on) : null;
  return h('li', {},
    h('button', { class: 'card', onclick: () => openEditor(m), 'aria-label': `Edit ${m.title}` },
      h('h3', {}, m.title),
      h('div', { class: 'meta' },
        h('span', {}, formatDate(m.achieved_on)),
        age ? h('span', { class: 'pill' }, `at ${age}`) : null,
      ),
      m.note ? h('p', { class: 'note' }, m.note) : null,
      h('p', { class: 'by' }, `Logged by ${nameFor(m.logged_by)}`),
    ),
  );
}

function openEditor(existing = null) {
  const title = h('input', { id: 'm-title', required: true, maxlength: 120, placeholder: 'e.g. First steps', value: existing?.title || '' });
  const date = h('input', { id: 'm-date', type: 'date', required: true, max: todayISO(), value: existing?.achieved_on || todayISO() });
  const note = h('textarea', { id: 'm-note', maxlength: 2000, placeholder: 'What happened? Where were you? Who was there?' });
  note.value = existing?.note || '';
  const ageHint = h('p', { class: 'small muted', style: 'margin-top:6px' });
  const updateHint = () => {
    const b = state.child?.birth_date;
    const a = b && date.value ? formatAge(b, date.value) : null;
    ageHint.textContent = a ? `${state.child.name} was ${a} old.` : '';
  };
  date.addEventListener('input', updateHint);
  updateHint();

  openSheet(existing ? 'Edit first' : 'New first',
    sheetForm({
      fields: [
        h('label', { for: 'm-title' }, 'What happened'), title,
        h('label', { for: 'm-date' }, 'Date'), date, ageHint,
        h('label', { for: 'm-note' }, 'Note (optional)'), note,
      ],
      saveLabel: existing ? 'Save changes' : 'Save first',
      save: async () => {
        if (date.value > todayISO()) throw new Error('That date is in the future.');
        const row = { title: title.value.trim(), achieved_on: date.value, note: note.value.trim() || null };
        if (existing) await must(db.from('milestones').update(row).eq('id', existing.id));
        else await must(db.from('milestones').insert({ ...row, family_id: state.family.id, child_id: state.child.id }));
        await done(existing ? 'Saved' : 'First added 🎉');
      },
      remove: existing && (async () => {
        await must(db.from('milestones').delete().eq('id', existing.id));
        await done('Deleted');
      }),
      removeLabel: 'Delete this first',
    }));
  if (!existing) setTimeout(() => title.focus(), 250);
}
