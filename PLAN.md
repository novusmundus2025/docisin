# DocIsIn — offline clinic plan

Draft for outpatient clinics in the Philippines. Separate Windows and macOS packages share one Electron codebase. Standalone mode comes first. Version 0.5.0 previews optional desktop hosting and desktop or Android clients.

## A day in the clinic

1. Reception opens Today to see appointments, walk-ins, waiting times, follow-ups due, overdue tasks and the last successful backup.
2. Search by name, date of birth, phone or patient ID before registration. Flag possible duplicates for staff review. Confirm identity before opening a visit. Record contact preferences, emergency contact and guardian when applicable.
3. Check in an appointment or add a walk-in. Both create one queue entry linked to the patient and assigned clinician. Show arrival and scheduled times separately. Let staff record priority and a reason for reordering. Handle cancellations, departures and no-shows separately.
4. Staff record the reason for the visit and vitals with units and time. The clinician sees allergies and reactions, current medicines, relevant conditions, prior visits and pending results. Distinguish unknown allergies from explicitly recorded absence of known allergies.
5. Save consultation drafts locally. Record history, examination, assessment and plan. Track medication name, strength, dose, route, frequency, duration, instructions, prescriber and start/stop dates. Keep prior medication changes visible. Link local scans, lab requests and referrals to the visit.
6. The clinician signs the visit. Preserve signed content and record dated, attributed corrections. Print a visit summary and any approved forms. Reception books the return visit or records the outstanding task. Checkout can finish while follow-up remains open.

## Follow-up is separate from booking

If the doctor requests a return in 14 days, show the calculated date for confirmation. Save the original instruction, target date or window, responsible staff member, reason, originating visit and patient. Create the task once when signing. Allow multiple distinct requests per visit.

| Event | Expected behavior |
| --- | --- |
| Patient books now | Link the appointment to the request and print the date and time. |
| Patient will decide later | Keep the request on the unbooked list. Print the target date clearly labeled as a recommendation. |
| Appointment changes | Keep the original target visible. Flag a booking outside the requested window. |
| Cancellation or no-show | Return the same task to staff for review and rebooking. Retain contact attempts. |
| Target passes | Show overdue status until resolved, including after days with the PC off. |
| Return visit occurs | Clinician confirms completion against the linked visit or records a further plan. |
| Patient declines or cannot be reached | Record the outcome and route for clinician review. Require a reason and author for closure. |

Recalculate due lists on opening, date change and edits. Staff can print a daily call list and log manual contact. No automatic remote reminders. Track pending lab results and referrals separately with an owner, due date, review and communication status.

## Windows and macOS installation and operation

- Use Electron with bundled Node.js and Chromium, React, TypeScript, Tailwind CSS, shadcn/ui, embedded SQLite and managed local attachments. Package all runtime components, templates, icons, fonts and help in a signed offline installer. Keep patient data separate from installed binaries.
- If several PCs need shared access, use one clinic host running a local service and database over the clinic network. Clients depend on the host. Plan downtime procedures and show a clear disconnected state. Avoid independent copies and shared database files.
- No online activation, cloud login, web fonts, external medication lookup, telemetry or mandatory update check. Allow manual medication entry and a locally maintained favorites list. No automated prescribing recommendations in the pilot.
- Require a Super Admin on first setup of a new clinic. Clients connect to the host and use its accounts. Require login on subsequent launches. A Super Admin manages connection settings and assigns individual accounts one or more roles (Admin, Doctor, Nurse, Secretary, Cashier). Administrative roles alone grant no clinical access. Include automatic locking, audit logs, encrypted storage and offline recovery.
- Schedule backups to a separate encrypted drive with rotation, failure alerts and a last-success indicator. Include records, attachments, settings and templates. Test recovery on a replacement PC with the original machine unavailable. Plan offline recovery of keys separately.
- Install signed updates from local media. Back up before migration and test rollback. Use local printers with installed drivers and support print preview.

## Delivery sequence

1. Validate sample screens with fictitious patients — Today, registration, chart, consultation, checkout and follow-up list.
2. Build one complete offline visit and return visit. Include accounts, audit history, backup and restore from the start.
3. Before live use, validate permissions, local privacy and recordkeeping requirements, prescription formats, recovery and clinic procedures. Confirm whether billing is essential at launch.
4. Later options include payments and receipts, inventory and expiry tracking, certificates, reporting and data import.

## Pilot acceptance checks

- On both a clean Windows PC and a clean Mac with networking disabled, install from local media, set up accounts, restart, register a walk-in, book an appointment, document both visits and print locally.
- Verify duplicate warnings, schedule conflicts, draft recovery after an interruption and restricted access for reception.
- Test a follow-up left unbooked, booked late, missed, rebooked and completed. Verify no duplicate or silently closed tasks.
- Restore onto another offline PC and compare patient history, attachments, signed notes, outstanding tasks and access permissions. Apply an offline update and repeat the checks.

## Decisions before implementation

- One shared computer or simultaneous reception and consultation computers on a local network?
- Specialty, number of doctors and staff roles?
- Are payments, prescription printing, dispensing or existing patient imports needed on day one?

## Security gates before handling real patient data

The standalone preview uses local accounts and SQLite. Its database is still plaintext. Use fictional records until the release checks below pass.

- Verify offline installation, setup, login and sign-out on Windows and macOS with networking disabled. Bundle all assets. Deny remote navigation, web permissions, telemetry and inbound services by default.
- Test Argon2id password migration from scrypt, temporary password replacement, a persistent 90-minute lock per account after five consecutive incorrect passwords (success or expiry resets the count, blocked attempts never extend it), and locking after five minutes, screen lock or sleep. Require individual accounts. Enforce permissions in the main process. Test that administrative access alone never opens clinical notes.
- Log access to charts, exports, failed sign-ins, role changes and recovery actions without recording patient details or secrets. Restrict audit access and monitor retention.
- Migrate SQLite to SQLCipher and encrypt attachments. Stage and verify migration on a copy. Preserve a protected rollback copy. Store keys in the operating system credential vault with separate offline recovery. Enable BitLocker or FileVault on clinic devices.
- Test encrypted rotating backups and offline recovery on a clean machine. Verify rejection of incorrect keys and damaged files. Verify signed updates offline before installation.
- Keep hosting optional and disabled by default. Isolate clinic devices from guest Wi-Fi. Restrict the host firewall to the clinic network, require mutual TLS, administrator pairing and device revocation, and authenticate each staff member. Test rejection of unpaired and revoked clients. Never share the database file or forward ports to the internet.
