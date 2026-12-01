// #/more - settings and data: sync, VEX Events, share codes, theme, about.
import * as store from '../store.js';
import * as sync from '../sync.js';
import * as re from '../vexevents.js';
import * as data from '../data.js';
import { esc, $, copyText, download } from '../util.js';
import { pageHead, markSVG } from '../ui.js';
import { editedTeamCount, toOverridesJSON } from '../edits.js';

const editsText = () => { const n = editedTeamCount(store.getTeamEdits()); return n ? `${n} team${n === 1 ? ' has' : 's have'} been edited in the app.` : 'No teams have been edited in the app yet.'; };

export function render(root) {
  const s = store.getSettings();
  const entries = store.getEntries();
  const mine = entries.filter(e => e.mine).length;

  root.innerHTML = `
  <div class="page">
    ${pageHead('Settings', 'More', 'Sync, VEX Events, your sheets and how the app looks.')}
    <div class="more">

    <section class="blk" id="sync">
      <h2>Sync</h2>
      <p class="muted">Sync shares sheets, the pick list, plans and photos between everyone with the same code. Everything also stays on this phone, so it works offline.</p>
      <label class="f">Team sync code<input type="text" id="syncCode" value="${esc(s.syncCode)}" placeholder="e.g. braced-nationals" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
      <div class="row-btns"><button class="btn" id="syncNow" type="button">Sync now</button><span class="status" id="syncStatus" role="status" aria-live="polite"></span></div>
      <p class="muted small">Only share the code with the team. Anyone who has it can read and change your scouting data. ${sync.isConfigured() ? '' : 'Firebase is not set up in this copy of the app yet, so sync stays off. See docs/SETUP.md.'}</p>
    </section>

    <section class="blk" id="re">
      <h2>VEX Events</h2>
      <p class="muted">Lists our matches on the Match page. Get a free key at <a href="https://events.vex.com/api/v2" target="_blank" rel="noopener">events.vex.com/api/v2</a>. The key stays on this phone.</p>
      <label class="f">API key<input type="password" id="reKey" value="${esc(s.reKey)}" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
      <label class="f">Our team number<input type="text" id="ourTeam" value="${esc(s.ourTeam || data.ourNumber || '69153C')}" autocapitalize="characters" autocomplete="off" spellcheck="false"></label>
      <div class="grid2 end">
        <label class="f">Event SKU<input type="text" id="reSku" value="${esc(s.reSku)}" placeholder="RE-V5RC-26-xxxx" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
        <div><button class="btn" id="reLookup" type="button">Look up event</button></div>
      </div>
      <div class="grid2 end">
        <label class="f">Or search by name<input type="text" id="reName" placeholder="Australian National Championship" autocomplete="off"></label>
        <div><button class="btn" id="reSearch" type="button">Search</button></div>
      </div>
      <ul class="results" id="reResults"></ul>
      <p class="status" id="reStatus" role="status" aria-live="polite">${s.reEventId ? `Event set: ${esc(s.reEventName || s.reSku)} (${(s.reDivisions || []).length} division${(s.reDivisions || []).length === 1 ? '' : 's'}).` : 'No event set.'}</p>
    </section>

    <section class="blk" id="data">
      <h2>Data</h2>
      <p class="muted">${entries.length} sheet${entries.length === 1 ? '' : 's'} on this phone: ${mine} scouted here, ${entries.length - mine} from teammates.</p>
      <div class="row-btns"><button class="btn" id="copyMine" type="button">Copy my sheets code</button><button class="btn" id="csv" type="button">Download CSV</button></div>
      <textarea id="myCode" readonly hidden aria-label="Your sheets code"></textarea>
      <label class="f">Add a teammate's code<textarea id="code" placeholder="Paste a code that starts with SCOUT1:"></textarea></label>
      <div class="row-btns"><button class="btn" id="importBtn" type="button">Add to this phone</button></div>
      <p class="status" id="dataMsg" role="status" aria-live="polite"></p>
      <h3 class="sub-h">Team edits</h3>
      <p class="muted" id="editCount">${editsText()}</p>
      <div class="row-btns"><button class="btn" id="exportEdits" type="button">Export team edits</button></div>
      <p class="muted small">Copies the edits and downloads <code>overrides-edits.json</code>. To make them permanent, paste each team into the <code>"teams"</code> section of <code>data/overrides.json</code> (merge it into the team's entry if it already has one) and commit.</p>
      <textarea id="editsOut" readonly hidden aria-label="Team edits JSON"></textarea>
      <p class="status" id="editsMsg" role="status" aria-live="polite"></p>
      <h3 class="sub-h">Judges' view</h3>
      <p class="muted">The read-only link for judges (<code>#/judges</code>) shows the data in <code>data/judge-snapshot.json</code>. Export it from a phone that has everyone's sheets synced, then commit it to the repo under that name.</p>
      <div class="row-btns"><button class="btn" id="exportSnap" type="button">Export snapshot for judges</button> <a class="btn" href="#/judges" id="openJudges">Preview judges' view</a></div>
      <p class="status" id="snapMsg" role="status" aria-live="polite"></p>
    </section>

    <section class="blk">
      <h2>Appearance</h2>
      <div class="seg-tight" role="group" aria-label="Theme">
        ${['system', 'light', 'dark'].map(t => `<button type="button" data-theme="${t}" aria-pressed="${s.theme === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}
      </div>
    </section>

    <section class="blk">
      <h2>Rubric guide</h2>
      <p class="muted">How a sheet is scored out of 100, and what each cycle speed and driver skill level means.</p>
      <p><a class="btn" href="#/guide">Open the rubric guide</a></p>
    </section>

    <section class="blk" id="about">
      <h2>About</h2>
      <div class="about">${markSVG('')}<div><div class="about-word">Braced</div><div class="about-num">69153C</div></div></div>
      <p>This is the scouting tool for team 69153C Braced. Team facts come from our engineering notebook: a script turns the notebook into <code>data/teams.json</code>, and a hand-edited file adds our own play-style ratings and photos. Scouting sheets, pick lists and plans are saved on each phone first and copied to Firebase when sync is on, so everyone sees the same data. The VEX Events schedule only fills in the match planner. Nothing here is sent anywhere unless you set up sync or a VEX Events key.</p>
      <div class="row-btns"><button class="btn" id="welcomeAgain" type="button">Show welcome again</button></div>
    </section>
    </div>
  </div>`;

  const say = (id, t) => { $(id, root).textContent = t; };

  // ---- sync ----
  const showSync = () => {
    const st = sync.status();
    const t = { off: sync.isConfigured() ? 'Sync is off. Enter a sync code.' : 'Sync is off.', connecting: 'Connecting…', synced: st.pending ? `Sending ${st.pending} change${st.pending === 1 ? '' : 's'}…` : 'Synced.', offline: `Offline${st.pending ? `, ${st.pending} waiting to send` : ''}. Changes send when you are back online.`, error: st.error || 'Sync hit an error.' }[st.state];
    say('#syncStatus', t);
  };
  showSync();
  $('#syncCode', root).addEventListener('change', e => { store.setSettings({ syncCode: e.target.value.trim() }); });
  $('#syncNow', root).addEventListener('click', async () => { say('#syncStatus', 'Syncing…'); const m = await sync.syncNow(); showSync(); if (sync.status().state === 'off') say('#syncStatus', m); });

  // ---- VEX Events ----
  $('#reKey', root).addEventListener('change', e => store.setSettings({ reKey: e.target.value.trim() }));
  $('#ourTeam', root).addEventListener('change', e => store.setSettings({ ourTeam: e.target.value.trim().toUpperCase() }));
  $('#reSku', root).addEventListener('change', e => store.setSettings({ reSku: e.target.value.trim() }));

  const chooseEvent = ev => {
    store.setSettings({ reSku: ev.sku, reEventId: ev.id, reDivisions: ev.divisions, reEventName: ev.name });
    $('#reSku', root).value = ev.sku;
    say('#reStatus', `Event set: ${ev.name} (${ev.divisions.length} division${ev.divisions.length === 1 ? '' : 's'}).`);
  };
  $('#reLookup', root).addEventListener('click', async () => {
    const sku = $('#reSku', root).value.trim();
    if (!sku) { say('#reStatus', 'Enter an event SKU first.'); return; }
    store.setSettings({ reKey: $('#reKey', root).value.trim() });
    say('#reStatus', 'Looking up…');
    try { chooseEvent(await re.getEvent(sku)); } catch (err) { say('#reStatus', err.message); }
  });
  $('#reSearch', root).addEventListener('click', async () => {
    const name = $('#reName', root).value.trim(), list = $('#reResults', root);
    if (!name) { say('#reStatus', 'Type part of the event name first.'); return; }
    store.setSettings({ reKey: $('#reKey', root).value.trim() });
    say('#reStatus', 'Searching…'); list.innerHTML = '';
    try {
      const found = await re.searchEvents(name, $('#ourTeam', root).value.trim().toUpperCase() || '69153C');
      say('#reStatus', found.length ? 'Pick an event.' : 'None of our events match. Try another word, or enter the event code.');
      list.innerHTML = found.map((e, i) => `<li><button type="button" class="mrow" data-i="${i}"><span class="mn mono">${esc(e.sku)}</span><span class="mt">${esc((e.start || '').slice(0, 10))}</span><span class="mal">${esc(e.name)}${e.city ? ' · ' + esc(e.city) : ''}</span></button></li>`).join('');
      list.onclick = async ev => {
        const b = ev.target.closest('button'); if (!b) return;
        say('#reStatus', 'Loading event…');
        try { chooseEvent(await re.getEvent(found[Number(b.dataset.i)].sku)); list.innerHTML = ''; } catch (err) { say('#reStatus', err.message); }
      };
    } catch (err) { say('#reStatus', err.message); }
  });

  // ---- data ----
  $('#copyMine', root).addEventListener('click', async () => {
    const list = store.getEntries().filter(e => e.mine);
    if (!list.length) { say('#dataMsg', 'You have not scouted any sheets on this phone yet.'); return; }
    const code = store.encodeCode(list), box = $('#myCode', root);
    box.value = code; box.hidden = false;
    try { await copyText(code); say('#dataMsg', `Copied ${list.length} sheet${list.length > 1 ? 's' : ''}. Paste it into the team chat.`); }
    catch (e) { box.focus(); box.select(); say('#dataMsg', 'Your code is in the box above. Select it all, copy it and paste it into the team chat.'); }
  });
  $('#importBtn', root).addEventListener('click', () => {
    const r = store.importCode($('#code', root).value);
    if (r.error) { say('#dataMsg', r.error); return; }
    $('#code', root).value = '';
    say('#dataMsg', `Added ${r.added} sheet${r.added === 1 ? '' : 's'}${r.skipped ? `, skipped ${r.skipped} already here` : ''}.`);
  });
  $('#csv', root).addEventListener('click', () => {
    if (!store.getEntries().length) { say('#dataMsg', 'No sheets to download yet.'); return; }
    download('scouting.csv', store.toCSV(), 'text/csv');
  });

  // ---- team edits ----
  $('#exportEdits', root).addEventListener('click', async () => {
    const out = toOverridesJSON(store.getTeamEdits(), data.baseList());
    if (!Object.keys(out.teams).length) { say('#editsMsg', 'Nothing to export yet. Edit a team first.'); return; }
    const json = JSON.stringify(out, null, 1), box = $('#editsOut', root);
    box.value = json; box.hidden = false;
    download('overrides-edits.json', json, 'application/json');
    try { await copyText(json); say('#editsMsg', `Copied and downloaded ${Object.keys(out.teams).length} team${Object.keys(out.teams).length === 1 ? '' : 's'}.`); }
    catch (e) { box.focus(); box.select(); say('#editsMsg', 'Downloaded. The JSON is also in the box above if you need to copy it.'); }
  });
  const offEdits = store.on('teamEdits', () => { $('#editCount', root).textContent = editsText(); });

  // ---- judges' snapshot: everything the judges' view shows, minus anything per-phone ----
  $('#exportSnap', root).addEventListener('click', () => {
    const entries = store.getEntries().filter(e => e.source !== 'video').map(({ mine, ...e }) => e); // video sheets ship separately
    const snap = { generated: new Date().toISOString(), entries, teamEdits: store.getTeamEdits(), picklist: store.getPicklist(), plans: store.getPlans() };
    download('judge-snapshot.json', JSON.stringify(snap, null, 1), 'application/json');
    say('#snapMsg', `Downloaded judge-snapshot.json with ${entries.length} sheet${entries.length === 1 ? '' : 's'}. Commit it as data/judge-snapshot.json.`);
  });
  // Preview opens judges' mode in this tab (Exit returns here).
  $('#openJudges', root).addEventListener('click', e => {
    e.preventDefault();
    try { sessionStorage.setItem('braced.judge', '1'); } catch (er) { /* ignore */ }
    location.hash = '#/judges'; location.reload();
  });

  // ---- welcome screen ----
  $('#welcomeAgain', root).addEventListener('click', () => import('./onboarding.js').then(m => m.open()));

  // ---- theme ----
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-theme]'); if (!b) return;
    store.setSettings({ theme: b.dataset.theme });
    root.querySelectorAll('[data-theme]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  });

  const offSync = store.on('sync', showSync);
  return () => { offSync(); offEdits(); };
}
