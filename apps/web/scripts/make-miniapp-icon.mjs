// Draws the Mini App icon: the ring mark in white on Base Blue, 1024x1024, as an RGB PNG with no alpha channel
// (the Farcaster manifest asks for exactly that; an image route would emit RGBA). Writes public/miniapp-icon.png.
//   node scripts/make-miniapp-icon.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const SIZE = 1024;
const BLUE = [0, 0, 255];
const WHITE = [255, 255, 255];
const OUTER = 280; // ring radii, as the site's mark (outer 10, inner 4.5 of a 24 box), scaled
const INNER = 126;
const SS = 4; // supersampling per axis, for a smooth edge

const raw = Buffer.alloc((SIZE * 3 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  const row = y * (SIZE * 3 + 1);
  raw[row] = 0; // filter: none
  for (let x = 0; x < SIZE; x++) {
    let inside = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const dx = x + (sx + 0.5) / SS - SIZE / 2;
        const dy = y + (sy + 0.5) / SS - SIZE / 2;
        const d = Math.hypot(dx, dy);
        if (d <= OUTER && d >= INNER) inside++;
      }
    }
    const t = inside / (SS * SS);
    for (let c = 0; c < 3; c++) raw[row + 1 + x * 3 + c] = Math.round(BLUE[c] + (WHITE[c] - BLUE[c]) * t);
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc(body));
  return Buffer.concat([head, body, tail]);
};

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // colour type 2: RGB, no alpha
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "miniapp-icon.png");
writeFileSync(out, png);
console.log(`Wrote ${out} (${png.length} bytes, ${SIZE}x${SIZE}, RGB)`);
