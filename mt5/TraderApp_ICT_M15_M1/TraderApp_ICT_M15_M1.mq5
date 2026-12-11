#property copyright "2026 Kaldarbek Berik Muratuly"
#property version "1.00"
#property strict
#property description "ICT + SMC: closed M15 zone -> M1 sweep -> M1 BOS/CHoCH."
#property description "One symbol per chart. Automatic entries include broker-side SL/TP."
#include "ICTCore.mqh"

input group "Execution"
input bool   InpAutoTrade=true;             // Automatic orders when Algo Trading is enabled
input bool   InpAllowRealAccount=false;     // Explicitly enable only after demo validation
input ulong  InpMagic=26102501;
input int    InpMaxBotPositions=1;          // Same magic, this account, across symbols
input int    InpMaxDailyEntries=3;
input int    InpCooldownMinutes=15;         // This symbol, persists across restarts
input int    InpMaxSignalAgeSeconds=15;     // Skip delayed signals; never replay entries
input group "Risk and execution costs"
input double InpRiskPercent=0.5;           // Percent of min(balance,equity) per new trade
input double InpRewardRisk=2.0;            // Gross signal target, before trading costs
input double InpDailyLossPercent=2.0;      // Realized trading P/L today + current floating P/L
input double InpMaxLots=1.0;
input double InpMaxMarginPercent=50.0;     // Percent of current free margin
input double InpCommissionRoundTurnPerLot=0.0; // Account currency; enter your broker's total fee
input double InpMinNetRR=0.0;              // 0 disables this optional cost filter
input double InpMaxSpreadRiskRatio=0.15;   // Spread / original signal SL distance
input double InpMaxEntryDriftRiskRatio=0.20;
input int    InpMaxSpreadPoints=0;          // 0 uses spread/risk ratio only
input uint   InpSlippagePoints=10;
input group "Analysis"
input int    InpM15Bars=500;
input int    InpM1Bars=500;
input int    InpOrderBlockLookback=20;
input int    InpIFVGMaxAge=100;
input double InpMinGapPoints=0;
input group "ICT sessions (same illustrative windows as TraderApp)"
input bool   InpUseSessions=true;
input int    InpBrokerUtcOffsetMinutes=9999; // 9999 = detect live; SET MANUALLY in Strategy Tester
input int    InpSessionUtcOffsetMinutes=300; // UTC+5 display/session timezone
input bool   InpAsia=true;
input int    InpAsiaStart=300; input int InpAsiaEnd=840;
input bool   InpLondon=true;
input int    InpLondonStart=780; input int InpLondonEnd=1320;
input bool   InpNewYork=true;
input int    InpNewYorkStart=1080; input int InpNewYorkEnd=180;
input group "Notifications"
input bool   InpSound=true;
input bool   InpPush=false;                 // Requires MT5 Notifications configuration

ICTSetup setup;
ICTZone zones[];
string used[],scope,account_scope;
datetime last_m1=0,last_m15=0;
int symbol_lock=INVALID_HANDLE,bias=0;
long started_account=0;
string started_server="",status="Starting";

uint HashText(string value) {
   uint hash=2166136261;
   for(int i=0;i<StringLen(value);i++) { hash^=(uint)StringGetCharacter(value,i); hash*=16777619; }
   return hash;
}
string ZoneKey(string id) { return scope+".Z."+IntegerToString((long)HashText(id)); }
void Note(string message) { status=message; Print("TraderApp ICT: ",message); }
void Panel() {
   string mode=InpAutoTrade?"AUTO":"SIGNALS";
   Comment("TraderApp ICT + SMC | M15 -> M1 | ",_Symbol," | ",mode,
      "\nM15: ",bias==1?"BUY":bias==-1?"SELL":"WAIT"," | Zones: ",ArraySize(zones),
      " | Confirmation: ",setup.stage>=1 && setup.stage<=3?IntegerToString(setup.stage)+"/3":"0/3",
      "\nRisk: ",DoubleToString(InpRiskPercent,2),"% | ",status);
}
bool ValidMinute(int value) { return value>=0 && value<1440; }
int OnInit() {
   if(InpRiskPercent<=0 || InpRiskPercent>5 || InpRewardRisk<=0 || InpRewardRisk>20 || InpDailyLossPercent<=0 || InpDailyLossPercent>20
      || InpMaxLots<=0 || InpMaxMarginPercent<=0 || InpMaxMarginPercent>100 || InpCommissionRoundTurnPerLot<0 || InpMinNetRR<0
      || InpMaxSpreadRiskRatio<=0 || InpMaxEntryDriftRiskRatio<=0 || InpMaxSpreadPoints<0 || InpMaxSignalAgeSeconds<1 || InpMaxSignalAgeSeconds>60
      || InpMaxBotPositions<1 || InpMaxDailyEntries<1 || InpCooldownMinutes<0 || InpM15Bars<100 || InpM15Bars>3000 || InpM1Bars<30 || InpM1Bars>3000
      || InpMagic==0 || InpOrderBlockLookback<1 || InpOrderBlockLookback>100 || InpIFVGMaxAge<2 || InpIFVGMaxAge>1000 || InpMinGapPoints<0
      || MathAbs(InpSessionUtcOffsetMinutes)>840 || (InpBrokerUtcOffsetMinutes!=9999 && MathAbs(InpBrokerUtcOffsetMinutes)>840)
      || !ValidMinute(InpAsiaStart) || !ValidMinute(InpAsiaEnd) || InpAsiaStart==InpAsiaEnd
      || !ValidMinute(InpLondonStart) || !ValidMinute(InpLondonEnd) || InpLondonStart==InpLondonEnd
      || !ValidMinute(InpNewYorkStart) || !ValidMinute(InpNewYorkEnd) || InpNewYorkStart==InpNewYorkEnd
      || (InpUseSessions && !InpAsia && !InpLondon && !InpNewYork)) { Print("Invalid input parameters"); return INIT_PARAMETERS_INCORRECT; }
   if(MQLInfoInteger(MQL_TESTER) && InpUseSessions && InpBrokerUtcOffsetMinutes==9999) {
      Print("Strategy Tester: set InpBrokerUtcOffsetMinutes to the historical broker UTC offset."); return INIT_PARAMETERS_INCORRECT;
   }
   started_account=AccountInfoInteger(ACCOUNT_LOGIN); started_server=AccountInfoString(ACCOUNT_SERVER);
   account_scope="TAICT1."+IntegerToString((long)HashText(started_server+":"+(string)started_account));
   scope=account_scope+"."+IntegerToString((long)HashText(_Symbol));
   // No sharing flags: a second chart for this account/symbol cannot trade concurrently.
   symbol_lock=FileOpen(scope+".lock",FILE_READ|FILE_WRITE|FILE_BIN);
   if(symbol_lock==INVALID_HANDLE) { Print("Another TraderApp EA already owns this symbol, or file storage is unavailable."); return INIT_FAILED; }
   ICTReset(setup); last_m1=iTime(_Symbol,PERIOD_M1,1);
   Note("Waiting for NEW closed M1 candles. No historical entries."); Panel(); return INIT_SUCCEEDED;
}
void OnDeinit(const int reason) { if(symbol_lock!=INVALID_HANDLE) FileClose(symbol_lock); Comment(""); }
bool SessionAllowed(datetime server_time) {
   if(!InpUseSessions) return true;
   int offset=InpBrokerUtcOffsetMinutes;
   if(offset==9999) offset=(int)MathRound((double)(TimeCurrent()-TimeGMT())/60.0);
   if(MathAbs(offset)>840) { Note("Broker UTC offset unavailable"); return false; }
   MqlDateTime d; TimeToStruct(server_time-offset*60+InpSessionUtcOffsetMinutes*60,d);
   int minute=d.hour*60+d.min;
   return (InpAsia && ICTWindow(minute,InpAsiaStart,InpAsiaEnd)) || (InpLondon && ICTWindow(minute,InpLondonStart,InpLondonEnd)) || (InpNewYork && ICTWindow(minute,InpNewYorkStart,InpNewYorkEnd));
}
bool LoadRates(ENUM_TIMEFRAMES period,int wanted,MqlRates &rates[]) {
   ArraySetAsSeries(rates,false);
   int copied=CopyRates(_Symbol,period,1,wanted,rates);
   if(copied<wanted || !SeriesInfoInteger(_Symbol,period,SERIES_SYNCHRONIZED)) return false;
   for(int i=0;i<copied;i++) if(rates[i].close<=0 || rates[i].low<=0 || rates[i].high<MathMax(rates[i].open,rates[i].close) || rates[i].low>MathMin(rates[i].open,rates[i].close) || (i>0 && rates[i].time<=rates[i-1].time)) return false;
   return true;
}
bool RefreshZones(datetime now) {
   datetime latest=iTime(_Symbol,PERIOD_M15,1);
   if(latest<=0 || now<latest+900 || now-(latest+900)>1920) return false;
   if(latest==last_m15) return true;
   MqlRates higher[]; if(!LoadRates(PERIOD_M15,InpM15Bars,higher)) return false;
   if(higher[ArraySize(higher)-1].time!=latest) return false;
   ICTZone fresh[];
   bias=ICTBuildZones(higher,fresh,InpMinGapPoints*_Point,InpOrderBlockLookback,InpIFVGMaxAge);
   ICTPreserveAvailability(fresh,zones);
   ArrayResize(zones,ArraySize(fresh));
   for(int i=0;i<ArraySize(fresh);i++) {
      zones[i]=fresh[i];
      if(GlobalVariableCheck(ZoneKey(zones[i].id)) && !ICTWasUsed(zones[i].id,used)) { int n=ArraySize(used); ArrayResize(used,n+1); used[n]=zones[i].id; }
   }
   last_m15=latest; return true;
}
bool ExposureClear() {
   int own=0;
   for(int i=PositionsTotal()-1;i>=0;i--) {
      if(PositionGetTicket(i)==0) continue;
      if(PositionGetString(POSITION_SYMBOL)==_Symbol) { Note("Existing position on this symbol"); return false; }
      if((ulong)PositionGetInteger(POSITION_MAGIC)==InpMagic) own++;
   }
   if(own>=InpMaxBotPositions) { Note("Bot position limit reached"); return false; }
   for(int i=OrdersTotal()-1;i>=0;i--) {
      if(OrderGetTicket(i)==0) continue;
      if(OrderGetString(ORDER_SYMBOL)==_Symbol) { Note("Existing order on this symbol"); return false; }
      if((ulong)OrderGetInteger(ORDER_MAGIC)==InpMagic) own++;
   }
   if(own>=InpMaxBotPositions) { Note("Bot order/position limit reached"); return false; }
   return true;
}
bool DailyAllowed(double &remaining_budget) {
   MqlDateTime d; TimeToStruct(TimeCurrent(),d); d.hour=0; d.min=0; d.sec=0;
   if(!HistorySelect(StructToTime(d),TimeCurrent())) { Note("Cannot read daily trade history"); return false; }
   double realized=0; ulong entry_orders[];
   for(int i=0;i<HistoryDealsTotal();i++) {
      ulong ticket=HistoryDealGetTicket(i); if(ticket==0) { Note("Incomplete deal history"); return false; }
      long type=HistoryDealGetInteger(ticket,DEAL_TYPE);
      if(type!=DEAL_TYPE_BUY && type!=DEAL_TYPE_SELL) continue;
      realized+=HistoryDealGetDouble(ticket,DEAL_PROFIT)+HistoryDealGetDouble(ticket,DEAL_COMMISSION)+HistoryDealGetDouble(ticket,DEAL_SWAP)+HistoryDealGetDouble(ticket,DEAL_FEE);
      long entry=HistoryDealGetInteger(ticket,DEAL_ENTRY);
      if((ulong)HistoryDealGetInteger(ticket,DEAL_MAGIC)==InpMagic && (entry==DEAL_ENTRY_IN || entry==DEAL_ENTRY_INOUT)) {
         ulong order=HistoryDealGetInteger(ticket,DEAL_ORDER); bool found=false;
         for(int j=0;j<ArraySize(entry_orders);j++) if(entry_orders[j]==order) found=true;
         if(!found) { int n=ArraySize(entry_orders); ArrayResize(entry_orders,n+1); entry_orders[n]=order; }
      }
   }
   double base=AccountInfoDouble(ACCOUNT_BALANCE)-realized;
   remaining_budget=base*InpDailyLossPercent/100.0+realized+AccountInfoDouble(ACCOUNT_PROFIT);
   if(base<=0 || realized+AccountInfoDouble(ACCOUNT_PROFIT)<=-base*InpDailyLossPercent/100.0) { Note("Daily loss limit: no new entries"); return false; }
   if(ArraySize(entry_orders)>=InpMaxDailyEntries) { Note("Daily entry limit reached"); return false; }
   return true;
}
double TickRound(double price,bool up,double tick) { return NormalizeDouble((up?MathCeil(price/tick):MathFloor(price/tick))*tick,_Digits); }
void SubmitEntry() {
   if(!InpAutoTrade) { Note("3/3 signal only; automatic trading disabled in inputs"); return; }
   if(AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_REAL && !InpAllowRealAccount) { Note("Real account blocked: validate on demo, then explicitly enable InpAllowRealAccount"); return; }
   if(!TerminalInfoInteger(TERMINAL_CONNECTED) || !TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !MQLInfoInteger(MQL_TRADE_ALLOWED)
      || !AccountInfoInteger(ACCOUNT_TRADE_ALLOWED) || !AccountInfoInteger(ACCOUNT_TRADE_EXPERT)) { Note("Trading permission/connection unavailable; signal skipped"); return; }
   double daily_remaining=0;
   if(!ExposureClear() || !DailyAllowed(daily_remaining)) return;
   string key=scope+".lastAttempt";
   if(GlobalVariableCheck(key) && TimeCurrent()-(datetime)GlobalVariableGet(key)<InpCooldownMinutes*60) { Note("Entry cooldown active"); return; }
   MqlTick quote; if(!SymbolInfoTick(_Symbol,quote) || quote.ask<quote.bid || quote.bid<=0 || TimeCurrent()-quote.time>10) { Note("Invalid/stale quote"); return; }
   bool buy=setup.zone.side==1;
   long trade_mode=SymbolInfoInteger(_Symbol,SYMBOL_TRADE_MODE);
   if(trade_mode==SYMBOL_TRADE_MODE_DISABLED || trade_mode==SYMBOL_TRADE_MODE_CLOSEONLY || (buy && trade_mode==SYMBOL_TRADE_MODE_SHORTONLY) || (!buy && trade_mode==SYMBOL_TRADE_MODE_LONGONLY)) { Note("Broker does not permit this direction"); return; }
   long order_mode=SymbolInfoInteger(_Symbol,SYMBOL_ORDER_MODE);
   if((order_mode&SYMBOL_ORDER_MARKET)==0 || (order_mode&SYMBOL_ORDER_SL)==0 || (order_mode&SYMBOL_ORDER_TP)==0) { Note("Broker-side market order with SL/TP is required"); return; }
   double price=buy?quote.ask:quote.bid,original_risk=MathAbs(setup.entry-setup.stop),spread=quote.ask-quote.bid;
   if(original_risk<=0 || spread>original_risk*InpMaxSpreadRiskRatio || (InpMaxSpreadPoints>0 && spread>InpMaxSpreadPoints*_Point)) { Note("Spread too large for this stop distance"); return; }
   if(MathAbs(price-setup.entry)>original_risk*InpMaxEntryDriftRiskRatio) { Note("Price moved too far from signal entry"); return; }
   double tick=SymbolInfoDouble(_Symbol,SYMBOL_TRADE_TICK_SIZE);
   if(tick<=0) { Note("Invalid broker tick size"); return; }
   double sl=TickRound(setup.stop,!buy,tick),tp=TickRound(setup.tp,!buy,tick);
   double distance=MathMax(SymbolInfoInteger(_Symbol,SYMBOL_TRADE_STOPS_LEVEL)*_Point,tick);
   if(sl<=0 || tp<=0 || (buy ? sl>=quote.bid-distance || tp<=quote.ask+distance : sl<=quote.ask+distance || tp>=quote.bid-distance)) { Note("SL/TP too close for broker rules/current spread"); return; }
   ENUM_ORDER_TYPE type=buy?ORDER_TYPE_BUY:ORDER_TYPE_SELL;
   double minimum=SymbolInfoDouble(_Symbol,SYMBOL_VOLUME_MIN),maximum=MathMin(InpMaxLots,SymbolInfoDouble(_Symbol,SYMBOL_VOLUME_MAX)),step=SymbolInfoDouble(_Symbol,SYMBOL_VOLUME_STEP);
   double stop_pnl=0,target_pnl=0,slip_pnl=0;
   if(minimum<=0 || !OrderCalcProfit(type,_Symbol,minimum,price,sl,stop_pnl) || !OrderCalcProfit(type,_Symbol,minimum,price,tp,target_pnl)
      || !OrderCalcProfit(type,_Symbol,minimum,price,price+(buy?-1:1)*2*InpSlippagePoints*_Point,slip_pnl) || stop_pnl>=0 || target_pnl<=0) { Note("Cannot calculate broker P/L in account currency"); return; }
   double fee=InpCommissionRoundTurnPerLot,cost=fee+MathAbs(slip_pnl)/minimum;
   double loss_per_lot=MathAbs(stop_pnl)/minimum+cost,profit_per_lot=target_pnl/minimum-cost;
   if(profit_per_lot<=0 || (InpMinNetRR>0 && profit_per_lot/loss_per_lot<InpMinNetRR)) { Note("Estimated profit after configured costs is insufficient"); return; }
   double budget=MathMin(MathMin(AccountInfoDouble(ACCOUNT_BALANCE),AccountInfoDouble(ACCOUNT_EQUITY))*InpRiskPercent/100.0,daily_remaining);
   double lots=ICTVolume(budget,loss_per_lot,minimum,maximum,step);
   if(lots<=0) { Note("Risk-sized volume is below broker minimum; no forced minimum lot"); return; }
   double margin=0;
   if(!OrderCalcMargin(type,_Symbol,lots,price,margin) || margin>AccountInfoDouble(ACCOUNT_MARGIN_FREE)*InpMaxMarginPercent/100.0) { Note("Margin budget exceeded"); return; }
   MqlTradeRequest request={}; MqlTradeCheckResult check={}; MqlTradeResult result={};
   request.action=TRADE_ACTION_DEAL; request.symbol=_Symbol; request.magic=InpMagic; request.volume=lots;
   request.type=type; request.price=price; request.sl=sl; request.tp=tp; request.deviation=InpSlippagePoints; request.comment="TraderApp ICT+SMC 3/3";
   long filling=SymbolInfoInteger(_Symbol,SYMBOL_FILLING_MODE);
   if((filling&SYMBOL_FILLING_FOK)!=0) request.type_filling=ORDER_FILLING_FOK;
   else if((filling&SYMBOL_FILLING_IOC)!=0) request.type_filling=ORDER_FILLING_IOC;
   else if(SymbolInfoInteger(_Symbol,SYMBOL_TRADE_EXEMODE)!=SYMBOL_TRADE_EXECUTION_MARKET) request.type_filling=ORDER_FILLING_RETURN;
   else { Note("No supported filling mode"); return; }
   if(!OrderCheck(request,check) || (check.retcode!=0 && check.retcode!=TRADE_RETCODE_DONE)) { Note("OrderCheck rejected: "+check.comment); return; }
   // Persist before sending. An ambiguous timeout must never trigger a retry.
   if(GlobalVariableSet(key,(double)TimeCurrent())==0) { Note("Cannot persist deduplication state"); return; }
   GlobalVariablesFlush();
   bool sent=OrderSend(request,result);
   PrintFormat("TraderApp request: lots=%.8f risk_est=%.2f target_est=%.2f netRR=%.2f SL=%.*f TP=%.*f",lots,lots*loss_per_lot,lots*profit_per_lot,profit_per_lot/loss_per_lot,_Digits,sl,_Digits,tp);
   if(sent && (result.retcode==TRADE_RETCODE_DONE || result.retcode==TRADE_RETCODE_DONE_PARTIAL || result.retcode==TRADE_RETCODE_PLACED))
      Note("Order accepted; retcode="+(string)result.retcode+" deal="+(string)result.deal+" order="+(string)result.order);
   else Note("Order not confirmed; no retry. retcode="+(string)result.retcode+" "+result.comment);
}
void OnTick() {
   if(AccountInfoInteger(ACCOUNT_LOGIN)!=started_account || AccountInfoString(ACCOUNT_SERVER)!=started_server) { Note("Account changed: reattach the EA"); Panel(); return; }
   datetime closed=iTime(_Symbol,PERIOD_M1,1),now=TimeCurrent();
   if(closed<=0 || closed==last_m1) { Panel(); return; }
   if(last_m1==0) { last_m1=closed; return; }
   bool gap=closed!=last_m1+60; last_m1=closed;
   if(now<closed+60 || now-(closed+60)>InpMaxSignalAgeSeconds || gap) { setup.stage=4; Note("Missing/late bars: waiting for a fresh setup"); Panel(); return; }
   MqlRates lower[];
   if(!RefreshZones(now) || !LoadRates(PERIOD_M1,InpM1Bars,lower) || lower[ArraySize(lower)-1].time!=closed) { setup.stage=4; Note("Waiting for synchronized M15/M1 history"); Panel(); return; }
   int event=ICTAdvance(setup,zones,lower,used,InpRewardRisk,SessionAllowed(closed),false);
   if(event==1) {
      if(GlobalVariableSet(ZoneKey(setup.zone.id),(double)closed)==0) { setup.stage=4; Note("Cannot persist used zone"); }
      else { GlobalVariablesFlush(); Note("1/3 M15 zone touched"); }
   } else if(event==2) Note("2/3 M1 liquidity sweep; waiting for "+setup.structure_kind);
   else if(event==3) {
      string message="ICT+SMC 3/3 "+_Symbol+(setup.zone.side==1?" BUY":" SELL")+" SL="+DoubleToString(setup.stop,_Digits)+" TP="+DoubleToString(setup.tp,_Digits);
      Note(message);
      if(InpSound && !MQLInfoInteger(MQL_TESTER)) PlaySound("alert.wav");
      if(InpPush && !MQLInfoInteger(MQL_TESTER)) SendNotification(message);
      // Cross-symbol order checks are serialized inside this terminal/account.
      int lock=FileOpen(account_scope+".entry.lock",FILE_READ|FILE_WRITE|FILE_BIN);
      if(lock==INVALID_HANDLE) Note("Another EA is checking an entry; signal skipped");
      else { SubmitEntry(); FileClose(lock); }
   }
   Panel();
}
void OnTradeTransaction(const MqlTradeTransaction &transaction,const MqlTradeRequest &request,const MqlTradeResult &result) {
   if(transaction.type!=TRADE_TRANSACTION_DEAL_ADD || transaction.deal==0 || !HistoryDealSelect(transaction.deal)) return;
   if((ulong)HistoryDealGetInteger(transaction.deal,DEAL_MAGIC)!=InpMagic || HistoryDealGetString(transaction.deal,DEAL_SYMBOL)!=_Symbol) return;
   PrintFormat("TraderApp confirmed deal: %I64u volume=%.8f price=%.*f",transaction.deal,HistoryDealGetDouble(transaction.deal,DEAL_VOLUME),_Digits,HistoryDealGetDouble(transaction.deal,DEAL_PRICE));
}
