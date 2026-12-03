"""Count aggregate surface cues without exporting the CMPA-SLU inputs."""
import argparse
import json
import re
from zipfile import ZipFile

CUES = {
    "campus": "学校|老师|学生|班长|作业|课代表|校园",
    "conditional": "如果|倘若|只要|除非|才能",
    "exemption": "免交|免做|豁免|无需|不必",
    "change": "取消|改期|延期|改到|推迟",
    "schedule": "提醒|定时|闹钟|日程",
}

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("archive")
args = parser.parse_args()
with ZipFile(args.archive) as archive:
    stats = {}
    for file in sorted(archive.namelist()):
        if not file.endswith(".json"):
            continue
        with archive.open(file) as stream:
            rows = json.load(stream)
        stats[file] = {"samples": len(rows), **{
            name: sum(bool(re.search(pattern, row["input"])) for row in rows)
            for name, pattern in CUES.items()
        }}
print(json.dumps(stats, ensure_ascii=False, indent=2))
