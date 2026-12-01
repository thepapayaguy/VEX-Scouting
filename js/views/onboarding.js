// Welcome screen. A full-screen Braced-blue sheet with four steps: welcome, your name,
// team sync code, install. It opens once on first launch (flag in localStorage) and again
// from "Show welcome again" on the More page. Keyboard accessible, focus stays inside while open.
import * as store from '../store.js';
import { icon } from '../icons.js';
import { markSVG, watermarkSVG } from '../ui.js';
import { esc, $, $$ } from '../util.js';
import { platform, canPrompt, isInstalled, promptInstall } from '../install.js';

const FLAG = 'scout69153C.onboarded';
const STEPS = 4;

export function shouldShow() {
  try { return !localStorage.getItem(FLAG); } catch (e) { return false; } // no storage: do not nag on every load
}
const markDone = () => { try { localStorage.setItem(FLAG, '1'); } catch (e) { /* ignore */ } };

let openSheet = null; // only one welcome screen at a time

export function open() {
  if (openSheet) return;
  const s0 = store.getSettings();
  let step = 0, name = s0.scout || '', code = s0.syncCode || '';
  const returnFocus = document.activeElement;
  const app = $('.app');

  const el = document.createElement('div');
  el.className = 'ob';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'obTitle');
  document.body.appendChild(el);
  openSheet = el;
  app?.setAttribute('inert', ''); // nothing behind the sheet can be tabbed to or read out

  // ---- what each step shows ----
  const installBody = () => {
    const p = platform();
    const how = {
      ios: `<ol class="ob-steps"><li>Open this page in Safari.</li><li>Tap the Share button ${icon('share', 18)} at the bottom of the screen.</li><li>Choose <b>Add to Home Screen</b>, then tap <b>Add</b>.</li></ol>`,
      android: `<ol class="ob-steps"><li>Open the browser menu (the three dots).</li><li>Tap <b>Install app</b>, or <b>Add to Home screen</b>.</li></ol>`,
      desktop: `<ol class="ob-steps"><li>Look for the install icon at the right end of the address bar.</li><li>Click it, then choose <b>Install</b>.</li></ol>`,
    };
    const others = Object.keys(how).filter(k => k !== p).map(k => `<p><b>${{ ios: 'iPhone and iPad', android: 'Android', desktop: 'Laptop' }[k]}</b></p>${how[k]}`).join('');
    if (isInstalled()) return '<p>Braced Scouting is already installed on this device.</p>';
    return `${canPrompt() ? '<p><button class="btn primary" type="button" id="obInstall">Install app</button></p><p class="hintline" id="obInstallMsg" role="status"></p>' : how[p]}
      <details><summary>Using another device?</summary>${others}</details>`;
  };

  const bodies = [
    () => `<div class="ob-step"><div class="lockup">${markSVG('')}<div class="w">Braced</div><div class="n">69153C</div></div>
      <h2 id="obTitle" class="welcome-line" tabindex="-1" style="font-size:22px">Scouting and match strategy for 69153C Braced.</h2></div>`,
    () => `<div class="ob-step"><h2 id="obTitle" tabindex="-1">Your name</h2><p>It is filled in on every sheet you scout. You can change it later on the Scout page.</p>
      <label for="obName">Name</label><input type="text" id="obName" value="${esc(name)}" placeholder="e.g. Sam" autocomplete="given-name" autocapitalize="words"></div>`,
    () => `<div class="ob-step"><h2 id="obTitle" tabindex="-1">Team sync</h2><p>Enter the team sync code to share sheets, plans and the pick list with everyone on the squad.</p>
      <label for="obSync">Team sync code</label><input type="text" id="obSync" value="${esc(code)}" placeholder="e.g. braced-nationals" autocomplete="off" autocapitalize="none" spellcheck="false">
      <p class="hintline">Leave it empty and the app still works on this device.</p>
      <p><button class="btn outline" type="button" id="obSkipSync">Skip for now</button></p></div>`,
    () => `<div class="ob-step"><h2 id="obTitle" tabindex="-1">Add it to your device</h2><p>Installed, it opens full screen and works with no signal.</p>${installBody()}</div>`,
  ];

  // ---- draw one step ----
  function draw(focusInput = true) {
    el.innerHTML = `${watermarkSVG('wm')}
      <div class="ob-top"><button class="ob-skip" type="button" id="obClose">Skip</button></div>
      <div class="ob-body">${bodies[step]()}</div>
      <div class="ob-foot">
        <div>${step > 0 ? '<button class="btn ghost" type="button" id="obBack">Back</button>' : ''}</div>
        <div class="ob-dots" role="img" aria-label="Step ${step + 1} of ${STEPS}">${Array.from({ length: STEPS }, (_, i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('')}</div>
        <button class="btn primary next" type="button" id="obNext">${step === STEPS - 1 ? 'Start' : 'Next'}</button>
      </div>`;
    if (focusInput) ($('input', el) || $('#obTitle', el))?.focus({ preventScroll: true });
  }

  // Remember what was typed on the current step before leaving it.
  function save() {
    const n = $('#obName', el), c = $('#obSync', el);
    if (n) { name = n.value.trim(); store.setSettings({ scout: name }); }
    if (c) { code = c.value.trim(); if (code !== (store.getSettings().syncCode || '')) store.setSettings({ syncCode: code }); }
  }

  function close(goHome) {
    save();
    markDone();
    document.removeEventListener('keydown', onKey, true);
    app?.removeAttribute('inert');
    el.classList.add('out');
    setTimeout(() => { el.remove(); openSheet = null; }, 220);
    if (goHome) location.hash = '#/home';
    if (returnFocus && returnFocus.isConnected && !goHome) returnFocus.focus?.({ preventScroll: true });
    else $('#view')?.focus({ preventScroll: true });
  }

  function next() {
    if (step === STEPS - 1) { close(true); return; }
    save(); step++; draw();
  }

  el.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'obNext') next();
    else if (b.id === 'obBack') { save(); step--; draw(); }
    else if (b.id === 'obClose') close(false);
    else if (b.id === 'obSkipSync') { const c = $('#obSync', el); if (c) c.value = ''; step++; draw(); }
    else if (b.id === 'obInstall') {
      const ok = await promptInstall();
      const msg = $('#obInstallMsg', el);
      if (!ok && msg) msg.textContent = 'No problem. You can install it later from the browser menu.';
      if (ok) draw(false);
    }
  });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); next(); } });

  // Keep Tab inside the sheet; Escape closes it like Skip.
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(false); return; }
    if (e.key !== 'Tab') return;
    const f = $$('button, input, summary, a[href]', el).filter(x => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (!el.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener('keydown', onKey, true);

  draw();
}
