// Moving a row by its handle, with a finger or a mouse. Every drag also has buttons that do the same.

/** While a row is held, the screen must not be drawn again under the finger. */
export const drag = { active: false, after: null };

/**
 * @param {HTMLElement} list Its rows have data-id and, inside, a handle with data-grip.
 * @param {{ onDrop: (id: string, index: number, zone: string|null) => void, zones?: () => HTMLElement[] }} options
 *   index is the place among the other rows. zones are targets elsewhere on the screen, with data-zone.
 */
export function sortable(list, { onDrop, zones = () => [] }) {
  list.addEventListener('pointerdown', down => {
    const row = down.target.closest('[data-grip]')?.closest('[data-id]');
    if (!row || drag.active || down.button !== 0) return;
    down.preventDefault();
    const scroller = list.closest('.scroll'), others = [...list.querySelectorAll('[data-id]')].filter(r => r !== row), line = document.createElement('div');
    let y = down.clientY, x = down.clientX, index = null, zone = null, frame = 0;
    const startY = y, startScroll = scroller?.scrollTop ?? 0;
    line.className = 'drop-line';
    line.hidden = true;
    list.append(line);
    drag.active = true;
    row.classList.add('dragging');
    list.classList.add('sorting');

    function update() {
      const moved = (scroller?.scrollTop ?? 0) - startScroll, box = list.getBoundingClientRect();
      row.style.transform = `translateY(${y - startY + moved}px)`;
      const target = zones().find(z => { const r = z.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }) ?? null;
      if (target !== zone) { zone?.classList.remove('drop-here'); target?.classList.add('drop-here'); zone = target; }
      index = others.filter(r => { const b = r.getBoundingClientRect(); return y > b.top + b.height / 2; }).length;
      const next = others[index]?.getBoundingClientRect().top, last = others.at(-1)?.getBoundingClientRect().bottom ?? box.top;
      line.hidden = !!zone;
      line.style.top = (next !== undefined ? next - 6 : last + 5) - box.top + 'px';
    }
    /** Near the top or bottom edge the list moves by itself. */
    function roll() {
      if (scroller) {
        const r = scroller.getBoundingClientRect(), edge = 56, speed = y < r.top + edge ? y - r.top - edge : y > r.bottom - edge ? y - r.bottom + edge : 0;
        if (speed) { scroller.scrollTop += Math.max(-14, Math.min(14, speed / 4)); update(); }
      }
      frame = requestAnimationFrame(roll);
    }
    const move = e => { if (e.pointerId === down.pointerId) { x = e.clientX; y = e.clientY; update(); } };
    const up = e => { if (e.pointerId === down.pointerId) end(Math.abs(y - startY) > 4 || zone !== null); };
    const cancel = e => { if (e.pointerId === down.pointerId) end(false); };
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } };
    const events = { pointermove: move, pointerup: up, pointercancel: cancel, keydown: key };

    function end(dropped) {
      cancelAnimationFrame(frame);
      for (const [name, f] of Object.entries(events)) removeEventListener(name, f, true);
      row.classList.remove('dragging');
      row.style.transform = '';
      list.classList.remove('sorting');
      zone?.classList.remove('drop-here');
      line.remove();
      drag.active = false;
      if (dropped && index !== null) onDrop(row.dataset.id, index, zone?.dataset.zone ?? null);
      const { after } = drag;
      drag.after = null;
      after?.();
    }
    for (const [name, f] of Object.entries(events)) addEventListener(name, f, true);
    frame = requestAnimationFrame(roll);
    update();
  });
}
