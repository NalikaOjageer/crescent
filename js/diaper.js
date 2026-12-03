// Diaper tab: one tap logs a change; tap an entry to add colour, texture or a note.
import { h, icons, openSheet, segmented, sheetForm, toast } from './ui.js';
import { app } from './store.js';
import { since } from './dates.js';
import { loadLogs, addLog, updateLog, deleteLog, done, field, timeInput, noteInput, readTime, dayList, stats, isToday, failed } from './logs.js';

let items = [];
let days = 7;

export const tab = {
  id: 'diaper', label: 'Diaper', icon: icons.diaper,
  async load() { items = await loadLogs(['diaper'], days); },
  render,
};

const TYPES = [['wet', 'Wet'], ['dirty', 'Dirty'], ['both', 'Both'], ['dry', 'Dry']];
const COLORS = ['yellow', 'green', 'brown', 'black', 'red', 'white'];
const TEXTURES = ['runny', 'mushy', 'soft', 'solid'];
const typeName = (v) => TYPES.find(([k]) => k === v)?.[1] || 'Diaper';
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const isWet = (i) => i.details.type === 'wet' || i.details.type === 'both';
const isDirty = (i) => i.details.type === 'dirty' || i.details.type === 'both';

async function quickLog(type) {
  try {
    await addLog('diaper', { details: { type } });
    toast(`${typeName(type)} diaper logged`);
    await app.refresh();
  } catch (e) { failed(e); }
}

function render() {
  const today = items.filter((i) => isToday(i.started_at));
  return h('div', {},
    stats(
      [items[0] ? since(items[0].started_at) : '—', 'since last change'],
      [today.filter(isWet).length, 'wet today'],
      [today.filter(isDirty).length, 'dirty today'],
    ),
    h('div', { class: 'big-buttons' }, TYPES.map(([type, label]) =>
      h('button', { type: 'button', onclick: (e) => { e.currentTarget.disabled = true; quickLog(type); } },
        h('span', { html: icons[type === 'wet' ? 'droplet' : type] }), label))),
    h('p', { class: 'small muted hint' }, 'One tap logs it now. Tap an entry below to change the time or add details.'),
    dayList({
      items,
      emptyText: 'No diaper changes in the last week.',
      dayTotal: (list) => `${list.length} ${list.length === 1 ? 'change' : 'changes'}`,
      row: (it) => {
        const d = it.details;
        const extra = [d.color && cap(d.color), d.texture && cap(d.texture), d.rash && 'Rash', d.blowout && 'Blowout'].filter(Boolean);
        return { icon: icons.diaper, title: typeName(d.type), sub: extra.join(', ') };
      },
      onOpen: diaperSheet,
      onMore: async () => { days += 7; await app.refresh(); },
    }),
  );
}

function select(options, value, emptyLabel) {
  const s = h('select', {}, h('option', { value: '' }, emptyLabel), options.map((o) => h('option', { value: o }, cap(o))));
  // Keep values from Nara that aren't in our short list.
  if (value && !options.includes(value)) s.append(h('option', { value }, cap(value)));
  s.value = value || '';
  return s;
}

function checkbox(label, checked) {
  const box = h('input', { type: 'checkbox' });
  box.checked = !!checked;
  return { box, el: h('label', { class: 'check' }, box, label) };
}

function diaperSheet(existing) {
  const d = existing.details;
  const type = segmented(TYPES, d.type || 'wet', (v) => dirtyFields.forEach((el) => (el.hidden = !(v === 'dirty' || v === 'both'))));
  const color = select(COLORS, d.color, 'Not noted');
  const texture = select(TEXTURES, d.texture, 'Not noted');
  const dirtyFields = [...field('Colour', color), ...field('Texture', texture)];
  dirtyFields.forEach((el) => (el.hidden = !(type.value === 'dirty' || type.value === 'both')));
  const rash = checkbox('Rash', d.rash);
  const blowout = checkbox('Blowout', d.blowout);
  const time = timeInput(existing.started_at);
  const note = noteInput(existing.note);

  openSheet('Edit diaper',
    sheetForm({
      fields: [
        h('label', {}, 'Type'), type.el,
        ...dirtyFields,
        h('div', { class: 'checks' }, rash.el, blowout.el),
        ...field('Time', time),
        ...field('Note (optional)', note),
      ],
      saveLabel: 'Save changes',
      save: async () => {
        const dirty = type.value === 'dirty' || type.value === 'both';
        const details = {
          type: type.value,
          ...(dirty && color.value ? { color: color.value } : {}),
          ...(dirty && texture.value ? { texture: texture.value } : {}),
          ...(rash.box.checked ? { rash: true } : {}),
          ...(blowout.box.checked ? { blowout: true } : {}),
        };
        await updateLog(existing.id, { started_at: readTime(time), details, note: note.value.trim() || null });
        await done('Saved');
      },
      remove: async () => { await deleteLog(existing.id); await done('Deleted'); },
      removeLabel: 'Delete diaper change',
    }));
}
