import {marked,standalone} from './export.mjs'
import {icon,$,escape as e,notify,page,storage,download} from './ui.mjs'
const pct=(n,total)=>n===null?'No sources':(100*n/total).toFixed(1)+'%'
const index=r=>r.score===null?'—':(100*r.score).toFixed(1)
const line=(k,v)=>'<div class="between line"><span>'+e(k)+'</span><b>'+e(v)+'</b></div>'
const safeUrl=u=>/^https?:\/\//i.test(String(u||''))?u:''
const warning='Experimental similarity to training examples and retrieved snippets. Always review the evidence with the author.'
function colorMarked(row){
 if(!row.spans?.length)return row.near?'<mark class="near-match">'+e(row.text)+'</mark>':e(row.text)
 const cls='match src-'+((row.sourceIds?.[0]??0)%5)
 let cursor=0,html=''
 for(const [start,end] of row.spans){
  html+=e(row.text.slice(cursor,start))+'<mark class="'+cls+'">'+e(row.text.slice(start,end))+'</mark>'
  cursor=end
 }
 return html+e(row.text.slice(cursor))
}
function csv(rows){
 return rows.map(row=>row.map(s=>'"'+String(s).replace(/^(?=\s*[=+@-])/,"'").replaceAll('"','""')+'"').join(',')).join('\r\n')
}
function overview(r){
 const aiSub=r.neural?.available
  ?`Neural ${(r.neural.overall*100).toFixed(1)}% · ${r.aiCoverage??0}% AI-like text`
  :(r.aiCoverage!==null?`${r.aiCoverage}% of text in AI-like sections`:(r.result.reason||'Similarity to training examples'))
 const simSub=r.matched===null
  ?'No sources checked'
  :`${r.matched} exact words${r.nearWords?' · '+r.nearWords+' near-match words':''} · ${r.matches.length} ${r.matches.length===1?'source':'sources'}`
 return `<div class="cards">
 <div class="card"><h3>AI writing index · 0–100</h3><strong>${index(r.result)} · ${e(r.result.band)}</strong><small>${e(aiSub)}</small></div>
 <div class="card"><h3>Similarity index</h3><strong>${pct(r.matched,r.words)}</strong><small>${e(simSub)}</small></div>
 <div class="card"><h3>Writing patterns</h3><strong>${r.flags} of ${r.sentences}</strong><small>Sentences for review</small></div></div>`
}
function modelPane(r){
 const neuralByFirst=new Map((r.neural?.results||[]).map(x=>[x.first,x]))
 return '<h3>Model evidence</h3><p>0–20 resembles human samples. 80–100 resembles AI samples. Middle values are inconclusive.</p>'+r.windows.map((b,i)=>{
  const n=neuralByFirst.get(b.first)
  return `<div class="item"><button class="outline full" data-block="${i}">Sentences ${b.first}–${b.last} · ${index(b)}${n?' · Neural '+(n.aiScore*100).toFixed(0)+'%':''}</button>
 <div class="track"><div style="width:${(b.score??0)*100}%"></div></div>
 <small>${e(b.reason||b.band)} · ${b.words} words${n?' · Neural '+e(n.band):''}</small>
 ${b.factors.length?'<details '+(i?'':'open')+'><summary>Strongest contributions</summary>'+b.factors.map(f=>line(f.name,(f.effect>0?'+':'')+f.effect)).join('')+'</details>':''}</div>`
 }).join('')+
 (r.neural?.reason?'<p><small>'+e(r.neural.reason)+'</small></p>':'')+
 '<p>Positive values push the model toward AI examples. Negative values push toward human examples. Values are contributions in log odds. Select a sentence range to locate it.</p>'
}
function sourcePane(r){
 const nearRows=r.rows.map((row,i)=>({row,i})).filter(x=>x.row.near)
 const nearCountBySrc=new Map()
 for(const {row} of nearRows)nearCountBySrc.set(row.near.sourceId,(nearCountBySrc.get(row.near.sourceId)||0)+row.n)
 const ordered=r.matches.map((m,j)=>({m,j,near:nearCountBySrc.get(j)||0})).sort((a,b)=>(b.m.words+b.near)-(a.m.words+a.near))
 const cards=ordered.map(({m,j,near})=>{
  const href=safeUrl(m.url)
  const firstIdx=r.rows.findIndex(x=>(x.sourceIds||[]).includes(j)||x.near?.sourceId===j)
  return '<div class="item"><div class="between" style="gap:8px;align-items:flex-start"><span class="src-badge src-'+(j%5)+'">#'+(j+1)+'</span><b style="flex:1">'+e(m.name)+'</b>'+(m.kind?'<span class="kind-pill">'+e(m.kind)+'</span>':'')+'</div>'+
   line(m.words+' exact words'+(near?' · '+near+' near':''),pct(m.words,r.words))+
   (href?'<div style="margin:6px 0"><a class="ext-link" href="'+e(href)+'" target="_blank" rel="noopener noreferrer">Open source ↗</a></div>':'')+
   (m.excerpt?'<small>First match in context · …'+e(m.excerpt)+'…</small>':'')+
   (firstIdx>=0?'<button class="outline full" style="margin-top:6px" data-row="'+firstIdx+'">Show first match</button>':'')+
   '</div>'
 }).join('')
 const nearList=nearRows.length?'<h3>Paraphrase &amp; near matches</h3>'+nearRows.map(({row,i})=>'<button class="item" data-row="'+i+'">Sentence '+(i+1)+' · '+Math.round(row.near.similarity*100)+'% 3-gram overlap with '+e(r.matches[row.near.sourceId]?.name||'source')+'</button>').join(''):''
 return '<h3>Match overview</h3><p>Matched runs of '+r.options.size+' or more words, ignoring case and punctuation. Color-coded highlights mark exact matches; dashed amber underlines mark near-match paraphrases.</p>'+
  (cards||'<p>No sources matched or supplied. Enable OpenAlex &amp; Wikipedia or add local references in the analyzer.</p>')+
  nearList+
  '<p>Properly attributed quotations may also match. Enable Exclude quotations to filter direct quotes.</p>'
}
function writing(r){
 return '<h3>Writing statistics</h3>'+line('Average sentence',r.mean+' words')+line('Sentence length SD',r.variation+' words')+line('Vocabulary diversity',r.diversity+'%')+line('Citation-like markers',r.citations)+line('Invisible characters removed',r.invisible)+
 '<p>Vocabulary diversity averages the share of distinct words in 50-word windows. Citation markers are counted without verifying sources.</p><h3>Passages to review</h3>'+
 (r.rows.map((row,i)=>row.issues.length?'<button class="item" data-row="'+i+'">'+(i+1)+' · '+e(row.issues.join(' · '))+'</button>':'').join('')||'<p>No rule matches.</p>')
}
function notes(r){
 return `<h3>Reviewer notes</h3><select class="field" id="review" aria-label="Review status">${['Pending','Discuss with author','Reviewed'].map(s=>'<option '+(s===r.review?'selected':'')+'>'+s+'</option>').join('')}</select>
 <textarea id="note" aria-label="Reviewer notes" class="field" maxlength="6000" placeholder="Record context, sources and next steps…">${e(r.note)}</textarea>
 <p>Select a sentence to attach a comment. Choose Save to retain updates in this browser.</p>
 ${Object.entries(r.comments).map(([n,s])=>'<button class="item" data-row="'+n+'">'+(+n+1)+' · '+e(s)+'</button>').join('')}
 <h3>Document record</h3><p>${e(r.model)} · ${r.removed} words excluded<br>Quotes excluded · ${r.options.quotes?'Yes':'No'}<br>Bibliography excluded · ${r.options.refs?'Yes':'No'}</p><small>SHA-256 of original extracted text<br>${e(r.hash)}</small>`
}
function printable(r){
 return `<h2>Quillscan · Writing review</h2><p>${warning} Readings can be wrong. Never rely on a score alone for a consequential decision.</p>
 <p>${e(r.model)} · ${e(r.review)} · ${r.removed} words excluded · Exclude quotes ${r.options.quotes?'yes':'no'} · Exclude bibliography ${r.options.refs?'yes':'no'}</p>
 <small>Original text SHA-256 · ${e(r.hash)}</small>
 <h2>Model sections</h2>${r.windows.map(b=>'<article>Sentences '+b.first+'–'+b.last+' · '+index(b)+' · '+e(b.reason||b.band)+'<small>'+e(b.factors.map(f=>f.name+' '+f.effect).join(' · '))+'</small></article>').join('')}
 <p>Contributions in log odds. Positive values point toward AI examples. Negative values point toward human examples.</p>
 <h2>Writing statistics</h2><p>Mean sentence length · ${r.mean} words &nbsp; Sentence length SD · ${r.variation} words<br>Vocabulary diversity · ${r.diversity}% &nbsp; Citation markers · ${r.citations} &nbsp; Removed invisible characters · ${r.invisible}</p>
 <h2>Reviewer notes</h2><p>${e(r.note||'No notes added.')}</p>
 ${sourcePane(r)}
 <h2>Reviewed text</h2><p>Amber marks writing patterns. Mint marks words shared with references. Neither establishes authorship.</p>
 ${r.rows.map((x,i)=>'<article><small>Sentence '+(i+1)+'</small><p>'+(x.matched?marked(x):x.issues.length?'<mark>'+e(x.text.trim())+'</mark>':e(x.text.trim()))+'</p><small>'+e([...x.issues,x.matched?x.matched+' matched words · '+(x.sourceIds||[]).map(j=>r.matches[j].name).join(', '):'',r.comments[i]?'Reviewer · '+r.comments[i]:''].filter(Boolean).join(' · '))+'</small></article>').join('')}`
}
export function display(list,position,back){
 const r=list[position]
 page('results')
 $('results').innerHTML=`<div class="intro between"><div><h1>${e(r.name)}</h1><p>${e(new Date(r.date).toLocaleString())} · ${r.words} eligible words · ${e(r.model)}</p></div>
 <div class="actions flex"><button id="edit">${icon('edit')}Analyzer</button><button id="save" class="outline">${icon('save')}Save</button><button id="offline" class="outline">Offline report</button><button id="json" class="outline">JSON</button><button id="csv" class="outline">CSV</button><button class="primary" id="print">${icon('print')}Print / PDF</button></div></div>
 ${list.length>1?'<select id="documentSelect" aria-label="Select report">'+list.map((a,i)=>'<option value="'+i+'" '+(i===position?'selected':'')+'>'+(i+1)+' / '+list.length+' · '+e(a.name)+'</option>').join('')+'</select>':''}
 ${overview(r)}
 <div class="notice flex" style="margin:16px 0">${icon('info')}${warning}</div>
 <div class="layout analysis">
 <section><div class="bar between"><h2>Reviewed text</h2><select id="filter" aria-label="Highlight type"><option value="ai">AI highlights (Turnitin)</option><option value="match">Source matches</option><option value="pattern">Writing patterns</option><option value="signal">Model section</option><option value="">No highlights</option></select></div>
 <div class="paper" id="paper"></div><div id="evidence" hidden></div></section>
 <section><div class="tabs flex">${['Model','Sources','Writing','Notes'].map((s,i)=>'<button data-tab="'+i+'">'+s+'</button>').join('')}</div><div class="pane" id="pane"></div></section>
 </div><div class="print" id="printBody"></div>`
 if($('documentSelect'))$('documentSelect').onchange=ev=>display(list,+ev.target.value,back)
 $('edit').onclick=back
 $('save').onclick=async()=>{try{await storage('put',r);notify('Report saved on this device.')}catch{notify('Could not save locally. Export JSON to keep your review.')}}
 $('offline').onclick=()=>download('Quillscan-'+r.hash.slice(0,10)+'.html',standalone(r,overview(r),printable(r)),'text/html;charset=utf-8')
 $('json').onclick=()=>download('quillscan-'+r.hash.slice(0,10)+'.json',JSON.stringify({...r,warning},null,2),'application/json')
 $('csv').onclick=()=>download('quillscan-summary.csv',csv([['Document','SHA256','Date','Model','Eligible words','AI style index (not authorship probability)','Band','Overlap','Pattern sentences','Review status'],...list.map(a=>[a.name,a.hash,a.date,a.model,a.words,index(a.result),a.result.band,pct(a.matched,a.words),a.flags,a.review])]),'text/csv')
 $('print').onclick=()=>{$('printBody').innerHTML=printable(r);window.print()}
 window.onbeforeprint=()=>{if(!$('results').hidden)$('printBody').innerHTML=printable(r)}
 let block=0
 function windowClass(i){
  const w=r.windows.find(x=>i>=x.first-1&&i<x.last)
  if(!w||w.score===null)return ''
  return w.score>=.8?'ai-high':w.score>.2?'ai-mid':''
 }
 function paint(){
  const mode=$('filter').value,b=r.windows[block]
  $('evidence').hidden=true
  $('paper').innerHTML=r.rows.map((row,i)=>{
   const cls=mode==='pattern'?(row.issues.length?'pattern':''):mode==='ai'?windowClass(i):mode==='signal'&&(i>=b.first-1&&i<b.last)?'signal':''
   return '<span tabindex="0" role="button" data-i="'+i+'" class="'+cls+(r.comments[i]?' commented':'')+'">'+(mode==='match'?colorMarked(row):e(row.text))+'</span>'
  }).join('')
 }
 function select(i,scroll){
  const row=r.rows[i],el=$('paper').children[i]
  $('paper').querySelector('.selected')?.classList.remove('selected')
  el.classList.add('selected')
  if(scroll)el.scrollIntoView({block:'center'})
  $('evidence').hidden=false
  const nearDesc=row.near?' · '+Math.round(row.near.similarity*100)+'% near-match to '+e(r.matches[row.near.sourceId]?.name||'source'):''
  $('evidence').innerHTML='<div class="between"><h3>Sentence '+(i+1)+' · '+row.n+' words</h3><button id="dismiss" aria-label="Close sentence">'+icon('close')+'</button></div><p>'+e(row.issues.join(' · ')||'No writing rule matched.')+(r.matched===null?'':' · '+row.matched+' matching words'+(row.matched?' · '+e((row.sourceIds||[]).map(j=>r.matches[j].name).join(', ')):''))+nearDesc+'</p><textarea id="comment" class="field" aria-label="Sentence comment" maxlength="1500" placeholder="Add a reviewer comment…">'+e(r.comments[i]||'')+'</textarea>'
  $('comment').oninput=ev=>{
   if(ev.target.value.trim())r.comments[i]=ev.target.value
   else delete r.comments[i]
   el.classList.toggle('commented',!!r.comments[i])
   if($('note'))tab(3)
  }
  $('dismiss').onclick=()=>{$('evidence').hidden=true;el.classList.remove('selected')}
  if($('evidence').getBoundingClientRect().bottom>innerHeight)$('evidence').scrollIntoView({block:'nearest'})
 }
 $('paper').onclick=ev=>{const span=ev.target.closest('[data-i]');if(span)select(+span.dataset.i,false)}
 $('paper').onkeydown=ev=>{if(['Enter',' '].includes(ev.key)){ev.preventDefault();ev.target.click()}}
 $('filter').onchange=paint
 function tab(i){
  $('pane').innerHTML=[modelPane,sourcePane,writing,notes][i](r)
  document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',+b.dataset.tab===i))
  if(i===3){$('note').oninput=ev=>r.note=ev.target.value;$('review').onchange=ev=>r.review=ev.target.value}
  if(i!==3){$('filter').value=['ai','match','pattern'][i];paint()}
  $('pane').querySelectorAll('[data-row]').forEach(b=>b.onclick=()=>select(+b.dataset.row,true))
  $('pane').querySelectorAll('[data-block]').forEach(b=>b.onclick=()=>{
   block=+b.dataset.block;$('filter').value='signal';paint()
   $('paper').children[r.windows[block].first-1].scrollIntoView({block:'center'})
  })
 }
 document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(+b.dataset.tab))
 tab(0);$('filter').value='ai';paint()
}
