export type LicenseStatus = {
  mode: 'development' | 'licensed';
  state: 'active' | 'missing' | 'invalid' | 'expired' | 'clock' | 'configuration';
  device: string;
  holder?: string;
  expiresAt?: number | null;
};
