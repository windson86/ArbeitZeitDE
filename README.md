# Werkregie (ArbeitZeitDE)

Multi-company working-time tracker: START / STOP / PAUSE with GPS, a personal
calendar ("Meine Zeit"), projects, reports, and time approvals. The UI is
available in German, Croatian and English.

## Stack

- Frontend: plain HTML/CSS and vanilla JS modules (`index.html`, `js/`, `css/`,
  `languages.js`). No framework and no bundler.
- Backend: Firebase Realtime Database, Firebase Authentication (Google and
  password logins) and Cloud Functions (`functions/`, Node 22).
- Hosting: Netlify. `netlify.toml` runs `node build.js`, which copies the files
  referenced by `index.html` into `dist/`.

## Layout

| Path | Purpose |
| --- | --- |
| `index.html`, `css/`, `languages.js` | Markup, styles, translations |
| `js/` | Frontend modules (auth, worktime, users, projects, reports, ...) |
| `functions/` | Cloud Functions: employee credentials, time approvals, team assignments, worker occupancy (with tests) |
| `firebase.company.rules.json` | Realtime Database security rules |
| `tools/` | Rule-merge scripts, emulator helpers and client-side tests |
| `demo/` | Public demo page |
| `EMPLOYEE_CREDENTIALS.md` | How employee profiles and password accounts work |

## Build

```
node build.js        # writes the public files to dist/
```

The build needs a git checkout, because the version string (`1.ea.<n>`) is the
commit count.

## Tests

```
cd functions && npm ci && npm test      # Cloud Functions tests
node tools/<name>.test.cjs              # each client-side test in tools/
```

## Security notes

- The Firebase web API key in the client is a public project identifier, not a
  secret. Access control lives in the database rules and the Cloud Functions.
- UI-only permission checks are not authorization. Anything an editor or
  company view may see must also be enforced in `firebase.company.rules.json`.
- Never commit service-account files, passwords or private keys.
