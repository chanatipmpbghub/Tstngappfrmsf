// Kinds of place: what people call them, and how each source of places names them.

/**
 * osm: [key, values, another key it must have]: the tags in OpenStreetMap. path: the kinds in Overture Maps.
 * not: kinds inside those that do not belong. wiki: words in a description in Wikipedia. sure: how certain Overture must be. words: in English and Thai.
 */
const TABLE = {
  sights: {
    label: 'Sights', sure: 0.75, words: 'sight|attraction|thing to do|things to do|sightseeing|place to visit|ที่เที่ยว|สถานที่ท่องเที่ยว|แหล่งท่องเที่ยว|เที่ยว',
    wiki: /./,
    osm: [['tourism', 'attraction|museum|viewpoint|zoo|aquarium|gallery|theme_park'], ['boundary', 'national_park'], ['waterway', 'waterfall'], ['natural', 'beach|cave_entrance|hot_spring|geyser'], ['historic', 'castle|monument|ruins|archaeological_site|palace|fort|temple'], ['leisure', 'water_park|nature_reserve'], ['leisure', 'park|garden', 'wikidata'], ['amenity', 'marketplace'], ['amenity', 'place_of_worship', 'wikidata']],
    path: /museum|zoo|aquarium|planetarium|observatory|amusement_park|theme_park|water_park|waterfall|hot_spring|cave|palace|castle|lighthouse|botanical_garden|winery|night_market|farmers_market|>beach/
  },
  cafes: {
    label: 'Cafés', words: 'cafe|coffee|coffee shop|coffee house|tea room|คาเฟ่|คาเฟ|กาแฟ|ร้านกาแฟ|ร้านคาเฟ่|カフェ|喫茶店',
    osm: [['amenity', 'cafe'], ['shop', 'coffee|tea'], ['cuisine', 'coffee_shop']], path: />(cafe|coffee_shop|coffee_roastery|tea_room)(>|$)/, not: /internet_cafe/
  },
  food: {
    label: 'Food', words: 'food|restaurant|place to eat|dinner|lunch|breakfast|ร้านอาหาร|อาหาร|ของกิน|ที่กิน',
    osm: [['amenity', 'restaurant|food_court|fast_food|marketplace']], path: /^food_and_drink>restaurant|>(bistro|diner|fast_food_restaurant|food_court|food_truck_stand|gastropub|tapas_bar|night_market)/
  },
  nature: {
    label: 'Nature', sure: 0.75, words: 'nature|outdoors|ธรรมชาติ',
    wiki: /park|garden|mountain|hill|lake|river|waterfall|beach|forest|island|zoo|cave|valley|viewpoint|trail|hot spring/i,
    osm: [['boundary', 'national_park'], ['waterway', 'waterfall'], ['tourism', 'viewpoint|zoo'], ['natural', 'beach|cave_entrance|hot_spring|peak|geyser'], ['leisure', 'nature_reserve|garden'], ['leisure', 'park', 'wikidata']],
    path: /waterfall|hot_spring|>cave|>beach|botanical_garden|hiking_trail|zoo/
  },
  indoors: {
    label: 'Indoors', sure: 0.75, words: 'indoors|indoor|rainy day',
    wiki: /museum|gallery|aquarium|theat|shopping|department store|planetarium|library/i,
    osm: [['tourism', 'museum|gallery|aquarium'], ['amenity', 'theatre|cinema|arts_centre|planetarium'], ['shop', 'mall|department_store']], path: /museum|art_gallery|aquarium|planetarium|theatre_venue|movie_theater|shopping_mall|department_store|escape_room/
  },
  temples: {
    label: 'Temples', words: 'temple|shrine|church|mosque|วัด|ศาลเจ้า|โบสถ์|มัสยิด',
    wiki: /temple|shrine|church|mosque|cathedral|monastery|pagoda|\bwat\b|basilica|synagogue/i,
    osm: [['amenity', 'place_of_worship'], ['historic', 'temple|church']], path: />(place_of_worship>|religious_landmark>shrine)/
  },
  shopping: {
    label: 'Shopping', words: 'shopping|mall|shopping mall|department store|outlet|ช้อปปิ้ง|ห้าง|ห้างสรรพสินค้า',
    wiki: /shopping|market|department store|mall/i,
    osm: [['shop', 'mall|department_store|gift|books|clothes|antiques'], ['amenity', 'marketplace']], path: /shopping_mall|department_store|>market>|gift|souvenir|bookstore|flea_market|second_hand/
  },
  // only by typing the word
  markets: { words: 'market|night market|ตลาด|ตลาดนัด|ตลาดกลางคืน', wiki: /market/i, osm: [['amenity', 'marketplace']], path: />market>|night_market|farmers_market|flea_market/ },
  museums: { words: 'museum|gallery|art gallery|พิพิธภัณฑ์|หอศิลป์', wiki: /museum|gallery/i, osm: [['tourism', 'museum|gallery']], path: /museum|art_gallery/ },
  waterfalls: { words: 'waterfall|น้ำตก', wiki: /waterfall/i, osm: [['waterway', 'waterfall']], path: /waterfall/ },
  viewpoints: { words: 'viewpoint|view point|lookout|จุดชมวิว', wiki: /viewpoint|lookout|observation/i, osm: [['tourism', 'viewpoint']], path: /lookout|viewpoint|scenic/ },
  beaches: { words: 'beach|หาด|ชายหาด|ทะเล', wiki: /beach/i, osm: [['natural', 'beach']], path: />beach/ },
  parks: { words: 'park|garden|สวน|สวนสาธารณะ|อุทยาน', wiki: /park|garden|reserve/i, osm: [['leisure', 'park|garden|nature_reserve'], ['boundary', 'national_park']], path: />park$|national_park|botanical_garden/ },
  bakeries: { words: 'bakery|bread|เบเกอรี่|ขนมปัง', osm: [['shop', 'bakery|pastry']], path: />bakery/ },
  desserts: { words: 'dessert|ice cream|gelato|ของหวาน|ขนม|ไอศกรีม|ไอติม', osm: [['amenity', 'ice_cream'], ['shop', 'pastry|confectionery']], path: /dessert_shop|bubble_tea|chocolatier/ },
  bars: { words: 'bar|pub|cocktail bar|nightlife|บาร์|ผับ', osm: [['amenity', 'bar|pub|biergarten|nightclub']], path: /alcoholic_beverage_venue>|dance_club/, not: /non_alcoholic|bar_tabac/ },
  hotels: { words: 'hotel|resort|hostel|guesthouse|guest house|place to stay|โรงแรม|รีสอร์ท|ที่พัก', wiki: /hotel|resort/i, osm: [['tourism', 'hotel|guest_house|hostel|resort|motel|chalet|apartment']], path: /^lodging/ },
  spas: { words: 'spa|massage|onsen|นวด|สปา|ออนเซ็น', osm: [['leisure', 'spa'], ['shop', 'massage'], ['amenity', 'public_bath']], path: /massage|>spa|day_spa|hot_spring|public_bath/ },
  groceries: { words: 'supermarket|grocery|grocery store|convenience store|7-eleven|เซเว่น|ซูเปอร์มาร์เก็ต|ร้านสะดวกซื้อ', osm: [['shop', 'supermarket|convenience']], path: /grocery_store|supermarket|convenience_store/ }
};

/** @type {Record<string, { label?: string, osm: string[][], wiki?: RegExp, test: (p: { path: string, sure: number }) => boolean }>} */
export const KINDS = Object.fromEntries(Object.entries(TABLE).map(([id, { label, osm, wiki, path, not, sure = 0.5 }]) => [id, { label, osm, wiki, test: p => p.sure >= sure && path.test(p.path) && !not?.test(p.path) }]));

// ---- One place: what it is in plain words, and its picture ----

const NAMES = { cafe: 'Café', animal_cafe: 'Animal café', internet_cafe: 'Internet café', buddhist_place_of_worship: 'Buddhist temple', christian_place_of_worship: 'Church', roman_catholic_place_of_worship: 'Catholic church', muslim_place_of_worship: 'Mosque', hindu_place_of_worship: 'Hindu temple', jewish_place_of_worship: 'Synagogue', lodging: 'Place to stay', holiday_rental_home: 'Holiday home', theatre_venue: 'Theatre', music_venue: 'Music venue', attraction: 'Attraction', marketplace: 'Market', farmers_market: 'Farmers’ market', mall: 'Shopping mall', geographic_entities: '', arts_and_entertainment: '', food_and_drink: '' };
const RELIGIONS = { buddhist: 'Buddhist temple', shinto: 'Shinto shrine', christian: 'Church', muslim: 'Mosque', hindu: 'Hindu temple', jewish: 'Synagogue', taoist: 'Taoist temple' };

/** "thai_restaurant" becomes "Thai restaurant". */
export const kindWords = (word, religion) => RELIGIONS[religion] ?? NAMES[word] ?? (word ? word[0].toUpperCase() + word.slice(1).replaceAll('_', ' ') : '');

/** The pictures of the street map, by the words that describe a place. The first that fits counts. */
const PICTURES = [
  [/cafe|café|coffee|tea.room/, 'cafe'], [/bakery/, 'bakery'], [/ice.cream|gelato|dessert/, 'ice_cream'], [/fast.food|burger/, 'fast_food'], [/sushi/, 'sushi'],
  [/museum|palace|historic.site/, 'museum'], [/art.gallery|gallery/, 'art_gallery'], [/aquarium/, 'aquarium'], [/\bzoo|animal.attraction/, 'zoo'], [/amusement|theme.park|water.park/, 'amusement_park'],
  [/buddhist|shinto|shrine|temple|hindu|taoist|pagoda|monastery/, 'place_of_worship'], [/christian|church|cathedral|catholic/, 'religious_christian'], [/muslim|mosque/, 'religious_muslim'], [/worship/, 'place_of_worship'],
  [/castle|fort\b/, 'castle'], [/monument|memorial|statue/, 'monument'], [/night.market|market/, 'grocery'], [/theat(re|er)/, 'theatre'], [/cinema|movie/, 'cinema'],
  [/shopping|department.store|\bmall|outlet/, 'clothing_store'], [/gift|souvenir/, 'gift'], [/supermarket|grocery|convenience/, 'grocery'],
  [/camp/, 'campsite'], [/lodging|hotel|hostel|resort|guest.house|motel|chalet/, 'lodging'], [/spa\b|massage|swimming|hot.spring|public.bath/, 'swimming'],
  [/winery|wine.shop/, 'alcohol_shop'], [/nightclub|\bbar\b|\bpub\b|lounge|cocktail|beverage.venue/, 'bar'], [/restaurant|eatery|food|bistro|diner/, 'restaurant'],
  [/garden/, 'garden'], [/peak|mountain|volcano|\bhill/, 'mountain'], [/\bpark|nature|forest|trail/, 'park'], [/shop/, 'shop']
];
export const pictureOf = words => PICTURES.find(([r]) => r.test(words.toLowerCase()))?.[1] ?? 'attraction';

/** The kinds with a button in Explore. */
export const BUTTONS = Object.keys(KINDS).filter(k => KINDS[k].label);

const plain = q => q.normalize('NFC').toLowerCase().replace(/é/g, 'e').replace(/\s+/g, ' ').trim();
const one = w => w.replace(/(ch|sh|x|ss)es$/, '$1').replace(/ies$/, 'y').replace(/([^s])s$/, '$1');
const NEAR = /\s*(near ?by|near me|near here|around here|around me|ใกล้ฉัน|แถวนี้|ใกล้ๆ)$/;
const WORDS = new Map(Object.entries(TABLE).flatMap(([id, k]) => k.words.split('|').flatMap(w => [[w, id], [one(w), id]])));

/** The kind of place these words ask for, or null when they are a name. */
export const kindOf = q => { const w = plain(q ?? '').replace(NEAR, ''); return WORDS.get(w) ?? WORDS.get(one(w)) ?? null; };
