import test from 'node:test'
import assert from 'node:assert/strict'
import {sample} from '../src/ui.mjs'
import {analyze,sourceIndex,classify} from '../src/engine.mjs'
import {sampleSections} from '../src/sampling.mjs'
import {parseHfResult} from '../api/ai-detect.mjs'

test('one feature can invalidate a high index without changing the raw score',()=>{
 const r=analyze(sample,sourceIndex([],{}))
 assert.ok(r.result.score>.8 && r.result.sensitivity.low<.8)
 assert.equal(r.result.band,'Inconclusive')
 assert.equal(r.aiCoverage,0)
 assert.equal(r.risk.points,0)
})
test('short paragraphs never get invented scores',()=>{
 const {paragraphs}=analyze(sample,sourceIndex([],{}))
 assert.ok(paragraphs.length && paragraphs.every(p=>p.score===null))
})
test('duplicate passages do not establish authorship',()=>{
 assert.equal(classify(sample+' '+sample).score,null)
})
test('neural excerpts include the final section with a bounded payload',()=>{
 const rows=Array.from({length:40},()=>({text:'abc '.repeat(800)}))
 const selected=sampleSections(rows,rows.map((_,i)=>({first:i+1,last:i+1})))
 assert.equal(selected.length,10)
 assert.equal(selected.at(-1).first,40)
 assert.equal(selected[0].first,1)
 assert.ok(selected.every(s=>s.text.length<=1600))
 assert.deepEqual(sampleSections([],[]),[])
})
test('unknown label order and malformed probabilities fail closed',()=>{
 for(const item of [{label:'LABEL_1',score:.9},{label:'unfair',score:.6},{label:'fake',score:3}]){
  assert.equal(parseHfResult([item]),null)
 }
 assert.equal(parseHfResult([[{label:'Fake',score:.87},{label:'Real',score:.13}]]),.87)
})
