// ─────────────────────────────────────────────────────────────
//  FAST PLAY – configuration
//
//  Leave firebaseConfig empty and the app runs in DEMO MODE:
//  everything works on one phone, but Google sign-in, restoring music on a
//  new phone, the shared online catalog and secure admin login need Firebase.
//
//  To switch the full version on, create a free Firebase project and paste
//  its web-app config here (see README.md, step 1).
// ─────────────────────────────────────────────────────────────
export const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

// Admin page password (stored only as a SHA-256 hash, never as plain text).
// To change it, replace this value with the SHA-256 of your new password
// (e.g. paste your password into any "SHA-256 generator" website, or see README).
export const ADMIN_PIN_SHA256 = "f6903a126cfb9fc6c0d18a26461f3cc74b256dc2be0a14c40ad11f7d789e65f8";

export const APP = {
  name: "Fast Play",
  version: "1.3.0",
  // Trash is emptied automatically after this many days
  trashDays: 30
};
