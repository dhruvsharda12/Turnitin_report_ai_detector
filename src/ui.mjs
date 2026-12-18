const paths={
 scan:'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M3 12h18',
 history:'M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v5l3 2',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.1',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10h.1',
 shield:'M12 2 4 5v7q0 6 8 10 8-4 8-10V5zM8.5 12l2.5 2.5 5-5',
 file:'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h4',
 sample:'M7 5h10a3 3 0 0 1 3 3v13H4V8a3 3 0 0 1 3-3M9 3h6v4H9zM9 12h6m-6 4h4',
 upload:'M4 15v5h16v-5M12 15V3m-5 5 5-5 5 5',trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',
 plus:'M12 5v14M5 12h14',close:'M6 6l12 12M6 18 18 6',sliders:'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
 brain:'M12 3v18M9 4a3 3 0 0 0-5 4 5 5 0 0 0 0 8 4 4 0 0 0 8 2 4 4 0 0 0 8-2 5 5 0 0 0 0-8 3 3 0 0 0-5-4M4 8q4 0 4 3m12-3q-4 0-4 3M7 16q0-3 5-3t5 3',
 copy:'M8 8h13v13H8zM4 16H3V3h13v1',save:'M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-7h9v7',
 print:'M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1',edit:'M4 20l1-5L17 3l4 4L9 19z'
}
export const icon=k=>'<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>'
export const $=id=>document.getElementById(id)
export const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
let timer
export function notify(s){
 clearTimeout(timer);$('message').textContent=s;$('message').hidden=false
 timer=setTimeout(()=>$('message').hidden=true,6500)
}
export function modal(title,html){
 $('dialogTitle').textContent=title
 $('dialogContent').innerHTML=html
 $('modal').showModal()
}
export function download(name,content,type){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
export function page(id){
 for(const k of ['compose','results','saved'])$(k).hidden=k!==id
 $('home').classList.toggle('active',id!=='saved')
 $('history').classList.toggle('active',id==='saved')
 window.scrollTo(0,0)
}
export function storage(action,arg){
 return new Promise((resolve,reject)=>{
  const db=indexedDB.open('quillscan-review',1)
  db.onupgradeneeded=()=>db.result.createObjectStore('reports',{keyPath:'id'})
  db.onerror=()=>reject(db.error)
  db.onsuccess=()=>{
   const tx=db.result.transaction('reports',action==='getAll'?'readonly':'readwrite')
   const store=tx.objectStore('reports')
   const req=action==='getAll'?store.getAll():store[action](arg)
   tx.oncomplete=()=>{db.result.close();resolve(req.result)}
   tx.onabort=()=>{db.result.close();reject(tx.error)}
  }
 })
}
export const sample=`At eight on Monday morning, I stood by the library gate and counted bicycles. I expected a dozen. By the time my tea went cold, I had counted forty-three, including one with a blue basket held together by wire.

Cycling plays a crucial role in sustainable urban transportation. Better bike lanes can reduce congestion on busy roads. Better bike lanes can also improve access to schools.

I asked six riders why they chose that route. Five pointed to the shade of the neem trees. The sixth laughed and said it was the only road without a speed bump.

Our group took the survey sheet back to the classroom and drew a map of the campus from memory. Nobody marked the narrow path behind the canteen. Yet when we went outside again after lunch, almost every student coming from the hostel took that shortcut. A parked delivery van blocked half the path, so we waited for it to leave before counting again.

On Thursday, it rained. We covered our notebooks with a plastic bag and watched the puddle under the gate grow wider until riders had to dismount. A drain just two metres away was packed with dry leaves. I had come prepared to argue for a new lane. What I wrote down instead was a request for a rake and a second morning of observations.`
