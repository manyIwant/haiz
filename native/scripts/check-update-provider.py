import sys
import re
import xml.etree.ElementTree as ET

ns = "{http://schemas.android.com/apk/res/android}"
root = ET.parse(sys.argv[1]).getroot()
authority = "space.haiz.app.preview.updates"
providers = [p for p in root.findall("./application/provider") if p.get(ns+"authorities") == authority]
assert len(providers) == 1, "Expected exactly one updater provider"
p = providers[0]
assert p.get(ns+"name", "").endswith(".HaizUpdateFileProvider"), "Unexpected updater provider"
assert p.get(ns+"exported") == "false", "Update provider must not be exported"
assert p.get(ns+"grantUriPermissions") == "true", "Update provider must grant temporary URI access"
metadata = [m for m in p.findall("meta-data") if m.get(ns+"name") == "android.support.FILE_PROVIDER_PATHS"]
assert len(metadata) == 1, "Missing updater provider path metadata"
resource = metadata[0].get(ns+"resource", "")
if resource != "@xml/update_paths":
    # APK analyzers may print a numeric reference instead of the resource name.
    match = re.fullmatch(r"@(?:ref/)?(0x[0-9a-fA-F]+)", resource)
    assert match, "Unexpected updater paths reference: " + resource
    table = open(sys.argv[2], encoding="utf-8").read()
    assert re.search(r"\bresource\s+" + re.escape(match.group(1)) + r"\s+(?:[^\s:]+:)?xml/update_paths\b", table, re.I), "Incorrect updater paths resource"
print("Packaged updater FileProvider configuration verified")
