export const ids = {
  business: '11111111-1111-4111-8111-111111111111', otherBusiness: '22222222-2222-4222-8222-222222222222',
  owner: '33333333-3333-4333-8333-333333333333', customer: '44444444-4444-4444-8444-444444444444',
  otherCustomer: '55555555-5555-4555-8555-555555555555', order: '66666666-6666-4666-8666-666666666666',
  option: '77777777-7777-4777-8777-777777777777', document: '88888888-8888-4888-8888-888888888888',
  slot: '99999999-9999-4999-8999-999999999999', drawer: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};
// Synthetic test data only. This is not Gregorio's catalogue or capacity.
export const now = new Date('2035-01-01T10:00:00Z');
export const options = { paper_size: 'TEST', paper_type: 'TEST', color_mode: 'black_white', sides: 'single' };
export const shop = { business_id: ids.business, slug: 'test-shop', enabled: true, timezone: 'Europe/Madrid',
  min_lead_minutes: 30, max_advance_days: 7, max_copies: 100, max_files: 5,
  max_file_bytes: 20971520, max_order_bytes: 52428800, retention_days: 7 };
export const option = { id: ids.option, business_id: ids.business, label: 'Synthetic test option', options,
  active: true, unit_price_minor: null, currency: 'EUR' };
export const request = { business_id: ids.business, print_option_id: ids.option, copies: 2,
  requested_deadline_at: '2035-01-01T12:00:00Z', language: 'es', payment_method: 'in_store',
  documents: [{ original_name: 'test.pdf', mime_type: 'application/pdf', size_bytes: 100 }] };
export const order = { id: ids.order, business_id: ids.business, customer_id: ids.customer,
  print_option_id: ids.option, copies: 2, options_snapshot: options, language: 'es', payment_method: 'in_store',
  status: 'pendiente_revision', status_reason: null, requested_deadline_at: request.requested_deadline_at,
  confirmed_deadline_at: null, proposed_deadline_at: null, quote_status: 'agreed', price_minor: 100,
  currency: 'EUR', customer_approved_at: '2035-01-01T09:59:00Z', capacity_slot_id: null,
  reserved_units: 0, drawer_id: null, version: 1, created_at: '2035-01-01T09:00:00Z', updated_at: '2035-01-01T09:59:00Z' };
export const document = { ...request.documents[0], id: ids.document, business_id: ids.business, order_id: ids.order,
  storage_key: `${ids.business}/${ids.order}/${ids.document}/test.pdf`, status: 'validated',
  sha256: 'a'.repeat(64), page_count: 3, validated_at: '2035-01-01T09:30:00Z', expires_at: '2035-01-08T09:00:00Z' };
export const slot = { id: ids.slot, business_id: ids.business, starts_at: '2035-01-01T10:30:00Z',
  ends_at: '2035-01-01T11:30:00Z', enabled: true, max_orders: 1, max_units: 6, reserved_orders: 0, reserved_units: 0 };
export const drawer = { id: ids.drawer, business_id: ids.business, number: 1, enabled: true };
export const staff = { user_id: ids.owner, business_id: ids.business, kind: 'staff' };
export const customer = { user_id: ids.customer, business_id: ids.business, kind: 'customer' };
export const accept = { business_id: ids.business, order_id: ids.order, expected_version: 1,
  status: 'aceptado', confirmed_deadline_at: request.requested_deadline_at, capacity_slot_id: ids.slot };
