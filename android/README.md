# DocIsIn Tablet preview

Install the signed APK directly on a personal test tablet running Android 10 or later with a recent Android System WebView. Tested on a virtual Android 15 tablet with WebView 124. No Play Store or internet connection is needed. Android network permission enables local Wi-Fi connections to a desktop host.

Use fictional information only. Start a new clinic and check the doctor option during setup to try the queue and consultation workflow with one account. If you skip the checkbox, create a Doctor under Staff and use that account for consultations.

Choose **Join a clinic** at setup or sign-in to work directly on a desktop host. Switching away may require a new pairing code. Standalone mode has its own clinic. It cannot open desktop databases, synchronize records, export or restore backups, or attach patient files in this preview. Clearing storage or uninstalling erases access to all local data. There is no recovery key. Switching away locks the session, with a one-minute exception for choosing a local logo or stamp. The Android print service receives an isolated copy of the selected document. Opening Android print can lock the clinic. Sign in again to return. Save drafts before leaving.

## Implementation and testing

The Android activity loads bundled assets in a restricted WebView. The shared TypeScript clinic logic uses sql.js in memory. Committed changes save a complete encrypted SQLite snapshot in the app's private no-backup directory with AES-GCM and an Android Keystore key. This approach targets small test datasets. Passwords use PBKDF2-HMAC-SHA256 with independent salts. Joined sessions use the host accounts and database.

Build with npm ci and npm run dist:android from the project root. The shell build needs Java, Android SDK build-tools 36.0.0, Android platform 36, OpenSSL and zip. Set ANDROID_HOME to your SDK path. The first build generates local preview signing material in .android-local. Keep it private, outside version control and backed up for in-place updates. Losing the signing key prevents updates to existing installations.

Run node tests/tablet.cjs after building for the touch workflow in Chrome with a simulated storage bridge. Test actual Keystore persistence separately by installing the APK on an Android emulator, creating a fictional clinic offline, stopping and reopening the process, and signing in. Reinstall over the previous build and check that the clinic remains available.
