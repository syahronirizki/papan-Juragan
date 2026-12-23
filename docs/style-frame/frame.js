// The style frame of phase 04. A sketch to agree on the look; the game's own models are built after approval.
import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import board from '../../spec/board.json';

const INK = '#1B2350';
const ENAMEL = '#F3F7F5';
const LAMP = '#F6B73C';
const KIND_COLOR = { transport: '#1D4E9E', card: '#2F7D4F', tax: '#C4311F', corner: '#1B2350' };
const PATTERNS = { nusa: 'dots', timur: 'waves', kalimantan: 'chevrons', sulawesi: 'diamonds', sumatra: 'steps', jawa: 'kawung', bali: 'checks', jakarta: 'stripes' };

// ---------------------------------------------------------------- Rim patterns

export function rimPattern(ctx, kind, x, y, w, h) {
  // Draws along x in units of h, white on the region colour.
  const n = Math.round(w / h);
  const u = w / n;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = ctx.strokeStyle = 'rgba(255,255,255,.92)';
  ctx.lineWidth = h * 0.13;
  for (let i = 0; i < n; i++) {
    const cx = (i + 0.5) * u;
    const cy = h / 2;
    ctx.beginPath();
    if (kind === 'dots') ctx.arc(cx, cy, h * 0.2, 0, 7), ctx.fill();
    if (kind === 'waves') ctx.moveTo(cx - u / 2, cy), ctx.quadraticCurveTo(cx - u / 4, cy - h * 0.5, cx, cy), ctx.quadraticCurveTo(cx + u / 4, cy + h * 0.5, cx + u / 2, cy), ctx.stroke();
    if (kind === 'chevrons') ctx.moveTo(cx - u * 0.25, h * 0.75), ctx.lineTo(cx, h * 0.28), ctx.lineTo(cx + u * 0.25, h * 0.75), ctx.stroke();
    if (kind === 'diamonds') ctx.moveTo(cx, h * 0.18), ctx.lineTo(cx + u * 0.3, cy), ctx.lineTo(cx, h * 0.82), ctx.lineTo(cx - u * 0.3, cy), ctx.fill();
    if (kind === 'steps') ctx.moveTo(cx - u / 2, h * 0.75), ctx.lineTo(cx - u / 6, h * 0.75), ctx.lineTo(cx - u / 6, h * 0.28), ctx.lineTo(cx + u / 6, h * 0.28), ctx.lineTo(cx + u / 6, h * 0.75), ctx.lineTo(cx + u / 2, h * 0.75), ctx.stroke();
    if (kind === 'kawung') for (let a = 0; a < 4; a++) ctx.beginPath(), ctx.ellipse(cx + Math.cos((a * Math.PI) / 2 + 0.785) * h * 0.2, cy + Math.sin((a * Math.PI) / 2 + 0.785) * h * 0.2, h * 0.19, h * 0.1, (a * Math.PI) / 2 + 0.785, 0, 7), ctx.fill();
    if (kind === 'checks') ctx.fillRect(cx - u / 2, i % 2 ? 0 : h / 2, u, h / 2);
    if (kind === 'stripes') ctx.moveTo(cx - u * 0.2, h * 0.85), ctx.lineTo(cx + u * 0.2, h * 0.15), ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- Tiles

const colorOf = (tile) => (tile.type === 'city' ? board.regions[tile.region].color : KIND_COLOR[tile.type]);

function face(tile, size) {
  const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const ctx = c.getContext('2d');
  const s = size / 512;
  ctx.scale(s, s);
  ctx.fillStyle = ENAMEL;
  ctx.fillRect(0, 0, 512, 512);
  // Enamel is never perfectly even: a faint blue-grey bloom and a few specks.
  const bloom = ctx.createRadialGradient(200, 170, 40, 256, 256, 380);
  bloom.addColorStop(0, 'rgba(255,255,255,.9)');
  bloom.addColorStop(1, 'rgba(170,190,200,.35)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, 512, 512);
  let r = tile.index * 7919 + 13;
  const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  ctx.fillStyle = 'rgba(27,35,80,.28)';
  for (let i = 0; i < 9; i++) ctx.beginPath(), ctx.arc(rnd() * 512, rnd() * 512, 0.8 + rnd() * 1.6, 0, 7), ctx.fill();

  const color = colorOf(tile);
  const band = 46;
  for (let side = 0; side < 4; side++) {
    ctx.save();
    ctx.translate(256, 256);
    ctx.rotate((side * Math.PI) / 2);
    ctx.fillStyle = color;
    ctx.fillRect(-256, -256, 512, band);
    if (tile.type === 'city') rimPattern(ctx, PATTERNS[tile.region], -256 + band, -256 + 4, 512 - 2 * band, band - 8);
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  const words = tile.name.split(' ');
  const lines = tile.name.length > 11 && words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [tile.name];
  let px = lines.length > 1 ? 58 : 84;
  do ctx.font = `${--px}px "Bagel Fat One"`;
  while (Math.max(...lines.map((l) => ctx.measureText(l).width)) > 396);
  const base = tile.price ? 382 : 330;
  lines.forEach((line, i) => ctx.fillText(line, 256, base - (lines.length - 1 - i) * px * 0.95));
  if (tile.price) {
    ctx.font = '700 44px "Plus Jakarta Sans Variable"';
    ctx.fillText(`Rp${tile.price} jt`, 256, 440);
  }
  // A small plain sign where no building will stand.
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineWidth = 14;
  ctx.lineJoin = 'round';
  if (tile.type === 'card') ctx.strokeRect(196, 96, 84, 116), ctx.fillRect(236, 118, 84, 116);
  if (tile.type === 'tax') ctx.beginPath(), ctx.arc(256, 160, 58, 0, 7), ctx.stroke(), (ctx.font = '700 52px "Plus Jakarta Sans Variable"'), ctx.fillText('Rp', 256, 178);
  if (tile.type === 'transport') ctx.beginPath(), ctx.roundRect(166, 110, 180, 90, 22), ctx.fill(), ctx.beginPath(), ctx.arc(206, 212, 22, 0, 7), ctx.arc(306, 212, 22, 0, 7), ctx.fill();
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 16;
  return map;
}

function roundedRect(shape, half, radius) {
  shape.moveTo(-half + radius, -half);
  shape.lineTo(half - radius, -half).quadraticCurveTo(half, -half, half, -half + radius);
  shape.lineTo(half, half - radius).quadraticCurveTo(half, half, half - radius, half);
  shape.lineTo(-half + radius, half).quadraticCurveTo(-half, half, -half, half - radius);
  shape.lineTo(-half, -half + radius).quadraticCurveTo(-half, -half, -half + radius, -half);
  return shape;
}

const enamel = (color, map) => new T.MeshPhysicalMaterial({ color, map, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.7 });
const plain = (color, roughness = 0.75) => new T.MeshStandardMaterial({ color, roughness });

function plate(tile, size = 512) {
  const g = new T.Group();
  const body = new T.Mesh(new RoundedBoxGeometry(0.95, 0.07, 0.95, 4, 0.03), enamel('#ffffff'));
  body.position.y = 0.035;
  const shape = roundedRect(new T.Shape(), 0.44, 0.07);
  const top = new T.ShapeGeometry(shape, 6);
  const uv = top.attributes.uv;
  const pos = top.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 0.88 + 0.5, pos.getY(i) / 0.88 + 0.5);
  const print = new T.Mesh(top, enamel('#ffffff', face(tile, size)));
  print.rotation.x = -Math.PI / 2;
  print.position.y = 0.0725;
  // The rolled edge every enamel plate has.
  const ring = roundedRect(new T.Shape(), 0.462, 0.09);
  ring.holes.push(roundedRect(new T.Path(), 0.436, 0.07));
  const edge = new T.Mesh(new T.ExtrudeGeometry(ring, { depth: 0.012, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.012, bevelSegments: 5, curveSegments: 8 }), enamel(colorOf(tile)));
  edge.rotation.x = -Math.PI / 2;
  edge.position.y = 0.07;
  g.add(body, print, edge);
  return g;
}

function place(object, index) {
  const [side, k] = [Math.floor(index / 9), index % 9];
  const at = [[4.5 - k, 4.5], [-4.5, 4.5 - k], [-4.5 + k, -4.5], [4.5, -4.5 + k]][side];
  object.position.set(at[0], 0, at[1]);
  object.rotation.y = [0, -Math.PI / 2, Math.PI, Math.PI / 2][side];
  return object;
}

// ---------------------------------------------------------------- Buildings. Every opening that glows shares one material.

const glow = new T.MeshStandardMaterial({ color: '#86A9BA', emissive: '#FFAE35', emissiveIntensity: 0, roughness: 0.25 });

function box(g, w, h, d, x, y, z, material, radius = 0.008) {
  const mesh = new T.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 2.1, h / 2.1, d / 2.1)), material);
  mesh.position.set(x, y + h / 2, z);
  g.add(mesh);
  return mesh;
}

function hipRoof(g, w, d, h, y, material, top = 0.25) {
  const geometry = new T.CylinderGeometry(top * Math.SQRT1_2, Math.SQRT1_2, h, 4, 1).rotateY(Math.PI / 4).toNonIndexed();
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry, material);
  mesh.scale.set(w, 1, d);
  mesh.position.y = y + h / 2;
  g.add(mesh);
}

const tileRoof = plain('#A8482E', 0.85);
const timber = plain('#7A4B2A');
const wall = plain('#F4EBD6');

export function building(level, region) {
  const g = new T.Group();
  const accent = plain(board.regions[region].color, 0.55);
  if (level === 1) {
    // Warung: a counter, a shelf of snacks, and an awning bigger than the shop.
    box(g, 0.44, 0.02, 0.32, 0, 0, 0, plain('#B9B2A3'));
    box(g, 0.4, 0.2, 0.02, 0, 0.02, -0.13, timber);
    for (const x of [-0.19, 0.19]) box(g, 0.02, 0.2, 0.24, x, 0.02, -0.02, timber), box(g, 0.014, 0.21, 0.014, x, 0.02, 0.14, timber);
    box(g, 0.36, 0.085, 0.07, 0, 0.02, 0.07, accent);
    box(g, 0.38, 0.012, 0.1, 0, 0.105, 0.075, wall);
    box(g, 0.32, 0.06, 0.012, 0, 0.145, -0.112, glow);
    for (let i = 0; i < 5; i++) {
      const jar = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, 0.034, 10), plain(['#C4311F', LAMP, '#2F7D4F', '#E8743B', '#1D4E9E'][i], 0.4));
      jar.position.set(-0.12 + i * 0.06, 0.134, 0.08);
      g.add(jar);
    }
    for (let i = 0; i < 8; i++) {
      const strip = box(g, 0.0605, 0.012, 0.36, -0.212 + i * 0.0605, 0.225, 0.02, i % 2 ? wall : accent, 0.005);
      strip.rotation.x = 0.24;
    }
  }
  if (level === 2) {
    // Ruko: three narrow shop-houses, each owner with their own paint.
    ['#F4EBD6', '#8FC4B7', '#F2C57C'].forEach((paint, i) => {
      const x = -0.17 + i * 0.17;
      const h = [0.4, 0.45, 0.38][i];
      box(g, 0.165, h, 0.27, x, 0, -0.02, plain(paint));
      box(g, 0.13, 0.095, 0.01, x, 0.01, 0.117, i === 1 ? glow : plain('#8C949C', 0.45));
      box(g, 0.165, 0.045, 0.03, x, 0.125, 0.125, i === 0 ? accent : plain(['#1D4E9E', '#C4311F', '#2F7D4F'][i], 0.5));
      for (const floor of [0.2, 0.3]) for (const dx of [-0.036, 0.036]) box(g, 0.042, 0.062, 0.01, x + dx, floor, 0.116, glow, 0.003);
      const roof = new T.Group();
      hipRoof(roof, 0.18, 0.29, 0.07, h, tileRoof, 0.35);
      roof.position.set(x, 0, -0.02);
      g.add(roof);
    });
  }
  if (level === 3) {
    // Pasar: an open hall under a stacked limasan roof.
    box(g, 0.6, 0.03, 0.4, 0, 0, 0, plain('#B9B2A3'));
    for (let i = 0; i < 6; i++) for (const z of [-0.17, 0.17]) box(g, 0.022, 0.2, 0.022, -0.27 + i * 0.108, 0.03, z, wall);
    for (let i = 0; i < 5; i++) {
      box(g, 0.088, 0.055, 0.08, -0.216 + i * 0.108, 0.03, 0.12, i % 2 ? timber : accent);
      box(g, 0.076, 0.018, 0.066, -0.216 + i * 0.108, 0.085, 0.12, plain(['#E8743B', '#4C8C2B', '#C4311F', LAMP, '#7A4FBF'][i], 0.6), 0.008);
    }
    box(g, 0.5, 0.15, 0.2, 0, 0.03, -0.05, glow);
    hipRoof(g, 0.68, 0.48, 0.12, 0.23, tileRoof, 0.62);
    box(g, 0.38, 0.055, 0.25, 0, 0.345, 0, glow);
    hipRoof(g, 0.47, 0.34, 0.15, 0.4, tileRoof, 0.3);
    box(g, 0.2, 0.055, 0.02, 0, 0.225, 0.235, accent);
  }
  if (level === 4) {
    // Mal: a wide podium, a tower, and the tall sign you can read across the board.
    box(g, 0.68, 0.24, 0.42, 0, 0, 0, plain('#E9EDEE', 0.4), 0.03);
    box(g, 0.34, 0.5, 0.28, -0.12, 0.24, -0.04, plain('#DCE4E8', 0.35), 0.03);
    for (let row = 0; row < 6; row++) for (let col = 0; col < 5; col++) box(g, 0.046, 0.05, 0.01, -0.236 + col * 0.058, 0.275 + row * 0.074, 0.099, glow, 0.004);
    for (let row = 0; row < 6; row++) for (let col = 0; col < 4; col++) box(g, 0.01, 0.05, 0.046, 0.048, 0.275 + row * 0.074, -0.13 + col * 0.058, glow, 0.004);
    for (let i = 0; i < 9; i++) if (i < 3 || i > 5) box(g, 0.055, 0.12, 0.012, -0.276 + i * 0.069, 0.06, 0.208, glow, 0.004);
    const atrium = new T.Mesh(new T.CylinderGeometry(0.115, 0.115, 0.3, 28, 1, false, -Math.PI / 2, Math.PI), glow);
    atrium.scale.set(1.15, 0.72, 0.5);
    atrium.position.set(0, 0.108, 0.205);
    g.add(atrium);
    for (let i = 0; i < 5; i++) box(g, 0.008, 0.216, 0.008, Math.sin((i - 2) * 0.62) * 0.134, 0, 0.205 + Math.cos((i - 2) * 0.62) * 0.059, plain('#E9EDEE', 0.4), 0.002);
    box(g, 0.32, 0.022, 0.11, 0, 0.216, 0.235, accent, 0.01);
    box(g, 0.085, 0.6, 0.075, 0.24, 0.1, 0.1, accent, 0.012);
    for (let i = 0; i < 4; i++) box(g, 0.045, 0.07, 0.01, 0.24, 0.3 + i * 0.095, 0.137, glow, 0.01);
    box(g, 0.09, 0.045, 0.09, -0.18, 0.74, -0.05, plain('#9AA5AB'));
  }
  return g;
}

// ---------------------------------------------------------------- Table, sea, islands, warung things

const ISLANDS = [
  [[95.3, 5.6], [98, 4.2], [100.5, 2], [103.5, -0.8], [106, -3], [105.8, -5.8], [104, -5.6], [101.5, -3], [99, 0.2], [97, 2.8]], // Sumatra
  [[105.3, -6.6], [108.5, -6.4], [111, -6.2], [114.4, -7.6], [114.4, -8.8], [110, -8.2], [106.5, -7.6]], // Jawa
  [[109, 1.5], [111.5, 1], [114, 3], [117, 4.2], [118.8, 1], [116.5, -1.5], [116, -4], [113, -3.4], [110.2, -2.8], [109, -0.5]], // Kalimantan
  [[119.5, 0.6], [121, 1.4], [125, 1.6], [124.4, 0.4], [121.2, 0.2], [121.3, -1], [123.4, -0.9], [122, -2.2], [123, -4.6], [121.6, -4.6], [120.6, -3], [120.4, -5.6], [119.4, -5.4], [119, -2.8]], // Sulawesi
  [[130.8, -0.6], [134, -0.7], [134.8, -2.8], [138, -1.6], [141, -2.6], [141, -9], [138.2, -8.2], [137.6, -5], [133.2, -4], [132, -2.4]], // Papua
  [[114.6, -8.2], [115.7, -8.4], [115.2, -9]],
  [[116, -8.4], [119, -8.4], [118.8, -9.1], [116, -9.1]],
  [[119.9, -8.5], [122.8, -8.3], [122.8, -9], [120, -9]],
  [[123.6, -10.2], [125, -9], [127, -8.5], [125.2, -9.9]],
  [[127.5, 1.8], [128.2, 0.8], [128.2, -0.7], [127.6, -0.2]],
  [[128, -3.1], [130.6, -3.2], [130.4, -3.8], [128, -3.6]],
];
const X = (lon) => (lon - 118) * 0.142;
const Z = (lat) => -(lat + 2.4) * 0.25;

function island(points, grow, depth, y, material) {
  const p = points.map(([lon, lat]) => new T.Vector2(X(lon), -Z(lat)));
  const geometry = new T.ExtrudeGeometry(new T.Shape(p), { depth, bevelEnabled: true, bevelSize: grow, bevelThickness: 0.03, bevelSegments: 1 }).toNonIndexed();
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
}

function wood() {
  const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 });
  const ctx = c.getContext('2d');
  let r = 99;
  const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  for (let plank = 0; plank < 5; plank++) {
    const y = plank * 204.8;
    ctx.fillStyle = `hsl(${22 + rnd() * 5} ${38 + rnd() * 8}% ${25 + rnd() * 6}%)`;
    ctx.fillRect(0, y, 1024, 205);
    for (let i = 0; i < 70; i++) {
      ctx.strokeStyle = `rgba(${rnd() > 0.5 ? '20,8,2' : '190,130,80'},${0.05 + rnd() * 0.1})`;
      ctx.lineWidth = 0.6 + rnd() * 2.4;
      const yy = y + rnd() * 204;
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.bezierCurveTo(340, yy + rnd() * 16 - 8, 680, yy + rnd() * 16 - 8, 1024, yy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(10,4,0,.75)';
    ctx.fillRect(0, y, 1024, 3);
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(3, 3);
  map.anisotropy = 16;
  return map;
}

const glass = new T.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.22, roughness: 0.04, clearcoat: 1, side: T.DoubleSide, depthWrite: false });

function coffee() {
  const g = new T.Group();
  const saucer = new T.Mesh(new T.LatheGeometry([[0, 0.02], [0.45, 0.02], [0.78, 0.13], [0.8, 0.16], [0.76, 0.16], [0.45, 0.06], [0, 0.06]].map(([x, y]) => new T.Vector2(x, y)), 64), enamel(ENAMEL));
  const rim = new T.Mesh(new T.TorusGeometry(0.785, 0.022, 12, 72).rotateX(Math.PI / 2), enamel('#1D4E9E'));
  rim.position.y = 0.15;
  const cup = new T.Mesh(new T.CylinderGeometry(0.42, 0.33, 1.05, 48, 1, true), glass);
  cup.position.y = 0.6;
  const drink = new T.Mesh(new T.CylinderGeometry(0.392, 0.322, 0.8, 48), new T.MeshPhysicalMaterial({ color: '#2A1206', roughness: 0.1, clearcoat: 1 }));
  drink.position.y = 0.48;
  const milk = new T.Mesh(new T.CylinderGeometry(0.326, 0.322, 0.1, 48), plain('#D9B48A', 0.4));
  milk.position.y = 0.13;
  g.add(saucer, rim, milk, drink, cup);
  return g;
}

function jar() {
  const g = new T.Group();
  const body = new T.Mesh(new T.CylinderGeometry(0.62, 0.62, 1.5, 48, 1, true), glass);
  body.position.y = 0.8;
  const lid = new T.Mesh(new T.CylinderGeometry(0.66, 0.66, 0.2, 48), enamel('#C4311F'));
  lid.position.y = 1.62;
  const base = new T.Mesh(new T.CylinderGeometry(0.65, 0.65, 0.12, 48), enamel('#C4311F'));
  base.position.y = 0.06;
  g.add(body, lid, base);
  const chip = new T.TorusKnotGeometry(0.15, 0.04, 40, 6, 2, 5);
  for (let i = 0; i < 26; i++) {
    const cracker = new T.Mesh(chip, plain(i % 4 ? '#F2DDB0' : '#EBC98C', 0.9));
    const a = i * 2.4;
    cracker.position.set(Math.cos(a) * 0.36, 0.25 + (i / 26) * 1.05, Math.sin(a) * 0.36);
    cracker.rotation.set(i, i * 2, i * 3);
    g.add(cracker);
  }
  return g;
}

const lantern = new T.MeshStandardMaterial({ color: '#E9573A', emissive: '#FF5A14', emissiveIntensity: 0.1, roughness: 0.6 });

function nightMarket() {
  const g = new T.Group();
  const lights = [];
  const poles = [[-0.42, -0.42], [0.42, -0.42], [0.42, 0.42], [-0.42, 0.42]];
  poles.forEach(([x, z]) => box(g, 0.022, 0.62, 0.022, x, 0.07, z, timber));
  poles.forEach(([x, z], i) => {
    const [nx, nz] = poles[(i + 1) % 4];
    for (let j = 0; j < 5; j++) {
      const f = j / 5;
      const ball = new T.Mesh(new T.SphereGeometry(0.038, 14, 10), lantern);
      ball.scale.y = 1.2;
      ball.position.set(x + (nx - x) * f, 0.66 - Math.sin(f * Math.PI) * 0.12, z + (nz - z) * f);
      g.add(ball);
    }
  });
  for (const [x, z, color] of [[-0.2, -0.2, '#C4311F'], [0.2, -0.2, '#1D4E9E']]) {
    box(g, 0.24, 0.1, 0.16, x, 0.07, z, timber);
    hipRoof(g.add(new T.Group()).children.at(-1), 0.3, 0.24, 0.09, 0.27, plain(color, 0.6), 0.1);
    g.children.at(-1).position.set(x, 0, z);
    for (const dx of [-0.1, 0.1]) box(g, 0.012, 0.2, 0.012, x + dx, 0.07, z + 0.07, timber);
  }
  for (const [x, z] of [[-0.3, -0.3], [0.3, 0.3]]) {
    const light = new T.PointLight('#FF9B45', 0, 3.4, 1.6);
    light.position.set(x, 0.7, z);
    lights.push(light);
    g.add(light);
  }
  g.lights = lights;
  return g;
}

// ---------------------------------------------------------------- Light. One value from 0 (afternoon) to 1 (night).

const KEYS = [
  { sun: '#FFE0AE', power: 2.5, at: [-7, 8, -5], sky: '#DCEBF2', ground: '#8A5A34', fill: 0.95, back: '#E9C48E', env: 0.55, glow: 0, lamps: 0, exposure: 1 },
  { sun: '#FF8B4E', power: 2.4, at: [-10, 2.9, -2.4], sky: '#9A86BC', ground: '#5B3446', fill: 0.95, back: '#C9695A', env: 0.32, glow: 1.1, lamps: 1, exposure: 1 },
  { sun: '#8EA4F0', power: 1.15, at: [5, 8, 4], sky: '#39458F', ground: '#1A1430', fill: 0.75, back: '#141A3D', env: 0.12, glow: 2.4, lamps: 3.4, exposure: 1.12 },
];

// ---------------------------------------------------------------- Shots

await Promise.all([document.fonts.load('60px "Bagel Fat One"'), document.fonts.load('700 40px "Plus Jakarta Sans Variable"')]);

const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.toneMapping = T.NeutralToneMapping;
const scene = new T.Scene();
scene.environment = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

const sun = new T.DirectionalLight();
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 3;
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 40 });
const hemi = new T.HemisphereLight();
scene.add(sun, hemi);

const world = new T.Group();
const table = new T.Mesh(new T.PlaneGeometry(60, 60), new T.MeshStandardMaterial({ map: wood(), roughness: 0.55 }));
table.rotation.x = -Math.PI / 2;
table.position.y = -0.16;
const tray = new T.Mesh(new RoundedBoxGeometry(10.3, 0.16, 10.3, 4, 0.07), plain('#5A3420', 0.5));
tray.position.y = -0.08;
const sea = new T.Mesh(new RoundedBoxGeometry(7.85, 0.09, 7.85, 4, 0.04), new T.MeshPhysicalMaterial({ color: '#2B8296', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 }));
sea.position.y = 0.03;
world.add(table, tray, sea);
const [sand, land, peak] = [plain('#E8D3A2', 0.9), plain('#5E9A55', 0.9), plain('#4B7F4B', 0.9)];
land.flatShading = sand.flatShading = peak.flatShading = true;
const map = new T.Group();
map.rotation.y = Math.PI; // right way up from the side the camera is on
world.add(map);
ISLANDS.forEach((points) => map.add(island(points, 0.1, 0.01, 0.055, sand), island(points, 0.015, 0.06, 0.09, land)));
for (const [lon, lat, s] of [[98.5, 2.5, 1], [101, -1.2, 1.2], [103, -3.6, 1], [107.5, -7.2, 0.9], [110.5, -7.4, 1.1], [113, -8, 1], [113.5, 0.5, 1.2], [115.5, 1.5, 1], [120, -2.6, 1], [136, -3.8, 1.5], [139, -4.6, 1.3], [115.2, -8.5, 0.7]]) {
  const cone = new T.Mesh(new T.ConeGeometry(0.17 * s, 0.26 * s, 6), peak);
  cone.position.set(X(lon), 0.2 + 0.1 * s, Z(lat));
  map.add(cone);
}
for (const tile of board.tiles) world.add(place(plate(tile), tile.index));
for (const [index, level] of [[10, 1], [11, 1], [13, 2], [15, 3], [16, 4], [17, 3], [19, 2], [20, 3], [22, 4], [24, 1], [25, 2], [26, 2], [28, 1]]) {
  const g = new T.Group();
  const b = building(level, board.tiles[index].region);
  b.position.set(0, 0.075, -0.14);
  g.add(b);
  world.add(place(g, index));
}
const market = nightMarket();
world.add(place(market, 18));
const cup = coffee();
cup.position.set(-0.9, -0.16, -6.75);
const crackers = jar();
crackers.position.set(-6.9, -0.16, 2.2);
world.add(cup, crackers);

const studio = new T.Group();
const cloth = new T.Mesh(new T.PlaneGeometry(60, 60), table.material);
cloth.rotation.x = -Math.PI / 2;
studio.add(cloth);
const hero = plate(board.tiles[26], 1024);
hero.position.set(-20, 0, 0);
studio.add(hero);
[1, 2, 3, 4].forEach((level) => {
  const g = new T.Group();
  const tile = plate(board.tiles[[1, 13, 20, 35][level - 1]], 1024);
  const b = building(level, board.tiles[[1, 13, 20, 35][level - 1]].region);
  b.position.set(0, 0.075, -0.14);
  g.add(tile, b);
  g.position.x = (level - 2.5) * 1.08;
  studio.add(g);
});
scene.add(world, studio);
scene.traverse((o) => {
  if (o.isMesh) o.castShadow = o.receiveShadow = o.material !== glass;
});

function shoot(id, group, time, position, target, fov) {
  const canvas = document.getElementById(id);
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  Object.assign(canvas, { width: w * 2, height: h * 2 });
  world.visible = group === world;
  studio.visible = group === studio;
  const key = KEYS[time];
  sun.color.set(key.sun);
  sun.intensity = key.power;
  sun.position.set(...key.at);
  if (group === studio) sun.position.set(-4 + target[0], 7, 5), sun.target.position.set(target[0], 0, 0);
  else sun.target.position.set(0, 0, 0);
  sun.target.updateMatrixWorld();
  hemi.color.set(key.sky);
  hemi.groundColor.set(key.ground);
  hemi.intensity = key.fill;
  scene.environmentIntensity = key.env;
  scene.background = new T.Color(key.back);
  scene.fog = group === world ? new T.Fog(key.back, 13, 30) : null;
  glow.emissiveIntensity = key.glow;
  lantern.emissiveIntensity = 0.05 + key.glow * 0.45;
  market.lights.forEach((light) => (light.intensity = key.lamps));
  renderer.toneMappingExposure = key.exposure;
  renderer.setSize(w * 2, h * 2, false);
  const camera = new T.PerspectiveCamera(fov, w / h, 0.1, 80);
  camera.position.set(...position);
  camera.lookAt(...target);
  renderer.render(scene, camera);
  canvas.getContext('2d').drawImage(renderer.domElement, 0, 0);
}

[0, 1, 2].forEach((time) => shoot(`time-${time}`, world, time, [-7.9, 5.9, -10.6], [-2.1, 0, -2.6], 38));
shoot('tile', studio, 0, [-20 + 0.42, 1.12, 1.28], [-20, 0.02, 0.03], 38);
shoot('buildings', studio, 0, [0, 2.5, 4.3], [0, 0.22, 0], 31);

for (const [region, { name, color }] of Object.entries(board.regions)) {
  const item = document.createElement('li');
  const canvas = Object.assign(document.createElement('canvas'), { width: 360, height: 56 });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 360, 56);
  rimPattern(ctx, PATTERNS[region], 0, 5, 360, 46);
  item.append(canvas, name);
  document.getElementById('rims').append(item);
}
document.body.dataset.ready = 'yes';
