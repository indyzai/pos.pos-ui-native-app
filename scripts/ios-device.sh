#!/usr/bin/env bash
# Build signed Release apps and install them on a USB-connected iPhone (docs/ios-device.md).
# Usage: ios-device.sh <setup|check|build|install|all> [pos|admin]   (no app = both, one after the other)
# Never removes an app from the phone: that would delete its unsynced local data.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
DERIVED_ROOT=${IOS_DERIVED_DATA:-$HOME/Library/Developer/Xcode/DerivedData/indyzai-pos-native}
POD_HOME=$HOME/.gem/cocoapods
export LANG=en_US.UTF-8 EXPO_NO_TELEMETRY=1

die() { echo "error: $*" >&2; exit 1; }

app_config() {
  case $1 in
    pos) DIR=pos-mobile SCHEME=IndyzAIPOS BUNDLE=com.indyzai.pos.app PORT=3511 ;;
    admin) DIR=admin-mobile SCHEME=IndyzAIPOSAdmin BUNDLE=com.indyzai.pos.admin.app PORT=3512 ;;
    *) die "unknown app '$1' (use pos or admin)" ;;
  esac
  DERIVED=$DERIVED_ROOT/$1
  APP=$DERIVED/Build/Products/Release-iphoneos/$SCHEME.app
}

use_node() {
  local want dir
  want=$(tr -d 'v[:space:]' < "$ROOT/.nvmrc")
  case $(node -v 2>/dev/null || true) in v"$want".*) return ;; esac
  dir=$(ls -d "${NVM_DIR:-$HOME/.nvm}/versions/node/v$want".* 2>/dev/null | tail -1 || true)
  [ -n "$dir" ] || die "Node $want not found: run make ios-setup"
  export PATH=$dir/bin:$PATH
}

use_pod() {
  if [ -x "$POD_HOME/bin/pod" ]; then
    export GEM_HOME=$POD_HOME GEM_PATH=$POD_HOME PATH=$POD_HOME/bin:$PATH
  fi
  pod --version >/dev/null 2>&1 || die "CocoaPods not found: run make ios-setup"
}

# The team is the OU of the Apple Development certificate (also for free accounts).
find_team() {
  TEAM=${IOS_TEAM_ID:-}
  if [ -z "$TEAM" ]; then
    TEAM=$(security find-certificate -a -c 'Apple Development' -p 2>/dev/null |
      awk '/BEGIN CERT/{c="openssl x509 -noout -subject"} {print | c} /END CERT/{close(c)}' |
      sed -nE 's/.*OU ?= ?([A-Z0-9]{10}).*/\1/p' | sort -u)
  fi
  [ -n "$TEAM" ] || die "no Apple Development certificate: see docs/ios-device.md (Signing)"
  [ "$(echo "$TEAM" | wc -l)" -eq 1 ] || die "several teams found, set IOS_TEAM_ID to one of: $(echo $TEAM)"
  security find-identity -v -p codesigning | grep -q 'Apple Development' ||
    die "the Apple Development certificate is not valid for signing: see docs/ios-device.md (Troubleshooting)"
}

find_device() {
  DEVICE=${IOS_DEVICE:-}
  [ -z "$DEVICE" ] || return 0
  local json
  json=$(mktemp)
  xcrun devicectl list devices --json-output "$json" >/dev/null
  DEVICE=$(node -e '
    const { result } = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    for (const d of result.devices) {
      const c = d.connectionProperties ?? {}, h = d.hardwareProperties ?? {};
      if (h.platform === "iOS" && c.transportType === "wired" && c.pairingState === "paired") console.log(h.udid);
    }' "$json")
  rm -f "$json"
  [ -n "$DEVICE" ] || die "no paired iPhone on USB: plug it in, unlock it and tap Trust"
  [ "$(echo "$DEVICE" | wc -l)" -eq 1 ] || die "several devices found, set IOS_DEVICE to one of: $(echo $DEVICE)"
}

setup() {
  local want
  want=$(tr -d 'v[:space:]' < "$ROOT/.nvmrc")
  if (use_node) 2>/dev/null; then
    echo "Node $want: already installed"
  else
    [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ] || die "nvm not found: install nvm or Node $want first"
    bash -c '. "${NVM_DIR:-$HOME/.nvm}/nvm.sh" && nvm install "$1"' _ "$want"
  fi
  if (use_pod) 2>/dev/null; then
    echo "CocoaPods: already installed"
  else
    # Newest dependency versions that still run on the Ruby 2.6 shipped with macOS.
    export GEM_HOME=$POD_HOME GEM_PATH=$POD_HOME
    gem install --no-document securerandom:0.3.2 zeitwerk:2.6.18 minitest:5.25.4 concurrent-ruby:1.3.4 \
      ffi:1.17.0 i18n:1.14.1 nap:1.1.1
    gem install --no-document activesupport:6.1.7.10 xcodeproj:1.28.1
    gem install --no-document cocoapods:1.16.2
  fi
}

check() {
  use_node
  use_pod
  find_team
  find_device
  echo "Node $(node -v), CocoaPods $(pod --version), $(xcodebuild -version | head -1)"
  echo "Team $TEAM, device $DEVICE"
}

# expo-modules-core 58.0.23 crashes the Swift 6.4.4 compiler (Xcode 27.3) on this pattern. Same change as in
# 58.0.30; does nothing once the dependency is updated. node_modules only, so `bun install` undoes it.
patch_expo_core() {
  local file=$ROOT/node_modules/expo-modules-core/ios/Core/Functions/AsyncFunctionDefinition.swift
  if grep -q 'case .failure(let error as any Error):' "$file"; then
    sed -i '' 's/case \.failure(let error as any Error):/case .failure(let error):/' "$file"
    echo "Patched expo-modules-core for the Swift compiler crash"
  fi
}

build() {
  app_config "$1"
  patch_expo_core
  cd "$ROOT/apps/$DIR"
  if [ -z "${IOS_SKIP_PREPARE:-}" ]; then
    RCT_METRO_PORT=$PORT npx expo prebuild --no-clean --no-install --platform ios
    (cd ios && RCT_METRO_PORT=$PORT pod install)
  fi
  mkdir -p "$DERIVED"
  echo "Building $SCHEME (log: $DERIVED/build.log)"
  if ! (cd ios && xcodebuild -workspace "$SCHEME.xcworkspace" -scheme "$SCHEME" -configuration Release \
    -destination "id=$DEVICE" -derivedDataPath "$DERIVED" -allowProvisioningUpdates \
    -allowProvisioningDeviceRegistration DEVELOPMENT_TEAM="$TEAM" CODE_SIGN_STYLE=Automatic \
    COMPILER_INDEX_STORE_ENABLE=NO build) > "$DERIVED/build.log" 2>&1; then
    grep -E 'error:' "$DERIVED/build.log" | sort -u | tail -20 >&2 || true
    die "$SCHEME build failed, see $DERIVED/build.log"
  fi
}

install_app() {
  app_config "$1"
  [ -d "$APP" ] || die "$SCHEME is not built: run make ios-device-$1"
  codesign --verify --strict "$APP"
  xcrun devicectl device install app --device "$DEVICE" "$APP" ||
    die "$SCHEME was not installed. Do not delete the app from the phone before its data is synced (docs/ios-device.md)"
  xcrun devicectl device info apps --device "$DEVICE" --bundle-id "$BUNDLE"
}

ACTION=${1:-}
APPS=${2:-pos admin}
for a in $APPS; do app_config "$a"; done
case $ACTION in
  setup) setup ;;
  check) check ;;
  build) check; for a in $APPS; do (build "$a"); done ;;
  install) use_node; find_device; for a in $APPS; do install_app "$a"; done ;;
  all) check; for a in $APPS; do (build "$a"); install_app "$a"; done ;;
  *) die "usage: $0 <setup|check|build|install|all> [pos|admin]" ;;
esac
