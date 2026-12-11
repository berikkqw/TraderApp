export interface MobileBridgeStatus {
  phase:'off'|'starting'|'ready'|'error';
  pairing:string|null;
  error:string|null;
}
export interface MobileAccount {
  id:string; name:string; provider:string; type:string;
  balances:{asset:string; balance:number; equity:number|null; category:string}[];
  positions:{symbol:string;side:string;quantity:string;entry:string;pnl:string;asset:string|null}[];
  updated:string|null; error:string|null;
}
export interface MobileAccounts {accounts:MobileAccount[];at:string;}
