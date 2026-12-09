-- Stops new hub view and upload events. Events already in the outbox stay (it is append-only).
DROP FUNCTION IF EXISTS public.deep_dive_shared_item_viewed(uuid);
DROP INDEX IF EXISTS public.client_activity_outbox_item_views;
DROP TRIGGER IF EXISTS client_activity_hub_upload ON public.deep_dive_documents;
DROP FUNCTION IF EXISTS public.client_activity_from_hub_upload();
