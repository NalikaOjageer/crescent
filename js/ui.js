// Shared building blocks for every screen: creating elements, icons,
// the toast message, the bottom sheet and friendly error messages.

const sheet = document.getElementById('sheet');
const toastEl = document.getElementById('toast');

/** Create an element. Text is always inserted as text (never HTML), which keeps the app safe from injected markup. */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v; // only used for our own static SVG icons
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// Simple line icons, drawn for Crescent (24×24, they take the text colour).
const svg = (body, w = 1.8) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const icons = {
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>', 2),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 2.4),
  // Tab bar / entry icons
  bottle: svg('<path d="M10 2h4M10.5 2v3M13.5 2v3"/><path d="M9 5h6l1 3v12a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V8z"/><path d="M8 12h3M8 16h3"/>'),
  breast: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/>'),
  bowl: svg('<path d="M3 11h18a9 9 0 0 1-18 0z"/><path d="M8 7c0-1.5 1-2.5 1-4M12 7c0-1.5 1-2.5 1-4M16 7c0-1.5 1-2.5 1-4"/>'),
  pump: svg('<path d="M7 3h10l-2 6H9z"/><path d="M9 9v10a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2V9"/><path d="M12 13v4"/>'),
  diaper: svg('<path d="M3 6h18v4a9 9 0 0 1-18 0z"/><path d="M8 6v3M16 6v3"/>'),
  moon: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  star: svg('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>'),
};

export function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (toastEl.hidden = true), 2400);
}

/** Turn Supabase/Postgres errors into something readable. */
export function friendly(err) {
  const msg = (err && (err.message || err.error_description)) || String(err);
  if (/Invalid login credentials/i.test(msg)) return 'Email or password is incorrect.';
  if (/Email not confirmed/i.test(msg)) return 'Please confirm your email first. Check your inbox for the link.';
  if (/Signups not allowed/i.test(msg)) return 'New sign-ups are turned off for this app.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'No connection. Check your internet and try again.';
  if (/logs_one_running_sleep/.test(msg)) return 'A sleep timer is already running.';
  if (/logs_one_running_breast/.test(msg)) return 'A breastfeed timer is already running.';
  return msg;
}

// ---------------------------------------------------------------------
// Bottom sheet (used for every add/edit form and for Settings)
// ---------------------------------------------------------------------

export function openSheet(title, ...content) {
  const inner = h('div', { class: 'sheet-inner' },
    h('div', { class: 'grabber' }),
    h('div', { class: 'sheet-head' },
      h('h2', {}, title),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', html: icons.close, onclick: closeSheet }),
    ),
    ...content,
  );
  sheet.replaceChildren(inner);
  if (!sheet.open) sheet.showModal();
}
export function closeSheet() { if (sheet.open) sheet.close(); }
export const sheetIsOpen = () => sheet.open;
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); }); // tap the dimmed area to close

/** A row of options where one is chosen, e.g. Formula / Breast milk / Mixed. */
export function segmented(options, value, onChange) {
  const wrap = h('div', { class: 'seg', role: 'radiogroup' });
  const draw = () => wrap.replaceChildren(...options.map(([v, label]) =>
    h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(v === value),
      onclick: () => { value = v; draw(); onChange?.(v); },
    }, label)));
  draw();
  return { el: wrap, get value() { return value; } };
}

/** Standard form: runs `save`, shows errors, disables the button while busy. */
export function sheetForm({ fields, saveLabel, save, remove, removeLabel = 'Delete' }) {
  const err = h('p', { class: 'form-error' });
  const saveBtn = h('button', { class: 'btn-primary', type: 'submit' }, saveLabel);
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      saveBtn.disabled = true;
      try { await save(); }
      catch (e2) { err.textContent = friendly(e2); }
      finally { saveBtn.disabled = false; }
    },
  },
    ...fields,
    err,
    h('div', { class: 'actions stack' },
      saveBtn,
      remove ? h('button', {
        class: 'btn-danger', type: 'button',
        onclick: async (e) => {
          if (!confirm(`${removeLabel}? This can't be undone.`)) return;
          e.target.disabled = true;
          try { await remove(); }
          catch (e2) { err.textContent = friendly(e2); e.target.disabled = false; }
        },
      }, removeLabel) : null,
    ),
  );
  return form;
}
