Admin document backend
======================

The Settings → General Settings password form also uses this function. Redeploy
admin-documents after updating handler.mjs, and publish admin-password.js,
maslog-db.js and system-configuration.html. Password changes require a valid
admin session and the current password, enforce complexity on the server,
and invalidate all existing admin sessions through the changed password hash.

This function uses the existing public.users admin email/password, including
admin@maslog.com. No mailbox or Supabase Auth email verification is required.
The browser receives an opaque eight-hour session. The server checks the current
account status, admin role, password version, and expiry before issuing a
15-minute URL for a document stored on a selected registration. Logout revokes
the session. The service-role key stays in the Edge Function environment.

Setup
-----

1. Run sql/admin-document-sessions.sql in the Supabase SQL Editor.
2. Deploy this directory as the Edge Function named admin-documents.
   With the Supabase CLI, from this repository:

   npx supabase login
   npx supabase functions deploy admin-documents --project-ref ghabfpeaoksvqfntgrff --no-verify-jwt

   Alternatively use the Supabase Dashboard Edge Function editor. Include both
   index.ts and handler.mjs, name the function admin-documents, and turn off
   legacy JWT verification. The handler validates its own admin sessions.
3. Publish the updated static files, especially index.html, user-management.html,
   maslog-db.js, and admin-logout.js. Sign out and sign in again.

Supabase provides SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to deployed functions.
Do not put the service-role key in browser JavaScript. Keep client-documents
private; the email-based read policy is not required by this backend.

Deployment reference: https://supabase.com/docs/guides/functions/deploy

Validation
----------

node tests/admin-documents-backend.mjs
node tests/client-documents.cjs

The backend must be deployed before the updated admin login can work.

If the browser says Failed to fetch
---------------------------------

A 404 with code NOT_FOUND at /functions/v1/admin-documents means the function
has not been deployed to this project. Saving these local files or running SQL
does not deploy the function. Run the deployment command above, or deploy it
through the Supabase Dashboard. Confirm the function name is admin-documents
and disable legacy JWT verification for this function.
