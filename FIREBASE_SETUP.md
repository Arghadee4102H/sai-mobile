# Firebase Setup and Security Guide

Follow these steps in the Firebase Console to activate Authentication, Cloud Firestore, Admin authorization, and Security Rules for **SAI Mobile Repairing**.

Do **not** enable or initialize Firebase Storage. Do **not** commit service account JSON keys or admin passwords to the repository.

## 1. Create or Select the Firebase Project

1. Open the [Firebase Console](https://console.firebase.google.com/).
2. Select project `sai-mobile-kdh` (or create a new Firebase project if setting up a separate environment).

## 2. Register the Web App and Check Config

1. Go to **Project Settings -> Your apps -> Web app**.
2. Verify the Web App configuration matches `assets/js/firebase-config.js`.
3. Note: Firebase Web App config (`apiKey`, `authDomain`, `projectId`, etc.) is a public client identifier and is safe for browser JavaScript when protected by Firestore Security Rules and Firebase Authentication.
4. In Google Cloud Console -> APIs & Services -> Credentials, optionally restrict the Web API key HTTP referrers to your GitHub Pages / custom domain and `localhost` for testing.

## 3. Enable Email/Password Authentication

1. In Firebase Console, open **Build -> Authentication -> Sign-in method**.
2. Enable **Email/Password** (leave Email link disabled unless needed).
3. Do **not** enable anonymous or self-registration links in the UI.
4. Add authorized domain(s) under **Authentication -> Settings -> Authorized domains** (include your GitHub Pages domain and custom domain).

## 4. Create the Owner Admin Account

1. Go to **Authentication -> Users -> Add user**.
2. Enter the owner's administrator email and a strong, unique password.
3. Copy the newly created **User UID** from the Users table.

## 5. Create the Cloud Firestore Database

1. Open **Build -> Firestore Database -> Create database**.
2. Choose **Standard edition** and select your preferred region (for Kolkata / India, `asia-south1` Mumbai is recommended).
3. Start in **Production mode** (deny all by default).

## 6. Authorize the Admin UID in Firestore

1. Open **Firestore Database -> Data**.
2. Click **Start collection** and enter Collection ID: `admins`.
3. Set the **Document ID** to the exact **User UID** copied in Step 4.
4. Add field:
   - Field: `active` | Type: `boolean` | Value: `true`
5. Save the document.

Only UIDs present in `admins/{uid}` with `active: true` can pass `isAdmin()` in `firestore.rules`. Clients cannot list, create, update, or delete documents in `admins`.

## 7. Publish Firestore Security Rules

1. Open **Firestore Database -> Rules**.
2. Copy the complete contents of `firestore.rules` from this project and paste it into the rules editor (or deploy with `firebase deploy --only firestore:rules`).
3. Click **Publish**.

What the rules enforce:
- Public visitors can read only `published == true` documents in `products`, `services`, and `gallery`.
- Public visitors can read `categories` and `siteSettings/public` only.
- Public visitors can create `enquiries` only (with strict field validation, `status == "new"`, and `createdAt == request.time`), and can never read, list, update, or delete enquiries.
- Only verified admins in `admins/{uid}` can create, edit, delete, publish, or unpublish catalog content, manage categories/settings, or read/manage enquiries.

## 8. Enable Scheduled Firestore Backups

1. In Google Cloud Console / Firebase Console -> **Firestore -> Backups**, configure a daily or weekly scheduled backup schedule for the default database (requires Blaze plan if using managed Cloud Firestore scheduled backups, or export periodically with `gcloud firestore exports`).

## 9. Optional Brand Logo

To use a custom logo file locally in the repository, save it at:
`assets/images/logo/logo.png`

Alternatively, set a valid `https://` logo URL in **Admin Panel -> Site Settings -> Website Logo HTTPS URL**. If neither is set, the site displays the built-in vector mark and text brand title automatically.

## 10. Test Admin Login and Public Sync

1. Open `/admin/` in your browser.
2. Sign in with the Admin email and password created in Step 4.
3. Verify the Dashboard loads without permission errors.
4. Add a test category, product, or service and confirm it appears immediately on the public pages without refreshing or committing HTML.
5. Verify that unpublished items remain hidden from logged-out public visitors.
