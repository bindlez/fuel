// Generates the PNG app icons from code: no image dependencies, no binary assets in git.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const OUT = new URL('../public/icons/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const BG = [11, 13, 15];
const LIME = [198, 242, 78];
const TRACK = [35, 42, 46];

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, draw) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const px = draw((x + 0.5) / size, (y + 0.5) / size) || BG;
      const o = row + 1 + x * 4;
      raw[o] = px[0];
      raw[o + 1] = px[1];
      raw[o + 2] = px[2];
      raw[o + 3] = px[3] === undefined ? 255 : px[3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const mix = (a, b, t) => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

// Anti-aliased alpha coverage from a signed distance in unit space.
const cov = (d, feather) => Math.max(0, Math.min(1, 0.5 - d / feather));

function mark({ bleed = false, radius = 0.22, scale = 1 } = {}) {
  const cx = 0.5;
  const cy = 0.5;
  const rMid = 0.295 * scale;
  const w = 0.105 * scale;
  const start = -Math.PI / 2;
  const sweep = Math.PI * 1.55;
  const dotA = start + sweep;
  const dotX = cx + Math.cos(dotA) * rMid;
  const dotY = cy + Math.sin(dotA) * rMid;
  return (u, v) => {
    const dx = u - cx;
    const dy = v - cy;
    const dist = Math.hypot(dx, dy);
    let a = 0;
    if (bleed) {
      a = 1;
    } else {
      // rounded square mask
      const qx = Math.abs(dx) - (0.5 - radius);
      const qy = Math.abs(dy) - (0.5 - radius);
      const sdf =
        Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius / 2;
      a = cov(sdf, 0.006);
    }
    if (a <= 0) return [0, 0, 0, 0];

    // ring
    let angle = Math.atan2(dy, dx) - start;
    while (angle < 0) angle += Math.PI * 2;
    const onRing = Math.abs(dist - rMid) < w / 2;
    const bandCover = cov(Math.abs(dist - rMid) - w / 2, 0.01);
    const dotD = Math.hypot(u - dotX, v - dotY) - 0.085 * scale;
    const dotCover = cov(dotD, 0.012);

    let color = BG;
    // faint full track
    const trackCover = bandCover * 0.9;
    if (trackCover > 0) color = mix(color, TRACK, trackCover);
    if (onRing && angle <= sweep) color = mix(color, LIME, bandCover);
    if (dotCover > 0) color = mix(color, LIME, dotCover);
    // center punch
    const holeD = Math.hypot(dx, dy) - 0.085 * scale;
    if (holeD < 0) color = mix(color, BG, cov(holeD, 0.008));
    return [color[0], color[1], color[2], Math.round(255 * a)];
  };
}

const write = (name, size, opts) => {
  writeFileSync(new URL(name, OUT), png(size, mark(opts)));
  console.log(`icons/${name}  ${size}x${size}`);
};

write('icon-192.png', 192, { radius: 0.24 });
write('icon-512.png', 512, { radius: 0.24 });
write('apple-touch-icon.png', 180, { bleed: true, radius: 0 });
write('icon-maskable-512.png', 512, { bleed: true, radius: 0, scale: 0.78 });
