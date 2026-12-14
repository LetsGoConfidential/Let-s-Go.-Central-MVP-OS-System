import { LockKeyhole, ShieldCheck } from "lucide-react";
import { saveEmployeeBankDetails } from "./actions";
import type { EmployeeBankDetails } from "@/lib/security/employee-bank-details";

type MemberOption = { id: string; name: string; department: string | null };

export function BankDetailsPanel({
  organizationId,
  memberId,
  employeeName,
  members,
  canManage,
  configured,
  details,
  lastFour,
  saved,
  error,
}: {
  organizationId: string;
  memberId: string;
  employeeName: string;
  members: MemberOption[];
  canManage: boolean;
  configured: boolean;
  details: EmployeeBankDetails | null;
  lastFour: string | null;
  saved: boolean;
  error?: string;
}) {
  const errorMessage = error === "invalid" ? "Check the name, bank, account number, routing code, and UPI ID."
    : error === "forbidden" ? "Your role does not have payroll permission to update bank details."
      : error === "encryption" ? "Bank details encryption is not configured for this app. The record was not saved."
        : error ? "Bank details could not be saved. Confirm the employee is active and try again."
          : null;

  return <section className="card bank-details-panel" aria-labelledby="bank-details-title">
    <div className="leads-heading bank-details-heading">
      <div>
        <div className="eyebrow">PRIVATE · ENCRYPTED</div>
        <h2 id="bank-details-title">Employee bank details</h2>
        <p>{canManage ? "Payroll authorized roles can securely manage payment details for an active team member." : "Your saved payout details are visible only to you and payroll authorized roles."}</p>
      </div>
      <span className="bank-security-badge"><LockKeyhole size={15}/> AES-256-GCM</span>
    </div>

    {saved && <div className="success-banner" role="status">Bank details saved securely for {employeeName}.</div>}
    {errorMessage && <div className="auth-error" role="alert">{errorMessage}</div>}
    {!configured && <div className="data-note bank-key-note"><ShieldCheck size={16}/> Encryption key is missing in this app environment. Configure <code>EMPLOYEE_BANK_DETAILS_ENCRYPTION_KEY</code> before viewing or saving bank details.</div>}
    {lastFour && !details && <div className="auth-error" role="status">A bank record exists, but this app could not decrypt it. Ask the deployment administrator to verify the encryption key before changing or replacing the record.</div>}

    {canManage && <form method="get" className="bank-employee-picker">
      <input type="hidden" name="organization" value={organizationId}/>
      <label htmlFor="bank-member">Team member</label>
      <select id="bank-member" name="bank_member" defaultValue={memberId}>
        {members.map((member) => <option key={member.id} value={member.id}>{member.name}{member.department ? ` · ${member.department}` : ""}</option>)}
      </select>
      <button type="submit">View employee</button>
    </form>}

    <div className="bank-employee-caption">{employeeName}{lastFour ? ` · account ending ${lastFour}` : " · no account details on file"}</div>

    {details && <dl className="bank-details-summary">
      <div><dt>Account holder</dt><dd>{details.accountHolder}</dd></div>
      <div><dt>Bank</dt><dd>{details.bankName}</dd></div>
      <div><dt>Account number</dt><dd>•••• •••• {lastFour}</dd></div>
      <div><dt>IFSC / routing code</dt><dd>{details.routingCode}</dd></div>
      {details.upiId && <div><dt>UPI ID</dt><dd>{details.upiId}</dd></div>}
    </dl>}

    {canManage && configured && <details className="bank-edit-disclosure">
      <summary>{details ? "Edit bank details" : "Add bank details"}</summary>
      <form action={saveEmployeeBankDetails} className="lead-form bank-details-form" autoComplete="off">
        <input type="hidden" name="organization_id" value={organizationId}/>
        <input type="hidden" name="member_id" value={memberId}/>
        <label>Account holder name<input name="account_holder" maxLength={120} minLength={2} defaultValue={details?.accountHolder ?? ""} required autoComplete="off"/></label>
        <label>Bank name<input name="bank_name" maxLength={120} minLength={2} defaultValue={details?.bankName ?? ""} required autoComplete="off"/></label>
        <label>Account number<input name="account_number" inputMode="text" maxLength={38} defaultValue={details?.accountNumber ?? ""} required autoComplete="new-password"/></label>
        <label>IFSC / routing code<input name="routing_code" maxLength={24} minLength={3} defaultValue={details?.routingCode ?? ""} required autoComplete="off"/></label>
        <label>UPI ID <span>(optional)</span><input name="upi_id" maxLength={120} defaultValue={details?.upiId ?? ""} placeholder="name@bank" autoComplete="off"/></label>
        <p className="data-note role-note">Encrypted before it reaches Supabase. Full account numbers are excluded from audit logs and payroll CSV exports.</p>
        <button className="primary-button" type="submit">Save bank details</button>
      </form>
    </details>}
    {!canManage && !details && !lastFour && <p className="empty-state bank-empty">No bank details have been shared with your account yet. Contact HR or the founder to add them.</p>}
    <p className="bank-privacy-note"><ShieldCheck size={14}/> Only the selected employee and payroll-authorized roles can access this record.</p>
  </section>;
}
