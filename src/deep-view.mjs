import {escape as e} from './ui.mjs'
import {crossChecks} from './deep.mjs'

export function deepView(r,interactive=false){
 const checks=r.checks||[], conflicts=crossChecks(r)
 if(!checks.length&&!conflicts.length)return ''
 const range=w=>'Sentences '+w.first+'–'+w.last
 const entry=(w,detail)=>interactive
  ?'<div class="item"><button class="outline full" data-range="'+w.first+','+w.last+'">'+range(w)+'</button><small>'+e(detail)+'</small></div>'
  :'<article><div><strong>'+range(w)+'</strong><small>'+e(detail)+'</small></div></article>'
 const alerts=checks.filter(w=>w.different)
 const other=checks.filter(w=>!w.different)
 function describe(w){
  const value=w.score==null?w.reason:'Index '+(100*w.score).toFixed(1)+' · '+w.words+' words'
  return entry(w,w.band+' · '+value+' · Original sections: '+w.nearby.join(' / '))
 }
 const extra=other.map(describe).join('')
 return '<h3>Passage cross-checks</h3>'+
  (conflicts.length?'<p>Models disagree on '+conflicts.length+' section(s). The neural model sampled an excerpt. Review the context.</p>'+conflicts.map(w=>entry(w,'Local '+w.band+' · Neural '+w.neuralBand)).join(''):'')+
  (checks.length?'<p>'+checks.filter(w=>w.score!=null).length+' of '+checks.length+' overlapping passages assessed. '+alerts.length+' showed a clear label absent from the original section(s). These reuse the same model and do not change totals.</p>'+
  alerts.map(describe).join('')+(interactive&&other.length?'<details><summary>Other passages ('+other.length+')</summary>'+extra+'</details>':extra):'')
}
