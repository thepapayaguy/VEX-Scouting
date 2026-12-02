// #/team/<number> - one team's profile: notebook facts, play style, photo and our scouting sheets.
import * as store from '../store.js';
import * as data from '../data.js';
import * as photos from '../photos.js';
import { strength } from '../strategy.js';
import { compute, tierOf, PART_MAX, PICK, sheetDetails } from '../rubric.js';
import { ratingChip, hbar, skillsBar, sparkline } from '../charts.js';
import { watermarkSVG, countUp } from '../ui.js';
import { icon } from '../icons.js';
import { esc, $, $$, mean, num, opr1, shortDate, normTeam } from '../util.js';
import { STACK, TOGGLE, DEFENCE, FIELD, describeValue, editStamp, resetFieldDoc, resetAllDoc } from '../edits.js';

export function render(root, args) {
  if (args[0] === 'new' || args[1] === 'edit') return import('./edit.js').then(m => m.render(root, args));
  const number = normTeam(args[0]);
  let t = data.getTeam(number);
  let pendingDelete = null, confirm = '', nameAsk = false;
  let photoMsg = '';

  if (!t) {
    root.innerHTML = `<div class="page narrow"><a class="back" href="#/teams">${icon('back', 16)} Teams</a><h1>${esc(number || 'Team')}</h1>
      <p class="muted" style="margin-top:8px">This number is not in the notebook data. If you scouted it, the sheets are on the Teams list under your own events.</p>
      <p><a class="btn" href="#/scout" id="scoutNew">Scout this team</a></p></div>`;
    $('#scoutNew', root).addEventListener('click', () => { try { sessionStorage.setItem('scout.team', number); } catch (e) { /* ignore */ } });
    return;
  }

  const chip = (text, cls = '', paths = []) => `<li class="chip ${cls}">${esc(text)}${paths.length ? dot(paths) : ''}</li>`;

  // Our scouting section built from saved sheets.
  function scoutingHTML() {
    const es = store.entriesFor(number).sort((a, b) => (a.at || '').localeCompare(b.at || ''));
    if (!es.length) return `<section class="blk" id="scouting"><h2>Our scouting</h2><p class="empty">No sheets for ${esc(number)} yet. Watch one of their matches and fill in a sheet.</p></section>`;
    const scores = es.map(e => e.score);
    const avgScore = mean(scores);
    const parts = es.map(e => e.parts || (() => { const r = compute(e, e); return { auto: r.auto, sc: r.sc, tog: r.tog, end: r.end, pen: r.pen }; })());
    const pa = k => mean(parts.map(p => p[k] || 0));
    const penalties = es.reduce((n, e) => n + ['died', 'tipped', 'broke', 'fouls'].filter(k => e[k]).length, 0);
    const votes = {}; es.forEach(e => { if (e.pick) votes[e.pick] = (votes[e.pick] || 0) + 1; });
    const top = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
    const newest = [...es].reverse();
    return `<section class="blk" id="scouting"><h2>Our scouting <small>${es.length} sheet${es.length > 1 ? 's' : ''}</small></h2>
      <div class="sc-top">
        <div><div class="big mono">${num(avgScore)}<small> / 100</small></div><div class="muted small">Average sheet score · <b>${esc(tierOf(avgScore))}</b></div></div>
        <div class="spark-wrap">${sparkline(scores) || '<span class="faint small">Sparkline needs 2 sheets</span>'}</div>
      </div>
      <div class="hbars">${hbar(pa('auto'), PART_MAX.auto, 'Auto')}${hbar(pa('sc'), PART_MAX.sc, 'Score')}${hbar(pa('tog'), PART_MAX.tog, 'Toggle')}${hbar(pa('end'), PART_MAX.end, 'End')}</div>
      <p class="muted small">${penalties} penalty ${penalties === 1 ? 'incident' : 'incidents'} across ${es.length} sheets${top ? ` · most common verdict: <b>${PICK[top[0]]}</b> (${top[1]})` : ''}</p>
      <ul class="sheets">${newest.map(e => `<li class="sheet">
        <div class="sheet-top"><strong>${esc(e.event)}${e.match ? ' · ' + esc(e.match) : ''}${e.alliance ? ` · <span class="al ${e.alliance}">${e.alliance}</span>` : ''}</strong>
          <span class="mono small">${e.score}/100 · A${e.parts?.auto ?? 0} S${e.parts?.sc ?? 0} T${e.parts?.tog ?? 0} E${e.parts?.end ?? 0}${e.parts?.pen ? ' −' + e.parts.pen : ''}</span></div>
        <div class="muted small">${esc(sheetDetails(e))}</div>
        ${e.notes ? `<p>${esc(e.notes)}</p>` : ''}
        <div class="sheet-foot"><span class="muted small">${esc(e.scout || 'Unknown scout')}${e.at ? ' · ' + shortDate(e.at) : ''}${e.video ? ` · <a href="${esc(e.video)}" target="_blank" rel="noopener">Watch</a>` : ''}</span>
          ${pendingDelete === e.id ? `<span><button class="btn sm danger" data-del="${esc(e.id)}">Delete sheet</button> <button class="btn sm" data-keep>Keep</button></span>` : `<button class="btn sm ghost" data-ask="${esc(e.id)}" aria-label="Delete this sheet">${icon('trash', 16)} Delete</button>`}</div>
      </li>`).join('')}</ul></section>`;
  }

  function photoHTML() {
    const src = photos.photoFor(number) || data.photoMap[number];
    return `<section class="blk photo-blk"><h2>Robot photo</h2>
      ${src ? `<img class="robot" src="${esc(src)}" alt="Robot of team ${esc(number)}">` : `<div class="photo-empty"><p>No photo of this robot yet.</p></div>`}
      <div class="row-btns"><button class="btn" id="addPhoto" type="button">${icon('camera', 18)} ${src ? 'Replace photo' : 'Add photo'}</button>
      <input type="file" id="photoIn" accept="image/*" hidden><span class="muted small" id="photoMsg" role="status" aria-live="polite">${esc(photoMsg)}</span></div>
    </section>`;
  }

  // ---- edit markers: an orange dot, with who and when in the tooltip ----
  const at = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
  const origText = p => describeValue(p, at(data.getBase(number), p));
  const stampOf = paths => { const ps = [].concat(paths).map(p => data.editedPaths(number)[p]).filter(Boolean); return ps.sort((a, b) => b.at - a.at)[0] || null; };
  const dot = paths => {
    const hit = [].concat(paths).filter(p => data.editedPaths(number)[p]);
    if (!hit.length) return '';
    const tip = `${editStamp(stampOf(hit))}. Notebook: ${hit.map(origText).join('; ')}`;
    return `<i class="ed-dot" title="${esc(tip)}" role="img" aria-label="${esc(tip)}"></i>`;
  };
  const note = path => data.editedPaths(number)[path] ? `<p class="ed-note">${esc(editStamp(data.editedPaths(number)[path]))} · Notebook: ${esc(describeValue(path, at(data.getBase(number), path)).slice(0, 160))}</p>` : '';
  const scoutName = () => (store.getSettings().scout || '').trim();

  function editsHTML() {
    const ed = data.editedPaths(number), meta = data.editMeta(number), paths = Object.keys(ed);
    if (!paths.length && !meta.created) return '';
    const base = data.getBase(number);
    const rows = paths.map(p => {
      const cur = at(t, p);
      return `<li><span class="ed-what"><span class="ed-l">${esc(FIELD[p].label)}</span>: ${esc(describeValue(p, cur).slice(0, 200))}<small>${esc(editStamp(ed[p]))}${base ? ' · Notebook: ' + esc(describeValue(p, at(base, p)).slice(0, 200)) : ''}</small></span>
        ${base ? `<button class="btn sm" type="button" data-reset-field="${p}">Reset to notebook</button>` : ''}</li>`;
    }).join('');
    return `<section class="blk" id="edits"><h2>Team edits <small>${meta.created ? 'added in the app' : paths.length + ' field' + (paths.length === 1 ? '' : 's') + ' changed in the app'}</small></h2>
      <p class="muted small">${meta.created ? `Added by ${esc(meta.created.by || 'a teammate')}. ` : ''}These values replace the notebook ones. Export them from the More page to make them permanent.</p>
      ${rows ? `<ul class="ed-list">${rows}</ul>` : ''}
      ${base && paths.length ? `<div class="ed-tools">${confirm === 'all' ? '<button class="btn sm danger" type="button" data-reset-all-yes>Reset all edits</button> <button class="btn sm" type="button" data-cancel>Keep</button>' : '<button class="btn sm" type="button" data-reset-all>Reset all edits</button>'}</div>` : ''}
    </section>`;
  }

  // "For us": one note for when they are our partner, one for when they are against us.
  // The note the notebook gave as a single block stays under "Notebook note".
  const draftChip = path => t.forUsDraft === true && !data.editedPaths(number)[path] ? '<span class="tag draft" title="Written by Claude from the notebook note. Not checked by a strategist yet.">Draft</span>' : '';
  function forUsHTML() {
    if (t.us) return '';
    const card = (title, path) => `<section class="blk foru"><h2>${title}${dot(path)} ${draftChip(path)}</h2>${t[path] ? `<p>${esc(t[path])}</p>` : '<p class="muted">Nothing written yet.</p>'}${note(path)}</section>`;
    return card("If they're our partner", 'forUsPartner') + card("If they're against us", 'forUsOpponent') +
      (t.forUs ? `<details class="blk nbnote"><summary>Notebook note${dot('forUs')}</summary><p>${esc(t.forUs)}</p>${note('forUs')}</details>` : '');
  }

  function draw() {
    t = data.getTeam(number) || t;
    const sk = t.skills, S = strength(t, store.entriesFor(number), data.fieldMedian()), play = t.play || {};
    const chips = [];
    if (play.stack != null) chips.push(chip(STACK[play.stack], '', ['play.stack'])); else if (S.est.stack) chips.push(chip(STACK[S.stack] + ' (estimate)', 'est'));
    if (play.toggle != null) chips.push(chip(TOGGLE[play.toggle], '', ['play.toggle'])); else if (S.toggle != null) chips.push(chip(TOGGLE[S.toggle] + ' (scouted)', 'est'));
    if (play.defence != null) chips.push(chip(DEFENCE[play.defence], '', ['play.defence']));
    if (play.park != null) chips.push(chip(play.park ? 'Parks in Midfield' : 'Does not park', '', ['play.park']));
    (t.risks || []).forEach(r => chips.push(chip(data.RISK_LABEL[r] || r, 'warn', ['risks'])));
    (t.flags || []).forEach(f => chips.push(chip(data.FLAG_LABEL[f] || f, 'flag', ['flags'])));

    root.innerHTML = `<div class="page profile">
      <a class="back" href="#/teams">${icon('back', 16)} Teams</a>
      ${t.hidden ? `<div class="ed-banner"><p><b>This team is hidden.</b> It is left out of the Teams list, the field map, picks and match suggestions. ${esc(data.editMeta(number).hidden?.by ? 'Hidden by ' + data.editMeta(number).hidden.by + '.' : '')}</p><button class="btn" type="button" id="restore">Restore team</button></div>` : ''}
      <header class="p-hero ${t.us ? 'us' : ''}">
        ${t.us ? watermarkSVG('wm') : ''}
        <div class="p-num mono">${esc(t.number)}</div>
        <div class="p-id">
          <p class="eyebrow">${t.us ? 'Our team' : t.created ? 'Team added in the app' : 'Team profile'}</p>
          <h1>${esc(t.name || 'Name not in notebook')}${dot('name')}</h1>
          <p class="muted">${esc([t.school, t.region === 'other' ? 'Other' : t.region].filter(Boolean).join(' · '))}${dot(['school', 'region'])}</p>
          <p class="p-rate">${t.us ? '' : ratingChip(t.rating)}${dot(['rating'])}${t.ratingNote ? `<span class="faint small">${esc(t.ratingNote)}${dot('ratingNote')}</span>` : ''}
            ${t.nationals === false ? `<span class="badge">Not at Nationals${dot('nationals')}</span>` : ''}</p>
        </div>
      </header>

      <dl class="kpis">
        <div><dt>OPR</dt><dd class="mono">${t.opr != null ? esc(opr1(t.opr)) : '<span class="faint">–</span>'}</dd><dd class="sub">${t.opr != null ? `points added per match · ${num(t.oprMatches)} matches` : 'no OPR data yet'}</dd></div>
        <div><dt>Season average${dot('avg')}</dt><dd class="mono">${t.avg != null ? `<span data-count="${t.avg}" data-key="avg">${num(t.avg)}</span>` : '<span class="faint">Not set</span>'}</dd><dd class="sub">points per match${t.avg != null ? ' (alliance score)' : ''}</dd></div>
        <div><dt>Highest match${dot('high')}</dt><dd class="mono">${t.high != null ? `<span data-count="${t.high}" data-key="high">${num(t.high)}</span>` : '<span class="faint">–</span>'}</dd><dd class="sub">points</dd></div>
        <div><dt>Skills total${dot(['skills.driver', 'skills.prog'])}</dt><dd class="mono">${sk?.total != null ? `<span data-count="${sk.total}" data-key="skills">${num(sk.total)}</span>` : '<span class="faint">–</span>'}</dd>
          <dd class="sub">${sk && (sk.driver != null || sk.prog != null) ? `${skillsBar(sk.driver, sk.prog)}<span class="dp">Driver ${num(sk.driver ?? 0)} · Prog ${num(sk.prog ?? 0)}</span>` : 'no skills run'}</dd></div>
        <div><dt>Best finish${dot('finish')}</dt><dd class="fin">${esc(t.finish || '–')}</dd></div>
      </dl>

      <div class="p-grid">
        <div class="p-notes">
          ${t.seen ? `<section class="blk"><h2>What we've seen${dot('seen')}</h2><p>${esc(t.seen)}</p>${note('seen')}</section>` : ''}
          ${forUsHTML()}
          ${t.awards || t.earlier ? `<section class="blk"><h2>Awards and earlier results${dot(['awards', 'earlier'])}</h2>
            ${t.awards ? `<p><span class="muted">Awards</span><br>${esc(t.awards)}${note('awards')}</p>` : ''}${t.earlier ? `<p><span class="muted">Earlier</span><br>${esc(t.earlier)}${note('earlier')}</p>` : ''}</section>` : ''}
          <section class="blk"><h2>Play style</h2>${chips.length ? `<ul class="chips">${chips.join('')}</ul>` : '<p class="muted">Nothing recorded yet.</p>'}</section>
        </div>
        <div class="p-side">
          ${editsHTML()}
          ${photoHTML()}
          ${scoutingHTML()}
        </div>
      </div>

      <div class="actions">
        ${t.us ? '' : '<button class="btn primary" id="plan" type="button">Plan a match with this team</button>'}
        <a class="btn" id="scoutBtn" href="#/scout">Scout this team</a>
        <a class="btn" id="editBtn" href="#/team/${encodeURIComponent(number)}/edit">${icon('gear', 18)} Edit team</a>
        ${t.us ? '' : t.hidden ? '' : confirm === 'hide' ? '<button class="btn danger" type="button" id="hideYes">Hide team</button> <button class="btn" type="button" data-cancel>Keep</button>' : '<button class="btn ghost" type="button" id="hide">Hide team</button>'}
      </div>
      ${nameAsk && !scoutName() ? `<div class="blk" id="nameAsk"><label class="f">Your name, shown next to your edits<input type="text" id="byName" autocomplete="name" placeholder="e.g. Sam"></label><p class="status" role="alert">Enter your name, then tap the button again.</p></div>` : ''}
    </div>`;
    countUp(root, 'team' + number); // first render only; later redraws keep the final numbers
  }

  draw();

  root.addEventListener('click', async e => {
    const b = e.target.closest('button, a');
    if (!b) return;
    if (b.id === 'hide') { confirm = 'hide'; draw(); $('#hideYes', root)?.focus(); return; }
    if (b.dataset.cancel !== undefined) { confirm = ''; draw(); return; }
    if (b.id === 'hideYes' || b.id === 'restore' || b.dataset.resetField || b.dataset.resetAllYes !== undefined) {
      const who = scoutName() || ($('#byName', root)?.value || '').trim();
      if (!who) { nameAsk = true; draw(); $('#byName', root)?.focus(); return; }
      if (!scoutName()) store.setSettings({ scout: who });
      const now = Date.now(), flag = v => ({ number, fields: {}, hidden: { v, by: who, at: now } });
      confirm = ''; nameAsk = false;
      if (b.id === 'hideYes') store.saveTeamEdit(flag(true));
      else if (b.id === 'restore') store.saveTeamEdit(flag(false));
      else if (b.dataset.resetField) store.saveTeamEdit(resetFieldDoc(number, b.dataset.resetField, who, now));
      else store.saveTeamEdit(resetAllDoc(store.getTeamEdit(number), data.getBase(number), who, now));
      return;
    }
    if (b.dataset.resetAll !== undefined) { confirm = 'all'; draw(); $('[data-reset-all-yes]', root)?.focus(); return; }
    if (b.id === 'plan') { try { sessionStorage.setItem('match.partner', number); } catch (er) { /* ignore */ } location.hash = '#/match'; return; }
    if (b.id === 'scoutBtn') { try { sessionStorage.setItem('scout.team', number); } catch (er) { /* ignore */ } return; }
    if (b.id === 'addPhoto') { $('#photoIn', root).click(); return; }
    if (b.dataset.ask) { pendingDelete = b.dataset.ask; draw(); $(`[data-del="${pendingDelete}"]`, root)?.focus(); return; }
    if (b.dataset.keep !== undefined) { pendingDelete = null; draw(); return; }
    if (b.dataset.del) { pendingDelete = null; store.deleteEntry(b.dataset.del); }
  });
  root.addEventListener('change', async e => {
    if (e.target.id !== 'photoIn' || !e.target.files[0]) return;
    try {
      photoMsg = 'Saving photo…'; const m = $('#photoMsg', root); if (m) m.textContent = photoMsg;
      const url = await photos.resizeImage(e.target.files[0]);
      await photos.setPhoto(number, url);
      photoMsg = 'Photo saved on this phone' + (store.getSettings().syncCode ? ' and queued for sync.' : '.');
    } catch (err) { photoMsg = err.message; }
    draw();
  });

  const off = [store.on('entries', draw), store.on('photos', draw), store.on('teams', draw)];
  return () => off.forEach(f => f());
}
