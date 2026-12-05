-- Use only after confirming the v2 organisation snapshots are no longer needed. GSAM falls back to v1 pushes
-- when the site reports contract 1 again.
DROP TABLE IF EXISTS public.deep_dive_org_snapshots;
