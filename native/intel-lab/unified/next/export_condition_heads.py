"""Export the six learned boundary scores that consume the shared R9 hidden states."""
import argparse
from hashlib import sha256
import json
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, checker, helper, numpy_helper
import onnxruntime as ort

OUTPUTS=("task-s","task-e","condition-s","condition-e","action-s","action-e")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("training_result",type=Path)
    parser.add_argument("output",type=Path)
    args=parser.parse_args()
    raw=args.training_result.read_bytes()
    result=json.loads(raw)
    weight=np.column_stack([result["heads"][name]["weight"] for name in OUTPUTS]).astype(np.float32)
    bias=np.asarray([result["heads"][name]["intercept"] for name in OUTPUTS],dtype=np.float32)
    width,n=weight.shape
    graph=helper.make_graph([
        helper.make_node("MatMul",["r9_hidden","projection"],["unbiased"]),
        helper.make_node("Add",["unbiased","bias"],["boundary_logits"]),
    ],"HAIZ Conditional Evidence Heads",[
        helper.make_tensor_value_info("r9_hidden",TensorProto.FLOAT,["tokens",width]),
    ],[
        helper.make_tensor_value_info("boundary_logits",TensorProto.FLOAT,["tokens",n]),
    ],[numpy_helper.from_array(weight,"projection"),numpy_helper.from_array(bias,"bias")])
    model=helper.make_model(graph,producer_name="HAIZ",opset_imports=[helper.make_opsetid("",17)],ir_version=8)
    helper.set_model_props(model,{"input_checkpoint_sha256":result["modelSha256"],
                                  "training_sha256":result["dataSha256"],"output_order":",".join(OUTPUTS)})
    checker.check_model(model)
    onnx.save(model,args.output)
    session=ort.InferenceSession(str(args.output),providers=["CPUExecutionProvider"])
    rng=np.random.default_rng(result["seed"])
    errors=[]
    for length in (1,7,32,96):
        features=rng.normal(size=(length,width)).astype(np.float32)
        actual=session.run(["boundary_logits"],{"r9_hidden":features})[0]
        reference=features@weight+bias
        np.testing.assert_allclose(actual,reference,rtol=1e-5,atol=1e-5)
        errors.append(float(np.abs(reference-actual).max()))
    data=args.output.read_bytes()
    meta={"baseCheckpoint":result["modelSha256"],"headTraining":sha256(raw).hexdigest(),
          "dataSha256":result["dataSha256"],"inputWidth":width,"order":OUTPUTS,"bytes":len(data),
          "sha256":sha256(data).hexdigest(),"onnxRuntime":ort.__version__,"maxAbsDelta":max(errors)}
    args.output.with_suffix(".json").write_text(json.dumps(meta,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps(meta,indent=2))


if __name__=="__main__":
    main()
