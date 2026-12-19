import {clean} from './engine.mjs'
import {sampleSections} from './sampling.mjs'
import {tokens} from './features.mjs'
import {readFile} from './files.mjs'
import {redactPII,scanPII} from './integrity.mjs'
import {icon,$,escape as esc,notify,modal,page,storage,sample} from './ui.mjs'
import {display} from './report.mjs'
document.querySelectorAll('[data-icon]').forEach(n=>n.insertAdjacentHTML('afterbegin',icon(n.dataset.icon)))
let last=[],docs=[],sources=[],worker,busy=false,aborted=null
const text=$('text'),picker=$('picker')
function compose(){
 page('compose')
 $('message').hidden=true
 refresh()
}
$('home').onclick=compose
$('close').onclick=()=>$('modal').close()
$('method').onclick=()=>modal('About this analysis',`
 <h3>Experimental English model · QS-EN-2.0 (+ optional Neural AI)</h3>
 <p>A local logistic regression compares 93 linguistic features against 781 labeled texts. A 0–100 index shows how closely the writing resembles AI examples. When <code>HF_TOKEN</code> is configured on the server, Quillscan also queries a Hugging Face transformer classifier on excerpts from up to ten eligible sections.</p>
 <h3>How to read the scores</h3><p>The index is a style comparison, not an authorship probability. Readings of 20 or below and 80 or above must stay on the same side of the threshold when each feature is individually reset to its training mean. Otherwise the label is inconclusive. For longer texts we average the assessed sections by word count and reset the same feature across them together. Unscored sections are counted separately. Below 70% assessed coverage we only show a partial reading. Scores in between are inconclusive. The section explorer shows word counts by label. On 173 reserved samples, 68 of 83 AI texts and 33 of 90 human texts received the correct directional label. Other samples were inconclusive, partial or withheld. A tentative trend requires at least two matching sections and no opposing strong section, with the sensitivity range staying on one side of 50. It remains inconclusive. Other writing may produce errors. Never use any automated score as the sole basis for grading or discipline.</p>
 <h3>Academic &amp; web similarity</h3><p>When enabled, representative queries are sent to OpenAlex (250M+ scholarly works) and Wikipedia to retrieve abstracts and article intros. Returned sources and your own uploaded references are compared locally using exact word sequences (5, 8, or 12 words) plus 3-gram paraphrase checks. No open-source tool accesses Turnitin’s private institutional student repository.</p>
 <h3>Privacy</h3><p>Files are parsed in this browser tab. Private scan keeps analysis on this device. Online checks send document excerpts or references to the server and may share queries or text with external providers. Saved reports stay in this browser’s IndexedDB without app-level encryption.</p>`)
const checks=['webCheck','neural','verifyRefs'].map($)
function setMode(enabled){
 for(const control of checks)control.checked=enabled
 refresh()
}
$('local').onclick=()=>setMode(false)
$('fullScan').onclick=()=>setMode(true)
$('code').onchange=$('refs').onchange=$('quotes').onchange=refresh
function refresh(){
 const n=tokens(text.value).length
 $('counts').textContent=docs.length?(docs.length+Number(!!text.value.trim()))+' documents · '+(n+docs.reduce((a,d)=>a+tokens(d.text).length,0)).toLocaleString()+' words':n.toLocaleString()+' words · '+text.value.length.toLocaleString()+' characters'
 $('drop').hidden=!!text.value||docs.length>0
 $('clear').hidden=!text.value&&!docs.length
 $('queue').hidden=!docs.length
 $('sheet').hidden=!!docs.length&&!text.value
 $('name').disabled=$('sheet').hidden
 $('sample').hidden=!!docs.length
 const total=docs.length+Number(!!text.value.trim())
 const running=!!(worker||aborted)
 $('analyze').innerHTML=running?icon('close')+'Cancel analysis':icon('scan')+(total>1?'Analyze '+total+' documents':'Analyze writing')
 for(const [list,id] of [[docs,'queue'],[sources,'sourceList']]){
  $(id).innerHTML=list.map((r,i)=>'<div class="item between"><span>'+esc(r.name)+' · '+tokens(r.text).length+' words</span><button aria-label="Remove '+esc(r.name)+'" data-id="'+i+'">'+icon('close')+'</button></div>').join('')
  $(id).querySelectorAll('button').forEach(b=>b.onclick=()=>{list.splice(+b.dataset.id,1);refresh()})
 }
 $('peerLabel').hidden=total<2
 if(total>1&&!$('peers').dataset.touched)$('peers').checked=true
 $('sizeLabel').hidden=!sources.length&&!$('webCheck').checked&&!(total>1&&$('peers').checked)
 const online=$('webCheck').checked||$('neural').checked||$('verifyRefs').checked
 $('privacyBadge').lastChild.textContent=online?'Online checks enabled':'On-device analysis'
 $('local').setAttribute('aria-pressed',String(!online))
 $('fullScan').setAttribute('aria-pressed',String(checks.every(c=>c.checked)))
 $('modeInfo').textContent=online?'Online checks can send text excerpts and citation data to external services.':'Your text stays in this browser. Add references below for a private similarity report.'
 const opts={code:$('code').checked,refs:$('refs').checked,quotes:$('quotes').checked}
 const counts=[...docs.map(d=>d.text),...(text.value.trim()?[text.value]:[])].map(t=>tokens(clean(t,opts)).length)
 const eligible=counts[0]||0
 $('meter').value=eligible
 $('meter').hidden=counts.length>1
 $('readiness').textContent=text.value.length>500000?'Over 500,000 characters · Split this draft before scanning':counts.length>1?counts.filter(x=>x>=200).length+' of '+counts.length+' meet the AI word minimum':eligible>=200?eligible.toLocaleString()+' eligible words · AI minimum met':eligible<50?(50-eligible)+' more words for writing checks · 200 for AI':(200-eligible)+' more eligible words for AI · Writing checks ready'
 const pii=text.value?scanPII(text.value):{total:0}
 $('piiAlert').hidden=!pii.total
 $('redactBtn').hidden=!pii.total
 if(pii.total)$('piiAlert').textContent=pii.total+' PII detected'
}
$('peers').onchange=()=>{ $('peers').dataset.touched='1'; refresh() }
$('webCheck').onchange=$('neural').onchange=$('verifyRefs').onchange=refresh
$('preset').onchange=()=>{
 const p=$('preset').value
 if(p==='college'){$('size').value='8';$('refs').checked=true;$('quotes').checked=false}
 else if(p==='enterprise'){$('size').value='5';$('refs').checked=false;$('quotes').checked=false}
 else{$('size').value='5';$('refs').checked=true;$('quotes').checked=true}
 refresh()
}
$('redactBtn').onclick=()=>{text.value=redactPII(text.value);notify('Sensitive PII redacted from draft.');refresh()}
let draftTimer
text.oninput=()=>{
 clearTimeout(draftTimer)
 if(text.value.length>30000)draftTimer=setTimeout(refresh,180)
 else refresh()
}
$('sample').onclick=()=>{
 if(text.value&&!confirm('Replace this draft with the sample?'))return
 text.value=sample;$('name').value='The campus bicycle survey';refresh()
}
$('clear').onclick=()=>{
 if(!confirm('Clear the current draft and queued documents?'))return
 text.value='';$('name').value='';docs=[];refresh()
}
function choose(source){
 picker.value='';picker.onchange=()=>ingest([...picker.files],source);picker.click()
}
$('browse').onclick=$('add').onclick=()=>choose(false)
$('source').onclick=()=>modalSource()
function modalSource(){
 modal('Add a reference',`<button class="outline full" id="pickRef">${icon('upload')}Upload reference files</button>
 <hr><h3>Or paste a source</h3><input id="refTitle" class="field" placeholder="Source title" maxlength="100" aria-label="Source title"><textarea id="refText" class="field"  placeholder="Paste reference text here…" aria-label="Reference text"></textarea><button id="accept" class="primary full">Add source</button><p id="refErr" role="alert"></p>`)
 $('pickRef').onclick=()=>{$('modal').close();choose(true)}
 $('accept').onclick=()=>{
  if($('refText').value.length>500000){$('refErr').textContent='Limit each reference to 500,000 characters.';return}
  if(sources.length>=10||tokens($('refText').value).length<5){$('refErr').textContent='Add at least 5 words. Maximum 10 sources.';return}
  sources.push({name:$('refTitle').value.trim()||'Source '+(sources.length+1),text:$('refText').value})
  $('modal').close();refresh()
 }
}
async function ingest(files,source){
 if(busy||worker)return notify('Wait for the current operation to finish.')
 const list=source?sources:docs
 if(files.length+list.length+(!source&&text.value.trim()?1:0)>10)return notify('Maximum 10 documents and 10 references.')
 busy=true;$('analyze').disabled=true;$('sample').disabled=true;$('clear').disabled=true
 const errors=[]
 for(const file of files){
  $('hint').textContent='Reading '+file.name+'…'
  try{
   const x=await readFile(file)
   if(!source&&files.length===1&&!docs.length&&!text.value){text.value=x.text;$('name').value=x.name}
   else list.push(x)
  }catch(e){errors.push(file.name+' — '+e.message)}
 }
 busy=false;$('analyze').disabled=false;$('sample').disabled=false;$('clear').disabled=false;$('hint').textContent='50+ words for writing patterns'
 if(errors.length)notify(errors.join('\n'))
 refresh()
}
const editor=$('editor')
editor.ondragover=e=>{e.preventDefault();editor.classList.add('hover')}
editor.ondragleave=()=>editor.classList.remove('hover')
editor.ondrop=e=>{e.preventDefault();editor.classList.remove('hover');ingest([...e.dataTransfer.files],false)}
function stop(){
 aborted?.abort();aborted=null
 worker?.terminate();worker=null
 $('hint').textContent='50+ words for writing patterns'
 for(const el of document.querySelectorAll('#compose button:not(#analyze),#compose input,#compose textarea,#compose select,nav button'))el.disabled=false
 refresh()
}
async function fetchWebSources(batch,providers,signal){
 const warnings=[]
 const out=await Promise.all(batch.map(async doc=>{
  try{
   const res=await fetch('/api/similarity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:doc.text.slice(0,25000),maxQueries:4,providers}),signal})
   if(!res.ok)throw Error()
   const data=await res.json()
   if(Array.isArray(data.warnings))warnings.push(...data.warnings)
   return {...doc,extraSources:Array.isArray(data.sources)?data.sources:[]}
  }catch(e){
   if(e.name==='AbortError')throw e
   warnings.push('Online source search unavailable. Local checks completed.')
   return {...doc,extraSources:[]}
  }
 }))
 return {batch:out,warnings:[...new Set(warnings)]}
}
async function enrichNeural(reports,signal){
 await Promise.all(reports.map(async r=>{
  const eligible=r.windows.filter(w=>w.score!==null)
  if(!eligible.length)return
  try{
   const sections=sampleSections(r.rows,eligible)
   const res=await fetch('/api/ai-detect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sections}),signal})
   if(!res.ok)throw Error()
   r.neural=await res.json()
   r.neural.eligible=eligible.length
  }catch(e){
   if(e.name==='AbortError')throw e
   r.neural={available:false,reason:'Neural check unavailable. Showing local results.'}
  }
 }))
}
async function verifyDocumentCitations(reports,signal){
 await Promise.all(reports.map(async r=>{
  const refs=r.extractedRefs?.references||[]
  if(!refs.length)return
  try{
   const res=await fetch('/api/verify-citations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({references:refs}),signal})
   if(res.ok)r.citationChecks=(await res.json()).results||[]
  }catch(e){
   if(e.name==='AbortError')throw e
  }
 }))
}
$('analyze').onclick=async()=>{
 if(worker||aborted){stop();return}
 if(text.value.length>500000)return notify('This draft exceeds 500,000 characters. Split it into smaller documents. No text was removed.')
 const rawBatch=[...docs]
 if(text.value.trim())rawBatch.unshift({name:$('name').value.trim()||'Untitled document',text:text.value})
 if(!rawBatch.length){text.focus();return notify('Paste text or upload a file to start.')}
 if(rawBatch.length>10)return notify('Maximum 10 documents.')
 const preset=$('preset').value
 const providers=preset==='research'?['openalex','crossref','arxiv']:preset==='enterprise'?['openalex','crossref','wikipedia']:['openalex','crossref','arxiv','wikipedia']
 const options={deep:$('deep').checked,preset,providers,peers:rawBatch.length>1&&$('peers').checked,code:$('code').checked,refs:$('refs').checked,quotes:$('quotes').checked,size:+$('size').value,webCheck:$('webCheck').checked,neural:$('neural').checked,verifyRefs:$('verifyRefs').checked,policyTerms:$('policyTerms').value}
 const errors=[],completed=[]
 aborted=new AbortController()
 const signal=aborted.signal
 refresh()
 for(const el of document.querySelectorAll('#compose button:not(#analyze),#compose input,#compose textarea,#compose select,nav button'))el.disabled=true
 let batch=rawBatch
 try{
  if(options.webCheck){
   $('hint').textContent='Searching OpenAlex, CrossRef, arXiv & Wikipedia…'
   const web=await fetchWebSources(rawBatch,providers,signal)
   batch=web.batch
   if(web.warnings.length)errors.push(...web.warnings)
  }
 }catch(e){
  if(e.name==='AbortError'){stop();return}
 }
 if(signal.aborted){stop();return}
 worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'})
 $('hint').textContent='Reviewing '+batch.length+' document(s)…'
 worker.onerror=()=>{stop();notify('Analysis failed. Reload in a current browser over HTTPS or localhost.')}
 worker.onmessage=async({data})=>{
  if(data.report)completed.push({...data.report,id:crypto.randomUUID()})
  if(data.error)errors.push(data.error)
  if(data.done||data.fatal){
   worker?.terminate();worker=null
   if(completed.length&&!signal.aborted){
    const tasks=[]
    if(options.neural){$('hint').textContent='Running neural & citation checks…';tasks.push(enrichNeural(completed,signal))}
    if(options.verifyRefs)tasks.push(verifyDocumentCitations(completed,signal))
    try{if(tasks.length)await Promise.all(tasks)}catch(e){if(e.name==='AbortError'){stop();return}}
   }
   stop()
   if(completed.length){last=completed;$('resume').hidden=false;display(completed,0,compose)}
   if(data.fatal||errors.length)notify(data.fatal||errors.join('\n'))
  }else $('hint').textContent='Reviewed '+(data.i+1)+' of '+batch.length
 }
 worker.postMessage({docs:batch,sources,options})
}
$('history').onclick=async()=>{
 try{
  const list=(await storage('getAll')).map(saved=>last.find(x=>x.id===saved.id)||saved).sort((a,b)=>b.date.localeCompare(a.date))
  page('saved')
  $('saved').innerHTML='<div class="intro between"><div><h1>Saved reports</h1><p>Stored on this browser only. Deleting browser data removes these reports.</p></div><button class="primary" id="newScan">New analysis</button></div><section><div class="between saved-bar" style="gap:12px;padding:12px 0;border-bottom:1px solid var(--line);flex-wrap:wrap"><input id="savedSearch" class="field" style="flex:1;min-width:190px;margin:0" placeholder="Search by title or SHA-256…" aria-label="Search saved reports"><select id="savedFilter" aria-label="Filter by status"><option value="">All statuses</option><option>Pending</option><option>Discuss with author</option><option>Reviewed</option><option>Flagged</option></select></div><div id="savedItems"></div></section>'
  $('newScan').onclick=compose
  function renderSaved(){
   const q=$('savedSearch').value.trim().toLowerCase(),st=$('savedFilter').value
   const rows=list.map((r,idx)=>({r,idx})).filter(({r})=>(!st||r.review===st)&&(!q||r.name.toLowerCase().includes(q)||(r.hash||'').toLowerCase().includes(q)))
   $('savedItems').innerHTML=rows.length?rows.map(({r,idx})=>'<div class="item between"><div><strong>'+esc(r.name)+'</strong><br><small>'+esc(new Date(r.date).toLocaleString())+' · '+r.words+' words · '+esc(r.review)+(r.risk?' · '+esc(r.risk.level)+' risk':'')+'</small></div><div class="flex"><button data-open="'+idx+'">Open report</button><button aria-label="Delete report" data-del="'+idx+'">'+icon('trash')+'</button></div></div>').join(''):'<p style="padding:32px 0">No matching saved reports.</p>'
   $('savedItems').querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>display([list[+b.dataset.open]],0,compose))
   $('savedItems').querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{
    if(confirm('Permanently delete this saved report?')){
     try{const id=list[+b.dataset.del].id;await storage('delete',id);last=last.filter(item=>item.id!==id);$('resume').hidden=!last.length;$('results').replaceChildren();window.onbeforeprint=null;$('history').click()}catch{notify('Unable to delete report.')}
    }
   })
  }
  $('savedSearch').oninput=$('savedFilter').onchange=renderSaved
  renderSaved()
 }catch{notify('Browser storage is unavailable. Use JSON export instead.')}
}
refresh()
$('resume').onclick=()=>display(last,0,compose)
