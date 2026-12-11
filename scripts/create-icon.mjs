// Dependency-free placeholder icon. Replace this generator and icon.svg for final branding.
import { mkdir, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';

const directory = new URL('../build-resources/', import.meta.url);
await mkdir(directory, { recursive: true });
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(name, contents) {
  const type = Buffer.from(name);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(contents.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([type, contents])));
  return Buffer.concat([size, type, contents, checksum]);
}
function distanceToLine(x, y, ax, ay, bx, by) {
  const length = (bx - ax) ** 2 + (by - ay) ** 2;
  const fraction = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length));
  return Math.hypot(x - ax - fraction * (bx - ax), y - ay - fraction * (by - ay));
}
function png(size) {
  const pixels = Buffer.alloc(size * (1 + size * 4));
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const x = (column + 0.5) * 256 / size;
      const y = (row + 0.5) * 256 / size;
      let color = [11, 17, 32, 255];
      const cornerX = Math.max(48, Math.min(208, x));
      const cornerY = Math.max(48, Math.min(208, y));
      if (Math.hypot(x - cornerX, y - cornerY) > 48) color = [0, 0, 0, 0];
      for (const [cx, top, bottom, bodyTop, bodyBottom] of [[64, 66, 186, 91, 149], [128, 40, 184, 65, 147], [192, 70, 190, 101, 156]]) {
        if ((Math.abs(x - cx) <= 4.5 && y >= top && y <= bottom)
          || (Math.abs(x - cx) <= 17 && y >= bodyTop && y <= bodyBottom)) color = [94, 234, 212, 255];
      }
      for (const points of [[40, 216, 102, 177], [102, 177, 140, 193], [140, 193, 216, 150]]) {
        if (distanceToLine(x, y, ...points) <= 4.5) color = [251, 191, 36, 255];
      }
      pixels.set(color, row * (1 + size * 4) + 1 + column * 4);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}
const sizes = [16, 32, 48, 64, 128, 256];
const pictures = sizes.map(png);
const directoryBytes = Buffer.alloc(6 + 16 * sizes.length);
directoryBytes.writeUInt16LE(1, 2);
directoryBytes.writeUInt16LE(sizes.length, 4);
let offset = directoryBytes.length;
sizes.forEach((size, index) => {
  const entry = 6 + 16 * index;
  directoryBytes[entry] = directoryBytes[entry + 1] = size === 256 ? 0 : size;
  directoryBytes.writeUInt16LE(1, entry + 4);
  directoryBytes.writeUInt16LE(32, entry + 6);
  directoryBytes.writeUInt32LE(pictures[index].length, entry + 8);
  directoryBytes.writeUInt32LE(offset, entry + 12);
  offset += pictures[index].length;
});
await writeFile(new URL('icon.ico', directory), Buffer.concat([directoryBytes, ...pictures]));
await writeFile(new URL('icon.png', directory), pictures.at(-1));
console.log('Generated placeholder icon.ico and icon.png (16–256 px).');
