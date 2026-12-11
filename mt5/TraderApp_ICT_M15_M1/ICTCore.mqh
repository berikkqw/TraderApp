#ifndef TRADERAPP_ICT_CORE
#define TRADERAPP_ICT_CORE
// Port of smc.ts, invertedGaps() and EntrySequenceTracker. Arrays are oldest first.
struct ICTZone {
   string id; int side; int kind; double low,high; datetime known; int detected; bool active;
};
struct ICTGap { int index,side; double low,high; datetime time; bool active; };
string ICTStamp(datetime time) { return IntegerToString((long)time); }
struct ICTSetup {
   int stage; // 0 waiting, 1 zone, 2 sweep, 3 entry, 4 cancelled, 5 expired
   ICTZone zone; datetime touched,completed; double liquidity,structure,stop,entry,tp; string structure_kind;
};
bool ICTPivot(const MqlRates &bars[],const int index,const bool high) {
   if(index<2 || index+2>=ArraySize(bars)) return false;
   for(int k=index-2;k<=index+2;k++) {
      if(k==index) continue;
      if(high ? bars[index].high<=bars[k].high : bars[index].low>=bars[k].low) return false;
   }
   return true;
}
void ICTAddZone(ICTZone &zone_list[],string id,int side,int kind,double low,double high,int detected,datetime known) {
   if(low<=0 || high<=low) return;
   int n=ArraySize(zone_list); ArrayResize(zone_list,n+1);
   zone_list[n].id=id; zone_list[n].side=side; zone_list[n].kind=kind; zone_list[n].low=low; zone_list[n].high=high;
   zone_list[n].detected=detected; zone_list[n].known=known; zone_list[n].active=true;
}
int ICTBuildZones(const MqlRates &bars[],ICTZone &zone_list[],const double min_gap=0,const int ob_lookback=20,const int inversion_age=100) {
   ArrayResize(zone_list,0); ICTGap gaps[];
   int high_index=-1,low_index=-1,htf_bias=0;
   bool high_broken=false,low_broken=false;
   int count=ArraySize(bars);
   if(count<5) return 0;
   datetime known=bars[count-1].time+900;
   for(int i=0;i<count;i++) {
      MqlRates c=bars[i];
      for(int z=0;z<ArraySize(zone_list);z++) {
         if(!zone_list[z].active) continue;
         bool invalid=zone_list[z].kind==1
            ? (zone_list[z].side==1 ? c.low<=zone_list[z].low : c.high>=zone_list[z].high)
            : (zone_list[z].side==1 ? c.close<zone_list[z].low : c.close>zone_list[z].high);
         if(zone_list[z].kind==3 && i-zone_list[z].detected>=inversion_age) invalid=true;
         if(invalid) zone_list[z].active=false;
      }
      // Independent raw gaps: a wick fill does not prevent a later close inversion.
      for(int g=0;g<ArraySize(gaps);g++) {
         if(!gaps[g].active) continue;
         if(i-gaps[g].index>=inversion_age) { gaps[g].active=false; continue; }
         if(gaps[g].side==1 ? c.close<gaps[g].low : c.close>gaps[g].high) {
            ICTAddZone(zone_list,"ict:ifvg:"+ICTStamp(gaps[g].time)+":"+ICTStamp(c.time),-gaps[g].side,3,gaps[g].low,gaps[g].high,i,known);
            gaps[g].active=false;
         }
      }
      int side=0;
      if(i>0 && high_index>=0 && !high_broken && bars[i-1].close<=bars[high_index].high && c.close>bars[high_index].high) { side=1; high_broken=true; }
      else if(i>0 && low_index>=0 && !low_broken && bars[i-1].close>=bars[low_index].low && c.close<bars[low_index].low) { side=-1; low_broken=true; }
      if(side!=0) {
         htf_bias=side;
         for(int k=i-1;k>=MathMax(0,i-ob_lookback);k--) {
            if(side==1 ? bars[k].close<bars[k].open : bars[k].close>bars[k].open) {
               ICTAddZone(zone_list,"ict:order_block:"+(side==1?"buy:":"sell:")+ICTStamp(c.time),side,2,bars[k].low,bars[k].high,i,known);
               break;
            }
         }
      }
      if(i>=2) {
         int gap_side=0; double lo=0,hi=0;
         if(c.low-bars[i-2].high>min_gap) { gap_side=1; lo=bars[i-2].high; hi=c.low; }
         else if(bars[i-2].low-c.high>min_gap) { gap_side=-1; lo=c.high; hi=bars[i-2].low; }
         if(gap_side!=0) {
            ICTAddZone(zone_list,"ict:fvg:"+(gap_side==1?"buy:":"sell:")+ICTStamp(c.time),gap_side,1,lo,hi,i,known);
            int n=ArraySize(gaps); ArrayResize(gaps,n+1);
            gaps[n].index=i; gaps[n].time=c.time; gaps[n].low=lo; gaps[n].high=hi; gaps[n].side=gap_side; gaps[n].active=true;
         }
      }
      // New pivots become available only AFTER processing this candle.
      int pivot=i-2;
      if(ICTPivot(bars,pivot,true)) { high_index=pivot; high_broken=false; }
      if(ICTPivot(bars,pivot,false)) { low_index=pivot; low_broken=false; }
   }
   int active=0;
   for(int z=0;z<ArraySize(zone_list);z++) if(zone_list[z].active && zone_list[z].side==htf_bias) { zone_list[active]=zone_list[z]; active++; }
   ArrayResize(zone_list,active);
   return htf_bias;
}
void ICTPreserveAvailability(ICTZone &fresh[],const ICTZone &previous[]) {
   for(int i=0;i<ArraySize(fresh);i++) for(int j=0;j<ArraySize(previous);j++)
      if(fresh[i].id==previous[j].id && fresh[i].side==previous[j].side && fresh[i].low==previous[j].low && fresh[i].high==previous[j].high) { fresh[i].known=previous[j].known; break; }
}
bool ICTSameZone(const ICTZone &a,const ICTZone &b) { return a.id==b.id && a.side==b.side && a.low==b.low && a.high==b.high; }
void ICTReset(ICTSetup &s) { ZeroMemory(s); }
bool ICTStillActive(const ICTSetup &s,const ICTZone &zone_list[]) {
   for(int i=0;i<ArraySize(zone_list);i++) if(ICTSameZone(s.zone,zone_list[i])) return true;
   return false;
}
bool ICTWasUsed(string id,const string &used_ids[]) { for(int i=0;i<ArraySize(used_ids);i++) if(used_ids[i]==id) return true; return false; }
// Returns 1/2/3 on a new stage. Each stage requires a distinct closed candle.
int ICTAdvance(ICTSetup &s,const ICTZone &zone_list[],const MqlRates &bars[],string &used_ids[],double rr,bool session=true,bool gap=false) {
   int i=ArraySize(bars)-1; if(i<1) return 0;
   MqlRates c=bars[i]; bool buy=s.zone.side==1;
   if(!session || ((s.stage==1 || s.stage==2) && !ICTStillActive(s,zone_list))) { if(s.stage==1 || s.stage==2) s.stage=4; return 0; }
   if(gap && s.stage>=1 && s.stage<=3) { s.stage=4; return 0; }
   if(s.stage==3) {
      if(c.time-s.completed>=180) s.stage=5;
      else if(buy ? c.low<=s.stop || c.high>=s.tp : c.high>=s.stop || c.low<=s.tp) s.stage=4;
      return 0;
   }
   if(s.stage==1 || s.stage==2) {
      if(c.time-s.touched>=1440) { s.stage=5; return 0; }
      if(s.stage==1 && (buy ? c.close<s.zone.low : c.close>s.zone.high)) { s.stage=4; return 0; }
      if(s.stage==2 && (buy ? c.low<=s.stop : c.high>=s.stop)) { s.stage=4; return 0; }
   }
   if(s.stage==0 || s.stage==4 || s.stage==5) {
      int best=-1; double distance=DBL_MAX;
      for(int z=0;z<ArraySize(zone_list);z++) {
         ICTZone zone=zone_list[z];
         if(zone.known>c.time || ICTWasUsed(zone.id,used_ids) || c.low>zone.high || c.high<zone.low || (zone.side==1 ? c.close<zone.low : c.close>zone.high)) continue;
         double d=MathAbs((zone.low+zone.high)/2-c.close);
         if(d<distance || (d==distance && (best<0 || StringCompare(zone.id,zone_list[best].id)<0))) { best=z; distance=d; }
      }
      if(best>=0) {
         ICTReset(s); s.stage=1; s.zone=zone_list[best]; s.touched=c.time;
         int n=ArraySize(used_ids); ArrayResize(used_ids,n+1); used_ids[n]=s.zone.id; return 1;
      }
   } else if(s.stage==1) {
      double high=0,low=0,previous_high=0,previous_low=0;
      // confirmedIndex < currentIndex, never a pivot first known on this bar.
      for(int k=2;k+2<i;k++) {
         if(ICTPivot(bars,k,true)) { previous_high=high; high=bars[k].high; }
         if(ICTPivot(bars,k,false)) { previous_low=low; low=bars[k].low; }
      }
      if(high<=0 || low<=0) return 0;
      if(buy ? c.low<low && c.close>low && c.close<high : c.high>high && c.close<high && c.close>low) {
         s.liquidity=buy?low:high; s.structure=buy?high:low; s.stop=buy?c.low:c.high;
         bool opposite=previous_high>0 && previous_low>0 && (buy ? high<previous_high && low<previous_low : high>previous_high && low>previous_low);
         s.structure_kind=opposite?"CHoCH":"BOS"; s.stage=2; return 2;
      }
   } else if(s.stage==2) {
      if(buy ? bars[i-1].close<=s.structure && c.close>s.structure && c.close>c.open : bars[i-1].close>=s.structure && c.close<s.structure && c.close<c.open) {
         double risk=MathAbs(c.close-s.stop),tp=c.close+s.zone.side*risk*rr;
         if(risk>0 && tp>0 && MathIsValidNumber(tp)) { s.stage=3; s.entry=c.close; s.tp=tp; s.completed=c.time; return 3; }
      }
   }
   return 0;
}
double ICTVolume(double budget,double loss_per_lot,double minimum,double maximum,double step) {
   if(budget<=0 || loss_per_lot<=0 || minimum<=0 || maximum<minimum || step<=0) return 0;
   double volume=MathFloor((MathMin(budget/loss_per_lot,maximum)+step*1e-9)/step)*step;
   if(volume<minimum-1e-9 || volume*loss_per_lot>budget+1e-7) return 0;
   return NormalizeDouble(volume,8);
}
bool ICTWindow(int minute,int start,int end) { return start<end ? minute>=start && minute<end : minute>=start || minute<end; }
#endif
