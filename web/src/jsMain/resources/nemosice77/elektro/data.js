// Data for the RD Nemošice 77 wiring simulator.
// Sources: cable table (kabely.csv, 87 cables), Unipi I/O map (22. 11. 2026),
// RH2 layout v2 (14. 12. 2026), project D.2.5.8 (RH1). Items marked `unv` are not verified yet.

// Rooms laid out after the real floor plan (3D model walls), stretched so every room fits its devices.
// up = the room's cables leave through a corridor above the floor (rooms along the north wall), else below.
export const ROOMS = [
  // 1.NP, north wall: pokoj, stairs, technická, prádelna, spíž; obývák along the whole east side
  { id: '1.04', n: 'Pokoj', f: 1, x: 0, y: 0, w: 250, h: 320, up: true },
  { id: '1.05', n: 'Schodiště', f: 1, x: 260, y: 0, w: 190, h: 250, up: true },
  { id: '1.06', n: 'Technická', f: 1, x: 460, y: 0, w: 140, h: 250, up: true },
  { id: '1.07', n: 'Prádelna', f: 1, x: 610, y: 0, w: 150, h: 250, up: true },
  { id: '1.08', n: 'Spíž', f: 1, x: 770, y: 0, w: 90, h: 250, up: true },
  { id: '1.09', n: 'Obývák', f: 1, x: 870, y: 0, w: 230, h: 650, up: true },
  // middle: pracovna, chodba from the stairs to the entrance, WC above koupelna, kuchyň
  { id: '1.03', n: 'Pracovna', f: 1, x: 0, y: 330, w: 250, h: 320 },
  { id: '1.02', n: 'Chodba', f: 1, x: 260, y: 260, w: 190, h: 390 },
  { id: '1.11', n: 'WC', f: 1, x: 460, y: 260, w: 200, h: 180 },
  { id: '1.12', n: 'Koupelna', f: 1, x: 460, y: 450, w: 200, h: 200 },
  { id: '1.10', n: 'Kuchyň', f: 1, x: 670, y: 260, w: 190, h: 390 },
  // south: entrance porch below the corridor, outside by the terrace
  { id: '1.01', n: 'Zádveří', f: 1, x: 260, y: 700, w: 190, h: 170 },
  { id: 'ven', n: 'Venku', f: 1, x: 870, y: 700, w: 230, h: 170 },
  // 2.NP, north: kids' room, WC, stairwell, bathroom, gallery
  { id: '2.01', n: 'Pokoj', f: 2, x: 0, y: 0, w: 250, h: 325, up: true },
  { id: '2.02', n: 'WC', f: 2, x: 260, y: 0, w: 190, h: 250, up: true },
  { id: '2.04', n: 'Koupelna', f: 2, x: 570, y: 0, w: 200, h: 250, up: true },
  { id: '2.05', n: 'Čítárna', f: 2, x: 780, y: 0, w: 180, h: 250, up: true },
  // corridor across the house, rooms along the south side
  { id: '2.03', n: 'Chodba', f: 2, x: 260, y: 260, w: 700, h: 130 },
  { id: '2.06', n: 'Pokoj', f: 2, x: 0, y: 335, w: 250, h: 325 },
  { id: '2.07', n: 'Sklad', f: 2, x: 260, y: 440, w: 130, h: 220 },
  { id: '2.08', n: 'Šatna', f: 2, x: 400, y: 440, w: 160, h: 220 },
  { id: '2.09', n: 'Ložnice', f: 2, x: 570, y: 440, w: 390, h: 220 },
];

// open spaces without devices, drawn dashed for orientation
export const VOIDS = [
  { f: 2, x: 460, y: 0, w: 100, h: 250, n: 'schodiště' },
];

// Light circuits. ro = Patron RO number, via = 'K1' contactor / 'Z5','Z6' 24 V LED drivers,
// fa = light breaker in RH1 (assignment is indicative, check D.2.5.8), n = number of luminaires
export const LIGHTS = {
  'S2.a': { room: '1.04', n: 4, ro: 1, fa: 'SV1', desc: '4 svítidla' },
  'S2.b': { room: '1.03', n: 4, ro: 2, fa: 'SV1', desc: '4 svítidla' },
  'S2.c': { room: '1.05', n: 1, ro: 3, fa: 'SV1', desc: 'nástěnné, schodiště' },
  'S3.a': { room: '1.02', n: 9, ro: 4, fa: 'SV2', via: 'K1', desc: '9 stropních (přes stykač kvůli náběhu LED)' },
  'S4.a': { room: '1.02', n: 1, ro: 5, fa: 'SV2', via: 'Z5', w: 30, desc: 'ambientní LED pásek 24 V, bez tlačítka' },
  'S4.c': { room: '1.11', n: 1, fa: 'SV3', classic: true, desc: 'strop, klasický vypínač' },
  'S4.d': { room: '1.12', n: 2, fa: 'SV3', classic: true, desc: '2 stropní, klasický vypínač' },
  'S5.a': { room: '1.01', n: 1, ro: 8, fa: 'SV2', desc: 'zádveří' },
  'S5.b': { room: 'ven', n: 1, ro: 9, fa: 'SV4', desc: 'u vchodu, IP44 s vlastním pohybovým čidlem' },
  'S5.c': { room: 'ven', n: 1, ro: 10, fa: 'SV4', desc: 'u kuchyně, IP44 s vlastním pohybovým čidlem' },
  'S5.d': { room: '1.09', n: 2, ro: 11, fa: 'SV5', desc: '2 nad stolem' },
  'S5.e': { room: '1.09', n: 2, ro: 12, fa: 'SV5', desc: '2 nástěnná ve 2 m' },
  'S6.a': { room: '1.10', n: 1, ro: 13, fa: 'SV6', via: 'Z6', w: 30, desc: 'LED pod linkou 24 V' },
  'S6.b': { room: '1.10', n: 4, ro: 14, fa: 'SV6', desc: '4 stropní' },
  'S20.a': { room: '2.03', n: 5, ro: 15, fa: 'SV8', desc: '5 svítidel, chodba 2.03 + 2.05' },
  'S21.a': { room: '2.01', n: 2, ro: 16, fa: 'SV8', desc: '2 svítidla' },
  'S21.d': { room: '2.04', n: 2, fa: 'SV8', classic: true, desc: '2 svítidla, klasický vypínač' },
  'S22.a': { room: '2.06', n: 2, ro: 18, fa: 'SV9', desc: '2 svítidla' },
  'S22.d': { room: '2.09', n: 3, ro: 19, fa: 'SV9', desc: '3 svítidla' },
  // classic switch, straight from an RH1 breaker (not in Unipi)
  'S1.a': { room: '1.06', n: 2, fa: 'SV7', classic: true, desc: '2 svítidla, klasický vypínač' },
  'S1.b': { room: '1.07', n: 2, fa: 'SV7', classic: true, desc: '2 svítidla, klasický vypínač' },
  'S1.c': { room: '1.08', n: 2, fa: 'SV7', classic: true, desc: '2 svítidla, klasický vypínač' },
  'S4.b': { room: '1.11', n: 1, fa: 'SV3', classic: true, desc: 'zrcadlo, klasický vypínač' },
  'S4.e': { room: '1.12', n: 1, fa: 'SV3', classic: true, desc: 'zrcadlo, klasický vypínač' },
  'S21.b': { room: '2.02', n: 1, fa: 'SV8', classic: true, desc: '1 svítidlo, klasický vypínač' },
  'S21.c': { room: '2.02', n: 1, fa: 'SV8', classic: true, desc: 'zrcadlo, klasický vypínač' },
  'S21.e': { room: '2.04', n: 1, fa: 'SV8', classic: true, desc: 'zrcadlo, klasický vypínač' },
  'S22.b': { room: '2.07', n: 1, fa: 'SV9', classic: true, desc: '1 svítidlo, klasický vypínač' },
  'S22.c': { room: '2.08', n: 1, fa: 'SV9', classic: true, desc: '1 svítidlo, klasický vypínač' },
};

// Bathrooms and WCs use classic switches (decision 16. 12. 2026), Patron DI 11, 12, 27 and RO 6, 7, 17 are spare.
// Classic circuit: RH1 breaker → cable → switch → cable → light. Here: switch ids that reuse a former button
// cable from the table; the other classic lights get a switch "<light>-V"
export const SWITCH_LOOP = { 'S4.c': 'S4.c-T1', 'S4.d': 'S4.d-T1', 'S21.d': 'S21.d-T1' };

// Light buttons: Patron DI 1–29 (order of the I/O map), old T number from the cable table
export const BUTTONS = [
  ['S2.a-T1', '1.04', 'u dveří', 'T16'], ['S2.b-T1', '1.03', 'u dveří', 'T13'],
  ['S2.c-T1', '1.02', 'u dveří 1.04 (schodiště)', 'T03'], ['S2.c-T2', '2.03', 'u schodů', 'T31'],
  ['S3.a-T1', '1.02', 'u dveří 1.04', 'T02'], ['S3.a-T2', '1.02', 'naproti 1.03', 'T04'],
  ['S3.a-T3', '1.02', 'u vchodu', 'T05'], ['S3.a-T4', '1.02', 'u 1.12', 'T08'],
  ['S3.a-T5', '1.02', 'u kuchyně', 'T09'], ['S3.a-T6', '1.02', 'u obýváku', 'T10'],
  ['S4.c-T1', '1.11', 'u dveří (možná dvojité)', 'T25'], ['S4.d-T1', '1.12', 'u dveří (možná dvojité)', 'T26'],
  ['S5.a-T1', '1.01', 'v zádveří', 'T01'], ['S5.a-T2', '1.02', 'u vchodu', 'T07'],
  ['S5.d-T1', '1.02', 'u obýváku', 'T12'], ['S5.d-T2', '1.09', 'u jižního okna', 'T19'],
  ['S5.e-T1', '1.02', 'u obýváku', 'T11'], ['S5.e-T2', '1.09', 'u okna', 'T18'],
  ['S6.a-T1', '1.10', 'u linky', 'T21'], ['S6.b-T1', '1.10', 'u linky', 'T22'],
  ['S6.b-T2', '1.10', 'u dveří', 'T23'],
  ['S20.a-T1', '2.03', 'konec chodby', 'T29'], ['S20.a-T2', '2.03', 'u schodů', 'T30'],
  ['S20.a-T3', '2.03', 'u 2.04', 'T32'], ['S20.a-T4', '2.03', 'u 2.09', 'T33'],
  ['S21.a-T1', '2.01', 'u dveří', 'T27'], ['S21.d-T1', '2.04', 'u dveří', 'T35'],
  ['S22.a-T1', '2.06', 'u dveří', 'T36'], ['S22.d-T1', '2.09', 'u dveří', 'T39'],
];

// Blinds ZV1–ZV11: motor room, button room, old T number.
// ZV1–6 on xS11 #1, ZV7–11 on xS11 #2: DI 2k-1 = up, DI 2k = down; RO 2k-1 = run, RO 2k = direction
export const BLINDS = [
  ['ZV1', '1.04', '1.04', 'T17'], ['ZV2', '1.03', '1.03', 'T14'], ['ZV3', '1.03', '1.03', 'T15'],
  ['ZV4', '1.01', '1.02', 'T06'], ['ZV5', '1.10', '1.10', 'T24'], ['ZV6', '1.09', '1.09', 'T20'],
  ['ZV7', '2.05', '2.05', 'T34', 'místnost ověřit (výkres 2.05, popis okruhů 1.09)'],
  ['ZV8', '2.01', '2.01', 'T28'], ['ZV9', '2.06', '2.06', 'T37'],
  ['ZV10', '2.06', '2.06', 'T38', 'ověřit: možná roleta VELUX ve skladu 2.07'],
  ['ZV11', '2.09', '2.09', 'T40', 'roleta VELUX'],
];

// Fans wired "natvrdo" with a built-in timer, in parallel with the room light (decision 16. 12. 2026)
export const FANS = [
  ['V-1.06', '1.06', 'S1.a'], ['V-1.11', '1.11', 'S4.c'], ['V-1.12', '1.12', 'S4.d'],
  ['V-2.02', '2.02', 'S21.b'], ['V-2.08', '2.08', 'S22.c'],
];

// Temperature sensors 1W-T-IB2 (FTP Cat6) → xG18 ports. Heating loops of the manifolds
// RZ1 (10, 1.NP) and RZ2 (7, 2.NP) → termopohony 24 V NO via xS11 #3 / #4 (room mapping indicative)
export const SENSORS = [
  ['TH-1.02', '1.02', 'G1', 1], ['TH-1.03', '1.03', 'G1', 2], ['TH-1.04', '1.04', 'G1', 3],
  ['TH-1.07', '1.07', 'G1', 4], ['TH-1.09', '1.09', 'G1', 5], ['TH-1.10', '1.10', 'G1', 6],
  ['TH-1.11', '1.11', 'G1', 7], ['TH-1.12', '1.12', 'G1', 8],
  ['TH-2.01', '2.01', 'G2', 1], ['TH-2.02', '2.02', 'G2', 2], ['TH-2.03', '2.03', 'G2', 3],
  ['TH-2.04', '2.04', 'G2', 4], ['TH-2.05', '2.05', 'G2', 5], ['TH-2.06', '2.06', 'G2', 6],
  ['TH-2.09', '2.09', 'G2', 7],
];
export const LOOPS = [
  // [manifold, loop, room heated, sensor]
  ['RZ1', 1, '1.01', 'TH-1.02'], ['RZ1', 2, '1.02', 'TH-1.02'], ['RZ1', 3, '1.03', 'TH-1.03'],
  ['RZ1', 4, '1.04', 'TH-1.04'], ['RZ1', 5, '1.07', 'TH-1.07'], ['RZ1', 6, '1.09', 'TH-1.09'],
  ['RZ1', 7, '1.09', 'TH-1.09'], ['RZ1', 8, '1.10', 'TH-1.10'], ['RZ1', 9, '1.11', 'TH-1.11'],
  ['RZ1', 10, '1.12', 'TH-1.12'],
  ['RZ2', 1, '2.01', 'TH-2.01'], ['RZ2', 2, '2.02', 'TH-2.02'], ['RZ2', 3, '2.03', 'TH-2.03'],
  ['RZ2', 4, '2.04', 'TH-2.04'], ['RZ2', 5, '2.05', 'TH-2.05'], ['RZ2', 6, '2.06', 'TH-2.06'],
  ['RZ2', 7, '2.09', 'TH-2.09'],
];

// Other Unipi inputs (Patron DI 32–36, xS11 #2 DI 11) and outputs (DO 1)
export const MISC = [
  { id: 'PIR-1.05', k: 'pir', room: '1.05', di: ['P', 32], desc: 'pohyb u schodů → orientační LED (v noci)' },
  { id: 'PIR-1.02', k: 'pir', room: '1.02', di: ['P', 33], desc: 'pohyb v chodbě → ambientní LED S4.a (v noci)' },
  { id: 'PIR-2.03a', k: 'pir', room: '2.03', di: ['P', 34], desc: 'pohyb v chodbě 2.NP → orientační LED (v noci)' },
  { id: 'PIR-2.03b', k: 'pir', room: '2.03', di: ['P', 35], desc: 'pohyb v chodbě 2.NP → orientační LED (v noci)' },
  { id: 'H-1.10', k: 'h', room: '1.10', di: ['P', 36], desc: 'hlásič teploty v kuchyni (kontakt) → notifikace v HA' },
  { id: 'VC', k: 'vc', room: 'ven', di: ['X2', 11], desc: 'větrné čidlo (anemometr, pulzy) → při větru žaluzie nahoru' },
  { id: 'T-VENKU', k: 'tv', room: 'ven', desc: 'venkovní teplota, 1-Wire port Patronu (ekviterm)' },
  { id: 'LED-1.05', k: 'led', room: '1.05', desc: 'orientační LED u schodů, 24 V ze zdroje Z4, PWM z DO 1 Patronu' },
];

// Cable table notes copied for tooltips
export const NOTE_CLASSIC = 'rozhodnout: nechat klasicky, nebo tlačítko do Unipi';
export const NOTE_BLIND = 'horní roh okna, strana motoru · rezerva 1 m+, chránička ven';
