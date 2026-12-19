// Preserve line boundaries for syntax-heavy PDF pages. Ordinary wrapped
// English must still be joined before sentence segmentation.
export function syntax(line){
 const s=line.trim()
 if(/^(?:for .{1,80} in .{1,80}:|if .{1,100}:\s*\w+\(|\w+\.\w+\([^)]*\)\s+(?:for|except)\b|!\s*(?:pip|mv|mkdir|cp)\s)/.test(s))return true
 return /^(?:<!DOCTYPE html|<\/?[a-z][\w-]*(?:\s[^>]*|\/?)[>]|\{%|\/\*|@keyframes\b)/i.test(s) ||
 /^(?:from [\w.]+ import |import [\w.]+(?:$| as |,)|(?:async )?def \w+\s*\(|(?:const|let|var|function) \w+\s*[=(]|(?:print|console\.log)\s*\(|[\w.]+\s*=(?!=)\s*(?:[\w.]+\(|["\x27\[{]|\d+\s*[,;]?$|\w+\s*$)|[\w.-]+\s*:\s*[^;]+;\s*$)/.test(s) ||
 /^(?:from |import )/.test(s) && /(?:\b\w\s+){3}/.test(s) ||
 /[{};]/.test(s) && /[{};]\s*$/.test(s) && /[:=({}]/.test(s) ||
 /[=()]|\[/.test(s) && !/^\w\s*=/.test(s) && /(?:\b\w\s+){4}/.test(s) ||
 /^[\w.]+\([^)]*\)\s*;?$/.test(s)
}

export function proseOnly(text){
 const blocks=text.replace(/^[ \t]*```[^\n]*\n[\s\S]*?^[ \t]*```[ \t]*$/gm,'\n\n').split(/\n(?:[ \t]*\n)+/)
 // Image-only pages sometimes contain nothing but the same running footer.
 const counts=new Map()
 for(const b of blocks)if(b.length<120)counts.set(b,(counts.get(b)||0)+1)
 const labels=[...counts].filter(([b,n])=>n>=4 && b.length>=15 && !/[.!?\n]/.test(b))
  .map(([b])=>b).sort((a,b)=>b.length-a.length).slice(0,10)
 return blocks.map(b=>{
  for(const label of labels)if(b.endsWith(' '+label)||b.endsWith('\n'+label)){
   b=b.slice(0,-label.length).replace(/(?:^|\s)\d{1,4}\s*$/,'').trimEnd()
   break
  }
  if((counts.get(b)||0)>=4 && !/[.!?\n]/.test(b))return ''
  const lines=b.split('\n'),flags=lines.map(syntax)
  const hits=flags.filter(Boolean).length
  if(!hits)return b
  const dense=hits>=4 && hits>=lines.length*.22
  return lines.filter((line,i)=>{
   if(flags[i])return false
   if(!dense)return true
   // Keep narrative in mixed pages. Drop isolated symbols, comments and
   // continuation lines inside listings, including spaced-out PDF glyphs.
   return !/^\s*(?:#|\/\/|\*)/.test(line) && (line.match(/\b[a-z]{3,}\b/gi)||[]).length>=4 &&
    !/[{}=<>_;]|\w\s*\(|\/\*|^!|^"[^"]*\/|^return |\bimport\b/.test(line) &&
    /\b[a-z]{3,}\b/.test(line)
  }).join(' ')
 }).join('\n\n')
}
