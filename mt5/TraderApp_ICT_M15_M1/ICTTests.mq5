#property strict
#include "ICTCore.mqh"
int checks=0,failures=0;
void Check(bool condition,string name) { checks++; if(!condition) { failures++; Print("FAIL: ",name); } }
void Rates(MqlRates &bars[],int length,bool sell=false) {
   double p[][4]={{102,105,99,102},{103,106,100,103},{105,110,101,105},{102,107,99,102},{100,106,95,100},{103,108,98,103},{104,107,99,104},{103,106,100,103},{102,105,99,102},{100,104,94,100},{101,112,100,110}};
   ArrayResize(bars,length);
   for(int i=0;i<length;i++) {
      ZeroMemory(bars[i]); bars[i].time=900+i*60;
      bars[i].open=sell?200-p[i][0]:p[i][0]; bars[i].high=sell?200-p[i][2]:p[i][1];
      bars[i].low=sell?200-p[i][1]:p[i][2]; bars[i].close=sell?200-p[i][3]:p[i][3];
   }
}
void Sequence(bool sell) {
   ICTSetup state; ICTReset(state); ICTZone levels[]; string consumed[]; MqlRates bars[];
   ICTAddZone(levels,"test-zone",sell?-1:1,1,sell?100:96,sell?104:100,0,900);
   Rates(bars,9,sell); Check(ICTAdvance(state,levels,bars,consumed,2)==1,"zone touch");
   Rates(bars,10,sell); Check(ICTAdvance(state,levels,bars,consumed,2)==2,"confirmed pivot sweep");
   Rates(bars,11,sell); Check(ICTAdvance(state,levels,bars,consumed,2)==3,"later structure break");
   Check(state.entry==(sell?90:110) && state.stop==(sell?106:94) && state.tp==(sell?58:142),"entry SL TP match TypeScript fixture");
   Check(ArraySize(consumed)==1,"zone consumed exactly once");
   ICTReset(state); Rates(bars,9,sell); Check(ICTAdvance(state,levels,bars,consumed,2)==0,"consumed zone cannot reenter after reset");
   ArrayResize(consumed,0); Rates(bars,9,sell); ICTAdvance(state,levels,bars,consumed,2);
   Rates(bars,10,sell); ICTAdvance(state,levels,bars,consumed,2);
   Rates(bars,11,sell); if(sell) bars[10].high=107; else bars[10].low=93;
   Check(ICTAdvance(state,levels,bars,consumed,2)==0 && state.stage==4,"stop breach cancels before entry");
   ICTReset(state); ArrayResize(consumed,0); Rates(bars,9,sell); ICTAdvance(state,levels,bars,consumed,2);
   ArrayResize(levels,0); Rates(bars,10,sell); Check(ICTAdvance(state,levels,bars,consumed,2)==0 && state.stage==4,"invalidated HTF zone cancels sequence");
}
void ReferenceFixtures() {
   int file=FileOpen("strategy-fixtures.csv",FILE_READ|FILE_CSV|FILE_ANSI,';');
   Check(file!=INVALID_HANDLE,"TypeScript reference fixtures available"); if(file==INVALID_HANDLE) return;
   int cases=0;
   while(!FileIsEnding(file)) {
      string marker=FileReadString(file); if(marker=="" && FileIsEnding(file)) break;
      if(marker!="case") { Check(false,"fixture record type"); break; }
      int count=(int)FileReadNumber(file),expected_bias=(int)FileReadNumber(file),expected_count=(int)FileReadNumber(file);
      MqlRates bars[]; ArrayResize(bars,count);
      for(int i=0;i<count;i++) {
         marker=FileReadString(file); Check(marker=="rate","rate record");
         bars[i].time=(datetime)FileReadNumber(file); bars[i].open=FileReadNumber(file); bars[i].high=FileReadNumber(file); bars[i].low=FileReadNumber(file); bars[i].close=FileReadNumber(file);
      }
      ICTZone calculated[]; int actual_bias=ICTBuildZones(bars,calculated);
      Check(actual_bias==expected_bias,"M15 direction matches TraderApp"); Check(ArraySize(calculated)==expected_count,"active zone count matches TraderApp");
      for(int z=0;z<expected_count;z++) {
         marker=FileReadString(file); string id=FileReadString(file);
         int side=(int)FileReadNumber(file),kind=(int)FileReadNumber(file); double lo=FileReadNumber(file),hi=FileReadNumber(file); bool found=false;
         for(int k=0;k<ArraySize(calculated);k++) if(calculated[k].id==id && calculated[k].side==side && calculated[k].kind==kind && MathAbs(calculated[k].low-lo)<1e-8 && MathAbs(calculated[k].high-hi)<1e-8) found=true;
         Check(marker=="zone" && found,"OB/FVG/IFVG identity and geometry match TraderApp");
      }
      cases++;
   }
   FileClose(file); Check(cases==24,"all 24 reference scenarios read");
}
void OnStart() {
   Sequence(false); Sequence(true);
   Check(ICTVolume(0.1,100,0.01,1,0.01)==0,"tiny account must not round up to minimum lot");
   Check(MathAbs(ICTVolume(5,200,0.01,1,0.01)-0.02)<1e-9,"volume rounds down to risk budget");
   Check(ICTVolume(100,1,0.01,0.5,0.01)==0.5,"maximum lot enforced");
   Check(ICTVolume(1,0,0.01,1,0.01)==0,"invalid profit calculation fails closed");
   Check(ICTWindow(60,1080,180) && !ICTWindow(180,1080,180),"overnight session end exclusive");
   ReferenceFixtures();
   int result=FileOpen("ict-test-result.txt",FILE_WRITE|FILE_TXT|FILE_ANSI);
   if(result!=INVALID_HANDLE) { FileWriteString(result,"checks="+IntegerToString(checks)+"\r\nfailures="+IntegerToString(failures)+"\r\n"); FileClose(result); }
   PrintFormat("ICT TEST RESULT: checks=%d failures=%d",checks,failures);
   TerminalClose(failures==0?0:1);
}
