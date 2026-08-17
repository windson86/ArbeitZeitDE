ArbeitZeitDE_EA — Phase 1 modular refactor

Source baseline:
- Git master commit: f8ccaba829f59dc8c86aee831ed49fbc90973335
- Commit message: testCHatonjeGTP

Structure:
- index.html          HTML + CSS only
- languages.js        translations
- js/config.js        shared Firebase URL + processing overlay helpers
- js/auth.js          Firebase Authentication / Google login / logout
- js/worktime.js      START / STOP / PAUSE / GPS / today's summary / old memory table
- js/users.js         user management / new user / edit user
- js/positions.js     position management
- js/setup.js         roles / permissions setup
- js/meinezeit.js     reserved for the new calendar module (Phase 2)

Goal of Phase 1:
Keep existing behavior while separating code into modules. Test before pushing.


Phase 2:
- Auth loader prevents app buttons flashing before Firebase auth resolves.
- MEINE ZEIT is now a generic calendar module.
- openMyTimeCalendar() opens the logged-in user's calendar.
- openTimeCalendar(userId, userName) is intentionally generic so an editor/company view can reuse the same calendar for authorized employees.
- Calendar daily hours = START→STOP minus PAUSE→ENDE_PAUSE.
- Current active day shows elapsed hours so far.
- Calendar labels/messages follow de/hr/en.
- Real authorization for editor access must later be enforced in Firebase Security Rules/backend, not only in UI.
