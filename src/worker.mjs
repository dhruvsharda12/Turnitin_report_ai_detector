import {sourceIndex,analyze} from './engine.mjs'
self.onmessage=async ({data:{docs,sources,options}})=>{
 try{
  const base=sourceIndex(sources,options)
  const peers=options.peers?sourceIndex(docs.map((doc,i)=>({...doc,name:'Submission '+(i+1)+' · '+doc.name,kind:'Peer'})),options).data:[]
  for(const [i,doc] of docs.entries()){
   try{
    const extra=doc.extraSources?.length?sourceIndex(doc.extraSources,options).data:[]
    const index={...base,data:base.data.concat(peers.filter((_,j)=>j!==i),extra)}
    const a=analyze(doc.text,index,options)
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(doc.text))
    const hash=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
    self.postMessage({report:{...a,name:doc.name,hash,date:new Date().toISOString(),note:'',review:'Pending',comments:{}},i})
   }catch(e){self.postMessage({error:doc.name+' — '+e.message,i})}
  }
  self.postMessage({done:true})
 }catch(e){self.postMessage({fatal:e.message})}
}
