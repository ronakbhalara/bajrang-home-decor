# Estimate & Quotation Management

Professional Next.js admin panel for Bajrang Home Decor estimates.

## Run locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure the Cloudinary values in `.env.local`. They are server-only:

   ```text
   CLOUDINARY_CLOUD_NAME=
   CLOUDINARY_API_KEY=
   CLOUDINARY_API_SECRET=
   ```

3. Add a server-only session secret to `.env.local`:

   ```bash
   ADMIN_SESSION_SECRET_KEY=<long-random-secret>
   ```

   Keep this value private and do not reuse the admin password.

4. Add the Firebase service account. In the Firebase console open Project
   settings, Service accounts, Generate new private key, then:

   ```bash
   npm run setup-firebase -- "path to the downloaded key"
   ```

   This writes `FIREBASE_SERVICE_ACCOUNT` to `.env.local`. The hosting needs the
   same variable. Whoever has this key can open the whole database: never commit
   or send it, and delete the downloaded file.

5. Create the admin user, or change the password:

   ```bash
   npm run setup-user -- admin@example.com
   ```

   This creates or updates `users/admin` with email, role and a salted scrypt
   password hash. The original password is never written to Firestore and
   admin credentials do not need to be stored in `.env.local`.

6. Deploy Firestore rules, only after the new version of the app is online with
   the service account; older versions cannot reach the database afterwards:

   ```bash
   firebase deploy --only firestore:rules
   npm run check-security
   ```

7. Start the application:

   ```bash
   npm run dev
   ```

## Login flow

The login page sends `POST /api/login`. The API reads `users/admin`, compares
the submitted password with the stored scrypt hash, and creates a signed
HttpOnly session cookie. After five wrong attempts an address has to wait 15
minutes. Changing the password ends all sessions within a minute. Firebase
Authentication is not required.

"Change email or password" on the login page asks for the current ones. If they
are forgotten, use `npm run setup-user`.

## Database access

The browser never opens Firestore. It sends every request to `/api/data`, which
checks the session and the values and then uses the service account. The
Firestore rules refuse everyone else.

## Cloudinary image storage

The browser sends images to session-protected Next.js server APIs. The server
uses the Cloudinary API secret to create signed uploads and deletions. The API
secret is never exposed to the browser.

Supported formats:

- JPG
- JPEG
- PNG
- WEBP

Photos can be uploaded from files or taken with the camera. Phones open their
own camera app; computers show a live camera (this needs HTTPS or localhost).

Photos up to 50 MB are accepted. Before uploading, the browser reduces them to
at most 2400 px on the longest side, which is sharp enough for a full A4 page.

## WhatsApp

Settings, Connect WhatsApp links the admin's own WhatsApp with a QR code, as a
linked device like WhatsApp Web. Afterwards a green Send button sends the PDF
straight to the customer. The normal share button keeps working without it.

This uses [Baileys](https://baileys.wiki), which is not an official WhatsApp
service: WhatsApp can block a number that uses it. If connecting stops working
after a change by WhatsApp, update the `baileys` package.

The login is stored encrypted in `whatsapp/session` in Firestore. The key comes
from `ADMIN_SESSION_SECRET_KEY`; after changing that, connect WhatsApp again.

The server needs up to five minutes per request while a phone is being linked
(`maxDuration` in `src/app/api/whatsapp`).

## Main features

- Direct Firestore-backed admin login
- Persistent signed HttpOnly session
- Responsive admin dashboard
- Create, edit, view and delete estimates
- Automatic item calculations and grand total
- Cloudinary multiple-image upload and removal
- HTML/CSS bill generation for PDF and print
- PDF download, browser print and WhatsApp sharing
- Search and date filtering

## Validation

```bash
npm run lint
npm run build
```
