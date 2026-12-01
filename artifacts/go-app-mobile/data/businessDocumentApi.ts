import { supabaseApiRequest } from "./booking";
import type { BusinessDocument, BusinessDocumentTransport } from "./centralBusinessStorage";

/** Existing authenticated gateway, including account-switch protection. No keys or direct mobile SQL. */
export function businessDocumentApi(ownerUserId: string): BusinessDocumentTransport {
  const route = "/supabase/admin/business-documents/";
  return {
    read: document => supabaseApiRequest<BusinessDocument>(route + encodeURIComponent(document), {}, true, ownerUserId),
    write: (document, payload, expectedRevision) => supabaseApiRequest<BusinessDocument>(route + encodeURIComponent(document),
      { method: "PUT", body: JSON.stringify({ payload, expectedRevision }) }, true, ownerUserId),
  };
}
