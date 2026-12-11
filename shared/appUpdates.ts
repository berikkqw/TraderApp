export const updateRepository = 'berikkqw/TraderApp-releases';
export const updateManifestUrl = `https://github.com/${updateRepository}/releases/latest/download/traderapp-update.json`;
export interface UpdateManifest { product: 'com.traderapp.desktop'; version: string; platform: 'win32-x64'; url: string; sha256: string; bytes: number; publishedAt: string }
export interface UpdateState {
  current: string;
  available: string | null;
  phase: 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'installing' | 'error';
  percent: number;
  error: 'network' | 'invalid' | 'filesystem' | 'development' | 'install' | null;
  packaged: boolean;
  checkedAt: string | null;
}
