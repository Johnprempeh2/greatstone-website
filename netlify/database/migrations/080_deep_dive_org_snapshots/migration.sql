-- GRE-2618. Deep Dive sync v2 (site contract v3): GSAM's snapshot of one website organisation (customers.id),
-- with its GSAM engagement stage. Keyed by the customer, not the GSAM tenant, so several GSAM cases can never
-- overwrite each other. The v1 tenant cache (050) is unchanged. No data is copied by this migration.
CREATE TABLE IF NOT EXISTS public.deep_dive_org_snapshots (
  customer_id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE RESTRICT,
  snapshot jsonb NOT NULL CHECK (snapshot ->> 'schema' = 'gs-deep-dive-sync-v2'
    AND snapshot ->> 'organisationId' = customer_id::text),
  synced_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id, org_id) REFERENCES public.customers (id, org_id) ON DELETE RESTRICT
);

ALTER TABLE public.deep_dive_org_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deep_dive_org_snapshots FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.deep_dive_org_snapshots
  FROM PUBLIC, anon, authenticated, service_role, gsam_bridge_read, gsam_bridge_write, gsam_bridge_refund;
GRANT SELECT ON public.deep_dive_org_snapshots TO authenticated;
GRANT SELECT, INSERT, UPDATE (snapshot, synced_at) ON public.deep_dive_org_snapshots TO gsam_bridge_write;

CREATE POLICY deep_dive_org_snapshot_customer ON public.deep_dive_org_snapshots FOR SELECT TO authenticated
  USING (customer_id = app_customer_id());
CREATE POLICY deep_dive_org_snapshot_bridge ON public.deep_dive_org_snapshots FOR ALL TO gsam_bridge_write
  USING (org_id = app_bridge_write_org()) WITH CHECK (org_id = app_bridge_write_org());
