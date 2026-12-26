// Panels that slide up. The newest is on top; closing it shows the one below.
import { h, button } from './dom.js';
import { icon } from './icons.js';

const open = []; // { dialog, redraw, close }
const listeners = new Set();
/** Tells the toast where it may stand: inside the top panel, or on the page. The listener gets true when a panel opened. */
export const onPanels = f => listeners.add(f);
export const topPanel = () => open.at(-1)?.dialog ?? null;
const changed = opened => listeners.forEach(f => f(opened));

/**
 * @param {object} p
 * @param {string} p.title
 * @param {Node|(() => Node|null)} p.body A function is called again whenever the trip changes. null closes the panel.
 * @param {{ onSave: () => (void|Promise<void>), save?: string }} [p.form] Adds Save and Cancel. An error thrown by onSave is shown.
 */
export function openPanel({ title, body, form, onClose }) {
  const live = typeof body === 'function', content = h('div', { class: 'panel-body' }), heading = h('h2', { id: 'panel-' + crypto.randomUUID() }, title);
  const error = h('p', { class: 'warning', role: 'alert', hidden: true });
  const dialog = h('dialog', { class: 'panel', 'aria-labelledby': heading.id });
  let typed = false, saving = false;

  const entry = { dialog, close, redraw, ask: tryClose, typed: () => typed };
  function redraw() {
    if (!live) return;
    const key = document.activeElement?.closest?.('dialog') === dialog ? document.activeElement.dataset.key : null, scroll = content.scrollTop;
    const next = body();
    if (next === null) { close(); return; }
    content.replaceChildren(next);
    content.scrollTop = scroll;
    if (key) content.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }
  function close() {
    const n = open.indexOf(entry);
    if (n < 0) return;
    open.splice(n, 1);
    changed(false);
    dialog.close();
    dialog.remove();
    onClose?.();
  }
  async function tryClose() {
    if (!typed || await choose({ title: 'Close without saving?', text: 'What you typed here is not saved yet.', choices: [['Close without saving', true, 'danger'], ['Keep editing', false]] })) close();
  }
  async function save() {
    if (saving) return;
    saving = true;
    error.hidden = true;
    try { await form.onSave(); close(); } catch (e) {
      error.textContent = e.message;
      error.hidden = false;
      error.scrollIntoView({ block: 'nearest' });
    } finally { saving = false; }
  }

  dialog.append(h('header', { class: 'panel-head' }, heading, h('button', { type: 'button', class: 'plain square', 'aria-label': 'Close', onClick: tryClose }, icon('close', 22))));
  if (form) {
    const box = h('form', { novalidate: true, onSubmit: e => { e.preventDefault(); save(); }, onInput: () => { typed = true; error.hidden = true; } }, content, error,
      h('div', { class: 'row' }, button('Cancel', close, { kind: 'soft grow' }), h('button', { type: 'submit', class: 'main grow' }, form.save ?? 'Save')));
    content.append(body);
    dialog.append(box);
  } else {
    dialog.append(content);
    if (!live) content.append(body);
  }
  // Escape and the back gesture ask the same question as Close
  dialog.addEventListener('cancel', e => { e.preventDefault(); tryClose(); });
  dialog.addEventListener('click', e => { if (e.target === dialog) tryClose(); });
  document.body.append(dialog);
  open.push(entry);
  redraw();
  if (open.includes(entry)) {
    dialog.showModal();
    changed(true);
  }
  return entry;
}

export const closePanel = () => open.at(-1)?.close();
export const closeAllPanels = () => { while (open.length) open.at(-1).close(); };
/** Going back while a form holds typed words: asks about them, or closes what is on top of the form. False when nothing is lost. */
export function holdForm() {
  const n = open.findIndex(p => p.typed());
  if (n < 0) return false;
  if (n === open.length - 1) open[n].ask(); else open.at(-1).close();
  return true;
}
export const redrawPanels = () => { for (const p of [...open]) p.redraw(); };

/**
 * Asks a question with big choices. Closing without choosing gives undefined.
 * @param {{title, text?, choices: [label, value, ('danger'|null)?, detail?][]}} q
 */
export function choose({ title, text, choices }) {
  return new Promise(resolve => {
    let answer;
    const panel = openPanel({
      title,
      body: h('div', { class: 'stack' }, text && h('p', {}, text),
        h('div', { class: 'card list' }, choices.map(([label, value, kind, detail]) =>
          button(label, () => { answer = value; panel.close(); }, { kind: 'line' + (kind ? ' ' + kind : ''), 'aria-label': label, 'aria-description': detail }, h('span', {}, h('b', {}, label), detail && h('small', {}, detail)))))),
      onClose: () => resolve(answer)
    });
  });
}
