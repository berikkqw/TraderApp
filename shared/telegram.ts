export type TelegramLanguage = 'kk' | 'ru' | 'en';
export const telegramErrors = ['VALIDATION_ERROR','ENCRYPTION_UNAVAILABLE','CREDENTIALS_UNAVAILABLE','AUTH','CHANNEL','PERMISSION','NETWORK','RATE_LIMITED','UNKNOWN_DELIVERY','BUSY','FAILED'] as const;
export type TelegramError = typeof telegramErrors[number];
export type TelegramResult<T> = {ok:true;value:T} | {ok:false;error:TelegramError};
export interface TelegramConfigure { token?: string; chat: string; enabled: boolean; language: TelegramLanguage }
export interface TelegramStatus {
  enabled: boolean; hasToken: boolean; secureStorage: boolean; chat: string; channelTitle: string;
  botUsername: string; language: TelegramLanguage; lastSentAt: number | null; lastError: TelegramError | null;
  pending: number; uncertain: number;
}
