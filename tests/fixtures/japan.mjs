// The sample trip used throughout the tests: seven days, three cities, no stays, prices or journeys.
export const NOW = '2026-12-26T09:00:00.000Z';

export const place = (id, name, lat, lon, category = 'Other', more = {}) =>
  ({ id, name, local: null, lat, lon, category, address: null, source: 'typed', checked: '2026-12-26', ...more });
export const booking = (state = 'none', number = '') => ({ state, number, provider: '', link: '' });
const day = (id, cityId) => ({ id, cityId, start: 540, notes: '', town: null });
const item = (id, dayId, p, mins = 60, more = {}) => ({ id, place: p, dayId, mins, lock: null, booking: booking(), visit: { state: 'to-visit', at: null }, notes: '', ...more });

export const japan = () => ({
  format: 1, id: 'trip', name: 'Japan Spring', start: '2027-04-02', early: null, home: 'THB', budget: null, notes: '', tz: 'Asia/Bangkok',
  cities: [
    { id: 'tokyo', place: place('p-tokyo', 'Tokyo', 35.6812, 139.7671), nights: 3, tz: 'Asia/Tokyo' },
    { id: 'hakone', place: place('p-hakone', 'Hakone', 35.2324, 139.1069), nights: 1, tz: 'Asia/Tokyo' },
    { id: 'kyoto', place: place('p-kyoto', 'Kyoto', 35.0116, 135.7681), nights: 2, tz: 'Asia/Tokyo' }],
  days: [day('d1', 'tokyo'), day('d2', 'tokyo'), day('d3', 'tokyo'), day('d4', 'hakone'), day('d5', 'kyoto'), day('d6', 'kyoto'), day('d7', 'kyoto')],
  items: [
    item('senso', 'd1', place('p1', 'Senso-ji', 35.7148, 139.7967), 90),
    item('ueno', 'd1', place('p2', 'Ueno Park', 35.7156, 139.773, 'Nature'), 90),
    item('yanaka', 'd1', place('p3', 'Yanaka Ginza', 35.7276, 139.7653, 'Food'), 75),
    item('sky', 'd1', place('p4', 'Shibuya Sky', 35.6585, 139.7022, 'Indoors'), 90, { lock: { date: '2027-04-02', time: 1000, tz: 'Asia/Tokyo' }, booking: booking('booked', 'SKY-1') }),
    item('kappa', 'd2', place('p5', 'Kappabashi Street', 35.714, 139.7885)),
    item('museum', 'd4', place('p6', 'Hakone Open-Air Museum', 35.2446, 139.0503)),
    item('inari', 'd5', place('p7', 'Fushimi Inari', 34.9671, 135.7727)),
    item('kinkaku', 'd6', place('p8', 'Kinkaku-ji', 35.0394, 135.7292)),
    item('nishiki', 'd6', place('p9', 'Nishiki Market', 35.005, 135.7649, 'Food')),
    item('nezu', null, place('p10', 'Nezu Shrine', 35.7202, 139.7607), 45)],
  stays: [], journeys: [], costs: [], routes: {}, created: NOW, changed: NOW, device: 'test'
});

/** The sample trip with stays, a ticket and prices, so that links between records exist. */
export const booked = () => {
  const t = japan();
  const stay = (id, cityId, name, lat, lon, checkIn, checkOut, state) => ({ id, cityId, place: place('p-' + id, name, lat, lon), booking: booking(state), checkIn, checkOut, inTime: 900, outTime: 660 });
  t.stays = [
    stay('asakusa', 'tokyo', 'Hotel in Asakusa', 35.711, 139.7935, '2027-04-02', '2027-04-05', 'booked'),
    stay('ryokan', 'hakone', 'Hakone Ryokan', 35.2333, 139.103, '2027-04-05', '2027-04-06', 'todo'),
    stay('gion', 'kyoto', 'Guesthouse near Gion', 35.0037, 135.7788, '2027-04-06', '2027-04-08', 'booked')];
  const at = (date, time) => ({ date, time, tz: 'Asia/Tokyo' });
  t.journeys = [
    { id: 'j1', from: 'city:hakone', to: 'city:kyoto', mode: 'train', own: {}, ticket: { number: 'Hikari 641', provider: 'JR', fromStop: 'Odawara', toStop: 'Kyoto', terminal: '', dep: at('2027-04-06', 600), arr: at('2027-04-06', 750), booking: booking('booked', 'JR-9') } },
    { id: 'j2', from: 'senso', to: 'ueno', mode: 'walk', own: { walk: 22 }, ticket: null }];
  const cost = (id, kind, of, est, paid, cur, rate, type) => ({ id, of: { kind, id: of }, name: '', type, est, paid, cur, rate, rateDate: '2026-12-26' });
  t.costs = [cost('c1', 'stay', 'asakusa', 10000, null, 'JPY', 0.21, 'stay'), cost('c2', 'item', 'sky', 900, 500, 'THB', 1, 'ticket'), cost('c3', 'journey', 'j1', 12000, null, 'JPY', 0.21, 'travel'), cost('c4', 'trip', 'trip', 2000, null, 'THB', 1, 'other')];
  return t;
};

const kobe = place('p-kobe', 'Kobe', 34.6901, 135.1955);
const lock = { date: '2027-04-02', time: 700, tz: 'Asia/Tokyo' };
const price = { est: 1500, paid: null, cur: 'JPY', rate: 0.21, rateDate: '2026-12-26' };
const ticket = { number: 'NH 1', provider: 'ANA', fromStop: 'BKK', toStop: 'HND', terminal: '1', dep: lock, arr: { ...lock, time: 900 }, booking: booking('todo') };

/** At least one use of every command, for tests that must hold after any of them. */
export const everyCommand = () => [
  ['renameTrip', { name: 'Spring' }], ['setStart', { date: '2027-04-03' }], ['setStart', { date: null }], ['startEarly', { today: '2027-03-31' }], ['setBudget', { amount: 50000 }], ['setNotes', { text: 'Visa' }],
  ['addCity', { place: kobe }], ['setCityPlace', { cityId: 'tokyo', place: kobe }], ['setItemPosition', { itemId: 'ueno', lat: 35, lon: 139 }], ['setNights', { cityId: 'tokyo', nights: 4 }], ['setNights', { cityId: 'tokyo', nights: 1 }], ['setNights', { cityId: 'kyoto', nights: 1 }],
  ['removeCity', { cityId: 'tokyo' }], ['removeCity', { cityId: 'kyoto' }], ['cityToDayTrip', { cityId: 'hakone' }], ['moveCity', { cityId: 'kyoto', to: 0 }], ['moveCity', { cityId: 'tokyo', to: 2 }],
  ['addDayTrip', { dayId: 'd3', place: kobe }], ['removeDayTrip', { dayId: 'd3' }], ['saveDay', { dayId: 'd1', start: 600, notes: 'Early' }], ['setZone', { cityId: 'tokyo', tz: 'Asia/Seoul' }],
  ['addItem', { place: kobe, dayId: 'd2' }], ['addItem', { place: kobe, dayId: null }], ['moveItem', { itemId: 'ueno', dayId: 'd2', index: 0 }], ['moveItem', { itemId: 'sky', dayId: null, index: 0 }], ['nudgeItem', { itemId: 'ueno', by: 1 }], ['removeItem', { itemId: 'senso' }], ['removeItem', { itemId: 'sky' }],
  ['setMins', { itemId: 'ueno', mins: 105 }], ['setLock', { itemId: 'ueno', lock }], ['setLock', { itemId: 'sky', lock: null }], ['setBooking', { itemId: 'ueno', state: 'todo' }], ['saveDetails', { itemId: 'ueno', number: 'A1', notes: 'x', cost: price }],
  ['saveStay', { cityId: 'tokyo', place: kobe, booking: booking('booked'), checkIn: '2027-04-02', checkOut: '2027-04-05', inTime: null, outTime: null, cost: price }], ['removeStay', { cityId: 'tokyo' }],
  ['removeJourney', { from: 'city:hakone', to: 'city:kyoto' }], ['setMode', { from: 'ueno', to: 'yanaka', mode: 'bus' }], ['setOwn', { from: 'ueno', to: 'yanaka', mode: 'walk', mins: 30 }], ['setOwn', { from: 'senso', to: 'ueno', mode: 'walk', mins: null }], ['saveTicket', { from: 'home:out', to: 'city:tokyo', ticket, cost: price }],
  ['saveCost', { name: 'Insurance', type: 'other', ...price }], ['saveCost', { id: 'c4', name: 'Visa', type: 'other', ...price }], ['removeCost', { id: 'c4' }], ['saveRoute', { key: 'walk|1,1|2,2', mins: 12, km: 0.9, at: NOW }]
];
