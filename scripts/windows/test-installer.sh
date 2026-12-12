#!/usr/bin/env bash
# Linux integration test for the offline x64 installer. Never reuse a user's Wine profile.
set -euo pipefail
cd "$(dirname "$0")/../.."
version=$(node -p 'require("./package.json").version')
setup="TeachMeAgent-$version-windows-x64-setup.exe"
(cd release && sha256sum -c "$setup.sha256")
test -d dist/windows/payload
export PATH="$PATH:/usr/lib/wine"
wine=$(command -v wine64 || command -v wine)
command -v wineserver >/dev/null
export WINEARCH=win64 WINEDEBUG=-all WINEDLLOVERRIDES='mscoree,mshtml='
WINEPREFIX=$(mktemp -d)
export WINEPREFIX
cleanup() {
  wineserver -k || true
  wineserver -w || true
  rm -rf -- "$WINEPREFIX"
}
trap cleanup EXIT

run() { timeout 90 "$wine" "$@"; }
run cmd /d /c ver
profile=$(run winepath -u "$(run cmd /d /c 'echo %APPDATA%' | tr -d '\r')" | tr -d '\r')
profile=$(realpath -m "$profile/teach-me-agent-v2")
[[ "$profile" == "$WINEPREFIX"/drive_c/* ]]
mkdir -p "$profile"
touch "$profile/keep.txt"
localapp=$(run cmd /d /c 'echo %LOCALAPPDATA%' | tr -d '\r')
win="$localapp\\Programs\\TeachMeAgent"
dir=$(run winepath -u "$win" | tr -d '\r')
dir=$(realpath -m "$dir")
[[ "$dir" == "$WINEPREFIX"/drive_c/* ]]
key='HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\TeachMeAgent'
shortcut_count() { find "$WINEPREFIX/drive_c/users" -name 'Teach me, Agent.lnk' | wc -l; }
echo "Installing $setup"
run "$PWD/release/$setup" /S
test -f "$dir/Uninstall.exe"
diff -qr --exclude=Uninstall.exe dist/windows/payload "$dir"
test "$(shortcut_count)" -eq 2
run reg query "$key" /v DisplayVersion | grep -F "$version"
cli() {
  # Wine does not expose Unix pipes as Windows console handles.
  run cmd /d /c "$win\\tma.cmd" "$@" >"$WINEPREFIX/result.txt" || return 1
  tr -d '\r' <"$WINEPREFIX/result.txt"
}
test "$(cli --version)" = "$version"
cli doctor | grep -F '"built": true'
cli skill install --skills-dir 'C:\trial-skills'
cli skill status --skills-dir 'C:\trial-skills' | grep -F '"status": "installed"'
skill="$WINEPREFIX/drive_c/trial-skills/teach-me/SKILL.md"
cmp dist/windows/payload/resources/app/skills/teach-me/SKILL.md "$skill"

echo "Reinstalling and removing the App"
touch "$dir/keep.txt"
run "$PWD/release/$setup" /S
test "$(cli --version)" = "$version"
run "$dir/Uninstall.exe" /S
# NSIS launches the actual uninstaller from its temporary directory.
for _ in {1..150}; do
  if ! test -f "$dir/Uninstall.exe" && ! run reg query "$key" >/dev/null 2>&1; then break; fi
  sleep 0.2
done
test "$(find "$dir" -mindepth 1 -printf '%P\n')" = keep.txt
test "$(shortcut_count)" -eq 0
test -f "$profile/keep.txt"
if run reg query "$key" >/dev/null 2>&1; then exit 1; fi
cmp dist/windows/payload/resources/app/skills/teach-me/SKILL.md "$skill"
echo "Passed payload comparison, shortcuts, registry, CLI, skill, reinstall and uninstall"
