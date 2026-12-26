# wasl-eta

Egyptian Tax Authority e-invoice client: build, validate, canonicalize, sign and submit documents (eInvoicing document version 1.0).

```ts
import { buildInvoice, signDocument, EtaClient } from 'wasl-eta';

const invoice = buildInvoice({
  issuer: { id: '10201020102', name: 'مطعم النيل', address: { branchId: '0', country: 'EG', governate: 'Giza', regionCity: 'Dokki', street: '15 Shahab St', buildingNumber: '15' } },
  receiver: { id: '20000000001', name: 'Walk-in customer', type: 'P' },
  taxpayerActivityCode: '5610',
  internalId: 'INV-1042',
  lines: [{ description: 'كشري كبير', itemCode: 'EG-0001', quantity: 2, unitPrice: 45 }],
});

const signed = await signDocument(invoice, { sign: async (digest) => yourCadesBesSigner(digest) });
const client = new EtaClient({ environment: 'preprod', clientId, clientSecret });
const result = await client.submit([signed]);
```

Totals follow ETA's validation equations, the canonical form follows ETA's serialization algorithm (amount text preserved through to the signature), and the client handles tokens, submission, status, document retrieval and typed errors. Your eSeal certificate stays with your signer; the library never holds a private key.

Full documentation, including what is verified and what is not: see the [repository README](../../README.md) ([العربية](../../README.ar.md)).

MIT.
