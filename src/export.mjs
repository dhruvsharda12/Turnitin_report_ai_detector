import {escape as e} from './ui.mjs'
export function marked(row){
 if(!row.spans?.length)return row.matched?'<mark class="match">'+e(row.text)+'</mark>':e(row.text)
 let cursor=0,html=''
 for(const [start,end] of row.spans){
  html+=e(row.text.slice(cursor,start))+'<mark class="match">'+e(row.text.slice(start,end))+'</mark>'
  cursor=end
 }
 return html+e(row.text.slice(cursor))
}
export function standalone(r,summary,details){
 return `<!doctype html><html lang="en"><head><meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
 <title>Quillscan · ${e(r.name)}</title><style>
 body{font:16px/1.6 system-ui,sans-serif;color:#22263c;max-width:920px;margin:3rem auto;padding:0 5%;overflow-wrap:anywhere}
 header{border-bottom:3px solid #6244d9;color:#5438bd;padding-bottom:10px;font-weight:700}
 h1,h2,h3{line-height:1.25}h2{margin-top:1.6em;font-size:1.24em}h3{font-size:1em}
 .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
 .card,article,.item{padding:12px 18px;background:#f6f6fe;border-radius:10px;margin:8px 0;break-inside:avoid}
 .card strong{display:block;font-size:1.2rem;color:#5137bf}.card h3{margin:0 0 5px}
 article{background:white;border:1px solid #e1e3ec}article p{white-space:pre-wrap;margin:5px 0}
 small{display:block;color:#566084}button{display:none}
 mark{background:#ffedbb}mark.match{background:#bdeee4}
 .between{display:flex;justify-content:space-between;gap:15px}h2,h3{break-after:avoid}
 @media print{body{font-size:10pt;margin:0;padding:0;print-color-adjust:exact}}
 </style></head><body><header>QUILLSCAN · DOCUMENT REVIEW</header>
 <h1>${e(r.name)}</h1><p>${e(r.date)} · ${r.words} eligible words ${r.listingWords?'· '+Number(r.listingWords)+' words excluded as code or repeated labels ':''}· ${r.sentences} sentences</p>
 ${summary}${details}</body></html>`
}
