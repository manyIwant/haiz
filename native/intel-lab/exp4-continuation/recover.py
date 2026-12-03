"""Rehydrate every published Exp.4 parameter into a trainable FP32 state dict.

Quantization discarded precision and optimizer state. This checkpoint is an
approximation to the released teacher, never the unpublished original checkpoint.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import onnx
from onnx import numpy_helper
import onnxruntime as ort
import torch
from transformers import BertTokenizerFast

from model import CONFIG, INPUTS, OLD, Student

RELEASES = {
    "02a1798836203b0159322fd220b1684b1e21599d4e247c4d5a9ae07227bddc3f": "exp4",
    "a6e178b34b88239e135c41eb337f71a0f0c733fe3eb4e0b1406dba60ffddb57f": "rbt3",
}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def session(path):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    return ort.InferenceSession(path, sess_options=options, providers=["CPUExecutionProvider"])


def params(graph):
    arrays = {x.name: numpy_helper.to_array(x) for x in graph.initializer}

    def dequant(name):
        return (arrays[name+"_quantized"].astype(np.float32)-arrays[name+"_zero_point"])*arrays[name+"_scale"]

    values = {name: arr for name, arr in arrays.items() if arr.dtype == np.float32 and not name.endswith("_scale")}
    for name in ("word", "position", "token_type"):
        key = f"enc.embeddings.{name}_embeddings.weight"
        values[key] = dequant(key)
    for op in graph.node:
        if op.op_type != "MatMulInteger":
            continue
        module = op.name.rsplit("/", 1)[0].lstrip("/").replace("/", ".")
        key = module + ".weight"
        if key in values:
            raise ValueError(f"Duplicate reconstruction {key}")
        values[key] = dequant(op.input[1].removesuffix("_quantized")).T
    return {k: torch.from_numpy(v.copy()) for k,v in values.items()}


def configuration(graph, state):
    producers = {name: node for node in graph.node for name in node.output}
    q = next(n for n in graph.node if n.op_type == "Reshape" and "/attention/self/query/" in n.input[0])
    shape = producers[q.input[1]]
    heads, depth = (int(numpy_helper.to_array(producers[name].attribute[0].t).item()) for name in shape.input[-2:])
    vocabulary, width = state["enc.embeddings.word_embeddings.weight"].shape
    if heads*depth != width:
        raise ValueError("Unexpected ONNX attention layout")
    layers = sum(key.endswith("attention.self.query.weight") for key in state)
    epsilon = next(a.f for n in graph.node if n.op_type == "LayerNormalization" for a in n.attribute if a.name == "epsilon")
    return {**CONFIG, "vocab_size":vocabulary, "hidden_size":width, "num_hidden_layers":layers,
            "num_attention_heads":heads, "layer_norm_eps":epsilon,
            "intermediate_size":len(state["enc.encoder.layer.0.intermediate.dense.bias"]),
            "max_position_embeddings":len(state["enc.embeddings.position_embeddings.weight"])}


def parity(a,b, mask):
    out = {}
    for name, first, second in zip(OLD,a,b):
        if name == "boundary_logits":
            first,second = first[mask],second[mask]
        error = np.abs(first-second)
        out[name] = {"count":len(first),"mae":float(error.mean()),"max":float(error.max()),
                     "argmaxAgreement":float((first.argmax(-1)==second.argmax(-1)).mean())}
    return out


def main():
    parser = argparse.ArgumentParser()
    for name in ("model","vocab","checkpoint","report"):
        parser.add_argument(name,type=Path)
    args = parser.parse_args()
    actual = sha(args.model)
    if actual not in RELEASES:
        raise ValueError("The input is not a recognized frozen R5 release")
    torch.set_num_threads(2)
    torch.manual_seed(0)
    graph = onnx.load(args.model).graph
    recovered = params(graph)
    config = configuration(graph, recovered)
    if len(args.vocab.read_text().removesuffix("\n").split("\n")) != config["vocab_size"]:
        raise ValueError("The vocabulary does not match this model")
    model = Student(config=config)
    model.load_state_dict(recovered, strict=True)
    model.eval()
    tok = BertTokenizerFast(str(args.vocab), do_lower_case=True)
    # Fixed public fictional examples to verify both single-message and paired execution.
    fixtures = ["周四午饭后领画夹回执单", "已经填好表的同学不用再登记", "通知顺延至明天下午第三节",
                "这是同学转述吗？", "周五交值班牌，贴上小组号码", "明天带尺子圆规，周末交草图",
                "实验记录今天交试纸放袋里", "把资料交给课代表", "这次展示先等等，别传海报"]
    examples = [
        tok(fixtures,padding=True,return_tensors="pt"),
        tok(["无"]+fixtures[:-1],fixtures,padding=True,return_tensors="pt"),
    ]
    comparison = {}
    engine = session(args.model)
    for name, batch in zip(("notification","clausePair"),examples):
        batch = {key: batch[key] for key in INPUTS}
        orig = engine.run(list(OLD),{k:v.numpy() for k,v in batch.items()})
        with torch.no_grad(): restored = [x.numpy() for x in model(**batch)]
        comparison[name] = parity(orig,restored,batch["attention_mask"].numpy().astype(bool))
    metadata = {"provenance":"dequantized_"+RELEASES[actual],"teacherSha256":actual,"tokenizerSha256":sha(args.vocab)}
    torch.save({"state_dict":recovered,"config":config,"metadata":metadata},args.checkpoint)
    args.report.write_text(json.dumps({**metadata,"architecture":config,"strictStateDict":True,"parameters":sum(v.numel() for v in recovered.values()),
                              "tensorCount":len(recovered),"fixtureCount":len(fixtures),"parity":comparison},indent=2)+"\n")


if __name__ == "__main__":
    main()
