// Undo: the last trips, as they were. One step gives back everything a command moved.

export class History {
  #steps = [];
  constructor(limit = 50) { this.limit = limit; }

  push(trip, note) {
    this.#steps.push({ trip, note });
    if (this.#steps.length > this.limit) this.#steps.shift();
  }

  get canUndo() { return this.#steps.length > 0; }
  /** What the last step said, such as "Tokyo removed." */
  get last() { return this.#steps.at(-1)?.note ?? null; }

  /** The trip as it was before the last step, with any route times learned since. */
  undo(current) {
    const step = this.#steps.pop();
    return step ? { ...step.trip, routes: { ...step.trip.routes, ...current.routes } } : null;
  }

  clear() { this.#steps = []; }
}
