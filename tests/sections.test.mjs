import test from 'node:test'
import assert from 'node:assert/strict'
import {summarizeSections,breakdown} from '../src/sections.mjs'
import {analyze,sourceIndex} from '../src/engine.mjs'
import {readFile} from '../src/files.mjs'
import {sample} from '../src/ui.mjs'

const human={score:.1,words:300,band:'Human-like',probes:[.12,.08]}
const ai={score:.95,words:300,band:'AI-like',probes:[.9,.98]}
const missing={score:null,words:200,band:'Withheld'}
test('an unscorable section cannot erase the rest or count as human',()=>{
 const sections=[ai,ai,missing]
 const r=summarizeSections(sections)
 assert.equal(r.band,'AI-like')
 assert.equal(r.score,.95)
 assert.deepEqual(r.coverage,{assessed:600,total:800,sections:2,count:3})
 assert.deepEqual(breakdown(sections),{'AI-like':600,'Human-like':0,Inconclusive:0,Withheld:200})
})
test('low coverage never produces a document verdict',()=>{
 assert.equal(summarizeSections([human,missing]).band,'Partial reading')
 assert.equal(summarizeSections([missing,missing]).score,null)
})
test('opposing stable sections remain visible and weighted',()=>{
 const result=summarizeSections([human,{...ai,words:600}])
 assert.equal(result.band,'Mixed signals')
 assert.ok(Math.abs(result.score-2/3)<1e-10)
})
test('probe indices stay aligned across sections',()=>{
 const r=summarizeSections([{...human,probes:[.24,.02]},{...human,probes:[.02,.24]}])
 assert.equal(r.sensitivity.high,.13)
})
test('a tentative trend stays inconclusive',()=>{
 const w={score:.25,words:300,band:'Inconclusive',probes:[.55,.2]}
 const r=summarizeSections([human,human,w])
 assert.equal(r.trend,'Human-leaning')
 assert.equal(r.band,'Inconclusive')
})
test('large TXT input preserves the tail and counts each eligible word once',async()=>{
 const text=(sample+'\n\n').repeat(125)+'This sentence marks the very end of the document.'
 assert.ok(text.length>150000)
 const file=await readFile(new File([text],'long.txt'))
 const r=analyze(file.text,sourceIndex([],{}))
 assert.equal(r.rows.map(x=>x.text).join(''),text)
 assert.equal(r.result.coverage.total,r.words)
 assert.equal(Object.values(breakdown(r.windows)).reduce((a,b)=>a+b),r.words)
 assert.ok(!r.windows.some(w=>'probes' in w))
})
