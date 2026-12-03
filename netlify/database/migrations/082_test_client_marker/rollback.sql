REVOKE SELECT (is_test_client) ON public.customers FROM gsam_bridge_read;
ALTER TABLE public.customers DROP CONSTRAINT customers_reserved_test_client_marked;
ALTER TABLE public.customers DROP COLUMN is_test_client;
