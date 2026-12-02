# Setting up the scouting app

Live app: <https://thepapayaguy.github.io/VEX-Scouting/>

The app works straight away with no setup. Sheets save on each phone, and the Teams, Match and Picks pages use the notebook data. The steps below add the extras. Do them in order and tick them off.

**Already done:** the code is merged, the Firebase project `c-vex-scouting` exists, and its config is in `js/firebase-config.js`. Our season average (61, from SA States quals) is set in `data/overrides.json`.

---

## Step 1. Turn on anonymous sign-in (2 min)

This lets phones connect to the database without anyone making an account.

1. Open <https://console.firebase.google.com/project/c-vex-scouting/authentication/providers>.
2. If you see **Get started**, click it.
3. In the list of sign-in providers, click **Anonymous**, switch it to **Enable**, and click **Save**.

Leave every other provider off.

## Step 2. Create the database (3 min)

1. Open <https://console.firebase.google.com/project/c-vex-scouting/firestore>.
2. Click **Create database**.
3. If it asks for an edition, choose **Standard**.
4. Location: choose **australia-southeast1 (Sydney)**. This can't be changed later.
5. Mode: choose **Production mode**. Test mode would open the database to anyone for 30 days, then lock it, possibly during Nationals.
6. Click **Create** and wait about a minute.

## Step 3. Publish the security rules (2 min)

1. On the same Firestore page, open the **Rules** tab.
2. Delete everything in the editor and paste this:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Only documents inside a squad's collections (entries, state, plans, photos, teamEdits).
    // There is no rule for /squads itself, so nobody can list the squad codes.
    match /squads/{code}/{collection}/{doc} {
      allow read, write: if request.auth != null;
    }
  }
}
```

3. Click **Publish**.

What the rules mean:
- `request.auth != null` lets in only phones that are signed in, which step 1 handles.
- `squads/{code}/...` keeps your data under your sync code.
- There's no rule for `/squads` on its own, so nobody can list the codes. The only way in is to know yours.

Know this for judging: anyone who has your sync code can read and change your team's data. Keep the code private.

## Step 4. Choose a sync code (1 min)

Make up a long code that's hard to guess, for example `braced-nats-` followed by 6 random letters and numbers. It works like a shared password.

- Share it with the team in person or in your team chat.
- Don't commit it to GitHub or post it anywhere public.

## Step 5. Connect each phone (1 min per phone)

1. Open the live app and reload once.
2. Add it to the home screen:
   - iPhone: Share → **Add to Home Screen**.
   - Android: menu (three dots) → **Add to Home screen** or **Install app**.
3. Open it from the home screen and go to **More → Sync**. Type the sync code exactly the same on every phone, then tap **Sync now**.
4. The pill at the top right should change from **Sync off** to **Synced**.

## Step 6. Test sync (5 min, two phones)

- [ ] Save a test sheet on phone A. Within a few seconds it appears under that team on phone B.
- [ ] Turn on flight mode on phone A and save a sheet. The pill says **Offline · 1 waiting**. Turn flight mode off and the pill goes back to **Synced**, and the sheet shows up on phone B.
- [ ] Reorder the pick list on phone A. Phone B updates.
- [ ] Delete the test sheets from the team's page. Deletes sync too.

If the pill says **Sync error**, open **More** to read the message:
- "Firebase sign-in failed": Anonymous sign-in is off. Redo step 1.
- "Firebase rules refused the request": the rules weren't published. Redo step 3.
- "Could not reach Firebase" while you have signal: the database probably hasn't been created. Redo step 2.

## Step 7. Link the VEX Events match schedule (2 min, strategist's phone)

This lists our Nationals matches on the Match page so the strategist can tap one to plan it. Without it, you type the four teams in by hand. Tested against the live API on 30 Nov 2026.

1. In the app, go to **More → VEX Events** and paste your API key from events.vex.com. It stays on that phone only, so never post it in a chat or commit it.
2. The event code is already filled in: `RE-V5RC-26-4589` (2026 Australian Nationals, Middle School). Tap **Look up event**. You can also type `national` in the search box, which searches the events our team is registered for.
3. Check the team number is `69153C`.
4. Open **Match**. The schedule usually appears on the event day, once qualification matches are published. Until then the list is empty, and that's expected.

If it says the key was rejected, the key is wrong or expired. If it can't reach VEX Events, check your signal. The last list is saved for when there's no signal.

## Step 8. Check the team play styles (15 min, strategist)

The match plans depend on how each team is rated in `data/overrides.json` (the `play` and `risks` fields). The current ratings are a first pass taken from the notebook text, so check them against what your scouts have actually seen.

To edit on GitHub: open the file, click the pencil icon, change the values and click **Commit changes**. The scales are:
- `stack`: 0 none, 1 weak, 2 decent, 3 elite tall stacker.
- `toggle`: 0 ignores toggles, 1 flips sometimes, 2 holds a toggle, 3 takes side toggles.
- `defence`: 0 to 2.
- `park`: `true` or `false`.
- `risks`: any of `foul`, `tip`, `breakdown`, `inconsistent`, `noAuton`.

Leave a field out if you don't know it. The app then estimates it from the team's match average and our scouting sheets.

Also update our own entry (`69153C`): `avg` once we have newer match scores, and `toggle` to `3` if the new toggle takes side toggles reliably.

## Step 9. Robot photos (at Nationals)

On a team's page, tap **Add photo** and take a picture. The phone resizes it and syncs it to the team.

To bundle photos with the app instead:
1. Save JPGs about 1024 px wide in `data/photos/`, named by team number, for example `93601Z.jpg`.
2. Add each one to the `"photos"` section of `data/overrides.json`, for example `"photos": { "93601Z": "data/photos/93601Z.jpg" }`.

---

## Judges' view (link and QR code for the notebook)

Link: <https://thepapayaguy.github.io/VEX-Scouting/#/judges>. QR code: `brand/judges-qr.png` (it scans down to about 3 cm wide in print).

- It opens a read-only copy of the app: an intro page, Home, Teams, profiles, the match planner and the pick list. There's no scouting, settings or editing, every save is blocked in code, and the judge's own browser storage isn't touched. A banner on every page says it's read-only and has an **Exit** button.
- It shows everything the team sees, including ratings and "For us" notes. Anyone with the link can see them.
- A judge's browser doesn't have your synced sheets, so the judges' view reads a published snapshot:
  1. On a phone that has everyone's sheets synced, go to **More → Data → Export snapshot for judges**. This downloads `judge-snapshot.json`.
  2. Commit it to the repo as `data/judge-snapshot.json`. On GitHub, open the `data` folder, choose **Add file → Upload files**, and replace the existing file.
  3. Re-export and re-commit whenever you want judges to see newer data, for example each evening at Nationals.
- **More → Data → Preview judges' view** shows exactly what judges will see. Exit returns to the normal app.

## Troubleshooting

**The app is blank or says "The app did not start".** The message shows the error.
- If you just edited a file on GitHub, the edit probably broke it. Undo the edit or ask for help.
- Otherwise tap **Reset offline copy and reload**. This keeps sheets saved on the phone.

**Editing `js/firebase-config.js`.** Keep exactly one `export const firebaseConfig = ...` line. Two of them stops the app from starting.

**Phones show an old version.** When online, the app always loads the newest files, so a reload is enough. Changing `VERSION` in `sw.js` also clears old offline copies; it's worth doing after big changes but isn't required.

## Editing teams

Anyone can correct a team inside the app: open a team on the Teams page and tap **Edit team**. You can change its name, school, region, whether it is at Nationals, the notebook text (rating, "What we've seen", "For us", awards, finish), the stats (average, highest match, skills) and its play style and risks. **Add team** on the Teams page adds a team that is not in the notebook, and **Hide team** on a team's page removes it from the Teams list, picks and match suggestions. Turn on **Show hidden** on the Teams page to find it again and tap **Restore team**.

- **Syncing.** Edits are saved on the phone first and, when sync is on, copied to Firebase (`squads/{code}/teamEdits/{team number}`) so the whole team sees them. Each field is stored on its own with who changed it and when, so two people editing different fields of one team both keep their changes. If two people change the same field, the later change wins. The existing Firebase rules already cover `teamEdits`, so there is nothing new to publish.
- **The edited marker.** An edited field shows a small orange dot with "Edited by <name> · <date>" and the notebook's original value. The Team edits card on the team page lists every change with a **Reset to notebook** button, and **Reset all edits** puts the whole team back. On the edit screen, each changed field has its own **Reset**.
- **Making edits permanent.** On the More page, tap **Export team edits**. It copies and downloads `overrides-edits.json` in the same format as the `"teams"` section of `data/overrides.json`. Paste each team into that section (merge it into the team's entry if it already has one) and commit. Once committed, the edit and the file agree, so you can reset the edit in the app.
- **Re-running the notebook importer** only rewrites `data/teams.json`. It does not touch `data/overrides.json` or the edits in Firebase and on the phones, so app edits survive and still win over the new notebook text.

## Keeping the notebook data current

`data/teams.json` is generated from the Scouting - SA and Scouting - AUS tabs of the engineering notebook by `tools/import_notebook.py`. After the notebook changes:

- **Easiest:** ask a Claude session that has the Google Docs connector to re-read the notebook and run the importer.
- **By hand:** run `python3 tools/import_notebook.py --doc-id <doc id> --api-key <Google Cloud API key with the Docs API enabled>`. This works only if the doc is shared as "Anyone with the link can view".
- **From a saved file:** run `python3 tools/import_notebook.py --json notebook.json` on a saved Docs API response. A File > Download export won't work.

Then commit `data/teams.json`. The importer never touches `data/overrides.json`.

## Refreshing OPR

`data/opr.json` holds each Nationals team's OPR, which the match planner and team pages use. Regenerate it after each event:

```
VEX_EVENTS_KEY=<your VEX Events API key> python3 tools/fetch_opr.py
```

The key stays in your terminal: never put it in the repo. Then commit `data/opr.json`. The app works without the file (it falls back to half the season average), but the plans are better with it. How OPR is fitted is described at the top of `tools/fetch_opr.py` and in `docs/STRATEGY.md`.

## Before Nationals checklist

- [ ] Steps 1 to 6 done. Sync tested on two phones.
- [ ] Step 7 done. Our match list shows on the strategist's phone.
- [ ] Step 8 done. Play styles checked by a strategist.
- [ ] Every scout has the app on their home screen and has opened it once with signal, so it works offline.
- [ ] One practice run: scout a scrim match on every phone and plan one match in the planner.
