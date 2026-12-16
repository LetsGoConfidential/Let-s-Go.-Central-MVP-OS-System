# Authentication email setup

Let’s Go Central uses Supabase Auth sessions and JWTs. Team invitations require the server-only service role key. Never expose that key in a `NEXT_PUBLIC_` variable or commit it.

Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_SITE_URL` in the server environment. Use the actual HTTPS app origin for the site URL. Add the app’s `/auth/callback` URL to Supabase Auth’s redirect allow list. Local development uses `http://localhost:3000/**`.

The invite and password recovery flows use server-side token verification. For a hosted project, copy the HTML from `supabase/templates/invite.html` and `supabase/templates/recovery.html` into the corresponding Supabase Authentication → Email Templates entries. The local configuration references these files automatically. Both flows supply a callback URL with a query string as `RedirectTo`.

Configure a production SMTP provider and verify delivery before inviting real employees. Test an invitation and a password reset with a controlled mailbox after configuring the templates. Existing links expire and should be requested again if necessary.
