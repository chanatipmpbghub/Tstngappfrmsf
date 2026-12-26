// Typing a price: amount, currency, whether it is an estimate or paid, and what it is in your own currency.
import { app } from '../app.js';
import { rateOf } from '../services/routes.js';
import { asking } from '../services/online.js';
import { dayName } from '../schedule/dates.js';
import { h } from './dom.js';
import { amountOf, currencies, money, pickBox, segments, textBox } from './forms.js';

/** The currency used last in this trip is most likely the next one too. */
const likely = () => app.trip.costs.at(-1)?.cur ?? app.trip.home;

/**
 * @param {object|null} cost The saved cost, when there is one
 * @returns {HTMLElement & { read(): Promise<object|null> }} read() gives the cost for a command, or null when no amount was typed
 */
export function priceFields(cost, { label = 'Price' } = {}) {
  const { home } = app.trip, amount = textBox(label, cost ? String(cost.paid ?? cost.est) : '', { inputmode: 'decimal', placeholder: 'Not priced' });
  const used = [...new Set([home, cost?.cur, ...app.trip.costs.map(c => c.cur)])], cur = pickBox('Currency', cost?.cur ?? likely(), currencies(...used));
  const kind = segments('This price is', [['est', 'Estimated'], ['paid', 'Paid']], cost && cost.paid !== null ? 'paid' : 'est');
  const own = textBox('Exchange rate', '', { inputmode: 'decimal' }), about = h('p', { class: 'quiet', role: 'status' });
  let rate = cost && cost.cur !== home ? { cur: cost.cur, rate: cost.rate, date: cost.rateDate } : null, turn = 0, failed = false;

  async function look() {
    const c = cur.input.value, mine = ++turn;
    if (c === home) rate = { cur: c, rate: 1, date: null };
    else if (rate?.cur !== c) {
      rate = null;
      failed = false;
      own.input.value = '';
      write();
      try { const r = await rateOf(c, home, asking()); if (mine === turn) rate = { cur: c, ...r }; } catch { if (mine === turn) failed = true; }
    }
    write();
  }
  function write() {
    const c = cur.input.value;
    own.hidden = !failed || c === home;
    own.querySelector('span').textContent = `1 ${c} is how much ${home}?`;
    own.input.setAttribute('aria-label', `1 ${c} is how much ${home}?`);
    let n = null;
    try { n = amountOf(amount.input); } catch { /* said when saving */ }
    if (c === home) about.textContent = '';
    else if (rate?.cur === c) about.textContent = n === null ? '' : `About ${money(n * rate.rate, home)}, at the rate of ${rate.date ? dayName(rate.date).split(' ').slice(1).join(' ') : 'your own'}`;
    else about.textContent = failed ? 'The exchange rate is not known. Type it, or save again with internet.' : 'Looking up the exchange rate…';
    about.hidden = !about.textContent;
  }
  amount.input.addEventListener('input', write);
  cur.input.addEventListener('change', look);
  own.input.addEventListener('input', () => { try { const n = amountOf(own.input, 'exchange rate'); rate = n ? { cur: cur.input.value, rate: n, date: null } : null; } catch { rate = null; } write(); });

  const el = h('div', { class: 'stack' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, amount), h('div', { class: 'grow' }, cur)), about, own, kind);
  const ready = look();
  el.read = async () => {
    await ready;
    const n = amountOf(amount.input);
    if (n === null) return null;
    if (rate?.cur !== cur.input.value) { await look(); if (!rate) throw new Error(`Type how much 1 ${cur.input.value} is in ${home}.`); }
    const paid = kind.value === 'paid';
    return { est: paid ? cost?.est ?? null : n, paid: paid ? n : null, cur: rate.cur, rate: rate.rate, rateDate: rate.date };
  };
  return el;
}
