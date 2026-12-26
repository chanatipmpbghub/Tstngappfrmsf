// The message at the bottom: what just happened, with Undo. It moves into the top panel, because only that can be tapped.
import { h, button } from './dom.js';
import { onPanels, topPanel } from './panel.js';

const box = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite', hidden: true });
let timer, sticky = null;

const place = () => (topPanel() ?? document.body).append(box);
onPanels(place);

function show(text, actions, stay) {
  place();
  clearTimeout(timer);
  box.classList.toggle('stays', !!stay);
  box.replaceChildren(h('span', {}, text), ...actions.map(([label, run]) => button(label, run, { kind: 'toast-button' })));
  box.hidden = false;
  if (!stay) timer = setTimeout(() => { if (sticky) show(...sticky); else box.hidden = true; }, 7000);
}

/** @param {[string, () => void][]} actions */
export function toast(text, actions = []) { if (!sticky) show(text, actions, false); }

/** A message that stays until clearSticky(). Nothing else is shown over it. */
export function stickyToast(text, actions) { sticky = [text, actions, true]; show(...sticky); }
export function clearSticky() { if (sticky) { sticky = null; box.hidden = true; } }
export function hideToast() { if (!sticky) box.hidden = true; }
