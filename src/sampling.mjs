// Sample across the full document and transmit only the excerpts being checked.
export function sampleSections(rows,eligible){
 const count=Math.min(eligible.length,10)
 return Array.from({length:count},(_,i)=>{
  const {first,last}=eligible[Math.round(i*(eligible.length-1)/(count-1||1))]
  const passage=rows.slice(first-1,last).map(r=>r.text).join('').trim()
  const offset=Math.max(0,Math.floor((passage.length-1600)/2))
  return {first,last,text:passage.slice(offset,offset+1600)}
 })
}
