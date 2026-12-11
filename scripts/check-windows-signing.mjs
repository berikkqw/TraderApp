import { createRequire } from 'node:module';

// A successful NSIS build alone is not proof that a managed PC can install it.
// Never print certificate locations/passwords from the environment.
const config = createRequire(import.meta.url)('../electron-builder.cjs');
const signing = config.win?.signtoolOptions;
const configured = Boolean(process.env.WIN_CSC_LINK || process.env.CSC_LINK || config.win?.azureSignOptions
  || signing?.certificateFile || signing?.certificateSha1 || signing?.certificateSubjectName);
if (!configured) {
  console.error('SIGNING_REQUIRED: No code-signing identity is configured for this build. Windows Code Integrity blocked the previous unsigned Setup. Configure an administrator-approved signing certificate in the build environment; keep its password in the secret store. See INSTALLATION.md. No installer was created.');
  process.exitCode = 1;
} else console.log('Signing configuration found. Packaging will require code signing and verify the resulting files.');
