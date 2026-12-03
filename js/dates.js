// Dates, times and ages.
// Milestones store plain dates (YYYY-MM-DD, no time zone).
// Logs store full timestamps and are shown in the phone's own time zone.

export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => isoDay(new Date());

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
export const formatDate = (s) => dateFmt.format(parseDate(s));

/** Whole months between two YYYY-MM-DD dates. */
export function monthsBetween(fromISO, toISO) {
  const a = parseDate(fromISO), b = parseDate(toISO);
  let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) m -= 1;
  return m;
}
export function daysBetween(fromISO, toISO) {
  return Math.round((parseDate(toISO) - parseDate(fromISO)) / 86400000);
}
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "3 weeks", "13 months", "2 years, 4 months" */
export function formatAge(birthISO, atISO) {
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

/** Bucket used for the Baby Firsts timeline headings. */
export function ageGroup(birthISO, atISO) {
  const m = monthsBetween(birthISO, atISO);
  if (m < 0) return 'Before birth';
  if (m < 12) { const lo = Math.floor(m / 3) * 3; return `${lo}–${lo + 3} months`; }
  if (m < 24) return m < 18 ? '12–18 months' : '18–24 months';
  return `${Math.floor(m / 12)} years`;
}

/** "Today", "1 day", "5 days", "3 mo", "1 yr" since a YYYY-MM-DD date. */
export function relativeDays(iso) {
  const d = daysBetween(iso, todayISO());
  if (d <= 0) return 'Today';
  if (d === 1) return '1 day';
  if (d < 30) return `${d} days`;
  const m = monthsBetween(iso, todayISO());
  return m < 12 ? `${m} mo` : `${Math.floor(m / 12)} yr`;
}

// ---------------------------------------------------------------------
// Times (for logs)
// ---------------------------------------------------------------------

const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
export const formatTime = (d) => timeFmt.format(new Date(d));

/** Value for <input type="datetime-local">, in the phone's time zone. */
export function toLocalInput(d) {
  d = new Date(d);
  return `${isoDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** Read an <input type="datetime-local"> value back into a Date. */
export const fromLocalInput = (s) => (s ? new Date(s) : null);

export function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** "Today", "Yesterday", "Monday 24 November" for a YYYY-MM-DD day. */
const dayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
export function dayLabel(iso) {
  const diff = daysBetween(iso, todayISO());
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return dayFmt.format(parseDate(iso));
}

/** 2h 05m, 45 min, 30 sec */
export function formatDuration(ms) {
  const mins = Math.round(ms / 60000);
  if (ms < 60000) return `${Math.max(0, Math.round(ms / 1000))} sec`;
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h ${pad(mins % 60)}m`;
}

/** 0:42:17 — for running timers. */
export function formatClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

/** "2h 10m" since a moment, or "Just now". */
export function since(d) {
  const ms = Date.now() - new Date(d);
  return ms < 60000 ? 'Now' : formatDuration(ms);
}
