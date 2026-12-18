"""Train on paired prompts and evaluate only on held-out prompt groups."""
import json, subprocess, sys, hashlib
from pathlib import Path
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score, confusion_matrix
from sklearn.model_selection import GroupKFold
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline

def train(records):
    rows=json.loads(subprocess.check_output(['node','training/features.mjs'],input=json.dumps(records).encode()))
    names=list(rows[0]['x'])
    X=np.array([[r['x'][k] for k in names] for r in rows])
    y=np.array([r['label'] for r in rows])
    groups=np.array([r['prompt'] for r in rows])
    pred=np.zeros(len(y))
    def fit(a,b):
        return make_pipeline(StandardScaler(),LogisticRegression(C=0.10,max_iter=1000)).fit(a,b)
    for train_idx,test_idx in GroupKFold(5).split(X,y,groups):
        m=fit(X[train_idx],y[train_idx])
        pred[test_idx]=m.predict_proba(X[test_idx])[:,1]
    tn,fp,fn,tp=confusion_matrix(y,pred>=.5).ravel().tolist()
    stats=dict(essays=len(rows),groups=len(set(groups)),auc=round(float(roc_auc_score(y,pred)),4),
               tn=tn,fp=fp,fn=fn,tp=tp,highFalsePositives=int(sum((y==0)&(pred>=.8))),
               highTruePositives=int(sum((y==1)&(pred>=.8))),lowFalseNegatives=int(sum((y==1)&(pred<=.2))),
               lowTrueNegatives=int(sum((y==0)&(pred<=.2))),
               lengths=np.percentile([r['n'] for r in rows],[5,50,95]).round().astype(int).tolist())
    scale,clf=fit(X,y).steps
    scaler=scale[1]
    reg=clf[1]
    model=dict(version='QS-EN-2.0',stats=stats,names=names,mean=scaler.mean_.tolist(),
               scale=scaler.scale_.tolist(),weights=reg.coef_[0].tolist(),bias=float(reg.intercept_[0]),
               datasetDigest=hashlib.sha256(json.dumps(records,sort_keys=True).encode()).hexdigest())
    Path('src/model.mjs').write_text('export default '+json.dumps(model,indent=2)+'\n')
    print(stats)
    print(sorted(zip(names,model['weights']),key=lambda x:-abs(x[1]))[:8])

if __name__=='__main__':
    root=Path(sys.argv[1])
    docs=[]
    seen=set()
    for path in sorted((root/'human').glob('*.txt'),key=lambda p:int(p.stem)):
        other=root/'chatgpt'/path.name
        if not other.exists(): continue
        pair=[p.read_text(encoding='utf-8-sig').strip() for p in (path,other)]
        if min(map(lambda s:len(s.split()),pair))<80 or any(s in seen for s in pair) or pair[0]==pair[1]: continue
        seen.update(pair)
        docs.extend(dict(text=s,label=i,prompt=int(path.stem)) for i,s in enumerate(pair))
    benchmark=Path(sys.argv[2])
    holdout=[]
    excluded={'gpt-5-mini','grok-4','claude-3-7-sonnet-20250219','Wikipedia (en)','Enron Emails','PubMed Abstracts'}
    for i,k in enumerate(['human','ai']):
        data=json.loads((benchmark/(k+'_detection_test.json')).read_text())
        for r in data.values():
            s=r['text'].strip()
            if s in seen or len(s.split())<200: continue
            seen.add(s)
            if r['source'] in excluded:
                holdout.append(dict(text=s,label=k))
            else:
                docs.append(dict(text=s,label=i,prompt=r['source']))
    for r in docs: r['prompt']=str(r['prompt'])
    train(docs)
    subprocess.run(['node','training/check.mjs','-'],input=json.dumps(holdout).encode(),check=True)
