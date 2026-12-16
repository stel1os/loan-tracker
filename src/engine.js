// Pure calculation functions — no DOM, no localStorage
function projEndMonth(s){
  let ey=s.startYear,em=s.startMonth+s.months+1;
  while(em>12){em-=12;ey++;}
  return{ey,em};
}

function projFirstMonth(s){
  let y=s.startYear,m=s.startMonth+1;
  if(m>12){m=1;y++;}
  return y+'-'+String(m).padStart(2,'0');
}

function calcPmt(b,r,m){return b*r/(1-Math.pow(1+r,-m));}

function amortizeSimple(bal,rate,months){
  const pmt=calcPmt(bal,rate,months);const out=[];let b=bal;
  for(let m=0;m<months&&b>0.01;m++){const i=b*rate;b=Math.max(0,b-(pmt-i));out.push(+b.toFixed(2));}
  return out;
}

function rowsToPlanMap(rows){const map={};rows.filter(r=>r.type==='inst').forEach(r=>{map[r.month]=r.bal;});return map;}

function rowsToLumpMap(rows){const map={};rows.filter(r=>r.type==='extra').forEach(r=>{map[r.month]=r.inst;});return map;}


function genProj(budget,startBal,startMonthStr,rate,endYear,endMon,manLumps,lumpMonths,actuals,lumpEnabled,lumpEffect,balloonEnabled,balloonThreshold,fixedPeriodMonths,postFixedRate){
  const rows=[];const sched=[];let prev=startBal;
  const recent=[];
  manLumps=manLumps||{};
  lumpMonths=Array.isArray(lumpMonths)?lumpMonths:(lumpMonths!=null?[lumpMonths]:[8]);
  actuals=actuals||{};
  lumpEnabled=lumpEnabled!==false;
  lumpEffect=lumpEffect||'reduce-installment';
  balloonEnabled=!!balloonEnabled;
  balloonThreshold=balloonThreshold||0;
  fixedPeriodMonths=fixedPeriodMonths||0;
  postFixedRate=postFixedRate||0;
  let currentRate=rate;
  let monthIdx=0;
  const[sy,sm]=startMonthStr.split('-').map(Number);
  const initRemM=(endYear-sy)*12+(endMon-sm);
  const initM=calcPmt(startBal,rate,Math.max(1,initRemM));
  let effEndYear=endYear,effEndMon=endMon;
  let[y,mo]=startMonthStr.split('-').map(Number);
  while(prev>0.5){
    const month=y+'-'+String(mo).padStart(2,'0');
    if((effEndYear-y)*12+(effEndMon-mo)<=0)break;
    const act=actuals[month+'_inst'];
    if(act&&act.saved){
      // Confirmed actual: inst+int are user inputs; principal and bal always derived from chain
      const aLump=act.lump||0,aInt=+(+act.int).toFixed(2),aInst=+(+act.inst).toFixed(2);
      const aPrin=+(aInst-aInt).toFixed(2);
      const aBal=+Math.max(0,prev-aPrin-aLump).toFixed(2);
      if(aLump>0)rows.push({month,type:'extra',inst:aLump,int:0,bal:Math.max(0,prev-aLump)});
      rows.push({month,type:'inst',inst:aInst,int:aInt,bal:aBal});
      sched.push({month,principal:aPrin,interest:aInt,inst:aInst,lump:aLump,autoLump:false,bal:aBal,confirmed:true});
      recent.push(aInst);
      if(recent.length>12)recent.shift();
      if(aLump>0){recent.length=0;recent.push(aInst);}
      prev=aBal;
      monthIdx++;
      mo++;if(mo>12){mo=1;y++;}
      continue;
    }
    if(fixedPeriodMonths>0&&postFixedRate>0&&monthIdx>=fixedPeriodMonths){currentRate=postFixedRate;}
    monthIdx++;
    let lump=0,autoLump=false;
    if(lumpEnabled&&lumpMonths.includes(mo)){
      const recent12=recent.slice(-12);
      const n12=recent12.length;
      const sum12=recent12.reduce((a,b)=>a+b,0);
      lump=Math.round(Math.max(Math.min(n12*budget-sum12,prev),0));
      if(lump>0)autoLump=true;
    }
    const man=manLumps[month]||0;
    if(man>0)lump+=man;
    lump=Math.min(lump,prev);
    let manualLump=Math.max(0,Math.min(man,prev));
    // Lump already paid this month, instalment still due: the paid amount replaces the planned lump.
    const lumpPaid=!!(act&&act.lumpOnly);
    if(lumpPaid){lump=+Math.min(+act.lump||0,prev).toFixed(2);autoLump=false;manualLump=0;}
    // lump sum applied BEFORE installment of the month
    const balPost=Math.max(0,prev-lump);
    // reduce-duration: after a lump sum, solve for new remaining term so installment stays constant
    if(lump>0&&lumpEffect==='reduce-duration'&&initM>0){
      const rP=rate*balPost/initM;
      if(rP>0&&rP<1){
        const newN=Math.max(1,Math.ceil(-Math.log(1-rP)/Math.log(1+rate)));
        let em=mo+newN,ey=y;
        while(em>12){em-=12;ey++;}
        effEndYear=ey;effEndMon=em;
      }
    }
    const remM=(effEndYear-y)*12+(effEndMon-mo);
    if(remM<=0)break;
    const interest=+(balPost*currentRate).toFixed(2);
    const inst=+(lumpEffect==='reduce-duration'?initM:calcPmt(balPost,currentRate,remM)).toFixed(2);
    const endBal=+Math.max(0,balPost+interest-inst).toFixed(2);
    const principal=+(inst-interest).toFixed(2);
    // balloon: if balance after installment <= threshold, emit payoff row and stop.
    // lump (if any) is pushed as a separate 'extra' row before the inst row, matching the normal path.
    // settlement holds the remaining balance so inst reflects only the regular payment.
    if(balloonEnabled&&balloonThreshold>0&&endBal>0&&endBal<=balloonThreshold){
      if(lump>0)rows.push({month,type:'extra',inst:lump,int:0,bal:balPost});
      rows.push({month,type:'inst',inst,int:interest,bal:0,settlement:+endBal.toFixed(2),lump});
      sched.push({month,principal,interest,inst,lump,autoLump,manualLump,bal:0,confirmed:false,payoff:true,payoffAmt:+endBal.toFixed(2),lumpPaid,balAfterLump:+balPost.toFixed(2)});
      // return rows + sched together; caller assigns mSchedule (avoids global side-effect in Node)
      return{rows,sched};
    }
    if(lump>0)rows.push({month,type:'extra',inst:lump,int:0,bal:balPost});
    rows.push({month,type:'inst',inst,int:interest,bal:endBal});
    sched.push({month,principal,interest,inst,lump,autoLump,manualLump,bal:endBal,confirmed:false,lumpPaid,balAfterLump:+balPost.toFixed(2)});
    recent.push(inst);
    if(recent.length>12)recent.shift();
    if(lump>0){recent.length=0;recent.push(inst);}
    prev=endBal;
    mo++;if(mo>12){mo=1;y++;}
  }
  // return rows + sched together; caller assigns mSchedule (avoids global side-effect in Node)
  return{rows,sched};
}
// Returns actuals-based progress stats derived from confirmed sched entries.
function computeProgressStats(sched,startBal){
  const confirmed=sched.filter(s=>s.confirmed);
  const last=confirmed.length?confirmed[confirmed.length-1]:null;
  // A lump paid in the first open month counts as paid even though that month's instalment is still due.
  const firstOpen=sched.find(s=>!s.confirmed);
  const openLump=firstOpen&&firstOpen.lumpPaid?firstOpen:null;
  const latestBal=openLump?openLump.balAfterLump:(last?last.bal:startBal);
  const principalReduced=+Math.max(0,startBal-latestBal).toFixed(2);
  const interestPaid=+confirmed.reduce((a,s)=>a+s.interest,0).toFixed(2);
  const extrasSoFar=+(confirmed.reduce((a,s)=>a+(s.lump||0),0)+(openLump?openLump.lump:0)).toFixed(2);
  const progressPct=startBal>0?+(principalReduced/startBal*100).toFixed(4):0;
  return{principalReduced,interestPaid,extrasSoFar,progressPct,latestBal};
}
// Returns what is still to come, from unconfirmed sched entries only.
function computeRemainingStats(sched){
  const open=sched.filter(s=>!s.confirmed);
  const lumps=open.filter(s=>s.lump>0);
  return{
    interestLeft:+open.reduce((a,s)=>a+s.interest,0).toFixed(2),
    lumpCount:lumps.length,
    lumpTotal:+lumps.reduce((a,s)=>a+s.lump,0).toFixed(2)
  };
}
// Returns total interest on the no-extras baseline using the correct two-phase rate schedule.
// Replaces single-rate amortizeSimple for interest-saved calculations on fixed-rate loans.
function computeBaselineInterest(bal,startMonthStr,rate,endYear,endMon,fixedPeriodMonths,postFixedRate){
  const{sched}=genProj(0,bal,startMonthStr,rate,endYear,endMon,{},1,{},false,'reduce-installment',false,0,fixedPeriodMonths||0,postFixedRate||0);
  return sched.reduce((a,s)=>a+s.interest,0);
}
// Instalment just before and just after a fixed rate ends. The engine switches rate after
// fixedPeriodMonths schedule rows, so the last fixed month is row fixedPeriodMonths-1.
// Returns null unless the loan is fixed with a later rate set and both months are in the schedule.
function computeRateChange(sched,loan){
  if(!loan||loan.rateType!=='fixed'||!(loan.fixedPeriodMonths>0)||!(loan.postFixedRate>0))return null;
  const last=sched[loan.fixedPeriodMonths-1],first=sched[loan.fixedPeriodMonths];
  if(!last||!first)return null;
  return{month:last.month,before:last.inst,after:first.inst};
}
// Returns the unconfirmed rows whose month has fully ended. todayKey is 'YYYY-MM'.
// The schedule stores months, not due dates, so the current month is never overdue.
function computeOverdue(sched,todayKey){
  const months=sched.filter(s=>!s.confirmed&&s.month<todayKey).map(s=>s.month);
  return{count:months.length,months};
}
// Payoff month of the no-extras baseline (regular instalments only), same rate schedule as computeBaselineInterest.
function computeBaselinePayoff(bal,startMonthStr,rate,endYear,endMon,fixedPeriodMonths,postFixedRate){
  const{sched}=genProj(0,bal,startMonthStr,rate,endYear,endMon,{},1,{},false,'reduce-installment',false,0,fixedPeriodMonths||0,postFixedRate||0);
  return sched.length?sched[sched.length-1].month:null;
}
function redistributeBudgetAlloc(alloc,changedId,newPct){
  newPct=Math.max(0,Math.min(100,newPct));
  const result={};Object.keys(alloc).forEach(k=>{result[k]=alloc[k];});
  result[String(changedId)]=newPct;
  const remaining=100-newPct;
  const others=Object.keys(alloc).filter(k=>k!==String(changedId));
  if(!others.length)return result;
  const totalOther=others.reduce((s,k)=>s+(alloc[k]||0),0);
  if(totalOther===0){
    const share=Math.floor(remaining/others.length);
    others.forEach(k=>{result[k]=share;});
    result[others[0]]+=remaining-share*others.length;
  }else{
    let assigned=0;
    others.forEach((k,i)=>{
      if(i===others.length-1){result[k]=remaining-assigned;}
      else{const s=Math.round(remaining*(alloc[k]||0)/totalOther);result[k]=s;assigned+=s;}
    });
  }
  return result;
}
// Export for Node.js test runner; guard keeps browser build unaffected
if(typeof module!=='undefined')module.exports={genProj,calcPmt,amortizeSimple,computeBaselineInterest,computeBaselinePayoff,computeProgressStats,computeRemainingStats,computeOverdue,computeRateChange,projEndMonth,projFirstMonth,rowsToPlanMap,rowsToLumpMap,redistributeBudgetAlloc};
