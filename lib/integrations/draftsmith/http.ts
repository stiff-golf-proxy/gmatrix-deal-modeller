import type { CreateContractRequest, CreateContractResponse, DraftSmithClient, DraftSmithTemplate } from './types';

/**
 * Live client for the G Matrix DraftSmith tenant. Implements the contract in docs/draftsmith-api.md,
 * to be confirmed against DraftSmith's published API before switching DRAFTSMITH_MODE to `live`.
 * The tenant API key never leaves the server.
 */
export class HttpDraftSmithClient implements DraftSmithClient {
  constructor(
    private baseUrl: string,
    private apiKey: string,
  ) {}

  private async call<T>(path: string, init: RequestInit & { idempotencyKey?: string } = {}): Promise<T> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(init.idempotencyKey ? { 'Idempotency-Key': init.idempotencyKey } : {}),
      },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      const err = new Error(`DraftSmith ${res.status}: ${body.slice(0, 300)}`) as Error & { status: number };
      err.status = res.status;
      throw err;
    }
    return (await res.json()) as T;
  }

  async listTemplates() {
    const r = await this.call<{ data: DraftSmithTemplate[] }>('/v1/templates?include=fields');
    return r.data;
  }

  async createContract(req: CreateContractRequest) {
    return this.call<CreateContractResponse>('/v1/contracts', { method: 'POST', body: JSON.stringify(req), idempotencyKey: req.idempotencyKey });
  }

  async testConnection() {
    try {
      const r = await this.call<{ tenant: { name: string } }>('/v1/me');
      return { ok: true, tenant: r.tenant.name };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }
}
