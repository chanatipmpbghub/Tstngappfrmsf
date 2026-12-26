// Costs that belong to the whole trip, and the budget.
import { app } from '../app.js';
import { COST_TYPES } from '../model/record.js';
import { h, button } from './dom.js';
import { amountOf, pickBox, textBox } from './forms.js';
import { guarded } from './guard.js';
import { openPanel } from './panel.js';
import { priceFields } from './price.js';

export const TYPE_NAMES = { stay: 'Stays', travel: 'Travel', food: 'Food', ticket: 'Tickets', shopping: 'Shopping', other: 'Other' };

/** Adds a cost, or changes the one with this ID. */
export function openCost(id) {
  const old = app.trip.costs.find(c => c.id === id), name = textBox('What is it for?', old?.name ?? '', { placeholder: 'Insurance' });
  const type = pickBox('Type', old?.type ?? 'other', COST_TYPES.map(t => [t, TYPE_NAMES[t]])), price = priceFields(old);
  const panel = openPanel({
    title: old ? 'Cost' : 'Add cost',
    body: h('div', { class: 'stack' }, name, type, price, old && button('Remove this cost', () => { panel.close(); app.act('removeCost', { id }); }, { kind: 'plainer paper danger' })),
    form: {
      onSave: guarded(() => app.trip.costs.find(c => c.id === id), async () => {
        const cost = await price.read();
        if (!cost) throw new Error('Type the price.');
        await app.act('saveCost', { id, name: name.input.value, type: type.input.value, ...cost });
      })
    }
  });
}

export function openBudget() {
  const amount = textBox(`Budget for the whole trip, in ${app.trip.home}`, app.trip.budget === null ? '' : String(app.trip.budget), { inputmode: 'decimal', placeholder: 'No budget' });
  openPanel({ title: 'Budget', body: amount, form: { onSave: guarded(() => app.trip.budget, () => app.act('setBudget', { amount: amountOf(amount.input, 'budget') })) } });
}
