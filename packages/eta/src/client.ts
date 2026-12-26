import { toJsonText } from './canonical.js';
import type { Document } from './types.js';

export type Environment = 'preprod' | 'production';

export interface EtaConfig {
  environment: Environment;
  clientId: string;
  clientSecret: string;
  /** Registration number of the taxpayer, when an intermediary submits for them. */
  onBehalfOf?: string;
  /** Overrides for tests and proxies. */
  identityUrl?: string;
  apiUrl?: string;
  fetch?: typeof fetch;
}

const HOSTS: Record<Environment, { identity: string; api: string }> = {
  preprod: { identity: 'https://id.preprod.eta.gov.eg', api: 'https://api.preprod.invoicing.eta.gov.eg' },
  production: { identity: 'https://id.eta.gov.eg', api: 'https://api.invoicing.eta.gov.eg' },
};

export interface SubmissionResponse {
  submissionId: string;
  acceptedDocuments?: { uuid: string; internalId?: string; [key: string]: unknown }[];
  rejectedDocuments?: { internalId?: string; error?: unknown; [key: string]: unknown }[];
  [key: string]: unknown;
}

export interface DocumentSummary {
  uuid: string;
  internalId?: string;
  typeName?: string;
  typeVersionName?: string;
  issuerId?: string;
  receiverId?: string;
  status?: string;
  dateTimeIssued?: string;
  dateTimeReceived?: string;
  totalAmount?: number;
  [key: string]: unknown;
}

/** An error returned by the ETA identity service or the invoicing API. */
export class EtaError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: unknown;
  readonly body: string;

  constructor(message: string, init: { status: number; code?: string; details?: unknown; body?: string }) {
    super(message);
    this.name = 'EtaError';
    this.status = init.status;
    this.code = init.code;
    this.details = init.details;
    this.body = init.body ?? '';
  }
}

interface Token {
  accessToken: string;
  expiresAt: number;
}

/**
 * Client for the Egyptian Tax Authority eInvoicing API (document version 1.0).
 *
 * Tokens come from the identity service, not the API host, and are cached until
 * shortly before they expire.
 */
export class EtaClient {
  private readonly config: EtaConfig;
  private readonly identity: string;
  private readonly api: string;
  private readonly doFetch: typeof fetch;
  private token?: Token;

  constructor(config: EtaConfig) {
    const hosts = HOSTS[config.environment];
    if (!hosts) throw new Error(`Unknown environment: ${String(config.environment)}`);
    this.config = config;
    this.identity = config.identityUrl ?? hosts.identity;
    this.api = config.apiUrl ?? hosts.api;
    this.doFetch = config.fetch ?? fetch;
  }

  /** Fetches (or reuses) an access token from the identity service. */
  async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 30_000) return this.token.accessToken;

    const basic = Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString('base64');
    const headers: Record<string, string> = {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    if (this.config.onBehalfOf) headers.onbehalfof = this.config.onBehalfOf;

    const response = await this.doFetch(`${this.identity}/connect/token`, {
      method: 'POST',
      headers,
      body: 'grant_type=client_credentials',
    });
    const text = await response.text();
    if (!response.ok) throw errorFrom(response.status, text, 'Could not get an access token');
    const body = JSON.parse(text) as { access_token?: string; expires_in?: number };
    if (!body.access_token) throw new EtaError('Identity service returned no access token', { status: 200, body: text });
    this.token = {
      accessToken: body.access_token,
      expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
    };
    return this.token.accessToken;
  }

  /** Submits signed documents. ETA accepts them for processing and validates later. */
  async submit(documents: Document[]): Promise<SubmissionResponse> {
    if (documents.length === 0) throw new Error('Nothing to submit');
    for (const document of documents) {
      if (!document.signatures || document.signatures.length === 0) {
        throw new Error(`Document ${document.internalId} has no signature; call signDocument first`);
      }
    }
    const body = `{"documents": ${toJsonText(documents, 1)}}`;
    return this.request<SubmissionResponse>('POST', '/api/v1/documentsubmissions', body);
  }

  /** Processing status of a submission, including per-document results. */
  async getSubmission(submissionId: string, pageNo = 1, pageSize = 20): Promise<Record<string, unknown>> {
    return this.request('GET', `/api/v1/documentsubmissions/${submissionId}?pageNo=${pageNo}&pageSize=${pageSize}`);
  }

  /** Full details of one document, including ETA's validation results. */
  async getDocumentDetails(uuid: string): Promise<Record<string, unknown>> {
    return this.request('GET', `/api/v1/documents/${uuid}/details`);
  }

  /** The stored document as ETA kept it, in JSON. */
  async getDocument(uuid: string): Promise<Record<string, unknown>> {
    return this.request('GET', `/api/v1/documents/${uuid}/raw?format=json`);
  }

  /** The PDF printout ETA generates for a document. */
  async getDocumentPdf(uuid: string): Promise<Uint8Array> {
    const token = await this.getToken();
    const response = await this.doFetch(`${this.api}/api/v1/documents/${uuid}/pdf`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf' },
    });
    if (!response.ok) throw errorFrom(response.status, await response.text(), 'Could not download the PDF');
    return new Uint8Array(await response.arrayBuffer());
  }

  private async request<T>(method: string, path: string, body?: string): Promise<T> {
    const token = await this.getToken();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    if (body) headers['Content-Type'] = 'application/json';
    const response = await this.doFetch(`${this.api}${path}`, { method, headers, body });
    const text = await response.text();
    if (!response.ok) {
      if (response.status === 401) this.token = undefined; // the token expired; the next call gets a new one
      throw errorFrom(response.status, text, `${method} ${path} failed`);
    }
    return (text ? JSON.parse(text) : {}) as T;
  }
}

function errorFrom(status: number, body: string, fallback: string): EtaError {
  let code: string | undefined;
  let message = fallback;
  let details: unknown;
  try {
    const parsed = JSON.parse(body) as {
      error?: { code?: string; message?: string; details?: unknown };
      message?: string;
    };
    if (parsed.error) {
      code = parsed.error.code;
      message = parsed.error.message ?? fallback;
      details = parsed.error.details;
    } else if (parsed.message) {
      message = parsed.message;
    }
  } catch {
    // ETA sometimes answers with plain text or an HTML error page.
    if (body.trim()) message = `${fallback}: ${body.trim().slice(0, 300)}`;
  }
  return new EtaError(message, { status, code, details, body });
}
