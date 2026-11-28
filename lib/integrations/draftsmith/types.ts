/**
 * DraftSmith integration contract (brief §10.2). The rest of the system talks only to this
 * interface. A mock implementation backs development and tests; the HTTP client is wired once the
 * DraftSmith /v1 template + contract endpoints are built and confirmed (build step 9).
 */

export interface TemplateField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'money' | 'date' | 'boolean' | 'table' | 'longtext';
  required: boolean;
}

export interface DraftSmithTemplate {
  id: string;
  name: string;
  type: string;
  status: 'published' | 'draft' | 'retired';
  version: number;
  updatedAt: string;
  fields: TemplateField[];
}

export interface CreateContractRequest {
  templateId: string;
  /** Shared by every agreement in a pack so DraftSmith shows them as one pack. */
  packReference: string;
  /** dealId:version:templateId — DraftSmith must treat a repeat as the same request. */
  idempotencyKey: string;
  externalReference: { dealId: string; dealVersion: number } | { resellerId: string };
  fields: Record<string, unknown>;
  /** Special conditions passed through as schedule items, flagged for legal review. */
  legalReviewItems: string[];
}

export interface CreateContractResponse {
  contractId: string;
  status: 'generated' | 'draft';
  url?: string;
}

export type ContractEvent = 'contract.generated' | 'contract.sent' | 'contract.viewed' | 'contract.signed' | 'contract.expired' | 'contract.lapsed';

export interface WebhookPayload {
  id: string;
  event: ContractEvent;
  occurredAt: string;
  contractId: string;
  externalReference?: { dealId: string; dealVersion: number } | { resellerId: string };
}

export interface DraftSmithClient {
  listTemplates(): Promise<DraftSmithTemplate[]>;
  createContract(req: CreateContractRequest): Promise<CreateContractResponse>;
  testConnection(): Promise<{ ok: boolean; tenant?: string; error?: string }>;
}
