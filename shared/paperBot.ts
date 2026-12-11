export interface PaperTrade {
 id:string; symbol:string; side:'buy'|'sell'; entry:number; stop:number; target:number; quantity:number; margin:number; risk:number;
 opened:number; checked:number; exit?:number; closed?:number; pnl?:number; reason?:string;
}
export interface PaperState {
 enabled:boolean; balance:number; day:string; dayStart:number; dailyTrades:number;
 position:PaperTrade|null; history:PaperTrade[]; seen:string[]; status:string; updated:number;
}
export const PAPER_RULES={initial:20,riskPercent:0.5,dailyLossPercent:2,maxTrades:3,leverage:3,fee:0.0005,slippage:0.0002,fundingReserve:0.0003,minNetRR:2};
export const PAPER_SYMBOLS=['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT'];
