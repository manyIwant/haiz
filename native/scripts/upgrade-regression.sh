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
# the emulator reports "device" before the package manager is ready; a 120 MB streamed install then drops
# the connection ("error: closed"). Wait for boot + pm, push the file, install from the device side, retry.
wait_ready() {
  adb wait-for-device
  for _ in $(seq 1 120); do [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]] && adb shell pm path android >/dev/null 2>&1 && return 0; sleep 5; done
  log "FAIL: emulator never became ready"; exit 1
}
install_apk() { # $1 apk, $2 extra pm flags
  for n in 1 2 3; do
    wait_ready
    if adb push "$1" /data/local/tmp/haiz.apk >/dev/null && out=$(adb shell pm install $2 /data/local/tmp/haiz.apk 2>&1); then
      echo "$out" | tee -a upgrade-report.txt; adb shell rm -f /data/local/tmp/haiz.apk || true
      echo "$out" | grep -q Success && return 0
    fi
    log "install attempt $n failed: ${out:-adb dropped}"; sleep 15
  done
  return 1
}
wait_ready
sleep 20
log "abi: $(adb shell getprop ro.product.cpu.abilist | tr -d '\r')"
adb uninstall "$PKG" >/dev/null 2>&1 || true
install_apk "$OLD" "" || { log "FAIL: baseline install failed"; exit 1; }
launch() { adb shell am start -W -n "$PKG/.MainActivity" >/dev/null 2>&1 || adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true; sleep "$1"; wait_ready; }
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
install_apk "$NEW" "-r" || { log "FAIL: in-place install rejected"; exit 1; }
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
