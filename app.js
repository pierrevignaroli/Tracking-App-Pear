import { DB } from './db.js';
import { MILESTONES, levelOf, buddySvg } from './buddy.js';

/* ============================================================
   Hilfsfunktionen
   ============================================================ */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

/** Zahl aus Eingabe lesen – akzeptiert Komma und Punkt. */
function num(v) {
  if (v === null || v === undefined) return NaN;
  const s = String(v).trim().replace(/\s/g, '').replace(',', '.');
  if (s === '') return NaN;
  return Number(s);
}
const fmt = (n, d = 1) => (Number.isFinite(n) ? n.toLocaleString('de-DE', { maximumFractionDigits: d }) : '–');
const fmtFix = (n, d = 1) => (Number.isFinite(n) ? n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
const inputVal = (n) => (Number.isFinite(n) ? String(n).replace('.', ',') : '');

function fmtDuration(sec) {
  if (!Number.isFinite(sec)) return '–';
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
/** Kurz für Kacheln: „45 Min“ oder „4:12 h“ */
function fmtTimeShort(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '0 Min';
  const min = Math.round(sec / 60);
  return min < 60 ? `${min} Min` : `${Math.floor(min / 60)}:${pad(min % 60)} h`;
}
function fmtPace(secPerKm) {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0) return '–';
  const t = Math.round(secPerKm);
  return `${Math.floor(t / 60)}:${pad(t % 60)}`;
}

/* Datum */
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nowLocal = () => { const d = new Date(); return `${keyOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const parseLocal = (s) => new Date(s.length === 10 ? s + 'T00:00' : s);
const dayKey = (s) => s.slice(0, 10);
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
function weekStart(d) { const x = startOfDay(d); return addDays(x, -((x.getDay() + 6) % 7)); }

function fmtDay(s) {
  const d = parseLocal(s);
  const k = keyOf(d), today = new Date();
  if (k === keyOf(today)) return 'Heute';
  if (k === keyOf(addDays(today, -1))) return 'Gestern';
  const opts = { weekday: 'short', day: 'numeric', month: 'short' };
  if (d.getFullYear() !== today.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString('de-DE', opts);
}
const fmtTime = (s) => s.slice(11, 16);
const fmtShortDate = (ms) => new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });

/* ============================================================
   Sportarten – Felder, Berechnungen, Texte
   ============================================================ */
// Pierres Übungen in Trainings-Reihenfolge, mit Startwerten fürs erste Mal [kg, Wdh.]
const EXERCISE_DEFAULTS = [
  ['Latzug Langhantel', 95, 10],
  ['Latzug Kurz', 95, 10],
  ['Rudermaschine T-Bar', 55, 10],
  ['Bankdrücken Liegend Dual', 70, 10],
  ['Rückenstrecker', 20, 10],
  ['Butterfly', 90, 10],
  ['Trizeps Kabelzug Stange', 50, 9],
  ['Trizeps Kabelzug Seil', 35, 12],
  ['Schulter Seitheben', 16, 10],
  ['Bizeps Curl W', 35, 9],
  ['Bizeps Kabelzug Stange', 60, 10],
  ['Hintere Schulter Butterfly', 65, 10],
  ['Beinpresse', 157, 10],
  ['Beinbeuger', 120, 10],
  ['Beinstrecker', 95, 12],
  ['Waden', 117, 10],
  ['Adduktoren', 65, 10],
];
const DEFAULT_EXERCISES = EXERCISE_DEFAULTS.map((x) => x[0]);
const DEFAULT_SETS = 3;

const SPORTS = {
  gym: {
    name: 'Gym', icon: '🏋️', color: '#ff7a45', sub: 'Übung, Gewicht, Wdh., Sätze',
    fields: [
      { k: 'exercise', type: 'exercise', label: 'Übung' },
      { k: 'weight', label: 'Gewicht', unit: 'kg', min: 0, steps: [-2.5, 2.5], keep: true },
      { k: 'reps', label: 'Wiederholungen', unit: 'Wdh.', int: true, gt0: true, steps: [-1, 1], keep: true, half: true },
      { k: 'sets', label: 'Sätze', unit: 'Sätze', int: true, gt0: true, steps: [-1, 1], keep: true, half: true },
    ],
    calc: (d) => {
      const vol = d.weight * d.reps * d.sets;
      return [['Volumen', Number.isFinite(vol) ? `${fmt(vol, 0)} kg` : null], ['Geschätztes 1RM', Number.isFinite(oneRM(d)) ? `${fmt(oneRM(d), 1)} kg` : null]];
    },
    title: (e) => e.data.exercise,
    summary: (d) => `${d.sets} × ${d.reps} Wdh. · ${fmt(d.weight)} kg`,
  },
  bike: {
    name: 'Fahrrad', icon: '🚴', color: '#4aa8ff', sub: 'Stufe, Dauer, Strecke',
    fields: [
      { k: 'level', label: 'Stufe', unit: 'Stufe', min: 0, steps: [-1, 1], keep: true },
      { k: 'duration', type: 'duration', label: 'Dauer', parts: 'ms', gt0: true },
      { k: 'distance', label: 'Strecke', unit: 'km', gt0: true },
    ],
    calc: (d) => [['Ø Geschwindigkeit', speedOf(d) ? `${fmt(speedOf(d), 1)} km/h` : null]],
    summary: (d) => `${fmt(d.distance, 2)} km · ${fmtDuration(d.duration)} · Stufe ${fmt(d.level)}`,
  },
  treadmill: {
    name: 'Laufband', icon: '🏃‍♂️', color: '#b57bff', sub: 'Steigung, Tempo, Dauer, Strecke',
    fields: [
      { k: 'incline', label: 'Steigung', unit: '%', min: 0, steps: [-0.5, 0.5], keep: true, half: true },
      { k: 'speed', label: 'Geschwindigkeit', unit: 'km/h', gt0: true, steps: [-0.5, 0.5], keep: true, half: true },
      { k: 'duration', type: 'duration', label: 'Dauer', parts: 'ms', gt0: true },
      { k: 'distance', label: 'Strecke', unit: 'km', optional: true, hint: 'Leer lassen = wird aus Tempo × Dauer berechnet' },
    ],
    calc: (d) => {
      const dist = treadmillDistance(d);
      return [['Strecke', Number.isFinite(dist) && dist > 0 ? `${fmt(dist, 2)} km` : null], ['Pace', dist > 0 && d.duration > 0 ? `${fmtPace(d.duration / dist)} /km` : null]];
    },
    summary: (d) => `${fmt(d.distance, 2)} km · ${fmtDuration(d.duration)} · ${fmt(d.speed)} km/h · ${fmt(d.incline)} %`,
  },
  run: {
    name: 'Joggen', icon: '🏃', color: '#3ddc97', sub: 'Strecke, Dauer → Pace',
    fields: [
      { k: 'distance', label: 'Strecke', unit: 'km', gt0: true },
      { k: 'duration', type: 'duration', label: 'Dauer', parts: 'hms', gt0: true },
    ],
    calc: (d) => [
      ['Pace', d.distance > 0 && d.duration > 0 ? `${fmtPace(d.duration / d.distance)} /km` : null],
      ['Ø Geschwindigkeit', speedOf(d) ? `${fmt(speedOf(d), 1)} km/h` : null],
    ],
    summary: (d) => `${fmt(d.distance, 2)} km · ${fmtDuration(d.duration)} · ${fmtPace(d.duration / d.distance)} /km`,
  },
  weight: {
    name: 'Gewicht', icon: '⚖️', color: '#ffc53d', sub: 'Körpergewicht',
    fields: [{ k: 'weight', label: 'Körpergewicht', unit: 'kg', gt0: true, steps: [-0.1, 0.1] }],
    calc: () => [],
    summary: (d) => `${fmtFix(d.weight, 1)} kg`,
  },
  dart: {
    name: 'Dart', icon: '🎯', color: '#ff5c8a', sub: '501-Zähler, 99-Darts-Training',
    fields: [
      { k: 'darts', label: 'Anzahl Darts', unit: 'Darts', int: true, gt0: true, half: true },
      { k: 'points', label: 'Gesamtpunktzahl', unit: 'Pkt.', int: true, min: 0, half: true },
    ],
    calc: (d) => [['3-Dart-Average', d.darts > 0 && Number.isFinite(d.points) ? fmtFix(dartAvg(d), 2) : null]],
    title: (e) => (e.data.mode === '99' ? 'Dart 99er-Training' : e.data.start ? `Dart ${e.data.start}` : 'Dart'),
    summary: (d) => (d.mode === '99'
      ? `Ø ${fmtFix(dartAvg(d), 2)} · ${d.darts} Darts · ${d.points} Pkt.`
      : d.start
      ? `Ø ${fmtFix(dartAvg(d), 2)} · ${d.darts} Darts · ${d.finished ? `Check-out ${d.checkout}` : 'nicht ausgecheckt'}`
      : `Ø ${fmtFix(dartAvg(d), 2)} · ${d.darts} Darts · ${d.points} Pkt.`),
  },
  pushup: {
    name: 'Liegestütze', icon: '💪', color: '#2ec4b6', sub: 'Zählen, Meilensteine, Charakter',
    fields: [{ k: 'reps', label: 'Anzahl Liegestütze', unit: 'Stück', int: true, gt0: true, steps: [-5, -1, 1, 5] }],
    calc: () => [],
    summary: (d) => `${fmt(d.reps, 0)} Liegestütze${d.source === 'kamera' ? ' · 📷 gezählt' : ''}`,
  },
};
const SPORT_KEYS = Object.keys(SPORTS);

function oneRM(d) { if (!(d.weight > 0 && d.reps > 0)) return NaN; return d.reps === 1 ? d.weight : d.weight * (1 + d.reps / 30); }
function speedOf(d) { return d.distance > 0 && d.duration > 0 ? d.distance / (d.duration / 3600) : 0; }
function treadmillDistance(d) { return d.distance > 0 ? d.distance : (d.speed > 0 && d.duration > 0 ? d.speed * d.duration / 3600 : NaN); }
const dartAvg = (d) => (d.points / d.darts) * 3;
const durationOf = (e) => (e.data && e.data.duration > 0 ? e.data.duration : 0);
const distanceOf = (e) => (['bike', 'treadmill', 'run'].includes(e.type) && e.data.distance > 0 ? e.data.distance : 0);
const isTraining = (e) => e.type !== 'weight';
const pushTotal = () => state.entries.reduce((s, e) => s + (e.type === 'pushup' && e.data.reps > 0 ? e.data.reps : 0), 0);

/* ============================================================
   Zustand
   ============================================================ */
const state = {
  entries: [],          // sortiert: neueste zuerst
  customExercises: [],
  histFilter: 'all',
  histLimit: 150,
  statSport: 'gym',
  statRange: '90',
  statExercise: null,
  hideInstallHint: false,
  lastBackup: 0,          // Zeitpunkt der letzten Sicherung (ms)
  backupSnoozed: false,   // Erinnerung für diese Sitzung ausgeblendet
};

function sortEntries() { state.entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0))); }
const byType = (t) => state.entries.filter((e) => e.type === t);

/** Übungen in fester Reihenfolge: Pierres Liste, dann eigene. */
function exerciseList() {
  return [...new Set([...DEFAULT_EXERCISES, ...state.customExercises])];
}
/** Übungen, die nur noch in alten Einträgen vorkommen. */
function legacyExercises() {
  const list = exerciseList(), out = [];
  for (const e of state.entries) if (e.type === 'gym' && !list.includes(e.data.exercise) && !out.includes(e.data.exercise)) out.push(e.data.exercise);
  return out;
}
/** Vorschlag für Gewicht/Wdh./Sätze: letzter Eintrag der Übung, sonst Startwert. */
function gymSuggestion(ex) {
  const last = state.entries.find((x) => x.type === 'gym' && x.data.exercise === ex);
  if (last) return { weight: last.data.weight, reps: last.data.reps, sets: last.data.sets };
  const lastAny = state.entries.find((x) => x.type === 'gym');
  const d = EXERCISE_DEFAULTS.find((x) => x[0] === ex);
  return { weight: d ? d[1] : NaN, reps: d ? d[2] : NaN, sets: lastAny ? lastAny.data.sets : DEFAULT_SETS };
}
/** Nächste Übung der Liste nach der zuletzt eingetragenen. */
function nextExercise() {
  const list = exerciseList();
  const last = state.entries.find((x) => x.type === 'gym');
  if (!last) return list[0];
  const i = list.indexOf(last.data.exercise);
  return i < 0 ? list[0] : list[(i + 1) % list.length];
}

/* ============================================================
   UI-Grundlagen: Toast, Modal, Router
   ============================================================ */
let toastTimer;
let viewCleanup = null; // z. B. Kamera ausschalten, wenn die Seite verlassen wird
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

function confirmDialog(title, text, okLabel = 'Löschen', danger = true) {
  return new Promise((resolve) => {
    const m = $('#modal');
    m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3><p>${esc(text)}</p>
      <button class="btn ${danger ? 'danger' : ''}" data-ok>${esc(okLabel)}</button>
      <button class="btn secondary" data-cancel>Abbrechen</button></div>`;
    m.hidden = false;
    const close = (v) => { m.hidden = true; m.innerHTML = ''; resolve(v); };
    $('[data-ok]', m).onclick = () => close(true);
    $('[data-cancel]', m).onclick = () => close(false);
    m.onclick = (ev) => { if (ev.target === m) close(false); };
  });
}

const view = () => $('#view');
function setHeader(title, back) {
  $('#title').textContent = title;
  const b = $('#backBtn');
  b.hidden = !back;
  b.onclick = back ? () => (history.length > 1 ? history.back() : (location.hash = back)) : null;
}
function setTab(tab) { $$('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab)); }
const go = (hash) => { location.hash = hash; };

/** Zeigt einen Fehler sichtbar an, statt einen leeren Bildschirm zu lassen. Daten bleiben unangetastet. */
function showFatal(title, err) {
  console.error(err);
  const msg = err && (err.stack || err.message) ? String(err.message || err) : String(err || '');
  view().innerHTML = `<div class="card"><h2>Hoppla</h2>
    <p style="margin:0 0 8px;font-weight:700">${esc(title)}</p>
    <p class="small muted" style="margin:0 0 14px">Deine gespeicherten Einträge sind davon nicht betroffen.</p>
    <button class="btn" onclick="location.reload()">Neu laden</button>
    <button class="btn secondary" onclick="window.pearRepair && window.pearRepair()">App reparieren (Daten bleiben erhalten)</button>
    <p class="hint" style="word-break:break-word">Technisch: ${esc(msg)}</p></div>`;
}

function route() {
  try {
    routeInner();
  } catch (err) {
    showFatal('Diese Seite konnte nicht angezeigt werden.', err);
  }
}

function routeInner() {
  const parts = (location.hash.replace(/^#\/?/, '') || '').split('/');
  const [p0, p1, p2] = parts;
  if (viewCleanup) { const c = viewCleanup; viewCleanup = null; try { c(); } catch (e) { console.warn(e); } }
  window.scrollTo(0, 0);
  document.body.classList.remove('immersive', 'camera');
  switch (p0) {
    case '': return renderHome();
    case 'add':
      if (p1 === 'dart' && p2 !== 'manuell') return renderDart();
      if (p1 === 'pushup' && p2 === 'kamera') return renderPushCam();
      if (p1 === 'pushup' && p2 !== 'manuell') return renderPushup();
      return p1 && SPORTS[p1] ? renderForm(p1) : renderAddPicker();
    case 'edit': {
      const e = state.entries.find((x) => x.id === p1);
      return e ? renderForm(e.type, e) : go('#/history');
    }
    case 'history': return renderHistory();
    case 'stats': if (p1 && SPORTS[p1]) state.statSport = p1; return renderStats();
    case 'settings': return renderSettings();
    default: return go('#/');
  }
}

/* ============================================================
   Gemeinsame Bausteine
   ============================================================ */
function entryItem(e, showDate = false) {
  const sp = SPORTS[e.type];
  const title = sp.title ? sp.title(e) : sp.name;
  return `<div class="item" data-edit="${esc(e.id)}" style="--c:${sp.color}">
    <div class="badge">${sp.icon}</div>
    <div class="txt"><div class="t">${esc(title)}</div><div class="s">${esc(sp.summary(e.data))}${e.note ? ' · ' + esc(e.note) : ''}</div></div>
    <div class="r">${showDate ? esc(fmtDay(e.date)) + '<br>' : ''}${esc(fmtTime(e.date))}</div>
  </div>`;
}
function bindEditLinks(root) {
  $$('[data-edit]', root).forEach((el) => { el.onclick = () => go('#/edit/' + el.dataset.edit); });
}
const kpi = (v, l, unit = '') => `<div class="kpi"><div class="v">${v}${unit ? `<small>${unit}</small>` : ''}</div><div class="l">${l}</div></div>`;

/* ============================================================
   Sicherung: Status & Erinnerung
   ============================================================ */
const BACKUP_DAYS = 7;
function backupAgeText() {
  if (!state.lastBackup) return 'Noch keine Sicherung erstellt';
  const days = Math.round((startOfDay(new Date()) - startOfDay(new Date(state.lastBackup))) / 864e5);
  const when = days <= 0 ? 'heute' : days === 1 ? 'gestern' : `vor ${days} Tagen`;
  return `Letzte Sicherung: ${when}`;
}
function backupDue() {
  if (!state.entries.length) return false;
  return !state.lastBackup || Date.now() - state.lastBackup > BACKUP_DAYS * 864e5;
}
function backupBanner() {
  if (!backupDue() || state.backupSnoozed) return '';
  return `<div class="banner backup"><div style="flex:1"><b>💾 Zeit für eine Sicherung</b><br>
    <span class="muted">${esc(backupAgeText())}. Sichere deine Daten in iCloud Drive, damit sie bei einem neuen Handy nicht verloren gehen.</span>
    <div class="row" style="margin-top:10px"><button class="btn small" data-backup>Jetzt sichern</button><button class="btn small secondary" data-snooze>Später</button></div>
  </div></div>`;
}
function bindBackupButtons(root, rerender) {
  $$('[data-backup]', root).forEach((b) => { b.onclick = async () => { if (await exportData()) rerender(); }; });
  $$('[data-snooze]', root).forEach((b) => { b.onclick = () => { state.backupSnoozed = true; rerender(); }; });
  $$('[data-restore]', root).forEach((b) => { b.onclick = pickImportFile; });
}

/* ============================================================
   Übersicht (Dashboard)
   ============================================================ */
function renderHome() {
  setHeader('Übersicht'); setTab('home');
  const all = state.entries;
  const isStandalone = window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const installHint = !isStandalone && !state.hideInstallHint
    ? `<div class="banner"><div><b>Tipp:</b> In Safari unten auf <b>Teilen</b> tippen und <b>„Zum Home-Bildschirm“</b> wählen. Dann startet die App wie eine normale iPhone-App.</div><button id="hideHint" aria-label="Ausblenden">×</button></div>`
    : '';

  if (!all.length) {
    view().innerHTML = `${installHint}<div class="card empty"><div class="big-ic">🍐</div>
      <h3 style="margin:0 0 6px;color:var(--text)">Willkommen!</h3>
      <p>Noch keine Einträge. Leg mit deinem ersten Training los.</p>
      <a class="btn" href="#/add">Ersten Eintrag anlegen</a>
      <p class="small" style="margin:18px 0 8px">Neues Handy? Hol deine Daten aus der Sicherung zurück:</p>
      <button class="btn secondary" data-restore>Sicherung wiederherstellen</button></div>`;
    bindHint();
    bindBackupButtons(view(), renderHome);
    return;
  }

  const now = new Date();
  const ws = weekStart(now), wsKey = keyOf(ws);
  const weekEntries = all.filter((e) => dayKey(e.date) >= wsKey);
  const weekTrainings = new Set(weekEntries.filter(isTraining).map((e) => dayKey(e.date) + e.type)).size;
  const weekTime = weekEntries.reduce((s, e) => s + durationOf(e), 0);
  const weekKm = weekEntries.reduce((s, e) => s + distanceOf(e), 0);

  // Serie: Tage in Folge mit Training (bis heute bzw. gestern)
  const trainDays = new Set(all.filter(isTraining).map((e) => dayKey(e.date)));
  let streak = 0;
  let d = startOfDay(now);
  if (!trainDays.has(keyOf(d))) d = addDays(d, -1);
  while (trainDays.has(keyOf(d))) { streak++; d = addDays(d, -1); }

  const days = [];
  for (let i = 0; i < 7; i++) {
    const day = addDays(ws, i), k = keyOf(day);
    const types = [...new Set(all.filter((e) => dayKey(e.date) === k).map((e) => e.type))];
    days.push(`<div class="d ${k === keyOf(now) ? 'today' : ''}">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][i]}
      <div class="dots">${types.map((t) => `<span class="dot" style="background:${SPORTS[t].color}" title="${SPORTS[t].name}"></span>`).join('')}</div></div>`);
  }

  const tiles = SPORT_KEYS.map((t) => sportTile(t)).join('');
  const recent = all.slice(0, 6).map((e) => entryItem(e, true)).join('');

  view().innerHTML = `${installHint}${backupBanner()}
    <div class="card">
      <div class="row"><h2 style="margin:0">Diese Woche</h2><div class="spacer"></div>
        <span class="small muted">${streak ? `🔥 ${streak} ${streak === 1 ? 'Tag' : 'Tage'} in Folge` : ''}</span></div>
      <div class="kpis" style="margin-top:12px">
        ${kpi(weekTrainings, 'Trainings')}
        ${kpi(fmt(weekKm, 1), 'Kilometer', 'km')}
        ${weekTime >= 3600 ? kpi(`${Math.floor(weekTime / 3600)}:${pad(Math.floor((weekTime % 3600) / 60))}`, 'Aktive Zeit', 'h') : kpi(Math.round(weekTime / 60), 'Aktive Zeit', 'Min')}
      </div>
      <div class="week">${days.join('')}</div>
    </div>
    <div class="tiles">${tiles}</div>
    <div class="section-title">Letzte Einträge</div>
    <div class="list">${recent}</div>
    <a class="btn secondary" style="margin-top:12px" href="#/history">Ganzen Verlauf ansehen</a>`;
  bindEditLinks(view());
  $$('[data-stat]').forEach((el) => { el.onclick = () => go('#/stats/' + el.dataset.stat); });
  bindHint();
  bindBackupButtons(view(), renderHome);
}
function bindHint() {
  const b = $('#hideHint');
  if (b) b.onclick = () => { state.hideInstallHint = true; DB.setMeta('hideInstallHint', true); renderHome(); };
}

function sportTile(t) {
  const sp = SPORTS[t];
  const list = byType(t);
  const last = list[0];
  let big = '–', sub = 'Noch keine Einträge';
  const monthKey = keyOf(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const month = list.filter((e) => dayKey(e.date) >= monthKey);
  if (last) {
    sub = 'Zuletzt: ' + fmtDay(last.date);
    switch (t) {
      case 'gym': big = `${new Set(month.map((e) => dayKey(e.date))).size} Einheiten`; sub = `diesen Monat · ${sub}`; break;
      case 'bike':
      case 'treadmill': big = `${fmt(month.reduce((s, e) => s + e.data.distance, 0), 1)} km`; sub = `diesen Monat · ${sub}`; break;
      case 'run': big = `${fmtPace(last.data.duration / last.data.distance)} /km`; sub = `letzte Pace · ${fmt(month.reduce((s, e) => s + e.data.distance, 0), 1)} km im Monat`; break;
      case 'weight': {
        big = `${fmtFix(last.data.weight, 1)} kg`;
        const ref = list.find((e) => parseLocal(e.date) <= addDays(new Date(), -30));
        if (ref) { const diff = last.data.weight - ref.data.weight; sub = `${diff > 0 ? '+' : ''}${fmtFix(diff, 1)} kg in 30 Tagen`; }
        break;
      }
      case 'dart': big = `Ø ${fmtFix(dartAvg(last.data), 2)}`; sub = `letzter Average · ${fmtDay(last.date)}`; break;
      case 'pushup': { const lv = levelOf(pushTotal()); big = `${fmt(pushTotal(), 0)} gesamt`; sub = `Stufe ${lv.level} · ${lv.name}`; break; }
    }
  }
  return `<div class="tile" data-stat="${t}" style="--c:${sp.color}">
    ${t === 'pushup' ? `<div class="tile-buddy">${buddySvg(levelOf(pushTotal()).strength, { size: 58, anim: false })}</div>` : ''}
    <div class="row"><span class="ic">${sp.icon}</span><span class="name">${sp.name}</span></div>
    <div class="big">${esc(big)}</div><div class="sub">${esc(sub)}</div></div>`;
}

/* ============================================================
   Eintragen: Sport wählen
   ============================================================ */
function renderAddPicker() {
  setHeader('Eintragen'); setTab('add');
  view().innerHTML = `<div class="sport-grid">${SPORT_KEYS.map((t) => {
    const sp = SPORTS[t];
    return `<a class="sport-btn" href="#/add/${t}" style="--c:${sp.color}"><span class="ic">${sp.icon}</span><span class="name">${sp.name}</span><span class="sub">${sp.sub}</span></a>`;
  }).join('')}</div>`;
}

/* ============================================================
   Eingabemaske (neu & bearbeiten)
   ============================================================ */
function lastData(type, exercise) {
  const e = state.entries.find((x) => x.type === type && (!exercise || x.data.exercise === exercise));
  return e ? e.data : null;
}

function fieldHtml(f, value, placeholder) {
  if (f.type === 'exercise') {
    const list = exerciseList(), legacy = legacyExercises();
    if (value && !list.includes(value) && !legacy.includes(value)) legacy.push(value);
    const opt = (x) => `<option value="${esc(x)}" ${x === value ? 'selected' : ''}>${esc(x)}</option>`;
    return `<div class="field"><label for="f-exercise">${f.label}</label>
      <select id="f-exercise" data-k="exercise">
        <option value="" ${value ? '' : 'selected'} disabled>Übung wählen …</option>
        ${list.map(opt).join('')}
        ${legacy.length ? `<optgroup label="Ältere Übungen">${legacy.map(opt).join('')}</optgroup>` : ''}
        <option value="__new">＋ Neue Übung …</option>
      </select>
      <input type="text" id="f-exercise-new" placeholder="Name der neuen Übung" style="margin-top:8px" hidden autocomplete="off">
    </div>`;
  }
  if (f.type === 'duration') {
    const sec = Number.isFinite(value) ? Math.round(value) : NaN;
    let h = '', m = '', s = '';
    if (Number.isFinite(sec)) {
      if (f.parts === 'hms') { h = Math.floor(sec / 3600); m = Math.floor((sec % 3600) / 60); } else { m = Math.floor(sec / 60); }
      s = sec % 60;
    }
    const box = (cls, val, unit, ph) => `<div class="input-wrap"><input type="text" inputmode="numeric" pattern="[0-9]*" class="num ${cls}" value="${val === '' ? '' : val}" placeholder="${ph}" autocomplete="off"><span class="unit">${unit}</span></div>`;
    return `<div class="field" data-dur="${f.k}"><label>${f.label}</label>
      <div class="dur ${f.parts === 'hms' ? 'c3' : 'c2'}">
        ${f.parts === 'hms' ? box('dh', h, 'Std', '0') : ''}${box('dm', m, 'Min', '0')}${box('ds', s, 'Sek', '0')}
      </div></div>`;
  }
  const steps = f.steps ? `<div class="stepper">${f.steps.map((st) => `<button type="button" data-step="${st}" data-for="${f.k}">${st > 0 ? '+' : '−'}${fmt(Math.abs(st), 2)}</button>`).join('')}</div>` : '';
  return `<div class="field" ${f.half ? 'data-half' : ''}><label for="f-${f.k}">${f.label}${f.optional ? ' <span class="muted">(optional)</span>' : ''}</label>
    <div class="input-wrap"><input type="text" id="f-${f.k}" data-k="${f.k}" class="num" inputmode="${f.int ? 'numeric' : 'decimal'}" value="${esc(inputVal(value))}" placeholder="${esc(placeholder ?? '')}" autocomplete="off"><span class="unit">${f.unit}</span></div>
    ${steps}${f.hint ? `<div class="hint">${f.hint}</div>` : ''}</div>`;
}

function renderForm(type, entry) {
  const sp = SPORTS[type];
  const editing = !!entry;
  setHeader(editing ? 'Bearbeiten' : `${sp.icon} ${sp.name}`, editing ? '#/history' : '#/add');
  setTab(editing ? 'history' : 'add');

  const prev = editing ? null : lastData(type);
  const data = editing ? { ...entry.data } : {};
  if (!editing && prev) for (const f of sp.fields) if (f.keep || f.type === 'exercise') data[f.k] = prev[f.k];
  if (!editing && type === 'gym') { data.exercise = nextExercise(); Object.assign(data, gymSuggestion(data.exercise)); }

  // Felder: halbe Breite paarweise nebeneinander
  let html = '', buf = [];
  const flush = () => { if (buf.length === 2) html += `<div class="grid2">${buf.join('')}</div>`; else html += buf.join(''); buf = []; };
  for (const f of sp.fields) {
    const ph = !editing && prev && !f.keep && f.type !== 'duration' && Number.isFinite(prev[f.k]) ? `zuletzt ${inputVal(prev[f.k])}` : '';
    const h = fieldHtml(f, data[f.k], ph);
    if (f.half) { buf.push(h); if (buf.length === 2) flush(); } else { flush(); html += h; }
  }
  flush();

  const todayGym = type === 'gym' && !editing
    ? state.entries.filter((e) => e.type === 'gym' && dayKey(e.date) === keyOf(new Date()))
    : [];

  view().innerHTML = `<form class="form" novalidate autocomplete="off">
    ${editing ? `<div class="sport-head" style="--c:${sp.color}"><div class="badge">${sp.icon}</div><div class="name">${sp.name}</div></div>` : ''}
    ${html}
    <div class="calc" id="calc"></div>
    <div class="field"><label for="f-date">Datum &amp; Uhrzeit</label><input type="datetime-local" id="f-date" value="${esc(editing ? entry.date : nowLocal())}"></div>
    <div class="field"><label for="f-note">Notiz <span class="muted">(optional)</span></label><textarea id="f-note" rows="2" placeholder="z. B. Gefühl, Ort, Besonderheiten">${esc(editing ? entry.note || '' : '')}</textarea></div>
    <div class="error-msg" id="err" hidden></div>
    <button class="btn" type="submit">${editing ? 'Änderungen speichern' : 'Speichern'}</button>
    ${type === 'gym' && !editing ? '<button class="btn secondary" type="button" id="saveMore">Speichern &amp; nächste Übung</button>' : ''}
    ${editing ? '<button class="btn danger" type="button" id="del">Eintrag löschen</button>' : ''}
    ${!editing && (prev || type === 'gym') ? `<p class="hint" style="text-align:center">${type === 'gym' ? 'Nächste Übung und Werte vom letzten Mal sind vorausgewählt.' : 'Einige Werte sind vom letzten Mal vorausgefüllt.'}</p>` : ''}
  </form>
  ${todayGym.length ? `<div class="today-list"><div class="section-title">Heute schon im Gym</div><div class="list">${todayGym.map((e) => entryItem(e)).join('')}</div></div>` : ''}`;

  const form = $('form', view());
  bindEditLinks(view());

  const readField = (f) => {
    if (f.type === 'exercise') {
      const sel = $('#f-exercise');
      return sel.value === '__new' ? $('#f-exercise-new').value.trim() : sel.value;
    }
    if (f.type === 'duration') {
      const box = $(`[data-dur="${f.k}"]`);
      const g = (c) => { const el = $(c, box); if (!el) return 0; const v = num(el.value); return Number.isFinite(v) ? v : 0; };
      const total = g('.dh') * 3600 + g('.dm') * 60 + g('.ds');
      return total > 0 ? total : NaN;
    }
    const v = num($(`#f-${f.k}`).value);
    return v;
  };
  const readAll = () => { const d = {}; for (const f of sp.fields) d[f.k] = readField(f); return d; };

  const updateCalc = () => {
    const rows = sp.calc(readAll()).filter(([, v]) => v);
    $('#calc').innerHTML = rows.map(([l, v]) => `<div>${l}<b>${esc(v)}</b></div>`).join('');
  };
  form.addEventListener('input', updateCalc);
  updateCalc();

  // +/- Knöpfe
  $$('[data-step]', form).forEach((b) => {
    b.onclick = () => {
      const inp = $(`#f-${b.dataset.for}`);
      const f = sp.fields.find((x) => x.k === b.dataset.for);
      let v = num(inp.value); if (!Number.isFinite(v)) v = 0;
      v = Math.max(0, Math.round((v + Number(b.dataset.step)) * 100) / 100);
      inp.value = inputVal(f.int ? Math.round(v) : v);
      updateCalc();
    };
  });

  // Übungsauswahl
  const sel = $('#f-exercise');
  if (sel) {
    sel.onchange = () => {
      const isNew = sel.value === '__new';
      $('#f-exercise-new').hidden = !isNew;
      if (isNew) { $('#f-exercise-new').focus(); return; }
      if (!editing) {
        const sug = gymSuggestion(sel.value);
        for (const k of ['weight', 'reps', 'sets']) $(`#f-${k}`).value = inputVal(sug[k]);
        updateCalc();
      }
    };
  }

  const validate = () => {
    const d = readAll();
    $$('.err', form).forEach((x) => x.classList.remove('err'));
    const problems = [];
    for (const f of sp.fields) {
      const v = d[f.k];
      let bad = false;
      if (f.type === 'exercise') bad = !v;
      else if (f.optional && !Number.isFinite(v)) { d[f.k] = null; continue; }
      else if (!Number.isFinite(v)) bad = true;
      else if (f.gt0 && v <= 0) bad = true;
      else if (f.min !== undefined && v < f.min) bad = true;
      else if (f.int && !Number.isInteger(v)) bad = true;
      if (bad) {
        problems.push(f.label);
        if (f.type === 'exercise') $('#f-exercise').classList.add('err');
        else if (f.type === 'duration') $$(`[data-dur="${f.k}"] input`).forEach((x) => x.classList.add('err'));
        else $(`#f-${f.k}`).classList.add('err');
      }
    }
    const date = $('#f-date').value;
    if (!date) { problems.push('Datum'); $('#f-date').classList.add('err'); }
    const err = $('#err');
    if (problems.length) { err.hidden = false; err.textContent = 'Bitte prüfen: ' + problems.join(', '); return null; }
    err.hidden = true;
    if (type === 'treadmill' && !(d.distance > 0)) d.distance = Math.round(treadmillDistance(d) * 100) / 100;
    return { data: d, date: date.slice(0, 16), note: $('#f-note').value.trim() };
  };

  const save = async (more) => {
    const v = validate();
    if (!v) return;
    const ts = Date.now();
    const e = editing
      ? { ...entry, data: { ...entry.data, ...v.data }, date: v.date, note: v.note, updatedAt: ts }
      : { id: uid(), type, data: v.data, date: v.date, note: v.note, createdAt: ts, updatedAt: ts };
    if (type === 'gym' && !DEFAULT_EXERCISES.includes(v.data.exercise) && !state.customExercises.includes(v.data.exercise)) {
      state.customExercises.push(v.data.exercise);
      await DB.setMeta('customExercises', state.customExercises);
    }
    await DB.putEntry(e);
    const i = state.entries.findIndex((x) => x.id === e.id);
    if (i >= 0) state.entries[i] = e; else state.entries.push(e);
    sortEntries();
    toast(editing ? 'Änderungen gespeichert' : 'Gespeichert ✓');
    if (more) { renderForm('gym'); window.scrollTo(0, 0); }
    else if (editing) history.length > 1 ? history.back() : go('#/history');
    else go('#/');
  };

  form.onsubmit = (ev) => { ev.preventDefault(); save(false); };
  const more = $('#saveMore');
  if (more) more.onclick = () => save(true);
  const del = $('#del');
  if (del) del.onclick = async () => {
    if (!(await confirmDialog('Eintrag löschen?', 'Der Eintrag wird endgültig entfernt.'))) return;
    await DB.deleteEntry(entry.id);
    state.entries = state.entries.filter((x) => x.id !== entry.id);
    toast('Eintrag gelöscht');
    history.length > 1 ? history.back() : go('#/history');
  };
}

/* ============================================================
   Dart-Zähler (X01, Double-Out)
   ============================================================ */
const LEG_KEY = 'pear-dart-leg';
const dartLeg = {
  load() {
    try { const v = JSON.parse(localStorage.getItem(LEG_KEY)); if (v && Array.isArray(v.darts)) return v; } catch (e) { /* leer */ }
    return { start: 501, darts: [], startedAt: nowLocal() };
  },
  save(leg) { localStorage.setItem(LEG_KEY, JSON.stringify(leg)); },
  clear() { localStorage.removeItem(LEG_KEY); },
};

/** Wurf-Liste nachspielen: Aufnahmen, Rest, Bust und Checkout bestimmen. */
const DARTS_99 = 99;
const is99 = (leg) => leg.start === DARTS_99;

function replayLeg(leg) {
  if (is99(leg)) {
    // Scoring-Training: einfach Punkte sammeln, kein Bust, nach 99 Darts fertig
    const visits = [];
    let cur = [];
    for (const d of leg.darts.slice(0, DARTS_99)) {
      cur.push(d);
      if (cur.length === 3) { visits.push({ darts: cur, score: cur.reduce((a, x) => a + x.v * x.m, 0) }); cur = []; }
    }
    const thrown = Math.min(leg.darts.length, DARTS_99);
    const scored = leg.darts.slice(0, DARTS_99).reduce((a, x) => a + x.v * x.m, 0);
    const curSum = cur.reduce((a, x) => a + x.v * x.m, 0);
    return { visits, cur, curSum, remaining: 0, display: DARTS_99 - thrown, finished: thrown >= DARTS_99, thrown, scored, avg: thrown ? (scored / thrown) * 3 : 0 };
  }
  let remaining = leg.start;
  const visits = [];
  let cur = [], finished = false;
  for (const d of leg.darts) {
    cur.push(d);
    const sum = cur.reduce((a, x) => a + x.v * x.m, 0);
    const rest = remaining - sum;
    if (rest < 0 || rest === 1 || (rest === 0 && d.m !== 2)) {
      visits.push({ darts: cur, score: 0, bust: true });
      cur = [];
    } else if (rest === 0) {
      visits.push({ darts: cur, score: sum, checkout: true });
      remaining = 0; cur = []; finished = true;
      break;
    } else if (cur.length === 3) {
      visits.push({ darts: cur, score: sum });
      remaining = rest; cur = [];
    }
  }
  const curSum = cur.reduce((a, x) => a + x.v * x.m, 0);
  const thrown = leg.darts.length;
  const scored = leg.start - remaining;
  return { visits, cur, curSum, remaining, display: remaining - curSum, finished, thrown, scored, avg: thrown ? (scored / thrown) * 3 : 0 };
}
const dartLabel = (d) => (d.v === 0 ? '0' : d.v === 25 ? (d.m === 2 ? 'Bull' : '25') : (d.m === 3 ? 'T' : d.m === 2 ? 'D' : '') + d.v);

let dartMod = 1; // 1 = Single, 2 = Double, 3 = Triple

function renderDart() {
  setHeader('🎯 Dart', '#/add');
  setTab('add');
  document.body.classList.add('immersive');
  const leg = dartLeg.load();
  const r = replayLeg(leg);
  const todayKey = keyOf(new Date());
  const legsToday = state.entries.filter((e) => e.type === 'dart' && dayKey(e.date) === todayKey && (e.data.mode === '99') === is99(leg)).length;
  const mode99 = is99(leg);
  const prev99 = mode99 ? state.entries.filter((e) => e.type === 'dart' && e.data.mode === '99' && e.data.darts >= DARTS_99) : [];
  const best99 = prev99.length ? Math.max(...prev99.map((e) => dartAvg(e.data))) : NaN;
  const boxes = [0, 1, 2].map((i) => {
    const d = r.cur[i];
    return `<div class="throw ${d ? 'on' : ''}">${d ? esc(dartLabel(d)) : ''}</div>`;
  }).join('');
  const visits = [...r.visits].reverse().map((v, i) => `<div class="visit ${v.bust ? 'bust' : ''} ${v.checkout ? 'co' : ''}">
      <span class="n">${r.visits.length - i}.</span>
      <span class="ds">${v.darts.map(dartLabel).join(' · ')}</span>
      <span class="sc">${v.bust ? 'Bust' : v.score}</span></div>`).join('');

  const keys = [];
  for (let n = 1; n <= 20; n++) keys.push(n);
  keys.push(25);
  const done = r.finished;
  view().innerHTML = `<div class="dart">
    <div class="board">
      <div class="rest"><div class="big">${r.display}</div><div class="lbl">${mode99 ? 'Darts übrig' : 'Rest'}</div></div>
      <div class="cur"><div class="throws">${boxes}</div><div class="sum">${r.curSum}</div></div>
      <div class="info">
        <div>${mode99 ? 'Trainings heute' : 'Legs heute'} <b>${legsToday}</b></div>
        <div>${mode99 ? 'Punkte' : 'Darts'} <b>${mode99 ? r.scored : r.thrown}</b></div>
        <div>Ø <b>${fmtFix(r.avg, 2)}</b></div>
      </div>
    </div>
    ${done && !mode99 ? `<div class="card finish"><div class="big-ic">🏆</div><h3>Check-out mit ${r.visits[r.visits.length - 1].score}!</h3>
        <p>${leg.start} in <b>${r.thrown} Darts</b> · Average <b>${fmtFix(r.avg, 2)}</b></p>
        <button class="btn" id="legSave">Speichern &amp; neues Leg</button></div>` : ''}
    ${done && mode99 ? `<div class="card finish"><div class="big-ic">${Number.isFinite(best99) && r.avg > best99 ? '🏆' : '🎯'}</div><h3>99 Darts geschafft!</h3>
        <p>Average <b>${fmtFix(r.avg, 2)}</b> · ${r.scored} Punkte${Number.isFinite(best99) ? `<br>${r.avg > best99 ? 'Neuer Bestwert!' : `Bestwert bisher: ${fmtFix(best99, 2)}`}` : ''}</p>
        <button class="btn" id="legSave">Speichern &amp; neues Training</button></div>` : ''}
    <div class="legbar">
      <div class="seg mini">${[[301, '301'], [501, '501'], [DARTS_99, '99 Darts']].map(([s, l]) => `<button data-start="${s}" class="${leg.start === s ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="spacer"></div>
      ${!done && r.thrown ? `<button class="btn small secondary" id="legStop">${mode99 ? 'Beenden' : 'Leg beenden'}</button>` : ''}
    </div>
    ${mode99 && !r.thrown ? `<p class="hint" style="text-align:center;margin-top:0"><b>99-Darts-Training:</b> Wirf 99 Darts auf das, was du trainieren willst (z. B. die 20). Am Ende wird dein Average gespeichert, so siehst du in der Statistik, ob dein Scoring besser wird.${Number.isFinite(best99) ? `<br>Bestwert bisher: <b>${fmtFix(best99, 2)}</b>` : ''}</p>` : ''}
    <div class="visits">${visits || (mode99 ? '' : '<p class="hint" style="text-align:center">Tippe die Felder an, die du getroffen hast.<br>Für Double/Triple erst DOUBLE oder TRIPLE, dann die Zahl.</p>')}</div>
    <p class="hint" style="text-align:center"><a href="#/add/dart/manuell" style="text-decoration:underline">Nur Darts &amp; Punkte eintragen</a></p>
  </div>
  <div class="keypad ${done ? 'locked' : ''}">
    <div class="nums">${keys.map((n) => `<button data-n="${n}" ${n === 25 && dartMod === 3 ? 'disabled' : ''}>${n}</button>`).join('')}</div>
    <div class="mods">
      <button data-n="0">0</button>
      <button class="dbl ${dartMod === 2 ? 'on' : ''}" data-mod="2">DOUBLE</button>
      <button class="tpl ${dartMod === 3 ? 'on' : ''}" data-mod="3">TRIPLE</button>
      <button class="undo" id="undo" aria-label="Rückgängig" ${r.thrown ? '' : 'disabled'}>
        <svg viewBox="0 0 24 24" width="26" height="26"><path d="M9 14L4 9l5-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h10a6 6 0 0 1 0 12h-3" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>
      </button>
    </div>
  </div>`;

  const rerender = () => { const y = window.scrollY; renderDart(); window.scrollTo(0, y); };
  $$('[data-n]').forEach((b) => {
    b.onclick = () => {
      if (done) return;
      if (navigator.vibrate) navigator.vibrate(8);
      const v = Number(b.dataset.n);
      const m = v === 0 ? 1 : dartMod;
      leg.darts.push({ v, m });
      dartMod = 1;
      dartLeg.save(leg);
      rerender();
    };
  });
  $$('[data-mod]').forEach((b) => {
    b.onclick = () => { const m = Number(b.dataset.mod); dartMod = dartMod === m ? 1 : m; rerender(); };
  });
  $('#undo').onclick = () => {
    if (dartMod !== 1) { dartMod = 1; return rerender(); }
    leg.darts.pop(); dartLeg.save(leg); rerender();
  };
  $$('[data-start]').forEach((b) => {
    b.onclick = async () => {
      const s = Number(b.dataset.start);
      if (s === leg.start) return;
      const what = s === DARTS_99 ? 'ein 99-Darts-Training' : `ein ${s}-Leg`;
      if (leg.darts.length && !(await confirmDialog('Neu starten?', `${is99(leg) ? 'Das laufende Training' : 'Das laufende Leg'} wird verworfen und ${what} gestartet.`, 'Neu starten'))) return;
      dartLeg.save({ start: s, darts: [], startedAt: nowLocal() });
      rerender();
    };
  });
  const save = async (finished) => {
    const r2 = replayLeg(leg);
    const ts = Date.now();
    const last = r2.visits[r2.visits.length - 1];
    const e = {
      id: uid(), type: 'dart', date: nowLocal(), note: '', createdAt: ts, updatedAt: ts,
      data: is99(leg)
        ? { darts: r2.thrown, points: r2.scored, start: DARTS_99, mode: '99', finished: false, complete: r2.thrown >= DARTS_99 }
        : { darts: r2.thrown, points: r2.scored, start: leg.start, finished, checkout: finished && last ? last.score : null },
    };
    await DB.putEntry(e);
    state.entries.push(e); sortEntries();
    dartLeg.save({ start: leg.start, darts: [], startedAt: nowLocal() });
    dartMod = 1;
    toast(is99(leg) ? `Training gespeichert · Ø ${fmtFix(r2.avg, 2)}` : finished ? `Leg gespeichert · Ø ${fmtFix(r2.avg, 2)}` : 'Leg gespeichert');
    renderDart(); window.scrollTo(0, 0);
  };
  const ls = $('#legSave'); if (ls) ls.onclick = () => save(true);
  const st = $('#legStop');
  if (st) st.onclick = async () => {
    const ok = is99(leg)
      ? await confirmDialog('Training vorzeitig beenden?', `Du hast ${r.thrown} von 99 Darts geworfen (Ø ${fmtFix(r.avg, 2)}). Gespeichert wird es trotzdem, im 99er-Verlauf zählen aber nur vollständige Trainings.`, 'Speichern', false)
      : await confirmDialog('Leg beenden?', `Das Leg ist noch nicht ausgecheckt. Du kannst es mit ${r.thrown} Darts und ${r.scored} Punkten (Ø ${fmtFix(r.avg, 2)}) speichern.`, 'Speichern', false);
    if (ok) save(false);
  };
}

/* ============================================================
   Liegestütze: Eingabe, Meilensteine, Charakter
   ============================================================ */
const PUSH_QUICK = [10, 15, 20, 25, 30, 50];

/** Wann wurde welcher Meilenstein erreicht? (Datum des Eintrags, mit dem die Summe drüber kam) */
function milestoneDates() {
  const asc = byType('pushup').slice().reverse();
  const out = {};
  let total = 0, i = 0;
  for (const e of asc) {
    total += e.data.reps > 0 ? e.data.reps : 0;
    while (i < MILESTONES.length && total >= MILESTONES[i].n) { out[MILESTONES[i].n] = e.date; i++; }
  }
  return out;
}

function achievementsHtml(total) {
  const dates = milestoneDates();
  return `<div class="ach-grid">${MILESTONES.map((m) => {
    const got = total >= m.n;
    return `<div class="ach ${got ? 'got' : ''}">
      <div class="ic">${got ? m.icon : '🔒'}</div>
      <div class="n">${fmt(m.n, 0)}</div>
      <div class="nm">${esc(m.name)}</div>
      <div class="dt">${got ? (dates[m.n] ? esc(fmtDay(dates[m.n])) : 'geschafft') : `noch ${fmt(m.n - total, 0)}`}</div>
    </div>`;
  }).join('')}</div>`;
}

function pushHeroHtml(total) {
  const lv = levelOf(total);
  return `<div class="card push-hero">
    <div class="buddy-wrap">${buddySvg(lv.strength, { size: 170 })}</div>
    <div class="lvl">Stufe ${lv.level} von ${MILESTONES.length} · <b>${esc(lv.name)}</b></div>
    <div class="total"><b>${fmt(total, 0)}</b> Liegestütze insgesamt</div>
    ${lv.next
      ? `<div class="bar"><i style="width:${(lv.frac * 100).toFixed(1)}%"></i></div>
         <div class="small muted">Noch <b style="color:var(--text)">${fmt(lv.missing, 0)}</b> bis ${lv.next.icon} ${fmt(lv.next.n, 0)} · ${esc(lv.next.name)}</div>`
      : '<div class="small muted">Alle Meilensteine geschafft. Du bist eine Legende! 👑</div>'}
  </div>`;
}

/** Speichert Liegestütze und feiert, falls dabei ein Meilenstein geknackt wurde. */
async function savePushups(reps, source) {
  const before = pushTotal();
  const ts = Date.now();
  const e = { id: uid(), type: 'pushup', date: nowLocal(), note: '', createdAt: ts, updatedAt: ts, data: { reps, source } };
  await DB.putEntry(e);
  state.entries.push(e); sortEntries();
  const after = pushTotal();
  const reached = MILESTONES.filter((m) => before < m.n && after >= m.n);
  if (reached.length) celebrate(reached[reached.length - 1], after);
  else toast(`${reps} Liegestütze gespeichert ✓`);
}

function celebrate(m, total) {
  const lv = levelOf(total);
  const modal = $('#modal');
  const confetti = Array.from({ length: 26 }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:${(i % 7) * 0.12}s;background:${['#a3d65c', '#ffd23f', '#ff5c8a', '#4aa8ff', '#2ec4b6'][i % 5]}"></i>`).join('');
  modal.innerHTML = `<div class="sheet celebrate" role="dialog" aria-modal="true">
    <div class="confetti">${confetti}</div>
    <div class="badge-big">${m.icon}</div>
    <h3>${esc(m.text)} geschafft!</h3>
    <div class="buddy-wrap">${buddySvg(lv.strength, { size: 150 })}</div>
    <p>Neue Stufe: <b>${esc(m.name)}</b>. Dein Pear ist stärker geworden!${lv.next ? `<br>Nächstes Ziel: ${lv.next.icon} ${fmt(lv.next.n, 0)}` : ''}</p>
    <button class="btn" data-ok>Weiter</button></div>`;
  modal.hidden = false;
  if (navigator.vibrate) navigator.vibrate([30, 60, 30]);
  const close = () => { modal.hidden = true; modal.innerHTML = ''; };
  $('[data-ok]', modal).onclick = close;
  modal.onclick = (ev) => { if (ev.target === modal) close(); };
}

function renderPushup() {
  setHeader('💪 Liegestütze', '#/add'); setTab('add');
  const total = pushTotal();
  const todayKey = keyOf(new Date());
  const today = byType('pushup').filter((e) => dayKey(e.date) === todayKey);
  const todaySum = today.reduce((s, e) => s + e.data.reps, 0);
  const last = byType('pushup')[0];
  const start = last ? last.data.reps : 20;

  view().innerHTML = `${pushHeroHtml(total)}
    <div class="card push-add">
      <h2>Eintragen</h2>
      <div class="push-num">
        <button type="button" data-d="-1" aria-label="Eins weniger">−</button>
        <input type="text" id="pushN" class="num" inputmode="numeric" pattern="[0-9]*" value="${start}" autocomplete="off" aria-label="Anzahl Liegestütze">
        <button type="button" data-d="1" aria-label="Eins mehr">+</button>
      </div>
      <div class="push-quick">${PUSH_QUICK.map((n) => `<button type="button" data-q="${n}">${n}</button>`).join('')}</div>
      <div class="error-msg" id="err" hidden></div>
      <button class="btn" id="pushSave">Speichern</button>
      <a class="btn secondary" href="#/add/pushup/kamera">📷 Mit der Kamera zählen</a>
      <p class="hint" style="text-align:center;margin:4px 0 0">Heute schon <b style="color:var(--text)">${fmt(todaySum, 0)}</b> · Datum ändern oder löschen geht über den Verlauf.</p>
    </div>
    <div class="section-title">Meilensteine</div>
    ${achievementsHtml(total)}
    ${today.length ? `<div class="section-title">Heute</div><div class="list">${today.map((e) => entryItem(e)).join('')}</div>` : ''}`;

  const inp = $('#pushN');
  const get = () => { const v = num(inp.value); return Number.isFinite(v) ? Math.round(v) : 0; };
  $$('[data-d]').forEach((b) => { b.onclick = () => { inp.value = Math.max(1, get() + Number(b.dataset.d)); }; });
  $$('[data-q]').forEach((b) => { b.onclick = () => { inp.value = b.dataset.q; }; });
  $('#pushSave').onclick = async () => {
    const n = get();
    const err = $('#err');
    if (!(n > 0) || !Number.isInteger(num(inp.value))) { err.hidden = false; err.textContent = 'Bitte eine ganze Zahl größer als 0 eingeben.'; inp.classList.add('err'); return; }
    await savePushups(n, 'manuell');
    renderPushup();
  };
  bindEditLinks(view());
}

/* ---------- Kamera-Zähler ---------- */
const SOUND_KEY = 'pear-push-sound';
const SOUND_MODES = [['voice', '🗣️', 'Ansage'], ['beep', '🔔', 'Ton'], ['off', '🔇', 'Stumm']];

function renderPushCam() {
  setHeader('📷 Liegestütze zählen', '#/add/pushup'); setTab('add');
  document.body.classList.add('immersive', 'camera');
  let facing = 'user';
  let sound = localStorage.getItem(SOUND_KEY) || 'voice';
  let session = null, wakeLock = null, audio = null, alive = true, count = 0;

  view().innerHTML = `<div class="pcam">
    <video playsinline muted autoplay></video><canvas></canvas>
    <div class="pcam-top">
      <button id="pcClose" aria-label="Schließen">✕</button>
      <div class="spacer"></div>
      <button id="pcSound"></button>
      <button id="pcFlip" aria-label="Kamera wechseln">🔄</button>
    </div>
    <div class="pcam-count" hidden><div class="n" id="pcN">0</div><div class="l">Liegestütze</div><div class="st" id="pcHint"></div></div>
    <div class="pcam-depth" hidden><i id="pcDepth"></i></div>
    <div class="pcam-bottom" hidden>
      <button class="mini" id="pcMinus" aria-label="Eins weniger">−1</button>
      <button class="btn" id="pcDone">Fertig</button>
      <button class="mini" id="pcPlus" aria-label="Eins mehr">+1</button>
    </div>
    <div class="pcam-intro" id="pcIntro">
      <div class="card">
        <h3>So zählt die Kamera mit</h3>
        <ol>
          <li>iPhone <b>quer</b> auf den Boden stellen (z. B. an eine Wand oder Flasche gelehnt), Bildschirm zu dir.</li>
          <li>Etwa <b>1,5–2 Meter</b> Abstand, so dass du <b>von der Seite</b> komplett im Bild bist.</li>
          <li>Auf „Start“ tippen, in Position gehen und loslegen. Gezählt wird, wenn die Arme <b>gebeugt und wieder gestreckt</b> sind.</li>
        </ol>
        <p class="small muted">Das Kamerabild bleibt auf deinem iPhone und wird nirgends hingeschickt. Beim allerersten Mal lädt die App die Bilderkennung (ca. 20 MB), danach geht es auch ohne Internet.</p>
        <div class="error-msg" id="pcErr" hidden></div>
        <button class="btn" id="pcStart">Start</button>
        <a class="btn secondary" href="#/add/pushup">Lieber von Hand eintragen</a>
      </div>
    </div>
    <div class="pcam-status" id="pcStatus" hidden></div>
  </div>`;

  const root = $('.pcam'), video = $('video', root), canvas = $('canvas', root);
  const setStatus = (t) => { const s = $('#pcStatus'); s.hidden = !t; s.textContent = t || ''; };
  const showSound = () => { const m = SOUND_MODES.find((x) => x[0] === sound) || SOUND_MODES[0]; $('#pcSound').textContent = `${m[1]} ${m[2]}`; };
  showSound();

  const beep = () => {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.4, audio.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.18);
      o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.2);
    } catch (e) { /* egal */ }
  };
  const say = (text) => {
    try {
      if (!window.speechSynthesis) return beep();
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'de-DE'; u.rate = 1.15;
      speechSynthesis.speak(u);
    } catch (e) { beep(); }
  };
  const announce = (n) => {
    if (sound === 'voice') {
      const before = pushTotal(); // noch ohne die laufende Runde
      const ms = MILESTONES.find((m) => before + n === m.n);
      say(ms ? `${n}! Meilenstein ${ms.n} geknackt!` : String(n));
    } else if (sound === 'beep') beep();
  };

  const setCount = (n) => {
    count = Math.max(0, n);
    const el = $('#pcN');
    el.textContent = count;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  };

  const stopAll = () => {
    if (session) { session.stop(); session = null; }
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
    try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* egal */ }
  };
  viewCleanup = () => { alive = false; stopAll(); if (audio) { audio.close().catch(() => {}); audio = null; } };

  const start = async () => {
    $('#pcErr').hidden = true;
    $('#pcStart').disabled = true;
    // Ton freischalten (iOS erlaubt Ton nur nach einem Tipp)
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) { /* egal */ }
    if (sound === 'voice' && window.speechSynthesis) say('Los geht’s');
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('Keine Kamera verfügbar'), { name: 'NoCamera' });
      const { startCounter } = await import('./pushcam.js');
      const s = await startCounter({
        video, canvas, facing,
        onStatus: setStatus,
        onRep: (n) => { setCount(n); announce(n); if (navigator.vibrate) navigator.vibrate(15); },
        onFrame: ({ seen, ready, depth, phase }) => {
          $('#pcDepth').style.height = `${Math.round(depth * 100)}%`;
          $('#pcDepth').classList.toggle('deep', depth >= 1);
          $('#pcHint').textContent = !seen ? 'Komm ganz ins Bild (von der Seite)' : !ready ? 'Geh in die Liegestütz-Position' : phase === 'wait' ? 'Arme strecken zum Starten' : phase === 'down' ? 'Und hoch!' : 'Runter …';
        },
      });
      if (!alive) { s.stop(); return; }
      session = s;
      session.setCount(count);
      video.classList.toggle('mirror', facing === 'user');
      canvas.classList.toggle('mirror', facing === 'user');
      $('#pcIntro').hidden = true;
      $('.pcam-count').hidden = false; $('.pcam-depth').hidden = false; $('.pcam-bottom').hidden = false;
      try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* egal */ }
    } catch (err) {
      console.error(err);
      setStatus('');
      $('#pcIntro').hidden = false;
      const name = err && err.name;
      $('#pcErr').hidden = false;
      $('#pcErr').textContent = name === 'NotAllowedError'
        ? 'Kein Zugriff auf die Kamera. Erlaube ihn, wenn das iPhone fragt. Falls du „Nicht erlauben“ gewählt hast: App ganz schließen, neu öffnen und nochmal versuchen.'
        : name === 'NotFoundError' || name === 'NoCamera' || name === 'OverconstrainedError'
          ? 'Es wurde keine passende Kamera gefunden.'
          : 'Die Bilderkennung konnte nicht geladen werden. Beim ersten Mal braucht die App Internet (WLAN empfohlen), danach geht es auch offline.';
      $('#pcStart').disabled = false;
    }
  };

  const finish = async () => {
    const n = count;
    stopAll();
    if (!n) { go('#/add/pushup'); return; }
    const ok = await confirmDialog(`${n} Liegestütze speichern?`, 'Falls sich die Kamera verzählt hat, kannst du den Eintrag danach im Verlauf korrigieren.', 'Speichern', false);
    if (!ok) {
      if (await confirmDialog('Verwerfen?', `Die ${n} gezählten Liegestütze werden nicht gespeichert.`, 'Verwerfen')) go('#/add/pushup');
      else finish();
      return;
    }
    await savePushups(n, 'kamera');
    go('#/add/pushup');
  };

  $('#pcStart').onclick = start;
  $('#pcClose').onclick = () => (count ? finish() : go('#/add/pushup'));
  $('#pcDone').onclick = finish;
  $('#pcMinus').onclick = () => { setCount(count - 1); if (session) session.setCount(count); };
  $('#pcPlus').onclick = () => { setCount(count + 1); if (session) session.setCount(count); };
  $('#pcSound').onclick = () => {
    const i = SOUND_MODES.findIndex((x) => x[0] === sound);
    sound = SOUND_MODES[(i + 1) % SOUND_MODES.length][0];
    localStorage.setItem(SOUND_KEY, sound);
    showSound();
    if (sound === 'beep') beep(); else if (sound === 'voice') say('Ansage an');
  };
  $('#pcFlip').onclick = async () => {
    facing = facing === 'user' ? 'environment' : 'user';
    if (session) { session.stop(); session = null; await start(); }
    else toast(facing === 'user' ? 'Vordere Kamera' : 'Hintere Kamera');
  };
}

/* ============================================================
   Verlauf
   ============================================================ */
function renderHistory() {
  setHeader('Verlauf'); setTab('history');
  const f = state.histFilter;
  const list = f === 'all' ? state.entries : byType(f);
  const chips = [['all', 'Alle'], ...SPORT_KEYS.map((t) => [t, `${SPORTS[t].icon} ${SPORTS[t].name}`])]
    .map(([k, l]) => `<button class="chip ${k === f ? 'on' : ''}" data-f="${k}">${l}</button>`).join('');

  let body = '';
  if (!list.length) {
    body = `<div class="card empty"><div class="big-ic">📭</div>Noch keine Einträge${f === 'all' ? '' : ' für ' + SPORTS[f].name}.<br><br><a class="btn small" href="#/add${f === 'all' ? '' : '/' + f}">Eintrag anlegen</a></div>`;
  } else {
    const shown = list.slice(0, state.histLimit);
    let curDay = null, group = [];
    const out = [];
    const flush = () => { if (group.length) out.push(`<div class="day-head">${esc(fmtDay(curDay))}</div><div class="list">${group.join('')}</div>`); group = []; };
    for (const e of shown) {
      const k = dayKey(e.date);
      if (k !== curDay) { flush(); curDay = k; }
      group.push(entryItem(e));
    }
    flush();
    body = out.join('') + (list.length > shown.length ? `<button class="btn secondary" id="more" style="margin-top:14px">Ältere Einträge anzeigen (${list.length - shown.length})</button>` : '')
      + `<p class="hint" style="text-align:center;margin-top:16px">Tippe auf einen Eintrag, um ihn zu bearbeiten oder zu löschen.</p>`;
  }
  view().innerHTML = `<div class="chips">${chips}</div>${body}`;
  $$('[data-f]').forEach((b) => { b.onclick = () => { state.histFilter = b.dataset.f; state.histLimit = 150; renderHistory(); }; });
  const m = $('#more'); if (m) m.onclick = () => { state.histLimit += 300; renderHistory(); };
  bindEditLinks(view());
}

/* ============================================================
   Diagramme (SVG, ohne externe Bibliotheken)
   ============================================================ */
function lineChart(points, { color, fmtY = (v) => fmt(v, 1), height = 170 } = {}) {
  if (!points.length) return '<div class="empty small">Noch keine Daten in diesem Zeitraum</div>';
  const W = 340, H = height, L = 34, R = 10, T = 12, B = 22;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x0 === x1) { x0 -= 864e5; x1 += 864e5; }
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (y0 === y1) { const p = Math.abs(y0) * 0.05 || 1; y0 -= p; y1 += p; }
  const padY = (y1 - y0) * 0.1; y0 -= padY; y1 += padY;
  const X = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
  const Y = (y) => H - B - ((y - y0) / (y1 - y0)) * (H - T - B);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
  const area = `${path} L${X(points[points.length - 1].x).toFixed(1)},${H - B} L${X(points[0].x).toFixed(1)},${H - B} Z`;
  const gid = 'g' + Math.random().toString(36).slice(2, 8);
  let grid = '';
  for (let i = 0; i <= 3; i++) {
    const v = y0 + ((y1 - y0) * i) / 3, y = Y(v);
    grid += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 4}" y="${y + 3}" text-anchor="end">${esc(fmtY(v))}</text>`;
  }
  const dots = points.length <= 40 ? points.map((p) => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3" fill="${color}"/>`).join('') : '';
  const last = points[points.length - 1];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    ${grid}
    ${points.length > 1 ? `<path d="${area}" fill="url(#${gid})"/><path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` : ''}
    ${dots}<circle cx="${X(last.x)}" cy="${Y(last.y)}" r="4.5" fill="${color}" stroke="var(--card)" stroke-width="2"/>
    <text x="${L}" y="${H - 6}">${fmtShortDate(points[0].x)}</text>
    <text x="${W - R}" y="${H - 6}" text-anchor="end">${fmtShortDate(last.x)}</text>
  </svg>`;
}

function barChart(items, { color, fmtY = (v) => fmt(v, 1), height = 150 } = {}) {
  if (!items.length || items.every((i) => !i.value)) return '<div class="empty small">Noch keine Daten in diesem Zeitraum</div>';
  const W = 340, H = height, L = 6, R = 6, T = 16, B = 20;
  const max = Math.max(...items.map((i) => i.value)) || 1;
  const n = items.length, gap = 4, bw = (W - L - R - gap * (n - 1)) / n;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${items.map((it, i) => {
    const h = (it.value / max) * (H - T - B), x = L + i * (bw + gap), y = H - B - h;
    const showLabel = it.value && (n <= 12 || i === n - 1);
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(h, it.value ? 2 : 0).toFixed(1)}" rx="3" fill="${color}" opacity="${i === n - 1 ? 1 : 0.65}"/>
      ${showLabel ? `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle">${esc(fmtY(it.value))}</text>` : ''}
      ${i % Math.ceil(n / 6) === 0 || i === n - 1 ? `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(it.label)}</text>` : ''}`;
  }).join('')}</svg>`;
}

function weekly(entries, valueFn, weeks) {
  const ws = weekStart(new Date());
  const items = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const s = addDays(ws, -7 * i), e = addDays(s, 7), sk = keyOf(s), ek = keyOf(e);
    const v = entries.filter((x) => dayKey(x.date) >= sk && dayKey(x.date) < ek).reduce((a, x) => a + valueFn(x), 0);
    items.push({ label: fmtShortDate(s.getTime()), value: v });
  }
  return items;
}
const ts = (e) => parseLocal(e.date).getTime();

/* ============================================================
   Statistik
   ============================================================ */
const RANGES = [['30', '30 T'], ['90', '3 M'], ['365', '1 J'], ['all', 'Alle']];

function renderStats() {
  setHeader('Statistik'); setTab('stats');
  const t = state.statSport, sp = SPORTS[t];
  const chips = SPORT_KEYS.map((k) => `<button class="chip ${k === t ? 'on' : ''}" data-s="${k}">${SPORTS[k].icon} ${SPORTS[k].name}</button>`).join('');
  const seg = `<div class="seg">${RANGES.map(([k, l]) => `<button class="${k === state.statRange ? 'on' : ''}" data-r="${k}">${l}</button>`).join('')}</div>`;

  const allOfType = byType(t);
  const fromKey = state.statRange === 'all' ? '0000' : keyOf(addDays(new Date(), -Number(state.statRange) + 1));
  const inRange = allOfType.filter((e) => dayKey(e.date) >= fromKey);
  const asc = [...inRange].reverse();
  const weeks = state.statRange === '30' ? 5 : state.statRange === '90' ? 13 : state.statRange === '365' ? 26 : Math.min(52, Math.max(4, Math.ceil((Date.now() - (allOfType.length ? ts(allOfType[allOfType.length - 1]) : Date.now())) / (7 * 864e5)) + 1));

  let body;
  if (!allOfType.length) {
    body = `<div class="card empty"><div class="big-ic">${sp.icon}</div>Noch keine ${sp.name}-Einträge.<br><br><a class="btn small" href="#/add/${t}">Ersten Eintrag anlegen</a></div>`;
  } else {
    body = STATS[t]({ all: allOfType, inRange, asc, weeks, color: sp.color });
  }
  view().innerHTML = `<div class="chips">${chips}</div>${seg}${body}`;
  $$('[data-s]').forEach((b) => { b.onclick = () => { state.statSport = b.dataset.s; history.replaceState(null, '', '#/stats/' + b.dataset.s); renderStats(); }; });
  $$('[data-r]').forEach((b) => { b.onclick = () => { state.statRange = b.dataset.r; renderStats(); }; });
  const ex = $('#statEx'); if (ex) ex.onchange = () => { state.statExercise = ex.value; renderStats(); };
  bindEditLinks(view());
}

const chartCard = (title, svg) => `<div class="card"><h2>${title}</h2>${svg}</div>`;
const sum = (arr, fn) => arr.reduce((s, x) => s + fn(x), 0);

const STATS = {
  gym({ all, inRange, asc, weeks, color }) {
    const freq = new Map();
    for (const e of all) freq.set(e.data.exercise, (freq.get(e.data.exercise) || 0) + 1);
    const exercises = [...freq.keys()].sort((a, b) => freq.get(b) - freq.get(a));
    if (!exercises.includes(state.statExercise)) state.statExercise = exercises[0];
    const ex = state.statExercise;
    const exAsc = asc.filter((e) => e.data.exercise === ex);
    const byDay = new Map();
    for (const e of exAsc) { const k = dayKey(e.date); byDay.set(k, Math.max(byDay.get(k) ?? 0, e.data.weight)); }
    const pts = [...byDay].map(([k, v]) => ({ x: parseLocal(k).getTime(), y: v }));
    const exAll = all.filter((e) => e.data.exercise === ex);
    const best = Math.max(...exAll.map((e) => e.data.weight));
    const bestRM = Math.max(...exAll.map((e) => oneRM(e.data)).filter(Number.isFinite));
    const sessions = new Set(inRange.map((e) => dayKey(e.date))).size;
    const vol = sum(inRange, (e) => e.data.weight * e.data.reps * e.data.sets);

    const prs = exercises.map((x) => {
      const l = all.filter((e) => e.data.exercise === x);
      const top = l.reduce((a, e) => (e.data.weight > a.data.weight ? e : a), l[0]);
      return { x, top, count: l.length };
    });
    return `<div class="kpis">${kpi(sessions, 'Gym-Tage')}${kpi(inRange.length, 'Übungen gesamt')}${kpi(fmt(vol / 1000, 1), 'Volumen', 't')}</div>
      <div class="card" style="margin-top:14px"><h2>Übung</h2>
        <select id="statEx">${exercises.map((x) => `<option ${x === ex ? 'selected' : ''} value="${esc(x)}">${esc(x)}</option>`).join('')}</select>
        <div class="kpis two" style="margin-top:12px">${kpi(fmt(best, 1), 'Bestes Gewicht', 'kg')}${kpi(fmt(bestRM, 1), 'Geschätztes 1RM', 'kg')}</div>
        <h2 style="margin-top:16px">Höchstes Gewicht pro Tag</h2>
        ${lineChart(pts, { color, fmtY: (v) => fmt(v, 1) })}</div>
      ${chartCard('Volumen pro Woche (kg)', barChart(weekly(all, (e) => e.data.weight * e.data.reps * e.data.sets, weeks), { color, fmtY: (v) => (v >= 1000 ? fmt(v / 1000, 1) + 't' : fmt(v, 0)) }))}
      <div class="section-title">Bestleistungen</div>
      <div class="list pr-list">${prs.map(({ x, top, count }) => `<div class="item" style="--c:${color}"><div class="badge">🏆</div>
        <div class="txt"><div class="t">${esc(x)}</div><div class="s">${count}× trainiert · ${top.data.reps} Wdh. am ${esc(fmtDay(top.date))}</div></div>
        <div class="r"><b style="color:var(--text);font-size:17px">${fmt(top.data.weight, 1)} kg</b></div></div>`).join('')}</div>`;
  },

  bike: (ctx) => cardioStats(ctx, 'bike'),
  treadmill: (ctx) => cardioStats(ctx, 'treadmill'),

  run({ all, inRange, asc, weeks, color }) {
    const km = sum(inRange, (e) => e.data.distance), time = sum(inRange, (e) => e.data.duration);
    const paces = inRange.map((e) => e.data.duration / e.data.distance);
    const bestPace = paces.length ? Math.min(...paces) : NaN;
    const longest = inRange.length ? Math.max(...inRange.map((e) => e.data.distance)) : NaN;
    return `<div class="kpis">${kpi(inRange.length, 'Läufe')}${kpi(fmt(km, 1), 'Kilometer', 'km')}${kpi(fmtTimeShort(time), 'Zeit')}</div>
      <div class="kpis" style="margin-top:8px">${kpi(km ? fmtPace(time / km) : '–', 'Ø Pace /km')}${kpi(fmtPace(bestPace), 'Beste Pace')}${kpi(fmt(longest, 1), 'Längster Lauf', 'km')}</div>
      <div style="height:14px"></div>
      ${chartCard('Pace pro Lauf (min/km)', lineChart(asc.map((e) => ({ x: ts(e), y: e.data.duration / e.data.distance })), { color, fmtY: fmtPace }))}
      ${chartCard('Kilometer pro Woche', barChart(weekly(all, (e) => e.data.distance, weeks), { color }))}
      ${recentCard(inRange)}`;
  },

  weight({ all, inRange, asc, color }) {
    const cur = all[0].data.weight;
    const first = asc.length ? asc[0].data.weight : NaN;
    const diff = cur - first;
    const ws = inRange.map((e) => e.data.weight);
    return `<div class="kpis">${kpi(fmtFix(cur, 1), 'Aktuell', 'kg')}${kpi(Number.isFinite(diff) ? (diff > 0 ? '+' : '') + fmtFix(diff, 1) : '–', 'Veränderung', 'kg')}${kpi(ws.length ? fmtFix(sum(ws, (x) => x) / ws.length, 1) : '–', 'Durchschnitt', 'kg')}</div>
      <div class="kpis two" style="margin-top:8px">${kpi(ws.length ? fmtFix(Math.min(...ws), 1) : '–', 'Minimum', 'kg')}${kpi(ws.length ? fmtFix(Math.max(...ws), 1) : '–', 'Maximum', 'kg')}</div>
      <div style="height:14px"></div>
      ${chartCard('Gewichtsverlauf (kg)', lineChart(asc.map((e) => ({ x: ts(e), y: e.data.weight })), { color }))}
      ${recentCard(inRange)}`;
  },

  dart({ all, inRange, asc, weeks, color }) {
    const darts = sum(inRange, (e) => e.data.darts), pts = sum(inRange, (e) => e.data.points);
    const avgs = inRange.map((e) => dartAvg(e.data));
    const best = avgs.length ? Math.max(...avgs) : NaN;
    const legs = inRange.filter((e) => e.data.finished && e.data.mode !== '99');
    const x01 = asc.filter((e) => e.data.mode !== '99');
    const t99all = all.filter((e) => e.data.mode === '99' && e.data.darts >= DARTS_99);
    const t99 = asc.filter((e) => e.data.mode === '99' && e.data.darts >= DARTS_99);
    const avg99 = t99.map((e) => dartAvg(e.data));
    const card99 = t99all.length ? `<div class="card"><h2>99-Darts-Training</h2>
        <div class="kpis">${kpi(avg99.length ? fmtFix(avg99[avg99.length - 1], 2) : '–', 'Letzter Ø')}${kpi(avg99.length ? fmtFix(Math.max(...avg99), 2) : '–', 'Bester Ø')}${kpi(t99.length, 'Trainings')}</div>
        ${avg99.length >= 2 ? (() => { const n = Math.min(3, Math.floor(avg99.length / 2)); const a = avg99.slice(0, n).reduce((x, y) => x + y, 0) / n, b = avg99.slice(-n).reduce((x, y) => x + y, 0) / n; const d = b - a; return `<p class="small" style="margin:10px 2px 0">${d >= 0 ? '📈' : '📉'} Trend: <b>${d >= 0 ? '+' : ''}${fmtFix(d, 2)}</b> (Ø der letzten ${n} gegenüber den ersten ${n} im Zeitraum)</p>`; })() : ''}
        <h2 style="margin-top:16px">Average pro Training</h2>
        ${lineChart(t99.map((e) => ({ x: ts(e), y: dartAvg(e.data) })), { color, fmtY: (v) => fmt(v, 1) })}</div>` : '';
    const bestLeg = legs.filter((e) => e.data.start === 501).sort((a, b) => a.data.darts - b.data.darts)[0]
      || legs.sort((a, b) => a.data.darts - b.data.darts)[0];
    const highCo = legs.reduce((m, e) => Math.max(m, e.data.checkout || 0), 0);
    return `<div class="kpis">${kpi(darts ? fmtFix((pts / darts) * 3, 2) : '–', 'Ø Average')}${kpi(fmtFix(best, 2), 'Bester Average')}${kpi(inRange.length, 'Legs & Trainings')}</div>
      <div class="kpis" style="margin-top:8px">${kpi(fmt(darts, 0), 'Darts geworfen')}${kpi(bestLeg ? bestLeg.data.darts : '–', `Bestes Leg${bestLeg ? ' (' + bestLeg.data.start + ')' : ''}`, bestLeg ? 'Darts' : '')}${kpi(highCo || '–', 'Höchster Check-out')}</div>
      <p class="hint" style="margin:8px 4px 0">Average = Punkte ÷ Darts × 3 (3-Dart-Average). Der Gesamt-Ø ist nach Darts gewichtet.</p>
      <div style="height:14px"></div>
      ${card99}
      ${x01.length ? chartCard('Average pro Leg (301/501)', lineChart(x01.map((e) => ({ x: ts(e), y: dartAvg(e.data) })), { color, fmtY: (v) => fmt(v, 1) })) : ''}
      ${chartCard('Darts pro Woche', barChart(weekly(all, (e) => e.data.darts, weeks), { color, fmtY: (v) => fmt(v, 0) }))}
      ${recentCard(inRange)}`;
  },
};

STATS.pushup = function ({ all, inRange, weeks, color }) {
  const total = pushTotal();
  const lv = levelOf(total);
  const rangeSum = sum(inRange, (e) => e.data.reps);
  const perDay = new Map();
  for (const e of inRange) perDay.set(dayKey(e.date), (perDay.get(dayKey(e.date)) || 0) + e.data.reps);
  const bestDay = perDay.size ? Math.max(...perDay.values()) : NaN;
  const bestSet = inRange.length ? Math.max(...inRange.map((e) => e.data.reps)) : NaN;
  const dayPts = [...perDay].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => ({ x: parseLocal(k).getTime(), y: v }));
  return `<div class="card push-mini"><div class="buddy-wrap">${buddySvg(lv.strength, { size: 84, anim: false })}</div>
      <div><div class="lvl">Stufe ${lv.level} · <b>${esc(lv.name)}</b></div><div class="total"><b>${fmt(total, 0)}</b> insgesamt</div>
      ${lv.next ? `<div class="bar"><i style="width:${(lv.frac * 100).toFixed(1)}%"></i></div><div class="small muted">noch ${fmt(lv.missing, 0)} bis ${lv.next.icon} ${fmt(lv.next.n, 0)}</div>` : ''}</div></div>
    <div class="kpis">${kpi(fmt(rangeSum, 0), 'Im Zeitraum')}${kpi(fmt(bestDay, 0), 'Bester Tag')}${kpi(fmt(bestSet, 0), 'Beste Runde')}</div>
    <div class="kpis two" style="margin-top:8px">${kpi(perDay.size, 'Tage mit Liegestützen')}${kpi(perDay.size ? fmt(rangeSum / perDay.size, 0) : '–', 'Ø pro Tag')}</div>
    <div style="height:14px"></div>
    ${chartCard('Liegestütze pro Woche', barChart(weekly(all, (e) => e.data.reps, weeks), { color, fmtY: (v) => fmt(v, 0) }))}
    ${chartCard('Liegestütze pro Tag', lineChart(dayPts, { color, fmtY: (v) => fmt(v, 0) }))}
    <div class="section-title">Meilensteine</div>
    ${achievementsHtml(total)}
    ${recentCard(inRange)}`;
};

function cardioStats({ all, inRange, asc, weeks, color }, t) {
  const km = sum(inRange, (e) => e.data.distance), time = sum(inRange, (e) => e.data.duration);
  const extra = t === 'bike'
    ? kpi(inRange.length ? fmt(sum(inRange, (e) => e.data.level) / inRange.length, 1) : '–', 'Ø Stufe')
    : kpi(inRange.length ? fmt(sum(inRange, (e) => e.data.incline) / inRange.length, 1) : '–', 'Ø Steigung', '%');
  return `<div class="kpis">${kpi(inRange.length, 'Einheiten')}${kpi(fmt(km, 1), 'Kilometer', 'km')}${kpi(fmtTimeShort(time), 'Zeit')}</div>
    <div class="kpis two" style="margin-top:8px">${kpi(time ? fmt(km / (time / 3600), 1) : '–', 'Ø Geschwindigkeit', 'km/h')}${extra}</div>
    <div style="height:14px"></div>
    ${chartCard('Strecke pro Einheit (km)', lineChart(asc.map((e) => ({ x: ts(e), y: e.data.distance })), { color }))}
    ${chartCard('Geschwindigkeit pro Einheit (km/h)', lineChart(asc.map((e) => ({ x: ts(e), y: speedOf(e.data) })), { color }))}
    ${chartCard('Kilometer pro Woche', barChart(weekly(all, (e) => e.data.distance, weeks), { color }))}
    ${recentCard(inRange)}`;
}

function recentCard(list) {
  if (!list.length) return '';
  return `<div class="section-title">Einträge im Zeitraum</div><div class="list">${list.slice(0, 10).map((e) => entryItem(e, true)).join('')}</div>`;
}

/* ============================================================
   Mehr / Einstellungen: Backup, Übungen, Daten
   ============================================================ */
function renderSettings() {
  setHeader('Mehr'); setTab('settings');
  const counts = SPORT_KEYS.map((t) => `${SPORTS[t].icon} ${byType(t).length}`).join(' · ');
  view().innerHTML = `
    <div class="card"><h2>Deine Daten</h2>
      <p style="margin:0 0 6px"><b>${state.entries.length}</b> Einträge gespeichert</p>
      <p class="small muted" style="margin:0 0 6px">${counts}</p>
      <p class="small muted" style="margin:0" id="persist">Alle Daten liegen nur auf diesem iPhone – nichts wird ins Internet geschickt.</p>
    </div>
    <div class="card"><h2>Sicherung in iCloud Drive</h2>
      <p style="margin:0 0 4px;font-weight:700;${backupDue() ? 'color:var(--danger)' : ''}">${esc(backupAgeText())}</p>
      <p class="small muted" style="margin:0 0 12px;line-height:1.45">Tippe auf „Jetzt sichern“ und wähle im Teilen-Menü <b>„In Dateien sichern“</b> → <b>iCloud Drive</b> → <b>Sichern</b>. Die Datei liegt dann auch auf deinem Rechner (iCloud Drive). Am besten einmal pro Woche – die App erinnert dich.</p>
      <button class="btn" data-backup>Jetzt sichern</button>
    </div>
    <div class="card"><h2>Neues Handy? Daten wiederherstellen</h2>
      <p class="small muted" style="margin:0 0 12px;line-height:1.45">1. App auf dem neuen iPhone öffnen und zum Home-Bildschirm hinzufügen.<br>2. Hier auf „Sicherung wiederherstellen“ tippen.<br>3. In iCloud Drive die neueste Datei <b>pear-tracker-sicherung-…json</b> wählen.<br>Vorhandene Einträge bleiben erhalten, nichts wird doppelt angelegt.</p>
      <button class="btn secondary" data-restore>Sicherung wiederherstellen</button>
    </div>
    <div class="card"><h2>Eigene Gym-Übungen</h2>
      <div id="exList"></div>
      <div class="row" style="margin-top:10px"><input type="text" id="newEx" placeholder="Neue Übung" autocomplete="off"><button class="btn small" id="addEx">Hinzufügen</button></div>
    </div>
    <div class="card"><h2>Auf den Home-Bildschirm</h2>
      <p class="small" style="margin:0;line-height:1.5">1. Diese Seite in <b>Safari</b> öffnen.<br>2. Unten auf <b>Teilen</b> (Quadrat mit Pfeil) tippen.<br>3. <b>„Zum Home-Bildschirm“</b> wählen und bestätigen.<br>Danach startet die App wie eine normale App – auch ohne Internet.</p>
    </div>
    <div class="card"><h2>Gefahrenzone</h2>
      <button class="btn danger" id="wipe">Alle Daten löschen</button>
    </div>
    <p class="hint" style="text-align:center">Pear Tracker · Version 1.5</p>`;

  const renderEx = () => {
    $('#exList').innerHTML = state.customExercises.length
      ? `<div class="list">${state.customExercises.map((x, i) => `<div class="item" style="cursor:default"><div class="txt"><div class="t">${esc(x)}</div></div><button class="btn small danger" data-rm="${i}">Entfernen</button></div>`).join('')}</div>`
      : '<p class="small muted" style="margin:0">Noch keine eigenen Übungen. Du kannst sie auch direkt beim Eintragen über „＋ Neue Übung …“ anlegen.</p>';
    $$('[data-rm]').forEach((b) => {
      b.onclick = async () => {
        state.customExercises.splice(Number(b.dataset.rm), 1);
        await DB.setMeta('customExercises', state.customExercises);
        renderEx();
      };
    });
  };
  renderEx();
  $('#addEx').onclick = async () => {
    const v = $('#newEx').value.trim();
    if (!v) return;
    if (!state.customExercises.includes(v) && !DEFAULT_EXERCISES.includes(v)) {
      state.customExercises.push(v);
      await DB.setMeta('customExercises', state.customExercises);
    }
    $('#newEx').value = '';
    renderEx();
    toast('Übung hinzugefügt');
  };

  bindBackupButtons(view(), renderSettings);
  $('#wipe').onclick = async () => {
    if (!(await confirmDialog('Wirklich alle Daten löschen?', 'Alle Einträge werden unwiderruflich gelöscht. Exportiere vorher eine Sicherung, wenn du sie behalten willst.', 'Alles löschen'))) return;
    await DB.clearEntries();
    state.entries = [];
    toast('Alle Daten gelöscht');
    renderSettings();
  };

  if (navigator.storage && navigator.storage.persisted) {
    navigator.storage.persisted().then((p) => {
      if (p) $('#persist').textContent += ' Der Speicher ist als dauerhaft markiert.';
    }).catch(() => {});
  }
}

async function exportData() {
  const payload = { app: 'pear-tracker', version: 1, exportedAt: new Date().toISOString(), customExercises: state.customExercises, entries: state.entries };
  const json = JSON.stringify(payload, null, 1);
  const name = `pear-tracker-sicherung-${keyOf(new Date())}.json`;
  const file = new File([json], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file] });
      await markBackedUp();
      return true;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return false; // abgebrochen
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  await markBackedUp();
  return true;
}
async function markBackedUp() {
  state.lastBackup = Date.now();
  state.backupSnoozed = false;
  await DB.setMeta('lastBackup', state.lastBackup);
  toast('Sicherung erstellt ✓');
}
function pickImportFile() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'application/json,.json';
  inp.onchange = importData;
  inp.click();
}

async function importData(ev) {
  const f = ev.target.files[0];
  ev.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    const entries = (data.entries || []).filter((e) => e && e.id && SPORTS[e.type] && e.date && e.data);
    if (!entries.length) { toast('Keine gültigen Einträge gefunden'); return; }
    if (!(await confirmDialog('Sicherung importieren?', `${entries.length} Einträge werden übernommen. Vorhandene Einträge bleiben erhalten, gleiche Einträge werden aktualisiert.`, 'Importieren', false))) return;
    await DB.putEntries(entries);
    const map = new Map(state.entries.map((e) => [e.id, e]));
    entries.forEach((e) => map.set(e.id, e));
    state.entries = [...map.values()];
    sortEntries();
    for (const x of data.customExercises || []) if (!state.customExercises.includes(x)) state.customExercises.push(x);
    await DB.setMeta('customExercises', state.customExercises);
    toast(`${entries.length} Einträge wiederhergestellt`);
    route();
  } catch (err) {
    console.error(err);
    toast('Datei konnte nicht gelesen werden');
  }
}

/* ============================================================
   Start
   ============================================================ */
const isValidEntry = (e) => e && typeof e === 'object' && e.id && SPORTS[e.type] && typeof e.date === 'string' && e.date.length >= 10 && e.data && typeof e.data === 'object';

async function init() {
  // Service Worker zuerst, damit Updates/Reparaturen auch ankommen, wenn später etwas schiefgeht
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
  try {
    state.entries = (await DB.allEntries()).filter(isValidEntry);
    state.customExercises = await DB.getMeta('customExercises', []);
    state.hideInstallHint = await DB.getMeta('hideInstallHint', false);
    state.lastBackup = Number(await DB.getMeta('lastBackup', 0)) || 0;
    if (!Array.isArray(state.customExercises)) state.customExercises = [];
  } catch (err) {
    window.__pearReady = true;
    showFatal('Der Speicher konnte gerade nicht geöffnet werden. Schließe die App einmal ganz (vom unteren Rand nach oben wischen) und öffne sie neu.', err);
    return;
  }
  sortEntries();
  window.addEventListener('hashchange', route);
  route();
  window.__pearReady = true;

  // Browser bitten, die Daten nicht automatisch zu löschen
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* egal */ }
}

// Fehler beim Speichern o. Ä. sichtbar machen
window.addEventListener('unhandledrejection', (ev) => {
  console.error(ev.reason);
  toast('Fehler: ' + (ev.reason && ev.reason.message ? ev.reason.message : 'Unbekannt') + ' – bitte App neu starten');
});
init().catch((err) => { window.__pearReady = true; showFatal('Die App konnte nicht starten.', err); });
