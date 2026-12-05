"""Build an offline review page from frozen HAIZ outputs and optional local teacher runs."""
import json
from pathlib import Path
import sys

root=Path(__file__).resolve().parent
args=sys.argv[1:]
diagnostics={}
for flag,key in (("--triage","teacherTriage"),("--choices","teacherChoices"),("--conditions","teacherConditions")):
    if flag in args:
        i=args.index(flag)
        diagnostics[key]=json.loads(Path(args[i+1]).read_text())
        del args[i:i+2]
if args[0] == "--combined":
    import gzip
    archive,output,*external=map(Path,args[1:])
    with gzip.open(archive,"rt",encoding="utf-8") as stream:
        report=json.load(stream)
else:
    comparison,sender,claude,output,*external=map(Path,args)
    report=json.loads(comparison.read_text())
    report["sender"]=json.loads(sender.read_text())
    report["nativeClaude"]=json.loads(claude.read_text())
report.setdefault("teachers", {})
for key,diagnostic in diagnostics.items():
    if diagnostic["dataSha256"] != report["hash"]:
        raise ValueError(f"{key} data fingerprint mismatch")
    report[key]=diagnostic
for file in external:
    prediction=json.loads(file.read_text())
    if report["hash"] != prediction["data_sha256"]:
        raise ValueError(f"Diagnostic hash mismatch in {file}")
    if prediction["predictions"].keys() != {row["id"] for row in report["examples"]}:
        raise ValueError(f"Diagnostic coverage mismatch in {file}")
    report["teachers"][prediction["model"]]=prediction["predictions"]
payload=json.dumps(report,ensure_ascii=False,separators=(",",":")).replace("<","\\u003c")
output.write_text((root/"review.html").read_text().replace("__REPORT_DATA__",payload))
