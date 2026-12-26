// What every question to a service needs: the saved answers of this device.
import { app } from '../app.js';

/** @param {AbortSignal} [signal] */
export const asking = signal => ({
  signal,
  cache: { get: url => app.store.cacheGet(url), set: (url, value) => app.store.cacheSet(url, value), all: keys => app.store.cacheAll(keys), setAll: list => app.store.cacheSetAll(list) }
});
