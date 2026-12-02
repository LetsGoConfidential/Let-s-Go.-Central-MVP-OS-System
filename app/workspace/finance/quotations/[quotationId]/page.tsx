import { notFound, redirect } from "next/navigation";
import type { CSSProperties } from "react";
import { createClient } from "@/lib/supabase/server";
import { Modal } from "@/app/ui/Modal";
import DocumentCustomFields from "../../DocumentCustomFields";
import DocumentLineItems from "../../DocumentLineItems";
import { updateQuotationDraft } from "../../actions";
import { PrintButton } from "../../invoices/[invoiceId]/print-button";
import { readFinanceTemplate } from "../../template-config";
import styles from "../../invoices/[invoiceId]/invoice.module.css";

type Quotation = {
  id: string; organization_id: string; client_id: string; quotation_number: string; status: string;
  currency: string; subtotal: number; tax: number; total: number; issue_date: string; valid_until: string;
  purchase_order_number: string; document_notes: string; document_terms: string; signature_label: string; custom_fields: unknown; document_template_snapshot: unknown;
  seller_details_snapshot: unknown; buyer_details_snapshot: unknown;
};
type LineItem = { id: string; group_name: string; description: string; quantity: number; unit: string; unit_price: number; line_total: number };
type ClientOption = { id: string; name: string; status: string };

function money(value: number, currency: string) {
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency.trim(), maximumFractionDigits: 2 }).format(value); }
  catch { return `${currency.trim()} ${value.toLocaleString("en-IN")}`; }
}
function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
}
function snapshotLines(value: unknown, fields: [string, string][]) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
  const record = value as Record<string, unknown>;
  return fields.flatMap(([key, label]) => typeof record[key] === "string" && record[key].trim() ? [`${label}: ${record[key].trim()}`] : []);
}

export default async function QuotationPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ quotationId: string }>;
  searchParams: Promise<{ organization?: string; updated?: string }>;
}) {
  const [{ quotationId }, query] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: members } = await supabase.from("org_members").select("organization_id").eq("user_id", user.id).eq("status", "active");
  const membership = (members ?? []).find((row) => row.organization_id === query.organization) ?? (members ?? [])[0];
  if (!membership) redirect("/workspace");
  const { data: canManage } = await supabase.rpc("has_org_permission", { target_org: membership.organization_id, permission_key: "finance.manage" });
  if (!canManage) redirect(`/workspace/finance?organization=${encodeURIComponent(membership.organization_id)}&error=forbidden`);
  const { data: rawQuotation } = await supabase.from("quotations").select(
    "id,organization_id,client_id,quotation_number,status,currency,subtotal,tax,total,issue_date,valid_until,purchase_order_number,document_notes,document_terms,signature_label,custom_fields,document_template_snapshot,seller_details_snapshot,buyer_details_snapshot",
  ).eq("id", quotationId).eq("organization_id", membership.organization_id).maybeSingle();
  if (!rawQuotation) notFound();
  const quotation = rawQuotation as Quotation;
  const [{ data: organization }, { data: client }, { data: rawItems }, { data: clientOptions }] = await Promise.all([
    supabase.from("organizations").select("name,legal_name").eq("id", quotation.organization_id).maybeSingle(),
    supabase.from("clients").select("name").eq("organization_id", quotation.organization_id).eq("id", quotation.client_id).maybeSingle(),
    supabase.from("quotation_items").select("id,group_name,description,quantity,unit,unit_price,line_total").eq("organization_id", quotation.organization_id).eq("quotation_id", quotation.id).order("created_at"),
    supabase.from("clients").select("id,name,status").eq("organization_id", quotation.organization_id).order("name"),
  ]);
  const lineItems = (rawItems ?? []) as LineItem[];
  const editableClients = ((clientOptions ?? []) as ClientOption[]).filter((option) => option.status === "active" || option.id === quotation.client_id);
  const customFields = Array.isArray(quotation.custom_fields) ? quotation.custom_fields.flatMap((field) => {
    if (typeof field !== "object" || field === null || !("label" in field) || !("value" in field)) return [];
    return typeof field.label === "string" && typeof field.value === "string" ? [{ label: field.label, value: field.value }] : [];
  }) : [];
  const isDraft = quotation.status === "draft";
  const template = readFinanceTemplate(quotation.document_template_snapshot);
  const templateClass = template.style === "editorial" ? styles.editorial : template.style === "formal" ? styles.formal : "";
  const sellerLines = snapshotLines(quotation.seller_details_snapshot, [["address", "Address"], ["gstin", "GSTIN"], ["pan", "PAN"], ["email", "Email"], ["phone", "Phone"]]);
  const buyerLines = snapshotLines(quotation.buyer_details_snapshot, [["address", "Address"], ["gstin", "GSTIN"], ["pan", "PAN"], ["email", "Email"], ["phone", "Phone"]]);

  return <main className={styles.page}>
    <nav className={styles.actions} aria-label="Quotation actions">
      <a href={`/workspace/finance?organization=${quotation.organization_id}`}>← Invoices & billing</a>
      {isDraft && <Modal trigger="Edit draft" title="Edit quotation draft" description="Update this quote’s client, scope, price, validity, and terms. Its saved quotation format stays attached." triggerClassName="primary-button">
        <form action={updateQuotationDraft} className="finance-form invoice-edit-form">
          <input type="hidden" name="organization_id" value={quotation.organization_id}/><input type="hidden" name="quotation_id" value={quotation.id}/>
          <label>Client<select name="client_id" required defaultValue={quotation.client_id}>{editableClients.map((option) => <option key={option.id} value={option.id}>{option.name}{option.status !== "active" ? " (inactive)" : ""}</option>)}</select></label>
          <label>Quotation number<input name="quotation_number" maxLength={40} required defaultValue={quotation.quotation_number}/></label>
          <label>Currency<input name="currency" maxLength={3} minLength={3} defaultValue={quotation.currency.trim()} required/></label>
          <label>PO / reference<input name="purchase_order_number" maxLength={60} defaultValue={quotation.purchase_order_number}/></label>
          <DocumentLineItems initialItems={lineItems}/><DocumentCustomFields initialFields={customFields}/>
          <label>Document notes<textarea name="document_notes" maxLength={2000} rows={3} defaultValue={quotation.document_notes}/></label>
          <label>Terms & conditions<textarea name="document_terms" maxLength={5000} rows={5} defaultValue={quotation.document_terms}/></label>
          <label>Signature label<input name="signature_label" maxLength={80} defaultValue={quotation.signature_label}/></label>
          <label>Tax amount<input name="tax" type="number" min="0" max="999999999999.99" step="0.01" defaultValue={quotation.tax} required/></label>
          <label>Issue date<input name="issue_date" type="date" defaultValue={quotation.issue_date} required/></label>
          <label>Valid until<input name="valid_until" type="date" defaultValue={quotation.valid_until} required/></label>
          <button className="primary-button" type="submit">Save quotation changes</button>
        </form>
      </Modal>}
      <PrintButton/>
    </nav>
    <article className={`${styles.document} ${templateClass}`} style={{ "--template-accent": template.accent } as CSSProperties}>
      {query.updated === "quotation" && <div className={styles.draftNotice} role="status">Draft quotation changes saved.</div>}
      <header className={styles.header}><div className={styles.brandBlock}><div className={styles.brand}>LET’S GO.<span>CENTRAL OS</span></div><b>{organization?.legal_name || organization?.name || "Let’s Go Digitals"}</b>{organization?.legal_name && organization.name !== organization.legal_name && <small>{organization.name}</small>}</div>
        <div className={styles.documentHeading}><span className={styles.eyebrow}>SALES DOCUMENT</span><h1>Quotation</h1><span className={`${styles.status} ${isDraft ? styles.draft : ""}`}>{quotation.status.replaceAll("_", " ")}</span>{template.name && <small className={styles.templateLabel}>{template.name}{template.version ? ` · v${template.version}` : ""}</small>}</div></header>
      {isDraft && <div className={styles.draftNotice} role="note">Draft preview · This quotation has not been sent to the client.</div>}
      <section className={styles.metaGrid} aria-label="Quotation details"><div><span>Quotation number</span><b>{quotation.quotation_number}</b></div><div><span>Issue date</span><b>{dateLabel(quotation.issue_date)}</b></div><div><span>Valid until</span><b>{dateLabel(quotation.valid_until)}</b></div>{quotation.purchase_order_number && <div><span>PO / reference</span><b>{quotation.purchase_order_number}</b></div>}</section>
      <section className={styles.parties}><div><span>FROM</span><h2>{(typeof quotation.seller_details_snapshot === "object" && quotation.seller_details_snapshot !== null && "legal_name" in quotation.seller_details_snapshot && typeof quotation.seller_details_snapshot.legal_name === "string" ? quotation.seller_details_snapshot.legal_name : "") || organization?.legal_name || organization?.name || "Let’s Go Digitals"}</h2><p className={styles.partyDetails}>{sellerLines.join("\n") || "Company billing profile is not configured."}</p></div><div><span>PREPARED FOR</span><h2>{(typeof quotation.buyer_details_snapshot === "object" && quotation.buyer_details_snapshot !== null && "billing_name" in quotation.buyer_details_snapshot && typeof quotation.buyer_details_snapshot.billing_name === "string" ? quotation.buyer_details_snapshot.billing_name : "") || client?.name || "Client"}</h2><p className={styles.partyDetails}>{buyerLines.join("\n") || "Client billing details are not configured."}</p></div></section>
      {customFields.length > 0 && <section className={styles.customFields} aria-label="Additional quotation details">{customFields.map((field, index) => <div key={`${field.label}-${index}`}><span>{field.label}</span><b>{field.value}</b></div>)}</section>}
      <section className={styles.items} aria-label="Quotation line items"><div className={styles.tableScroll}><table><thead><tr><th>Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>{lineItems.length ? lineItems.map((item) => <tr key={item.id}><td><b>{item.description}</b>{template.groupLineItems && item.group_name && <small>{item.group_name}</small>}</td><td>{Number(item.quantity).toLocaleString("en-IN")} {item.unit}</td><td>{money(Number(item.unit_price), quotation.currency)}</td><td>{money(Number(item.line_total), quotation.currency)}</td></tr>) : <tr><td colSpan={4}>No line items are available for this quotation.</td></tr>}</tbody></table></div></section>
      {(quotation.document_notes || (template.showTerms && quotation.document_terms)) && <section className={styles.notes}>{quotation.document_notes && <div><h2>Notes</h2><p>{quotation.document_notes}</p></div>}{template.showTerms && quotation.document_terms && <div><h2>Terms & conditions</h2><p>{quotation.document_terms}</p></div>}</section>}
      <section className={styles.bottom}><div className={styles.paymentNote}><span>QUOTE SUMMARY</span><p>Pricing is valid until {dateLabel(quotation.valid_until)}. Acceptance can be recorded from the billing workspace.</p></div><dl className={styles.totals}><div><dt>Subtotal</dt><dd>{money(Number(quotation.subtotal), quotation.currency)}</dd></div>{template.showTaxSummary && <div><dt>Tax</dt><dd>{money(Number(quotation.tax), quotation.currency)}</dd></div>}<div className={styles.grandTotal}><dt>Quoted total</dt><dd>{money(Number(quotation.total), quotation.currency)}</dd></div></dl></section>
      {template.showSignature && quotation.signature_label && <section className={styles.signature}><span className={styles.signatureLine}/><b>{quotation.signature_label}</b><small>Signature image is not configured.</small></section>}
      <footer className={styles.footer}><span>Prepared in Let’s Go Central · {organization?.name ?? "Agency workspace"}</span><small>This is a quotation preview, not a tax invoice.</small></footer>
    </article>
  </main>;
}
