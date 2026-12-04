"""Verify the two approved release artifacts before extracting any model."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import tarfile

ARTIFACTS = {
    "erlangshen": ("erlangshen-nli-864d25be3ce5", 409313280,
                   "1a41fd76876b81d486fe9cfdff46ab2ff658f43236eaae064807591bd922bd32",
                   "IDEA-CCNL/Erlangshen-Roberta-110M-NLI", 0),
    "gliner": ("gliner2.5-multi-7b005274e82d", 1167093760,
               "f9fc20634618d0dcc53b2695b8efed2d99f7db56a0a0edd732edbd6d0aa43c99",
               "fastino/gliner2.5-multi-v1", 35),
}


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check(file, size, sha):
    require(file.stat().st_size == size, f"Incorrect size: {file}")
    require(digest(file) == sha, f"Incorrect SHA-256: {file}")


def reconstruct(directory, tag, size, sha, count):
    archive = directory / f"{tag}.tar"
    require((directory / f"{tag}-SHA256SUMS.txt").read_text().split() == [sha, archive.name],
            "Release SHA256SUMS does not match the pinned archive")
    if not count:
        return archive, []
    file = directory / f"{tag}-CHUNKS.json"
    manifest = json.loads(file.read_text())
    require((manifest["archive"], manifest["size"], manifest["sha256"]) == (archive.name, size, sha),
            "Release CHUNKS manifest does not match pinned archive")
    names = [f"{archive.name}.chunk{i:03d}" for i in range(1, count + 1)]
    parts = {row["name"]: row for row in manifest["parts"]}
    require(len(manifest["parts"]) == count and set(parts) == set(names), "Incorrect chunk inventory")
    require({file.name for file in directory.glob(f"{archive.name}.chunk*")} == set(names),
            "Downloaded chunk inventory does not match manifest")
    for name in names:
        row = parts[name]
        require(re.fullmatch(r"[a-f0-9]{64}", row["sha256"]), f"Invalid chunk digest: {name}")
        check(directory / name, row["size"], row["sha256"])
    tmp = archive.with_suffix(".tar.verified-assembling")
    try:
        with tmp.open("wb") as output:
            for name in names:
                with (directory / name).open("rb") as stream:
                    shutil.copyfileobj(stream, output)
        check(tmp, size, sha)
        tmp.replace(archive)
    finally:
        tmp.unlink(missing_ok=True)
    return archive, [parts[name] for name in names]


def safe_name(name):
    p = PurePosixPath(name)
    require(not p.is_absolute() and ".." not in p.parts, f"Unsafe archive path: {name}")
    return p.as_posix()


def extract(archive, output):
    require(not output.exists(), f"Use a fresh verification directory: {output}")
    output.mkdir(mode=0o700, parents=True)
    try:
        with tarfile.open(archive, mode="r:") as tar:
            files = set()
            for member in tar.getmembers():
                name = safe_name(member.name)
                require(member.isfile() or member.isdir(), f"Unexpected member type: {name}")
                if member.isfile():
                    require(name not in files, f"Duplicate member: {name}")
                    files.add(name)
            tar.extractall(output, filter="data")
    except Exception:
        shutil.rmtree(output)
        raise


def snapshot(output, repo, tag):
    manifests = list(output.rglob("HAIZ-SNAPSHOT.json"))
    require(len(manifests) == 1, "Expected exactly one HAIZ-SNAPSHOT.json")
    manifest = manifests[0]
    data = json.loads(manifest.read_text())
    revision = data["revision"]
    require(data["source"] == repo and data["license"] == "apache-2.0"
            and re.fullmatch(r"[a-f0-9]{40}", revision) and revision.startswith(tag.rsplit("-", 1)[1]),
            "Snapshot provenance does not match the requested revision")
    files = data["files"]
    paths = {safe_name(f["path"]) for f in files}
    require(len(paths) == len(files) and paths, "Invalid snapshot file inventory")
    root = manifest.parent
    observed = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()}
    # The user-supplied tar also bundles the license. The outer pinned hash covers it.
    require(observed - paths <= {"HAIZ-SNAPSHOT.json", "LICENSE"} and paths <= observed,
            "Unexpected or missing snapshot files")
    for f in files:
        path = root / f["path"]
        check(path, f["size"], f["sha256"])
        require(f.get("upstream_lfs_sha256") in (None, f["sha256"]),
                f"Upstream LFS hash mismatch: {path}")
    return manifest, data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", choices=ARTIFACTS)
    parser.add_argument("release", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    tag, size, sha, repo, count = ARTIFACTS[args.model]
    archive, parts = reconstruct(args.release, tag, size, sha, count)
    check(archive, size, sha)
    extract(archive, args.output)
    try:
        manifest, data = snapshot(args.output, repo, tag)
    except Exception:
        shutil.rmtree(args.output)
        raise
    print(json.dumps({"tag": tag, "bytes": size, "archive_sha256": sha, "parts": parts,
                      "model_dir": str(manifest.parent.resolve()), "snapshot": data}, ensure_ascii=False))


if __name__ == "__main__":
    main()
