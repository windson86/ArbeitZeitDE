# Werkregie: employee profiles and password accounts

- A company employee is keyed by its company employee ID, not Firebase Auth UID. Profile and company role are stored under the company; current role is the edit value when present, otherwise the base employee role.
- A demo profile can be created or edited without sign-in. Ordinary profile saves do not call credential provisioning or create a login invitation. An explicitly selected Google login or temporary password is a separate sign-in action.
- The optional UID is saved at employeeCredentialOwners/{companyId}/{employeeId}/uid, not in the shared employee profile. Only programmers may read that mapping in the client. A missing mapping is valid. Existing verified bindings are not rewritten when saving profile details.
- The narrowly scoped live rules change can be applied to a fresh exported rules baseline with tools/employee-profile-rules.cjs. It is separate from the managed login rollout.

- The employee enters their usual username (email shaped; no mailbox required).
  A server-provisioned Firebase identity uses a separate internal address and UID.
  The server never adopts an existing account solely because the email matches.
- Existing employees keep the same company employee ID, profile and working time.
  To switch one from legacy activation, use **Reset employee password** in the
  employee's record (password login, not Google) and give them a temporary password
  privately. Do not copy or migrate existing passwords. Legacy sign-in can continue
  for other accounts. Once switched, the old sign-in cannot access this employee's data.
  Notice read receipts stored by the old Firebase UID are not migrated.
- The server checks same-company scope, an active employee record and a strictly
  higher access role. Platform programmers use a selected company. Google credentials
  are unchanged. Direct Web-account credentials are not modified by an employee reset.
- First change and supervisor resets invalidate prior sessions. The employee must
  choose a different password; the server verifies the temporary one. No passwords
  are saved in Realtime Database, returned, or logged.
- Local check: `npm test --prefix functions`. Before release: install and lock the
  function dependencies, run Auth + Database emulators and an isolated browser to
  verify the temporary sign-in, change, login again, protected reads/writes before
  change, Google legacy sign-in, and live-role isolation. Use only a demo project for
  emulation. Do not run these tests against employee accounts in production.
- Production uses the `employeeCredentialsManaged` Callable in `europe-west1` on the
  existing Firebase project and requires a [Blaze plan](https://firebase.google.com/docs/functions/get-started).
  Deploy only the named function with this config. Merge from a fresh production rules snapshot and use a separate reviewed config for database rules; never deploy the emulator rules wholesale. Then publish the matching frontend. Do not roll out to other companies just
  to unblock one test employee. The Cloud service uses its own runtime identity;
  no service account key or admin credential belongs in this repository.
