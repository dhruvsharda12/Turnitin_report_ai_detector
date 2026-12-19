// Normalize by assessed words only. Coverage always uses all eligible words.
export function summarizeSections(windows) {
 const total=windows.reduce((sum,w)=>sum+w.words,0)
 const valid=windows.filter(w=>w.score!==null)
 const assessed=valid.reduce((sum,w)=>sum+w.words,0)
 const coverage={assessed,total,sections:valid.length,count:windows.length}
 if(windows.length===1){
  const {probes,...single}=windows[0]
  return {...single,coverage}
 }
 if(!assessed)return {score:null,band:'Withheld',reason:'No section met the English prose and quality checks. See section details.',coverage,factors:[]}
 const average=fn=>valid.reduce((sum,w)=>sum+w.words*fn(w),0)/assessed
 const score=average(w=>w.score)
 // Reset the SAME feature across all sections for each probe.
 const probes=valid[0].probes.map((_,i)=>average(w=>w.probes[i]))
 const low=Math.min(score,...probes),high=Math.max(score,...probes)
 const fragile=(score>=.8&&low<.8)||(score<=.2&&high>.2)
 const mixed=valid.some(w=>w.band==='AI-like')&&valid.some(w=>w.band==='Human-like')
 const limited=assessed<total*.7
 const band=limited?'Partial reading':mixed?'Mixed signals':fragile?'Inconclusive':
  score>=.8?'AI-like':score<=.2?'Human-like':'Inconclusive'
 // Keep tentative trends separate from the strict band and risk rating.
 let trend=''
 if(band==='Inconclusive'&&fragile){
  const counts=breakdown(valid)
  if(high<.5&&score<=.2&&counts['AI-like']===0&&valid.filter(w=>w.band==='Human-like').length>=2)trend='Human-leaning'
  if(low>.5&&score>=.8&&counts['Human-like']===0&&valid.filter(w=>w.band==='AI-like').length>=2)trend='AI-leaning'
 }
 return {score,band,trend,sensitivity:{low,high,fragile},coverage,factors:[],
  reason:limited?'Under 70% of eligible words could be assessed. No overall label.':''}
}

export const categories=['AI-like','Human-like','Inconclusive','Withheld']
export function breakdown(windows){
 const counts=Object.fromEntries(categories.map(name=>[name,0]))
 for(const w of windows)counts[w.band]+=w.words
 return counts
}
