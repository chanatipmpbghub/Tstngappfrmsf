// Building the page. Strings always become text, never HTML.

/**
 * h('button', { class: 'main', onClick: fn, 'aria-label': 'Close' }, 'text', node, …)
 * Empty children (null, false, undefined) are skipped, so conditions can be written inline.
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style') for (const [n, s] of Object.entries(v)) el.style.setProperty(n, s);
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag, props = {}, ...children) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  el.append(...children.flat());
  return el;
}

/** A button. `key` lets the focus return to it after the screen is drawn again. */
export const button = (label, onClick, { kind = 'soft', key, ...props } = {}, ...inside) =>
  h('button', { type: 'button', class: kind, 'data-key': key ?? (typeof label === 'string' ? label : null), onClick, ...props }, ...(inside.length ? inside : [label]));
