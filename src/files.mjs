import {syntax} from './code.mjs'
async function word(buffer){
 const v=new DataView(buffer),u=i=>v.getUint16(i,true),d=i=>v.getUint32(i,true)
 let end=buffer.byteLength-22
 while(end>=Math.max(0,buffer.byteLength-65557)&&d(end)!==0x06054b50)end--
 if(end<0||d(end)!==0x06054b50)throw Error()
 const decode=x=>new TextDecoder().decode(x)
 for(let i=d(end+16);i<end;i+=46+u(i+28)+u(i+30)+u(i+32)){
  if(d(i)!==0x02014b50)break
  if(decode(buffer.slice(i+46,i+46+u(i+28)))!=='word/document.xml')continue
  const j=d(i+42),start=j+30+u(j+26)+u(j+28)
  let data=buffer.slice(start,start+d(i+20))
  if(d(i+24)>12000000||u(i+8)&1)break
  if(u(i+10)===8){
   const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
   let chunks=[],len=0
   for(;;){
    const {done,value}=await reader.read()
    if(done)break
    len+=value.length
    if(len>12000000){await reader.cancel();throw Error()}
    chunks.push(value)
   }
   data=await new Blob(chunks).arrayBuffer()
  }
  const xml=decode(data)
  if(/<!DOCTYPE/i.test(xml))throw Error()
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  if(doc.querySelector('parsererror'))throw Error()
  return [...doc.getElementsByTagNameNS('*','p')].map(p=>[...p.getElementsByTagNameNS('*','t')].map(t=>t.textContent).join('')).join('\n')
 }
 throw Error()
}
async function pdf(buffer){
 const lib=await import('./vendor/pdf.min.mjs')
 lib.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href
 const task=lib.getDocument({data:new Uint8Array(buffer),isEvalSupported:false,useWorkerFetch:false,disableFontFace:true,stopAtErrors:true})
 try{
  const doc=await task.promise
  if(doc.numPages>150)throw Error('Max 150 pages.')
  let pages=[],total=0
  for(let i=1;i<=doc.numPages;i++){
   const page=await doc.getPage(i)
   const items=(await page.getTextContent()).items
   const text=pdfLines(items)
   total+=text.length
   if(total>500000)throw RangeError('Limit each document to 500,000 characters.')
   if(!text&&items.length===0)pages.push('')
   else pages.push(text)
   page.cleanup()
  }
  return pages.join('\n\n')
 }finally{await task.destroy()}
}
export async function readFile(file){
 const ext=file.name.toLowerCase().split('.').pop()
 if(file.size>10000000)throw Error('Maximum file size is 10 MB.')
 if(!['pdf','txt','md','docx'].includes(ext))throw Error('Use PDF, DOCX, TXT or MD.')
 let text
 try{
  text=ext==='pdf'?await pdf(await file.arrayBuffer()):ext==='docx'?await word(await file.arrayBuffer()):await file.text()
 }catch(err){if(err instanceof RangeError&&err.message.startsWith('Limit each'))throw err;throw Error('Cannot extract text. Check the format, password and page limit, or paste the text.')}
 if(!text.trim()||text.includes('\x00'))throw Error('No readable text. Scan-only PDFs need OCR first.')
 if(text.length>500000)throw Error('Limit each document to 500,000 characters.')
 return {name:file.name,text}
}

// Keep standalone reference headings without treating each wrapped line as a sentence.
export function pdfLines(items){
 const lines=items.map(x=>(x.str||'')+(x.hasEOL?'\n':' ')).join('').split('\n')
 return lines.map(l=>l.trim().replace(/\s+/g,' ')).filter(Boolean).map(l=>
  /^(references|bibliography|works cited):?$/i.test(l)?'\n'+l+'\n':l
 ).join(lines.some(syntax)?'\n':' ').trim()
}
