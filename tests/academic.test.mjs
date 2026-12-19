import test from 'node:test'
import assert from 'node:assert/strict'
import {sample} from '../src/ui.mjs'
import {analyze,sourceIndex} from '../src/engine.mjs'
import {academicReport,sourceMarkup} from '../src/academic.mjs'
const scan=(refs=[],input=sample)=>({...analyze(input,sourceIndex(refs,{size:5}),{size:5}),name:'<script>Title</script>',date:'2026-12-19',hash:'abc'})
test('unsearched documents never report zero overlap',()=>{
 const html=academicReport(scan())
 assert.match(html,/Not checked/)
 assert.match(html,/not an official Turnitin report/)
 assert.ok(!html.includes('<script>'))
})
test('keep distinct source numbers in adjacent and overlapping spans',()=>{
 const words='one two three four five six seven eight nine ten'
 const refs=['one two three four five','four five six seven eight nine ten'].map(text=>({name:'<source>',text}))
 const r=scan(refs,words+'. '+sample)
 assert.deepEqual(r.rows[0].spanSources,[[0],[0,1],[1]])
 assert.equal(r.matched,10)
 assert.match(sourceMarkup(r.rows[0]),/>2<\/sup>/)
 const html=academicReport(r)
 assert.match(html,/&lt;source&gt;/)
 assert.ok(!html.includes('<source>'))
})
test('separate writing view reports uncertainty and escapes text',()=>{
 const html=academicReport(scan([],sample+' <img src=x>'),'writing')
 assert.match(html,/AI writing report/)
 assert.match(html,/Inconclusive/)
 assert.ok(!html.includes('<img'))
 assert.ok(!html.includes('Matching sources'))
})
test('short text is withheld rather than reported as zero AI',()=>{
 const html=academicReport(scan([],sample.split(' ').slice(0,90).join(' ')),'writing')
 assert.match(html,/<strong>Withheld<\/strong>/)
})
