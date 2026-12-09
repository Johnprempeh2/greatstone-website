## What changed and why

## Tests run, with results

Run `npm run preflight` (the CI build-test job's steps, in CI's order) and, if you touched `netlify/`, `npm run preflight:db` (the Netlify Database migrations and RLS suites; needs the local Postgres server binaries).
