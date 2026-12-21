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
  apiKey: "AIzaSyD7Qm6s7wo5EdQgHKiUMQ4q12M3CpVeF5w",
  authDomain: "fast-play-7a8ce.firebaseapp.com",
  projectId: "fast-play-7a8ce",
  storageBucket: "fast-play-7a8ce.firebasestorage.app",
  messagingSenderId: "829735453991",
  appId: "1:829735453991:web:6344a5fdac2818291d1502"
};

// Firebase Storage needs the paid Blaze plan. While you are on the free Spark plan keep this false:
// admins add songs by pasting direct audio links, and songs users upload stay on their own phone.
// After you enable Storage (and publish storage.rules), change it to true.
export const STORAGE_ENABLED = false;

// Admin page password (stored only as a SHA-256 hash, never as plain text).
// To change it, replace this value with the SHA-256 of your new password
// (e.g. paste your password into any "SHA-256 generator" website, or see README).
export const ADMIN_PIN_SHA256 = "f6903a126cfb9fc6c0d18a26461f3cc74b256dc2be0a14c40ad11f7d789e65f8";

export const APP = {
  name: "Fast Play",
  version: "1.3.2",
  // Trash is emptied automatically after this many days
  trashDays: 30
};
