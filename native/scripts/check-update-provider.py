import sys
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
assert len(metadata) == 1 and metadata[0].get(ns+"resource") == "@xml/update_paths", "Missing updater provider path metadata"
print("Packaged updater FileProvider configuration verified")
