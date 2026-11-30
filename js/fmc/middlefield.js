/* FMC adapter: middlefield. One owner for detection, extraction and dedicated evidence rules.
 * This is developer source; use `node dev-tools/build.cjs` for browser-safe bundles. */
// @mrfp:profile
const middlefield={key:'middlefield',label:'Middlefield',style:'middlefield',signatures:[/MIDDLEFIELD CORPORATE PROFILE/i,/\bMIDDLEFIELD\s+(?:MUTUAL FUNDS|GLOBAL|LIMITED)\b/i,/Middlefield Limited/i],title:/^\s*(MIDDLEFIELD\s+[A-Z\s.]{4,100}(?:FUND|CLASS|ETF))\s*$/im};

const fmcConfig_middlefield={issuerPrefix:/^Middlefield\s/i,startAtRatioHeading:true};

// A split-share MRFP prints the Class in its primary MER row, not in the
// ratio heading. This native-cell schema is deliberately independent of the
// older Middlefield ETF/Series parsers and is shared by extraction/evidence.
function middlefieldSplitSharePanel(page,date){
 if(!page||page.ocrUsed||!Array.isArray(page.items)||!/^20\d\d-\d\d-\d\d$/.test(date||''))return null;
 const items=page.items.filter(t=>t&&typeof t.str==='string'&&Number.isFinite(t.x)&&Number.isFinite(t.y));
 const tidy=t=>String(t||'').replace(/\s+/g,' ').trim();
 const head=items.filter(t=>/^Ratios?\s+and\s+Supplemental\s+Data$/i.test(tidy(t.str)));
 if(head.length!==1)return null;
 const heading=head[0];
 const header=items.filter(t=>t.y<heading.y&&heading.y-t.y<38&&t.x>185&&t.x<570);
 const [year,month,day]=date.split('-').map(Number);
 const years=header.filter(t=>new RegExp('\\b'+year+'\\b').test(t.str));
 if(years.length!==1)return null;
 const yearItem=years[0];
 // An interim heading wraps the month above "30, 2026". Validate the full
 // month/day of the current column rather than assuming the first year token.
 if(month!==12||day!==31){
  const monthWord=['January','February','March','April','May','June','July','August','September','October','November','December'][month-1];
  if(!monthWord||!new RegExp('\\b'+day+'\\s*,?\\s*'+year+'\\b').test(yearItem.str))return null;
  if(!header.some(t=>new RegExp('^'+monthWord+'$','i').test(tidy(t.str))&&Math.abs(t.x-yearItem.x)<30&&t.y>yearItem.y&&t.y-yearItem.y<20))return null;
 }
 const merHeads=items.filter(t=>t.x<220&&t.y<yearItem.y-20&&yearItem.y-t.y<145&&/^Management\s+Expense\s+Ratio\b/i.test(tidy(t.str)));
 const ptrHeads=items.filter(t=>t.x<220&&t.y<yearItem.y-20&&yearItem.y-t.y<185&&/^Portfolio\s+Turnover\s+(?:Rate|Ratio)\b/i.test(tidy(t.str)));
 if(merHeads.length!==1||ptrHeads.length!==1)return null;
 const merHead=merHeads[0],ptrHead=ptrHeads[0];
 if(!(merHead.y>ptrHead.y+15))return null;
 // The primary MER heading may be split over two physical rows. Bind the
 // complete published Class name, rather than infer it from narrative text.
 const owner=items.filter(t=>t.x<270&&t.y<=merHead.y+1&&merHead.y-t.y<24&&t.y>ptrHead.y+25)
  .filter(t=>!/^(?:\(\d+\)|\d+)$/i.test(tidy(t.str)))
  .sort((a,b)=>b.y-a.y||a.x-b.x).map(t=>tidy(t.str)).join(' ');
 const ownerMatch=/\b(Class\s+[A-Z][A-Z0-9-]{0,10}\s+Shares?)\b/i.exec(owner);
 if(!ownerMatch)return null;
 const cls=tidy(ownerMatch[1]);
 function cellBelow(label,maxDrop){
  const candidates=items.filter(t=>/^\d+(?:\.\d+)?%$/.test(tidy(t.str))&&t.x>185&&t.y<=label.y+1&&label.y-t.y<=maxDrop);
  const current=candidates.filter(t=>Math.abs(t.x-yearItem.x)<24);
  // A reported metric must have exactly one physical cell in the current
  // date column, not a duplicated value from the history/other ratio row.
  if(current.length!==1)return null;
  const target=current[0];
  // Header-bound native cells also support first-period tables that lack
  // any historical comparison columns.
  return {value:Number(tidy(target.str).slice(0,-1)),item:target};
 }
 const MER=cellBelow(merHead,16),PTR=cellBelow(ptrHead,4);
 if(!MER||!PTR)return null;
 return {cls,MER,PTR,page:page.page};
}


// @mrfp:extraction
function middlefieldTable(pages){
 const parsed=[];for(const page of pages){const lines=page.text.split(/\r?\n/);for(let i=0;i<lines.length;i++){if(!/Ratios?\s+and\s+Supplemental\s+Data\s*[-–]/i.test(lines[i]))continue;const sourceHead=lines[i]+' '+(lines[i+1]||'');const previous=/Series\s+([AF])\b/i.exec(sourceHead);const phrase=sourceHead.replace(/^.*?Ratios?\s+and\s+Supplemental\s+Data\s*[-–]\s*/i,'').trim();const newMatch=/^(Series\s+[A-Z][A-Z0-9-]*|[A-Za-z][A-Za-z'-]{2,30}\s+Series)\b/i.exec(phrase);const cls=previous?'Series '+previous[1]:newMatch?.[1];if(!cls)continue;let end=i+100;for(let j=i+1;j<Math.min(i+100,lines.length);j++){if(/Ratios?\s+and\s+Supplemental\s+Data\s*[-–]/i.test(lines[j])){end=j;break;}}const block=lines.slice(i+1,end).join('\n');const raw={};const ev={};let n=0;for(const key of ['MER','TER','PTR']){const m=findMetric(block,key);if(m.found){n++;raw[key]=m.value;if(m.value!==null)ev[key]={page:page.page,source:key+' (ratio table)',method:'native-js'};}}if(n>=2)parsed.push({cls,values:raw,evidence:ev,quality:n});}}return parsed;
}
// Batch 3 extension: Middlefield mutual-class and single ETF report layouts.
// The original middlefieldTable() remains the primary parser; this supplements
// only missing sections, never overrides an existing verified series row.
function middlefieldReportDate(pages){
 // Cover art states only the report year. The repeated official report
 // heading on later pages carries the exact six-month/year end date.
 const pattern=/\bFOR\s+THE\s+(?:SIX\s+MONTHS|YEAR)\s+ENDED\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2}),?\s+(20\d{2})\b/i;
 for(const pg of pages.slice(0,12)){
  const m=pattern.exec(String(pg.text||''));if(!m)continue;
  const month=months[m[1].slice(0,3).toLowerCase()];
  return `${m[3]}-${String(month).padStart(2,'0')}-${m[2].padStart(2,'0')}`;
 }
 return reportDate(pages);
}
function middlefieldFallback(pages,fund,date){
 const out=new Map();if(!date)return [];
 const year=date.slice(0,4);
 const percent=/([—–−-]|\d+(?:\.\d+)?|\.\d+)\s*%/;
 function readMetric(lines,metric){
  const re=metric==='MER'?/^\s*Management\s+Expense\s+Ratio\b(?!\s+before)/i:
    metric==='TER'?/^\s*Trading\s+Expense\s+Ratio\b/i:/^\s*Portfolio\s+Turnover\s+(?:Rate|Ratio)\b/i;
  for(let i=0;i<lines.length;i++){
   if(!re.test(lines[i]))continue;
   for(let j=i;j<Math.min(i+5,lines.length);j++){
    // Do not borrow a number from a different metric or the next table.
    if(j>i && /^(?:\s*(?:Management|Trading)\s+Expense\s+Ratio|\s*Portfolio\s+Turnover|\s*MER\s*\()/i.test(lines[j]))break;
    const m=percent.exec(lines[j]);if(m)return {seen:true,value:toNumber(m[1])};
   }
   return {seen:false,value:null};
  }
  return {seen:false,value:null};
 }
 for(const pg of pages){
  const lines=String(pg.text||'').split(/\r?\n/),headings=[];
  for(let i=0;i<lines.length;i++){
   if(!/^\s*Ratios?\s+and\s+Supplemental\s+Data\b(?!\s+are)/i.test(lines[i]))continue;
   // Require actual ratio table context, not narrative mentioning the heading.
   const follow=lines.slice(i+1,i+12).join(' ');
   if(!new RegExp('\\b'+year+'\\b').test(follow))continue;
   const joined=lines.slice(i,i+4).join(' ');
   const series=/\b(Series\s+[A-Z][A-Z0-9]*)\b/i.exec(joined);
   if(!series && !/\bETF\b/i.test(fund))continue;
   headings.push({idx:i,cls:series?clean(series[1]):'ETF Units'});
  }
  for(let j=0;j<headings.length;j++){
   const h=headings[j];const end=headings[j+1]?.idx??lines.length;
   const block=lines.slice(h.idx,end);
   const vals={},evidence={};let quality=0;
   for(const metric of ['MER','TER','PTR']){
    const r=readMetric(block,metric);vals[metric]=r.value;
    if(r.seen){quality++;evidence[metric]={page:pg.page,source:metric+' (Middlefield current-period ratio table)',method:'native-js'};}
   }
   if(quality>=2&&!out.has(h.cls))out.set(h.cls,{cls:h.cls,values:vals,evidence,quality});
  }
 }
 return [...out.values()];
}

// First Trust U.S. technology MRFP has two ticker-specific blocks on the
// same page. The first financial column is the current reported year.

function extract_middlefield(pages,p,fund,date){
 const parsed=middlefieldTable(pages);const extra=middlefieldFallback(pages,fund,date);
 const found=new Set(parsed.map(x=>x.cls.toLowerCase()));
 for(const row of extra)if(!found.has(row.cls.toLowerCase()))parsed.push(row);
 // Split-share reports have standalone ratio headings, unlike the ETF and
 // Series reports above. Only accept native, date-aligned financial panels.
 if(fund&&fund!=='Unknown Fund'&&date){
  const candidates=pages.map(page=>middlefieldSplitSharePanel(page,date)).filter(Boolean);
  const counts=new Map();for(const panel of candidates){const id=panel.cls.toLowerCase();counts.set(id,(counts.get(id)||0)+1);}
  for(const panel of candidates){
   const id=panel.cls.toLowerCase();
   // Duplicated same-Class ratio panels are ambiguous, even when their
   // displayed values happen to match. Do not silently accept the first.
   if(counts.get(id)!==1||found.has(id))continue;
   found.add(id);
   const evidence={};for(const key of ['MER','PTR'])evidence[key]={page:panel.page,source:key+' (Middlefield split-share ratio table)',method:'native-js'};
   parsed.push({cls:panel.cls,values:{MER:panel.MER.value,TER:null,PTR:panel.PTR.value},evidence,quality:2});
  }
 }
 return parsed;
}
// Official split-share fund names can omit the Middlefield brand entirely.
// Read the current report's cover, and separately corroborate the manager in
// its MRFP/financial statements; never use an individual fund-name allowlist.
function identifyFundEarly_middlefield(pages,p,head){
 if(p.key!=='middlefield')return undefined;
 const cover=String(pages[0]?.text||'').split(/\r?\n/).map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean);
 const current=cover.findIndex(t=>/^SPLIT\s+CORP\.?$/i.test(t));
 if(current<1||current>12)return undefined;
 const prefix=cover[current-1];
 if(!/^[A-Za-z][A-Za-z0-9 &.'-]{3,90}$/.test(prefix)||/\b(?:REPORT|ANNUAL|MIDDLEFIELD)\b/i.test(prefix))return undefined;
 const pagesText=pages.slice(4,22).map(pg=>String(pg.text||'')).join('\n');
 if(!/Middlefield Limited\s*\(the [“"']?Manager/i.test(pagesText)&&
    !/Middlefield Limited[^\n]{0,120}(?:manager|advisor)/i.test(pagesText))return undefined;
 const proposed=(prefix+' '+cover[current]).replace(/\s+/g,' ').trim();
 if(!pages.slice(5,12).some(pg=>String(pg.text||'').replace(/\s+/g,' ').toLowerCase().includes(proposed.toLowerCase())))return undefined;
 return proposed.toLowerCase().replace(/\b[a-z]/g,letter=>letter.toUpperCase()).replace(/\bCorp\.?$/i,'Corp.');
}

// Adapter-owned fund title strategy (original v6 rule, unchanged).
function identifyFundLate_middlefield(pages,p,head){
if(p.key==='middlefield'){
    const m=head.match(/\b(MIDDLEFIELD\s+(?:GLOBAL\s+)?(?:[A-Z]+\s+){0,6}FUND)\b/i);
    if(m)return clean(m[1]).toUpperCase();
    // Middlefield covers often print the official name across 3-4 lines.
    // Only inspect the actual cover, not fund mentions in annual-report prose.
    const cover=String(pages[0]?.text||'').split(/\r?\n/).map(clean);
    for(let i=0;i<Math.min(cover.length,18);i++){
      if(!/^MIDDLEFIELD$/i.test(cover[i]))continue;
      for(let n=1;n<=5;n++){
        const candidate=clean(cover.slice(i,i+n+1).join(' '));
        if(/^MIDDLEFIELD\s+[A-Z0-9 .&'-]{5,120}\s+(?:FUND|CLASS|ETF)$/i.test(candidate))return candidate.toUpperCase();
      }
    }
  }
}

// Class heading recognition is issuer-owned; shared core only dispatches.
function classHeading_middlefield(line){
 const style='middlefield';const s=line.replace(/\u00a0/g,' ').replace(/\*+/g,'').trim();let m;
 if(style==='middlefield'){m=/^Ratios\s+and\s+Supplemental\s+Data\s*[-–]\s*(.+?)\s*$/i.exec(s);return m?mrfpV7SeriesLabel(m[1]):null;}
 return null;
}

function selectReportDate_middlefield(pages){return middlefieldReportDate(pages);}

// @mrfp:evidence
// The evidence bundle is compiled independently of extraction. Mirror the
// exact native schema so source boxes are verified without heuristic fallback.
function middlefieldEvidenceSplitSharePanel(page,date){
 if(!page||page.ocrUsed||!Array.isArray(page.items)||!/^20\d\d-\d\d-\d\d$/.test(date||''))return null;
 const items=page.items.filter(t=>t&&typeof t.str==='string'&&Number.isFinite(t.x)&&Number.isFinite(t.y));
 const tidy=t=>String(t||'').replace(/\s+/g,' ').trim();
 const head=items.filter(t=>/^Ratios?\s+and\s+Supplemental\s+Data$/i.test(tidy(t.str)));
 if(head.length!==1)return null;
 const heading=head[0];
 const header=items.filter(t=>t.y<heading.y&&heading.y-t.y<38&&t.x>185&&t.x<570);
 const [year,month,day]=date.split('-').map(Number);
 const years=header.filter(t=>new RegExp('\\b'+year+'\\b').test(t.str));
 if(years.length!==1)return null;
 const yearItem=years[0];
 // An interim heading wraps the month above "30, 2026". Validate the full
 // month/day of the current column rather than assuming the first year token.
 if(month!==12||day!==31){
  const monthWord=['January','February','March','April','May','June','July','August','September','October','November','December'][month-1];
  if(!monthWord||!new RegExp('\\b'+day+'\\s*,?\\s*'+year+'\\b').test(yearItem.str))return null;
  if(!header.some(t=>new RegExp('^'+monthWord+'$','i').test(tidy(t.str))&&Math.abs(t.x-yearItem.x)<30&&t.y>yearItem.y&&t.y-yearItem.y<20))return null;
 }
 const merHeads=items.filter(t=>t.x<220&&t.y<yearItem.y-20&&yearItem.y-t.y<145&&/^Management\s+Expense\s+Ratio\b/i.test(tidy(t.str)));
 const ptrHeads=items.filter(t=>t.x<220&&t.y<yearItem.y-20&&yearItem.y-t.y<185&&/^Portfolio\s+Turnover\s+(?:Rate|Ratio)\b/i.test(tidy(t.str)));
 if(merHeads.length!==1||ptrHeads.length!==1)return null;
 const merHead=merHeads[0],ptrHead=ptrHeads[0];
 if(!(merHead.y>ptrHead.y+15))return null;
 // The primary MER heading may be split over two physical rows. Bind the
 // complete published Class name, rather than infer it from narrative text.
 const owner=items.filter(t=>t.x<270&&t.y<=merHead.y+1&&merHead.y-t.y<24&&t.y>ptrHead.y+25)
  .filter(t=>!/^(?:\(\d+\)|\d+)$/i.test(tidy(t.str)))
  .sort((a,b)=>b.y-a.y||a.x-b.x).map(t=>tidy(t.str)).join(' ');
 const ownerMatch=/\b(Class\s+[A-Z][A-Z0-9-]{0,10}\s+Shares?)\b/i.exec(owner);
 if(!ownerMatch)return null;
 const cls=tidy(ownerMatch[1]);
 function cellBelow(label,maxDrop){
  const candidates=items.filter(t=>/^\d+(?:\.\d+)?%$/.test(tidy(t.str))&&t.x>185&&t.y<=label.y+1&&label.y-t.y<=maxDrop);
  const current=candidates.filter(t=>Math.abs(t.x-yearItem.x)<24);
  // A reported metric must have exactly one physical cell in the current
  // date column, not a duplicated value from the history/other ratio row.
  if(current.length!==1)return null;
  const target=current[0];
  // Header-bound native cells also support first-period tables that lack
  // any historical comparison columns.
  return {value:Number(tidy(target.str).slice(0,-1)),item:target};
 }
 const MER=cellBelow(merHead,16),PTR=cellBelow(ptrHead,4);
 if(!MER||!PTR)return null;
 return {cls,MER,PTR,page:page.page};
}

const evidenceLayout_middlefield={gapMerContinuation:true};

// Legacy saved-record stamps are retained exactly for History compatibility.
const evidencePolicy_middlefield={stamps:{lastGapLocatorVersion:1}};


// Enforce document identity for split-share rows even when a generic
// latest-year locator happens to find a matching numeric cell.
function validateDocumentEvidence_middlefield(pages,row){
 if(!/\bSplit\s+Corp\.?$/i.test(String(row.fund_name||''))||
    !/^Class\s+[A-Z][A-Z0-9-]{0,10}\s+Shares?$/i.test(String(row.class_name||'')))return true;
 if(!gapDocIdentity(pages,row))return false;
 const m=/^(20\d\d)-(\d\d)-(\d\d)$/.exec(String(row.report_date||''));
 if(!m)return false;
 const months=['JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE','JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER','DECEMBER'];
 const month=months[Number(m[2])-1];if(!month)return false;
 const dateRe=new RegExp('\\bFOR\\s+THE\\s+(?:SIX\\s+MONTHS|YEAR)\\s+ENDED\\s+'+month+'\\s+'+Number(m[3])+',?\\s+'+m[1]+'\\b','i');
 const report=pages.slice(4,10).map(p=>String(p.text||'')).join('\n');
 if(!dateRe.test(report))return false;
 return /Middlefield Limited[\s\S]{0,180}\b(?:Manager|Advisor)\b/i.test(pages.slice(4,22).map(p=>String(p.text||'')).join('\n'));
}

function locateGap_middlefield(page,lines,row,key,value){
 if(key!=='MER'&&key!=='PTR')return null;
 const panel=middlefieldEvidenceSplitSharePanel(page,row.report_date);
 if(panel){
  if(panel.cls.toLowerCase()!==String(row.class_name||'').trim().toLowerCase())return null;
  const metric=panel[key];
  if(!metric||Math.abs(metric.value-Number(value))>1e-8)return null;
  const t=metric.item;
  return {value:metric.value,isMissing:false,raw:t.str,
   box:{x:t.x-1,y:t.y-1,w:t.w+2,h:t.h+2}};
 }
 return gapEtfYearCell(page,lines,row,key,value);
}
