import test from 'node:test'
import assert from 'node:assert/strict'
import {analyze,sourceIndex} from '../src/engine.mjs'
import {deepScan,crossChecks} from '../src/deep.mjs'
import {deepView} from '../src/deep-view.mjs'
import {academicReport} from '../src/academic.mjs'
import {sample} from '../src/ui.mjs'

const scan=(count,deep=true)=>analyze((sample+'\n\n').repeat(count),sourceIndex([],{}),{deep})
test('alternate boundaries do not alter scores or inflate the denominator',()=>{
 const a=scan(5),b=scan(5,false)
 assert.equal(b.checks.length,0)
 assert.deepEqual(a.result,b.result)
 assert.deepEqual(a.windows,b.windows)
 assert.equal(a.checks.length,a.windows.length-1)
 for(const [i,c] of a.checks.entries()){
  assert.ok(c.first<=a.windows[i].last&&c.last>a.windows[i].last)
  assert.equal(c.words,a.rows.slice(c.first-1,c.last).reduce((n,row)=>n+row.n,0))
 }
})
test('short paper skips probes, longer single section gets two distinct ranges',()=>{
 assert.deepEqual(scan(1).checks,[])
 const a=scan(2)
 assert.equal(a.checks.length,2)
 assert.equal(a.checks[0].first,1)
 assert.equal(a.checks[1].last,a.rows.length)
 assert.ok(a.checks[1].first>1)
})
test('stable signal absent from both original sections is surfaced',()=>{
 const rows=Array.from({length:60},()=>({n:10,text:'x '}))
 const parents=[{first:1,last:30,band:'Human-like'},{first:31,last:60,band:'Inconclusive'}]
 const [c]=deepScan(rows,parents,()=>({score:.98,band:'AI-like'}))
 assert.equal(c.different,true)
 assert.deepEqual([c.first,c.last],[16,45])
})
test('only opposing definitive neural labels trigger review',()=>{
 const r={windows:[{first:1,last:12,band:'Human-like'}],neural:{results:[{first:1,band:'AI-like'}]}}
 assert.match(deepView(r),/Models disagree/)
 r.neural.results[0].band='Inconclusive'
 assert.deepEqual(crossChecks(r),[])
 assert.equal(deepView({windows:r.windows}),'')
})
test('cross-check evidence stays out of similarity exports',()=>{
 const r={...scan(4),name:'Test',date:new Date().toISOString()}
 assert.match(academicReport(r,'writing'),/Passage cross-checks/)
 assert.doesNotMatch(academicReport(r,'similarity'),/Passage cross-checks/)
})
