/* B.E.S.T. Investment Counsel Limited — native MRFP ratio panels.
 * The manager's branded report header and contact must establish issuer
 * context; product names, dates and ratio values are never allowlisted.
 */
// @mrfp:profile
const profile_best={
 key:'best',label:'B.E.S.T. Investment Counsel Limited',style:'best',
 signatures:[
  /\binfo@bestfunds\.ca\b/i,
  /^\s*B\.E\.S\.T\.\s+[^\r\n]{8,160}\bFund\s+Inc\.?\s*\n\s*Management\s+Report\s+of\s+Fund\s+Performance/im
 ],
 title:null
};
const fmcConfig_best={allowRowFallback:false,titleScanPages:3};
// @mrfp:extraction
function bestClean(raw){return String(raw||'').normalize('NFKC').replace(/\u00a0/g,' ').replace(/\s+/g,' ').trim();}
function bestTitle(raw){
 const s=bestClean(raw);
 return /^[A-Z][A-Za-z0-9&.,'’()\-\s]{8,160}\b(?:Fund|Pool|Portfolio)(?:\s+(?:Inc|Ltd)\.?)?$/i.test(s)&&!/(?:\bmanagement\s+report\b|\bfund\s+performance\b)/i.test(s)?s:null;
}
function identifyFundEarly_best(pages){
 const cover=String(pages?.[0]?.text||'').split(/\r?\n/).map(bestTitle).filter(Boolean);
 const report=String(pages?.[1]?.text||'').split(/\r?\n/).map(bestTitle).filter(Boolean);
 const same=cover.filter(a=>report.some(b=>b.toLowerCase()===a.toLowerCase()));
 return new Set(same.map(s=>s.toLowerCase())).size===1?same[0]:'Unknown Fund';
}
function bestReportDate(pages){
 const cover=String(pages?.[1]?.text||'');
 const m=/\bFor\s+the\s+(?:six-month\s+period|year)\s+ended\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(20\d{2})\b/i.exec(cover);
 if(!m)return null;
 const months={january:1,february:2,march:3,april:4,may:5,june:6,july:7,august:8,september:9,october:10,november:11,december:12};
 const mo=months[m[1].toLowerCase()],day=Number(m[2]),y=Number(m[3]);
 if(day<1||day>new Date(Date.UTC(y,mo,0)).getUTCDate())return null;
 return `${m[3]}-${String(mo).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}
function selectReportDate_best(pages){return bestReportDate(pages);}
function bestPrintedClass(raw){
 const s=bestClean(raw),m=/^(Class\s+[A-Z][A-Z0-9-]{0,11}\s+Shares?)\s*,\s*(Series\s+[A-Z][A-Z0-9-]{0,11})$/i.exec(s);
 if(!m||!mrfpV7SeriesLabel(m[1])||!mrfpV7SeriesLabel(m[2]))return null;
 return `${mrfpV7SeriesLabel(m[1])}, ${mrfpV7SeriesLabel(m[2])}`;
}
function classHeading_best(line){return bestPrintedClass(line);}
function bestNativePanels(page,date){
 if(!page||page.ocrUsed||!Array.isArray(page.items)||!/^20\d\d-\d\d-\d\d$/.test(date||''))return [];
 const own=page.items.filter(it=>it.str&&Number.isFinite(it.x)&&Number.isFinite(it.y));
 const norm=it=>bestClean(it.str),year=Number(date.slice(0,4));
 const headings=own.filter(it=>/^Ratios\s+and\s+Supplemental\s+Data$/i.test(norm(it)));
 if(headings.length!==1)return [];
 const ratioHeader=headings[0];
 const reportDate=bestClean((page.text||'').split(/\n/).slice(0,5).join(' '));
 const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
 const printed=`${months[Number(date.slice(5,7))-1]} ${Number(date.slice(8,10))}, ${year}`;
 if(!reportDate.toLowerCase().includes(printed.toLowerCase()))return [];
 const candidate=[];
 for(const it of own){
  if(it.y>=ratioHeader.y-3||!/^Class\s+[A-Z][A-Z0-9-]*\s+Shares?\s*,\s*Series\s+[A-Z][A-Z0-9-]*$/i.test(norm(it)))continue;
  // Some source glyphs are split: e.g. 'Series I' + adjacent 'I' = 'Series II'.
  const pieces=own.filter(t=>Math.abs(t.y-it.y)<1.25&&t.x>=it.x+it.w-.5&&t.x<=it.x+it.w+4)
   .sort((a,b)=>a.x-b.x);
  let raw=it.str,lastX=it.x+it.w;
  for(const next of pieces){if(next.x-lastX>4)break;if(/^[A-Z0-9-]{1,5}$/.test(norm(next))){raw+=next.str;lastX=next.x+next.w;}else break;}
  const cls=bestPrintedClass(raw);if(!cls)continue;
  const yrs=own.filter(t=>/^20\d{2}$/.test(norm(t))&&Math.abs(t.y-it.y)<1.25&&t.x>it.x+it.w+25)
   .sort((a,b)=>a.x-b.x);
  if(yrs.length<2||Number(yrs[0].str)!==year||yrs.some((t,i)=>i&&Number(t.str)>=Number(yrs[i-1].str)))continue;
  if(it.y>ratioHeader.y-10||yrs[0].x<it.x+it.w+35)continue;
  candidate.push({cls,heading:it,years:yrs});
 }
 candidate.sort((a,b)=>b.heading.y-a.heading.y);
 const panels=[];
 for(let i=0;i<candidate.length;i++){
  const h=candidate[i],floor=candidate[i+1]?.heading.y??0,ceiling=h.heading.y;
  const labels=own.filter(t=>t.y<ceiling-4&&t.y>floor+4&&t.x<h.years[0].x-20);
  const metric=(metric)=>{
   const re=metric==='MER'?/^Management\s+expense\s+ratio\s*(?:\(\d+\))?$/i:/^Portfolio\s+turnover(?:\s+rate)?\s*(?:\(\d+\))?$/i;
   const labs=labels.filter(t=>re.test(norm(t))&&!(metric==='MER'&&labels.some(next=>next.y<t.y-3&&t.y-next.y<15&&Math.abs(next.x-t.x)<4&&/^before\b/i.test(norm(next)))));if(labs.length!==1)return null;
   const lab=labs[0],start=h.years[0].x,bound=(start+h.years[1].x)/2;
   const values=own.filter(t=>Math.abs(t.y-lab.y)<1.5&&t.x>=start-19&&t.x<bound&&/^\d+(?:\.\d+)?%$/.test(norm(t)));
   return values.length===1?{value:Number(values[0].str.replace('%','')),cell:values[0],label:lab}:null;
  };
  const mer=metric('MER'),ptr=metric('PTR');
  if(mer&&ptr)panels.push({cls:h.cls,mer,ptr,page:page.page,years:h.years});
 }
 // Two independent printed panels cannot be collapsed or silently duplicated.
 if(new Set(panels.map(p=>p.cls.toLowerCase())).size!==panels.length)return [];
 return panels;
}
function extract_best(pages,profile,fund,date){
 if(!fund||fund==='Unknown Fund'||!bestTitle(fund)||date!==bestReportDate(pages))return [];
 const found=[],names=new Set();
 for(const page of pages){
  for(const p of bestNativePanels(page,date)){
   if(names.has(p.cls.toLowerCase()))return [];
   names.add(p.cls.toLowerCase());
   found.push({cls:p.cls,quality:3,values:{MER:p.mer.value,TER:null,PTR:p.ptr.value},
    evidence:{MER:{page:page.page,source:'Published current-period MER ratio cell',method:'native-js'},
              PTR:{page:page.page,source:'Published current-period portfolio turnover cell',method:'native-js'}}});
  }
 }
 return found;
}
// @mrfp:evidence
const evidencePolicy_best={stamps:{bestNativeRatioVersion:1}};
function bestEvClean(s){return String(s||'').normalize('NFKC').replace(/\s+/g,' ').trim();}
function validateDocumentEvidence_best(pages,row){
 const title=bestEvClean(row.fund_name),top=pages?.[0],report=pages?.[1];
 if(!top||!report||!title||!/\b(?:Fund|Pool|Portfolio)(?:\s+(?:Inc|Ltd)\.?)?$/i.test(title))return false;
 if(![top,report].every(p=>(p.items||[]).some(i=>bestEvClean(i.str).toLowerCase()===title.toLowerCase())))return false;
 if(!/\binfo@bestfunds\.ca\b/i.test(report.text||''))return false;
 const date=String(row.report_date||''),m=/\bFor\s+the\s+(?:six-month\s+period|year)\s+ended\s+([A-Za-z]+)\s+(\d{1,2}),?\s+(20\d{2})/i.exec(report.text||'');
 if(!m)return false;
 const mons={january:'01',february:'02',march:'03',april:'04',may:'05',june:'06',july:'07',august:'08',september:'09',october:'10',november:'11',december:'12'};
 return date===`${m[3]}-${mons[m[1].toLowerCase()]}-${m[2].padStart(2,'0')}`;
}
function bestEvClass(raw){
 const m=/^(Class\s+[A-Z][A-Z0-9-]{0,11}\s+Shares?)\s*,\s*(Series\s+[A-Z][A-Z0-9-]{0,11})$/i.exec(bestEvClean(raw));
 if(!m)return null;
 const a=mrfpV7SeriesLabel(m[1]),b=mrfpV7SeriesLabel(m[2]);
 return a&&b?`${a}, ${b}`:null;
}
function locateCell_best(page,lines,row,key,value,context){
 if(!page||page.ocrUsed||!Array.isArray(page.items)||!['MER','PTR'].includes(key)||!Number.isFinite(value))return null;
 const own=page.items,year=Number(String(row.report_date||'').slice(0,4));
 const norm=t=>bestEvClean(t.str),ratios=own.filter(it=>/^Ratios\s+and\s+Supplemental\s+Data$/i.test(norm(it)));
 if(ratios.length!==1)return null;
 // The actual report heading on the evidence page must match the date, not
 // just a similar date in a holdings table or a historical comparison.
 const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
 const iso=String(row.report_date||''),print=`${months[Number(iso.slice(5,7))-1]} ${Number(iso.slice(8,10))}, ${year}`;
 if(!bestEvClean((page.text||'').split('\n').slice(0,5).join(' ')).toLowerCase().includes(print.toLowerCase()))return null;
 const heads=[];
 for(const h of own){
  if(h.y>=ratios[0].y-3||!/^Class\s+[A-Z][A-Z0-9-]*\s+Shares?\s*,\s*Series\s+[A-Z][A-Z0-9-]*$/i.test(norm(h)))continue;
  let combined=h.str,end=h.x+h.w;
  for(const t of own.filter(t=>Math.abs(t.y-h.y)<1.25&&t.x>=h.x+h.w-.5&&t.x<=h.x+h.w+4).sort((a,b)=>a.x-b.x)){
   if(t.x-end>4||!/^[A-Z0-9-]{1,5}$/.test(norm(t)))break;
   combined+=t.str;end=t.x+t.w;
  }
  const cls=bestEvClass(combined);if(!cls)continue;
  const yrs=own.filter(t=>/^20\d{2}$/.test(norm(t))&&Math.abs(t.y-h.y)<1.25&&t.x>h.x+h.w+25).sort((a,b)=>a.x-b.x);
  if(yrs.length<2||Number(yrs[0].str)!==year||yrs.some((t,i)=>i&&Number(t.str)>=Number(yrs[i-1].str)))continue;
  heads.push({cls,heading:h,yrs});
 }
 heads.sort((a,b)=>b.heading.y-a.heading.y);
 const hits=[];
 for(let i=0;i<heads.length;i++){
  const h=heads[i];if(h.cls.toLowerCase()!==String(row.class_name||'').toLowerCase())continue;
  const lower=heads[i+1]?.heading.y??0,top=h.heading.y,firstX=h.yrs[0].x,bound=(firstX+h.yrs[1].x)/2;
  const labels=own.filter(t=>t.y<top-4&&t.y>lower+4&&t.x<firstX-20);
  const re=key==='MER'?/^Management\s+expense\s+ratio\s*(?:\(\d+\))?$/i:/^Portfolio\s+turnover(?:\s+rate)?\s*(?:\(\d+\))?$/i;
  const exact=labels.filter(it=>re.test(norm(it))&&!(key==='MER'&&labels.some(next=>next.y<it.y-3&&it.y-next.y<15&&Math.abs(next.x-it.x)<4&&/^before\b/i.test(norm(next)))));if(exact.length!==1)continue;
  const cell=own.filter(t=>Math.abs(t.y-exact[0].y)<1.5&&t.x>=firstX-19&&t.x<bound&&/^\d+(?:\.\d+)?%$/.test(norm(t))&&Math.abs(Number(t.str.replace('%',''))-value)<1e-8);
  if(cell.length===1)hits.push(cell[0]);
 }
 if(hits.length!==1)return null;
 const it=hits[0];
 return {value,raw:it.str,x:it.x,box:{x:Math.max(0,it.x-1),y:it.y-1,w:it.w+2,h:it.h+2},page:page.page,metric:key,kind:'best-native-current-year-ratio-cell'};
}
