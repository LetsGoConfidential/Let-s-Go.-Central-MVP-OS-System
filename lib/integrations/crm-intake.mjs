const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const requestKey = /^[A-Za-z0-9._:-]{8,120}$/;
const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseBearer(value) {
  const match = /^Bearer ([A-Za-z0-9._~-]{16,8192})$/i.exec(value ?? "");
  return match?.[1] ?? null;
}

export function validateCrmLead(body, key) {
  if (!body || typeof body !== "object" || Array.isArray(body) || !requestKey.test(key ?? "")) return null;
  const allowed = ["organization_id", "company_name", "contact_name", "email", "phone", "source"];
  if (Object.keys(body).some((field) => !allowed.includes(field))) return null;
  const limits = { organization_id: 36, company_name: 160, contact_name: 120, email: 254, phone: 40, source: 80 };
  for (const [field, limit] of Object.entries(limits)) {
    if (body[field] != null && (typeof body[field] !== "string" || body[field].length > limit)) return null;
  }
  const clean = (field) => body[field]?.trim() || null;
  const organization = clean("organization_id");
  const company = clean("company_name");
  const contactEmail = clean("email");
  if (!organization || !uuid.test(organization) || !company || company.length < 2 || (contactEmail && !email.test(contactEmail))) return null;
  return { target_org: organization, request_key: key, company_name: company, contact_name: clean("contact_name"),
    contact_email: contactEmail?.toLowerCase() ?? null, contact_phone: clean("phone"), lead_source: clean("source") ?? "CRM API" };
}

export async function readLimitedJson(request, limit = 8192) {
  if (!request.body) throw new Error("Invalid body");
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new Error("Body too large"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}
