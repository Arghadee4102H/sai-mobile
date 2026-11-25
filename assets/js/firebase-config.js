/**
 * Firebase Web App Configuration for SAI Mobile Repairing.
 *
 * Security Note:
 * - Firebase Web App config values (apiKey, authDomain, projectId, etc.) are
 *   public client identifiers intended for browser SDK initialization.
 * - Never place Firebase Admin SDK private keys, service account JSON, or
 *   Admin login passwords in this file or anywhere in frontend code.
 * - Actual access control is enforced by Firebase Authentication and Cloud
 *   Firestore Security Rules (firestore.rules).
 * - Firebase Storage is intentionally excluded and not used in this project.
 */
export const firebaseConfig = {
  apiKey: "AIzaSyCcARRMJoktz3nK0MH9YmX7cO46ZqgV-1c",
  authDomain: "sai-mobile-kdh.firebaseapp.com",
  projectId: "sai-mobile-kdh",
  messagingSenderId: "872924870170",
  appId: "1:872924870170:web:bac5eeacb369f15332c3a3",
  measurementId: "G-1D036MK4E2"
};

export const DEFAULT_SITE_SETTINGS = {
  businessName: "SAI Mobile Repairing",
  ownerName: "Sanjay Ghosh",
  developerCredit: "ARQODE",
  phone: "8240819128",
  whatsapp: "918240819128",
  email: "sanjoymou34@gmail.com",
  address: "1, Station ROAD, Khardaha Station Rd, Khardaha, Kolkata, West Bengal 700117",
  hoursMorning: "10:00 AM - 2:00 PM",
  hoursEvening: "5:00 PM - 10:00 PM",
  hoursDays: "Every Day",
  mapsUrl: "https://maps.app.goo.gl/KEmAPQyDg1h3wYWf6",
  logoUrl: "",
  heroTitle: "Reliable Smartphone Repair and Mobile Accessories in Khardaha",
  heroDescription: "Professional hardware diagnostics, screen and battery replacements, software troubleshooting, and genuine mobile accessories by Sanjay Ghosh.",
  showFeaturedServices: true,
  showFeaturedProducts: true,
  showGalleryPreview: true,
  enquiryFormEnabled: true,
  footerText: "Serving Khardaha and nearby areas with dependable mobile repair and accessories."
};
