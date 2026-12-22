// app.js — Beso web: role picker first screen, parent dashboard and
// child home. Talks to the real local API only; no fake data.
// Tokens are kept in localStorage (local dashboard). The mobile app
// uses SecureStore instead — see src/backend/client.ts.
//
// First screen (Shaun, 2026-12-22): "Who is this phone for?" —
// "I'm a parent" goes to sign-in, "I'm a child" goes to the pairing
// code. The choice is remembered on this device; a stored parent
// token goes straight to the dashboard and a stored child device
// token straight to the child home. "Not you? Switch" on both sides
// returns to the picker without signing anyone out.
const API = '';
let token = localStorage.getItem('cnc_token') || '';
let childToken = localStorage.getItem('beso_child_token') || '';
let childId = localStorage.getItem('beso_child_id') || '';
let childNameStored = localStorage.getItem('beso_child_name') || '';
let family = null;
let children = [];
let alerts = [];
let arrivals = [];
let helpRequests = [];
let limitAlerts = [];
let words = [];
let signupMode = false;
let selectedChildId = null;
let childDetails = {};
// Pairing feedback (Shaun, 2026-12-22): remember who was paired at the
// last fetch so a child pairing on another phone/browser is announced,
// and keep each Pair-tab code's waiting/success state across re-renders
// (a background refresh must not wipe the code off the screen).
let prevPaired = {};
let childrenLoaded = false;
let refreshInFlight = false;
const pairingState = {}; // childId -> {formattedCode, expiresAt, status}
const pairingPollers = {}; // childId -> interval id

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let toastTimer = null;
function showToast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}
function fmtMins(mins) {
  const m = Math.max(0, Math.round(mins || 0));
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} hr ${r} min` : `${h} hr`;
}

function showError(msg) {
  const el = $('error');
  el.hidden = !msg;
  el.textContent = msg || '';
}

async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// One top-level screen at a time: role picker, parent sign-in,
// parent dashboard, or the child side. Log out shows on the parent
// dashboard and on the paired child's home (Shaun, 2026-12-22) —
// never on sign-in, the role picker, or the child's join screen.
let currentScreen = 'role';
function showScreen(name) {
  currentScreen = name;
  $('roleCard').hidden = name !== 'role';
  $('authCard').hidden = name !== 'auth';
  $('app').hidden = name !== 'app';
  $('childApp').hidden = name !== 'child';
  $('logoutBtn').hidden = !(name === 'app' || (name === 'child' && childToken));
  showError('');
  window.scrollTo(0, 0);
}
function rememberRole(role) {
  try { localStorage.setItem('beso_role', role); } catch { /* private mode */ }
}
function setLoggedIn(on) {
  // Signed in: the dashboard. Signed out (or a stale token): back to
  // parent sign-in, since this device chose the parent role.
  showScreen(on ? 'app' : 'auth');
}

// --- auth ---
$('toggleAuth').onclick = () => {
  signupMode = !signupMode;
  $('authSubmit').textContent = signupMode ? 'Sign up' : 'Sign in';
  $('toggleAuth').textContent = signupMode ? 'Already have an account? Sign in' : 'New parent? Sign up instead';
  $('familyNameRow').hidden = !signupMode;
};
$('demoBtn').onclick = async () => {
  $('email').value = 'demo@connectednotconsumed.app';
  $('password').value = 'demo1234';
  $('authForm').requestSubmit();
};
$('authForm').onsubmit = async (e) => {
  e.preventDefault();
  showError('');
  try {
    const body = { email: $('email').value.trim(), password: $('password').value };
    if (signupMode) body.familyName = $('familyName').value.trim() || 'My family';
    const data = await api(signupMode ? '/api/auth/signup' : '/api/auth/login', { method: 'POST', body: JSON.stringify(body) });
    token = data.token;
    localStorage.setItem('cnc_token', token);
    rememberRole('parent');
    family = data.family;
    setLoggedIn(true);
    await refreshAll();
  } catch (err) {
    showError(err.message);
    // A stale token (e.g. from an old database) must not leave the
    // dashboard showing with no sign-in form. Send the user back to login.
    if (/not signed in|unauthori[sz]ed|401/i.test(err.message)) {
      token = ''; localStorage.removeItem('cnc_token');
      setLoggedIn(false);
    }
  }
};
$('logoutBtn').onclick = async () => {
  if (currentScreen === 'child') {
    // Child log out = unpair this browser; a new parent code is
    // needed to join again. Same flow as the Unpair button.
    if (!confirm('Log out? You will need a new code from your parent to join again.')) return;
    clearChildPairing();
    showScreen('role');
    showToast('Logged out. Ask your parent for a new code any time.');
    return;
  }
  try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* already out */ }
  token = ''; localStorage.removeItem('cnc_token');
  Object.keys(pairingPollers).forEach(stopPairingPoll);
  prevPaired = {}; childrenLoaded = false;
  setLoggedIn(false);
};

// --- backup ---
// Download the whole family as a JSON file. Uses raw fetch (not api(),
// which parses JSON) so the browser can save it as a file.
$('backupBtn').onclick = async () => {
  showError('');
  try {
    const res = await fetch('/api/backup', { headers: token ? { Authorization: 'Bearer ' + token } : {} });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Backup failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1]
      || `beso-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Backup downloaded — keep it somewhere safe.');
  } catch (err) {
    showError(err.message);
  }
};

// --- restore ---
// Read a backup file the parent picks, confirm the replacement in
// plain words, then POST it. The server validates the whole file
// before changing anything, so a wrong file leaves the family intact.
$('restoreBtn').onclick = async () => {
  showError('');
  const status = $('restoreStatus');
  status.hidden = true;
  const file = $('restoreFile').files[0];
  if (!file) { showError('Choose a backup file first — it is the beso-backup-….json file you downloaded.'); return; }
  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    showError('That file is not readable as a backup (it is not JSON). Nothing was changed.');
    return;
  }
  const when = backup.exportedAt ? new Date(backup.exportedAt).toLocaleString() : 'an unknown date';
  const kids = Array.isArray(backup.children) ? backup.children.length : '?';
  const ok = confirm(
    `Restore the backup from ${when} (${kids} child${kids === 1 ? '' : 'ren'})?\n\n` +
    'This replaces the family currently shown here. Your sign-in stays the same, ' +
    'and children will need their phones paired again afterwards.',
  );
  if (!ok) return;
  try {
    const data = await api('/api/backup/restore', { method: 'POST', body: JSON.stringify(backup) });
    selectedChildId = null;
    await refreshAll();
    status.hidden = false;
    status.textContent = `Restored: ${data.restored.children} children, ${data.restored.places} safe places, ` +
      `${data.restored.watchWords} watch words, ${data.restored.alerts} alerts. ` +
      'Children are unpaired now — pair each phone again from the Pair tab.';
    showToast('Backup restored.');
  } catch (err) {
    showError(err.message);
  }
};

// --- tabs ---
// Alerts badge (Shaun, 2026-12-06): the red number on the Alerts tab
// used to count only unacknowledged watch-word alerts, so a child
// arriving at school while the parent was on another tab flagged
// nothing. It now counts those plus arrivals the parent has not
// seen yet. An arrival counts as seen once the Alerts tab is opened
// (or is open when it arrives); that moment is remembered on this
// computer, the same way collapsed sections are. No server or
// database change — arrivals have no acknowledged flag to store.
const ALERTS_SEEN_KEY = 'cnc_alerts_seen_at';
function alertsSeenAt() {
  const v = Number(localStorage.getItem(ALERTS_SEEN_KEY) || '0');
  return Number.isFinite(v) ? v : 0;
}
function markAlertsSeen() {
  try { localStorage.setItem(ALERTS_SEEN_KEY, String(Date.now())); } catch { /* private mode */ }
}
function unseenArrivals() {
  const seen = alertsSeenAt();
  return arrivals.filter((a) => {
    const t = new Date(a.arrivedAt).getTime();
    return !Number.isFinite(t) || t > seen;
  }).length;
}
// Help requests count the same way as arrivals: unseen until the
// Alerts tab is opened. A child asking for help must light the badge.
function unseenHelpRequests() {
  const seen = alertsSeenAt();
  return helpRequests.filter((h) => {
    const t = new Date(h.createdAt).getTime();
    return !Number.isFinite(t) || t > seen;
  }).length;
}
// Limit alerts count the same way (same seen-stamp as help/arrivals).
function unseenLimitAlerts() {
  const seen = alertsSeenAt();
  return limitAlerts.filter((l) => {
    const t = new Date(l.createdAt).getTime();
    return !Number.isFinite(t) || t > seen;
  }).length;
}
function updateAlertBadge() {
  const n = alerts.filter((a) => !a.acknowledged).length + unseenArrivals() + unseenHelpRequests() + unseenLimitAlerts();
  $('alertCount').hidden = n === 0;
  $('alertCount').textContent = n;
}
document.querySelectorAll('.tabbar button').forEach((btn) => {
  btn.onclick = async () => {
    document.querySelectorAll('.tabbar button').forEach((b) => { b.classList.remove('active'); b.removeAttribute('aria-current'); });
    btn.classList.add('active');
    btn.setAttribute('aria-current', 'page');
    document.querySelectorAll('.tab').forEach((t) => { t.hidden = true; });
    $('tab-' + btn.dataset.tab).hidden = false;
    // Always show fresh data on a tab switch (Shaun, 2026-12-22): a
    // child may have paired, arrived or asked for help since the last
    // fetch — the dashboard must not keep saying "not paired yet".
    await refreshAll({ silent: true });
    if (btn.dataset.tab === 'alerts') { markAlertsSeen(); updateAlertBadge(); }
  };
});

// --- dashboard ---
// silent refreshes (tab switch, polling, returning to the tab) update
// in place without error banners, and never interrupt typing: if the
// parent is mid-edit in a dashboard field, a silent refresh waits for
// the next tick. A child who became paired since the last fetch is
// announced with a toast wherever the parent currently is.
async function refreshAll(opts = {}) {
  if (!token || refreshInFlight) return;
  if (opts.silent) {
    const ae = document.activeElement;
    if (ae && $('app').contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
  }
  refreshInFlight = true;
  try {
    const me = await api('/api/auth/me');
    family = me.family;
    $('familyLine').textContent = family ? `Family: ${family.name}` : '';
    children = await api('/api/children');
    if (childrenLoaded) {
      for (const c of children) {
        if (c.paired && !prevPaired[c.id]) {
          showToast(`🎉 ${c.name}'s phone is paired — you're all set.`);
          if (pairingState[c.id]) pairingState[c.id].status = 'paired';
          stopPairingPoll(c.id);
        }
      }
    }
    prevPaired = Object.fromEntries(children.map((c) => [c.id, Boolean(c.paired)]));
    childrenLoaded = true;
    childDetails = {};
    await Promise.all(children.map(async (c) => {
      try { childDetails[c.id] = await api('/api/children/' + c.id); } catch { /* card falls back to basics */ }
    }));
    alerts = await api('/api/alerts');
    arrivals = await api('/api/arrivals');
    helpRequests = await api('/api/help-requests');
    limitAlerts = await api('/api/limit-alerts');
    words = await api('/api/watch-words');
    renderHomeSummary();
    renderChildren();
    renderHelpRequests();
    renderLimitAlerts();
    renderAlerts();
    renderArrivals();
    renderWords();
    renderPairing();
    // If the Alerts tab is open when new items arrive, they are seen.
    if (!$('tab-alerts').hidden) markAlertsSeen();
    updateAlertBadge();
  } catch (err) {
    if (!opts.silent) showError(err.message);
    // A stale token (e.g. from an old database) must not leave the
    // dashboard showing with no sign-in form. Send the user back to login.
    if (/not signed in|unauthori[sz]ed|401/i.test(err.message)) {
      token = ''; localStorage.removeItem('cnc_token');
      setLoggedIn(false);
    }
  } finally {
    refreshInFlight = false;
  }
}

// Keep the dashboard live while it is on screen: light polling every
// 30 seconds, plus an immediate refresh when the tab/window regains
// visibility or focus (e.g. parent switches back from the child's
// phone). Polling pauses while the page is hidden or signed out.
function dashboardVisible() {
  return Boolean(token) && !$('app').hidden && document.visibilityState === 'visible';
}
setInterval(() => { if (dashboardVisible()) refreshAll({ silent: true }); }, 30000);
document.addEventListener('visibilitychange', () => {
  if (dashboardVisible()) refreshAll({ silent: true });
});
window.addEventListener('focus', () => {
  if (dashboardVisible()) refreshAll({ silent: true });
});

function renderHomeSummary() {
  const el = $('homeSummary');
  if (!el) return;
  const needAttention = alerts.filter((a) => !a.acknowledged).length;
  const helpWaiting = unseenHelpRequests();
  const limitWaiting = unseenLimitAlerts();
  el.classList.toggle('attention', needAttention > 0 || helpWaiting > 0 || limitWaiting > 0);
  if (!children.length) el.textContent = 'Add your first child below to get started.';
  else if (helpWaiting) el.textContent = `🆘 ${helpWaiting} help request${helpWaiting === 1 ? '' : 's'} — a child asked for help. Tap Alerts below.`;
  else if (limitWaiting) el.textContent = `⏰ ${limitWaiting} time-limit alert${limitWaiting === 1 ? '' : 's'} — a child passed an app limit. Tap Alerts below.`;
  else if (needAttention) el.textContent = `${needAttention} alert${needAttention === 1 ? '' : 's'} need${needAttention === 1 ? 's' : ''} your attention — tap Alerts below.`;
  else el.textContent = 'All quiet — no alerts need your attention. 💛';
}

function renderChildren() {
  const grid = $('childrenGrid');
  if (!children.length) {
    grid.innerHTML = `<div class="empty-state"><span class="empty-icon" aria-hidden="true">🌱</span>
      <p><strong>No children added yet.</strong></p>
      <p class="muted">Add your first child below, then pair their phone from the Pair tab.</p></div>`;
    return;
  }
  grid.innerHTML = children.map((c) => {
    const d = childDetails[c.id] || {};
    const used = d.totalMinutesToday != null ? d.totalMinutesToday : null;
    const limit = c.dailyLimitMinutes || 180;
    const pct = used != null && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
    const barClass = used != null && used > limit ? 'over' : pct >= 80 ? 'near' : '';
    const childAlerts = alerts.filter((a) => a.childId === c.id && !a.acknowledged).length;
    const a = arrivals.filter((x) => x.childId === c.id)[0];
    return `
    <div class="card child-card">
      <h3>${esc(c.name)} <span class="pill ${c.paired ? 'green' : 'grey'}">${c.paired ? 'Phone paired' : 'Not paired yet'}</span>${childAlerts ? ` <span class="pill red">${childAlerts} alert${childAlerts === 1 ? '' : 's'}</span>` : ''}</h3>
      <p class="child-meta">${c.age} years old · ${esc(c.device)}</p>
      ${used != null ? `<div class="progress">
        <div class="progress-label"><span>Screen time today</span><span>${fmtMins(used)} of ${fmtMins(limit)}</span></div>
        <div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="${limit}" aria-valuenow="${Math.min(used, limit)}" aria-label="${esc(c.name)} screen time today"><div class="progress-fill ${barClass}" style="width:${pct}%"></div></div>
        <p class="hint" style="margin:.35rem 0 0">${used > limit ? 'Over today\'s limit.' : fmtMins(limit - used) + ' left today.'}</p>
      </div>` : ''}
      <p class="child-place">${a ? `<span class="pill green">Arrived</span> ${esc(a.placeName)} · ${new Date(a.arrivedAt).toLocaleString()}` : '<span class="muted">No safe-place arrival yet today.</span>'}</p>
      <p class="child-place">Browsing: <strong>${c.internetOn ? 'On' : 'Paused'}</strong> <span class="muted">· Downtime ${esc(c.downtimeStart)}–${esc(c.downtimeEnd)}</span></p>
      <div class="child-actions">
        <button data-message="${c.id}" class="btn btn-secondary">Message</button>
        <button data-pause="${c.id}" class="btn ${c.internetOn ? 'btn-coral' : 'btn-primary'}">${c.internetOn ? 'Pause browsing' : 'Resume browsing'}</button>
        <button data-open="${c.id}" class="btn btn-primary">View ${esc(c.name)}</button>
      </div>
    </div>`;
  }).join('');
  grid.querySelectorAll('[data-open]').forEach((b) => { b.onclick = () => openChild(b.dataset.open); });
  grid.querySelectorAll('[data-pause]').forEach((b) => {
    b.onclick = async () => {
      const c = children.find((x) => x.id === b.dataset.pause);
      if (!c) return;
      b.disabled = true;
      try {
        await api('/api/children/' + c.id, { method: 'PATCH', body: JSON.stringify({ internetOn: !c.internetOn }) });
        showToast(c.internetOn ? `Browsing paused for ${c.name}.` : `Browsing back on for ${c.name}.`);
        await refreshAll();
      } catch (err) { showError(err.message); b.disabled = false; }
    };
  });
  grid.querySelectorAll('[data-message]').forEach((b) => {
    b.onclick = async () => { await openChild(b.dataset.message); $('messageText').focus(); $('messageText').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  });
}

async function openChild(id) {
  selectedChildId = id;
  const detail = await api('/api/children/' + id);
  const places = await api('/api/children/' + id + '/places');
  const rules = await api('/api/children/' + id + '/rules');
  const week = await api('/api/children/' + id + '/usage/week');
  const messages = await api('/api/children/' + id + '/messages');
  const childArrivals = await api('/api/arrivals?childId=' + id);
  const unread = messages.filter((m) => m.status !== 'read');
  $('childDetail').innerHTML = `
    <div class="card">
      <div class="collapse-head"><button class="collapse-toggle" data-collapse="today" title="Collapse this section">▾</button><h3>${esc(detail.name)} — today</h3><button id="resetLimits" class="secondary" title="Reset limits to defaults" style="padding:.2rem .6rem">Reset limits</button><button id="editChildBtn" class="secondary" style="padding:.2rem .6rem">Edit</button></div>
      <div id="editChildForm" class="inline-form" hidden>
        <label class="field">Name<input id="editChildName" value="${esc(detail.name)}"></label>
        <label class="field">Age<input id="editChildAge" type="number" min="4" max="17" value="${detail.age}"></label>
        <label class="field">Device<select id="editChildDevice">${['iPhone', 'iPad', 'Android phone', 'Android tablet'].map((d) => `<option${d === detail.device ? ' selected' : ''}>${d}</option>`).join('')}</select></label>
        <label class="field">Daily limit (minutes)<input id="editChildLimit" type="number" min="30" max="600" value="${detail.dailyLimitMinutes}"></label>
        <button id="saveChildEdit">Save</button><button id="cancelChildEdit" class="secondary" type="button">Cancel</button>
      </div>
      <div class="collapse-body" data-body="today">
      ${detail.paired ? '' : `<div class="empty-state"><span class="empty-icon" aria-hidden="true">📱</span><p><strong>${esc(detail.name)}'s phone isn't paired yet.</strong></p><p class="muted">Until it's linked there's no screen time, safe places or arrivals to show. Pair it from the <strong>Pair</strong> tab below — then this page fills in.</p></div>`}
      <div class="progress">
        <div class="progress-label"><span>Screen time today</span><span>${fmtMins(detail.totalMinutesToday)} of ${fmtMins(detail.dailyLimitMinutes)}</span></div>
        <div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="${detail.dailyLimitMinutes}" aria-valuenow="${Math.min(detail.totalMinutesToday, detail.dailyLimitMinutes)}" aria-label="${esc(detail.name)} screen time today"><div class="progress-fill ${detail.totalMinutesToday > detail.dailyLimitMinutes ? 'over' : detail.totalMinutesToday >= detail.dailyLimitMinutes * 0.8 ? 'near' : ''}" style="width:${detail.dailyLimitMinutes > 0 ? Math.min(100, Math.round(detail.totalMinutesToday / detail.dailyLimitMinutes * 100)) : 0}%"></div></div>
        <p class="hint" style="margin:.35rem 0 0">${detail.totalMinutesToday > detail.dailyLimitMinutes ? 'Over today\'s limit.' : fmtMins(detail.dailyLimitMinutes - detail.totalMinutesToday) + ' left today.'}</p>
      </div>
      <div class="row app-row app-row-head muted" style="font-size:.85rem"><span></span><span>App</span><span class="app-num">Used</span><span class="app-num">Allowed</span><span class="app-btns"></span></div>
      ${detail.usageToday.map((u) => `<div class="row app-row" draggable="true" data-app="${esc(u.appName)}"><span class="drag-handle" title="Hold and drag to move this app up or down">⠿</span><span>${esc(u.appName)} <span class="muted">${esc(u.category)}</span></span><span class="app-num">${u.minutesToday} min</span><span class="app-num">${u.limitMinutes != null ? u.limitMinutes + ' min' : 'no limit'}</span><span class="app-btns"><button data-limit-app="${esc(u.appName)}" data-limit-delta="-5" class="secondary" title="Allow 5 minutes less">−</button> <button data-limit-app="${esc(u.appName)}" data-limit-delta="5" class="secondary" title="Allow 5 minutes more">+</button> <button data-remove-app="${esc(u.appName)}" class="danger">Remove</button></span></div>`).join('') || '<p class="muted">No screen time tracked yet today.</p>'}
      <p class="hint">Hold the <strong>⠿</strong> handle next to an app and drag it up or down to put the apps in whatever order you want — the order is saved.</p>
      <p class="hint">+ and − change the time allowed on that app by 5 minutes. Reset limits puts the daily limit back to 180 minutes (3 hours), YouTube to 60 minutes allowed, and every other app back to unlimited. Remove takes the app off this list and off Per-app rules as well. To block an app without removing it, use Block under Per-app rules below.</p>
      <p class="muted">Last 7 days: ${week.map((d) => `${d.date.slice(5)}: ${d.totalMinutes}m`).join(' · ') || '—'}</p>
      </div>
      <div class="collapse-head"><button class="collapse-toggle" data-collapse="controls" title="Collapse this section">▾</button><h4>Controls</h4></div>
      <div class="collapse-body" data-body="controls">
      <label class="toggle-label"><input type="checkbox" id="internetToggle" ${detail.internetOn ? 'checked' : ''}> Internet browsing on</label>
      <p class="hint">Parent can block browsing and set downtime remotely. This is not a system-wide internet kill switch — ${esc(detail.name)}'s phone enforces the rule on itself.</p>
      <div class="inline-form">
        <label>Daily limit <input id="limitInput" type="number" value="${detail.dailyLimitMinutes}" style="width:90px"></label>
        <label>Downtime <input id="downStart" type="time" value="${detail.downtimeStart}"> – <input id="downEnd" type="time" value="${detail.downtimeEnd}"></label>
        <button id="saveControls">Save controls</button>
      </div>
      </div>
      <div class="collapse-head"><button class="collapse-toggle" data-collapse="rules" title="Collapse this section">▾</button><h4>Per-app rules</h4><button id="addRuleBtn" class="secondary" title="Add an app rule" style="padding:.2rem .6rem">+</button></div>
      <div class="collapse-body" data-body="rules">
      <div id="addRuleForm" class="inline-form" hidden>
        <input id="ruleAppName" placeholder="App name, e.g. TikTok" style="width:180px">
        <input id="ruleLimit" type="number" min="0" placeholder="Limit (min)" style="width:110px">
        <label class="toggle-label"><input type="checkbox" id="ruleBlocked"> Blocked</label>
        <button id="saveRule">Add rule</button>
      </div>
      ${rules.map((r) => `<div class="row" draggable="true" data-rule-app="${esc(r.appName || r.appToken || r.androidPackage || 'Rule')}"><span><span class="drag-handle" title="Hold and drag to move this app up or down">⠿</span> ${esc(r.appName || r.appToken || r.androidPackage || 'Rule')}</span><span>${r.limitMinutes ? r.limitMinutes + ' min' : ''} ${r.blocked ? '· Blocked' : ''} <button data-block-rule="${r.id}" class="secondary">${r.blocked ? 'Unblock' : 'Block'}</button> <button data-del-rule="${r.id}" class="danger">Remove</button></span></div>`).join('') || '<p class="muted">No per-app rules yet.</p>'}
      <p class="hint">Hold the <strong>⠿</strong> handle next to an app and drag it up or down — same order as the Today list above.</p>
      <button id="addCatalogueBtn" class="btn btn-secondary">Add monitored apps</button>
      <p class="hint">Adds TikTok, Messenger, Snapchat, WhatsApp, Instagram, YouTube, Roblox, Discord, Telegram, Reddit, X, BeReal, Threads, Chrome and Safari with starter daily limits — only the ones ${esc(detail.name)} doesn't have yet. Your existing limits stay exactly as you set them. Monitored means time, limits, downtime and blocking only: Beso cannot and will not read messages inside these apps.</p>
      </div>
      <div class="collapse-head"><button class="collapse-toggle" data-collapse="message" title="Collapse this section">▾</button><h4>Message ${esc(detail.name)}</h4></div>
      <div class="collapse-body" data-body="message">
      <p class="hint">Your message goes to ${esc(detail.name)}'s phone. On iPhone it arrives as a loud notification; on Android it can pop up over what they are doing. You will see Sent, then Delivered, then Read once they tap “Got it”.</p>
      <div class="inline-form">
        <input id="messageText" placeholder="Type a message to ${esc(detail.name)}…" maxlength="500" style="flex:1;min-width:220px">
        <button id="sendMessage">Send message</button>
      </div>
      ${unread.length ? `<div class="card" style="background:#fdf8ef;border-color:var(--teal)">
        <p class="hint" style="margin-top:0">Demo preview — this is what ${esc(detail.name)} sees on their phone:</p>
        <p style="font-size:1.2rem;margin:.5rem 0">“${esc(unread[unread.length - 1].text)}”</p>
        <button data-got-it="${unread[unread.length - 1].id}">Got it</button>
        <p class="hint">Demo only: tapping “Got it” here marks the message Read, as the child tapping it on their phone would. On a real phone the child sees this full-screen in the app, or as a notification if they are in another app.</p>
      </div>` : ''}
      ${messages.map((m) => `<div class="row"><span>“${esc(m.text)}”</span><span><span class="pill ${m.status === 'read' ? 'green' : m.status === 'delivered' ? 'amber' : 'grey'}">${m.status === 'read' ? 'Read' : m.status === 'delivered' ? 'Delivered' : 'Sent'}</span> <span class="muted">${new Date(m.readAt || m.deliveredAt || m.createdAt).toLocaleString()}</span></span></div>`).join('') || '<p class="muted">No messages sent yet.</p>'}
      </div>
      <div class="collapse-head"><button class="collapse-toggle" data-collapse="places" title="Collapse this section">▾</button><h4>Safe places</h4><button id="addPlaceBtn" class="secondary" title="Add a safe place" style="padding:.2rem .6rem">+</button></div>
      <div class="collapse-body" data-body="places">
      <div id="addPlaceForm" class="inline-form" hidden>
        <input id="placeName" placeholder="Place name, e.g. Home" style="width:160px">
        <input id="placeAddress" placeholder="Street address, e.g. 12 Smith St, Melbourne" style="flex:1;min-width:220px">
        <button id="lookupAddress" class="secondary" type="button">Look up address</button>
        <label style="display:flex;flex-direction:column;gap:.15rem;font-size:.85rem;color:var(--muted)">Arrival radius (metres)
          <input id="placeRadius" type="number" min="10" value="100" style="width:130px">
        </label>
        <button id="savePlace">Add place</button>
      </div>
      <p class="hint">Arrival radius is how close ${esc(detail.name)} needs to be to the address before it counts as arrived — 100 metres is about a street block. Use a bigger number for a large place like a school with big grounds, a smaller one if they need to be right at the address.</p>
      <p class="hint">Safe places are street addresses only — no map coordinates. Type an address and tap “Look up address” to check it on Google Maps. ${esc(detail.name)} can see these places in their app, but cannot add, change or delete them — only a parent can.</p>
      ${detail.latestArrival ? `<p><span class="pill green">Arrived</span> ${esc(detail.latestArrival.placeName)} · ${esc(detail.latestArrival.placeAddress)} · ${new Date(detail.latestArrival.arrivedAt).toLocaleString()}</p>` : ''}
      ${childArrivals.map((a) => `<div class="row"><span><span class="pill green">Arrived</span> ${esc(a.placeName)}</span><span class="muted">${esc(a.placeAddress)} · ${new Date(a.arrivedAt).toLocaleString()}</span></div>`).join('') || '<p class="muted">No arrivals yet — when ' + esc(detail.name) + ' gets to a safe place, you will be notified here.</p>'}
      ${places.map((p) => `<div class="row" data-place-row="${p.id}"><span>${esc(p.name)}<br><span class="muted">${esc(p.address || '')}</span></span><span class="muted">arrives within ${p.radiusMetres}m <button data-test-arrival="${p.id}" class="secondary">Test arrival</button> <button data-edit-place="${p.id}" class="secondary">Edit</button> <button data-del-place="${p.id}" class="danger">Remove</button></span></div>`).join('') || '<p class="muted">No safe places yet.</p>'}
      </div>
      <p><button class="danger" id="removeChild">Remove this child</button></p>
    </div>`;
  // Collapsible sections (Shaun, 2026-12-06): each section's ▾ / ▸
  // button opens or closes it, and the choice is remembered on this
  // device so a collapsed section stays collapsed next time.
  let collapsedSections = {};
  try { collapsedSections = JSON.parse(localStorage.getItem('cnc_collapsed') || '{}'); } catch { collapsedSections = {}; }
  $('childDetail').querySelectorAll('.collapse-toggle').forEach((btn) => {
    const key = btn.dataset.collapse;
    const body = $('childDetail').querySelector(`[data-body="${key}"]`);
    const apply = () => {
      const collapsed = !!collapsedSections[key];
      if (body) body.hidden = collapsed;
      btn.textContent = collapsed ? '▸' : '▾';
      btn.title = collapsed ? 'Expand this section' : 'Collapse this section';
    };
    apply();
    btn.onclick = () => {
      collapsedSections[key] = !collapsedSections[key];
      try { localStorage.setItem('cnc_collapsed', JSON.stringify(collapsedSections)); } catch { /* private mode */ }
      apply();
    };
  });
  // Edit this child: name, age, device, daily limit — no need to
  // remove and re-add the child to fix a typo.
  $('editChildBtn').onclick = () => { $('editChildForm').hidden = !$('editChildForm').hidden; $('editChildName').focus(); };
  $('cancelChildEdit').onclick = () => { $('editChildForm').hidden = true; };
  $('saveChildEdit').onclick = async () => {
    const name = $('editChildName').value.trim();
    const age = Number($('editChildAge').value);
    const dailyLimitMinutes = Number($('editChildLimit').value);
    if (!name) { showError('Give the child a name.'); return; }
    if (!Number.isInteger(age) || age < 4 || age > 17) { showError('Age must be between 4 and 17.'); return; }
    if (!Number.isInteger(dailyLimitMinutes) || dailyLimitMinutes < 30) { showError('Daily limit must be 30 minutes or more.'); return; }
    try {
      await api('/api/children/' + id, { method: 'PATCH', body: JSON.stringify({ name, age, device: $('editChildDevice').value, dailyLimitMinutes }) });
      showToast('Saved.');
      await refreshAll(); await openChild(id);
    } catch (err) { showError(err.message); }
  };
  $('internetToggle').onchange = async (e) => {
    await api('/api/children/' + id, { method: 'PATCH', body: JSON.stringify({ internetOn: e.target.checked }) });
    await refreshAll(); await openChild(id);
  };
  $('saveControls').onclick = async () => {
    await api('/api/children/' + id, { method: 'PATCH', body: JSON.stringify({
      dailyLimitMinutes: Number($('limitInput').value),
      downtimeStart: $('downStart').value, downtimeEnd: $('downEnd').value,
    }) });
    await refreshAll(); await openChild(id);
  };
  $('resetLimits').onclick = async () => {
    if (!confirm(`Reset ${detail.name}'s limits? Daily limit back to 180 minutes (3 hours), YouTube to 60 minutes allowed, and every other app back to unlimited and unblocked. Today's usage stays as it is.`)) return;
    try {
      await api('/api/children/' + id + '/usage/reset-limits', { method: 'POST' });
      await refreshAll(); await openChild(id);
    } catch (err) { showError(err.message); }
  };
  // Hold and drag an app to move it up or down the list (Shaun,
  // 2026-12-06). The new order is saved for this child, so the list
  // stays in the parent's order. The live app uses the same saved
  // order with a press-and-hold drag list.
  const appRows = [...$('childDetail').querySelectorAll('[data-app]')];
  let draggedApp = null;
  appRows.forEach((row) => {
    row.addEventListener('dragstart', (e) => {
      draggedApp = row.dataset.app;
      row.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', draggedApp); } catch { /* older browser */ }
    });
    row.addEventListener('dragend', () => { row.classList.remove('dragging'); draggedApp = null; });
    row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('drag-over'); });
    row.addEventListener('dragleave', () => { row.classList.remove('drag-over'); });
    row.addEventListener('drop', async (e) => {
      e.preventDefault();
      row.classList.remove('drag-over');
      const targetApp = row.dataset.app;
      if (!draggedApp || draggedApp === targetApp) return;
      const order = appRows.map((r) => r.dataset.app);
      const from = order.indexOf(draggedApp);
      const to = order.indexOf(targetApp);
      order.splice(to, 0, order.splice(from, 1)[0]);
      try {
        await api('/api/children/' + id + '/app-order', { method: 'POST', body: JSON.stringify({ order }) });
        await refreshAll(); await openChild(id);
      } catch (err) { showError(err.message); }
    });
  });
  // Same drag-to-reorder for the Per-app rules list (Shaun,
  // 2026-12-06). It shares the one saved order with the Today list,
  // so moving an app here moves it there too. The saved order is the
  // full app list, so apps that only have usage and no rule keep
  // their place as well.
  const ruleRows = [...$('childDetail').querySelectorAll('[data-rule-app]')];
  let draggedRule = null;
  ruleRows.forEach((row) => {
    row.addEventListener('dragstart', (e) => {
      draggedRule = row.dataset.ruleApp;
      row.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', draggedRule); } catch { /* older browser */ }
    });
    row.addEventListener('dragend', () => { row.classList.remove('dragging'); draggedRule = null; });
    row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('drag-over'); });
    row.addEventListener('dragleave', () => { row.classList.remove('drag-over'); });
    row.addEventListener('drop', async (e) => {
      e.preventDefault();
      row.classList.remove('drag-over');
      const targetApp = row.dataset.ruleApp;
      if (!draggedRule || draggedRule === targetApp) return;
      const order = detail.usageToday.map((u) => u.appName);
      rules.forEach((r) => {
        const n = r.appName || r.appToken || r.androidPackage;
        if (n && !order.includes(n)) order.push(n);
      });
      const from = order.indexOf(draggedRule);
      const to = order.indexOf(targetApp);
      if (from === -1 || to === -1) return;
      order.splice(to, 0, order.splice(from, 1)[0]);
      try {
        await api('/api/children/' + id + '/app-order', { method: 'POST', body: JSON.stringify({ order }) });
        await refreshAll(); await openChild(id);
      } catch (err) { showError(err.message); }
    });
  });
  $('childDetail').querySelectorAll('[data-limit-app]').forEach((b) => {
    b.onclick = async () => {
      const appName = b.dataset.limitApp;
      const delta = Number(b.dataset.limitDelta);
      const row = detail.usageToday.find((u) => u.appName === appName);
      if (!row) return;
      const current = row.limitMinutes != null ? row.limitMinutes : row.minutesToday;
      const limitMinutes = Math.max(0, current + delta);
      try {
        await api('/api/children/' + id + '/usage/limit', { method: 'POST', body: JSON.stringify({ appName, limitMinutes }) });
        await refreshAll(); await openChild(id);
      } catch (err) { showError(err.message); }
    };
  });
  $('childDetail').querySelectorAll('[data-remove-app]').forEach((b) => {
    b.onclick = async () => {
      const appName = b.dataset.removeApp;
      if (!confirm(`Remove ${appName} for ${detail.name}? It will leave today's list and Per-app rules as well.`)) return;
      try {
        await api('/api/children/' + id + '/usage/remove', { method: 'POST', body: JSON.stringify({ appName }) });
        await refreshAll(); await openChild(id);
      } catch (err) { showError(err.message); }
    };
  });
  $('addRuleBtn').onclick = () => { $('addRuleForm').hidden = !$('addRuleForm').hidden; $('ruleAppName').focus(); };
  $('addCatalogueBtn').onclick = async () => {
    try {
      const r = await api('/api/children/' + id + '/rules/catalogue', { method: 'POST' });
      showToast(r.added.length
        ? 'Added ' + r.added.length + ' monitored app' + (r.added.length === 1 ? '' : 's') + ' for ' + detail.name + '.'
        : detail.name + ' already has all the monitored apps.');
      await refreshAll(); await openChild(id);
    } catch (err) { showError(err.message); }
  };
  $('saveRule').onclick = async () => {
    const appName = $('ruleAppName').value.trim();
    if (!appName) { showError('Type an app name first.'); return; }
    await api('/api/children/' + id + '/rules', { method: 'POST', body: JSON.stringify({
      appName, limitMinutes: $('ruleLimit').value ? Number($('ruleLimit').value) : null,
      blocked: $('ruleBlocked').checked,
    }) });
    await refreshAll(); await openChild(id);
  };
  $('childDetail').querySelectorAll('[data-del-rule]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('Remove this app rule? It will also leave ' + detail.name + '’s Today list.')) return;
      await api('/api/rules/' + b.dataset.delRule, { method: 'DELETE' });
      await refreshAll(); await openChild(id);
    };
  });
  $('childDetail').querySelectorAll('[data-block-rule]').forEach((b) => {
    b.onclick = async () => {
      const rule = rules.find((r) => r.id === b.dataset.blockRule);
      await api('/api/rules/' + b.dataset.blockRule, { method: 'PATCH', body: JSON.stringify({ blocked: !rule.blocked }) });
      await refreshAll(); await openChild(id);
    };
  });
  $('sendMessage').onclick = async () => {
    const text = $('messageText').value.trim();
    if (!text) { showError('Type a message first.'); return; }
    await api('/api/children/' + id + '/messages', { method: 'POST', body: JSON.stringify({ text }) });
    showToast(`Message sent to ${detail.name}.`);
    await refreshAll(); await openChild(id);
  };
  $('childDetail').querySelectorAll('[data-got-it]').forEach((b) => {
    b.onclick = async () => {
      await api('/api/children/' + id + '/messages/' + b.dataset.gotIt + '/read', { method: 'POST' });
      await refreshAll(); await openChild(id);
    };
  });
  $('addPlaceBtn').onclick = () => { $('addPlaceForm').hidden = !$('addPlaceForm').hidden; $('placeName').focus(); };
  $('lookupAddress').onclick = () => {
    const q = $('placeAddress').value.trim();
    if (!q) { showError('Type an address first.'); return; }
    // Take the parent straight to Google Maps with that address shown.
    window.open('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q), '_blank');
  };
  $('savePlace').onclick = async () => {
    const name = $('placeName').value.trim();
    const address = $('placeAddress').value.trim();
    if (!name) { showError('Give the place a name first.'); return; }
    if (!address) { showError('Type the street address.'); return; }
    try {
      await api('/api/children/' + id + '/places', { method: 'POST', body: JSON.stringify({
        name, address, radiusMetres: Number($('placeRadius').value) || 100,
      }) });
      await refreshAll(); await openChild(id);
    } catch (err) { showError(err.message); }
  };
  $('childDetail').querySelectorAll('[data-test-arrival]').forEach((b) => {
    b.onclick = async () => {
      try {
        await api('/api/children/' + id + '/places/' + b.dataset.testArrival + '/test-arrival', { method: 'POST' });
        showToast('Test arrival recorded — check the Alerts tab.');
        await refreshAll(); await openChild(id);
      } catch (err) { showError(err.message); }
    };
  });
  // Edit a safe place in place: fix a name, address or radius
  // without deleting the place and losing its arrival history.
  $('childDetail').querySelectorAll('[data-edit-place]').forEach((b) => {
    b.onclick = () => {
      const p = places.find((x) => x.id === b.dataset.editPlace);
      if (!p) return;
      const row = $('childDetail').querySelector(`[data-place-row="${p.id}"]`);
      if (!row) return;
      row.innerHTML = `<span style="flex:1;min-width:220px">
          <input id="editPlaceName" value="${esc(p.name)}" style="width:150px">
          <input id="editPlaceAddress" value="${esc(p.address || '')}" style="flex:1;min-width:220px">
          <label style="font-size:.85rem;color:var(--muted)">Arrival radius (m) <input id="editPlaceRadius" type="number" min="10" value="${p.radiusMetres}" style="width:80px"></label>
        </span><span><button id="savePlaceEdit">Save</button> <button id="cancelPlaceEdit" class="secondary" type="button">Cancel</button></span>`;
      $('cancelPlaceEdit').onclick = async () => { await openChild(id); };
      $('savePlaceEdit').onclick = async () => {
        const name = $('editPlaceName').value.trim();
        const address = $('editPlaceAddress').value.trim();
        const radiusMetres = Number($('editPlaceRadius').value);
        if (!name) { showError('Give the place a name.'); return; }
        if (!address) { showError('Type the street address.'); return; }
        if (!Number.isInteger(radiusMetres) || radiusMetres < 10) { showError('Arrival radius must be 10 metres or more.'); return; }
        try {
          await api('/api/places/' + p.id, { method: 'PATCH', body: JSON.stringify({ name, address, radiusMetres }) });
          await refreshAll(); await openChild(id);
        } catch (err) { showError(err.message); }
      };
      $('editPlaceName').focus();
    };
  });
  $('childDetail').querySelectorAll('[data-del-place]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('Remove this safe place?')) return;
      await api('/api/places/' + b.dataset.delPlace, { method: 'DELETE' });
      await refreshAll(); await openChild(id);
    };
  });
  $('removeChild').onclick = async () => {
    if (!confirm(`Remove ${detail.name}? This deletes their profile, usage, alerts and places. This cannot be undone.`)) return;
    await api('/api/children/' + id, { method: 'DELETE' });
    $('childDetail').innerHTML = '';
    await refreshAll();
  };
  $('childDetail').scrollIntoView({ behavior: 'smooth' });
}

$('addChildForm').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api('/api/children', { method: 'POST', body: JSON.stringify({
      name: $('childName').value.trim(), age: Number($('childAge').value),
      device: $('childDevice').value, dailyLimitMinutes: Number($('childLimit').value) || 180,
    }) });
    $('addChildForm').reset();
    showToast('Child added — now pair their phone from the Pair tab.');
    await refreshAll();
  } catch (err) { showError(err.message); }
};

// --- help requests ---
// A child tapped "I need help" (Shaun, 2026-12-22). Shown first on
// the Alerts tab, in coral, with just who and when — the record
// stores nothing else, and it is permanent like alerts/arrivals.
function renderHelpRequests() {
  const list = $('helpRequestsList');
  if (!list) return;
  if (!helpRequests.length) {
    list.innerHTML = '<div class="empty-state"><span class="empty-icon" aria-hidden="true">💛</span><p><strong>No help requests.</strong></p><p class="muted">If a child taps “I need help”, you will see it here straight away.</p></div>';
    return;
  }
  list.innerHTML = helpRequests.map((h) => `
    <div class="card help-card">
      <h3>🆘 ${esc(h.childName || childName(h.childId))} asked for help</h3>
      <p class="muted">${new Date(h.createdAt).toLocaleString()}</p>
      <p>Check in with ${esc(h.childName || childName(h.childId))} as soon as you can. If a child may be in immediate danger, call 000. Kids Helpline 1800 55 1800.</p>
    </div>`).join('');
}

// --- time-limit alerts ---
// A child passed an app's limit (Shaun, 2026-12-22). One per
// app per day, permanent like alerts/arrivals/help.
function renderLimitAlerts() {
  const list = $('limitAlertsList');
  if (!list) return;
  if (!limitAlerts.length) {
    list.innerHTML = '<div class="empty-state"><span class="empty-icon" aria-hidden="true">⏰</span><p><strong>No time-limit alerts.</strong></p><p class="muted">If a child passes an app limit, you will see it here.</p></div>';
    return;
  }
  list.innerHTML = limitAlerts.map((l) => `
    <div class="card">
      <span class="pill amber">Time limit</span>
      <strong> ⏰ ${esc(l.childName || childName(l.childId))} passed the ${fmtMins(l.limitMinutes)} ${esc(l.appName)} limit</strong>
      <p class="muted">${fmtMins(l.usedMinutes)} used · ${new Date(l.createdAt).toLocaleString()}</p>
    </div>`).join('');
}

// --- arrivals ---
// Arrival records are permanent (Shaun, 2026-12-20): once written
// they cannot be edited or deleted — there is no delete button, and
// the database itself refuses (see schema.sql triggers).
function renderArrivals() {
  const list = $('arrivalsList');
  if (!list) return;
  if (!arrivals.length) { list.innerHTML = '<div class="empty-state"><span class="empty-icon" aria-hidden="true">📍</span><p><strong>No arrivals yet.</strong></p><p class="muted">When a child gets to a safe place, you\'ll see it here.</p></div>'; return; }
  list.innerHTML = arrivals.map((a) => `
    <div class="card">
      <span class="pill green">Arrived</span>
      <strong> ${esc(a.childName)} arrived at ${esc(a.placeName)}</strong>
      <p class="muted">${esc(a.placeAddress)} · ${new Date(a.arrivedAt).toLocaleString()}</p>
    </div>`).join('');
}

// --- alerts ---
function childName(id) {
  const c = children.find((x) => x.id === id);
  return c ? c.name : 'Unknown child';
}
function renderAlerts() {
  const list = $('alertsList');
  if (!alerts.length) { list.innerHTML = '<div class="empty-state"><span class="empty-icon" aria-hidden="true">💛</span><p><strong>All quiet.</strong></p><p class="muted">No watch-word alerts. If one ever appears, it will show the word, your child, the time and the broad place — never the message itself.</p></div>'; return; }
  list.innerHTML = alerts.map((a) => `
    <div class="card">
      <span class="pill ${a.tier}">${a.tier === 'red' ? 'Serious' : 'Review'}</span>
      <strong> ${esc(childName(a.childId))} — “${esc(a.word)}”</strong>
      <p class="muted">${new Date(a.time).toLocaleString()} · ${esc(a.broadPlace)} · ${esc(a.groupId)}</p>
      ${a.groupId === 'self-harm' ? '<p><strong>Help:</strong> Kids Helpline 1800 55 1800 · Lifeline 13 11 14 · Call 000 if a child may be in immediate danger.</p>' : ''}
      ${a.acknowledged ? '<span class="pill green">Acknowledged</span>' : `<button data-ack="${a.id}">Acknowledge</button>`}
    </div>`).join('');
  // Alert records are permanent (Shaun, 2026-12-20): acknowledging is
  // how you clear one from the badge — the record itself stays in the
  // history and cannot be edited or deleted.
  list.querySelectorAll('[data-ack]').forEach((b) => {
    b.onclick = async () => { await api('/api/alerts/' + b.dataset.ack + '/acknowledge', { method: 'POST' }); showToast('Acknowledged — the record stays in your history.'); await refreshAll(); };
  });
}

// --- watch words ---
let wordSearch = '';
function renderWords() {
  const q = wordSearch.trim().toLowerCase();
  const shown = q ? words.filter((w) => [w.word, w.groupId, w.tier].join(' ').toLowerCase().includes(q)) : words;
  const countEl = $('wordSearchCount');
  if (countEl) countEl.textContent = q ? `Showing ${shown.length} of ${words.length} words matching “${wordSearch.trim()}”.` : `${words.length} words in the library.`;
  const groups = {};
  for (const w of shown) { (groups[w.groupId] = groups[w.groupId] || []).push(w); }
  const groupLabels = { grooming: 'Grooming / predators', 'self-harm': 'Self-harm', 'eating-body': 'Eating & body image', mood: 'Mood & mental health', bullying: 'Bullying', scams: 'Scams & danger' };
  $('wordsList').innerHTML = Object.entries(groups).map(([g, list]) => `
    <div class="card word-group"><h3>${esc(groupLabels[g] || g)}</h3>
      ${list.map((w) => `<div class="row" data-word-row="${w.id}">
        <span>“${esc(w.word)}” <span class="pill ${w.tier}">${w.tier === 'red' ? 'Serious' : 'Review'}</span> ${w.isDefault ? '<span class="pill grey">Default</span>' : '<span class="pill grey">Yours</span>'} ${w.enabled ? '' : '<span class="pill grey">Off</span>'}</span>
        <span class="row-actions">
          <button data-edit-word="${w.id}" class="secondary">Edit</button>
          <button data-toggle-word="${w.id}">${w.enabled ? 'Turn off' : 'Turn on'}</button>
          <button data-del-word="${w.id}" class="danger">Remove</button>
        </span></div>`).join('')}
    </div>`).join('') || (wordSearch.trim() ? `<p>No watch words match “${esc(wordSearch.trim())}”. Try a shorter word, or clear the search.</p>` : '<p>No watch words yet.</p>');
  $('wordsList').querySelectorAll('[data-edit-word]').forEach((b) => {
    b.onclick = () => {
      const w = words.find((x) => x.id === b.dataset.editWord);
      if (!w) return;
      const row = $('wordsList').querySelector(`[data-word-row="${w.id}"]`);
      if (!row) return;
      row.innerHTML = `<span style="flex:1"><input id="editWordText" value="${esc(w.word)}" style="width:100%;max-width:320px"></span>
        <span><button id="saveWordEdit">Save</button> <button id="cancelWordEdit" class="secondary" type="button">Cancel</button></span>`;
      $('cancelWordEdit').onclick = () => { renderWords(); };
      $('saveWordEdit').onclick = async () => {
        const word = $('editWordText').value.trim();
        if (!word) { showError('Type a word first.'); return; }
        try {
          await api('/api/watch-words/' + w.id, { method: 'PATCH', body: JSON.stringify({ word }) });
          await refreshAll();
        } catch (err) { showError(err.message); }
      };
      const input = $('editWordText');
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    };
  });
  $('wordsList').querySelectorAll('[data-toggle-word]').forEach((b) => {
    b.onclick = async () => {
      const w = words.find((x) => x.id === b.dataset.toggleWord);
      await api('/api/watch-words/' + w.id, { method: 'PATCH', body: JSON.stringify({ enabled: !w.enabled }) });
      await refreshAll();
    };
  });
  $('wordsList').querySelectorAll('[data-del-word]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('Remove this word? You can restore defaults later.')) return;
      await api('/api/watch-words/' + b.dataset.delWord, { method: 'DELETE' });
      await refreshAll();
    };
  });
}
const wordSearchInput = $('wordSearch');
if (wordSearchInput) {
  wordSearchInput.oninput = () => { wordSearch = wordSearchInput.value; renderWords(); };
}
$('addWordForm').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api('/api/watch-words', { method: 'POST', body: JSON.stringify({
      word: $('wordText').value.trim(), groupId: $('wordGroup').value, tier: $('wordTier').value,
    }) });
    $('wordText').value = '';
    showToast('Watch word added.');
    await refreshAll();
  } catch (err) { showError(err.message); }
};
$('restoreDefaultsBtn').onclick = async () => {
  if (!confirm('Restore the default watch words? Words you added yourself stay; defaults you removed come back.')) return;
  try {
    await api('/api/watch-words/restore-defaults', { method: 'POST', body: JSON.stringify({}) });
    showToast('Default watch words restored.');
    await refreshAll();
  } catch (err) { showError(err.message); }
};

// --- pairing ---
// After a code is shown, poll its status every 3 seconds until the
// child enters it or it expires (Shaun, 2026-12-22) — the parent must
// see success here, not a stale "not paired yet". State lives in
// pairingState so background refreshes re-render the same code/waiting
// message instead of wiping it.
function stopPairingPoll(childId) {
  if (pairingPollers[childId]) { clearInterval(pairingPollers[childId]); delete pairingPollers[childId]; }
}
function startPairingPoll(child) {
  stopPairingPoll(child.id);
  pairingPollers[child.id] = setInterval(async () => {
    if (!token) { stopPairingPoll(child.id); return; }
    const st = pairingState[child.id];
    if (!st || st.status !== 'waiting') { stopPairingPoll(child.id); return; }
    try {
      const s = await api('/api/children/' + child.id + '/pairing/status');
      // pairedAt must be after this code was shown, so re-pairing an
      // already-paired child doesn't claim instant success.
      if (s.paired && s.pairedAt && new Date(s.pairedAt).getTime() >= st.generatedAt) {
        st.status = 'paired';
        stopPairingPoll(child.id);
        renderPairing();
        showToast(`🎉 ${child.name}'s phone is paired — you're all set.`);
        await refreshAll({ silent: true });
      } else if (!s.codePending || Date.now() > new Date(st.expiresAt).getTime()) {
        st.status = 'expired';
        stopPairingPoll(child.id);
        renderPairing();
      }
    } catch { /* transient — keep waiting until expiry */ }
  }, 3000);
}
function pairingCodeHtml(c) {
  const st = pairingState[c.id];
  if (st && st.status === 'paired') {
    return `<p class="pair-success" role="status">🎉 ${esc(c.name)}'s phone is paired — you're all set.</p>`;
  }
  if (!st) {
    return c.paired ? `<p class="pair-success" role="status">🎉 ${esc(c.name)}'s phone is paired — you're all set.</p>` : '';
  }
  if (st.status === 'waiting') {
    return `
        <p class="big-code">${esc(st.formattedCode)}</p>
        <p class="muted">Expires ${new Date(st.expiresAt).toLocaleTimeString()} · single-use · on their phone: “I'm a child”, then type this code</p>
        <p class="pair-waiting" role="status">⏳ Waiting for ${esc(c.name)} to enter the code…</p>`;
  }
  if (st.status === 'expired') {
    return `<p class="pair-expired" role="status">That code expired before it was used. Show a new code and try again.</p>`;
  }
  return '';
}
function renderPairing() {
  $('pairingBox').innerHTML = children.map((c) => {
    const st = pairingState[c.id];
    const paired = c.paired || (st && st.status === 'paired');
    const btnLabel = paired ? 'Pair another phone' : (st && st.status === 'expired' ? 'Show a new code' : 'Show a 6-digit code');
    return `
    <div class="card"><h3>${esc(c.name)}</h3>
      <p>${paired ? 'Paired ✓ — this phone is linked.' : 'Not paired yet — rules do not apply until the phone is linked.'}</p>
      <button data-pair="${c.id}" class="btn btn-primary">${btnLabel}</button>
      <div id="code-${c.id}">${pairingCodeHtml(c)}</div>
    </div>`;
  }).join('') || '<div class="empty-state"><span class="empty-icon" aria-hidden="true">📱</span><p><strong>Add a child first.</strong></p><p class="muted">Once a child is on the Home tab, you can pair their phone here.</p></div>';
  $('pairingBox').querySelectorAll('[data-pair]').forEach((b) => {
    b.onclick = async () => {
      const child = children.find((x) => x.id === b.dataset.pair);
      if (!child) return;
      b.disabled = true;
      try {
        const data = await api('/api/children/' + child.id + '/pairing/generate', { method: 'POST', body: JSON.stringify({}) });
        pairingState[child.id] = { formattedCode: data.formattedCode, expiresAt: data.expiresAt, status: 'waiting', generatedAt: Date.now() - 1000 };
        renderPairing();
        startPairingPoll(child);
      } catch (err) { showError(err.message); b.disabled = false; }
    };
  });
}

// --- role picker + child side (Shaun, 2026-12-22) ---
// The child side talks to the API with the child device token only —
// never the parent token — and only to child endpoints: my messages,
// my safe places, mark read ("Got it"), and help. There is no child
// endpoint for watch words; they stay confidential.
async function childApi(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(childToken ? { Authorization: 'Bearer ' + childToken } : {}), ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function showChildView(name) {
  $('childJoin').hidden = name !== 'join';
  $('childHome').hidden = name !== 'home';
  $('childSee').hidden = name !== 'see';
  $('childHelp').hidden = name !== 'help';
  window.scrollTo(0, 0);
}

function clearChildPairing() {
  childToken = ''; childId = ''; childNameStored = '';
  localStorage.removeItem('beso_child_token');
  localStorage.removeItem('beso_child_id');
  localStorage.removeItem('beso_child_name');
}

async function loadChildHome() {
  showScreen('child');
  showChildView('home');
  $('childGreeting').textContent = childNameStored ? `Hi, ${childNameStored}! 👋` : 'Hi! 👋';
  try {
    // Fetching messages marks them delivered on the server.
    const messages = await childApi('/api/child/messages');
    const places = await childApi('/api/child/places');
    const appsData = await childApi('/api/child/apps');
    renderChildMessages(messages);
    renderChildPlaces(places);
    renderChildApps(appsData.apps || []);
  } catch (err) {
    if (err.status === 401) {
      // Token no longer valid (e.g. family restored): pair again.
      clearChildPairing();
      showChildView('join');
      showJoinError('This phone is not linked any more — ask your parent for a new code.');
    } else {
      showError('Could not reach Beso just now. Check the Wi-Fi and tap “Check for new messages”.');
    }
  }
}

function renderChildMessages(messages) {
  const box = $('childMessages');
  if (!messages.length) {
    box.innerHTML = '<div class="empty-state"><span class="empty-icon" aria-hidden="true">💛</span><p><strong>No messages yet.</strong></p><p class="muted">When your parent sends you a message, it will appear here.</p></div>';
    return;
  }
  box.innerHTML = messages.map((m) => `
    <div class="card child-message">
      <p class="hint" style="margin:0">Message from your parent · ${new Date(m.createdAt).toLocaleString()}</p>
      <p class="message-text">“${esc(m.text)}”</p>
      ${m.status === 'read'
        ? '<span class="pill green">Got it ✓</span>'
        : `<button type="button" class="btn btn-primary role-btn" data-child-got-it="${m.id}">Got it</button>`}
    </div>`).join('');
  box.querySelectorAll('[data-child-got-it]').forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try {
        await childApi(`/api/children/${childId}/messages/${b.dataset.childGotIt}/read`, { method: 'POST', body: JSON.stringify({}) });
        showToast('Thanks — your parent knows you got it. 💛');
        await loadChildHome();
      } catch (err) {
        b.disabled = false;
        showError(err.message);
      }
    };
  });
}

// My apps today + the test-tools app picker. Usage here comes from
// the simulation buttons below until real phone monitoring exists —
// the section is labelled as testing, never as real measurement.
function renderChildApps(apps) {
  const box = $('childApps');
  if (box) {
    if (!apps.length) {
      box.innerHTML = '<p class="muted">No apps yet. Your parent can add apps and time limits for you.</p>';
    } else {
      box.innerHTML = apps.map((a) => {
        const limit = a.limitMinutes;
        const pct = limit != null && limit > 0 ? Math.min(100, Math.round((a.usedMinutes / limit) * 100)) : 0;
        const barClass = limit != null && a.usedMinutes > limit ? 'over' : pct >= 80 ? 'near' : '';
        const label = limit != null
          ? `${fmtMins(a.usedMinutes)} of ${fmtMins(limit)}${a.usedMinutes > limit ? ' — over the limit' : ''}`
          : `${fmtMins(a.usedMinutes)} · no limit`;
        return `<div class="progress">
          <div class="progress-label"><span>${esc(a.appName)}${a.blocked ? ' <span class="pill grey">Paused</span>' : ''}</span><span>${label}</span></div>
          ${limit != null ? `<div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="${limit}" aria-valuenow="${Math.min(a.usedMinutes, limit)}" aria-label="${esc(a.appName)} time today"><div class="progress-fill ${barClass}" style="width:${pct}%"></div></div>` : ''}
        </div>`;
      }).join('');
    }
  }
  const select = $('testUsageApp');
  if (select) {
    const current = select.value;
    select.innerHTML = apps.length
      ? apps.map((a) => `<option value="${esc(a.appName)}">${esc(a.appName)}</option>`).join('')
      : '<option value="">No apps yet</option>';
    if (apps.some((a) => a.appName === current)) select.value = current;
  }
}

function renderChildPlaces(places) {
  const box = $('childPlaces');
  if (!places.length) {
    box.innerHTML = '<p class="muted">No safe places yet. Your parent can add them, like home or school.</p>';
    return;
  }
  box.innerHTML = places.map((p) => `
    <div class="row"><span><strong>${esc(p.name)}</strong><br><span class="muted">${esc(p.address || '')}</span></span></div>`).join('');
}

// Help: confirm first, then an honest sent state only if the server
// accepted it. Kids Helpline is always on the help screen (index.html).
function renderChildHelp(state) {
  const body = $('childHelpBody');
  if (state === 'sent') {
    body.innerHTML = `<div class="card promise-card">
      <h3>✓ Your parent has been told</h3>
      <p>They know you need help and will check in with you. Stay somewhere you feel safe.</p></div>`;
    return;
  }
  if (state === 'confirm' || state === 'sending') {
    body.innerHTML = `<div class="card">
      <h3>Tell your parent you need help?</h3>
      <p>Your parent will get a message straight away saying you need help.</p>
      <button type="button" id="childHelpSend" class="btn btn-coral btn-block role-btn" ${state === 'sending' ? 'disabled' : ''}>${state === 'sending' ? 'Sending…' : 'Yes, tell my parent'}</button>
      <button type="button" id="childHelpCancel" class="btn btn-quiet btn-block" ${state === 'sending' ? 'disabled' : ''}>Not now</button>
    </div>`;
    $('childHelpSend').onclick = async () => {
      renderChildHelp('sending');
      try {
        await childApi('/api/child/help', { method: 'POST', body: JSON.stringify({}) });
        renderChildHelp('sent');
      } catch {
        renderChildHelp('failed');
      }
    };
    $('childHelpCancel').onclick = () => renderChildHelp('idle');
    return;
  }
  body.innerHTML = `
    <button type="button" id="childHelpStart" class="btn btn-coral btn-block role-btn">Tell my parent I need help</button>
    ${state === 'failed' ? '<p class="join-error">Sorry — that did not send. Please tell a grown-up you trust, or call Kids Helpline below. You can also try again.</p>' : ''}`;
  $('childHelpStart').onclick = () => renderChildHelp('confirm');
}

// Six big digit boxes: type, auto-advance, backspace goes back,
// paste fills them all. Join lights up only with all 6 numbers.
const digitBoxes = [...document.querySelectorAll('.digit-box')];
function joinCode() { return digitBoxes.map((b) => b.value).join(''); }
function showJoinError(msg) {
  const el = $('childJoinError');
  el.hidden = !msg;
  el.textContent = msg || '';
}
function syncJoinButton() {
  $('childJoinBtn').disabled = joinCode().length !== 6;
}
digitBoxes.forEach((box, i) => {
  box.addEventListener('input', () => {
    box.value = box.value.replace(/\D/g, '').slice(-1);
    showJoinError('');
    if (box.value && i < digitBoxes.length - 1) digitBoxes[i + 1].focus();
    syncJoinButton();
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && !box.value && i > 0) digitBoxes[i - 1].focus();
    if (e.key === 'Enter' && joinCode().length === 6) $('childJoinBtn').click();
  });
  box.addEventListener('paste', (e) => {
    e.preventDefault();
    const digits = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
    digitBoxes.forEach((b, j) => { b.value = digits[j] || ''; });
    showJoinError('');
    syncJoinButton();
    if (digits.length === 6) $('childJoinBtn').focus();
  });
});
$('childJoinBtn').onclick = async () => {
  const code = joinCode();
  if (code.length !== 6) { showJoinError('The code is 6 numbers — ask your parent to read it out again.'); return; }
  $('childJoinBtn').disabled = true;
  showJoinError('');
  try {
    // Code only: a child does not know their childId.
    const res = await fetch(API + '/api/pairing/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'That code did not work. Try again.');
    childToken = data.deviceToken;
    childId = data.childId;
    childNameStored = data.childName || '';
    localStorage.setItem('beso_child_token', childToken);
    localStorage.setItem('beso_child_id', childId);
    localStorage.setItem('beso_child_name', childNameStored);
    rememberRole('child');
    digitBoxes.forEach((b) => { b.value = ''; });
    syncJoinButton();
    showToast(childNameStored ? `🎉 You're paired with your parent — welcome, ${childNameStored}!` : "🎉 You're paired with your parent!");
    await loadChildHome();
  } catch (err) {
    // Gentle, plain words; the server's message is already plain.
    showJoinError(err.message);
    syncJoinButton();
  }
};

// Role picker + switch buttons. Switching never signs anyone out or
// unpairs anything — it only returns to "Who is this phone for?".
$('roleParentBtn').onclick = () => {
  rememberRole('parent');
  if (token) { setLoggedIn(true); refreshAll(); } else showScreen('auth');
};
$('roleChildBtn').onclick = () => {
  rememberRole('child');
  if (childToken) loadChildHome();
  else { showScreen('child'); showChildView('join'); digitBoxes[0].focus(); }
};
$('authSwitchRole').onclick = () => showScreen('role');
$('childJoinSwitch').onclick = () => showScreen('role');
$('childHomeSwitch').onclick = () => showScreen('role');
$('childSeeBtn').onclick = () => showChildView('see');
$('childSeeBack').onclick = () => showChildView('home');
$('childHelpBtn').onclick = () => { renderChildHelp('idle'); showChildView('help'); };
$('childHelpBack').onclick = () => showChildView('home');
$('childRefreshBtn').onclick = () => loadChildHome();
// Test tools (simulation only): typing is checked by the server and
// never stored; the reply is neutral either way so the confidential
// watch-word list is never revealed to the child.
$('testTypingBtn').onclick = async () => {
  const input = $('testTypingText');
  const result = $('testTypingResult');
  const text = input.value.trim();
  if (!text) { result.hidden = false; result.textContent = 'Type a sentence first, then tap Check.'; return; }
  $('testTypingBtn').disabled = true;
  try {
    await childApi('/api/child/simulate-typing', { method: 'POST', body: JSON.stringify({ text }) });
    input.value = '';
    result.hidden = false;
    result.textContent = "Thanks — that's been checked. (Test only: nothing you typed was saved.)";
  } catch (err) {
    result.hidden = false;
    result.textContent = err.message;
  } finally {
    $('testTypingBtn').disabled = false;
  }
};
document.querySelectorAll('[data-test-minutes]').forEach((b) => {
  b.onclick = async () => {
    const appName = $('testUsageApp').value;
    const result = $('testUsageResult');
    if (!appName) { result.hidden = false; result.textContent = 'No apps yet — ask your parent to add one first.'; return; }
    b.disabled = true;
    try {
      const data = await childApi('/api/child/simulate-usage', {
        method: 'POST',
        body: JSON.stringify({ appName, minutes: Number(b.dataset.testMinutes) }),
      });
      result.hidden = false;
      result.textContent = data.limitMinutes != null
        ? (data.overLimit
          ? `That's ${fmtMins(data.usedMinutes)} on ${appName} today — over your ${fmtMins(data.limitMinutes)} limit. Time for a break. 💛`
          : `That's ${fmtMins(data.usedMinutes)} of your ${fmtMins(data.limitMinutes)} on ${appName} today.`)
        : `That's ${fmtMins(data.usedMinutes)} on ${appName} today.`;
      const appsData = await childApi('/api/child/apps');
      renderChildApps(appsData.apps || []);
    } catch (err) {
      result.hidden = false;
      result.textContent = err.message;
    } finally {
      b.disabled = false;
    }
  };
});
$('childUnpairBtn').onclick = () => {
  if (!confirm('Unpair this browser? You will need a new code from your parent to join again.')) return;
  clearChildPairing();
  showChildView('join');
  showJoinError('');
  showToast('Unpaired. Ask your parent for a new code any time.');
};

// Boot: a stored token goes straight to its home (the remembered
// role wins if both exist — e.g. Shaun testing both sides in one
// browser); otherwise the remembered role's first screen; otherwise
// the role picker.
(function boot() {
  const role = localStorage.getItem('beso_role') || '';
  if (role === 'child' && childToken) { loadChildHome(); return; }
  if (role === 'parent' && token) {
    setLoggedIn(true);
    refreshAll().catch(() => { token = ''; localStorage.removeItem('cnc_token'); setLoggedIn(false); });
    return;
  }
  if (childToken) { loadChildHome(); return; }
  if (token) {
    setLoggedIn(true);
    refreshAll().catch(() => { token = ''; localStorage.removeItem('cnc_token'); setLoggedIn(false); });
    return;
  }
  if (role === 'parent') { showScreen('auth'); return; }
  if (role === 'child') { showScreen('child'); showChildView('join'); return; }
  showScreen('role');
})();
