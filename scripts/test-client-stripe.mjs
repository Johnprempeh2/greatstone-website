// GRE-7039: the test client's billing in Stripe test mode: one customer, one paid invoice, and the invoice's payment
// intent. Found again by metadata on every reset, so running the reset twice creates nothing new.
// Test keys only; the key is never printed, not even in an error.

const API = 'https://api.stripe.com/v1/';
// Pinned so invoice.payment_intent stays on the invoice (later versions move it to invoice.payments).
const VERSION = '2024-06-20';

export function assertStripeTestKey(key) {
  if (!/^(sk|rk)_test_[A-Za-z0-9]+$/.test(key || '')) {
    throw new Error('Refused: TEST_CLIENT_STRIPE_KEY must be a Stripe test key (sk_test_ or rk_test_)');
  }
  return key;
}

function stripeClient(key, fetchImpl) {
  const call = async (method, path, params, idempotencyKey) => {
    const body = params ? new URLSearchParams(params).toString() : undefined;
    const response = await fetchImpl(API + path + (method === 'GET' && body ? `?${body}` : ''), {
      method,
      headers: { authorization: `Bearer ${key}`, 'stripe-version': VERSION,
        ...(method === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
        ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}) },
      body: method === 'POST' ? body : undefined,
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Stripe ${method} ${path.split('?')[0]} failed (${response.status} ${json.error?.code || json.error?.type || 'error'})`);
    if (json.livemode === true) throw new Error('Refused: Stripe answered in live mode');
    return json;
  };
  return { get: (path, params) => call('GET', path, params), post: (path, params, key) => call('POST', path, params, key) };
}

// buyer: { customerId, email, name }; invoice: { reference, amountMinor, currency, description }
export async function ensureStripeTestBilling({ key, fetchImpl = fetch, buyer, invoice }) {
  assertStripeTestKey(key);
  const stripe = stripeClient(key, fetchImpl);
  const tag = `gs-test-client-${buyer.customerId}`;

  const customers = await stripe.get('customers', { email: buyer.email, limit: '100' });
  let customer = customers.data.find((c) => c.metadata?.gs_test_client === buyer.customerId);
  customer ??= await stripe.post('customers', {
    email: buyer.email, name: buyer.name, description: 'TEST DATA: Greatstone Test Client (scripts/reset-test-client.mjs)',
    'metadata[gs_test_client]': buyer.customerId,
  }, `${tag}-customer`);

  const invoices = await stripe.get('invoices', { customer: customer.id, limit: '100' });
  let inv = invoices.data.find((i) => i.metadata?.gs_test_client_invoice === invoice.reference && i.status !== 'void');
  inv ??= await stripe.post('invoices', {
    customer: customer.id, currency: invoice.currency, collection_method: 'charge_automatically', auto_advance: 'false',
    pending_invoice_items_behavior: 'exclude', description: `${invoice.reference} (TEST DATA)`,
    'metadata[gs_test_client]': buyer.customerId, 'metadata[gs_test_client_invoice]': invoice.reference,
  }, `${tag}-invoice-${invoice.reference}`);
  if (inv.status === 'draft' && !inv.total) {
    await stripe.post('invoiceitems', {
      customer: customer.id, invoice: inv.id, amount: String(invoice.amountMinor), currency: invoice.currency,
      description: invoice.description,
    }, `${tag}-item-${inv.id}`);
  }
  if (inv.status === 'draft') inv = await stripe.post(`invoices/${inv.id}/finalize`, { auto_advance: 'false' }, `${tag}-finalize-${inv.id}`);
  if (inv.status === 'open') {
    const card = await stripe.post('payment_methods/pm_card_visa/attach', { customer: customer.id }, `${tag}-card-${inv.id}`);
    inv = await stripe.post(`invoices/${inv.id}/pay`, { payment_method: card.id }, `${tag}-pay-${inv.id}`);
  }
  if (inv.status !== 'paid' || inv.total !== invoice.amountMinor || typeof inv.payment_intent !== 'string') {
    throw new Error(`Refused: Stripe test invoice ${inv.id} is ${inv.status}, not a paid invoice for ${invoice.amountMinor} with a payment intent`);
  }
  return { customer: customer.id, invoice: inv.id, paymentIntent: inv.payment_intent };
}
