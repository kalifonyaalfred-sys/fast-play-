# Fast Play

Installable music app (PWA): Google / email / guest sign-in, ad before each download, offline in-app playback,
equalizer, phone-music folder, duplicates, trash, 6 colour themes, sharing, and an admin page (`admin.html`).

All files sit in one folder on purpose, so they can be uploaded to GitHub from a phone.

## 1. Put it online with GitHub Pages
1. GitHub -> **New repository** (Public) -> **Upload files** -> add every file from this folder at the top level -> **Commit**.
2. **Settings -> Pages -> Deploy from a branch -> main, / (root) -> Save**.
3. After 1-2 minutes open `https://YOURNAME.github.io/REPONAME/` in Chrome -> menu -> **Install app**.
   iPhone: Safari -> Share -> **Add to Home Screen**.

To change a file later, open it in the repo, upload the new version with the same name, and commit.

## 2. Turn on Google sign-in and cloud restore (Firebase)
Without this the app runs in demo mode on one phone only.
1. console.firebase.google.com -> **Add project**.
2. **Build -> Authentication -> Get started** -> enable **Google** and **Email/Password**.
   Then **Settings -> Authorised domains -> Add domain**: `YOURNAME.github.io` (no https://, no folder name).
3. **Build -> Firestore Database -> Create database** (production mode) -> **Rules** tab -> paste the Firestore rules below -> **Publish**.
4. **Build -> Storage -> Get started** -> **Rules** tab -> paste the Storage rules below -> **Publish**.
5. **Project settings -> Your apps -> Web (</>)** -> register -> copy the `firebaseConfig` values into `config.js` in your repo.
6. Make yourself admin: Firestore -> **Start collection** named `admins` -> Document ID = **your Google email** (add any field, e.g. `ok` = true).
7. Open `https://YOURNAME.github.io/REPONAME/admin.html`, enter the admin password, then sign in with that email.

### Firestore rules
```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isAdmin() {
      return request.auth != null && request.auth.token.email != null &&
             exists(/databases/$(database)/documents/admins/$(request.auth.token.email));
    }
    match /songs/{id}  { allow read: if true; allow write: if isAdmin(); }
    match /config/{id} { allow read: if true; allow write: if isAdmin(); }
    match /admins/{email} { allow read: if request.auth != null && request.auth.token.email == email; allow write: if false; }
    match /users/{uid}/{document=**} { allow read, write: if request.auth != null && request.auth.uid == uid; }
  }
}
```

### Storage rules
```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    function isAdmin() {
      return request.auth != null && request.auth.token.email != null &&
             firestore.exists(/databases/(default)/documents/admins/$(request.auth.token.email));
    }
    match /songs/{file} { allow read: if true; allow write: if isAdmin(); allow delete: if isAdmin(); }
    match /users/{uid}/{allPaths=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

## 3. Ads (admin.html -> Ads)
Providers are tried in order until one plays. Saved settings apply to every phone at the next download, with no app update.
* **Video ad (VAST tag)** - tag URL from Google Ad Manager / AdSense for video or any network that gives a VAST tag.
* **Ad network script (Monetag and similar)** - script URL, its `data-...` attributes (one per line) and the function that shows an ad.
  Use your network's rewarded / interstitial format. Banner, popunder and push formats cannot gate a download.
* **My own image / video ad** - a link to your banner or video, plus an optional click-through link.

Each provider has a **Test** button that says why an ad failed to load. AdMob only works inside a native Android app, not in this web app.
Check your ad network's rules before using it in a music-download app.

## 4. Songs for the Online tab (admin.html -> Songs)
Upload an audio file or paste a direct audio link. Only add music you own or have permission to share.

## Admin password
Asked every time the admin page opens. It is stored only as a SHA-256 hash in `config.js` (`ADMIN_PIN_SHA256`).
To change it, hash the new password with any SHA-256 website and paste the result there.
This keeps casual visitors out; the real protection is the admin list and rules in Firebase. Use more than 4 digits when you can.

## How it behaves
* **Phone tab -> Allow local music:** pick your Music folder once (Chrome on Android, from the hosted link). Songs are listed from the folder
  without copying them, and rescanned whenever the app opens. Browsers without folder access fall back to choosing songs by hand.
* **Downloads and uploads** are kept in the app's private storage and play only inside Fast Play.
* **New phone / switch account:** signing in re-downloads that account's songs. Logging out removes them from the phone; they return at the next sign-in.
* **Sharing:** the song file through the phone's share sheet (WhatsApp, Bluetooth, Telegram, Facebook...) or a link that opens the app on that song.
* **Menu (three lines, top right):** Admin page, Find duplicates, Trash (30 days), App settings (6 themes), Log out, Delete account.

## Later: Play Store version
https://www.pwabuilder.com can package the hosted link as an Android app. AdMob and scanning all phone music with one permission need a native wrapper.
