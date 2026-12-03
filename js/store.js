// The connection to Supabase and the app's shared state.
// The Supabase library loads from a CDN (no build step).
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

export const configured = !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_KEY.startsWith('YOUR-');
export const db = configured
  ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

export const state = {
  session: null,
  me: null,          // my family_members row
  family: null,      // { id, name, invite_code, nara_imported_at }
  members: [],       // everyone in the family
  child: null,       // { id, name, birth_date }
};

/** Run a Supabase call and throw if it failed, so errors reach the form. */
export async function must(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}

export async function loadFamily() {
  const uid = state.session.user.id;
  const members = await must(db.from('family_members').select('family_id, user_id, display_name, created_at').order('created_at'));
  state.me = members.find((m) => m.user_id === uid) || null;
  if (!state.me) { state.family = null; return; }

  const fid = state.me.family_id;
  state.members = members.filter((m) => m.family_id === fid);
  const [families, children] = await Promise.all([
    must(db.from('families').select('id, name, invite_code, nara_imported_at').eq('id', fid)),
    must(db.from('children').select('id, name, birth_date').eq('family_id', fid).order('created_at')),
  ]);
  state.family = families[0];
  state.child = children[0] || null;
}

/** "you", or the partner's display name. */
export function nameFor(userId) {
  if (userId === state.session.user.id) return 'you';
  return state.members.find((m) => m.user_id === userId)?.display_name || 'a family member';
}

// app.js sets this; tabs call it after saving to reload and redraw the screen.
export const app = { refresh: async () => {} };
