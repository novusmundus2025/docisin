# DocIsIn 0.11.1

**Update the host and every connected device together before prescribing.** Older clients may only show the first item. Back up the clinic before upgrading. Use 0.11.0 or later to open the upgraded database or restore new backups.

## Receive by package and dispense by piece

In **Inventory → Receive stock**, select **Receive as** and choose Box, Pack, Blister, Bottle or Individual units. Enter the dispensing unit, such as tablet. Use the same name, strength, formulation and dispensing unit across interchangeable batches. Set the number of packages and pieces per package. If a box contains blisters, optionally enter the pieces per blister. Use the cost per package and the sale price per individual unit. Review the conversion before saving.

For older stock recorded in boxes, a Super Admin can use **Unpack** beside an unexpired lot. Resolve pending prescriptions for the old unit first. Confirm the remaining packages and conversion. This converts the entire remainder once, preserves the batch and expiry, and keeps earlier transactions in their original units.

**Quantity in** in Inventory and **Supply unit** in Billing let you enter individual units or package equivalents. Check the proposed quantities and batches. The system counts pieces, so a package equivalent may include units from different lots. It does not track which physical boxes are sealed.

The latest nonblank low-stock level applies across lots with the same name and dispensing unit. Set 0 for out-of-stock alerts only. Expired lots do not count toward availability. Medicine gross profit is the billed value of sales less the cost of units sold during the selected dates. Free issues, clinic use and discards contribute to stock out at cost. Unpacking does not count as a new purchase or consumption.

## Guided fields

Choose **Other** when a listed option does not fit. Enter the custom text that should appear in the record. The same pattern applies to prescription directions, follow-up reasons, test requests, certificate purposes, contact outcomes, specialty, payment methods, expenses, packaging and dispensing units. Payment references are optional. Staff, patient and batch selectors use saved records. Clinical observations, names, identifiers and addresses remain free text with prompts.

## Prescription items

Select the dispensing unit for external medicines. Clinic stock keeps its inventory unit. Enter the strength per unit and the dose for each use. Choose a route, frequency, duration and instructions for each medicine. Select **Other** to type a custom value. The prescription prints the chosen wording or the custom text. The form provides no patient-specific dosing recommendations.

Open **Patients → Open chart → Prescription** and choose **Add medicine** for each additional item. Select clinic stock or an external pharmacy separately for every item. A single prescription number covers the list. The optional service fee applies once. In Billing, review each clinic item separately and confirm the actual quantity released. Partial supplies show how many remain to buy externally.

After password sign-in on a new device, choose a four-digit PIN and confirm it. Choose **Not now** to be asked again next time. Temporary passwords must be changed first.

[Install DocIsIn on Windows, Mac or Android](installers/0.11.1/README.md)

Offline Windows x64 and Apple Silicon macOS clinic preview for the Philippines.

**Use fictional data only.** This build stores the live SQLite file and attachments in plaintext. It is unsigned and has not been validated for clinical use, legal prescriptions or official receipts. A backup file is encrypted separately. Keep the passphrase outside the clinic device. The Windows installer has been built on a Mac and still needs a Windows installation test.

## Device code and Android pairing

On the host computer, sign in as Super Admin. Open **Schedule → Device code** or **Live sharing**. Choose the connection and click **Start sharing**. The one-time device code appears for five minutes. Use **Copy device code** and share privately with one staff device. If it expires or has been used, choose **New device code**. For Android you can instead choose **Pair Android**, scan the QR from **Join a clinic**, then verify the six digits before approval. Pairing is separate from personal PIN sign-in and GitHub authentication.

## Prescriptions and dispensing

1. Super Admins can open **Inventory → Enable inventory** directly. Check **Allow medicine sales** if appropriate. Use **Receive stock** for each batch, including the strength and formulation in the product name. **Services** also manages these settings. Only a Doctor can write a prescription. A Super Admin who does not have that role must use a doctor account for prescribing.
2. Open **Patients → Open chart → Prescription**. For each medicine choose an inventory product, or enter a medicine for an external pharmacy. Provide the prescribed quantity, unit, strength and directions. Choose a clinic sale, free issue, external pharmacy or pending decision. A prescription alone does not release stock. The optional professional fee is separate.
3. For a pending request, a Cashier, Doctor or Super Admin can open **Billing → View medicines → Review medicine**. Confirm the supply method with the patient. Check the proposed batches, quantity and external remainder. Reduce the clinic quantity for a partial supply. Sales require the payment method and reference. After collecting payment, confirm the release. The app records the medicine charge, payment and stock movement together. Do not enter a second payment or manual stock sale for that request. Free issues deduct stock only. External orders do neither. The remaining quantity of a partial release is for external purchase. Keep the request pending if the patient has not decided.
4. Print **Receipt** in Billing. A doctor or nurse can print the updated prescription under **Medications**. A finalized supply decision creates a separate print version from a pending prescription. Previous prescriptions without a prescribed quantity remain historical records. Do not dispense from a pending print without checking the current record.

Update all devices together. New desktop backups require version 0.11.0 or later. Older backups remain readable.

## Expiry alerts and batch selection

Enable **Track clinic stock** under **Services**. In **Inventory → Receive stock**, enter the batch and expiry date. Use an identical item name and unit for interchangeable lots. Include strength and formulation in the name to keep different products separate.

The **Schedule** alert counts expired lots and those expiring within 90 days. **Inventory** filters show available lots by days remaining, including lots with no date. The expiry date itself counts as the last usable day. After that, only **Discard** is available.

For **Sale**, **Free issue** or **Clinic use**, enter the total quantity and check the selected lots before confirming. First-expiry, first-out (FEFO) uses the earliest date first, breaking ties by receipt order. Undated lots come last and require manual verification. Sales skip unpriced lots and combine batch prices into one charge. Discard always applies to the chosen lot. If the selection changes on another device, reopen the item and review it again. Upgrade the host and all clients together.

## Automatic connection backup

Update both ends to 0.11.1. Pair the two devices in operating system settings. Bluetooth backup requires compatible Classic Bluetooth serial ports. Only one client can use the backup port at a time.

1. On the host, sign in as Super Admin. Under **Live sharing → Automatic**, select the private network address. Choose **Find Bluetooth ports**, select the incoming port in **Bluetooth backup**, then **Start sharing**.
2. On the staff device, select **Join a clinic → Automatic → Find paired devices**. Choose the same computer or its outgoing port under **Bluetooth backup** before scanning the Android QR or entering the network address and pairing code. Sign in using that clinic’s account. For an existing pairing without backup, pair again. No internet is needed.
3. Green indicates Wi-Fi or LAN. A connection failure triggers a Bluetooth attempt with the same host certificate and staff session. Blue indicates Bluetooth. Active clients check the primary route again about every 15 seconds. This can take longer during a connection timeout. A retry of a supported transaction uses the same operation ID so the host can detect an already received change. Never manually repeat an unconfirmed payment without checking the ledger.
4. If both routes fail, orange **Local emergency mode** lets signed-in staff save encrypted notes on the device for five minutes. Save before the lock time. Typing pauses automatic reconnection until the note is saved or cleared. A lost transaction reply may add an unconfirmed summary. Summaries omit large fields and attachments. Unsaved form contents are not backed up. There is no offline payment, dispensing, receipt issuance or database merge.
5. After reconnection, sign in with the same account and roles on the same device. Expand **local notes to review**, check the live records and manually enter only missing changes. Remove each note after review. Notes never post automatically. Both this device and the original clinic database hold information needed to unlock them. Review notes before changing roles, restoring a backup, uninstalling or clearing app storage. The local note keys are excluded from desktop backup exports.

This preview has been tested with simulated serial links. Test the actual Bluetooth hardware with fictional data before relying on the connection.

## Choosing and switching clinics

Use **Join a clinic** at setup or sign-in. Any signed-in staff member can use **Switch clinic** beside the clinic name. Save work first. Confirm to sign out, choose a paired clinic or pair with another host, then sign in using that clinic’s own staff account. **Back** returns to local sign-in or setup. Switching leaves any existing host service running. Patient records never merge.

- **Automatic** prefers a private network and lists nearby announcements. A desktop with no private IP and an available serial port offers Bluetooth. The Super Admin can enable announcements before starting sharing. This makes the clinic name and address visible to the local network over UDP 47832. Select a name to fill the address. Verify the pairing code privately on the host. If discovery is unavailable, use manual entry or Android QR.
- **Wi-Fi / LAN** works on the same private Wi-Fi, Ethernet, local hotspot or Bluetooth network adapter where devices can reach one another. Internet access is unnecessary.
- **Bluetooth** is an experimental direct serial connection. Pair in operating system settings first. On Windows or Mac select **Live sharing → Bluetooth**, choose an incoming Bluetooth serial port and start sharing. On Android select **Join a clinic → Bluetooth**, allow Nearby devices, select the paired computer, then scan the host’s Android QR or use the manual code. Desktop clients need a corresponding outgoing Bluetooth port. Use a compatible Classic Bluetooth Serial Port Profile (SPP) connection. A port serves one connected client at a time. Bluetooth Low Energy alone is insufficient. Physical compatibility needs testing.

Desktop clients can select **Remember this device** to keep the pairing in encrypted local storage across client restarts. Android QR pairings are remembered automatically. Other pairings last for the current app session. **Forget** removes a local shortcut. The host can **Revoke** device access. Host shutdown or stopping sharing requires a fresh pairing. After a complete outage, reconnect and sign in again. The app never switches clinics automatically.

## Live sharing on a private clinic network

1. Choose a Windows or Mac host with the clinic records. Sign in as Super Admin, open **Live sharing**, select the private network address and click **Start sharing**. Keep DocIsIn open and the host awake. Allow TCP 47831 only on the private clinic network. Avoid guest Wi-Fi and never forward this port to the internet.
2. For Android, select **Pair Android**. On DocIsIn Tablet, choose **Join a clinic → Scan QR** and allow camera access. Scan within two minutes. Compare the six digits on both screens. Click **Approve device** only for the matching tablet. Reject unknown requests. Sign in with an individual account created on the host. The tablet handles certificate verification internally.
3. For another desktop, choose **New device code** on the host. On the other computer, choose **Join a clinic** at setup or sign-in. Enter the address, one-time code and device name. Each code lasts five minutes. Creating a new invitation cancels the previous invitation or pending request.
4. Changes are saved on the host. Active screens check for changes every two seconds. Refresh reports, print previews and audit pages manually. Separate local clinics stay separate. After connection loss, reconnect, sign in and check the last change before retrying. There is no offline queue.
5. Use **Revoke** for one device or **Stop sharing** for everyone. Signing out of the host keeps existing paired sessions available. After reopening a QR-paired tablet use **Join a clinic → Paired clinics** and sign in again. Quitting the host, stopping sharing, or revoking a device ends that pairing. Scan a new QR after restarting sharing.

The preview supports up to 12 paired devices using encrypted TLS connections. No internet connection or cloud account is required. Keep the pairing code private and back up the database on the host.

## Walkthrough

1. Launch the app, create a Super Admin and select “I also practice as a doctor” for a single-user demonstration. Sign in. Staff lets the Super Admin add staff, reset passwords, and suspend or reactivate accounts.
2. Open Patients → New patient. Enter the first name, family name and birth date, add contact and coverage details and save. Search for the patient by name, ID, date of birth or mobile. Earlier name-only visits get separate provisional profiles because a name alone cannot identify a person. Complete each record using Edit patient.
3. From a patient chart, add a history and vitals. Choose Walk-in to join today's queue or Appointment to select a slot. A booking reserves only its exact start time. Use Check in for a booked visit.
4. As the assigned doctor, click Start and then Consult. Wait for the draft saved message or use Save draft. Provide the assessment and plan. Add a return date and reason if needed. Sign and finish visit to record the note and create a follow-up. Finish alone changes the status without adding a clinical note.
5. In the chart, add a prescription, document, certificate, referral or lab request. Use Document for a PDF, PNG or JPEG attachment up to 5 MB. Lab results are separate chart entries. Use Review on the request to record its outcome. Use Correct on your own signed entry to append a correction.
6. Open Follow-ups. Book a return visit or review outstanding requests. A missed or cancelled follow-up booking returns its request to Open. The requesting doctor records an outcome to close the request.
7. In Billing, open an account, add a charge and record a partial or full payment. Use Statement for printing. In Reports, choose both dates and click Generate report. Desktop reports can be printed or exported as CSV.
8. Under Staff → Backup choose a new file and a unique passphrase of at least 12 characters. A successful backup opens Audit. To test restoration use Restore from backup during first setup in a separate empty OS profile. Existing clinics cannot be overwritten. Sharing is off by default.

## Development

Use Node.js 24 and npm with network access for build dependencies. Run `npm ci` and `npm start`. End users run the packaged app without installing Node or npm.

- `npm test` runs database, backup and role tests.
- `npm run test:desktop` and `node tests/records-desktop.cjs` exercise Electron with temporary profiles.
- `npm run dist:mac` builds a native architecture DMG. `npm run dist:win` builds an x64 NSIS installer. Prefer native builds and verify that the matching @node-rs/argon2 binary is included when cross-building.

See PLAN.md for the longer roadmap. Remaining work includes encrypted live storage, offline administrator recovery, scheduled backups, multi-device load testing, fuller staff and practice configuration, financial adjustments, clinical form validation, signing and offline acceptance on clean machines.

## Audit log

Super Admins can open Audit to review recorded events, newest first. Both months includes the current and preceding calendar months in the device's local time. Select either named month to review it separately, or All history for older records. The view defaults to 25 events per page and supports 50 and 100. Changing the period or page size returns to page 1. Refresh reloads the newest page. Viewing pages does not add events or delete history.


## Services, inventory and reports

The Super Admin can set suggested fees in Services. A doctor can choose a new prescription-only or certificate-only visit from the chart, or link the document to a visit. Check Add a service charge to bill now or use Add fee on the timeline later. An entry can have one linked fee. Manual charges in Billing are independent. Older unclassified charges appear as Uncategorized.

Stock tracking and sales start disabled. Enable stock in Services, receive each lot in Inventory and record actual movements. For manual inventory sales, record collections in Billing. Prescription sales include payment when released. Stock out at cost includes sales, free issues, clinic use and discards at the recorded unit cost. Each is shown separately. Avoid counting the same cost again as an expense.

Both dates are inclusive in the device time zone. Visits use the scheduled day. Entries, stock movements, charges and payments use their recording dates. The Super Admin can enter salaries and expenses on their actual payment dates under Reports. Salary entries record money paid and do not calculate payroll. Doctors can generate activity, billing and collections summaries. Only Super Admin reports include stock costs, salaries and expenses.

Use version 0.11.0 or later to restore new desktop backups. Earlier backups can still be imported at setup.

## Branding and printed documents

A Super Admin opens Branding to set the print name, registered name, contact details, header, footer and each doctor's credentials. Upload a clinic logo and a separate clinic stamp as local PNG or JPEG files up to 5 MB each. Images are resized and stored in SQLite. Never upload a personal signature as artwork. This preview uses fictional data only.

Choose each document type and its paper size. Show stamp is off initially. Apply artwork to all documents copies the logo, seal and watermark options while preserving each paper size. Save branding after checking the sample. Choose matching paper in the printer dialog, particularly for 58 mm or 80 mm rolls.

Use Billing → Account → Receipt beside a payment for the amount received and balance immediately after that payment. Statement shows the ledger. Use Print beside a saved chart entry to preview a prescription, certificate, referral or clinical note. All layouts reserve a blank area for handwriting. Clinical documents use the author's profile, independent of who prints. Receipts show the payment recorder separately. No signature image is collected or generated. These samples do not implement tax invoicing.

The first print request saves the content and letterhead revision, even if the system dialog is canceled. Reprinting retains that reference and shows REPRINT. Each new ledger transaction creates a new statement revision. Older records first printed after upgrading use the settings at first print. Printing and settings changes are logged. Version 0.4.0 desktop backups include these tables.

### Printing in 0.4.1

For a new certificate, prescription or referral, a doctor opens Patients → Open chart and selects the document. Complete the fields and use **Save & preview**, then **Print**. Going back leaves the saved record in the timeline. Use **Print Center** to search for a patient, choose **View documents**, and filter by type. Select **Print** beside a document to review it, then **Print** or **Reprint** in the preview. Clinical records require a Doctor or Nurse role. Billing access is separate. Drafts are excluded. For an attachment, the printout covers its chart details only.

Under **Branding**, Super Admins can select a document type and use **Test Print** before saving. The test uses fictional details and leaves patient history and document numbers unchanged.

Run `npm run test:sharing` on a private LAN with TCP 47831 available to test pairing and two desktop sessions using temporary clinics.


## Doctor credentials

Open **Branding → Doctor credentials** as Super Admin. If the clinic has no doctor, choose **Add doctor** and create their account. Otherwise select the doctor by name and username. Enter credentials after the name, specialization, PRC license number and PTR number. Choose **Save branding** below the clinic letterhead fields.

Check the prescription, medical certificate or referral preview. The signature space stays blank for signing. The payment receipt preview shows the selected doctor. Enter only the qualifications after the name, such as MD.

New receipts show the cashier separately. Prescription payments use the doctor from the prescription visit. For other payments, linked service charges identify the doctor. For unlinked charges, the app checks same-day consultations with chart entries recorded by the time of the charge. If the open charges do not identify a single doctor, the signature line stays blank without credentials. Statements omit credentials. Reprints keep the original document.
