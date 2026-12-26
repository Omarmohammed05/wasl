import { createHash } from 'node:crypto';
import { canonicalizeDocument } from './canonical.js';
import type { Document } from './types.js';

/**
 * Produces a CAdES-BES signature over a digest. ETA expects the issuer to sign
 * with an eSeal certificate held on a hardware token or a signing service, so
 * the library never touches a private key itself: you plug in your signer.
 */
export interface Signer {
  /** Signs the SHA-256 digest and returns the DER-encoded CAdES-BES structure. */
  sign(digest: Uint8Array): Promise<Uint8Array>;
}

/** The canonical text that gets hashed and signed. */
export function signingPayload(document: Document): string {
  return canonicalizeDocument(document, { excludeSignatures: true });
}

/** SHA-256 of the canonical document text. */
export function documentDigest(document: Document): Uint8Array {
  return new Uint8Array(createHash('sha256').update(signingPayload(document), 'utf8').digest());
}

/**
 * Signs a document and returns a copy carrying the signature. `type` is `I` for
 * the taxpayer's own signature (the usual case) and `S` when an intermediary
 * signs after the taxpayer.
 */
export async function signDocument(
  document: Document,
  signer: Signer,
  options: { type?: 'I' | 'S' } = {},
): Promise<Document> {
  const digest = documentDigest(document);
  const signature = await signer.sign(digest);
  const value = Buffer.from(signature).toString('base64');
  const type = options.type ?? 'I';
  const existing = (document.signatures ?? []).filter((s) => s.type !== type);
  return { ...document, signatures: [...existing, { type, value }] };
}
