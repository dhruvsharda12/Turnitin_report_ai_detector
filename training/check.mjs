import {readFileSync,readdirSync} from 'node:fs'
import {analyze,sourceIndex} from '../src/engine.mjs'
const index=sourceIndex([],{})
const held=process.argv[2]==='-'?JSON.parse(readFileSync(0,'utf8')):null
for(const label of ['human','ai']){
 const dir=process.argv[2]+'/'+label+'/'
 const count={human:0,ai:0,uncertain:0,withheld:0}
 const texts=held?held.filter(r=>r.label===label).map(r=>r.text):
  readdirSync(dir).filter(f=>f.endsWith('.txt')&&!f.startsWith('bench2026-')).map(f=>readFileSync(dir+f,'utf8'))
 for(const text of texts){
  const {result:r}=analyze(text,index)
  count[r.score===null?'withheld':r.band==='Mixed signals'?'uncertain':r.score<=.2?'human':r.score>=.8?'ai':'uncertain']++
 }
 console.log(label,count)
}
