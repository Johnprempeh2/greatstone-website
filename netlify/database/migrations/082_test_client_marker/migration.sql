-- GRE-2650: a durable marker for operational reporting and the GSAM bridge.
ALTER TABLE public.customers ADD COLUMN is_test_client boolean NOT NULL DEFAULT false;

-- An existing reserved record must be marked before the constraint is installed.
UPDATE public.customers SET is_test_client = true
WHERE id = '050a4d9d-ecb2-4e61-ad24-8b35cf8cbbc2';

ALTER TABLE public.customers ADD CONSTRAINT customers_reserved_test_client_marked
  CHECK (id <> '050a4d9d-ecb2-4e61-ad24-8b35cf8cbbc2' OR is_test_client);

GRANT SELECT (is_test_client) ON public.customers TO gsam_bridge_read;
