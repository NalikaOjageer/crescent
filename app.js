// Crescent: milestone tracker.
// Plain JavaScript, no build step. The Supabase library loads from a CDN.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const app = document.getElementById('app');
const sheet = document.getElementById('sheet');
const toastEl = document.getElementById('toast');

const state = {
  session: null,
  me: null,          // my family_members row
  family: null,      // { id, name, invite_code }
  members: [],       // everyone in the family
  child: null,       // { id, name, birth_date }
  milestones: [],
};

// ---------------------------------------------------------------------
// Tiny helpers
// ---------------------------------------------------------------------

/** Create an element. Text is always inserted as text (never HTML), which keeps the app safe from injected markup. */
function h(tag, attrs = {}, ...children) {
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

const icons = {
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
};

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (toastEl.hidden = true), 2400);
}

/** Turn Supabase/Postgres errors into something readable. */
function friendly(err) {
  const msg = (err && (err.message || err.error_description)) || String(err);
  if (/Invalid login credentials/i.test(msg)) return 'Email or password is incorrect.';
  if (/Email not confirmed/i.test(msg)) return 'Please confirm your email first. Check your inbox for the link.';
  if (/Signups not allowed/i.test(msg)) return 'New sign-ups are turned off for this app.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'No connection. Check your internet and try again.';
  return msg;
}

// ---------------------------------------------------------------------
// Dates & ages (all dates are stored as plain YYYY-MM-DD, no time zones)
// ---------------------------------------------------------------------

function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const formatDate = (s) => dateFmt.format(parseDate(s));

/** Whole months between two YYYY-MM-DD dates. */
function monthsBetween(fromISO, toISO) {
  const a = parseDate(fromISO), b = parseDate(toISO);
  let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) m -= 1;
  return m;
}
function daysBetween(fromISO, toISO) {
  return Math.round((parseDate(toISO) - parseDate(fromISO)) / 86400000);
}
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "3 weeks", "13 months", "2 years, 4 months" */
function formatAge(birthISO, atISO) {
  const months = monthsBetween(birthISO, atISO);
  if (months < 0) return null;
  if (months < 1) {
    const days = daysBetween(birthISO, atISO);
    return days < 14 ? plural(days, 'day') : plural(Math.floor(days / 7), 'week');
  }
  if (months < 24) return plural(months, 'month');
  const y = Math.floor(months / 12), m = months % 12;
  return m ? `${plural(y, 'year')}, ${plural(m, 'month')}` : plural(y, 'year');
}

/** Bucket used for the timeline headings. */
function ageGroup(birthISO, atISO) {
  const m = monthsBetween(birthISO, atISO);
  if (m < 0) return 'Before birth';
  if (m < 12) { const lo = Math.floor(m / 3) * 3; return `${lo}–${lo + 3} months`; }
  if (m < 24) return m < 18 ? '12–18 months' : '18–24 months';
  return `${Math.floor(m / 12)} years`;
}

// ---------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------

const configured = !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_KEY.startsWith('YOUR-');
const db = configured
  ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

async function must(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}

async function loadFamily() {
  const uid = state.session.user.id;
  const members = await must(db.from('family_members').select('family_id, user_id, display_name, created_at').order('created_at'));
  state.me = members.find((m) => m.user_id === uid) || null;
  if (!state.me) { state.family = null; return; }

  const fid = state.me.family_id;
  state.members = members.filter((m) => m.family_id === fid);
  const [families, children] = await Promise.all([
    must(db.from('families').select('id, name, invite_code').eq('id', fid)),
    must(db.from('children').select('id, name, birth_date').eq('family_id', fid).order('created_at')),
  ]);
  state.family = families[0];
  state.child = children[0] || null;
  await loadMilestones();
}

async function loadMilestones() {
  if (!state.child) { state.milestones = []; return; }
  state.milestones = await must(
    db.from('milestones')
      .select('id, title, achieved_on, note, logged_by, created_at')
      .eq('child_id', state.child.id)
      .order('achieved_on', { ascending: false })
      .order('created_at', { ascending: false })
  );
}

// ---------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------

async function route() {
  if (!configured) return renderNotConfigured();
  if (!state.session) return renderAuth();
  try {
    await loadFamily();
  } catch (e) {
    return renderError(e);
  }
  if (!state.me) return renderOnboarding();
  renderMain();
}

function show(...nodes) {
  app.replaceChildren(...nodes);
  window.scrollTo(0, 0);
}

function renderError(e) {
  show(h('div', { class: 'welcome stack' },
    h('h2', {}, 'Something went wrong'),
    h('p', { class: 'muted' }, friendly(e)),
    h('button', { class: 'btn-primary', onclick: route }, 'Try again'),
  ));
}

function renderNotConfigured() {
  show(h('div', { class: 'welcome stack' },
    h('h1', {}, 'Almost there'),
    h('p', { class: 'muted' }, 'Open config.js and paste in your Supabase project URL and publishable key. The README walks you through it.'),
  ));
}

// ---------------------------------------------------------------------
// Sign in / create account
// ---------------------------------------------------------------------

function renderAuth(mode = 'signin') {
  const err = h('p', { class: 'form-error' });
  const email = h('input', { type: 'email', id: 'email', autocomplete: 'email', required: true, inputmode: 'email', autocapitalize: 'off' });
  const password = h('input', {
    type: 'password', id: 'password', required: true, minlength: mode === 'signup' ? 8 : null,
    autocomplete: mode === 'signin' ? 'current-password' : 'new-password',
  });
  const submit = h('button', { class: 'btn-primary', type: 'submit' }, mode === 'signin' ? 'Sign in' : 'Create account');

  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      submit.disabled = true;
      try {
        if (mode === 'signin') {
          await must(db.auth.signInWithPassword({ email: email.value.trim(), password: password.value }));
        } else {
          const data = await must(db.auth.signUp({
            email: email.value.trim(), password: password.value,
            options: { emailRedirectTo: location.origin + location.pathname },
          }));
          if (!data.session) {
            show(h('div', { class: 'welcome stack' },
              h('h1', {}, 'Check your email'),
              h('p', { class: 'muted' }, `We sent a confirmation link to ${email.value.trim()}. Tap it, then come back here and sign in.`),
              h('button', { class: 'btn-primary', onclick: () => renderAuth('signin') }, 'Back to sign in'),
            ));
          }
        }
      } catch (e2) {
        err.textContent = friendly(e2);
      } finally {
        submit.disabled = false;
      }
    },
  },
    h('label', { for: 'email' }, 'Email'), email,
    h('label', { for: 'password' }, 'Password'), password,
    mode === 'signup' ? h('p', { class: 'small muted', style: 'margin-top:6px' }, 'At least 8 characters.') : null,
    err,
    h('div', { style: 'margin-top:16px' }, submit),
  );

  show(h('div', { class: 'welcome' },
    h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }),
    h('h1', {}, 'Crescent'),
    h('p', { class: 'muted' }, 'Every little first, kept safe in one place.'),
    form,
    h('p', { class: 'switch' },
      h('button', { class: 'btn-ghost', type: 'button', onclick: () => renderAuth(mode === 'signin' ? 'signup' : 'signin') },
        mode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in')),
  ));
}

// ---------------------------------------------------------------------
// First-time setup: start a family, or join with an invite code
// ---------------------------------------------------------------------

function renderOnboarding(tab = 'create') {
  const err = h('p', { class: 'form-error' });
  const yourName = h('input', { id: 'yourName', required: true, maxlength: 40, autocomplete: 'given-name', placeholder: 'e.g. Mama' });

  let fields, submitLabel, action;
  if (tab === 'create') {
    const childName = h('input', { id: 'childName', required: true, maxlength: 40, placeholder: "Your daughter's name" });
    const birth = h('input', { id: 'birth', type: 'date', required: true, max: todayISO() });
    fields = [
      h('label', { for: 'childName' }, "Child's name"), childName,
      h('label', { for: 'birth' }, 'Date of birth'), birth,
    ];
    submitLabel = 'Start our log';
    action = () => must(db.rpc('create_family', {
      p_display_name: yourName.value.trim(), p_child_name: childName.value.trim(), p_child_birth_date: birth.value,
    }));
  } else {
    const code = h('input', { id: 'code', required: true, maxlength: 10, autocapitalize: 'characters', autocomplete: 'off', placeholder: 'e.g. 7F3A9C21B0', style: 'text-transform:uppercase;letter-spacing:.1em' });
    fields = [h('label', { for: 'code' }, 'Invite code'), code,
      h('p', { class: 'small muted', style: 'margin-top:6px' }, 'Ask your partner. It\'s under Settings in their app.')];
    submitLabel = 'Join';
    action = () => must(db.rpc('join_family', { p_invite_code: code.value.trim(), p_display_name: yourName.value.trim() }));
  }

  const submit = h('button', { class: 'btn-primary', type: 'submit' }, submitLabel);
  const tabBtn = (id, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === id), onclick: () => renderOnboarding(id) }, label);

  show(h('div', { class: 'welcome' },
    h('h1', {}, 'Welcome!'),
    h('p', { class: 'muted' }, 'Set up your family space. Only the two of you will be able to see it.'),
    h('div', { class: 'tabs', role: 'tablist' }, tabBtn('create', 'Start new'), tabBtn('join', 'Join partner')),
    h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        err.textContent = '';
        submit.disabled = true;
        try { await action(); await route(); }
        catch (e2) { err.textContent = friendly(e2); submit.disabled = false; }
      },
    },
      h('label', { for: 'yourName' }, 'Your name'), yourName,
      ...fields,
      err,
      h('div', { style: 'margin-top:16px' }, submit),
    ),
    h('p', { class: 'switch' }, h('button', { class: 'btn-ghost', type: 'button', onclick: () => db.auth.signOut() }, 'Sign out')),
  ));
}

// ---------------------------------------------------------------------
// Main screen: milestone timeline
// ---------------------------------------------------------------------

function nameFor(userId) {
  if (userId === state.session.user.id) return 'you';
  return state.members.find((m) => m.user_id === userId)?.display_name || 'a family member';
}

function renderMain() {
  const child = state.child;
  const today = todayISO();
  const ageNow = child?.birth_date ? formatAge(child.birth_date, today) : null;
  const list = state.milestones;

  const header = h('div', { class: 'topbar' },
    h('div', { class: 'child-head' },
      h('div', { class: 'eyebrow' }, 'Milestones'),
      h('h1', {}, child ? child.name : 'Your little one'),
      ageNow ? h('p', { class: 'age' }, `${ageNow} old`) : null,
    ),
    h('button', { class: 'icon-btn', 'aria-label': 'Settings', html: icons.gear, onclick: openSettings }),
  );

  let body;
  if (!list.length) {
    body = h('div', { class: 'empty' },
      h('div', { class: 'big', 'aria-hidden': 'true' }, '🌱'),
      h('h2', {}, 'No milestones yet'),
      h('p', { class: 'muted' }, 'First smile, first word, first wobbly steps. Tap the button below to log the first one.'),
    );
  } else {
    const thisMonth = list.filter((m) => m.achieved_on.slice(0, 7) === today.slice(0, 7)).length;
    const stats = h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('b', {}, list.length), h('span', {}, list.length === 1 ? 'milestone' : 'milestones')),
      h('div', { class: 'stat' }, h('b', {}, thisMonth), h('span', {}, 'this month')),
      h('div', { class: 'stat' }, h('b', {}, relativeDays(list[0].achieved_on)), h('span', {}, 'latest')),
    );

    // Group by age band (or by year if there's no birth date).
    const groups = new Map();
    for (const m of list) {
      const key = child?.birth_date ? ageGroup(child.birth_date, m.achieved_on) : m.achieved_on.slice(0, 4);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(m);
    }

    body = h('div', {}, stats,
      [...groups].map(([title, items]) => [
        h('h3', { class: 'group-title' }, title),
        h('ul', { class: 'timeline' }, items.map(milestoneCard)),
      ]),
    );
  }

  const fab = h('button', { class: 'btn-primary fab', onclick: () => openEditor() },
    h('span', { html: icons.plus, style: 'display:flex' }), 'Add milestone');

  show(header, body, fab);
}

function relativeDays(iso) {
  const d = daysBetween(iso, todayISO());
  if (d <= 0) return 'Today';
  if (d === 1) return '1 day';
  if (d < 30) return `${d} days`;
  const m = monthsBetween(iso, todayISO());
  return m < 12 ? `${m} mo` : `${Math.floor(m / 12)} yr`;
}

function milestoneCard(m) {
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

// ---------------------------------------------------------------------
// Bottom sheet
// ---------------------------------------------------------------------

function openSheet(title, ...content) {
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
function closeSheet() { if (sheet.open) sheet.close(); }
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); }); // tap the dimmed area to close

// ---------------------------------------------------------------------
// Add / edit milestone
// ---------------------------------------------------------------------

function openEditor(existing = null) {
  const err = h('p', { class: 'form-error' });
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

  const save = h('button', { class: 'btn-primary', type: 'submit' }, existing ? 'Save changes' : 'Save milestone');

  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      if (date.value > todayISO()) { err.textContent = "That date is in the future."; return; }
      save.disabled = true;
      const row = { title: title.value.trim(), achieved_on: date.value, note: note.value.trim() || null };
      try {
        if (existing) {
          await must(db.from('milestones').update(row).eq('id', existing.id));
        } else {
          await must(db.from('milestones').insert({ ...row, family_id: state.family.id, child_id: state.child.id }));
        }
        closeSheet();
        await loadMilestones();
        renderMain();
        toast(existing ? 'Saved' : 'Milestone added 🎉');
      } catch (e2) {
        err.textContent = friendly(e2);
        save.disabled = false;
      }
    },
  },
    h('label', { for: 'm-title' }, 'Milestone'), title,
    h('label', { for: 'm-date' }, 'Date'), date, ageHint,
    h('label', { for: 'm-note' }, 'Note (optional)'), note,
    err,
    h('div', { class: 'actions stack' },
      save,
      existing ? h('button', {
        class: 'btn-danger', type: 'button',
        onclick: async (e) => {
          if (!confirm(`Delete "${existing.title}"? This can't be undone.`)) return;
          e.target.disabled = true;
          try {
            await must(db.from('milestones').delete().eq('id', existing.id));
            closeSheet();
            await loadMilestones();
            renderMain();
            toast('Deleted');
          } catch (e2) { err.textContent = friendly(e2); e.target.disabled = false; }
        },
      }, 'Delete milestone') : null,
    ),
  );

  openSheet(existing ? 'Edit milestone' : 'New milestone', form);
  if (!existing) setTimeout(() => title.focus(), 250);
}

// ---------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------

function openSettings() {
  const err = h('p', { class: 'form-error' });
  const myName = h('input', { id: 's-name', required: true, maxlength: 40, value: state.me.display_name });
  const childName = h('input', { id: 's-child', required: true, maxlength: 40, value: state.child?.name || '' });
  const birth = h('input', { id: 's-birth', type: 'date', max: todayISO(), value: state.child?.birth_date || '' });
  const code = state.family.invite_code;
  const full = state.members.length >= 2;

  const save = h('button', { class: 'btn-primary', type: 'submit' }, 'Save');

  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      save.disabled = true;
      try {
        await Promise.all([
          must(db.from('family_members').update({ display_name: myName.value.trim() })
            .eq('family_id', state.family.id).eq('user_id', state.session.user.id)),
          state.child && must(db.from('children').update({ name: childName.value.trim(), birth_date: birth.value || null })
            .eq('id', state.child.id)),
        ]);
        closeSheet();
        await loadFamily();
        renderMain();
        toast('Saved');
      } catch (e2) { err.textContent = friendly(e2); save.disabled = false; }
    },
  },
    h('div', { class: 'settings-section' },
      h('label', { for: 's-name' }, 'Your name'), myName,
      h('label', { for: 's-child' }, "Child's name"), childName,
      h('label', { for: 's-birth' }, 'Date of birth'), birth,
    ),
    err,
    h('div', { class: 'actions' }, save),
  );

  const family = h('div', { class: 'settings-section' },
    h('label', {}, 'Family'),
    h('ul', { class: 'member-list' }, state.members.map((m) =>
      h('li', {}, m.display_name, m.user_id === state.session.user.id ? h('span', { class: 'muted' }, ' (you)') : null))),
    full ? null : [
      h('label', {}, 'Invite your partner'),
      h('p', { class: 'small muted' }, 'They create an account, choose "Join partner" and type this code:'),
      h('div', { class: 'code-box' },
        h('code', {}, code),
        h('button', {
          class: 'btn-ghost', type: 'button',
          onclick: async () => {
            try {
              if (navigator.share) await navigator.share({ text: `Join us on Crescent with code ${code}` });
              else { await navigator.clipboard.writeText(code); toast('Code copied'); }
            } catch { /* user cancelled the share sheet */ }
          },
        }, 'Share'),
      ),
    ],
  );

  openSheet('Settings',
    form,
    family,
    h('div', { class: 'actions stack' },
      h('p', { class: 'small muted', style: 'text-align:center' }, `Signed in as ${state.session.user.email}`),
      h('button', { class: 'btn-secondary', type: 'button', onclick: async () => { closeSheet(); await db.auth.signOut(); } }, 'Sign out'),
    ),
  );
}

// ---------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------

async function boot() {
  if (!configured) return renderNotConfigured();

  const { data } = await db.auth.getSession();
  state.session = data.session;

  db.auth.onAuthStateChange((event, session) => {
    const changedUser = (session?.user?.id || null) !== (state.session?.user?.id || null);
    state.session = session;
    if (changedUser) setTimeout(route, 0); // let Supabase finish before querying
  });

  await route();

  // When you reopen the app, pull in anything your partner logged meanwhile.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !state.me || sheet.open) return;
    try { await loadMilestones(); renderMain(); } catch { /* offline: keep what we have */ }
  });
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

boot();
