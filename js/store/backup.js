// The backup file: every trip as JSON. It is checked completely before anything is kept.
import { FORMAT } from '../version.js';
import { checkTrip } from '../model/record.js';

const APP = 'friendly-planner';

export class BackupError extends Error {
  /** @param {string} reason words for the person */
  constructor(reason) { super(reason); this.name = 'BackupError'; this.reason = reason; }
}

const DAMAGED = 'The file is damaged.';

export const makeBackup = (trips, now) => JSON.stringify({ app: APP, format: FORMAT, made: now, trips, files: [] }, null, 1);

/** Turns an older format into the current one. There is only one format so far. */
export const upgrade = data => data;

/** @returns {{trips: object[], made: string}} */
export function readBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new BackupError(DAMAGED); }
  if (data?.app !== APP) throw new BackupError('This is not a Friendly Planner backup.');
  if (data.format > FORMAT) throw new BackupError('It was made by a newer version of the app. Update the app first.');
  const { trips, made } = upgrade(data);
  if (!Array.isArray(trips) || !trips.length || trips.some(t => checkTrip(t).length)) throw new BackupError(DAMAGED);
  if (new Set(trips.map(t => t.id)).size !== trips.length) throw new BackupError(DAMAGED);
  return { trips, made };
}
