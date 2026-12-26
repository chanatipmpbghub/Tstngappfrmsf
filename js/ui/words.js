// The words shown for journeys, bookings and dates.
import { clock, dayName, length } from '../schedule/dates.js';

export const MODE_NAMES = { train: 'Train', bus: 'Bus', car: 'Car', moto: 'Motorbike', bike: 'Bicycle', walk: 'Walk', plane: 'Airplane' };
export const BOOKING_WORDS = { none: 'Not needed', todo: 'Not booked', booked: 'Booked' };
export const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/**
 * "Train, about 15 min", "Walk, 22 min, you entered", "Train, 10:00 to 12:30", "Bus, time unknown".
 * @param {object} [row] The journey's row in a day, which knows whether it leaves or arrives on another day
 */
export function travelWords(t, row) {
  const name = MODE_NAMES[t.mode], { dep, arr } = t.ticket ?? {};
  if (dep && arr && t.mins !== null) {
    if (row?.dayShift < 0) return `${name}, left ${clock(dep.time)} the day before, arrives ${clock(arr.time)}`;
    return `${name}, ${clock(dep.time)} to ${clock(arr.time)}${row?.arriveShift > row?.dayShift ? ' next day' : ''}`;
  }
  if (t.mins === null) return `${name}, time unknown`;
  return t.label === 'You entered' ? `${name}, ${length(t.mins)}, you entered` : `${name}, about ${length(t.mins)}`;
}

/** "Booked for 2 – 5 Apr. Your plan says 2 – 6 Apr." */
export const clashWords = (c, says = 'says') => [c.booked && `${c.kind === 'journey' ? 'The ticket is' : 'Booked'} for ${c.booked}.`, c.plan ? `Your plan ${says} ${c.plan}.` : 'It has no day in your plan.'].filter(Boolean).join(' ');

const pad = n => String(n).padStart(2, '0');
/** The date on this device at a moment. */
export const localDate = iso => { const d = new Date(iso); return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-'); };
/** "Sun 20 Dec, 15:00", with the year when it is another one. */
export function momentWords(iso) {
  const d = new Date(iso), date = localDate(iso);
  return dayName(date) + (d.getFullYear() === new Date().getFullYear() ? '' : ' ' + d.getFullYear()) + `, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "Day 3, Sun 4 Apr" or "Day 3". */
export const dayWords = d => `Day ${d.number}` + (d.date ? ', ' + dayName(d.date) : '');
