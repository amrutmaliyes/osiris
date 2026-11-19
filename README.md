# PowerBrave desktop application

PowerBrave Desktop is a Tauri 2 application with a React and TypeScript interface and a Rust backend. The mobile parity inventory is in [MOBILE_FEATURE_PARITY.md](./MOBILE_FEATURE_PARITY.md).

## Development

Install dependencies, then run the Vite frontend or the Tauri desktop shell:

```sh
npm install
npm run dev
npm run tauri dev
```

Create a production bundle with `npm run tauri build`.

## API v2 configuration

Desktop device onboarding and activation checks use `osiris-backend-apis` API v2. The base URL defaults to `http://iactiveapi.lattech.in/api/v2`; configure `OSIRIS_API_BASE_URL` when compiling Rust to use another API host. Device onboarding and check-renew also require `OSIRIS_APP_SECRET` at compile time. Provide the secret through the release environment; do not commit it to this repository.

Learner login remains local, matching the mobile app's device-user flow. The API v2 `/auth/signin` route is for admin and partner dashboard accounts.
