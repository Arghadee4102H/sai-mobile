# SAI Mobile Repairing

Dynamic business website and private Admin Panel for **SAI Mobile Repairing** (Owner: Sanjay Ghosh), organized and developed by **ARQODE**.

## Project Structure

```text
sai-mobile-repairing/
├── index.html                  # Public Home page
├── services.html               # Public Services catalog with filters & search
├── products.html               # Public Products catalog with WhatsApp enquiry
├── gallery.html                # Public Gallery with category filters & lightbox
├── contact.html                # Contact page with dynamic enquiry form & WhatsApp
├── privacy-policy.html         # Privacy Policy
├── terms.html                  # Terms and Conditions
├── robots.txt                  # Search engine crawl directives
├── sitemap.xml                 # Public URL sitemap (excludes /admin/)
├── firestore.rules             # Production Cloud Firestore Security Rules
├── README.md
├── FIREBASE_SETUP.md
│
├── admin/
│   ├── index.html              # Private Admin Panel (not linked publicly)
│   ├── admin.css               # Admin dashboard styles
│   └── admin.js                # Admin authentication & CRUD controller
│
└── assets/
    ├── css/
    │   ├── style.css           # Core design system & dark/light theme tokens
    │   └── responsive.css      # Mobile, tablet, and desktop breakpoints
    ├── js/
    │   ├── firebase-config.js  # Firebase Web App configuration & default settings
    │   ├── firebase.js         # Firebase Modular SDK bootstrap (Auth + Firestore only)
    │   ├── image-parser.js     # Safe HTTPS image URL / BBCode / <img> parser
    │   ├── content-protection.js # Public-only UI deterrents (not loaded in /admin/)
    │   └── main.js             # Public real-time Firestore listeners & DOM renderer
    └── images/
        └── logo/
            └── favicon.svg     # Site favicon (optional logo.png supported here)
```

## Key Features

- **Real-Time Dynamic Content**: Products, Services, Gallery entries, Categories, and Site Settings sync automatically via Firestore `onSnapshot` listeners. No hardcoded catalog entries.
- **No Firebase Storage**: Images are linked via direct HTTPS URLs, `[img]https://...[/img]` BBCode, or simple `<img src="https://...">` tags validated by `assets/js/image-parser.js`. Unsafe scripts, event handlers, and non-HTTPS URLs are rejected.
- **Private Admin Panel (`/admin/`)**: Protected by Firebase Email/Password Authentication and the Firestore `admins/{uid}` allowlist enforced in `firestore.rules`.
- **Public Content Deterrents**: `assets/js/content-protection.js` disables the default right-click menu, image dragging, casual copy/cut outside form inputs, and common DevTools shortcuts on public pages only (not in `/admin/`), without interfering with navigation, forms, or accessibility. These are client-side deterrents only; real security is enforced by Firebase Auth and Firestore Security Rules.
- **Responsive Design & Theme Toggle**: Light and Dark mode toggle, Dot Grid Wave loading indicator, and mobile-first layout.

## Firestore Collections Schema

- `admins/{uid}`: Document ID is the authorized Firebase Auth UID (`active: true`). Client writes are denied.
- `products/{id}`: `name`, `description`, `imageUrl`, `imageEmbed`, `price`, `categoryId`, `categoryName`, `available` (bool), `featured` (bool), `published` (bool), `displayOrder` (number), `createdAt`, `updatedAt`.
- `services/{id}`: `name`, `description`, `imageUrl`, `imageEmbed`, `price`, `categoryId`, `categoryName`, `featured` (bool), `published` (bool), `displayOrder` (number), `createdAt`, `updatedAt`.
- `gallery/{id}`: `title`, `description`, `imageUrl`, `imageEmbed`, `categoryId`, `categoryName`, `displayOrder` (number), `published` (bool), `createdAt`, `updatedAt`.
- `categories/{id}`: `name`, `type` (`product` | `service` | `gallery`), `displayOrder` (number), `createdAt`, `updatedAt`.
- `siteSettings/public`: `businessName`, `ownerName`, `phone`, `whatsapp`, `email`, `address`, `hoursMorning`, `hoursEvening`, `hoursDays`, `mapsUrl`, `logoUrl`, `heroTitle`, `heroDescription`, `showFeaturedServices`, `showFeaturedProducts`, `showGalleryPreview`, `enquiryFormEnabled`, `footerText`, `createdAt`, `updatedAt`.
- `enquiries/{id}`: `firstName`, `lastName`, `mobile`, `email`, `enquiryType`, `itemSelection`, `message`, `status` (`new` | `contacted` | `resolved`), `createdAt`.

## GitHub Pages Deployment

1. Push this repository to GitHub (ensure no private credentials or `.env` files are committed).
2. Open **Repository Settings -> Pages**.
3. Under **Build and deployment**, select **Deploy from a branch** (`main` / `root`).
4. For a custom domain, configure your domain under **Custom domain**, point DNS `A`/`CNAME` records to GitHub Pages, and enable **Enforce HTTPS** for the HTTPS padlock.
5. Update the domain URLs in `sitemap.xml` and `robots.txt` to match your live domain, then submit `sitemap.xml` in Google Search Console.
6. Access the Admin Panel manually at `https://YOUR-DOMAIN/admin/` or `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/admin/`.
