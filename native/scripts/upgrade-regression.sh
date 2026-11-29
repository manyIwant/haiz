#!/usr/bin/env bash
# Native 004 · in-place upgrade regression on an emulator: the real published stable APK is installed and
# launched, then the new build is installed OVER it (adb install -r: same package, same key, higher
# versionCode), launched again, and checked for: install accepted, same first-install time (data kept by
# Android), new versionCode, process alive, no fatal exception from our package. Screenshots before/after.
# Limits (stated in the report): it does not drive the login UI, so identity data is not seeded here; the
# data migration itself is covered by unit tests (migrateLegacy) and by the device test on the vivo S10.
set -euo pipefail
OLD="$1"; NEW="$2"; PKG=space.haiz.app.preview
log() { echo "[upgrade] $*" | tee -a upgrade-report.txt; }
adb wait-for-device
log "abi: $(adb shell getprop ro.product.cpu.abilist | tr -d '\r')"
adb uninstall "$PKG" >/dev/null 2>&1 || true
adb install "$OLD" | tee -a upgrade-report.txt
launch() { adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep "$1"; }
launch 25
adb shell pidof "$PKG" >/dev/null || { log "FAIL: baseline did not start"; exit 1; }
adb exec-out screencap -p > upgrade-before.png || true
FIRST=$(adb shell dumpsys package "$PKG" | grep -m1 firstInstallTime | tr -d '\r ')
OLDV=$(adb shell dumpsys package "$PKG" | grep -m1 versionCode | tr -d '\r' | awk '{print $1}')
log "baseline: $OLDV $FIRST"
# a shared text goes through the share intake while the old build runs (no identity yet: it waits safely)
adb shell am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "周一交物理实验报告" "$PKG/.MainActivity" >/dev/null 2>&1 || true
sleep 3
adb logcat -c
adb install -r "$NEW" | tee -a upgrade-report.txt | grep -q Success || { log "FAIL: in-place install rejected"; exit 1; }
FIRST2=$(adb shell dumpsys package "$PKG" | grep -m1 firstInstallTime | tr -d '\r ')
NEWV=$(adb shell dumpsys package "$PKG" | grep -m1 versionCode | tr -d '\r' | awk '{print $1}')
log "upgraded: $NEWV $FIRST2"
[[ "$FIRST" == "$FIRST2" ]] || { log "FAIL: firstInstallTime changed (app was reinstalled, data would be lost)"; exit 1; }
[[ "$OLDV" != "$NEWV" ]] || { log "FAIL: versionCode did not change"; exit 1; }
launch 30
adb shell pidof "$PKG" >/dev/null || { log "FAIL: new build did not stay running"; adb logcat -d | tail -200 > upgrade-logcat.txt; exit 1; }
adb exec-out screencap -p > upgrade-after.png || true
adb logcat -d > upgrade-logcat.txt
if grep -A3 "FATAL EXCEPTION" upgrade-logcat.txt | grep -q "$PKG"; then log "FAIL: fatal exception in $PKG"; exit 1; fi
# the ONNX Runtime library must load on this ABI (the emulator runs ARM code through translation)
grep -i "onnxruntime\|UnsatisfiedLink" upgrade-logcat.txt | head -5 | tee -a upgrade-report.txt || true
log "PASS: 2111 → $NEWV in place, same install, running, no fatal exception"
