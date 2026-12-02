"""Load the PyTorch checkpoint in MLX and check FP32 parity against the exported ONNX."""
import argparse
import json
import platform
import time
from pathlib import Path

import mlx.core as mx
import numpy as np
import onnxruntime as ort
import torch


def infer(ids, w):
    mask = (ids != 0)[..., None]
    z = w["embed.weight"][ids]
    for i, dilation in enumerate((1, 2, 4, 8)):
        weight = mx.transpose(w[f"convs.{i}.weight"], (0, 2, 1))
        conv = mx.conv1d(z, weight, padding=2*dilation, dilation=dilation) + w[f"convs.{i}.bias"]
        z = (z + mx.maximum(conv, 0.)) * mask
    return [z @ w[name+".weight"].T + w[name+".bias"]
            for name in ("boundary", "roles", "fields", "shared", "query", "key")]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("checkpoint", type=Path)
    parser.add_argument("fp32", type=Path)
    parser.add_argument("--device", choices=("cpu", "gpu"), default="cpu")
    parser.add_argument("--runs", type=int, default=40)
    args = parser.parse_args()
    if args.runs < 1:
        raise ValueError("runs must be positive")
    mx.set_default_device(mx.cpu if args.device == "cpu" else mx.gpu)
    checkpoint = torch.load(args.checkpoint, map_location="cpu", weights_only=True)
    w = {k: mx.array(value.numpy(), dtype=mx.float32) for k, value in checkpoint["state_dict"].items()}
    rng = np.random.default_rng(487)
    window = checkpoint["meta"]["window"]
    ids = rng.integers(1, w["embed.weight"].shape[0], (1, window), dtype=np.int64)
    ids[:, window//2:] = 0
    x = mx.array(ids, dtype=mx.int32)
    outputs = infer(x, w)
    mx.eval(outputs)
    settings = ort.SessionOptions()
    settings.intra_op_num_threads = 1
    session = ort.InferenceSession(args.fp32, sess_options=settings, providers=["CPUExecutionProvider"])
    ref = session.run(None, {"characters": ids})
    maximum = max(float(np.abs(np.asarray(a)-b).max()) for a,b in zip(outputs,ref))
    if len(outputs) != len(ref) or maximum > .001:
        raise ValueError(f"MLX forward parity failed: {maximum}")
    def mean_square(weights):
        logits = infer(x, weights)[0]
        return mx.mean(logits**2)
    gradients = mx.grad(mean_square)(w)
    mx.eval(gradients)
    if not all(np.isfinite(np.asarray(v)).all() for v in gradients.values()):
        raise ValueError("Non-finite MLX gradients")
    timings = []
    for _ in range(args.runs):
        start = time.perf_counter()
        mx.eval(infer(x,w))
        timings.append((time.perf_counter()-start)*1000)
    print(json.dumps({"platform":platform.platform(),"mlx":mx.__version__,"device":args.device,
                      "ortFp32MaxDelta":maximum,"finiteGradients":True,
                      "oneWindowMs":{"p50":float(np.median(timings)),"p95":float(np.percentile(timings,95))}}, indent=2))


if __name__ == "__main__":
    main()
