// A form that is open in one window while another window changes the same thing.
import { app } from '../app.js';
import { choose } from './panel.js';

/**
 * Makes an onSave that first asks when what the form shows was changed elsewhere since it opened.
 * @param {() => any} about What the form shows, read from the trip
 */
export function guarded(about, save) {
  const read = () => JSON.stringify(about() ?? null), was = read();
  return async () => {
    await app.refresh().catch(e => console.warn('Not read again', e));
    if (!app.trip) return; // deleted in the other window
    if (read() !== was) {
      const mine = await choose({ title: 'Changed in another window', text: 'This was changed after you opened it here. Which one do you want to keep?', choices: [['Save mine', true, null, 'Replaces what the other window saved'], ['Keep the other one', false, null, 'What you typed here is not saved']] });
      if (mine === undefined) throw new Error('Not saved yet. It was changed in another window.');
      if (!mine) return;
    }
    await save();
  };
}
