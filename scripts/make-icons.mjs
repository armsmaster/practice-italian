// Generates PNG app icons (Italian tricolour on a rounded square) without image libraries.
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
function icon(size, { rounded, padding }) {
  const r = rounded ? size * 0.22 : 0;
  const pad = size * padding;
  return png(size, (x, y) => {
    // rounded-square mask
    const cx = Math.min(Math.max(x, r), size - 1 - r);
    const cy = Math.min(Math.max(y, r), size - 1 - r);
    if (rounded && (x - cx) ** 2 + (y - cy) ** 2 > r * r) return [0, 0, 0, 0];
    const bg = [15, 123, 95, 255];
    if (x < pad || x >= size - pad || y < pad * 1.3 || y >= size - pad * 1.3) return bg;
    const w = (size - 2 * pad) / 3;
    const band = Math.floor((x - pad) / w);
    return [[0, 146, 70, 255], [241, 242, 241, 255], [206, 43, 55, 255]][Math.min(2, band)];
  });
}
mkdirSync("public", { recursive: true });
writeFileSync("public/icon-192.png", icon(192, { rounded: false, padding: 0.2 }));
writeFileSync("public/icon-512.png", icon(512, { rounded: false, padding: 0.2 }));
writeFileSync("public/apple-touch-icon.png", icon(180, { rounded: false, padding: 0.18 }));
writeFileSync(
  "public/favicon.svg",
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0f7b5f"/><rect x="12" y="16" width="14" height="32" fill="#009246"/><rect x="25" y="16" width="14" height="32" fill="#f1f2f1"/><rect x="38" y="16" width="14" height="32" fill="#ce2b37"/></svg>\n`,
);
console.log("icons written to public/");
