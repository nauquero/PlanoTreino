import { api, isDemo, errorMessage } from './api.js';
import {
  FOCUS, TONES, METRICS, MEANINGS, EFFORT_LABELS, NUTRITION, GROUPS, TABS, CORE, WARMUP_STRETCH, GOAL_SUGGESTIONS, REST,
  WATER, PROTEIN_G_PER_KG, FOOD_GUIDE, FOOD_LIMIT
} from './data.js';
import {
  HEIGHT_CM, PLAN_START, PLAN_WEEKS, PHASES, phaseOf, SAFETY, SESSIONS, CARDIO, ALL_EXERCISES, GABY_GROUPS, GABY_REST, rxText
} from './gaby-data.js';
import { icon } from './icons.js';
import { burst, sparkle, trail, haptic, pop, popSuccess, popDone, isMuted, setMuted } from './fx.js';
import { summarize, buildStory, rowsOfLog, bestSet, bestHold, MONTH_NAMES } from './progress.js';
import { createTimer } from './timer.js';
import { drawShareCard, shareCanvas } from './share-card.js';
import { restBgInit, restBgUpdate, restBgDone, restBgStop } from './rest-bg.js';
import { MUSCLES, MUSCLE_LABEL, OBJECTIVES, OBJECTIVE_KEYS, OBJECTIVE_PLAN, planOf, quoteOf, greetingOf, cardioLabel, sportLabel } from './plan.js';
import { openWelcome, WELCOME_PAGES, EDIT_PAGES, OBJECTIVE_PAGES } from './welcome.js';
import { GENDERS, STATUSES, PHASES as CYCLE_PHASES, cycleDayInfo, lateDays, nextPeriod, pregnancyInfo, ageOf, diffDays } from './cycle.js';
import { computeSeeds, challengeProgress, moodSeeds, SEED_GUIDE } from './gamify.js';
import { BUTTY_MONTHS, buttyMonth, buttyMonthImg, buttyDayImg, buttyMonthHero, buttyMonthFace, isBirthday, BIRTHDAY_LINES } from './butty-months.js';
import { monthRecap, buttyMonthOpinion, recapFace, yearRecap, yearHighlights, buttyYearOpinion, dueMonthRecap, dueYearRecap, monthName } from './recap.js';

// ---------- estado ----------
const state = {
  user: null,         // { id, name, focus, cardio, tone }
  pin: null,
  page: 'inicio',
  sub: { progresso: 'resumo', perfil: 'dados', alimentacao: 'comida' }, // sub-páginas: Progresso (resumo | medições), Perfil (dados | medições) e Saúde (comida | sono)
  allGroups: false,   // mostra todos os grupos musculares, mesmo os que a pessoa não escolheu
  restDay: null,      // dia em que disse "hoje descanso"
  group: 'pernas',
  week: 1,            // treino da Gabriela: semana e sessão
  session: 'dia1',
  main: null,         // vídeos do treino principal (plano-principal.json)
  metric: 'weight',
  openExercise: null,
  showMeanings: false,
  calMonth: startOfMonth(new Date()),
  selectedDay: null,
  editingLog: null,   // id do registo a corrigir
  editingMeas: null,  // data da medição a corrigir
  confirm: null,      // 'log:<id>' | 'meas:<data>' | 'sleep:<data>' | 'cex:<id>' à espera de confirmação para apagar
  addingExercise: false,
  editingGoal: false,
  cycleDay: null,
  sleepDate: null,
  showPlanCard: false,
  challengeTab: 'dia',
  data: { measurements: [], logs: [], gymDays: new Set(), profile: {}, sleep: [], moods: [], meals: [], waters: [], restDays: [], custom: [], goals: new Map() }
};

// exercícios do plano, por nome
const BUILTIN = new Map();
for (const [key, g] of Object.entries(GROUPS)) for (const ex of g.exercises) BUILTIN.set(ex.name, { ex, kind: ex.kind || g.kind, group: key });

const SESSION_KEY = 'plano-treino-session';
const LAST_NUMBER_KEY = 'plano-treino-last-number';

// ---------- helpers ----------
const $ = (id) => document.getElementById(id);
const pageEl = $('page-content');

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function pad2(n) { return String(n).padStart(2, '0'); }
function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
function isoDate(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; } // data local, não UTC
function monthKeyOf(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; }
function fmtDate(iso) { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; }
function fmtShort(iso) { const [, m, d] = iso.split('-'); return `${d}/${m}`; }
function num(v) { return v === null || v === undefined ? '–' : Number(v); }
function ptNum(v, dec = 1) { return Number(v).toLocaleString('pt-PT', { maximumFractionDigits: dec }); }
function metricDef(key) { return METRICS.find((m) => m[0] === key); }
const fmtClock = (s) => `${Math.floor(s / 60)}:${pad2(s % 60)}`;
const today = () => isoDate(new Date());
const uid = () => state.user.id;

function hash(str) { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0; return h; }
const toneFor = (name) => TONES[hash(name) % TONES.length];

let toastTimer;
function toast(msg) {
  const el = $('toast');
  el.innerHTML = `${icon('alert', 16)}<span>${esc(msg)}</span>`;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3600);
}

function flashOk(el, text) {
  if (el) el.innerHTML = `${icon('check', 14)}<span>${esc(text)}</span>`;
}

function centerOf(el) {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}

function applyData(out) {
  state.data.measurements = out.measurements;
  state.data.logs = out.logs;
  state.data.gymDays = new Set(out.gym_days);
  state.data.profile = out.profile || {};
  state.data.sleep = out.sleep || [];
  state.data.moods = out.moods || [];
  state.data.meals = out.meals || [];
  state.data.waters = out.waters || [];
  state.data.restDays = out.rest_days || [];
  state.data.custom = out.custom_exercises || [];
  state.data.goals = new Map((out.goals || []).map((g) => [g.month, Number(g.days)]));
}

const goalFor = (key) => state.data.goals.get(key) || null;
const daysInMonth = (key) => { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); };

async function refreshData() {
  applyData(await api.getData(uid(), state.pin, isStandaloneApp()));
}

// ---------- exercícios (planeados + personalizados) ----------
function customToEx(c) {
  return {
    name: c.name, effort: c.effort, kind: c.kind, custom: true, id: c.id,
    reps: c.kind === 'time' ? 'Registo por tempo' : c.kind === 'hold' ? 'Isométrico (segundos)' : 'Força (séries e repetições)',
    tech: 'Exercício criado por ti.', mistakes: [], distanceUnit: c.distance_unit || undefined
  };
}

// Exercícios visíveis num grupo: os iniciais (sempre), os que a pessoa adicionou do catálogo ou criou,
// e qualquer exercício do catálogo que já tenha registos (para nunca esconder dados).
function exercisesOf(groupKey) {
  const g = GROUPS[groupKey];
  const rows = state.data.custom.filter((c) => c.group_key === groupKey);
  const added = new Map(rows.map((c) => [c.name.toLowerCase(), c]));
  const logged = new Set(state.data.logs.map((l) => l.exercise));
  const chosen = personalChoice(groupKey); // cardio e desportos escolhidos nas boas-vindas
  const base = g.exercises
    .filter((ex) => (chosen ? chosen.includes(ex.name) : CORE.has(ex.name)) || added.has(ex.name.toLowerCase()) || logged.has(ex.name))
    .map((ex) => {
      const row = added.get(ex.name.toLowerCase());
      return !CORE.has(ex.name) && row ? { ...ex, custom: true, id: row.id } : ex;
    });
  const catalogue = new Set(g.exercises.map((e) => e.name.toLowerCase()));
  const own = rows.filter((c) => !catalogue.has(c.name.toLowerCase())).map(customToEx);
  const hidden = new Set(hiddenEx());
  return [...base, ...own].filter((ex) => !hidden.has(ex.name));
}

// Sugestões do catálogo ainda não visíveis neste grupo
function suggestionsFor(groupKey) {
  const shown = new Set(exercisesOf(groupKey).map((e) => e.name));
  return GROUPS[groupKey].exercises.filter((ex) => !shown.has(ex.name));
}

// grupo (separador) a que pertence um exercício, para agrupar o detalhe do dia
function groupOf(name) {
  if (isGaby() && ALL_EXERCISES.has(name)) return ALL_EXERCISES.get(name).group;
  if (BUILTIN.has(name)) return BUILTIN.get(name).group;
  const c = state.data.custom.find((x) => x.name === name);
  return c && GROUPS[c.group_key] ? c.group_key : 'outros';
}

const hiddenEx = () => (Array.isArray(state.data.profile && state.data.profile.hidden_ex) ? state.data.profile.hidden_ex : []);
const isGaby = () => !!state.user && state.user.focus === 'emagrecimento';
const groupLabel = (k) => (k === 'outros' ? 'Outros' : (GROUPS[k] || GABY_GROUPS[k]).label);
const groupOrder = () => [...Object.keys(GROUPS), ...Object.keys(GABY_GROUPS).filter((k) => !(k in GROUPS)), 'outros'];

function exInfo(name) {
  if (isGaby() && ALL_EXERCISES.has(name)) return ALL_EXERCISES.get(name);
  if (BUILTIN.has(name)) return BUILTIN.get(name);
  const c = state.data.custom.find((x) => x.name === name);
  return c ? { ex: customToEx(c), kind: c.kind } : null;
}

// ---------- registos de séries ----------
function logChips(l) {
  if (l.minutes !== null && l.minutes !== undefined) {
    const info = exInfo(l.exercise);
    let t = `${num(l.minutes)} min`;
    if (l.distance !== null && l.distance !== undefined) t += ` · ${num(l.distance)} ${info?.ex.distanceUnit || 'km'}`;
    if (l.note) t += ` · ${l.note}`;
    return `<span class="set-chip wide">${esc(t)}</span>`;
  }
  const rows = rowsOfLog(l);
  if (!rows.length) return '';
  const kind = exInfo(l.exercise)?.kind;
  return rows.map((r) => `<span class="set-chip">${kind === 'hold' ? `${r.reps} s` : `${r.weight !== null ? `${ptNum(r.weight, 2)} kg × ` : ''}${r.reps}`}</span>`).join('');
}

function setRowHtml(i, kind, row, hint) {
  const v = (x) => (x !== null && x !== undefined ? ` value="${esc(x)}"` : '');
  const reps = `<input type="number" inputmode="decimal" min="0" step="any" data-set="reps" placeholder="${kind === 'hold' ? (hint?.reps ?? 'Segundos') : (hint?.reps ?? 'Reps')}" aria-label="${kind === 'hold' ? 'Segundos' : 'Repetições'} da série ${i + 1}"${v(row?.reps)}>`;
  const weight = kind === 'hold' ? '' : `<input type="number" inputmode="decimal" min="0" step="any" data-set="weight" placeholder="${hint?.weight ?? (kind === 'reps' ? 'Kg (opcional)' : 'Kg')}" aria-label="Peso em kg da série ${i + 1}"${v(row?.weight)}>`;
  return `<div class="set-row"><span class="set-n">Série ${i + 1}</span>${reps}${weight}</div>`;
}

function logFormHtml(ex, kind, editing, history, phase = 0) {
  const input = (key, ph, label, value = '') =>
    `<input type="number" inputmode="decimal" min="0" step="any" placeholder="${ph}" aria-label="${label}" data-log="${key}" value="${esc(value)}">`;
  let fields = '';
  if (kind === 'time') {
    fields = `<div class="log-inputs">${input('minutes', 'Minutos', 'Duração em minutos', editing?.minutes ?? '')}`;
    if (ex.distanceUnit) fields += input('distance', ex.distanceUnit === 'm' ? 'Metros' : 'Km', `Distância em ${ex.distanceUnit === 'm' ? 'metros' : 'quilómetros'} (opcional)`, editing?.distance ?? '');
    fields += '</div>';
    if (ex.noteLabel) fields += `<input type="text" maxlength="60" class="log-note" placeholder="${esc(ex.noteLabel)}" aria-label="${esc(ex.noteLabel)}" data-log="note" value="${editing?.note ? esc(editing.note) : ''}">`;
  } else {
    // séries do dia: 3 linhas por defeito (mais as que precisares com "+ série")
    const lastRows = history[0] ? rowsOfLog(history[0]) : [];
    const rows = editing ? rowsOfLog(editing) : [];
    const rx = ex.rx ? ex.rx[phase] : null; // só o plano da Gabriela tem prescrição
    const count = Math.max(rx?.sets || 3, rows.length);
    const target = rx ? (kind === 'hold' ? rx.sec : rx.reps) : null;
    const hintFor = (i) => {
      const last = lastRows[i] || lastRows[lastRows.length - 1];
      return rx ? { reps: target, weight: last?.weight ?? undefined } : last;
    };
    fields = `<div class="set-rows" data-sets>${Array.from({ length: count }, (_, i) => setRowHtml(i, kind, rows[i], editing ? null : hintFor(i))).join('')}</div>
      <button type="button" class="add-set" data-action="add-set">${icon('plus', 15)}série</button>`;
  }
  const date = editing?.date || today();
  return `${fields}
    <div class="log-date"><label>Dia</label><input type="date" data-log="date" max="${today()}" value="${date}" aria-label="Dia do treino"></div>`;
}

function logRowHtml(l) {
  const key = `log:${l.id}`;
  const hasId = l.id !== undefined && l.id !== null;
  if (hasId && state.confirm === key) {
    return `<div class="log-entry confirm"><span>Apagar este registo?</span>
      <span class="le-actions"><button class="mini danger" data-action="del-yes" data-kind="log" data-id="${l.id}">Sim</button><button class="mini" data-action="del-no">Não</button></span></div>`;
  }
  return `<div class="log-entry${state.editingLog === l.id ? ' editing' : ''}"><span class="le-date">${fmtDate(l.date)}</span><span class="le-val">${logChips(l)}</span>
    ${hasId ? `<span class="le-actions">
      <button class="mini-ico" data-action="edit-log" data-id="${l.id}" data-ex="${esc(l.exercise)}" aria-label="Corrigir registo">${icon('pencil', 14)}</button>
      <button class="mini-ico" data-action="del-log" data-id="${l.id}" aria-label="Apagar registo">${icon('trash', 14)}</button></span>` : ''}</div>`;
}

// ---------- Treino ----------
function planCard(plan, cls) {
  return `<details class="card plan ${cls}">
    <summary>${icon(cls === 'warm' ? 'flame' : 'leaf', 16)}<span>${esc(plan.title)}</span><em>${esc(plan.time)}</em></summary>
    ${plan.rule ? `<p class="plan-rule">${esc(plan.rule)}</p>` : ''}
    <ul>${plan.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
  </details>`;
}

function tabsHtml() {
  const tabs = visibleTabs();
  const active = tabs.find((t) => t.key === state.group || (t.children || []).includes(state.group));
  const top = tabs.map((t) => {
    const isActive = t === active || (t.children && state.group === t.key);
    return `<button class="group-btn${isActive ? ' active' : ''}" data-action="group" data-group="${t.key}">${t.label}</button>`;
  }).join('') + (personalized() ? `<button class="group-btn more" data-action="toggle-groups" aria-pressed="${state.allGroups}">${state.allGroups ? 'Só os meus' : '+ Todos os grupos'}</button>` : '');
  const picking = state.group === 'bracos';
  const sub = active?.children
    ? `<div class="arm-choose${picking ? ' pick' : ''}">
        ${picking ? '<div class="arm-title">Qual músculo vais treinar?</div>' : ''}
        <div class="arm-grid">${active.children.map((k) => {
    const n = exercisesOf(k).length;
    return `<button class="arm-btn t-${k}${k === state.group ? ' active' : ''}" data-action="group" data-group="${k}"><span class="arm-name">${GROUPS[k].label}</span><span class="arm-sub">${n} ${n === 1 ? 'exercício' : 'exercícios'}</span></button>`;
  }).join('')}</div>
      </div>`
    : '';
  return `<div class="groups">${top}</div>${sub}`;
}

function addExerciseHtml() {
  if (!state.addingExercise) {
    return `<div class="card add-ex"><button class="add-ex-btn" data-action="add-ex-open">${icon('plus', 18)}Adicionar exercício</button></div>`;
  }
  const g = GROUPS[state.group];
  if (state.addingExercise === 'menu') {
    const sugg = suggestionsFor(state.group);
    return `<div class="card add-ex-menu" id="add-ex-menu">
      <h2>Adicionar a ${esc(g.label)}</h2>
      ${sugg.length ? `<div class="sugg-title">Sugestões (toca em + para juntar ao teu treino)</div>
        <div class="sugg-list">${sugg.map((ex) => `
          <div class="sugg-row">
            <div class="sugg-info"><span class="sugg-name">${esc(ex.name)}</span><span class="sugg-sub">${EFFORT_LABELS[ex.effort]} · ${esc(ex.reps)}</span></div>
            <button class="sugg-add" data-action="add-suggest" data-name="${esc(ex.name)}">${icon('plus', 14)}Adicionar</button>
          </div>`).join('')}</div>` : '<p class="sugg-none">Já tens aqui todos os exercícios sugeridos.</p>'}
      <div class="log-btns">
        <button class="save-btn" data-action="add-ex-custom">${icon('pencil', 15)} Criar um exercício meu</button>
        <button type="button" class="log-cancel" data-action="add-ex-cancel">Fechar</button>
      </div>
      <div class="saved-flash" id="cx-flash"></div>
    </div>`;
  }
  return `<form class="card add-ex-form" id="add-ex-form" autocomplete="off">
    <h2>Novo exercício em ${esc(g.label)}</h2>
    <div class="field"><label for="cx-name">Nome</label><input type="text" id="cx-name" maxlength="40" placeholder="ex: Leg Press foco quadríceps" required></div>
    <div class="field"><label for="cx-kind">Como queres registar?</label>
      <select id="cx-kind">
        <option value="strength">Força: séries, repetições e peso</option>
        <option value="time">Tempo: minutos (e distância)</option>
        <option value="hold">Isométrico: segundos</option>
      </select></div>
    <div class="field"><label for="cx-effort">Esforço (define o descanso sugerido)</label>
      <select id="cx-effort">
        <option value="alto">Alto: pesado e multiarticular</option>
        <option value="medio-alto" selected>Médio-alto</option>
        <option value="medio">Médio: mais localizado</option>
        <option value="baixo">Baixo: músculos pequenos</option>
      </select></div>
    <div class="field" id="cx-dist-row" hidden><label for="cx-dist">Distância</label>
      <select id="cx-dist"><option value="">Sem distância</option><option value="km">Quilómetros</option><option value="m">Metros</option></select></div>
    <div class="log-btns">
      <button type="submit" class="save-btn" data-action="add-ex-save">Guardar exercício</button>
      <button type="button" class="log-cancel" data-action="add-ex-cancel">Cancelar</button>
    </div>
    <div class="saved-flash" id="cx-flash"></div>
  </form>`;
}

function renderTreino() {
  if (isGaby()) { renderTreinoGaby(); return; }
  ensureGroupVisible();
  if (state.group === 'bracos') { pageEl.innerHTML = tabsHtml(); return; } // só a escolha do músculo
  const group = GROUPS[state.group];
  const plan = WARMUP_STRETCH[state.group];
  const exercises = exercisesOf(state.group);

  const exercisesHtml = exercises.map((ex) => {
    const kind = ex.kind || group.kind;
    const open = state.openExercise === ex.name;
    const all = state.data.logs.filter((l) => l.exercise === ex.name);
    const history = all.slice(0, 8);
    const editing = state.editingLog !== null ? history.find((l) => l.id === state.editingLog) : null;
    const rest = kind !== 'time' ? REST[ex.effort] : null;
    const best = kind === 'strength' ? bestSet(all) : kind === 'hold' ? bestHold(all) : null;
    const bestHtml = best
      ? `<div class="best-line">${icon('star', 15)}<span>Melhor carga: <b>${kind === 'hold' ? `${best.seconds} s` : `${ptNum(best.weight, 2)} kg × ${best.reps}`}</b> <em>(${fmtDate(best.date)})</em></span></div>`
      : '';
    const restHtml = rest ? `
        <div class="rest-box">
          <div class="rest-head">${icon('timer', 16)}<span>Descanso recomendado: <b>${rest.range}</b></span></div>
          <button class="rest-start" data-action="rest-start" data-sec="${rest.sec}" data-ex="${esc(ex.name)}">${icon('play', 15)}Iniciar ${fmtClock(rest.sec)}</button>
        </div>` : '';
    const removeHtml = '';
    const hideKey = ex.custom ? `cex:${ex.id}` : `hide:${ex.name}`;
    const confirmHtml = state.confirm === hideKey
      ? `<div class="log-entry confirm ex-confirm"><span>Retirar este exercício do treino? (os registos ficam guardados)</span><span class="le-actions"><button class="mini danger" data-action="del-yes" data-kind="${ex.custom ? 'cex' : 'hide'}" data-id="${esc(ex.custom ? ex.id : ex.name)}">Sim</button><button class="mini" data-action="del-no">Não</button></span></div>`
      : '';
    return `
    <div class="exercise${open ? ' open' : ''}">
      <button class="ex-x" data-action="hide-ex" data-key="${esc(hideKey)}" aria-label="Retirar ${esc(ex.name)} do treino">${icon('x', 15)}</button>
      <button class="ex-head" data-action="toggle-ex" data-ex="${esc(ex.name)}" aria-expanded="${open}">
        <span class="ex-title">
          <span class="ex-name">${esc(ex.name)}</span>
          <span class="ex-sub"><span class="effort ${ex.effort}">${EFFORT_LABELS[ex.effort]}</span><span class="ex-reps">${esc(ex.reps)}</span>${ex.custom ? '<span class="own-chip">Meu</span>' : ''}</span>
        </span>
        <span class="chev">${icon('chevron-down', 18)}</span>
      </button>
      ${confirmHtml}
      <div class="ex-body"><div class="ex-clip"><div class="ex-content">
        <div class="tech-text">${esc(ex.tech)}</div>
        ${ex.mistakes.length ? `<div class="mistakes">
          <div class="m-title">${icon('alert', 15)}Erros comuns</div>
          <ul>${ex.mistakes.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
        </div>` : ''}
        ${bestHtml}
        ${restHtml}
        <div class="log-box${editing ? ' is-editing' : ''}" data-kind="${kind}">
          <div class="log-title">${icon('pencil', 15)}${editing ? 'A corrigir um registo' : 'Registar sessão'}</div>
          ${logFormHtml(ex, kind, editing, history)}
          <div class="log-btns">
            <button class="log-save" data-action="save-log" data-ex="${esc(ex.name)}">${editing ? 'Atualizar' : 'Guardar'}</button>
            ${editing ? '<button class="log-cancel" data-action="cancel-edit">Cancelar</button>' : ''}
          </div>
          <div class="saved-flash" data-flash></div>
          ${history.length ? `<div class="log-history">${history.map(logRowHtml).join('')}</div>` : ''}
        </div>
        ${removeHtml}
      </div></div></div>
    </div>`;
  }).join('');

  let comboHtml = '';
  if (group.combo) {
    comboHtml = `
    <div class="card mint">
      <div class="card-title-row">${icon('target', 16)}Para fechar este treino</div>
      <div class="combo-text"><b>${esc(personalChoice('cardio') ? `${cardioLabel(personalChoice('cardio')[0])} — 15–20 min` : (group.combo.cardio[state.user.cardio] || group.combo.cardio.bicicleta))}</b> + <b>${esc(group.combo.abs)}</b><br>${esc(group.combo.why)}</div>
    </div>`;
  }

  pageEl.innerHTML = `${tabsHtml()}${objectiveTipHtml()}${planCard(plan.warm, 'warm')}${exercisesHtml}${addExerciseHtml()}${comboHtml}${planCard(plan.stretch, 'stretch')}`;
}

// como o objetivo escolhido muda a forma de treinar
function objectiveTipHtml() {
  const k = focusOf();
  const o = OBJECTIVES[k] || OBJECTIVES.saude;
  const op = OBJECTIVE_PLAN[k] || OBJECTIVE_PLAN.saude;
  return `<details class="card obj-plan">
    <summary>${icon(o[4], 16)}<span>O teu foco: ${esc(o[0])}</span></summary>
    <ul>
      <li><b>Repetições:</b> ${esc(op.reps)}, ${esc(op.sets)}</li>
      <li><b>Descanso:</b> ${esc(op.rest)}</li>
      <li><b>Cardio:</b> ${esc(op.cardio)}</li>
    </ul>
    <p class="plan-rule">${esc(op.tip)}</p>
    <button class="link-btn" data-action="edit-objective">Alterar objetivo</button>
  </details>`;
}

function toggleExercise(head) {
  const card = head.closest('.exercise');
  const wasOpen = card.classList.contains('open');
  pageEl.querySelectorAll('.exercise.open').forEach((c) => {
    c.classList.remove('open');
    c.querySelector('.ex-head').setAttribute('aria-expanded', 'false');
  });
  if (wasOpen) { state.openExercise = null; return; }
  card.classList.add('open');
  head.setAttribute('aria-expanded', 'true');
  state.openExercise = head.dataset.ex;
  setTimeout(() => card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 120);
}

// ---------- Treino da Gabriela (plano de 12 semanas, em casa) ----------
const fmtLong = (d) => `${d.getDate()} de ${MONTH_NAMES[d.getMonth()].toLowerCase()}`;
const planStart = () => { const [y, m, d] = PLAN_START.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
// a semana 1 também conta os registos feitos antes do início oficial
const weekRange = (w) => { const s = addDays(planStart(), (w - 1) * 7); return [w === 1 ? '0000-01-01' : isoDate(s), isoDate(addDays(s, 6))]; };

// semana atual do plano (antes do início = 1; depois do fim = última)
function currentWeek() {
  const n = new Date();
  const diff = Math.floor((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - planStart()) / 86400000);
  return Math.min(PLAN_WEEKS, Math.max(1, Math.floor(diff / 7) + 1));
}

// a sessão da semana está feita se houver algum registo dos seus exercícios nessa semana
function sessionDone(week, key) {
  const [a, b] = weekRange(week);
  const names = new Set([SESSIONS[key].main, ...SESSIONS[key].exercises, ...SESSIONS[key].optional].map((e) => e.name));
  return state.data.logs.some((l) => l.date >= a && l.date <= b && names.has(l.exercise));
}

function pickDefaultSession(week) {
  return Object.keys(SESSIONS).find((k) => !sessionDone(week, k)) || 'dia1';
}

function weekBarHtml() {
  const cur = currentWeek();
  const chips = Array.from({ length: PLAN_WEEKS }, (_, i) => {
    const w = i + 1;
    const done = Object.keys(SESSIONS).filter((k) => sessionDone(w, k)).length;
    return `<button class="week-chip${w === state.week ? ' active' : ''}${w === cur ? ' now' : ''}${done === 3 ? ' full' : ''}" data-action="week" data-week="${w}" aria-label="Semana ${w}${done ? `, ${done} de 3 sessões feitas` : ''}" aria-pressed="${w === state.week}"><b>${w}</b><i>${'<u></u>'.repeat(done)}</i></button>`;
  }).join('');
  const ph = PHASES[phaseOf(state.week)];
  const [a, b] = weekRange(state.week);
  const [ay, am, ad] = (state.week === 1 ? PLAN_START : a).split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  const before = isoDate(new Date()) < PLAN_START;
  return `<div class="card week-card">
    <div class="week-scroll" id="week-scroll">${chips}</div>
    <div class="phase-line"><span class="phase-name">${esc(ph.name)}</span><span class="phase-weeks">${esc(ph.weeks)}</span></div>
    <div class="week-dates">Semana ${state.week}: ${fmtLong(new Date(ay, am - 1, ad))} a ${fmtLong(new Date(by, bm - 1, bd))}</div>
    <p class="diet-note">${esc(ph.text)}</p>
    ${before ? `<p class="footnote">O plano começa a ${fmtLong(planStart())}. Podes espreitar a primeira semana já!</p>` : ''}
  </div>`;
}

function sessionTabsHtml() {
  return `<div class="groups session-tabs">${Object.entries(SESSIONS).map(([k, s]) => {
    const done = sessionDone(state.week, k);
    return `<button class="group-btn${k === state.session ? ' active' : ''}${done ? ' done' : ''}" data-action="session" data-session="${k}"><span class="st-day">${esc(s.label)}</span><span class="st-title">${esc(s.title)}</span>${done ? `<span class="st-done">${icon('check', 12)}</span>` : ''}</button>`;
  }).join('')}</div>`;
}

function mainVideoHtml(key) {
  const entry = state.main?.[String(state.week)]?.[key];
  const s = SESSIONS[key];
  if (entry && entry.titulo) {
    const link = /^https:\/\//i.test(entry.link || '')
      ? `<a class="video-link" href="${esc(entry.link)}" target="_blank" rel="noopener noreferrer">${icon('play', 15)}Abrir vídeo</a>` : '';
    return `<div class="video-box"><b>${esc(entry.titulo)}</b>${entry.minutos ? `<span>${esc(entry.minutos)} min</span>` : ''}${link}</div>`;
  }
  return `<div class="video-box empty">${esc(s.mainHint)} Ainda não há vídeo escolhido para esta sessão.</div>`;
}

function renderTreinoGaby() {
  const sess = SESSIONS[state.session];
  const phase = phaseOf(state.week);

  const exCard = (ex, extraClass = '') => {
    const kind = ex.kind;
    const open = state.openExercise === ex.name;
    const all = state.data.logs.filter((l) => l.exercise === ex.name);
    const history = all.slice(0, 8);
    const editing = state.editingLog !== null ? history.find((l) => l.id === state.editingLog) : null;
    const restInfo = kind !== 'time' ? GABY_REST[ex.effort] : null;
    const best = kind === 'strength' || kind === 'reps' ? bestSet(all) : kind === 'hold' ? bestHold(all) : null;
    const bestHtml = best
      ? `<div class="best-line">${icon('star', 15)}<span>Melhor registo: <b>${kind === 'hold' ? `${best.seconds} s` : `${ptNum(best.weight, 2)} kg × ${best.reps}`}</b> <em>(${fmtDate(best.date)})</em></span></div>`
      : '';
    const restHtml = restInfo ? `
        <div class="rest-box">
          <div class="rest-head">${icon('timer', 16)}<span>Descanso recomendado: <b>${restInfo.range}</b></span></div>
          <button class="rest-start" data-action="rest-start" data-sec="${restInfo.sec}" data-ex="${esc(ex.name)}">${icon('play', 15)}Iniciar ${fmtClock(restInfo.sec)}</button>
        </div>` : '';
    const lead = ex.main ? mainVideoHtml(ex.main) : `<div class="tech-text">${esc(ex.tech)}</div>`;
    const mistakes = ex.mistakes.length ? `<div class="mistakes">
          <div class="m-title">${icon('alert', 15)}Erros comuns</div>
          <ul>${ex.mistakes.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
        </div>` : '';
    const prog = ex.main ? '' : `<div class="prog-text">${icon('trend', 15)}<span>${esc(ex.prog)}</span></div>`;
    return `
    <div class="exercise${open ? ' open' : ''}${extraClass}">
      <button class="ex-head" data-action="toggle-ex" data-ex="${esc(ex.name)}" aria-expanded="${open}">
        <span class="ex-title">
          <span class="ex-name">${esc(ex.name)}</span>
          <span class="ex-sub"><span class="ex-reps">${esc(rxText(ex, phase))}</span>${ex.main ? '' : `<span class="effort ${ex.effort}">${EFFORT_LABELS[ex.effort]}</span>`}</span>
        </span>
        <span class="chev">${icon('chevron-down', 18)}</span>
      </button>
      <div class="ex-body"><div class="ex-clip"><div class="ex-content">
        ${lead}
        ${prog}
        ${mistakes}
        ${bestHtml}
        ${restHtml}
        <div class="log-box${editing ? ' is-editing' : ''}" data-kind="${kind}">
          <div class="log-title">${icon('pencil', 15)}${editing ? 'A corrigir um registo' : 'Registar sessão'}</div>
          ${logFormHtml(ex, kind, editing, history, phase)}
          <div class="log-btns">
            <button class="log-save" data-action="save-log" data-ex="${esc(ex.name)}">${editing ? 'Atualizar' : 'Guardar'}</button>
            ${editing ? '<button class="log-cancel" data-action="cancel-edit">Cancelar</button>' : ''}
          </div>
          <div class="saved-flash" data-flash></div>
          ${history.length ? `<div class="log-history">${history.map(logRowHtml).join('')}</div>` : ''}
        </div>
      </div></div></div>
    </div>`;
  };

  const optionalHtml = `<details class="card optional-card"${sess.optional.some((e) => e.name === state.openExercise) ? ' open' : ''}>
    <summary>${icon('plus', 16)}<span>Exercícios extra (opcionais)</span><em>${sess.optional.length}</em></summary>
    <p class="diet-note">Para os dias em que te apetecer fazer mais um bocadinho. Não são obrigatórios.</p>
    ${sess.optional.map((e) => exCard(e)).join('')}
  </details>`;

  pageEl.innerHTML = `${weekBarHtml()}${sessionTabsHtml()}
    <div class="session-head"><h2>${esc(sess.label)} · ${esc(sess.title)}</h2></div>
    ${sessionNote()}
    ${exCard(sess.main, ' main-ex')}
    ${planCard(sess.warm, 'warm')}
    <div class="sec-title">Exercícios da sessão</div>
    ${sess.exercises.map((e) => exCard(e)).join('')}
    ${optionalHtml}
    <div class="sec-title">Cardio (opcional)</div>
    ${exCard(CARDIO)}
    ${planCard(sess.stretch, 'stretch')}
    <details class="card plan safety"><summary>${icon('alert', 16)}<span>Antes de começar</span></summary><ul>${SAFETY.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></details>`;
}

function sessionNote() {
  return sessionDone(state.week, state.session)
    ? `<div class="done-note">${icon('check', 16)}<span>Esta sessão já está feita nesta semana. Bom trabalho!</span></div>` : '';
}

function readLogForm(box, kind, exName) {
  const raw = (k) => { const el = box.querySelector(`[data-log="${k}"]`); return el ? el.value.trim() : ''; };
  const entry = { exercise: exName, date: raw('date'), sets: null, reps: null, weight: null, minutes: null, distance: null, note: raw('note') || null, sets_json: null };
  if (!entry.date) return { error: 'Escolhe o dia.' };
  if (entry.date > today()) return { error: errorMessage('future_date') };

  if (kind === 'time') {
    const minutes = raw('minutes') === '' ? NaN : Number(raw('minutes'));
    if (!(minutes > 0)) return { error: 'Diz quantos minutos treinaste.' };
    entry.minutes = minutes;
    const dist = raw('distance') === '' ? null : Number(raw('distance'));
    entry.distance = dist !== null && !Number.isNaN(dist) && dist >= 0 ? dist : null;
    return { entry };
  }

  const rows = [];
  let n = 0;
  for (const row of box.querySelectorAll('.set-row')) {
    n++;
    const r = row.querySelector('[data-set="reps"]').value.trim();
    const wEl = row.querySelector('[data-set="weight"]');
    const w = wEl ? wEl.value.trim() : '';
    if (r === '' && w === '') continue; // linha vazia: ignora
    if (r === '' || (kind === 'strength' && w === '')) return { error: kind === 'hold' ? `Preenche os segundos da série ${n}.` : `Preenche as repetições e o peso da série ${n} (0 se for só o peso do corpo).` };
    const reps = Number(r), weight = kind === 'strength' ? Number(w) : kind === 'reps' && w !== '' ? Number(w) : null;
    if (!(reps > 0) || (weight !== null && !(weight >= 0))) return { error: `Valores inválidos na série ${n}.` };
    rows.push(weight !== null ? { reps, weight } : { reps });
  }
  if (!rows.length) return { error: 'Preenche pelo menos uma série.' };
  const top = rows.reduce((b, r) => ((r.weight ?? 0) > (b.weight ?? 0) || ((r.weight ?? 0) === (b.weight ?? 0) && r.reps > b.reps) ? r : b), rows[0]);
  entry.sets_json = rows;
  entry.sets = rows.length;
  entry.reps = top.reps;
  entry.weight = top.weight ?? null;
  return { entry };
}

async function saveLog(btn) {
  const box = btn.closest('.log-box');
  const { entry, error } = readLogForm(box, box.dataset.kind, btn.dataset.ex);
  if (error) { box.querySelector('[data-flash]').textContent = error; return; }
  const wasEditing = state.editingLog;
  btn.disabled = true;
  const [cx, cy] = centerOf(btn);
  try {
    if (wasEditing !== null) await api.updateLog(uid(), state.pin, wasEditing, entry);
    else await api.addLog(uid(), state.pin, entry);
    state.editingLog = null;
    await refreshData();
    render();
    flashOk(pageEl.querySelector('.exercise.open [data-flash]'), wasEditing !== null ? 'Registo atualizado!' : 'Guardado! Já está no teu Progresso.');
    burst(cx, cy);
    popSuccess();
    haptic([12, 40, 12]);
  } catch (e) {
    btn.disabled = false;
    toast(errorMessage(e.code));
  }
}

function addSetRow(btn) {
  const box = btn.closest('.log-box');
  const rows = box.querySelector('[data-sets]');
  const n = rows.querySelectorAll('.set-row').length;
  rows.insertAdjacentHTML('beforeend', setRowHtml(n, box.dataset.kind, null, null));
  rows.lastElementChild.querySelector('input').focus();
}

async function saveCustomExercise(form) {
  const name = $('cx-name').value.trim();
  const kind = $('cx-kind').value;
  const flash = $('cx-flash');
  if (name.length < 2) { flash.textContent = 'Escreve o nome do exercício.'; return; }
  const taken = [...GROUPS[state.group].exercises.map((e) => e.name), ...state.data.custom.filter((c) => c.group_key === state.group).map((c) => c.name)];
  if (taken.some((n) => n.toLowerCase() === name.toLowerCase())) { flash.textContent = errorMessage('duplicate'); return; }
  try {
    await api.addCustomExercise(uid(), state.pin, {
      group_key: state.group, name, kind, effort: $('cx-effort').value, distance_unit: kind === 'time' ? $('cx-dist').value : ''
    });
    state.addingExercise = false;
    state.openExercise = name;
    await refreshData();
    render();
    popSuccess();
    burst(innerWidth / 2, innerHeight / 2, 30);
    scrollToAndFocus('.exercise.open');
  } catch (e) {
    flash.textContent = errorMessage(e.code);
  }
}

async function addSuggestion(btn) {
  const ex = GROUPS[state.group].exercises.find((e) => e.name === btn.dataset.name);
  if (!ex) return;
  btn.disabled = true;
  try {
    if (hiddenEx().includes(ex.name)) { // só estava escondido: volta a aparecer
      const data = { ...profileOf(), hidden_ex: hiddenEx().filter((n) => n !== ex.name) };
      await api.setProfile(uid(), state.pin, data);
      state.data.profile = data;
      state.addingExercise = false; state.openExercise = ex.name;
      render(); popSuccess(); scrollToAndFocus('.exercise.open');
      return;
    }
    await api.addCustomExercise(uid(), state.pin, {
      group_key: state.group, name: ex.name, kind: ex.kind || GROUPS[state.group].kind, effort: ex.effort, distance_unit: ex.distanceUnit || ''
    });
    state.addingExercise = false;
    state.openExercise = ex.name;
    await refreshData();
    render();
    popSuccess();
    burst(innerWidth / 2, innerHeight / 2, 24);
    scrollToAndFocus('.exercise.open');
  } catch (e) {
    btn.disabled = false;
    toast(errorMessage(e.code));
  }
}

async function confirmDelete(kind, id) {
  try {
    if (kind === 'log') await api.deleteLog(uid(), state.pin, Number(id));
    else if (kind === 'meas') await api.deleteMeasurement(uid(), state.pin, id);
    else if (kind === 'sleep') await api.deleteSleep(uid(), state.pin, id);
    else if (kind === 'cex') await api.deleteCustomExercise(uid(), state.pin, Number(id));
    else if (kind === 'hide') {
      const data = { ...profileOf(), hidden_ex: [...new Set([...hiddenEx(), id])].slice(-80) };
      await api.setProfile(uid(), state.pin, data);
      state.data.profile = data;
    }
    state.confirm = null;
    if (kind === 'log' && state.editingLog === Number(id)) state.editingLog = null;
    if (kind === 'meas' && state.editingMeas === id) state.editingMeas = null;
    if (kind === 'cex' || kind === 'hide') state.openExercise = null;
    await refreshData();
    render();
    pop(0.7);
  } catch (e) {
    state.confirm = null;
    render();
    toast(errorMessage(e.code));
  }
}

// ---------- Descanso (temporizador) ----------
let timerHide = 0;
function paintTimer(s) {
  const box = $('rest-timer');
  clearTimeout(timerHide);
  if (!s.running && !s.done) { box.hidden = true; box.classList.remove('done'); return; }
  box.hidden = false;
  box.classList.toggle('done', !!s.done);
  const remaining = s.done ? 0 : s.remaining;
  $('rt-time').textContent = fmtClock(remaining);
  $('rt-fg').style.strokeDashoffset = 100 - (s.done ? 100 : (remaining / s.total) * 100);
  $('rt-title').textContent = s.done ? 'Bora! Próxima série' : s.paused ? 'Em pausa' : 'A descansar';
  $('rt-label').textContent = s.done ? 'Descanso terminado' : s.label;
  $('rt-pause').innerHTML = icon(s.paused ? 'play' : 'pause', 18);
  $('rt-pause').hidden = !!s.done;
  $('rt-add').hidden = !!s.done;
  if (s.done) timerHide = setTimeout(() => { box.hidden = true; box.classList.remove('done'); }, 8000);
  if (s.running) restBgUpdate(s); else if (!s.done) restBgStop();
}
let lastTimer = null;
const rest = createTimer((s) => { lastTimer = s; paintTimer(s); }, (s) => {
  const ringing = restBgDone(s.label); // o próprio áudio do descanso toca o alarme
  if (document.visibilityState === 'visible' && !ringing) popDone();
  haptic([220, 110, 220, 110, 320]);
  burst(innerWidth / 2, innerHeight - 150, 30);
});

restBgInit({
  onPlay: () => rest.resume(), onPause: () => rest.pause(), onStop: () => rest.stop(), onAdd: () => rest.add(15),
  elapsed: () => (lastTimer && lastTimer.running ? lastTimer.total - lastTimer.remaining : 0)
});

// ---------- Medição corporal ----------
function lastMeasurement() { return state.data.measurements[state.data.measurements.length - 1]; }
function lastWeight() {
  for (let i = state.data.measurements.length - 1; i >= 0; i--) {
    const w = state.data.measurements[i].weight;
    if (w !== null && w !== undefined && Number(w) > 0) return Number(w);
  }
  return null;
}

const bmiOf = (kg) => Math.round((kg / ((HEIGHT_CM / 100) ** 2)) * 10) / 10;

function renderChart(entries, key) {
  const pts = entries.filter((e) => e[key] !== null && e[key] !== undefined).map((e) => ({ date: e.date, v: Number(e[key]) }));
  if (pts.length < 2) return '<div class="chart-empty">Adiciona mais medições para veres a evolução desta métrica.</div>';
  const [, , unit] = metricDef(key);
  const w = 500, h = 180, padX = 34, padTop = 26, padBottom = 32;
  const vals = pts.map((p) => p.v);
  const min = Math.min(...vals), max = Math.max(...vals);
  const range = max - min || 1;
  const stepX = (w - padX * 2) / (pts.length - 1);
  const xy = pts.map((p, i) => [padX + i * stepX, h - padBottom - ((p.v - min) / range) * (h - padTop - padBottom)]);
  const path = xy.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const area = `${path} L${xy[xy.length - 1][0].toFixed(1)},${h - padBottom} L${xy[0][0].toFixed(1)},${h - padBottom} Z`;
  const dots = xy.map((p, i) => `<circle class="chart-dot" style="--i:${i}" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="5" fill="#B5798E" stroke="#FFFDFB" stroke-width="2.5"><title>${fmtDate(pts[i].date)}: ${pts[i].v}${unit}</title></circle>`).join('');
  const label = (x, y, text, anchor) => `<text class="chart-axis" x="${x}" y="${y}" text-anchor="${anchor}">${esc(text)}</text>`;
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;overflow:visible" role="img" aria-label="Evolução de ${esc(metricDef(key)[1])}">
    <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F5C6D8" stop-opacity=".85"/><stop offset="1" stop-color="#F5C6D8" stop-opacity="0"/></linearGradient></defs>
    <path class="chart-area" d="${area}" fill="url(#cg)"/>
    <path class="chart-line" pathLength="1" d="${path}" fill="none" stroke="#B5798E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    ${dots}
    ${label(padX, 14, `mín ${min}${unit} · máx ${max}${unit}`, 'start')}
    ${label(padX, h - 6, fmtDate(pts[0].date), 'start')}
    ${label(w - padX, h - 6, fmtDate(pts[pts.length - 1].date), 'end')}
  </svg>`;
}

function buildOpinion(entries) {
  const last = entries[entries.length - 1];
  const first = entries[0];
  const focus = focusOf();
  const bits = [];
  if (last.bmi != null) bits.push(`BMI de ${num(last.bmi)}`);
  if (last.body_fat != null) bits.push(`${num(last.body_fat)}% de gordura corporal`);
  const intro = bits.length ? `Com ${bits.join(' e ')}` : 'Com estes números';
  const lines = [];
  if (focus === 'hipertrofia') lines.push(`${intro}, o teu corpo está oficialmente em modo "obra em curso", e nós adoramos obras (de capacete, claro). A missão é ganhar músculo com calma: sobrecarga progressiva e proteína em todas as refeições, porque o músculo não se constrói só com boas intenções.`);
  else if (focus === 'definicao') lines.push(`${intro}, estamos em missão "derreter gordura sem derreter a paciência". Défice ligeiro, proteína alta e pesos com personalidade, que o músculo é o melhor amigo da definição e nunca te deixa ficar mal.`);
  else if (focus === 'emagrecimento') lines.push(`${intro}, estamos em missão "derreter gordura sem derreter a paciência". Défice ligeiro, treino regular e muita água, que o corpo agradece cada treino.`);
  else lines.push(`${intro}, estás em modo "manutenção premium". Treino a sério, comida a sério e sono a sério, e o resto vem por arrasto (com muito menos drama).`);
  if (last.visceral != null) {
    const v = Number(last.visceral);
    if (v <= 9) lines.push(`Gordura visceral em ${v}: dentro do normal! Os teus órgãos mandam beijinhos e pedem que não mudes nada.`);
    else if (v < 15) lines.push(`Gordura visceral em ${v}: um bocadinho acima do ideal. Os teus órgãos pedem, com toda a simpatia, mais cardio e menos stress. Sem cortes drásticos, nem de comida nem de paciência.`);
    else lines.push(`Gordura visceral em ${v}: bastante elevada. Vale mesmo a pena falar com um profissional de saúde. Os teus órgãos agradecem a atenção e prometem portar-se bem.`);
  }
  const paragraphs = lines.map((l) => `<p>${esc(l)}</p>`);
  if (entries.length > 1) {
    const diff = (k, u) => {
      if (first[k] == null || last[k] == null) return null;
      const d = Math.round((last[k] - first[k]) * 100) / 100;
      return `${metricDef(k)[1].toLowerCase()} ${d > 0 ? '+' : ''}${d}${u}`;
    };
    const parts = [diff('weight', 'kg'), diff('body_fat', '%'), diff('muscle', 'kg')].filter(Boolean);
    const dMuscle = first.muscle != null && last.muscle != null ? last.muscle - first.muscle : 0;
    const dFat = first.body_fat != null && last.body_fat != null ? last.body_fat - first.body_fat : 0;
    const quip = dMuscle > 0 && dFat < 0 ? ' O músculo sobe e a gordura faz as malas: isto é cinema.'
      : dMuscle > 0 ? ' O músculo anda em alta, e nós a aplaudir.'
        : dFat < 0 ? ' A gordura anda a fazer as malas.'
          : ' Os números mexem-se devagar, e o que conta é a tendência.';
    if (parts.length) paragraphs.push(`<p class="opinion-trend">${icon('trend', 16)}<span>Desde ${fmtDate(first.date)}: ${esc(parts.join(' · '))}.${esc(quip)}</span></p>`);
  }
  return paragraphs.join('');
}

function histRowHtml(e, unit) {
  const key = `meas:${e.date}`;
  if (state.confirm === key) {
    return `<div class="hist-row confirm"><span>Apagar a medição de ${fmtDate(e.date)}?</span>
      <span class="le-actions"><button class="mini danger" data-action="del-yes" data-kind="meas" data-id="${e.date}">Sim</button><button class="mini" data-action="del-no">Não</button></span></div>`;
  }
  return `<div class="hist-row${state.editingMeas === e.date ? ' editing' : ''}"><span>${fmtDate(e.date)}</span><b>${num(e[state.metric])}${unit}</b>
    <span class="le-actions">
      <button class="mini-ico" data-action="edit-meas" data-date="${e.date}" aria-label="Corrigir medição">${icon('pencil', 14)}</button>
      <button class="mini-ico" data-action="del-meas" data-date="${e.date}" aria-label="Apagar medição">${icon('trash', 14)}</button>
    </span></div>`;
}

function medicaoHtml() {
  const entries = state.data.measurements;
  const last = lastMeasurement();
  const [, , activeUnit] = metricDef(state.metric);
  const editing = state.editingMeas ? entries.find((m) => m.date === state.editingMeas) : null;
  const val = (key) => (editing && editing[key] !== null && editing[key] !== undefined ? ` value="${esc(editing[key])}"` : '');

  const formCard = `
    <div class="card${editing ? ' is-editing' : ''}" id="meas-form">
      <h2>${editing ? `A corrigir a medição de ${fmtDate(editing.date)}` : last ? 'Adicionar nova medição' : 'Adiciona a tua primeira medição'}</h2>
      <div class="form-row">
        <div class="field"><label for="m-date">Data</label><input type="date" id="m-date" max="${today()}" value="${editing ? editing.date : today()}"${editing ? ' disabled' : ''}></div>
      </div>
      ${editing ? '<p class="edit-hint">Para mudar a data, apaga esta medição e cria uma nova.</p>' : ''}
      <div class="form-row">
        ${METRICS.map(([key, label, unit]) => `<div class="field"><label for="m-${key}">${label} (${unit || 'nº'})</label><input type="number" inputmode="decimal" step="any" min="0" id="m-${key}" placeholder="${key === 'bmi' && isGaby() ? 'automático' : last ? num(last[key]) : ''}"${val(key)}></div>`).join('')}
      </div>
      <div class="log-btns">
        <button class="save-btn" data-action="save-measurement">${editing ? 'Atualizar medição' : 'Guardar medição'}</button>
        ${editing ? '<button class="log-cancel" data-action="cancel-meas">Cancelar</button>' : ''}
      </div>
      <div class="saved-flash" id="m-flash"></div>
    </div>`;

  if (!last) {
    return `<div class="card"><h2>Medição Corporal</h2><p class="diet-note">Ainda não tens medições guardadas. Preenche o que tiveres (podes deixar campos em branco) e começa a acompanhar a tua evolução.</p></div>${formCard}`;
  }

  return `
    <div class="card">
      <h2>Medição Corporal</h2>
      <div class="stats-sub">Última medição: ${fmtDate(last.date)}</div>
      <div class="stats-grid">${METRICS.map(([key, label, unit], si) => `<div class="stat" style="--k:${si}"><span>${label}</span><b>${num(last[key])}${last[key] != null ? unit : ''}</b></div>`).join('')}</div>
      <div class="chip-row">
        <span class="goal-chip">${icon('target', 15)}${esc((FOCUS[focusOf()] || FOCUS.saude).goal)}</span>
        <button class="meaning-toggle" data-action="toggle-meanings">${icon('info', 15)}${state.showMeanings ? 'Fechar significados' : 'O que significa cada medição?'}</button>
      </div>
      ${state.showMeanings ? `<div class="meaning-box">${MEANINGS.map(([k, v]) => `<div class="m-item"><b>${k}:</b> ${v}</div>`).join('')}</div>` : ''}
      <div class="opinion-box">
        <div class="o-title">${icon('message', 16)}A nossa opinião</div>
        ${buildOpinion(entries)}
      </div>
    </div>

    <div class="card">
      <h2>Evolução</h2>
      <div class="metric-select">${METRICS.map(([key, label]) => `<button class="metric-btn${state.metric === key ? ' active' : ''}" data-action="metric" data-metric="${key}">${label}</button>`).join('')}</div>
      <div class="chart-wrap">${renderChart(entries, state.metric)}</div>
      <div class="hist-list">${entries.slice().reverse().map((e) => histRowHtml(e, activeUnit)).join('')}</div>
    </div>

    ${formCard}`;
}

async function saveMeasurement(btn) {
  const date = $('m-date').value;
  if (!date) { $('m-flash').textContent = 'Escolhe uma data.'; return; }
  if (date > today()) { $('m-flash').textContent = errorMessage('future_date'); return; }
  const base = (state.editingMeas && state.data.measurements.find((m) => m.date === state.editingMeas)) || lastMeasurement() || {};
  const entry = { date };
  let filled = 0;
  for (const [key] of METRICS) {
    const raw = $(`m-${key}`).value;
    if (raw !== '' && Number(raw) < 0) { $('m-flash').textContent = 'Os valores não podem ser negativos.'; return; }
    if (raw !== '') filled++;
    entry[key] = raw !== '' ? Number(raw) : (base[key] ?? null); // campos vazios herdam o valor de referência
  }
  // Gabriela: BMI automático (altura conhecida) se não for preenchido à mão
  if (isGaby() && $('m-bmi').value === '' && $('m-weight').value !== '' && Number($('m-weight').value) > 0) entry.bmi = bmiOf(Number($('m-weight').value));
  if (!filled && !Object.keys(base).length) { $('m-flash').textContent = 'Preenche pelo menos uma medição.'; return; }
  const wasEditing = !!state.editingMeas;
  btn.disabled = true;
  const [cx, cy] = centerOf(btn);
  try {
    await api.addMeasurement(uid(), state.pin, entry);
    state.editingMeas = null;
    await refreshData();
    render();
    flashOk($('m-flash'), wasEditing ? 'Medição atualizada!' : 'Medição guardada!');
    burst(cx, cy, 44);
    popSuccess();
    haptic([12, 40, 12]);
  } catch (e) {
    btn.disabled = false;
    toast(errorMessage(e.code));
  }
}

// ---------- Alimentação ----------
function trainedToday() {
  const t = today();
  return state.data.gymDays.has(t) || state.data.logs.some((l) => l.date === t);
}

function renderAlimentacao() {
  const focus = FOCUS[focusOf()] ? focusOf() : 'saude';
  const n = NUTRITION[focus];
  const w = lastWeight();

  let waterHtml;
  if (w) {
    const ml = isGaby() ? Math.min(3000, Math.round((w * 30) / 100) * 100) : Math.round((w * WATER.mlPerKg) / 100) * 100;
    const withTraining = ml + WATER.trainingExtraMl;
    const L = (v) => ptNum(v / 1000, 1);
    const glasses = (v) => Math.ceil(v / WATER.glassMl);
    const todayMl = trainedToday() ? withTraining : ml;
    waterHtml = `
      <div class="water-main"><span class="water-num">${L(todayMl)}</span><span class="water-unit">litros hoje</span></div>
      <p class="diet-note">${trainedToday() ? 'Hoje é dia de treino, por isso soma um extra para compensar o suor.' : 'Este é o valor para um dia sem treino.'} São cerca de <b>${glasses(todayMl)} copos</b> de ${WATER.glassMl} ml.</p>
      <div class="water-rows">
        <div><span>Dia sem treino</span><b>${L(ml)} L</b></div>
        <div><span>Dia de treino</span><b>${L(withTraining)} L</b></div>
      </div>
      <p class="footnote">Calculado a partir do teu último peso (${ptNum(w, 1)} kg × ${isGaby() ? 30 : WATER.mlPerKg} ml). Inclui água, chás e infusões sem açúcar; a comida também ajuda. Bebe ao longo do dia, não tudo de uma vez.</p>`;
  } else {
    waterHtml = `<div class="water-main"><span class="water-num">${WATER.fallback}</span><span class="water-unit">por dia</span></div>
      <p class="diet-note">Regista o teu peso na secção Medição e eu calculo a quantidade certa para ti. Em dias de treino, soma cerca de 0,5 L.</p>`;
  }

  const proteinHtml = w ? (() => {
    const lo = Math.round(w * PROTEIN_G_PER_KG[0]), hi = Math.round(w * PROTEIN_G_PER_KG[1]);
    return `<div class="water-main"><span class="water-num">${lo}–${hi}</span><span class="water-unit">g de proteína por dia</span></div>
      <p class="diet-note">Reparte por 3 a 4 refeições (cerca de <b>${Math.round(lo / 4)}–${Math.round(hi / 3)} g</b> em cada).</p>`;
  })() : '<p class="diet-note">Regista o teu peso na secção Medição para veres a tua proteína diária de referência.</p>';

  const foodHtml = FOOD_GUIDE.map((c, i) => `
    <details class="food" style="--k:${i}">
      <summary>${esc(c.title)}</summary>
      <div class="food-chips">${c.items.map((it) => `<span class="food-chip">${esc(it)}</span>`).join('')}</div>
      <p class="food-portion"><b>Quantidade:</b> ${esc(c.portion[focus])}</p>
    </details>`).join('') + `
    <details class="food limit"><summary>${esc(FOOD_LIMIT.title)}</summary>
      <div class="food-chips">${FOOD_LIMIT.items.map((it) => `<span class="food-chip">${esc(it)}</span>`).join('')}</div></details>`;

  pageEl.innerHTML = `
    ${mealCheckinHtml()}
    ${waterCheckinHtml()}
    <div class="card hydration tilt">
      <h2>${icon('droplet', 18)} Hidratação</h2>
      ${waterHtml}
    </div>
    <div class="card">
      <h2>Proteína do dia</h2>
      ${proteinHtml}
    </div>
    <div class="card">
      <h2>O que podes comer</h2>
      <p class="diet-note">Escolhe sobretudo alimentos simples e pouco processados. Uma palma, um punhado e um polegar são medidas à tua medida, sem balança.</p>
      ${foodHtml}
    </div>
    <div class="card">
      <h2>Refeições sugeridas</h2>
      <p class="diet-note">${esc(n.note)}</p>
      ${Object.entries(n.meals).map(([title, items], i) => `
        <div class="meal-block" style="--n:${i}">
          <div class="meal-title">${esc(title)}</div>
          <ul>${items.map((it) => `<li>${esc(it)}</li>`).join('')}</ul>
        </div>`).join('')}
      <p class="footnote">Valores de referência gerais, não substituem o acompanhamento de um nutricionista.</p>
    </div>`;
}

function renderSono() {
  pageEl.innerHTML = sleepSectionHtml();
}

// ---------- Comi bem hoje? (check-in diário) ----------
const MEAL_LABELS = ['Nem por isso', 'Mais ou menos', 'Comi bem'];

function todayMeal() { return state.data.meals.find((m) => m.day === today()); }

function mealCheckinHtml() {
  const existing = todayMeal();
  return `<div class="card meal-checkin">
    <h2>${icon('leaf', 18)} Comi bem hoje?</h2>
    <div class="meal-q" role="radiogroup" aria-label="Comi bem hoje?">
      ${MEAL_LABELS.map((lab, i) => `<button type="button" class="meal-btn${existing && Number(existing.ate) === i ? ' on' : ''}" data-action="save-meal" data-ate="${i}" role="radio" aria-checked="${!!existing && Number(existing.ate) === i}">${esc(lab)}</button>`).join('')}
    </div>
    <p class="diet-note">${existing ? 'Já respondeste hoje — podes mudar quando quiseres.' : 'A Butty também se alimenta de ti dizeres a verdade.'}</p>
  </div>`;
}

async function saveMeal(btn) {
  const ate = Number(btn.dataset.ate);
  const [cx, cy] = centerOf(btn);
  btn.closest('.meal-q').querySelectorAll('.meal-btn').forEach((b) => b.disabled = true);
  try {
    await api.setMeal(uid(), state.pin, { day: today(), ate });
    await refreshData();
    render();
    burst(cx, cy, 20);
    popSuccess();
  } catch (e) {
    toast(errorMessage(e.code));
    render();
  }
}

// ---------- Bebeste o suficiente hoje? (check-in diário) ----------
function todayWater() { return state.data.waters.find((w) => w.day === today()); }

function waterCheckinHtml() {
  const existing = todayWater();
  return `<div class="card meal-checkin">
    <h2>${icon('droplet', 18)} Bebeste o suficiente hoje?</h2>
    <div class="meal-q" role="radiogroup" aria-label="Bebeste o suficiente hoje?">
      <button type="button" class="meal-btn${existing && existing.ok === false ? ' on' : ''}" data-action="save-water" data-ok="0" role="radio" aria-checked="${!!existing && existing.ok === false}">Ainda não</button>
      <button type="button" class="meal-btn${existing && existing.ok === true ? ' on' : ''}" data-action="save-water" data-ok="1" role="radio" aria-checked="${!!existing && existing.ok === true}">Sim, bebi bem</button>
    </div>
    <p class="diet-note">${existing ? 'Já respondeste hoje — podes mudar quando quiseres.' : 'Vê a quantidade sugerida mais abaixo, em "Hidratação".'}</p>
  </div>`;
}

// Escolha do dia ("Hoje descanso" / "Sim, bora!") guardada neste dispositivo,
// para não voltar a perguntar durante o dia (mesmo que a app feche e volte a abrir).
const DAY_CHOICE_KEY = () => `pt-day-choice-${uid()}`;
function dayChoice() {
  const t = today();
  if (state.restDay === t) return 'rest';
  try {
    const c = JSON.parse(localStorage.getItem(DAY_CHOICE_KEY()) || 'null');
    if (c && c.day === t) return c.choice;
  } catch { /* ignora */ }
  return state.data.restDays.includes(t) ? 'rest' : null;
}
function setDayChoice(choice) {
  const t = today();
  state.restDay = choice === 'rest' ? t : null;
  try { localStorage.setItem(DAY_CHOICE_KEY(), JSON.stringify({ day: t, choice })); } catch { /* ignora */ }
}

async function saveRestDay() {
  const t = today();
  setDayChoice('rest');
  toast('Descanso é treino também. Até amanhã!');
  render();
  if (state.data.restDays.includes(t)) return;
  try {
    await api.setRest(uid(), state.pin, { day: t });
    state.data.restDays = state.data.restDays.concat(t).sort();
    render();
  } catch { /* fica só local até à próxima sincronização */ }
}

async function saveWater(btn) {
  const ok = btn.dataset.ok === '1';
  const [cx, cy] = centerOf(btn);
  btn.closest('.meal-q').querySelectorAll('.meal-btn').forEach((b) => b.disabled = true);
  try {
    await api.setWater(uid(), state.pin, { day: today(), ok });
    await refreshData();
    render();
    burst(cx, cy, 20);
    popSuccess();
  } catch (e) {
    toast(errorMessage(e.code));
    render();
  }
}

// ---------- Sono ----------
const SLEEP_LABELS = ['Péssima', 'Fraca', 'Razoável', 'Boa', 'Ótima'];
const fmtHours = (h) => `${ptNum(h, 2)} h`;

function lastDays(n) {
  return Array.from({ length: n }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (n - 1 - i)); return isoDate(d); });
}

// horas dormidas a partir da hora de deitar e da hora de acordar (passa a meia-noite se for preciso)
function sleepHours(bed, wake) {
  if (!/^\d{2}:\d{2}$/.test(bed || '') || !/^\d{2}:\d{2}$/.test(wake || '')) return null;
  const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  let d = mins(wake) - mins(bed);
  if (d < 0) d += 1440;
  return Math.round((d / 60) * 100) / 100;
}
const fmtHM = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };

function sleepCalcText(bed, wake, existing) {
  const h = sleepHours(bed, wake);
  if (h === null) return existing && !existing.bed_time ? `Registo antigo: ${fmtHours(existing.hours)}. Preenche as horas para o atualizar.` : 'Diz-me a que horas foste dormir e a que horas acordaste, e eu faço a conta.';
  if (h <= 0 || h > 16) return 'Confirma as horas: o sono tem de ter entre 0,5 e 16 horas.';
  return `${icon('moon', 15)}<span>Dormiste <b>${fmtHM(h)}</b> (${fmtHours(h)})</span>`;
}

function sleepChart() {
  const map = new Map(state.data.sleep.map((s) => [s.day, s]));
  const days = lastDays(14);
  const w = 500, h = 180, padX = 18, padTop = 14, padBottom = 30, max = 12;
  const H = h - padTop - padBottom, slot = (w - padX * 2) / days.length;
  const y = (hrs) => h - padBottom - (hrs / max) * H;
  const bars = days.map((d, i) => {
    const s = map.get(d);
    const x = padX + i * slot + 3;
    const label = i % 2 === 1 || i === days.length - 1 ? `<text class="chart-axis" x="${x + (slot - 6) / 2}" y="${h - 8}" text-anchor="middle">${fmtShort(d)}</text>` : '';
    if (!s) return `<rect class="sbar empty" x="${x}" y="${h - padBottom - 3}" width="${slot - 6}" height="3" rx="1.5"/>${label}`;
    return `<rect class="sbar q${s.quality}" x="${x}" y="${y(Number(s.hours))}" width="${slot - 6}" height="${(Number(s.hours) / max) * H}" rx="5"><title>${fmtDate(d)}: ${fmtHours(s.hours)} · ${SLEEP_LABELS[s.quality - 1]}</title></rect>${label}`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto" role="img" aria-label="Horas de sono nos últimos 14 dias">
    <rect x="${padX}" y="${y(9)}" width="${w - padX * 2}" height="${y(7) - y(9)}" rx="6" fill="#C6E8DC" opacity=".55"/>
    <text class="chart-axis" x="${w - padX}" y="${y(9) - 4}" text-anchor="end">ideal: 7–9 h</text>
    ${bars}
  </svg>`;
}

function sleepSummary() {
  const set = new Set(lastDays(7));
  const week = state.data.sleep.filter((s) => set.has(s.day));
  if (!week.length) return { html: '<p class="diet-note">Regista o teu primeiro sono e começamos a conta.</p>' };
  const avgH = week.reduce((a, s) => a + Number(s.hours), 0) / week.length;
  const avgQ = week.reduce((a, s) => a + Number(s.quality), 0) / week.length;
  const msg = avgH >= 7
    ? 'Sono em modo premium: a Butty e o músculo agradecem.'
    : avgH >= 6
      ? 'Quase lá! Mais uns 30 minutos de cama e fazes upgrade para o sono premium.'
      : 'O teu corpo anda a pedir mais cama. Tenta deitar-te mais cedo e vê a diferença no treino.';
  return {
    html: `<div class="sleep-stats">
        <div><span>Média da semana</span><b>${fmtHours(avgH)}</b></div>
        <div><span>Qualidade média</span><b>${SLEEP_LABELS[Math.min(4, Math.max(0, Math.round(avgQ) - 1))]}</b></div>
        <div><span>Noites registadas</span><b>${week.length}/7</b></div>
      </div><p class="diet-note">${msg}</p>`
  };
}

function sleepRowHtml(s) {
  const key = `sleep:${s.day}`;
  if (state.confirm === key) {
    return `<div class="hist-row confirm"><span>Apagar o sono de ${fmtDate(s.day)}?</span>
      <span class="le-actions"><button class="mini danger" data-action="del-yes" data-kind="sleep" data-id="${s.day}">Sim</button><button class="mini" data-action="del-no">Não</button></span></div>`;
  }
  const moons = Array.from({ length: 5 }, (_, i) => `<span class="moon${i < s.quality ? ' on' : ''}">${icon('moon', 13)}</span>`).join('');
  return `<div class="hist-row"><span>${fmtDate(s.day)}${s.bed_time ? `<small class="sl-times">${esc(s.bed_time)} → ${esc(s.wake_time)}</small>` : ''}</span><b>${fmtHours(s.hours)}</b><span class="moons" title="${SLEEP_LABELS[s.quality - 1]}">${moons}</span>
    <span class="le-actions">
      <button class="mini-ico" data-action="edit-sleep" data-day="${s.day}" aria-label="Corrigir sono">${icon('pencil', 14)}</button>
      <button class="mini-ico" data-action="del-sleep" data-day="${s.day}" aria-label="Apagar sono">${icon('trash', 14)}</button>
    </span></div>`;
}

function sleepSectionHtml() {
  if (!state.sleepDate) state.sleepDate = today();
  const day = state.sleepDate;
  const existing = state.data.sleep.find((s) => s.day === day);
  const q = existing ? existing.quality : 0;
  const sum = sleepSummary();

  return `
    <div class="card" id="sleep-form">
      <h2>${icon('moon', 18)} ${existing ? 'Corrigir o sono' : 'Como dormiste?'}</h2>
      <div class="form-row">
        <div class="field"><label for="sl-date">Noite que terminou no dia</label><input type="date" id="sl-date" max="${today()}" value="${day}"></div>
      </div>
      <div class="form-row">
        <div class="field"><label for="sl-bed">Fui dormir às</label><input type="time" id="sl-bed" value="${existing?.bed_time ? esc(existing.bed_time) : ''}"></div>
        <div class="field"><label for="sl-wake">Acordei às</label><input type="time" id="sl-wake" value="${existing?.wake_time ? esc(existing.wake_time) : ''}"></div>
      </div>
      <div class="sleep-calc" id="sl-calc">${sleepCalcText(existing?.bed_time, existing?.wake_time, existing)}</div>
      <div class="sleep-q" id="sl-q" data-q="${q}" role="radiogroup" aria-label="Qualidade do sono">
        ${SLEEP_LABELS.map((lab, i) => `<button type="button" class="moon-btn${i < q ? ' on' : ''}" data-action="sleep-q" data-q="${i + 1}" role="radio" aria-checked="${i + 1 === q}" aria-label="${lab}">${icon('moon', 26)}<span>${lab}</span></button>`).join('')}
      </div>
      <button class="save-btn" data-action="save-sleep">${existing ? 'Atualizar sono' : 'Guardar sono'}</button>
      <div class="saved-flash" id="sl-flash"></div>
    </div>

    <div class="card">
      <h2>O sono esta semana</h2>
      ${sum.html}
      <div class="chart-wrap">${sleepChart()}</div>
      <p class="footnote">Para adultos, o recomendado são 7 a 9 horas por noite. Dormir bem ajuda a recuperar o músculo, a manter a energia nos treinos — e deixa a Butty feliz.</p>
    </div>

    <div class="card">
      <h2>Histórico do sono</h2>
      ${state.data.sleep.length ? `<div class="hist-list tall">${state.data.sleep.slice(0, 21).map(sleepRowHtml).join('')}</div>` : '<p class="diet-note">Ainda não registaste nenhuma noite.</p>'}
    </div>`;
}

async function saveSleep(btn) {
  const day = $('sl-date').value;
  const bed = $('sl-bed').value, wake = $('sl-wake').value;
  const hours = sleepHours(bed, wake) ?? NaN;
  const quality = Number($('sl-q').dataset.q);
  const flash = $('sl-flash');
  if (!day) { flash.textContent = 'Escolhe o dia.'; return; }
  if (day > today()) { flash.textContent = errorMessage('future_date'); return; }
  if (!(hours > 0 && hours <= 16)) { flash.textContent = 'Diz a que horas foste dormir e a que horas acordaste (o sono tem de ter entre 0,5 e 16 horas).'; return; }
  if (!(quality >= 1 && quality <= 5)) { flash.textContent = 'Escolhe a qualidade do sono.'; return; }
  const wasExisting = state.data.sleep.some((s) => s.day === day);
  btn.disabled = true;
  const [cx, cy] = centerOf(btn);
  try {
    await api.setSleep(uid(), state.pin, { day, hours, quality, bed_time: bed, wake_time: wake });
    await refreshData();
    render();
    flashOk($('sl-flash'), wasExisting ? 'Sono atualizado!' : 'Sono guardado!');
    burst(cx, cy, 28);
    popSuccess();
  } catch (e) {
    btn.disabled = false;
    toast(errorMessage(e.code));
  }
}

function pickSleepQuality(btn) {
  const q = Number(btn.dataset.q);
  const box = $('sl-q');
  box.dataset.q = q;
  box.querySelectorAll('.moon-btn').forEach((b, i) => {
    b.classList.toggle('on', i < q);
    b.setAttribute('aria-checked', String(i + 1 === q));
  });
}

// ---------- Início ----------
const WEEK_LETTERS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

function trainedDaySet() {
  const s = new Set(state.data.gymDays);
  state.data.logs.forEach((l) => s.add(l.date));
  return s;
}

// dias seguidos com treino (se hoje ainda não treinou, conta a partir de ontem)
function streakOf() {
  const days = trainedDaySet();
  let d = new Date();
  if (!days.has(isoDate(d))) d = addDaysLocal(d, -1);
  let n = 0;
  while (n < 366 && days.has(isoDate(d))) { n++; d = addDaysLocal(d, -1); }
  return n;
}
const addDaysLocal = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function weekStripHtml() {
  const now = new Date();
  const mon = addDaysLocal(now, -((now.getDay() + 6) % 7));
  const days = trainedDaySet();
  const t = today();
  return `<div class="week-strip" role="list" aria-label="Esta semana">${WEEK_LETTERS.map((l, i) => {
    const d = addDaysLocal(mon, i), iso = isoDate(d);
    const done = iso <= t && days.has(iso);
    const cls = `ws-day${done ? ' done' : ''}${iso === t ? ' today' : ''}${iso > t ? ' future' : ''}`;
    return `<div class="${cls}" role="listitem" style="--k:${i}" aria-label="${d.getDate()}${done ? ', treinaste' : iso > t ? ', ainda não chegou' : ''}"><small>${l}</small><span>${done ? icon('check', 13) : d.getDate()}</span></div>`;
  }).join('')}</div>`;
}

// ---------- Butty ----------
const BUTTY_IMG = (name) => `icons/butty/${name}.webp`;

function buttyPillars() {
  const t = today();
  const exerciseOk = trainedToday();
  const sleepEntry = state.data.sleep.find((s) => s.day === t);
  const sleepOk = !!sleepEntry && Number(sleepEntry.hours) >= 7;
  const mealEntry = todayMeal();
  const mealOk = !!mealEntry && Number(mealEntry.ate) >= 1;
  const waterEntry = todayWater();
  const waterOk = !!waterEntry && waterEntry.ok === true;
  const restOk = state.data.restDays.includes(t);
  return { exerciseOk, sleepOk, mealOk, sleepEntry, mealEntry, waterEntry, waterOk, restOk };
}

// Datas em que um registo bateu a melhor carga anterior desse exercício
// (1 por registo que melhora o recorde, não por série, para não inflacionar com um único treino).
function buttyPRCount() { return buttyPRDays().length; }
function buttyPRDays() {
  const byExercise = new Map();
  for (const l of state.data.logs) {
    if (!byExercise.has(l.exercise)) byExercise.set(l.exercise, []);
    byExercise.get(l.exercise).push(l);
  }
  const days = [];
  for (const logs of byExercise.values()) {
    const sorted = [...logs].sort((a, b) => a.date.localeCompare(b.date) || (a.id || 0) - (b.id || 0));
    let bestW = 0, bestR = 0;
    for (const l of sorted) {
      let logW = 0, logR = 0;
      for (const r of rowsOfLog(l)) {
        if (!(r.weight > 0) || !(r.reps > 0)) continue;
        if (r.weight > logW || (r.weight === logW && r.reps > logR)) { logW = r.weight; logR = r.reps; }
      }
      if (logW > 0 && (logW > bestW || (logW === bestW && logR > bestR))) { days.push(l.date); bestW = logW; bestR = logR; }
    }
  }
  return days;
}

// Tudo o que entra no cálculo de sementes da Butty (ver js/gamify.js).
function buttySeedCtx() {
  return {
    profile: profileOf(),
    trainedDays: trainedDaySet(),
    cardioDays: new Set(state.data.logs.filter((l) => groupOf(l.exercise) === 'cardio').map((l) => l.date)),
    sleepGoodDays: new Set(state.data.sleep.filter((s) => Number(s.hours) >= 7).map((s) => s.day)),
    mealGoodDays: new Set(state.data.meals.filter((m) => Number(m.ate) >= 1).map((m) => m.day)),
    waterGoodDays: new Set(state.data.waters.filter((w) => w.ok === true).map((w) => w.day)),
    restDays: new Set(state.data.restDays),
    measurementDays: state.data.measurements.map((m) => m.date),
    prCount: buttyPRCount(),
    prDays: buttyPRDays(),
    moods: state.data.moods,
    goals: state.data.goals,
    today: today()
  };
}

function buttyProgress() {
  const seeds = computeSeeds(buttySeedCtx());
  return {
    xp: seeds.total, level: seeds.level + 1, pct: seeds.pct,
    inLevel: seeds.inLevel, needed: seeds.needed,
    cur: { img: seeds.img, name: seeds.name }, next: { name: seeds.nextName },
    seeds
  };
}

function buttyStreak() {
  const sleepMap = new Map(state.data.sleep.map((s) => [s.day, s]));
  const mealMap = new Map(state.data.meals.map((m) => [m.day, m]));
  const waterMap = new Map(state.data.waters.map((w) => [w.day, w]));
  const trainedSet = trainedDaySet();
  const perfect = (iso) => {
    const sl = sleepMap.get(iso), me = mealMap.get(iso), wa = waterMap.get(iso);
    return trainedSet.has(iso) && !!sl && Number(sl.hours) >= 7 && !!me && Number(me.ate) >= 1 && !!wa && wa.ok === true;
  };
  let d = new Date();
  if (!perfect(isoDate(d))) d = addDaysLocal(d, -1);
  let n = 0;
  while (n < 366 && perfect(isoDate(d))) { n++; d = addDaysLocal(d, -1); }
  return n;
}

// Mensagens engraçadas da Butty, conforme o que já foi feito hoje.
// Escolhe-se sempre a mesma para a mesma situação no mesmo dia (não muda a cada clique).
const BUTTY_QUIPS = {
  pleno: [
    'Pleno! Treinaste, dormiste, comeste e bebeste água. Estou a considerar pedir-te um autógrafo. ✍️',
    'Dia perfeito. Vou contar a todos os veados da floresta. 🦌✨',
    'Pleno hoje! Se houvesse Óscares para hábitos saudáveis, já estavas a ensaiar o discurso. 🏆',
    'Tudo feito! Agora podes ficar no sofá com a consciência mais leve do que uma pluma. 🪶'
  ],
  nadaManha: [
    'Bom dia! Ainda estou de pijama, mas acredito em ti. ☕',
    'Dia novo, folha em branco. Bora rabiscá-la com coisas boas? ✏️',
    'Acordei com vontade de ganhar sementes. Tu também, certo? Certo?! 🌱'
  ],
  nada: [
    'Até agora o dia vai em modo avião. Vamos aterrar nalgum hábito? ✈️',
    'Hoje ainda não fizemos nada... mas também ninguém está a contar. Exceto eu. Eu estou a contar. 👀',
    'Ainda nada por aqui. Eu cá não julgo, só pisco os olhos com muita intensidade. 😶',
    'O sofá está a ganhar 1-0. Vamos dar a volta ao resultado? ⚽'
  ],
  sonoCurto: [
    'Dormiste pouco... estou com mais olheiras do que um panda. 🐼',
    'Menos de 7 horas? Hoje vou andar a bocejar em modo câmara lenta. 😴',
    'O sono ficou curtinho. Logo à noite, cama cedo e telemóvel longe, combinado? 🛌'
  ],
  comidaMa: [
    'Hoje a comida não correu bem? Amanhã é outro dia, e os brócolos perdoam tudo. 🥦',
    'A alimentação hoje foi "nem por isso". Nada que uma sopinha não resolva. 🍲'
  ],
  aguaNao: [
    'Ainda não bebeste a água toda? Estou mais seca do que uma tosta. 🍞',
    'Água, água, água! Já estou a ficar com cara de cato. 🌵'
  ],
  descanso: [
    'Dia de descanso registado. Os músculos agradecem e eu também vou fazer uma sesta. 💤',
    'Descansar também é treinar, mas com mantinha. 🛋️'
  ],
  soTreino: [
    'Treino feito! Agora não te esqueças de beber água e comer, que não vivemos só de agachamentos. 💪',
    'Já treinaste! Estou tão orgulhosa que até me cresceram as hastes. 🦌',
    'Treino no papo! Agora é só dormir, comer e beber água. Simples, né? 😇'
  ],
  faltaTreino: [
    'Está quase tudo feito, só falta mexer o rabinho! 🍑',
    'Dormiste, comeste e bebeste água... o ginásio está a mandar mensagens. 📱',
    'Falta só o treino. Prometo dançar se fores! 💃'
  ],
  faltaSono: [
    'Tudo feito menos o sono. Hoje à noite é obrigatório: cama, mantinha e 7 horas! 🌙',
    'Só falta dormir bem. É o desafio mais fácil: é literalmente estar deitada. 😴'
  ],
  faltaComida: [
    'Só falta comer bem! Não, um café não conta como refeição. ☕🚫',
    'Quase pleno, falta a comidinha. O frigorífico está a chamar por ti. 🥗'
  ],
  faltaAgua: [
    'Só falta a água! Um copinho de cada vez e chegamos lá. 💧',
    'Quase pleno! Bebe a água toda e eu prometo não fazer mais trocadilhos aquáticos. Hmm... talvez. 🌊'
  ],
  meio: [
    'Vamos a meio! Já mereces uma palmadinha nas costas, mas só uma. 👏',
    'Estás a ir bem! Mais umas coisinhas e fazes inveja à floresta inteira. 🌳',
    'Bom ritmo! Ainda há sementes por apanhar, eu guardo-te o lugar. 🌱'
  ]
};

// Em parte dos dias (sempre os mesmos durante o dia), a Butty diz uma frase do mês.
function buttyQuip() {
  const t = today();
  const hash = (str) => str.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  if (birthdayToday()) return BIRTHDAY_LINES[hash(`${t}-bday`) % BIRTHDAY_LINES.length];
  const base = baseQuip();
  const m = buttyMonth();
  if (base.key === 'pleno' || hash(`${t}-month`) % 3 !== 0) return base.text;
  return m.lines[hash(t) % m.lines.length];
}

function baseQuip() {
  const { exerciseOk, sleepOk, mealOk, waterOk, restOk, sleepEntry, mealEntry, waterEntry } = buttyPillars();
  const core = [exerciseOk, sleepOk, mealOk, waterOk];
  const done = core.filter(Boolean).length;
  const anything = done > 0 || restOk || sleepEntry || mealEntry || waterEntry;
  let key;
  if (done === 4) key = 'pleno';
  else if (!anything) key = new Date().getHours() < 12 ? 'nadaManha' : 'nada';
  else if (done === 3) key = !exerciseOk ? (restOk ? 'descanso' : 'faltaTreino') : !sleepOk ? (sleepEntry ? 'sonoCurto' : 'faltaSono') : !mealOk ? (mealEntry ? 'comidaMa' : 'faltaComida') : 'faltaAgua';
  else if (sleepEntry && !sleepOk) key = 'sonoCurto';
  else if (mealEntry && !mealOk) key = 'comidaMa';
  else if (waterEntry && !waterOk) key = 'aguaNao';
  else if (exerciseOk && done === 1) key = 'soTreino';
  else if (restOk && !exerciseOk && done <= 1) key = 'descanso';
  else key = 'meio';
  const pool = BUTTY_QUIPS[key];
  const seed = `${today()}-${key}`.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return { key, text: pool[seed % pool.length] };
}

// Cores e decoração do mês no cartão da Butty
function monthStyle(m) { return `--bm1:${m.c1};--bm2:${m.c2}`; }
// Acessório em emoji por cima da Butty: só nos meses sem desenhos próprios (os desenhos já vêm vestidos a rigor).
function accHtml() {
  const em = birthdayToday() ? '🥳' : buttyMonth().art ? '' : buttyMonth().acc;
  return em ? `<span class="butty-acc" aria-hidden="true">${em}</span>` : '';
}
function monthDecoHtml(deco) {
  return `<span class="butty-deco" aria-hidden="true">${deco.map((e, i) => `<span class="bd d${i + 1}">${e}</span>`).join('')}</span>`;
}

// ---------- Aniversário ----------
function birthdayToday() { return isBirthday(profileOf().birth, today()); }

function birthdayHtml() {
  if (!birthdayToday()) return '';
  const age = ageOf(profileOf().birth, today());
  return `<div class="card bday-card tilt" data-action="bday-party">
    <span class="bday-conf" aria-hidden="true"><span>🎈</span><span>🎉</span><span>🎂</span><span>🎁</span><span>🎊</span></span>
    <div class="bday-top">
      <img class="bday-butty" src="${BUTTY_IMG('face-joy')}" alt="">
      <div>
        <div class="bday-kicker">Hoje é um dia especial</div>
        <h2 class="bday-title">Parabéns, ${esc(displayName())}! 🎂</h2>
      </div>
    </div>
    <p class="bday-text">${age ? `<b>${age} anos</b> de pura força! ` : ''}Eu e a floresta inteira desejamos-te um ano cheio de saúde, energia, gargalhadas e treinos que te deixem orgulhosa. Hoje mimas-te sem culpa: o bolo também faz parte do plano. 💗</p>
    <p class="bday-hint">Toca aqui para mais confettis 🎊</p>
  </div>`;
}

function celebrateBirthday(force = false) {
  if (!birthdayToday()) return;
  const key = `pt-bday-${uid()}-${today()}`;
  try { if (!force && localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch { /* ignora */ }
  const w = innerWidth, h = innerHeight;
  [[w / 2, h / 3, 0], [w / 4, h / 2, 250], [w * 3 / 4, h / 2, 500]].forEach(([x, y, d]) => setTimeout(() => burst(x, y, 40), d));
  popSuccess();
  if (!force) toast(`Feliz aniversário, ${displayName()}! 🎉`);
}

// Barrinha ondulada do nível da Butty: enche como água, com a onda sempre a mexer-se.
function buttyWaveBarHtml(pct, { small = false } = {}) {
  return `<div class="butty-wave-bar${small ? ' sm' : ''}" aria-hidden="true" style="--pct:${pct}%">
    <span class="bwb-track"></span>
    <span class="bwb-fill">
      <svg class="bwb-wave" viewBox="0 0 40 10" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0,5 C2.5,2 7.5,2 10,5 C12.5,8 17.5,8 20,5 C22.5,2 27.5,2 30,5 C32.5,8 37.5,8 40,5 V10 H0 Z"></path>
      </svg>
    </span>
  </div>`;
}

// Desafios em formato visual: um separador por período e, em cada um, anéis que enchem
// à medida que o desafio avança. Um desafio cumprido fica verde com um visto.
const CHAL_R = 21, CHAL_C = 2 * Math.PI * CHAL_R;
function challengesHtml() {
  const prog = challengeProgress(buttySeedCtx());
  const tab = SEED_GUIDE.some((g) => g.group === state.challengeTab) ? state.challengeTab : 'dia';
  const doneIn = (g) => g.items.filter((it) => { const p = prog[it.id]; return p.target > 0 && p.cur >= p.target; }).length;
  const group = SEED_GUIDE.find((g) => g.group === tab);
  return `<div class="chal">
    <div class="chal-tabs" role="tablist" aria-label="Desafios">
      ${SEED_GUIDE.map((g) => `<button type="button" role="tab" class="chal-tab${g.group === tab ? ' on' : ''}" aria-selected="${g.group === tab}" data-action="challenge-tab" data-tab="${g.group}">
        ${esc(g.title)}<span class="chal-count">${doneIn(g)}/${g.items.length}</span></button>`).join('')}
    </div>
    <div class="chal-grid" style="--n:${group.items.length}">
      ${group.items.map((it) => (it.split ? splitTileHtml(it, prog[it.id]) : (() => {
        const p = prog[it.id];
        const noGoal = p.target === 0;
        const done = !noGoal && p.cur >= p.target;
        const frac = noGoal ? 0 : Math.min(1, p.cur / p.target);
        const sub = noGoal ? 'Sem objetivo' : done ? (p.seeds ? `Feito! +${p.seeds}` : 'Feito!') : p.target > 1 ? `${p.cur}/${p.target}` : 'Por fazer';
        const tag = it.page || it.action ? 'button' : 'div';
        const attrs = it.action ? `type="button" data-action="${it.action}"` : it.page ? `type="button" data-action="go-page" data-page="${it.page}"` : '';
        return `<${tag} class="chal-tile${done ? ' done' : ''}" ${attrs} title="${esc(it.label)}" aria-label="${esc(it.label)}: ${esc(sub)}">
          <span class="chal-ring">
            <svg viewBox="0 0 50 50" aria-hidden="true">
              <circle class="cr-track" cx="25" cy="25" r="${CHAL_R}"></circle>
              <circle class="cr-fill" cx="25" cy="25" r="${CHAL_R}" stroke-dasharray="${CHAL_C.toFixed(2)}" stroke-dashoffset="${(CHAL_C * (1 - frac)).toFixed(2)}"></circle>
            </svg>
            <span class="chal-ico">${icon(done ? 'check' : it.ic, 18)}</span>
            <span class="chal-seeds">${done && p.seeds ? `+${p.seeds}` : it.seedsLabel || `+${it.seeds}`}</span>
          </span>
          <span class="chal-name">${esc(it.short)}</span>
          <span class="chal-sub">${esc(sub)}</span>
        </${tag}>`;
      })())).join('')}
    </div>
  </div>`;
}

// Bola dividida ao meio para desafios "um ou outro" (treino +5 à esquerda, descanso +1 à direita):
// acende a metade do que foi feito hoje.
function splitTileHtml(it, p) {
  const [left, right] = it.halves;
  const on = it.halves.find((h) => h.mode === p.mode);
  // metade esquerda e direita como arcos de cima para baixo, com uma folga em cima e em baixo
  const pt = (deg) => { const r = (deg - 90) * Math.PI / 180; return `${(25 + CHAL_R * Math.cos(r)).toFixed(2)},${(25 + CHAL_R * Math.sin(r)).toFixed(2)}`; };
  const g = 14;
  const arcR = `M${pt(g)} A${CHAL_R},${CHAL_R} 0 0 1 ${pt(180 - g)}`;
  const arcL = `M${pt(360 - g)} A${CHAL_R},${CHAL_R} 0 0 0 ${pt(180 + g)}`;
  const sub = on ? `${on.done} +${on.seeds}` : 'Por fazer';
  return `<button type="button" class="chal-tile split${on ? ` done is-${on.mode}` : ''}" data-action="go-page" data-page="${it.page}" title="${esc(it.label)}" aria-label="${esc(it.label)}: ${esc(sub)}">
    <span class="chal-ring">
      <svg viewBox="0 0 50 50" aria-hidden="true">
        <circle class="cr-bg" cx="25" cy="25" r="${CHAL_R}"></circle>
        <line class="cr-div" x1="25" y1="6" x2="25" y2="44"></line>
        <path class="cr-half l${p.mode === left.mode ? ' on' : ''}" d="${arcL}"></path>
        <path class="cr-half r${p.mode === right.mode ? ' on' : ''}" d="${arcR}"></path>
      </svg>
      <span class="chal-half l${p.mode === left.mode ? ' on' : ''}">${icon(left.ic, 13)}</span>
      <span class="chal-half r${p.mode === right.mode ? ' on' : ''}">${icon(right.ic, 13)}</span>
      <span class="chal-seeds">+${left.seeds}/+${right.seeds}</span>
    </span>
    <span class="chal-name">${esc(it.short)}</span>
    <span class="chal-sub">${esc(sub)}</span>
  </button>`;
}

function buttyHtml() {
  const prog = buttyProgress();
  const streak = buttyStreak();
  const m = buttyMonth();
  const bday = birthdayToday();
  return `<div class="card butty-card tilt${bday ? ' bday' : ''}" style="${monthStyle(m)}">
    ${monthDecoHtml(bday ? ['🎈', '🎁', '🎊'] : m.deco)}
    <div class="butty-head">
      <div class="butty-avatar">
        <img class="butty-img" src="${buttyDayImg(prog.cur.img)}" alt="${esc(m.title)}, a mascote">
        ${accHtml()}
      </div>
      <div class="butty-text">
        <div class="butty-lvl-row"><span class="butty-lvl-chip">Nível ${prog.level}</span>${streak > 1 ? `<span class="butty-streak-chip">${icon('flame', 12)}${streak} dias</span>` : ''}</div>
        <span class="butty-month-chip">${bday ? '🎂 Butty de aniversário' : `${m.acc} ${esc(m.title)}`}</span>
      </div>
    </div>
    <p class="butty-bubble">${esc(buttyQuip())}</p>
    ${buttyWaveBarHtml(prog.pct)}
    <div class="butty-xp-label">${prog.inLevel}/${prog.needed} sementes para o nível ${prog.level + 1} · ${icon('leaf', 11)} ${prog.xp} sementes ao todo</div>
    ${challengesHtml()}
  </div>`;
}

// ---------- Como te sentiste hoje? ----------
const MOOD_FACES = [
  { img: 'face-sleepy', label: 'Cansada' },
  { img: 'face-shock', label: 'Em baixo' },
  { img: 'face-joy', label: 'Mais ou menos' },
  { img: 'face-love', label: 'Bem' },
  { img: 'face-laugh', label: 'Ótima' }
];

function todayMood() { return state.data.moods.find((m) => m.day === today()); }

function moodCheckinHtml() {
  const existing = todayMood();
  return `<div class="card mood-card">
    <span class="fluffy tl" aria-hidden="true"></span>
    <h2>Como te sentiste hoje?</h2>
    <div class="mood-row" role="radiogroup" aria-label="Como te sentiste hoje?">
      ${MOOD_FACES.map((m, i) => `<button type="button" class="mood-btn${existing && Number(existing.mood) === i + 1 ? ' on' : ''}" data-action="save-mood" data-mood="${i + 1}" role="radio" aria-checked="${!!existing && Number(existing.mood) === i + 1}" aria-label="${esc(m.label)}">
        <img src="${BUTTY_IMG(m.img)}" alt=""><span>${esc(m.label)}</span></button>`).join('')}
    </div>
    <p class="mood-seeds">${icon('leaf', 12)}${existing ? `Hoje deste <b>+${moodSeeds(existing.mood)} sementes</b> à Butty.` : 'Cada resposta dá à Butty 1 a 5 sementes (Cansada +1 … Ótima +5).'}</p>
  </div>`;
}

async function saveMood(btn) {
  const mood = Number(btn.dataset.mood);
  const [cx, cy] = centerOf(btn);
  btn.closest('.mood-row').querySelectorAll('.mood-btn').forEach((b) => b.disabled = true);
  try {
    await api.setMood(uid(), state.pin, { day: today(), mood });
    await refreshData();
    render();
    burst(cx, cy, 20);
    popSuccess();
    toast(`+${moodSeeds(mood)} ${moodSeeds(mood) === 1 ? 'semente' : 'sementes'} para a Butty 🌱`);
  } catch (e) {
    toast(errorMessage(e.code));
    render();
  }
}

const TILES = [
  ['treino', 'Treino', 'dumbbell', 'Exercícios, cargas e descanso', 'rose'],
  ['alimentacao', 'Saúde', 'leaf', 'Sono, alimentação e água', 'mint'],
  ['progresso', 'Progresso', 'trend', 'Calendário, metas e medições', 'lilac'],
  ['perfil', 'Perfil', 'user', 'O teu plano e os teus dados', 'peach']
];

function cycleTodayHtml() {
  const c = profileOf().cycle;
  const t = today();
  if (!c || c.status === 'none' || isGaby()) return '';
  if (c.status === 'pregnant') {
    const p = pregnancyInfo(c, t);
    if (!p) return '';
    return `<div class="card cycle-today tilt" data-action="go-page" data-page="progresso" style="--c:#F2A9C4">
      <div class="ct-row"><span class="ct-chip" style="--c:#F2A9C4">${esc(p.tri.label)}</span><span class="ct-wk">${p.weeks} semanas${p.extraDays ? ` e ${p.extraDays} d` : ''}</span></div>
      <p class="ct-text">Hoje estás grávida de <b>${p.weeks} semanas</b>. Toca para veres mais.</p>
    </div>`;
  }
  if (c.status !== 'cycle' || !c.last_period) return '';
  const info = cycleDayInfo(c, t);
  return `<div class="card cycle-today tilt" data-action="go-page" data-page="progresso" style="--c:${info.color}">
    <div class="ct-row"><span class="ct-chip" style="--c:${info.color}">${esc(info.label)}</span><span class="ct-wk">Dia ${info.n} de ${info.L}</span></div>
    <p class="ct-text">Hoje estás na fase: <b>${esc(info.label)}</b>${info.note ? ` — ${esc(info.note)}` : ''}</p>
  </div>`;
}

function renderInicio() {
  const now = new Date();
  const t = today();
  const key = monthKeyOf(now);
  const goal = goalFor(key);
  const sum = summarize({ logs: state.data.logs, gymDays: state.data.gymDays }, key, goal, t);
  const count = sum.sessions;
  const plan = planCfg();
  const doneToday = trainedToday();
  const sug = suggestToday();
  const streak = streakOf();
  const dateLabel = now.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  const w = lastWeight();
  const ms = state.data.measurements;
  const prevW = ms.length > 1 ? [...ms.slice(0, -1)].reverse().map((m) => m.weight).find((x) => x !== null && x !== undefined && Number(x) > 0) : null;
  const dW = w !== null && prevW ? Math.round((w - Number(prevW)) * 10) / 10 : null;

  let todayCard;
  if (doneToday) {
    todayCard = `<div class="card today-card done">
      <div class="today-q">${icon('check', 22)}<h2>Treino de hoje feito!</h2></div>
      <p class="today-sub">${streak > 1 ? `Já são ${streak} dias seguidos. ` : ''}Agora hidrata-te, come bem e descansa: é aí que o músculo cresce.</p>
      <div class="today-actions"><button class="save-btn" data-action="go-page" data-page="progresso">${icon('trend', 16)} Ver o meu progresso</button></div>
    </div>`;
  } else if (dayChoice() === 'rest') {
    todayCard = `<div class="card today-card rest">
      <div class="today-q">${icon('moon', 22)}<h2>Hoje é dia de descanso</h2></div>
      <p class="today-sub">Descansar também faz parte do plano. Dorme bem, bebe água e amanhã voltas com tudo.</p>
      <div class="today-actions"><button class="save-btn alt" data-action="home-go">${icon('dumbbell', 16)} Afinal vou treinar</button></div>
    </div>`;
  } else if (dayChoice() === 'train') {
    todayCard = `<div class="card today-card">
      <div class="today-q"><span class="today-bolt" aria-hidden="true">${icon('flame', 22)}</span><h2>Hoje é dia de treino!</h2></div>
      ${sug ? `<p class="today-sub">Sugestão para hoje: <b>${esc(sug.label)}</b>. Quando acabares, marca o treino como feito.</p>` : '<p class="today-sub">Quando acabares, marca o treino como feito.</p>'}
      <div class="today-actions">
        <button class="save-btn" data-action="home-go">${icon('dumbbell', 16)} Ir para o treino</button>
        <button class="save-btn alt" data-action="toggle-day" data-date="${t}">${icon('check', 16)} Já treinei</button>
        <button class="save-btn ghost" data-action="home-rest">${icon('moon', 16)} Afinal descanso</button>
      </div>
    </div>`;
  } else {
    todayCard = `<div class="card today-card">
      <div class="today-q"><span class="today-bolt" aria-hidden="true">${icon('flame', 22)}</span><h2>É dia de treino hoje?</h2></div>
      ${sug ? `<p class="today-sub">Sugestão para hoje: <b>${esc(sug.label)}</b>${sug.since === null ? ' (ainda não treinaste este músculo)' : sug.since === 0 ? '' : ` (último treino há ${sug.since} ${sug.since === 1 ? 'dia' : 'dias'})`}.</p>` : '<p class="today-sub">Abre o treino da semana e vê o que está planeado para hoje.</p>'}
      <div class="today-actions">
        <button class="save-btn" data-action="home-go">${icon('dumbbell', 16)} Sim, bora!</button>
        <button class="save-btn alt" data-action="toggle-day" data-date="${t}">${icon('check', 16)} Já treinei</button>
        <button class="save-btn ghost" data-action="home-rest">${icon('moon', 16)} Hoje descanso</button>
      </div>
    </div>`;
  }

  pageEl.innerHTML = `
    <div class="card home-hero tilt">
      <span class="hh-spark s1" aria-hidden="true">${icon('sparkles', 18)}</span><span class="hh-spark s2" aria-hidden="true">${icon('sparkles', 12)}</span><span class="hh-spark s3" aria-hidden="true">${icon('star', 11)}</span>
      <span class="fluffy bl" aria-hidden="true"></span>
      <div class="hh-date">${esc(dateLabel)}</div>
      <h2 class="hh-title">${greetingOf(now.getHours())}, ${esc(displayName())}!</h2>
      <p class="hh-quote">“${esc(quoteOf(t))}”</p>
    </div>

    ${birthdayHtml()}
    ${buttyHtml()}
    ${moodCheckinHtml()}

    ${todayCard}
    ${cycleTodayHtml()}

    <div class="card home-month">
      <div class="hm-head"><h2>${MONTH_NAMES[now.getMonth()]} em resumo</h2><button class="link-btn" data-action="go-page" data-page="progresso">Ver tudo</button></div>
      <div class="cal-summary">
        <div class="ring">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle class="ring-bg" cx="50" cy="50" r="42"/>
            <circle class="ring-fg" id="ring-fg" cx="50" cy="50" r="42" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${ringOffset(count, goal)}"/>
          </svg>
          <div class="ring-num" id="ring-num">${count}</div>
        </div>
        <div>
          <div class="cal-count" id="cal-count">${count} ida${count !== 1 ? 's' : ''} ao ginásio este mês</div>
          <div class="cal-goal">${goal ? `Meta: ${goal} dias de treino` : 'Ainda sem meta este mês'}</div>
          ${goal ? '' : `<button class="link-btn" data-action="home-goal" data-n="${Math.min(daysInMonth(key), (plan.days || 3) * 4)}">Definir meta de ${Math.min(daysInMonth(key), (plan.days || 3) * 4)} dias</button>`}
        </div>
      </div>
      ${weekStripHtml()}
      <div class="mini-stats">
        <div class="mini-stat" style="--k:0">${icon('flame', 16)}<b>${streak}</b><span>${streak === 1 ? 'dia seguido' : 'dias seguidos'}</span></div>
        <div class="mini-stat" style="--k:1">${icon('activity', 16)}<b>${sum.minutes}</b><span>min de cardio</span></div>
        <div class="mini-stat" style="--k:2">${icon('star', 16)}<b>${sum.bests.length}</b><span>${sum.bests.length === 1 ? 'recorde' : 'recordes'}</span></div>
        <div class="mini-stat" style="--k:3">${icon('trend', 16)}<b>${w !== null ? ptNum(w) : '–'}</b><span>${w !== null ? `kg${dW ? ` (${dW > 0 ? '+' : ''}${ptNum(dW)})` : ''}` : 'sem peso'}</span></div>
      </div>
    </div>

    <div class="card home-tiles-card">
      <h2>O que podes fazer aqui</h2>
      <div class="home-tiles">${TILES.map(([k, label, ic, text, tone], i) => `
        <button class="home-tile ${tone}" style="--k:${i}" data-action="go-page" data-page="${k}"><span class="ht-ico">${icon(ic, 22)}</span><b>${label}</b><small>${text}</small></button>`).join('')}</div>
    </div>`;
}

async function setMonthGoal(btn) {
  const key = monthKeyOf(new Date());
  const days = Number(btn.dataset.n);
  btn.disabled = true;
  try {
    await api.setGoal(uid(), state.pin, key, days);
    await refreshData();
    render();
    popSuccess();
    toast(`Meta definida: ${days} dias de treino.`);
  } catch (e) { btn.disabled = false; toast(errorMessage(e.code)); }
}

// ---------- Plano personalizado (escolhas das boas-vindas) ----------
const planCfg = () => planOf(profileOf());
const personalized = () => !!state.user && !isGaby() && planCfg().done;
// cardio e desportos escolhidos (null = usar o catálogo habitual)
function personalChoice(groupKey) {
  if (!personalized()) return null;
  const p = planCfg();
  if (groupKey === 'cardio' && p.cardio.length) return p.cardio;
  if (groupKey === 'desporto' && p.sports.length) return p.sports;
  return null;
}

// separadores do Treino que a pessoa escolheu (ou todos)
function visibleTabs() {
  if (!personalized() || state.allGroups) return TABS;
  const p = planCfg();
  const tabs = [];
  for (const t of TABS) {
    if (t.children) {
      const kids = t.children.filter((k) => p.areas.includes(k));
      if (kids.length) tabs.push({ ...t, children: kids });
    } else if (t.key === 'cardio') { if (p.cardio.length) tabs.push(t); }
    else if (t.key === 'desporto') { if (p.sports.length) tabs.push(t); }
    else if (p.areas.includes(t.key)) tabs.push(t);
  }
  return tabs.length ? tabs : TABS;
}
function ensureGroupVisible() {
  const tabs = visibleTabs();
  const ok = tabs.some((t) => t.key === state.group || (t.children || []).includes(state.group));
  if (!ok) { const t = tabs[0]; state.group = t.children ? t.children[0] : t.key; }
}

// último dia em que cada músculo foi treinado → sugestão para hoje
function suggestToday() {
  if (isGaby()) return null;
  const p = planCfg();
  const keys = p.done && p.areas.length ? p.areas : ['pernas', 'gluteo', 'costas', 'peito', 'abs'];
  const last = new Map();
  for (const l of state.data.logs) {
    const g = groupOf(l.exercise);
    if (!last.has(g) || l.date > last.get(g)) last.set(g, l.date);
  }
  let best = null;
  for (const k of keys) {
    const d = last.get(k) || '';
    if (!best || d < best.d) best = { key: k, d };
  }
  if (!best) return null;
  const since = best.d ? diffDays(today(), best.d) : null;
  return { key: best.key, label: MUSCLE_LABEL[best.key] || groupLabel(best.key), since };
}

// ---------- Butty: apresentação interativa (conta nova) ----------
// ---------- Novidades (aparece uma vez a cada pessoa depois de uma atualização) ----------
// Para anunciar uma atualização nova: muda NEWS_VERSION e a lista NEWS.
const NEWS_VERSION = '2026-12-resumo-imagem';
const NEWS = [
  { em: '📸', title: 'Partilha o teu mês', text: 'No resumo do fim do mês há agora um botão para guardar uma imagem com as tuas conquistas (treinos, sequências, recordes e a frase da Butty), pronta a enviar às amigas ou pôr nas stories.' },
  { em: '🍂', title: 'A Butty muda todos os meses', text: 'Agora a Butty veste-se a rigor conforme o mês, com desenhos novos todos os dias: outono em novembro, Natal em dezembro, inverno em janeiro e muito amor em fevereiro.' },
  { em: '📅', title: 'Resumo do mês', text: 'No fim de cada mês, a Butty mostra-te o que treinaste (treinos, recordes, sequências, sono e água) e dá a opinião dela.' },
  { em: '🎆', title: 'Resumo do ano', text: 'No fim do ano há um resumo especial, mês a mês, com os teus pontos altos. Podes rever os resumos na aba Progresso.' },
  { em: '🎂', title: 'Festa de aniversário', text: 'No dia dos teus anos há uma surpresa especial à tua espera no Início. (Confirma a tua data de nascimento no Perfil!)' },
  { em: '🌙', title: 'A tua escolha fica o dia todo', text: 'Quando escolhes "Hoje descanso" ou "Sim, bora!", a app já não volta a perguntar durante esse dia.' }
];
const NEWS_KEY = () => `pt-news-${uid()}`;
function newsSeen() { try { return localStorage.getItem(NEWS_KEY()) === NEWS_VERSION; } catch { return true; } }
function markNewsSeen() { try { localStorage.setItem(NEWS_KEY(), NEWS_VERSION); } catch { /* ignora */ } }

// Janela por cima da app (novidades, resumos): mesmo aspeto da apresentação da Butty.
// inner = conteúdo da página; buttons = [{ id, label, primary }] (o primeiro com primary fecha por defeito).
function openPanel({ step, closeLabel, inner, buttons, onFinish, onOpen }) {
  const root = $('welcome');
  const appEl = $('app');
  const splashEl2 = $('splash');
  const opener = document.activeElement;
  root.hidden = false;
  root.classList.remove('leaving');
  appEl.inert = true; splashEl2.inert = true;
  document.body.classList.add('wl-open');
  root.innerHTML = `
    <div class="wl-bg" aria-hidden="true"><i class="wl-b1"></i><i class="wl-b2"></i><i class="wl-b3"></i></div>
    <div class="wl-panel" role="dialog" aria-modal="true" aria-labelledby="nw-title">
      <div class="wl-top">
        <div class="wl-step">${esc(step)}</div>
        <button type="button" class="wl-close" id="nw-close" aria-label="${esc(closeLabel)}">${icon('x', 18)}</button>
      </div>
      <div class="wl-stage"><div class="wl-page in-next">${inner}</div></div>
      <div class="wl-nav">${buttons.map((b) => `<button type="button" class="${b.primary ? 'save-btn' : 'log-cancel'}" id="${b.id}">${esc(b.label)}</button>`).join('')}</div>
    </div>`;
  let done = false;
  const finish = (next) => {
    if (done) return;
    done = true;
    document.removeEventListener('keydown', onKey, true);
    root.classList.add('leaving');
    setTimeout(() => {
      root.hidden = true; root.classList.remove('leaving'); root.innerHTML = '';
      appEl.inert = false; splashEl2.inert = false;
      document.body.classList.remove('wl-open');
      if (opener && opener.focus && document.contains(opener)) opener.focus({ preventScroll: true });
      if (typeof next === 'function') next();
      else if (onFinish) onFinish();
    }, 380);
  };
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); finish(); return; }
    if (e.key !== 'Tab') return;
    const f = [...root.querySelectorAll('button')];
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener('keydown', onKey, true);
  buttons.forEach((b) => root.querySelector(`#${b.id}`).addEventListener('click', () => finish(b.then)));
  root.querySelector('#nw-close').addEventListener('click', () => finish());
  setTimeout(() => {
    root.querySelector('#nw-title')?.focus({ preventScroll: true });
    const w = root.querySelector('.bi-img-wrap');
    if (w) { const r = w.getBoundingClientRect(); sparkle(r.left + r.width / 2, r.top + r.height / 2, 10); }
    if (onOpen) onOpen(root);
  }, 250);
}

function openNews(onFinish) {
  markNewsSeen();
  openPanel({
    step: 'Novidades', closeLabel: 'Fechar novidades', onFinish,
    inner: `<div class="wl-hero bi-hero">
      <div class="bi-img-wrap"><div class="bi-glow" aria-hidden="true"></div><img class="bi-hero-img" src="${buttyMonthImg('face-love')}" alt="Butty"></div>
      <h2 class="wl-h" id="nw-title" tabindex="-1">Há novidades na app! ✨</h2>
      <p class="wl-sub">A Butty esteve ocupada. Vê o que mudou:</p>
      <ul class="news-list">
        ${NEWS.map((n, i) => `<li style="--n:${i}"><span class="news-em" aria-hidden="true">${n.em}</span><div><b>${esc(n.title)}</b><p>${esc(n.text)}</p></div></li>`).join('')}
      </ul>
    </div>`,
    buttons: [{ id: 'nw-ok', label: 'Adorei!', primary: true }]
  });
}

// ---------- Resumos da Butty (fim do mês e fim do ano) ----------
const RECAP_KEY = (k) => `pt-recap-${uid()}-${k}`;
function recapSeen(k) { try { return !!localStorage.getItem(RECAP_KEY(k)); } catch { return true; } }
function markRecapSeen(k) { try { localStorage.setItem(RECAP_KEY(k), '1'); } catch { /* ignora */ } }

function recapData() {
  const d = state.data;
  return { logs: d.logs, gymDays: d.gymDays, sleep: d.sleep, meals: d.meals, waters: d.waters, restDays: d.restDays, moods: d.moods };
}
const recapOpts = () => ({ today: today(), groupOf, groupLabel, prDays: buttyPRDays() });
const kgText = (kg) => (kg >= 10000 ? `${ptNum(kg / 1000, 1)} t` : `${kg.toLocaleString('pt-PT')} kg`);

function recapTile(em, value, label, k) {
  return `<div class="rc-tile" style="--n:${k}"><span class="rc-em" aria-hidden="true">${em}</span><b>${value}</b><small>${esc(label)}</small></div>`;
}

function opinionHtml(lines, face) {
  return `<div class="rc-opinion" style="--n:7">
    <img class="rc-op-img" src="${face}" alt="">
    <div class="rc-op-text"><div class="rc-op-kicker">A opinião da Butty</div>${lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
  </div>`;
}

function openMonthRecap(key, onFinish, { then } = {}) {
  markRecapSeen(key);
  const r = monthRecap(recapData(), key, { ...recapOpts(), goal: goalFor(key) });
  const name = monthName(key);
  const year = key.slice(0, 4);
  const tiles = [
    recapTile('🗓️', r.goal ? `${r.sessions}/${r.goal}` : r.sessions, r.goal ? (r.goalHit ? 'treinos · meta cumprida!' : 'treinos da meta') : (r.sessions === 1 ? 'treino' : 'treinos'), 0),
    recapTile('🔥', r.longestRun, r.longestRun === 1 ? 'dia seguido, no máximo' : 'dias seguidos, no máximo', 1),
    recapTile('🏋️', r.prs, r.prs === 1 ? 'recorde de carga' : 'recordes de carga', 2),
    recapTile('✨', r.perfect, r.perfect === 1 ? 'dia em pleno' : 'dias em pleno', 3)
  ];
  if (r.volume > 0) tiles.push(recapTile('⚖️', kgText(r.volume), 'levantados (peso × reps)', 4));
  if (r.minutes > 0) tiles.push(recapTile('⏱️', r.minutes, 'min de cardio e desporto', 5));
  if (tiles.length % 2) tiles.push(recapTile('💧', r.waterDays, r.waterDays === 1 ? 'dia com a água em dia' : 'dias com a água em dia', 5));
  const facts = [];
  if (r.favExercise) facts.push(['💪', 'Exercício favorito', `${r.favExercise.name} (${r.favExercise.count} ${r.favExercise.count === 1 ? 'dia' : 'dias'})`]);
  if (r.topGroup && r.topGroup.name !== 'outros') facts.push(['🎯', 'Mais treinado', r.topGroup.label]);
  if (r.sleepNights) facts.push(['🌙', 'Sono', `${ptNum(r.sleepAvg, 1)} h por noite, em média`]);
  if (r.restDays) facts.push(['🛋️', 'Descanso', `${r.restDays} ${r.restDays === 1 ? 'dia' : 'dias'} de descanso marcados`]);
  const face = r.level === 'goal' || r.level === 'great' ? buttyMonthHero(r.monthIdx, 'face-laugh') : buttyMonthFace(r.monthIdx, recapFace(r.level));
  const opinion = buttyMonthOpinion(r);
  const buttons = then
    ? [{ id: 'rc-next', label: 'Ver o meu ano ✨', primary: true, then }, { id: 'rc-ok', label: 'Fechar' }]
    : [{ id: 'rc-ok', label: 'Bora para o próximo mês!', primary: true }];
  openPanel({
    step: `Resumo de ${name.toLowerCase()}`, closeLabel: 'Fechar resumo', onFinish, buttons,
    inner: `<div class="wl-hero bi-hero rc">
      <div class="bi-img-wrap"><div class="bi-glow" aria-hidden="true"></div><img class="bi-hero-img" src="${buttyMonthHero(r.monthIdx)}" alt="Butty de ${esc(name.toLowerCase())}"></div>
      <h2 class="wl-h" id="nw-title" tabindex="-1">O teu ${esc(name.toLowerCase())} ${year} 🦌</h2>
      <p class="wl-sub">${r.sessions ? `Fizeste <b>${r.sessions}</b> ${r.sessions === 1 ? 'treino' : 'treinos'} em ${r.days} dias. Vê o que a Butty apontou:` : 'A Butty fez as contas do teu mês:'}</p>
      <div class="rc-grid">${tiles.join('')}</div>
      ${facts.length ? `<ul class="news-list rc-facts">${facts.map(([em, t, v], i) => `<li style="--n:${i + 4}"><span class="news-em" aria-hidden="true">${em}</span><div><b>${esc(t)}</b><p>${esc(v)}</p></div></li>`).join('')}</ul>` : ''}
      ${opinionHtml(opinion, face)}
      <button type="button" class="rc-share" id="rc-share" style="--n:8">📸 Guardar imagem para partilhar</button>
    </div>`,
    onOpen: (root) => {
      root.querySelector('#rc-share')?.addEventListener('click', (e) => shareMonthRecap(e.currentTarget, r, key, opinion));
      if (r.goalHit || r.level === 'great') { const w = $('welcome').querySelector('.bi-img-wrap'); if (w) { const b = w.getBoundingClientRect(); burst(b.left + b.width / 2, b.top + b.height / 2, 40); popSuccess(); } }
    }
  });
}

// Imagem com as principais conquistas do mês, para partilhar com amigos.
async function shareMonthRecap(btn, r, key, opinion) {
  if (btn.disabled) return;
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = 'A preparar a imagem…';
  try {
    const name = monthName(key);
    const theme = BUTTY_MONTHS[r.monthIdx];
    const tiles = [{ em: '🗓️', value: r.goal ? `${r.sessions}/${r.goal}` : r.sessions, label: r.goal ? (r.goalHit ? 'treinos · meta cumprida!' : 'treinos da meta') : (r.sessions === 1 ? 'treino' : 'treinos') }];
    if (r.longestRun >= 2) tiles.push({ em: '🔥', value: r.longestRun, label: 'dias seguidos a treinar' });
    if (r.prs > 0) tiles.push({ em: '🏋️', value: r.prs, label: r.prs === 1 ? 'recorde de carga' : 'recordes de carga' });
    if (r.perfect > 0) tiles.push({ em: '✨', value: r.perfect, label: r.perfect === 1 ? 'dia em pleno' : 'dias em pleno' });
    if (r.volume > 0) tiles.push({ em: '⚖️', value: kgText(r.volume), label: 'levantados' });
    if (r.minutes > 0) tiles.push({ em: '⏱️', value: r.minutes, label: 'min de cardio e desporto' });
    if (r.waterDays > 0) tiles.push({ em: '💧', value: r.waterDays, label: r.waterDays === 1 ? 'dia com a água em dia' : 'dias com a água em dia' });
    if (r.sleepNights) tiles.push({ em: '🌙', value: `${ptNum(r.sleepAvg, 1)} h`, label: 'de sono por noite' });
    tiles.splice(6);
    if (tiles.length > 1 && tiles.length % 2) tiles.pop(); // mosaico sempre com pares
    const facts = [];
    if (r.favExercise) facts.push({ em: '💪', title: 'Exercício favorito', text: r.favExercise.name });
    if (r.topGroup && r.topGroup.name !== 'outros') facts.push({ em: '🎯', title: 'Mais treinado', text: r.topGroup.label });
    const canvas = await drawShareCard({
      kicker: `O ${name.toLowerCase()} de ${displayName()}`,
      title: `${name} ${key.slice(0, 4)}`,
      subtitle: r.goalHit ? 'Meta do mês cumprida! 🏆' : r.sessions ? `${r.sessions} ${r.sessions === 1 ? 'treino' : 'treinos'} este mês 💪` : 'Um mês para recarregar 🌱',
      img: buttyMonthHero(r.monthIdx, r.level === 'goal' || r.level === 'great' ? 'face-laugh' : recapFace(r.level)),
      c1: theme.c1, c2: theme.c2, deco: theme.deco,
      tiles, facts, quote: opinion[0]
    });
    const res = await shareCanvas(canvas, `resumo-${key}.png`, `O meu ${name.toLowerCase()} de treinos 🦌💪`);
    if (res === 'downloaded') toast('Imagem guardada! 📸');
    else if (res === 'shared') popSuccess();
  } catch {
    toast('Não foi possível criar a imagem. Tenta outra vez.');
  } finally {
    btn.disabled = false; btn.textContent = label;
  }
}

function openYearRecap(year, onFinish) {
  markRecapSeen(String(year));
  const r = yearRecap(recapData(), year, { ...recapOpts(), goals: state.data.goals });
  const rows = r.months.map((m) => `<li class="rc-mrow${m.future ? ' future' : ''}" style="--n:${m.idx}">
      <img src="${buttyMonthHero(m.idx, 'face-joy')}" alt="">
      <span class="rc-mname">${esc(m.name.slice(0, 3))}</span>
      <span class="rc-bar"><i style="--w:${Math.round((m.sessions / r.maxSessions) * 100)}%"></i></span>
      <b>${m.future ? '–' : m.sessions}</b>
      <span class="rc-goal" title="${m.goalHit ? 'Meta cumprida' : ''}">${m.goalHit ? '🎯' : m.prs ? '🏋️' : ''}</span>
    </li>`).join('');
  const hl = yearHighlights(r);
  openPanel({
    step: `O teu ${year}`, closeLabel: 'Fechar resumo do ano', onFinish,
    buttons: [{ id: 'rc-ok', label: `Bora para ${year + 1}! 🎉`, primary: true }],
    inner: `<div class="wl-hero bi-hero rc">
      <div class="bi-img-wrap big"><div class="bi-glow" aria-hidden="true"></div><img class="bi-hero-img" src="${buttyMonthFace(11, 'face-laugh')}" alt="Butty"></div>
      <h2 class="wl-h" id="nw-title" tabindex="-1">O teu ano de ${year} 🎆</h2>
      <p class="wl-sub">${r.sessions ? `<b>${r.sessions}</b> ${r.sessions === 1 ? 'treino' : 'treinos'} ao longo do ano. Mês a mês:` : 'A Butty fez as contas do teu ano:'}</p>
      <ul class="rc-months" aria-label="Treinos por mês">${rows}</ul>
      <p class="rc-legend">🎯 meta cumprida · 🏋️ recorde de carga</p>
      ${hl.length ? `<h3 class="rc-h">Pontos altos</h3><ul class="news-list rc-facts">${hl.map((h, i) => `<li style="--n:${i}"><span class="news-em" aria-hidden="true">${h.em}</span><div><b>${esc(h.title)}</b><p>${esc(h.text)}</p></div></li>`).join('')}</ul>` : ''}
      ${opinionHtml(buttyYearOpinion(r), buttyMonthFace(0, 'face-love'))}
    </div>`,
    onOpen: () => { const w = $('welcome').querySelector('.bi-img-wrap'); if (w && r.sessions) { const b = w.getBoundingClientRect(); burst(b.left + b.width / 2, b.top + b.height / 2, 50); popSuccess(); } }
  });
}

// Abre os resumos que estiverem para ver (mês, e no fim do ano também o ano) e depois segue.
function maybeOpenRecaps(next) {
  const key = dueMonthRecap();
  const year = dueYearRecap();
  const showMonth = key && !recapSeen(key) && monthRecap(recapData(), key, recapOpts()).any;
  const showYear = year && !recapSeen(String(year)) && yearRecap(recapData(), year, recapOpts()).any;
  if (showMonth && showYear) openMonthRecap(key, next, { then: () => openYearRecap(year, next) });
  else if (showMonth) openMonthRecap(key, next);
  else if (showYear) openYearRecap(year, next);
  else next();
}

function openButtyIntro(onFinish) {
  const root = $('welcome');
  const appEl = $('app');
  const splashEl2 = $('splash');
  const steps = ['ola', 'xp', 'pronto'];
  let idx = 0, dir = 1;
  const opener = document.activeElement;

  root.hidden = false;
  root.classList.remove('leaving');
  appEl.inert = true; splashEl2.inert = true;
  document.body.classList.add('wl-open');

  const stepBody = (key) => {
    if (key === 'ola') return `
      <div class="wl-hero bi-hero">
        <div class="bi-img-wrap big"><div class="bi-glow" aria-hidden="true"></div><img class="bi-hero-img" src="${BUTTY_IMG('face-wink')}" alt="Butty"></div>
        <h2 class="wl-h" tabindex="-1">Olá, eu sou a Butty! 🦌💗</h2>
        <p class="wl-sub">A partir de agora vou crescer contigo. Quanto mais cuidares de ti, mais feliz eu fico.</p>
      </div>`;
    if (key === 'xp') return `
      <div class="wl-hero bi-hero">
        <div class="bi-img-wrap"><div class="bi-glow" aria-hidden="true"></div><img class="bi-hero-img" src="${BUTTY_IMG('face-laugh')}" alt="Butty"></div>
        <h2 class="wl-h" tabindex="-1">Como é que eu cresço?</h2>
        <p class="wl-sub">Todos os dias que cuidares de ti, eu ganho XP — para sempre.</p>
        <ul class="wl-feats bi-feats">
          <li style="--n:0"><span>${icon('dumbbell', 18)}</span>Faz exercício</li>
          <li style="--n:1"><span>${icon('moon', 18)}</span>Dorme bem (7h+)</li>
          <li style="--n:2"><span>${icon('leaf', 18)}</span>Come bem</li>
          <li style="--n:3"><span>${icon('droplet', 18)}</span>Bebe água</li>
        </ul>
        <p class="wl-sub">Cada um soma XP, sobe o meu nível e desbloqueia uma cara nova minha. Vê o teu progresso sempre que quiseres na aba Início.</p>
      </div>`;
    return `
      <div class="wl-hero wl-done bi-hero">
        <div class="bi-img-wrap big"><div class="bi-glow" aria-hidden="true"></div><img class="bi-hero-img" src="${BUTTY_IMG('face-laugh')}" alt="Butty"></div>
        <h2 class="wl-h" tabindex="-1">Vamos a isto!</h2>
        <p class="wl-sub">Agora é só cuidares das duas. Vamos ao resto do teu plano?</p>
      </div>`;
  };

  root.innerHTML = `
    <div class="wl-bg" aria-hidden="true"><i class="wl-b1"></i><i class="wl-b2"></i><i class="wl-b3"></i></div>
    <div class="wl-panel" role="dialog" aria-modal="true" aria-labelledby="bi-title">
      <div class="wl-top">
        <div class="wl-prog" role="progressbar" aria-valuemin="1" aria-valuemax="${steps.length}" aria-valuenow="1"><i></i></div>
        <div class="wl-step" id="bi-title"></div>
        <button type="button" class="wl-close" id="bi-close" aria-label="Saltar apresentação">${icon('x', 18)}</button>
      </div>
      <div class="wl-stage"><div class="wl-page" id="bi-page"></div></div>
      <div class="wl-nav">
        <button type="button" class="rg-back" id="bi-back">Voltar</button>
        <button type="button" class="save-btn" id="bi-next">Seguinte</button>
      </div>
    </div>`;
  const pageEl2 = root.querySelector('#bi-page');
  const nextBtn = root.querySelector('#bi-next');
  const backBtn = root.querySelector('#bi-back');

  const draw = () => {
    const key = steps[idx];
    pageEl2.className = `wl-page ${dir > 0 ? 'in-next' : 'in-back'}`;
    pageEl2.innerHTML = stepBody(key);
    void pageEl2.offsetWidth;
    root.querySelector('.wl-prog i').style.width = `${((idx + 1) / steps.length) * 100}%`;
    root.querySelector('.wl-prog').setAttribute('aria-valuenow', String(idx + 1));
    root.querySelector('#bi-title').textContent = `${idx + 1}/${steps.length}`;
    backBtn.hidden = idx === 0;
    const last = idx === steps.length - 1;
    nextBtn.textContent = last ? 'Vamos lá!' : key === 'ola' ? 'Conhecer a Butty' : 'Seguinte';
    if (key === 'ola') {
      setTimeout(() => { const w = pageEl2.querySelector('.bi-img-wrap'); if (w) { const r = w.getBoundingClientRect(); sparkle(r.left + r.width / 2, r.top + r.height / 2, 10); } }, 250);
    }
    if (key === 'pronto') {
      setTimeout(() => { const w = pageEl2.querySelector('.bi-img-wrap'); if (w) { const r = w.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, 50); popDone(); } }, 300);
    }
    const h = pageEl2.querySelector('.wl-h');
    if (h) h.focus({ preventScroll: true });
    root.querySelector('.wl-stage').scrollTop = 0;
  };

  const finish = () => {
    document.removeEventListener('keydown', onKey, true);
    root.classList.add('leaving');
    setTimeout(() => {
      root.hidden = true; root.classList.remove('leaving'); root.innerHTML = '';
      appEl.inert = false; splashEl2.inert = false;
      document.body.classList.remove('wl-open');
      if (opener && opener.focus && document.contains(opener)) opener.focus({ preventScroll: true });
      if (onFinish) onFinish();
    }, 380);
  };

  nextBtn.addEventListener('click', () => {
    if (idx === steps.length - 1) { finish(); return; }
    idx++; dir = 1; draw();
  });
  backBtn.addEventListener('click', () => { if (idx === 0) return; idx--; dir = -1; draw(); });
  root.querySelector('#bi-close').addEventListener('click', () => finish());

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); finish(); return; }
    if (e.key !== 'Tab') return;
    const f = [...root.querySelectorAll('button:not([disabled]):not([hidden])')].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener('keydown', onKey, true);
  draw();
}

function startWelcome(mode = 'edit') {
  const pages = mode === 'objective' ? OBJECTIVE_PAGES : mode === 'first' ? WELCOME_PAGES : EDIT_PAGES;
  openWelcome({
    profile: profileOf(), name: displayName(), pages, mode,
    onSave: async ({ objective, plan }) => {
      const data = mode === 'objective' ? { ...profileOf(), objective } : { ...profileOf(), objective, plan };
      delete data.new_account;
      try { await api.setProfile(uid(), state.pin, data); } catch (e) { throw new Error(errorMessage(e.code)); }
      state.data.profile = data;
    },
    onFinish: (result) => {
      if (result !== 'saved') {
        if (profileOf().new_account) { // não volta a perguntar no próximo login
          const data = { ...profileOf() }; delete data.new_account;
          api.setProfile(uid(), state.pin, data).then(() => { state.data.profile = data; }).catch(() => {});
        }
        if (mode === 'first') { state.page = 'inicio'; render(true); }
        return;
      }
      state.allGroups = false;
      state.openExercise = null;
      state.group = 'pernas';
      ensureGroupVisible();
      if (mode === 'first') state.page = 'inicio';
      render(true);
      window.scrollTo(0, 0);
      toast(mode === 'objective' ? 'Objetivo atualizado. O teu treino já mudou!' : 'Plano guardado. Bom treino!');
    }
  });
}

// ---------- Perfil ----------
const profileOf = () => state.data.profile || {};
const displayName = () => profileOf().first_name || state.user.name;
// "@" do perfil: é sempre o nome de utilizador escolhido ao criar a conta, nunca muda com nome/apelido/data de nascimento.
const userHandle = () => state.user.id;
// Objetivo escolhido pela pessoa no perfil; se não escolheu, o da conta. Define as sugestões de alimentação, as mensagens
// e a forma de treinar (repetições, descanso e cardio). Os músculos e o cardio vêm das escolhas das boas-vindas.
const focusOf = () => { const o = profileOf().objective; return o && FOCUS[o] ? o : state.user.focus; };

function paintHeader() {
  const n = displayName();
  $('avatar').textContent = n[0].toUpperCase();
}

function daysIn(y, m) { return new Date(y, m, 0).getDate(); }

function birthSelects(birth) {
  const [by, bm, bd] = birth ? birth.split('-').map(Number) : [0, 0, 0];
  const y0 = new Date().getFullYear();
  const opt = (v, label, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${label}</option>`;
  const days = Array.from({ length: 31 }, (_, i) => opt(i + 1, i + 1, bd)).join('');
  const months = MONTH_NAMES.map((n, i) => opt(i + 1, n, bm)).join('');
  const years = Array.from({ length: 91 }, (_, i) => opt(y0 - 10 - i, y0 - 10 - i, by)).join('');
  return `<div class="form-row">
      <div class="field"><label for="pf-bd">Dia</label><select id="pf-bd"><option value="">–</option>${days}</select></div>
      <div class="field" style="flex:2"><label for="pf-bm">Mês</label><select id="pf-bm"><option value="">–</option>${months}</select></div>
      <div class="field" style="flex:1.3"><label for="pf-by">Ano</label><select id="pf-by"><option value="">–</option>${years}</select></div>
    </div>`;
}

function pregnancyPreview(lmp) {
  const p = pregnancyInfo({ status: 'pregnant', last_period: lmp }, today());
  if (!lmp) return 'Indica o primeiro dia da última menstruação e eu calculo as semanas e a data prevista do parto.';
  if (!p) return 'Confirma a data: tem de ser de hoje ou de um dia passado, e a gravidez tem no máximo 42 semanas.';
  return `<b>${p.weeks} semanas${p.extraDays ? ` e ${p.extraDays} dia${p.extraDays > 1 ? 's' : ''}` : ''}</b> · ${p.tri.label}<br>Data prevista do parto: <b>${fmtDate(p.due)}</b>`;
}

function perfilHeroHtml() {
  const p = profileOf();
  const full = [p.first_name || state.user.name, p.last_name].filter(Boolean).join(' ');
  const age = ageOf(p.birth, today());
  const o = OBJECTIVES[focusOf()] || OBJECTIVES.saude;
  return `<div class="card perfil-hero tilt">
      <div class="ph-glow" aria-hidden="true"></div>
      <div class="avatar big ${state.user.tone}" aria-hidden="true">${esc(displayName()[0].toUpperCase())}</div>
      <div class="ph-text">
        <h2>${esc(full)}</h2>
        <div class="ph-meta">${age !== null ? `${age} anos · ` : ''}@${esc(userHandle())}</div>
        <span class="goal-chip">${icon(o[4], 14)}${esc(o[0])}</span>
      </div>
    </div>`;
}

function planCardHtml() {
  const p = planCfg();
  const o = OBJECTIVES[focusOf()] || OBJECTIVES.saude;
  const chips = (arr, fn, ic) => arr.length ? arr.map((x) => `<span class="plan-chip">${icon(ic, 13)}${esc(fn(x))}</span>`).join('') : '<span class="plan-none">Sem escolhas</span>';
  const open = !!state.showPlanCard;
  const toggleBtn = `<button class="link-btn" data-action="toggle-plan-card">${open ? 'Esconder' : 'Ver'}</button>`;
  if (isGaby()) {
    return `<div class="card" id="plan-card">
      <div class="pm-head"><h2>${icon('target', 18)} O meu objetivo</h2>${toggleBtn}</div>
      ${open ? `
      <p class="diet-note">O teu treino é o plano de 12 semanas definido para ti. O objetivo ajusta as sugestões de alimentação e as mensagens.</p>
      <div class="cy-block"><div class="dd-group-title">${esc(o[0])}</div><p>${esc(o[1])}</p></div>
      <div class="plan-actions"><button class="save-btn alt" data-action="edit-objective">${icon('target', 16)} Alterar objetivo</button></div>` : ''}
    </div>`;
  }
  return `<div class="card" id="plan-card">
      <div class="pm-head"><h2>${icon('sparkles', 18)} O meu plano</h2>${toggleBtn}</div>
      ${open ? `
      <p class="diet-note">${p.done ? 'Estas são as escolhas que deram forma ao teu treino. Podes mudá-las quando quiseres.' : 'Ainda não personalizaste o teu plano. Responde a algumas perguntas e o treino passa a mostrar só o que te interessa.'}</p>
      ${p.done ? `
      <div class="plan-block"><div class="dd-group-title">Objetivo</div><div class="plan-chips"><span class="plan-chip strong">${icon(o[4], 13)}${esc(o[0])}</span></div></div>
      <div class="plan-block"><div class="dd-group-title">Músculos a trabalhar</div><div class="plan-chips">${chips(p.areas, (k) => MUSCLE_LABEL[k], 'dumbbell')}</div></div>
      <div class="plan-block"><div class="dd-group-title">Cardio</div><div class="plan-chips">${chips(p.cardio, cardioLabel, 'activity')}</div></div>
      <div class="plan-block"><div class="dd-group-title">Desportos</div><div class="plan-chips">${chips(p.sports, sportLabel, 'trend')}</div></div>
      <div class="plan-block"><div class="dd-group-title">Frequência</div><div class="plan-chips">${p.days ? `<span class="plan-chip">${icon('calendar', 13)}${p.days} dias por semana</span>` : '<span class="plan-none">Sem escolha</span>'}</div></div>` : ''}
      <div class="cy-block"><div class="dd-group-title">Como o objetivo muda o treino</div><p>${esc(o[2])}</p></div>
      <div class="plan-actions">
        <button class="save-btn" data-action="${p.done ? 'edit-plan' : 'start-plan'}">${icon('sparkles', 16)} ${p.done ? 'Editar escolhas' : 'Personalizar o meu plano'}</button>
        <button class="save-btn alt" data-action="edit-objective">${icon('target', 16)} Alterar objetivo</button>
      </div>` : ''}
    </div>`;
}

function subTabsHtml(page, items) {
  const cur = state.sub[page];
  const idx = Math.max(0, items.findIndex((i) => i[0] === cur));
  return `<div class="seg" role="tablist" style="--cols:${items.length};--i:${idx}">
      <span class="seg-pill" aria-hidden="true"></span>
      ${items.map(([k, label, ic]) => `<button type="button" role="tab" class="seg-btn${k === cur ? ' on' : ''}" aria-selected="${k === cur}" data-action="sub" data-page="${page}" data-sub="${k}">${icon(ic, 16)}${label}</button>`).join('')}
    </div>`;
}
const SUBS = {
  progresso: [['resumo', 'Resumo', 'trend'], ['medicoes', 'Medições', 'activity']],
  alimentacao: [['comida', 'Alimentação', 'leaf'], ['sono', 'Sono', 'moon']]
};

// No Perfil, a Butty mostra só o nível e a barra de progresso dentro do nível.
function buttySummaryHtml() {
  const prog = buttyProgress();
  return `<div class="card butty-summary tilt" data-action="go-page" data-page="inicio" style="${monthStyle(buttyMonth())}">
    <div class="bs-glow" aria-hidden="true"></div>
    <div class="butty-avatar sm"><img class="bs-img" src="${buttyDayImg(prog.cur.img)}" alt="Butty, a mascote">${accHtml()}</div>
    <div class="bs-text">
      <h2>Nível ${prog.level}</h2>
      ${buttyWaveBarHtml(prog.pct, { small: true })}
      <div class="bs-lvl-note">${prog.inLevel}/${prog.needed} sementes para o nível ${prog.level + 1}</div>
    </div>
  </div>`;
}

function renderPerfil() {
  const p = profileOf();
  const c = p.cycle || {};
  const status = c.status || 'cycle';
  const age = ageOf(p.birth, today());
  const sel = (v, cur) => (v === cur ? ' selected' : '');
  pageEl.innerHTML = `
    ${perfilHeroHtml()}
    ${buttySummaryHtml()}
    ${planCardHtml()}
    <div class="card" id="profile-form">
      <h2>${icon('user', 18)} Os meus dados</h2>
      <div class="form-row">
        <div class="field"><label for="pf-first">Nome próprio</label><input type="text" id="pf-first" maxlength="30" autocomplete="given-name" value="${esc(p.first_name || '')}"></div>
        <div class="field"><label for="pf-last">Apelido</label><input type="text" id="pf-last" maxlength="30" autocomplete="family-name" value="${esc(p.last_name || '')}"></div>
      </div>
      <div class="form-row">
        <div class="field"><label for="pf-gender">Género</label>
          <select id="pf-gender"><option value="">Escolher…</option>${GENDERS.map((g) => `<option${sel(g, p.gender)}>${g}</option>`).join('')}</select></div>
        <div class="field"><label for="pf-height">Altura (cm)</label><input type="number" id="pf-height" inputmode="decimal" min="100" max="250" step="any" value="${p.height_cm || ''}"></div>
      </div>
      <div class="field-title">Data de nascimento</div>
      ${birthSelects(p.birth)}
      ${age !== null ? `<p class="diet-note" style="margin-top:-2px">Tens <b>${age} anos</b>.</p>` : ''}
    </div>

    <div class="card" id="cycle-form">
      <h2>${icon('droplet', 18)} Ciclo menstrual</h2>
      <p class="diet-note">Com estes dados, a aba Progresso mostra em que fase do ciclo estás e o que podes esperar em cada dia.</p>
      <div class="form-row">
        <div class="field"><label for="pf-status">Situação</label>
          <select id="pf-status">${STATUSES.map(([k, l]) => `<option value="${k}"${sel(k, status)}>${l}</option>`).join('')}</select></div>
      </div>

      <div id="cy-cycle"${status === 'cycle' ? '' : ' hidden'}>
        <div class="form-row">
          <div class="field"><label for="pf-last-period">Primeiro dia da última menstruação</label><input type="date" id="pf-last-period" max="${today()}" value="${esc(status === 'cycle' ? (c.last_period || '') : '')}"></div>
        </div>
        <div class="form-row">
          <div class="field"><label for="pf-cycle-len">Duração do ciclo (dias)</label><input type="number" id="pf-cycle-len" inputmode="numeric" min="21" max="45" placeholder="28" value="${c.cycle_len || ''}"></div>
          <div class="field"><label for="pf-period-len">Dias de menstruação</label><input type="number" id="pf-period-len" inputmode="numeric" min="2" max="8" placeholder="5" value="${c.period_len || ''}"></div>
        </div>
        <p class="footnote" style="margin-top:-2px">A duração do ciclo conta-se do primeiro dia de uma menstruação ao dia antes da seguinte. O habitual são 21 a 35 dias (28 em média).</p>
        <label class="check"><input type="checkbox" id="pf-hormonal"${c.hormonal ? ' checked' : ''}><span>Uso contraceção hormonal (pílula, DIU hormonal, implante…)</span></label>
        <label class="check"><input type="checkbox" id="pf-irregular"${c.irregular ? ' checked' : ''}><span>O meu ciclo é irregular</span></label>
      </div>

      <div id="cy-pregnant"${status === 'pregnant' ? '' : ' hidden'}>
        <div class="form-row">
          <div class="field"><label for="pf-lmp">Primeiro dia da última menstruação</label><input type="date" id="pf-lmp" max="${today()}" value="${esc(status === 'pregnant' ? (c.last_period || '') : '')}"></div>
        </div>
        <div class="info-box" id="pf-preg-calc">${pregnancyPreview(status === 'pregnant' ? c.last_period : '')}</div>
      </div>

      <div id="cy-none"${status === 'none' ? '' : ' hidden'}>
        <p class="diet-note">Sem problema, não vamos mostrar fases do ciclo. Se a menstruação desapareceu sem ser por menopausa, gravidez ou contraceção, vale a pena falar com o médico.</p>
      </div>

      <button class="save-btn" data-action="save-profile">Guardar perfil</button>
      <div class="saved-flash" id="pf-flash"></div>
      <p class="footnote">Informação geral, não substitui o acompanhamento médico. Os dados ficam guardados só na tua conta.</p>
    </div>`;
}

async function saveProfile(btn) {
  const flash = $('pf-flash');
  const val = (id) => $(id).value.trim();
  const bd = val('pf-bd'), bm = val('pf-bm'), by = val('pf-by');
  let birth = null;
  if (bd || bm || by) {
    if (!(bd && bm && by)) { flash.textContent = 'Completa a data de nascimento (dia, mês e ano) ou deixa tudo em branco.'; return; }
    if (Number(bd) > daysIn(Number(by), Number(bm))) { flash.textContent = 'Essa data de nascimento não existe. Confirma o dia.'; return; }
    birth = `${by}-${pad2(bm)}-${pad2(bd)}`;
  }
  const heightVal = val('pf-height');
  if (heightVal && !(Number(heightVal) >= 100 && Number(heightVal) <= 250)) { flash.textContent = 'Confirma a altura (entre 100 e 250 cm).'; return; }
  const status = $('pf-status').value;
  const cycle = { status };
  if (status === 'cycle') {
    const lp = $('pf-last-period').value;
    const L = val('pf-cycle-len'), P = val('pf-period-len');
    if (lp && lp > today()) { flash.textContent = 'A última menstruação não pode ser no futuro.'; return; }
    if (L && !(Number(L) >= 21 && Number(L) <= 45)) { flash.textContent = 'A duração do ciclo tem de ficar entre 21 e 45 dias.'; return; }
    if (P && !(Number(P) >= 2 && Number(P) <= 8)) { flash.textContent = 'Os dias de menstruação têm de ficar entre 2 e 8.'; return; }
    if (lp) cycle.last_period = lp;
    if (L) cycle.cycle_len = Number(L);
    if (P) cycle.period_len = Number(P);
    cycle.hormonal = $('pf-hormonal').checked;
    cycle.irregular = $('pf-irregular').checked;
  } else if (status === 'pregnant') {
    const lmp = $('pf-lmp').value;
    if (lmp && !pregnancyInfo({ status, last_period: lmp }, today())) { flash.textContent = pregnancyPreview(lmp); return; }
    if (lmp) cycle.last_period = lmp;
  }
  const data = { ...profileOf(), first_name: val('pf-first'), last_name: val('pf-last'), gender: $('pf-gender').value, height_cm: heightVal ? Number(heightVal) : null, birth, cycle };
  btn.disabled = true;
  const [cx, cy] = centerOf(btn);
  try {
    await api.setProfile(uid(), state.pin, data);
    state.data.profile = data;
    state.cycleDay = null;
    paintHeader();
    render();
    flashOk($('pf-flash'), 'Perfil guardado!');
    burst(cx, cy, 28);
    popSuccess();
  } catch (e) {
    btn.disabled = false;
    toast(errorMessage(e.code));
  }
}

async function periodStartedToday(btn) {
  const p = profileOf();
  const data = { ...p, cycle: { ...(p.cycle || {}), status: 'cycle', last_period: today() } };
  btn.disabled = true;
  const [cx, cy] = centerOf(btn);
  try {
    await api.setProfile(uid(), state.pin, data);
    state.data.profile = data;
    state.cycleDay = null;
    state.calMonth = startOfMonth(new Date());
    render();
    burst(cx, cy, 24);
    popSuccess();
  } catch (e) {
    btn.disabled = false;
    toast(errorMessage(e.code));
  }
}

// Cartão do ciclo na aba Progresso
function cycleCardHtml(year, month, key) {
  const c = profileOf().cycle;
  const t = today();
  if (!c) {
    return `<div class="card"><h2>${icon('droplet', 18)} Ciclo menstrual</h2>
      <p class="diet-note">Queres ver em que fase do ciclo estás e o que esperar em cada dia? Preenche o ciclo no teu perfil.</p>
      <button class="dd-toggle" data-action="page" data-page="perfil">Abrir o perfil</button></div>`;
  }
  if (c.status === 'none') return '';
  if (c.status === 'pregnant') {
    const p = pregnancyInfo(c, t);
    if (!p) return `<div class="card"><h2>${icon('droplet', 18)} Gravidez</h2><p class="diet-note">Indica no perfil o primeiro dia da última menstruação para veres as semanas e o que esperar.</p><button class="dd-toggle" data-action="page" data-page="perfil">Abrir o perfil</button></div>`;
    return `<div class="card"><h2>${icon('droplet', 18)} Gravidez</h2>
      <div class="cy-head"><b>${p.weeks} semanas${p.extraDays ? ` e ${p.extraDays} d` : ''}</b><span class="cy-chip" style="--c:#F2A9C4">${p.tri.label}</span></div>
      <p class="diet-note">Data prevista do parto: <b>${fmtDate(p.due)}</b></p>
      <div class="cy-block"><div class="dd-group-title">O que podes esperar</div><ul class="cy-list">${p.tri.expect.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div class="cy-block"><div class="dd-group-title">Treino</div><p>${esc(p.tri.train)}</p></div>
      <div class="cy-block"><div class="dd-group-title">Alimentação</div><p>${esc(p.tri.eat)}</p></div>
      <p class="footnote">Antes de treinar durante a gravidez, confirma sempre com o teu médico ou enfermeiro de saúde materna. Pára e procura ajuda se tiveres dor, tonturas, perdas de sangue ou falta de ar.</p></div>`;
  }
  if (!c.last_period) {
    return `<div class="card"><h2>${icon('droplet', 18)} Ciclo menstrual</h2>
      <p class="diet-note">Falta indicares o primeiro dia da última menstruação.</p>
      <button class="dd-toggle" data-action="page" data-page="perfil">Abrir o perfil</button></div>`;
  }

  const sel = state.cycleDay && state.cycleDay.startsWith(key) ? state.cycleDay : (key === monthKeyOf(new Date()) ? t : `${key}-01`);
  const info = cycleDayInfo(c, sel);
  const startDow = (new Date(year, month, 1).getDay() + 6) % 7;
  const dim = daysIn(year, month + 1);
  let cells = '<div class="cal-day empty"></div>'.repeat(startDow);
  for (let d = 1; d <= dim; d++) {
    const iso = `${key}-${pad2(d)}`;
    const i = cycleDayInfo(c, iso);
    cells += `<button class="cal-day cy-day${iso === t ? ' today' : ''}${iso === sel ? ' sel' : ''}${i.fertile ? ' fertile' : ''}" style="--c:${i.color}" data-action="cycle-day" data-date="${iso}" aria-label="${d}: ${i.label}, dia ${i.n} do ciclo">${d}</button>`;
  }
  const late = key === monthKeyOf(new Date()) ? lateDays(c, t) : 0;
  const dateLabel = `${Number(sel.slice(8))} de ${MONTH_NAMES[Number(sel.slice(5, 7)) - 1].toLowerCase()}`;
  const isToday = sel === t;
  const next = nextPeriod(c, sel);
  const toNext = diffDays(next, sel);
  const dots = Array.from({ length: 5 }, (_, i) => `<span class="${i < info.energy ? 'on' : ''}"></span>`).join('');
  const legend = Object.entries(CYCLE_PHASES).map(([k, ph]) => `<span><i style="background:${ph.color}"></i>${ph.label}</span>`).join('');

  return `<div class="card" id="cycle-card">
    <h2>${icon('droplet', 18)} Ciclo menstrual</h2>
    ${late ? `<div class="cy-alert">Já passaram ${late} dia${late > 1 ? 's' : ''} da data prevista. Os ciclos variam, mas se a menstruação já veio, marca abaixo para acertar as previsões.</div>` : ''}
    <div class="cal-grid cy-grid">${['S','T','Q','Q','S','S','D'].map((x) => `<div class="cal-dow">${x}</div>`).join('')}${cells}</div>
    <div class="cy-legend">${legend}<span><i class="cy-fert"></i>Janela fértil (estimada)</span></div>

    <div class="cy-detail" style="--c:${info.color}">
      <div class="cy-head"><b>${dateLabel}${isToday ? ' (hoje)' : ''}</b><span class="cy-chip" style="--c:${info.color}">${info.label}</span></div>
      <div class="cy-sub">Dia ${info.n} de ${info.L} do ciclo${info.fertile ? ' · janela fértil' : ''}</div>
      ${info.note ? `<p class="cy-note">${esc(info.note)}</p>` : ''}
      <div class="cy-energy"><span>Energia típica</span><div class="cy-dots">${dots}</div></div>
      <p class="diet-note">${esc(info.what)}</p>
      <div class="cy-block"><div class="dd-group-title">O que podes sentir</div><ul class="cy-list">${info.expect.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div class="cy-block"><div class="dd-group-title">Treino</div><p>${esc(info.train)}</p></div>
      <div class="cy-block"><div class="dd-group-title">Alimentação</div><p>${esc(info.eat)}</p></div>
      <div class="cy-block"><div class="dd-group-title">Dica</div><p>${esc(info.tip)}</p></div>
      <p class="cy-next">Próxima menstruação prevista: <b>${fmtDate(next)}</b> (${toNext === 0 ? 'neste dia' : `daqui a ${toNext} dia${toNext > 1 ? 's' : ''}`})</p>
    </div>
    ${c.hormonal ? '<p class="footnote">Com contraceção hormonal, a ovulação e as variações hormonais naturais podem não acontecer. Usa as fases apenas como referência.</p>' : ''}
    ${c.irregular ? '<p class="footnote">Como o teu ciclo é irregular, as datas são só uma estimativa. Marca o início de cada menstruação para acertar as previsões.</p>' : ''}
    <button class="dd-toggle" data-action="period-today">A menstruação começou hoje</button>
    <p class="footnote">Previsões baseadas num ciclo médio e informação geral, que pode variar de pessoa para pessoa e de mês para mês. Não substituem o acompanhamento médico, e não servem como método contracetivo.</p>
  </div>`;
}

// ---------- Progresso (resumo mensal + calendário) ----------
const ringOffset = (n, goal) => (goal ? 100 - Math.min(n / goal, 1) * 100 : 100);

// dias de treino do mês = dias marcados ∪ dias com registos (nunca dias futuros)
function trainedCount(key) {
  const t = today();
  const s = new Set([...state.data.gymDays].filter((d) => d.startsWith(key) && d <= t));
  state.data.logs.forEach((l) => { if (l.date.startsWith(key) && l.date <= t) s.add(l.date); });
  return s.size;
}

// ---------- gráfico donut: % dos exercícios do mês por parte do corpo ----------
const DONUT_COLORS = ['#E8A4BF', '#B79CE0', '#7CCBB0', '#F2B98F', '#8FB8E8', '#D98AA9', '#9C7FC9', '#5FB59A', '#E6C46A', '#B5798E'];

function donutHtml(key) {
  const t = today();
  // cada exercício conta uma vez por dia (várias séries ou registos do mesmo exercício no mesmo dia = 1)
  const seen = new Set();
  const logs = state.data.logs.filter((l) => {
    if (!l.date.startsWith(key) || l.date > t) return false;
    const k = `${l.date}|${l.exercise}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (!logs.length) {
    return `<div class="card donut-card"><h2>Treino por parte do corpo</h2><p class="diet-note">Ainda não há exercícios registados neste mês. Quando registares treinos, vês aqui a percentagem de cada parte do corpo.</p></div>`;
  }
  const counts = new Map();
  logs.forEach((l) => { const g = groupOf(l.exercise); counts.set(g, (counts.get(g) || 0) + 1); });
  const order = groupOrder();
  const rows = [...counts].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([g, n]) => ({ g, n, raw: (n / logs.length) * 100 }));
  // arredonda para inteiros somando sempre 100 (maiores restos)
  rows.forEach((r) => { r.pct = Math.floor(r.raw); });
  let left = 100 - rows.reduce((a, r) => a + r.pct, 0);
  [...rows].sort((a, b) => (b.raw - b.pct) - (a.raw - a.pct)).slice(0, left).forEach((r) => { r.pct += 1; });
  let acc = 0;
  const arcs = rows.map((r, i) => {
    const len = r.raw;
    const seg = `<circle class="donut-seg" style="--i:${i}" cx="50" cy="50" r="38" pathLength="100" stroke="${DONUT_COLORS[i % DONUT_COLORS.length]}" stroke-dasharray="${Math.max(len - 0.8, 0.2)} ${100 - Math.max(len - 0.8, 0.2)}" stroke-dashoffset="${-acc}"><title>${esc(groupLabel(r.g))}: ${r.pct}%</title></circle>`;
    acc += len;
    return seg;
  }).join('');
  const legend = rows.map((r, i) => `<li><span class="dot" style="background:${DONUT_COLORS[i % DONUT_COLORS.length]}"></span><span class="dl-name">${esc(groupLabel(r.g))}</span><b>${r.pct}%</b><em>${r.n} ${r.n === 1 ? 'exercício' : 'exercícios'}</em></li>`).join('');
  return `<div class="card donut-card">
    <h2>Treino por parte do corpo</h2>
    <div class="donut-wrap">
      <div class="donut">
        <svg viewBox="0 0 100 100" role="img" aria-label="Percentagem de exercícios por parte do corpo neste mês"><g transform="rotate(-90 50 50)"><circle class="donut-bg" cx="50" cy="50" r="38"/>${arcs}</g></svg>
      </div>
      <ul class="donut-legend">${legend}</ul>
    </div>
    <p class="footnote">Cada exercício conta uma vez por dia, mesmo que o registes mais do que uma vez nesse dia.</p>
  </div>`;
}

const VERDICT_ICON = { empty: 'sparkles', few: 'leaf', good: 'trend', goal: 'flame' };

// Cargas do dia: uma linha por exercício (com todas as séries juntas), agrupadas por tipo de exercício.
function dayLoadsHtml(logs) {
  const order = groupOrder();
  const groups = new Map();
  for (const l of logs.slice().sort((a, b) => (a.id ?? 0) - (b.id ?? 0))) {
    const gk = groupOf(l.exercise);
    if (!groups.has(gk)) groups.set(gk, new Map());
    const byEx = groups.get(gk);
    if (!byEx.has(l.exercise)) byEx.set(l.exercise, []);
    byEx.get(l.exercise).push(l);
  }
  return order.filter((k) => groups.has(k)).map((k) => `
    <div class="dd-group"><div class="dd-group-title">${esc(groupLabel(k))}</div>
      ${[...groups.get(k)].map(([name, ls]) => `<div class="dd-log"><span>${esc(name)}</span><span class="dd-val">${ls.map(logChips).join('')}</span></div>`).join('')}
    </div>`).join('');
}

function dayDetailHtml(iso) {
  if (!iso) return '<div class="dd-empty">Toca num dia para ver o que fizeste.</div>';
  const logs = state.data.logs.filter((l) => l.date === iso);
  const marked = state.data.gymDays.has(iso) || logs.length > 0;
  const [, m, d] = iso.split('-').map(Number);
  return `
    <div class="dd-head"><b>${d} de ${MONTH_NAMES[m - 1].toLowerCase()}</b><span class="dd-chip${marked ? ' on' : ''}">${marked ? 'Dia de treino' : 'Sem treino'}</span></div>
    ${logs.length ? dayLoadsHtml(logs) : '<div class="dd-empty">Sem registos neste dia.</div>'}
    ${logs.length
      ? '<div class="dd-note">Marcado automaticamente pelos teus registos.</div>'
      : `<button class="dd-toggle" data-action="toggle-day" data-date="${iso}">${marked ? 'Desmarcar dia de treino' : 'Marcar como dia de treino'}</button>`}`;
}

function buttyMonthStats() {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  const daysInM = new Date(y, m + 1, 0).getDate();
  const todayIso = today();
  const sleepMap = new Map(state.data.sleep.map((s) => [s.day, s]));
  const mealMap = new Map(state.data.meals.map((x) => [x.day, x]));
  const waterMap = new Map(state.data.waters.map((x) => [x.day, x]));
  const trainedSet = trainedDaySet();
  let radiant = 0;
  for (let d = 1; d <= daysInM; d++) {
    const iso = `${y}-${pad2(m + 1)}-${pad2(d)}`;
    if (iso > todayIso) break;
    const ex = trainedSet.has(iso);
    const sl = sleepMap.get(iso); const slOk = !!sl && Number(sl.hours) >= 7;
    const me = mealMap.get(iso); const meOk = !!me && Number(me.ate) >= 1;
    const wa = waterMap.get(iso); const waOk = !!wa && wa.ok === true;
    if (ex && slOk && meOk && waOk) radiant++;
  }
  return { radiant };
}

function buttyProgressHtml() {
  const { radiant } = buttyMonthStats();
  const prog = buttyProgress();
  return `<div class="card butty-summary tilt" data-action="go-page" data-page="inicio" style="${monthStyle(buttyMonth())}">
    <div class="bs-glow" aria-hidden="true"></div>
    <div class="butty-avatar sm"><img class="bs-img" src="${buttyDayImg(prog.cur.img)}" alt="Butty, a mascote">${accHtml()}</div>
    <div class="bs-text">
      <h2>Como anda a Butty · Nível ${prog.level}</h2>
      ${buttyWaveBarHtml(prog.pct, { small: true })}
      <p class="diet-note">${radiant > 0 ? `Este mês já houve <b>${radiant}</b> dia${radiant === 1 ? '' : 's'} em pleno (exercício, sono e alimentação em dia), e já tens <b>${prog.xp} sementes</b> ao todo.` : `Ainda não houve nenhum dia em pleno este mês. Tens <b>${prog.xp} sementes</b> ao todo — cada dia soma mais.`}</p>
    </div>
  </div>`;
}

function renderProgresso() {
  const year = state.calMonth.getFullYear(), month = state.calMonth.getMonth();
  const key = `${year}-${pad2(month + 1)}`;
  const t = today();
  const isCurrent = key >= monthKeyOf(new Date());

  if (state.selectedDay && !state.selectedDay.startsWith(key)) state.selectedDay = null;
  if (!state.selectedDay && isCurrent) state.selectedDay = t;

  const goal = goalFor(key);
  const sum = summarize({ logs: state.data.logs, gymDays: state.data.gymDays }, key, goal, t);
  const story = buildStory(sum, { name: displayName(), focus: focusOf() });
  const count = sum.sessions;

  const chips = [`<span class="s-chip">${icon('calendar', 14)}${goal ? `${count}/${goal} treinos` : `${count} ${count === 1 ? 'treino' : 'treinos'}`}</span>`];
  if (sum.minutes > 0) chips.push(`<span class="s-chip">${icon('activity', 14)}${sum.minutes} min de cardio/desporto</span>`);

  const bestGroups = new Map();
  sum.bests.forEach((b) => { const k = groupOf(b.name); if (!bestGroups.has(k)) bestGroups.set(k, []); bestGroups.get(k).push(b); });
  let bestIdx = 0;
  const bestsHtml = sum.bests.length ? `
    <div class="card">
      <h2>Melhor carga de cada exercício</h2>
      ${groupOrder().filter((k) => bestGroups.has(k)).map((k) => `
      <div class="bl-group"><div class="dd-group-title">${esc(groupLabel(k))}</div>
      <div class="hl-list">${bestGroups.get(k).map((b) => `
        <div class="hl-row" style="--k:${bestIdx++}">
          <span class="hl-ico">${icon('star', 16)}</span>
          <span class="hl-name">${esc(b.name)}</span>
          <span class="hl-val"><b>${ptNum(b.weight, 2)} kg × ${b.reps}</b> <em>${fmtShort(b.date)}</em></span>
        </div>`).join('')}</div></div>`).join('')}
    </div>` : '';

  const logDays = new Set(state.data.logs.map((l) => l.date));
  const startDow = (new Date(year, month, 1).getDay() + 6) % 7; // semana começa à segunda
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  let cells = '<div class="cal-day empty"></div>'.repeat(startDow);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${key}-${pad2(d)}`;
    const future = iso > t;
    const done = !future && (state.data.gymDays.has(iso) || logDays.has(iso));
    cells += `<button style="--k:${d}" class="cal-day${done ? ' done' : ''}${iso === t ? ' today' : ''}${iso === state.selectedDay ? ' sel' : ''}${future ? ' future' : ''}" data-action="select-day" data-date="${iso}" aria-pressed="${done}"${future ? ` disabled aria-label="${d}, ainda não chegou"` : ''}>${d}</button>`;
  }

  const showGoalCard = isCurrent && (!goal || state.editingGoal);

  pageEl.innerHTML = `
    ${showGoalCard ? goalCardHtml(key, goal) : ''}
    <div class="card month-nav">
      <button data-action="cal-prev" aria-label="Mês anterior">${icon('chevron-left', 18)}</button>
      <div class="month-label">${MONTH_NAMES[month]} ${year}</div>
      <button data-action="cal-next" aria-label="Mês seguinte"${isCurrent ? ' disabled' : ''}>${icon('chevron-right', 18)}</button>
    </div>

    ${recapButtonsHtml(key, year, isCurrent)}

    <div class="card story tilt ${sum.verdict}">
      <div class="story-head"><span class="story-badge">${icon(VERDICT_ICON[sum.verdict], 22)}</span><h2 class="story-title">${esc(story.title)}</h2></div>
      ${story.lines.map((l) => `<p>${esc(l)}</p>`).join('')}
      <div class="story-chips">${chips.join('')}</div>
      <div class="story-mission">${icon('target', 16)}<span>${esc(story.mission)}</span></div>
    </div>

    ${buttyProgressHtml()}

    <div class="card">
      <div class="cal-summary">
        <div class="ring">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle class="ring-bg" cx="50" cy="50" r="42"/>
            <circle class="ring-fg" id="ring-fg" cx="50" cy="50" r="42" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${ringOffset(count, goal)}"/>
          </svg>
          <div class="ring-num" id="ring-num">${count}</div>
        </div>
        <div>
          <div class="cal-count" id="cal-count">${count} ida${count !== 1 ? 's' : ''} ao ginásio este mês</div>
          <div class="cal-goal">${goal ? `Meta: ${goal} dias de treino` : isCurrent ? 'Ainda sem meta este mês' : 'Sem meta definida neste mês'}${goal && isCurrent ? ' <button class="link-btn" data-action="goal-edit">Alterar</button>' : ''}</div>
        </div>
      </div>
      <div class="cal-grid">
        ${['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d) => `<div class="cal-dow">${d}</div>`).join('')}
        ${cells}
      </div>
      <div class="day-detail" id="day-detail">${dayDetailHtml(state.selectedDay)}</div>
    </div>

    ${cycleCardHtml(year, month, key)}

    ${donutHtml(key)}

    ${bestsHtml}`;
}

// Botões para rever os resumos da Butty de um mês já acabado (ou a acabar) e do ano.
function recapButtonsHtml(key, year, isCurrent) {
  const btns = [];
  if (!isCurrent || dueMonthRecap() === key) btns.push(`<button class="recap-btn" data-action="open-recap" data-key="${key}"><img src="${buttyMonthHero(Number(key.slice(5, 7)) - 1, 'face-love')}" alt=""><span><b>Resumo de ${esc(monthName(key).toLowerCase())}</b><small>O que treinaste e a opinião da Butty</small></span>${icon('chevron-right', 16)}</button>`);
  if (year < new Date().getFullYear() || dueYearRecap() === year) btns.push(`<button class="recap-btn year" data-action="open-year" data-year="${year}"><span class="recap-em" aria-hidden="true">🎆</span><span><b>O teu ano de ${year}</b><small>Resumo mês a mês e pontos altos</small></span>${icon('chevron-right', 16)}</button>`);
  return btns.length ? `<div class="recap-btns">${btns.join('')}</div>` : '';
}

function goalCardHtml(key, goal) {
  const [y, m] = key.split('-').map(Number);
  const dim = daysInMonth(key);
  const first = !goal;
  return `
    <div class="card goal-card${first ? ' first' : ''}" id="goal-card">
      <div class="goal-head"><span class="goal-badge">${icon('target', 20)}</span>
        <div><h2>${first ? `Define a tua meta de ${MONTH_NAMES[m - 1].toLowerCase()}` : `Meta de ${MONTH_NAMES[m - 1].toLowerCase()}`}</h2>
        <p class="goal-sub">${first ? 'Novo mês, nova meta! Quantos dias queres treinar?' : 'Podes ajustar a meta quando quiseres durante o mês.'}</p></div></div>
      <div class="goal-picker">
        <button type="button" class="goal-step" data-action="goal-minus" aria-label="Menos um dia">${icon('minus', 20)}</button>
        <div class="goal-field"><input id="goal-days" type="number" inputmode="numeric" min="1" max="${dim}" value="${goal || 12}" aria-label="Dias de treino este mês"><span>dias</span></div>
        <button type="button" class="goal-step" data-action="goal-plus" aria-label="Mais um dia">${icon('plus', 20)}</button>
      </div>
      <div class="goal-chips">${GOAL_SUGGESTIONS.filter((n) => n <= dim).map((n) => `<button type="button" class="goal-chip-btn" data-action="goal-pick" data-n="${n}">${n}</button>`).join('')}</div>
      <p class="footnote">Dica: 3 treinos por semana são cerca de 12 dias por mês.</p>
      <div class="log-btns">
        <button class="save-btn" data-action="goal-save">${first ? 'Definir meta' : 'Atualizar meta'}</button>
        ${!first ? '<button class="log-cancel" data-action="goal-cancel">Cancelar</button>' : ''}
      </div>
      <div class="saved-flash" id="goal-flash"></div>
    </div>`;
}

async function saveGoal(btn) {
  const key = monthKeyOf(new Date());
  const raw = $('goal-days').value;
  const days = Number(raw);
  const flash = $('goal-flash');
  if (raw === '' || !Number.isInteger(days) || days < 1 || days > daysInMonth(key)) { flash.textContent = `Escolhe um número de dias entre 1 e ${daysInMonth(key)}.`; return; }
  btn.disabled = true;
  const [cx, cy] = centerOf(btn);
  try {
    await api.setGoal(uid(), state.pin, key, days);
    state.editingGoal = false;
    await refreshData();
    render();
    burst(cx, cy, 40);
    popSuccess();
    haptic([12, 40, 12]);
  } catch (e) {
    btn.disabled = false;
    toast(errorMessage(e.code));
  }
}

function stepGoal(delta) {
  const input = $('goal-days');
  const max = daysInMonth(monthKeyOf(new Date()));
  const v = Math.min(max, Math.max(1, (Number(input.value) || 12) + delta));
  input.value = v;
}

function selectDay(el) {
  state.selectedDay = el.dataset.date;
  pageEl.querySelectorAll('.cal-day.sel').forEach((x) => x.classList.remove('sel'));
  el.classList.add('sel');
  $('day-detail').innerHTML = dayDetailHtml(state.selectedDay);
}

async function toggleDay(iso) {
  const had = state.data.gymDays.has(iso);
  if (!had && iso > today()) { toast(errorMessage('future_date')); return; }
  const key = iso.slice(0, 7);
  const before = trainedCount(key);
  const setDay = (on) => { if (on) state.data.gymDays.add(iso); else state.data.gymDays.delete(iso); };
  const celebrate = (on) => {
    const fg = $('ring-fg');
    if (fg) { // anima o anel do valor antigo para o novo
      fg.style.strokeDashoffset = ringOffset(before, goalFor(key));
      void fg.getBoundingClientRect();
      fg.style.strokeDashoffset = ringOffset(trainedCount(key), goalFor(key));
      const n = $('ring-num'); n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump');
    }
    const b = pageEl.querySelector(`.cal-day[data-date="${iso}"]`);
    if (b) { b.classList.add('pop'); if (on) { const [cx, cy] = centerOf(b); burst(cx, cy, 26); } }
  };
  // atualização otimista; reverte se a base de dados recusar
  setDay(!had);
  render();
  celebrate(!had);
  if (!had) { popSuccess(); haptic([10, 30, 10]); }
  try {
    const out = await api.toggleGymDay(uid(), state.pin, iso);
    if (out.on !== !had) { setDay(out.on); render(); }
  } catch (e) {
    setDay(had);
    render();
    toast(errorMessage(e.code));
  }
}

// ---------- navegação e eventos ----------
const PAGES = [
  ['inicio', 'Início', 'home'],
  ['treino', 'Treino', 'dumbbell'],
  ['alimentacao', 'Saúde', 'leaf'],
  ['progresso', 'Progresso', 'trend'],
  ['perfil', 'Perfil', 'deer']
];

function renderNav() {
  const nav = $('nav');
  if (!nav.firstChild) {
    nav.style.setProperty('--tabs', PAGES.length);
    nav.innerHTML = '<div class="tab-indicator"></div>' + PAGES.map(([key, label, ic], i) =>
      `<button class="nav-btn" data-action="page" data-page="${key}" data-pitch="${(0.9 + i * 0.1).toFixed(2)}">${icon(ic, 22)}<span>${label}</span></button>`).join('');
  }
  const idx = PAGES.findIndex((p) => p[0] === state.page);
  nav.style.setProperty('--i', idx);
  nav.querySelectorAll('.nav-btn').forEach((b, i) => {
    b.classList.toggle('active', i === idx);
    b.classList.toggle('dot', PAGES[i][0] === 'progresso' && !!state.user && !goalFor(monthKeyOf(new Date())));
  });
}

// Medições vive dentro de Progresso e de Perfil, como segunda página de cada uma
const RENDERERS = {
  inicio: renderInicio, treino: renderTreino,
  alimentacao: () => { if (state.sub.alimentacao === 'sono') renderSono(); else renderAlimentacao(); pageEl.insertAdjacentHTML('afterbegin', subTabsHtml('alimentacao', SUBS.alimentacao)); },
  progresso: () => { if (state.sub.progresso === 'medicoes') pageEl.innerHTML = medicaoHtml(); else renderProgresso(); pageEl.insertAdjacentHTML('afterbegin', subTabsHtml('progresso', SUBS.progresso)); },
  perfil: renderPerfil
};

function render(fresh = false) {
  renderNav();
  pageEl.classList.toggle('fresh', fresh);
  RENDERERS[state.page]();
  if (fresh) [...pageEl.children].forEach((el, i) => el.style.setProperty('--n', i));
  if (fresh && state.page === 'progresso' && state.sub.progresso === 'resumo') celebrateGoal();
}

// Chuva de confetti (uma vez por mês e por sessão) quando a meta do mês foi batida
function celebrateGoal() {
  const key = monthKeyOf(state.calMonth);
  const goal = goalFor(key);
  if (!goal || trainedCount(key) < goal) return;
  const mark = `celebrado-${uid()}-${key}`;
  try { if (sessionStorage.getItem(mark)) return; sessionStorage.setItem(mark, '1'); } catch { /* ignora */ }
  setTimeout(() => {
    const ring = $('ring-num');
    if (!ring) return;
    const [cx, cy] = centerOf(ring);
    burst(cx, cy, 70);
    popDone();
  }, 700);
}

function scrollToAndFocus(selector) {
  const el = pageEl.querySelector(selector);
  if (!el) return;
  setTimeout(() => { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60);
}

function onClick(ev) {
  const el = ev.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const d = el.dataset;
  switch (d.action) {
    case 'page':
      if (state.page === d.page) return;
      state.page = d.page;
      state.confirm = null;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    case 'go-page':
      state.page = d.page; state.confirm = null;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    case 'sub':
      if (state.sub[d.page] === d.sub) return;
      state.sub[d.page] = d.sub; state.confirm = null; state.editingMeas = null;
      break;
    case 'toggle-groups': state.allGroups = !state.allGroups; state.openExercise = null; ensureGroupVisible(); break;
    case 'home-go': {
      const sug = suggestToday();
      setDayChoice('train');
      state.page = 'treino'; state.openExercise = null;
      if (sug) state.group = sug.key;
      ensureGroupVisible();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    }
    case 'home-rest': saveRestDay(); return;
    case 'bday-party': celebrateBirthday(true); return;
    case 'open-recap': openMonthRecap(d.key); return;
    case 'open-year': openYearRecap(Number(d.year)); return;
    case 'home-goal': setMonthGoal(el); return;
    case 'start-plan': startWelcome('first'); return;
    case 'edit-plan': startWelcome('edit'); return;
    case 'edit-objective': startWelcome('objective'); return;
    case 'group':
      state.group = d.group; state.openExercise = null; state.editingLog = null; state.confirm = null; state.addingExercise = false;
      break;
    case 'week':
      state.week = Number(d.week); state.session = pickDefaultSession(state.week); state.openExercise = null; state.editingLog = null; state.confirm = null;
      break;
    case 'session':
      state.session = d.session; state.openExercise = null; state.editingLog = null; state.confirm = null;
      break;
    case 'toggle-ex': toggleExercise(el); return;
    case 'metric': state.metric = d.metric; break;
    case 'toggle-meanings': state.showMeanings = !state.showMeanings; render(); return;
    case 'cal-prev': state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() - 1, 1); state.selectedDay = null; break;
    case 'cal-next': state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() + 1, 1); state.selectedDay = null; break;
    case 'goal-edit': state.editingGoal = true; render(); scrollToAndFocus('#goal-card'); return;
    case 'goal-cancel': state.editingGoal = false; render(); return;
    case 'goal-minus': stepGoal(-1); return;
    case 'goal-plus': stepGoal(1); return;
    case 'goal-pick': $('goal-days').value = d.n; return;
    case 'goal-save': saveGoal(el); return;
    case 'select-day': selectDay(el); return;
    case 'toggle-day': toggleDay(d.date); return;
    case 'save-log': saveLog(el); return;
    case 'add-set': addSetRow(el); return;
    case 'save-measurement': saveMeasurement(el); return;
    case 'save-sleep': saveSleep(el); return;
    case 'sleep-q': pickSleepQuality(el); return;
    case 'edit-sleep': state.sleepDate = d.day; state.confirm = null; render(); scrollToAndFocus('#sleep-form'); return;
    case 'del-sleep': state.confirm = `sleep:${d.day}`; render(); return;
    case 'save-meal': saveMeal(el); return;
    case 'save-water': saveWater(el); return;
    case 'save-mood': saveMood(el); return;
    case 'save-profile': saveProfile(el); return;
    case 'period-today': periodStartedToday(el); return;
    case 'toggle-plan-card': state.showPlanCard = !state.showPlanCard; render(); return;
    case 'challenge-tab': state.challengeTab = d.tab; render(); return;
    case 'scroll-mood': document.querySelector('.mood-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return;
    case 'cycle-day': state.cycleDay = d.date; render(); return;
    case 'edit-log':
      state.editingLog = Number(d.id); state.openExercise = d.ex; state.confirm = null;
      render(); scrollToAndFocus('.log-box.is-editing'); return;
    case 'cancel-edit': state.editingLog = null; render(); return;
    case 'del-log': state.confirm = `log:${d.id}`; render(); return;
    case 'edit-meas': state.editingMeas = d.date; state.confirm = null; render(); scrollToAndFocus('#meas-form'); return;
    case 'cancel-meas': state.editingMeas = null; render(); return;
    case 'del-meas': state.confirm = `meas:${d.date}`; render(); return;
    case 'add-ex-open': state.addingExercise = 'menu'; render(); scrollToAndFocus('#add-ex-menu'); return;
    case 'add-ex-custom': state.addingExercise = 'custom'; render(); scrollToAndFocus('#add-ex-form'); return;
    case 'add-suggest': addSuggestion(el); return;
    case 'add-ex-cancel': state.addingExercise = false; render(); return;
    case 'hide-ex': state.confirm = d.key; break;
    case 'del-cex': state.confirm = `cex:${d.id}`; render(); return;
    case 'del-no': state.confirm = null; render(); return;
    case 'del-yes': confirmDelete(d.kind, d.id); return;
    case 'rest-start': rest.start(Number(d.sec), d.ex); return;
    default: return;
  }
  render(true); // mudança de secção/grupo/métrica/mês: entrada animada
}

pageEl.addEventListener('submit', (e) => {
  if (e.target.id === 'add-ex-form') { e.preventDefault(); saveCustomExercise(e.target); }
});

pageEl.addEventListener('input', (e) => {
  if (e.target.id === 'pf-lmp') { $('pf-preg-calc').innerHTML = pregnancyPreview(e.target.value); return; }
  if (e.target.id === 'sl-bed' || e.target.id === 'sl-wake') {
    $('sl-calc').innerHTML = sleepCalcText($('sl-bed').value, $('sl-wake').value, null);
    return;
  }
  if (e.target.id !== 'm-weight' || !isGaby()) return;
  const bmi = $('m-bmi');
  const w = Number(e.target.value);
  if (bmi && bmi.value === '') bmi.placeholder = w > 0 ? String(bmiOf(w)) : 'automático';
});

pageEl.addEventListener('change', (e) => {
  if (e.target.id === 'pf-status') {
    ['cycle', 'pregnant', 'none'].forEach((k) => { $(`cy-${k}`).hidden = k !== e.target.value; });
  }
  if (e.target.id === 'sl-date') { state.sleepDate = e.target.value || today(); state.confirm = null; render(); }
  if (e.target.id === 'cx-kind') $('cx-dist-row').hidden = e.target.value !== 'time';
});

// ---------- login ----------
const splashEl = $('splash');
const splashInner = $('splash-inner');
let leaveTimer = 0;

// Vídeos do treino principal da Gabriela, editáveis em plano-principal.json
async function loadMain() {
  try {
    const res = await fetch('plano-principal.json', { cache: 'no-cache' });
    if (!res.ok) return null;
    return (await res.json()).semanas || null;
  } catch { return null; }
}

function showLogin() {
  splashEl.classList.add('pin-mode');
  let last = '';
  try { last = localStorage.getItem(LAST_NUMBER_KEY) || ''; } catch { /* ignora */ }
  splashInner.innerHTML = `<form class="login-box rise" id="login-form" autocomplete="on" novalidate>
    <div class="login-title">Entrar</div>
    <div class="login-sub">Usa o teu nome de utilizador e a tua palavra-passe</div>
    <label class="lf"><span>${icon('user', 15)}Nome de utilizador</span>
      <input id="lg-number" name="username" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="40" placeholder="o teu utilizador" value="${esc(last)}"></label>
    <label class="lf"><span>${icon('lock', 15)}Palavra-passe</span>
      <input id="lg-pass" name="password" type="password" autocomplete="current-password" placeholder="••••"></label>
    <div class="pin-error" id="pin-error" role="alert"></div>
    <button class="save-btn" id="lg-submit" type="submit">Entrar</button>
    <button type="button" class="link-btn rg-login" id="lg-register">Ainda não tens conta? Criar conta</button>
  </form>`;
  const form = $('login-form');
  $('lg-register').addEventListener('click', () => showRegister());
  (last ? $('lg-pass') : $('lg-number')).focus();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const number = $('lg-number').value.trim();
    const pass = $('lg-pass').value;
    const err = $('pin-error');
    if (!number || !pass) { err.textContent = 'Preenche o utilizador e a palavra-passe.'; return; }
    const btn = $('lg-submit');
    btn.disabled = true;
    err.textContent = 'A verificar…';
    try {
      const out = await api.login(number, pass);
      try { localStorage.setItem(LAST_NUMBER_KEY, number); } catch { /* ignora */ }
      await startSession(out.profile, pass);
    } catch (ex) {
      err.textContent = ex.code === 'server'
        ? 'Não foi possível entrar. Se acabaste de atualizar a app, falta correr o ficheiro supabase/atualizar.sql no Supabase.'
        : errorMessage(ex.code);
      form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
      pop(0.55);
      haptic([30, 40, 30]);
      $('lg-pass').value = '';
      btn.disabled = false;
    }
  });
}

// ---------- criar conta própria ----------
function showRegister(inviteCode = '') {
  splashEl.classList.add('pin-mode');
  const reg = { step: 1, code: inviteCode, username: '', password: '', first: '', last: '', gender: '', bd: '', bm: '', by: '', objective: '', weight: '', height: '' };

  const stepHtml = () => {
    if (reg.step === 1) return `
      <div class="login-title">Criar conta</div>
      <div class="login-sub">Passo 1 de 3 · A tua conta</div>
      <label class="lf"><span>${icon('star', 15)}Código de convite</span>
        <input id="rg-code" type="text" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="40" placeholder="o código que recebeste" value="${esc(reg.code)}"></label>
      <label class="lf"><span>${icon('user', 15)}Nome de utilizador</span>
        <input id="rg-user" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="30" placeholder="ex.: ana.silva" value="${esc(reg.username)}"></label>
      <label class="lf"><span>${icon('lock', 15)}Palavra-passe (mínimo 6 caracteres)</span>
        <input id="rg-pass" type="password" autocomplete="new-password" placeholder="••••••" value="${esc(reg.password)}"></label>`;
    if (reg.step === 2) return `
      <div class="login-title">Sobre ti</div>
      <div class="login-sub">Passo 2 de 3 · Podes mudar tudo mais tarde no Perfil</div>
      <label class="lf"><span>Nome próprio</span><input id="rg-first" type="text" autocomplete="given-name" maxlength="30" value="${esc(reg.first)}"></label>
      <label class="lf"><span>Apelido (opcional)</span><input id="rg-last" type="text" autocomplete="family-name" maxlength="30" value="${esc(reg.last)}"></label>
      <label class="lf"><span>Género</span><select id="rg-gender"><option value="">Escolher…</option>${GENDERS.map((g) => `<option${g === reg.gender ? ' selected' : ''}>${g}</option>`).join('')}</select></label>
      <div class="lf"><span>Data de nascimento (opcional)</span>
        <div class="rg-birth">
          <select id="rg-bd" aria-label="Dia"><option value="">Dia</option>${Array.from({ length: 31 }, (_, i) => `<option${String(i + 1) === reg.bd ? ' selected' : ''}>${i + 1}</option>`).join('')}</select>
          <select id="rg-bm" aria-label="Mês"><option value="">Mês</option>${MONTH_NAMES.map((n, i) => `<option value="${i + 1}"${String(i + 1) === reg.bm ? ' selected' : ''}>${n}</option>`).join('')}</select>
          <select id="rg-by" aria-label="Ano"><option value="">Ano</option>${Array.from({ length: 91 }, (_, i) => { const y = new Date().getFullYear() - 10 - i; return `<option${String(y) === reg.by ? ' selected' : ''}>${y}</option>`; }).join('')}</select>
        </div></div>`;
    return `
      <div class="login-title">As tuas medidas</div>
      <div class="login-sub">Passo 3 de 3 · Opcional. A seguir fazemos-te umas perguntas para montar o teu plano</div>
      <div class="lf"><span>Medidas de hoje (opcional)</span>
        <div class="rg-meas">
          <label class="rg-m"><small>Altura (cm)</small><input id="rg-height" inputmode="decimal" value="${esc(reg.height)}"></label>
          <label class="rg-m"><small>Peso (kg)</small><input id="rg-weight" inputmode="decimal" value="${esc(reg.weight)}"></label>
        </div></div>
      <p class="footnote">O resto das tuas medições (gordura, massa muscular, etc.) completas depois dentro da app, na aba Progresso.</p>`;
  };

  const read = () => {
    const v = (id) => { const el = $(id); return el ? el.value.trim() : null; };
    if (reg.step === 1) { reg.code = v('rg-code'); reg.username = v('rg-user'); reg.password = $('rg-pass').value; }
    if (reg.step === 2) { reg.first = v('rg-first'); reg.last = v('rg-last'); reg.gender = v('rg-gender'); reg.bd = v('rg-bd'); reg.bm = v('rg-bm'); reg.by = v('rg-by'); }
    if (reg.step === 3) { reg.weight = v('rg-weight'); reg.height = v('rg-height'); }
  };
  const num = (s) => Number(String(s).replace(',', '.'));

  const check = () => {
    if (reg.step === 1) {
      if (!reg.code) return 'Escreve o código de convite que recebeste.';
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{2,29}$/.test(reg.username)) return errorMessage('invalid_username');
      if (reg.password.length < 6) return errorMessage('weak_password');
    }
    if (reg.step === 2) {
      if (!reg.first) return 'Diz-nos o teu nome próprio.';
      if (reg.bd || reg.bm || reg.by) {
        if (!(reg.bd && reg.bm && reg.by)) return 'Completa a data de nascimento (dia, mês e ano) ou deixa tudo em branco.';
        if (Number(reg.bd) > daysIn(Number(reg.by), Number(reg.bm))) return 'Essa data de nascimento não existe. Confirma o dia.';
      }
    }
    if (reg.step === 3) {
      const rng = [[reg.weight, 20, 400, 'peso'], [reg.height, 100, 250, 'altura']];
      for (const [val, lo, hi, nome] of rng) if (val && !(num(val) >= lo && num(val) <= hi)) return `Confirma o valor de ${nome} (entre ${lo} e ${hi}).`;
    }
    return '';
  };

  const draw = () => {
    splashInner.innerHTML = `<form class="login-box reg-box rise" id="reg-form" novalidate>
      ${stepHtml()}
      <div class="pin-error" id="rg-error" role="alert"></div>
      <div class="rg-actions">
        ${reg.step > 1 ? '<button type="button" class="rg-back" id="rg-back">Voltar</button>' : ''}
        <button class="save-btn" id="rg-next" type="submit">${reg.step === 3 ? 'Criar conta' : 'Seguinte'}</button>
      </div>
      <button type="button" class="link-btn rg-login" id="rg-login">Já tenho conta · Entrar</button>
    </form>`;
    const first = splashInner.querySelector('input, select');
    if (first) first.focus();
    $('rg-login').addEventListener('click', showLogin);
    if (reg.step > 1) $('rg-back').addEventListener('click', () => { read(); reg.step--; draw(); });
    $('reg-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      read();
      const err = $('rg-error');
      const msg = check();
      if (msg) { err.textContent = msg; return; }
      if (reg.step < 3) { reg.step++; draw(); return; }
      const btn = $('rg-next');
      btn.disabled = true;
      err.textContent = 'A criar a tua conta…';
      const profile = { first_name: reg.first, last_name: reg.last, gender: reg.gender, birth: reg.bd ? `${reg.by}-${pad2(reg.bm)}-${pad2(reg.bd)}` : null, height_cm: reg.height ? num(reg.height) : null, new_account: true };
      const meas = {};
      if (reg.weight) meas.weight = num(reg.weight);
      try {
        const out = await api.register(reg.username, reg.password, reg.code, profile, Object.keys(meas).length ? meas : null);
        try { localStorage.setItem(LAST_NUMBER_KEY, reg.username); } catch { /* ignora */ }
        history.replaceState(null, '', location.pathname);
        await startSession(out.profile, reg.password);
        // as páginas de boas-vindas abrem em startSession (conta nova)
      } catch (ex) {
        err.textContent = ex.code === 'server'
          ? 'Não foi possível criar a conta. Falta correr o ficheiro supabase/atualizar-conta-propria.sql no Supabase.'
          : errorMessage(ex.code);
        if (ex.code === 'invalid_code' || ex.code === 'username_taken' || ex.code === 'invalid_username' || ex.code === 'weak_password') { reg.step = 1; setTimeout(() => { draw(); $('rg-error').textContent = errorMessage(ex.code); }, 0); }
        btn.disabled = false;
        pop(0.55);
      }
    });
  };
  draw();
}

async function startSession(profile, pin) {
  const user = { id: profile.id, name: profile.name, focus: profile.focus || 'saude', cardio: profile.cardio || 'bicicleta', tone: toneFor(profile.name) };
  const out = await api.getData(user.id, pin, isStandaloneApp());
  state.user = user;
  state.main = user.focus === 'emagrecimento' ? await loadMain() : null;
  state.pin = pin;
  applyData(out);
  Object.assign(state, {
    page: 'inicio', sub: { progresso: 'resumo', perfil: 'dados', alimentacao: 'comida' }, allGroups: false, restDay: null, group: 'pernas', week: currentWeek(), session: pickDefaultSession(currentWeek()), metric: 'weight', openExercise: null, showMeanings: false,
    calMonth: startOfMonth(new Date()), selectedDay: null, editingLog: null, editingMeas: null, confirm: null,
    addingExercise: false, editingGoal: false, cycleDay: null, sleepDate: null, showPlanCard: false
  });
  try { localStorage.setItem(SESSION_KEY, JSON.stringify({ profile, pin })); } catch { /* ignora */ }

  $('avatar').className = `avatar ${user.tone}`;
  paintHeader();
  $('edition-pill').hidden = !isGaby();
  const outdated = !isDemo && out.version !== 10;
  $('demo-banner').innerHTML = `${icon('alert', 16)}<span>${outdated
    ? 'Há novidades! Falta atualizar a base de dados: corre o ficheiro supabase/atualizar-pwa-ativas.sql no Supabase.'
    : 'Modo demo: os dados ficam só neste dispositivo. Liga o Supabase (ver README) para os guardar online.'}</span>`;
  $('demo-banner').hidden = !(isDemo || outdated);
  $('app').hidden = false;
  render(true);
  window.scrollTo(0, 0);
  const afterNews = () => {
    if (birthdayToday()) setTimeout(() => celebrateBirthday(), 300);
    else if (!outdated && !goalFor(monthKeyOf(new Date()))) setTimeout(() => toast('Novo mês, nova meta! Define-a na aba Progresso.'), 600);
  };

  if (profileOf().new_account && !planCfg().done && !isGaby()) {
    markNewsSeen(); // conta nova: não precisa de ver as novidades
    openButtyIntro(() => startWelcome('first')); // conta nova: conhece a Butty e depois as boas-vindas do plano
  } else if (!newsSeen()) {
    setTimeout(() => openNews(() => maybeOpenRecaps(afterNews)), 500);
  } else setTimeout(() => maybeOpenRecaps(afterNews), 500);
  splashEl.classList.add('leaving');
  clearTimeout(leaveTimer);
  leaveTimer = setTimeout(() => { splashEl.hidden = true; splashEl.classList.remove('leaving'); }, 520);
}

function logout() {
  rest.stop();
  state.user = null;
  state.pin = null;
  try { localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(SESSION_KEY); } catch { /* ignora */ }
  clearTimeout(leaveTimer);
  $('app').hidden = true;
  splashEl.classList.remove('leaving');
  splashEl.hidden = false;
  showLogin();
}

// ---------- som ----------
function paintSound() {
  const b = $('sound-toggle');
  b.innerHTML = icon(isMuted() ? 'volume-off' : 'volume-on', 20);
  b.setAttribute('aria-pressed', String(!isMuted()));
  b.title = isMuted() ? 'Som desligado' : 'Som ligado';
}

// ---------- arranque ----------
pageEl.addEventListener('click', onClick);
$('nav').addEventListener('click', onClick);
$('logout-link').innerHTML = icon('logout', 20);
$('logout-link').addEventListener('click', logout);
$('sound-toggle').addEventListener('click', () => {
  setMuted(!isMuted());
  paintSound();
  if (!isMuted()) pop(1.3);
});
paintSound();

// controlos do temporizador flutuante
$('rt-close').innerHTML = icon('x', 18);
$('rt-close').addEventListener('click', () => rest.stop());
$('rt-add').addEventListener('click', () => rest.add(15));
$('rt-pause').addEventListener('click', () => {
  const paused = $('rt-title').textContent === 'Em pausa';
  if (paused) rest.resume(); else rest.pause();
});

// "pop" em todos os botões (pointerdown = resposta imediata e desbloqueia o áudio no telemóvel)
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled || b.id === 'sound-toggle') return;
  pop(Number(b.dataset.pitch) || 1);
  haptic(6);
}, { passive: true });

// ---------- efeitos visuais ----------
const RIPPLE = '.week-chip, .save-btn, .log-save, .rest-start, .add-ex-btn, .sugg-add, .goal-chip-btn, .group-btn, .arm-btn, .dd-toggle, .metric-btn, .moon-btn, .log-cancel, .add-set';

// pontinhos de luz a subir pelo fundo
(function sparks() {
  const aurora = document.querySelector('.aurora');
  if (!aurora || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < 16; i++) {
    const el = document.createElement('i');
    el.className = 'spark';
    el.style.cssText = `left:${Math.random() * 100}%;--s:${(3 + Math.random() * 5).toFixed(1)}px;--d:${(14 + Math.random() * 16).toFixed(1)}s;--delay:${(-Math.random() * 26).toFixed(1)}s;--dx:${((Math.random() - 0.5) * 120).toFixed(0)}px`;
    aurora.appendChild(el);
  }
})();

// onda de luz e faíscas ao tocar nos botões
document.addEventListener('pointerdown', (e) => {
  const host = e.target.closest(RIPPLE);
  if (host && !host.disabled) {
    const r = host.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2;
    const dot = document.createElement('span');
    dot.className = 'ripple';
    dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    host.appendChild(dot);
    setTimeout(() => dot.remove(), 650);
  }
  const btn = e.target.closest('button');
  if (btn && !btn.disabled) sparkle(e.clientX, e.clientY);
}, { passive: true });

// rasto de brilhos atrás do rato (só com rato) e cartões que acompanham o cursor
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') trail(e.clientX, e.clientY);
  const card = e.target.closest ? e.target.closest('.tilt') : null;
  if (card && e.pointerType === 'mouse') {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--ry', (((e.clientX - r.left) / r.width - 0.5) * 7).toFixed(2) + 'deg');
    card.style.setProperty('--rx', ((0.5 - (e.clientY - r.top) / r.height) * 5).toFixed(2) + 'deg');
  }
}, { passive: true });
pageEl.addEventListener('pointerout', (e) => {
  const card = e.target.closest ? e.target.closest('.tilt') : null;
  if (card && !card.contains(e.relatedTarget)) { card.style.removeProperty('--rx'); card.style.removeProperty('--ry'); }
});

// o fundo mexe-se ligeiramente com o rato / dedo
addEventListener('pointermove', (e) => {
  const s = document.documentElement.style;
  s.setProperty('--mx', (e.clientX / innerWidth - 0.5).toFixed(3));
  s.setProperty('--my', (e.clientY / innerHeight - 0.5).toFixed(3));
}, { passive: true });

(async function init() {
  showLogin();
  if (new URLSearchParams(location.search).get('admin')) { showAdminStats(); return; }
  const invite = new URLSearchParams(location.search).get('convite');
  if (invite) showRegister(invite);
  // mantém a sessão ao recarregar a página (só enquanto o separador estiver aberto)
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (saved && saved.profile && saved.profile.id) await startSession(saved.profile, saved.pin);
  } catch (e) {
    // só termina a sessão se a palavra-passe deixou de servir; sem internet mantém-na para a próxima vez
    if (e && ['invalid_pin', 'not_configured', 'locked'].includes(e.code)) logout();
  }
  setTimeout(showInstallBanner, 1000);
})();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// ---------- instalar como app ----------
// O browser só mostra o seu próprio prompt de instalação em certas condições (e no iOS nunca),
// por isso avisamos nós: banner fixo no topo, fora do browser já instalado como app.
const INSTALL_DISMISSED_KEY = 'pt_install_dismissed';
const INSTALL_RETRY_MS = 15 * 60 * 1000; // se a pessoa ignorar, volta a aparecer 15 min depois
let deferredInstallPrompt = null;
const isStandaloneApp = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOSDevice = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
const isMobileDevice = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

function showInstallBanner() {
  if (isStandaloneApp() || !isMobileDevice() || $('install-banner')) return;
  try {
    const last = Number(localStorage.getItem(INSTALL_DISMISSED_KEY) || 0);
    const wait = INSTALL_RETRY_MS - (Date.now() - last);
    if (last && wait > 0) { setTimeout(showInstallBanner, wait); return; }
  } catch { /* ignora */ }
  const el = document.createElement('div');
  el.id = 'install-banner';
  el.className = 'install-banner rise';
  el.innerHTML = `<span class="ib-text"><b>Hey, sweetie!</b> Instala a app no teu telemóvel!</span>
    <button type="button" class="ib-btn" id="ib-action">Instalar</button>
    <button type="button" class="ib-close" id="ib-close" aria-label="Fechar">${icon('x', 15)}</button>`;
  document.body.prepend(el);
  const dismiss = () => {
    el.remove();
    try { localStorage.setItem(INSTALL_DISMISSED_KEY, String(Date.now())); } catch { /* ignora */ }
    setTimeout(showInstallBanner, INSTALL_RETRY_MS);
  };
  $('ib-close').addEventListener('click', dismiss);
  $('ib-action').addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      dismiss();
      try { await deferredInstallPrompt.prompt(); } catch { /* ignora */ }
      deferredInstallPrompt = null;
    } else {
      toast(isIOSDevice()
        ? 'Toca no ícone de Partilhar e depois em "Adicionar ao Ecrã Principal".'
        : 'Abre o menu do browser e escolhe "Instalar app" ou "Adicionar ao ecrã principal".');
    }
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  showInstallBanner();
});
window.addEventListener('appinstalled', () => {
  try { localStorage.removeItem(INSTALL_DISMISSED_KEY); } catch { /* ignora */ }
  const el = $('install-banner');
  if (el) el.remove();
  fetch('https://abacus.jasoncameron.dev/hit/nijb-planotreino/installs').catch(() => { /* ignora */ });
});

// ---------- estatísticas (acesso reservado) ----------
// Só aparece com ?admin=1 na URL. Pede uma chave (definida no Supabase,
// supabase/estatisticas-admin.sql) e mostra números agregados de todas as contas.
function summarizeNums(arr) {
  const nums = (arr || []).filter((n) => typeof n === 'number' && !Number.isNaN(n));
  if (!nums.length) return null;
  const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
  return { count: nums.length, avg, min: Math.min(...nums), max: Math.max(...nums) };
}

function showAdminStats() {
  splashEl.classList.add('pin-mode');
  splashInner.innerHTML = `<form class="login-box rise" id="admin-form" novalidate>
    <div class="login-title">Estatísticas</div>
    <div class="login-sub">Acesso reservado</div>
    <label class="lf"><span>${icon('lock', 15)}Chave de acesso</span>
      <input id="admin-key" type="password" autocomplete="off" placeholder="••••"></label>
    <div class="pin-error" id="admin-error" role="alert"></div>
    <button class="save-btn" id="admin-submit" type="submit">Ver estatísticas</button>
    <button type="button" class="link-btn rg-login" id="admin-back">Voltar ao login</button>
  </form>`;
  $('admin-back').addEventListener('click', showLogin);
  $('admin-key').focus();
  $('admin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = $('admin-key').value;
    const err = $('admin-error');
    const btn = $('admin-submit');
    btn.disabled = true;
    err.textContent = 'A carregar…';
    try {
      const out = await api.adminStats(key);
      let installs = null;
      try {
        const r = await fetch('https://abacus.jasoncameron.dev/get/nijb-planotreino/installs');
        if (r.ok) installs = (await r.json()).value;
      } catch { /* ignora */ }
      renderAdminStats(out, installs);
    } catch (ex) {
      err.textContent = errorMessage(ex.code);
      btn.disabled = false;
    }
  });
}

const daysSince = (iso) => iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : null;
const fmtTs = (iso) => iso ? new Date(iso).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

function renderAdminStats(out, installs) {
  const line = (label, s, unit) => `<div class="best-line"><span>${esc(label)}</span>
    <b>${s ? `${ptNum(s.avg, 1)} ${unit} <em>(${ptNum(s.min, 1)}–${ptNum(s.max, 1)} ${unit}, n=${s.count})</em>` : 'sem dados'}</b></div>`;
  const counts = (obj) => Object.entries(obj || {}).map(([k, v]) => `<div class="best-line"><span>${esc(k)}</span><b>${v}</b></div>`).join('') || '<p class="footnote">Sem dados.</p>';
  const total = out.total_profiles || 0;
  const pct = (n) => total ? `${ptNum((n / total) * 100, 0)}%` : '—';
  const usage = (label, n) => `<div class="best-line"><span>${esc(label)}</span><b>${pct(n)} <em>(${n ?? 0}/${total})</em></b></div>`;
  const months = Object.entries(out.signups_by_month || {}).sort(([a], [b]) => a.localeCompare(b));
  const conversion = installs != null && total ? `${ptNum((total / installs) * 100, 0)}%` : '—';

  const accounts = (out.accounts || []).map((a) => ({
    ...a,
    inactiveDays: daysSince(a.last_seen),
    installedInactiveDays: daysSince(a.last_standalone_seen)
  }));
  const filters = { days: 30, status: 'all', installedOnly: false, q: '' };

  const isActive = (a) => a.inactiveDays != null && a.inactiveDays <= filters.days;
  const isInstalledActive = (a) => a.installed_pwa && a.installedInactiveDays != null && a.installedInactiveDays <= filters.days;

  function summaryHtml() {
    const activeNow = accounts.filter(isActive).length;
    const installedTotal = accounts.filter((a) => a.installed_pwa).length;
    const installedActiveNow = accounts.filter(isInstalledActive).length;
    return `<div class="best-line"><span>Ativas nos últimos ${filters.days} dias</span><b>${activeNow}/${total}</b></div>
      <div class="best-line"><span>Instalaram a PWA no telemóvel</span><b>${installedTotal}/${total}</b></div>
      <div class="best-line"><span>PWA instalada e ainda ativa (${filters.days}d)</span><b>${installedActiveNow}/${installedTotal}</b></div>`;
  }

  const normSearch = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  function rowsHtml() {
    const q = normSearch(filters.q.trim());
    const filtered = accounts.filter((a) => {
      if (q && !normSearch(a.name).includes(q)) return false;
      if (filters.installedOnly && !a.installed_pwa) return false;
      if (filters.status === 'active' && !isActive(a)) return false;
      if (filters.status === 'inactive' && isActive(a)) return false;
      return true;
    }).sort((x, y) => (y.last_seen || '').localeCompare(x.last_seen || ''));
    if (!filtered.length) return `<tr><td colspan="5" class="footnote">Sem contas para estes filtros.</td></tr>`;
    return filtered.map((a) => {
      const inactiveTag = a.inactiveDays == null ? 'nunca abriu' : a.inactiveDays === 0 ? 'hoje' : `há ${a.inactiveDays}d`;
      const pwaTag = !a.installed_pwa ? '—' : isInstalledActive(a) ? `✅ ativa (há ${a.installedInactiveDays}d)` : `⚠️ parou (há ${a.installedInactiveDays ?? '?'}d)`;
      return `<tr class="${isActive(a) ? '' : 'admin-row-inactive'}">
        <td>${esc(a.name || '—')}</td>
        <td>${fmtTs(a.created_at)}</td>
        <td>${fmtTs(a.last_seen)} <em>(${inactiveTag})</em></td>
        <td>${a.streak ?? 0}</td>
        <td>${pwaTag}</td>
      </tr>`;
    }).join('');
  }

  function renderDynamic() {
    $('admin-summary-dyn').innerHTML = summaryHtml();
    $('admin-accounts-body').innerHTML = rowsHtml();
  }

  splashInner.innerHTML = `<div class="login-box rise admin-stats-box">
    <div class="login-title">Estatísticas</div>
    <div class="best-line"><span>Total de contas</span><b>${total}</b></div>
    <div class="best-line"><span>Instalações da app (PWA)</span><b>${installs ?? '—'}</b></div>
    <div class="best-line"><span>Instalação → conta criada</span><b>${conversion}</b></div>
    <p class="footnote" style="margin-top:14px"><b>Atividade</b></p>
    <label class="lf" style="margin-bottom:8px"><span>Janela de atividade</span>
      <select id="admin-days">
        <option value="7">Últimos 7 dias</option>
        <option value="30" selected>Últimos 30 dias</option>
        <option value="90">Últimos 90 dias</option>
      </select>
    </label>
    <div id="admin-summary-dyn"></div>
    <p class="footnote" style="margin-top:14px"><b>Treino</b></p>
    <div class="best-line"><span>Treinos registados (total)</span><b>${out.total_workouts ?? 0}</b></div>
    <div class="best-line"><span>Dias de treino marcados</span><b>${out.total_gym_days ?? 0}</b></div>
    <p class="footnote" style="margin-top:14px"><b>Usa pelo menos 1 vez</b></p>
    ${usage('Água', out.water_users)}
    ${usage('Sono', out.sleep_users)}
    ${usage('Humor', out.mood_users)}
    ${usage('Refeições', out.meal_users)}
    ${line('Idade média', summarizeNums(out.ages), 'anos')}
    ${line('Peso médio', summarizeNums(out.weights), 'kg')}
    ${line('Altura média', summarizeNums(out.heights), 'cm')}
    <p class="footnote" style="margin-top:14px"><b>Género</b></p>
    ${counts(out.genders)}
    <p class="footnote" style="margin-top:14px"><b>Objetivo</b></p>
    ${counts(out.focus)}
    ${months.length ? `<p class="footnote" style="margin-top:14px"><b>Contas novas por mês</b></p>${months.map(([m, c]) => `<div class="best-line"><span>${esc(m)}</span><b>${c}</b></div>`).join('')}` : ''}

    <p class="footnote" style="margin-top:14px"><b>Contas (lista)</b></p>
    <div class="admin-filters">
      <input id="admin-q" type="search" placeholder="Procurar por nome…" autocomplete="off">
      <div class="admin-filter-btns">
        <button type="button" class="chip-btn active" data-status="all">Todas</button>
        <button type="button" class="chip-btn" data-status="active">Ativas</button>
        <button type="button" class="chip-btn" data-status="inactive">Inativas</button>
      </div>
      <label class="admin-check"><input id="admin-installed-only" type="checkbox"> Só quem instalou a PWA</label>
    </div>
    <div class="admin-table-wrap">
      <table class="admin-table">
        <thead><tr><th>Nome</th><th>Criada</th><th>Vista por último</th><th>Streak</th><th>PWA</th></tr></thead>
        <tbody id="admin-accounts-body"></tbody>
      </table>
    </div>

    <button type="button" class="link-btn rg-login" id="admin-back2">Voltar ao login</button>
  </div>`;

  renderDynamic();
  $('admin-back2').addEventListener('click', showLogin);
  $('admin-days').addEventListener('change', (e) => { filters.days = Number(e.target.value); renderDynamic(); });
  $('admin-q').addEventListener('input', (e) => { filters.q = e.target.value; renderDynamic(); });
  $('admin-installed-only').addEventListener('change', (e) => { filters.installedOnly = e.target.checked; renderDynamic(); });
  splashInner.querySelectorAll('.admin-filter-btns .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      filters.status = btn.dataset.status;
      splashInner.querySelectorAll('.admin-filter-btns .chip-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderDynamic();
    });
  });
}
