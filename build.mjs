import {cpSync, mkdirSync, rmSync} from 'node:fs'
import {createRequire} from 'node:module'
import {dirname} from 'node:path'
const root=dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
rmSync('dist',{recursive:true,force:true})
cpSync('src','dist',{recursive:true})
mkdirSync('dist/vendor')
for (let f of ['pdf.min.mjs','pdf.worker.min.mjs']) cpSync(root+'/build/'+f,'dist/vendor/'+f)
cpSync(root+'/LICENSE','dist/vendor/pdfjs-LICENSE.txt')
