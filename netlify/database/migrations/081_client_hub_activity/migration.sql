-- GRE-2674. The client hub's own actions join the client activity outbox (056), in the action's transaction.
-- Events carry the website organisation id (customers.id), an opaque GSAM id and a fixed label: never a file
-- name, document bytes, the request title or who did it.

-- A client's upload for a document request (deep_dive_client_document_add, 061). The subject is the request id,
-- the same subject as its document.requested event.
CREATE FUNCTION public.client_activity_from_hub_upload() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.client_activity_emit(l.org_id, NEW.customer_id, 'document.uploaded', NEW.source_id::text, 'Document uploaded')
    FROM public.deep_dive_tenant_links l WHERE l.tenant_id = NEW.tenant_id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.client_activity_from_hub_upload() FROM PUBLIC, anon, authenticated, service_role,
  gsam_bridge_read, gsam_bridge_write, gsam_bridge_refund;
CREATE TRIGGER client_activity_hub_upload AFTER INSERT ON public.deep_dive_documents
  FOR EACH ROW WHEN (NEW.kind = 'client') EXECUTE FUNCTION public.client_activity_from_hub_upload();

CREATE INDEX client_activity_outbox_item_views ON public.client_activity_outbox(organisation_id, subject_id, occurred_at)
  WHERE kind = 'deep_dive.shared_item_viewed';

-- A client opened a file GSAM shared with it (kind 'collected'). Loading the hub is not a view. Policy: one event
-- per organisation and shared item per UTC day; a repeat that day returns false and adds nothing. Locking the
-- sequence row first makes a concurrent repeat wait for this commit and then see it. The customer comes from the
-- claims, so a caller can only record a view of its own organisation's file.
CREATE FUNCTION public.deep_dive_shared_item_viewed(p_document_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_org uuid; v_customer uuid; v_subject text; v_day timestamptz;
BEGIN
  SELECT l.org_id, d.customer_id, d.source_id::text INTO v_org, v_customer, v_subject
    FROM public.deep_dive_documents d JOIN public.deep_dive_tenant_links l ON l.tenant_id = d.tenant_id
   WHERE d.id = p_document_id AND d.kind = 'collected' AND d.customer_id = public.app_customer_id()
     AND l.customer_id = d.customer_id;
  IF v_customer IS NULL THEN RETURN false; END IF;
  PERFORM 1 FROM public.client_activity_sequence WHERE id = 1 FOR UPDATE;
  v_day := date_trunc('day', clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  IF EXISTS (SELECT 1 FROM public.client_activity_outbox WHERE kind = 'deep_dive.shared_item_viewed'
      AND organisation_id = v_customer AND subject_id = v_subject AND occurred_at >= v_day) THEN
    RETURN false;
  END IF;
  PERFORM public.client_activity_emit(v_org, v_customer, 'deep_dive.shared_item_viewed', v_subject, 'Shared item viewed');
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.deep_dive_shared_item_viewed(uuid) FROM PUBLIC, anon, authenticated, service_role,
  gsam_bridge_read, gsam_bridge_write, gsam_bridge_refund;
GRANT EXECUTE ON FUNCTION public.deep_dive_shared_item_viewed(uuid) TO authenticated;
