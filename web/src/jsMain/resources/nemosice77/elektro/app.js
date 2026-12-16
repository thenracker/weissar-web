// RD Nemošice 77 – interactive wiring simulator (RH1 + RH2 + FVE).
// Pure SVG + DOM, no dependencies. World coordinates are in "drawing units" (≈ px at zoom 1).
import { ROOMS, VOIDS, LIGHTS, BUTTONS, BLINDS, FANS, SENSORS, LOOPS, MISC, NOTE_CLASSIC, NOTE_BLIND, SWITCH_LOOP } from './data.js?v=202612164';

const NS = 'http://www.w3.org/2000/svg';
const svg = document.getElementById('sv');
const ov = document.getElementById('ov'); // overlay: everything that animates or changes often
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rng = (n, p = '') => Array.from({ length: n }, (_, i) => p + (i + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const kW = (w) => (Math.abs(w) / 1000).toLocaleString('cs-CZ', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' kW';

function E(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  if (attrs) for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function T(parent, x, y, s, cls, extra) {
  const t = E('text', { x, y, class: cls, ...extra }, parent);
  t.textContent = s;
  return t;
}
const r1 = (n) => Math.round(n * 10) / 10;
const setText = (el, s) => { if (el._t !== s) { el._t = s; el.textContent = s; } };
const setAttr = (el, k, v) => { const c = '_' + k; if (el[c] !== v) { el[c] = v; el.setAttribute(k, v); } };
const setStyle = (el, k, v) => { const c = '_s' + k; if (el[c] !== v) { el[c] = v; el.style[k] = v; } };
const pathD = (pts) => {
  const lines = Array.isArray(pts[0][0]) ? pts : [pts];
  return lines.map((l) => 'M' + l.map((p) => r1(p[0]) + ' ' + r1(p[1])).join('L')).join('');
};
function hsh(s) { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); }
const offOf = (id) => ((hsh(id) % 15) - 7) * 2.8;

// ---------------------------------------------------------------- layers + registries
const defs = E('defs', null, svg);
defs.innerHTML = `<pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" class="hatchl"/></pattern>`;
const LY = {};
for (const n of ['bg', 'rooms', 'cables', 'cab', 'wires', 'mods', 'fve', 'flows', 'dev']) LY[n] = E('g', { class: 'ly-' + n }, svg);
for (const n of ['sel', 'fl', 'hot', 'dyn']) LY[n] = E('g', { class: 'ly-' + n }, ov);
const SW = new Set(Object.values(SWITCH_LOOP));

const W = {};    // wire id -> { pts, kind, el, a, b }
const PIN = {};  // pin id -> { x, y, dir, row, comp }
const LED = {};  // pin id -> status LED element
const COMP = {}; // comp id -> { el, title, sub, desc }
const DEV = {};  // device id -> device
const FLOW = {}; // flow id -> { el, lab }

// ---------------------------------------------------------------- devices (data only)
const devs = [];
const dev = (d) => { DEV[d.id] = d; devs.push(d); return d; };
BUTTONS.forEach(([id, room, place, old], i) => SW.has(id)
  ? dev({ id, k: 'swc', room, place, old, light: id.split('-')[0], ct: 'CYKY-J 5×1,5 (dřív kabel tlačítka)', grp: 'rh1' })
  : dev({ id, k: 'btn', room, place, old, light: id.split('-')[0], di: ['P', i + 1], ct: 'CYKY-J 5×1,5', grp: '24' }));
BLINDS.forEach(([zv, mroom, broom, old, note], i) => {
  const x = i < 6 ? 'X1' : 'X2', k = (i < 6 ? i : i - 6) + 1;
  dev({ id: zv + '-T', k: 'bbl', room: broom, old, blind: zv, di: [x, 2 * k - 1, 2 * k], ct: 'CYKY-J 5×1,5', grp: '24', note });
  dev({ id: zv + '-M', k: 'bl', room: mroom, blind: zv, ro: [x, 2 * k - 1, 2 * k], fin: i + 1, ct: 'CYKY-J 5×1,5', grp: '230', note });
});
// switch of each classic light (RH1 → switch → light)
const SWITCH_OF = {};
for (const [id, L] of Object.entries(LIGHTS)) if (L.classic) {
  SWITCH_OF[id] = SWITCH_LOOP[id] || id + '-V';
  if (!SWITCH_LOOP[id]) dev({ id: id + '-V', k: 'swc', room: L.room, place: 'u dveří', light: id, ct: 'CYKY-J 3×1,5 / 5×1,5', grp: 'rh1' });
}
for (const [id, L] of Object.entries(LIGHTS)) {
  dev({ id, k: L.classic ? 'ltc' : 'lt', room: L.room, L, ct: L.via && L.via[0] === 'Z' ? 'CYKY-J 5×1,5 (vede 24 V)' : 'CYKY-J 5×1,5', grp: L.classic ? 'rh1' : '230' });
}
FANS.forEach(([id, room, light]) => dev({ id, k: 'fan', room, light, ct: 'CYKY-J 5×1,5', grp: LIGHTS[light].classic ? 'rh1' : '230' }));
SENSORS.forEach(([id, room, g, port]) => dev({ id, k: 'th', room, g: [g, port], ct: 'FTP Cat6', grp: 'data' }));
for (const m of MISC) dev({ ...m, ct: m.k === 'led' ? 'CYKY-J 3×1,5 (24 V)' : 'FTP Cat6', grp: m.k === 'tv' ? 'data' : '24' });
dev({ id: 'RZ1-TP', k: 'rz', room: '1.06', man: 'RZ1', ct: 'JYTY 14×1', grp: '24' });
dev({ id: 'RZ2-TP', k: 'rz', room: '2.08', man: 'RZ2', ct: 'JYTY 12×1', grp: '24' });
dev({ id: 'PERGOLA', k: 'per', room: '1.09', ct: 'CYKY-J 5×1,5 (rezerva)', grp: '230' });

// outputs are not clickable: only switches/buttons, thermostats and sensors are (Petr)
const PASSIVE = new Set(['lt', 'ltc', 'bl', 'fan', 'led', 'rz', 'tv', 'per']);
const KORD = ['btn', 'swc', 'bbl', 'lt', 'ltc', 'bl', 'fan', 'th', 'pir', 'h', 'led', 'vc', 'tv', 'rz', 'per'];
const KNAME = {
  btn: 'tlačítko světla', swc: 'klasický vypínač', bbl: 'tlačítko žaluzie', lt: 'světlo (Unipi)', ltc: 'světlo (klasický vypínač)', bl: 'žaluzie – motor',
  fan: 'ventilátor', th: 'čidlo teploty 1W-T-IB2', pir: 'pohybové čidlo', h: 'hlásič teploty', led: 'orientační LED', vc: 'větrné čidlo',
  tv: 'venkovní teplota', rz: 'rozdělovač podlahovky', per: 'rezerva pergola',
};

// ---------------------------------------------------------------- cabinets
const TOP = 660, MW = 48, RH = 190, MH = 130;
const CAB = {
  RH2: { id: 'RH2', x: 1830, mods: 24, title: 'RH2 · logika 24 V + výstupy 230 V', sub: 'Eaton BF-U-3S-6/144-D125 · 6 řad × 24 modulů · řady 1–3 = 24 V, řady 4–6 = 230 V' },
  RH1: { id: 'RH1', x: 3120, mods: 33, title: 'RH1 · silový rozvaděč + FVE', sub: 'Eaton BF-U6/198 · 6 řad × 33 modulů · řady 1–3 projekt D.2.5.8, řada 4 FVE' },
};
for (const c of Object.values(CAB)) { c.w = c.mods * MW + 48; c.h = 60 + 6 * RH + 10; c.lx = c.x + 12; c.rx = c.x + c.w - 12; }
const y0 = (r) => TOP + 60 + r * RH + 30;
const y1 = (r) => y0(r) + MH;
const dAbove = (r) => y0(r) - 30;
const dBelow = (r) => y1(r) + 30;
const mx = (c, m) => c.x + 24 + m * MW;
const GAPX = (CAB.RH2.x + CAB.RH2.w + CAB.RH1.x) / 2;

function comp(cab, row, m, span, id, title, sub, cls, pins = {}, desc = '') {
  const x = mx(cab, m) + 1, w = span * MW - 2, y = y0(row);
  const g = E('g', { class: 'mod ' + cls, 'data-id': id ? 'comp:' + id : null }, LY.mods);
  E('rect', { x, y, width: w, height: MH, rx: 4, class: 'body' }, g);
  const cl = cls.split(' ');
  if (cl.includes('free')) E('rect', { x: x + 2, y: y + 2, width: w - 4, height: MH - 4, rx: 3, fill: 'url(#hatch)', class: 'hatch' }, g);
  if (cl.includes('u')) E('rect', { x: x + 4, y: y + 22, width: w - 8, height: MH - 44, rx: 2, class: 'face' }, g);
  const small = w < 70;
  T(g, x + w / 2, y + MH / 2 - (sub ? 3 : -4), title, small ? 'mt xs' : 'mt');
  if (sub) T(g, x + w / 2, y + MH / 2 + 13, sub, small ? 'ms xs' : 'ms');
  const place = (names, edge) => {
    const n = names.length;
    if (!n) return;
    const py = edge === 't' ? y + 8 : y + MH - 8;
    names.forEach((nm, i) => {
      const px = x + 6 + ((i + 0.5) * (w - 12)) / n;
      const pid = id + '.' + edge + nm;
      PIN[pid] = { x: px, y: py, dir: edge === 't' ? -1 : 1, row, comp: id, name: nm };
      E('circle', { cx: px, cy: py, r: n > 30 ? 1.9 : 2.5, class: 'pin', 'data-id': 'pin:' + pid }, g);
      if (pins.leds) LED[pid] = E('rect', { x: px - 1.6, y: edge === 't' ? py + 4 : py - 8, width: 3.2, height: 4, rx: 0.8, class: 'sled' }, g);
      if (pins.lab !== false && n <= 44) T(g, px, edge === 't' ? py + (pins.leds ? 15 : 10) : py - (pins.leds ? 11 : 6), nm.replace(/^(RO|DI)/, ''), 'pl');
    });
  };
  place(pins.top || [], 't');
  place(pins.bot || [], 'b');
  if (id) COMP[id] = { el: g, title, sub, desc, cab: cab.id };
  return g;
}

function wire(id, pts, kind, a, b, layer = LY.wires, cls = 'w') {
  const el = E('path', { d: pathD(pts), class: cls + ' k' + kind, 'data-id': 'wire:' + id }, layer);
  W[id] = { pts, kind, el, a, b };
  return W[id];
}
function pinRoute(aId, bId, side, extra = 0) {
  const a = PIN[aId], b = PIN[bId];
  if (!a || !b) throw new Error('missing pin ' + (a ? bId : aId));
  const o = offOf(aId + '>' + bId) + extra;
  const da = (a.dir < 0 ? dAbove(a.row) : dBelow(a.row)) + o;
  const db = (b.dir < 0 ? dAbove(b.row) : dBelow(b.row)) + o;
  if (Math.abs(da - db) < 0.1) return [[a.x, a.y], [a.x, da], [b.x, da], [b.x, b.y]];
  const sx = side + o * 0.35;
  return [[a.x, a.y], [a.x, da], [sx, da], [sx, db], [b.x, db], [b.x, b.y]];
}
const iw = (id, aId, bId, kind, side) => wire(id, pinRoute(aId, bId, side), kind, aId, bId);

// pin name lists that depend on the device list
const sv24 = [
  ...BUTTONS.map((b) => b[0]).filter((id) => !SW.has(id)), 'PIR-1.05', 'PIR-1.02', 'PIR-2.03a', 'PIR-2.03b', 'H-1.10',
  ...BLINDS.map((b) => b[0] + '-T'), 'VC', 'LED-1.05',
];
const svc = [...SENSORS.map((s) => s[0]), 'T-VENKU'];
const lightRO = Object.entries(LIGHTS).filter(([, L]) => !L.classic).sort((a, b) => a[1].ro - b[1].ro).map(([id]) => id);
const xl = [...BLINDS.flatMap((b) => [b[0] + 'u', b[0] + 'd']), ...lightRO, 'PERGOLA'];
const tp = [...rng(10, 'RZ1.'), ...rng(7, 'RZ2.')];

function drawCabinet(c) {
  const g = E('g', { class: 'cab', 'data-id': 'cab:' + c.id }, LY.cab);
  E('rect', { x: c.x, y: TOP, width: c.w, height: c.h, rx: 10, class: 'cabb' }, g);
  for (let r = 0; r < 6; r++) {
    E('rect', { x: c.x + 18, y: y0(r) + MH / 2 - 4, width: c.w - 36, height: 8, class: 'din' }, g);
    T(g, c.x + 6, y0(r) + MH / 2 + 4, String(r + 1), 'rown');
  }
  T(g, c.x + 22, TOP + 26, c.title, 'cabt');
  T(g, c.x + 22, TOP + 44, c.sub, 'cabs');
}

// ---- RH2 (layout from v2, 14. 12. 2026)
const R2 = CAB.RH2;
drawCabinet(R2);
comp(R2, 0, 0, 6, 'Z1', 'Z1 · HDR-100-24N', '24 V 100 W · logika', 'psu', { top: ['L', 'N'], bot: ['+', '−'] }, 'Napájí Patron L207, 4× xS11 a 2× xG18. Mean Well HDR-100-24N.');
comp(R2, 0, 6, 2, 'Z2', 'Z2', 'HDR-30 · vstupy', 'psu', { top: ['L', 'N'], bot: ['+', '−'] }, 'Oddělený zdroj jen pro vstupy: tlačítka, PIR, hlásič, okenní kontakty (jak doporučuje Unipi).');
comp(R2, 0, 8, 2, 'Z4', 'Z4', 'HDR-30 · LED', 'psu', { top: ['L', 'N'], bot: ['+', '−'] }, 'Orientační LED u schodů (LED-1.05), stmívaná PWM z DO 1 Patronu.');
comp(R2, 0, 10, 2, 'FA2', 'FA', '230 V zdroje', 'brk', { top: ['in'], bot: ['out'] }, 'Jistič napájení zdrojů v RH2. Přívod z RH1 (FA RH2, sekce EPS).');
comp(R2, 0, 12, 3, 'POJ', 'pojistky', '24 V větve', 'brk', { top: ['1', '2', '3'], bot: ['1', '2', '3'] }, 'Pojistky jednotlivých větví 24 V (logika / vstupy / LED).');
comp(R2, 0, 15, 4, 'G1', 'xG18 #1', '1-Wire 1.NP', 'u', { bot: rng(8) }, 'Unipi Extension xG18: 8 portů 1-Wire, každé čidlo na vlastním portu. RS485 adresa 5 (návrh).');
comp(R2, 0, 19, 4, 'G2', 'xG18 #2', '1-Wire 2.NP', 'u', { bot: rng(8) }, 'Unipi Extension xG18: 8 portů 1-Wire pro 2.NP. RS485 adresa 6 (návrh).');
comp(R2, 0, 23, 1, null, '', '', 'free');
comp(R2, 1, 0, 2, null, 'odstup', '80 mm', 'free');
comp(R2, 1, 2, 12, 'P', 'Unipi Patron L207 · Mervis RT', '36 DI · 28 RO · 4 DO · 2× RS485 · 1-Wire · LAN', 'u big', { top: ['V+', 'LAN', ...rng(28, 'RO'), 'DO1', '1W'], bot: rng(36, 'DI'), leds: true },
  'Mozek domu. Logika (světla, žaluzie, termostaty) běží v Mervisu přímo v Patronu, dům funguje i bez Home Assistanta. HA se připojí přes Modbus TCP. RO 1–19 světla (RO 6, 7, 17 rezerva: koupelny a WC jsou na klasické vypínače), DI 11, 12, 27 rezerva, RO 20–24 původně ventilátory (teď rezerva, ventilátory jsou natvrdo), RO 25–26 pergola.');
comp(R2, 1, 14, 4, 'X1', 'xS11 #1', 'žaluzie ZV1–6', 'u', { top: rng(13, 'RO'), bot: rng(12, 'DI'), leds: true }, 'Unipi Extension xS11 (adr. 1): DI 1–12 tlačítka ZV1–ZV6 (↑ ↓), RO 1–12 žaluzie (chod + směr).');
comp(R2, 1, 18, 4, 'X2', 'xS11 #2', 'žaluzie ZV7–11', 'u', { top: rng(13, 'RO'), bot: rng(12, 'DI'), leds: true }, 'Unipi Extension xS11 (adr. 2): DI 1–10 tlačítka ZV7–ZV11, DI 11 větrné čidlo, RO 1–10 žaluzie.');
comp(R2, 1, 22, 2, null, 'odstup', '', 'free');
comp(R2, 2, 0, 4, 'X3', 'xS11 #3', 'termopohony 1.NP', 'u', { top: rng(13, 'RO'), bot: rng(12, 'DI'), leds: true }, 'Unipi Extension xS11 (adr. 3): RO 1–10 termopohony RZ1 (24 V NO).');
comp(R2, 2, 4, 4, 'X4', 'xS11 #4', 'termopohony 2.NP', 'u', { top: rng(13, 'RO'), bot: rng(12, 'DI'), leds: true }, 'Unipi Extension xS11 (adr. 4): RO 1–7 termopohony RZ2 (24 V NO).');
comp(R2, 2, 8, 5, 'SV24', 'svorky +24 V / DI', 'tlačítka, PIR, hlásič', 'term', { top: sv24, bot: sv24, lab: false }, 'Předávací (patrové) svorky: každý kabel z místnosti nejdřív na popsanou svorku, z ní vodič do DI. Černá žíla = +24 V (Z2), hnědá = DI (světlo / ↑), šedá = DI (↓).');
comp(R2, 2, 13, 2, 'SVTP', 'sv. TP', '0 V', 'term tp', { top: tp, bot: ['RZ1-TP', 'RZ2-TP'], lab: false }, 'Svorky termopohonů: JYTY z rozdělovačů, společný 0 V, každá žíla na svoje relé xS11 #3/#4.');
comp(R2, 2, 15, 3, 'SVC', 'sv. čidel', '1-Wire, RS485', 'term', { top: svc, bot: svc, lab: false }, 'Svorky čidel: Cat6 z místností (1W-T-IB2) → porty xG18. Stínění uzemnit jen tady.');
comp(R2, 2, 18, 6, null, 'VOLNO', 'okenní kontakty', 'free');
comp(R2, 3, 0, 6, 'Z3', 'Z3 · HDR-150-24', '24 V 150 W · termopohony', 'psu', { top: ['L', 'N'], bot: ['+', '−'] }, '17 termopohonů (náběh ≈ 0,3 A/ks). Mervis je zapíná postupně.');
comp(R2, 3, 6, 2, 'Z5', 'Z5', 'pásek chodba', 'psu', { top: ['L', 'N'], bot: ['+', '−'] }, 'HDR-60-24: ambientní LED pásek S4.a v chodbě 1.02. 230 V přichází přes RO 5 Patronu.');
comp(R2, 3, 8, 2, 'Z6', 'Z6', 'LED linka', 'psu', { top: ['L', 'N'], bot: ['+', '−'] }, 'HDR-60-24: LED pod linkou S6.a v kuchyni. 230 V přes RO 13 Patronu.');
comp(R2, 3, 10, 4, 'Z7', 'Z7 rezerva', 'bodovky', 'psu', {}, 'Rezerva podle vybraných svítidel.');
comp(R2, 3, 14, 4, 'Z8', 'Z8 rezerva', 'zrcadla', 'psu', {}, 'Rezerva podle vybraných svítidel.');
comp(R2, 3, 18, 2, 'NTC', 'NTC', 'náběh', 'brk', {}, 'Omezovač náběhového proudu pro LED zdroje (relé Unipi jsou na odporovou zátěž).');
comp(R2, 3, 20, 2, 'K1', 'K1', 'stykač S3.a', 'brk', { top: ['A1', 'L1'], bot: ['T1'], leds: true }, 'Stykač pro S3.a (9 svítidel v chodbě) kvůli náběhovému proudu LED. Cívku spíná RO 4 Patronu.');
comp(R2, 3, 22, 2, 'K2', 'K2', 'rezerva', 'brk', {}, 'Rezervní stykač.');
comp(R2, 4, 0, 4, 'FIN', 'Finder 39 ×11', 'směr žaluzií', 'fin', { top: rng(11).flatMap((i) => ['C' + i, 'A' + i]), bot: rng(11).flatMap((i) => ['NC' + i, 'NO' + i]), lab: false, leds: true },
  'Přepínací relé Finder 39.31 (cívka 24 V): hardwarová blokace směru. RO „chod“ pouští fázi na COM, RO „směr“ přepne Finder: NC = nahoru, NO = dolů. Motor nikdy nedostane ↑ a ↓ zároveň.');
comp(R2, 4, 4, 2, 'RC', 'RC', 'motory', 'brk', {}, 'RC členy proti rušení od motorů žaluzií.');
comp(R2, 4, 6, 12, 'XL', 'předávací svorky L výstupů', 'žaluzie · světla · ventilátory · pergola', 'term', { top: xl, bot: xl, lab: false }, 'Výstupy 230 V do místností: nahoře kabel do místnosti, dole vodič z relé. Koupelny a WC jsou na klasických vypínačích přímo z RH1.');
comp(R2, 4, 18, 4, 'NPE', 'N / PE', 'přídavné', 'term np', { top: ['N'], bot: ['PE'] }, 'Přídavné svorkovnice N a PE, N přichází z RH1.');
comp(R2, 4, 22, 2, null, '', '', 'free');
comp(R2, 5, 0, 24, null, 'VOLNÁ ŘADA', '5. a 6. xS11 (okenní kontakty) · DALI-2 brána · měřiče energie · rezerva', 'free');

// ---- RH1 (project D.2.5.8 + FVE section). Breaker names are indicative.
const R1 = CAB.RH1;
drawCabinet(R1);
comp(R1, 0, 0, 3, 'QM', 'QM B32/3P', 'hlavní jistič', 'brk main', { top: ['L1', 'L2', 'L3'], bot: ['L1', 'L2', 'L3'] }, 'Hlavní jistič podle schématu D.2.5.8 (TZ uvádí 25 A, ověřit s distributorem).');
comp(R1, 0, 3, 4, 'SPD', 'svodič T1+T2', 'přepětí', 'brk', {}, 'Svodič přepětí T1+T2 (projekt).');
for (let i = 1; i <= 9; i++) comp(R1, 0, 5 + i * 2, 2, 'SV' + i, 'FA-SV' + i, '10B + chránič', 'brk', { top: ['in'], bot: ['out'] }, `Jistič světel s chráničem (10B). Projekt má 9 světelných jističů. Přiřazení okruhů k SV${i} je orientační, ověřit v D.2.5.8.`);
comp(R1, 0, 25, 2, null, 'FA36/37', 'rez. 24 V', 'free');
comp(R1, 0, 27, 6, null, 'projekt', 'D.2.5.8', 'proj');
comp(R1, 1, 0, 4, 'FI', 'chránič 4P', 'zásuvky', 'brk', {}, 'Proudový chránič zásuvkových okruhů (projekt).');
for (let i = 0; i < 8; i++) comp(R1, 1, 4 + i, 1, null, 'B16', 'zás.', 'brk');
comp(R1, 1, 12, 1, 'ZAL', 'FA', 'žal.', 'brk', { top: ['in'], bot: ['out'] }, 'Jistič žaluzií (orientačně). Fáze jde na COM relé „chod“ v xS11 #1 a #2.');
comp(R1, 1, 13, 20, null, 'ŘADA 2 – projekt', 'proudové chrániče 4P a jističe zásuvek', 'proj');
comp(R1, 2, 0, 33, null, 'ŘADA 3 – projekt D.2.5.8', 'kuchyň, kotel, klima, pergola, zahrada…', 'proj');
comp(R1, 3, 0, 8, null, 'projekt', 'dokončení', 'proj');
comp(R1, 3, 8, 3, 'FAF', 'FA FVE', 'C20/3P*', 'brk fve', { top: ['L'], bot: ['AC'] }, 'Jistič výstupu GRID ze střídače (hodnotu dá FVE firma). Chránička 40/45 z podlahy do RH1 zespodu.');
comp(R1, 3, 11, 4, 'MER', 'měřič 3f', 'RS485 → střídač', 'brk fve', { bot: ['A/B'] }, 'Třífázový měřič za hlavním jističem, střídač podle něj řídí přetoky. RS485 doporučeno vlastní chráničkou 25 mm.');
comp(R1, 3, 15, 4, 'EFI', 'EPS chránič', '4P 30 mA', 'brk fve', { top: ['out'], bot: ['in'] }, 'Chránič záložní (EPS) sekce. Vstup z EPS výstupu střídače.');
comp(R1, 3, 19, 4, 'EFA', 'EPS jističe', 'záložní okruhy', 'brk fve', { top: ['E1', 'E2', 'E3', 'E4'], bot: ['E1', 'E2', 'E3', 'E4'] }, 'E1 RH2 + rack, E2 kotel, E3 lednice, E4 světla (návrh, rozhodne nová nabídka FVE).');
comp(R1, 3, 23, 4, 'BYP', 'bypass 1-0-2', 'servis EPS', 'brk fve', {}, 'Ruční přepínač: EPS sekce ze střídače / vypnuto / přímo ze sítě (servis střídače).');
comp(R1, 3, 27, 2, 'KP', 'stykač', 'patrona', 'brk fve', { bot: ['T'], leds: true }, 'Stykač topné patrony v bojleru. Sepne při přebytcích, když je baterie plná.');
comp(R1, 3, 29, 4, null, 'VOLNO', 'FVE rez.', 'free');
comp(R1, 4, 0, 4, 'FRH2', 'FA RH2', 'napájení', 'brk', { top: ['in'], bot: ['out'] }, 'Napájení RH2 (zdroje Z1–Z8, Unipi). Je za EPS, takže logika domu jede i při výpadku sítě.');
comp(R1, 4, 4, 29, null, 'VOLNO', 'rezerva FVE (2. baterie, wallbox), stmívače 230 V, další okruhy', 'free');
comp(R1, 5, 0, 4, 'NPE1', 'N / PE', 'přídavné', 'term np', { top: ['N'], bot: ['PE'] }, 'Přídavné svorkovnice N a PE.');
comp(R1, 5, 4, 29, null, 'VOLNO', 'rezerva', 'free');

// ---- internal wires
const L2 = R2.lx, Rr2 = R2.rx, L1x = R1.lx, Rr1 = R1.rx;
// RH1 busbar: QM → light breakers (row 1) and → row 2 (ZAL)
{
  const q = PIN['QM.bL1'], yb = dBelow(0) - 22, ya = dAbove(0) + 14;
  const drops = rng(9).map((i) => [[PIN[`SV${i}.tin`].x, ya], [PIN[`SV${i}.tin`].x, PIN[`SV${i}.tin`].y]]);
  wire('w:bus', [[[q.x, q.y], [q.x, yb], [L1x - 4, yb], [L1x - 4, ya], [PIN['SV9.tin'].x, ya]], ...drops], 'L', 'QM.bL1', null);
  const z = PIN['ZAL.tin'], y2 = dAbove(1) - 14;
  wire('w:bus1', [[L1x - 4, yb], [L1x - 4, y2], [z.x, y2], [z.x, z.y]], 'L', null, 'ZAL.tin');
}
iw('w:FAF', 'FAF.tL', 'QM.bL1', 'L', L1x + 4);
iw('w:N1', 'NPE1.tN', 'QM.bL2', 'N', Rr1); // symbolic N return to the supply
// RH1 → RH2 power
iw('w:EFI', 'EFI.tout', 'EFA.tE1', 'L', Rr1);
iw('w:EPS1', 'EFA.bE1', 'FRH2.tin', 'L', Rr1);
iw('w:RH2feed', 'FRH2.bout', 'FA2.tin', 'L', GAPX);
{
  const a = PIN['FA2.bout'];
  const o = dBelow(0) - 8;
  const t = ['Z1.tL', 'Z2.tL', 'Z4.tL'].map((p) => [[PIN[p].x, o], [PIN[p].x, PIN[p].y]]);
  const t3 = ['Z3.tL', 'Z5.tL', 'Z6.tL'];
  const o3 = dAbove(3) - 6;
  wire('w:FA2', [[[a.x, a.y], [a.x, o], [PIN['Z1.tL'].x, o]], ...t, [[a.x, o], [Rr2 - 6, o], [Rr2 - 6, o3], [PIN['Z3.tL'].x, o3]], ...t3.map((p) => [[PIN[p].x, o3], [PIN[p].x, PIN[p].y]])], 'L', 'FA2.bout', null);
}
iw('w:N12', 'NPE.tN', 'NPE1.tN', 'N', GAPX);
iw('w:Z1', 'Z1.b+', 'P.tV+', 'V24', L2);
iw('w:Z2→SV24', 'Z2.b+', 'SV24.t' + sv24[0], 'V24', L2);
iw('w:Z4', 'Z4.b+', 'P.tDO1', 'V24', L2);
iw('w:DO1', 'P.tDO1', 'SV24.tLED-1.05', 'V24', Rr2);
iw('w:Z3→X3', 'Z3.b+', 'X3.tRO1', 'TP', L2);
iw('w:Z3→X4', 'Z3.b+', 'X4.tRO1', 'TP', L2);
// lights: RH1 breaker → Patron RO → output terminal (or via K1 / Z5 / Z6)
for (const id of lightRO) {
  const L = LIGHTS[id];
  iw('w:SV→' + id, L.fa + '.bout', 'P.tRO' + L.ro, 'L', GAPX);
  if (L.via === 'K1') {
    iw('w:RO4→K1', 'P.tRO4', 'K1.tA1', 'L', Rr2);
    iw('w:SVK1', L.fa + '.bout', 'K1.tL1', 'L', GAPX);
    iw('w:K1→XL', 'K1.bT1', 'XL.b' + id, 'L', Rr2);
  } else if (L.via) {
    iw('w:RO→' + L.via, 'P.tRO' + L.ro, L.via + '.tL', 'L', Rr2);
    iw('w:' + L.via + '→XL', L.via + '.b+', 'XL.b' + id, 'V24', Rr2);
  } else iw('w:RO→XL:' + id, 'P.tRO' + L.ro, 'XL.b' + id, 'L', Rr2);
}
iw('w:RO→XL:PERGOLA', 'P.tRO25', 'XL.bPERGOLA', 'L', Rr2);
// blinds
iw('w:ZAL→X1', 'ZAL.bout', 'X1.tRO1', 'L', GAPX);
iw('w:ZAL→X2', 'ZAL.bout', 'X2.tRO1', 'L', GAPX);
iw('w:Z1dir', 'Z1.b−', 'FIN.tA1', 'V24', L2);
BLINDS.forEach(([zv], i) => {
  const x = i < 6 ? 'X1' : 'X2', k = (i < 6 ? i : i - 6) + 1, f = i + 1;
  iw('w:RUN:' + zv, `${x}.tRO${2 * k - 1}`, 'FIN.tC' + f, 'L', Rr2);
  iw('w:DIR:' + zv, `${x}.tRO${2 * k}`, 'FIN.tA' + f, 'V24', Rr2);
  iw('w:FINu:' + zv, 'FIN.bNC' + f, 'XL.b' + zv + 'u', 'L', Rr2);
  iw('w:FINd:' + zv, 'FIN.bNO' + f, 'XL.b' + zv + 'd', 'L', Rr2);
});
// 24 V inputs: terminal → DI
for (const d of devs) {
  if (!['btn', 'pir', 'h', 'vc'].includes(d.k)) continue;
  const [m, n] = d.di;
  iw('w:DI:' + d.id, 'SV24.t' + d.id, `${m}.bDI${n}`, 'V24', L2);
}
for (const d of devs) if (d.k === 'bbl') {
  iw('w:DIu:' + d.id, 'SV24.t' + d.id, `${d.di[0]}.bDI${d.di[1]}`, 'V24', L2);
  iw('w:DId:' + d.id, 'SV24.t' + d.id, `${d.di[0]}.bDI${d.di[2]}`, 'V24', L2);
}
// termopohony: relay → terminal
LOOPS.forEach(([man, k]) => iw(`w:TP:${man}.${k}`, `${man === 'RZ1' ? 'X3' : 'X4'}.tRO${k}`, `SVTP.t${man}.${k}`, 'TP', L2));
// 1-Wire: terminal → xG18 port / Patron
for (const [id, , g, port] of SENSORS) iw('w:SVC:' + id, 'SVC.t' + id, `${g}.b${port}`, 'D', L2);
iw('w:SVC:T-VENKU', 'SVC.tT-VENKU', 'P.t1W', 'D', L2);

// ---------------------------------------------------------------- rack
{
  const g = E('g', { class: 'rack', 'data-id': 'comp:RACK' }, LY.cab);
  E('rect', { x: 1560, y: TOP, width: 220, height: 380, rx: 8, class: 'cabb' }, g);
  T(g, 1670, TOP + 26, 'RACK 10″', 'cabt mid');
  T(g, 1670, TOP + 44, '(19″? změřit R)', 'cabs mid');
  ['router', 'PoE switch', 'NVR kamery', 'HA mini PC', 'patch panel'].forEach((s, i) => {
    E('rect', { x: 1576, y: TOP + 62 + i * 58, width: 188, height: 44, rx: 4, class: 'body rk' }, g);
    T(g, 1670, TOP + 89 + i * 58, s, 'ms');
  });
  COMP.RACK = { el: g, title: 'Datový rack', sub: 'vlevo nahoře vedle RH2', desc: 'Router, PoE switch, NVR, Home Assistant (mini PC). LAN-RA vede do Patronu, LAN ze střídače vede podhledem podél jižní stěny. Pod rackem zásuvka na EPS.' };
  const p = PIN['P.tLAN'], o = dAbove(1) - 12;
  wire('w:LAN-RA', [[1780, TOP + 84], [L2 - 6, TOP + 84], [L2 - 6, o], [p.x, o], [p.x, p.y]], 'D', null, 'P.tLAN');
}

// ---------------------------------------------------------------- rooms + devices
const FL = { 1: { x: 60, y: 150, t: '1.NP' }, 2: { x: 60, y: 1200, t: '2.NP' } };
const CELL_W = 60, CELL_H = 66;
const roomDevs = {};
for (const d of devs) (roomDevs[d.room] ||= []).push(d);
for (const k in roomDevs) roomDevs[k].sort((a, b) => KORD.indexOf(a.k) - KORD.indexOf(b.k));

for (const f of [1, 2]) {
  T(LY.rooms, FL[f].x, FL[f].y - 58, FL[f].t + ' · rozmístění podle půdorysu (není v měřítku)', 'flt');
  for (const v of VOIDS.filter((x) => x.f === f)) {
    E('rect', { x: FL[f].x + v.x, y: FL[f].y + v.y, width: v.w, height: v.h, rx: 6, class: 'roomv' }, LY.rooms);
    T(LY.rooms, FL[f].x + v.x + v.w / 2, FL[f].y + v.y + v.h / 2, v.n, 'roomvt mid');
  }
}
for (const r of ROOMS) {
  const fx = FL[r.f].x + r.x, fy = FL[r.f].y + r.y;
  r.ax = fx; r.ay = fy;
  const g = E('g', { class: 'room', 'data-id': 'room:' + r.id }, LY.rooms);
  E('rect', { x: fx, y: fy, width: r.w, height: r.h, rx: 6, class: 'roomb' }, g);
  T(g, fx + 8, fy + 17, r.id + ' ' + r.n, 'roomt');
  r.glow = E('rect', { x: fx + 1, y: fy + 1, width: r.w - 2, height: r.h - 2, rx: 6, class: 'roomglow' }, g);
  const list = roomDevs[r.id] || [];
  const cols = Math.max(1, Math.floor((r.w - 8) / CELL_W));
  list.forEach((d, i) => {
    const c = i % cols, row = Math.floor(i / cols);
    d.cx = fx + 8 + CELL_W / 2 + c * CELL_W;
    d.cy = fy + 26 + CELL_H / 2 - 4 + row * CELL_H;
    d.vx = d.cx + 21 + (row % 3) * 2.4;
    d.corr = r.up ? fy - 4 : fy + r.h + 4;
    d.up = !!r.up;
    drawDevice(d);
  });
}

function lampSym(g, cx, cy) {
  const glow = E('circle', { cx, cy, r: 22, class: 'glow' }, g);
  E('circle', { cx, cy, r: 12, class: 'lamp' }, g);
  E('path', { d: `M${cx - 8.5} ${cy - 8.5}L${cx + 8.5} ${cy + 8.5}M${cx + 8.5} ${cy - 8.5}L${cx - 8.5} ${cy + 8.5}`, class: 'lampx' }, g);
  return glow;
}
function drawDevice(d) {
  const g = E('g', { class: 'dev d-' + d.k + (PASSIVE.has(d.k) ? ' passive' : ''), 'data-id': 'dev:' + d.id }, LY.dev);
  const { cx, cy } = d;
  d.el = g;
  let lab = d.id;
  switch (d.k) {
    case 'btn':
      E('rect', { x: cx - 13, y: cy - 13, width: 26, height: 26, rx: 5, class: 'sw' }, g);
      E('rect', { x: cx - 7, y: cy - 7, width: 14, height: 14, rx: 3, class: 'swi' }, g);
      break;
    case 'swc':
      E('rect', { x: cx - 13, y: cy - 13, width: 26, height: 26, rx: 5, class: 'sw' }, g);
      d.rocker = E('path', { d: `M${cx - 6} ${cy + 6}L${cx + 6} ${cy - 6}`, class: 'rock' }, g);
      E('circle', { cx: cx - 6, cy: cy + 6, r: 2.2, class: 'csd' }, g);
      break;
    case 'bbl':
      E('rect', { x: cx - 13, y: cy - 16, width: 26, height: 32, rx: 5, class: 'sw' }, g);
      E('rect', { x: cx - 13, y: cy - 16, width: 26, height: 16, class: 'half', 'data-half': 'u' }, g);
      E('rect', { x: cx - 13, y: cy, width: 26, height: 16, class: 'half', 'data-half': 'd' }, g);
      E('path', { d: `M${cx - 6} ${cy - 4}L${cx} ${cy - 11}L${cx + 6} ${cy - 4}Z M${cx - 6} ${cy + 4}L${cx} ${cy + 11}L${cx + 6} ${cy + 4}Z`, class: 'tri' }, g);
      E('line', { x1: cx - 13, y1: cy, x2: cx + 13, y2: cy, class: 'swl' }, g);
      break;
    case 'lt':
      d.glow = lampSym(g, cx, cy);
      lab = `${d.id} ×${d.L.n}`;
      if (d.L.via && d.L.via[0] === 'Z') { lab = d.id + ' LED'; }
      break;
    case 'ltc':
      d.glow = lampSym(g, cx, cy);
      lab = `${d.id} ×${d.L.n}`;
      break;
    case 'bl':
      E('rect', { x: cx - 16, y: cy - 16, width: 32, height: 30, rx: 2, class: 'win' }, g);
      d.shade = E('rect', { x: cx - 15, y: cy - 15, width: 30, height: 0, class: 'shade' }, g);
      d.arrow = T(g, cx, cy + 5, '', 'arr');
      lab = d.blind;
      break;
    case 'fan':
      E('circle', { cx, cy, r: 13, class: 'fanc' }, g);
      d.blades = E('path', { d: `M${cx} ${cy}c-3-9 3-11 4-10s1 7-4 10zm0 0c9-2 11 4 10 5s-7 1-10-5zm0 0c-6 7-11 3-11 1s5-4 11-1z`, class: 'blades' }, g);
      break;
    case 'th':
      E('rect', { x: cx - 17, y: cy - 12, width: 34, height: 24, rx: 4, class: 'thb' }, g);
      d.ttext = T(g, cx, cy + 4, '', 'tt');
      lab = d.id;
      break;
    case 'pir':
      E('path', { d: `M${cx - 13} ${cy + 6}A13 13 0 0 1 ${cx + 13} ${cy + 6}Z`, class: 'pirb' }, g);
      E('path', { d: `M${cx - 6} ${cy - 10}q6-6 12 0M${cx - 10} ${cy - 15}q10-9 20 0`, class: 'pirw' }, g);
      break;
    case 'h':
      E('circle', { cx, cy, r: 13, class: 'hb' }, g);
      T(g, cx, cy + 4.5, 'H', 'hl');
      break;
    case 'vc':
      d.cups = E('g', { class: 'cups' }, g);
      E('path', { d: `M${cx} ${cy}L${cx} ${cy - 12}M${cx} ${cy}L${cx + 10} ${cy + 6}M${cx} ${cy}L${cx - 10} ${cy + 6}`, class: 'cupl' }, d.cups);
      for (const [dx, dy] of [[0, -12], [10, 6], [-10, 6]]) E('circle', { cx: cx + dx, cy: cy + dy, r: 4, class: 'cup' }, d.cups);
      break;
    case 'tv':
      E('rect', { x: cx - 4, y: cy - 15, width: 8, height: 22, rx: 4, class: 'thb' }, g);
      E('circle', { cx, cy: cy + 9, r: 6, class: 'tvb' }, g);
      d.ttext = T(g, cx + 22, cy + 4, '', 'tt sm');
      break;
    case 'led':
      d.glow = E('rect', { x: cx - 19, y: cy - 8, width: 38, height: 16, rx: 8, class: 'glow' }, g);
      E('rect', { x: cx - 16, y: cy - 4, width: 32, height: 8, rx: 3, class: 'strip' }, g);
      break;
    case 'rz': {
      const n = d.man === 'RZ1' ? 10 : 7;
      E('rect', { x: cx - 25, y: cy - 15, width: 50, height: 30, rx: 3, class: 'rzb' }, g);
      d.valves = [];
      for (let i = 0; i < n; i++) d.valves.push(E('circle', { cx: cx - 20 + (i % 5) * 10, cy: cy - 7 + Math.floor(i / 5) * 13, r: 3.6, class: 'valve' }, g));
      lab = d.man + ' (' + n + ' okr.)';
      break;
    }
    case 'per':
      E('rect', { x: cx - 16, y: cy - 12, width: 32, height: 24, rx: 3, class: 'per' }, g);
      T(g, cx, cy + 4, 'P', 'hl');
      lab = 'PERGOLA';
      break;
  }
  T(g, cx, cy + 30, lab, 'dl');
}

// ---------------------------------------------------------------- field cables (room → cabinet)
function targetOf(d) {
  switch (d.k) {
    case 'btn': case 'bbl': case 'pir': case 'h': case 'vc': case 'led': return { pin: 'SV24.b' + d.id, side: L2, cab: 'RH2' };
    case 'th': case 'tv': return { pin: 'SVC.b' + d.id, side: L2, cab: 'RH2' };
    case 'rz': return { pin: 'SVTP.b' + d.id, side: L2, cab: 'RH2' };
    case 'lt': return { pin: 'XL.t' + d.id, side: Rr2, cab: 'RH2' };
    case 'per': return { pin: 'XL.tPERGOLA', side: Rr2, cab: 'RH2' };
    case 'bl': return { pin: 'XL.t' + d.blind + 'u', pin2: 'XL.t' + d.blind + 'd', side: Rr2, cab: 'RH2' };
    case 'fan': return LIGHTS[d.light].classic ? null : { pin: 'XL.t' + d.id, side: Rr2, cab: 'RH2' };
    case 'ltc': return null; // fed from its switch, not from RH1
    case 'swc': return { pin: LIGHTS[d.light].fa + '.bout', side: L1x, cab: 'RH1' };
  }
  return null;
}
const ckind = (d) => (d.grp === '230' || d.grp === 'rh1' ? (d.L?.via?.[0] === 'Z' ? 'V24' : 'L') : d.k === 'th' || d.k === 'tv' ? 'D' : d.k === 'rz' ? 'TP' : 'V24');
const cables = devs.filter((d) => targetOf(d)).map((d) => ({ d, t: targetOf(d) }));
cables.sort((a, b) => b.t.side - a.t.side || PIN[b.t.pin].y - PIN[a.t.pin].y || PIN[b.t.pin].x - PIN[a.t.pin].x);
const TX = 1250, SP = 2.3, N = cables.length;
// corridor lanes: leftmost cables get the lowest lane
const byCorr = {};
for (const c of cables) (byCorr[c.d.corr] ||= []).push(c);
for (const list of Object.values(byCorr)) {
  list.sort((a, b) => b.d.vx - a.d.vx);
  const sp = Math.min(1.65, 40 / list.length);
  list.forEach((c, k) => { c.cy = c.d.corr + (c.d.up ? -1 : 1) * (3 + k * sp); });
}
cables.forEach((c, i) => {
  const { d, t } = c;
  const lx = TX + i * SP, ly = TOP - 26 - (N - 1 - i) * SP;
  const p = PIN[t.pin];
  const dx = t.side === L2 || t.side === L1x ? t.side - 8 + (i % 9) * 2 : t.side + 8 - (i % 9) * 2;
  const dy = (p.dir < 0 ? dAbove(p.row) : dBelow(p.row)) + offOf('c' + d.id);
  const main = [[d.cx + 14, d.cy], [d.vx, d.cy], [d.vx, c.cy], [lx, c.cy], [lx, ly], [dx, ly], [dx, dy], [p.x, dy], [p.x, p.y]];
  let pts = main;
  if (t.pin2) {
    const p2 = PIN[t.pin2], dy2 = (p2.dir < 0 ? dAbove(p2.row) : dBelow(p2.row)) + offOf('c2' + d.id);
    pts = Math.abs(dy2 - dy) < 30 ? [main, [[p.x, dy], [p2.x, dy], [p2.x, p2.y]]] : [main, [[dx, dy], [dx, dy2], [p2.x, dy2], [p2.x, p2.y]]];
  }
  const w = wire('c:' + d.id, pts, ckind(d), t.pin, 'dev:' + d.id, LY.cables, 'cab-w');
  w.field = true;
  d.cable = 'c:' + d.id;
  d.target = t;
});
// local cables in the room: switch → light, and switch → fan (fan with timer in parallel with the light)
for (const [id] of Object.entries(SWITCH_OF)) {
  const sw = DEV[SWITCH_OF[id]];
  const loads = [DEV[id], ...FANS.filter((f) => f[2] === id).map((f) => DEV[f[0]])];
  loads.forEach((l, k) => {
    const y = Math.min(sw.cy, l.cy) - 25 - k * 3;
    const w = wire('c:' + l.id, [[sw.cx - 4 + k * 4, sw.cy - 13], [sw.cx - 4 + k * 4, y], [l.cx - 4 + k * 4, y], [l.cx - 4 + k * 4, l.cy - 12]], 'L', 'dev:' + sw.id, 'dev:' + l.id, LY.cables, 'cab-w loc');
    w.field = true;
    l.cable = 'c:' + l.id;
    l.from = sw.id;
  });
}
T(LY.cables, TX + (N * SP) / 2, 120, 'svislá trasa', 'flt mid');
T(LY.cables, TX + (N * SP) / 2, 138, N + ' kabelů do 1.06', 'cabs mid');

// ---------------------------------------------------------------- FVE (east wall) + grid
const FX = 4920;
const fv = (id, title, sub, desc) => { COMP[id] = { title, sub, desc }; };
{
  const g = E('g', { class: 'fve', 'data-id': 'comp:PV' }, LY.fve);
  E('rect', { x: FX - 20, y: 110, width: 560, height: 236, rx: 8, class: 'roof' }, g);
  for (let i = 0; i < 12; i++) E('rect', { x: FX + (i % 6) * 87, y: 126 + Math.floor(i / 6) * 102, width: 80, height: 94, rx: 3, class: 'panel' }, g);
  T(g, FX + 260, 372, '12× Aiko 450 W = 5,4 kWp (stará nabídka)', 'cabs mid');
  fv('PV', 'Panely FVE', '12× 450 W = 5,4 kWp', 'Podle staré nabídky. Výkon v simulaci = 5,4 kWp × intenzita slunce × 0,92. Kabely DC chráničkou ze střechy, v podhledu na východní stěnu.');
  const s = E('g', { class: 'sun', 'data-id': 'ui:sun' }, LY.fve);
  E('circle', { cx: FX + 640, cy: 130, r: 36, class: 'sunc' }, s);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    E('line', { x1: FX + 640 + Math.cos(a) * 46, y1: 130 + Math.sin(a) * 46, x2: FX + 640 + Math.cos(a) * 62, y2: 130 + Math.sin(a) * 62, class: 'ray' }, s);
  }
  T(s, FX + 640, 220, 'klikni na slunce', 'cabs mid');
  const dc = E('g', { class: 'fve', 'data-id': 'comp:DCB' }, LY.fve);
  E('rect', { x: FX + 130, y: 680, width: 200, height: 120, rx: 6, class: 'box' }, dc);
  T(dc, FX + 230, 730, 'DC rozvaděč', 'mt');
  T(dc, FX + 230, 750, 'odpojovač + svodič', 'ms');
  T(dc, FX + 230, 768, 'v rohu nahoře', 'ms');
  fv('DCB', 'DC rozvaděč', 'východní stěna, roh nahoře', 'DC odpojovač a svodič přepětí. Mezi ním a střídačem lišta.');
  const inv = E('g', { class: 'fve inv', 'data-id': 'comp:INV' }, LY.fve);
  E('rect', { x: FX + 100, y: 900, width: 260, height: 300, rx: 10, class: 'box invb' }, inv);
  T(inv, FX + 230, 940, 'SolaX X3-Hybrid-10.0-D', 'mt');
  T(inv, FX + 230, 958, 'střídač · od 110 cm nad podlahou', 'ms');
  E('rect', { x: FX + 130, y: 980, width: 200, height: 110, rx: 4, class: 'lcd' }, inv);
  FLOW.invMode = T(LY.dyn, FX + 230, 1012, '', 'lcdt');
  FLOW.invPV = T(LY.dyn, FX + 230, 1036, '', 'lcds');
  FLOW.invBat = T(LY.dyn, FX + 230, 1056, '', 'lcds');
  FLOW.invGrid = T(LY.dyn, FX + 230, 1076, '', 'lcds');
  T(inv, FX + 230, 1120, 'GRID → RH1 · EPS → RH1', 'ms');
  T(inv, FX + 230, 1138, 'Modbus → Unipi / HA', 'ms');
  fv('INV', 'Střídač SolaX X3-Hybrid-10.0-D', 'stará nabídka', 'Hybridní třífázový střídač: GRID výstup do RH1 (FA FVE), EPS výstup do záložní sekce RH1. Měřič v RH1 přes RS485, LAN do racku (Modbus TCP pro Unipi/HA, podmínka dotace).');
  const bat = E('g', { class: 'fve', 'data-id': 'comp:BAT' }, LY.fve);
  E('rect', { x: FX + 100, y: 1420, width: 260, height: 340, rx: 8, class: 'box' }, bat);
  E('rect', { x: FX + 130, y: 1470, width: 200, height: 250, rx: 4, class: 'socbg' }, bat);
  FLOW.soc = E('rect', { x: FX + 130, y: 1720, width: 200, height: 0, rx: 4, class: 'soc' }, LY.dyn);
  FLOW.socT = T(LY.dyn, FX + 230, 1605, '', 'soct');
  T(bat, FX + 230, 1450, 'Baterie 2× T-BAT 5,8 kWh', 'mt');
  T(bat, FX + 230, 1745, 'na podlaze v JV rohu', 'ms');
  fv('BAT', 'Baterie', '2× SolaX T-BAT 5,8 kWh (stará nabídka)', 'Kapacita v simulaci 11,6 kWh, vybíjení do 10 % (při výpadku do 5 %), max. 5 kW.');
  const boj = E('g', { class: 'fve', 'data-id': 'comp:BOJ' }, LY.fve);
  E('rect', { x: FX + 450, y: 860, width: 160, height: 340, rx: 70, class: 'box' }, boj);
  E('rect', { x: FX + 470, y: 1100, width: 120, height: 60, rx: 8, class: 'patr' }, boj);
  FLOW.boj = E('rect', { x: FX + 470, y: 1100, width: 120, height: 60, rx: 8, class: 'patr hot' }, LY.dyn);
  T(boj, FX + 530, 960, 'Bojler', 'mt');
  T(boj, FX + 530, 978, 'AE HR 160', 'ms');
  T(boj, FX + 530, 1136, 'patrona 2 kW', 'ms');
  fv('BOJ', 'Bojler s topnou patronou', 'SV roh 1.06', 'Patrona ohřívá vodu z přebytků FVE, když je baterie skoro plná. Spíná ji stykač KP v RH1 (Solax / Mervis).');
  const re = E('g', { class: 'fve', 'data-id': 'comp:RE1' }, LY.fve);
  E('rect', { x: 3660, y: 380, width: 300, height: 120, rx: 8, class: 'box' }, re);
  T(re, 3810, 420, 'Síť · elektroměr RE1', 'mt');
  T(re, 3810, 440, 'na hranici pozemku', 'ms');
  FLOW.gridT = T(LY.dyn, 3810, 470, '', 'lcds dark');
  fv('RE1', 'Přípojka a elektroměr RE1', 'hranice pozemku', 'Odtud vede přívod do hlavního jističe QM v RH1. Přetoky z FVE jdou zpátky do sítě.');
  const ho = E('g', { class: 'fve', 'data-id': 'comp:HOUSE' }, LY.fve);
  E('rect', { x: 3190, y: 1960, width: 420, height: 100, rx: 8, class: 'box' }, ho);
  T(ho, 3400, 1996, 'Ostatní spotřeba domu', 'mt');
  T(ho, 3400, 2014, 'zásuvky, kuchyň, klima… (při výpadku vypnuté)', 'ms');
  FLOW.houseT = T(LY.dyn, 3400, 2040, '', 'lcds dark');
  fv('HOUSE', 'Ostatní spotřeba', 'okruhy podle projektu', 'V simulaci 350 W základ + žaluzie + patrona. Při výpadku sítě nejede (není na EPS).');
  const ep = E('g', { class: 'fve', 'data-id': 'comp:EPSL' }, LY.fve);
  E('rect', { x: 3700, y: 1960, width: 460, height: 100, rx: 8, class: 'box epsb' }, ep);
  T(ep, 3930, 1996, 'Záložní okruhy (EPS)', 'mt');
  T(ep, 3930, 2014, 'RH2 + Unipi · rack · kotel · lednice (+ světla?)', 'ms');
  FLOW.epsT = T(LY.dyn, 3930, 2040, '', 'lcds dark');
  fv('EPSL', 'Záložní okruhy EPS', 'návrh', 'Jedou i při výpadku sítě ze střídače a baterie. Výběr okruhů rozhodne nová nabídka FVE.');
}
function flow(id, pts, kind, labAt) {
  const base = E('path', { d: pathD(pts), class: 'fl-base k' + kind, 'data-id': 'flow:' + id }, LY.flows);
  const el = E('path', { d: pathD(pts), class: 'fl k' + kind }, LY.fl);
  const lab = labAt ? T(LY.dyn, labAt[0], labAt[1], '', 'fll') : null;
  FLOW[id] = { el, base, lab };
}
{
  const fa = PIN['FAF.bAC'], ef = PIN['EFI.bin'], kp = PIN['KP.bT'], me = PIN['MER.bA/B'], qm = PIN['QM.tL1'];
  flow('pv1', [[FX + 250, 346], [FX + 250, 680]], 'DC', [FX + 262, 520]);
  flow('pv2', [[FX + 230, 800], [FX + 230, 900]], 'DC', null);
  flow('bat', [[FX + 230, 1200], [FX + 230, 1420]], 'DC', [FX + 242, 1320]);
  const yf = R1.h + TOP;
  flow('ac', [[FX + 100, 1080], [FX + 40, 1080], [FX + 40, 1930], [Rr1 - 4, 1930], [Rr1 - 4, dBelow(3) + 12], [fa.x, dBelow(3) + 12], [fa.x, fa.y]], 'L', [FX - 160, 1922]);
  flow('eps', [[FX + 100, 1110], [FX + 60, 1110], [FX + 60, 1905], [Rr1 + 4, 1905], [Rr1 + 4, dBelow(3) + 20], [ef.x, dBelow(3) + 20], [ef.x, ef.y]], 'L', [FX - 160, 1897]);
  flow('grid', [[3810, 500], [3810, 560], [qm.x, 560], [qm.x, qm.y]], 'L', [3600, 552]);
  flow('house', [[3400, yf], [3400, 1960]], 'L', null);
  flow('epsl', [[3930, yf], [3930, 1960]], 'L', null);
  flow('patr', [[kp.x, kp.y], [kp.x, dBelow(3) + 4], [Rr1 - 10, dBelow(3) + 4], [Rr1 - 10, 1950], [FX + 530, 1950], [FX + 530, 1200]], 'L', [FX + 300, 1942]);
  flow('rs485', [[me.x, me.y], [me.x, dBelow(3) - 6], [Rr1 - 16, dBelow(3) - 6], [Rr1 - 16, 1880], [FX + 80, 1880], [FX + 80, 1160], [FX + 100, 1160]], 'D', null);
  flow('lan', [[FX + 320, 900], [FX + 320, 840], [FX + 400, 840], [FX + 400, 356], [1670, 356], [1670, TOP]], 'D', [2300, 350]);
  T(LY.flows, FX - 150, 1952, 'chránička 40/45 v podlaze → RH1 zespodu', 'cabs');
  T(LY.flows, FX + 262, 640, 'DC chránička v podhledu', 'cabs');
  FLOW.lan.lab._t = FLOW.lan.lab.textContent = 'LAN střídač → rack (podhled podél jižní stěny)';
}

// ---------------------------------------------------------------- simulation state
const S = {
  sun: true, sunPct: 70, grid: true, wind: false, epsLights: true, heating: true,
  relay: {}, auto: {}, blind: {}, fanT: {}, temp: {}, set: {}, loop: {},
  soc: 62, patrona: false, pulses: [], ledUntil: 0, alarmUntil: 0,
  unipi: true, eps: true, mainBus: true, lightsBus: true,
  pv: 0, bat: 0, gridW: 0, house: 0, epsW: 0, ac: 0, pvUsed: 0,
};
for (const [zv] of BLINDS) S.blind[zv] = { pos: 0, dir: 0 };
for (const [id] of SENSORS) { S.temp[id] = 19.6 + (hsh(id) % 30) / 10; S.set[id] = id.includes('.04') || id.includes('.02') ? 23 : 21; }
S.tOut = -2;

const now = () => performance.now();
const roomName = (id) => { const r = ROOMS.find((x) => x.id === id); return r ? `${r.id} ${r.n}` : id; };
const autoOn = (id) => (S.auto[id] || 0) > now();
const relayOn = (id) => (S.relay[id] || autoOn(id)) && S.unipi;
const lightOn = (id) => (LIGHTS[id].classic ? !!S.relay[id] : relayOn(id)) && S.lightsBus;
const fanOn = (id) => { const f = FANS.find((x) => x[0] === id); return S.lightsBus && (lightOn(f[2]) || (S.fanT[id] || 0) > 0); };
const blindMoving = (zv) => S.blind[zv].dir !== 0 && S.unipi;
const loopKey = (man, k) => man + '.' + k;

// ---------------------------------------------------------------- paths
function lightP(id) {
  const L = LIGHTS[id];
  // during a grid outage the light breakers are fed from the EPS section (E4), not from QM
  const feed = S.mainBus ? 'w:bus' : 'w:EFI';
  if (L.classic) return [feed, 'c:' + SWITCH_OF[id], 'c:' + id, 'w:N1'];
  const s = [feed, 'w:SV→' + id];
  if (L.via === 'K1') s.push('w:RO4→K1', 'w:SVK1', 'w:K1→XL');
  else if (L.via) s.push('w:RO→' + L.via, 'w:' + L.via + '→XL', 'w:RH2feed', 'w:FA2', 'w:EPS1', 'w:EFI');
  else s.push('w:RO→XL:' + id);
  s.push('c:' + id, 'w:N12', 'w:N1');
  return s;
}
function blindP(zv, mode) {
  const i = BLINDS.findIndex((b) => b[0] === zv), x = i < 6 ? 'X1' : 'X2';
  const s = ['w:bus', 'w:bus1', 'w:ZAL→' + x, 'w:RUN:' + zv, 'c:' + zv + '-M', 'w:N12', 'w:N1'];
  if (mode !== 'down') s.push('w:FINu:' + zv);
  if (mode !== 'up') s.push('w:FINd:' + zv, 'w:DIR:' + zv, 'w:Z1dir');
  return s;
}
const loopP = (man, k) => ['w:Z3→' + (man === 'RZ1' ? 'X3' : 'X4'), `w:TP:${man}.${k}`, 'c:' + man + '-TP'];
function paths(d) {
  const c = [], p = [];
  switch (d.k) {
    case 'btn': c.push('w:Z2→SV24', d.cable, 'w:DI:' + d.id); p.push(...lightP(d.light)); break;
    case 'bbl': c.push('w:Z2→SV24', d.cable, 'w:DIu:' + d.id, 'w:DId:' + d.id); p.push(...blindP(d.blind, 'all')); break;
    case 'lt': case 'ltc': p.push(...lightP(d.id)); break;
    case 'swc': p.push(...lightP(d.light)); break;
    case 'fan': p.push(...lightP(d.light), d.cable); break;
    case 'bl': p.push(...blindP(d.blind, 'all')); break;
    case 'th': c.push(d.cable, 'w:SVC:' + d.id); for (const [m, k, , s] of LOOPS) if (s === d.id) p.push(...loopP(m, k)); break;
    case 'pir': case 'h': case 'vc': c.push('w:Z2→SV24', d.cable, 'w:DI:' + d.id); break;
    case 'led': p.push('w:Z4', 'w:DO1', d.cable); break;
    case 'tv': c.push(d.cable, 'w:SVC:T-VENKU'); break;
    case 'rz': for (const [m, k] of LOOPS) if (m === d.man) p.push(...loopP(m, k)); break;
    case 'per': p.push('w:RO→XL:PERGOLA', d.cable); break;
  }
  return { c, p };
}

// ---------------------------------------------------------------- actions
const logEl = $('#log');
function log(html) {
  const li = document.createElement('li');
  const t = new Date();
  li.innerHTML = `<time>${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}:${String(t.getSeconds()).padStart(2, '0')}</time> ${html}`;
  logEl.prepend(li);
  while (logEl.children.length > 7) logEl.lastChild.remove();
}
const pulse = (ids, ms = 1300) => S.pulses.push({ ids, until: now() + ms });
const tag = (s) => `<b>${esc(s)}</b>`;
function lightChain(id) {
  const L = LIGHTS[id];
  const via = L.via === 'K1' ? ' → stykač K1' : L.via ? ` → zdroj ${L.via} (24 V)` : '';
  return `RO ${L.ro}${via} → svorka XL → kabel ${tag(id)} → ${esc(L.desc)}`;
}

function pressButton(d) {
  const [m, n] = d.di;
  if (!S.unipi) { log(`${tag(d.id)} stisk, ale RH2 je bez napájení. Unipi nic nesepne.`); return; }
  pulse(paths(d).c);
  S.relay[d.light] = !S.relay[d.light];
  const st = S.relay[d.light] ? 'zapne' : 'vypne';
  let tail = '';
  if (S.relay[d.light] && !S.lightsBus) tail = ' <em>Relé sepnulo, ale světla nejsou na EPS, takže při výpadku nesvítí.</em>';
  log(`${tag(d.id)} (${esc(roomName(d.room))}): +24 V → svorka → ${m === 'P' ? 'Patron' : m} DI ${n} → Mervis ${st} ${tag(d.light)} → ${lightChain(d.light)}.${tail}`);
}
function pressBlind(d, half) {
  const zv = d.blind, b = S.blind[zv], [m, du, dd] = d.di;
  if (!S.unipi) { log(`${tag(d.id)} stisk, ale RH2 je bez napájení.`); return; }
  const n = half === 'u' ? du : dd;
  pulse(['w:Z2→SV24', d.cable, (half === 'u' ? 'w:DIu:' : 'w:DId:') + d.id]);
  const want = half === 'u' ? -1 : 1;
  if (S.wind && want === 1) { log(`${tag(d.id)} ↓: fouká vítr, Mervis žaluzii dolů nepustí (ochrana lamel).`); return; }
  if (b.dir !== 0) { b.dir = 0; log(`${tag(d.id)}: ${m} DI ${n} → Mervis zastaví ${tag(zv)} (relé „chod“ vypne).`); return; }
  if ((want < 0 && b.pos <= 0) || (want > 0 && b.pos >= 100)) { log(`${tag(zv)} už je ${want < 0 ? 'nahoře' : 'dole'}.`); return; }
  b.dir = want;
  const i = BLINDS.findIndex((x) => x[0] === zv), k = (i < 6 ? i : i - 6) + 1;
  log(`${tag(d.id)} ${half === 'u' ? '↑' : '↓'}: ${m} DI ${n} → Mervis: ${want > 0 ? `nejdřív RO ${2 * k} „směr“ (Finder přepne na NO), po 0,3 s` : 'Finder zůstane v NC,'} RO ${2 * k - 1} „chod“ → svorka ${zv}${want > 0 ? '↓' : '↑'} → motor ${tag(zv)}.${S.mainBus ? '' : ' <em>Jistič žaluzií není na EPS, motor při výpadku nepojede.</em>'}`);
}
function clickDevice(d, ev) {
  switch (d.k) {
    case 'btn': pressButton(d); break;
    case 'swc':
      S.relay[d.light] = !S.relay[d.light];
      log(`${tag(d.id)} (${esc(roomName(d.room))}): klasický vypínač ${S.relay[d.light] ? 'sepne' : 'rozepne'} → fáze z jističe ${tag('FA-' + LIGHTS[d.light].fa)} v RH1 kabelem k vypínači → od vypínače kabelem ke světlu ${tag(d.light)} (${esc(LIGHTS[d.light].desc)}). Bez Unipi.`);
      break;
    case 'bbl': pressBlind(d, ev.target.dataset.half || (ev.offsetY < 0 ? 'u' : 'u')); break;
    case 'pir': {
      if (!S.unipi) { log(`${tag(d.id)}: Unipi bez napájení.`); break; }
      pulse(paths(d).c, 900);
      const night = !S.sun;
      if (night) {
        if (d.id === 'PIR-1.02') S.auto['S4.a'] = now() + 15000;
        else S.ledUntil = now() + 15000;
      }
      log(`${tag(d.id)}: pohyb → Patron DI ${d.di[1]} → ${night ? (d.id === 'PIR-1.02' ? 'Mervis rozsvítí ambientní LED S4.a na 15 s (RO 5 → Z5).' : 'Mervis rozsvítí orientační LED-1.05 (DO 1 PWM, zdroj Z4) na 15 s.') : 'je den, Mervis nic nerozsvítí (jen zapíše přítomnost do HA).'}`);
      break;
    }
    case 'h':
      if (!S.unipi) break;
      pulse(paths(d).c, 2500);
      S.alarmUntil = now() + 4000;
      log(`${tag('H-1.10')}: hlásič teploty sepnul → Patron DI 36 → Mervis → HA pošle notifikaci na mobil.`);
      break;
    case 'vc': setWind(!S.wind); break;
    case 'th': select('dev:' + d.id, true); break;
    default: break;
  }
  update(true);
}
function setWind(v) {
  S.wind = v;
  $('#wind').classList.toggle('on', v);
  if (v) {
    let n = 0;
    for (const [zv] of BLINDS) { const b = S.blind[zv]; if (b.pos > 0 && S.unipi) { b.dir = -1; n++; } }
    log(`${tag('VC')}: vítr nad limit (pulzy na xS11 #2 DI 11) → Mervis vytáhne všechny žaluzie nahoru${n ? ` (${n} jede)` : ''} a zamkne „dolů“.`);
  } else log(`${tag('VC')}: vítr ustal, žaluzie jdou zase ovládat.`);
}

// ---------------------------------------------------------------- simulation step
const PVMAX = 5400 * 0.92, BMAX = 5000, CAP = 11600, K = 60; // K = simulated seconds per real second
function step(dt) {
  const t = now();
  // blinds
  for (const [zv] of BLINDS) {
    const b = S.blind[zv];
    if (b.dir === 0) continue;
    if (!S.unipi) { b.dir = 0; continue; }
    if (!S.mainBus) continue; // relays on, motor without power
    b.pos = clamp(b.pos + b.dir * dt * (100 / 7), 0, 100);
    if (b.pos <= 0 || b.pos >= 100) b.dir = 0;
  }
  // fans: run-on timer after the light goes off
  for (const [id, , light] of FANS) {
    if (lightOn(light)) S.fanT[id] = 8;
    else if (S.fanT[id] > 0) S.fanT[id] = Math.max(0, S.fanT[id] - dt);
  }
  // heating: Mervis thermostat per sensor, valves NO (current = closed)
  const kotel = S.heating && S.eps;
  const heatRoom = {};
  for (const [man, k, , sid] of LOOPS) {
    const key = loopKey(man, k), tt = S.temp[sid], sp = S.set[sid];
    let open = S.loop[key]?.open ?? true;
    if (!S.heating) open = true;
    else if (tt < sp - 0.15) open = true;
    else if (tt > sp + 0.15) open = false;
    S.loop[key] = { open, energized: S.unipi && S.heating && !open };
    if (open && kotel) heatRoom[sid] = true;
  }
  for (const [sid] of SENSORS) {
    const target = heatRoom[sid] ? 0.07 : -0.035;
    S.temp[sid] = clamp(S.temp[sid] + target * dt * (S.heating ? 1 : 0.3), 15, 27);
  }
  // loads
  let eps = 35 + 45 + 80 + (kotel && Object.keys(heatRoom).length ? 90 : 0), main = 350;
  for (const id in LIGHTS) if (lightOn(id)) { const w = LIGHTS[id].w || LIGHTS[id].n * 12; if (S.epsLights) eps += w; else main += w; }
  for (const [id] of FANS) if (fanOn(id)) { if (S.epsLights) eps += 20; else main += 20; }
  for (const [zv] of BLINDS) if (blindMoving(zv) && S.mainBus) main += 120;
  for (const k in S.loop) if (S.loop[k].energized) eps += 2;
  if (S.ledUntil > t) eps += 5;
  if (S.patrona) main += 2000;
  // energy balance
  const pv = S.sun ? (PVMAX * S.sunPct) / 100 : 0;
  let bat = 0, grid = 0, pvUsed = pv;
  if (S.grid) {
    S.mainBus = true; S.eps = true;
    const house = eps + main, net = pv - house;
    if (net >= 0) { bat = S.soc < 99.9 ? Math.min(net, BMAX) : 0; grid = -(net - bat); }
    else { bat = S.soc > 10 ? -Math.min(-net, BMAX) : 0; grid = -net + bat; }
    if (!S.patrona && S.soc >= 95 && -grid > 2200) { S.patrona = true; log(`Přebytky ${kW(-grid)} a baterie ${Math.round(S.soc)} % → stykač ${tag('KP')} v RH1 sepne patronu v bojleru.`); }
    else if (S.patrona && (grid > 150 || S.soc < 90)) { S.patrona = false; log(`Přebytky došly → stykač ${tag('KP')} vypne patronu.`); }
    S.house = main;
  } else {
    S.mainBus = false;
    if (S.patrona) S.patrona = false;
    const can = S.soc > 5;
    if (pv + (can ? BMAX : 0) >= eps) {
      if (!S.eps) log('Střídač zase běží v režimu EPS, záložní okruhy mají napětí.');
      S.eps = true;
      const net = pv - eps;
      bat = net >= 0 ? (S.soc < 99.9 ? Math.min(net, BMAX) : 0) : -Math.min(-net, BMAX);
      pvUsed = Math.min(pv, eps + Math.max(bat, 0));
    } else {
      if (S.eps) log('Baterie je vybitá a slunce nesvítí → EPS vypne. Celý dům je bez proudu, Unipi taky.');
      S.eps = false; bat = 0; pvUsed = 0;
    }
    S.house = 0;
  }
  const wasUnipi = S.unipi;
  S.soc = clamp(S.soc + (bat * dt * K) / 3600 / CAP * 100, 0, 100);
  S.unipi = S.mainBus || S.eps;
  S.lightsBus = S.mainBus || (S.eps && S.epsLights);
  if (wasUnipi && !S.unipi) { for (const id in S.relay) if (!LIGHTS[id].classic) S.relay[id] = false; }
  if (!wasUnipi && S.unipi) log('Unipi naběhlo, Mervis začíná od výchozího stavu (relé vypnutá).');
  Object.assign(S, { pv, pvUsed, bat, gridW: grid, epsW: S.eps ? eps : 0, ac: pvUsed - bat - (S.eps ? eps : 0) });
  S.pulses = S.pulses.filter((p) => p.until > t);
}

// ---------------------------------------------------------------- hot overlay
let hotKey = '';
function computeHot() {
  const hot = new Set(), leds = new Set();
  const add = (ids) => { for (const id of ids) if (W[id]) hot.add(id); };
  for (const p of S.pulses) add(p.ids);
  for (const id in LIGHTS) {
    if (lightOn(id)) add(lightP(id));
    if (!LIGHTS[id].classic && relayOn(id)) {
      leds.add('P.tRO' + LIGHTS[id].ro);
      if (LIGHTS[id].via === 'K1') leds.add('K1.tA1');
    }
  }
  for (const [id] of FANS) if (fanOn(id)) add([DEV[id].cable]);
  BLINDS.forEach(([zv], i) => {
    const b = S.blind[zv];
    if (b.dir === 0 || !S.unipi) return;
    const x = i < 6 ? 'X1' : 'X2', k = (i < 6 ? i : i - 6) + 1;
    leds.add(`${x}.tRO${2 * k - 1}`);
    if (b.dir > 0) { leds.add(`${x}.tRO${2 * k}`); leds.add('FIN.tA' + (i + 1)); }
    if (S.mainBus) add(blindP(zv, b.dir > 0 ? 'down' : 'up'));
    else add(b.dir > 0 ? ['w:DIR:' + zv, 'w:Z1dir'] : []);
  });
  for (const [man, k] of LOOPS) if (S.loop[loopKey(man, k)]?.energized) { add(loopP(man, k)); leds.add(`${man === 'RZ1' ? 'X3' : 'X4'}.tRO${k}`); }
  if (S.ledUntil > now() && S.unipi) { add(['w:Z4', 'w:DO1', 'c:LED-1.05']); leds.add('P.tDO1'); }
  if (S.patrona) leds.add('KP.bT');
  for (const p of S.pulses) for (const id of p.ids) { const w = W[id]; if (w && w.b && /\.bDI/.test(w.b)) leds.add(w.b); }
  if (S.wind && S.unipi) leds.add('X2.bDI11');
  return { hot, leds };
}
const hotLayer = LY.hot;
let ledPrev = new Set();
function drawHot() {
  const { hot, leds } = computeHot();
  const key = [...hot].sort().join('|');
  if (key !== hotKey) {
    hotKey = key;
    hotLayer.replaceChildren();
    const pins = new Set();
    for (const id of hot) {
      const w = W[id];
      const kind = w.kind;
      const d = w.el.getAttribute('d');
      E('path', { d, class: 'hw k' + kind }, hotLayer);
      if (w.field && kind === 'L') E('path', { d, class: 'hw kN', transform: 'translate(3.5 3.5)' }, hotLayer);
      if (w.a && PIN[w.a]) pins.add(w.a);
      if (w.b && PIN[w.b]) pins.add(w.b);
    }
    for (const p of pins) E('circle', { cx: PIN[p].x, cy: PIN[p].y, r: 4.5, class: 'hp' }, hotLayer);
  }
  for (const p of ledPrev) if (!leds.has(p)) LED[p]?.classList.remove('on');
  for (const p of leds) LED[p]?.classList.add('on');
  ledPrev = leds;
}

// ---------------------------------------------------------------- visual state
function setFlow(id, w, dir = 1, label = true) {
  const f = FLOW[id];
  const on = Math.abs(w) > 15;
  f.el.classList.toggle('on', on);
  f.el.classList.toggle('rev', dir < 0);
  setStyle(f.el, 'animationDuration', on ? clamp(2.2 - Math.round(Math.abs(w) / 500) / 5, 0.4, 2.2) + 's' : '');
  setStyle(f.el, 'strokeWidth', on ? String(clamp(2 + Math.round(Math.abs(w) / 900), 2, 8)) : '');
  if (f.lab && label) setText(f.lab, on ? kW(w) : '');
}
function updateVisuals() {
  const t = now();
  for (const d of devs) {
    switch (d.k) {
      case 'lt': case 'ltc': d.el.classList.toggle('on', lightOn(d.id)); d.el.classList.toggle('dead', !!S.relay[d.id] && !lightOn(d.id)); break;
      case 'led': d.el.classList.toggle('on', S.ledUntil > t && S.unipi); break;
      case 'fan': d.el.classList.toggle('on', fanOn(d.id)); break;
      case 'bl': {
        const b = S.blind[d.blind];
        setAttr(d.shade, 'height', String(Math.round((28 * b.pos) / 100)));
        setText(d.arrow, b.dir < 0 ? '▲' : b.dir > 0 ? '▼' : '');
        d.el.classList.toggle('on', b.dir !== 0 && S.mainBus && S.unipi);
        break;
      }
      case 'swc': d.el.classList.toggle('on', !!S.relay[d.light]); break;
      case 'bbl': case 'btn': case 'pir': case 'h': case 'vc': {
        const p = S.pulses.some((x) => x.ids.includes(d.cable));
        d.el.classList.toggle('pressed', p);
        if (d.k === 'vc') d.el.classList.toggle('on', S.wind);
        if (d.k === 'h') d.el.classList.toggle('alarm', S.alarmUntil > t);
        break;
      }
      case 'th': setText(d.ttext, S.temp[d.id].toFixed(1) + '°'); d.el.classList.toggle('heat', LOOPS.some(([m, k, , s]) => s === d.id && S.loop[loopKey(m, k)]?.open && S.heating && S.eps)); break;
      case 'tv': setText(d.ttext, S.tOut.toFixed(0) + ' °C'); break;
      case 'rz':
        LOOPS.filter(([m]) => m === d.man).forEach(([m, k], i) => {
          const st = S.loop[loopKey(m, k)];
          d.valves[i].classList.toggle('closed', !!st?.energized);
          d.valves[i].classList.toggle('open', !!st?.open && S.heating);
        });
        break;
    }
  }
  for (const r of ROOMS) r.glow.classList.toggle('on', devs.some((d) => d.room === r.id && (d.k === 'lt' || d.k === 'ltc') && lightOn(d.id)));
  for (const id of ['P', 'X1', 'X2', 'X3', 'X4', 'G1', 'G2']) COMP[id].el.classList.toggle('off', !S.unipi);
  svg.classList.toggle('night', !S.sun);
  // FVE
  setFlow('pv1', S.pvUsed); setFlow('pv2', S.pvUsed, 1, false);
  setFlow('bat', S.bat, S.bat >= 0 ? 1 : -1);
  setFlow('ac', S.ac, S.ac >= 0 ? 1 : -1);
  setFlow('eps', S.epsW);
  setFlow('grid', S.gridW, S.gridW >= 0 ? 1 : -1);
  setFlow('house', S.house, 1, false);
  setFlow('epsl', S.epsW, 1, false);
  setFlow('patr', S.patrona ? 2000 : 0);
  setFlow('rs485', S.grid ? 300 : 0, 1, false);
  setFlow('lan', S.eps ? 300 : 0, 1, false);
  FLOW.boj.classList.toggle('on', S.patrona);
  const sh = Math.round((250 * S.soc) / 100);
  setAttr(FLOW.soc, 'height', String(sh));
  setAttr(FLOW.soc, 'y', String(1470 + 250 - sh));
  setText(FLOW.socT, Math.round(S.soc) + ' %');
  const mode = !S.grid ? (S.eps ? 'EPS – záloha' : 'VYPNUTO') : S.bat > 50 ? 'nabíjí baterii' : S.bat < -50 ? 'vybíjí baterii' : S.gridW < -50 ? 'přetoky do sítě' : 'pohotovost';
  setText(FLOW.invMode, mode);
  setText(FLOW.invPV, 'FVE ' + kW(S.pvUsed));
  setText(FLOW.invBat, 'baterie ' + (S.bat > 15 ? '+' : S.bat < -15 ? '−' : '') + kW(S.bat) + ' · ' + Math.round(S.soc) + ' %');
  setText(FLOW.invGrid, !S.grid ? 'síť: výpadek' : 'síť ' + (S.gridW > 15 ? 'odběr ' : S.gridW < -15 ? 'dodávka ' : '') + kW(S.gridW));
  setText(FLOW.gridT, !S.grid ? 'VÝPADEK' : S.gridW > 15 ? 'odběr ' + kW(S.gridW) : S.gridW < -15 ? 'přetok ' + kW(S.gridW) : '0,0 kW');
  setText(FLOW.houseT, S.mainBus ? kW(S.house) : 'bez napětí');
  setText(FLOW.epsT, S.eps ? kW(S.epsW) : 'bez napětí');
  // energy strip
  setText($('#e-pv'), kW(S.pvUsed));
  setText($('#e-house'), kW(S.house + S.epsW));
  setText($('#e-bat'), (S.bat > 15 ? '+' : S.bat < -15 ? '−' : '') + kW(S.bat) + ' · ' + Math.round(S.soc) + ' %');
  setText($('#e-grid'), !S.grid ? 'výpadek' : (S.gridW > 15 ? 'odběr ' : S.gridW < -15 ? 'přetok ' : '') + kW(S.gridW));
  setText($('#e-state'), !S.unipi ? 'Unipi vypnuté' : !S.mainBus ? 'běží na EPS' : 'vše v provozu');
  $('#energy').classList.toggle('alert', !S.unipi || !S.mainBus);
}
function update(force) {
  if (force) step(0);
  drawHot();
  updateVisuals();
  if (selected) renderInfo(selected);
}

// ---------------------------------------------------------------- info panel + selection
let selected = null;
const info = $('#info');
const row = (k, v) => (v ? `<dt>${esc(k)}</dt><dd>${v}</dd>` : '');
const warn = (s) => `<p class="warn">${esc(s)}</p>`;
function devInfo(d) {
  const t = d.target;
  const term = t ? `${t.cab} · ${t.pin.split('.')[0] === 'SV24' ? 'svorky +24 V / DI' : t.pin.split('.')[0] === 'SVC' ? 'svorky čidel' : t.pin.split('.')[0] === 'SVTP' ? 'svorky termopohonů' : t.pin.split('.')[0] === 'XL' ? 'předávací svorky L (řada 5)' : 'jistič FA-' + t.pin.split('.')[0] + ' (řada 1)'}` : '';
  let h = `<h3>${esc(d.id)} <span class="tag">${esc(KNAME[d.k])}</span></h3><dl>`;
  h += row('Místnost', esc(roomName(d.room)));
  h += row('Kabel', esc(d.ct) + (d.old ? ` · staré č. ${esc(d.old)}` : ''));
  h += row('Končí v', esc(term));
  const L = d.L || LIGHTS[d.light];
  switch (d.k) {
    case 'btn':
      h += row('Umístění', esc(d.place));
      h += row('Vstup', `${d.di[0] === 'P' ? 'Patron' : d.di[0]} DI ${d.di[1]} (hnědá žíla), +24 V ze Z2 (černá)`);
      h += row('Ovládá', `${esc(d.light)} · ${esc(L.desc)} → RO ${L.ro}${L.via ? ' → ' + L.via : ''}`);
      h += row('Stav', relayOn(d.light) ? 'světlo zapnuté' : 'vypnuto');
      break;
    case 'bbl':
      h += row('Vstupy', `${d.di[0]} DI ${d.di[1]} ↑ (hnědá), DI ${d.di[2]} ↓ (šedá)`);
      h += row('Ovládá', esc(d.blind) + ' · klikni na horní / dolní půlku');
      if (d.note) h += row('Pozn.', esc(d.note));
      break;
    case 'lt':
      h += row('Svítidla', esc(L.desc));
      h += row('Relé', `Patron RO ${L.ro}${L.via === 'K1' ? ' → stykač K1' : L.via ? ` → zdroj ${L.via} 24 V` : ''}`);
      h += row('Jistič', `FA-${L.fa} v RH1 (orientačně)`);
      h += row('Stav', lightOn(d.id) ? 'svítí' : S.relay[d.id] ? 'relé sepnuté, ale bez napětí' : 'nesvítí');
      break;
    case 'swc':
      h += row('Umístění', esc(d.place));
      h += row('Ovládá', `${esc(d.light)} · ${esc(L.desc)}`);
      h += row('Zapojení', `jistič FA-${L.fa} v RH1 → kabel → vypínač → kabel → světlo ${esc(d.light)}${FANS.some((f) => f[2] === d.light) ? ' (+ ventilátor s časovačem)' : ''}`);
      h += row('Stav', lightOn(d.light) ? 'světlo svítí' : 'vypnuto');
      break;
    case 'ltc':
      h += row('Svítidla', esc(L.desc));
      h += row('Napájení', `od vypínače ${esc(SWITCH_OF[d.id])} (z RH1 vede kabel jen k vypínači)`);
      h += row('Jistič', `FA-${L.fa} v RH1 (orientačně)`);
      h += row('Pozn.', esc(NOTE_CLASSIC));
      break;
    case 'bl': {
      const b = S.blind[d.blind];
      h += row('Relé', `${d.ro[0]} RO ${d.ro[1]} chod, RO ${d.ro[2]} směr → Finder ${d.fin}`);
      h += row('Žíly', 'černá ↑ (NC), hnědá ↓ (NO), modrá N, ZŽ PE');
      h += row('Poloha', `${Math.round(b.pos)} % zatažení${b.dir ? (b.dir > 0 ? ', jede dolů' : ', jede nahoru') : ''}`);
      h += row('Kabel z tabulky', esc(NOTE_BLIND));
      if (d.note) h += row('Pozn.', esc(d.note));
      break;
    }
    case 'fan':
      h += row('Zapojení', `natvrdo s časovačem, paralelně se světlem ${esc(d.light)} (doběh v simulaci 8 s)`);
      h += row('Stav', fanOn(d.id) ? 'běží' : 'stojí');
      break;
    case 'th': {
      h += row('Port', `${d.g[0] === 'G1' ? 'xG18 #1' : 'xG18 #2'} port ${d.g[1]} (1-Wire)`);
      h += row('Teplota', S.temp[d.id].toFixed(1) + ' °C');
      h += row('Nastaveno', `<span class="setp"><button data-set="-0.5">−</button> <b>${S.set[d.id].toFixed(1)} °C</b> <button data-set="0.5">+</button></span>`);
      const lp = LOOPS.filter((l) => l[3] === d.id).map(([m, k]) => `${m} okr. ${k}: ${S.loop[loopKey(m, k)]?.open ? 'otevřeno (topí)' : 'zavřeno'}`);
      h += row('Smyčky', lp.join('<br>') || '–');
      break;
    }
    case 'rz':
      h += row('Relé', `${d.man === 'RZ1' ? 'xS11 #3' : 'xS11 #4'} RO 1–${d.man === 'RZ1' ? 10 : 7}, 24 V ze Z3`);
      h += row('Termopohony', 'NO: bez proudu otevřené. Při výpadku Unipi topí všechny smyčky naplno.');
      break;
    default:
      if (d.desc) h += row('Funkce', esc(d.desc));
      if (d.di) h += row('Vstup', `${d.di[0] === 'P' ? 'Patron' : 'xS11 #2'} DI ${d.di[1]}`);
  }
  h += '</dl>';
  if (d.k === 'lt' || d.k === 'ltc' || d.k === 'fan' || d.k === 'swc') h += warn('Přiřazení světelných jističů FA-SV1…9 je orientační, ověřit v D.2.5.8.');
  if (d.k === 'th' || d.k === 'rz') h += warn('Přiřazení smyček rozdělovače k místnostem je orientační (podle výkresů ÚT se ještě upřesní).');
  return h;
}
function renderInfo(id) {
  const [type, ...rest] = id.split(':');
  const key = rest.join(':');
  let h = '';
  if (type === 'dev' && DEV[key]) h = devInfo(DEV[key]);
  else if (type === 'comp' && COMP[key]) {
    const c = COMP[key];
    h = `<h3>${esc(c.title)} <span class="tag">${esc(c.cab || 'FVE / 1.06')}</span></h3>${c.sub ? `<p class="sub">${esc(c.sub)}</p>` : ''}<p>${esc(c.desc)}</p>`;
    if (key === 'INV' || key === 'PV' || key === 'BAT') h += warn('Typy podle staré nabídky FVE, čeká se na novou.');
  } else if (type === 'pin' && PIN[key]) {
    const p = PIN[key], c = COMP[p.comp];
    const ws = Object.entries(W).filter(([, w]) => w.a === key || w.b === key).map(([wid]) => wid.replace(/^c:/, 'kabel ').replace(/^w:/, ''));
    h = `<h3>${esc(c?.title || p.comp)} · ${esc(p.name)}</h3><p>${ws.length ? 'Připojeno: ' + ws.map(esc).join(', ') : 'Nic nepřipojeno (rezerva).'}</p>`;
  } else if (type === 'room') {
    const list = (roomDevs[key] || []).map((d) => esc(d.id)).join(', ');
    h = `<h3>${esc(roomName(key))}</h3><p>${list || 'bez prvků v simulaci'}</p>`;
  } else if (type === 'wire' && W[key]) {
    h = key.startsWith('c:') ? devInfo(DEV[key.slice(2)]) : `<h3>Vodič v rozvaděči</h3><p>${esc(key.slice(2))}</p>`;
  }
  info.innerHTML = h || '<p class="muted">Najeď nebo klikni na prvek.</p>';
}
function selIds(id) {
  const [type, ...rest] = id.split(':');
  const key = rest.join(':');
  if (type === 'dev' && DEV[key]) { const p = paths(DEV[key]); return [...p.c, ...p.p, DEV[key].cable].filter(Boolean); }
  if (type === 'wire') return key.startsWith('c:') && DEV[key.slice(2)] ? selIds('dev:' + key.slice(2)) : [key];
  if (type === 'pin') return Object.keys(W).filter((w) => W[w].a === key || W[w].b === key);
  if (type === 'comp') return Object.keys(W).filter((w) => (W[w].a || '').split('.')[0] === key || (W[w].b || '').split('.')[0] === key);
  return [];
}
function drawSel(id) {
  LY.sel.replaceChildren();
  if (!id) return;
  for (const wid of selIds(id)) if (W[wid]) E('path', { d: W[wid].el.getAttribute('d'), class: 'swl k' + W[wid].kind }, LY.sel);
}
function select(id, sticky) {
  if (sticky) selected = id;
  drawSel(id);
  renderInfo(id);
}
info.addEventListener('click', (e) => {
  const b = e.target.closest('[data-set]');
  if (!b || !selected) return;
  const id = selected.split(':')[1];
  S.set[id] = clamp(S.set[id] + parseFloat(b.dataset.set), 16, 26);
  log(`${tag(id)}: nastavená teplota ${S.set[id].toFixed(1)} °C (z HA, Mervis termostat).`);
  update(true);
});

// ---------------------------------------------------------------- view: pan / zoom
let vb = { x: 0, y: 0, w: 6000, h: 2200 };
const setVB = () => { const v = `${vb.x} ${vb.y} ${vb.w} ${vb.h}`; svg.setAttribute('viewBox', v); ov.setAttribute('viewBox', v); };
// While panning/zooming only a CSS transform is applied (cheap, composited); the viewBox is
// re-rendered once when the gesture ends.
let pend = null, commitT = 0;
const applyPend = () => { const t = pend ? `matrix(${pend.a},0,0,${pend.a},${pend.tx},${pend.ty})` : ''; svg.style.transform = t; ov.style.transform = t; };
function commit() {
  clearTimeout(commitT);
  if (!pend) return;
  const W0 = svg.clientWidth, H0 = svg.clientHeight, { a, tx, ty } = pend;
  vb = { x: vb.x - (tx / a / W0) * vb.w, y: vb.y - (ty / a / H0) * vb.h, w: vb.w / a, h: vb.h / a };
  pend = null; applyPend(); setVB();
}
function zoomScreen(cx, cy, f) {
  pend ||= { a: 1, tx: 0, ty: 0 };
  const na = clamp(pend.a * f, vb.w / 14000, vb.w / 200);
  f = na / pend.a;
  pend = { a: na, tx: f * (pend.tx - cx) + cx, ty: f * (pend.ty - cy) + cy };
  applyPend();
}
function fit(r, raw) {
  pend = null; applyPend(); clearTimeout(commitT);
  const W0 = svg.clientWidth, H0 = Math.max(1, svg.clientHeight);
  // keep the content right of the floating panel on wide screens (and above the energy strip)
  const pr = $('#panel').getBoundingClientRect();
  const left = !raw && W0 > 900 && !$('#panel').classList.contains('collapsed') ? pr.right + 12 : 0;
  const bottom = raw ? 0 : 56;
  const aw = Math.max(100, W0 - left), ah = Math.max(100, H0 - bottom);
  const k = Math.max(r.w / aw, r.h / ah);
  vb = { x: r.x - left * k - (aw * k - r.w) / 2, y: r.y - (ah * k - r.h) / 2, w: W0 * k, h: H0 * k };
  setVB();
}
const VIEWS = {
  all: { x: 0, y: 60, w: 5700, h: 2040 },
  rooms: { x: 20, y: 100, w: 1560, h: 1760 },
  rh2: { x: 1540, y: 600, w: 1480, h: 1300 },
  rh1: { x: 3090, y: 600, w: 1720, h: 1300 },
  fve: { x: 3150, y: 60, w: 2700, h: 2040 },
};
svg.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.ctrlKey || Math.abs(e.deltaY) > Math.abs(e.deltaX) * 0.6 || e.deltaMode) zoomScreen(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)));
  else { pend ||= { a: 1, tx: 0, ty: 0 }; pend.tx -= e.deltaX; applyPend(); }
  clearTimeout(commitT);
  commitT = setTimeout(commit, 160);
}, { passive: false });
const ptrs = new Map();
let drag = null, moved = false;
svg.addEventListener('pointerdown', (e) => {
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  commit();
  if (ptrs.size === 1) { drag = { x: e.clientX, y: e.clientY }; moved = false; }
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; drag = { pinch: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; }
});
svg.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) { hover(e); return; }
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 2 && drag?.pinch) {
    const [a, b] = [...ptrs.values()];
    const s = clamp(Math.hypot(a.x - b.x, a.y - b.y) / drag.pinch, vb.w / 14000, vb.w / 200);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    pend = { a: s, tx: mx - s * drag.mx, ty: my - s * drag.my };
    applyPend(); moved = true;
    return;
  }
  if (!drag || drag.pinch) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!moved && Math.hypot(dx, dy) < 5) return;
  if (!moved) svg.setPointerCapture(e.pointerId);
  moved = true;
  pend = { a: 1, tx: dx, ty: dy };
  applyPend();
  svg.classList.add('panning');
});
const endPtr = (e) => {
  ptrs.delete(e.pointerId);
  if (ptrs.size === 0) { drag = null; svg.classList.remove('panning'); commit(); }
  else if (ptrs.size === 1) { commit(); const [p] = [...ptrs.values()]; drag = { x: p.x, y: p.y }; }
};
svg.addEventListener('pointerup', endPtr);
svg.addEventListener('pointercancel', endPtr);
svg.addEventListener('click', (e) => {
  if (moved) { moved = false; return; }
  const t = e.target.closest('[data-id]');
  if (!t) { selected = null; drawSel(null); renderInfo(''); return; }
  const id = t.dataset.id;
  if (id === 'ui:sun') { setSun(!S.sun); return; }
  if (id.startsWith('dev:') && PASSIVE.has(DEV[id.slice(4)].k)) return;
  select(id, true);
  if (id.startsWith('dev:')) clickDevice(DEV[id.slice(4)], e);
});
const tip = $('#tip');
let hoverId = null;
function hover(e) {
  if (ptrs.size) return;
  const t = e.target.closest?.('[data-id]');
  const id = t ? t.dataset.id : null;
  if (id !== hoverId) {
    hoverId = id;
    if (id && !id.startsWith('ui:') && !id.startsWith('room:') && !id.startsWith('cab:') && !(id.startsWith('dev:') && PASSIVE.has(DEV[id.slice(4)].k))) drawSel(id);
    else drawSel(selected);
  }
  if (id && !id.startsWith('cab:')) {
    const [type, ...rest] = id.split(':');
    const key = rest.join(':');
    let s = '';
    if (type === 'dev') s = `<b>${esc(key)}</b> · ${esc(KNAME[DEV[key].k])} · ${esc(roomName(DEV[key].room))}`;
    else if (type === 'comp') s = `<b>${esc(COMP[key]?.title)}</b>${COMP[key]?.sub ? ' · ' + esc(COMP[key].sub) : ''}`;
    else if (type === 'pin') s = `<b>${esc(COMP[PIN[key].comp]?.title)}</b> · ${esc(PIN[key].name)}`;
    else if (type === 'wire') s = key.startsWith('c:') ? `kabel <b>${esc(key.slice(2))}</b> · ${esc(DEV[key.slice(2)]?.ct)}` : `vodič ${esc(key.slice(2))}`;
    else if (type === 'flow') s = esc({ pv1: 'DC z panelů', pv2: 'DC do střídače', bat: 'baterie', ac: 'GRID výstup střídače → FA FVE', eps: 'EPS výstup → EPS chránič', grid: 'přívod ze sítě → QM', house: 'ostatní okruhy', epsl: 'záložní okruhy', patr: 'patrona v bojleru', rs485: 'RS485 měřič ↔ střídač', lan: 'LAN střídač → rack' }[key] || key);
    else if (type === 'room') s = `<b>${esc(roomName(key))}</b>`;
    else if (type === 'ui') s = 'Slunce: zapnout / vypnout';
    tip.innerHTML = s;
    tip.hidden = !s;
    tip.style.left = Math.min(e.clientX + 14, innerWidth - 300) + 'px';
    tip.style.top = e.clientY + 16 + 'px';
  } else tip.hidden = true;
}
svg.addEventListener('pointerleave', () => { tip.hidden = true; hoverId = null; drawSel(selected); });

// ---------------------------------------------------------------- panel controls
function setSun(v) {
  S.sun = v;
  $('#sun').classList.toggle('on', v);
  $('#sun').textContent = v ? 'Slunce svítí' : 'Noc / zataženo';
  log(v ? `Slunce svítí (${S.sunPct} %): panely → DC rozvaděč → střídač.` : 'Slunce zapadlo: FVE nedává nic, dům jede z baterie, pak ze sítě. PIR v noci rozsvěcí orientační světla.');
  update(true);
}
$('#sun').addEventListener('click', () => setSun(!S.sun));
$('#sunpct').addEventListener('input', (e) => { S.sunPct = +e.target.value; $('#sunpctv').textContent = S.sunPct + ' %'; });
$('#grid').addEventListener('click', () => {
  S.grid = !S.grid;
  $('#grid').classList.toggle('on', !S.grid);
  $('#grid').textContent = S.grid ? 'Síť v pořádku' : 'Výpadek sítě';
  log(S.grid ? 'Síť je zpátky: QM má napětí, všechny okruhy jedou, střídač se přifázuje.' : `Výpadek sítě: střídač se odpojí od sítě a napájí jen EPS sekci RH1 (RH2 + Unipi, rack, kotel, lednice${S.epsLights ? ', světla' : ''}). Zásuvky a žaluzie jsou bez proudu.`);
  update(true);
});
$('#wind').addEventListener('click', () => { setWind(!S.wind); update(true); });
$('#epsl').addEventListener('change', (e) => { S.epsLights = e.target.checked; log(S.epsLights ? 'Světla jsou na EPS (jistič E4).' : 'Světla nejsou na EPS: při výpadku sítě nesvítí, i když Unipi relé sepne.'); update(true); });
$('#heat').addEventListener('change', (e) => { S.heating = e.target.checked; log(S.heating ? 'Topná sezóna: Mervis reguluje smyčky podle čidel.' : 'Mimo sezónu: kotel netopí, termopohony bez proudu (otevřené).'); update(true); });
$('#alloff').addEventListener('click', () => {
  for (const id in S.relay) S.relay[id] = false;
  for (const [zv] of BLINDS) S.blind[zv].dir = 0;
  log('Centrální vypnutí: Mervis vypne všechna světla a zastaví žaluzie (tlačítko u vchodu / HA).');
  update(true);
});
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { history.replaceState(null, '', '#' + b.dataset.view); fit(VIEWS[b.dataset.view]); }));
const q = $('#q');
const dl = $('#ids');
dl.innerHTML = [...devs.map((d) => d.id), ...Object.keys(COMP)].map((s) => `<option value="${esc(s)}">`).join('');
q.addEventListener('change', () => {
  const v = q.value.trim().toLowerCase();
  if (!v) return;
  const d = devs.find((x) => x.id.toLowerCase() === v) || devs.find((x) => x.id.toLowerCase().includes(v));
  if (d) { select('dev:' + d.id, true); fit({ x: d.cx - 300, y: d.cy - 220, w: 600, h: 440 }); return; }
  const c = Object.keys(COMP).find((k) => k.toLowerCase() === v || (COMP[k].title || '').toLowerCase().includes(v));
  if (c) { select('comp:' + c, true); const bb = COMP[c].el?.getBBox?.(); if (bb) fit({ x: bb.x - 200, y: bb.y - 200, w: bb.width + 400, h: bb.height + 400 }); }
});
$('#collapse').addEventListener('click', () => $('#panel').classList.toggle('collapsed'));
addEventListener('resize', () => { commit(); fit({ x: vb.x, y: vb.y, w: vb.w, h: vb.h }, true); });
$('#anim').addEventListener('change', (e) => ov.classList.toggle('still', !e.target.checked));
document.addEventListener('visibilitychange', () => ov.classList.toggle('paused', document.hidden));
addEventListener('hashchange', () => { const v = location.hash.slice(1); if (VIEWS[v]) fit(VIEWS[v]); });

// ---------------------------------------------------------------- start
if (innerWidth < 700) $('#panel').classList.add('collapsed');
fit(VIEWS[location.hash.slice(1)] || VIEWS.all);
$('#sunpctv').textContent = S.sunPct + ' %';
log('Klikni na tlačítko nebo vypínač v místnosti, případně na termostat. Uvidíš, které relé sepne a kudy teče proud.');
let last = now(), acc = 0;
function frame() {
  const t = now();
  const dt = Math.min(0.25, (t - last) / 1000);
  last = t;
  acc += dt;
  if (acc >= 0.2) { step(acc); acc = 0; update(false); }
  requestAnimationFrame(frame);
}
update(true);
requestAnimationFrame(frame);
document.getElementById('loading')?.remove();
