#!/bin/sh
# Tests for install.sh, run as a command against a local file:// "release".
# Usage: sh test/install.test.sh
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
INSTALL="$ROOT/install.sh"
SH="${SYSTO_TEST_SH:-sh}" # shell that runs install.sh, e.g. SYSTO_TEST_SH=dash
WORK="$(mktemp -d "${TMPDIR:-/tmp}/systo-install-test.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT
pass=0
fail=0

ok() { pass=$((pass + 1)); printf 'ok   %s\n' "$1"; }
not_ok() { fail=$((fail + 1)); printf 'FAIL %s\n' "$1"; [ -n "${2:-}" ] && printf '     %s\n' "$2"; }

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

# A fake release: one tiny shell "binary" per target, each printing its target.
REL="$WORK/release"
mkdir -p "$REL"
for t in macos-arm64 linux-x64 linux-arm64; do
  printf '#!/bin/sh\necho "fake systo %s"\n' "$t" > "$REL/systo-$t"
  chmod +x "$REL/systo-$t"
done
(cd "$REL" && for f in systo-*; do printf '%s  %s\n' "$(sha256 "$f")" "$f"; done > SHA256SUMS)
BASE="file://$REL"

# run_install NAME UNAME_S UNAME_M [args...]: runs install.sh with a faked platform.
run_install() {
  name="$1"; s="$2"; m="$3"; shift 3
  SYSTO_INSTALL_BASE_URL="$BASE" SYSTO_UNAME_S="$s" SYSTO_UNAME_M="$m" HOME="$WORK/home-$name" \
    $SH "$INSTALL" "$@" > "$WORK/$name.out" 2>&1
}

# --- platform detection picks the matching asset ---
for case in "Darwin arm64 macos-arm64" "Linux x86_64 linux-x64" "Linux amd64 linux-x64" \
            "Linux aarch64 linux-arm64" "Linux arm64 linux-arm64"; do
  set -- $case
  name="detect-$3-$2"
  if run_install "$name" "$1" "$2" && out="$("$WORK/home-$name/.local/bin/systo")" && [ "$out" = "fake systo $3" ]; then
    ok "$1/$2 installs systo-$3 to ~/.local/bin"
  else
    not_ok "$1/$2 installs systo-$3 to ~/.local/bin" "$(cat "$WORK/$name.out")"
  fi
done

# --- unsupported platforms are refused, nothing installed ---
for case in "Darwin x86_64" "Linux i686" "MINGW64_NT x86_64" "FreeBSD amd64"; do
  set -- $case
  name="unsupported-$1-$2"
  if run_install "$name" "$1" "$2"; then
    not_ok "$1/$2 is refused" "exit 0"
  elif [ -e "$WORK/home-$name/.local/bin/systo" ]; then
    not_ok "$1/$2 is refused" "a binary was installed"
  elif grep -q "unsupported platform" "$WORK/$name.out"; then
    ok "$1/$2 is refused"
  else
    not_ok "$1/$2 is refused" "$(cat "$WORK/$name.out")"
  fi
done

# --- --prefix installs to PREFIX/bin ---
if run_install prefix Linux x86_64 --prefix "$WORK/pfx" && [ -x "$WORK/pfx/bin/systo" ] \
   && [ ! -e "$WORK/home-prefix/.local/bin/systo" ]; then
  ok "--prefix DIR installs to DIR/bin/systo"
else
  not_ok "--prefix DIR installs to DIR/bin/systo" "$(cat "$WORK/prefix.out")"
fi

# --- checksum mismatch: refuse, install nothing, keep an existing systo ---
BAD="$WORK/bad"
cp -R "$REL" "$BAD"
printf '#!/bin/sh\necho tampered\n' > "$BAD/systo-linux-x64"
mkdir -p "$WORK/home-bad/.local/bin"
printf '#!/bin/sh\necho previous\n' > "$WORK/home-bad/.local/bin/systo"
chmod +x "$WORK/home-bad/.local/bin/systo"
if SYSTO_INSTALL_BASE_URL="file://$BAD" SYSTO_UNAME_S=Linux SYSTO_UNAME_M=x86_64 HOME="$WORK/home-bad" \
     $SH "$INSTALL" > "$WORK/bad.out" 2>&1; then
  not_ok "checksum mismatch is refused" "exit 0"
elif [ "$("$WORK/home-bad/.local/bin/systo")" != previous ]; then
  not_ok "checksum mismatch is refused" "existing systo was replaced"
elif grep -q "checksum mismatch" "$WORK/bad.out"; then
  ok "checksum mismatch is refused, existing systo kept"
else
  not_ok "checksum mismatch is refused" "$(cat "$WORK/bad.out")"
fi

# --- asset missing from SHA256SUMS: refuse ---
NOSUM="$WORK/nosum"
cp -R "$REL" "$NOSUM"
grep -v 'systo-linux-arm64$' "$REL/SHA256SUMS" > "$NOSUM/SHA256SUMS"
if SYSTO_INSTALL_BASE_URL="file://$NOSUM" SYSTO_UNAME_S=Linux SYSTO_UNAME_M=aarch64 HOME="$WORK/home-nosum" \
     $SH "$INSTALL" > "$WORK/nosum.out" 2>&1; then
  not_ok "asset without a checksum is refused" "exit 0"
elif [ -e "$WORK/home-nosum/.local/bin/systo" ]; then
  not_ok "asset without a checksum is refused" "a binary was installed"
else
  ok "asset without a checksum is refused"
fi

# --- truncated download (no final main call): defines functions only, installs nothing ---
sed '$d' "$INSTALL" > "$WORK/truncated.sh"
if SYSTO_INSTALL_BASE_URL="$BASE" SYSTO_UNAME_S=Linux SYSTO_UNAME_M=x86_64 HOME="$WORK/home-trunc" \
     $SH "$WORK/truncated.sh" > "$WORK/trunc.out" 2>&1 && [ ! -e "$WORK/home-trunc/.local/bin/systo" ]; then
  ok "a truncated script installs nothing"
else
  not_ok "a truncated script installs nothing" "$(cat "$WORK/trunc.out")"
fi

# --- unknown option: usage error ---
if run_install badopt Linux x86_64 --bogus; then
  not_ok "unknown option is an error" "exit 0"
else
  ok "unknown option is an error"
fi

# --- default install resolves the newest release from the list API, prereleases included ---
FAKEBIN="$WORK/fakebin"
mkdir -p "$FAKEBIN"
cat > "$FAKEBIN/curl" <<'EOF'
#!/bin/sh
out=""; url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift 2 ;;
    file://* | https://*) url="$1"; shift ;;
    *) shift ;;
  esac
done
printf '%s\n' "$url" >> "$CURL_LOG"
case "$url" in
  *"/releases?per_page=1") printf '%s\n' "$FAKE_RELEASES" > "$out" ;;
  https://github.com/BURN43/systo/releases/download/*)
    case "$url" in
      */SHA256SUMS) cp "$FAKE_REL/SHA256SUMS" "$out" ;;
      */systo-*) cp "$FAKE_REL/${url##*/}" "$out" ;;
      *) exit 22 ;;
    esac ;;
  *) exit 22 ;;
esac
EOF
chmod +x "$FAKEBIN/curl"

run_default() { # name releases [args...]
  name="$1"; releases="$2"; shift 2
  : > "$WORK/$name.log"
  env -u SYSTO_INSTALL_BASE_URL PATH="$FAKEBIN:$PATH" CURL_LOG="$WORK/$name.log" FAKE_RELEASES="$releases" FAKE_REL="$REL" \
    SYSTO_UNAME_S=Linux SYSTO_UNAME_M=x86_64 HOME="$WORK/home-$name" \
    $SH "$INSTALL" "$@" > "$WORK/$name.out" 2>&1
}

if run_default latest '[{"tag_name":"v0.1.0-beta.1"}]' \
   && [ "$("$WORK/home-latest/.local/bin/systo")" = "fake systo linux-x64" ] \
   && grep -q 'api.github.com/repos/BURN43/systo/releases?per_page=1' "$WORK/latest.log" \
   && grep -q 'https://github.com/BURN43/systo/releases/download/v0.1.0-beta.1/systo-linux-x64' "$WORK/latest.log"; then
  ok "default version resolves the first listed release, including prereleases"
else
  not_ok "default version resolves the first listed release" "$(cat "$WORK/latest.out"; cat "$WORK/latest.log")"
fi

if run_default prerelease '' --version v0.1.0-beta.1 \
   && [ "$("$WORK/home-prerelease/.local/bin/systo")" = "fake systo linux-x64" ] \
   && grep -q 'https://github.com/BURN43/systo/releases/download/v0.1.0-beta.1/systo-linux-x64' "$WORK/prerelease.log" \
   && ! grep -q 'releases?per_page=1' "$WORK/prerelease.log"; then
  ok "--version v0.1.0-beta.1 installs that prerelease tag"
else
  not_ok "--version v0.1.0-beta.1 installs that prerelease tag" "$(cat "$WORK/prerelease.out"; cat "$WORK/prerelease.log")"
fi

if run_default norel ''; then
  not_ok "an empty releases list is refused" "exit 0"
elif [ -e "$WORK/home-norel/.local/bin/systo" ] || ! grep -q 'no release tag found' "$WORK/norel.out"; then
  not_ok "an empty releases list is refused" "$(cat "$WORK/norel.out")"
else
  ok "an empty releases list is refused"
fi

printf '\n%d passed, %d failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
