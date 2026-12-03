// Crescent: baby tracker for two parents.
// Plain JavaScript modules, no build step. This file starts the app, handles
// signing in, first-time setup, the tab bar and Settings. Each tab lives in
// its own file in js/.
import { IS_TEST } from './config.js';
import { h, icons, openSheet, closeSheet, sheetIsOpen, toast, friendly } from './js/ui.js';
import { db, state, configured, loadFamily, must, app as appHooks } from './js/store.js';
import { todayISO, formatAge } from './js/dates.js';
import { tab as feed } from './js/feed.js';
import { tab as diaper } from './js/diaper.js';
import { tab as sleep } from './js/sleep.js';
import { tab as firsts } from './js/firsts.js';
import { openNaraImport } from './js/nara.js';

// On your Mac the app talks to the test project; show that clearly.
if (IS_TEST) document.body.append(h('div', { class: 'test-badge' }, 'Test data'));

const root = document.getElementById('app');
const TABS = [feed, diaper, sleep, firsts];
const currentTab = () => TABS.find((t) => `#${t.id}` === location.hash) || TABS[0];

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
  await openTab(currentTab());
}

function show(...nodes) {
  root.replaceChildren(...nodes);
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

function renderOnboarding(which = 'create') {
  const err = h('p', { class: 'form-error' });
  const yourName = h('input', { id: 'yourName', required: true, maxlength: 40, autocomplete: 'given-name', placeholder: 'e.g. Mama' });

  let fields, submitLabel, action;
  if (which === 'create') {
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
  const tabBtn = (id, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(which === id), onclick: () => renderOnboarding(id) }, label);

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
// Main screen: header, the current tab, and the tab bar
// ---------------------------------------------------------------------

function greeting() {
  const hr = new Date().getHours();
  const part = hr < 5 ? 'Hello' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  return state.me?.display_name ? `${part}, ${state.me.display_name}` : part;
}

function header(t) {
  const child = state.child;
  const ageNow = child?.birth_date ? formatAge(child.birth_date, todayISO()) : null;
  document.body.dataset.tab = t.id; // sets the section colour
  return h('div', {},
    h('div', { class: 'topbar' },
      h('div', { class: 'child-head' },
        h('div', { class: 'avatar', 'aria-hidden': 'true' }, (child?.name || '?').trim().charAt(0).toUpperCase()),
        h('div', {},
          h('div', { class: 'eyebrow' }, greeting()),
          h('h1', {}, child ? child.name : 'Your little one'),
          ageNow ? h('p', { class: 'age' }, `${ageNow} old`) : null,
        ),
      ),
      h('button', { class: 'icon-btn', 'aria-label': 'Settings', html: icons.gear, onclick: openSettings }),
    ),
    h('h2', { class: 'page-title' }, t.label),
  );
}

function tabBar(active) {
  return h('nav', { class: 'tabbar', 'aria-label': 'Sections' },
    TABS.map((t) => h('a', {
      href: `#${t.id}`, 'aria-current': t === active ? 'page' : null,
    }, h('span', { class: 'tab-icon', html: t.icon }), h('span', { class: 'tab-label' }, t.label))));
}

/** Draw the current tab with the data it already has. */
function draw({ keepScroll = false } = {}) {
  const t = currentTab();
  const y = window.scrollY;
  root.replaceChildren(header(t), t.render(), tabBar(t));
  window.scrollTo(0, keepScroll ? y : 0);
}

/** Switch to a tab: show it straight away with a spinner, then load its data. */
async function openTab(t) {
  root.replaceChildren(header(t), h('div', { class: 'splash small' }, h('div', { class: 'spinner', 'aria-label': 'Loading' })), tabBar(t));
  window.scrollTo(0, 0);
  try {
    await t.load();
    if (currentTab() === t) draw();
  } catch (e) {
    renderError(e);
  }
}

// Tabs call this after saving something: reload the data, keep the scroll position.
appHooks.refresh = async () => {
  const t = currentTab();
  try {
    await t.load();
    draw({ keepScroll: true });
  } catch (e) {
    toast(friendly(e));
  }
};

window.addEventListener('hashchange', () => {
  if (state.me) { closeSheet(); openTab(currentTab()); }
});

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
        draw({ keepScroll: true });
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

  // One-time Nara import: only shown until it has been done.
  const nara = state.family.nara_imported_at ? null : h('div', { class: 'settings-section' },
    h('label', {}, 'Import from Nara (one time)'),
    h('p', { class: 'small muted' }, 'Bring your feeds, diapers, sleep, firsts, growth and health history over from Nara.'),
    h('div', { class: 'actions' },
      h('button', { class: 'btn-secondary', type: 'button', onclick: openNaraImport }, 'Import from Nara')));

  openSheet('Settings',
    form,
    family,
    nara,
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
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !state.me || sheetIsOpen()) return;
    appHooks.refresh();
  });
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

boot();
