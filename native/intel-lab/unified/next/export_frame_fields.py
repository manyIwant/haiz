"""Export the task-conditioned GRU head and verify its scores with CPU ONNX Runtime."""
import argparse
import json
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch

from sequence_crf import fingerprints
from train_frame_fields import FrameFieldHead

def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("checkpoint", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    torch.set_num_threads(2)
    generator = torch.Generator().manual_seed(817)
    model = FrameFieldHead().eval()
    weights = torch.load(args.checkpoint, map_location="cpu", weights_only=True)
    model.load_state_dict(weights["state"], strict=True)
    x, positions = torch.randn(1, 22, 768, generator=generator), torch.rand(1, 22, 2, generator=generator)
    errors = []
    with torch.inference_mode():
        torch.onnx.export(model, (x, positions), args.output, input_names=["features", "positions"],
                          output_names=["field_logits"], dynamic_axes={"features": {1: "characters"},
                          "positions": {1: "characters"}, "field_logits": {1: "characters"}},
                          opset_version=17, dynamo=False)
        onnx.checker.check_model(str(args.output))
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        session = ort.InferenceSession(str(args.output), options, providers=["CPUExecutionProvider"])
        for length in (1, 8, 32, 96):
            x = torch.randn(1, length, 768, generator=generator)
            positions = torch.rand(1, length, 2, generator=generator)
            scores = session.run(None, {"features": x.numpy(), "positions": positions.numpy()})[0]
            delta = float(np.max(np.abs(scores - model(x, positions).numpy())))
            if delta > 1e-4:
                raise ValueError(f"Field head logits diverged for length {length}: {delta}")
            errors.append({"characters": length, "maxDelta": delta})
    payload = {"checkpoint": fingerprints(args.checkpoint), "weights": fingerprints(args.output),
               "bytes": args.output.stat().st_size, "parity": errors, "ort": ort.__version__}
    args.output.with_suffix(".json").write_text(json.dumps(payload, indent=2) + "\n")
    print(json.dumps(payload))

if __name__ == "__main__":
    main()
