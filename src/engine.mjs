import {proseOnly} from './code.mjs'
import {deepScan} from './deep.mjs'
import {summarizeSections} from './sections.mjs'
import model from './model.mjs'
import {features,vocabularyVariety,split,tokens,mean,sd} from './features.mjs'
import {extractReferences,paragraphHeatmap,readabilityMetrics,riskSummary,scanForensics,scanPII,scanPolicyTerms} from './integrity.mjs'
export {model}
const round=x=>Math.round(x*100)/100
export function classify(text,keepProbes=false) {
 const x=features(text)
 const effects=model.names.map((name,i)=>{
  const z=(x[name]-model.mean[i])/model.scale[i]
  return {name,value:round(x[name]),effect:model.weights[i]*z,z}
 })
 const logit=effects.reduce((v,d)=>v+d.effect,model.bias)
 const sigmoid=x=>1/(1+Math.exp(-x))
 const score=sigmoid(logit)
 // Neutralize one standardized feature at a time, without refitting.
 const probes=effects.map(d=>sigmoid(logit-d.effect))
 const low=Math.min(score,...probes),high=Math.max(score,...probes)
 const fragile=(score>=.8&&low<.8)||(score<=.2&&high>.2)
 const w=tokens(text)
 const vocabulary=new Set('a an and of that or for in is the it be by with from to for as on who at has i can was this are which their but have'.split(' '))
 let reason=''
 if(w.length<200)reason='Use at least 200 eligible words for a model reading.'
 else if(w.filter(s=>vocabulary.has(s)).length/w.length<.08)reason='Insufficient English prose.'
 else if(effects.filter(e=>Math.abs(e.z)>4).length>=3 || Math.max(...effects.map(e=>Math.abs(e.z)))>12)reason='Writing style falls outside the model’s reference range.'
 if(!reason){
  const seen=new Set()
  let copied=0
  for(const sentence of split(text)){
   const words=tokens(sentence),key=words.join(' ')
   if(words.length>=6&&seen.has(key))copied+=words.length
   seen.add(key)
  }
  if(copied>=w.length*.35)reason='Too much repeated text. Check for duplicated passages.'
 }
 return {...(keepProbes&&!reason?{probes}:{}),score:reason?null:score,reason,sensitivity:reason?null:{low,high,fragile},
  band:reason?'Withheld':fragile?'Inconclusive':score>=.8?'AI-like':score<=.2?'Human-like':'Inconclusive',
  factors:reason?[]:effects.sort((a,b)=>Math.abs(b.effect)-Math.abs(a.effect)).slice(0,5).map(({name,value,effect})=>({name,value,effect:round(effect)}))}
}
function prepare(text,options){
 let t=text.replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g,'').normalize('NFKC')
 if(options.refs)t=t.split(/^[ \t]*(?:references|bibliography|works cited)[ \t]*:?[ \t]*\r?$/im)[0]
 const body=options.code===false?t:proseOnly(t)
 const listingWords=body===t?0:Math.max(0,tokens(t).length-tokens(body).length)
 t=body
 if(options.quotes)t=t.replace(/“[^”]{1,3000}”|"[^"]{1,3000}"/g,' ')
 return {body:t,listingWords}
}
export function clean(text,options){return prepare(text,options).body}
export function sourceIndex(sources,options){
 const size=options.size??8
 const data=sources.map(({name,text,url='',kind='Reference'})=>{
  const w=tokens(clean(text,options))
  const map=new Map()
  for(let j=0;j<=w.length-size;j++){
   const key=w.slice(j,j+size).join(' ')
   if(!map.has(key))map.set(key,j)
  }
  const trigrams=new Set()
  for(let j=0;j<=w.length-3;j++)trigrams.add(w[j]+' '+w[j+1]+' '+w[j+2])
  return {name,url,kind,w,map,trigrams}
 })
 return {size,data}
}
export function compare(w,index){
 const covered=new Uint8Array(w.length)
 const bySource=[]
 const keys=[]
 if(index.data.length)for(let j=0;j<=w.length-index.size;j++)keys.push(w.slice(j,j+index.size).join(' '))
 const matches=index.data.map(({name,url,kind,map,w:original})=>{
  const flags=new Uint8Array(w.length)
  let excerpt=''
  for(let j=0;j<keys.length;j++){
   const key=keys[j]
   const pos=map.get(key)
   if(pos===undefined)continue
   if(!excerpt)excerpt=original.slice(Math.max(0,pos-5),pos+index.size+5).join(' ')
   flags.fill(1,j,j+index.size)
   covered.fill(1,j,j+index.size)
  }
  bySource.push(flags)
  return {name,url,kind,words:flags.reduce((a,b)=>a+b,0),excerpt}
 })
 return {matches,covered,bySource}
}
function findNearMatch(parts,sourceData){
 if(parts.length<8||!sourceData.length)return null
 const total=parts.length-2
 if(total<6)return null
 const tri=[]
 for(let j=0;j<=parts.length-3;j++)tri.push(parts[j]+' '+parts[j+1]+' '+parts[j+2])
 let best=null
 for(let id=0;id<sourceData.length;id++){
  const set=sourceData[id].trigrams
  if(!set?.size)continue
  let hits=0
  for(const g of tri)if(set.has(g))hits++
  const ratio=hits/total
  if(hits>=3&&ratio>=0.45&&(!best||ratio>best.similarity))best={sourceId:id,similarity:round(ratio)}
 }
 return best
}
export function analyze(text,index,options={}){
 if(text.length>500000)throw Error('Use a document of at most 500,000 characters.')
 const {body,listingWords}=prepare(text,options),w=tokens(body)
 if(w.length<50)throw Error('Enter at least 50 words after exclusions.')
 const {matches,covered,bySource}=compare(w,index)
 const rows=[],openings=new Map()
 let offset=0, pending=''
 for(const s of split(body)){
  const parts=tokens(s)
  if(!parts.length){pending+=s;continue}
  const n=parts.length
  const row={text:pending+s,n,issues:[],matched:covered.slice(offset,offset+n).reduce((a,b)=>a+b,0)}
  row.spans=[]
  row.spanSources=[]
  if(row.matched){
   const units=[...row.text.matchAll(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)]
   for(let j=0;j<units.length;j++){
    if(!covered[offset+j])continue
    const start=units[j].index,end=start+units[j][0].length
    const ids=[]
    bySource.forEach((mask,id)=>{if(mask[offset+j])ids.push(id)})
    const prev=row.spanSources.at(-1)
    if(j&&covered[offset+j-1]&&prev.length===ids.length&&prev.every((id,k)=>ids[k]===id))row.spans.at(-1)[1]=end
    else {row.spans.push([start,end]);row.spanSources.push(ids)}
   }
  }
  row.sourceIds=[]
  if(row.matched)bySource.forEach((mask,id)=>{
   if(mask.subarray(offset,offset+n).includes(1))row.sourceIds.push(id)
  })
  row.near=row.matched?null:findNearMatch(parts,index.data)
  pending=''
  if(n>=5){
   const k=parts.slice(0,3).join(' ')
   if(!openings.has(k))openings.set(k,[])
   openings.get(k).push(row)
  }
  const phrase=s.match(/\b(in today[’']s (?:rapidly evolving|fast.paced|digital|modern) world|it is (?:important|essential|crucial) to (?:note|recognize|understand) that|plays? (?:a|an) (?:pivotal|crucial|vital|essential) role|in conclusion|delve into|ever.evolving landscape|a testament to|pave[s]? the way for|cannot be overstated|in the realm of|multifaceted approach|foster(?:ing)? a sense of)\b/i)
  if(phrase)row.issues.push('Stock expression “'+phrase[0]+'”')
  if(n>45)row.issues.push('Long sentence ('+n+' words)')
  rows.push(row)
  offset+=n
 }
 rows.at(-1).text+=pending
 for(const [key,list] of openings)if(list.length>1)for(const r of list)r.issues.push('Repeated opening “'+key+'” ('+list.length+' times)')
 for(let i=3;i<rows.length;i++){
  const batch=rows.slice(i-3,i+1),lens=batch.map(r=>r.n)
  if(Math.min(...lens)>=6 && Math.max(...lens)-Math.min(...lens)<=2)
   for(const r of batch)if(!r.issues.includes('Similar sentence lengths'))r.issues.push('Similar sentence lengths')
 }
 const lengths=rows.map(r=>r.n)
 const blocks=[]
 let current='',first=1,count=0,processed=0
 for(const [i,r] of rows.entries()){
  current+=r.text
  count+=r.n;processed+=r.n
  if(count>=310 && w.length-processed>=200){
   blocks.push({first,last:i+1,text:current})
   first=i+2;current='';count=0
  }
 }
 if(current)blocks.push({first,last:rows.length,text:current})
 const sections=blocks.map(({first,last,text})=>({first,last,words:tokens(text).length,...classify(text,true)}))
 const result=summarizeSections(sections)
 const windows=sections.map(({probes,...w})=>w)
 const checks=options.deep===false?[]:deepScan(rows,windows,classify)
 const aiCoverage=result.score===null?null:round(100*windows.filter(b=>b.band==='AI-like').reduce((s,b)=>s+b.words,0)/w.length)
 const nearWords=matches.length?rows.reduce((s,r)=>s+(r.near?r.n:0),0):null
 const readability=readabilityMetrics(body,rows.length,w)
 const forensics=scanForensics(text)
 const pii=scanPII(text)
 const extractedRefs=extractReferences(text)
 const paragraphs=paragraphHeatmap(body,classify)
 const policyHits=scanPolicyTerms(body,options.policyTerms)
 const matchedCount=matches.length?covered.reduce((a,b)=>a+b,0):null
 const risk=riskSummary({result,matched:matchedCount,words:w.length,forensics,pii,nearWords})
 return {model:model.version,listingWords,options,words:w.length,removed:Math.max(0,tokens(text).length-w.length),
  sentences:rows.length,mean:round(mean(lengths)),variation:round(sd(lengths)),diversity:round(vocabularyVariety(w)*100),
  invisible:(text.match(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g)||[]).length,
  citations:(body.match(/\[\d+(?:[,– -]+\d+)*\]|\([^()\n]{1,70}\b(?:19|20)\d{2}[a-z]?\)/g)||[]).length,
  flags:rows.filter(r=>r.issues.length).length,matched:matchedCount,
  nearWords,aiCoverage,readability,forensics,pii,extractedRefs,paragraphs,policyHits,risk,
  matches,rows,windows,checks,result}
}
