import Link from "next/link";

export default function RegisterPage() {
  return (
    <main id="main-content" tabIndex={-1} className="auth-page">
      <section className="auth-card register-card" aria-labelledby="register-title">
        <Link className="brand auth-brand" href="/">
          <span className="brand-name">LET’S GO.</span>
          <span className="brand-sub">CENTRAL OS</span>
        </Link>
        <div className="eyebrow">SECURE WORKSPACE ACCESS</div>
        <h1 id="register-title">Join your team</h1>
        <p>New accounts are set up from a verified invitation so your founder, admin, or HR team can assign the right department and access before you sign in.</p>
        <ol className="register-steps">
          <li><span>01</span><div><b>Ask for an invitation</b><small>Your workspace founder, admin, or HR teammate sends it to your work email.</small></div></li>
          <li><span>02</span><div><b>Verify your email</b><small>Open the secure invitation link sent by Let’s Go Central.</small></div></li>
          <li><span>03</span><div><b>Create your password</b><small>Set a password of at least 12 characters, then open your assigned workspace.</small></div></li>
        </ol>
        <div className="register-note"><b>Already invited?</b><span>Open the invitation email on this device. If you’ve already finished setup, sign in with your work email.</span></div>
        <Link className="primary-button register-login-button" href="/login">Go to sign in</Link>
        <Link className="back-link" href="/">Back to preview</Link>
      </section>
    </main>
  );
}
