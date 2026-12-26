// The shapes of the trip record. See "The record" in the Release 1 plan.

export const newId = () => crypto.randomUUID();

/** Fills in what is missing, so every place has the same fields. */
export const newPlace = p => ({
  id: p.id ?? newId(),
  name: p.name,
  local: p.local && p.local !== p.name ? p.local : null,
  lat: p.lat,
  lon: p.lon,
  category: p.category ?? 'Other',
  address: p.address || null,
  source: p.source ?? 'typed',
  checked: p.checked
});
