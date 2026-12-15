# DocIsIn

Standalone desktop preview for outpatient clinics in the Philippines. Built with Electron, React, TypeScript and Node's built-in SQLite module.

**Use fictional data only.** This preview stores unencrypted SQLite data per operating system user. It lacks account recovery, backup and restore, comprehensive access controls and a production audit trail. It has no clinical documentation or prescribing features. See [the roadmap](PLAN.md).

## Try it

1. Open the application and create the first Super Admin. Tick the doctor checkbox to handle the sample queue yourself.
2. Sign in with that username and password. Staff accounts created under Staff must replace their temporary password on first login.
3. Book a visit with a doctor and check it in, or add a walk-in to today's queue. The assigned doctor can start and finish the visit. A booking blocks the exact start time only.
4. Sign out and reopen the app under the same OS account to find the same clinic.

Each computer and OS account has its own local data in Electron's userData folder. Separate installations do not share or synchronize data. Do not put the database on a shared drive.

## Development

Use Node.js 24 and npm with network access for development dependencies. The end user does not need Node or npm.

- Run `npm ci` then `npm start` to launch.
- Run `npm test` for database and permission tests.
- Run `npm run test:desktop` for the Electron smoke test. It creates a temporary profile and writes screenshots under build.
- Run `npm run dist:mac` on macOS for a native-architecture DMG or `npm run dist:win` for an x64 Windows NSIS installer. Artifacts go under release. Development packages are intended for local evaluation. Signing, notarization and clean-machine offline acceptance tests remain release tasks.
