import type { ArchivedSignal } from './signalArchive.js';
import type { ExchangeExecution, ExchangeIncome } from './exchanges.js';
export type Validity = 'active'|'late'|'invalid'|'stale'|'expired'|'target';
export interface TrackedSignal extends ArchivedSignal {validity:Validity;price:number|null;checkedAt:number|null}
export interface ProtectionRule {account:string;enabled:boolean;limit:number;feePercent:number;slippagePercent:number}
export interface PositionRisk {symbol:string;side:string;quantity:number;entry:number;mark:number;stop:number|null;coverage:'full'|'partial'|'none'|'unknown';loss:number|null;fromMark:number|null;asset:string}
export interface ProtectedAccount {id:string;name:string;asset:string;rule:ProtectionRule;netToday:number|null;remaining:number|null;latched:boolean;stale:boolean;positions:PositionRisk[];totalRisk:number|null;asOf:string|null}
export interface RiskGate {blocked:boolean;accounts:string[];day:string}
export interface ComparedTrade {id:string;account:string;accountName:string;asset:string;signal:ArchivedSignal;entry:number;exit:number|null;quantity:number;gross:number;fees:number;funding:number;net:number;openedAt:string;closedAt:string;source:'manual'|'exchange'}
export interface StrategyPerformance {account:string;accountName:string;asset:string;provider:string;strategyId:string;analyzer:string;timeframe:string;confirmation:string;count:number;wins:number;net:number;average:number;maxDrawdown:number}
export interface RiskDeskSnapshot {accounts:ProtectedAccount[];gate:RiskGate;signals:TrackedSignal[];comparisons:ComparedTrade[];statistics:StrategyPerformance[]}
export interface ExecutionChoice {key:string;fill:ExchangeExecution;linked:boolean}
export interface FundingChoice {key:string;income:ExchangeIncome;linked:boolean}
export interface ComparisonChoices {executions:ExecutionChoice[];funding:FundingChoice[];truncated:boolean}
export interface LinkExecutions {account:string;signalId:string;executionKeys:string[];fundingKeys:string[];fundingReviewed:boolean}
export type RiskResult<T>={ok:true;value:T}|{ok:false;error:string};
export interface SignalObservation {provider:'binance'|'forex';symbol:string;timeframe:string;price:number;barTime:number;closed:{time:number;close:number}[]}
