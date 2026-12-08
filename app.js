/* Ma séance : interface de l'appli (questionnaire, programme, chrono guidé, suivi). */
(function () {
  const S = globalThis.SPORT;
  const KEY = 'sport-DEV.v1'; // DEV : stockage séparé de la version publiée (sport.v1)
  const app = document.getElementById('app');

  /* ---------- Données ---------- */
  let state = load();
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* stockage indisponible */ }
  }
  state.done = state.done || {};
  state.settings = Object.assign({ sound: true, voice: true, vibrate: true }, state.settings);

  /* Mise à jour sans repartir de zéro : si l'appli a changé la façon de construire les séances,
     on reconstruit le programme à partir des réponses du questionnaire (même date de départ).
     Les séances déjà faites (state.done) sont gardées, elles sont repérées par leur numéro. */
  if (state.plan && state.profile && state.plan.version !== S.GEN_VERSION) {
    try {
      state.plan = S.buildPlan(state.profile, state.plan.createdAt);
      save();
    } catch (e) { /* on garde l'ancien programme */ }
  }

  /* ---------- Changer de téléphone : sauvegarde dans un code / un fichier ---------- */
  // On ne garde que les réponses, la date de départ, les séances faites et les réglages :
  // le programme est reconstruit à l'identique avec S.buildPlan (code court).
  const CODE_PREFIX = 'MASEANCE1:';
  function exportCode() {
    const data = { p: state.profile, c: state.plan && state.plan.createdAt, d: state.done, s: state.settings };
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); });
    return CODE_PREFIX + btoa(bin);
  }
  function importCode(txt) {
    const raw = String(txt || '').replace(/\s+/g, '');
    const i = raw.indexOf(CODE_PREFIX);
    if (i < 0) throw new Error('code');
    const bin = atob(raw.slice(i + CODE_PREFIX.length));
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
    if (!data.p || !data.c) throw new Error('vide');
    const plan = S.buildPlan(data.p, data.c);
    return { profile: data.p, plan, done: data.d || {}, settings: Object.assign({}, state.settings, data.s) };
  }

  const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtMin = sec => { const m = Math.round(sec / 60); return `${m} min`; };
  const clock = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const plural = (n, a, b) => (n > 1 ? b : a);

  /* ---------- Questionnaire ---------- */
  const QUESTIONS = [
    { k: 'goal', type: 'one', title: 'Quel est ton objectif ?', hint: 'Le programme se construit autour de ce choix.',
      opts: S.GOALS.map(g => ({ v: g.id, l: g.label, s: g.sub })) },
    { k: 'date', type: 'date', title: 'Pour quelle date ?', hint: 'Le programme dure jusqu’à cette date et se termine par une semaine allégée.' },
    { k: 'perWeek', type: 'one', title: 'Combien de séances par semaine ?', cols: 2,
      opts: [2, 3, 4, 5].map(n => ({ v: n, l: `${n} séances` })) },
    { k: 'minutes', type: 'one', title: 'Combien de temps par séance ?', hint: 'Échauffement et retour au calme compris.', cols: 2,
      opts: [5, 10, 15, 20, 30, 45].map(n => ({ v: n, l: `${n} min` })) },
    { k: 'maxWork', type: 'one', title: 'Quelle durée maximale pour un effort ?', hint: 'Un effort, c’est un exercice avant le repos. Plus c’est court, plus tu changes souvent.', cols: 2,
      opts: [20, 30, 45, 60].map(n => ({ v: n, l: `${n} secondes` })) },
    { k: 'noCardio', type: 'one', title: 'Du cardio dans tes séances ?', hint: 'Sauts, course sur place, burpees. Sans cardio : renforcement, gainage, équilibre et mobilité.',
      opts: [{ v: 0, l: 'Oui, avec du cardio' }, { v: 1, l: 'Non, sans cardio' }] },
    { k: 'equip', type: 'multi', title: 'Quel matériel as-tu ?', hint: 'Sans rien cocher, les séances se font au poids du corps.',
      opts: [{ v: 'bands', l: 'Élastiques' }, { v: 'dumbbells', l: 'Haltères' }, { v: 'gym', l: 'Machines de salle de sport', s: 'À la maison ou en salle : tu choisis ensuite lesquelles' }] },
    { k: 'level', type: 'one', title: 'Quel est ton niveau ?',
      opts: [{ v: 1, l: 'Débutant', s: 'Je reprends ou je commence' }, { v: 2, l: 'Régulier', s: 'Je bouge déjà chaque semaine' }, { v: 3, l: 'Confirmé', s: 'Je m’entraîne depuis longtemps' }] },
    { k: 'limits', type: 'multi', title: 'Une zone à ménager ?', hint: 'Les exercices qui la sollicitent seront écartés. Sans rien cocher, aucune gêne.',
      opts: [{ v: 'knees', l: 'Genoux' }, { v: 'back', l: 'Dos' }, { v: 'shoulders', l: 'Épaules' }, { v: 'wrists', l: 'Poignets' }] },
    { k: 'name', type: 'text', title: 'Comment t’appelles-tu ?', hint: 'Facultatif.' },
    { k: 'recap', type: 'recap', title: 'Ton programme' }
  ];

  let view = state.plan ? { n: 'home' } : { n: 'welcome' };
  let draft = null;
  let step = 0;

  function go(v) { stopRun(); view = v; render(); window.scrollTo(0, 0); }

  function startWizard() {
    draft = { goal: null, date: '', perWeek: null, minutes: null, maxWork: null, noCardio: 0, equip: [], machines: [], level: null, limits: [], name: (state.profile && state.profile.name) || '' };
    step = 0;
    go({ n: 'wizard' });
  }

  function valid(q) {
    if (q.type === 'one') return draft[q.k] !== null && draft[q.k] !== undefined;
    if (q.k === 'equip' && draft.equip.includes('gym')) return draft.machines.length > 0;
    return true;
  }

  function labelOf(k, v) {
    const q = QUESTIONS.find(x => x.k === k);
    const o = q && q.opts && q.opts.find(o => o.v === v);
    return o ? o.l : v;
  }

  function planWeeks() { return S.weeksFor(draft.date || null, todayISO()); }

  function wizardHTML() {
    const q = QUESTIONS[step];
    const pct = Math.round(((step + 1) / QUESTIONS.length) * 100);
    let body = '';
    if (q.type === 'one') {
      body = `<div class="${q.cols ? 'grid2' : 'choices'}" role="group" aria-label="${esc(q.title)}">` + q.opts.map(o =>
        `<button class="choice" data-act="pick" data-k="${q.k}" data-v="${esc(o.v)}" aria-pressed="${draft[q.k] === o.v}"><span><b>${esc(o.l)}</b>${o.s ? `<small>${esc(o.s)}</small>` : ''}</span></button>`).join('') + '</div>';
    } else if (q.type === 'multi') {
      body = `<div class="choices" role="group" aria-label="${esc(q.title)}">` + q.opts.map(o => {
        const on = draft[q.k].includes(o.v);
        let h = `<button class="choice" role="checkbox" data-act="toggle" data-k="${q.k}" data-v="${o.v}" aria-checked="${on}"><span><b>${esc(o.l)}</b>${o.s ? `<small>${esc(o.s)}</small>` : ''}</span><span class="tick" aria-hidden="true"></span></button>`;
        if (q.k === 'equip' && o.v === 'gym' && on) {
          h += `<div class="choices sub" role="group" aria-label="Tes machines"><p class="note">Coche les machines que tu as :</p>` + S.MACHINES.map(m => {
            const mon = draft.machines.includes(m.v);
            return `<button class="choice" role="checkbox" data-act="toggle" data-k="machines" data-v="${m.v}" aria-checked="${mon}"><span><b>${esc(m.l)}</b></span><span class="tick" aria-hidden="true"></span></button>`;
          }).join('') + (draft.machines.length ? '' : '<p class="note">Coche au moins une machine pour continuer.</p>') + '</div>';
        }
        return h;
      }).join('') + '</div>';
    } else if (q.type === 'date') {
      const w = planWeeks();
      body = `<div class="field"><label for="f-date" class="mute">Date de ton objectif</label>
        <input id="f-date" type="date" data-in="date" min="${todayISO()}" value="${esc(draft.date)}"></div>
        <p class="note">${draft.date ? `Ça fait <b>${w} ${plural(w, 'semaine', 'semaines')}</b> de préparation.` : 'Sans date, le programme dure <b>8 semaines</b>.'}</p>
        ${draft.date ? '<button class="link" data-act="nodate">Je n’ai pas de date précise</button>' : ''}`;
    } else if (q.type === 'text') {
      body = `<div class="field"><label for="f-name" class="mute">Ton prénom</label><input id="f-name" type="text" data-in="name" autocomplete="given-name" maxlength="30" value="${esc(draft.name)}"></div>`;
    } else if (q.type === 'recap') {
      const w = planWeeks();
      const rows = [
        ['Objectif', labelOf('goal', draft.goal)],
        ['Durée', `${w} ${plural(w, 'semaine', 'semaines')}`],
        ['Rythme', `${draft.perWeek} séances de ${draft.minutes} min par semaine`],
        ['Effort maximum', `${draft.maxWork} secondes`],
        ['Cardio', draft.noCardio ? 'Non' : 'Oui'],
        ['Matériel', draft.equip.length ? draft.equip.filter(v => v !== 'gym').map(v => labelOf('equip', v)).concat(draft.equip.includes('gym') ? S.MACHINES.filter(m => draft.machines.includes(m.v)).map(m => m.l) : []).join(', ') : 'Poids du corps'],
        ['Niveau', labelOf('level', draft.level)],
        ['À ménager', draft.limits.length ? draft.limits.map(v => labelOf('limits', v)).join(', ') : 'Rien']
      ];
      body = `<dl class="recap">${rows.map(r => `<div><dt>${r[0]}</dt><dd>${esc(r[1])}</dd></div>`).join('')}</dl>`;
    }
    const last = step === QUESTIONS.length - 1;
    return `<section class="screen" aria-labelledby="qt">
      <div class="row between"><button class="back" data-act="wback">${step ? 'Retour' : 'Annuler'}</button><span class="mute small">${step + 1} sur ${QUESTIONS.length}</span></div>
      <div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
      <div class="q-head"><h2 id="qt">${esc(q.title)}</h2>${q.hint ? `<p class="mute">${esc(q.hint)}</p>` : ''}</div>
      ${body}
      <div class="grow"></div>
      <button class="btn" data-act="${last ? 'create' : 'wnext'}" ${valid(q) ? '' : 'disabled'}>${last ? 'Créer mon programme' : (q.type === 'text' || q.type === 'multi') && !(q.type === 'text' ? draft.name : draft[q.k].length) ? 'Passer' : 'Continuer'}</button>
    </section>`;
  }

  function createPlan() {
    const p = Object.assign({}, draft);
    p.name = (p.name || '').trim();
    state.profile = p;
    state.plan = S.buildPlan(p, todayISO());
    state.done = {};
    save();
    go({ n: 'home' });
  }

  /* ---------- Accueil et programme ---------- */
  function allSessions() { return state.plan.weeks.flatMap(w => w.sessions); }
  function findSession(id) { return allSessions().find(s => s.id === id); }
  function nextSession() { return allSessions().find(s => !state.done[s.id]); }

  function daysLeft() {
    const d = state.profile && state.profile.date;
    if (!d) return null;
    const n = Math.ceil((new Date(d + 'T12:00:00') - new Date(todayISO() + 'T12:00:00')) / 86400000);
    return n;
  }

  function welcomeHTML() {
    return `<section class="screen"><div class="hero">
      <div class="big"><span>Ta séance,</span><span class="c">sur mesure.</span></div>
      <p>Réponds à quelques questions : ton objectif, ton temps, ton matériel. L’appli construit un programme complet, avec un chrono qui te guide.</p></div>
      <div class="grow"></div>
      <button class="btn" data-act="start">Créer mon programme</button>
      <button class="link" data-act="restore">J’ai déjà un programme : le récupérer</button></section>`;
  }

  function restoreHTML() {
    return `<section class="screen"><button class="back" data-act="${state.plan ? 'settings' : 'welcome'}">Retour</button><h1>Récupérer mon programme</h1>
      <p>Colle le code gardé sur ton ancien téléphone, ou choisis le fichier de sauvegarde.</p>
      <textarea class="code" rows="4" id="codein" aria-label="Code de sauvegarde" placeholder="MASEANCE1:…"></textarea>
      <label class="btn ghost file">Choisir le fichier<input type="file" accept=".txt,text/plain" id="filein"></label>
      <p class="small danger" role="alert" id="msg"></p>
      <div class="grow"></div>
      <button class="btn" data-act="doimport">Récupérer</button></section>`;
  }

  function homeHTML() {
    const plan = state.plan;
    const all = allSessions();
    const doneCount = all.filter(s => state.done[s.id]).length;
    const nxt = nextSession();
    const dl = daysLeft();
    const goal = S.GOALS.find(g => g.id === state.profile.goal);
    const hello = state.profile.name ? `Salut ${esc(state.profile.name)}` : 'Ton programme';
    const curWeek = nxt ? nxt.week : plan.weeksCount;
    const nextCard = nxt ? `<div class="next">
        <div><span class="small">Semaine ${nxt.week} sur ${plan.weeksCount}</span>
        <h2>${esc(nxt.title)}</h2></div>
        <div class="num">${fmtMin(nxt.seconds)}</div>
        <p>${nxt.summary.rounds} ${plural(nxt.summary.rounds, 'tour', 'tours')} de ${nxt.summary.main.length} exercices, ${nxt.summary.work} s d’effort pour ${nxt.summary.rest} s de repos.</p>
        <button class="btn" data-act="open" data-id="${nxt.id}">Voir la séance</button></div>`
      : `<div class="next"><h2>Programme terminé</h2><p>Bravo, tu as fait les ${all.length} séances. Tu peux créer un nouveau programme.</p><button class="btn" data-act="start">Nouveau programme</button></div>`;
    const weeks = plan.weeks.map(w => {
      const wd = w.sessions.filter(s => state.done[s.id]).length;
      return `<details class="week ${w.n === curWeek ? 'cur' : ''}" ${w.n === curWeek ? 'open' : ''}>
        <summary><span><h3>Semaine ${w.n}</h3><span class="ph">${esc(w.label)}, ${wd} sur ${w.sessions.length} faites</span></span></summary>
        ${w.sessions.map(s => `<button class="sess ${state.done[s.id] ? 'done' : ''}" data-act="open" data-id="${s.id}">
          <span class="dot" aria-hidden="true">${state.done[s.id] ? '✓' : ''}</span>
          <span class="t">${esc(s.title)}</span><span class="m">${fmtMin(s.seconds)}${state.done[s.id] ? ', faite' : ''}</span></button>`).join('')}
      </details>`;
    }).join('');
    return `<section class="screen">
      <div class="top"><div><h1>${hello}</h1><p class="mute">Objectif ${esc(goal ? goal.label.toLowerCase() : '')}</p></div>
        ${dl !== null && dl >= 0 ? `<span class="countdown">${dl === 0 ? 'C’est aujourd’hui' : `J-${dl}`}</span>` : ''}</div>
      ${nextCard}
      <div><div class="row between small"><span>${doneCount} ${plural(doneCount, 'séance faite', 'séances faites')} sur ${all.length}</span><span class="mute">${Math.round(doneCount / all.length * 100)} %</span></div>
        <div class="bar" role="progressbar" aria-label="Avancement du programme" aria-valuenow="${doneCount}" aria-valuemin="0" aria-valuemax="${all.length}"><i style="width:${doneCount / all.length * 100}%"></i></div></div>
      <div class="weeks">${weeks}</div>
      <div class="row between"><button class="link" data-act="settings">Réglages</button><button class="link" data-act="start">Refaire mon programme</button></div>
    </section>`;
  }

  function previewHTML() {
    const s = findSession(view.id);
    const m = s.summary;
    const done = !!state.done[s.id];
    return `<section class="screen">
      <button class="back" data-act="home">Retour au programme</button>
      <div><span class="mute">Semaine ${s.week}, séance ${s.index}</span><h1>${esc(s.title)}</h1>
        <p class="mute">${fmtMin(s.seconds)} au total</p></div>
      <div class="block"><h3>Échauffement <span class="m">${m.warm.length} ${plural(m.warm.length, 'exercice', 'exercices')}</span></h3>
        <ul class="plain">${m.warm.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>
      <div class="block"><h3>Circuit <span class="m">${m.rounds} ${plural(m.rounds, 'tour', 'tours')}, ${m.work} s d’effort, ${m.rest} s de repos</span></h3>
        <div>${m.main.map(e => `<details class="ex"><summary>${esc(e.n)}${e.uni ? ' <span class="mute small">chaque côté</span>' : ''}</summary><p>${esc(e.d)}</p></details>`).join('')}</div></div>
      <div class="block"><h3>Retour au calme</h3><ul class="plain">${m.cool.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>
      <div class="grow"></div>
      <button class="btn" data-act="run" data-id="${s.id}">${done ? 'Refaire la séance' : 'Lancer la séance'}</button>
      <button class="link" data-act="resume" data-id="${s.id}">Reprendre à un exercice</button>
    </section>`;
  }

  function settingsHTML() {
    const st = state.settings;
    const sw = (k, t, d) => `<button class="switch" role="switch" data-act="sw" data-k="${k}" aria-checked="${st[k]}"><span><b>${t}</b><br><span class="mute small">${d}</span></span><span class="tg" aria-hidden="true"></span></button>`;
    return `<section class="screen"><button class="back" data-act="home">Retour</button><h1>Réglages</h1>
      <div>${sw('sound', 'Bips sonores', 'Un bip aux 3 dernières secondes et à chaque changement')}
      ${sw('voice', 'Voix', 'Annonce le nom de l’exercice suivant')}
      ${sw('vibrate', 'Vibrations', 'Sur téléphone, à chaque changement')}</div>
      <h2>Changer de téléphone</h2>
      ${state.plan ? `<p class="mute small">Garde ce code (ou le fichier) avant de changer de téléphone. Sur le nouveau, ouvre l’appli et choisis « Récupérer mon programme ».</p>
      <textarea class="code" readonly rows="3" aria-label="Code de sauvegarde" data-sel>${esc(exportCode())}</textarea>
      <div class="row gap"><button class="btn ghost" data-act="copycode">Copier le code</button><button class="btn ghost" data-act="savefile">Enregistrer le fichier</button></div>
      <p class="small" role="status" aria-live="polite" id="msg"></p>` : ''}
      <button class="link" data-act="restore">Récupérer mon programme</button>
      <div class="grow"></div>
      <button class="link danger" data-act="reset">Effacer mon programme et mes séances</button></section>`;
  }

  /* ---------- Chrono guidé ---------- */
  let R = null; // état du chrono
  let audioCtx = null;
  let wakeLock = null;

  const PHASE_LABEL = { prep: 'Préparation', warm: 'Échauffement', work: 'Effort', rest: 'Repos', cool: 'Retour au calme', end: 'Terminé' };

  function ensureAudio() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { audioCtx = null; }
  }
  function beep(freq, dur) {
    if (!state.settings.sound || !audioCtx) return;
    try {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = freq; o.type = 'sine';
      g.gain.setValueAtTime(0.25, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + dur);
    } catch (e) { /* son indisponible */ }
  }
  function buzz(ms) { if (state.settings.vibrate && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { /* ignore */ } } }
  function speak(text) {
    if (!state.settings.voice || !('speechSynthesis' in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'fr-FR'; u.rate = 1.05;
      const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith('fr'));
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch (e) { /* voix indisponible */ }
  }
  async function keepAwake() {
    try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* ignore */ }
  }
  function releaseAwake() { try { if (wakeLock) wakeLock.release(); } catch (e) { /* ignore */ } wakeLock = null; }

  function nextEx(i) {
    for (let j = i + 1; j < R.steps.length; j++) if (R.steps[j].id) return R.steps[j];
    return null;
  }

  function nextWork(i) {
    for (let j = i + 1; j < R.steps.length; j++) if (R.steps[j].t === 'work') return R.steps[j];
    return null;
  }

  function startRun(id, from) {
    const s = findSession(id);
    ensureAudio();
    R = { id, steps: s.steps, i: -1, paused: false, remaining: 0, endAt: 0, timer: null, last: -1 };
    view = { n: 'run', id };
    keepAwake();
    render();
    goStep(from || 0);
    R.timer = setInterval(tick, 100);
  }

  /* Reprendre une séance interrompue : on choisit l'exercice où repartir. */
  function openResume(id) {
    const s = findSession(id);
    if (!s) return;
    const d = document.createElement('div');
    d.className = 'dlg';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-label', 'Reprendre la séance');
    let items = '';
    s.steps.forEach((st, i) => {
      if (!st.id) return;
      const lab = (st.t === 'work' ? `Tour ${st.r} · ` : st.t === 'warm' ? 'Échauffement · ' : 'Retour au calme · ') + st.n;
      items += `<button class="btn ghost" style="text-align:left;height:auto;min-height:48px;padding:10px 14px;line-height:1.25;flex:none" data-i="${i}">${esc(lab)}</button>`;
    });
    d.innerHTML = `<div class="dlg-box" style="max-height:85vh;overflow:auto"><p>Reprendre où ?</p>${items}<button class="btn ghost" data-i="x">Annuler</button></div>`;
    document.body.appendChild(d);
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      d.remove();
      if (b.dataset.i !== 'x') startRun(id, +b.dataset.i);
    });
  }

  /* Séance en cours gardée en mémoire : si la page se recharge (retour d'une vidéo, appli fermée), on reprend en pause. */
  const RUNKEY = 'sport-DEV.run'; // DEV : séparé de la version publiée
  function saveRun() {
    try {
      if (!R) return;
      if (R.steps[R.i] && R.steps[R.i].t === 'end') { localStorage.removeItem(RUNKEY); return; }
      const rem = R.paused ? R.remaining : Math.max(0, R.endAt - Date.now());
      localStorage.setItem(RUNKEY, JSON.stringify({ id: R.id, i: R.i, rem, day: todayISO() }));
    } catch (e) { /* ignore */ }
  }
  function resumeSaved() {
    try {
      const r = JSON.parse(localStorage.getItem(RUNKEY) || 'null');
      if (!r || r.day !== todayISO() || !state.plan || R) return;
      const s = findSession(r.id);
      if (!s || state.done[s.id] || !s.steps[r.i]) return;
      R = { id: r.id, steps: s.steps, i: r.i, paused: true, remaining: r.rem, endAt: Date.now() + r.rem, timer: null, last: -1 };
      view = { n: 'run', id: r.id };
      render();
      paintStatic();
      paintTime(Math.ceil(r.rem / 1000));
      const st = s.steps[r.i];
      const bar = document.getElementById('stepbar');
      if (bar && st.s) bar.style.transform = `scaleX(${Math.max(0, r.rem / (st.s * 1000))})`;
      R.timer = setInterval(tick, 100);
    } catch (e) { /* ignore */ }
  }
  setInterval(saveRun, 2000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveRun(); });
  window.addEventListener('pagehide', saveRun);

  function stopRun() {
    try { localStorage.removeItem(RUNKEY); } catch (e) { /* ignore */ }
    if (R && R.timer) clearInterval(R.timer);
    if (R) { R = null; }
    try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    releaseAwake();
  }

  function goStep(i) {
    if (!R) return;
    i = Math.max(0, Math.min(R.steps.length - 1, i));
    R.i = i;
    const st = R.steps[i];
    R.remaining = st.s * 1000;
    R.endAt = Date.now() + R.remaining;
    R.last = -1;
    paintStatic();
    announce(st, i);
    if (st.t === 'end') { clearInterval(R.timer); R.timer = null; releaseAwake(); }
  }

  function announce(st, i) {
    if (st.t === 'work') { beep(880, 0.35); buzz(200); speak(st.n); }
    else if (st.t === 'rest') {
      beep(440, 0.25); buzz(80);
      const nx = nextEx(i);
      speak(st.sw ? `Change de côté${nx ? '. ' + nx.n : ''}` : st.tr ? `${st.n}${nx ? '. Ensuite : ' + nx.n : ''}` : `Repos${nx ? '. Ensuite : ' + nx.n : ''}`);
    } else if (st.t === 'prep') { const nx = nextEx(i); speak(`Prêt ? On commence par : ${nx ? nx.n : ''}`); }
    else if (st.t === 'warm') { beep(660, 0.2); speak(st.n); }
    else if (st.t === 'cool') { beep(660, 0.2); speak(st.n); }
    else if (st.t === 'end') { beep(660, 0.2); setTimeout(() => beep(990, 0.4), 250); buzz(400); speak('Séance terminée. Bravo !'); }
  }

  function tick() {
    if (!R || R.paused) return;
    R.remaining = R.endAt - Date.now();
    const st = R.steps[R.i];
    const secs = Math.max(0, Math.ceil(R.remaining / 1000));
    if (secs !== R.last) {
      R.last = secs;
      if (secs <= 3 && secs > 0 && st.s > 3) beep(secs === 1 ? 700 : 600, 0.12);
      paintTime(secs);
    }
    const bar = document.getElementById('stepbar');
    if (bar && st.s) bar.style.transform = `scaleX(${Math.max(0, R.remaining / (st.s * 1000))})`;
    if (R.remaining <= 0) goStep(R.i + 1);
  }

  function togglePause() {
    if (!R) return;
    if (R.paused) { R.paused = false; R.endAt = Date.now() + R.remaining; }
    else { R.paused = true; R.remaining = R.endAt - Date.now(); try { speechSynthesis.cancel(); } catch (e) { /* ignore */ } }
    const b = document.getElementById('pausebtn');
    if (b) b.textContent = R.paused ? 'Reprendre' : 'Pause';
  }

  /* Plein écran : utile sur télé et PC. Pas toujours permis (iPhone, certains navigateurs). */
  function fsOK() { return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled); }
  function toggleFS() {
    const d = document, el = d.documentElement;
    try {
      if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      else (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
    } catch (e) { /* refusé */ }
  }
  document.addEventListener('fullscreenchange', () => {
    const b = app.querySelector('.fs');
    if (b) b.textContent = document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran';
  });

  function runHTML() {
    return `<section class="run" id="run" data-ph="prep" aria-label="Séance en cours"><div class="run-in">
      <div class="top"><div><div class="phase" id="r-phase"></div><div class="tour" id="r-tour"></div></div><div class="acts"><button class="fs" data-act="fs" ${fsOK() ? '' : 'hidden'}>${document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran'}</button><button class="quit" data-act="quit">Quitter</button></div></div>
      <div class="pbar" aria-hidden="true"><i id="r-total"></i></div>
      <div class="clock" id="r-clock" role="timer" aria-live="off">0</div>
      <div class="stepbar" aria-hidden="true"><i id="stepbar"></i></div>
      <div class="exname" id="r-name"></div>
      <p class="exdesc" id="r-desc"></p>
      <div class="media" id="r-media"></div>
      <div class="upnext" id="r-next"></div>
      <div class="ctrl" id="r-ctrl">
        <button data-act="prev">Précédent</button>
        <button class="main" id="pausebtn" data-act="pause">Pause</button>
        <button data-act="skip">Suivant</button>
      </div></div></section>`;
  }

  /* Dessin animé + bouton « Voir en vrai » : sur l'exercice en cours, ou sur le prochain pendant repos/préparation. */
  function paintMedia(st) {
    const box = document.getElementById('r-media');
    if (!box) return;
    box.textContent = '';
    let f = st.id ? st : null;
    if (!f) for (let j = R.i + 1; j < R.steps.length; j++) { const x = R.steps[j]; if (x.t === 'end') break; if (x.id) { f = x; break; } }
    if (!f) return;
    const name = f.n.replace(/ \((côté|cote)[^)]*\)/i, '');
    const ph = SPORT.PHOTOS && SPORT.PHOTOS[f.id];
    const svg = !ph && SPORT.figureFor ? SPORT.figureFor(f.id, 'Mouvement : ' + name) : null;
    if (ph) {
      const a = document.createElement('div');
      a.className = 'photo';
      a.setAttribute('role', 'img');
      a.setAttribute('aria-label', 'Mouvement : ' + name);
      ph.forEach((src, k) => { const im = document.createElement('img'); im.src = 'photos/' + src; im.alt = ''; im.decoding = 'async'; im.width = 480; im.height = 320; if (k) im.className = 'b'; a.appendChild(im); });
      box.appendChild(a);
    } else if (svg) {
      const a = document.createElement('div');
      a.className = 'anim';
      a.appendChild(svg);
      box.appendChild(a);
      try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) setTimeout(() => { try { svg.pauseAnimations(); svg.setCurrentTime(0); } catch (e) { /* ignore */ } }, 0); } catch (e) { /* ignore */ }
    }
    const l = document.createElement('a');
    l.className = 'vid';
    l.target = '_blank';
    l.rel = 'noopener';
    l.href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(name + ' exercice technique');
    l.textContent = '▶ Voir en vrai';
    l.addEventListener('click', () => { if (R && !R.paused) togglePause(); saveRun(); });
    box.appendChild(l);
  }

  function paintStatic() {
    const run = document.getElementById('run');
    if (!run || !R) return;
    const st = R.steps[R.i];
    run.dataset.ph = st.t;
    document.getElementById('r-phase').textContent = st.tr ? 'Transition' : PHASE_LABEL[st.t];
    document.getElementById('r-tour').textContent = st.rs ? `Tour ${st.r} sur ${st.rs}` : '';
    document.getElementById('r-name').textContent = st.n;
    document.getElementById('r-desc').textContent = st.t === 'work' || st.t === 'warm' || st.t === 'cool' ? (st.d || '') : '';
    paintMedia(st);
    const nx = st.t === 'work' ? R.steps[R.i + 1] : (st.t === 'rest' || st.t === 'prep') ? nextEx(R.i) : R.steps[R.i + 1];
    document.getElementById('r-next').textContent = nx && nx.t !== 'end' && st.t !== 'end'
      ? (st.t === 'work' ? `Ensuite : ${nx.t === 'rest' ? 'repos' : nx.n}` : `Ensuite : ${nx.n}`) : '';
    const done = R.steps.slice(0, R.i).reduce((t, s) => t + s.s, 0);
    const total = R.steps.reduce((t, s) => t + s.s, 0);
    document.getElementById('r-total').style.width = `${Math.round(done / total * 100)}%`;
    document.getElementById('pausebtn').textContent = R.paused ? 'Reprendre' : 'Pause';
    paintTime(st.s);
    const bar = document.getElementById('stepbar');
    if (bar) { bar.style.transform = 'scaleX(1)'; bar.parentElement.style.visibility = st.s ? 'visible' : 'hidden'; }
    if (st.t === 'end') finishHTML();
  }

  function paintTime(secs) {
    const c = document.getElementById('r-clock');
    if (!c || !R) return;
    const st = R.steps[R.i];
    c.textContent = st.s >= 60 ? clock(secs) : String(secs);
    c.style.visibility = st.t === 'end' ? 'hidden' : 'visible';
  }

  function finishHTML() {
    const inner = document.querySelector('.run-in');
    if (!inner) return;
    const id = R.id;
    const s = findSession(id);
    inner.innerHTML = `<div class="fin"><div class="big">Bien joué.</div>
      <p>${esc(s.title)}, ${fmtMin(s.seconds)}. Enregistre la séance pour suivre ton programme.</p>
      <button class="btn" data-act="finish" data-id="${id}">Enregistrer la séance</button>
      <button class="btn ghost" data-act="home">Ne pas enregistrer</button></div>`;
  }

  /* ---------- Confirmation intégrée (les fenêtres du navigateur sont bloquées dans la page hébergée) ---------- */
  function askConfirm(text, okLabel, onOk, onCancel) {
    const d = document.createElement('div');
    d.className = 'dlg';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-label', text);
    d.innerHTML = `<div class="dlg-box"><p>${esc(text)}</p><div class="dlg-btns"><button class="btn ghost" data-d="no">Annuler</button><button class="btn" data-d="ok">${esc(okLabel)}</button></div></div>`;
    document.body.appendChild(d);
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-d]');
      if (!b) return;
      d.remove();
      if (b.dataset.d === 'ok') onOk(); else if (onCancel) onCancel();
    });
    d.querySelector('[data-d="no"]').focus();
  }

  /* ---------- Rendu et événements ---------- */
  function render() {
    let html = '';
    if (view.n === 'welcome') html = welcomeHTML();
    else if (view.n === 'wizard') html = wizardHTML();
    else if (view.n === 'home') html = state.plan ? homeHTML() : welcomeHTML();
    else if (view.n === 'preview') html = previewHTML();
    else if (view.n === 'settings') html = settingsHTML();
    else if (view.n === 'restore') html = restoreHTML();
    else if (view.n === 'run') html = runHTML();
    app.innerHTML = html;
    app.classList.toggle('wide', view.n === 'run'); // la séance prend toute la largeur (télé)
    const h = app.querySelector('h1, h2');
    document.title = h ? `${h.textContent}, Ma séance` : 'Ma séance';
  }

  app.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const a = el.dataset.act;
    const q = QUESTIONS[step];
    switch (a) {
      case 'start': startWizard(); break;
      case 'pick': draft[el.dataset.k] = isNaN(+el.dataset.v) ? el.dataset.v : +el.dataset.v; render(); break;
      case 'toggle': {
        const arr = draft[el.dataset.k], v = el.dataset.v;
        const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v);
        if (el.dataset.k === 'equip' && v === 'gym' && i >= 0) draft.machines = [];
        render(); break;
      }
      case 'nodate': draft.date = ''; render(); break;
      case 'wnext': if (valid(q)) { step++; render(); window.scrollTo(0, 0); } break;
      case 'wback': if (step === 0) go(state.plan ? { n: 'home' } : { n: 'welcome' }); else { step--; render(); } break;
      case 'create': createPlan(); break;
      case 'open': go({ n: 'preview', id: el.dataset.id }); break;
      case 'home': go({ n: 'home' }); break;
      case 'settings': go({ n: 'settings' }); break;
      case 'welcome': go({ n: 'welcome' }); break;
      case 'restore': go({ n: 'restore' }); break;
      case 'copycode': {
        const ta = app.querySelector('textarea.code'), msg = app.querySelector('#msg');
        const done = ok => { msg.textContent = ok ? 'Code copié. Colle-le dans un message ou une note pour le garder.' : 'Sélectionne le code et copie-le à la main.'; };
        ta.select();
        if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(() => done(true), () => done(document.execCommand && document.execCommand('copy')));
        else done(document.execCommand && document.execCommand('copy'));
        break;
      }
      case 'savefile': {
        const txt = exportCode(), name = 'ma-seance-sauvegarde.txt', msg = app.querySelector('#msg');
        const file = typeof File === 'function' ? new File([txt], name, { type: 'text/plain' }) : null;
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: 'Ma séance : sauvegarde' }).catch(() => {});
        } else {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' }));
          a.download = name; document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
          msg.textContent = 'Fichier enregistré dans tes téléchargements (sinon, utilise « Copier le code »).';
        }
        break;
      }
      case 'doimport': {
        const msg = app.querySelector('#msg');
        let got;
        try { got = importCode(app.querySelector('#codein').value); }
        catch (err) { msg.textContent = 'Ce code ne marche pas. Vérifie qu’il est complet (il commence par MASEANCE1:).'; break; }
        const apply = () => { state.profile = got.profile; state.plan = got.plan; state.done = got.done; state.settings = got.settings; save(); go({ n: 'home' }); };
        if (state.plan) askConfirm('Remplacer le programme de ce téléphone par celui du code ?', 'Remplacer', apply);
        else apply();
        break;
      }
      case 'sw': state.settings[el.dataset.k] = !state.settings[el.dataset.k]; save(); render(); break;
      case 'reset':
        askConfirm('Effacer ton programme et toutes tes séances ?', 'Effacer', () => { state = { done: {}, settings: state.settings }; save(); go({ n: 'welcome' }); });
        break;
      case 'run': startRun(el.dataset.id); break;
      case 'resume': openResume(el.dataset.id); break;
      case 'pause': togglePause(); break;
      case 'fs': toggleFS(); break;
      case 'skip': if (R) goStep(R.i + 1); break;
      case 'prev': if (R) {
        const st = R.steps[R.i];
        const left = R.paused ? R.remaining : R.endAt - Date.now();
        goStep(st.s * 1000 - left > 2000 ? R.i : R.i - 1);
        break;
      }
      break;
      case 'quit': if (R) {
        const id = R.id, wasPaused = R.paused;
        if (!wasPaused) togglePause();
        askConfirm('Quitter la séance en cours ?', 'Quitter', () => go({ n: 'preview', id }), () => { if (R && !wasPaused && R.paused) togglePause(); });
      } break;
      case 'finish':
        state.done[el.dataset.id] = todayISO(); save(); go({ n: 'home' }); break;
    }
  });

  app.addEventListener('input', e => {
    const k = e.target.dataset && e.target.dataset.in;
    if (!k || !draft) return;
    draft[k] = e.target.value;
  });
  app.addEventListener('change', e => {
    if (e.target.id === 'filein' && e.target.files && e.target.files[0]) {
      e.target.files[0].text().then(t => { const c = app.querySelector('#codein'); if (c) c.value = t.trim(); });
      return;
    }
    if (e.target.dataset && e.target.dataset.in === 'date') { draft.date = e.target.value; render(); }
  });

  /* Télécommande de télé ou clavier pendant la séance. */
  document.addEventListener('keydown', e => {
    if (!R || view.n !== 'run') return;
    const onBtn = document.activeElement && /^(BUTTON|A|INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
    const k = e.key;
    if (k === 'MediaPlayPause' || k === 'MediaPlay' || k === 'MediaPause' || (k === ' ' && !onBtn)) { e.preventDefault(); togglePause(); }
    else if (k === 'MediaTrackNext' || k === 'MediaFastForward') goStep(R.i + 1);
    else if (k === 'MediaTrackPrevious' || k === 'MediaRewind') goStep(R.i - 1);
  });

  /* Si on change d'application (ou si l'écran se verrouille), la séance se met en pause.
     Elle ne repart pas toute seule : la personne appuie sur « Reprendre » à son retour. */
  function pauseIfRunning() { if (R && !R.paused && view.n === 'run') togglePause(); }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') pauseIfRunning();
    else if (R && !R.paused) keepAwake();
  });
  window.addEventListener('pagehide', pauseIfRunning);

  render();
  resumeSaved();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* hors ligne indisponible */ });
  }
})();
