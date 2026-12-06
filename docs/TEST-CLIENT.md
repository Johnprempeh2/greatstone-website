# Greatstone Test Client: reset on staging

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
- Staging only. Live is refused until John's website go-live card.

What the reset seeds and its safeguards: `scripts/reset-test-client.mjs`.
