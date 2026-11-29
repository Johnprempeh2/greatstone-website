-- The shop's settings row on a database whose organisation arrived after 007 (GRE-6666).
--
-- 007 seeds org_settings only when the organisation row is already there. A database migrated empty and filled
-- afterwards (staging gre3833: migrations first, then the catalogue fixture, no data move) has the organisation but
-- no settings row. The catalogue then prices at its 1.30 fallback (catalogue-store pricing()), while priceBasket
-- refuses with "FX rate unavailable", so every quote and checkout answers 503 for a price the page shows.
-- Same seed and default rate as 007. It changes nothing where the row exists (production, and any rate staff set).
-- Re-runnable. Rollback: rollback.sql in this folder.

INSERT INTO org_settings (org_id, usd_to_gbp_display_rate)
  SELECT id, 1.300000 FROM organisations WHERE id = '11111111-1111-4111-8111-111111111111'
  ON CONFLICT (org_id) DO NOTHING;
