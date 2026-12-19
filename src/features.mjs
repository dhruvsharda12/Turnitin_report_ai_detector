// The same feature extractor runs in training and in the browser.
const segmenter=new Intl.Segmenter('en',{granularity:'sentence'})
export const split=s=>Array.from(segmenter.segment(s),v=>v.segment)
export const tokens=s=>s.toLowerCase().match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)||[]
export const mean=a=>a.reduce((n,x)=>n+x,0)/(a.length||1)
export const sd=a=>Math.sqrt(Math.max(0,mean(a.map(x=>x*x))-mean(a)**2))
export const unique=a=>new Set(a).size/(a.length||1)
const functions={
 'First person':'i me my mine myself we us our ours',
 'Second person':'you your yours yourself',
 'Third person':'they their them he him his she her it its',
 'Articles':'a an the','Connectives':'and or but yet nor so',
 'Prepositions':'in to from on by at of with for over about through between into',
 'Modals':'would can could may might will must should shall',
 'Conditionals':'if unless whether when while although because since',
 'Demonstratives':'this these that those',
 'Auxiliaries':'is am are was were do does did have has had be been being',
 'Negations':'not no never neither nothing',
 'Quantifiers':'all each every both more many some few most much such any',
 'Transitions':'furthermore moreover additionally however therefore thus overall firstly secondly finally consequently ultimately',
 'Intensifiers':'very really quite always too just only also even still',
 'Relative pronouns':'who whom which where why how what whose'
}
export function features(s){
 const w=tokens(s), n=w.length||1, lens=split(s).map(x=>tokens(x).length).filter(Boolean)
 const count=re=>100*(s.match(re)||[]).length/n
 const share=re=>100*w.filter(t=>re.test(t)).length/n
 const bigrams=w.slice(1).map((t,i)=>w[i]+' '+t)
 const f={
 'Sentence length':mean(lens),'Sentence variation':sd(lens)/(mean(lens)||1),
 'Word length':mean(w.map(t=>t.length)),'Word variation':sd(w.map(t=>t.length)),
 'Vocabulary variety':vocabularyVariety(w),
 'Repeated pairs':1-unique(bigrams),'Long words':share(/^.{8}/),
 'Adverbs (-ly)':share(/ly$/),'Participles (-ing)':share(/ing$/),
 'Past endings':share(/ed$/),'Abstract nouns':share(/(tion|ment|ness|ity|ance|ence)$/),
 'Commas':count(/,/g),'Questions':count(/\?/g),'Colons':count(/[:;]/g),
 'Contractions':share(/['’]/),'Numbers':share(/\d/),'Hyphenation':share(/-/)
 }
 for(const [key,list] of Object.entries(functions)){
  const set=new Set(list.split(' '))
  f[key]=100*w.filter(t=>set.has(t)).length/n
 }
 const freq=new Map()
 for(const word of w)freq.set(word,(freq.get(word)||0)+1)
 const counts=[...freq.values()]
 f['Singleton share']=counts.filter(v=>v===1).length/n
 f['Short sentences']=lens.filter(l=>l<=8).length/(lens.length||1)
 f['Long sentences']=lens.filter(l=>l>=30).length/(lens.length||1)
 f['Frequent words']=counts.sort((a,b)=>b-a).slice(0,5).reduce((a,b)=>a+b,0)/n
 f['Dashes']=count(/[—–]/g)
 f['Compound modifiers']=share(/^[a-z]+-[a-z]+$/)
 f['Pauses']=count(/[()]/g)
 f['Quotation marks']=count(/["“”]/g)
 f['Short words']=share(/^.{1,3}$/)
 f['Complex suffixes']=share(/(ive|able|ous|al|ful|less|ic|ial)$/)
 f['Possessives']=share(/['’]s$/)
 f['Plural endings']=share(/s$/)
 for(const term of 'the of to and a in that this it for from through by with on as while if but so or is are be can have was more also not an their they about into both when one often like them than you your i my our its which'.split(' ')){
  f['Word “'+term+'”']=100*(freq.get(term)||0)/n
 }
 return f
}

export function vocabularyVariety(w){
 const diversities=[]
 for(let i=0;i<=w.length-50;i+=10)diversities.push(unique(w.slice(i,i+50)))
 return diversities.length?mean(diversities):unique(w)
}
