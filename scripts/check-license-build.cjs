const { readFileSync } = require('node:fs');
const { createPublicKey } = require('node:crypto');
const path = require('node:path');
module.exports = async function checkLicenseBuild(context) {
  const root = context.packager.projectDir;
  try {
    const key = createPublicKey(readFileSync(path.join(root, 'build-resources/license-public.pem')));
    if (key.asymmetricKeyType !== 'ed25519') throw new Error();
    const copied = readFileSync(path.join(root, 'dist-electron/electron/assets/license-public.pem'));
    if (!key.equals(createPublicKey(copied))) throw new Error();
  } catch { throw new Error('LICENSE_ISSUER_REQUIRED: Run node scripts/license-owner.mjs init under the owner Windows account, then npm run build. No unlicensed distributable will be created.'); }
};
