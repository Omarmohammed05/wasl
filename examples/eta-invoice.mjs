// Builds an ETA e-invoice, checks it, signs it with a stand-in signer and
// prints what would be sent. Point it at the real API by setting
// ETA_CLIENT_ID / ETA_CLIENT_SECRET and passing --submit.
//
//   node examples/eta-invoice.mjs            -> prints the JSON that would be sent
//   node examples/eta-invoice.mjs --submit   -> submits to preprod (needs credentials)
import { buildInvoice, signDocument, validateDocument, toJsonText, EtaClient } from 'wasl-eta';

const invoice = buildInvoice({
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
  taxpayerActivityCode: '5610',
  internalId: 'INV-1042',
  lines: [
    { description: 'كشري كبير', itemCode: 'EG-0001', quantity: 2, unitPrice: 45 },
    { description: 'عصير مانجو', itemCode: 'EG-0002', quantity: 1, unitPrice: 35, discount: 10 },
  ],
});

const issues = validateDocument(invoice);
if (issues.length > 0) {
  console.error('Validation failed:', issues);
  process.exit(1);
}

// A stand-in for the eSeal signer: it signs nothing, it only shows the shape.
// Replace it with your HSM or signing service before submitting for real.
const standInSigner = {
  sign: async (digest) => {
    console.log(`digest to sign: ${Buffer.from(digest).toString('hex')}`);
    return new Uint8Array([0x30, 0x00]);
  },
};

const signed = await signDocument(invoice, standInSigner);
console.log(toJsonText(signed));

if (process.argv.includes('--submit')) {
  const client = new EtaClient({
    environment: 'preprod',
    clientId: process.env.ETA_CLIENT_ID ?? '',
    clientSecret: process.env.ETA_CLIENT_SECRET ?? '',
  });
  const result = await client.submit([signed]);
  console.log('submission:', result);
}
