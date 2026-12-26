import { app } from '../app.js';
import { h } from './dom.js';
export const render = () => ({ body: h('p', { class: 'quiet' }, app.view().range ?? 'No first day yet.') });
