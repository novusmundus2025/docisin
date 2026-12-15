# DocIsIn 0.3.0

Standalone Windows x64 and Apple Silicon macOS clinic preview for the Philippines.

**Use fictional data only.** This build stores the live SQLite file and attachments in plaintext. It is unsigned and has not been validated for clinical use, legal prescriptions or official receipts. A backup file is encrypted separately. Keep the passphrase outside the clinic device. The Windows installer has been built on a Mac and still needs a Windows installation test.

## Walkthrough

1. Launch the app, create a Super Admin and select “I also practice as a doctor” for a single-user demonstration. Sign in. Staff lets the Super Admin add staff, reset passwords, and suspend or reactivate accounts.
2. Open Patients → New patient. Enter the first name, family name and birth date, add contact and coverage details and save. Search for the patient by name, ID, date of birth or mobile. Earlier name-only visits get separate provisional profiles because a name alone cannot identify a person. Complete each record using Edit patient.
3. From a patient chart, add a history and vitals. Choose Walk-in to join today's queue or Appointment to select a slot. A booking reserves only its exact start time. Use Check in for a booked visit.
4. As the assigned doctor, click Start and then Consult. Wait for the draft saved message or use Save draft. Provide the assessment and plan. Add a return date and reason if needed. Sign and finish visit to record the note and create a follow-up. Finish alone changes the status without adding a clinical note.
5. In the chart, add a prescription, document, certificate, referral or lab request. Use Document for a PDF, PNG or JPEG attachment up to 5 MB. Lab results are separate chart entries. Use Review on the request to record its outcome. Use Correct on your own signed entry to append a correction.
6. Open Follow-ups. Book a return visit or review outstanding requests. A missed or cancelled follow-up booking returns its request to Open. The requesting doctor records an outcome to close the request.
7. In Billing, open an account, add a charge and record a partial or full payment. Use Statement for printing. In Reports, choose both dates and click Generate report. Desktop reports can be printed or exported as CSV.
8. Under Staff → Backup choose a new file and a unique passphrase of at least 12 characters. A successful backup opens Audit. To test restoration use Restore from backup during first setup in a separate empty OS profile. Existing clinics cannot be overwritten. No cloud synchronization or shared server is enabled.

## Development

Use Node.js 24 and npm with network access for build dependencies. Run `npm ci` and `npm start`. End users run the packaged app without installing Node or npm.

- `npm test` runs database, backup and role tests.
- `npm run test:desktop` and `node tests/records-desktop.cjs` exercise Electron with temporary profiles.
- `npm run dist:mac` builds a native architecture DMG. `npm run dist:win` builds an x64 NSIS installer. Prefer native builds and verify that the matching @node-rs/argon2 binary is included when cross-building.

See PLAN.md for the longer roadmap. Remaining work includes encrypted live storage, offline administrator recovery, scheduled backups, multi-computer hosting, fuller staff and practice configuration, financial adjustments, clinical form validation, signing and offline acceptance on clean machines.

## Audit log

Super Admins can open Audit to review recorded events, newest first. Both months includes the current and preceding calendar months in the device's local time. Select either named month to review it separately, or All history for older records. The view defaults to 25 events per page and supports 50 and 100. Changing the period or page size returns to page 1. Refresh reloads the newest page. Viewing pages does not add events or delete history.


## Services, inventory and reports

The Super Admin can set suggested fees in Services. A doctor can choose a new prescription-only or certificate-only visit from the chart, or link the document to a visit. Check Add a service charge to bill now or use Add fee on the timeline later. An entry can have one linked fee. Manual charges in Billing are independent. Older unclassified charges appear as Uncategorized.

Stock tracking and sales start disabled. Enable stock in Services, receive each lot in Inventory and record actual movements. Only Sale adds a patient charge. Record collections in Billing. Stock out at cost includes sales, free issues, clinic use and discards at the recorded unit cost. Each is shown separately. Avoid counting the same cost again as an expense.

Both dates are inclusive in the device time zone. Visits use the scheduled day. Entries, stock movements, charges and payments use their recording dates. The Super Admin can enter salaries and expenses on their actual payment dates under Reports. Salary entries record money paid and do not calculate payroll. Doctors can generate activity, billing and collections summaries. Only Super Admin reports include stock costs, salaries and expenses.

Use version 0.3.0 or later to restore new desktop backups. Earlier backups can still be imported at setup.
