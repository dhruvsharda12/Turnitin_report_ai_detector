// Alternate sentence boundaries probe local variation without changing word totals.
export function deepScan(rows,windows,classify){
 const checks=[]
 function add(start,end,parents){
  const slice=rows.slice(start,end)
  const words=slice.reduce((n,r)=>n+r.n,0)
  if(words<200 || words>500)return
  const {score,band,reason,sensitivity,factors}=classify(slice.map(r=>r.text).join(''))
  const nearby=parents.map(w=>w.band)
  const different=['AI-like','Human-like'].includes(band)&&!nearby.includes(band)
  checks.push({first:start+1,last:end,words,score,band,reason,sensitivity,factors,nearby,different})
 }
 for(let i=1;i<windows.length;i++){
  const a=windows[i-1],b=windows[i]
  let start=a.last,end=a.last,left=0,right=0
  while(start>a.first-1&&left<145)left+=rows[--start].n
  while(end<b.last&&right<145)right+=rows[end++].n
  add(start,end,[a,b])
 }
 if(windows.length===1&&windows[0].words>=300){
  let start=rows.length,end=0,left=0,right=0
  while(end<rows.length&&left<220)left+=rows[end++].n
  while(start>0&&right<220)right+=rows[--start].n
  if(end<rows.length)add(0,end,windows)
  if(start>0)add(start,rows.length,windows)
 }
 return checks
}

export function crossChecks(r){
 const neural=new Map((r.neural?.results||[]).map(n=>[n.first,n]))
 const conflicts=[]
 for(const w of r.windows){
  const n=neural.get(w.first)
  if(n&&['Human-like','AI-like'].includes(w.band)&&['Human-like','AI-like'].includes(n.band)&&w.band!==n.band)
   conflicts.push({...w,neuralBand:n.band})
 }
 return conflicts
}
