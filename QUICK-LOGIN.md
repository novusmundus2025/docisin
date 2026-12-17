# Quick login

Update the host and clients together. After the first password sign-in on each device, enter a personal four-digit PIN twice and choose **Save PIN**. If a temporary password must be changed, finish that first. Choose **Not now** to use your password and be asked again next time. To change a forgotten PIN, choose **Set or reset PIN with password** at sign-in.

Choose **Quick login · PIN** and select the account. Select a different account for a shift change. Use **Sign in with password** if the device was replaced, browser storage was cleared or the PIN was forgotten. Use **Remove all my PINs with password** to revoke the account’s PINs on that host. The account name may remain in the list on other devices until local storage is cleared.

Five consecutive incorrect PIN or password attempts lock that account on its host for 90 minutes. A successful sign-in clears the count. Restarting the app does not end a lockout. Disconnected standalone databases have independent accounts. Keep the system clock accurate.

The app stores remembered account names and a non-exportable Web Crypto key in the local app or browser profile. The PIN stays on the device. A derived credential is checked against a salted hash on the host. This requires a supported secure browser context with persistent IndexedDB and Web Crypto. It is not a hardware-bound OS PIN. Protect local devices, browser profiles, backups and host data. Use test accounts for these previews.
