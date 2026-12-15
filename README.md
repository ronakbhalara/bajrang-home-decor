# Estimate & Quotation Management

Professional Next.js admin panel for Bajrang Home Decor estimates.

## Run locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure Firebase and Cloudinary values in `.env.local`.

   Firebase values come from `firebase.txt`. Cloudinary values are server-only:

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

4. Create the Firestore admin user:

   ```bash
   npm run setup-user -- admin@example.com your-password
   ```

   This creates or updates `users/admin` with email, role and a salted scrypt
   password hash. The original password is never written to Firestore and
   admin credentials do not need to be stored in `.env.local`.

5. Deploy Firestore rules:

   ```bash
   firebase deploy --only firestore:rules
   ```

6. Start the application:

   ```bash
   npm run dev
   ```

## Login flow

The login page sends `POST /api/login`. The API reads `users/admin`, compares
the submitted password with the stored scrypt hash, and creates a signed
HttpOnly session cookie. The server keeps this profile in memory for up to five
minutes, so an old password can still work for that long after a change unless
the server is restarted. Firebase Authentication is not required.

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
