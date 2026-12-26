import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildInvoice, type InvoiceInput } from '../src/build.js';
import { canonicalize, canonicalizeDocument, toJsonText } from '../src/canonical.js';
import { documentDigest, signDocument } from '../src/sign.js';
import { validateDocument } from '../src/validate.js';
import { Dec } from '../src/amount.js';
import { EtaClient, EtaError } from '../src/client.js';
import { createServer, type Server } from 'node:http';

export const sampleInvoice = (overrides: Partial<InvoiceInput> = {}): InvoiceInput => ({
  issuer: {
    id: '10201020102',
    name: 'مطعم النيل',
    address: {
      branchId: '0',
      country: 'EG',
      governate: 'Giza',
      regionCity: 'Dokki',
      street: '15 Shahab St',
      buildingNumber: '15',
    },
  },
  receiver: { id: '20000000001', name: 'Walk-in customer', type: 'P' },
  dateTimeIssued: '2026-12-26T11:00:00Z',
  taxpayerActivityCode: '5610',
  internalId: 'INV-1042',
  lines: [
    { description: 'كشري كبير', itemCode: 'EG-0001', quantity: 2, unitPrice: 45 },
    { description: 'عصير مانجو', itemCode: 'EG-0002', quantity: 1, unitPrice: 35, discount: 10 },
  ],
  ...overrides,
});

test('invoice totals follow ETA arithmetic', () => {
  const doc = buildInvoice(sampleInvoice());
  // Line 1: 2 × 45 = 90, VAT 14% = 12.60, total 102.60
  assert.equal(doc.invoiceLines[0].salesTotal.text, '90.00000');
  assert.equal(doc.invoiceLines[0].taxableItems?.[0].amount.text, '12.60000');
  assert.equal(doc.invoiceLines[0].total.text, '102.60000');
  // Line 2: 35 − 10% = 31.50, VAT 14% = 4.41, total 35.91
  assert.equal(doc.invoiceLines[1].netTotal.text, '31.50000');
  assert.equal(doc.invoiceLines[1].total.text, '35.91000');
  assert.equal(doc.totalSalesAmount.text, '125.00000');
  assert.equal(doc.totalDiscountAmount.text, '3.50000');
  assert.equal(doc.netAmount.text, '121.50000');
  assert.equal(doc.taxTotals[0].amount.text, '17.01000');
  assert.equal(doc.totalAmount.text, '138.51000');
});

test('a valid invoice passes wasl validation', () => {
  const doc = buildInvoice(sampleInvoice());
  assert.deepEqual(validateDocument(doc), []);
});

test('validation catches tampered arithmetic', () => {
  const doc = buildInvoice(sampleInvoice());
  const broken = { ...doc, totalAmount: Dec.of(100) };
  const issues = validateDocument(broken);
  assert.ok(issues.some((i) => i.field === 'totalAmount'), JSON.stringify(issues));
});

test('validation rejects a future issue date and a missing branch code', () => {
  const future = buildInvoice(sampleInvoice({ dateTimeIssued: new Date(Date.now() + 86_400_000) }));
  assert.ok(validateDocument(future).some((i) => i.field === 'dateTimeIssued'));

  const noBranch = buildInvoice(
    sampleInvoice({ issuer: { id: '1', name: 'x', address: { country: 'EG', governate: 'G', regionCity: 'R', street: 's', buildingNumber: '1' } } }),
  );
  assert.ok(validateDocument(noBranch).some((i) => i.field === 'issuer.address.branchId'));
});

test('canonical form upper-cases names, quotes values and repeats array names', () => {
  const text = canonicalize({ a: 'x', nested: { b: Dec.fromText('0.0') }, list: [1, 2] });
  assert.equal(text, '"A""x""NESTED""B""0.0""LIST""LIST""1""LIST""2"');
});

test('the signature block is left out of the signed content', () => {
  const doc = buildInvoice(sampleInvoice());
  const withSignature = { ...doc, signatures: [{ type: 'I' as const, value: 'abc' }] };
  assert.equal(canonicalizeDocument(doc), canonicalizeDocument(withSignature));
});

test('the canonical form keeps the amount text that goes on the wire', () => {
  const doc = buildInvoice(sampleInvoice());
  assert.ok(canonicalizeDocument(doc).includes('"TOTALSALESAMOUNT""125.00000"'));
  assert.ok(toJsonText(doc).includes('"totalSalesAmount": 125.00000'));
});

test('signing adds a base64 CAdES value and changes with the document', async () => {
  const doc = buildInvoice(sampleInvoice());
  const signer = { sign: async (digest: Uint8Array) => new Uint8Array([...digest, 1, 2, 3]) };
  const signed = await signDocument(doc, signer);
  assert.equal(signed.signatures?.length, 1);
  assert.equal(signed.signatures?.[0].type, 'I');
  assert.ok((signed.signatures?.[0].value.length ?? 0) > 20);

  const other = buildInvoice(sampleInvoice({ internalId: 'INV-1043' }));
  assert.notDeepEqual(documentDigest(doc), documentDigest(other));
  assert.deepEqual(documentDigest(doc), documentDigest(buildInvoice(sampleInvoice())));
});

test('client gets a token, submits with it and maps ETA errors', async () => {
  const calls: { method?: string; url?: string; headers: Record<string, string>; body?: string }[] = [];
  const server: Server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      calls.push({ method: req.method, url: req.url, headers: req.headers as Record<string, string>, body });
      if (req.url === '/connect/token') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ access_token: 'tok-1', expires_in: 3600 }));
        return;
      }
      if (req.url === '/api/v1/documentsubmissions') {
        res.writeHead(202, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ submissionId: 'SUB-1', acceptedDocuments: [{ uuid: 'U-1', internalId: 'INV-1042' }] }));
        return;
      }
      if (req.url?.startsWith('/api/v1/documents/BAD/details')) {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { code: 'BadRequest', message: 'Document not found' } }));
        return;
      }
      res.writeHead(404);
      res.end('{}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  const client = new EtaClient({
    environment: 'preprod',
    clientId: 'cid',
    clientSecret: 'secret',
    identityUrl: `http://127.0.0.1:${port}`,
    apiUrl: `http://127.0.0.1:${port}`,
  });

  const doc = await signDocument(buildInvoice(sampleInvoice()), { sign: async () => new Uint8Array([1, 2, 3]) });
  const result = await client.submit([doc]);
  assert.equal(result.submissionId, 'SUB-1');

  const tokenCall = calls.find((c) => c.url === '/connect/token');
  assert.equal(tokenCall?.body, 'grant_type=client_credentials');
  assert.equal(tokenCall?.headers.authorization, `Basic ${Buffer.from('cid:secret').toString('base64')}`);

  const submitCall = calls.find((c) => c.url === '/api/v1/documentsubmissions');
  assert.equal(submitCall?.headers.authorization, 'Bearer tok-1');
  assert.ok(submitCall?.body?.startsWith('{"documents":'));
  assert.ok(submitCall?.body?.includes('"internalId": "INV-1042"'));
  assert.ok(submitCall?.body?.includes('"totalAmount": 138.51000'));

  await assert.rejects(
    () => client.getDocumentDetails('BAD'),
    (error: unknown) => error instanceof EtaError && error.status === 400 && error.code === 'BadRequest',
  );

  // A second call reuses the cached token.
  const before = calls.filter((c) => c.url === '/connect/token').length;
  await assert.rejects(() => client.getDocumentDetails('U-1'));
  assert.equal(calls.filter((c) => c.url === '/connect/token').length, before);

  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('submitting an unsigned document is refused before it leaves the process', async () => {
  const client = new EtaClient({ environment: 'preprod', clientId: 'a', clientSecret: 'b' });
  await assert.rejects(() => client.submit([buildInvoice(sampleInvoice())]), /no signature/);
});
