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

// Icons, drawn for Crescent: soft two-tone shapes (an outline plus a light
// fill), 24×24, in the current text colour. F marks the filled part.
const svg = (body, w = 2) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const F = 'fill="currentColor" fill-opacity=".22"';

export const icons = {
  gear: svg(`<circle cx="12" cy="12" r="3" ${F}/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>`, 1.8),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>', 2.2),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 2.4),
  // Sections and entries
  bottle: svg(`<path d="M10.5 2.5h3l.6 3h-4.2z"/><rect x="8.5" y="5.5" width="7" height="2.6" rx="1.2"/><path d="M9 14h6v5.4a2.6 2.6 0 0 1-2.6 2.6h-.8A2.6 2.6 0 0 1 9 19.4z" ${F} stroke="none"/><path d="M9 8.1h6v11.3a2.6 2.6 0 0 1-2.6 2.6h-.8A2.6 2.6 0 0 1 9 19.4z"/>`),
  breast: svg(`<path d="M12 20.5s-7.5-4.6-7.5-10.4A4.1 4.1 0 0 1 12 7.6a4.1 4.1 0 0 1 7.5 2.5c0 5.8-7.5 10.4-7.5 10.4z" ${F}/>`),
  bowl: svg(`<path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0z" ${F}/><path d="M16.5 3.5l-3.2 6.5"/><circle cx="17.2" cy="3.2" r=".9"/>`),
  pump: svg(`<path d="M5.5 4h13l-3.3 5.5H8.8z" ${F}/><path d="M9.5 9.5v9a2.5 2.5 0 0 0 5 0v-9"/><path d="M9.5 15h5"/>`),
  diaper: svg(`<path d="M3.5 6.5h17v3.3a8.5 8.5 0 0 1-17 0z" ${F}/><path d="M7.5 6.5v3M16.5 6.5v3"/>`),
  moon: svg(`<path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1z" ${F}/><path d="M17 4.5v2M16 5.5h2"/>`),
  sun: svg(`<circle cx="12" cy="12" r="4.2" ${F}/><path d="M12 2.8v1.6M12 19.6v1.6M5.5 5.5l1.1 1.1M17.4 17.4l1.1 1.1M2.8 12h1.6M19.6 12h1.6M5.5 18.5l1.1-1.1M17.4 6.6l1.1-1.1"/>`),
  star: svg(`<path d="M12 3.2l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.6l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z" ${F}/>`),
  droplet: svg(`<path d="M12 3c3.6 4.5 6 7.7 6 10.7a6 6 0 0 1-12 0C6 10.7 8.4 7.5 12 3z" ${F}/><path d="M9.5 14.5a2.5 2.5 0 0 0 2 2"/>`),
  dirty: svg(`<circle cx="8.8" cy="15" r="3.6" ${F}/><circle cx="15.6" cy="13.2" r="2.7" ${F}/><circle cx="12.8" cy="7.8" r="2" ${F}/>`),
  both: svg(`<path d="M8 3.5c2.2 2.8 3.7 4.8 3.7 6.7a3.7 3.7 0 0 1-7.4 0c0-1.9 1.5-3.9 3.7-6.7z" ${F}/><circle cx="16.3" cy="15.6" r="3.6" ${F}/>`),
  dry: svg(`<path d="M12 21c0-6.5 3.2-11.5 8.5-13.5C19.4 14 16.6 19.2 12 21z" ${F}/><path d="M12 21c-.5-4.3-2.7-7.4-7.5-9 .6 5 3.3 8.2 7.5 9z" ${F}/>`),
};

// The picture on the big card at the top of each tab: a soft watercolour
// wash blooming from the corner, with a small hand-drawn ink character on
// top (a smiling bottle, a sleepy moon…), sparkles, dots and hearts.
// Colours come from styles.css, so each takes its section's colour and
// adapts to dark mode. The wobbly edges come from SVG filters.
const defs = `<defs>
  <filter id="wc-wash" x="-20%" y="-20%" width="140%" height="140%">
    <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="3" seed="7" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="18" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feGaussianBlur in="d" stdDeviation="1.4"/>
  </filter>
  <filter id="wc-ink" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="1" seed="3" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="1.2" xChannelSelector="R" yChannelSelector="G"/>
  </filter>
</defs>`;

// Layered watercolour blobs in the bottom-right corner, plus splatter dots.
const wash = `<g filter="url(#wc-wash)">
  <path class="wc-wash" opacity=".38" d="M132 140 C130 116 150 104 172 108 C176 84 204 70 228 80 C240 52 278 40 300 52 C312 30 330 30 330 40 V140 Z"/>
  <path class="wc-wash" opacity=".32" d="M176 140 C176 122 196 112 214 118 C222 98 252 92 268 104 C282 86 312 84 330 96 V140 Z"/>
  <path class="wc-wash" opacity=".25" d="M236 140 C240 126 262 120 280 128 C292 116 318 116 330 124 V140 Z"/>
</g>
<g class="wc-wash">
  <circle cx="150" cy="96" r="2.4" opacity=".5"/><circle cx="162" cy="84" r="1.4" opacity=".5"/><circle cx="196" cy="62" r="2" opacity=".45"/>
  <circle cx="214" cy="48" r="1.3" opacity=".45"/><circle cx="140" cy="124" r="1.6" opacity=".5"/>
</g>`;

const sparkle = (x, y, r = 5) =>
  `<path class="i-line" d="M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z"/>`;
const heart = (x, y, s = 1) =>
  `<path class="i-line i-pink" transform="translate(${x} ${y}) scale(${s})" d="M0 6 C-7 1 -7 -5 -3 -6 C-1 -6.5 0 -5 0 -3.5 C0 -5 1 -6.5 3 -6 C7 -5 7 1 0 6 Z"/>`;
const dots = (...pts) => pts.map(([x, y, r = 1.6]) => `<circle class="i-dot" cx="${x}" cy="${y}" r="${r}"/>`).join('');
// A kawaii face: two eyes (dots, or sleepy arcs), a small smile and pink cheeks.
// onLight: the face sits on a light shape (moon, star, heart), so it keeps
// dark ink even at night.
const face = (x, y, { gap = 7, sleepy = false, size = 1, onLight = false, scale = 1.5 } = {}) => {
  const e = gap / 2;
  const ink = onLight ? ' i-dark' : '';
  const eyes = sleepy
    ? `<path class="i-line${ink}" d="M${x - e - 2} ${y + 1} q2 -2 4 0 M${x + e - 2} ${y + 1} q2 -2 4 0"/>`
    : `<circle class="i-dot${ink}" cx="${x - e}" cy="${y}" r="${1.3 * size}"/><circle class="i-dot${ink}" cx="${x + e}" cy="${y}" r="${1.3 * size}"/>`;
  // Every face has the same small open smile with a pink tongue (as on the app icon).
  const mouth = `<path class="i-dot${ink} i-mouth" d="M${x - 2.6} ${y + 2.6} q2.6 4 5.2 0 z"/>
    <ellipse class="i-tongue" cx="${x}" cy="${y + 4.3}" rx="1.3" ry=".75"/>`;
  return `<g transform="translate(${x} ${y}) scale(${scale}) translate(${-x} ${-y})">${eyes}${mouth}
    <ellipse class="i-blush" cx="${x - e - 3.5}" cy="${y + 3.2}" rx="2.6" ry="1.6"/><ellipse class="i-blush" cx="${x + e + 3.5}" cy="${y + 3.2}" rx="2.6" ry="1.6"/></g>`;
};
// A little sprig with leaves and a five-petal flower.
const sprig = (x, y) => `<g transform="translate(${x} ${y})">
  <path class="i-line" d="M0 0 C6 -6 10 -14 12 -24"/>
  <path class="i-line i-leaf" d="M4 -8 C-2 -10 -6 -14 -6 -18 C0 -17 3 -13 4 -8 Z"/>
  <path class="i-line i-leaf" d="M9 -16 C15 -17 18 -21 19 -25 C13 -25 10 -21 9 -16 Z"/>
  <g transform="translate(12 -28)">${[0, 72, 144, 216, 288].map((a) => `<circle class="i-line i-paper" cx="0" cy="-3.6" r="3" transform="rotate(${a})"/>`).join('')}
  <circle class="i-sun" r="2"/></g></g>`;

const SCENES = {
  // A smiling baby bottle
  feed: `<g class="keep-light k-feed" transform="translate(252 84) scale(1.18) rotate(12) translate(-252 -84)">
      <path class="i-line i-paper" d="M246 46 C246 38 258 38 258 46 L259 52 H245 Z"/>
      <rect class="i-line i-tint" x="240" y="52" width="24" height="9" rx="3"/>
      <rect class="i-line i-paper" x="238" y="61" width="28" height="54" rx="10"/>
      <path class="i-milk" d="M238.8 88 H265.2 V105 a9.2 9.2 0 0 1 -9.2 9.2 h-8 a9.2 9.2 0 0 1 -9.2 -9.2 Z"/>
      <path class="i-line" d="M238 88 H266 M241 72 h5 M241 79 h5"/>
      <g>${face(252, 95, { scale: 1.3 })}</g></g>
    ${heart(210, 64)}${heart(296, 58, .8)}${sparkle(222, 40)}${sparkle(300, 92, 4)}${dots([280, 40], [204, 92, 1.3], [312, 74, 1.2])}
    ${sprig(176, 132)}`,

  // A happy diaper with soap bubbles
  diaper: `<g class="keep-light k-diaper"><path class="i-line i-paper" d="M212 66 H292 V78 C282 82 274 90 270 102 C266 112 260 116 252 116 C244 116 238 112 234 102 C230 90 222 82 212 78 Z"/>
    <path class="i-line" d="M212 74 H292"/>
    <path class="i-line" d="M222 80 C230 86 234 94 236 102 M282 80 C274 86 270 94 268 102" stroke-dasharray="2 3"/>
    <rect class="i-line i-tint" x="206" y="66" width="11" height="10" rx="3"/><rect class="i-line i-tint" x="287" y="66" width="11" height="10" rx="3"/>
    ${face(252, 90, { gap: 10, scale: 1.6 })}</g>
    <circle class="i-line i-bubble" cx="196" cy="62" r="9"/><path class="i-line" d="M191 58 q2 -3 5 -3"/>
    <circle class="i-line i-bubble" cx="214" cy="42" r="5.5"/><circle class="i-line i-bubble" cx="300" cy="52" r="7"/><path class="i-line" d="M296 49 q1.5 -2.5 4 -2.5"/>
    <circle class="i-line i-bubble" cx="282" cy="34" r="3.5"/>
    ${sparkle(240, 50)}${heart(178, 96, .8)}${dots([312, 84], [190, 116, 1.3], [262, 40, 1.2])}`,

  // A sleepy crescent moon with stars
  sleep: `<path class="i-line i-sun" d="M258 42 C232 46 220 72 230 96 C240 118 268 124 288 110 C264 114 246 98 246 78 C246 62 252 50 258 42 Z"/>
    ${face(239, 87, { gap: 6, sleepy: true, onLight: true, scale: 1.35 })}
    <path class="i-line i-star" d="M290 52 l2.4 5 5.4 .8 -3.9 3.8 .9 5.4 -4.8 -2.6 -4.8 2.6 .9 -5.4 -3.9 -3.8 5.4 -.8 Z"/>
    <path class="i-line i-star" d="M206 52 l1.6 3.4 3.7 .5 -2.7 2.6 .6 3.7 -3.2 -1.8 -3.2 1.8 .6 -3.7 -2.7 -2.6 3.7 -.5 Z"/>
    <path class="i-line" d="M296 82 h7 l-7 8 h7 M306 70 h5 l-5 6 h5"/>
    ${sparkle(222, 34, 4)}${sparkle(312, 106, 4)}${heart(200, 98, .8)}${dots([276, 34], [214, 118, 1.3], [306, 40, 1.2])}
    ${sprig(282, 134)}`,

  // A beaming star for her firsts
  firsts: `<path class="i-line i-star" d="M252 42 l11 22.4 24.6 3.6 -17.8 17.4 4.2 24.6 -22 -11.6 -22 11.6 4.2 -24.6 -17.8 -17.4 24.6 -3.6 Z"/>
    ${face(252, 79, { gap: 9, onLight: true, scale: 1.6 })}
    ${sparkle(212, 46)}${sparkle(300, 46, 4)}${sparkle(292, 108, 3.5)}${heart(206, 96)}${dots([226, 30], [312, 72, 1.3], [200, 72, 1.2])}
    ${sprig(176, 134)}`,

  // A sprout in a smiling pot
  growth: `<path class="i-line" d="M252 92 C252 78 250 66 252 54"/>
    <path class="i-line i-leaf" d="M252 70 C240 70 230 62 228 52 C240 52 250 58 252 70 Z"/>
    <path class="i-line i-leaf" d="M252 58 C262 58 272 50 274 40 C262 40 254 46 252 58 Z"/>
    <g class="keep-light k-growth"><path class="i-line i-tint" d="M226 92 H278 L272 124 H232 Z"/><path class="i-line" d="M224 92 H280"/>
    ${face(252, 105, { gap: 10, scale: 1.5 })}</g>
    ${sparkle(214, 50)}${sparkle(294, 70, 4)}${heart(296, 104, .8)}${dots([232, 36], [306, 50, 1.3], [208, 110, 1.2])}`,

  // A heart wearing a plaster
  health: `<path class="i-line i-pinkfill" d="M252 124 C220 104 212 84 220 70 C228 56 246 58 252 72 C258 58 276 56 284 70 C292 84 284 104 252 124 Z"/>
    ${face(252, 90, { gap: 12, onLight: true, scale: 1.6 })}
    <g transform="rotate(-28 270 72)"><rect class="i-line i-paper" x="258" y="66" width="26" height="10" rx="5"/><rect class="i-tint" x="267" y="67" width="8" height="8" opacity=".7"/></g>
    ${sparkle(212, 52)}${sparkle(302, 56, 4)}${heart(306, 100, .8)}${dots([230, 40], [198, 96, 1.3], [290, 36, 1.2])}`,
};

export const heroArt = (kind = document.body.dataset.tab) =>
  `<svg viewBox="0 0 320 140" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">${defs}${wash}<g filter="url(#wc-ink)">${SCENES[kind] || SCENES.feed}</g></svg>`;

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
