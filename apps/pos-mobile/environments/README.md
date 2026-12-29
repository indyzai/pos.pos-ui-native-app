POS mobile API profiles

From the workspace root, run `bun run pos:local` or `bun run pos:production`. These copy the selected public API settings into `apps/pos-mobile/.env` and restart Expo with a cleared cache. To select without starting Expo, run `bun run env:local` or `bun run env:production` inside `apps/pos-mobile`.

Development builds use the local stack by default, through the indyzai.infra gateway (`https://api.indyzai.local/pos/graphql` and `/auth/api/v1`); run `env:production` to point a development build at production. Installed release builds always use production.

The device must resolve `api.indyzai.local` and trust the gateway's local CA (`indyzai.infra/gateway/certs/ca.crt`). The Mac browser and iOS simulator use the Mac's hosts entry; for the simulator, trust the CA once with `xcrun simctl keychain booted add-root-cert <path to ca.crt>`. An Android emulator or a physical phone has no hosts entry, so it needs one (or DNS) and the CA installed as described in indyzai.infra `docs/gateway.md`.

The selected file controls the API environment in development and web builds; previously saved device preferences cannot override it. Other keys in the working `.env` are preserved by the profile script. Avoid additional Expo `.env.local` overrides as they take precedence over `.env`. These profiles contain only public URLs; keep secrets out of EXPO_PUBLIC variables.

Reports → Business dashboard shows the configured multi-widget layout. Default layouts are read-only; **Copy and edit** creates your organization's editable copy.
