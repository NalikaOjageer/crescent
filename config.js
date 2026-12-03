// Supabase connection details (Project Settings → API Keys in Supabase).
// The publishable key is meant to be public: your data is protected by the
// Row-Level Security rules in supabase/schema.sql, not by hiding this key.
// NEVER put the "service_role" / "secret" key here.

// The live app (GitHub Pages) uses the real project.
const REAL = {
  url: 'https://irbpojooxngybylrscnw.supabase.co',
  key: 'sb_publishable_aObyUgvl1IhMKajsssme3w_-LHDnKpe',
};

// Running on your Mac (localhost) uses the "crescent-test" project,
// so trying things out never touches Amara's real data.
const TEST = {
  url: 'https://dnrrpchsrblixsahjwnh.supabase.co',
  key: 'sb_publishable_fIvHkk4IYbpY-YBLJ0WTWA_TXYOHa0e',
};

export const IS_TEST = ['localhost', '127.0.0.1'].includes(location.hostname);
const { url, key } = IS_TEST ? TEST : REAL;
export const SUPABASE_URL = url;
export const SUPABASE_KEY = key;
