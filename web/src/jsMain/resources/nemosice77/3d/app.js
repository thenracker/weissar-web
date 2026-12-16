import * as THREE from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH, acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import { LIGHTS, BUTTONS, FANS } from '../elektro/data.js?v=202612164';

THREE.Mesh.prototype.raycast = acceleratedRaycast;
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;

const M = window.__MODEL;
const CFG = window.__CFG;
const C = M.consts;
for (const r of M.rooms) if (r.id === '2.02') { r.x = 5.27; r.z = 2.7; }   // the plan label sits outside the house (lamp + label floated above the eave)
const $ = (s) => document.querySelector(s);
const state = {
  mode: 'orbit', roof: true, furniture: true, lens: 15, labels: false, shadows: true,
  blinds: false, gate: false, portal: false, cut2: false, season: 'auto', photo: false, day: 172, hour: 14.5,
  fire: true, L1s: true, L1w: true, L1a: true, L2s: true, L2w: true, L2a: true, Lext: true,   // stove + light circuits (lights shine after dusk)
};

// ---------------------------------------------------------------- renderer
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
const DPR_FULL = Math.min(window.devicePixelRatio, 1.5), DPR_MOVE = Math.min(window.devicePixelRatio, 1.0);
renderer.setPixelRatio(DPR_FULL);
renderer.shadowMap.autoUpdate = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const labelRenderer = new CSS2DRenderer({ element: $('#labels') });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 1500);
scene.add(camera);

// ---------------------------------------------------------------- procedural textures
function canvasTex(w, h, draw, opts = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  return t;
}
let seed = 1234;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
function speckle(g, w, h, base, n, amp, size = 1) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = (rnd() - 0.5) * amp; g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    const s = size * (0.5 + rnd()); g.fillRect(rnd() * w, rnd() * h, s, s);
  }
}
function blotches(g, w, h, n, rmin, rmax, colors, alpha) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = rmin + rnd() * (rmax - rmin);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const c = colors[Math.floor(rnd() * colors.length)];
    gr.addColorStop(0, `rgba(${c},${alpha})`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    for (const dx of [-w, w]) { g.save(); g.translate(dx, 0); g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore(); }
  }
}
const TEX = {};
TEX.facade = canvasTex(512, 512, (g, w, h) => {
  speckle(g, w, h, '#dcdcd8', 9000, 0.10, 1.2);
  for (let y = 0; y < h; y += 4) { g.fillStyle = `rgba(0,0,0,${0.025 + rnd() * 0.03})`; g.fillRect(0, y, w, 1); }
});
TEX.plaster = canvasTex(256, 256, (g, w, h) => speckle(g, w, h, '#f1f0ec', 3000, 0.05, 1.5));
TEX.concrete = canvasTex(1024, 1024, (g, w, h) => {
  g.fillStyle = '#9c9a96'; g.fillRect(0, 0, w, h);
  // polished screed: soft low-contrast clouding plus fine aggregate, no blotchy spots
  blotches(g, w, h, 90, 120, 340, ['92,90,87', '176,174,170', '128,125,120'], 0.06);
  blotches(g, w, h, 260, 20, 70, ['110,108,104', '168,166,162'], 0.035);
  speckle(g, w, h, 'rgba(0,0,0,0)', 60000, 0.07, 1.0);
});
// wool rug: dense loop pile with a slightly darker bound border (mapped 0..1 over the rug)
TEX.rug = canvasTex(1024, 1024, (g, w, h) => {
  g.fillStyle = '#bdb4a7'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 5) { g.fillStyle = `rgba(70,60,50,${0.035 + rnd() * 0.03})`; g.fillRect(0, y + rnd() * 1.5, w, 1.6); }
  speckle(g, w, h, 'rgba(0,0,0,0)', 160000, 0.16, 1.4);
  blotches(g, w, h, 60, 40, 160, ['150,140,128', '210,204,196'], 0.06);
  const b = 34; g.strokeStyle = 'rgba(80,70,60,0.28)'; g.lineWidth = b; g.strokeRect(b / 2, b / 2, w - b, h - b);
  g.strokeStyle = 'rgba(255,250,240,0.18)'; g.lineWidth = 3; g.strokeRect(b + 8, b + 8, w - 2 * b - 16, h - 2 * b - 16);
});
TEX.micro = canvasTex(1024, 1024, (g, w, h) => {
  g.fillStyle = '#857a71'; g.fillRect(0, 0, w, h);
  blotches(g, w, h, 220, 30, 200, ['60,52,46', '170,160,150', '110,98,90'], 0.22);
  speckle(g, w, h, 'rgba(0,0,0,0)', 9000, 0.08, 1.2);
});
TEX.oak = canvasTex(1024, 2048, (g, w, h) => {
  g.fillStyle = '#b48a5e'; g.fillRect(0, 0, w, h);
  const n = 5, pw = w / n;     // 5 planks of 190 mm across a 0.95 m tile, 2 m long
  for (let i = 0; i < n; i++) {
    const off = rnd() * h;
    for (const yy of [off - h, off]) {
      const c = [176 + rnd() * 14, 134 + rnd() * 10, 90 + rnd() * 8].map(Math.round);
      g.fillStyle = `rgb(${c})`; g.fillRect(i * pw + 1, yy, pw - 2, h - 2);
      for (let l = 0; l < 70; l++) { const x = i * pw + rnd() * pw; g.strokeStyle = `rgba(95,60,30,${0.04 + rnd() * 0.07})`; g.lineWidth = 0.6 + rnd() * 1.6; g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + (rnd() - 0.5) * 8, yy + h * 0.3, x + (rnd() - 0.5) * 8, yy + h * 0.6, x + (rnd() - 0.5) * 6, yy + h); g.stroke(); }
      g.fillStyle = 'rgba(60,38,18,0.45)'; g.fillRect(i * pw, yy + h - 2, pw, 2);
    }
    g.fillStyle = 'rgba(60,38,18,0.45)'; g.fillRect(i * pw, 0, 1.5, h);
  }
});
TEX.oakOld = canvasTex(8, 8, (g, w, h) => {
  const pw = w / 5;
  for (let i = 0; i < 5; i++) {
    let off = rnd() * h;
    for (let seg = 0; seg < 2; seg++) {
      const base = [185 + rnd() * 25, 140 + rnd() * 20, 95 + rnd() * 15];
      const y0 = (off + seg * h * 0.5) % h;
      for (let k = 0; k < 2; k++) {
        const yy = y0 - k * h;
        g.fillStyle = `rgb(${base.map(Math.round).join(',')})`; g.fillRect(i * pw, yy, pw, h * 0.5);
        for (let l = 0; l < 40; l++) { g.fillStyle = `rgba(80,45,20,${0.05 + rnd() * 0.08})`; g.fillRect(i * pw + rnd() * pw, yy, 1 + rnd() * 2, h * 0.5); }
        g.fillStyle = 'rgba(40,25,10,0.5)'; g.fillRect(i * pw, yy, pw, 2);
      }
    }
    g.fillStyle = 'rgba(40,25,10,0.55)'; g.fillRect(i * pw, 0, 2, h);
  }
});
TEX.walnut = canvasTex(512, 1024, (g, w, h) => {
  g.fillStyle = '#7a5236'; g.fillRect(0, 0, w, h);
  for (let l = 0; l < 260; l++) {
    const x = rnd() * w, a = 0.04 + rnd() * 0.12;
    g.strokeStyle = rnd() > 0.5 ? `rgba(40,22,10,${a})` : `rgba(170,120,80,${a})`; g.lineWidth = 1 + rnd() * 3;
    g.beginPath(); g.moveTo(x, 0);
    for (let y = 0; y <= h; y += 32) g.lineTo(x + Math.sin(y * 0.01 + l) * 6, y);
    g.stroke();
  }
});
TEX.roof = canvasTex(256, 64, (g, w, h) => {
  g.fillStyle = '#3c3f43'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#2a2c2f'; g.fillRect(0, 0, 6, h);
  g.fillStyle = '#55595e'; g.fillRect(6, 0, 3, h);
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.03})`; g.fillRect(rnd() * w, rnd() * h, 2, 1); }
});
TEX.grass = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#5d7d3a'; g.fillRect(0, 0, w, h);
  blotches(g, w, h, 90, 20, 90, ['80,110,45', '110,130,55', '70,90,40'], 0.35);
  for (let i = 0; i < 26000; i++) { const v = rnd(); g.fillStyle = v > 0.5 ? `rgba(150,180,80,${0.25 * rnd()})` : `rgba(30,50,15,${0.3 * rnd()})`; g.fillRect(rnd() * w, rnd() * h, 1, 2 + rnd() * 3); }
});
TEX.gravel = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#8f8a7f'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { const c = 120 + rnd() * 100; g.fillStyle = `rgb(${c},${c - 6},${c - 16})`; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2.5, rnd() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(80,120,40,${0.5 * rnd()})`; g.fillRect(rnd() * w, rnd() * h, 1, 3 + rnd() * 4); }
});
TEX.pavers = canvasTex(512, 512, (g, w, h) => {
  g.drawImage(TEX.gravel.image, 0, 0);
  for (let i = 0; i < 9; i++) {
    const x = (i % 3) * w / 3 + w / 6 + (rnd() - 0.5) * 30, y = Math.floor(i / 3) * h / 3 + h / 6 + (rnd() - 0.5) * 30;
    const c = 150 + rnd() * 40; g.fillStyle = `rgb(${c},${c - 4},${c - 10})`;
    g.beginPath(); g.ellipse(x, y, 55 + rnd() * 15, 40 + rnd() * 12, rnd() * 3, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 3; g.stroke();
  }
});
TEX.asphalt = canvasTex(512, 512, (g, w, h) => speckle(g, w, h, '#4a4a4c', 30000, 0.25, 1.2));
TEX.deck = canvasTex(512, 512, (g, w, h) => {
  const n = 8; const pw = w / n;
  for (let i = 0; i < n; i++) {
    const c = [125 + rnd() * 25, 92 + rnd() * 15, 58 + rnd() * 10].map(Math.round);
    g.fillStyle = `rgb(${c})`; g.fillRect(i * pw, 0, pw - 4, h);
    for (let l = 0; l < 30; l++) { g.fillStyle = `rgba(50,30,15,${0.06 + rnd() * 0.08})`; g.fillRect(i * pw + rnd() * (pw - 4), 0, 1 + rnd() * 2, h); }
    g.fillStyle = '#2b1f14'; g.fillRect(i * pw + pw - 4, 0, 4, h);
  }
});
TEX.sedum = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#6f7d3c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 6000; i++) { const p = rnd(); g.fillStyle = p < 0.33 ? '#a0763a' : p < 0.66 ? '#8ea24c' : '#5e6b2c'; g.beginPath(); g.arc(rnd() * w, rnd() * h, 1 + rnd() * 2.2, 0, 7); g.fill(); }
});
TEX.blind = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#4b4f54'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 8) { g.fillStyle = '#2c2f33'; g.fillRect(0, y, w, 2); g.fillStyle = '#6b7076'; g.fillRect(0, y + 2, w, 1); } });
TEX.mesh = canvasTex(128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#c9ccce'; g.lineWidth = 3; for (let i = 0; i <= w; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); } for (let i = 0; i <= h; i += 64) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } });
TEX.railmesh = canvasTex(128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#2d2f31'; g.lineWidth = 2; for (let i = -h; i <= w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); } });
TEX.water = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#3b5560'; g.fillRect(0, 0, w, h); blotches(g, w, h, 60, 10, 50, ['90,120,130', '30,45,50'], 0.4); });
TEX.tiles = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#8a4a34'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y, w, 3); for (let x = (y / 16 % 2) * 12; x < w; x += 24) { g.fillStyle = `rgba(0,0,0,${0.1 + rnd() * 0.15})`; g.fillRect(x, y, 2, 16); } } });
TEX.bark = canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#5b4a3c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.3})`; g.fillRect(rnd() * w, rnd() * h, 2, 6 + rnd() * 20); } });
TEX.lath = canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#a7774a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(70,40,15,${rnd() * 0.15})`; g.fillRect(rnd() * w, 0, 1 + rnd() * 2, h); } });

// ---------------------------------------------------------------- materials
const MAT = {};
function std(name, o) { const { uvScale, ...rest } = o; MAT[name] = new THREE.MeshStandardMaterial(Object.assign({ side: THREE.DoubleSide }, rest)); MAT[name].userData.uvScale = uvScale || 1; return MAT[name]; }
std('facade', { color: 0xffffff, map: TEX.facade, roughness: 0.92, uvScale: 1.2 });
std('sokl', { color: 0xb2b5ae, roughness: 0.9 });
std('plaster', { color: 0xffffff, map: TEX.plaster, roughness: 0.95, uvScale: 1.5 });
std('wallcap', { color: 0xe9e6e1, roughness: 0.95 });
std('sdk', { color: 0xf6f5f2, roughness: 0.95 });
std('concrete_polished', { color: 0xf4efe8, map: TEX.concrete, roughness: 0.42, metalness: 0.0, envMapIntensity: 0.35, uvScale: 3 });
std('concrete_pu', { color: 0xe0ddd8, map: TEX.concrete, roughness: 0.45, uvScale: 3 });
std('concrete_side', { color: 0x8a8884, roughness: 0.9 });
std('microcement', { color: 0xffffff, map: TEX.micro, roughness: 0.55, uvScale: 2.2 });
std('mat_doormat', { color: 0x3a3936, roughness: 1.0 });
std('wood_floor', { color: 0xffffff, map: TEX.oak, roughness: 0.5, uvScale: 1.9 });
std('ceramic_in', { color: 0xe8ecee, roughness: 0.1 });
std('greenroof', { color: 0xffffff, map: TEX.sedum, roughness: 1.0, uvScale: 0.8 });
std('flashing', { color: 0x34373b, roughness: 0.45, metalness: 0.6 });
std('roof', { color: 0xffffff, map: TEX.roof, roughness: 0.42, metalness: 0.55, uvScale: 0.5 });
std('frame', { color: 0x383e42, roughness: 0.4, metalness: 0.5 });
std('steel_black', { color: 0x1f2022, roughness: 0.5, metalness: 0.7 });
std('chimney_black', { color: 0x161718, roughness: 0.75, metalness: 0.15 });
std('steel_grey', { color: 0x3d4146, roughness: 0.45, metalness: 0.6 });
std('alu_dark', { color: 0x44484d, roughness: 0.35, metalness: 0.7 });
std('wood_dark', { color: 0x46433f, map: TEX.lath, roughness: 0.8, uvScale: 1 });
std('deck', { color: 0xffffff, map: TEX.deck, roughness: 0.75, uvScale: 1.1 });
std('lath', { color: 0xffffff, map: TEX.lath, roughness: 0.8 });
std('oak_tread', { color: 0xc49a66, map: TEX.oak, roughness: 0.5 });
std('walnut', { color: 0xffffff, map: TEX.walnut, roughness: 0.5, uvScale: 1 });
std('anthracite_matte', { color: 0x4a4947, roughness: 0.7 });
std('kitchen_grey', { color: 0x5d5955, roughness: 0.62 });
std('stool_shell', { color: 0x2d2e30, roughness: 0.55 });
std('counter', { color: 0x5b5a58, roughness: 0.35 });
std('backsplash', { color: 0xffffff, map: TEX.concrete, roughness: 0.6, uvScale: 1.5 });
std('ceramic', { color: 0xf7f7f5, roughness: 0.15 });
std('chrome_black', { color: 0x111111, roughness: 0.3, metalness: 0.9 });
std('grass', { color: 0xffffff, map: TEX.grass, roughness: 1.0, uvScale: 4 });
std('gravel', { color: 0xffffff, map: TEX.gravel, roughness: 1.0, uvScale: 2 });
TEX.grasspav = canvasTex(512, 512, (g, w, h) => {   // zatravňovací dlaždice: concrete lattice, grass in the cells (tile = 0.4 m, 4 × 4 per texture)
  g.drawImage(TEX.grass.image, 0, 0); const c = w / 4;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = 128 + rnd() * 22; g.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
    g.fillRect(i * c, j * c, c, 14); g.fillRect(i * c, j * c, 14, c); g.fillRect(i * c + c / 2 - 6, j * c, 12, c); g.fillRect(i * c, j * c + c / 2 - 6, c, 12); }
  speckle(g, w, h, 'rgba(0,0,0,0)', 9000, 0.10, 1.2);
});
std('grasspav', { color: 0xffffff, map: TEX.grasspav, roughness: 1.0, uvScale: 1.6 });
std('pavers', { color: 0xffffff, map: TEX.pavers, roughness: 0.95, uvScale: 1.6 });
std('asphalt', { color: 0xffffff, map: TEX.asphalt, roughness: 0.95, uvScale: 3 });
std('concrete_ext', { color: 0xb9b7b2, map: TEX.concrete, roughness: 0.85, uvScale: 3 });
std('water', { color: 0x8fb3bf, map: TEX.water, roughness: 0.08, metalness: 0.2, uvScale: 6 });
std('neigh_wall', { color: 0xe7e1d6, roughness: 0.95 });
std('neigh_roof', { color: 0xffffff, map: TEX.tiles, roughness: 0.8, uvScale: 2 });
std('bark', { color: 0xffffff, map: TEX.bark, roughness: 1 });
std('leaves', { color: 0x4f7a32, roughness: 0.9 });
std('brick', { color: 0x9b5a40, roughness: 0.9 });
std('fabric', { color: 0xd8d2c6, roughness: 1.0 });
std('fabric_dark', { color: 0x3a3c40, roughness: 1.0 });
std('sofa', { color: 0x9a948b, roughness: 1.0 });
std('sofa_cushion', { color: 0xa9a399, roughness: 1.0 });
std('stove', { color: 0x2a2b2d, roughness: 0.7, metalness: 0.25 });
std('birch', { color: 0xd9cfbd, roughness: 0.9 });
std('bark0', { color: 0x4a3626, roughness: 0.95 }); std('bark1', { color: 0x5e4733, roughness: 0.95 }); std('bark2', { color: 0x6b5a4a, roughness: 0.95 });
std('endgrain', { color: 0x9c7a55, roughness: 0.9 });
std('logend', { color: 0xb08a5a, roughness: 0.95 });
std('charlog', { color: 0x2b1a10, roughness: 1.0, emissive: 0x5a1a04, emissiveIntensity: 0.6 });
std('tv', { color: 0x0c0d0f, roughness: 0.25, metalness: 0.2 });
std('rug', { color: 0xffffff, map: TEX.rug, roughness: 1.0 }); MAT.rug.userData.ownUV = true;
std('pv', { color: 0x15202c, roughness: 0.15, metalness: 0.4 });
std('blind', { color: 0xffffff, map: TEX.blind, roughness: 0.5, metalness: 0.4, uvScale: 1 });
MAT.wiremesh = new THREE.MeshStandardMaterial({ map: TEX.mesh, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.8 });
MAT.wiremesh.userData.uvScale = 0.5;
MAT.railmesh = new THREE.MeshStandardMaterial({ map: TEX.railmesh, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 });
MAT.railmesh.userData.uvScale = 0.25;
MAT.glass = new THREE.MeshPhysicalMaterial({ color: 0xdfe8ec, roughness: 0.03, metalness: 0, transmission: 0, ior: 1.5, thickness: 0.02, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, specularIntensity: 1 });
MAT.glass.userData.isGlass = true;
MAT.glassFrost = MAT.glass;
// path tracer: window glass is left out entirely. Light through a transmissive pane can only arrive by a lucky bounce
// (no direct sky/sun sampling through it), which keeps interiors noisy forever; a clear pane is nearly invisible anyway.
let glassHidden = [];
function glassForPT(on) {
  if (on) { glassHidden = []; scene.traverse(o => { if (o.isMesh && o.visible && o.material === MAT.glass) { o.visible = false; glassHidden.push(o); } }); }
  else { for (const o of glassHidden) o.visible = true; glassHidden = []; }
}
MAT.lampOn = new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 });
// light circuits: ceiling / wall / accent (night lights) per floor + outdoor; each has its own glowing fixture material
const LCATS = ['L1s', 'L1w', 'L1a', 'L2s', 'L2w', 'L2a', 'Lext'];
for (const c of LCATS) MAT['lamp_' + c] = MAT.lampOn.clone();
MAT.lamp_L1a.emissive.set(0xffb060); MAT.lamp_L2a.emissive.set(0xffb060);

// world-space UVs (box projection) for non-indexed geometry
function worldUV(geo, scale = 1) {
  const p = geo.attributes.position; const n = p.count; const uv = new Float32Array(n * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    nn.subVectors(b, a).cross(c.clone().sub(a)); const ax = Math.abs(nn.x), ay = Math.abs(nn.y), az = Math.abs(nn.z);
    for (let k = 0; k < 3; k++) {
      const v = [a, b, c][k]; let u, w;
      if (ay >= ax && ay >= az) { u = v.x; w = v.z; } else if (ax >= az) { u = v.z; w = v.y; } else { u = v.x; w = v.y; }
      uv[(i + k) * 2] = u / scale; uv[(i + k) * 2 + 1] = w / scale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
function finalizeGeo(geo, mat) {
  if (geo.index) geo = geo.toNonIndexed();
  geo.computeVertexNormals();
  if (mat && mat.map && !mat.userData.ownUV) worldUV(geo, mat.userData.uvScale || 1);
  return geo;
}

// ---------------------------------------------------------------- groups
const G = {};
for (const k of ['n1', 'n2', 'slab', 'roof', 'roofin', 'win', 'site', 'neigh', 'furn', 'blinds', 'lights', 'outdoor', 'labels', 'trees', 'gate', 'portal', 'doors1', 'doors2', 'curt']) { G[k] = new THREE.Group(); G[k].name = k; scene.add(G[k]); }
const colliders = [];   // meshes used for walking collision
function addMesh(geo, matName, group, opts = {}) {
  const mat = typeof matName === 'string' ? MAT[matName] : matName;
  geo = finalizeGeo(geo, mat);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = opts.cast !== false; m.receiveShadow = true;
  if (opts.name) m.name = opts.name;
  (G[group] || group).add(m);
  if (opts.collide !== false) colliders.push(m);
  return m;
}
function boxGeo(sx, sy, sz, cx, cy, cz, ry = 0) {
  const g = new THREE.BoxGeometry(sx, sy, sz); if (ry) g.rotateY(ry); g.translate(cx, cy, cz); return g;
}
function addBox(mat, group, sx, sy, sz, cx, cy, cz, ry = 0, opts) { return addMesh(boxGeo(sx, sy, sz, cx, cy, cz, ry), mat, group, opts); }

// ---------------------------------------------------------------- animated parts (doors, portal, gate, blinds, curtains)
// t: 0 = closed/up, 1 = open/down; apply(eased t) moves the objects; meshes = what you can aim at (Space / click)
const ANIM = [];
const ease = (t) => t * t * (3 - 2 * t);
function anim(o) { o.t = o.t ?? 0; o.target = o.t; o.speed = o.speed || 0.9; o.meshes = o.meshes || []; ANIM.push(o); o.apply(ease(o.t)); for (const m of o.meshes) m.userData.anim = o; return o; }
function setAnim(o, v) { if (!o) return; const tg = v ? 1 : 0; if (o.target !== tg) { o.target = tg; if (typeof needsRender !== 'undefined') needsRender = true; } }
function animTick(dt) {
  let any = false, ended = false;
  for (const o of ANIM) {
    if (o.t === o.target) continue;
    o.t = o.target > o.t ? Math.min(o.target, o.t + dt * o.speed) : Math.max(o.target, o.t - dt * o.speed);
    o.apply(ease(o.t)); any = true; if (o.t === o.target && !o.noCollide) ended = true;
  }
  if (any) { needsRender = true; renderer.shadowMap.needsUpdate = true; ptDirty = true; ptReset = true; }
  if (ended) buildCollider();
  return any;
}
// box between two points in XZ (a thin beam/plank along a->b)
function beam(mat, group, a, b, w, y0, y1, opts) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  const g = new THREE.BoxGeometry(L, y1 - y0, w); g.rotateY(-Math.atan2(dz, dx)); g.translate((a[0] + b[0]) / 2, (y0 + y1) / 2, (a[1] + b[1]) / 2);
  return addMesh(g, mat, group, opts);
}

// ---------------------------------------------------------------- house shell from generator
for (const [key, arr] of Object.entries(M.mesh)) {
  const [grp, mat] = key.split('|');
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  addMesh(geo, MAT[mat] ? mat : 'plaster', grp, { name: key });
}
for (const e of M.extra) {
  if (e.t === 'box' && e.p[1] > C.RIDGE - 0.1 && e.s[2] < 0.5) continue;   // replaced by sloped ridge cap
  const g = e.t === 'box' ? new THREE.BoxGeometry(...e.s) : new THREE.CylinderGeometry(e.rad, e.rad, e.h, 24);
  if (e.r) g.rotateY(e.r); g.translate(...e.p);
  const grp = (e.p[1] > 3.5 || e.n === 'Komín' || e.p[2] < -0.1 || e.p[2] > 9.4) ? 'roof' : 'n1';
  if (e.n === 'Komín') {   // matte black flue; below the 2.NP floor it belongs to the 1.NP (stays when roof / upper floor is hidden)
    const yb = 1.11, yt = e.p[1] + e.h / 2, ys = C.FL2 - 0.01;   // flue starts on the stove top plate
    const lo = new THREE.CylinderGeometry(e.rad, e.rad, ys - yb, 24).translate(e.p[0], (yb + ys) / 2, e.p[2]);
    const hi = new THREE.CylinderGeometry(e.rad, e.rad, yt - ys, 24).translate(e.p[0], (ys + yt) / 2, e.p[2]);
    addMesh(lo, 'chimney_black', 'n1'); addMesh(hi, 'chimney_black', 'n2'); continue;
  }
  if (e.n === 'Krbová kamna') continue;   // modelled in detail with the living-room furniture
  addMesh(g, e.m, grp);
}

// ---------------------------------------------------------------- windows
const windowMeshes = [];
let GATE = null;
let PORTAL = null;
const blindPanels = [];
function quadGeo(p0, p1, p2, p3) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p0, ...p1, ...p2, ...p0, ...p2, ...p3], 3)); return g;
}
function addWindow(o) {
  const [nx, nz] = o.n; const inX = -nx, inZ = -nz;
  const along = Math.abs(nx) > 0 ? [0, 1] : [1, 0];
  const plane = o.face + (Math.abs(nx) > 0 ? inX : inZ) * 0.22;   // frame plane inside insulation layer
  const P = (s, y, d = 0) => {   // s along wall from center, y absolute, d offset toward inside
    const base = Math.abs(nx) > 0 ? [plane + inX * d, o.c + s] : [o.c + s, plane + inZ * d];
    return [base[0], y, base[1]];
  };
  const w = o.w, y0 = o.sill, y1 = o.sill + o.h, fw = o.kind === 'slide' ? 0.06 : 0.075, dep = 0.08;
  const grp = y0 >= C.FL2 - 0.01 ? 'n2' : 'n1';
  const frame = [];
  const seg = (sa, sb, ya, yb) => {  // frame member box between along sa..sb, height ya..yb
    const ca = P((sa + sb) / 2, (ya + yb) / 2, dep / 2);
    const sx = Math.abs(nx) > 0 ? dep : (sb - sa), sz = Math.abs(nx) > 0 ? (sb - sa) : dep;
    frame.push(boxGeo(sx, yb - ya, sz, ca[0], ca[1], ca[2]));
  };
  if (o.kind === 'cat') { seg(-w / 2, w / 2, y0, y1); addMesh(mergeGeometries(frame), 'frame', grp); return; }
  seg(-w / 2, w / 2, y0, y0 + fw); seg(-w / 2, w / 2, y1 - fw, y1); seg(-w / 2, -w / 2 + fw, y0, y1); seg(w / 2 - fw, w / 2, y0, y1);
  if (o.kind === 'stulp') seg(-0.045, 0.045, y0, y1);
  if (o.kind === 'slide') { seg(-w / 2 + w / 3 - 0.03, -w / 2 + w / 3 + 0.03, y0, y1); seg(w / 2 - w / 3 - 0.03, w / 2 - w / 3 + 0.03, y0, y1); }
  if (o.kind === 'door') {
    // Millennium Plus door: opaque anthracite leaf (opened inward like in plan), narrow glass strip
    addMesh(mergeGeometries(frame), 'frame', grp);
    const d = M.doors.find(dd => dd.ext === o.id);
    if (d) {
      // the leaf sits in the frame (the plan arc is drawn at the wall face, 0.2–0.3 m off): hinge on the same end as in the plan,
      // leaf plane in the middle of the frame depth, opening inward
      const [ax, az] = along, sH = Math.sign((d.h[0] - P(0, 0)[0]) * ax + (d.h[1] - P(0, 0)[2]) * az) || -1;
      const h = P(sH * (w / 2 - fw), 0, dep / 2), c = P(-sH * (w / 2 - fw), 0, dep / 2), L = w - 2 * fw;
      addDoorLeaf({ h: [h[0], h[2]], c: [c[0], c[2]], o: [h[0] + inX * L, h[2] + inZ * L], y: y0, hh: y1 - y0 }, 'frame', y1 - y0 - fw - 0.01, 0.07, o.id === 'O17');
    }
    return;
  }
  addMesh(mergeGeometries(frame), 'frame', grp);
  if (o.kind === 'slide') {
    // HS portal: outer fields fixed, middle field is a lift-and-slide leaf (button "Otevřít portál") sliding behind the north (living-room) field
    const a = -w / 2 + w / 3, b = w / 2 - w / 3;
    for (const [sa, sb] of [[-w / 2 + fw, a - 0.03], [b + 0.03, w / 2 - fw]]) windowMeshes.push(addMesh(quadGeo(P(sa, y0 + fw, dep / 2), P(sb, y0 + fw, dep / 2), P(sb, y1 - fw, dep / 2), P(sa, y1 - fw, dep / 2)), 'glass', 'win', { cast: false }));
    const lf = []; const lseg = (sa, sb, ya, yb) => { const ca = P((sa + sb) / 2, (ya + yb) / 2, dep / 2 + 0.07); lf.push(boxGeo(0.06, yb - ya, sb - sa, ca[0], ca[1], ca[2])); };
    const la = a + 0.03, lb = b - 0.03, lw = 0.07;
    lseg(la, lb, y0 + fw, y0 + fw + lw); lseg(la, lb, y1 - fw - lw, y1 - fw); lseg(la, la + lw, y0 + fw, y1 - fw); lseg(lb - lw, lb, y0 + fw, y1 - fw);
    // full-height pull bar on the room side of the south (trailing) edge, ~50 mm into the room (Petr)
    { const hb = P(lb - lw / 2, (y0 + y1) / 2, dep / 2 + 0.07 + 0.03 + 0.035), hs = P(lb - lw / 2, 0, dep / 2 + 0.07 + 0.03 + 0.012);
      lf.push(boxGeo(0.03, y1 - y0 - 2 * fw - 0.12, 0.035, hb[0], hb[1], hb[2]));
      for (const yy of [y0 + fw + 0.10, y1 - fw - 0.10]) lf.push(boxGeo(0.024, 0.03, 0.024, hs[0], yy, hs[2])); }
    const leaf = new THREE.Group(); leaf.name = 'portalLeaf'; G.portal.add(leaf);
    addMesh(mergeGeometries(lf), 'frame', leaf, { collide: false });
    const lg = addMesh(quadGeo(P(la + lw, y0 + fw + lw, dep / 2 + 0.07), P(lb - lw, y0 + fw + lw, dep / 2 + 0.07), P(lb - lw, y1 - fw - lw, dep / 2 + 0.07), P(la + lw, y1 - fw - lw, dep / 2 + 0.07)), 'glass', leaf, { cast: false, collide: false });
    windowMeshes.push(lg);
    PORTAL = { leaf, slide: lb - la, z0: o.c + la, z1: o.c + lb, x0: o.face - 0.75, x1: o.face + 0.25 };
    const lm = []; leaf.traverse(m => { if (m.isMesh) lm.push(m); });
    PORTAL.anim = anim({ kind: 'portal', key: 'portal', meshes: lm, speed: 0.4, apply: (t) => leaf.position.set(0, 0, -(PORTAL.slide - 0.08) * t) });   // slides north behind the living-room field (Petr)
    return;
  }
  if (o.kind === 'os' && y0 < 0.05) {
    // balcony door (e.g. O04 in the kitchen): glazed turn leaf hinged on the -s side, opens inward like the other doors
    const [ax, az] = along, L = w - 2 * fw - 0.01, Hh = y1 - y0 - 2 * fw - 0.01, lw = 0.08, ld = 0.07;
    const piv = new THREE.Group(); const hp = P(-w / 2 + fw + 0.005, y0 + fw + 0.005, dep / 2); piv.position.set(...hp); G.doors1.add(piv);
    const base = Math.atan2(-az, ax), sg = (Math.abs(az - inX) < 1e-6 && Math.abs(-ax - inZ) < 1e-6) ? 1 : -1;
    const lf = [boxGeo(L, lw, ld, L / 2, lw / 2, 0), boxGeo(L, lw, ld, L / 2, Hh - lw / 2, 0), boxGeo(lw, Hh - 2 * lw, ld, lw / 2, Hh / 2, 0), boxGeo(lw, Hh - 2 * lw, ld, L - lw / 2, Hh / 2, 0)];
    const meshes = [addMesh(mergeGeometries(lf), 'frame', piv)];
    const gl = addMesh(quadGeo([lw, lw, 0], [L - lw, lw, 0], [L - lw, Hh - lw, 0], [lw, Hh - lw, 0]), 'glass', piv, { cast: false }); windowMeshes.push(gl); meshes.push(gl);
    meshes.push(addBox('chrome_black', piv, 0.02, 0.16, 0.03, L - lw / 2, 1.05 - y0 - fw, sg * (ld / 2 + 0.02), 0, { collide: false }));
    anim({ kind: 'door', meshes, speed: 0.9, apply: (t) => { piv.rotation.y = base + sg * 1.48 * t; } });
  } else {
    const glass = quadGeo(P(-w / 2 + fw, y0 + fw, dep / 2), P(w / 2 - fw, y0 + fw, dep / 2), P(w / 2 - fw, y1 - fw, dep / 2), P(-w / 2 + fw, y1 - fw, dep / 2));
    const gm = addMesh(glass, 'glass', 'win', { cast: false }); windowMeshes.push(gm);
  }
  // exterior sill flashing + interior board + šambrána (100 mm surround)
  if (y0 > 0.05 || o.id === 'O12') {
    const so = P(0, y0 - 0.009, -0.16);   // top 6 mm above the wall / surround tops (was coplanar → flicker)
    addBox('flashing', grp, Math.abs(nx) > 0 ? 0.30 : w + 0.06, 0.03, Math.abs(nx) > 0 ? w + 0.06 : 0.30, so[0], so[1], so[2]);
    const si = P(0, y0 - 0.0045, 0.25);
    if (o.id !== 'O12') addBox('wallcap', grp, Math.abs(nx) > 0 ? 0.36 : w + 0.04, 0.025, Math.abs(nx) > 0 ? w + 0.04 : 0.36, si[0], si[1], si[2]);
  }
  const f = o.face, out = 0.03, bw = 0.10;
  const sam = [];
  const samSeg = (sa, sb, ya, yb) => {
    const cc = Math.abs(nx) > 0 ? [f + nx * out / 2, (ya + yb) / 2, o.c + (sa + sb) / 2] : [o.c + (sa + sb) / 2, (ya + yb) / 2, f + nz * out / 2];
    sam.push(boxGeo(Math.abs(nx) > 0 ? out : sb - sa, yb - ya, Math.abs(nx) > 0 ? sb - sa : out, ...cc));
  };
  if (y0 > 0.05) samSeg(-w / 2 - bw, w / 2 + bw, y0 - bw, y0);
  samSeg(-w / 2 - bw, w / 2 + bw, y1, y1 + bw); samSeg(-w / 2 - bw, -w / 2, Math.max(0.3, y0 - (y0 > 0.05 ? bw : 0)), y1); samSeg(w / 2, w / 2 + bw, Math.max(0.3, y0 - (y0 > 0.05 ? bw : 0)), y1);
  addMesh(mergeGeometries(sam), 'wallcap', grp);
  // exterior venetian blind (closed state panel)
  if (o.blind) {
    const bp = quadGeo(P(-w / 2, y0, -0.10), P(w / 2, y0, -0.10), P(w / 2, y1, -0.10), P(-w / 2, y1, -0.10));
    const bm = addMesh(bp, 'blind', 'blinds', { collide: false }); blindPanels.push(bm);
  }
}
for (const o of M.windows) addWindow(o);
// interior glazing O18
{ const o = M.o18; const x = 13.55; addMesh(quadGeo([x, o.sill, o.c - o.w / 2], [x, o.sill, o.c + o.w / 2], [x, o.sill + o.h, o.c + o.w / 2], [x, o.sill + o.h, o.c - o.w / 2]), 'glass', 'win', { cast: false });
  addBox('frame', 'n2', 0.06, o.h, 0.04, x, o.sill + o.h / 2, o.c - o.w / 2 + 0.02); addBox('frame', 'n2', 0.06, o.h, 0.04, x, o.sill + o.h / 2, o.c + o.w / 2 - 0.02); addBox('frame', 'n2', 0.06, 0.04, o.w, x, o.sill + o.h - 0.02, o.c); }

// roof windows (VELUX GPU MK10) in roof plane
const roofOut = z => C.RIDGE - C.TAN * Math.abs(z - C.ZR);
const roofIn = z => roofOut(z) - C.ROOF_T;
const ceil2 = z => Math.min(C.CEIL2, roofIn(z));
for (const r of M.roofwin) {
  const za = r.za, zb = r.zb, x0 = r.x0, x1 = r.x1, off = -0.06;
  const p = (x, z) => [x, roofOut(z) + off, z];
  const g = quadGeo(p(x0 + 0.06, za + 0.05), p(x1 - 0.06, za + 0.05), p(x1 - 0.06, zb - 0.05), p(x0 + 0.06, zb - 0.05));
  windowMeshes.push(addMesh(g, 'glass', 'win', { cast: false }));
  const fr = [];
  for (const [xa, xb, zA, zB] of [[x0, x0 + 0.06, za, zb], [x1 - 0.06, x1, za, zb], [x0, x1, za, za + 0.05], [x0, x1, zb - 0.05, zb]]) {
    const cz = (zA + zB) / 2; const gg = new THREE.BoxGeometry(xb - xa, 0.09, (zB - zA) / Math.cos(Math.atan(C.TAN)));
    gg.rotateX((cz < C.ZR ? -1 : 1) * Math.atan(C.TAN)); gg.translate((xa + xb) / 2, roofOut(cz) - 0.02, cz); fr.push(gg);
  }
  addMesh(mergeGeometries(fr), 'frame', 'roof');
  if (M.velux_blind.includes(r.id)) {
    const bp = quadGeo(p(x0, za), p(x1, za), p(x1, zb), p(x0, zb)); bp.translate(0, 0.07, 0);
    blindPanels.push(addMesh(bp, 'blind', 'blinds', { collide: false }));
  }
  if (r.id === 'O14') {   // interior blackout blind
    const bp = quadGeo(p(x0 + 0.06, za + 0.05), p(x1 - 0.06, za + 0.05), p(x1 - 0.06, zb - 0.05), p(x0 + 0.06, zb - 0.05)); bp.translate(0, -0.08, 0);
    blindPanels.push(addMesh(bp, 'fabric_dark', 'blinds', { collide: false }));
  }
}
// ridge cap (hřebenáč, větrací prvek): inverted V of two strips 200 mm each, 30 mm above the cladding
{ const gs = []; const L = C.ROOF_X[1] - C.ROOF_X[0] + 0.02, w = 0.21, a = Math.atan(C.TAN);
  for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(L, 0.012, w); g.rotateX(s * a); g.translate((C.ROOF_X[0] + C.ROOF_X[1]) / 2, C.RIDGE + 0.03 - Math.sin(a) * w / 2 * 1.0 + 0.0, C.ZR + s * Math.cos(a) * w / 2); gs.push(g); }
  addMesh(mergeGeometries(gs), 'flashing', 'roof'); }
// standing seams (falcovaná krytina): 35 mm high seams every 530 mm running eave → ridge, interrupted by roof windows and the chimney
{ const gs = [], a = Math.atan(C.TAN), cs = Math.cos(a), sp = 0.53, sw = 0.022, sh = 0.035, [cx, cz] = M.consts.chimney;
  const seg = (x, za, zb) => { if (zb - za < 0.05) return; const zc = (za + zb) / 2, g = new THREE.BoxGeometry(sw, sh, (zb - za) / cs);
    g.rotateX((zc < C.ZR ? -1 : 1) * a); g.translate(x, roofOut(zc) + sh / 2 / cs, zc); gs.push(g); };
  for (let x = C.ROOF_X[0] + sp / 2; x < C.ROOF_X[1] - 0.1; x += sp) {
    for (const [z0, z1] of [[C.EAVE_Z[0] + 0.02, C.ZR - 0.10], [C.ZR + 0.10, C.EAVE_Z[1] - 0.02]]) {
      const cuts = [];
      for (const r of M.roofwin) if (x > r.x0 - 0.03 && x < r.x1 + 0.03) cuts.push([r.za - 0.03, r.zb + 0.03]);
      if (Math.abs(x - cx) < 0.32) cuts.push([cz - 0.32, cz + 0.32]);
      let z = z0; for (const [ca, cb] of cuts.filter(c => c[1] > z0 && c[0] < z1).sort((p, q) => p[0] - q[0])) { seg(x, z, Math.min(ca, z1)); z = Math.max(z, cb); }
      seg(x, z, z1);
    }
  }
  addMesh(mergeGeometries(gs), 'roof', 'roof', { collide: false }); }
// PV panels
{ const gs = []; for (const [xa, xb, za, zb] of M.pv) { const cz = (za + zb) / 2; const gg = new THREE.BoxGeometry(xb - xa, 0.035, (zb - za) / Math.cos(Math.atan(C.TAN))); gg.rotateX(Math.atan(C.TAN)); gg.translate((xa + xb) / 2, roofOut(cz) + 0.10, cz); gs.push(gg); } addMesh(mergeGeometries(gs), 'pv', 'roof'); }

// ---------------------------------------------------------------- doors (leaves open as drawn in plan)
function addDoorLeaf(d, mat = 'walnut', hh = null, thick = 0.04, catFlap = false) {
  // leaf on a hinge pivot; closed by default, Space (walk) or click (orbit) swings it open as drawn in the plan
  // the leaf overlaps the opening by 1.5 cm on the sides and the top (rebated leaf over the frame), so no light shows round it
  const H = hh || (d.hh + 0.01);
  const a = d.h, dist = Math.hypot(d.c[0] - a[0], d.c[1] - a[1]), L = dist + 0.03;
  const angC = Math.atan2(d.c[1] - a[1], d.c[0] - a[0]), angO = Math.atan2(d.o[1] - a[1], d.o[0] - a[0]);
  let dA = angO - angC; while (dA > Math.PI) dA -= 2 * Math.PI; while (dA < -Math.PI) dA += 2 * Math.PI;
  const piv = new THREE.Group(); piv.position.set(a[0], d.y, a[1]); G[d.y > 1 ? 'doors2' : 'doors1'].add(piv);
  const g = new THREE.BoxGeometry(L, H, thick); g.translate(dist / 2, H / 2 + 0.005, 0);
  const meshes = [addMesh(g, mat, piv)];
  for (const s of [-1, 1]) {   // lever handles on both sides + roses
    meshes.push(addBox('chrome_black', piv, 0.14, 0.018, 0.018, dist - 0.14, 1.05, s * (thick / 2 + 0.045), 0, { collide: false }));
    meshes.push(addBox('chrome_black', piv, 0.012, 0.018, 0.05, dist - 0.08, 1.05, s * (thick / 2 + 0.02), 0, { collide: false }));
  }
  if (catFlap) {   // kočičí dvířka (dříve štěrbina O03) v dolní části křídla
    meshes.push(addBox('steel_black', piv, 0.26, 0.24, thick + 0.02, dist / 2, 0.20, 0, 0, { collide: false }));
    meshes.push(addBox('anthracite_matte', piv, 0.20, 0.18, thick + 0.03, dist / 2, 0.20, 0, 0, { collide: false, cast: false }));
  }
  return anim({ kind: 'door', meshes, speed: 0.9, apply: (t) => { piv.rotation.y = -(angC + dA * t); } });
}
// Petr: room doors open toward you into the corridor (spíž, technická, prádelna, pokoje, WC/sklad 2.NP …). The plan arcs mostly swing
// into the rooms; mirror those across the wall. Kept as drawn: 1.11 / 1.12 (already into the corridor) and šatna 2.08 (from the bedroom).
// Petr later: on the 2.NP every door opens into its room (kids' rooms, WC, 2.07, bathroom 2.04, bedroom 2.09, šatna).
const swingKeep = (d) => d.y > 1 || Math.abs(d.h[0] - 8.02) < 0.05;
for (const d of M.doors) if (!d.ext) addDoorLeaf(swingKeep(d) ? d : { ...d, o: [2 * d.h[0] - d.o[0], 2 * d.h[1] - d.o[1]] });

// ---------------------------------------------------------------- stairs (steel stringers, oak treads, no risers)
{
  const S = M.stair, R = S.rise, T = S.tread, gs = [], st = [];
  // right flight: steps 1..9 going north (z decreasing), left flight 10..19 going south
  for (let i = 0; i < S.right.n; i++) {
    const zf = S.right.z_start - i * T; const y = (i + 1) * R;
    if (i < S.right.n - 1) gs.push(boxGeo(S.right.x1 - S.right.x0, 0.05, T + 0.03, (S.right.x0 + S.right.x1) / 2, y - 0.025, zf - T / 2));
  }
  const L = S.landing; gs.push(boxGeo(L.x1 - L.x0, 0.05, L.z1 - L.z0, (L.x0 + L.x1) / 2, L.y - 0.025, (L.z0 + L.z1) / 2));
  for (let i = 0; i < S.left.n - 1; i++) {
    const zf = S.left.z_start + i * T; const y = L.y + (i + 1) * R;
    gs.push(boxGeo(S.left.x1 - S.left.x0, 0.05, T + 0.03, (S.left.x0 + S.left.x1) / 2, y - 0.025, zf + T / 2));
  }
  addMesh(mergeGeometries(gs), 'oak_tread', 'n1', { name: 'stairs' });
  // stringers (sloped plates) along the inner edges
  const strg = (x, z0, y0, z1, y1) => { const len = Math.hypot(z1 - z0, y1 - y0); const g = new THREE.BoxGeometry(0.012, 0.22, len); g.rotateX(Math.atan2(y1 - y0, -(z1 - z0)) * (z1 < z0 ? 1 : 1)); g.lookAt && 0; g.translate(0, 0, 0); return { g, x, z0, y0, z1, y1 }; };
  const plates = [];
  for (const [x, z0, y0, z1, y1] of [
    [S.right.x0 - 0.006, S.right.z_start, 0.0, S.right.z_start - S.right.n * T, L.y], [S.right.x1 + 0.006, S.right.z_start, 0.0, S.right.z_start - S.right.n * T, L.y],
    [S.left.x0 - 0.006, S.left.z_start, L.y, S.left.z_start + S.left.n * T, C.FL2], [S.left.x1 + 0.006, S.left.z_start, L.y, S.left.z_start + S.left.n * T, C.FL2]]) {
    const len = Math.hypot(z1 - z0, y1 - y0); const g = new THREE.BoxGeometry(0.012, 0.25, len);
    g.rotateX(-Math.atan2(y1 - y0, z1 - z0)); g.translate(x, (y0 + y1) / 2 - 0.08, (z0 + z1) / 2); plates.push(g);
  }
  addMesh(mergeGeometries(plates), 'steel_black', 'n1');
  // invisible-ish ramp collider for smooth walking: thin ramps under the treads
  const ramp = (x0, x1, z0, y0, z1, y1) => { const len = Math.hypot(z1 - z0, y1 - y0); const g = new THREE.BoxGeometry(x1 - x0, 0.02, len); g.rotateX(-Math.atan2(y1 - y0, z1 - z0)); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return g; };
  const rg = mergeGeometries([ramp(S.right.x0, S.right.x1, S.right.z_start + 0.05, 0.0, S.right.z_start - (S.right.n - 1) * T, L.y), ramp(S.left.x0, S.left.x1, S.left.z_start, L.y, S.left.z_start + (S.left.n - 1) * T + 0.05, C.FL2)]);
  const rm = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ visible: false })); rm.userData.walkOnly = true; G.n1.add(rm); colliders.push(rm);
}
// railings (steel + mesh, h = 1.0 m): gallery edge to the living-room void, stairwell edge
function railing(a, b, y0, h = 1.0, grp = 'n2') {
  beam('steel_black', grp, a, b, 0.04, y0 + h - 0.04, y0 + h);
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  const n = Math.max(1, Math.round(L / 1.2));
  for (let i = 0; i <= n; i++) { const t = i / n; addBox('steel_black', grp, 0.04, h, 0.04, a[0] + dx * t, y0 + h / 2, a[1] + dz * t, 0, {}); }
  const g = quadGeo([a[0], y0 + 0.05, a[1]], [b[0], y0 + 0.05, b[1]], [b[0], y0 + h - 0.05, b[1]], [a[0], y0 + h - 0.05, a[1]]);
  const m = addMesh(g, MAT.railmesh, grp, { cast: true }); return m;
}
// attic closure above the 2.NP flat ceiling (5.90) toward the void: the wall face x 13.65 runs straight up to the roof over the
// gallery 2.05 and the bedroom 2.09. Below the flat ceiling the gallery stays open (no lintel band above the railing, Petr).
{
  const xF = 13.65, t = 0.125, y0 = C.CEIL2, [za, zb] = C.ZFLAT;
  const sh = new THREE.Shape(); sh.moveTo(za, y0); sh.lineTo(zb, y0); sh.lineTo(C.ZR, roofIn(C.ZR) + 0.03); sh.lineTo(za, y0 + 0.001);
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(xF, 0, 0);
  addMesh(g, 'plaster', 'roofin', { collide: false });
}
// railing inside the gallery opening, from the 2.09 partition (z 5.22) to where the 1 m rail meets the sloped ceiling;
// below that the mesh continues as a wedge under the roof down to the eave
{
  const x = 13.59, zTop = C.ZR - (roofIn(C.ZR) - (C.FL2 + 1.02)) / ((roofIn(C.ZR) - roofIn(0)) / C.ZR), zLow = 0.35;
  railing([x, zTop], [x, 5.19], C.FL2);
  addMesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, C.FL2 + 0.05, zLow), new THREE.Vector3(x, C.FL2 + 0.05, zTop), new THREE.Vector3(x, C.FL2 + 0.96, zTop),
    new THREE.Vector3(x, C.FL2 + 0.05, zLow), new THREE.Vector3(x, C.FL2 + 0.96, zTop), new THREE.Vector3(x, Math.max(C.FL2 + 0.06, roofIn(zLow) - 0.02), zLow)]), MAT.railmesh, 'n2', { cast: true });
  beam('steel_black', 'n2', [x, zLow], [x, zTop], 0.04, C.FL2, C.FL2 + 0.04);
}
railing([6.995, 3.94], [8.02, 3.94], C.FL2);   // stairhole barrier, joined to the upper stair guard
// stair inner guards (between the flights, Petr): sloped steel + mesh along the lower flight and along the upper flight, the landing stays
// free to walk across. The upper guard rises to the 2.NP barrier height at the stairhole edge and meets the barrier's end post there.
function stairGuard(x, za, ya, zb, yb, h0, h1) {
  const len = Math.hypot(zb - za, yb + h1 - ya - h0), ang = Math.atan2(yb + h1 - ya - h0, zb - za);
  const g = new THREE.BoxGeometry(0.04, 0.04, len); g.rotateX(-ang); g.translate(x, (ya + yb + h0 + h1) / 2 - 0.02, (za + zb) / 2); addMesh(g, 'steel_black', 'n1');
  for (const t of [0, 0.5, 1]) { const y = ya + (yb - ya) * t, hh = h0 + (h1 - h0) * t; addBox('steel_black', 'n1', 0.04, hh, 0.04, x, y + hh / 2, za + (zb - za) * t, 0, {}); }
  addMesh(quadGeo([x, ya + 0.05, za], [x, yb + 0.05, zb], [x, yb + h1 - 0.05, zb], [x, ya + h0 - 0.05, za]), MAT.railmesh, 'n1', { cast: true });
}
{ const S = M.stair, L = S.landing, zEdge = 3.94, h = 0.95;
  stairGuard(7.045, S.right.z_start, 0, L.z1, L.y, h, h);                                         // lower flight
  const za = L.z1 + 0.02, zt = S.left.z_start + S.left.n * S.tread, yAt = (z) => L.y + (C.FL2 - L.y) * (z - za) / (zt - za);
  stairGuard(6.995, za, L.y, zEdge, yAt(zEdge), h, C.FL2 + 1.0 - yAt(zEdge));                   // upper flight → barrier
}
// ---------------------------------------------------------------- terrace, pergola, carport
{
  const T = M.terrace; addBox('deck', 'outdoor', T.x1 - T.x0, 0.05, T.z1 - T.z0, (T.x0 + T.x1) / 2, -0.04, (T.z0 + T.z1) / 2);
  addBox('deck', 'outdoor', 0.03, 0.35, T.z1 - T.z0, T.x1 - 0.015, -0.24, (T.z0 + T.z1) / 2);
  const P = M.pergola;
  for (const z of [P.z0 + 0.06, P.z1 - 0.06]) addBox('alu_dark', 'outdoor', 0.15, P.h, 0.15, P.x1 - 0.08, P.h / 2, z);
  addBox('alu_dark', 'outdoor', 0.15, 0.22, P.z1 - P.z0, P.x1 - 0.08, P.h - 0.11, (P.z0 + P.z1) / 2);
  addBox('alu_dark', 'outdoor', 0.12, 0.22, P.z1 - P.z0, P.x0 + 0.06, P.h - 0.11, (P.z0 + P.z1) / 2);
  for (const z of [P.z0 + 0.06, P.z1 - 0.06]) addBox('alu_dark', 'outdoor', P.x1 - P.x0, 0.22, 0.15, (P.x0 + P.x1) / 2, P.h - 0.11, z);
  // retractable PVC roof (stahovací): rendered as tensioned membrane with slight sag
  const roofG = new THREE.PlaneGeometry(P.x1 - P.x0 - 0.2, P.z1 - P.z0 - 0.2, 1, 24); roofG.rotateX(-Math.PI / 2); roofG.translate((P.x0 + P.x1) / 2, P.h - 0.05, (P.z0 + P.z1) / 2);
  const pvc = new THREE.MeshStandardMaterial({ color: 0x6f7378, roughness: 0.85, side: THREE.DoubleSide });
  const pm = addMesh(roofG, pvc, 'outdoor', { collide: false }); pm.name = 'pergolaRoof';
  // loungers drawn in plan
  for (const [x, z, r] of [[20.0, 2.6, 0.75], [19.8, 5.5, -0.25]]) {
    addBox('alu_dark', 'outdoor', 1.95, 0.30, 0.68, x, 0.15, z, r); addBox('fabric', 'outdoor', 1.85, 0.08, 0.62, x, 0.34, z, r);
  }
  // carport (D.3.6): posts 160x160, perimeter beams 140x260, roof záklop + mPVC, anthracite stain
  const K = M.carport, top = K.top;
  for (const x of [K.x0 + 0.08, K.x1 - 0.08]) for (const z of [K.z0 + 0.08, K.z1 - 0.08]) addBox('wood_dark', 'outdoor', 0.16, top - 0.0, 0.16, x, top / 2, z);
  addBox('wood_dark', 'outdoor', K.x1 - K.x0, 0.26, 0.14, (K.x0 + K.x1) / 2, top - 0.13 - 0.1, K.z0 + 0.07);
  addBox('wood_dark', 'outdoor', K.x1 - K.x0, 0.26, 0.14, (K.x0 + K.x1) / 2, top - 0.13 - 0.1, K.z1 - 0.07);
  addBox('wood_dark', 'outdoor', 0.14, 0.26, K.z1 - K.z0, K.x0 + 0.07, top - 0.13 - 0.1, (K.z0 + K.z1) / 2);
  addBox('wood_dark', 'outdoor', 0.14, 0.26, K.z1 - K.z0, K.x1 - 0.07, top - 0.13 - 0.1, (K.z0 + K.z1) / 2);
  for (let i = 1; i < 7; i++) addBox('wood_dark', 'outdoor', 0.10, 0.26, K.z1 - K.z0 - 0.28, K.x0 + i * (K.x1 - K.x0) / 7, top - 0.13 - 0.1, (K.z0 + K.z1) / 2);
  addBox('flashing', 'outdoor', K.x1 - K.x0 + 0.04, 0.10, K.z1 - K.z0 + 0.04, (K.x0 + K.x1) / 2, top - 0.05, (K.z0 + K.z1) / 2);
  // pergola part between zádveří and carport with steel cables for climbing plants
  const Q = M.carp_perg;
  // D.3.6: 3 beams 100×260 at 2320 / 2310 mm, anchored into konzoly (06) on the zádveří wall
  const bx = [K.x0 + 0.05, K.x0 + 0.05 + 2.32, K.x0 + 0.05 + 2.32 + 2.31];
  for (const x of bx) addBox('wood_dark', 'outdoor', 0.10, 0.26, Q.z1 - Q.z0, x, top - 0.23, (Q.z0 + Q.z1) / 2);
  for (const x of bx) addBox('steel_black', 'outdoor', 0.14, 0.20, 0.10, x, top - 0.23, Q.z0 + 0.05);   // kotevní konzola
  const cab = [];
  for (const [xa, xb] of [[bx[0], bx[1]], [bx[1], bx[2]]]) {
    for (const [p, q] of [[[xa, Q.z0], [xb, Q.z1]], [[xb, Q.z0], [xa, Q.z1]]]) {
      const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); const g = new THREE.CylinderGeometry(0.004, 0.004, L, 4); g.rotateZ(Math.PI / 2); g.rotateY(-Math.atan2(dz, dx)); g.translate((p[0] + q[0]) / 2, top - 0.2, (p[1] + q[1]) / 2); cab.push(g);
    }
  }
  addMesh(mergeGeometries(cab), 'steel_grey', 'outdoor', { collide: false });
}

// ---------------------------------------------------------------- terrain + site
const SITE = M.site;
function insidePoly(x, z, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) c = !c; } return c; }
function terrainH(x, z) {
  // ±0 is floor level; finished terrain −0.05…−0.15 around the house (situace, řez); gentle hill in the garden (Petr: "mírný kopeček")
  let h = -0.06 - 0.09 * THREE.MathUtils.smoothstep(x, 10, 22);
  const hill = 0.55 * Math.exp(-((x - 50) ** 2) / 380 - ((z - 9) ** 2) / 420);
  h += hill * THREE.MathUtils.smoothstep(x, 24, 36);
  // fall toward the creek
  h -= 1.1 * THREE.MathUtils.smoothstep(x, 70, 84);
  // creek bed
  if (SITE.creek && insidePoly(x, z, SITE.creek)) h = -1.45;
  if (x < SITE.street.x1 + 0.3 && x > SITE.street.x0 - 0.3) h = -0.25;
  return h;
}
{
  const W = 240, D = 170, cx = 28, cz = 8;
  const g = new THREE.PlaneGeometry(W, D, 240, 170); g.rotateX(-Math.PI / 2); g.translate(cx, 0, cz);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const inHouse = x > 0.05 && x < 18.0 && z > 0.05 && z < 9.27; p.setY(i, inHouse ? -0.3 : terrainH(x, z)); }
  const m = addMesh(g, 'grass', 'site', { cast: false }); m.name = 'terrain';
  // zones on top of terrain
  const zone = (poly, mat, dy = 0.03) => {
    const sh = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const gg = new THREE.ShapeGeometry(sh, 4); gg.rotateX(-Math.PI / 2);
    const pp = gg.attributes.position; for (let i = 0; i < pp.count; i++) pp.setY(i, terrainH(pp.getX(i), pp.getZ(i)) + dy);
    return addMesh(gg, mat, 'site', { cast: false });
  };
  // Petr 2026-12-04: grass pavers from the street all the way to the garage (instead of gravel), grass behind it,
  // 1 m plank deck along the south facade joining the living-room terrace; stepping stones only in front of the entrance
  zone([[0.2, 9.32], [9.43, 9.32], [9.43, 11.67], [0.2, 11.62]], 'pavers', 0.05);
  zone([[0.2, 11.62], [9.43, 11.67], [9.43, 10.32], [16.55, 10.32], [16.55, 18.25], [0.3, 18.18]], 'grasspav', 0.04);
  zone(SITE.driveway, 'concrete_ext', 0.06);
  { const T = M.terrace; addBox('deck', 'outdoor', T.x0 - 9.43 + 0.02, 0.05, 1.0, (9.43 + T.x0) / 2, -0.04, 9.32 + 0.5);
    addBox('deck', 'outdoor', T.x0 - 9.43, 0.25, 0.03, (9.43 + T.x0) / 2, -0.19, 10.32 - 0.015); }
  // street + verge
  const st = SITE.street;
  addBox('asphalt', 'site', st.x1 - st.x0, 0.06, 260, (st.x0 + st.x1) / 2, -0.13, 8, 0, { cast: false });
  addBox('concrete_ext', 'site', 0.15, 0.12, 260, st.x1 + 0.07, -0.08, 8, 0, { cast: false });
  addBox('concrete_ext', 'site', 0.15, 0.12, 260, st.x0 - 0.07, -0.08, 8, 0, { cast: false });
  // creek water
  if (SITE.creek) zone(SITE.creek, 'water', 0.0).position.y = 0;
  // neighbours: simple masses (heights from Petr: 6.8 m, south side 5.0 m)
  for (const n of SITE.neighbors) {
    const shape = new THREE.Shape(n.poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const wallH = n.flat ? n.h : n.h * 0.52;
    const gg = new THREE.ExtrudeGeometry(shape, { depth: wallH, bevelEnabled: false }); gg.rotateX(-Math.PI / 2); gg.translate(0, -0.1, 0);
    addMesh(gg, n.flat ? 'brick' : 'neigh_wall', 'neigh');
    if (!n.flat) {
      // gabled roof over the minimum bounding rectangle, ridge along the long axis
      const xs = n.poly.map(p => p[0]), zs = n.poly.map(p => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      const alongX = (x1 - x0) >= (z1 - z0);
      const rg = new THREE.BufferGeometry(); const y0 = wallH - 0.1, y1 = n.h - 0.1; const ov = 0.3;
      let v;
      if (alongX) { const zm = (z0 + z1) / 2; v = [[x0 - ov, y0, z0 - ov], [x1 + ov, y0, z0 - ov], [x1 + ov, y1, zm], [x0 - ov, y1, zm], [x0 - ov, y0, z1 + ov], [x1 + ov, y0, z1 + ov]]; }
      else { const xm = (x0 + x1) / 2; v = [[x0 - ov, y0, z0 - ov], [x0 - ov, y0, z1 + ov], [xm, y1, z1 + ov], [xm, y1, z0 - ov], [x1 + ov, y0, z0 - ov], [x1 + ov, y0, z1 + ov]]; }
      const idx = [0, 1, 2, 0, 2, 3, 4, 5, 2, 4, 2, 3];
      rg.setAttribute('position', new THREE.Float32BufferAttribute(idx.flatMap(i => v[i]), 3));
      addMesh(rg, 'neigh_roof', 'neigh');
      // gable triangles
      const gt = new THREE.BufferGeometry(); const tri = alongX ? [[x0, y0, z0], [x0, y1, (z0 + z1) / 2], [x0, y0, z1], [x1, y0, z0], [x1, y1, (z0 + z1) / 2], [x1, y0, z1]] : [[x0, y0, z0], [(x0 + x1) / 2, y1, z0], [x1, y0, z0], [x0, y0, z1], [(x0 + x1) / 2, y1, z1], [x1, y0, z1]];
      gt.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat(), 3)); addMesh(gt, 'neigh_wall', 'neigh');
    }
  }
  // fences: wire 1.5 m (pletivo), wooden laths to the street 1.5 m
  const wireSegs = SITE.fence_wire.filter(s => Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) > 1.2);
  const fenceTop = 1.5; const posts = [], panels = [];
  for (const [a, b] of wireSegs) {
    const ya = terrainH(...a), yb = terrainH(...b);
    posts.push(new THREE.CylinderGeometry(0.024, 0.024, fenceTop + 0.05, 8).translate(a[0], ya + fenceTop / 2, a[1]));
    panels.push(quadGeo([a[0], ya + 0.05, a[1]], [b[0], yb + 0.05, b[1]], [b[0], yb + fenceTop, b[1]], [a[0], ya + fenceTop, a[1]]));
  }
  if (posts.length) addMesh(mergeGeometries(posts), 'steel_grey', 'site');
  if (panels.length) addMesh(mergeGeometries(panels.map(p => finalizeGeo(p, MAT.wiremesh))), MAT.wiremesh, 'site', { cast: true });
  // wooden lath fence: from house corner to south boundary with branka and sliding gate
  const zA = 9.33, zB = 18.17, x = 0.24, laths = [], gateL = [], gp = [];
  const bk = SITE.branka, gt = SITE.gate;
  for (let z = zA + 0.05; z < zB; z += 0.09) {
    if (z > gt.z0 && z < gt.z1) { gateL.push(boxGeo(0.04, 1.42, 0.06, x, 0.79, z)); continue; }
    if (z > bk.z1 && z < gt.z0) continue;   // elektroměrový pilíř
    laths.push(boxGeo(0.04, 1.45, 0.06, x, 0.775 + terrainH(x, z) + 0.06, z));
  }
  // rails only on the fixed fence fields (not across the gate opening); the gate slides south behind the field toward the boundary
  for (const y of [0.35, 1.25]) for (const [za, zb] of [[zA, gt.z0], [gt.z1, zB]]) laths.push(boxGeo(0.07, 0.05, zb - za, x + 0.055, y, (za + zb) / 2));
  for (const z of [zA, bk.z0, bk.z1, gt.z0, gt.z1, (gt.z1 + zB) / 2, zB]) gp.push(boxGeo(0.05, 1.5, 0.05, x + 0.1, 0.75, z));
  addMesh(mergeGeometries(laths), 'lath', 'site'); addMesh(mergeGeometries(gp), 'steel_grey', 'site');
  // gate: rails on the garden side like the rest of the fence; opening it steps back into the garden and slides south behind the fence (Petr)
  const gate = addMesh(mergeGeometries([...gateL, ...[0.35, 1.25].map(y => boxGeo(0.07, 0.05, gt.z1 - gt.z0, x + 0.055, y, (gt.z0 + gt.z1) / 2))]), 'lath', 'gate'); gate.name = 'gate';
  { const L = gt.z1 - gt.z0 + 0.05; GATE = anim({ kind: 'gate', key: 'gate', meshes: [gate], speed: 0.22, apply: (t) => gate.position.set(0.20 * Math.min(1, t * 6), 0, L * Math.max(0, (t - 1 / 6) * 6 / 5)) }); }
  // studna v rohu pozemku u ulice: betonová skruž Ø 1 m, stěna 100 mm (Petr)
  { const wx = 1.15, wz = 17.45, y = terrainH(wx, wz), ring = new THREE.CylinderGeometry(0.5, 0.5, 0.55, 40, 1, true), inn = new THREE.CylinderGeometry(0.4, 0.4, 0.55, 40, 1, true);
    ring.translate(wx, y + 0.225, wz); inn.translate(wx, y + 0.225, wz);
    const top = new THREE.RingGeometry(0.4, 0.5, 40); top.rotateX(-Math.PI / 2); top.translate(wx, y + 0.5, wz);
    addMesh(mergeGeometries([ring, inn, top].map(g => g.index ? g.toNonIndexed() : g)), 'concrete_ext', 'site');
    const wtr = new THREE.CircleGeometry(0.4, 32); wtr.rotateX(-Math.PI / 2); wtr.translate(wx, y - 0.25, wz); addMesh(wtr, 'water', 'site', { collide: false, cast: false }); }
  // elektroměrový pilíř (cihla) at the fence
  // elektroměrová dvojskříňka in the fence line between branka and gate (photo + TZ: zděný pilíř, příprava pro FVE)
  { const z0 = bk.z1 + 0.05, z1 = gt.z0 - 0.05, zc = (z0 + z1) / 2;
    addBox('facade', 'site', 0.45, 1.35, z1 - z0, x + 0.05, 0.62, zc);
    addBox('ceramic', 'site', 0.03, 0.78, (z1 - z0) - 0.06, x - 0.19, 0.78, zc);
    addBox('steel_grey', 'site', 0.005, 0.74, 0.004, x - 0.205, 0.78, zc, 0, { collide: false });
    addBox('flashing', 'site', 0.5, 0.04, z1 - z0 + 0.04, x + 0.05, 1.31, zc); }
  // bins (KO)
  const bb = SITE.bins; addBox('anthracite_matte', 'site', 0.6, 1.05, 0.7, (bb[0] + bb[2]) / 2, 0.52, bb[1] + 0.4); addBox('anthracite_matte', 'site', 0.6, 1.05, 0.7, (bb[0] + bb[2]) / 2, 0.52, bb[1] + 1.15);
}
// trees (illustrative, garden + around the creek)
const trees = [];
TEX.leaves = canvasTex(256, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const x = 20 + rnd() * (w - 40), y = 20 + rnd() * (h - 40), a = rnd() * 6.28, L = 16 + rnd() * 12;
    const c = 0.75 + rnd() * 0.25; g.fillStyle = `rgb(${Math.round(255 * c)},${Math.round(255 * c)},${Math.round(255 * c)})`;
    g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, L, L * 0.42, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke(); g.restore();
  }
});

TEX.fire = canvasTex(128, 128, (g, w, h) => {
  const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, '#ffcf6a'); gr.addColorStop(0.35, '#ff8a1e'); gr.addColorStop(0.75, '#a8320a'); gr.addColorStop(1, '#2a0b02');
  g.fillStyle = '#1a0702'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) { const x = 10 + i * 13 + rnd() * 6, hh = h * (0.45 + rnd() * 0.45); g.fillStyle = gr; g.beginPath(); g.moveTo(x - 9, h); g.quadraticCurveTo(x - 6 + rnd() * 6, h - hh * 0.6, x + rnd() * 4 - 2, h - hh); g.quadraticCurveTo(x + 6, h - hh * 0.5, x + 9, h); g.fill(); }
  g.fillStyle = '#3a1a0c'; g.fillRect(0, h - 14, w, 14);
});
const leafMats = [];
const LEAF = {};
function leafMat(kind) { if (!LEAF[kind]) { LEAF[kind] = new THREE.MeshStandardMaterial({ color: kind === 'willow' ? 0x6f8f3a : 0x557f33, map: TEX.leaves, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, vertexColors: true }); LEAF[kind].userData.uvScale = 1; LEAF[kind].userData.kind = kind; } return LEAF[kind]; }
function tree(x, z, h = 6, r = 2.2, kind = 'fruit') {
  const y = terrainH(x, z);
  const th = h * (kind === 'willow' ? 0.42 : 0.38);
  const br = [];
  const trunk = new THREE.CylinderGeometry(0.06 * h / 6, 0.14 * h / 6, th, 10); trunk.translate(x, y + th / 2, z); br.push(trunk);
  const tips = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * 6.28 + rnd() * 0.6, tilt = 0.55 + rnd() * 0.35, L = r * (0.75 + rnd() * 0.35);
    const g = new THREE.CylinderGeometry(0.025 * h / 6, 0.06 * h / 6, L, 6); g.translate(0, L / 2, 0); g.rotateZ(tilt); g.rotateY(a); g.translate(x, y + th * 0.92, z); br.push(g);
    tips.push([x + Math.sin(tilt) * L * Math.cos(a) * -1 * Math.cos(0) , y + th * 0.92 + Math.cos(tilt) * L, z + Math.sin(tilt) * L * Math.sin(a)]);
  }
  addMesh(mergeGeometries(br), 'bark', 'trees');
  // foliage: many crossed leaf cards distributed in an ellipsoid crown
  const cards = [];
  const n = kind === 'walnut' ? 260 : kind === 'willow' ? 150 : 110;
  const cy = y + th + r * (kind === 'willow' ? 0.65 : 0.75);
  for (let i = 0; i < n; i++) {
    const u = rnd() * 6.28, v = Math.acos(2 * rnd() - 1), rr = r * (0.45 + 0.55 * Math.cbrt(rnd()));
    const px = x + rr * Math.sin(v) * Math.cos(u), pz = z + rr * Math.sin(v) * Math.sin(u), py = cy + rr * Math.cos(v) * (kind === 'willow' ? 0.95 : 0.75);
    const s = r * (0.42 + rnd() * 0.25) * (kind === 'willow' ? 0.9 : 1);
    const g = new THREE.PlaneGeometry(s, s * (kind === 'willow' ? 1.6 : 1));
    g.rotateY(rnd() * Math.PI); g.rotateX((rnd() - 0.5) * 1.2); g.translate(px, py - (kind === 'willow' ? s * 0.3 : 0), pz);
    const sh = 0.72 + rnd() * 0.35;
    g.setAttribute('color', new THREE.Float32BufferAttribute([sh, sh, sh, sh, sh, sh, sh, sh, sh, sh, sh, sh], 3));
    cards.push(g.toNonIndexed());
  }
  const cm = leafMat(kind);
  const geo = mergeGeometries(cards); geo.computeVertexNormals();
  // soft "crown" normals: point away from crown centre so lighting reads as a volume
  const pp = geo.attributes.position, nn = geo.attributes.normal; const cv = new THREE.Vector3(x, cy, z), tv = new THREE.Vector3();
  for (let k = 0; k < pp.count; k++) { tv.set(pp.getX(k), pp.getY(k), pp.getZ(k)).sub(cv).normalize(); nn.setXYZ(k, tv.x, tv.y, tv.z); }
  const m = new THREE.Mesh(geo, cm); m.castShadow = true; m.receiveShadow = true; G.trees.add(m); m.userData.kind = kind; trees.push(m); leafMats.push(cm);
}
seed = 99;
// trees from Petr's aerial photo (all on the south side of the plot): big walnut right next to the garage,
// cherries and apples further in the garden, walnut over the compost by the creek, new 1 m pine 5 m west of it
tree(26.5, 15.8, 11, 5.2, 'walnut');
for (const [x, z, h, r] of [[45, 15.2, 5.5, 2.4], [53, 15.6, 5.0, 2.2], [61, 15.0, 5.5, 2.5], [69, 15.5, 5.0, 2.2]]) tree(x, z, h, r, 'fruit');
tree(84.0, 4.5, 10, 4.6, 'walnut');
{ // young pine ~1 m
  const x = 79.0, z = 4.5, y = terrainH(x, z);
  const g = mergeGeometries([new THREE.ConeGeometry(0.38, 0.55, 10).translate(x, y + 0.55, z), new THREE.ConeGeometry(0.30, 0.45, 10).translate(x, y + 0.80, z), new THREE.ConeGeometry(0.18, 0.35, 10).translate(x, y + 1.0, z)]);
  addMesh(g, new THREE.MeshStandardMaterial({ color: 0x2f5a2c, roughness: 0.9 }), 'trees', { collide: false });
  addMesh(new THREE.CylinderGeometry(0.03, 0.04, 0.35, 6).translate(x, y + 0.17, z), 'bark', 'trees');
}
// compost box (dřevěný) under the walnut
addBox('lath', 'site', 2.0, 0.9, 1.4, 84.5, terrainH(84.5, 3.0) + 0.45, 3.0);
// neighbours' gardens (outside the plot, illustrative)
for (const [x, z] of [[8, -12], [30, -6], [40, -10], [-30, 2], [30, 24], [55, 26]]) tree(x, z, 7, 2.8, 'fruit');
// existing garage (situace C.1, 28,9 m²) – plain mass, flat roof
addBox('neigh_wall', 'site', 22.12 - 16.55, 2.6, 18.2 - 12.94, (16.55 + 22.12) / 2, 1.2, (12.94 + 18.2) / 2);
addBox('flashing', 'site', 22.12 - 16.55 + 0.1, 0.08, 18.2 - 12.94 + 0.1, (16.55 + 22.12) / 2, 2.54, (12.94 + 18.2) / 2);
addBox('steel_grey', 'site', 0.04, 2.0, 2.6, 16.53, 1.0, 15.6);   // garage door faces the street / gravel drive (west), Petr

// ---------------------------------------------------------------- furniture (kitchen 1.10 + bathroom 2.04 from designer renders)
function roundedBoxGeo(w, h, d, r, roundSide = 1) {
  // rounded vertical edge on +x (roundSide=1) front corner
  const s = new THREE.Shape(); const hw = w / 2, hd = d / 2;
  s.moveTo(-hw, -hd); s.lineTo(hw - (roundSide > 0 ? r : 0), -hd);
  if (roundSide > 0) s.absarc(hw - r, -hd + r, r, -Math.PI / 2, 0, false); else s.lineTo(hw, -hd);
  s.lineTo(hw, hd); s.lineTo(-hw, hd); s.lineTo(-hw, -hd);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 16 }); g.rotateX(-Math.PI / 2); g.translate(0, 0, 0); return g;
}
{
  const F = 'furn';
  // kitchen line along the bathroom-block wall (D.1.9: X 10.92–11.51, Z 4.76–7.60), styled after the designer's render:
  // warm-grey handleless tall units, counter run with walnut upper box (rounded corner) and open walnut niche, fridge column
  const xw = 10.92, dp = 0.60;
  // L-shaped kitchen (render + D.1.9 grey outlines):
  //  leg A along the bathroom-block wall, north → south: fridge (closest to the door of 1.07), sink + dishwasher under the walnut box, free corner
  //  leg B along the south face of the bathroom block, east → west: corner, counter with coffee machine, tall units
  const zA = 4.757, zF = zA + 0.60, zW = 6.75, zc0 = 6.955, zc1 = zc0 + dp, xB0 = 8.05;
  const tallZ = (z0, z1) => { addBox('kitchen_grey', F, dp, 2.36, z1 - z0 - 0.004, xw + dp / 2, 1.26, (z0 + z1) / 2); addBox('steel_black', F, dp - 0.05, 0.08, z1 - z0, xw + dp / 2 - 0.025, 0.04, (z0 + z1) / 2); };
  const tallX = (x0, x1) => { addBox('kitchen_grey', F, x1 - x0 - 0.004, 2.36, dp, (x0 + x1) / 2, 1.26, zc0 + dp / 2); addBox('steel_black', F, x1 - x0, 0.08, dp - 0.05, (x0 + x1) / 2, 0.04, zc0 + dp / 2 - 0.025); };
  tallZ(zA, zF);                                                                                   // fridge
  addBox('kitchen_grey', F, dp, 0.80, zc1 - zF, xw + dp / 2, 0.48, (zF + zc1) / 2);               // leg A base (incl. corner)
  addBox('steel_black', F, dp - 0.05, 0.08, zc1 - zF, xw + dp / 2 - 0.025, 0.04, (zF + zc1) / 2);
  addBox('counter', F, dp + 0.02, 0.03, zc1 - zF, xw + dp / 2 + 0.01, 0.895, (zF + zc1) / 2);
  addBox('kitchen_grey', F, xw - (xB0 + 1.2), 0.80, dp, (xB0 + 1.2 + xw) / 2, 0.48, zc0 + dp / 2); // leg B base
  addBox('steel_black', F, xw - (xB0 + 1.2), 0.08, dp - 0.05, (xB0 + 1.2 + xw) / 2, 0.04, zc0 + dp / 2 - 0.025);
  addBox('counter', F, xw - (xB0 + 1.2), 0.03, dp + 0.02, (xB0 + 1.2 + xw) / 2, 0.895, zc0 + dp / 2 + 0.01);
  tallX(xB0, xB0 + 0.6); tallX(xB0 + 0.6, xB0 + 1.2);                                              // tall units (oven-free pantry)
  addBox('backsplash', F, 0.025, 0.56, zc0 - zF, xw + 0.012, 1.19, (zF + zc0) / 2);
  addBox('backsplash', F, xw - (xB0 + 1.2), 0.56, 0.025, (xB0 + 1.2 + xw) / 2, 1.19, zc0 + 0.012);
  { // walnut upper box wrapping the outer corner of the bathroom block (render): leg A over the sink run, quarter-round
    // around the corner (plan), leg B over the coffee counter; open niche at the end next to the tall units
    const D = 0.40, y0 = 1.47, yN = 1.83, yT = 2.40, xe = xB0 + 1.2, xn = xe + 0.30;
    const L = (xEnd) => { const sh = new THREE.Shape();
      sh.moveTo(xw, zF); sh.lineTo(xw + D, zF); sh.lineTo(xw + D, zc0); sh.absarc(xw, zc0, D, 0, Math.PI / 2, false);
      sh.lineTo(xEnd, zc0 + D); sh.lineTo(xEnd, zc0); sh.lineTo(xw, zc0); sh.lineTo(xw, zF); return sh; };
    const slab = (sh, ya, yb) => { const g = new THREE.ExtrudeGeometry(sh, { depth: yb - ya, bevelEnabled: false, curveSegments: 20 }); g.rotateX(Math.PI / 2); g.translate(0, yb, 0); addMesh(g, 'walnut', F); };
    slab(L(xe), yN, yT); slab(L(xn), y0, yN);
    addBox('walnut', F, xn - xe, 0.02, D, (xe + xn) / 2, y0 + 0.01, zc0 + D / 2, 0, { collide: false });          // niche bottom
    addBox('walnut', F, xn - xe, 0.018, D - 0.02, (xe + xn) / 2, (y0 + yN) / 2, zc0 + D / 2 - 0.01, 0, { collide: false }); // niche shelf
    addBox('walnut', F, 0.018, yN - y0, D, xn - 0.009, (y0 + yN) / 2, zc0 + D / 2, 0, { collide: false });
    // shadow gap lines between door fronts
    addBox('steel_black', F, 0.004, 0.006, zc0 - zF, xw + D + 0.002, yN, (zF + zc0) / 2, 0, { collide: false });
  }
  addBox('steel_black', F, 0.42, 0.03, 0.46, xw + 0.31, 0.90, zF + 0.45);                         // sink
  addBox('chrome_black', F, 0.025, 0.28, 0.025, xw + 0.06, 1.05, zF + 0.45);
  addBox('steel_black', F, 0.004, 0.70, 0.596, xw + dp + 0.002, 0.47, zF + 1.05, 0, { collide: false });   // dishwasher front line
  addBox('steel_black', F, 0.36, 0.40, 0.28, xB0 + 1.55, 1.11, zc0 + 0.22);                        // coffee machine (leg B)
  // island 1.04 × 2.60 (D.1.9), walnut waterfall, 4-burner gas hob, stools on the living-room side
  const ix0 = 12.61, ix1 = 13.65, iz0 = 4.88, iz1 = 7.48, it = 0.06;
  addBox('walnut', F, ix1 - ix0, it, iz1 - iz0, (ix0 + ix1) / 2, 0.92 - it / 2, (iz0 + iz1) / 2);
  addBox('walnut', F, ix1 - ix0, 0.92 - it, it, (ix0 + ix1) / 2, (0.92 - it) / 2, iz0 + it / 2);
  addBox('walnut', F, ix1 - ix0, 0.92 - it, it, (ix0 + ix1) / 2, (0.92 - it) / 2, iz1 - it / 2);
  addBox('walnut', F, 0.60, 0.84, iz1 - iz0 - 2 * it, ix0 + 0.30, 0.43, (iz0 + iz1) / 2);
  addBox('walnut', F, 0.03, 0.84, iz1 - iz0 - 2 * it, ix1 - 0.30, 0.43, (iz0 + iz1) / 2);   // recessed back panel (knee space)
  addBox('steel_black', F, 0.52, 0.006, 0.78, 12.99, 0.924, 6.18);                                 // induction hob, centre of the island
  addBox('steel_black', F, 0.01, 0.60, 0.60, ix0 - 0.002, 0.42, 6.18, 0, { collide: false });          // built-in oven under the hob
  addBox('chrome_black', F, 0.03, 0.02, 0.45, ix0 - 0.02, 0.68, 6.18, 0, { collide: false });
  addBox('steel_grey', F, 0.09, 0.004, 0.70, 12.99 + 0.31, 0.926, 6.18, 0, { collide: false });     // downdraft extraction slot behind the hob (no ceiling hood, Petr)
  for (let i = 0; i < 12; i++) addBox('steel_black', F, 0.07, 0.002, 0.012, 12.99 + 0.31, 0.929, 6.18 - 0.33 + i * 0.06, 0, { collide: false });
  // bar stools (shell seat, thin black legs, footrest) – render
  for (const z of [5.32, 5.92, 6.51, 7.13]) {
    const seat = new THREE.SphereGeometry(0.22, 20, 10, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38); seat.scale(1, 0.55, 1); seat.translate(13.98, 0.86, z); addMesh(seat, 'stool_shell', F);
    for (const [dx, dz] of [[0.15, 0.15], [-0.15, 0.15], [0.15, -0.15], [-0.15, -0.15]]) { const lg = new THREE.CylinderGeometry(0.008, 0.008, 0.80, 6); lg.rotateZ(-dx * 0.35); lg.rotateX(dz * 0.35); lg.translate(13.98 + dx * 0.85, 0.40, z + dz * 0.85); addMesh(lg, 'steel_black', F); }
    const ring = new THREE.TorusGeometry(0.15, 0.006, 6, 24); ring.rotateX(Math.PI / 2); ring.translate(13.98, 0.30, z); addMesh(ring, 'steel_black', F, { collide: false });
  }
  // (bathroom 2.04 moved to the room furniture block below, after the designer's layout)
}

// ---------------------------------------------------------------- lights
const sun = new THREE.DirectionalLight(0xffffff, 3.5);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 220 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
sun.target.position.set(10, 0, 6); scene.add(sun, sun.target);
const roomLights = [];
for (const r of M.rooms) {
  if (r.id === '2.07' || r.id === '1.05') continue;   // 1.05: the label point is in the open stairwell, a ceiling lamp there floated in the air
  const yC = r.id === '1.01' ? 2.42 - 0.25 : r.y === 0 ? C.CEIL1 - 0.25 : Math.min(C.CEIL2, 5.6) - 0.25;
  const pendant = r.id === '1.09';
  const rx = pendant ? 15.8 : r.x, rz = pendant ? 6.2 : r.z;   // the 1.09 pendant hangs over the dining table
  const yL = pendant ? 2.45 : yC;
  const l = new THREE.PointLight(0xffd8a8, 0, 0, 2); l.position.set(rx, yL, rz); G.lights.add(l); roomLights.push(l);
  const cat = r.y === 0 ? 'L1s' : 'L2s'; l.userData.cat = cat; l.userData.room = r.id;
  const lm = MAT['lamp_r_' + r.id] = MAT.lampOn.clone();   // own material: each room's light follows its wall switch
  const grpL = r.y === 0 ? (pendant ? 'n1' : 'slab') : 'roofin';
  if (pendant) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.28, 0.22, 24, 1, true), MAT.steel_black); lamp.position.set(rx, yL + 0.12, rz); G.n1.add(lamp);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, roofIn(rz) - yL - 0.2, 4), MAT.steel_black); cable.position.set(rx, (roofIn(rz) + yL) / 2, rz); G.n1.add(cable);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), lm); bulb.position.set(rx, yL + 0.04, rz); G.n1.add(bulb);
  } else {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 16), lm); lamp.position.set(rx, yC + 0.22, rz); G[grpL].add(lamp);
  }
}
const extLights = [];
for (const [x, y, z] of [[4.85, 2.2, 9.8], [18.15, 2.2, 3.0], [18.15, 2.2, 6.4], [9.0, 2.2, 10.6], [7.3, 2.5, 13.3]]) {
  const l = new THREE.PointLight(0xffd2a0, 0, 0, 2); l.position.set(x, y, z); G.lights.add(l); extLights.push(l);
}
// street lamp
{ addBox('steel_grey', 'site', 0.12, 6, 0.12, -1.2, 3, 19.6); const l = new THREE.PointLight(0xffe2b0, 0, 0, 2); l.position.set(-2.2, 6, 19.6); G.lights.add(l); extLights.push(l); }
// Night lighting: 26 point lights made every pixel loop over all of them (nights ran at half the frame rate).
// The fixtures above are only light *sources*; a fixed pool of 6 lights is placed at the sources nearest to the camera
// (same floor first). A fixed count means no shader recompiles while walking around.
const LSRC = [...roomLights.map(l => ({ p: l.position.clone(), c: l.color.clone(), i: 18, cat: l.userData.cat, room: l.userData.room })), ...extLights.map(l => ({ p: l.position.clone(), c: l.color.clone(), i: 12, cat: 'Lext' }))];
// wall lights and orientation night lights, placed on the real walls by casting rays from the room's label point
const lrand = (() => { let q = 12345; return () => (q = (q * 16807) % 2147483647) / 2147483647; })();   // own RNG: keeps the furniture's random sequence unchanged
const wallMeshes = [...G.n1.children, ...G.n2.children].filter(m => m.isMesh), wallRay = new THREE.Raycaster();
function wallHit(x, y, z, dx, dz, far = 6) {
  const dir = new THREE.Vector3(dx, 0, dz); wallRay.set(new THREE.Vector3(x, y, z), dir); wallRay.far = far;
  const h = wallRay.intersectObjects(wallMeshes, false)[0]; if (!h || !h.face) return null;
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (Math.abs(n.y) > 0.2) return null;
  n.y = 0; n.normalize(); if (n.dot(dir) > 0) n.negate(); return { p: h.point.clone(), n, d: h.distance };
}
// a fixture spot only on solid wall: neighbouring rays (±lateral, ±height) must hit the same plane, so windows and door openings are skipped
function solidWall(x, y, z, dx, dz, far = 3.6, lat = 0.2, up = 0.2) {
  const h = wallHit(x, y, z, dx, dz, far); if (!h) return null;
  for (const [a, b] of [[lat, 0], [-lat, 0], [0, up], [0, -up]]) { const q = wallHit(x - dz * a, y + b, z + dx * a, dx, dz, far); if (!q || Math.abs(q.d - h.d) > 0.03) return null; }
  if (y > C.FL2 && roofIn(h.p.z) < y + 0.35) return null;   // 2.NP: not under the roof slope
  return h;
}
const firstSolid = (y, cands, lat, up) => { for (const [x, z, dx, dz] of cands) { const h = solidWall(x, y, z, dx, dz, 3.6, lat, up); if (h) return h; } return null; };
const ROOM = Object.fromEntries(M.rooms.map(r => [r.id, r]));
function wallWasher(h, cat, grp) {   // up/down wall light: black cylinder, glowing both ends
  const c = h.p.clone().addScaledVector(h.n, 0.065), lm = MAT['lamp_' + cat];
  addMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 20).translate(c.x, c.y, c.z), 'steel_black', grp, { collide: false });
  addMesh(new THREE.BoxGeometry(0.03, 0.03, 0.03).translate(c.x - h.n.x * 0.045, c.y, c.z - h.n.z * 0.045), 'steel_black', grp, { collide: false });
  for (const sy of [-1, 1]) addMesh(new THREE.CylinderGeometry(0.04, 0.04, 0.004, 20).translate(c.x, c.y + sy * 0.081, c.z), lm, grp, { collide: false, cast: false });
  LSRC.push({ p: h.p.clone().addScaledVector(h.n, 0.2), c: new THREE.Color(0xffc58a), i: 5, cat });
}
function nightLight(h, cat, grp) {   // recessed orientation light 0.3 m above the floor
  const c = h.p.clone().addScaledVector(h.n, 0.004), lm = MAT['lamp_' + cat], ry = Math.atan2(h.n.x, h.n.z);
  addMesh(new THREE.BoxGeometry(0.14, 0.07, 0.008).rotateY(ry).translate(c.x, c.y, c.z), 'steel_grey', grp, { collide: false, cast: false });
  addMesh(new THREE.BoxGeometry(0.10, 0.018, 0.004).rotateY(ry).translate(c.x + h.n.x * 0.005, c.y - 0.012, c.z + h.n.z * 0.005), lm, grp, { collide: false, cast: false });
  LSRC.push({ p: h.p.clone().addScaledVector(h.n, 0.15).setY(h.p.y - 0.1), c: new THREE.Color(0xffb060), i: 1.2, cat });
}
// wall washers (1.8 m / 1.75 m above the floor) – candidate spots tried in order, first solid wall wins
const Y1W = 1.85, Y2W = C.FL2 + 1.75, Y1N = 0.3, Y2N = C.FL2 + 0.3;
for (const c of [[[15.0, 2.0, 0, -1]], [[16.6, 2.0, 0, -1]], [[7.0, 5.45, -1, 0], [7.0, 8.2, -1, 0]], [[3.0, 6.9, -1, 0], [3.0, 6.9, 0, -1]], [[3.0, 2.7, -1, 0], [3.0, 2.7, 0, 1]]]) { const h = firstSolid(Y1W, c); if (h) wallWasher(h, 'L1w', 'n1'); }
for (const c of [[[2.2, 3.2, 0, 1], [2.2, 3.2, 1, 0], [2.2, 3.2, -1, 0]], [[2.2, 6.0, 0, -1], [2.2, 6.0, 1, 0], [2.2, 6.0, -1, 0]],
                 [[11.2, 6.6, 1, 0], [11.2, 6.6, -1, 0]], [[12.2, 6.6, -1, 0], [12.2, 6.6, 1, 0]], [[8.85, 4.8, -1, 0], [8.85, 4.8, 1, 0], [8.85, 4.8, 0, 1]], [[12.4, 2.1, 1, 0], [12.4, 2.1, -1, 0], [12.4, 2.1, 0, 1]]]) { const h = firstSolid(Y2W, c); if (h) wallWasher(h, 'L2w', 'n2'); }
// orientation night lights 0.3 m above the floor: corridors, entrance, kids' rooms, bedroom
for (const c of [[[7.0, 7.9, -1, 0], [7.0, 8.6, 1, 0]], [[6.98, 9.9, -1, 0], [6.98, 9.9, 1, 0]]]) { const h = firstSolid(Y1N, c, 0.1, 0.06); if (h) nightLight(h, 'L1a', 'n1'); }
for (const c of [[[8.85, 4.8, 0, 1], [8.85, 4.8, 0, -1]], [[8.0, 4.8, -1, 0], [10.0, 4.8, 1, 0]], [[2.2, 3.2, 1, 0], [2.2, 3.2, 0, 1]], [[2.2, 6.0, 1, 0], [2.2, 6.0, 0, -1]], [[11.7, 6.6, -1, 0], [11.7, 6.6, 1, 0]]]) { const h = firstSolid(Y2N, c, 0.1, 0.06); if (h) nightLight(h, 'L2a', 'n2'); }
// stair step lights on the outer walls, every other tread (both flights)
{
  const S = M.stair, st = [];
  for (const [f, side, y0] of [[S.right, 1, 0], [S.left, -1, S.landing.y]]) for (let i = 0; i < f.n; i += 2) {
    const z = f.z_start + f.dir * (i + 0.5) * S.tread, y = y0 + (i + 1) * S.rise + 0.22, xm = (f.x0 + f.x1) / 2;
    const h = wallHit(xm, y, z, side, 0, 1.2); if (h) { nightLight(h, 'L1a', 'n1'); LSRC.pop(); st.push(h.p); }
  }
  for (const k of [0, st.length - 1]) if (st[k]) LSRC.push({ p: st[k].clone().setX((S.right.x0 + S.left.x1) / 2), c: new THREE.Color(0xffb060), i: 2.5, cat: 'L1a' });
}
for (const l of [...roomLights, ...extLights]) G.lights.remove(l);
const LPOOL = []; for (let k = 0; k < 6; k++) { const l = new THREE.PointLight(0xffd8a8, 0, 0, 2); l.visible = false; G.lights.add(l); LPOOL.push(l); }
let isNight = false, lightsAt = new THREE.Vector3(1e9, 0, 0);
// OVR: room id -> on/off set by its wall switch; without it a room light follows the night + category checkbox
const OVR = {};
const srcOn = (s) => (s.room && s.room in OVR ? OVR[s.room] : isNight && state[s.cat]);
const anyOvr = () => Object.values(OVR).some(Boolean);
function updateLights() {
  for (const c of LCATS) MAT['lamp_' + c].emissiveIntensity = isNight && state[c] ? (c.endsWith('a') ? 2 : 3) : 0;
  for (const l of roomLights) { const id = l.userData.room; MAT['lamp_r_' + id].emissiveIntensity = srcOn({ room: id, cat: l.userData.cat }) ? 3 : 0; }
  const vis = isNight || anyOvr(); for (const l of LPOOL) l.visible = vis;
  if (typeof updateCabinet === 'function') updateCabinet();
  MAT.lampOn.emissiveIntensity = isNight ? 3 : 0;
  if (typeof FIRE !== 'undefined') FIRE.set(state.fire);
  assignLights(true);
}
function assignLights(force) {
  if (!LPOOL[0].visible) return; const cp = camera.position;
  if (!force && cp.distanceToSquared(lightsAt) < 0.25) return; lightsAt.copy(cp);
  const score = (s) => (s.p.distanceToSquared(cp) + (Math.abs(s.p.y - cp.y) > 2.2 ? 40 : 0)) / Math.sqrt(s.i / 18);   // strong lights count from farther
  const pick = LSRC.filter(srcOn).sort((a, b) => score(a) - score(b));
  LPOOL.forEach((l, k) => { const s = pick[k]; if (s) { l.position.copy(s.p); l.color.copy(s.c); l.intensity = s.i; } else l.intensity = 0; });
  if (typeof ptDirty !== 'undefined') ptDirty = true; renderer.shadowMap.needsUpdate = true;
}

// ---------------------------------------------------------------- wall switches + RH1/RH2 (same wiring as /nemosice77/elektro)
// Each room with a ceiling light gets one switch by its door, on the latch side, 1.2 m above the floor. Unipi rooms: push button
// → +24 V → Patron DI → Mervis → relay RO in RH2 → phase from the RH1 breaker → light. Bathrooms, WCs, technická, prádelna,
// spíž: classic rocker straight on the RH1 breaker (RH1 → switch → light). The cabinets sit on the west wall of 1.06.
// refresh the wall list: partitions added after the light fixtures were placed (2.NP) must count too
wallMeshes.length = 0; for (const m of [...G.n1.children, ...G.n2.children]) if (m.isMesh) wallMeshes.push(m);
const LIT_ROOMS = roomLights.map((l) => l.userData.room);
const mainCircuit = (room) => Object.keys(LIGHTS).find((k) => LIGHTS[k].room === room && !LIGHTS[k].via?.startsWith('Z'));
const roomTitle = (id) => `${id} ${ROOM[id].name.split(' –')[0]}`;
// a door serves a room when the room's label point is visible from the door opening on that side (no wall in between)
function doorsOf(room) {
  const r = ROOM[room], out = [];
  for (const d of M.doors) {
    if (d.ext || Math.abs(r.y - d.y) > 1) continue;
    const u = [d.c[0] - d.h[0], d.c[1] - d.h[1]], L = Math.hypot(...u); u[0] /= L; u[1] /= L;
    const n = [-u[1], u[0]], m = [(d.h[0] + d.c[0]) / 2, (d.h[1] + d.c[1]) / 2];
    const s = Math.sign((r.x - m[0]) * n[0] + (r.z - m[1]) * n[1]) || 1;
    const sx = m[0] + n[0] * s * 0.15, sz = m[1] + n[1] * s * 0.15, dx = r.x - sx, dz = r.z - sz, dist = Math.hypot(dx, dz);
    const sees = (q) => { const ex = q.x - sx, ez = q.z - sz, e = Math.hypot(ex, ez); return e < 0.01 || !wallHit(sx, r.y + 1.0, sz, ex / e, ez / e, e); };
    if (!sees(r)) continue;
    if (M.rooms.some((q) => q !== r && Math.abs(q.y - r.y) < 1 && Math.sign((q.x - m[0]) * n[0] + (q.z - m[1]) * n[1]) === s && Math.hypot(q.x - sx, q.z - sz) < dist && sees(q))) continue;
    out.push({ d, s, u, n, dist });
  }
  return out.sort((a, b) => a.dist - b.dist);
}
const USED = [];
// hand-placed spots where the door heuristic picks the wrong room (start point inside the room + direction to the wall)
const SW_AT = {
  '1.01': [[5.81, 10.4, -1, 0]],                                // by the front door, latch side
  '1.09': [[14.3, 1.0, 0, -1], [15.5, 1.0, 0, -1], [13.9, 4.5, -1, 0]],
  '2.01': [[3.7, 3.65, 0, 1]], '2.02': [[5.4, 3.75, 1, 0], [5.1, 3.75, -1, 0], [5.27, 3.0, 1, 0], [5.27, 3.0, -1, 0]], '2.06': [[3.7, 5.67, 0, -1]],
};
const SW = {};   // room id -> { o: anim, ckt, classic, btn, di }
const swMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ee, roughness: 0.45 });
const swEdge = new THREE.MeshStandardMaterial({ color: 0xdedbd5, roughness: 0.5 });
function placeSwitch(room) {
  const ckt = mainCircuit(room); if (!ckt) return;
  const r = ROOM[room], y = r.y + 1.2;
  let h = null;
  const free = (q) => !USED.some((p) => p.distanceTo(q) < 0.15);
  const seesRoom = (q, nn) => { const sx = q.x + nn.x * 0.05, sz = q.z + nn.z * 0.05, dx = r.x - sx, dz = r.z - sz, e = Math.hypot(dx, dz); return !wallHit(sx, y, sz, dx / e, dz / e, e); };
  for (const [px, pz, dx, dz] of SW_AT[room] || []) { const q = solidWall(px, y, pz, dx, dz, 0.8, 0.06, 0.06); if (q && free(q.p)) { h = q; break; } }
  const ds = h ? [] : doorsOf(room);
  const tries = [...ds.map((x) => [x, x.s, true]), ...ds.slice(0, 1).map((x) => [x, -x.s, false])];
  for (const [x, s, inside] of tries) {
    const { d, u, n } = x;
    for (const [base, k] of [[d.c, 0.16], [d.c, 0.3], [d.h, -0.16], [d.h, -0.3]]) {
      const px = base[0] + u[0] * k + n[0] * s * 0.35, pz = base[1] + u[1] * k + n[1] * s * 0.35;
      const q = solidWall(px, y, pz, -n[0] * s, -n[1] * s, 0.6, 0.06, 0.06);
      if (q && free(q.p) && (!inside || seesRoom(q.p, q.n))) { h = q; break; }
    }
    if (h) break;
  }
  if (!h) for (const [dx, dz] of [[-1, 0], [0, -1], [1, 0], [0, 1]]) { h = solidWall(r.x, y, r.z, dx, dz, 9, 0.06, 0.06); if (h) break; }   // open rooms: nearest solid wall from the label point
  if (!h) return;
  USED.push(h.p.clone());
  const L = LIGHTS[ckt], classic = !!L.classic, ry = Math.atan2(h.n.x, h.n.z), grp = r.y > 1 ? 'n2' : 'n1';
  const piv = new THREE.Group(); piv.position.copy(h.p); piv.rotation.y = ry; G[grp].add(piv);
  const plate = addMesh(new THREE.BoxGeometry(0.086, 0.086, 0.01).translate(0, 0, 0.005), swEdge, piv, { collide: false, cast: false });
  const key = addMesh(new THREE.BoxGeometry(classic ? 0.056 : 0.05, classic ? 0.056 : 0.05, 0.008).translate(0, 0, 0.004), swMat, new THREE.Group(), { collide: false, cast: false });
  const kg = key.parent; kg.position.z = 0.01; piv.add(kg);
  const bi = BUTTONS.findIndex((b) => b[0].startsWith(ckt + '-T') && b[1] === room);
  const btnI = bi >= 0 ? bi : BUTTONS.findIndex((b) => b[0].startsWith(ckt + '-T'));
  const sw = SW[room] = { ckt, classic, btn: btnI >= 0 ? BUTTONS[btnI][0] : null, di: btnI + 1 };
  sw.o = anim({ kind: 'switch', meshes: [plate, key], speed: classic ? 8 : 12, noCollide: true,
    apply: (t) => { if (classic) kg.rotation.x = (t - 0.5) * 0.22; else kg.position.z = 0.01 - 0.004 * t; },
    hint: () => `${roomOn(room) ? 'zhasnout' : 'rozsvítit'} · ${classic ? 'vypínač' : 'tlačítko'} ${roomTitle(room)}`,
    use: () => pressSwitch(room) });
  if (classic) { sw.o.t = sw.o.target = roomOn(room) ? 1 : 0; sw.o.apply(ease(sw.o.t)); }
}
const roomOn = (id) => srcOn({ room: id, cat: ROOM[id].y > 1 ? 'L2s' : 'L1s' });
for (const id of LIT_ROOMS) placeSwitch(id);

const ehint = document.createElement('div'); ehint.id = 'ehint'; document.body.appendChild(ehint);
let ehintT = 0;
function pressSwitch(room) {
  const sw = SW[room], L = LIGHTS[sw.ckt], on = !roomOn(room);
  OVR[room] = on;
  if (sw.classic) setAnim(sw.o, on); else { setAnim(sw.o, true); setTimeout(() => setAnim(sw.o, false), 160); }
  flashFA = { fa: L.fa, until: performance.now() + 4000 };
  const fan = FANS.some((f) => f[2] === sw.ckt);
  ehint.innerHTML = sw.classic
    ? `<b>${roomTitle(room)}</b> · klasický vypínač ${on ? 'sepne' : 'rozepne'}: fáze z jističe <b>FA-${L.fa}</b> v RH1 → kabel k vypínači → kabel ke světlu ${sw.ckt}: ${L.desc}${fan ? ' + ventilátor s časovačem' : ''}. Bez Unipi.`
    : `<b>${roomTitle(room)}</b> · tlačítko ${sw.btn}: +24 V ze zdroje Z2 → Patron <b>DI ${sw.di}</b> → Mervis ${on ? 'sepne' : 'rozepne'} relé <b>RO ${L.ro}</b> v RH2 → ${L.via === 'K1' ? `cívka stykače K1, K1 ${on ? 'sepne' : 'rozepne'} fázi` : 'relé pustí fázi'} z jističe <b>FA-${L.fa}</b> (RH1) → svorka XL → kabel → ${sw.ckt}: ${L.desc}.`;
  ehint.classList.add('show'); clearTimeout(ehintT); ehintT = setTimeout(() => ehint.classList.remove('show'), 7000);
  updateLights(); assignLights(true); needsRender = true;
}

// RH1 (Eaton BF-U6/198, 760 × 1080) and RH2 (BF-U-3S-6/144, 587.5 × 1068) on the west wall of 1.06, top edges flush,
// a 100 mm pier between them, RH2 south of RH1. Door opens like the room doors; RH2 shows the Patron relay LEDs.
let flashFA = null;
const RO_LED = {}, FA_MOD = {};
const MG = new Map(), mg = (mat, g) => { if (!MG.has(mat)) MG.set(mat, []); MG.get(mat).push(g); };
const LED_OFF = 0x26331f, LED_ON = 0x5dff6e;   // own unlit material per LED; static meshes get merged, so the colour changes, not the material
const cabWhite = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.4, metalness: 0.1 });   // Eaton BF-U: RAL 9016
const modMat = new THREE.MeshStandardMaterial({ color: 0xf2f1ec, roughness: 0.55 });
const cabTex = (w, h, draw) => canvasTex(w, h, draw);
const labMat = (map) => { const m = new THREE.MeshBasicMaterial({ map }); m.userData.ownUV = true; return m; };
{
  const top = 1.95;
  // Petr 16. 12. 2026 (photo): the west wall of 1.06 is one flat wall; the full-height recess from the DPS plan (z 1.36–2.30) is not there
  addBox('plaster', 'n1', 0.17, C.CEIL1, 0.95, 8.135, C.CEIL1 / 2, 1.83);
  const wx = wallHit(8.8, 1.4, 1.0, -1, 0, 2)?.p.x ?? 8.22, D = 0.07;   // wall face; cabinets drawn 7 cm deep on it
  {
    const cab = (z0, z1, hgt, name, hs, inner) => {   // hs: +1 hinge on the south edge, -1 north (doors open away from each other)
      const y0 = top - hgt, zc = (z0 + z1) / 2, w = z1 - z0;
      addMesh(new THREE.BoxGeometry(0.004, hgt - 0.024, w - 0.024).translate(wx + 0.017, y0 + hgt / 2, zc), new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.8 }), 'n1', { collide: false, cast: false });
      for (const [sy, sz, cy, cz] of [[0.012, w, y0 + 0.006, zc], [0.012, w, top - 0.006, zc], [hgt, 0.012, y0 + hgt / 2, z0 + 0.006], [hgt, 0.012, y0 + hgt / 2, z1 - 0.006]])
        addBox(cabWhite, 'n1', D, sy, sz, wx + D / 2, cy, cz, 0, { collide: false });
      inner(wx + 0.02, y0, z0, z1, hgt);
      const piv = new THREE.Group(); piv.position.set(wx + D, y0, hs > 0 ? z1 : z0); G.n1.add(piv);
      const door = addMesh(new THREE.BoxGeometry(0.012, hgt, w).translate(0.006, hgt / 2, -hs * w / 2), cabWhite, piv, { collide: false });
      const lab = addMesh(new THREE.PlaneGeometry(0.12, 0.04).rotateY(Math.PI / 2).translate(0.0125, hgt - 0.08, -hs * w / 2), labMat(cabTex(240, 80, (g, W, H) => { g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, W, H); g.fillStyle = '#222'; g.font = 'bold 52px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, W / 2, H / 2 + 2); })), piv, { collide: false, cast: false });
      anim({ kind: 'cab', meshes: [door, lab], speed: 1.1, noCollide: true, apply: (t) => { piv.rotation.y = hs * 1.62 * t; } });
    };
    // RH1: 6 rows; row 1 = main switch + light breakers FA-SV1..9 (marked), the rest generic modules
    cab(1.50, 2.26, 1.08, 'RH1', -1, (x, y0, z0, z1, hgt) => {
      for (let row = 0; row < 6; row++) {
        const yr = y0 + hgt - 0.12 - row * 0.165;
        mg(MAT.steel_black, boxGeo(0.006, 0.035, z1 - z0 - 0.08, x + 0.003, yr + 0.045, (z0 + z1) / 2));
        for (let k = 0; k < 18; k++) {
          const z = z1 - 0.06 - k * 0.0355; if (z < z0 + 0.05) break;
          const fa = row === 1 && k >= 2 && k <= 10 ? 'SV' + (k - 1) : null;
          const mat = fa ? (FA_MOD[fa] = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, emissive: 0xff8a2a, emissiveIntensity: 0, roughness: 0.5 })) : modMat;
          if (row > 3 && k > 9) continue;
          const g = new THREE.BoxGeometry(0.045, 0.09, 0.0175).translate(x + 0.0225, yr, z);
          if (fa) addMesh(g, mat, 'n1', { collide: false, cast: false }); else mg(modMat, g);
        }
      }
      addMesh(new THREE.PlaneGeometry(0.3, 0.03).rotateY(Math.PI / 2).translate(x + 0.047, y0 + hgt - 0.12 - 0.165 - 0.065, z1 - 0.06 - 6 * 0.0355), labMat(cabTex(600, 60, (g, W, H) => { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#333'; g.font = '30px sans-serif'; g.textBaseline = 'middle'; for (let i = 0; i < 9; i++) g.fillText('SV' + (i + 1), 4 + i * 66, H / 2); })), 'n1', { collide: false, cast: false });
    });
    // RH2: rows 1–3 24 V (sources, Patron with RO LEDs, xS11), rows 4–6 230 V
    cab(2.36, 2.95, 1.068, 'RH2', 1, (x, y0, z0, z1, hgt) => {
      for (let row = 0; row < 6; row++) {
        const yr = y0 + hgt - 0.12 - row * 0.165;
        mg(MAT.steel_black, boxGeo(0.006, 0.035, z1 - z0 - 0.06, x + 0.003, yr + 0.045, (z0 + z1) / 2));
        if (row === 1) {   // Unipi Patron: wide grey module with a strip of relay LEDs RO 1–19
          mg(MAT.steel_grey, new THREE.BoxGeometry(0.04, 0.11, 0.43).translate(x + 0.02, yr, (z0 + z1) / 2));
          for (let i = 1; i <= 19; i++) {
            const m = addMesh(new THREE.BoxGeometry(0.006, 0.014, 0.014).translate(x + 0.043, yr + 0.03, z1 - 0.1 - (i - 1) * 0.02), new THREE.MeshBasicMaterial({ color: LED_OFF }), 'n1', { collide: false, cast: false });
            RO_LED[i] = m;
          }
          addMesh(new THREE.PlaneGeometry(0.4, 0.035).rotateY(Math.PI / 2).translate(x + 0.0415, yr - 0.02, (z0 + z1) / 2), labMat(cabTex(800, 70, (g, W, H) => { g.fillStyle = '#5a5e62'; g.fillRect(0, 0, W, H); g.fillStyle = '#eee'; g.font = 'bold 34px sans-serif'; g.textBaseline = 'middle'; g.fillText('Unipi Patron · RO 1–19', 12, H / 2); })), 'n1', { collide: false, cast: false });
          continue;
        }
        const n = row < 3 ? 10 : row < 5 ? 12 : 0;
        for (let k = 0; k < n; k++) mg(row === 0 ? MAT.steel_grey : modMat, new THREE.BoxGeometry(0.045, 0.09, 0.034).translate(x + 0.0225, yr, z1 - 0.06 - k * 0.04));
      }
    });
  }
  for (const [mat, gs] of MG) addMesh(mergeGeometries(gs), mat, 'n1', { collide: false, cast: false });   // DIN modules: a few draw calls instead of ~200
}
function updateCabinet() {
  const on = {};
  for (const id of LIT_ROOMS) { const c = mainCircuit(id); if (c && LIGHTS[c].ro && roomOn(id)) on[LIGHTS[c].ro] = true; }
  for (const i in RO_LED) RO_LED[i].material.color.setHex(on[i] ? LED_ON : LED_OFF);
  const t = performance.now();
  for (const fa in FA_MOD) FA_MOD[fa].emissiveIntensity = flashFA && flashFA.fa === fa && t < flashFA.until ? 0.9 : 0;
  if (flashFA && t < flashFA.until) setTimeout(() => { updateCabinet(); needsRender = true; }, flashFA.until - t + 20);
}
// ---------------------------------------------------------------- sky (equirect, CPU) + sun position
const SKY_W = 512, SKY_H = 256;
const skyData = new Float32Array(SKY_W * SKY_H * 4);
const skyTex = new THREE.DataTexture(skyData, SKY_W, SKY_H, THREE.RGBAFormat, THREE.FloatType);
skyTex.mapping = THREE.EquirectangularReflectionMapping; skyTex.colorSpace = THREE.LinearSRGBColorSpace; skyTex.magFilter = THREE.LinearFilter; skyTex.minFilter = THREE.LinearFilter; skyTex.generateMipmaps = false;
scene.background = skyTex; scene.environment = skyTex;
scene.fog = new THREE.Fog(0xc8d2dc, 90, 420);
const north = new THREE.Vector3(-Math.sin(SITE.north_deg * Math.PI / 180), 0, -Math.cos(SITE.north_deg * Math.PI / 180));
const east = new THREE.Vector3(Math.cos(SITE.north_deg * Math.PI / 180), 0, -Math.sin(SITE.north_deg * Math.PI / 180));
function sunPosition(date, lat, lon) {
  const rad = Math.PI / 180; const jd = date.getTime() / 86400000 + 2440587.5; const n = jd - 2451545.0;
  const L = (280.460 + 0.9856474 * n) % 360; const g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lam = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad; const eps = (23.439 - 0.0000004 * n) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)); const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24; const lst = (gmst * 15 + lon) * rad; const H = lst - ra;
  const la = lat * rad; const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H));
  return { alt, az: (az + 2 * Math.PI) % (2 * Math.PI) };
}
function pragueOffset(y, m, d) {  // CEST between last Sunday of March and last Sunday of October
  const lastSun = (mm) => { const dt = new Date(Date.UTC(y, mm + 1, 0)); return dt.getUTCDate() - dt.getUTCDay(); };
  const md = m * 100 + d; const s = 2 * 100 + lastSun(2), e = 9 * 100 + lastSun(9);
  return (md >= s && md < e) ? 2 : 1;
}
const sunDir = new THREE.Vector3();
let sunAlt = 0;
function buildSky() {
  const h = Math.max(-0.2, sunAlt); const day = THREE.MathUtils.smoothstep(sunAlt, -0.12, 0.10);
  const zen = new THREE.Color().setRGB(0.10, 0.25, 0.62).lerp(new THREE.Color(0.01, 0.015, 0.04), 1 - day);
  const hor = new THREE.Color().setRGB(0.70, 0.80, 0.92).lerp(new THREE.Color(0.95, 0.55, 0.30), Math.max(0, 1 - Math.abs(sunAlt) / 0.25) * 0.6).lerp(new THREE.Color(0.03, 0.035, 0.06), 1 - day);
  const ground = new THREE.Color(0.20, 0.19, 0.16).multiplyScalar(0.25 + 0.75 * day);
  const I = 1.6 * day + 0.004;
  const d = new THREE.Vector3();
  for (let j = 0; j < SKY_H; j++) {
    const lat = ((j + 0.5) / SKY_H - 0.5) * Math.PI;
    for (let i = 0; i < SKY_W; i++) {
      const lon = ((i + 0.5) / SKY_W - 0.5) * 2 * Math.PI;
      d.set(Math.cos(lon) * Math.cos(lat), Math.sin(lat), Math.sin(lon) * Math.cos(lat));
      let r, g, b;
      if (d.y >= 0) {
        const t = Math.pow(1 - d.y, 3);
        r = zen.r + (hor.r - zen.r) * t; g = zen.g + (hor.g - zen.g) * t; b = zen.b + (hor.b - zen.b) * t;
        const cs = Math.max(0, d.dot(sunDir));
        const glow = Math.pow(cs, 8) * 0.6 + Math.pow(cs, 64) * 1.5;
        const warm = 1 - THREE.MathUtils.smoothstep(sunAlt, 0.0, 0.5);
        r += glow * (1.0); g += glow * (0.85 - 0.3 * warm); b += glow * (0.7 - 0.5 * warm);
      } else { const t = Math.min(1, -d.y * 6); r = hor.r * (1 - t) + ground.r * t; g = hor.g * (1 - t) + ground.g * t; b = hor.b * (1 - t) + ground.b * t; }
      const k = (j * SKY_W + i) * 4; skyData[k] = r * I; skyData[k + 1] = g * I; skyData[k + 2] = b * I; skyData[k + 3] = 1;
    }
  }
  skyTex.needsUpdate = true; skyTex.needsPMREMUpdate = true;
  if (scene.fog) scene.fog.color.setRGB(hor.r * I * 0.9, hor.g * I * 0.9, hor.b * I * 0.9);
}
function seasonOf(day) { if (state.season !== 'auto') return state.season; if (day < 80 || day >= 355) return 'zima'; if (day < 172) return 'jaro'; if (day < 266) return 'leto'; return 'podzim'; }
const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.9, side: THREE.DoubleSide });
function applySeason() {
  const s = seasonOf(state.day);
  const terrain = G.site.getObjectByName('terrain');
  const roofMesh = G.roof.getObjectByName('roof|roof');
  if (s === 'zima') { terrain.material = snowMat; if (roofMesh) roofMesh.material = snowMat; G.site.children.forEach(c => { if (c.material === MAT.gravel || c.material === MAT.pavers || c.material === MAT.grasspav) c.visible = false; }); }
  else { terrain.material = MAT.grass; if (roofMesh) roofMesh.material = MAT.roof; G.site.children.forEach(c => { if (c.material === MAT.gravel || c.material === MAT.pavers || c.material === MAT.grasspav) c.visible = true; }); }
  MAT.grass.color.set(s === 'leto' ? 0xffffff : s === 'jaro' ? 0xf0fff0 : s === 'podzim' ? 0xe6dcc0 : 0xffffff);
  for (const t of trees) {
    t.visible = s !== 'zima';
    t.material.color.set(s === 'jaro' ? (t.material.userData.kind === 'fruit' ? 0xe9eedd : 0x86a84e) : s === 'leto' ? (t.material.userData.kind === 'willow' ? 0x6f8f3a : 0x557f33) : s === 'podzim' ? 0xc07a2c : 0x557f33);
  }
  $('#seasonLabel').textContent = { jaro: 'jaro', leto: 'léto', podzim: 'podzim', zima: 'zima' }[s];
  ptDirty = true; needsRender = true; renderer.shadowMap.needsUpdate = true;
}
function updateSun() {
  const y = 2026; const dt = new Date(Date.UTC(y, 0, 1)); dt.setUTCDate(state.day);
  const m = dt.getUTCMonth(), d = dt.getUTCDate(); const off = pragueOffset(y, m, d);
  const hh = Math.floor(state.hour), mm = Math.round((state.hour - hh) * 60);
  const utc = new Date(Date.UTC(y, m, d, hh - off, mm));
  const sp = sunPosition(utc, SITE.lat, SITE.lon); sunAlt = sp.alt;
  sunDir.copy(north).multiplyScalar(Math.cos(sp.az)).addScaledVector(east, Math.sin(sp.az)).multiplyScalar(Math.cos(sp.alt)); sunDir.y = Math.sin(sp.alt); sunDir.normalize();
  sun.position.copy(sun.target.position).addScaledVector(sunDir, 120);
  const day = THREE.MathUtils.smoothstep(sp.alt, -0.03, 0.12);
  sun.intensity = 3.2 * day; sun.color.setRGB(1, 0.80 + 0.18 * THREE.MathUtils.smoothstep(sp.alt, 0, 0.5), 0.62 + 0.36 * THREE.MathUtils.smoothstep(sp.alt, 0, 0.5));
  sun.castShadow = state.shadows && day > 0.01;
  const night = sp.alt < -0.035;
  isNight = night;
  renderer.shadowMap.needsUpdate = true; needsRender = true;
  updateLights();
  buildSky();
  const ds = utc.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  $('#dateLabel').textContent = new Date(Date.UTC(y, m, d)).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'long' });
  $('#timeLabel').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const azDeg = (sp.az * 180 / Math.PI).toFixed(0), altDeg = (sp.alt * 180 / Math.PI).toFixed(1);
  $('#sunLabel').textContent = `slunce: výška ${altDeg}°, azimut ${azDeg}° ${off === 2 ? '(SELČ)' : '(SEČ)'}`;
  applySeason(); ptDirty = true; needsRender = true;
}

// ---------------------------------------------------------------- labels
for (const r of M.rooms) {
  const el = document.createElement('div'); el.className = 'lbl';
  el.innerHTML = `<b>${r.id}</b> ${r.name}<br><span>${r.area.toFixed(1).replace('.', ',')} m²${r.sv ? ' · sv ' + r.sv : ''}</span>`;
  const o = new CSS2DObject(el); o.position.set(r.x, r.y + 1.2, r.z); o.userData.floor = r.y > 1 ? 2 : 1; G.labels.add(o);
}


// ---------------------------------------------------------------- collision BVH
let collider = null;
function buildCollider() {
  const geos = [];
  scene.updateMatrixWorld(true);
  for (const m of colliders) {
    if (!m.visible) continue; let p = m.parent, vis = true; while (p) { if (!p.visible) { vis = false; break; } p = p.parent; } if (!vis) continue;
    if (m.material && m.material.userData && m.material.userData.isGlass && false) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', m.geometry.attributes.position.clone()); g.applyMatrix4(m.matrixWorld); geos.push(g);
  }
  const merged = mergeGeometries(geos);
  if (collider) collider.geometry.disposeBoundsTree();
  collider = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  merged.computeBoundsTree();
}

// ---------------------------------------------------------------- camera controls (orbit + walk)
const orbit = { target: new THREE.Vector3(9, 2, 5), r: 40, theta: -2.3, phi: 1.05 };
const walk = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, vy: 0, eye: 1.62 };
let lastMove = performance.now();
function applyOrbit() {
  orbit.phi = THREE.MathUtils.clamp(orbit.phi, 0.05, Math.PI * 0.495); orbit.r = THREE.MathUtils.clamp(orbit.r, 1.5, 400);
  const s = Math.sin(orbit.phi);
  if (camera.near !== 0.1) { camera.near = 0.1; camera.updateProjectionMatrix(); }
  camera.position.set(orbit.target.x + orbit.r * s * Math.sin(orbit.theta), orbit.target.y + orbit.r * Math.cos(orbit.phi), orbit.target.z + orbit.r * s * Math.cos(orbit.theta));
  camera.lookAt(orbit.target);
}
// lens as a full-frame focal length (36 mm across the longer side of the screen)
function applyLens() { camera.filmGauge = 36; camera.setFocalLength(state.lens); moved(); }
function applyWalk() {
  if (camera.near !== 0.05) { camera.near = 0.05; camera.updateProjectionMatrix(); }
  camera.position.set(walk.pos.x, walk.pos.y + walk.eye, walk.pos.z);
  const d = new THREE.Vector3(Math.sin(walk.yaw) * Math.cos(walk.pitch), Math.sin(walk.pitch), Math.cos(walk.yaw) * Math.cos(walk.pitch));
  camera.lookAt(camera.position.clone().add(d));
}
let needsRender = true, aeDone = false, labelsDirty = true;
function moved() { if (isNight) assignLights(false); lastMove = performance.now(); ptReset = true; needsRender = true; aeDone = false; labelsDirty = true; }
function rotate(dx, dy) {
  if (state.mode === 'orbit') { orbit.theta -= dx; orbit.phi -= dy; applyOrbit(); }
  else { walk.yaw -= dx; walk.pitch = THREE.MathUtils.clamp(walk.pitch - dy, -1.4, 1.4); applyWalk(); }
  moved();
}
function zoom(f) {
  if (state.mode === 'orbit') { orbit.r *= f; applyOrbit(); }
  else { const d = new THREE.Vector3(Math.sin(walk.yaw), 0, Math.cos(walk.yaw)); stepWalk(d.multiplyScalar((1 - f) * 4)); applyWalk(); }
  moved();
}
function pan(dx, dy) {
  if (state.mode !== 'orbit') return rotate(dx * 0.003, dy * 0.003);
  const k = orbit.r * 0.0016; const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0); const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
  orbit.target.addScaledVector(right, -dx * k).addScaledVector(up, dy * k); applyOrbit(); moved();
}
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoom(Math.exp(e.deltaY * 0.01));            // pinch on trackpad
  else if (e.shiftKey) pan(e.deltaX || 0, e.deltaY || 0);                 // shift + two fingers = pan
  else rotate(e.deltaX * 0.004, e.deltaY * 0.004);                        // two fingers = rotate
}, { passive: false });
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, b: e.button, shift: e.shiftKey, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
  if (drag.b === 2 || drag.shift) pan(dx, -dy); else rotate(dx * 0.005, dy * 0.005);
});
canvas.addEventListener('pointerup', (e) => { const d = drag; drag = null; if (d && d.moved < 4 && d.b === 0) onClick(e); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
const keys = {};
window.addEventListener('keydown', (e) => {
  if (R || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;   // render in progress: controls are locked
  keys[e.code] = true;
  if (e.key === '+' || e.key === '=') zoom(0.85); if (e.key === '-') zoom(1.18);
  if (e.code === 'KeyF') setMode(state.mode === 'orbit' ? 'walk' : 'orbit');
  if (e.code === 'KeyP') setPhoto(!state.photo);
  if ((e.code === 'Space' || e.code === 'KeyE') && state.mode === 'walk') { e.preventDefault(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); const o = aimAt(new THREE.Vector2(0, 0), 2.8); if (o) toggleAnim(o); }
});
// aim at doors / portal / gate / curtains
const aimRay = new THREE.Raycaster();
function shown(m) { for (let p = m; p; p = p.parent) if (!p.visible) return false; return true; }
function aimAt(ndc, maxD) {
  const ms = []; for (const o of ANIM) for (const m of o.meshes) if (shown(m)) ms.push(m);
  if (!ms.length) return null;
  aimRay.setFromCamera(ndc, camera); aimRay.far = maxD; aimRay.firstHitOnly = false;
  const hit = aimRay.intersectObjects(ms, false)[0]; if (!hit) return null;
  aimRay.firstHitOnly = true; const wall = collider && aimRay.intersectObject(collider, false)[0];
  if (wall && wall.distance < hit.distance - 0.12) return null;
  return hit.object.userData.anim || null;
}
const NAMES = { door: ['otevřít dveře', 'zavřít dveře'], portal: ['otevřít portál', 'zavřít portál'], gate: ['otevřít bránu', 'zavřít bránu'], curtain: ['zatáhnout závěs', 'roztáhnout závěs'], cab: ['otevřít rozvaděč', 'zavřít rozvaděč'] };
function toggleAnim(o) {
  if (o.use) { o.use(); updateHint(true); return; }
  setAnim(o, o.target < 0.5);
  if (o.key) { state[o.key] = o.target > 0.5; document.querySelectorAll(`[data-t="${o.key}"]`).forEach(el => { el.checked = state[o.key]; }); }
  updateHint(true);
}
const hintEl = document.createElement('div'); hintEl.id = 'hint'; document.body.appendChild(hintEl);
let hintFor = null;
function updateHint(force) {
  const o = state.mode === 'walk' ? aimAt(new THREE.Vector2(0, 0), 2.8) : null;
  if (o === hintFor && !force) return; hintFor = o;
  hintEl.innerHTML = o ? `<kbd>Mezerník</kbd> ${o.hint ? o.hint() : NAMES[o.kind][o.target > 0.5 ? 1 : 0]}` : '';
  hintEl.classList.toggle('show', !!o);
}
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
const ray = new THREE.Raycaster();
function onClick(e) {
  const rect = canvas.getBoundingClientRect(); const v = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  const o = aimAt(v, state.mode === 'walk' ? 2.8 : 300); if (o) toggleAnim(o);
}
// walking with collisions (BVH shapecast, two spheres)
let WALK_R = 0.15;   // observer body radius (was 0.24 – too fat for the aisles once the furniture is on)
const tmpV = new THREE.Vector3(), tmpS = new THREE.Sphere(), tmpBox = new THREE.Box3();
function pushOut(center, r) {
  tmpS.set(center, r); let hit = false;
  collider.geometry.boundsTree.shapecast({
    intersectsBounds: (b) => b.intersectsSphere(tmpS),
    intersectsTriangle: (tri) => {
      tri.closestPointToPoint(tmpS.center, tmpV); const d = tmpV.distanceTo(tmpS.center);
      if (d < r) { const n = tmpS.center.clone().sub(tmpV); n.y = 0; if (n.lengthSq() < 1e-8) return; n.normalize(); tmpS.center.addScaledVector(n, r - d); hit = true; }
    },
  });
  center.copy(tmpS.center); return hit;
}
function groundAt(p, maxUp = 0.45) {
  ray.set(new THREE.Vector3(p.x, p.y + maxUp + 0.05, p.z), new THREE.Vector3(0, -1, 0)); ray.far = 6; ray.firstHitOnly = true;
  const h = ray.intersectObject(collider, false)[0]; return h ? h.point.y : null;
}
function stepWalk(delta, ghost = false) {
  const p = walk.pos.clone().add(delta);
  if (!ghost) for (const hh of [0.55, 1.25]) { const c = new THREE.Vector3(p.x, p.y + hh, p.z); pushOut(c, WALK_R); p.x = c.x; p.z = c.z; }
  if (!ghost && PORTAL && PORTAL.anim.t < 0.6 && p.z > PORTAL.z0 - 0.2 && p.z < PORTAL.z1 + 0.2 && p.x > PORTAL.x0 && p.x < PORTAL.x1) { p.x = walk.pos.x; p.z = walk.pos.z; }
  const g = groundAt(p);
  if (g !== null && g <= p.y + 0.45) { p.y = g; walk.vy = 0; }
  walk.pos.copy(p);
}
function walkTick(dt) {
  const ghost = !!(keys.ShiftLeft || keys.ShiftRight);   // Shift held: walk through walls, doors and furniture (Petr 2026-12-06); still follows the floor
  const sp = (ghost ? 2.2 : 1.4) * dt;
  const f = new THREE.Vector3(Math.sin(walk.yaw), 0, Math.cos(walk.yaw)), r = new THREE.Vector3(-f.z, 0, f.x);
  const d = new THREE.Vector3();
  if (keys.KeyW || keys.ArrowUp) d.add(f); if (keys.KeyS || keys.ArrowDown) d.sub(f);
  if (keys.KeyA) d.sub(r); if (keys.KeyD) d.add(r);
  if (keys.ArrowLeft) { walk.yaw += 1.6 * dt; moved(); } if (keys.ArrowRight) { walk.yaw -= 1.6 * dt; moved(); }
  if (d.lengthSq() > 0) { stepWalk(d.normalize().multiplyScalar(sp), ghost); moved(); }
  // gravity
  const g = groundAt(walk.pos, 0.45);
  if (g === null || g < walk.pos.y - 0.01) { walk.vy -= 9.8 * dt; walk.pos.y += walk.vy * dt; if (g !== null && walk.pos.y < g) { walk.pos.y = g; walk.vy = 0; } moved(); }
  applyWalk();
}
function orbitTick(dt) {
  const k = 1.4 * dt; let any = false;
  if (keys.ArrowLeft) { orbit.theta += k; any = true; } if (keys.ArrowRight) { orbit.theta -= k; any = true; }
  if (keys.ArrowUp) { orbit.phi -= k * 0.6; any = true; } if (keys.ArrowDown) { orbit.phi += k * 0.6; any = true; }
  const f = new THREE.Vector3(-Math.sin(orbit.theta), 0, -Math.cos(orbit.theta)), r = new THREE.Vector3(-f.z, 0, f.x); const s = orbit.r * 0.6 * dt;
  if (keys.KeyW) { orbit.target.addScaledVector(f, s); any = true; } if (keys.KeyS) { orbit.target.addScaledVector(f, -s); any = true; }
  if (keys.KeyA) { orbit.target.addScaledVector(r, -s); any = true; } if (keys.KeyD) { orbit.target.addScaledVector(r, s); any = true; }
  if (keys.KeyQ) { orbit.target.y -= s * 0.5; any = true; } if (keys.KeyE) { orbit.target.y += s * 0.5; any = true; }
  if (any) { applyOrbit(); moved(); }
}
function setMode(m) {
  if (m === state.mode) return;
  if (m === 'walk') {
    // drop into the scene at the orbit target (ground below it)
    const p = orbit.target.clone(); const g = groundAt(new THREE.Vector3(p.x, Math.max(p.y, 0), p.z), 8);
    walk.pos.set(p.x, g ?? 0, p.z); walk.yaw = orbit.theta + Math.PI; walk.pitch = -0.05;
  } else {
    orbit.target.set(walk.pos.x, walk.pos.y + 1.0, walk.pos.z); orbit.r = 12; orbit.theta = walk.yaw + Math.PI; orbit.phi = 1.1;
  }
  state.mode = m; document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  (m === 'walk' ? applyWalk : applyOrbit)(); moved();
}

// ---------------------------------------------------------------- presets
const PRESETS = [];
const P = (name, o) => PRESETS.push(Object.assign({ name }, o));
P('Ulice – z chodníku', { mode: 'walk', pos: [-6.0, 17.5], look: [9, 2.6, 4.5] });
P('Ulice – nadhled', { mode: 'orbit', target: [9, 2.5, 6], r: 34, theta: -1.95, phi: 1.22 });
P('Vstup a přístřešek', { mode: 'walk', pos: [6.8, 21.0], look: [6.8, 2.0, 10] });
P('Zahrada', { mode: 'walk', pos: [44, 7.5], look: [12, 3, 4.6] });
P('Terasa', { mode: 'walk', pos: [20.6, 8.0], look: [27, 1.2, 2.0] });
P('Terasa – pohled na dům', { mode: 'walk', pos: [27, 6.5], look: [17, 2.0, 4.6] });
P('Ptačí pohled', { mode: 'orbit', target: [22, 0, 8], r: 75, theta: -2.6, phi: 0.75 });
P('Půdorys shora', { mode: 'orbit', target: [9, 0, 5.5], r: 30, theta: 0.0001, phi: 0.06, cut: true });
P('Řez – pohled do 1.NP', { mode: 'orbit', target: [10, 0.5, 5.5], r: 24, theta: -0.55, phi: 0.78, cut: true });
// rooms
const roomView = {
  '1.01': { pos: [5.9, 10.55], look: [7.6, 1.5, 9.4] }, '1.02': { pos: [6.9, 8.6], look: [6.9, 1.4, 4.4] }, '1.03': { pos: [5.0, 6.6], look: [1.0, 1.4, 7.0] },
  '1.04': { pos: [5.0, 3.8], look: [1.0, 1.4, 3.0] }, '1.05': { pos: [7.55, 4.75], look: [7.55, 2.3, 0.9] }, '1.06': { pos: [9.35, 2.9], look: [9.0, 1.4, 1.0] },
  '1.07': { pos: [11.2, 2.9], look: [11.0, 1.4, 1.0] }, '1.08': { pos: [12.7, 2.9], look: [12.6, 1.4, 1.0] }, '1.09': { pos: [12.2, 4.0], look: [18, 1.6, 4.8] },
  '1.10': { pos: [15.6, 8.2], look: [10.6, 1.2, 5.4] }, '1.11': { pos: [7.3, 5.3], look: [8.8, 1.2, 4.9] }, '1.12': { pos: [7.3, 6.45], look: [8.9, 1.2, 6.4] },
  '2.01': { pos: [4.6, 3.3], look: [0.5, 4.6, 3.4] }, '2.02': { pos: [4.9, 4.4], look: [4.6, 4.6, 1.5] }, '2.03': { pos: [5.6, 4.7], look: [12.5, 4.6, 4.7] },
  '2.04': { pos: [8.8, 3.8], look: [9.5, 4.3, 1.5] }, '2.05': { pos: [12.4, 4.6], look: [12.4, 4.8, 1.0] }, '2.06': { pos: [4.6, 6.1], look: [0.5, 4.6, 6.1] },
  '2.07': { pos: [4.4, 6.9], look: [3.0, 4.2, 8.6] }, '2.08': { pos: [9.0, 6.5], look: [7.0, 4.5, 7.5] }, '2.09': { pos: [10.0, 5.9], look: [13.4, 4.7, 7.4] },
};
for (const r of M.rooms.slice().sort((a, b) => a.id.localeCompare(b.id))) { const v = roomView[r.id]; if (v) P(`${r.id} ${r.name}`, { mode: 'walk', pos: v.pos, look: v.look, floorY: r.y, room: true, cut: false }); }
function goPreset(i) {
  const p = PRESETS[i]; if (!p) return;
  if (p.cut !== undefined) { state.cut2 = !!p.cut; syncToggles(); }
  if (p.mode === 'orbit') { state.mode = 'walk'; setMode('orbit'); orbit.target.set(...p.target); orbit.r = p.r; orbit.theta = p.theta; orbit.phi = p.phi; applyOrbit(); }
  else {
    if (state.mode !== 'walk') { state.mode = 'walk'; document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === 'walk')); }
    const y0 = p.floorY ?? 0; const g = groundAt(new THREE.Vector3(p.pos[0], y0 + 0.3, p.pos[1]), 0.6);
    walk.pos.set(p.pos[0], g ?? y0, p.pos[1]); const dx = p.look[0] - p.pos[0], dz = p.look[2] - p.pos[1];
    walk.yaw = Math.atan2(dx, dz); walk.pitch = Math.atan2(p.look[1] - (walk.pos.y + walk.eye), Math.hypot(dx, dz)); applyWalk();
  }
  moved(); $('#preset').value = String(i);
}

// ---------------------------------------------------------------- toggles
let lastShadows = true;
function syncToggles() {
  G.roof.visible = state.roof && !state.cut2; G.roofin.visible = state.roof && !state.cut2;
  G.n2.visible = !state.cut2; G.slab.visible = !state.cut2;
  G.furn.visible = state.furniture; G.labels.visible = state.labels;
  G.labels.children.forEach(o => { o.visible = state.labels && (!state.cut2 || o.userData.floor === 1); });
  G.blinds.visible = true; for (const o of ANIM) if (o.kind === 'blind' || o.kind === 'curtain') setAnim(o, state.blinds);
  G.doors2.visible = !state.cut2;
  renderer.shadowMap.enabled = state.shadows; sun.castShadow = state.shadows && sunAlt > 0;
  if (lastShadows !== state.shadows) { scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); lastShadows = state.shadows; }
  renderer.shadowMap.needsUpdate = true;
  // win group: hide 2.NP windows when cut
  G.win.children.forEach(m => { m.visible = !(state.cut2 && m.geometry.boundingBox?.min.y > C.FL2 - 0.1); });
  if (PORTAL) setAnim(PORTAL.anim, state.portal);
  setAnim(GATE, state.gate);
  document.querySelectorAll('[data-t]').forEach(el => { el.checked = !!state[el.dataset.t]; });
  updateLights();
  buildCollider(); ptDirty = true; moved();
}
// curtains (závěsy) at the panoramic portal O06 and O05
const curtains = [];
function curtain(x0, z0, x1, z1, y0, y1) {
  // two halves anchored at the ends; drawing them = stretching from a 0.45 m bunch to half the width
  const L = Math.hypot(x1 - x0, z1 - z0), half = L / 2, ang = Math.atan2(z1 - z0, x1 - x0);
  const halves = [], meshes = [];
  for (const [ax, az, rot] of [[x0, z0, 0], [x1, z1, Math.PI]]) {
    const g = new THREE.PlaneGeometry(half, y1 - y0, Math.ceil(half / 0.03), 1);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 26) * 0.04);
    g.translate(half / 2, (y0 + y1) / 2, 0);
    const piv = new THREE.Group(); piv.position.set(ax, 0, az); piv.rotation.y = -ang + rot; G.curt.add(piv);
    meshes.push(addMesh(g, 'fabric', piv, { collide: false })); halves.push(piv);
  }
  const k0 = 0.45 / half;
  curtains.push(anim({ kind: 'curtain', meshes, speed: 0.7, apply: (t) => { for (const h of halves) { h.scale.set(k0 + (1 - k0) * t, 1, 1 + 0.6 * (1 - t)); } } }));
}
curtain(17.38, 1.12, 17.38, 8.2, 0.02, 2.75);
curtain(14.75, 8.88, 16.6, 8.88, 0.02, 2.75);
// akustický lamelový obklad (Petr 2026-12-02): severní a jižní stěna jídelny / obýváku od podlahy až k šikmině,
// ořech jako v kuchyni na černé plsti; štít (východ) zůstává bílý. Lamela 27 mm, mezera 13 mm, hloubka 21 + 12 mm
std('felt', { color: 0x151413, roughness: 1.0 });
function lamellas(zFace, dir, xa, xb, holes) {
  const sw = 0.027, gap = 0.013, dp = 0.021, bt = 0.012;
  const top = roofIn(zFace + dir * (bt + dp)), slats = [], back = [];
  const segs = (x0, x1) => {   // free vertical intervals at this column
    let iv = [[0, top]];
    for (const [hx0, hx1, hy0, hy1] of holes) if (x1 > hx0 && x0 < hx1) iv = iv.flatMap(([a, b]) => [[a, Math.min(b, hy0)], [Math.max(a, hy1), b]]).filter(([a, b]) => b - a > 0.01);
    return iv;
  };
  for (let x = xa; x + sw <= xb; x += sw + gap) for (const [a, b] of segs(x, x + sw)) slats.push(boxGeo(sw, b - a, dp, x + sw / 2, (a + b) / 2, zFace + dir * (bt + dp / 2)));
  const cuts = [xa, ...holes.flatMap(h => [h[0], h[1]]), xb].sort((p, q) => p - q);
  for (let i = 0; i < cuts.length - 1; i++) { const x0 = cuts[i], x1 = cuts[i + 1]; if (x1 - x0 < 0.005) continue; for (const [a, b] of segs(x0 + 0.001, x1 - 0.001)) back.push(boxGeo(x1 - x0, b - a, bt, (x0 + x1) / 2, (a + b) / 2, zFace + dir * bt / 2)); }
  addMesh(mergeGeometries(slats), 'walnut', 'n1');
  addMesh(mergeGeometries(back), 'felt', 'n1', { collide: false });
}
{ const o5 = M.windows.find(o => o.id === 'O05');
  lamellas(0.50, 1, 13.67, 17.55, []);
  lamellas(8.82, -1, 13.67, 17.55, [[o5.c - o5.w / 2, o5.c + o5.w / 2, -1, o5.sill + o5.h]]); }
// ... pokračuje po obou šikminách až k hřebeni (Petr: „až úplně nahoru“), kolem komína vynecháno
function slopeLamellas(north, xa, xb, holes) {
  const an = Math.atan(C.TAN), sw = 0.027, gap = 0.013, dp = 0.021, bt = 0.012;
  const zw = north ? 0.50 + bt + dp : 8.82 - bt - dp;
  const zA = north ? zw : C.ZR, zB = north ? C.ZR : zw;
  const ny = -Math.cos(an), nz = (north ? 1 : -1) * Math.sin(an);
  const slats = [], back = [];
  const seg = (x, za, zb, w, off, depth, list) => {
    const L = (zb - za) / Math.cos(an), g = new THREE.BoxGeometry(w, depth, L); g.rotateX(north ? -an : an);
    const zm = (za + zb) / 2; g.translate(x, roofIn(zm) + ny * off, zm + nz * off); list.push(g);
  };
  const ivs = (x0, x1) => { let iv = [[zA, zB]]; for (const [hx0, hx1, hz0, hz1] of holes) if (x1 > hx0 && x0 < hx1) iv = iv.flatMap(([a, b]) => [[a, Math.min(b, hz0)], [Math.max(a, hz1), b]]).filter(([a, b]) => b - a > 0.01); return iv; };
  for (let x = xa; x + sw <= xb; x += sw + gap) for (const [a, b] of ivs(x, x + sw)) seg(x + sw / 2, a, b, sw, bt + dp / 2, dp, slats);
  const cuts = [xa, ...holes.flatMap(h => [h[0], h[1]]), xb].sort((p, q) => p - q);
  for (let i = 0; i < cuts.length - 1; i++) { const x0 = cuts[i], x1 = cuts[i + 1]; if (x1 - x0 < 0.005) continue; for (const [a, b] of ivs(x0 + 0.001, x1 - 0.001)) seg((x0 + x1) / 2, a, b, x1 - x0, bt / 2, bt, back); }
  addMesh(mergeGeometries(slats), 'walnut', 'roofin', { collide: false });
  addMesh(mergeGeometries(back), 'felt', 'roofin', { collide: false });
}
{ const [chx, chz] = M.consts.chimney, r = 0.17;
  slopeLamellas(true, 13.76, 17.55, [[chx - r, chx + r, chz - r, chz + r]]);
  slopeLamellas(false, 13.76, 17.55, []); }
// kleštiny 60/140 (D.3.3: u každé krokve á 915 mm, v obytné místnosti viditelné), výška podle Petra = horní hrana okna O12
{ const o12 = M.windows.find(o => o.id === 'O12'), yk = o12.sill + o12.h, half = (C.RIDGE - C.ROOF_T - yk) / C.TAN + 0.06;
  for (const pt of [911.0, 962.8, 1014.6, 1066.5]) addBox('walnut', 'roofin', 0.06, 0.14, 2 * half, (pt - 93.626) * 0.0176389, yk, C.ZR, 0, { collide: false }); }
for (const m of G.win.children) m.geometry.computeBoundingBox();
// blinds roll down from their head (exterior venetian blinds, VELUX awning, interior blackout)
for (const bm of blindPanels) {
  const pa = bm.geometry.attributes.position, orig = Float32Array.from(pa.array); let ymin = 1e9, ymax = -1e9;
  for (let i = 0; i < pa.count; i++) { ymin = Math.min(ymin, orig[i * 3 + 1]); ymax = Math.max(ymax, orig[i * 3 + 1]); }
  const mid = (ymin + ymax) / 2, hi = [0, 0, 0], lo = [0, 0, 0]; let nh = 0, nl = 0;
  for (let i = 0; i < pa.count; i++) { const v = orig.subarray(i * 3, i * 3 + 3); if (v[1] > mid) { hi[0] += v[0]; hi[1] += v[1]; hi[2] += v[2]; nh++; } else { lo[0] += v[0]; lo[1] += v[1]; lo[2] += v[2]; nl++; } }
  const dl = [0, 1, 2].map(k => hi[k] / nh - lo[k] / nl);
  anim({ kind: 'blind', speed: 0.45, apply: (t) => {
    for (let i = 0; i < pa.count; i++) { const low = orig[i * 3 + 1] <= mid; for (let k = 0; k < 3; k++) pa.array[i * 3 + k] = orig[i * 3 + k] + (low ? dl[k] * (1 - t) : 0); }
    pa.needsUpdate = true; bm.geometry.computeBoundingSphere(); bm.visible = t > 0.01;
  } });
}


// ---------------------------------------------------------------- photo mode (three-gpu-pathtracer) + auto exposure
let pt = null, ptDirty = true, ptReset = true, ptLib = null, ptReady = false;
async function setPhoto(on) {
  state.photo = on; if (on) setRStatus('připravuji výpočet…', 0);
  if (on && !ptLib) {
    try { ptLib = await import('three-gpu-pathtracer'); } catch (e) { console.error(e); setRStatus('fotorealistický výpočet se nepodařilo načíst', 0); state.photo = false; return; }
  }
  if (on && !pt) {
    pt = new ptLib.WebGLPathTracer(renderer); pt.tiles.set(4, 4); pt.bounces = 4; pt.transmissiveBounces = 3; pt.filterGlossyFactor = 0.5; pt.minSamples = 1; pt.fadeDuration = 300; pt.renderDelay = 0; pt.dynamicLowRes = false; pt.textureSize.set(1024, 1024);
    pt._pathTracer.material.setDefine('RANDOM_TYPE', 0);   // the default stratified-list sampler returns a dead sample for ~20 % of pixels on Apple GPUs (ANGLE/Metal): those pixels stay black forever. PCG is fine.
    pt.renderScale = 1 / DPR_FULL;   // trace at 1 px per CSS px (Retina would be 2.25× the work), denoiser hides the softness
    // we put the image on the canvas ourselves (once per finished sample, not after every tile), through the G-buffer denoiser below
    pt.renderToCanvas = false; pt.rasterizeScene = false;
  }
  if (on) oidnInit();
  if (window.FIRE) FIRE.set(state.fire);
  glassForPT(on); leavesForPT(on); ptDirty = true; moved();
}
// ---------------------------------------------------------------- render button: locks the controls, renders at the chosen size, offers a PNG
let R = null;   // { w, h, spp, t0, s0, done }
function fmtDur(sec) { sec = Math.max(0, Math.round(sec)); return sec < 90 ? `${sec} s` : sec < 5400 ? `${Math.round(sec / 60)} min` : `${(sec / 3600).toFixed(1)} h`; }
function setRStatus(t, frac) { $('#rbarText').textContent = t; if (frac !== undefined) $('#rprog i').style.width = `${Math.round(100 * Math.min(1, frac))}%`; }
function startRender() {
  if (R) return;
  const v = +$('#rRes').value, w = v, h = Math.round(v * 9 / 16);
  R = { w, h, spp: +$('#rQ').value, t0: 0, s0: 0, done: false };
  for (const k in keys) keys[k] = false; drag = null;
  document.body.classList.add('rendering'); $('#rClose').textContent = 'Zrušit'; setRStatus('připravuji výpočet…', 0);
  renderer.setPixelRatio(1); dprMoving = false; renderer.setSize(w, h, false); camera.aspect = w / h; applyLens();
  setPhoto(true);
}
function endRender() {
  if (!R) return;
  R = null; document.body.classList.remove('rendering');
  setPhoto(false); renderer.setPixelRatio(DPR_FULL); resize(); moved();
}
function downloadRender() {
  if (!R || !pt || pt.samples < 1) return;
  showPT();   // draw and snapshot in the same task, so the (non-preserved) drawing buffer is still there
  const name = `nemosice77_${($('#preset').selectedOptions[0]?.textContent || 'pohled').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}_${R.w}x${R.h}_${Math.floor(pt.samples)}vz.png`;
  canvas.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }, 'image/png');
}
// crowns use outward 'volume' normals for raster; the path tracer needs true face normals or it shades them black
function leavesForPT(on) {
  for (const t of trees) {
    const g = t.geometry;
    if (on) { if (!g.userData.crownN) g.userData.crownN = g.attributes.normal.array.slice(); g.computeVertexNormals(); }
    else if (g.userData.crownN) { g.attributes.normal.array.set(g.userData.crownN); g.attributes.normal.needsUpdate = true; }
    t.material.vertexColors = !on; t.material.needsUpdate = true;
  }
}
// samples where the image stops visibly changing: sunny exterior converges fast, interiors lit only through windows need many more
const PT_TARGET = () => R ? R.spp : 128;
let ptExposure = 0, ptMeasuredAt = 0, slowFrames = 0, ptFences = [], ptShown = -1;
function showPT() {
  if (OIDN.tex && OIDN.texGen === OIDN.gen) { DN.oidn.uniforms.tO.value = OIDN.tex; DN.oidn.uniforms.k.value = 1 / OIDN.scale; dnPass(DN.oidn, null); return; }
  if (!DN.ready) dnPrepare();
  const W = DN.a.width, H = DN.a.height, px = DN.px;
  px.set(1 / W, 1 / H);
  DN.demod.uniforms.tPT.value = pt.target.texture; DN.demod.uniforms.clampL.value = 12 / Math.max(0.05, renderer.toneMappingExposure);
  dnPass(DN.demod, DN.b);
  DN.vari.uniforms.tIrr.value = DN.b.texture; dnPass(DN.vari, DN.a);
  // à-trous wavelet filter (SVGF-style, spatial only): normal/depth stop it at edges, and the local noise estimate decides how much
  // light detail survives, so it smooths hard at few samples and backs off by itself as the image converges
  // the wide passes (step ≥ 8 px, after the first three have taken out the pixel noise) get a tight light-difference stop,
  // otherwise the ~60 px kernel smears away the soft contact shadows under furniture (Petr 2026-12-06)
  const n = Math.max(1, pt.samples), it = W * H > 3e6 ? 6 : 5, sL0 = THREE.MathUtils.clamp(3 / Math.sqrt(n), 0.1, 1.2), sLw = 0.12;
  let src = DN.a, dst = DN.b;
  for (let i = 0; i < it; i++) { const u = DN.atrous.uniforms; u.tIrr.value = src.texture; u.stepW.value = 1 << i; u.sL.value = i < 3 ? sL0 : Math.min(sL0, sLw); dnPass(DN.atrous, dst); [src, dst] = [dst, src]; }
  DN.final.uniforms.tIrr.value = src.texture;
  dnPass(DN.final, null);
}
// ---------------------------------------------------------------- render denoiser: raster G-buffer (normal+depth, albedo) + edge-aware à-trous
const DN = { ready: false, nd: null, alb: null, a: null, b: null, basic: new Map(), px: new THREE.Vector2() };
const dnScene = new THREE.Scene(), dnCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), dnMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
dnMesh.frustumCulled = false; dnScene.add(dnMesh);
function dnPass(mat, target) { dnMesh.material = mat; renderer.setRenderTarget(target); renderer.render(dnScene, dnCam); renderer.setRenderTarget(null); }
{
  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const q = (u, fs, tm = false) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false, toneMapped: tm, blending: THREE.NoBlending });
  DN.ndMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vP; varying vec2 vUv; void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: '#ifdef ALPHA\nuniform sampler2D map; uniform float cut;\n#endif\nvarying vec3 vP; varying vec2 vUv; void main(){\n#ifdef ALPHA\nif (texture2D(map, vUv).a < cut) discard;\n#endif\nvec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (dot(n, vP) > 0.) n = -n; gl_FragColor = vec4(n, -vP.z); }' });
  DN.ndA = new Map();
  DN.demod = q({ tPT: { value: null }, tAlb: { value: null }, clampL: { value: 10 } },
    'uniform sampler2D tPT, tAlb; uniform float clampL; varying vec2 vUv; void main(){ vec3 c = texture2D(tPT, vUv).rgb; float L = dot(c, vec3(.2126,.7152,.0722)); if (L > clampL) c *= clampL / L; vec3 d = c / max(texture2D(tAlb, vUv).rgb, vec3(0.03)); gl_FragColor = vec4(d, dot(d, vec3(.2126,.7152,.0722))); }');
  // per-pixel noise estimate: luminance variance over a geometry-aware 5×5 neighbourhood (alpha out = variance)
  DN.vari = q({ tIrr: { value: null }, tND: { value: null }, px: { value: DN.px } }, `
    uniform sampler2D tIrr, tND; uniform vec2 px; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tIrr, vUv); vec4 nd = texture2D(tND, vUv);
      if (nd.a <= 0.) { gl_FragColor = vec4(c.rgb, 0.); return; }
      float m1 = 0., m2 = 0., ws = 0.;
      for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
        vec2 uv = vUv + vec2(float(i), float(j)) * px; vec4 qn = texture2D(tND, uv); if (qn.a <= 0.) continue;
        float w = pow(max(0., dot(nd.xyz, qn.xyz)), 32.) * exp(-abs(qn.a - nd.a) / (0.02 * nd.a + 0.002));
        float l = texture2D(tIrr, uv).a; m1 += l * w; m2 += l * l * w; ws += w;
      }
      m1 /= ws; m2 /= ws; gl_FragColor = vec4(c.rgb, max(0., m2 - m1 * m1));
    }`);
  DN.atrous = q({ tIrr: { value: null }, tND: { value: null }, px: { value: DN.px }, stepW: { value: 1 }, sL: { value: 0.5 } }, `
    uniform sampler2D tIrr, tND; uniform vec2 px; uniform float stepW, sL; varying vec2 vUv;
    float lum(vec3 c) { return dot(c, vec3(.2126,.7152,.0722)); }
    void main() {
      vec4 c = texture2D(tIrr, vUv); vec4 nd = texture2D(tND, vUv);
      if (nd.a <= 0.) { gl_FragColor = c; return; }
      vec2 g = 0.5 * vec2(texture2D(tND, vUv + vec2(px.x, 0.)).a - texture2D(tND, vUv - vec2(px.x, 0.)).a, texture2D(tND, vUv + vec2(0., px.y)).a - texture2D(tND, vUv - vec2(0., px.y)).a);
      float lc = lum(c.rgb), sig = max(4. * sqrt(c.a), sL * lc) + 1e-5;   // noise-driven, with a floor that relaxes at few samples
      vec3 sum = vec3(0.); float vs = 0., ws = 0.;
      for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
        vec2 o = vec2(float(i), float(j)) * stepW; vec2 uv = vUv + o * px;
        vec4 qn = texture2D(tND, uv); if (qn.a <= 0.) continue;
        vec4 q = texture2D(tIrr, uv);
        float k = (i == 0 ? 0.375 : abs(i) == 1 ? 0.25 : 0.0625) * (j == 0 ? 0.375 : abs(j) == 1 ? 0.25 : 0.0625);
        float wn = pow(max(0., dot(nd.xyz, qn.xyz)), 128.);
        float wz = exp(-abs(qn.a - nd.a - dot(g, o)) / (abs(dot(g, o)) * 0.5 + 0.004 * nd.a + 0.002));
        float wl = exp(-abs(lum(q.rgb) - lc) / sig);
        float w = k * wn * wz * wl; sum += q.rgb * w; vs += w * w * q.a; ws += w;
      }
      gl_FragColor = ws > 1e-6 ? vec4(sum / ws, vs / (ws * ws)) : c;
    }`);
  DN.oidn = q({ tO: { value: null }, k: { value: 1 } },
    `uniform sampler2D tO; uniform float k; varying vec2 vUv;
    void main() { gl_FragColor = vec4(max(texture2D(tO, vUv).rgb, vec3(0.)) * k, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`, true);
  DN.final = q({ tIrr: { value: null }, tAlb: { value: null }, tND: { value: null }, tPT: { value: null } },
    `uniform sampler2D tIrr, tAlb, tND, tPT; varying vec2 vUv;
    void main() { vec3 c = texture2D(tND, vUv).a > 0. ? texture2D(tIrr, vUv).rgb * max(texture2D(tAlb, vUv).rgb, vec3(0.03)) : texture2D(tPT, vUv).rgb;
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`, true);
}
// ---------------------------------------------------------------- AI denoiser: Intel Open Image Denoise (oidn-web, WebGPU)
// The path tracer is a Monte-Carlo estimate: noise only falls with √samples, and a room lit just by the sky through the windows would need
// thousands of samples to come out clean. OIDN (the denoiser Blender/V-Ray/Corona ship) takes colour + albedo + normal and returns a clean
// image from a few dozen samples. It runs at sample milestones; until the first result (and without WebGPU) the à-trous filter below is shown.
const OIDN = { state: 'idle', unet: null, gen: 0, texGen: -1, tex: null, scale: 1, busy: false, doneAt: 0, abort: null, rt: null };
const OIDN_MILESTONES = [16, 48, 128, 256, 512];
async function oidnInit() {
  if (OIDN.state !== 'idle') return;
  if (!navigator.gpu) { OIDN.state = 'off'; return; }
  OIDN.state = 'loading';
  try {
    const lib = await import('https://cdn.jsdelivr.net/npm/oidn-web@0.5.0/dist/oidn.js');
    OIDN.unet = await lib.initUNetFromURL('https://cdn.jsdelivr.net/npm/oidn-weights@2.3.0-1/rt_hdr_alb_nrm.tza', undefined, { aux: true, hdr: true });
    OIDN.state = 'ready'; console.log('oidn ready', OIDN.unet.getRuntimeInfo().precision);
  } catch (e) { console.warn('oidn unavailable, keeping the à-trous filter', e); OIDN.state = 'off'; }
}
function oidnCancel() { OIDN.gen++; OIDN.doneAt = 0; if (OIDN.abort) { try { OIDN.abort(); } catch (e) {} } OIDN.abort = null; OIDN.busy = false; }
function oidnMaybe(tgt) {
  if (OIDN.state !== 'ready' || OIDN.busy || !pt) return;
  const s = Math.floor(pt.samples);
  const due = s >= tgt ? tgt : OIDN_MILESTONES.filter(m => m < tgt && m <= s).pop() || 0;
  if (due > OIDN.doneAt) oidnRun(due);
}
// albedo + normal for the denoiser at the path tracer's resolution (glass is already hidden in photo mode, so both see what lies behind it)
function oidnAux(w, h) {
  const mk = () => new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, samples: w * h < 3e6 ? 4 : 0, depthBuffer: true });
  if (!OIDN.rt || OIDN.rt.alb.width !== w || OIDN.rt.alb.height !== h) { if (OIDN.rt) { OIDN.rt.alb.dispose(); OIDN.rt.nrm.dispose(); } OIDN.rt = { alb: mk(), nrm: mk() }; }
  const bg = scene.background, fog = scene.fog, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), sh = renderer.shadowMap.autoUpdate;
  scene.background = null; scene.fog = null; renderer.shadowMap.autoUpdate = false;
  const pass = (rt, pick, clear) => { const sw = []; scene.traverseVisible(o => { if (o.isMesh && o.material && !Array.isArray(o.material)) { sw.push([o, o.material]); o.material = pick(o.material); } });
    renderer.setClearColor(clear, 1); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, camera); for (const [o, m] of sw) o.material = m; };
  pass(OIDN.rt.nrm, () => DN.ndMat, 0x000000);
  pass(OIDN.rt.alb, m => { let b = DN.basic.get(m); if (!b) { b = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); DN.basic.set(m, b); }
    b.color.copy(m.color || new THREE.Color(1, 1, 1)); if (b.map !== (m.map || null) || b.vertexColors !== !!m.vertexColors || b.alphaTest !== (m.alphaTest || 0)) { b.map = m.map || null; b.vertexColors = !!m.vertexColors; b.alphaTest = m.alphaTest || 0; b.needsUpdate = true; }
    return b; }, 0xffffff);   // sky: albedo 1 (OIDN's advice for pixels without a surface)
  renderer.setRenderTarget(null); scene.background = bg; scene.fog = fog; renderer.setClearColor(cc, ca); renderer.shadowMap.autoUpdate = sh;
  const alb = new Float32Array(w * h * 4), nrm = new Float32Array(w * h * 4);
  renderer.readRenderTargetPixels(OIDN.rt.alb, 0, 0, w, h, alb); renderer.readRenderTargetPixels(OIDN.rt.nrm, 0, 0, w, h, nrm);
  // a single NaN (degenerate dFdx normal, MSAA-resolved edge) spreads through the U-Net's convolutions into a black blob: sanitise everything
  const c01 = (v) => v > 0 ? (v < 1 ? v : 1) : 0;
  for (let i = 0; i < alb.length; i += 4) {
    alb[i] = c01(alb[i]); alb[i + 1] = c01(alb[i + 1]); alb[i + 2] = c01(alb[i + 2]); alb[i + 3] = 1;
    let x = nrm[i], y = nrm[i + 1], z = nrm[i + 2]; const L = Math.hypot(x, y, z);
    if (L > 1e-4 && L === L) { x /= L; y /= L; z /= L; } else x = y = z = 0;
    nrm[i] = x * 0.5 + 0.5; nrm[i + 1] = y * 0.5 + 0.5; nrm[i + 2] = z * 0.5 + 0.5; nrm[i + 3] = 0;   // oidn-web's GPU input takes normals pre-encoded to [0,1] (its ImageData path divides by 255, OIDN remaps internally)
  }
  return { alb, nrm };
}
function oidnRun(at) {
  const gen = OIDN.gen, w = pt.target.width, h = pt.target.height, unet = OIDN.unet, dev = unet.getDevice();
  OIDN.busy = true;
  const col = new Float32Array(w * h * 4); renderer.readRenderTargetPixels(pt.target, 0, 0, w, h, col);
  // pre-expose to display range (OIDN's HDR model expects ~1 = white) and clip fireflies the way the à-trous demodulation does
  const scale = renderer.toneMappingExposure;
  for (let i = 0; i < col.length; i += 4) { let r = col[i] * scale, g = col[i + 1] * scale, b = col[i + 2] * scale; const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (!(L >= 0)) { r = g = b = 0; } else if (L > 16) { const k = 16 / L; r *= k; g *= k; b *= k; } col[i] = r; col[i + 1] = g; col[i + 2] = b; col[i + 3] = 1; }
  const { alb, nrm } = oidnAux(w, h);
  const buf = (a) => { const b = dev.createBuffer({ size: a.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }); dev.queue.writeBuffer(b, 0, a); return b; };
  const bc = buf(col), ba = buf(alb), bn = buf(nrm), free = () => { bc.destroy(); ba.destroy(); bn.destroy(); };
  const t0 = performance.now();
  OIDN.abort = unet.tileExecute({
    color: { data: bc, width: w, height: h }, albedo: { data: ba, width: w, height: h }, normal: { data: bn, width: w, height: h },
    async done(out) {
      const rb = dev.createBuffer({ size: out.data.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), enc = dev.createCommandEncoder();
      enc.copyBufferToBuffer(out.data, 0, rb, 0, out.data.size); dev.queue.submit([enc.finish()]);
      await rb.mapAsync(GPUMapMode.READ); const px = new Float32Array(rb.getMappedRange().slice(0)); rb.unmap(); rb.destroy(); free();
      if (gen !== OIDN.gen) return;
      if (!OIDN.tex || OIDN.tex.image.width !== w || OIDN.tex.image.height !== h) { if (OIDN.tex) OIDN.tex.dispose(); OIDN.tex = new THREE.DataTexture(px.subarray(0, w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType); OIDN.tex.minFilter = OIDN.tex.magFilter = THREE.LinearFilter; }
      else OIDN.tex.image.data.set(px.subarray(0, w * h * 4));
      OIDN.tex.needsUpdate = true; OIDN.texGen = gen; OIDN.scale = scale; OIDN.doneAt = at; OIDN.busy = false; OIDN.abort = null;
      console.log('oidn', at, 'spp', w + '×' + h, Math.round(performance.now() - t0), 'ms');
      showPT(); ptShown = Math.max(ptShown, 0); needsRender = true;
    },
    error(e) { console.warn('oidn failed', e); free(); if (gen === OIDN.gen) { OIDN.busy = false; OIDN.abort = null; OIDN.state = 'off'; } },
  });
}
// G-buffer for the current camera at the drawing-buffer size: normal + view depth, and unlit albedo (each material drawn as MeshBasic)
function dnPrepare() {
  const sz = renderer.getDrawingBufferSize(new THREE.Vector2()), W = sz.x, H = sz.y;
  const mk = (type, samples = 0) => new THREE.WebGLRenderTarget(W, H, { type, samples, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  if (!DN.a || DN.a.width !== W || DN.a.height !== H) {
    for (const k of ['nd', 'alb', 'a', 'b']) if (DN[k]) DN[k].dispose();
    DN.nd = mk(THREE.FloatType); DN.alb = mk(THREE.HalfFloatType, W * H < 3e6 ? 4 : 0); DN.a = mk(THREE.HalfFloatType); DN.b = mk(THREE.HalfFloatType);
  }
  const bg = scene.background, fog = scene.fog, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), sh = renderer.shadowMap.autoUpdate;
  scene.background = null; scene.fog = null; renderer.setClearColor(0x000000, 0); renderer.shadowMap.autoUpdate = false;
  // normal+depth pass; alpha-tested leaf cards need their own variant or the crowns render as solid blobs
  const swapped = [];
  scene.traverseVisible(o => { if (!o.isMesh || !o.material || Array.isArray(o.material)) return; const m = o.material; let n = DN.ndMat;
    if (m.alphaTest > 0 && m.map) { n = DN.ndA.get(m); if (!n) { n = DN.ndMat.clone(); n.defines = { ALPHA: 1 }; n.uniforms = { map: { value: m.map }, cut: { value: m.alphaTest } }; DN.ndA.set(m, n); } }
    swapped.push([o, m]); o.material = n; });
  renderer.setRenderTarget(DN.nd); renderer.clear(); renderer.render(scene, camera);
  for (const [o, m] of swapped) o.material = m;
  swapped.length = 0;
  scene.traverseVisible(o => { if (!o.isMesh || !o.material || Array.isArray(o.material)) return; const m = o.material; let b = DN.basic.get(m);
    if (!b) { b = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); DN.basic.set(m, b); }
    b.color.copy(m.color || new THREE.Color(1, 1, 1)); if (b.map !== (m.map || null) || b.vertexColors !== !!m.vertexColors || b.alphaTest !== (m.alphaTest || 0)) { b.map = m.map || null; b.vertexColors = !!m.vertexColors; b.alphaTest = m.alphaTest || 0; b.needsUpdate = true; }
    swapped.push([o, m]); o.material = b; });
  renderer.setRenderTarget(DN.alb); renderer.clear(); renderer.render(scene, camera);
  for (const [o, m] of swapped) o.material = m;
  renderer.setRenderTarget(null); scene.background = bg; scene.fog = fog; renderer.setClearColor(cc, ca); renderer.shadowMap.autoUpdate = sh;
  DN.demod.uniforms.tAlb.value = DN.alb.texture; DN.atrous.uniforms.tND.value = DN.nd.texture; DN.vari.uniforms.tND.value = DN.nd.texture;
  Object.assign(DN.final.uniforms, { tAlb: { value: DN.alb.texture }, tND: { value: DN.nd.texture }, tPT: { value: pt.target.texture } });
  DN.final.uniformsNeedUpdate = true; DN.ready = true;
}
// average luminance of the path-traced buffer (downsampled blit to the 64×40 AE target, no tone mapping)
const aeBlit = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { map: { value: null } }, depthTest: false, depthWrite: false, toneMapped: false,
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main(){ vec4 c = vec4(0.); for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) c += texture2D(map, vUv + vec2(float(i), float(j)) / vec2(320., 200.)); gl_FragColor = c / 25.; }' }));
aeBlit.frustumCulled = false; const aeScene = new THREE.Scene(); aeScene.add(aeBlit); const aeCam = new THREE.OrthographicCamera();
function measurePT() {
  aeBlit.material.uniforms.map.value = pt.target.texture;
  const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(aeRT); renderer.render(aeScene, aeCam); renderer.setRenderTarget(null); renderer.toneMapping = tm;
  renderer.readRenderTargetPixels(aeRT, 0, 0, 64, 40, aeBuf);
  // arithmetic mean of luminance clamped at 1.5 (log-average is dragged to zero by the black pixels of a noisy early image; clamp keeps sunlit windows from dominating)
  let s = 0, n = 0; for (let i = 0; i < aeBuf.length; i += 4) { const L = 0.2126 * aeBuf[i] + 0.7152 * aeBuf[i + 1] + 0.0722 * aeBuf[i + 2]; if (L === L) { s += Math.min(L, 1.5); n++; } }
  const key = 0.06 + 0.16 * THREE.MathUtils.smoothstep(sunAlt, -0.10, 0.06), mean = s / Math.max(1, n);
  console.log('pt exposure: mean', mean.toFixed(4), 'samples', pt.samples.toFixed(1));
  return THREE.MathUtils.clamp(key * 1.0 / Math.max(1e-4, mean), 0.05, sunAlt < -0.05 ? 6 : 40);
}
function preparePT() {
  // path tracer cannot render CSS labels; glass already physical
  const t0 = performance.now();
  const ei = scene.environmentIntensity; scene.environmentIntensity = 1;   // raster dims the sky indoors to fake missing GI; the path tracer gets the physical sky
  pt.setScene(scene, camera); scene.environmentIntensity = ei; ptDirty = false; ptReady = true;
  console.log('pathtracer scene', Math.round(performance.now() - t0), 'ms');
}
// auto exposure: log-average luminance of a small linear render
const aeRT = new THREE.WebGLRenderTarget(64, 40, { type: THREE.FloatType });
const aeBuf = new Float32Array(64 * 40 * 4);
let exposure = 1.0, aeTimer = 0;
function measureExposure() {
  const prevTM = renderer.toneMapping; renderer.setRenderTarget(aeRT); renderer.render(scene, camera); renderer.setRenderTarget(null);
  renderer.readRenderTargetPixels(aeRT, 0, 0, 64, 40, aeBuf);
  let s = 0, n = 0; for (let i = 0; i < aeBuf.length; i += 4) { const L = 0.2126 * aeBuf[i] + 0.7152 * aeBuf[i + 1] + 0.0722 * aeBuf[i + 2]; s += Math.log(1e-4 + L); n++; }
  const avg = Math.exp(s / n); const target = THREE.MathUtils.clamp(0.22 / avg, 0.05, 40);
  return target;
}

// ---------------------------------------------------------------- UI
function buildUI() {
  const sel = $('#preset');
  PRESETS.forEach((p, i) => { const o = document.createElement('option'); o.value = i; o.textContent = (p.room ? '🏠 ' : '') + p.name; sel.appendChild(o); });
  sel.onchange = () => goPreset(+sel.value);
  document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  document.querySelectorAll('[data-t]').forEach(el => el.onchange = () => { state[el.dataset.t] = el.checked; if (LCATS.includes(el.dataset.t)) for (const k in OVR) delete OVR[k]; syncToggles(); });
  $('#day').value = state.day; $('#hour').value = state.hour;
  $('#day').oninput = () => { state.day = +$('#day').value; updateSun(); };
  $('#hour').oninput = () => { state.hour = +$('#hour').value; updateSun(); };
  $('#season').onchange = () => { state.season = $('#season').value; applySeason(); };
  $('#renderBtn').onclick = startRender; $('#rDl').onclick = downloadRender;
  $('#rClose').onclick = () => { if (R && !R.done && pt && pt.samples >= 8 && !confirm('Zrušit rozpracovaný render?')) return; endRender(); };
  $('#zin').onclick = () => zoom(0.8); $('#zout').onclick = () => zoom(1.25);
  const lens = $('#lens'); lens.value = String(state.lens); lens.onchange = () => { state.lens = +lens.value; applyLens(); };
  $('#nightBtn').onclick = () => { state.hour = 21.5; $('#hour').value = state.hour; updateSun(); };
  $('#panelToggle').onclick = () => $('#panel').classList.toggle('collapsed');
  $('#helpBtn').onclick = () => $('#help').classList.toggle('show');
}

// ---------------------------------------------------------------- loop
function resize() {
  if (R) return;   // the drawing buffer is the render size until the render is closed
  const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h, false); labelRenderer.setSize(w, h); camera.aspect = w / h; applyLens();
}
window.addEventListener('resize', resize);
let last = performance.now();
const FOOT = M.foot;
let occTimer = 0;
function labelOcclusion() {
  if (!state.labels || !collider) return;
  const cp = camera.position;
  for (const o of G.labels.children) {
    if (!o.visible && !(state.labels && (!state.cut2 || o.userData.floor === 1))) continue;
    const wp = o.position; const dir = wp.clone().sub(cp); const dist = dir.length(); dir.normalize();
    ray.set(cp, dir); ray.far = dist - 0.3; ray.firstHitOnly = true;
    const hit = ray.intersectObject(collider, false)[0];
    const ok = (!hit) && dist < (state.mode === 'walk' ? 14 : 80);
    o.element.style.opacity = ok ? '1' : '0';
  }
}
function indoorFactor() {
  const p = camera.position; if (state.cut2 || !state.roof) return 0;
  const inside = insidePoly(p.x, p.z, FOOT) && p.y < roofIn(p.z) + 0.2 && p.y > -0.2;
  return inside ? 1 : 0;
}
let envK = 1;
function heuristicExposure() {
  const day = THREE.MathUtils.smoothstep(sunAlt, -0.08, 0.15);
  const inside = indoorFactor();
  return THREE.MathUtils.lerp(2.2, 1.0, day) * (inside ? 1.7 : 1.0);
}
let dprMoving = false;
function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = now - last; const dt = Math.min(0.05, rawDt / 1000); last = now;
  const anyKey = Object.values(keys).some(Boolean);
  animTick(dt);
  if (state.fire && !state.photo && state.furniture && window.FIRE && camera.position.distanceToSquared(FIRE.pos) < 400 && FIRE.tick(now)) needsRender = true;
  if (state.mode === 'walk') { if (anyKey || walk.vy !== 0) walkTick(dt); } else if (anyKey) orbitTick(dt);
  const sinceMove = now - lastMove;
  const idle = sinceMove > 700;
  // dynamic resolution: render lighter while moving, sharpen when the camera stops
  if (!R && sinceMove < 120 && !dprMoving && DPR_MOVE < DPR_FULL) { renderer.setPixelRatio(DPR_MOVE); dprMoving = true; needsRender = true; }
  if (!R && sinceMove > 250 && dprMoving) { renderer.setPixelRatio(DPR_FULL); dprMoving = false; needsRender = true; }
  // exposure: cheap heuristic while moving, one measured correction after the camera stops (no GPU stalls during motion)
  let targetE = heuristicExposure();
  if (!aeDone && sinceMove > 350 && !state.photo) { aeMeasured = measureExposure(); aeDone = true; aeAt = [indoorFactor(), state.hour, state.day]; }
  // keep the last measured exposure while the camera moves (the heuristic is far too bright at night, so every move flashed the
  // image bright and back). Fall back to the heuristic only after crossing indoors/outdoors or changing the time.
  const aeValid = aeMeasured && aeAt && aeAt[0] === indoorFactor() && aeAt[1] === state.hour && aeAt[2] === state.day;
  if (aeValid) { const key = 0.06 + 0.16 * THREE.MathUtils.smoothstep(sunAlt, -0.10, 0.06); targetE = Math.min(aeMeasured * key / 0.22, sunAlt < -0.05 ? 6 : 40); }
  if (state.photo && ptExposure) targetE = ptExposure;
  const ek = indoorFactor() ? 0.28 : 0.85; envK += (ek - envK) * Math.min(1, dt * 4); scene.environmentIntensity = envK;
  if (Math.abs(targetE - exposure) > 0.005 || Math.abs(ek - envK) > 0.005) { exposure += (targetE - exposure) * Math.min(1, dt * 5); renderer.toneMappingExposure = exposure; needsRender = true; }
  if (needsRender && state.mode === 'walk') updateHint(); else if (state.mode !== 'walk' && hintFor) updateHint();
  if (labelsDirty && sinceMove > 150) { labelOcclusion(); labelsDirty = false; needsRender = true; }
  if (state.photo && idle && pt) {
    if (ptDirty) { preparePT(); ptReset = true; }
    if (ptReset) { ptShown = -1; const ind = indoorFactor() > 0; pt.renderScale = 1;   // drawing buffer is already exactly the render size
      const px = canvas.width * canvas.height, n = Math.min(64, Math.max(1, Math.ceil(Math.sqrt(px / (ind ? 18000 : 70000))))); pt.tiles.set(n, n);    // M1 Pro, whole-frame: ~2 µs/px/sample indoors, ~0.5 outdoors → ~40 ms tiles. Small tiles cost a lot of fixed overhead each (8×8 tiles were 4× slower)
      pt.updateCamera(); pt.reset(); oidnCancel(); DN.ready = false; ptReset = false; ptExposure = 0; ptMeasuredAt = 0; slowFrames = 0; if (R) R.t0 = 0; }
    const tgt = PT_TARGET();
    if (pt.samples >= tgt) { if (ptShown < tgt) { showPT(); ptShown = tgt; } oidnMaybe(tgt); if (R && !R.done && OIDN.state === 'ready' && OIDN.doneAt < tgt) { setRStatus(`${R.w} × ${R.h} · ${tgt} vzorků · AI odšumění…`, 1); return; } if (R && !R.done) { R.done = true; setRStatus(`hotovo · ${R.w} × ${R.h} · ${tgt} vzorků · ${fmtDur((performance.now() - R.t0) / 1000)}`, 1); $('#rClose').textContent = 'Zavřít'; } return; }   // finished: leave the GPU alone
    // The browser happily queues unlimited GPU work, which is what froze the whole desktop. So: batches of small tiles (~7 ms GPU each),
    // a fence after each batch and at most 2 batches in flight (more tiles per batch barely helped: the fence round trip is the limit).
    const gl = renderer.getContext();
    ptFences = ptFences.filter(f => { const st = gl.clientWaitSync(f, 0, 0); if (st === gl.ALREADY_SIGNALED || st === gl.CONDITION_SATISFIED) { gl.deleteSync(f); return false; } return true; });
    if (ptFences.length >= 1) return;   // one ~40 ms tile in flight: the GPU stays busy but the desktop compositor still gets its turn between tiles
    const per = 1;
    for (let i = 0; i < per && pt.samples < tgt; i++) pt.renderSample();
    // expose for the path-traced image itself (indirect light makes it brighter/darker than the raster estimate)
    for (const at of [2, 16, 100]) if (pt.samples >= at && ptMeasuredAt < at) { ptExposure = measurePT(); ptMeasuredAt = at; if (at === 2) { exposure = ptExposure; renderer.toneMappingExposure = exposure; } }
    if (pt.samples >= 1 && Math.floor(pt.samples) > ptShown) { ptShown = Math.floor(pt.samples); showPT(); }
    oidnMaybe(tgt);
    ptFences.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)); gl.flush();
    if (R) { if (!R.t0 && pt.samples > 0) { R.t0 = performance.now(); R.s0 = pt.samples; }
      const s = pt.samples, el = R.t0 ? (performance.now() - R.t0) / 1000 : 0, rate = el > 3 ? (s - R.s0) / el : 0;
      setRStatus(`${R.w} × ${R.h} · ${Math.floor(s)} / ${tgt} vzorků` + (rate > 0 ? ` · zbývá ~${fmtDur((tgt - s) / rate)}` : ''), s / tgt); }
    $('#labels').style.visibility = 'hidden';
    return;
  }

  if (!needsRender) return;
  needsRender = false;
  renderer.render(scene, camera); $('#labels').style.visibility = 'visible';
  labelRenderer.render(scene, camera);
}
let aeMeasured = 0, aeAt = null;

// ---------------------------------------------------------------- merge static meshes (draw calls: hundreds -> tens)

// ---------------------------------------------------------------- living room 1.09 (Petr 2026-12-02)
// stove (Petr's photo: glass box firebox with glazed sides on a log-store base) at the chimney on the west wall,
// wall-hung TV cabinet + 60" TV to its right (north), L-shaped corner sofa facing the TV in front of the north portal field
{
  const F = 'furn', [cx, cz] = M.consts.chimney, xw = 13.665;          // inner face of the west wall (D.1.9)
  const W = 0.62, D = 0.45, x0 = xw + 0.02, x1 = x0 + D, z0 = cz - W / 2, z1 = cz + W / 2, xc = (x0 + x1) / 2;
  const t = 0.02, yB = 0.52, yF = 1.08;
  // log store base: open front (east)
  addBox('stove', F, D, t, W, xc, t / 2 + 0.03, cz); addBox('stove', F, D, t, W, xc, yB - t / 2, cz);
  addBox('stove', F, D, yB - 0.03, t, xc, (yB + 0.03) / 2, z0 + t / 2); addBox('stove', F, D, yB - 0.03, t, xc, (yB + 0.03) / 2, z1 - t / 2);
  addBox('stove', F, t, yB - 0.03, W, x0 + t / 2, (yB + 0.03) / 2, cz);
  addBox('stove', F, D - 0.04, 0.03, W - 0.02, xc - 0.02, 0.015, cz, 0, { collide: false });   // plinth
  { // stacked split firewood (Petr: the birch stack was too light and too regular): dark bark in three tones, lighter end grain,
    // 5–7-sided split pieces of mixed size and length, each turned and nudged a little
    const lr = (() => { let q = 777; return () => (q = (q * 16807) % 2147483647) / 2147483647; })();
    const bark = [[], [], []], ends = [];
    let yy = 0.05;
    for (let r = 0; r < 5 && yy < yB - 0.08; r++) {
      let zz = z0 + 0.035 + lr() * 0.03, rowH = 0;
      while (true) {
        const rad = 0.032 + lr() * 0.026; if (zz + 2 * rad > z1 - 0.03) break;
        const L = D - 0.07 - lr() * 0.05, seg = 5 + Math.floor(lr() * 3), cy = yy + rad * 0.9 + (lr() - 0.5) * 0.01, cz2 = zz + rad, dx = (lr() - 0.5) * 0.03;
        if (cy + rad > yB - 0.035) break;
        const g = new THREE.CylinderGeometry(rad, rad * (0.92 + lr() * 0.1), L, seg, 1, true); g.rotateY(lr() * 6.28); g.rotateZ(Math.PI / 2); g.translate(xc + dx, cy, cz2); bark[Math.floor(lr() * 3)].push(g);
        const e = new THREE.CircleGeometry(rad * 0.97, seg); e.rotateZ(lr() * 6.28); e.rotateY(Math.PI / 2); e.translate(xc + dx + L / 2 + 0.001, cy, cz2); ends.push(e);
        zz += 2 * rad + 0.004 + lr() * 0.012; rowH = Math.max(rowH, 2 * rad * 0.9);
      }
      yy += rowH * 0.92;
    }
    ['bark0', 'bark1', 'bark2'].forEach((m, k) => { if (bark[k].length) addMesh(mergeGeometries(bark[k]), m, F, { collide: false }); });
    addMesh(mergeGeometries(ends), 'endgrain', F, { collide: false, cast: false });
  }
  // firebox: steel frame, glass front + both sides, fire inside
  const fb = [];
  for (const [zz] of [[z0 + 0.025], [z1 - 0.025]]) for (const xx of [x0 + 0.025, x1 - 0.025]) fb.push(boxGeo(0.05, yF - yB, 0.05, xx, (yB + yF) / 2, zz));
  fb.push(boxGeo(D, 0.07, W, xc, yB + 0.035, cz)); fb.push(boxGeo(D, 0.05, W, xc, yF - 0.025, cz)); fb.push(boxGeo(0.03, yF - yB, W, x0 + 0.015, (yB + yF) / 2, cz));
  addMesh(mergeGeometries(fb), 'stove', F);
  addBox('stove', F, D + 0.04, 0.03, W + 0.04, xc, yF + 0.015, cz);                                       // top plate
  addBox('stove', F, 0.06, 0.012, 0.16, x1 + 0.005, yB + 0.035, cz, 0, { collide: false });              // door handle strip
  const fire = new THREE.MeshStandardMaterial({ map: TEX.fire, emissive: 0xffffff, emissiveMap: TEX.fire, emissiveIntensity: 1.6, roughness: 1, side: THREE.DoubleSide });
  const back = addMesh(quadGeo([x0 + 0.06, yB + 0.08, z0 + 0.05], [x0 + 0.06, yB + 0.08, z1 - 0.05], [x0 + 0.06, yF - 0.07, z1 - 0.05], [x0 + 0.06, yF - 0.07, z0 + 0.05]), fire, F, { collide: false, cast: false });
  back.userData.keep = true;
  // two additive flame sheets in front of the back one, animated in the live view (hidden in the path tracer, which ignores blending)
  const layers = [[0.16, W - 0.16, 0.34], [0.25, W - 0.26, 0.26]].map(([dx, w, h], k) => {
    const tx = TEX.fire.clone(); tx.wrapS = THREE.RepeatWrapping; tx.repeat.set(0.7, 1); tx.offset.x = k * 0.37; tx.needsUpdate = true;
    const mat = new THREE.MeshBasicMaterial({ map: tx, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, opacity: 0.85 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(Math.PI / 2).translate(0, h / 2, 0), mat);
    m.position.set(x0 + dx, yB + 0.09, cz); m.userData.keep = true; m.castShadow = false; G[F].add(m); return m;
  });
  const fireLight = new THREE.PointLight(0xff7a26, 0, 0, 2); fireLight.position.set(xc + 0.10, yB + 0.24, cz); G.lights.add(fireLight);
  const FIRE_I = 5;
  window.FIRE = {
    pos: new THREE.Vector3(xc, yB + 0.2, cz), last: 0,
    set(on) { back.visible = on; for (const m of layers) m.visible = on && !state.photo; MAT.charlog.emissiveIntensity = on ? 0.6 : 0; fire.emissiveIntensity = on ? 1.6 : 0; fireLight.intensity = on ? FIRE_I : 0; },
    tick(now) {   // ~30 fps flicker: light, flame height, drifting texture
      if (now - this.last < 33) return false; this.last = now; const t = now / 1000;
      const f = 0.82 + 0.10 * Math.sin(t * 7.3) + 0.07 * Math.sin(t * 13.7 + 1.3) + 0.06 * (Math.random() - 0.5);
      fireLight.intensity = FIRE_I * f; fire.emissiveIntensity = 1.6 * (0.85 + 0.2 * (f - 0.82));
      layers.forEach((m, k) => { m.scale.y = 0.75 + 0.3 * (0.5 + 0.5 * Math.sin(t * (5.1 + 2.3 * k) + k * 2)) + 0.08 * Math.random(); m.scale.z = 0.95 + 0.06 * Math.sin(t * 3.1 + k);
        m.material.map.offset.x += 0.004 + 0.003 * k; m.material.opacity = 0.65 + 0.3 * f - 0.1 * k; });
      return true;
    },
  };
  { const ch = []; for (const [dz, ry, yy] of [[-0.07, 0.25, 0.10], [0.07, -0.3, 0.10], [0, 0.05, 0.15]]) { const g = new THREE.CylinderGeometry(0.035, 0.04, 0.34, 9); g.rotateX(Math.PI / 2); g.rotateY(ry); g.translate(xc + 0.02, yB + yy, cz + dz); ch.push(g); }
    addMesh(mergeGeometries(ch), 'charlog', F, { collide: false, cast: false }); }
  const gl = [quadGeo([x1 - 0.02, yB + 0.07, z0 + 0.05], [x1 - 0.02, yB + 0.07, z1 - 0.05], [x1 - 0.02, yF - 0.05, z1 - 0.05], [x1 - 0.02, yF - 0.05, z0 + 0.05]),
              quadGeo([x0 + 0.05, yB + 0.07, z0 + 0.01], [x1 - 0.05, yB + 0.07, z0 + 0.01], [x1 - 0.05, yF - 0.05, z0 + 0.01], [x0 + 0.05, yF - 0.05, z0 + 0.01]),
              quadGeo([x0 + 0.05, yB + 0.07, z1 - 0.01], [x1 - 0.05, yB + 0.07, z1 - 0.01], [x1 - 0.05, yF - 0.05, z1 - 0.01], [x0 + 0.05, yF - 0.05, z1 - 0.01])];
  for (const g of gl) windowMeshes.push(addMesh(g, 'glass', F, { cast: false, collide: false }));
  // floor plate in front of the stove (safety zone)
  addBox('counter', F, 0.50, 0.008, W + 0.30, x1 + 0.25, 0.004, cz, 0, { collide: false });

  // TV wall: hung walnut cabinet and 60" TV (1.33 × 0.77 m) right of the stove
  const tz0 = 0.75, tz1 = 2.35, tzc = (tz0 + tz1) / 2;
  addBox('walnut', F, 0.40, 0.36, tz1 - tz0, xw + 0.20, 0.38, tzc);
  addBox('steel_black', F, 0.004, 0.006, tz1 - tz0 - 0.02, xw + 0.402, 0.38, tzc, 0, { collide: false });
  for (const zz of [tz0 + (tz1 - tz0) / 3, tz0 + 2 * (tz1 - tz0) / 3]) addBox('steel_black', F, 0.004, 0.34, 0.004, xw + 0.402, 0.38, zz, 0, { collide: false });
  addBox('tv', F, 0.03, 0.77, 1.33, xw + 0.04, 1.15, tzc);
  addBox('steel_black', F, 0.06, 0.03, 0.80, xw + 0.40, 0.575, tzc, 0, { collide: false });             // soundbar

  // L corner sofa: long part with its back to the north portal field, facing west to the TV; return along the north wall
  const zN = 0.56, sx1 = 17.42, sd = 0.95, sz1 = 3.35, rx0 = 15.25, sh = 0.42, bk = 0.22, bh = 0.82;
  const sx0 = sx1 - sd;
  addBox('sofa', F, sd, sh - 0.10, sz1 - zN, sx1 - sd / 2, 0.06 + (sh - 0.10) / 2, (zN + sz1) / 2);                // long base
  addBox('sofa', F, sx0 - rx0, sh - 0.10, sd, (rx0 + sx0) / 2, 0.06 + (sh - 0.10) / 2, zN + sd / 2);              // return base
  addBox('sofa', F, bk, bh - 0.06, sz1 - zN, sx1 - bk / 2, 0.06 + (bh - 0.06) / 2, (zN + sz1) / 2);                 // back (portal side)
  addBox('sofa', F, sx1 - rx0 - bk, bh - 0.06, bk, (rx0 + sx1 - bk) / 2, 0.06 + (bh - 0.06) / 2, zN + bk / 2);      // back (north wall)
  addBox('sofa', F, sd, 0.62 - 0.06, 0.20, sx1 - sd / 2, 0.06 + 0.28, sz1 - 0.10);                                   // arm (south end)
  addBox('sofa', F, 0.20, 0.62 - 0.06, sd, rx0 + 0.10, 0.06 + 0.28, zN + sd / 2);                                    // arm (west end)
  for (const [a, b] of [[zN + bk, zN + sd], [zN + sd, zN + sd + 0.80], [zN + sd + 0.80, sz1 - 0.20]])                 // seat cushions, long part
    addBox('sofa_cushion', F, sd - bk - 0.02, 0.12, b - a - 0.02, sx0 + (sd - bk) / 2, sh + 0.06 - 0.0, (a + b) / 2, 0, { collide: false });
  for (const [a, b] of [[rx0 + 0.20, rx0 + 0.20 + 0.70], [rx0 + 0.90, sx0]])                                          // seat cushions, return
    addBox('sofa_cushion', F, b - a - 0.02, 0.12, sd - bk - 0.02, (a + b) / 2, sh + 0.06, zN + bk + (sd - bk) / 2, 0, { collide: false });
  for (const zz of [1.35, 2.15, 2.85]) addBox('sofa_cushion', F, 0.16, 0.42, 0.62, sx1 - bk - 0.07, sh + 0.30, zz, -0.0, { collide: false });   // back cushions
  for (const xx of [15.85, 16.25]) addBox('sofa_cushion', F, 0.58, 0.42, 0.16, xx, sh + 0.30, zN + bk + 0.07, 0, { collide: false });
  for (const [xx, zz] of [[sx1 - 0.05, zN + 0.05], [sx1 - 0.05, sz1 - 0.05], [rx0 + 0.05, zN + 0.05], [rx0 + 0.05, zN + sd - 0.05], [sx0 + 0.05, sz1 - 0.05]])
    addBox('steel_black', F, 0.04, 0.06, 0.04, xx, 0.03, zz, 0, { collide: false });                                   // feet
  // round coffee table + rug
  { const g = new THREE.CylinderGeometry(0.42, 0.42, 0.03, 40); g.translate(15.55, 0.40, 2.15); addMesh(g, 'walnut', F);
    const l = new THREE.CylinderGeometry(0.05, 0.08, 0.37, 16); l.translate(15.55, 0.20, 2.15); addMesh(l, 'steel_black', F); }
  // rug 2.0 × 2.2 m, 12 mm pile with rounded corners and a soft rolled edge
  { const W = 2.0, D = 2.2, r = 0.05, cx = 15.7, cz = 2.05, sh = new THREE.Shape(), w2 = W / 2 - 0.006, d2 = D / 2 - 0.006;
    sh.moveTo(-w2 + r, -d2); sh.lineTo(w2 - r, -d2); sh.quadraticCurveTo(w2, -d2, w2, -d2 + r); sh.lineTo(w2, d2 - r); sh.quadraticCurveTo(w2, d2, w2 - r, d2);
    sh.lineTo(-w2 + r, d2); sh.quadraticCurveTo(-w2, d2, -w2, d2 - r); sh.lineTo(-w2, -d2 + r); sh.quadraticCurveTo(-w2, -d2, -w2 + r, -d2);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.002, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.006, bevelSegments: 4, curveSegments: 6 });
    g.rotateX(-Math.PI / 2); g.translate(cx, 0.0055, cz);
    const P = g.attributes.position, uv = new Float32Array(P.count * 2);
    for (let i = 0; i < P.count; i++) { uv[2 * i] = (P.getX(i) - cx + W / 2) / W; uv[2 * i + 1] = (P.getZ(i) - cz + D / 2) / D; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.deleteAttribute('normal');
    addMesh(g, 'rug', F, { collide: false, cast: false }); }
}

// ---------------------------------------------------------------- furniture in the other rooms (Petr 2026-12-04: "nastřel random nábytek")
// dining 1.09, study 1.03, guest room 1.04, WC 1.11 / 2.02, bathrooms 1.12 / 2.04 (designer's layout), kids' rooms 2.01 / 2.06,
// walk-in wardrobe 2.08, bedroom 2.09, bookcase along the bathroom wall of the gallery 2.05 + chaise under the roof window, attic hatch
std('lacquer', { color: 0xeeece7, roughness: 0.45 });
std('linen', { color: 0xf2efe9, roughness: 1.0 });
std('throw', { color: 0x8f7b66, roughness: 1.0 });
std('wool_rug', { color: 0xd7d1c8, map: TEX.rug, roughness: 1.0 }); MAT.wool_rug.userData.ownUV = true;
std('mirror', { color: 0xe4e8ea, roughness: 0.02, metalness: 1.0 });
const BOOKC = [0x7a2e26, 0x2f4b63, 0xc9b48a, 0x3f5a3c, 0x1f1f22, 0xd8d2c4, 0x9a6a3a, 0x5b4a6e];
BOOKC.forEach((c, i) => std('book' + i, { color: c, roughness: 0.85 }));
{
  const F = 'furn', y2 = C.FL2, ceilAt = (z) => Math.min(C.CEIL2, roofIn(z));
  const B = (m, x0, x1, y0, y1, z0, z1, o) => addBox(m, F, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, o);
  const NC = { collide: false };
  const legs = (x0, x1, z0, z1, y0, y1, r = 0.018, ins = 0.05, m = 'steel_black') => { for (const x of [x0 + ins, x1 - ins]) for (const z of [z0 + ins, z1 - ins]) B(m, x - r, x + r, y0, y1, z - r, z + r, NC); };
  const table = (x0, x1, z0, z1, y, h = 0.75, top = 'walnut') => { B(top, x0, x1, y + h - 0.035, y + h, z0, z1); legs(x0, x1, z0, z1, y, y + h - 0.035, 0.02, 0.07); };
  // chair looking along (dx, dz)
  const chair = (x, z, y, dx, dz, m = 'fabric_dark') => {
    B(m, x - 0.22, x + 0.22, y + 0.42, y + 0.47, z - 0.22, z + 0.22); legs(x - 0.22, x + 0.22, z - 0.22, z + 0.22, y, y + 0.42, 0.013, 0.03);
    const bx = x - dx * 0.205, bz = z - dz * 0.205;
    if (Math.abs(dx) > Math.abs(dz)) B(m, bx - 0.02, bx + 0.02, y + 0.47, y + 0.88, z - 0.21, z + 0.21, NC); else B(m, x - 0.21, x + 0.21, y + 0.47, y + 0.88, bz - 0.02, bz + 0.02, NC);
  };
  const officeChair = (x, z, y, dx, dz) => {
    B('fabric_dark', x - 0.24, x + 0.24, y + 0.44, y + 0.52, z - 0.24, z + 0.24, NC);
    addMesh(new THREE.CylinderGeometry(0.025, 0.025, 0.40, 8).translate(x, y + 0.24, z), 'chrome_black', F, NC);
    addMesh(new THREE.CylinderGeometry(0.30, 0.30, 0.03, 5).translate(x, y + 0.05, z), 'chrome_black', F, NC);
    const bx = x - dx * 0.24, bz = z - dz * 0.24;
    if (Math.abs(dx) > Math.abs(dz)) B('fabric_dark', bx - 0.025, bx + 0.025, y + 0.58, y + 1.05, z - 0.22, z + 0.22, NC); else B('fabric_dark', x - 0.22, x + 0.22, y + 0.58, y + 1.05, bz - 0.025, bz + 0.025, NC);
  };
  // wardrobe / cabinet: carcass + door seams on the front ('x+','x-','z+','z-' = direction the front faces)
  const cabinet = (x0, x1, y0, y1, z0, z1, front, m = 'lacquer', doorW = 0.5) => {
    B(m, x0, x1, y0 + 0.06, y1, z0, z1); B('steel_black', x0 + 0.02, x1 - 0.02, y0, y0 + 0.06, z0 + 0.02, z1 - 0.02, NC);
    const alongX = front[0] === 'z', a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1, n = Math.max(1, Math.round((a1 - a0) / doorW));
    const f = front === 'x+' ? x1 : front === 'x-' ? x0 : front === 'z+' ? z1 : z0, s = front[1] === '+' ? 1 : -1;
    for (let i = 1; i < n; i++) { const a = a0 + (a1 - a0) * i / n;
      if (alongX) B('steel_black', a - 0.002, a + 0.002, y0 + 0.08, y1 - 0.02, f + s * 0.001 - 0.002, f + s * 0.001 + 0.002, NC);
      else B('steel_black', f + s * 0.001 - 0.002, f + s * 0.001 + 0.002, y0 + 0.08, y1 - 0.02, a - 0.002, a + 0.002, NC); }
  };
  // bed: head side 'x-','x+','z-','z+'; frame, mattress, duvet, pillows, headboard (hb = headboard height above the floor)
  const bed = (x0, x1, z0, z1, y, head, hb = 0.95, frame = 'fabric_dark') => {
    B(frame, x0, x1, y + 0.08, y + 0.32, z0, z1); legs(x0, x1, z0, z1, y, y + 0.08, 0.025, 0.08, 'walnut');
    B('linen', x0 + 0.03, x1 - 0.03, y + 0.32, y + 0.52, z0 + 0.03, z1 - 0.03, NC);
    const alongX = head[0] === 'x', s = head[1] === '+' ? 1 : -1, L = alongX ? x1 - x0 : z1 - z0, W = alongX ? z1 - z0 : x1 - x0;
    const pt = (u, v) => alongX ? [s > 0 ? x1 - u : x0 + u, z0 + v] : [x0 + v, s > 0 ? z1 - u : z0 + u];   // u from the head, v across
    const rect = (m, u0, u1, v0, v1, ya, yb) => { const [ax, az] = pt(u0, v0), [bx, bz] = pt(u1, v1); B(m, Math.min(ax, bx), Math.max(ax, bx), ya, yb, Math.min(az, bz), Math.max(az, bz), NC); };
    rect('throw', 0.62, L - 0.02, -0.01, W + 0.01, y + 0.52, y + 0.58);                       // duvet
    rect('linen', L - 0.55, L - 0.02, -0.015, W + 0.015, y + 0.585, y + 0.60);               // folded top sheet at the foot
    const np = W > 1.2 ? 2 : 1; for (let i = 0; i < np; i++) rect('linen', 0.08, 0.50, 0.06 + i * (W - 0.12) / np, (i + 1) * (W - 0.12) / np + 0.02, y + 0.52, y + 0.66);
    rect(frame, -0.07, 0.0, 0, W, y + 0.08, y + hb);                                          // headboard
  };
  const rug = (x0, x1, z0, z1, y, m = 'rug') => { const g = new THREE.BoxGeometry(x1 - x0, 0.012, z1 - z0); const uv = g.attributes.uv; g.translate((x0 + x1) / 2, y + 0.006, (z0 + z1) / 2); addMesh(g, m, F, { collide: false, cast: false }); };
  const armchair = (x, z, y, dx, dz, m = 'sofa') => {
    const w = 0.42; B(m, x - w, x + w, y + 0.10, y + 0.42, z - w, z + w);
    const bx = x - dx * (w - 0.09), bz = z - dz * (w - 0.09);
    if (Math.abs(dx) > Math.abs(dz)) { B(m, bx - 0.09, bx + 0.09, y + 0.42, y + 0.82, z - w, z + w, NC); for (const s of [-1, 1]) B(m, x - w, x + w, y + 0.42, y + 0.60, z + s * (w - 0.07) - 0.07, z + s * (w - 0.07) + 0.07, NC); }
    else { B(m, x - w, x + w, y + 0.42, y + 0.82, bz - 0.09, bz + 0.09, NC); for (const s of [-1, 1]) B(m, x + s * (w - 0.07) - 0.07, x + s * (w - 0.07) + 0.07, y + 0.42, y + 0.60, z - w, z + w, NC); }
    legs(x - w, x + w, z - w, z + w, y, y + 0.10, 0.015, 0.05);
  };
  const floorLamp = (x, z, y, h = 1.55) => { addMesh(new THREE.CylinderGeometry(0.012, 0.012, h, 6).translate(x, y + h / 2, z), 'steel_black', F, NC); addMesh(new THREE.CylinderGeometry(0.14, 0.14, 0.02, 20).translate(x, y + 0.01, z), 'steel_black', F, NC);
    addMesh(new THREE.CylinderGeometry(0.10, 0.17, 0.22, 24, 1, true).translate(x, y + h, z), 'linen', F, NC);
    const cat = y > 1 ? 'L2a' : 'L1a'; addMesh(new THREE.SphereGeometry(0.045, 12, 8).translate(x, y + h - 0.03, z), MAT['lamp_' + cat], F, { collide: false, cast: false });
    LSRC.push({ p: new THREE.Vector3(x, y + h - 0.08, z), c: new THREE.Color(0xffc080), i: 4, cat }); };
  // books along a shelf: from a0 to a1 along X (alongX) or Z, standing on yb, max height hmax(a), depth from the back face
  const books = {}; const book = (i, g) => (books[i] = books[i] || []).push(g);
  const fillBooks = (alongX, a0, a1, yb, hmax, back, dir, depth = 0.22) => {
    for (let a = a0 + 0.01; a < a1 - 0.03;) {
      if (rnd() < 0.07) { a += 0.05 + rnd() * 0.12; continue; }   // gaps
      const t = 0.018 + rnd() * 0.035, h = Math.min(hmax(a + t) - 0.015, 0.17 + rnd() * 0.15), d = depth - rnd() * 0.05;
      if (h < 0.12 || a + t > a1) { a += t; continue; }
      const c = back + dir * d / 2;
      book(Math.floor(rnd() * BOOKC.length), alongX ? boxGeo(t - 0.002, h, d, a + t / 2, yb + h / 2, c) : boxGeo(d, h, t - 0.002, c, yb + h / 2, a + t / 2));
      a += t;
    }
  };
  // open bookcase (dividers + shelves, books) against a wall; top follows topAt(a) (sloped ceiling)
  const bookcase = (alongX, a0, a1, wall, dir, y, depth, topAt, bay = 0.8, step = 0.37, m = 'lacquer') => {
    const nb = Math.max(1, Math.round((a1 - a0) / bay)), w = 0.022;
    const P2 = (a, yy0, yy1, aa, d0, d1) => alongX ? B(m, a - aa / 2, a + aa / 2, yy0, yy1, Math.min(wall + dir * d0, wall + dir * d1), Math.max(wall + dir * d0, wall + dir * d1), NC)
                                                  : B(m, Math.min(wall + dir * d0, wall + dir * d1), Math.max(wall + dir * d0, wall + dir * d1), yy0, yy1, a - aa / 2, a + aa / 2, NC);
    for (let i = 0; i <= nb; i++) { const a = a0 + (a1 - a0) * i / nb, t = Math.min(topAt(a - w), topAt(a + w)); if (t > y + 0.1) P2(a, y, t, w, 0, depth); }
    for (let yy = y; yy < y + 3; yy += step) {
      // shelf board where the ceiling is above it
      let s0 = null; const seg = [];
      for (let a = a0; a <= a1 + 1e-6; a += 0.01) { const ok = topAt(a) > yy + 0.06; if (ok && s0 === null) s0 = a; if ((!ok || a > a1 - 0.005) && s0 !== null) { seg.push([s0, Math.min(a, a1)]); s0 = null; } }
      for (const [b0, b1] of seg) { if (b1 - b0 < 0.1) continue; P2((b0 + b1) / 2, yy, yy + 0.022, b1 - b0, 0, depth);
        for (let i = 0; i < nb; i++) { const c0 = Math.max(b0, a0 + (a1 - a0) * i / nb + w / 2), c1 = Math.min(b1, a0 + (a1 - a0) * (i + 1) / nb - w / 2); if (c1 - c0 > 0.1 && rnd() < 0.88) fillBooks(alongX, c0, c1, yy + 0.022, (a) => Math.min(yy + step, topAt(a)) - yy - 0.022, wall, dir); } }
      if (!seg.length) break;
    }
  };
  seed = 4242;

  // ---------- 1.09 dining: walnut table 1.0 × 2.4 m, 8 chairs, pendant above
  table(15.3, 16.3, 5.0, 7.4, 0, 0.75);
  for (const z of [5.5, 6.2, 6.9]) { chair(14.93, z, 0, 1, 0); chair(16.67, z, 0, -1, 0); }
  chair(15.8, 4.63, 0, 0, 1); chair(15.8, 7.77, 0, 0, -1);

  // ---------- 1.03 study: desk under the west window O09b, office chair, bookcase along the north wall, reading corner
  table(0.68, 1.45, 5.55, 7.25, 0, 0.75);
  officeChair(1.80, 6.40, 0, -1, 0);
  B('tv', 0.75, 0.78, 0.95, 1.30, 6.05, 6.65, NC); B('steel_black', 0.80, 0.84, 0.75, 0.95, 6.33, 6.37, NC);   // monitor
  bookcase(true, 1.0, 4.6, 4.76, 1, 0, 0.36, () => 2.10, 0.9);
  armchair(4.75, 8.15, 0, -0.7, -0.7); floorLamp(5.35, 8.50, 0); rug(1.9, 4.4, 5.9, 8.0, 0, 'wool_rug');

  // ---------- 1.04 guest room: double bed (head north), nightstands, wardrobe on the east wall, armchair at the window
  bed(2.2, 3.8, 0.72, 2.74, 0, 'z-', 1.05);
  for (const x0 of [1.62, 3.88]) B('walnut', x0, x0 + 0.48, 0, 0.50, 0.70, 1.12);
  cabinet(5.12, 5.72, 0, 2.30, 0.75, 2.85, 'x-');
  armchair(1.25, 3.85, 0, 0.6, -0.8); floorLamp(0.85, 4.30, 0); rug(1.7, 4.3, 1.6, 3.7, 0, 'wool_rug');

  // ---------- 1.11 WC: wall-hung WC on the east wall, small basin on the north wall
  B('microcement', 9.08, 9.30, 0, 1.15, 5.0, 5.65); B('ceramic', 8.56, 9.08, 0.22, 0.42, 5.14, 5.50); B('ceramic', 8.58, 9.06, 0.42, 0.44, 5.15, 5.49, NC);
  B('ceramic', 8.28, 8.66, 0.78, 0.90, 4.88, 5.14); B('mirror', 8.28, 8.66, 1.05, 1.65, 4.875, 4.885, NC);

  // ---------- 1.12 bathroom: walk-in shower 1200 × 900 in the NE part, walnut vanity with basin on the east wall, mirror
  B('microcement', 9.58, 10.76, 0, 0.02, 4.88, 5.77, NC);
  addMesh(quadGeo([9.58, 0.02, 5.77], [10.25, 0.02, 5.77], [10.25, 2.0, 5.77], [9.58, 2.0, 5.77]), 'glass', F, { cast: false, collide: false });
  B('chrome_black', 10.05, 10.35, 2.15, 2.17, 5.18, 5.48, NC);
  B('walnut', 10.30, 10.76, 0.30, 0.82, 6.0, 6.8); B('ceramic', 10.38, 10.72, 0.82, 0.94, 6.2, 6.6); B('mirror', 10.75, 10.76, 1.05, 1.85, 6.0, 6.8, NC);
  B('chrome_black', 10.70, 10.74, 0.98, 1.10, 6.38, 6.42, NC);

  // ---------- 2.04 bathroom (designer's render): bath with a rounded corner under the roof window, quarter-round shower in the SW corner,
  // walnut on the east wall: tall cabinet (under the slope), double vanity with square basins, bench by the door side; no WC (that is 2.02)
  { const g = roundedBoxGeo(1.70, 0.58, 0.74, 0.30, 1); g.translate(8.16 + 0.85, y2, 1.41 + 0.37); addMesh(g, 'ceramic', F); }
  B('ceramic_in', 8.26, 9.76, y2 + 0.581, y2 + 0.585, 1.51, 2.05, NC);
  B('chrome_black', 9.52, 9.56, y2 + 0.58, y2 + 0.80, 1.43, 1.47, NC);
  B('microcement', 8.15, 9.05, y2, y2 + 0.02, 3.10, 3.99, NC);
  { const g = new THREE.CylinderGeometry(0.90, 0.90, 1.95, 28, 1, true, Math.PI / 2, Math.PI / 2); g.translate(8.145, y2 + 1.0, 3.998); addMesh(g, 'glass', F, { cast: false }); }
  B('chrome_black', 8.15, 8.45, y2 + 2.12, y2 + 2.14, 3.55, 3.85, NC); B('chrome_black', 8.15, 8.17, y2 + 0.9, y2 + 2.12, 3.68, 3.72, NC);
  { const z0 = 1.45, z1 = 2.25, t = (z) => Math.min(y2 + 2.1, ceilAt(z) - 0.03), sh = new THREE.Shape();
    sh.moveTo(z0, y2 + 0.08); sh.lineTo(z1, y2 + 0.08); sh.lineTo(z1, t(z1)); sh.lineTo(z0, t(z0)); sh.lineTo(z0, y2 + 0.08);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.45, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(11.0, 0, 0); addMesh(g, 'walnut', F);
    B('steel_black', 10.57, 10.98, y2, y2 + 0.08, z0 + 0.02, z1 - 0.02, NC); B('steel_black', 10.548, 10.552, y2 + 0.1, t(1.85) - 0.02, 1.849, 1.851, NC); }
  for (const [z0, z1] of [[2.30, 2.92], [2.94, 3.56]]) {
    B('walnut', 10.52, 11.0, y2 + 0.30, y2 + 0.86, z0, z1); B('steel_black', 10.54, 10.98, y2 + 0.28, y2 + 0.30, z0 + 0.02, z1 - 0.02, NC);
    const zc = (z0 + z1) / 2; B('ceramic', 10.56, 10.94, y2 + 0.86, y2 + 0.98, zc - 0.19, zc + 0.19); B('ceramic_in', 10.60, 10.90, y2 + 0.981, y2 + 0.983, zc - 0.15, zc + 0.15, NC);
    B('chrome_black', 10.96, 10.99, y2 + 1.02, y2 + 1.20, zc - 0.015, zc + 0.015, NC); B('chrome_black', 10.86, 10.99, y2 + 1.17, y2 + 1.20, zc - 0.015, zc + 0.015, NC);
  }
  B('mirror', 10.995, 11.0, y2 + 1.25, y2 + 2.10, 2.32, 3.54, NC);
  B('walnut', 10.55, 11.0, y2, y2 + 0.45, 3.62, 3.99);
  rug(9.35, 10.15, 3.35, 3.85, y2, 'wool_rug');

  // ---------- 2.02 WC (north side next to the kids' room 2.01): wall-hung WC on an installation wall at the knee wall, small basin
  B('microcement', 4.92, 5.62, y2, y2 + 1.05, 1.40, 1.60); B('ceramic', 5.09, 5.45, y2 + 0.22, y2 + 0.42, 1.60, 2.14); B('ceramic', 5.10, 5.44, y2 + 0.42, y2 + 0.44, 1.61, 2.13, NC);
  B('ceramic', 5.40, 5.72, y2 + 0.78, y2 + 0.90, 2.55, 2.95); B('mirror', 5.715, 5.72, y2 + 1.05, y2 + 1.75, 2.55, 2.95, NC);

  // ---------- kids' rooms 2.01 / 2.06 (mirrored about the 2.01/2.06 partition): bed under the slope, desk under the west window, wardrobe, low shelf
  for (const [s, zw, kz] of [[1, 3.95, 1.16], [-1, 4.71, 8.16]]) {   // s = +1 for 2.01 (north room), -1 for 2.06
    const o11 = M.windows.find(o => o.id === (s > 0 ? 'O11' : 'O10'));
    const bz0 = s > 0 ? 1.30 : 7.02, bz1 = bz0 + 0.90;
    bed(0.52, 2.57, bz0, bz1, y2, 'x-', 0.85, 'lacquer');
    table(0.52, 1.12, o11.c - 0.65, o11.c + 0.65, y2, 0.75, 'walnut'); chair(1.42, o11.c, y2, -1, 0, 'stool_shell');
    const wz0 = s > 0 ? 4.61 - 0.60 : 4.71, wz1 = wz0 + 0.60;
    cabinet(1.80, 3.45, y2, y2 + 2.2, wz0, wz1, s > 0 ? 'z-' : 'z+');
    const lz0 = s > 0 ? kz + 0.02 : kz - 0.32; cabinet(2.85, 4.55, y2, y2 + 0.55, lz0, lz0 + 0.30, s > 0 ? 'z+' : 'z-', 'walnut', 0.42);
    for (let i = 0; i < 4; i++) B('book' + ((i * 3 + (s > 0 ? 1 : 2)) % 8), 3.0 + i * 0.36, 3.24 + i * 0.36, y2 + 0.55, y2 + 0.67 + 0.05 * (i % 2), lz0 + 0.05, lz0 + 0.25, NC);
    const rc = s > 0 ? 3.0 : 6.3; { const g = new THREE.CylinderGeometry(0.75, 0.75, 0.012, 40); g.translate(2.9, y2 + 0.006, rc); addMesh(g, 'wool_rug', F, { collide: false, cast: false }); }
  }

  // ---------- 2.08 walk-in wardrobe: tall units on the west and north walls, drawers under the slope, pouf
  cabinet(6.04, 6.64, y2, y2 + 2.05, 5.36, 7.0, 'x+');
  cabinet(6.70, 7.95, y2, y2 + 2.20, 5.35, 5.93, 'z+');
  cabinet(6.10, 8.0, y2, y2 + 0.80, 7.45, 7.95, 'z-', 'walnut', 0.48);
  addMesh(new THREE.CylinderGeometry(0.25, 0.25, 0.42, 24).translate(7.25, y2 + 0.21, 6.55), 'throw', F);

  // ---------- 2.09 bedroom: king bed with the head under the slope (plan), nightstands, armchair by the roof window, rug
  bed(11.0, 12.8, 5.84, 7.84, y2, 'z+', 0.90);
  for (const x0 of [10.45, 12.85]) { B('walnut', x0, x0 + 0.48, y2, y2 + 0.45, 7.42, 7.88); addMesh(new THREE.CylinderGeometry(0.07, 0.10, 0.22, 16).translate(x0 + 0.24, y2 + 0.56, 7.65), 'linen', F, NC); }
  armchair(8.95, 6.95, y2, 0.7, -0.7); floorLamp(8.55, 7.45, y2, 1.25); rug(10.6, 13.2, 6.3, 7.6, y2, 'wool_rug');

  // ---------- 2.05 gallery: bookcase along the whole wall shared with the bathroom (x 11.10), top follows the sloped ceiling;
  // chaise longue under the roof window O13c, floor lamp
  bookcase(false, 0.56, 3.96, 11.10, 1, y2, 0.32, (z) => ceilAt(z) - 0.02, 0.85, 0.36);
  { const x0 = 11.86, x1 = 12.58, z0 = 1.25, z1 = 2.90;
    B('sofa', x0, x1, y2 + 0.10, y2 + 0.36, z0, z1); B('sofa_cushion', x0 + 0.03, x1 - 0.03, y2 + 0.36, y2 + 0.46, z0 + 0.45, z1 - 0.02, NC);
    { const g = new THREE.BoxGeometry(x1 - x0, 0.12, 0.62); g.rotateX(0.85); g.translate((x0 + x1) / 2, y2 + 0.58, z0 + 0.30); addMesh(g, 'sofa_cushion', F, NC); }
    legs(x0, x1, z0, z1, y2, y2 + 0.10, 0.015, 0.05); B('throw', x0 + 0.02, x1 - 0.02, y2 + 0.46, y2 + 0.48, z1 - 0.55, z1 - 0.15, NC);
    floorLamp(12.85, 2.95, y2, 1.35); rug(11.6, 12.9, 1.6, 3.4, y2, 'wool_rug'); }

  for (const [i, list] of Object.entries(books)) addMesh(mergeGeometries(list), 'book' + i, F, { collide: false });
}
// attic hatch with folding stairs (D.1.10: "Půdní schody s poklopem 600 × 1000") in the 2.03 ceiling next to the gallery
{ const x0 = 11.90, x1 = 12.50, z0 = 4.07, z1 = 5.07, y = C.CEIL2;
  addBox('wallcap', 'roof', x1 - x0 - 0.02, 0.02, z1 - z0 - 0.02, (x0 + x1) / 2, y - 0.012, (z0 + z1) / 2, 0, { collide: false });
  for (const [sx, sz, cx, cz] of [[x1 - x0 + 0.04, 0.012, (x0 + x1) / 2, z0 - 0.006], [x1 - x0 + 0.04, 0.012, (x0 + x1) / 2, z1 + 0.006], [0.012, z1 - z0, x0 - 0.006, (z0 + z1) / 2], [0.012, z1 - z0, x1 + 0.006, (z0 + z1) / 2]])
    addBox('steel_grey', 'roof', sx, 0.006, sz, cx, y - 0.004, cz, 0, { collide: false });
  addBox('chrome_black', 'roof', 0.05, 0.03, 0.012, (x0 + x1) / 2, y - 0.035, z1 - 0.10, 0, { collide: false }); }

function mergeStatic() {
  const skipGroups = new Set(['blinds', 'gate', 'labels', 'lights', 'portal', 'doors1', 'doors2', 'curt']);
  const keepNames = new Set(['terrain', 'roof|roof', 'pergolaRoof', 'stairs']);
  scene.updateMatrixWorld(true);
  let before = 0, after = 0;
  for (const [gname, grp] of Object.entries(G)) {
    if (skipGroups.has(gname)) continue;
    const buckets = new Map();
    for (const m of [...grp.children]) {
      if (!m.isMesh || keepNames.has(m.name) || m.userData.keep || m.userData.walkOnly) continue;
      const mat = m.material; if (Array.isArray(mat)) continue;
      const g0 = m.geometry; if (!g0.boundingBox) g0.computeBoundingBox();
      const up = gname === 'win' ? (g0.boundingBox.min.y > C.FL2 - 0.1 ? 'u' : 'd') : '';
      const key = mat.uuid + '|' + colliders.includes(m) + '|' + m.castShadow + up;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(m);
    }
    for (const list of buckets.values()) {
      before += list.length;
      if (list.length < 2) { after++; continue; }
      const mat = list[0].material, collide = colliders.includes(list[0]);
      const geos = list.map(m => {
        let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrix);
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', g.attributes.position);
        if (!g.attributes.normal) g.computeVertexNormals();
        out.setAttribute('normal', g.attributes.normal);
        if (mat.map) out.setAttribute('uv', g.attributes.uv || new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        if (mat.vertexColors) out.setAttribute('color', g.attributes.color || new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
        return out;
      });
      const merged = mergeGeometries(geos);
      if (!merged) { after += list.length; continue; }
      merged.computeBoundingBox(); merged.computeBoundingSphere();
      const mm = new THREE.Mesh(merged, mat); mm.castShadow = list[0].castShadow; mm.receiveShadow = true;
      if (mat.userData.kind) mm.userData.kind = mat.userData.kind;
      grp.add(mm); after++;
      for (const m of list) { grp.remove(m); m.geometry.dispose(); const i = colliders.indexOf(m); if (i >= 0) colliders.splice(i, 1); }
      if (collide) colliders.push(mm);
    }
  }
  // trees list now refers to merged canopy meshes
  trees.length = 0; G.trees.children.forEach(m => { if (m.material.userData.kind) trees.push(m); });
  console.log('mergeStatic', before, '->', after);
}
mergeStatic();

// ---------------------------------------------------------------- init
buildUI();
resize();
updateSun();
syncToggles();
goPreset(typeof CFG.startPreset === 'string' ? Math.max(0, PRESETS.findIndex(p => p.name.startsWith(CFG.startPreset))) : (CFG.startPreset ?? 1));
requestAnimationFrame(frame);
window.__api = {
  goPreset, setMode, setPhoto, state, syncToggles, updateSun, PRESETS, camera, orbit, walk, scene,
  set(o) { Object.assign(state, o); syncToggles(); updateSun(); },
  ptBench: (opts = {}) => { const gl = renderer.getContext(); const sync = () => { const px = new Float32Array(4); renderer.readRenderTargetPixels(pt.target, 0, 0, 1, 1, px); };
    if (opts.noLights) { const ls = []; scene.traverse(o => { if (o.isPointLight || o.isSpotLight) ls.push(o); }); ls.forEach(l => l.parent.remove(l)); pt.setScene(scene, camera); }
    if (opts.noTrees) { G.trees.visible = false; G.site.visible = false; G.neigh.visible = false; pt.setScene(scene, camera); }
    Object.assign(pt, opts.pt || {}); if (opts.scale) pt.renderScale = opts.scale; pt.tiles.set(1, 1); pt.reset();
    for (let i = 0; i < 3; i++) pt.renderSample(); sync(); const s0 = pt.samples, t0 = performance.now(); for (let i = 0; i < (opts.n || 8); i++) pt.renderSample(); sync();
    return { msPerSample: Math.round((performance.now() - t0) / (pt.samples - s0)), w: pt.target.width, h: pt.target.height, bounces: pt.bounces }; },
  ptStats: () => { const w = pt.target.width, h = pt.target.height, b = new Float32Array(w * h * 4); renderer.readRenderTargetPixels(pt.target, 0, 0, w, h, b); let nan = 0, zero = 0, inf = 0; for (let i = 0; i < b.length; i += 4) { const v = b[i] + b[i + 1] + b[i + 2]; if (v !== v) nan++; else if (!isFinite(v)) inf++; else if (v === 0) zero++; } return { w, h, nan, inf, zero }; },
  ptObj: () => pt, showPT, OIDN, renderer, startRender, endRender, R: () => R,
  samples: () => pt ? pt.samples : 0, ptTiles: () => pt ? pt.tiles.x : 0, exposure: () => exposure,
  walkR: (r) => { WALK_R = r; },
  switches: () => Object.fromEntries(Object.entries(SW).map(([k, v]) => [k, { ckt: v.ckt, p: v.o.meshes[0].getWorldPosition(new THREE.Vector3()).toArray().map((n) => +n.toFixed(2)) }])),
  press: (room) => pressSwitch(room),
  openCabs: () => { for (const o of ANIM) if (o.kind === 'cab') setAnim(o, true); },
  fov: (f) => { camera.fov = f; camera.updateProjectionMatrix(); moved(); },
  lens: (mm) => { state.lens = mm; applyLens(); },
  view: (t, r, th, ph) => { setMode('orbit'); orbit.target.set(...t); orbit.r = r; orbit.theta = th; orbit.phi = ph; applyOrbit(); moved(); },
  walkAt: (x, z, lx, ly, lz, fy = 0) => { setMode('walk'); walk.pos.set(x, groundAt(new THREE.Vector3(x, fy + 0.3, z), 0.6) ?? fy, z); walk.yaw = Math.atan2(lx - x, lz - z); walk.pitch = Math.atan2(ly - walk.pos.y - 1.62, Math.hypot(lx - x, lz - z)); applyWalk(); moved(); },
  bench: (n = 60) => { const t0 = performance.now(); for (let i = 0; i < n; i++) { orbit.theta += 0.02; applyOrbit(); renderer.render(scene, camera); } const gl = renderer.getContext(); const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const ms = (performance.now() - t0) / n; let me = 0, li = 0; scene.traverse(o => { if (o.isMesh) me++; if (o.isLight) li++; }); return { msPerFrame: +ms.toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, meshes: me, lights: li, programs: renderer.info.programs.length }; },
  walkSim: (legs) => { setMode('walk'); for (const [tx, tz] of legs) { for (let i = 0; i < 400; i++) { const dx = tx - walk.pos.x, dz = tz - walk.pos.z, L = Math.hypot(dx, dz); if (L < 0.05) break; walk.yaw = Math.atan2(dx, dz); stepWalk(new THREE.Vector3(dx / L * 0.03, 0, dz / L * 0.03)); const g = groundAt(walk.pos, 0.45); if (g !== null && g < walk.pos.y) walk.pos.y = g; } } applyWalk(); moved(); return [+walk.pos.x.toFixed(2), +walk.pos.y.toFixed(2), +walk.pos.z.toFixed(2)]; },
  pick: (x, y, z, dx, dy, dz) => { const r = new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, dy, dz).normalize()); r.far = 8; const out = []; scene.traverse(o => { if (o.isMesh && o.visible) for (const h of r.intersectObject(o, false)) out.push({ d: +h.distance.toFixed(2), m: Object.keys(MAT).find(k => MAT[k] === o.material) || o.material.type, g: o.parent && o.parent.name, n: o.name, x: +h.point.x.toFixed(2), y: +h.point.y.toFixed(2), z: +h.point.z.toFixed(2) }); }); return out.sort((a, b) => a.d - b.d).slice(0, 12); },
  ground: (x, y, z) => groundAt(new THREE.Vector3(x, y, z), 0.6),
  clear: (x, z, y = 0) => { const t = {}; let m = 9; for (const hh of [0.55, 1.25]) { collider.geometry.boundsTree.closestPointToPoint(new THREE.Vector3(x, y + hh, z), t); m = Math.min(m, t.distance); } return m; },
  openAll: (v = true) => { for (const o of ANIM) if (o.kind === 'door') { o.t = o.target = v ? 1 : 0; o.apply(ease(o.t)); } buildCollider(); moved(); },
  hits: (x, y, z) => { const r = new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(0, -1, 0)); r.firstHitOnly = false; return r.intersectObject(collider, false).slice(0, 6).map(h => +h.point.y.toFixed(3)); },
  floorMeshes: () => colliders.filter(m => /concrete_polished/.test(m.name)).map(m => ({ n: m.name, v: m.geometry.attributes.position.count, vis: m.visible, par: m.parent.name })),
};
document.body.classList.add('ready');
