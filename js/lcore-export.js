/* LCORE loader export. Pure client-side mapping validation + UTF-8 text serialization.
   No PDF extraction or saved filter/extraction records are modified. */
(function(global){
'use strict';
const HEADERS=['Lipper ID','MER','TER','PTR','MRFP Date (MM/DD/YYYY)'];
const unique=values=>[...new Set(values.filter(Boolean))];
const str=value=>value===null||value===undefined?'':String(value).trim();
const cleanId=value=>str(value).replace(/[\r\n\t]/g,' ');
const nil=value=>value===null||value===undefined||value==='';
function dateUS(value){
 const input=str(value);if(!input)return '';
 let yy,mm,dd,m;
 if((m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(input))){[,yy,mm,dd]=m;}
 else if((m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(input))){[,mm,dd,yy]=m;}
 else return '';
 const y=+yy,month=+mm,day=+dd;
 const d=new Date(Date.UTC(y,month-1,day));
 if(y<1900||y>2100||d.getUTCFullYear()!==y||d.getUTCMonth()!==month-1||d.getUTCDate()!==day)return '';
 return String(month).padStart(2,'0')+'/'+String(day).padStart(2,'0')+'/'+yy;
}
function metric(value){
 if(nil(value))return '';
 const raw=str(value),n=Number(raw);
 if(!Number.isFinite(n))return '';
 // Keep native precision; show two decimal places for the common ratio scale.
 if(!raw.includes('e')&&!raw.includes('E')&&raw.includes('.')&&raw.split('.')[1].length>2)return raw;
 return n.toFixed(2);
}
function classGroup(item,index){
 // The application supplies a canonical class identity computed by its own matcher.
 return str(item.groupKey)||('row:'+index);
}
/** rows: [{row,groupKey,groupLabel}], inputs: [{name,ids,targets:[rowIndex]}]. */
function prepare(rows,inputs=[]){
 const items=rows.map((item,index)=>({row:item.row||{},groupKey:classGroup(item,index),groupLabel:str(item.groupLabel)||str(item.row?.class_name)||'Fund level'}));
 const issues=[],direct=[];
 inputs.forEach((input,index)=>{
  const ids=unique((input.ids||[input.lipperId]).map(cleanId));
  if(!ids.length)return;
  const groupMap=new Map();
  for(const rowIndex of input.targets||[]){
   const item=items[rowIndex];if(item&&!groupMap.has(item.groupKey))groupMap.set(item.groupKey,item.groupLabel);
  }
  if(!groupMap.size)return;
  const groups=[...groupMap].map(([key,label])=>({key,label}));
  if(groups.length===1&&ids.length===1){direct.push({group:groups[0].key,id:ids[0]});return;}
  const options=[];
  for(const id of ids)for(const group of groups)options.push({value:'id'+options.length,label:groups.length>1||ids.length>1?`${group.label} — Lipper ID ${id}`:group.label,group:group.key,id});
  issues.push({key:'issue'+index,name:str(input.name)||'Imported fund entry',ids,groups,options});
 });
 return {items,issues,direct};
}
/** User decisions are scoped to one export. Nothing is written back to the filter or database. */
function resolve(plan,choices={},conflictChoices={},duplicateChoices={}){
 const assigns=new Map();
 const add=(group,id)=>{if(!assigns.has(group))assigns.set(group,new Set());assigns.get(group).add(id);};
 for(const {group,id} of plan.direct)add(group,id);
 const pending=[];
 for(const issue of plan.issues){
  const selection=choices[issue.key];
  if(selection==='blank')continue;
  const option=issue.options.find(o=>o.value===selection);
  if(!option){pending.push(issue);continue;}
  add(option.group,option.id);
 }
 const conflicts=[],groupIds=new Map();
 for(const [group,set] of assigns){
  const ids=[...set];
  if(ids.length===1){groupIds.set(group,ids[0]);continue;}
  const selected=conflictChoices[group];
  if(selected==='blank'){groupIds.set(group,'');continue;}
  if(ids.includes(selected)){groupIds.set(group,selected);continue;}
  conflicts.push({group,label:plan.items.find(i=>i.groupKey===group)?.groupLabel||group,ids});
  groupIds.set(group,'');
 }
 const byId=new Map();
 for(const [group,id] of groupIds){if(!id)continue;if(!byId.has(id))byId.set(id,[]);byId.get(id).push(group);}
 const duplicates=[];
 for(const [id,groups] of byId){
  if(groups.length<2)continue;
  const choice=duplicateChoices[id];
  if(choice==='blank'){for(const group of groups)groupIds.set(group,'');continue;}
  if(groups.includes(choice)){
   for(const group of groups)if(group!==choice)groupIds.set(group,'');
   continue;
  }
  duplicates.push({id,groups:groups.map(key=>({key,label:plan.items.find(i=>i.groupKey===key)?.groupLabel||key}))});
  for(const group of groups)groupIds.set(group,'');
 }
 const rows=plan.items.map(item=>({...item.row,lipperId:groupIds.get(item.groupKey)||''}));
 return {rows,pending,conflicts,duplicates,ready:!pending.length&&!conflicts.length&&!duplicates.length};
}
function serialize(rows,type){
 if(type!=='txt'&&type!=='csv')throw Error('Unsupported LCORE export type');
 const quoteCsv=value=>'"'+str(value).replace(/"/g,'""')+'"';
 const rowsData=[HEADERS,...rows.map(row=>[
  cleanId(row.lipperId),metric(row.MER),metric(row.TER),metric(row.PTR),dateUS(row.report_date)
 ])];
 if(type==='csv')return rowsData.map((line,i)=>i===0?line.join(','):line.map(quoteCsv).join(',')).join('\r\n')+'\r\n';
 return rowsData.map(line=>line.map(cell=>str(cell).replace(/[\t\r\n]/g,' ')).join('\t')).join('\r\n')+'\r\n';
}
global.MRFP_LCORE_EXPORT={HEADERS,prepare,resolve,serialize,dateUS,metric};
})(globalThis);
