// Format conversion only. Original artwork: branding/TraderApp-logo-bw.png.
const { app, nativeImage } = require('electron');
const { mkdirSync, writeFileSync } = require('node:fs');
const path = require('node:path');
app.disableHardwareAcceleration();
app.whenReady().then(() => {
  const source = nativeImage.createFromPath(path.join(__dirname, '../branding/TraderApp-logo-bw.png'));
  if (source.isEmpty()) throw new Error('TraderApp logo source is missing or invalid');
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const pictures = sizes.map(size => source.resize({ width: size, height: size, quality: 'best' }).toPNG());
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((size, index) => {
    const start = 6 + index * 16;
    header[start] = header[start + 1] = size === 256 ? 0 : size;
    header.writeUInt16LE(1, start + 4);
    header.writeUInt16LE(32, start + 6);
    header.writeUInt32LE(pictures[index].length, start + 8);
    header.writeUInt32LE(offset, start + 12);
    offset += pictures[index].length;
  });
  const ico = Buffer.concat([header, ...pictures]);
  for (const directory of ['build-resources', 'branding']) {
    const folder = path.join(__dirname, '..', directory);
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, directory === 'branding' ? 'TraderApp-logo.ico' : 'icon.ico'), ico);
  }
  writeFileSync(path.join(__dirname, '../build-resources/icon.png'), pictures.at(-1));
  console.log('TraderApp logo exported as PNG and Windows ICO at 16 to 256 px.');
  app.quit();
}).catch(error => { console.error(error.message); app.exit(1); });
