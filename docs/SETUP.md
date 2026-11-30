# Setting up the scouting app

The app works with no setup at all: sheets are saved on each phone. Follow the steps below to share data between phones (Firebase), list our matches (VEX Events), refresh the notebook data and add robot photos.

## 1. Sync between phones with Firebase

You need a Google account. Firebase is free for the amount of data we use.

1. Go to <https://console.firebase.google.com> and choose **Add project**. Name it something like `braced-scouting`. You can turn Google Analytics off.
2. In the project, click the web icon (`</>`) to **add a web app**. Name it `scouting`. Skip Firebase Hosting (the app is on GitHub Pages).
3. Firebase shows a `firebaseConfig` block. Copy it.
4. Open `js/firebase-config.js` and replace `export const firebaseConfig = null;` with:
   ```js
   export const firebaseConfig = {
     apiKey: '...', authDomain: '...', projectId: '...',
     storageBucket: '...', messagingSenderId: '...', appId: '...',
   };
   ```
   (These values identify the project; they are not passwords. The rules in step 7 are what protect the data.)
5. In the console go to **Build > Authentication > Get started > Sign-in method** and enable **Anonymous**.
6. Go to **Build > Firestore Database > Create database**. Pick a location near you (for example `australia-southeast1`) and start in **production mode**.
7. Open the **Rules** tab, replace everything with the rules below, and **Publish**:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       // Only documents inside a squad's collections (entries, state, plans, photos).
       // There is no rule for /squads itself, so nobody can list the squad codes.
       match /squads/{code}/{collection}/{doc} {
         allow read, write: if request.auth != null;
       }
     }
   }
   ```
   This lets any signed-in (anonymous) phone read and write under `squads/<sync code>`. Nobody can list all squads, so the **sync code is the secret**: use something long and hard to guess, for example `braced-nationals-7k3q`, and share it only with the team.
8. Commit `js/firebase-config.js`, and bump `VERSION` in `sw.js` so phones fetch the new files.
9. On each phone open **More > Sync**, type the same sync code and tap **Sync now**. The pill at the top changes from "Sync off" to "Synced".

Data layout: `squads/{code}/entries/{id}` (sheets), `state/picklist`, `plans/{key}`, `photos/{team}`.

If the pill says "Sync error", hover or open **More** to see the reason. The usual causes are Anonymous sign-in not enabled, or the rules not published.

## 2. VEX Events match list

1. Get an API key: sign in at <https://events.vex.com> and open <https://events.vex.com/api/v2>, where the API access page used to be on RobotEvents. It is free. VEX moved the API from robotevents.com to events.vex.com, so if you already have an old RobotEvents key, try that first.
2. In the app open **More > VEX Events**. Paste the key (it is stored only on that phone).
3. Enter the event SKU (looks like `RE-V5RC-26-1234`) and tap **Look up event**, or search by name and tap the event.
4. Open **Match**. Our matches appear at the top. Tap one to fill in the planner. The last list is kept for offline use.

Keys are per person. Each scout who wants the list needs to enter a key.

## 3. Refreshing the notebook data

`data/teams.json` is generated from the engineering notebook. From the repo folder:

```
python3 tools/import_notebook.py --json FILE
python3 tools/import_notebook.py --doc-id DOC_ID --api-key KEY
```

`--json` expects the Google Docs API format (`documents.get` with `includeTabsContent=true`), not a File > Download export. Two ways to get it:

- Ask a Claude session that has the Google Docs connector to read the notebook and save the result as JSON, then run `--json` on that file.
- Use `--doc-id` with a Google Cloud API key that has the Docs API enabled. This only works if the doc is shared as "Anyone with the link can view"; if Google returns 403, use the first option. Then commit `data/teams.json` and bump `VERSION` in `sw.js`.

Our own play-style ratings, risks and flags live in `data/overrides.json` (see its `_readme`). The importer never changes that file.

## 4. Robot photos

1. Resize the photo to about 1024 px wide and save it as a JPG in `data/photos/`, for example `data/photos/93601Z.jpg`.
2. Add it to the `photos` map in `data/overrides.json`:
   ```json
   "photos": { "93601Z": "data/photos/93601Z.jpg" }
   ```
3. Commit, and bump `VERSION` in `sw.js`.

Scouts can also add a photo from a team's page with **Add photo**. Those are saved on the phone and shared through sync.

## 5. Publishing changes

The app is plain files, so GitHub Pages serves it as is. Because the app caches itself for offline use, always bump `VERSION` in `sw.js` when you change anything, otherwise phones keep the old copy until the cache is cleared.
