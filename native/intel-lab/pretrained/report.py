"""Build an offline review page from frozen HAIZ outputs and optional local teacher runs."""
import json
from pathlib import Path
import sys

root=Path(__file__).resolve().parent
if sys.argv[1] == "--combined":
    import gzip
    archive,output,*external=map(Path,sys.argv[2:])
    with gzip.open(archive,"rt",encoding="utf-8") as stream:
        report=json.load(stream)
else:
    comparison,sender,claude,output,*external=map(Path,sys.argv[1:])
    report=json.loads(comparison.read_text())
    report["sender"]=json.loads(sender.read_text())
    report["nativeClaude"]=json.loads(claude.read_text())
report.setdefault("teachers", {})
for file in external:
    prediction=json.loads(file.read_text())
    if report["hash"] != prediction["data_sha256"]:
        raise ValueError(f"Diagnostic hash mismatch in {file}")
    if prediction["predictions"].keys() != {row["id"] for row in report["examples"]}:
        raise ValueError(f"Diagnostic coverage mismatch in {file}")
    report["teachers"][prediction["model"]]=prediction["predictions"]
payload=json.dumps(report,ensure_ascii=False,separators=(",",":")).replace("<","\\u003c")
output.write_text((root/"review.html").read_text().replace("__REPORT_DATA__",payload))
