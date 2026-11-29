"""paddle2onnx stores weights as Constant nodes; ONNX Runtime's quantizer only sees initializers, so a plain
quantize_dynamic leaves the model unchanged (121 MB in, 121 MB out). Move every Constant tensor into the
initializers, fold constant elementwise ops, then dynamic-quantize MatMul + Gather to INT8 (uie-nano: 17.9 MB).
Usage: fold_quantize.py in.onnx folded-fp32.onnx out-int8.onnx"""
import sys, onnx
from onnx import numpy_helper
src, mid, dst = sys.argv[1:4]
m = onnx.load(src)
keep = []
for n in m.graph.node:
    if n.op_type == "Constant" and len(n.output) == 1 and n.attribute and n.attribute[0].name == "value":
        t = n.attribute[0].t; t.name = n.output[0]; m.graph.initializer.append(t)
    else:
        keep.append(n)
del m.graph.node[:]; m.graph.node.extend(keep)
# fold elementwise ops whose inputs are all constant (paddle2onnx masks the word embedding with a
# full-size constant: W * mask, two 50 MB float tensors). Folding leaves one tensor the quantizer can shrink.
import numpy as np
inits = {t.name: t for t in m.graph.initializer}
folded = True
while folded:
    folded = False
    for n in list(m.graph.node):
        if n.op_type in ("Mul", "Add", "Sub", "Div") and len(n.input) == 2 and all(i in inits for i in n.input):
            a, b = (numpy_helper.to_array(inits[i]) for i in n.input)
            r = {"Mul": np.multiply, "Add": np.add, "Sub": np.subtract, "Div": np.divide}[n.op_type](a, b).astype(a.dtype)
            t = numpy_helper.from_array(r, n.output[0]); m.graph.initializer.append(t); inits[t.name] = t
            m.graph.node.remove(n); folded = True
used = {i for n in m.graph.node for i in n.input} | {o.name for o in m.graph.output}
for t in list(m.graph.initializer):
    if t.name not in used: m.graph.initializer.remove(t)
onnx.save(m, mid)
from onnxruntime.quantization import quantize_dynamic, QuantType
quantize_dynamic(mid, dst, weight_type=QuantType.QInt8, op_types_to_quantize=["MatMul", "Gather"])
import os; print({p: os.path.getsize(p) for p in (src, mid, dst)})
