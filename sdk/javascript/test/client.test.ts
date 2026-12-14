import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { TxGoldClient } from '../src/client.js';
import { TxGoldApiError } from '../src/errors.js';
import { signingKey } from '../src/keys.js';
import { canonicalString, verifyCanonical } from '../src/signing.js';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const key = signingKey(privateKey);

interface Sent { url: URL; method: string; headers: Record<string, string>; body: Uint8Array }

function fakeFetch(responses: Array<{ status: number; body?: unknown } | Error>) {
  const sent: Sent[] = [];
  const impl = (async (input: string | URL, init?: RequestInit) => {
    sent.push({
      url: new URL(String(input)),
      method: init!.method!,
      headers: init!.headers as Record<string, string>,
      body: (init!.body as Uint8Array | undefined) ?? new Uint8Array(0),
    });
    const next = responses.shift()!;
    if (next instanceof Error) throw next;
    return new Response(next.body === undefined ? null : JSON.stringify(next.body), { status: next.status });
  }) as typeof fetch;
  return { sent, impl };
}

function client(fetchImpl: typeof fetch, maxRetries = 0) {
  return new TxGoldClient({ key, baseUrl: 'https://api.test/', fetch: fetchImpl, maxRetries });
}

// The server rebuilds the canonical string from the request it receives; so does this
function assertSigned(s: Sent) {
  const canonical = canonicalString(s.method, s.url.pathname, s.url.search.replace(/^\?/, ''), s.headers['TxG-Timestamp'], s.body);
  assert.equal(s.headers['TxG-Key-Id'], key.keyId);
  assert.ok(verifyCanonical(publicKey, canonical, s.headers['TxG-Signature'], 'ieee-p1363'), 'signature over the sent request');
}

test('a POST signs exactly the bytes it sends, non-ASCII included', async () => {
  const { sent, impl } = fakeFetch([{ status: 201, body: { id: '88' } }]);
  const payment = await client(impl).payments.create({ accountId: '1000002', destinationAccountId: '1000004', amount: '1.25', memo: 'Café ☕' });
  assert.equal(payment.id, '88');
  const s = sent[0];
  assert.equal(s.url.href, 'https://api.test/v1/payments');
  assert.equal(s.headers['Content-Type'], 'application/json');
  assert.equal(JSON.parse(Buffer.from(s.body).toString('utf8')).memo, 'Café ☕');
  assertSigned(s);
});

test('a GET signs its query string as sent', async () => {
  const { sent, impl } = fakeFetch([{ status: 200, body: { data: [], nextCursor: null } }]);
  await client(impl).accounts.transactions('1000002', { from: '2026-11-01T00:00:00+05:00', limit: 10, cursor: 'a+b/c=' });
  const s = sent[0];
  assert.equal(s.url.pathname, '/v1/accounts/1000002/transactions');
  assert.equal(s.url.searchParams.get('from'), '2026-11-01T00:00:00+05:00');
  assert.equal(s.url.searchParams.get('cursor'), 'a+b/c=');
  assert.equal(s.body.length, 0);
  assertSigned(s);
});

test('timestamps never repeat within a client', async () => {
  const { sent, impl } = fakeFetch(Array.from({ length: 20 }, () => ({ status: 200, body: {} })));
  const c = client(impl);
  await Promise.all(Array.from({ length: 20 }, () => c.rates.get()));
  assert.equal(new Set(sent.map((s) => s.headers['TxG-Timestamp'])).size, 20);
});

test('an explicit timestamp is used as given (idempotent resend)', async () => {
  const { sent, impl } = fakeFetch([{ status: 200, body: { id: '88' } }]);
  await client(impl).payments.create({ accountId: '1', destinationAccountId: '2', amount: '1.00' }, { timestamp: '639283104000000000' });
  assert.equal(sent[0].headers['TxG-Timestamp'], '639283104000000000');
  assertSigned(sent[0]);
});

test('problem+json becomes TxGoldApiError', async () => {
  const problem = { type: 'https://docs.txgold.money/errors/insufficient_balance', title: 'Insufficient balance', status: 422,
    code: 'insufficient_balance', detail: 'The account cannot cover 5.00.', requestId: 'abc123' };
  const { impl } = fakeFetch([{ status: 422, body: problem }]);
  await assert.rejects(client(impl).payments.create({ accountId: '1', destinationAccountId: '2', amount: '5.00' }), (e: unknown) => {
    assert.ok(e instanceof TxGoldApiError);
    assert.equal(e.status, 422);
    assert.equal(e.code, 'insufficient_balance');
    assert.equal(e.requestId, 'abc123');
    return true;
  });
});

test('retries resend the identical signed request', async () => {
  const { sent, impl } = fakeFetch([new Error('socket hang up'), { status: 503, body: {} }, { status: 201, body: { id: '9' } }]);
  const payment = await client(impl, 2).payments.create({ accountId: '1', destinationAccountId: '2', amount: '1.00' });
  assert.equal(payment.id, '9');
  assert.equal(sent.length, 3);
  assert.equal(new Set(sent.map((s) => s.headers['TxG-Timestamp'] + s.headers['TxG-Signature'])).size, 1);
});

test('no retries by default', async () => {
  const { sent, impl } = fakeFetch([{ status: 503, body: { code: 'rate_unavailable', status: 503 } }]);
  await assert.rejects(client(impl).rates.get(), TxGoldApiError);
  assert.equal(sent.length, 1);
});

test('listAll follows nextCursor', async () => {
  const { sent, impl } = fakeFetch([
    { status: 200, body: { data: [{ id: '1' }, { id: '2' }], nextCursor: 'next' } },
    { status: 200, body: { data: [{ id: '3' }], nextCursor: null } },
  ]);
  const ids: string[] = [];
  for await (const r of client(impl).paymentRequests.listAll('1000002', { status: 'pending' })) ids.push(r.id);
  assert.deepEqual(ids, ['1', '2', '3']);
  assert.equal(sent[1].url.searchParams.get('cursor'), 'next');
  assert.equal(sent[1].url.searchParams.get('status'), 'pending');
});

test('an environment without a known URL needs baseUrl', () => {
  assert.throws(() => new TxGoldClient({ key, environment: 'staging' }), /pass baseUrl/);
});

test('each environment has its URL', () => {
  assert.equal(new TxGoldClient({ key, environment: 'sandbox' }).baseUrl, 'https://api-sandbox.txgold.money');
  assert.equal(new TxGoldClient({ key, environment: 'production' }).baseUrl, 'https://api.txgold.money');
});

const bodyOf = (s: Sent) => (s.body.length ? JSON.parse(Buffer.from(s.body).toString('utf8')) : undefined);

test('an open request sends no payer, and its link and tag come back', async () => {
  const response = { id: '501', status: 'pending', accountId: '1000002', payerAccountId: null, isOpen: true, amount: '4.00',
    memo: 'Invoice 7', memoInternal: null, createdAt: '2026-11-11T00:00:00Z', expiresAt: '2026-12-11T00:00:00Z',
    statusChangedAt: null, paymentId: null, tag: 'invoices',
    paymentUrl: 'https://app.txgold.money/RequestPayment?AccountId=1000002&AccountName=acme&Amt=4.00&Memo=Invoice%207&Request=12' };
  const { sent, impl } = fakeFetch([{ status: 201, body: response }]);
  const request = await client(impl).paymentRequests.create({ accountId: '1000002', amount: '4.00', memo: 'Invoice 7', tag: 'invoices' });
  assert.deepEqual(bodyOf(sent[0]), { accountId: '1000002', amount: '4.00', memo: 'Invoice 7', tag: 'invoices' });
  assert.equal(request.isOpen, true);
  assert.equal(request.payerAccountId, null);
  assert.equal(request.tag, 'invoices');
  assert.equal(new URL(request.paymentUrl!).searchParams.get('Request'), '12');
  assertSigned(sent[0]);
});

test('a request by payer handle sends payerHandle and tag', async () => {
  const { sent, impl } = fakeFetch([{ status: 201, body: { id: '502', isOpen: false, payerAccountId: null, paymentUrl: null } }]);
  const request = await client(impl).paymentRequests.create({ accountId: '1000002', payerHandle: '@Jason-Miles', amount: '1.50', tag: 'web' });
  assert.deepEqual(bodyOf(sent[0]), { accountId: '1000002', payerHandle: '@Jason-Miles', amount: '1.50', tag: 'web' });
  assert.equal(request.paymentUrl, null);
  assertSigned(sent[0]);
});

test('sandbox payRequest sends a body only when a payer is given', async () => {
  const { sent, impl } = fakeFetch([{ status: 201, body: { id: '1' } }, { status: 201, body: { id: '2' } }, { status: 201, body: { id: '3' } }]);
  const c = client(impl);
  await c.sandbox.payRequest('501');
  await c.sandbox.payRequest('502', { payerAccountId: '1000004' });
  await c.sandbox.payRequest('503', { timestamp: '639283104000000000' }); // the 0.1 (requestId, options) shape
  assert.equal(sent[0].url.pathname, '/v1/sandbox/payment-requests/501/pay');
  assert.equal(sent[0].body.length, 0);
  assert.equal(sent[0].headers['Content-Type'], undefined);
  assert.deepEqual(bodyOf(sent[1]), { payerAccountId: '1000004' });
  assert.equal(sent[1].headers['Content-Type'], 'application/json');
  assert.equal(sent[2].body.length, 0);
  assert.equal(sent[2].headers['TxG-Timestamp'], '639283104000000000');
  for (const s of sent) assertSigned(s);
});

test('error codes the SDK does not know pass through', async () => {
  const { impl } = fakeFetch([{ status: 409, body: { code: 'payment_request_already_paid', title: 'Already paid', status: 409 } }]);
  await assert.rejects(client(impl).payments.create({ accountId: '1', amount: '1.00', paymentRequestId: '501' }), (e: unknown) => {
    assert.ok(e instanceof TxGoldApiError);
    assert.equal(e.status, 409);
    assert.equal(e.code, 'payment_request_already_paid');
    return true;
  });
});

const heldHold = {
  id: '9001', status: 'held', accountId: '1000002', payerAccountId: '1000004', isOpen: false, amount: '150.00',
  memo: 'Pump 4', memoInternal: 'order-8812', tag: 'pump-4', holdMinutes: 30, createdAt: '2026-11-22T00:00:00Z',
  approveBy: '2026-11-22T00:10:00Z', heldAt: '2026-11-22T00:00:20Z', heldUntil: '2026-11-22T00:30:20Z',
  amountCaptured: null, amountReleased: null, paymentId: null, endedAt: null, holdUrl: null,
};

test('holds: create, get, list, capture and release send what the API expects', async () => {
  const captured = { ...heldHold, status: 'captured', amountCaptured: '63.17', amountReleased: '86.83', paymentId: '77' };
  const { sent, impl } = fakeFetch([
    { status: 201, body: { ...heldHold, status: 'pending', heldAt: null, heldUntil: null } },
    { status: 200, body: heldHold },
    { status: 200, body: { data: [heldHold], nextCursor: null } },
    { status: 201, body: { hold: captured, payment: { id: '77', amount: '63.17' } } },
    { status: 200, body: { ...heldHold, status: 'released', amountReleased: '150.00' } },
  ]);
  const c = client(impl);

  const created = await c.holds.create({ accountId: '1000002', payerHandle: 'Jason-Miles', amount: '150.00', memo: 'Pump 4', tag: 'pump-4', holdMinutes: 30 });
  assert.equal(created.status, 'pending');
  assert.equal(sent[0].method, 'POST');
  assert.equal(sent[0].url.pathname, '/v1/holds');
  assert.deepEqual(bodyOf(sent[0]), { accountId: '1000002', payerHandle: 'Jason-Miles', amount: '150.00', memo: 'Pump 4', tag: 'pump-4', holdMinutes: 30 });

  const hold = await c.holds.get('9001');
  assert.equal(hold.status, 'held');
  assert.equal(sent[1].url.pathname, '/v1/holds/9001');

  const page = await c.holds.list('1000002', { status: 'held', tag: 'pump-4', limit: 5 });
  assert.equal(page.data[0].id, '9001');
  assert.equal(sent[2].url.searchParams.get('accountId'), '1000002');
  assert.equal(sent[2].url.searchParams.get('status'), 'held');
  assert.equal(sent[2].url.searchParams.get('tag'), 'pump-4');

  const result = await c.holds.capture('9001', { amount: '63.17', memo: 'Pump 4: 41.2 L' });
  assert.equal(result.hold.amountCaptured, '63.17');
  assert.equal(result.payment.id, '77');
  assert.equal(sent[3].url.pathname, '/v1/holds/9001/capture');
  assert.deepEqual(bodyOf(sent[3]), { amount: '63.17', memo: 'Pump 4: 41.2 L' });

  const released = await c.holds.release('9001');
  assert.equal(released.status, 'released');
  assert.equal(sent[4].url.pathname, '/v1/holds/9001/release');
  assert.equal(sent[4].body.length, 0);

  for (const s of sent) assertSigned(s);
});

test('holds: listAll follows the cursor', async () => {
  const { sent, impl } = fakeFetch([
    { status: 200, body: { data: [{ ...heldHold, id: '1' }], nextCursor: 'next+1' } },
    { status: 200, body: { data: [{ ...heldHold, id: '2' }], nextCursor: null } },
  ]);
  const ids: string[] = [];
  for await (const h of client(impl).holds.listAll('1000002', { tag: 'pump-4' })) ids.push(h.id);
  assert.deepEqual(ids, ['1', '2']);
  assert.equal(sent[1].url.searchParams.get('cursor'), 'next+1');
  assert.equal(sent[1].url.searchParams.get('tag'), 'pump-4');
});

test('holds: a second capture surfaces hold_not_held', async () => {
  const { impl } = fakeFetch([{ status: 409, body: { code: 'hold_not_held', title: 'Hold is not held', status: 409, requestId: 'r1' } }]);
  await assert.rejects(client(impl).holds.capture('9001', { amount: '0.01' }), (e: unknown) => {
    assert.ok(e instanceof TxGoldApiError);
    assert.equal(e.code, 'hold_not_held');
    return true;
  });
});

test('sandbox approveHold sends a body only when a payer is given', async () => {
  const { sent, impl } = fakeFetch([{ status: 200, body: heldHold }, { status: 200, body: heldHold }]);
  const c = client(impl);
  await c.sandbox.approveHold('9001');
  await c.sandbox.approveHold('9002', { payerAccountId: '1000005' });
  assert.equal(sent[0].url.pathname, '/v1/sandbox/holds/9001/approve');
  assert.equal(sent[0].body.length, 0);
  assert.deepEqual(bodyOf(sent[1]), { payerAccountId: '1000005' });
  for (const s of sent) assertSigned(s);
});

test('payments and requests send a lane, and transactions read lane, mandate and request tag', async () => {
  const { sent, impl } = fakeFetch([
    { status: 201, body: { id: '93', paymentRequestTag: 'till-2', holdId: null, lane: { number: 1, name: null } } },
    { status: 201, body: { id: 'pr_2', lane: { number: 4, name: 'Stall 4' } } },
    { status: 200, body: { data: [{ id: '91', paymentRequestTag: 'till-2', mandateId: 'md_7', mandatePeriod: 3, lane: { number: 2, name: 'Front door' } }], nextCursor: null } },
  ]);
  const c = client(impl);
  const payment = await c.payments.create({ accountId: '1000002', destinationAccountId: '1000004', amount: '1.25', lane: 1 });
  const request = await c.paymentRequests.create({ accountId: '1000004', amount: '5.00', lane: 4 });
  const page = await c.accounts.transactions('1000002');
  assert.equal(JSON.parse(Buffer.from(sent[0].body).toString('utf8')).lane, 1);
  assert.equal(JSON.parse(Buffer.from(sent[1].body).toString('utf8')).lane, 4);
  assert.deepEqual([payment.paymentRequestTag, payment.lane?.number], ['till-2', 1]);
  assert.equal(request.lane?.name, 'Stall 4');
  const t = page.data[0];
  assert.deepEqual([t.paymentRequestTag, t.mandateId, t.mandatePeriod, t.lane?.name], ['till-2', 'md_7', 3, 'Front door']);
});

test('mandates: create, get, list, charges and cancel send what the API expects', async () => {
  const offer = { id: 'md_1', status: 'pending', approveUrl: 'https://app.txgold.money/m/md_1' };
  const { sent, impl } = fakeFetch([
    { status: 201, body: offer },
    { status: 200, body: { ...offer, status: 'active' } },
    { status: 200, body: { data: [offer], nextCursor: null } },
    { status: 200, body: { data: [{ periodNumber: 1, status: 'paid', paidBy: 'member' }] } },
    { status: 200, body: { ...offer, status: 'ended' } },
    { status: 200, body: { ...offer, status: 'withdrawn' } },
  ]);
  const c = client(impl);
  const created = await c.mandates.create({ accountId: '1000002', amount: '10.00', periodMonths: 1, memo: 'Gold club', tag: 'club' });
  await c.mandates.get('md_1');
  await c.mandates.list('1000002', { status: 'active', tag: 'club' });
  const charges = await c.mandates.charges('md_1');
  await c.mandates.cancel('md_1', 'Our dues are changing.');
  await c.mandates.cancel('md_1');

  assert.equal(created.approveUrl, offer.approveUrl);
  assert.deepEqual(JSON.parse(Buffer.from(sent[0].body).toString('utf8')),
    { accountId: '1000002', amount: '10.00', periodMonths: 1, memo: 'Gold club', tag: 'club' });
  assert.equal(sent[0].url.pathname, '/v1/mandates');
  assert.equal(sent[1].url.pathname, '/v1/mandates/md_1');
  assert.equal(sent[2].url.search, '?accountId=1000002&status=active&tag=club');
  assert.equal(sent[3].url.pathname, '/v1/mandates/md_1/charges');
  assert.equal(charges[0].paidBy, 'member');
  assert.equal(sent[4].url.pathname, '/v1/mandates/md_1/cancel');
  assert.deepEqual(JSON.parse(Buffer.from(sent[4].body).toString('utf8')), { message: 'Our dues are changing.' });
  assert.equal(sent[5].body.length, 0); // no message, no body
  sent.forEach(assertSigned);
});

test('lanes: list returns the lanes', async () => {
  const { sent, impl } = fakeFetch([{ status: 200, body: { data: [{ number: 1, displayNumber: '1000002-00001', name: 'Front' }] } }]);
  const lanes = await client(impl).lanes.list('1000002');
  assert.equal(sent[0].url.href, 'https://api.test/v1/lanes?accountId=1000002');
  assert.equal(lanes[0].displayNumber, '1000002-00001');
});

test('sandbox: approveMandate, chargeNow and customers', async () => {
  const { sent, impl } = fakeFetch([
    { status: 200, body: { id: 'md_1', status: 'active' } },
    { status: 200, body: { id: 'md_1', status: 'active' } },
    { status: 200, body: { outcome: 'paid', periodNumber: 2, mandate: { id: 'md_1' } } },
    { status: 200, body: { outcome: 'failed', failureReason: 'insufficient_balance', mandate: { id: 'md_1', status: 'past_due' } } },
    { status: 200, body: { data: [{ id: '1000009', accountName: 'AcmeSandbox-Customer1', balance: '50.00' }] } },
  ]);
  const s = client(impl).sandbox;
  await s.approveMandate('md_1');
  await s.approveMandate('md_1', { payerAccountId: '1000009' });
  const paid = await s.chargeNow('md_1');
  const failed = await s.chargeNow('md_1', { emptyCustomerFirst: true });
  const customers = await s.customers('1000002');

  assert.equal(sent[0].url.pathname, '/v1/sandbox/mandates/md_1/approve');
  assert.equal(sent[0].body.length, 0);
  assert.deepEqual(JSON.parse(Buffer.from(sent[1].body).toString('utf8')), { payerAccountId: '1000009' });
  assert.equal(sent[2].url.pathname, '/v1/sandbox/mandates/md_1/charge-now');
  assert.equal(sent[2].body.length, 0);
  assert.deepEqual(JSON.parse(Buffer.from(sent[3].body).toString('utf8')), { emptyCustomerFirst: true });
  assert.deepEqual([paid.outcome, failed.mandate.status], ['paid', 'past_due']);
  assert.equal(sent[4].url.href, 'https://api.test/v1/sandbox/customers?accountId=1000002');
  assert.equal(customers[0].accountName, 'AcmeSandbox-Customer1');
});
