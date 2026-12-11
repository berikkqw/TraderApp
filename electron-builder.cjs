/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.traderapp.desktop',
  productName: 'TraderApp',
  copyright: 'Copyright © 2026 Kaldarbek Berik Muratuly',
  directories: { output: 'release', buildResources: 'build-resources' },
  files: [
    'dist/**/*',
    'dist-electron/**/*',
    'package.json',
    '!**/*.map',
    '!**/*.test.*',
    '!**/__pycache__/**',
    '!node_modules/better-sqlite3/prebuilds/{darwin,linux,linuxmusl}-*.node',
    '!node_modules/better-sqlite3/prebuilds/win32-arm64.node',
  ],
  asar: true,
  beforePack: './scripts/check-license-build.cjs',
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
  },
  extraResources: [{ from: 'THIRD_PARTY_NOTICES.txt', to: 'THIRD_PARTY_NOTICES.txt' }, { from: 'build-resources/icon.ico', to: 'icon.ico' }, { from: 'tools/cloudflared.exe', to: 'cloudflared.exe' }, { from: 'tools/cloudflared-LICENSE', to: 'cloudflared-LICENSE' }],
  asarUnpack: [
    'node_modules/better-sqlite3/prebuilds/*.node',
    'dist-electron/electron/mt5-bridge/**',
    'dist-electron/electron/voice-bridge/**',
  ],
  // better-sqlite3 13 ships Node-API binaries that work in both Node and Electron.
  // Rebuilding them would unnecessarily require the Visual Studio C++ toolchain.
  npmRebuild: false,
  publish: null,
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'build-resources/icon.ico',
    executableName: 'TraderApp',
    artifactName: 'TraderApp-${version}-${arch}-Setup.${ext}',
    requestedExecutionLevel: 'asInvoker',
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'TraderApp',
    deleteAppDataOnUninstall: false,
    runAfterFinish: false,
  },
};
