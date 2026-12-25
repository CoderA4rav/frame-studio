# FRAME STUDIO admin: setup and deployment

Public site: `/`. Owner admin: `/admin/` (sign in), `/admin/dashboard/`. Only the one Supabase user whose UUID you configure can use it.

## How security works
- Sign-in is checked by Supabase Auth through `/api/auth`. Sessions live in HTTP-only, Secure, SameSite=Strict cookies, never in JavaScript.
- Every `/api/admin` request re-verifies the session **and** that the user ID equals `ADMIN_USER_ID`.
- The database enforces the same rule with Row Level Security (`is_admin()`), so even a bug in the API cannot expose data. Visitors can only read public content and insert form submissions and page views.
- Only the public anon key is used. **There is no service-role key anywhere**; never add one to this project.
- The dashboard page itself is a static file. It holds no data; without a valid session every data call returns 401 and you are sent to `/admin/`.
- Not built in: login rate limiting (Supabase Auth applies its own limits, and you can raise them under Authentication > Rate limits), and durable spam limiting on forms (use Formspree/hCaptcha or Vercel Firewall rules if you get abuse).

## 1. Supabase
1. Create a project at supabase.com.
2. **Authentication > Users > Add user**: create your owner account (email + strong password, "Auto confirm"). Copy its **User UID**.
3. **Authentication > Sign In / Providers**: keep **"Allow new users to sign up"** ON and **"Confirm email"** ON (clients register themselves). This is safe: only the single `ADMIN_USER_ID` can ever use the admin area, and a client sees nothing until you add a client record with the same email.
4. **Authentication > URL Configuration**: set Site URL to your domain (e.g. `https://yourdomain.com`) and add `https://yourdomain.com/admin/` and `https://yourdomain.com/client/` to Redirect URLs (password reset and client email confirmation).
5. Open `supabase/migrations/001_v3_base.sql` (same as `schema.sql`), replace `YOUR-ADMIN-UUID` with your UID, and run it in **SQL Editor**. Then run `supabase/migrations/002_v4_clients_payments_delivery.sql` (V4: clients, projects, payments, private `deliveries` bucket). Both are safe to re-run and never delete data. Existing V3 installs only need 002.
6. **Project Settings > API**: copy the Project URL and the **anon public** key.

## 2. Vercel
1. Push this folder to GitHub and import it in Vercel (Framework: **Other**, no build command, output directory blank). Or run `npx vercel` in this folder.
2. Add environment variables (Settings > Environment Variables), then redeploy:

| Name | Value |
|---|---|
| `SUPABASE_URL` | your Project URL |
| `SUPABASE_ANON_KEY` | the anon public key |
| `ADMIN_USER_ID` | your owner User UID |
| `SITE_URL` | `https://yourdomain.com` (no trailing slash) |

3. Add your custom domain in Vercel and follow its DNS instructions.
Local testing: `npx vercel dev` with the same values in a `.env.local`. Use `node --test tests/` for the automated API tests (they use a mock, no network).

## 3. Test after deploying
1. Open `/admin/`, sign in with the owner account. You should land on `/admin/dashboard/`.
2. Try a wrong password, and (optionally) a second Supabase user: both must be refused.
3. Submit the contact, feedback and request forms on the public site; they appear under Messages / Feedback.
4. Content: save `home.hero.title` with new text; the homepage shows it within about a minute.
5. Pages & SEO: set a title for `index`; Settings: add `announcement_text`.
6. Media: upload an image, copy its link, open it in a private window.
7. Visit a few pages, then check Analytics. Log out and confirm `/admin/dashboard/` sends you back to sign in.
8. Forgot password: request a link, follow it, set a 12+ character password.

## What the dashboard controls
Overview (live counts), Content (text blocks with `data-content`), Pages & SEO (title, description, hide from search), Media (images up to 3 MB), Feedback, Messages (contact and project requests), Settings (`announcement_text` banner), Analytics (cookie-free page views, 14 days), Activity (admin actions), Account (change password). Formspree is optional: if you set its endpoint in `js/forms.js` you also get emails.

# V4: clients, payments and secure delivery

## Flow
1. Admin > **Clients**: add the client. Admin > **Projects**: create their project with the agreed price.
2. The client registers at `/client/` with the same email, confirms it, and signs in. They see only their own records.
3. Settings: add `payment_instructions` (bank details, eSewa/Khalti/Fonepay IDs). The client pays in their own app and submits the transaction reference in the portal.
4. Admin > **Payments**: compare the reference and amount with your real merchant/bank record, then **Verify** or **Reject** (with a note). Only *verified* payments count as revenue and unlock files. You can also record a payment you received yourself.
5. Admin > **Deliveries**: upload the website ZIP (up to 50 MB on Supabase's free plan). It is checked as a real ZIP and stored in a private bucket.
6. The client's **Download** button appears only when verified payments cover the agreed price (or you press **Override**, which is logged). Each click creates a 60-second signed link and a download log entry. You can revoke a package, set an expiry or a download limit.

## How the rules are enforced
The release rule lives in the database (`delivery_ok()` plus RLS on `payments`, `deliveries` and the private storage bucket), so the API and storage both refuse an unpaid download independently. Clients can insert only a *submitted* payment for their own project; they cannot verify, edit or see anyone else's data. Duplicate transaction references (per method, case-insensitive) are blocked by a unique index.

## Optional: email (Resend)
Set `RESEND_API_KEY`, `EMAIL_FROM` (a sender on a domain you verified in Resend) and `ADMIN_EMAIL`. Emails are sent when a client submits a payment (to you), when a payment is verified or rejected, and when a package is uploaded (to the client). If a send fails or is not configured, the action still succeeds and the Activity log records `email failed` / `not_configured`. Supabase's own emails (confirm email, password reset) use Supabase's mail settings: configure custom SMTP in Supabase for production volume.

## Tests
- `python tests/rls_test.py` (needs `pip install pgserver psycopg2-binary`): runs the real SQL on an embedded PostgreSQL with minimal stand-ins for Supabase's auth/storage schemas: client isolation, no self-verification, duplicate references, delivery locked/unlocked/override/revoked/expired/limit, storage visibility.
- `node --test tests/*.test.js`: API logic against a mocked Supabase.
Not tested here: a real Supabase project, real Resend sending, real signed-URL downloads, the Vercel deployment.

## Not built yet (planned next)
Quotations and invoices with PDF, internal notes, project updates/messages, a notifications centre and revenue charts, date-range analytics, a settings page for studio details, session list/revocation, backup automation, legal pages, sitemap/robots, rate limiting on every endpoint. **Payment gateways (eSewa, Khalti, Fonepay)** are *not* integrated: they need your merchant account and the providers' current documentation, and I will not guess their endpoints. Today they are manual-verification methods.
