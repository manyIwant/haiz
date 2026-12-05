"""Export just the research head, to consume existing R9 token features."""
import argparse
from pathlib import Path
import json

import numpy as np
import onnx
import onnxruntime as ort
import torch

from conditional_proposals import digest
from link_conditions import ConditionLinker


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("checkpoint",type=Path)
    cli.add_argument("output",type=Path)
    args=cli.parse_args()
    saved=torch.load(args.checkpoint,map_location="cpu",weights_only=True)
    width=saved["metadata"]["inputSize"]
    head=ConditionLinker(width).eval()
    head.load_state_dict(saved["model"],strict=True)
    dummy=torch.zeros(1,12,width)
    torch.onnx.export(head,dummy,args.output,input_names=["r9_hidden"],output_names=["bounds","links"],
        opset_version=17,dynamo=False,external_data=False,
        dynamic_axes={"r9_hidden":{0:"batch",1:"tokens"},"bounds":{0:"batch",1:"tokens"},
                      "links":{0:"batch",1:"tokens",2:"tokens"}})
    onnx.checker.check_model(args.output)
    sess=ort.InferenceSession(str(args.output),providers=["CPUExecutionProvider"])
    rng=np.random.default_rng(saved["metadata"]["seed"])
    max_error=[0.,0.]
    with torch.inference_mode():
        for batch,tokens in ((1,1),(1,7),(2,23),(1,96)):
            x=rng.normal(size=(batch,tokens,width)).astype(np.float32)
            expected=[y.numpy() for y in head(torch.from_numpy(x))]
            actual=sess.run(None,{"r9_hidden":x})
            for i,(a,b) in enumerate(zip(actual,expected,strict=True)):
                np.testing.assert_allclose(a,b,rtol=2e-5,atol=4e-5)
                max_error[i]=max(max_error[i],float(np.abs(a-b).max()))
    meta={**saved["metadata"],"headCheckpointSha256":digest(args.checkpoint),"sha256":digest(args.output),
          "bytes":args.output.stat().st_size,"maxLogitDelta":max_error,"ort":ort.__version__}
    args.output.with_suffix(".json").write_text(json.dumps(meta,indent=2)+"\n")
    print(json.dumps(meta,indent=2))


if __name__=="__main__":
    main()
