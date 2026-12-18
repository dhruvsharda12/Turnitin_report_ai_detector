import {readFileSync} from 'node:fs'
import {features,tokens} from '../src/features.mjs'
const docs=JSON.parse(readFileSync(0,'utf8'))
console.log(JSON.stringify(docs.map(({text,...meta})=>({...meta,n:tokens(text).length,x:features(text)}))))
