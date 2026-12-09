# Greatstone Test Client: reset on staging and live

Greatstone Test Client (GRE-2637) is a reserved client on staging with 3 staff and 6 client accounts, all at
`@greatstone-test.invalid`. To put it back to the seed, run this in a GSAM agent run on the PC, from a clean
checkout detached at origin/main (`git fetch && git checkout --detach origin/main && npm ci`):

```
npm run test-client:reset -- --target staging
```

- It needs the agent secrets `netlify-pat` and `stripe_secret_key` (test mode). If one is missing it stops before
  anything runs; ask Everest for the grant.
- It runs payload, prepare, deploy, dry run and apply in order, stops at the first failure, and always closes the
  import window. About 10 minutes.
- The password for the 9 accounts is written to `$GSAM_RUN_SCRATCH_DIR/test-client-password` for sign-ins in the same
  run. Set `TEST_CLIENT_PASSWORD` (16+ characters) to choose it.

## Live (rare)

The same test client can be reset on live (greatstone-home, GRE-7595), but only when staging cannot show the problem.
Only John's Deploy button deploys live, so the reset is split in two around that deploy:

```
npm run test-client:reset -- --target live --phase prepare
```

1. `prepare` snapshots the live database and opens a 45-minute import window. It does not deploy.
2. Ask Everest on an Everest task (not John). Everest puts one Deploy card to John; the window reaches the functions
   only through that deploy.
3. Inside the window, run `npm run test-client:reset -- --target live --phase apply`: payload, dry run, apply, then it
   always clears the window.
4. If the window closes first, apply fails and still clears; start again with `prepare`. Never leave a window open.

Live checkout used the Stripe test key on 6 Dec 2026, so the test invoice can be paid with a test card. If live moves to
the live Stripe key, the live test invoice is shown only, never paid.

What the reset seeds and its safeguards: `scripts/reset-test-client.mjs`.
