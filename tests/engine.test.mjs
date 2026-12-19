import test from 'node:test'
import assert from 'node:assert/strict'
import {classify,clean,sourceIndex,analyze,model} from '../src/engine.mjs'
import {tokens,features} from '../src/features.mjs'
import {readFile} from '../src/files.mjs'
import {escape,sample} from '../src/ui.mjs'
const check=(text,refs=[],settings={size:8})=>analyze(text,sourceIndex(refs,settings),settings)
const ref={name:'Notes',text:'At eight on Monday morning, I stood by the library gate and counted bicycles.'}
test('the trained model and extractor agree on feature order',()=>{
 assert.deepEqual(model.names,Object.keys(features(sample)))
 assert.equal(model.weights.length,93)
 assert.equal(model.stats.essays,781)
 assert.ok(model.scale.every(n=>n>0))
})
test('browser inference matches the frozen sample',()=>{
 const a=check(sample)
 assert.equal(a.words,225)
 assert.equal(a.flags,5)
 assert.equal(a.sentences,18)
 assert.equal(a.matched,null)
 assert.equal(a.result.score.toFixed(3),'0.806')
 assert.equal(a.result.factors.length,5)
 assert.deepEqual(a,check(sample))
})
test('under 50 words and oversized documents are rejected',()=>{
 assert.throws(()=>check('Hi there.'),/50 words/)
 assert.throws(()=>check('x'.repeat(500001)),/500,000/)
})
test('short documents have no model reading even with many style flags',()=>{
 const a=check('And the train was ready for the day. '.repeat(12))
 assert.equal(a.result.score,null)
 assert.equal(a.flags,12)
})
test('non-English input can trigger abstention',()=>{
 assert.equal(classify('मेरा विद्यालय बहुत अच्छा है। '.repeat(60)).score,null)
})
test('body round trip and exclusions',()=>{
 const source=sample+' “six more words in a quote”\nReferences\nExample source'
 const a=check(source,[],{quotes:true,refs:true})
 assert.equal(a.words,225)
 assert.equal(a.removed,9)
 assert.equal(a.rows.map(r=>r.text).join('').trim(),sample)
 assert.equal(clean(source,{}),source)
})
test('overlap is a union across sources with correct attribution',()=>{
 const r=check(sample,[ref,ref,{name:'Other',text:'the library gate and counted bicycles I expected a dozen'}])
 assert.equal(r.matched,18)
 assert.deepEqual(r.matches.map(x=>x.words),[14,14,10])
 assert.deepEqual(r.rows[0].sourceIds,[0,1,2])
 assert.deepEqual(r.rows[1].sourceIds,[2])
 assert.equal(r.rows.reduce((n,x)=>n+x.matched,0),r.matched)
})
test('the word threshold, capitalization and punctuation work independently',()=>{
 const x={name:'Five',text:'AT eight on Monday morning!'}
 assert.equal(check(sample,[x],{size:5}).matched,5)
 assert.equal(check(sample,[x],{size:8}).matched,0)
})
test('sections cover the entire document with no double counting',()=>{
 const r=check((sample+'\n').repeat(5))
 assert.ok(r.windows.length>=3)
 assert.equal(r.windows.reduce((s,x)=>s+x.words,0),r.words)
 for(const [i,b] of r.windows.entries()){
  assert.ok(b.words>=200)
  assert.equal(b.first,i?r.windows[i-1].last+1:1)
 }
 assert.equal(r.windows.at(-1).last,r.sentences)
})
test('invisible characters are reported and citation counts remain separate',()=>{
 const a=check(sample+'\u200B [12] (Singh, 2025).')
 assert.equal(a.invisible,1)
 assert.equal(a.citations,2)
})
test('markup is escaped',()=>{
 assert.equal(escape('<img src="x">&'), '&lt;img src=&quot;x&quot;&gt;&amp;')
})
test('file type, size, empty and corrupt imports fail clearly',async()=>{
 for(const f of [new File(['x'],'a.exe'),{name:'a.pdf',size:10000001},new File([],'a.md'),new File(['broken'],'x.docx')])await assert.rejects(readFile(f))
 const f=await readFile(new File([sample],'essay.TXT'))
 assert.equal(f.text,sample)
})
test('worker removes self comparisons and hashes the unfiltered text',async()=>{
 const events=[]
 globalThis.self={postMessage:msg=>events.push(msg)}
 await import('../src/worker.mjs')
 await self.onmessage({data:{docs:[{name:'Original',text:sample},{name:'Second',text:ref.text+' '+('I found a bench. '.repeat(20))}],sources:[],options:{size:8,peers:true}}})
 assert.equal(events.length,3)
 assert.equal(events[2].done,true)
 for(const {report:r} of events.slice(0,2)){
  assert.equal(r.matches.length,1)
  assert.equal(r.matched,15) // Both following sentences also start with I.
  assert.match(r.hash,/^[a-f0-9]{64}$/)
 }
 assert.equal(events[0].report.matches[0].name,'Submission 2 · Second')
 assert.equal(events[0].report.hash,'5bb86455488a4e0825ca8b41bbf0d8f5413313a229d1daad8756f63c9bdf2d8f')
})
import {marked,standalone} from '../src/export.mjs'
import {pdfLines} from '../src/files.mjs'
test('matching spans retain punctuation and leave unrelated words plain',()=>{
 const r=check(sample,[{name:'Source',text:'on Monday morning I stood by the library'}])
 assert.equal(marked(r.rows[0]),'At eight <mark class="match">on Monday morning, I stood by the library</mark> gate and counted bicycles. ')
})
test('PDF line joins preserve a standalone references heading',()=>{
 const items=['Body','continues','References','Some source'].map(str=>({str,hasEOL:true}))
 assert.equal(clean(pdfLines(items),{refs:true}).trim(),'Body continues')
})
test('standalone report protects the title and contains no scripts',()=>{
 const html=standalone({name:'</title><script>bad()</script>',date:'2026',words:250,sentences:10},'Summary','Details')
 assert.ok(html.includes('&lt;script&gt;')&&!html.includes('<script>'))
})
