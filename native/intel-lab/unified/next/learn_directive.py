"""Train and calibrate a learned message-scope check on disjoint fictional development pairs."""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import sys
import unicodedata

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold
import sklearn

HERE=Path(__file__).resolve().parent
GRIDS=(.2, .65, 2., 5.)

def canon(s):
    return "".join(c.lower() for c in unicodedata.normalize("NFKC",s) if c.isalnum())

def safe_text(text):
    return unicodedata.normalize("NFKC",text).lower()

def samples(file):
    pairs=[line.split("\t") for line in file.read_text().splitlines() if line and not line.startswith("#")]
    assert all(len(p)==2 and all(p) for p in pairs)
    return pairs

def fit(x,y,c):
    vector=TfidfVectorizer(analyzer="char",ngram_range=(1,3),max_features=8192,sublinear_tf=True,lowercase=False,min_df=2)
    model=LogisticRegression(C=c,random_state=817,max_iter=200).fit(vector.fit_transform(x),y)
    return vector,model

def predict(vector,model,x):
    return model.predict_proba(vector.transform(x))[:,1]


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("output",type=Path)
    cli.add_argument("--collision",type=Path,nargs="*",default=[])
    args=cli.parse_args()
    file=HERE/"directive-pairs.tsv"
    pairs=samples(file)
    x=np.array([safe_text(s) for pair in pairs for s in pair])
    y=np.tile([1,0],len(pairs))
    groups=np.repeat(np.arange(len(pairs)),2)
    known=set(map(canon,x))
    assert len(known)==len(x)
    for other in args.collision:
        found=known&{canon(json.loads(line)["text"]) for line in other.read_text().splitlines()}
        if found:
            raise ValueError(f"Exact overlap with {other.name}")
    # Outer group split is never used to select C or thresholds.
    outer_train,outer_dev=next(GroupKFold(5).split(x,y,groups))
    xtr,ytr=x[outer_train],y[outer_train]
    internal=groups[outer_train]
    measurements=defaultdict(dict)
    for c in GRIDS:
        p=np.zeros(len(xtr))
        for a,b in GroupKFold(4).split(xtr,ytr,internal):
            vector,model=fit(xtr[a],ytr[a],c)
            p[b]=predict(vector,model,xtr[b])
        for threshold in np.arange(.25,.76,.025):
            drop=p<threshold
            nbad=int(sum(drop&(ytr==1))); ngood=int(sum(drop&(ytr==0)))
            measurements[c][round(threshold,3)]=(nbad,ngood)
    c,threshold=min(((c,t) for c,m in measurements.items() for t in m),
                 key=lambda v:(measurements[v[0]][v[1]][0],-measurements[v[0]][v[1]][1],v[1],v[0]))
    vector,model=fit(xtr,ytr,c)
    probs=predict(vector,model,x[outer_dev])
    dev={"heldout":len(outer_dev),"directiveDropped":int(sum((probs<threshold)&(y[outer_dev]==1))),
         "chatStopped":int(sum((probs<threshold)&(y[outer_dev]==0)))}
    # Keep the exact proxy model used in the disjoint authoring development fold.
    payload={"method":"character-tfidf-logistic","vocabulary":dict(zip(vector.get_feature_names_out().tolist(),
               [[float(idf),float(weight)] for idf,weight in zip(vector.idf_,model.coef_[0],strict=True)],strict=True)),
             "intercept":float(model.intercept_[0]),"threshold":threshold,"C":c,"minN":1,"maxN":3,
             "dev":dev,"trainingMessages":len(outer_train),"trainingHash":sha256(file.read_bytes()).hexdigest(),
             "folds":{"train":groups[outer_train][::2].tolist(),"validation":groups[outer_dev][::2].tolist()},
             "runtime":{"scikit-learn":sklearn.__version__,"numpy":np.__version__,"python":sys.version.split()[0]}}
    args.output.write_text(json.dumps(payload,ensure_ascii=False,separators=(",",":"))+"\n")
    print(json.dumps({k:v for k,v in payload.items() if k not in {"vocabulary","folds"}},ensure_ascii=False))

if __name__=="__main__":
    main()
