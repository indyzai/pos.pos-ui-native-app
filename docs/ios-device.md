# Install the apps on an iPhone over USB

Builds signed Release versions of Store POS and POS Admin from the command line and installs them on a
connected iPhone. Needs a Mac with Xcode, and dependencies installed (`bun install`, `make submodules`).

Release builds run without Metro or the Mac, and always use the **production** API. They contain whatever is in
your working tree, including uncommitted changes in this repository and in `vendor/pos-ui-shared`.

## Commands

| Command                 | What it does                                                      |
| ----------------------- | ----------------------------------------------------------------- |
| `make ios-setup`        | Once: installs Node 24 (nvm) and CocoaPods in your user folder    |
| `make ios-check`        | Shows the tools, signing team and iPhone that will be used        |
| `make ios-device`       | Generates the projects, then builds, signs and installs both apps |
| `make ios-device-pos`   | The same for Store POS only                                       |
| `make ios-device-admin` | The same for POS Admin only                                       |
| `make ios-build`        | Builds and signs both apps without installing                     |
| `make ios-install`      | Installs the last builds again                                    |

| Variable             | Use                                                                                 |
| -------------------- | ----------------------------------------------------------------------------------- |
| `IOS_TEAM_ID`        | Signing team; read from the Apple Development certificate by default                |
| `IOS_DEVICE`         | Device UDID; the one iPhone on USB by default                                       |
| `IOS_SKIP_PREPARE=1` | Skips prebuild and `pod install` when only JavaScript has changed                   |
| `IOS_DERIVED_DATA`   | Build folder; `~/Library/Developer/Xcode/DerivedData/indyzai-pos-native` by default |

Example: `make ios-device-pos IOS_SKIP_PREPARE=1`.

## First-time setup

1. On the iPhone, turn on Settings → Privacy & Security → Developer Mode. Connect it by USB, unlock it and tap
   **Trust**.
2. In Xcode → Settings → Accounts, add your Apple ID. Select the team, then **Manage Certificates…** → **+** →
   **Apple Development**.
3. Run `make ios-setup`, then `make ios-check`.

If the app does not open the first time, trust the developer on the iPhone under Settings → General →
VPN & Device Management.

## App names

The names under the icons are **POS** and **POS Admin**. Change them with
`ios.infoPlist.CFBundleDisplayName` in each `app.json`, then run `make ios-device`. Leave `name` as it is: the
Xcode project and scheme names used by the build script come from it.

## Free Apple account

- Apps stop opening after 7 days. Run `make ios-device` again to renew them.
- An iPhone can hold three apps signed with a free account.

## Keep the data on the phone

Installing over an app signed by the same team normally keeps its local data. Let both apps finish syncing first
anyway. The commands never remove an app. If iOS refuses the install because the existing copy was signed by
another team, deleting that copy also deletes any sales that have not synced.

## Troubleshooting

- **Certificate is not valid for signing:** Apple's intermediate certificate in the keychain may be missing or
  expired. Add the current one, which comes with Xcode:

  ```bash
  security add-certificates -k ~/Library/Keychains/login.keychain-db /Applications/Xcode.app/Contents/SharedFrameworks/DVTFoundation.framework/Versions/A/Resources/AppleWWDRCA-2030.cer
  ```

- **`build.db` database is locked:** two builds ran at once. They share `node_modules/expo-modules-jsi`, so build
  the apps one after the other, as `make ios-device` does.
- **Swift compiler crash in `AsyncFunctionDefinition.swift`:** Xcode 27.3 crashes on a line in
  `expo-modules-core` 58.0.23. The build command applies the fix from 58.0.30 to `node_modules`. Builds started
  from Xcode need it too: run `make ios-build` once after `bun install`, or update Expo.
- **macOS asks for keychain access for `codesign`:** enter the Mac password and choose **Always Allow**.
- **Bundle identifier is not available:** it is registered to another Apple team. Sign with that team.
