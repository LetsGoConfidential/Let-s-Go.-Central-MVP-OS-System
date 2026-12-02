import { notFound, redirect } from "next/navigation";
import type { CSSProperties } from "react";
import { createClient } from "@/lib/supabase/server";
import { Modal } from "@/app/ui/Modal";
import DocumentCustomFields from "../../DocumentCustomFields";
import DocumentLineItems from "../../DocumentLineItems";
import { updateInvoiceDraft } from "../../actions";
import { PrintButton } from "./print-button";
import { readFinanceTemplate } from "../../template-config";
import styles from "./invoice.module.css";

type Invoice = {
  id: string;
  organization_id: string;
  client_id: string;
  invoice_number: string;
  status: string;
  currency: string;
  subtotal: number;
  tax: number;
  total: number;
  credit_total: number;
  amount_paid: number;
  issue_date: string | null;
  due_date: string | null;
  purchase_order_number: string;
  document_notes: string;
  document_terms: string;
  signature_label: string;
  custom_fields: unknown;
  document_template_snapshot: unknown;
  seller_details_snapshot: unknown;
  buyer_details_snapshot: unknown;
};
type ClientOption = { id: string; name: string; status: string };
type LineItem = { id: string; group_name: string; description: string; quantity: number; unit: string; unit_price: number; line_total: number };

function money(value: number, currency: string) {
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency.trim(), maximumFractionDigits: 2 }).format(value); }
  catch { return `${currency.trim()} ${value.toLocaleString("en-IN")}`; }
}

function dateLabel(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
}

function snapshotLines(value: unknown, fields: [string, string][]) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
  const record = value as Record<string, unknown>;
  return fields.flatMap(([key, label]) => typeof record[key] === "string" && record[key].trim() ? [`${label}: ${record[key].trim()}`] : []);
}

export default async function InvoicePreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ invoiceId: string }>;
  searchParams: Promise<{ organization?: string; updated?: string }>;
}) {
  const [{ invoiceId }, query] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: members } = await supabase.from("org_members").select("organization_id")
    .eq("user_id", user.id).eq("status", "active");
  const memberRows = members ?? [];
  const membership = memberRows.find((row) => row.organization_id === query.organization) ?? memberRows[0];
  if (!membership) redirect("/workspace");

  const { data: hasFinanceAccess } = await supabase.rpc("has_org_permission", {
    target_org: membership.organization_id,
    permission_key: "finance.manage",
  });
  if (!hasFinanceAccess) redirect(`/workspace/finance?organization=${encodeURIComponent(membership.organization_id)}&error=forbidden`);

  const { data: rawInvoice } = await supabase.from("invoices").select(
    "id,organization_id,client_id,invoice_number,status,currency,subtotal,tax,total,credit_total,amount_paid,issue_date,due_date,purchase_order_number,document_notes,document_terms,signature_label,custom_fields,document_template_snapshot,seller_details_snapshot,buyer_details_snapshot",
  ).eq("id", invoiceId).eq("organization_id", membership.organization_id).maybeSingle();
  if (!rawInvoice) notFound();
  const invoice = rawInvoice as Invoice;

  const [{ data: organization }, { data: client }, { data: rawItems }, { data: clientOptions }] = await Promise.all([
    supabase.from("organizations").select("name,legal_name").eq("id", invoice.organization_id).maybeSingle(),
    supabase.from("clients").select("name").eq("organization_id", invoice.organization_id).eq("id", invoice.client_id).maybeSingle(),
    supabase.from("invoice_items").select("id,group_name,description,quantity,unit,unit_price,line_total")
      .eq("organization_id", invoice.organization_id).eq("invoice_id", invoice.id).order("created_at"),
    supabase.from("clients").select("id,name,status").eq("organization_id", invoice.organization_id).order("name"),
  ]);
  const editableClients = ((clientOptions ?? []) as ClientOption[]).filter((option) => option.status === "active" || option.id === invoice.client_id);
  const lineItems = (rawItems ?? []) as LineItem[];
  const customFields = Array.isArray(invoice.custom_fields) ? invoice.custom_fields.flatMap((field) => {
    if (typeof field !== "object" || field === null || !("label" in field) || !("value" in field)) return [];
    return typeof field.label === "string" && typeof field.value === "string" ? [{ label: field.label, value: field.value }] : [];
  }) : [];
  const balance = Math.max(0, Number(invoice.total) - Number(invoice.credit_total) - Number(invoice.amount_paid));
  const isDraft = invoice.status === "draft";
  const template = readFinanceTemplate(invoice.document_template_snapshot);
  const templateClass = template.style === "editorial" ? styles.editorial : template.style === "formal" ? styles.formal : "";
  const sellerLines = snapshotLines(invoice.seller_details_snapshot, [["address", "Address"], ["gstin", "GSTIN"], ["pan", "PAN"], ["email", "Email"], ["phone", "Phone"]]);
  const buyerLines = snapshotLines(invoice.buyer_details_snapshot, [["address", "Address"], ["gstin", "GSTIN"], ["pan", "PAN"], ["email", "Email"], ["phone", "Phone"]]);
  const paymentLines = snapshotLines(invoice.seller_details_snapshot, [["bank_name", "Bank"], ["account_holder", "Account holder"], ["account_number", "Account number"], ["ifsc", "IFSC"], ["upi_id", "UPI ID"], ["payment_instructions", "Instructions"]]);

  return <main className={styles.page}>
    <nav className={styles.actions} aria-label="Invoice actions">
      <a href={`/workspace/finance?organization=${invoice.organization_id}`}>← Invoices & billing</a>
      {isDraft && <Modal trigger="Edit draft" title="Edit invoice draft" description="Update this draft’s client, billing details, line items, and terms. Its saved invoice format stays attached." triggerClassName="primary-button">
        <form action={updateInvoiceDraft} className="finance-form invoice-edit-form">
          <input type="hidden" name="organization_id" value={invoice.organization_id}/>
          <input type="hidden" name="invoice_id" value={invoice.id}/>
          <label>Client<select name="client_id" required defaultValue={invoice.client_id}>{editableClients.map((clientOption) => <option key={clientOption.id} value={clientOption.id}>{clientOption.name}{clientOption.status !== "active" ? " (inactive)" : ""}</option>)}</select></label>
          <label>Invoice number<input name="invoice_number" maxLength={40} required defaultValue={invoice.invoice_number}/></label>
          <label>Currency<input name="currency" maxLength={3} minLength={3} defaultValue={invoice.currency.trim()} required/></label>
          <label>PO / reference<input name="purchase_order_number" maxLength={60} defaultValue={invoice.purchase_order_number}/></label>
          <DocumentLineItems initialItems={lineItems}/>
          <DocumentCustomFields initialFields={customFields}/>
          <label>Document notes<textarea name="document_notes" maxLength={2000} rows={3} defaultValue={invoice.document_notes}/></label>
          <label>Terms & conditions<textarea name="document_terms" maxLength={5000} rows={5} defaultValue={invoice.document_terms}/></label>
          <label>Signature label<input name="signature_label" maxLength={80} defaultValue={invoice.signature_label} placeholder="e.g. Authorised signatory"/></label>
          <label>Tax amount<input name="tax" type="number" min="0" max="999999999999.99" step="0.01" defaultValue={invoice.tax} required/></label>
          <label>Issue date<input name="issue_date" type="date" defaultValue={invoice.issue_date ?? ""} required/></label>
          <label>Due date<input name="due_date" type="date" defaultValue={invoice.due_date ?? ""} required/></label>
          <button className="primary-button" type="submit">Save invoice changes</button>
        </form>
      </Modal>}
      <PrintButton />
    </nav>
    <article className={`${styles.document} ${templateClass}`} style={{ "--template-accent": template.accent } as CSSProperties}>
      {query.updated === "invoice" && <div className={styles.draftNotice} role="status">Draft invoice changes saved.</div>}
      <header className={styles.header}>
        <div className={styles.brandBlock}>
          <div className={styles.brand}>LET’S GO.<span>CENTRAL OS</span></div>
          <b>{organization?.legal_name || organization?.name || "Let’s Go Digitals"}</b>
          {organization?.legal_name && organization.name !== organization.legal_name && <small>{organization.name}</small>}
        </div>
        <div className={styles.documentHeading}>
          <span className={styles.eyebrow}>SALES DOCUMENT</span>
          <h1>Invoice</h1>
          <span className={`${styles.status} ${isDraft ? styles.draft : ""}`}>{invoice.status.replaceAll("_", " ")}</span>
          {template.name && <small className={styles.templateLabel}>{template.name}{template.version ? ` · v${template.version}` : ""}</small>}
        </div>
      </header>

      {isDraft && <div className={styles.draftNotice} role="note">Draft preview · This document has not been issued to the client.</div>}
      {Number(invoice.tax) > 0 && <div className={styles.taxNotice} role="note">Tax is manually entered and has not been checked against GST rules. Verify the amount before issuing.</div>}

      <section className={styles.metaGrid} aria-label="Invoice details">
        <div><span>Invoice number</span><b>{invoice.invoice_number}</b></div>
        <div><span>Invoice date</span><b>{dateLabel(invoice.issue_date)}</b></div>
        <div><span>Due date</span><b>{dateLabel(invoice.due_date)}</b></div>
        {invoice.purchase_order_number && <div><span>PO / reference</span><b>{invoice.purchase_order_number}</b></div>}
      </section>

      <section className={styles.parties}>
        <div><span>FROM</span><h2>{(typeof invoice.seller_details_snapshot === "object" && invoice.seller_details_snapshot !== null && "legal_name" in invoice.seller_details_snapshot && typeof invoice.seller_details_snapshot.legal_name === "string" ? invoice.seller_details_snapshot.legal_name : "") || organization?.legal_name || organization?.name || "Let’s Go Digitals"}</h2><p className={styles.partyDetails}>{sellerLines.join("\n") || "Company billing profile is not configured."}</p></div>
        <div><span>BILL TO</span><h2>{(typeof invoice.buyer_details_snapshot === "object" && invoice.buyer_details_snapshot !== null && "billing_name" in invoice.buyer_details_snapshot && typeof invoice.buyer_details_snapshot.billing_name === "string" ? invoice.buyer_details_snapshot.billing_name : "") || client?.name || "Client"}</h2><p className={styles.partyDetails}>{buyerLines.join("\n") || "Client billing details are not configured."}</p></div>
      </section>

      {customFields.length > 0 && <section className={styles.customFields} aria-label="Additional invoice details">{customFields.map((field, index) => <div key={`${field.label}-${index}`}><span>{field.label}</span><b>{field.value}</b></div>)}</section>}

      <section className={styles.items} aria-label="Invoice line items">
        <div className={styles.tableScroll}><table>
          <thead><tr><th>Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>{lineItems.length ? lineItems.map((item) => <tr key={item.id}>
            <td><b>{item.description}</b>{template.groupLineItems && item.group_name && <small>{item.group_name}</small>}</td>
            <td>{Number(item.quantity).toLocaleString("en-IN")} {item.unit}</td>
            <td>{money(Number(item.unit_price), invoice.currency)}</td>
            <td>{money(Number(item.line_total), invoice.currency)}</td>
          </tr>) : <tr><td colSpan={4}>No line items are available for this invoice.</td></tr>}</tbody>
        </table></div>
      </section>

      {(invoice.document_notes || (template.showTerms && invoice.document_terms)) && <section className={styles.notes}>
        {invoice.document_notes && <div><h2>Notes</h2><p>{invoice.document_notes}</p></div>}
        {template.showTerms && invoice.document_terms && <div><h2>Terms & conditions</h2><p>{invoice.document_terms}</p></div>}
      </section>}

      <section className={styles.bottom}>
        <div className={styles.paymentNote}>
          <span>PAYMENT SUMMARY</span>
          <p className={styles.partyDetails}>{paymentLines.join("\n") || "Payment methods have not been configured for this workspace."}</p>
          {invoice.status === "paid" && <b>Payment recorded as paid.</b>}
        </div>
        <dl className={styles.totals}>
          <div><dt>Subtotal</dt><dd>{money(Number(invoice.subtotal), invoice.currency)}</dd></div>
          {template.showTaxSummary && <div><dt>Tax <small>(manual amount)</small></dt><dd>{money(Number(invoice.tax), invoice.currency)}</dd></div>}
          {Number(invoice.credit_total) > 0 && <div><dt>Credits</dt><dd>− {money(Number(invoice.credit_total), invoice.currency)}</dd></div>}
          <div className={styles.grandTotal}><dt>Total</dt><dd>{money(Number(invoice.total), invoice.currency)}</dd></div>
          {Number(invoice.amount_paid) > 0 && <div><dt>Amount paid</dt><dd>{money(Number(invoice.amount_paid), invoice.currency)}</dd></div>}
          <div className={styles.balance}><dt>Balance due</dt><dd>{money(balance, invoice.currency)}</dd></div>
        </dl>
      </section>

      {template.showSignature && invoice.signature_label && <section className={styles.signature}>
        <span className={styles.signatureLine} />
        <b>{invoice.signature_label}</b>
        <small>Signature image is not configured.</small>
      </section>}

      <footer className={styles.footer}>
        <span>Prepared in Let’s Go Central · {organization?.name ?? "Agency workspace"}</span>
        <small>This preview uses the financial records currently saved in the workspace. It is not a verified tax invoice.</small>
      </footer>
    </article>
  </main>;
}
