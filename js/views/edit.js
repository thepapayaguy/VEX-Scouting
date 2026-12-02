// #/team/<number>/edit and #/team/new - edit a team's notebook facts, stats and play style.
// Only fields that end up different from the notebook are saved (see edits.js), each stamped
// with the scout's name and the time. Everything saves on this phone first; sync copies it on.
import * as store from '../store.js';
import * as data from '../data.js';
import { FIELD, norm, describeValue, editStamp, diffToFields, RATING_LABEL, RISK_LABEL, FLAG_LABEL, REGION_LABEL } from '../edits.js';
import { icon } from '../icons.js';
import { pageHead } from '../ui.js';
import { esc, $, $$, normTeam, TEAM_RE } from '../util.js';

const SCALE = {
  'play.stack': ['None', 'Short', 'Solid', 'Elite'],
  'play.toggle': ['Ignores', 'Sometimes', 'Holds', 'Side toggles'],
  'play.defence': ['None', 'Some', 'Strong'],
};
const get = (o, p) => p.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);

export function render(root, args) {
  const isNew = args[0] === 'new';
  const number = isNew ? '' : normTeam(args[0]);
  const current = isNew ? null : data.getTeam(number);
  if (!isNew && !current) { location.replace('#/team/' + encodeURIComponent(number)); return; }
  const base = isNew ? { number: '', nationals: true } : (data.getBase(number) || { number, nationals: true }); // teams made in the app have a blank base
  const existing = isNew ? null : store.getTeamEdit(number);
  const stamps = isNew ? {} : data.editedPaths(number); // fields already edited in the app
  const showPractice = !!current?.us;

  // Values in the form, cleaned the same way the saved values are.
  const vals = {};
  for (const f of Object.values(FIELD)) vals[f.path] = norm(f.path, get(current || { nationals: true }, f.path));
  let num = number;

  const back = isNew ? '#/teams' : '#/team/' + encodeURIComponent(number);
  const baseOf = p => norm(p, get(base, p));
  const differs = p => JSON.stringify(vals[p]) !== JSON.stringify(baseOf(p));

  // ---- one field: label, control, and the "Notebook: ..." note ----
  const field = (path, inner, { label = FIELD[path].label, group = false, id = 'f-' + path.replace('.', '-') } = {}) =>
    `<div class="ef" data-path="${path}">
      <div class="ef-h">${group ? `<span id="${id}-l">${esc(label)}</span>` : `<label for="${id}">${esc(label)}</label>`}<i class="ed-dot" hidden></i></div>
      ${group ? `<div role="group" aria-labelledby="${id}-l" class="ef-ctl">${inner}</div>` : `<div class="ef-ctl">${inner}</div>`}
      <p class="ef-err" role="alert"></p>
      <p class="ef-note" hidden></p>
    </div>`;

  const text = (path, o = {}) => field(path, `<input type="text" id="f-${path.replace('.', '-')}" data-in="${path}" value="${esc(vals[path] ?? '')}" autocomplete="off" ${o.attrs || ''}>`, o);
  const area = path => field(path, `<textarea id="f-${path}" data-in="${path}" rows="3">${esc(vals[path] ?? '')}</textarea>`);
  const numeric = (path, o = {}) => field(path, `<input type="number" id="f-${path.replace('.', '-')}" data-in="${path}" inputmode="decimal" min="0" step="${o.step || 'any'}" value="${vals[path] ?? ''}">`, o);
  const select = (path, options) => field(path, `<select id="f-${path}" data-in="${path}">${options.map(([v, l]) => `<option value="${esc(v)}" ${(vals[path] ?? '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`);
  const pills = (path, items) => field(path, `<div class="seg" data-seg="${path}">${items.map(([v, l]) => `<button type="button" data-v="${v ?? ''}" aria-pressed="${vals[path] === v}">${esc(l)}</button>`).join('')}</div>`, { group: true });
  const scale = path => pills(path, [[null, 'Unknown'], ...SCALE[path].map((l, i) => [i, `${i} · ${l}`])]);
  const checks = (path, labels) => field(path, `<div class="checks">${Object.entries(labels).map(([k, l]) => `<label class="check"><input type="checkbox" data-list="${path}" value="${k}" ${vals[path].includes(k) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`, { group: true });

  const regions = Object.entries(REGION_LABEL);
  if (vals.region && !REGION_LABEL[vals.region]) regions.push([vals.region, vals.region]);
  const ratings = Object.entries(RATING_LABEL);

  // The draft checkbox only matters for teams whose For us notes started as drafts.
  const hasDraft = baseOf('forUsDraft') === true || vals.forUsDraft != null;

  const needName = !store.getSettings().scout;

  root.innerHTML = `<div class="page edit">
    <a class="back" href="${back}">${icon('back', 16)} ${isNew ? 'Teams' : esc(number)}</a>
    ${pageHead(isNew ? 'New team' : 'Edit team', isNew ? 'Add a team' : `${number} ${current.name || ''}`.trim(), isNew ? 'For a team that is not in the notebook. It is shared with the squad when sync is on.' : 'Changes are marked with an orange dot on the team page. The notebook stays as it was, and you can reset any field back to it.')}

    ${needName ? `<section class="blk edit-sec"><h2>Who is editing?</h2><label class="f">Your name<input type="text" id="by" autocomplete="name" placeholder="e.g. Sam"><span class="ef-err" id="byErr" role="alert"></span></label>
      <p class="muted small" style="margin-top:8px">Shown next to each change, so teammates know who made it.</p></section>` : ''}

    <section class="blk edit-sec" id="sec-id"><h2>Identity</h2>
      ${isNew ? `<div class="ef" data-path="number"><div class="ef-h"><label for="f-number">Team number</label></div><div class="ef-ctl"><input type="text" id="f-number" class="mono" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="e.g. 12345A"></div><p class="ef-err" id="numErr" role="alert"></p></div>` : ''}
      ${text('name')}${text('school')}
      ${select('region', [['', 'Not set'], ...regions])}
      ${field('nationals', `<label class="check"><input type="checkbox" id="f-nationals" data-bool="nationals" ${vals.nationals ? 'checked' : ''}><span>At Nationals</span></label>`)}
    </section>

    <section class="blk edit-sec" id="sec-notebook"><h2>Notebook</h2>
      ${select('rating', [['', 'Not rated'], ...ratings])}
      ${text('ratingNote')}
      ${area('seen')}
      <div class="ef-group"><h3 class="ef-sub">For us</h3>
        <p class="muted small">Two notes: what we do with this team as our partner, and what we do when they are against us. The match planner shows the one that fits.</p>
        ${area('forUsPartner')}${area('forUsOpponent')}
        ${hasDraft ? field('forUsDraft', `<label class="check"><input type="checkbox" id="f-forUsDraft" data-checked="forUsDraft" ${vals.forUsDraft !== true ? 'checked' : ''}><span>Mark drafts as checked</span></label>`, { label: 'Draft notes' }) : ''}
        ${area('forUs')}
      </div>
      ${area('awards')}${text('finish')}${area('earlier')}
    </section>

    <section class="blk edit-sec" id="sec-stats"><h2>Stats</h2>
      <div class="grid2 ef-grid">${numeric('avg')}${numeric('high')}</div>
      <div class="grid2 ef-grid">${numeric('skills.driver', { step: 1 })}${numeric('skills.prog', { step: 1 })}</div>
      <p class="ef-calc">Skills total <b id="skTotal"></b> <span>(driver + programming, worked out for you)</span></p>
      ${showPractice ? numeric('practiceSkills', { step: 1 }) : ''}
    </section>

    <section class="blk edit-sec" id="sec-play"><h2>Play style</h2>
      ${scale('play.stack')}${scale('play.toggle')}${scale('play.defence')}
      ${pills('play.park', [[null, 'Unknown'], [true, 'Yes'], [false, 'No']])}
      ${checks('risks', RISK_LABEL)}${checks('flags', FLAG_LABEL)}
    </section>

    <div class="editbar"><span class="eb-msg" id="msg" role="status" aria-live="polite"></span>
      <a class="btn" id="cancel" href="${back}">Cancel</a><button class="btn primary" id="save" type="button">Save</button></div>
  </div>`;

  // ---- notes under each field ----
  function refresh(path) {
    const el = $(`.ef[data-path="${path}"]`, root); if (!el) return;
    const d = differs(path), st = stamps[path];
    $('.ed-dot', el).hidden = !d;
    const note = $('.ef-note', el);
    note.hidden = !d;
    if (!d) { note.innerHTML = ''; return; }
    const saved = st && JSON.stringify(norm(path, get(current, path))) === JSON.stringify(vals[path]) ? `<span>${esc(editStamp(st))}</span>` : '<span>Not saved yet</span>';
    note.innerHTML = `${saved}<span>Notebook: <b>${esc(describeValue(path, baseOf(path)))}</b></span>${isNew ? '' : `<button class="btn sm ghost" type="button" data-reset="${path}">Reset</button>`}`;
  }
  const refreshAll = () => { Object.keys(FIELD).forEach(refresh); skTotal(); };
  function skTotal() {
    const d = vals['skills.driver'], p = vals['skills.prog'];
    $('#skTotal', root).textContent = d == null && p == null ? '–' : String((d || 0) + (p || 0));
  }

  function syncControl(path) {
    const el = $(`.ef[data-path="${path}"]`, root), v = vals[path];
    $$('[data-in]', el).forEach(i => { i.value = v ?? ''; });
    $$('[data-v]', el).forEach(b => b.setAttribute('aria-pressed', String(String(b.dataset.v) === String(v ?? ''))));
    $$('[data-list]', el).forEach(c => { c.checked = v.includes(c.value); });
    $$('[data-bool]', el).forEach(c => { c.checked = !!v; });
    $$('[data-checked]', el).forEach(c => { c.checked = v !== true; });
  }

  // ---- reading the form ----
  root.addEventListener('input', e => {
    const p = e.target.dataset.in;
    if (!p) return;
    vals[p] = FIELD[p].type === 'num' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value;
    vals[p] = norm(p, vals[p]);
    e.target.closest('.ef').classList.remove('err'); $('.ef-err', e.target.closest('.ef')).textContent = '';
    refresh(p); if (p.startsWith('skills.')) skTotal();
  });
  root.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.list) { vals[t.dataset.list] = norm(t.dataset.list, $$(`[data-list="${t.dataset.list}"]`, root).filter(c => c.checked).map(c => c.value)); refresh(t.dataset.list); }
    else if (t.dataset.checked) { vals.forUsDraft = t.checked ? false : (baseOf('forUsDraft') ?? true); refresh('forUsDraft'); } // ticked = checked, so no longer a draft
    else if (t.dataset.bool) { vals[t.dataset.bool] = t.checked; refresh(t.dataset.bool); }
    else if (t.tagName === 'SELECT') { vals[t.dataset.in] = norm(t.dataset.in, t.value); refresh(t.dataset.in); }
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const seg = b.closest('[data-seg]');
    if (seg) {
      const p = seg.dataset.seg, raw = b.dataset.v;
      vals[p] = raw === '' ? null : raw === 'true' ? true : raw === 'false' ? false : Number(raw);
      $$('[data-v]', seg).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      refresh(p); return;
    }
    if (b.dataset.reset) {
      const p = b.dataset.reset;
      vals[p] = baseOf(p); syncControl(p); refresh(p); if (p.startsWith('skills.')) skTotal();
      $(`.ef[data-path="${p}"] .ef-ctl input, .ef[data-path="${p}"] .ef-ctl select, .ef[data-path="${p}"] .ef-ctl textarea, .ef[data-path="${p}"] .ef-ctl button`, root)?.focus();
    }
  });
  $('#f-number', root)?.addEventListener('input', e => { num = normTeam(e.target.value); $('#numErr', root).textContent = ''; });

  // ---- save ----
  const msg = (t, err = false) => { const m = $('#msg', root); m.textContent = t; m.classList.toggle('err', err); };
  const fail = (path, text) => { const el = $(`.ef[data-path="${path}"]`, root); el.classList.add('err'); $('.ef-err', el).textContent = text; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); };

  $('#save', root).addEventListener('click', () => {
    // name
    let by = store.getSettings().scout;
    if (!by) {
      by = ($('#by', root)?.value || '').trim();
      if (!by) { $('#byErr', root).textContent = 'Enter your name so teammates can see who made the change.'; $('#by', root).focus(); msg('Add your name first.', true); return; }
    }
    // checks
    if (isNew) {
      if (!TEAM_RE.test(num)) { $('#numErr', root).textContent = 'Use the number and letters on the robot tag, like 12345A.'; $('#f-number', root).focus(); msg('Fix the team number.', true); return; }
      const dup = data.getTeam(num);
      if (dup) { $('#numErr', root).textContent = dup.hidden ? `${num} is already here but hidden. Open it from Teams with Show hidden on, then restore it.` : `${num} is already in the app. Open it from the Teams list to edit it.`; $('#f-number', root).focus(); msg('That number already exists.', true); return; }
    }
    for (const p of ['avg', 'high', 'skills.driver', 'skills.prog', 'practiceSkills']) {
      const raw = $(`[data-in="${p}"]`, root)?.value;
      if (raw !== undefined && raw !== '' && !(Number(raw) >= 0)) { fail(p, 'Enter a number, zero or more.'); msg('Fix the highlighted field.', true); return; }
    }
    const at = Date.now();
    const target = isNew ? num : number;
    const fields = diffToFields(base, vals, by, at, existing);
    const doc = { number: target, fields };
    if (isNew) doc.created = { v: true, by, at };
    if (!Object.keys(fields).length && !isNew) { location.hash = back; return; }
    if (needName) store.setSettings({ scout: by });
    const ok = store.saveTeamEdit(doc);
    if (!ok) { msg('This phone would not store the change. Free some space and try again.', true); return; }
    location.hash = '#/team/' + encodeURIComponent(target);
  });

  refreshAll();
  if (isNew) $('#f-number', root).focus(); else if (!needName) $('#f-name', root).focus({ preventScroll: true });
}
