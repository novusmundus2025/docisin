# Install DocIsIn 0.5.1

Use fictional records only. This preview stores the desktop clinic database in plaintext. The desktop builds are unsigned. Windows installation has not been tested on a Windows machine.

Choose the file for your device below. Once you have the file, you can install and run DocIsIn offline. Node.js, npm and a separate SQLite installation are unnecessary.

## Windows x64

1. If you have an existing clinic, use **Staff → Backup**, keep the passphrase separately and quit DocIsIn.
2. Open [DocIsIn Setup 0.5.1.exe](DocIsIn%20Setup%200.5.1.exe). Verify the source and checksum before proceeding if Windows warns about an unknown publisher.
3. Choose the installation folder, click **Install** and open **DocIsIn** from Start.

## Mac with Apple silicon

1. Back up an existing desktop clinic under **Staff → Backup** and quit DocIsIn.
2. Open [DocIsIn-0.5.1-arm64.dmg](DocIsIn-0.5.1-arm64.dmg). Drag **DocIsIn** to Applications. For an update, use the same Applications folder as your previous installation.
3. Eject the disk image and open DocIsIn from Applications. If macOS blocks this unsigned preview, verify the source and checksum before using **System Settings → Privacy & Security → Open Anyway** if available.

## Android 10 or later

1. Copy [DocIsIn-Tablet-0.5.1-preview.apk](DocIsIn-Tablet-0.5.1-preview.apk) to your device. Use a recent Android System WebView.
2. Open the APK in Files. If prompted, allow this file manager to install unknown apps for this installation. Tap **Install** or **Update** and turn off the permission afterward.
3. Open **DocIsIn Tablet**. For updates, keep the existing app installed. Uninstalling or clearing storage loses the Android clinic. Android has no backup export, restore or desktop sync in this version.

## First launch

On a new installation, enter your clinic details and create the Super Admin account. Save your username. Select **I also practice as a doctor** if appropriate. Sign in and open **Staff** to create accounts or **Branding** to customize documents. Standalone devices each have their own clinic. For an existing clinic, sign in with your current account.

## Expiry alerts and batch selection

Enable **Track clinic stock** under **Services**. In **Inventory → Receive stock**, enter the batch and expiry date. Use an identical item name and unit for interchangeable lots. Include strength and formulation in the name to keep different products separate.

The **Schedule** alert counts expired lots and those expiring within 90 days. **Inventory** filters show available lots by days remaining, including lots with no date. The expiry date itself counts as the last usable day. After that, only **Discard** is available.

For **Sale**, **Free issue** or **Clinic use**, enter the total quantity and check the selected lots before confirming. First-expiry, first-out (FEFO) uses the earliest date first, breaking ties by receipt order. Undated lots come last and require manual verification. Sales skip unpriced lots and combine batch prices into one charge. Discard always applies to the chosen lot. If the selection changes on another device, reopen the item and review it again. Upgrade the host and all clients together.

## Live sharing on a private clinic network

1. Choose a Windows or Mac host with the clinic records. Sign in as Super Admin, open **Live sharing**, select the private network address and click **Start sharing**. Keep DocIsIn open and the host awake. Allow TCP 47831 only on the private clinic network. Avoid guest Wi-Fi and never forward this port to the internet.
2. On another device running this version, choose **Join a clinic** at setup or sign-in. Enter the host address, one-time code and a device name. Use an individual staff account created on the host. Codes expire after five minutes. Choose **New pairing code** for each additional device.
3. Changes are saved on the host. Active screens check for changes every two seconds. Refresh reports, print previews and audit pages manually. Separate local clinics stay separate. After connection loss, reconnect, sign in and check the last change before retrying. There is no offline queue.
4. Use **Revoke** for one device or **Stop sharing** for everyone. Signing out of the host keeps sharing active. Quitting the host ends sharing. Pair again after restarting or leaving a shared clinic. Android can join only and may need to pair again when returning from the background.

The preview supports up to 12 paired devices using encrypted TLS connections. No internet connection or cloud account is required. Keep the pairing code private and back up the database on the host.

## File verification

Compare the installer with [SHA256SUMS](SHA256SUMS). In Windows PowerShell run `Get-FileHash ".\\DocIsIn Setup 0.5.1.exe" -Algorithm SHA256`. On macOS run `shasum -a 256 DocIsIn-0.5.1-arm64.dmg` from the folder containing the file.

If using a Git checkout, run `git lfs pull` from the repository with Git LFS installed before copying the desktop installers. A tiny text file is a Git LFS pointer.
