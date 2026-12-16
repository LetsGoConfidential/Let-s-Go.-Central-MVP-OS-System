import { WorkspaceNav } from "@/app/workspace/WorkspaceNav";
import { redirect } from "next/navigation";
import { PlugZap } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { resolveOrganizationMembership } from "@/lib/organizations/membership.mjs";
import { removeIntegration, sendSlackMessage, startSlackOAuth } from "./actions";
import DisconnectSlackForm from "./DisconnectSlackForm";
import { CrmIntakeGuide } from "./CrmIntakeGuide";

type Membership = { organization_id: string; role: string; organizations: { name: string } | { name: string }[] | null };
const catalog = [
  { key: "email", name: "Email notifications", use: "Send task assignment updates to employees" },
  { key: "google_drive", name: "Google Drive", use: "Find and share workspace documents" },
  { key: "slack", name: "Slack", use: "Send team notifications" },
  { key: "hubspot", name: "HubSpot", use: "Sync CRM accounts and deals" },
  { key: "stripe", name: "Stripe", use: "Reconcile invoice payments" },
  { key: "notion", name: "Notion", use: "Link team knowledge" },
  { key: "figma", name: "Figma", use: "Reference design projects" },
];

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ organization?: string; error?: string; removed?: string; disconnected?: string; oauth?: string; sent?: string }> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: membershipRows } = await supabase.from("org_members").select("organization_id,role,organizations(name)").eq("user_id", user.id).eq("status", "active");
  const memberships = (membershipRows ?? []) as unknown as Membership[];
  const membership = resolveOrganizationMembership(memberships, params.organization);
  if (!membership) redirect("/workspace");
  const organizationId = membership.organization_id;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const encryptionKey = process.env.INTEGRATION_ENCRYPTION_KEY_BASE64;
  let validEncryptionKey = false;
  try { validEncryptionKey = Boolean(encryptionKey && Buffer.from(encryptionKey, "base64").length === 32); } catch { validEncryptionKey = false; }
  const slackConfigured = Boolean(
    process.env.SLACK_CLIENT_ID && process.env.SLACK_CLIENT_SECRET &&
    process.env.OAUTH_STATE_SECRET && process.env.OAUTH_STATE_SECRET.length >= 32 &&
    siteUrl && validEncryptionKey
  );
  const emailConfigured = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
  const organization = Array.isArray(membership.organizations) ? membership.organizations[0] : membership.organizations;
  const [{ data: integrations }, { data: canManage }] = await Promise.all([
    supabase.from("integrations").select("id,provider,display_name,status,external_account_id,scopes,last_synced_at,created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }),
    supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "workspace.write" }),
  ]);
  const errors: Record<string, string> = { forbidden: "Your role cannot manage integrations.", remove: "Only disconnected integration records can be removed.", disconnect: "Slack could not be disconnected. Refresh the page and try again.", "oauth-config": "Slack OAuth is not configured. Add the required server environment settings before connecting.", denied: "Slack authorization was cancelled or denied.", exchange: "Slack could not complete authorization. Check the app redirect URL and OAuth settings.", store: "Slack authorized the app, but the encrypted credentials could not be saved.", config: "Server-side integration encryption or Slack credentials are not configured.", "message-invalid": "Enter a channel ID and a message of 1–4,000 characters.", "message-unavailable": "This Slack connection is not available.", "message-failed": "Slack could not deliver the message. Confirm the bot belongs to that channel and reconnect if needed." };

  return <main className="app-shell">
    <aside className="sidebar"><a className="brand" href="/workspace"><span className="brand-name">LET’S GO.</span><span className="brand-sub">CENTRAL OS</span></a><div className="org-switch"><span className="org-mark">LG</span><span className="org-copy"><b>{organization?.name ?? "Agency workspace"}</b><small>{membership.role}</small></span></div><div className="nav-caption">WORKSPACE</div><WorkspaceNav organizationId={organizationId} active="integrations"/><div className="sidebar-bottom"><div className="profile"><div className="avatar avatar-dark">{(user.email ?? "LG").slice(0, 2).toUpperCase()}</div><div><b>{user.email}</b><small>{membership.role}</small></div><form action="/auth/signout" method="post"><button className="signout-inline" aria-label="Sign out">↗</button></form></div></div></aside>
    <section className="main-area"><header className="topbar"><div className="breadcrumbs"><span>{organization?.name ?? "Agency workspace"}</span><span className="slash">/</span><b>Integrations</b><span className="live-label">Connection registry</span></div><div className="top-actions"><span className="signed-in-as">{user.email}</span></div></header><div id="main-content" tabIndex={-1} className="content-wrap">
      <section className="welcome-row"><div><div className="eyebrow">CONNECTED WORKSPACE</div><h1>Integrations</h1><p>Manage the services Let’s Go Central will connect to for your organization.</p></div></section>
      {params.error && <div className="auth-error finance-message" role="alert">{errors[params.error] ?? "The integration action could not be completed."}</div>}{params.removed && <div className="success-banner finance-message">Disconnected integration removed.</div>}{params.disconnected && <div className="success-banner finance-message">Slack is disconnected and its stored credentials were deleted.</div>}{params.sent && <div className="success-banner finance-message">Slack message sent.</div>}{params.oauth === "connected" && <div className="success-banner finance-message">Slack is connected. Its credentials are encrypted and stored server-side.</div>}{params.oauth && params.oauth !== "connected" && <div className="auth-error finance-message" role="alert">{errors[params.oauth] ?? "Slack could not be connected."}</div>}
      <div className="integration-note"><PlugZap size={18}/><span><b>{emailConfigured ? "Task email delivery is configured." : "Task email needs provider setup."}</b> {emailConfigured ? "Assignment updates are sent by the secured background worker." : "A founder or administrator must set the server-side Resend API key and verified sender address before queued assignment emails can be delivered."} {slackConfigured ? "Slack is ready for team notifications." : "Slack requires its OAuth credentials and server-side encryption key."} Google Drive, HubSpot, Stripe, Notion, and Figma remain planned until their provider flows are implemented.</span></div>
      <section className="integration-grid">{catalog.map((provider) => { const record = integrations?.find((item) => item.provider === provider.key); const isSlack = provider.key === "slack"; const isEmail = provider.key === "email"; const badge = record?.status.replaceAll("_", " ") ?? (isEmail ? emailConfigured ? "configured" : "setup required" : isSlack ? slackConfigured ? "ready to connect" : "setup required" : "planned"); const statusClass = record ? `integration-${record.status}` : isEmail ? emailConfigured ? "integration-ready" : "integration-setup-required" : isSlack ? slackConfigured ? "integration-ready" : "integration-setup-required" : "integration-planned"; return <article className="card integration-card" key={provider.key}><div className="integration-card-top"><span className="integration-icon"><PlugZap size={17}/></span><span className={`integration-status ${statusClass}`}>{badge}</span></div><h2>{record?.display_name ?? provider.name}</h2><p>{provider.use}</p><small className="integration-provider">{provider.name}{record?.scopes?.length ? ` · ${record.scopes.join(", ")}` : ""}</small>{isEmail && !emailConfigured && canManage && <p className="integration-setup-copy">Add <code>RESEND_API_KEY</code> and <code>RESEND_FROM_EMAIL</code> to the deployment environment to enable delivery.</p>}{isSlack && canManage && record?.status !== "connected" && slackConfigured && <form action={startSlackOAuth}><input type="hidden" name="organization_id" value={organizationId}/><button className="finance-action-button integration-remove" type="submit">{record?.status === "reauthorization_required" ? "Reconnect Slack" : "Connect Slack"}</button></form>}{isSlack && canManage && !slackConfigured && <p className="integration-setup-copy">Connect becomes available after the server settings are complete.</p>}{isSlack && canManage && record?.status === "connected" && <><form action={sendSlackMessage} className="slack-message-form"><input type="hidden" name="organization_id" value={organizationId}/><input type="hidden" name="integration_id" value={record.id}/><label>Channel ID<input name="channel_id" required maxLength={80} placeholder="C0123456789"/></label><label>Message<textarea name="message" required maxLength={4000} rows={3} placeholder="Share a short update with your team"/></label><button className="finance-action-button" type="submit">Send message</button><small>The app can post only to channels where its Slack bot is a member.</small></form><DisconnectSlackForm organizationId={organizationId} integrationId={record.id}/></>}{record && canManage && record.status === "disconnected" && <form action={removeIntegration}><input type="hidden" name="organization_id" value={organizationId}/><input type="hidden" name="integration_id" value={record.id}/><button className="finance-action-button integration-remove" type="submit">Remove record</button></form>}</article>; })}</section>
      <CrmIntakeGuide/>
      <footer className="footer"><span>LET’S GO. CENTRAL OS</span><span>Provider credentials are held outside browser-accessible tables.</span></footer>
    </div></section>
  </main>;
}
