export function parseBearer(value: string | null): string | null;
export function validateCrmLead(body: unknown, key: string | null): {
  target_org: string; request_key: string; company_name: string; contact_name: string | null;
  contact_email: string | null; contact_phone: string | null; lead_source: string;
} | null;
export function readLimitedJson(request: Request, limit?: number): Promise<unknown>;
