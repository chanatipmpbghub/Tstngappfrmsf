// Date and time zone sums. Dates are 'YYYY-MM-DD', times are minutes after local midnight,
// and moments are whole minutes since 1970 in universal time.

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 1440;

const midnight = date => Date.parse(date + 'T00:00:00Z') / 60000;
const dateOf = utc => new Date(utc * 60000).toISOString().slice(0, 10);

export const addDays = (date, n) => dateOf(midnight(date) + n * DAY);
export const daysBetween = (a, b) => (midnight(b) - midnight(a)) / DAY;

const formatters = new Map();
function formatter(tz) {
  if (!formatters.has(tz)) {
    const options = { hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' };
    let f;
    try { f = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: tz }); } catch { f = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }); }
    formatters.set(tz, f);
  }
  return formatters.get(tz);
}

export function fromUtc(utc, tz) {
  const p = Object.fromEntries(formatter(tz).formatToParts(utc * 60000).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, mins: Number(p.hour) * 60 + Number(p.minute) };
}

/** Minutes that the clocks in tz are ahead of universal time at a moment. */
const offset = (utc, tz) => {
  const l = fromUtc(utc, tz);
  return midnight(l.date) + l.mins - utc;
};

/** The first moment with that local time. A time skipped by the clocks moves forward by the skipped amount. */
export function toUtc(date, mins, tz) {
  const local = midnight(date) + mins;
  const before = offset(local - DAY, tz), after = offset(local + DAY, tz);
  const first = local - Math.max(before, after), second = local - Math.min(before, after);
  const isRight = utc => utc + offset(utc, tz) === local;
  return isRight(first) ? first : isRight(second) ? second : local - before;
}

export const clock = mins => {
  const m = ((mins % DAY) + DAY) % DAY;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
};

export const length = mins => {
  const h = Math.floor(mins / 60), m = mins % 60;
  return [h && h + ' h', (m || !h) && m + ' min'].filter(Boolean).join(' ');
};

const parts = date => { const d = new Date(date + 'T00:00:00Z'); return { w: WEEKDAYS[d.getUTCDay()], d: d.getUTCDate(), m: MONTHS[d.getUTCMonth()], y: d.getUTCFullYear() }; };

export const dayName = date => { const p = parts(date); return `${p.w} ${p.d} ${p.m}`; };
export { parts as dateParts };

export function range(a, b) {
  const p = parts(a), q = parts(b);
  if (a === b) return `${q.d} ${q.m}`;
  if (p.y !== q.y) return `${p.d} ${p.m} ${p.y} – ${q.d} ${q.m} ${q.y}`;
  return `${p.d}${p.m === q.m ? '' : ' ' + p.m} – ${q.d} ${q.m}`;
}
