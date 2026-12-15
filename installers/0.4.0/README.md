# Install DocIsIn 0.4.0

Use fictional records only. This preview stores the desktop clinic database in plaintext. The desktop builds are unsigned. Windows installation has not been tested on a Windows machine.

Choose the file for your device below. Once you have the file, you can install and run DocIsIn offline. Node.js, npm and a separate SQLite installation are unnecessary.

## Windows x64

1. If you have an existing clinic, use **Staff → Backup**, keep the passphrase separately and quit DocIsIn.
2. Open [DocIsIn Setup 0.4.0.exe](DocIsIn%20Setup%200.4.0.exe). Verify the source and checksum before proceeding if Windows warns about an unknown publisher.
3. Choose the installation folder, click **Install** and open **DocIsIn** from Start.

## Mac with Apple silicon

1. Back up an existing desktop clinic under **Staff → Backup** and quit DocIsIn.
2. Open [DocIsIn-0.4.0-arm64.dmg](DocIsIn-0.4.0-arm64.dmg). Drag **DocIsIn** to Applications. For an update, use the same Applications folder as your previous installation.
3. Eject the disk image and open DocIsIn from Applications. If macOS blocks this unsigned preview, verify the source and checksum before using **System Settings → Privacy & Security → Open Anyway** if available.

## Android 10 or later

1. Copy [DocIsIn-Tablet-0.4.0-preview.apk](DocIsIn-Tablet-0.4.0-preview.apk) to your device. Use a recent Android System WebView.
2. Open the APK in Files. If prompted, allow this file manager to install unknown apps for this installation. Tap **Install** or **Update** and turn off the permission afterward.
3. Open **DocIsIn Tablet**. For updates, keep the existing app installed. Uninstalling or clearing storage loses the Android clinic. Android has no backup export, restore or desktop sync in this version.

## First launch

On a new installation, enter your clinic details and create the Super Admin account. Save your username. Select **I also practice as a doctor** if appropriate. Sign in and open **Staff** to create accounts or **Branding** to customize documents. Each device has a separate local clinic. For an existing clinic, sign in with your current account.

## File verification

Compare the installer with [SHA256SUMS](SHA256SUMS). In Windows PowerShell run `Get-FileHash ".\\DocIsIn Setup 0.4.0.exe" -Algorithm SHA256`. On macOS run `shasum -a 256 DocIsIn-0.4.0-arm64.dmg` from the folder containing the file.

If using a Git checkout, run `git lfs pull` from the repository with Git LFS installed before copying the desktop installers. Both desktop files should be about 117 MiB. A tiny text file is a Git LFS pointer.
