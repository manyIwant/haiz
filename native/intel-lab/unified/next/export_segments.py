"""Export the frozen semi-Markov head and verify its original logits through CPU ORT."""
import argparse
import json
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch

from sequence_crf import fingerprints
from train_segments import SegmentHead


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("checkpoint", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    checkpoint = torch.load(args.checkpoint, map_location="cpu", weights_only=True)
    model = SegmentHead().eval()
    model.load_state_dict(checkpoint["state"], strict=True)
    generator = torch.Generator().manual_seed(817)
    example = torch.randn(2, 40, 768, generator=generator)
    with torch.inference_mode():
        torch.onnx.export(model, (example,), args.output, input_names=["features"], output_names=["segments", "fields"],
                          dynamic_axes={"features": {0: "batch", 1: "characters"},
                                        "segments": {0: "batch", 1: "characters", 2: "span_width"},
                                        "fields": {0: "batch", 1: "characters"}}, opset_version=17, dynamo=False)
        onnx.checker.check_model(str(args.output))
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = 2
        session = ort.InferenceSession(str(args.output), opt, providers=["CPUExecutionProvider"])
        errors = []
        for batch, length in [(2, 8), (1, 40), (1, 128)]:
            sample = torch.randn(batch, length, 768, generator=generator)
            expected = model(sample)
            actual = session.run(None, {"features": sample.numpy()})
            diffs = [float(np.max(np.abs(a - b.numpy()))) for a, b in zip(actual, expected, strict=True)]
            if max(diffs) > 1e-4:
                raise ValueError(f"Model logits diverged at {length} characters: {diffs}")
            errors.append({"batch": batch, "characters": length, "diffs": diffs})
    result = {"checkpoint": fingerprints(args.checkpoint), "sha256": fingerprints(args.output),
              "bytes": args.output.stat().st_size, "parity": errors, "opset": 17, "ort": ort.__version__}
    args.output.with_suffix(".json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result))


if __name__ == "__main__":
    main()
