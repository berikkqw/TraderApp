#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -s)" != "Darwin" ]]; then
  echo 'iOS compilation requires macOS with Xcode 26 or newer.' >&2; exit 1
fi
xcodebuild -version
major=$(xcodebuild -version | head -1 | awk '{print $2}' | cut -d. -f1)
if [[ "$major" -lt 26 ]]; then echo 'Select Xcode 26+ before building.' >&2; exit 1; fi
npx --no-install cap sync ios
xcodebuild -resolvePackageDependencies -project ios/App/App.xcodeproj -scheme App
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath ios/DerivedData CODE_SIGNING_ALLOWED=NO build
echo 'Simulator app: ios/DerivedData/Build/Products/Debug-iphonesimulator/App.app'
echo 'This simulator build is not an installable iPhone IPA.'
