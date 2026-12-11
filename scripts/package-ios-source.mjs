import { mkdir, cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const root = process.cwd();
const out = path.join(root, 'release/TraderApp-iOS-0.3.0');
await mkdir(out, { recursive: true });
for (const name of ['ios', 'dist-native']) {
  await cp(path.join(root, name), path.join(out, name), { recursive: true,
    filter: source => !source.split(path.sep).some(part => ['DerivedData','xcuserdata','build','output','Pods'].includes(part)) });
}
await cp('capacitor.config.json', path.join(out, 'capacitor.config.json'));
await cp('docs/IOS_INSTALL_KK.md', path.join(out, 'README_KK.md'));
await mkdir(path.join(out, 'scripts'), { recursive: true });
await cp('scripts/ios-simulator-build.sh', path.join(out,'scripts/ios-simulator-build.sh'));
const project = JSON.parse(await readFile('package.json','utf8'));
await writeFile(path.join(out, 'package.json'), JSON.stringify({ name: 'traderapp-ios', version: '0.3.0', private: true,
  author: project.author, scripts: { sync: 'cap sync ios', open: 'cap open ios' },
  dependencies: Object.fromEntries(Object.entries(project.dependencies).filter(([name]) => name.startsWith('@capacitor/')))
},null,2));
console.log(out);

