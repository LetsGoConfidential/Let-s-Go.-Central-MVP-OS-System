"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isOneOf } from "@/lib/validation";
import type { Json } from "@/lib/supabase/database.types";

const paymentMethods = ["bank_transfer", "cash", "card", "cheque", "other"] as const;

async function authorizedFinanceClient(organizationId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: allowed } = await supabase.rpc("has_org_permission", {
    target_org: organizationId,
    permission_key: "finance.manage",
  });
  if (!allowed) redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&error=forbidden`);
  return supabase;
}

function fail(organizationId: string, reason = "invalid"): never {
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&error=${reason}`);
}

type DocumentLine = { group_name: string; description: string; quantity: number; unit: string; unit_price: number };
type DocumentCustomField = { label: string; value: string };

function readDocumentCustomFields(formData: FormData, organizationId: string): DocumentCustomField[] {
  let value: unknown;
  try {
    value = JSON.parse(String(formData.get("custom_fields") ?? "[]"));
  } catch {
    fail(organizationId);
  }
  if (!Array.isArray(value) || value.length > 20) fail(organizationId);
  const labels = new Set<string>();
  return value.map((entry): DocumentCustomField => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) fail(organizationId);
    const source = entry as Record<string, unknown>;
    const label = typeof source.label === "string" ? source.label.trim() : "";
    const fieldValue = typeof source.value === "string" ? source.value.trim() : "";
    const normalizedLabel = label.toLocaleLowerCase("en");
    if (label.length < 1 || label.length > 60 || fieldValue.length < 1 || fieldValue.length > 240 || labels.has(normalizedLabel)) fail(organizationId);
    labels.add(normalizedLabel);
    return { label, value: fieldValue };
  });
}

function readDocumentLines(formData: FormData, organizationId: string, tax: number): DocumentLine[] {
  let value: unknown;
  try {
    value = JSON.parse(String(formData.get("line_items") ?? ""));
  } catch {
    fail(organizationId);
  }
  if (!Array.isArray(value) || value.length < 1 || value.length > 50) fail(organizationId);
  let subtotal = 0;
  const lines = value.map((entry): DocumentLine => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) fail(organizationId);
    const source = entry as Record<string, unknown>;
    const description = typeof source.description === "string" ? source.description.trim() : "";
    const groupName = typeof source.group_name === "string" ? source.group_name.trim() : "";
    const unit = typeof source.unit === "string" ? source.unit.trim() : "unit";
    const quantity = Number(source.quantity);
    const unitPrice = Number(source.unit_price);
    if (description.length < 1 || description.length > 240 || groupName.length > 80 || unit.length < 1 || unit.length > 30
      || !Number.isFinite(quantity) || quantity <= 0 || quantity > 9999999999
      || !Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 999999999999.99
      || quantity * unitPrice > 999999999999.99) fail(organizationId);
    subtotal += quantity * unitPrice;
    if (subtotal > 999999999999.99) fail(organizationId);
    return { group_name: groupName, description, quantity, unit, unit_price: unitPrice };
  });
  if (!Number.isFinite(tax) || tax < 0 || tax > 999999999999.99 || subtotal + tax > 999999999999.99) fail(organizationId);
  return lines;
}

export async function createInvoice(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const clientId = String(formData.get("client_id") ?? "");
  const invoiceNumber = String(formData.get("invoice_number") ?? "").trim();
  const templateId = String(formData.get("document_template_id") ?? "");
  const purchaseOrderNumber = String(formData.get("purchase_order_number") ?? "").trim();
  const documentNotes = String(formData.get("document_notes") ?? "").trim();
  const documentTerms = String(formData.get("document_terms") ?? "").trim();
  const signatureLabel = String(formData.get("signature_label") ?? "").trim();
  const customFields = readDocumentCustomFields(formData, organizationId);
  const currency = String(formData.get("currency") ?? "INR").toUpperCase();
  const tax = Number(formData.get("tax") ?? 0);
  const issueDate = String(formData.get("issue_date") ?? "");
  const dueDate = String(formData.get("due_date") ?? "");
  const lines = readDocumentLines(formData, organizationId, tax);
  if (!organizationId || !clientId || invoiceNumber.length < 2 || invoiceNumber.length > 40 || purchaseOrderNumber.length > 60 || documentNotes.length > 2000 || documentTerms.length > 5000 || signatureLabel.length > 80 || !/^[A-Z]{3}$/.test(currency) || !/^\d{4}-\d{2}-\d{2}$/.test(issueDate) || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || dueDate < issueDate) fail(organizationId);

  const supabase = await authorizedFinanceClient(organizationId);
  const { error } = await supabase.rpc("create_invoice_document_from_template", {
    target_org: organizationId,
    target_client: clientId,
    new_invoice_number: invoiceNumber,
    invoice_currency: currency,
    invoice_tax: tax,
    new_issue_date: issueDate,
    new_due_date: dueDate,
    target_items: lines as unknown as Json,
    document_purchase_order: purchaseOrderNumber,
    document_custom_fields: customFields as unknown as Json,
    notes_input: documentNotes,
    terms_input: documentTerms,
    signature_label_input: signatureLabel,
    selected_template: templateId || null,
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&created=invoice`);
}

export async function saveOrganizationBillingProfile(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const legalName = String(formData.get("legal_name") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const gstin = String(formData.get("gstin") ?? "").trim().toUpperCase();
  const pan = String(formData.get("pan") ?? "").trim().toUpperCase();
  const email = String(formData.get("email") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const bankName = String(formData.get("bank_name") ?? "").trim();
  const accountHolder = String(formData.get("account_holder") ?? "").trim();
  const accountNumber = String(formData.get("account_number") ?? "").trim();
  const ifsc = String(formData.get("ifsc") ?? "").trim().toUpperCase();
  const upiId = String(formData.get("upi_id") ?? "").trim();
  const paymentInstructions = String(formData.get("payment_instructions") ?? "").trim();
  const signatureLabel = String(formData.get("signature_label") ?? "Authorised signatory").trim();
  if (!organizationId || legalName.length < 2 || legalName.length > 160 || address.length > 1000
    || gstin.length > 20 || pan.length > 20 || email.length > 254 || phone.length > 40
    || bankName.length > 120 || accountHolder.length > 160 || accountNumber.length > 40
    || ifsc.length > 20 || upiId.length > 100 || paymentInstructions.length > 1000 || signatureLabel.length > 80) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { error } = await supabase.from("organization_billing_profiles").upsert({
    organization_id: organizationId, legal_name: legalName, address, gstin, pan, email, phone,
    bank_name: bankName, account_holder: accountHolder, account_number: accountNumber, ifsc,
    upi_id: upiId, payment_instructions: paymentInstructions, signature_label: signatureLabel,
  }, { onConflict: "organization_id" });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace/finance");
  revalidatePath("/workspace/finance/billing-settings");
  redirect(`/workspace/finance/billing-settings?organization=${encodeURIComponent(organizationId)}&saved=seller`);
}

export async function saveClientBillingProfile(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const clientId = String(formData.get("client_id") ?? "");
  const billingName = String(formData.get("billing_name") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const gstin = String(formData.get("gstin") ?? "").trim().toUpperCase();
  const pan = String(formData.get("pan") ?? "").trim().toUpperCase();
  const email = String(formData.get("email") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!validUuid.test(organizationId) || !validUuid.test(clientId) || billingName.length < 2 || billingName.length > 160
    || address.length > 1000 || gstin.length > 20 || pan.length > 20 || email.length > 254 || phone.length > 40) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { error } = await supabase.from("client_billing_profiles").upsert({
    organization_id: organizationId, client_id: clientId, billing_name: billingName, address, gstin, pan, email, phone,
  }, { onConflict: "organization_id,client_id" });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace/finance");
  revalidatePath("/workspace/finance/billing-settings");
  redirect(`/workspace/finance/billing-settings?organization=${encodeURIComponent(organizationId)}&saved=client`);
}

export async function updateInvoiceDraft(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const invoiceId = String(formData.get("invoice_id") ?? "");
  const clientId = String(formData.get("client_id") ?? "");
  const invoiceNumber = String(formData.get("invoice_number") ?? "").trim();
  const purchaseOrderNumber = String(formData.get("purchase_order_number") ?? "").trim();
  const documentNotes = String(formData.get("document_notes") ?? "").trim();
  const documentTerms = String(formData.get("document_terms") ?? "").trim();
  const signatureLabel = String(formData.get("signature_label") ?? "").trim();
  const customFields = readDocumentCustomFields(formData, organizationId);
  const currency = String(formData.get("currency") ?? "INR").toUpperCase();
  const tax = Number(formData.get("tax") ?? 0);
  const issueDate = String(formData.get("issue_date") ?? "");
  const dueDate = String(formData.get("due_date") ?? "");
  const lines = readDocumentLines(formData, organizationId, tax);
  const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!organizationId || !validUuid.test(invoiceId) || !validUuid.test(clientId) || invoiceNumber.length < 2 || invoiceNumber.length > 40
    || purchaseOrderNumber.length > 60 || documentNotes.length > 2000 || documentTerms.length > 5000 || signatureLabel.length > 80
    || !/^[A-Z]{3}$/.test(currency) || !Number.isFinite(tax) || !validDate(issueDate) || !validDate(dueDate) || dueDate < issueDate) fail(organizationId);

  const supabase = await authorizedFinanceClient(organizationId);
  const { error } = await supabase.rpc("update_invoice_draft", {
    target_org: organizationId,
    target_invoice: invoiceId,
    target_client: clientId,
    new_invoice_number: invoiceNumber,
    invoice_currency: currency,
    invoice_tax: tax,
    new_issue_date: issueDate,
    new_due_date: dueDate,
    target_items: lines as unknown as Json,
    document_purchase_order: purchaseOrderNumber,
    document_custom_fields: customFields as unknown as Json,
    notes_input: documentNotes,
    terms_input: documentTerms,
    signature_label_input: signatureLabel,
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace");
  revalidatePath("/workspace/finance");
  revalidatePath(`/workspace/finance/invoices/${invoiceId}`);
  redirect(`/workspace/finance/invoices/${invoiceId}?organization=${encodeURIComponent(organizationId)}&updated=invoice`);
}

export async function updateQuotationDraft(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const quotationId = String(formData.get("quotation_id") ?? "");
  const clientId = String(formData.get("client_id") ?? "");
  const quotationNumber = String(formData.get("quotation_number") ?? "").trim();
  const purchaseOrderNumber = String(formData.get("purchase_order_number") ?? "").trim();
  const documentNotes = String(formData.get("document_notes") ?? "").trim();
  const documentTerms = String(formData.get("document_terms") ?? "").trim();
  const signatureLabel = String(formData.get("signature_label") ?? "").trim();
  const customFields = readDocumentCustomFields(formData, organizationId);
  const currency = String(formData.get("currency") ?? "INR").toUpperCase();
  const tax = Number(formData.get("tax") ?? 0);
  const issueDate = String(formData.get("issue_date") ?? "");
  const validUntil = String(formData.get("valid_until") ?? "");
  const lines = readDocumentLines(formData, organizationId, tax);
  const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!validUuid.test(organizationId) || !validUuid.test(quotationId) || !validUuid.test(clientId)
    || quotationNumber.length < 2 || quotationNumber.length > 40 || purchaseOrderNumber.length > 60
    || documentNotes.length > 2000 || documentTerms.length > 5000 || signatureLabel.length > 80
    || !/^[A-Z]{3}$/.test(currency) || !Number.isFinite(tax) || !validDate(issueDate) || !validDate(validUntil) || validUntil < issueDate) fail(organizationId);

  const supabase = await authorizedFinanceClient(organizationId);
  const { error } = await supabase.rpc("update_quotation_draft", {
    target_org: organizationId,
    target_quotation: quotationId,
    target_client: clientId,
    new_quotation_number: quotationNumber,
    quote_currency: currency,
    quote_tax: tax,
    quote_issue_date: issueDate,
    quote_valid_until: validUntil,
    target_items: lines as unknown as Json,
    document_purchase_order: purchaseOrderNumber,
    document_custom_fields: customFields as unknown as Json,
    notes_input: documentNotes,
    terms_input: documentTerms,
    signature_label_input: signatureLabel,
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace");
  revalidatePath("/workspace/finance");
  revalidatePath(`/workspace/finance/quotations/${quotationId}`);
  redirect(`/workspace/finance/quotations/${quotationId}?organization=${encodeURIComponent(organizationId)}&updated=quotation`);
}

export async function createQuotation(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const clientId = String(formData.get("client_id") ?? "");
  const quotationNumber = String(formData.get("quotation_number") ?? "").trim();
  const templateId = String(formData.get("document_template_id") ?? "");
  const purchaseOrderNumber = String(formData.get("purchase_order_number") ?? "").trim();
  const documentNotes = String(formData.get("document_notes") ?? "").trim();
  const documentTerms = String(formData.get("document_terms") ?? "").trim();
  const signatureLabel = String(formData.get("signature_label") ?? "").trim();
  const customFields = readDocumentCustomFields(formData, organizationId);
  const currency = String(formData.get("currency") ?? "INR").toUpperCase();
  const tax = Number(formData.get("tax") ?? 0);
  const issueDate = String(formData.get("issue_date") ?? "");
  const validUntil = String(formData.get("valid_until") ?? "");
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const lines = readDocumentLines(formData, organizationId, tax);
  if (!organizationId || !clientId || quotationNumber.length < 2 || quotationNumber.length > 40 || purchaseOrderNumber.length > 60 || documentNotes.length > 2000 || documentTerms.length > 5000 || signatureLabel.length > 80
    || !/^[A-Z]{3}$/.test(currency) || !datePattern.test(issueDate)
    || !datePattern.test(validUntil) || validUntil < issueDate) fail(organizationId);

  const supabase = await authorizedFinanceClient(organizationId);
  const { error } = await supabase.rpc("create_quotation_document_from_template", {
    target_org: organizationId,
    target_client: clientId,
    new_quotation_number: quotationNumber,
    quote_currency: currency,
    quote_tax: tax,
    quote_issue_date: issueDate,
    quote_valid_until: validUntil,
    target_items: lines as unknown as Json,
    document_purchase_order: purchaseOrderNumber,
    document_custom_fields: customFields as unknown as Json,
    notes_input: documentNotes,
    terms_input: documentTerms,
    signature_label_input: signatureLabel,
    selected_template: templateId || null,
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&created=quotation`);
}

export async function createFinanceTemplateVersion(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const sourceTemplate = String(formData.get("source_template_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const accent = String(formData.get("accent") ?? "");
  const style = String(formData.get("style") ?? "clean");
  const validIds = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const validColors = ["#3474F5", "#7258D8", "#17A47B", "#E39A2E", "#192230"];
  if (!organizationId || !validIds.test(sourceTemplate) || name.length < 2 || name.length > 100
    || !validColors.includes(accent) || !["clean", "editorial", "formal"].includes(style)) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { error } = await supabase.rpc("create_finance_template_version", {
    target_org: organizationId,
    source_template: sourceTemplate,
    template_name: name,
    accent_color: accent,
    template_style: style,
    group_line_items: formData.get("group_line_items") === "on",
    show_tax: formData.get("show_tax") === "on",
    show_signature: formData.get("show_signature") === "on",
    show_terms: formData.get("show_terms") === "on",
    set_as_default: formData.get("set_as_default") === "on",
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace/finance");
  revalidatePath("/workspace/finance/templates");
  redirect(`/workspace/finance/templates?organization=${encodeURIComponent(organizationId)}&created=template`);
}

export async function transitionQuotation(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const quotationId = String(formData.get("quotation_id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!organizationId || !quotationId || !["send", "accept", "decline"].includes(decision)) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { error } = await supabase.rpc("transition_quotation", {
    target_org: organizationId,
    target_quote: quotationId,
    decision,
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&updated=quotation_${decision}`);
}

export async function convertQuotationToInvoice(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const quotationId = String(formData.get("quotation_id") ?? "");
  const invoiceNumber = String(formData.get("invoice_number") ?? "").trim();
  const issueDate = String(formData.get("issue_date") ?? "");
  const dueDate = String(formData.get("due_date") ?? "");
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!organizationId || !quotationId || invoiceNumber.length < 2 || invoiceNumber.length > 40
    || !datePattern.test(issueDate) || !datePattern.test(dueDate) || dueDate < issueDate) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { error } = await supabase.rpc("convert_quotation_to_invoice", {
    target_org: organizationId,
    target_quote: quotationId,
    new_invoice_number: invoiceNumber,
    new_issue_date: issueDate,
    new_due_date: dueDate,
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&created=invoice`);
}

export async function markInvoiceSent(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const invoiceId = String(formData.get("invoice_id") ?? "");
  if (!organizationId || !invoiceId) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { data: updatedInvoice, error } = await supabase.from("invoices").update({ status: "sent" })
    .eq("id", invoiceId).eq("organization_id", organizationId).eq("status", "draft").select("id").maybeSingle();
  if (error || !updatedInvoice) fail(organizationId, "save");
  revalidatePath("/workspace");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&updated=invoice`);
}

export async function recordPayment(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const invoiceId = String(formData.get("invoice_id") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  const method = String(formData.get("method") ?? "other");
  if (!organizationId || !invoiceId || !Number.isFinite(amount) || amount <= 0 || amount > 999999999999.99 || !isOneOf(paymentMethods, method)) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { data: { user } } = await supabase.auth.getUser();
  const { data: invoice, error: invoiceError } = await supabase.from("invoices").select("id,total,credit_total,amount_paid,currency,status").eq("id", invoiceId).eq("organization_id", organizationId).maybeSingle();
  if (invoiceError || !invoice || ["draft", "void"].includes(invoice.status) || amount > Number(invoice.total) - Number(invoice.credit_total) - Number(invoice.amount_paid)) fail(organizationId);
  const { error } = await supabase.from("invoice_payments").insert({
    organization_id: organizationId,
    invoice_id: invoiceId,
    amount,
    currency: invoice.currency,
    method,
    recorded_by: user?.id,
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&created=payment`);
}

export async function createCreditNote(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const invoiceId = String(formData.get("invoice_id") ?? "");
  const creditNumber = String(formData.get("credit_number") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const amount = Number(formData.get("amount") ?? 0);
  if (!organizationId || !invoiceId || creditNumber.length < 2 || creditNumber.length > 40 || reason.length < 2 || reason.length > 240 || !Number.isFinite(amount) || amount <= 0 || amount > 999999999999.99) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("create_invoice_credit", {
    target_org: organizationId,
    target_invoice: invoiceId,
    new_credit_number: creditNumber,
    credit_amount: amount,
    credit_reason: reason,
    actor_id: user.id,
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&created=credit`);
}

export async function createInvoiceRefund(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const invoiceId = String(formData.get("invoice_id") ?? "");
  const paymentId = String(formData.get("payment_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const amount = Number(formData.get("amount") ?? 0);
  if (!organizationId || !invoiceId || !paymentId || reason.length < 2 || reason.length > 240 || !Number.isFinite(amount) || amount <= 0 || amount > 999999999999.99) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("create_invoice_refund", {
    target_org: organizationId,
    target_invoice: invoiceId,
    target_payment: paymentId,
    refund_amount: amount,
    refund_reason: reason,
    actor_id: user.id,
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&created=refund`);
}

export async function createExpense(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const description = String(formData.get("description") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim();
  const amount = Number(formData.get("amount") ?? 0);
  const spentOn = String(formData.get("spent_on") ?? "");
  const currency = String(formData.get("currency") ?? "INR").toUpperCase();
  if (!organizationId || description.length < 2 || description.length > 180 || category.length < 2 || category.length > 60 || !Number.isFinite(amount) || amount <= 0 || amount > 999999999999.99 || !/^[A-Z]{3}$/.test(currency) || (spentOn && !/^\d{4}-\d{2}-\d{2}$/.test(spentOn))) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase.from("expenses").insert({
    organization_id: organizationId,
    description,
    category,
    amount,
    currency,
    ...(spentOn ? { spent_on: spentOn } : {}),
    ...(user ? { created_by: user.id } : {}),
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&created=expense`);
}

export async function updateExpense(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const expenseId = String(formData.get("expense_id") ?? "");
  const description = String(formData.get("description") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim();
  const amount = Number(formData.get("amount") ?? 0);
  const spentOn = String(formData.get("spent_on") ?? "");
  const currency = String(formData.get("currency") ?? "INR").toUpperCase();
  const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(spentOn) && Number.isFinite(Date.parse(`${spentOn}T00:00:00Z`)) && new Date(`${spentOn}T00:00:00Z`).toISOString().slice(0, 10) === spentOn;
  if (!validUuid.test(organizationId) || !validUuid.test(expenseId) || description.length < 2 || description.length > 180
    || category.length < 2 || category.length > 60 || !Number.isFinite(amount) || amount <= 0 || amount > 999999999999.99
    || !/^[A-Z]{3}$/.test(currency) || !validDate) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { data: updated, error } = await supabase.from("expenses").update({ description, category, amount, currency, spent_on: spentOn })
    .eq("id", expenseId).eq("organization_id", organizationId).select("id").maybeSingle();
  if (error || !updated) fail(organizationId, "save");
  revalidatePath("/workspace");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&updated=expense`);
}

export async function createRecurringInvoiceSchedule(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const invoiceId = String(formData.get("source_invoice_id") ?? "");
  const cadence = String(formData.get("cadence") ?? "");
  const firstRun = String(formData.get("first_invoice_on") ?? "");
  const endsOn = String(formData.get("ends_on") ?? "");
  const prefix = String(formData.get("invoice_prefix") ?? "").trim();
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!uuidPattern.test(organizationId) || !uuidPattern.test(invoiceId)
    || !["monthly", "quarterly", "yearly"].includes(cadence)
    || !datePattern.test(firstRun) || (endsOn && (!datePattern.test(endsOn) || endsOn < firstRun))
    || !/^[A-Za-z0-9-]{2,20}$/.test(prefix)) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { error } = await supabase.rpc("create_recurring_invoice_schedule", {
    target_org: organizationId,
    source_invoice: invoiceId,
    invoice_cadence: cadence,
    first_run: firstRun,
    end_on: endsOn || null,
    number_prefix: prefix,
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&created=recurring`);
}

export async function generateRecurringInvoiceDrafts(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  if (!organizationId) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { data: organization } = await supabase.from("organizations").select("timezone").eq("id", organizationId).maybeSingle();
  const throughDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: organization?.timezone || "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const { data, error } = await supabase.rpc("generate_due_recurring_invoice_drafts", {
    target_org: organizationId,
    through_date: throughDate,
    batch_limit: 50,
  });
  if (error) fail(organizationId, "save");
  revalidatePath("/workspace");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&generated=${Math.max(0, Number(data ?? 0))}`);
}

export async function setRecurringInvoiceScheduleStatus(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const scheduleId = String(formData.get("schedule_id") ?? "");
  const status = String(formData.get("status") ?? "");
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(organizationId) || !uuidPattern.test(scheduleId) || !["active", "paused"].includes(status)) fail(organizationId);
  const supabase = await authorizedFinanceClient(organizationId);
  const { data, error } = await supabase.rpc("set_recurring_invoice_schedule_status", {
    target_org: organizationId,
    target_schedule: scheduleId,
    new_status: status,
  });
  if (error || !data) fail(organizationId, "save");
  revalidatePath("/workspace/finance");
  redirect(`/workspace/finance?organization=${encodeURIComponent(organizationId)}&updated=recurring`);
}
