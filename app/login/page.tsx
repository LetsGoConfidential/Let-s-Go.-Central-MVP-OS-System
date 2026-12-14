import Link from "next/link";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import styles from "./login.module.css";
import { requestPasswordReset, signIn } from "./actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; reset?: string; next?: string }> }) {
  const { error, reset, next } = await searchParams;
  const nextPath = next && /^\/workspace(?:\/|$)/.test(next) && !next.includes("\\") ? next : "/workspace";
  const supabaseConfigured = isSupabaseConfigured();
  if (supabaseConfigured) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) redirect(nextPath);
  }
  const errorMessage = error === "missing-fields" ? "Enter a valid work email and password."
    : error === "auth-callback" ? "That sign-in link is invalid or expired. Request a fresh email and try again."
      : error === "configuration" ? "Sign-in is unavailable because Supabase is not configured for this app yet."
          : error === "auth-unavailable" ? "The sign-in service is temporarily unavailable. Try again after setup is complete."
            : error === "site-configuration" ? "Password recovery is not configured for this deployment yet. Contact your workspace administrator."
          : "We couldn’t sign you in. Check the email and password for your invited work account. New teammates must finish setup from their invitation email; if it expired, ask the workspace owner, admin, or HR to resend it. If your account is already set up, use Forgot your password to reset the password.";
  const disabledClass = supabaseConfigured ? "" : styles.disabledButton;
  return <main id="main-content" tabIndex={-1} className="auth-page"><div className="auth-card"><Link className="brand auth-brand" href="/preview"><span className="brand-name">LET’S GO.</span><span className="brand-sub">CENTRAL OS</span></Link><h1>Welcome back</h1><p>Sign in with your invited work email. New accounts are created by an authorized workspace owner, admin, or HR teammate.</p>{!supabaseConfigured && <div className="auth-error" role="status"><b>Preview mode · Sign-in is not connected</b><br/>Configure the Supabase URL and publishable key in <code>.env.local</code> to enable sign-in and password reset. Both actions are disabled until setup is complete.</div>}{reset && <div className="auth-success" role="status">If an account matches that email, we’ve sent a password reset link.</div>}{error && <div className="auth-error" role="alert">{errorMessage}</div>}<form action={signIn}><input type="hidden" name="next" value={nextPath}/><label htmlFor="email">Work email · Login ID</label><input id="email" name="email" type="email" autoComplete="email" maxLength={254} required placeholder="you@company.com"/><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" maxLength={128} required placeholder="Your password"/><button className={`primary-button auth-submit ${disabledClass}`} type="submit" disabled={!supabaseConfigured}>Sign in</button></form><form action={requestPasswordReset} className="reset-request-form"><label htmlFor="reset-email">Forgot your password?</label><div><input id="reset-email" name="email" type="email" autoComplete="email" maxLength={254} required placeholder="Enter your work email"/><button className={disabledClass} type="submit" disabled={!supabaseConfigured}>Send reset link</button></div></form><div className="auth-register-prompt">New to this workspace? <Link href="/register">Set up an invited account</Link></div><Link className="back-link" href="/preview">View product preview</Link></div></main>;
}
