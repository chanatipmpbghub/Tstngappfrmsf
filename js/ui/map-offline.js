// The map without streets: where each stop is on a flat picture. North is up.
const RAD = Math.PI / 180;
const mercator = lat => -Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, lat)) * RAD / 2)) / RAD;

/** Points with a known position, each moved by whole turns so that a trip over the date line takes the short way. */
export function located(points) {
  let last = null;
  return points.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map(p => {
    let { lon } = p;
    if (last !== null) while (lon - last > 180) lon -= 360;
    if (last !== null) while (lon - last < -180) lon += 360;
    last = lon;
    return { ...p, lon };
  });
}

/** Stops in the same place stand beside each other: how many steps to the side each one is. */
export function sideSteps(points) {
  const seen = new Map();
  return points.map(p => { const k = p.lat.toFixed(4) + ',' + p.lon.toFixed(4), n = seen.get(k) ?? 0; seen.set(k, n + 1); return n; });
}

/** @returns {{x: number, y: number}[]} in a box of this size. All `inside` points are inside its edges. */
export function project(points, width, height, edge = 40, inside = points) {
  const flat = p => [p.lon, mercator(p.lat)], at = points.map(flat), main = (inside.length ? inside : points).map(flat);
  if (!at.length) return [];
  const [x, y] = [0, 1].map(i => { const v = main.map(a => a[i]); return { from: Math.min(...v), size: Math.max(...v) - Math.min(...v) }; });
  const smallest = 0.004; // about 400 metres, so one stop or two neighbours do not fill the picture
  const scale = Math.min((width - 2 * edge) / Math.max(x.size, smallest), (height - 2 * edge) / Math.max(y.size, smallest));
  return at.map(a => ({ x: width / 2 + (a[0] - x.from - x.size / 2) * scale, y: height / 2 + (a[1] - y.from - y.size / 2) * scale }));
}
