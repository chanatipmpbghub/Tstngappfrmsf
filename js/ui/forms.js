// Boxes to type in, each with its label, and money in words.
import { h } from './dom.js';
import { clock } from '../schedule/dates.js';

/** A labelled box. Returns the row, with the box as `.input`. */
export function field(label, input, hint) {
  const row = h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', {}, hint));
  input.setAttribute('aria-label', label); // the words around a list of choices would otherwise all be read out
  if (hint) input.setAttribute('aria-description', hint);
  row.input = input;
  return row;
}
export const textBox = (label, value = '', props = {}, hint) => field(label, h('input', { type: 'text', autocomplete: 'off', value, ...props }), hint);
export const longText = (label, value = '', props = {}) => field(label, h('textarea', { rows: 4, value, ...props }));
export const dateBox = (label, value, props = {}, hint) => field(label, h('input', { type: 'date', value: value ?? '', ...props }), hint);
export const timeBox = (label, mins, props = {}, hint) => field(label, h('input', { type: 'time', value: mins === null || mins === undefined ? '' : clock(mins), ...props }), hint);
export const pickBox = (label, value, options, props = {}) => {
  const select = h('select', props, options.map(([v, text]) => h('option', { value: v }, text)));
  select.value = value;
  return field(label, select);
};

/**
 * A row of choices, of which one is on. `.value` is the one chosen.
 * @param {(value: string) => void} [onPick] called when the person chooses
 */
export function segments(label, options, value, onPick) {
  const buttons = options.map(([v, text]) => h('button', { type: 'button', class: 'segment', 'data-key': label + v, 'aria-pressed': String(v === value), onClick: () => {
    if (row.value === v) return;
    row.value = v;
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === v)));
    row.dispatchEvent(new Event('input', { bubbles: true }));
    onPick?.(v);
  } }, text));
  const row = h('div', { class: 'field', role: 'group', 'aria-label': label }, h('span', {}, label), h('div', { class: 'segments' }, buttons));
  row.value = value;
  return row;
}

/** Minutes after midnight, or null when the box is empty. */
export const timeOf = input => { const m = /^(\d\d):(\d\d)/.exec(input.value); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
export const dateOf = input => input.value || null;

/** Reads "1,500", "1500.50" or "0,25". null when empty. Throws words for the person. */
export function amountOf(input, what = 'price') {
  const plain = input.value.replace(/\s/g, ''), text = /^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(plain) ? plain.replaceAll(',', '') : plain.replace(',', '.');
  if (!text) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) throw new Error(`The ${what} must be a number.`);
  return n;
}

const COMMON = ['THB', 'JPY', 'KRW', 'CNY', 'HKD', 'TWD', 'SGD', 'MYR', 'VND', 'LAK', 'KHR', 'IDR', 'PHP', 'INR', 'AUD', 'NZD', 'EUR', 'GBP', 'CHF', 'USD', 'CAD'];
export function currencies(...first) {
  const names = new Intl.DisplayNames('en', { type: 'currency' });
  const all = [...new Set([...first.filter(Boolean), ...COMMON, ...(Intl.supportedValuesOf?.('currency') ?? [])])];
  return all.map(c => [c, `${c}, ${names.of(c)}`]);
}

/** "฿42,300". Small amounts keep their cents. */
export function money(amount, currency) {
  const whole = Number.isInteger(amount) || Math.abs(amount) >= 100;
  return new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }).format(amount);
}
