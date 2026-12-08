/* Générateur de programme : transforme les réponses du questionnaire en plan complet.
   Pur et déterministe (même profil + même date = même plan), donc testable sans navigateur. */
globalThis.SPORT = globalThis.SPORT || {};

(function (S) {
  const GOALS = [
    { id: 'ski', label: 'Ski', sub: 'Cuisses, équilibre, gainage', w: { legs: .35, balance: .15, core: .2, cardio: .2, pull: .05, push: .05 } },
    { id: 'run', label: 'Course à pied', sub: 'Souffle et jambes solides', w: { legs: .3, core: .2, cardio: .3, balance: .15, pull: .025, push: .025 } },
    { id: 'hike', label: 'Randonnée', sub: 'Endurance des jambes', w: { legs: .4, core: .2, cardio: .25, balance: .1, pull: .025, push: .025 } },
    { id: 'bike', label: 'Vélo', sub: 'Jambes, dos, gainage', w: { legs: .4, core: .25, cardio: .25, pull: .05, push: .05 } },
    { id: 'fit', label: 'Remise en forme', sub: 'Un peu de tout', w: { legs: .22, core: .2, cardio: .2, push: .14, pull: .14, balance: .1 } },
    { id: 'force', label: 'Prise de force', sub: 'Muscles et gainage', w: { legs: .28, push: .22, pull: .2, core: .25, cardio: .05 } },
    { id: 'loss', label: 'Perte de poids', sub: 'Cardio et dépense', w: { cardio: .4, legs: .25, core: .15, push: .1, pull: .1 } },
    { id: 'souple', label: 'Souplesse', sub: 'Mobilité et détente', w: { mobility: .5, core: .2, balance: .15, legs: .15 } }
  ];

  const FOCUS = {
    legs: { label: 'Bas du corps', w: { legs: .5, balance: .15, core: .15, cardio: .2 } },
    cardio: { label: 'Cardio et souffle', w: { cardio: .5, legs: .3, core: .2 } },
    upper: { label: 'Haut du corps', w: { push: .3, pull: .3, core: .3, cardio: .1 } },
    core: { label: 'Gainage et équilibre', w: { core: .55, balance: .2, legs: .15, pull: .05, push: .05 } },
    mobi: { label: 'Mobilité', w: { mobility: .65, core: .2, balance: .15 } },
    full: { label: 'Corps entier', w: null }
  };

  const FOCUS_ORDER = {
    ski: ['legs', 'cardio', 'full', 'core', 'legs'],
    run: ['legs', 'cardio', 'core', 'full', 'cardio'],
    hike: ['legs', 'full', 'cardio', 'core', 'legs'],
    bike: ['legs', 'cardio', 'core', 'full', 'legs'],
    fit: ['full', 'cardio', 'upper', 'legs', 'core'],
    force: ['legs', 'upper', 'full', 'core', 'upper'],
    loss: ['cardio', 'full', 'legs', 'cardio', 'upper'],
    souple: ['mobi', 'core', 'mobi', 'full', 'mobi']
  };

  const PHASES = {
    base: 'Mise en route',
    build: 'Montée en charge',
    peak: 'Pic de forme',
    taper: 'Semaine allégée'
  };

  const ROUND_BREAK = 20; // pause entre deux tours de circuit
  const SWITCH = 8; // changement de côté (circuit)
  const TRANS = 5; // transition entre deux exercices d'échauffement ou d'étirement
  const TRANS_BIG = 8; // transition entre deux blocs

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function weeksFor(dateISO, todayISO) {
    if (!dateISO) return 8;
    const days = Math.ceil((new Date(dateISO + 'T12:00:00') - new Date(todayISO + 'T12:00:00')) / 86400000);
    if (!(days > 0)) return 8;
    return Math.max(1, Math.min(26, Math.ceil(days / 7)));
  }

  function phaseFor(w, W) {
    if (W >= 4 && w === W) return 'taper';
    const P = W >= 4 ? W - 1 : W;
    const f = P <= 1 ? 0 : (w - 1) / (P - 1);
    return f < 0.34 ? 'base' : f < 0.67 ? 'build' : 'peak';
  }

  function paceFor(profile, phase) {
    const lvl = profile.level;
    let work = lvl === 1 ? 20 : lvl === 2 ? 30 : 40;
    let rest = lvl === 1 ? 25 : lvl === 2 ? 20 : 15;
    if (phase === 'build') { work += 5; rest -= 5; }
    if (phase === 'peak') { work += 10; rest -= 10; }
    if (phase === 'taper') { rest += 5; }
    work = Math.min(profile.maxWork, work);
    work = Math.max(work, Math.min(15, profile.maxWork));
    rest = Math.max(10, rest);
    return { work, rest };
  }

  /* Machines de salle : l'utilisateur coche celles qu'il a (profile.machines).
     Ancien profil sans liste de machines : « salle » = tout le matériel, comme avant. */
  const MACHINES = [
    { v: 'presse', l: 'Presse à cuisses', ex: ['mlp'] },
    { v: 'legext', l: 'Leg extension (devant des cuisses)', ex: ['mle'] },
    { v: 'legcurl', l: 'Leg curl (arrière des cuisses)', ex: ['mlc'] },
    { v: 'abduc', l: 'Machine à abducteurs', ex: ['mab'] },
    { v: 'barre', l: 'Barre, banc et support (rack)', ex: ['mbs', 'mbp'] },
    { v: 'devmach', l: 'Machine de développé (pectoraux)', ex: ['mcp'] },
    { v: 'pecdeck', l: 'Pec deck (papillon)', ex: ['mdc'] },
    { v: 'poulie', l: 'Poulie (haute ou basse)', ex: ['mlat', 'msr', 'mfp', 'mcc'] },
    { v: 'rameur', l: 'Rameur', ex: ['mrow'] },
    { v: 'velo', l: 'Vélo d’appartement', ex: ['mbk'] },
    { v: 'tapis', l: 'Tapis de course', ex: ['mtr'] },
    { v: 'ellip', l: 'Vélo elliptique', ex: ['mel'] }
  ];
  const MACH_OF = {};
  MACHINES.forEach(m => m.ex.forEach(id => { MACH_OF[id] = m.v; }));
  S.MACHINES = MACHINES;

  function eqOk(e, profile) {
    const equip = profile.equip || [];
    const machines = profile.machines;
    if (e.eq === 'none') return true;
    if (e.eq === 'gym') return equip.includes('gym') && (!machines || machines.includes(MACH_OF[e.id]));
    return equip.includes(e.eq) || (equip.includes('gym') && !machines);
  }
  function safe(e, limits) { return !e.avoid.some(a => limits.includes(a)); }

  function weightedPick(list, weightOf, rand) {
    let total = 0;
    const ws = list.map(x => { const w = Math.max(0.0001, weightOf(x)); total += w; return w; });
    let r = rand() * total;
    for (let i = 0; i < list.length; i++) { r -= ws[i]; if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }

  function pickMain(pool, weights, goal, used, rand, n) {
    const out = [];
    let prevCat = null;
    for (let i = 0; i < n; i++) {
      const cand = pool.filter(e => !out.includes(e));
      if (!cand.length) break;
      const e = weightedPick(cand, x => {
        let w = (weights[x.cat] || 0) + 0.01;
        if (x.tags.includes(goal)) w *= 1.8;
        if (used.has(x.id)) w *= 0.35;
        if (x.cat === prevCat) w *= 0.25;
        return w;
      }, rand);
      out.push(e);
      prevCat = e.cat;
    }
    return out;
  }

  function slotTime(e, work, rest) {
    return (e.uni ? 2 * work + SWITCH : work) + rest;
  }

  function circuitTime(list, work, rest) {
    return list.reduce((t, e) => t + slotTime(e, work, rest), 0) - rest;
  }

  function pushTimed(steps, e, type, secs, extra) {
    if (e.uni) {
      const each = type === 'work' ? secs : Math.max(10, Math.round(secs / 2));
      steps.push(Object.assign({ t: type, id: e.id, n: e.n + ' (côté droit)', s: each, d: e.d }, extra));
      steps.push(Object.assign({ t: 'rest', n: 'Change de côté', s: type === 'work' ? SWITCH : TRANS, sw: 1 }, extra));
      steps.push(Object.assign({ t: type, id: e.id, n: e.n + ' (côté gauche)', s: each, d: e.d }, extra));
    } else {
      steps.push(Object.assign({ t: type, id: e.id, n: e.n, s: secs, d: e.d }, extra));
    }
  }

  function buildSession(profile, week, idx, phase, hist) {
    const goal = profile.goal;
    const goalDef = GOALS.find(g => g.id === goal) || GOALS[4];
    const noCardio = !!profile.noCardio;
    let focusKey = (FOCUS_ORDER[goal] || FOCUS_ORDER.fit)[idx % 5];
    if (noCardio && focusKey === 'cardio') focusKey = 'full';
    const focus = FOCUS[focusKey];
    const weights = Object.assign({}, focus.w || goalDef.w);
    if (noCardio) weights.cardio = 0;
    const rand = rng(hashStr(`${goal}|${profile.level}|${profile.minutes}`) + week * 101 + idx * 7);
    const { work, rest } = paceFor(profile, phase);
    const total = profile.minutes * 60;
    const limits = profile.limits || [];
    const maxLvl = Math.min(3, profile.level + (phase === 'peak' ? 1 : 0));

    const base = S.EXOS.filter(e => safe(e, limits) && eqOk(e, profile) && !(noCardio && e.cat === 'cardio'));
    let mainPool = base.filter(e => e.role.includes('main') && e.lvl <= maxLvl);
    if (mainPool.length < 6) mainPool = base.filter(e => e.role.includes('main'));

    // Durées des blocs
    const warmTotal = Math.max(30, Math.round(total * 0.12 / 5) * 5);
    const coolTotal = Math.max(30, Math.round(total * 0.10 / 5) * 5);
    const prepTotal = 5;

    // Choix de l'échauffement
    const warmPool = base.filter(e => e.role.includes('warm') && e.lvl <= 2);
    const pulse = warmPool.filter(e => e.cat === 'cardio' || ['sq', 'blw', 'gb', 'cf'].includes(e.id));
    const mob = warmPool.filter(e => e.cat === 'mobility');
    const warmCount = Math.max(1, Math.min(4, Math.round(warmTotal / 30)));
    const per = Math.round(warmTotal / warmCount / 5) * 5 || 30;
    const warmList = [];
    for (let i = 0; i < warmCount - 1; i++) {
      const cand = mob.filter(e => !warmList.includes(e));
      if (cand.length) warmList.push(cand[Math.floor(rand() * cand.length)]);
    }
    if (pulse.length) warmList.push(pulse[Math.floor(rand() * pulse.length)]);
    if (!warmList.length && warmPool.length) warmList.push(warmPool[0]);

    // Choix du retour au calme
    const coolPool = base.filter(e => e.role.includes('cool') && e.id !== 'bf');
    const coolCount = Math.max(1, Math.min(5, Math.round(coolTotal / 30)));
    const withBreath = coolCount >= 3 && base.some(e => e.id === 'bf');
    const stretches = withBreath ? coolCount - 1 : coolCount;
    const coolList = [];
    for (let i = 0; i < stretches; i++) {
      const cand = coolPool.filter(e => !coolList.includes(e));
      if (cand.length) coolList.push(cand[Math.floor(rand() * cand.length)]);
    }
    if (withBreath) coolList.push(S.EXOS.find(e => e.id === 'bf'));
    const coolEach = Math.round(coolTotal / Math.max(1, coolList.length) / 5) * 5 || 30;

    // Temps de transition (se préparer, changer de côté) : retiré du circuit pour garder la durée voulue
    const gaps = l => l.reduce((t, e) => t + (e.uni ? 1 : 0), 0) + Math.max(0, l.length - 1);
    const overhead = TRANS * (gaps(warmList) + gaps(coolList)) + 2 * TRANS_BIG;
    const main = Math.max(40, total - warmTotal - coolTotal - prepTotal - overhead);
    const trans = (n, s) => ({ t: 'rest', n, s, tr: 1 });

    // Échauffement
    const steps = [{ t: 'prep', n: 'Prêt ?', s: prepTotal }];
    warmList.forEach((e, i) => {
      if (i) steps.push(trans('Prépare-toi', TRANS));
      pushTimed(steps, e, 'warm', per);
    });
    steps.push(trans('Prépare-toi', TRANS_BIG));

    // Circuit principal
    const used = hist.used;
    const candidates = pickMain(mainPool, weights, goal, used, rand, 8);
    let best = null;
    const kMin = Math.min(main < 240 ? 2 : 3, candidates.length);
    for (let k = kMin; k <= Math.min(8, candidates.length); k++) {
      const list = candidates.slice(0, k);
      const ct = circuitTime(list, work, rest);
      for (let r = 1; r <= 6; r++) {
        const t = r * ct + (r - 1) * ROUND_BREAK;
        let score = Math.abs(main - t);
        if (r === 1 && main > 300) score += 120;
        if (r === 4) score += 15;
        if (r === 5) score += 40;
        if (r === 6) score += 70;
        if (k >= 6) score += 10;
        if (!best || score < best.score) best = { score, k, r, list };
      }
    }
    const circuit = best.list;
    const rounds = best.r;
    for (let r = 1; r <= rounds; r++) {
      circuit.forEach((e, i) => {
        pushTimed(steps, e, 'work', work, { r, rs: rounds });
        const last = i === circuit.length - 1;
        if (!last) steps.push({ t: 'rest', n: 'Repos', s: rest, r, rs: rounds });
        else if (r < rounds) steps.push({ t: 'rest', n: 'Pause entre deux tours', s: ROUND_BREAK, r, rs: rounds, br: 1 });
      });
    }
    circuit.forEach(e => used.add(e.id));

    // Retour au calme
    steps.push(trans('Relève-toi', TRANS_BIG));
    coolList.forEach((e, i) => {
      if (i) steps.push(trans('Prépare-toi', TRANS));
      pushTimed(steps, e, 'cool', coolEach);
    });
    steps.push({ t: 'end', n: 'Séance terminée', s: 0 });

    const seconds = steps.reduce((t, s) => t + s.s, 0);
    return {
      id: `s${week}-${idx + 1}`,
      week,
      index: idx + 1,
      title: focus.label,
      seconds,
      steps,
      summary: {
        warm: warmList.map(e => e.n),
        rounds,
        work,
        rest,
        main: circuit.map(e => ({ n: e.n, d: e.d, uni: e.uni })),
        cool: coolList.map(e => e.n)
      }
    };
  }

  // À augmenter à chaque changement de la construction des séances : les programmes déjà créés sont alors reconstruits (séances faites conservées).
  const GEN_VERSION = 3; // 3 : nouveaux exercices (matériel, machines) -> programmes reconstruits, séances faites gardées

  function buildPlan(profile, todayISO) {
    const p = Object.assign({ level: 1, perWeek: 3, minutes: 15, maxWork: 30, equip: [], limits: [], goal: 'fit', noCardio: 0 }, profile);
    const W = weeksFor(p.date, todayISO);
    const weeks = [];
    const hist = { used: new Set() };
    for (let w = 1; w <= W; w++) {
      const phase = phaseFor(w, W);
      const pace = paceFor(p, phase);
      const sessions = [];
      for (let i = 0; i < p.perWeek; i++) sessions.push(buildSession(p, w, i, phase, hist));
      weeks.push({ n: w, phase, label: PHASES[phase], work: pace.work, rest: pace.rest, sessions });
    }
    return {
      version: GEN_VERSION,
      createdAt: todayISO,
      weeksCount: W,
      totalSessions: W * p.perWeek,
      profile: p,
      weeks
    };
  }

  S.GOALS = GOALS;
  S.FOCUS = FOCUS;
  S.PHASES = PHASES;
  S.weeksFor = weeksFor;
  S.buildPlan = buildPlan;
  S.GEN_VERSION = GEN_VERSION;
})(globalThis.SPORT);

if (typeof module !== 'undefined') module.exports = globalThis.SPORT;
