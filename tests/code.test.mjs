import test from 'node:test'
import assert from 'node:assert/strict'
import {clean,analyze,sourceIndex} from '../src/engine.mjs'
import {pdfLines} from '../src/files.mjs'
const narrative='The system compares the image with the training data and returns the predicted class.'
const listing=['import numpy as np','from keras import layers','model = Model()','model.fit(train)','print(result)']
test('PDF line boundaries separate prose from Python without editing the source',()=>{
 const raw=pdfLines([narrative,...listing,narrative].map(str=>({str,hasEOL:true})))
 assert.equal(clean(raw,{}),narrative+' '+narrative)
 assert.equal(clean(raw,{code:false}),raw)
})
test('HTML and CSS do not dominate writing windows',()=>{
 const s=['<main>','<h1>Output</h1>','</main>','.title {','color: blue;','margin: 2px;','}',narrative].join('\n')
 assert.equal(clean(s,{}),narrative)
})
test('technical discussion and equations stay intact',()=>{
 const s='We import a model in Python and explain CSS in the next section.\ny = f ( W ∗ x + b )\nChapter 7 Results'
 assert.equal(clean(s,{}),s)
})
test('exclude complete fenced blocks and repeated isolated page labels',()=>{
 const raw=narrative+'\n\n'+('College of Science\n\n').repeat(5)+'```js\nalert(1)\n```\n'+narrative
 assert.equal(clean(raw,{}).trim().split(/\n+/).join(' '),narrative+' '+narrative)
})
test('a code-only document receives no prose score',()=>{
 assert.throws(()=>analyze(listing.join('\n').repeat(30),sourceIndex([],{})),/50 words/)
})
test('exclusion count is separate from bibliography and disabled on request',()=>{
 const raw=narrative.repeat(20)+'\n\n'+listing.join('\n')+'\n\nReferences\nSample book'
 const run=code=>analyze(raw,sourceIndex([],{}),{code,refs:true})
 const a=run(true),b=run(false)
 assert.equal(a.listingWords,b.words-a.words)
 assert.ok(a.listingWords>0 && a.removed>a.listingWords)
 assert.equal(b.listingWords,0)
})
test('a repeated page footer is removed even when merged onto a sentence',()=>{
 const label='College of Engineering 2024'
 const raw=narrative+' 23 '+label+'\n\n'+(label+'\n\n').repeat(4)
 assert.equal(clean(raw,{}).trim(),narrative)
})
