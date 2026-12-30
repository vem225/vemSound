// Generates the source app icon (1024x1024 PNG) with no dependencies.
// Usage: node scripts/make-icon.mjs
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const SIZE = 1024;
const pixels = Buffer.alloc(SIZE * SIZE * 4);

const bg = [11, 11, 15];
const violet = [139, 92, 246];
const cyan = [34, 211, 238];

const radius = 220;
const insideRounded = (x, y) => {
  const dx = Math.max(radius - x, 0, x - (SIZE - radius));
  const dy = Math.max(radius - y, 0, y - (SIZE - radius));
  return dx * dx + dy * dy <= radius * radius;
};

// Vertical bars: x center, half width, top, bottom
const bars = [
  [300, 46, 390, 634],
  [450, 46, 250, 774],
  [600, 46, 330, 694],
  [750, 46, 190, 834],
];

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const i = (y * SIZE + x) * 4;
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;

    if (insideRounded(x, y)) {
      // Soft edge
      let edge = 255;
      const distToEdge = Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y);
      if (distToEdge < 3) edge = Math.max(0, Math.round((distToEdge / 3) * 255));
      r = bg[0];
      g = bg[1];
      b = bg[2];
      a = edge;

      for (const [cx, hw, y0, y1] of bars) {
        if (Math.abs(x - cx) <= hw && y >= y0 && y <= y1) {
          // Rounded caps
          const capDist = Math.min(y - y0, y1 - y);
          if (capDist < hw) {
            const dx = Math.abs(x - cx);
            const rr = hw - capDist;
            if (dx > rr && dx * dx + (hw - capDist) * (hw - capDist) > hw * hw) continue;
          }
          const t = (y - 120) / (SIZE - 240);
          const k = Math.max(0, Math.min(1, t));
          r = Math.round(violet[0] + (cyan[0] - violet[0]) * k);
          g = Math.round(violet[1] + (cyan[1] - violet[1]) * k);
          b = Math.round(violet[2] + (cyan[2] - violet[2]) * k);
          a = 255;
        }
      }
    }

    pixels[i] = r;
    pixels[i + 1] = g;
    pixels[i + 2] = b;
    pixels[i + 3] = a;
  }
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([length, typeBuf, data, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA

const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  pixels.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const out = new URL("../src-tauri/app-icon.png", import.meta.url);
writeFileSync(out, png);
console.log(`wrote ${out.pathname} (${png.length} bytes)`);
