import {deepView} from './deep-view.mjs'
import {academicReport,sourceMarkup,reportGuide} from './academic.mjs'
import {breakdown,categories} from './sections.mjs'
import {marked,standalone} from './export.mjs'
import {icon,$,escape as e,notify,page,storage,download} from './ui.mjs'
const pct=(n,total)=>n===null?'No sources':(100*n/total).toFixed(1)+'%'
const index=r=>r.score===null?'—':(100*r.score).toFixed(1)
const line=(k,v)=>'<div class="between line"><span>'+e(k)+'</span><b>'+e(v)+'</b></div>'
const safeUrl=u=>/^https?:\/\//i.test(String(u||''))?u:''
const warning='Independent Quillscan report. This is not an official Turnitin report. The index measures writing style, not the probability of AI authorship. Review the passages with the author.'
function colorMarked(row){
 if(!row.spans?.length)return row.near?'<mark class="near-match">'+e(row.text)+'</mark>':e(row.text)
 return sourceMarkup(row)
}
function csv(rows){
 return rows.map(row=>row.map(s=>'"'+String(s).replace(/^(?=\s*[=+@-])/,"'").replaceAll('"','""')+'"').join(',')).join('\r\n')
}
function sensitivity(result){
 const s=result.sensitivity
 if(!s)return result.reason||'No sensitivity check recorded.'
 return (s.fragile?'One feature can change the label. ':'')+'Sensitivity range '+(100*s.low).toFixed(1)+'–'+(100*s.high).toFixed(1)
}
function coverageText(r){
 const c=r.result.coverage
 return c?'Assessed '+c.assessed.toLocaleString()+' of '+c.total.toLocaleString()+' words ('+pct(c.assessed,c.total)+') · '+c.sections+' of '+c.count+' sections':''
}
function distribution(r){
 const counts=breakdown(r.windows)
 return categories.map(k=>k+' '+pct(counts[k],r.words)).join(' · ')
}
function sectionMap(r){
 const counts=breakdown(r.windows)
 const legend=[['AI-like','violet'],['Human-like','teal'],['Inconclusive','sand'],['Withheld','grey']]
 return `<section class="map"><div class="between"><h2>Section explorer</h2><small>Select a segment to read it</small></div>
 <small>${e(coverageText(r))}</small>
 <div class="segments">${r.windows.map((w,i)=>`<button data-jump="${i}" class="${legend.find(l=>l[0]===w.band)?.[1]||'grey'}" style="flex-grow:${w.words}" title="Section ${i+1} · ${e(w.band)} · ${w.words} words" aria-label="Section ${i+1}, ${e(w.band)}, ${w.words} words"></button>`).join('')}</div>
 <div class="key">${legend.map(([name,cls])=>`<small><i class="${cls}"></i>${name} · ${pct(counts[name],r.words)} (${counts[name].toLocaleString()} words)</small>`).join('')}</div></section>`
}
function overview(r){
 const aiSub=r.result.reason||sensitivity(r.result)
 const simSub=r.matched===null
  ?'No sources checked'
  :`${r.matched} exact words${r.nearWords?' · '+r.nearWords+' near-match words':''} · ${r.matches.length} ${r.matches.length===1?'source':'sources'}`
 const riskLevel=r.risk?.level||'Low'
 const grade=r.readability?`Grade ${r.readability.gradeLevel} · ${r.readability.readingMinutes} min read`:`${r.flags} of ${r.sentences} flagged`
 const foren=r.forensics?.status||'Clean'
 return `<div class="cards">
 <div class="card"><h3>AI writing index · 0–100</h3><strong>${e(r.result.trend||r.result.band)}</strong>${r.result.trend?'<small>Inconclusive · Tentative trend only</small><br>':''}<small>${r.result.score===null?"":"Index "+index(r.result)+" · "}${e(aiSub)}</small></div>
 <div class="card"><h3>Similarity index</h3><strong>${pct(r.matched,r.words)}</strong><small>${e(simSub)}</small></div>
 <div class="card"><h3>Integrity &amp; readability</h3><strong><span class="risk-pill risk-${riskLevel.toLowerCase()}">${e(riskLevel)} risk</span></strong><small>${e(grade)} · ${e(foren)}</small></div></div>`
}
function modelPane(r){
 const neuralByFirst=new Map((r.neural?.results||[]).map(x=>[x.first,x]))
 const heat=r.paragraphs?.length
  ?'<h3>Paragraph details</h3>'+r.paragraphs.map(p=>`<div class="item"><small>¶${p.index} · ${p.words} words · ${p.aiMarkers} stock phrases</small><p>${p.words<200?'Under 200 words':e(p.band)}${p.words>=200&&p.score!=null?' · '+index(p):''}</p><small>${e(p.preview)}</small></div>`).join(''):''
 const neural=r.neural?.available?`<p>Neural check · ${r.neural.results.length} of ${r.neural.eligible??r.windows.length} eligible sections sampled, up to 1,600 characters each. Separate from the local index.</p>`:''
 return deepView(r,true)+'<h3>Model evidence</h3><p>0–20 resembles human samples. 80–100 resembles AI samples. The range shows how the index changes when one feature at a time is reset to average. A threshold crossing makes the result inconclusive.</p>'+neural+r.windows.map((b,i)=>{
  const n=neuralByFirst.get(b.first)
  return `<div class="item"><button class="outline full" data-block="${i}">Sentences ${b.first}–${b.last} · ${index(b)}${n?' · Neural '+(n.aiScore*100).toFixed(0)+'%':''}</button>
 <div class="track"><div style="width:${(b.score??0)*100}%"></div></div>
 <small>${e(b.band)} · ${e(sensitivity(b))} · ${b.words} words${n?' · Neural '+e(n.band):''}</small>
 ${b.factors.length?'<details '+(i?'':'open')+'><summary>Strongest contributions</summary>'+b.factors.map(f=>line(f.name,(f.effect>0?'+':'')+f.effect)).join('')+'</details>':''}</div>`
 }).join('')+
 (r.neural?.reason?'<p><small>'+e(r.neural.reason)+'</small></p>':'')+
 heat+
 '<p>Positive values push the model toward AI examples. Negative values push toward human examples. Select a sentence range to locate it.</p>'
}
function cohortSection(r,list){
 if(!list||list.length<2)return ''
 const peers=r.matches.filter(m=>m.kind==='Peer')
 if(!peers.length)return ''
 return '<h3>Cohort similarity matrix</h3><p>Cross-submission overlap against other documents in this batch.</p>'+
  peers.map(p=>{
   const targetIdx=list.findIndex(doc=>'Submission '+(list.indexOf(doc)+1)+' · '+doc.name===p.name)
   return '<div class="item between"><span>'+e(p.name)+'</span><div class="flex"><b>'+pct(p.words,r.words)+'</b>'+(targetIdx>=0?'<button class="outline" data-doc="'+targetIdx+'">Open</button>':'')+'</div></div>'
  }).join('')
}
function sourcePane(r,list){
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
   (firstIdx>=0?'<button class="outline full" style="margin-top:6px" data-cycle="'+j+'">Show matches</button>':'')+
   '</div>'
 }).join('')
 const nearList=nearRows.length?'<h3>Paraphrase &amp; near matches</h3>'+nearRows.map(({row,i})=>'<button class="item" data-row="'+i+'">Sentence '+(i+1)+' · '+Math.round(row.near.similarity*100)+'% 3-gram overlap with '+e(r.matches[row.near.sourceId]?.name||'source')+'</button>').join(''):''
 return cohortSection(r,list)+
  '<h3>Match overview</h3><p>Matched runs of '+r.options.size+' or more words, ignoring case and punctuation. Color-coded highlights mark exact matches; dashed amber underlines mark near-match paraphrases.</p>'+
  (cards||'<p>No sources matched or supplied. Enable academic/web sources or add local references in the analyzer.</p>')+
  nearList+
  '<p>Properly attributed quotations may also match. Enable Exclude quotations to filter direct quotes.</p>'
}
function integrityPane(r){
 const f=r.forensics||{zeroWidth:0,bidiOverrides:0,homoglyphCount:0,homoglyphs:[],weirdSpaces:0,status:'Clean'}
 const rd=r.readability||{fleschEase:0,gradeLevel:0,passiveCount:0,passivePercent:0,readingMinutes:1}
 const pii=r.pii||{total:0,findings:[]}
 const citeHtml=r.citationChecks?.length
  ?r.citationChecks.map(c=>{
   const href=safeUrl(c.matchedUrl)
   const cls=c.status==='Verified'?'ok':c.status==='Partial match'?'warn':'bad'
   return `<div class="item"><div class="between"><span class="cite-pill cite-${cls}">${e(c.status)}</span><small>${e(c.provider||'Registry')}</small></div><small style="display:block;margin-top:5px">${e(c.raw.slice(0,160))}</small>${c.matchedTitle?'<small>Matched: '+e(c.matchedTitle)+(c.matchedYear?' ('+c.matchedYear+')':'')+'</small>':''}${href?'<div><a class="ext-link" href="'+e(href)+'" target="_blank" rel="noopener noreferrer">Verify DOI / Record ↗</a></div>':''}</div>`
  }).join('')
  :(r.extractedRefs?.hasSection?'<p>References detected ('+r.extractedRefs.references.length+' entries), verification skipped or offline.</p>':'<p>No standalone References/Bibliography section detected.</p>')
 const policyHtml=r.policyHits?.length
  ?r.policyHits.map(h=>line(h.term,h.count+' hit(s)')).join('')
  :'<p>No custom policy term matches.</p>'
 const piiHtml=pii.total
  ?pii.findings.map(x=>line(x.kind,x.count+' found')).join('')
  :'<p>No emails, API tokens, phones, or SSN-like IDs detected.</p>'
 return '<h3>Anti-evasion forensics</h3>'+
  line('Tampering status',f.status)+
  line('Mixed-script homoglyphs',f.homoglyphCount)+
  line('Zero-width / soft-hyphen chars',f.zeroWidth)+
  line('Bidi override controls',f.bidiOverrides)+
  line('Anomalous spacing runs',f.weirdSpaces)+
  (f.homoglyphs?.length?'<p><small>Flagged tokens: '+e(f.homoglyphs.join(', '))+'</small></p>':'')+
  '<h3>Citation verification</h3>'+citeHtml+
  '<h3>Confidentiality / PII</h3>'+piiHtml+
  '<h3>Policy &amp; rubric terms</h3>'+policyHtml+
  '<h3>Readability &amp; writing stats</h3>'+
  line('Flesch-Kincaid grade','Grade '+rd.gradeLevel)+
  line('Flesch reading ease',rd.fleschEase+' / 100')+
  line('Passive voice sentences',rd.passiveCount+' ('+rd.passivePercent+'%)')+
  line('Estimated reading time',rd.readingMinutes+' min')+
  line('Average sentence',r.mean+' words')+
  line('Sentence length SD',r.variation+' words')+
  line('Vocabulary diversity',r.diversity+'%')+
  line('Citation-like markers',r.citations)+
  '<h3>Passages to review</h3>'+
  (r.rows.map((row,i)=>row.issues.length?'<button class="item" data-row="'+i+'">'+(i+1)+' · '+e(row.issues.join(' · '))+'</button>':'').join('')||'<p>No rule matches.</p>')
}
function notes(r){
 return `<h3>Reviewer &amp; sign-off</h3>
 <input id="reviewer" class="field" maxlength="100" placeholder="Reviewer name / Department" aria-label="Reviewer name" value="${e(r.reviewer||'')}">
 <select class="field" id="review" aria-label="Review status">${['Pending','Discuss with author','Reviewed','Flagged'].map(s=>'<option '+(s===r.review?'selected':'')+'>'+s+'</option>').join('')}</select>
 <textarea id="note" aria-label="Reviewer notes" class="field" maxlength="6000" placeholder="Record context, sources and next steps…">${e(r.note)}</textarea>
 <p>Select a sentence to attach a comment. Choose Save to retain updates in this browser.</p>
 ${Object.entries(r.comments).map(([n,s])=>'<button class="item" data-row="'+n+'">'+(+n+1)+' · '+e(s)+'</button>').join('')}
 <h3>Document record</h3><p>${e(r.model)} · Profile: ${e(r.options.preset||'college')} · ${r.removed} words excluded<br>Quotes excluded · ${r.options.quotes?'Yes':'No'}<br>Bibliography excluded · ${r.options.refs?'Yes':'No'}</p><small>SHA-256 of original extracted text<br>${e(r.hash)}</small>`
}
function printable(r){
 return `<h2>Quillscan · Independent writing review</h2><p>${warning} Readings can be wrong. Never rely on a score alone for a consequential decision.</p>
 <p>${e(r.model)} · Risk: ${e(r.risk?.level||'Low')} · Status: ${e(r.review)}${r.reviewer?' · Reviewer: '+e(r.reviewer):''} · ${r.removed} words excluded · Quotes ${r.options.quotes?'excluded':'included'} · Bibliography ${r.options.refs?'excluded':'included'}</p>
 <small>Original text SHA-256 · ${e(r.hash)}</small>
 <h2>Writing style</h2><p>${e(r.result.band)} · ${e(r.result.trend||'')} · Index ${index(r.result)}<br>${e(coverageText(r))}<br>${e(distribution(r))}<br>${e(r.result.reason||sensitivity(r.result))}</p>
 ${deepView(r)}
 <h2>Model sections</h2>${r.windows.map(b=>'<article>Sentences '+b.first+'–'+b.last+' · '+index(b)+' · '+e(b.band)+' · '+e(sensitivity(b))+'<small>'+e(b.factors.map(f=>f.name+' '+f.effect).join(' · '))+'</small></article>').join('')}
 <p>Contributions in log odds. Positive values point toward AI examples. Negative values point toward human examples.</p>
 <h2>Integrity, Forensics &amp; Readability</h2><p>Mean sentence length · ${r.mean} words &nbsp; Sentence length SD · ${r.variation} words &nbsp; Vocabulary diversity · ${r.diversity}%<br>Flesch-Kincaid Grade · ${r.readability?.gradeLevel??'—'} &nbsp; Reading Ease · ${r.readability?.fleschEase??'—'} &nbsp; Forensics · ${e(r.forensics?.status||'Clean')} (Homoglyphs: ${r.forensics?.homoglyphCount??0}, Zero-width: ${r.forensics?.zeroWidth??0})<br>Citation markers · ${r.citations} &nbsp; PII findings · ${r.pii?.total??0}</p>
 <h2>Reviewer notes</h2><p>${e(r.note||'No notes added.')}</p>
 ${sourcePane(r,null)}
 <h2>Reviewed text</h2><p>Amber marks writing patterns. Mint marks words shared with references. Neither establishes authorship.</p>
 ${r.rows.map((x,i)=>'<article><small>Sentence '+(i+1)+'</small><p>'+(x.matched?marked(x):x.issues.length?'<mark>'+e(x.text.trim())+'</mark>':e(x.text.trim()))+'</p><small>'+e([...x.issues,x.matched?x.matched+' matched words · '+(x.sourceIds||[]).map(j=>r.matches[j].name).join(', '):'',r.comments[i]?'Reviewer · '+r.comments[i]:''].filter(Boolean).join(' · '))+'</small></article>').join('')}`
}
export function display(list,position,back){
 const r=list[position]
 page('results')
 $('results').innerHTML=`<div class="intro between"><div><h1>${e(r.name)}</h1><p>${e(new Date(r.date).toLocaleString())} · ${r.words} eligible words ${r.listingWords?'· '+Number(r.listingWords)+' words excluded as code or repeated labels ':''}· ${e(r.model)}</p></div>
 <div class="actions flex"><button id="edit">${icon('edit')}Analyzer</button><button id="save" class="outline">${icon('save')}Save</button><button id="offline" class="outline">Offline report</button><button id="json" class="outline">JSON</button><button id="csv" class="outline">CSV</button><button class="primary" id="print">${icon('print')}Print / PDF</button></div></div>
 ${list.length>1?'<select id="documentSelect" aria-label="Select report">'+list.map((a,i)=>'<option value="'+i+'" '+(i===position?'selected':'')+'>'+(i+1)+' / '+list.length+' · '+e(a.name)+' · '+e(a.result.trend||a.result.band)+'</option>').join('')+'</select>':''}
 <div class="qs-tools"><div class="qs-switch" role="group" aria-label="Report type"><button data-view="review" aria-pressed="true">Review</button><button data-view="similarity" aria-pressed="false">Similarity report</button><button data-view="writing" aria-pressed="false">AI writing report</button></div><button id="collegeHelp">Need an official Turnitin PDF?</button></div>
 <div id="academic" hidden></div><div id="workspace">
 ${overview(r)}
 ${sectionMap(r)}
 <div class="notice flex" style="margin:16px 0">${icon('info')}${warning}</div>
 <div class="layout analysis">
 <section><div class="bar between"><h2>Reviewed text</h2><select id="filter" aria-label="Highlight type"><option value="ai">AI &amp; human signals</option><option value="match">Source matches</option><option value="pattern">Writing patterns</option><option value="signal">Model section</option><option value="">No highlights</option></select></div>
 <div class="paper" id="paper"></div><div id="evidence" hidden></div></section>
 <section><div class="tabs flex">${['Model','Sources','Integrity','Notes'].map((s,i)=>'<button data-tab="'+i+'">'+s+'</button>').join('')}</div><div class="pane" id="pane"></div></section>
 </div></div><div class="print" id="printBody"></div>`
 if($('documentSelect'))$('documentSelect').onchange=ev=>display(list,+ev.target.value,back)
 $('edit').onclick=back
 $('save').onclick=async()=>{try{await storage('put',r);notify('Report saved on this device.')}catch{notify('Could not save locally. Export JSON to keep your review.')}}
 $('offline').onclick=()=>download('Quillscan-'+r.hash.slice(0,10)+'.html',standalone(r,overview(r),printable(r)),'text/html;charset=utf-8')
 $('json').onclick=()=>download('quillscan-'+r.hash.slice(0,10)+'.json',JSON.stringify({...r,warning},null,2),'application/json')
 $('csv').onclick=()=>download('quillscan-summary.csv',csv([['Document','SHA256','Date','Model','Eligible words','AI style index (not authorship probability)','Band','Tentative trend','Words assessed',...categories.map(c=>c+' words'),'Overlap','Near-match words','Risk','Grade level','Forensics','Review status','Reviewer'],...list.map(a=>[a.name,a.hash,a.date,a.model,a.words,index(a.result),a.result.band,a.result.trend||'',a.result.coverage?.assessed??'',...Object.values(breakdown(a.windows)),pct(a.matched,a.words),a.nearWords??0,a.risk?.level||'',a.readability?.gradeLevel??'',a.forensics?.status||'',a.review,a.reviewer||''])]),'text/csv')
 let view='review'
 $('collegeHelp').onclick=reportGuide
 function showView(next){
  view=next
  const reviewing=view==='review'
  $('workspace').hidden=!reviewing
  $('academic').hidden=reviewing
  $('academic').innerHTML=reviewing?'':academicReport(r,view)
  $('results').classList.toggle('qs-printing',!reviewing)
  $('results').querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)))
  $('print').innerHTML=icon('print')+(reviewing?'Print / PDF':view==='similarity'?'Print similarity / PDF':'Print AI writing / PDF')
  $('offline').hidden=!reviewing
 }
 $('results').querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>showView(b.dataset.view))
 showView('review')
 $('print').onclick=()=>window.print()
 window.onbeforeprint=()=>{if(!$('results').hidden&&view==='review')$('printBody').innerHTML=printable(r)}
 let block=0,passage=null
 const tones=Array(r.rows.length).fill('')
 for(const w of r.windows){
  const tone=w.band==='AI-like'?'ai-high':w.band==='Human-like'?'human-high':''
  tones.fill(tone,w.first-1,w.last)
 }
 function paint(){
  const mode=$('filter').value,b=passage||r.windows[block]
  $('evidence').hidden=true
  $('paper').innerHTML=r.rows.map((row,i)=>{
   const cls=mode==='pattern'?(row.issues.length?'pattern':''):mode==='ai'?tones[i]:mode==='signal'&&(i>=b.first-1&&i<b.last)?'signal':''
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
 function tab(i,skipPaint=false){
  const panes=[()=>modelPane(r),()=>sourcePane(r,list),()=>integrityPane(r),()=>notes(r)]
  $('pane').innerHTML=panes[i]()
  document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',+b.dataset.tab===i))
  if(i===3){$('note').oninput=ev=>r.note=ev.target.value;$('review').onchange=ev=>r.review=ev.target.value;$('reviewer').oninput=ev=>r.reviewer=ev.target.value}
  if(i!==3&&!skipPaint){$('filter').value=['ai','match','pattern'][i];paint()}
  $('pane').querySelectorAll('[data-cycle]').forEach(b=>{
   const id=+b.dataset.cycle
   const hits=r.rows.flatMap((row,j)=>row.sourceIds?.includes(id)||row.near?.sourceId===id?[j]:[])
   let current=0
   b.onclick=()=>{
    if($('filter').value!=='match'){$('filter').value='match';paint()}
    select(hits[current],true)
    b.textContent='Match '+(current+1)+' of '+hits.length+(hits.length>1?' · Next →':'')
    current=(current+1)%hits.length
   }
  })
  $('pane').querySelectorAll('[data-row]').forEach(b=>b.onclick=()=>select(+b.dataset.row,true))
  $('pane').querySelectorAll('[data-doc]').forEach(b=>b.onclick=()=>display(list,+b.dataset.doc,back))
  $('pane').querySelectorAll('[data-range]').forEach(b=>b.onclick=()=>{
   const [first,last]=b.dataset.range.split(',').map(Number)
   passage={first,last};$('filter').value='signal';paint()
   $('paper').children[first-1].scrollIntoView({block:'center'})
  })
  $('pane').querySelectorAll('[data-block]').forEach(b=>b.onclick=()=>{
   passage=null;block=+b.dataset.block;$('filter').value='signal';paint()
   $('paper').children[r.windows[block].first-1].scrollIntoView({block:'center'})
  })
 }
 document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(+b.dataset.tab))
 $('results').querySelectorAll('[data-jump]').forEach(button=>button.onclick=()=>{
  tab(0,true)
  const target=$('pane').querySelectorAll('[data-block]')[+button.dataset.jump]
  target.click()
  $('pane').scrollTop=target.getBoundingClientRect().top-$('pane').getBoundingClientRect().top+$('pane').scrollTop-12
 })
 tab(0)
}
