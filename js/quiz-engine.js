import {
  attachImgFallback,
  CATEGORY_MAP,
  getThumbUrl,
  mapBlockCatToDimension,
  mapGlossaryCatToDimension
} from './config.js';
import {
  clearWrongBlock,
  clearWrongTerm,
  getTodayStr,
  getYesterdayStr,
  recordCategoryAttempt,
  recordWrongBlock,
  recordWrongTerm,
  saveUserState
} from './data-store.js';
import {
  escapeHtml,
  formatWhyAnalysisHtml,
  hashString,
  highlightPromptHtml,
  mulberry32,
  shuffleWithRng
} from './utils.js';

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Mask termZh, termEn and core variants inside explanation so A2 never leaks the answer.
 */
export function maskExplanation(explanation, termZh, termEn) {
  let text = String(explanation || '');
  const candidates = new Set();

  for (const raw of [termZh, termEn]) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    candidates.add(clean);
    const noParen = clean.replace(/[（(][^）)]*[）)]/g, '').trim();
    if (noParen.length >= 2) candidates.add(noParen);
    for (const part of clean.split(/[\/／,，、()（）]/)) {
      const p = part.trim();
      if (p.length >= 2 && !/^(and|the|for|with|of|style|mode)$/i.test(p)) {
        candidates.add(p);
      }
    }
  }

  const sorted = [...candidates].sort((a, b) => b.length - a.length);
  for (const cand of sorted) {
    if (cand.length < 2) continue;
    const isAscii = /^[\x00-\x7F]+$/.test(cand);
    const pat = isAscii
      ? new RegExp(`\\b${escapeRegExp(cand)}\\b`, 'gi')
      : new RegExp(escapeRegExp(cand), 'gi');
    text = text.replace(pat, '［＿＿］');
  }
  // Collapse consecutive masks like ［＿＿］ (［＿＿］)
  text = text.replace(/［＿＿］\s*[（(]\s*［＿＿］\s*[）)]/g, '［＿＿］');
  return text;
}

function normalizeAnswerStr(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[\s\-_·.,，。!！?？:：'"「」『』/／]+/g, '')
    .trim();
}

export function checkTypedTermMatch(input, term) {
  const normIn = normalizeAnswerStr(input);
  if (!normIn || normIn.length < 2) return false;
  const targets = [term.termZh, term.termEn]
    .filter(Boolean)
    .flatMap((t) => [t, ...String(t).split(/[\/／,，()（）]/)])
    .map(normalizeAnswerStr)
    .filter((t) => t.length >= 2);

  for (const t of targets) {
    if (normIn === t) return true;
    if (t.length >= 4 && (t.includes(normIn) || normIn.includes(t)) && Math.min(normIn.length, t.length) >= t.length * 0.72) {
      return true;
    }
  }
  return false;
}

function getAllNonArBlocks(db) {
  return [...db.blockCatalog.values()].filter((b) => b.category !== 'aspectRatio');
}

const NEAR_SYNONYM_GROUPS = [
  ['厚塗油畫', '刮刀厚塗肌理'],
  ['透明水彩', '濕式水彩', '濕畫法暈染'],
  ['微距淺景深', '主體特寫構圖'],
  ['極簡主義', '極簡大量留白'],
  ['水墨寫意', '潑墨飛白灑點']
];

function buildA1Question(db, difficulty, rng = Math.random, preferredLabels = null) {
  const minBlocks = 2;
  const maxBlocks = difficulty === 'beginner' ? 4 : 99;
  let pool = db.works.filter((w) => {
    const nonAr = (w.blocks || []).filter((b) => b.category !== 'aspectRatio');
    return w.islandId && nonAr.length >= minBlocks && nonAr.length <= maxBlocks;
  });
  if (pool.length === 0) {
    pool = db.works.filter((w) => w.islandId && (w.blocks || []).some((b) => b.category !== 'aspectRatio'));
  }
  if (preferredLabels && preferredLabels.length > 0) {
    const prefSet = new Set(preferredLabels);
    const filtered = pool.filter((w) =>
      (w.blocks || []).some((b) => b.category !== 'aspectRatio' && prefSet.has(b.label))
    );
    if (filtered.length > 0) pool = filtered;
  }

  const work = pool[Math.floor(rng() * pool.length)];
  const correctBlocks = (work.blocks || []).filter((b) => b.category !== 'aspectRatio');
  const correctSet = new Set(correctBlocks.map((b) => b.label));

  // Avoid placing near-synonym blocks of any correct answer as distractors unless pool is exhausted
  const excludedSynonyms = new Set();
  for (const group of NEAR_SYNONYM_GROUPS) {
    if (group.some((label) => correctSet.has(label))) {
      for (const label of group) {
        if (!correctSet.has(label)) excludedSynonyms.add(label);
      }
    }
  }

  const allBlocks = getAllNonArBlocks(db).filter((b) => !correctSet.has(b.label));
  const safeBlocks = allBlocks.filter((b) => !excludedSynonyms.has(b.label));
  const fallbackBlocks = allBlocks.filter((b) => excludedSynonyms.has(b.label));

  const totalOptions = difficulty === 'beginner' ? Math.max(5, correctBlocks.length + 2) : Math.max(9, correctBlocks.length + 4);
  const distractorCount = Math.min(allBlocks.length, Math.max(2, totalOptions - correctBlocks.length));
  const distractors = [
    ...shuffleWithRng(safeBlocks, rng),
    ...shuffleWithRng(fallbackBlocks, rng)
  ].slice(0, distractorCount);

  const options = shuffleWithRng(
    [
      ...correctBlocks.map((b) => ({ category: b.category, label: b.label, enTerm: b.enTerm, snippet: b.snippet })),
      ...distractors.map((b) => ({ category: b.category, label: b.label, enTerm: b.enTerm, snippet: '' }))
    ],
    rng
  );

  return {
    type: 'a1',
    difficulty,
    work,
    correctLabels: [...correctSet],
    options
  };
}

const GENERIC_SIMILARITY_TOKENS = new Set([
  '風格', '效果', '質感', '技法', '畫風',
  'style', 'effect', 'texture', 'art', 'rendering'
]);

export function extractTermTokens(term) {
  const tokens = new Set();
  for (const raw of [term?.termZh, term?.termEn]) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    for (const part of clean.split(/[/／,，、()（）+＋|]+/)) {
      const norm = part.toLowerCase().replace(/[\s\-_]+/g, '').trim();
      if (norm.length >= 2 && !GENERIC_SIMILARITY_TOKENS.has(norm)) {
        tokens.add(norm);
      }
    }
  }
  return [...tokens];
}

export function areTermsTooSimilar(a, b) {
  if (!a || !b) return false;
  if (a.termKey && b.termKey && a.termKey === b.termKey) return true;
  const tokA = extractTermTokens(a);
  const tokB = extractTermTokens(b);
  for (const ta of tokA) {
    for (const tb of tokB) {
      if (ta === tb) return true;
      if (Math.min(ta.length, tb.length) >= 3 && (ta.includes(tb) || tb.includes(ta))) {
        return true;
      }
    }
  }
  return false;
}

function buildA2Question(db, answerMode, rng = Math.random, preferredTermKeys = null) {
  let pool = db.glossary.filter((g) => String(g.explanation || '').trim().length >= 15);
  if (preferredTermKeys && preferredTermKeys.length > 0) {
    const prefSet = new Set(preferredTermKeys);
    const filtered = pool.filter((g) => prefSet.has(g.termKey));
    if (filtered.length > 0) pool = filtered;
  }
  const target = pool[Math.floor(rng() * pool.length)];

  const sameCat = shuffleWithRng(
    pool.filter((g) => g.termKey !== target.termKey && g.category === target.category),
    rng
  );
  const diffCat = shuffleWithRng(
    pool.filter((g) => g.termKey !== target.termKey && g.category !== target.category),
    rng
  );

  const picked = [target];
  const distractors = [];
  for (const cand of [...sameCat, ...diffCat]) {
    if (distractors.length >= 3) break;
    if (!picked.some((p) => areTermsTooSimilar(p, cand))) {
      picked.push(cand);
      distractors.push(cand);
    }
  }
  if (distractors.length < 3) {
    const pickedKeys = new Set(picked.map((p) => p.termKey));
    for (const cand of [...sameCat, ...diffCat]) {
      if (distractors.length >= 3) break;
      if (!pickedKeys.has(cand.termKey)) {
        pickedKeys.add(cand.termKey);
        distractors.push(cand);
      }
    }
  }

  const options = shuffleWithRng([target, ...distractors], rng);
  const maskedExplanation = maskExplanation(target.explanation, target.termZh, target.termEn);

  return {
    type: 'a2',
    answerMode, // 'choice' | 'typing'
    term: target,
    maskedExplanation,
    options
  };
}

function buildA3Question(db, rng = Math.random) {
  // Prefer curated blocks (richer visual signal) mixed with glossary terms having >=1 public example & >=15 char explanation
  const useBlock = rng() < 0.65;
  if (useBlock) {
    const eligibleBlocks = getAllNonArBlocks(db).filter((b) => {
      const pos = db.works.filter((w) => (w.blocks || []).some((wb) => wb.label === b.label));
      const neg = db.works.filter((w) => !(w.blocks || []).some((wb) => wb.label === b.label));
      return pos.length >= 1 && neg.length >= 3;
    });
    if (eligibleBlocks.length > 0) {
      const blk = eligibleBlocks[Math.floor(rng() * eligibleBlocks.length)];
      const posWorks = db.works.filter((w) => (w.blocks || []).some((wb) => wb.label === blk.label));
      const negWorks = db.works.filter((w) => !(w.blocks || []).some((wb) => wb.label === blk.label));
      const answerWork = posWorks[Math.floor(rng() * posWorks.length)];
      const distractors = shuffleWithRng(negWorks, rng).slice(0, 3);
      const matchedBlock = (answerWork.blocks || []).find((wb) => wb.label === blk.label);
      return {
        type: 'a3',
        kind: 'block',
        promptTitleZh: blk.label,
        promptTitleEn: blk.enTerm,
        categoryLabel: CATEGORY_MAP[blk.category]?.label || '視覺積木',
        dimKey: mapBlockCatToDimension(blk.category),
        hintText: matchedBlock?.snippet ? `提示線索：尋找畫面呈現「${blk.label}」美學特質的作品。` : `請選出真正套用「${blk.label}」技法的畫作。`,
        answerWork,
        snippet: matchedBlock?.snippet || '',
        choices: shuffleWithRng([answerWork, ...distractors], rng)
      };
    }
  }

  const eligibleTerms = db.glossary.filter(
    (g) => Array.isArray(g.exampleIds) && g.exampleIds.length >= 1 && String(g.explanation || '').trim().length >= 12
  );
  const term = eligibleTerms[Math.floor(rng() * eligibleTerms.length)];
  const exSet = new Set(term.exampleIds);
  const posWorks = db.works.filter((w) => exSet.has(w.id));
  const negWorks = db.works.filter((w) => !exSet.has(w.id));
  const answerWork = posWorks[Math.floor(rng() * posWorks.length)] || db.works[0];
  const distractors = shuffleWithRng(negWorks, rng).slice(0, 3);

  return {
    type: 'a3',
    kind: 'term',
    termKey: term.termKey,
    promptTitleZh: term.termZh || term.termEn,
    promptTitleEn: term.termEn || '',
    categoryLabel: term.category || '雙語詞條',
    dimKey: mapGlossaryCatToDimension(term.category),
    hintText: maskExplanation(term.explanation, term.termZh, term.termEn),
    answerWork,
    snippet: term.termZh || term.termEn,
    choices: shuffleWithRng([answerWork, ...distractors], rng)
  };
}

function buildDailyQuestions(db, dateStr) {
  const rng = mulberry32(hashString(`cloudpeak-daily-${dateStr}`));
  const q1 = buildA1Question(db, 'beginner', rng);
  const q2 = buildA1Question(db, 'master', rng);
  const q3 = buildA2Question(db, 'choice', rng);
  const q4 = buildA2Question(db, 'choice', rng);
  const q5 = buildA3Question(db, rng);
  return [q1, q2, q3, q4, q5];
}

export class QuizArenaController {
  constructor({ rootEl, getDb, getState, onStateChanged, onOpenWorkModal, onRemixWork, onAddTermToWorkshop, onGoToTab }) {
    this.rootEl = rootEl;
    this.getDb = getDb;
    this.getState = getState;
    this.onStateChanged = onStateChanged;
    this.onOpenWorkModal = onOpenWorkModal;
    this.onRemixWork = onRemixWork;
    this.onAddTermToWorkshop = onAddTermToWorkshop;
    this.onGoToTab = onGoToTab;

    this.mode = 'daily'; // 'daily' | 'a1' | 'a2' | 'a3' | 'wrongbook'
    this.a1Difficulty = 'beginner'; // 'beginner' | 'master'
    this.a2AnswerMode = 'choice'; // 'choice' | 'typing'
    this.currentQuestion = null;
    this.selectedLabels = new Set();
    this.submittedResult = null;
    this.a2PeekedHint = false;
    this.dailyQuestions = null;
    this.dailyDate = '';
  }

  setMode(mode) {
    this.mode = mode;
    this.nextQuestion();
  }

  ensureDailyProgress() {
    const db = this.getDb();
    const state = this.getState();
    const today = getTodayStr();
    if (this.dailyDate !== today || !this.dailyQuestions) {
      this.dailyDate = today;
      this.dailyQuestions = buildDailyQuestions(db, today);
    }
    if (!state.daily.todayProgress || state.daily.todayProgress.date !== today) {
      state.daily.todayProgress = {
        date: today,
        index: 0,
        scores: [],
        completed: false
      };
      saveUserState(state);
    }
    return state.daily.todayProgress;
  }

  nextQuestion() {
    const db = this.getDb();
    const state = this.getState();
    this.selectedLabels = new Set();
    this.submittedResult = null;
    this.a2PeekedHint = false;

    if (this.mode === 'daily') {
      const prog = this.ensureDailyProgress();
      if (prog.completed) {
        this.currentQuestion = null;
      } else {
        this.currentQuestion = this.dailyQuestions[prog.index] || this.dailyQuestions[0];
      }
    } else if (this.mode === 'a1') {
      this.currentQuestion = buildA1Question(db, this.a1Difficulty);
    } else if (this.mode === 'a2') {
      this.currentQuestion = buildA2Question(db, this.a2AnswerMode);
    } else if (this.mode === 'a3') {
      this.currentQuestion = buildA3Question(db);
    } else if (this.mode === 'wrongbook') {
      const wrongBlockLabels = Object.keys(state.wrongBook.blocks || {}).filter((lbl) => db.blockCatalog.has(lbl));
      const wrongTermKeys = Object.keys(state.wrongBook.terms || {}).filter((k) => db.termByKey.has(k));
      if (wrongBlockLabels.length === 0 && wrongTermKeys.length === 0) {
        this.currentQuestion = null;
      } else if (wrongTermKeys.length > 0 && (wrongBlockLabels.length === 0 || Math.random() < 0.5)) {
        this.currentQuestion = buildA2Question(db, this.a2AnswerMode, Math.random, wrongTermKeys);
        this.currentQuestion.isWrongBookDrill = true;
      } else {
        this.currentQuestion = buildA1Question(db, 'beginner', Math.random, wrongBlockLabels);
        this.currentQuestion.isWrongBookDrill = true;
      }
    }
    this.render();
  }

  submitA1() {
    if (!this.currentQuestion || this.submittedResult) return;
    const q = this.currentQuestion;
    const state = this.getState();

    const correctSet = new Set(q.correctLabels);
    const chosen = [...this.selectedLabels];
    if (chosen.length === 0) return;

    const hits = chosen.filter((l) => correctSet.has(l));
    const falsePos = chosen.filter((l) => !correctSet.has(l));
    const missed = q.correctLabels.filter((l) => !this.selectedLabels.has(l));

    // Precision + recall partial scoring
    const recall = hits.length / Math.max(1, correctSet.size);
    const precision = hits.length / Math.max(1, chosen.length);
    const score = Math.round(((recall * 0.65) + (precision * 0.35)) * 100);
    const isPerfect = missed.length === 0 && falsePos.length === 0;

    // Update category stats & wrong book
    for (const b of q.work.blocks || []) {
      if (b.category === 'aspectRatio') continue;
      const dim = mapBlockCatToDimension(b.category);
      const hit = this.selectedLabels.has(b.label);
      recordCategoryAttempt(state, dim, hit);
      if (hit) {
        if (q.isWrongBookDrill) clearWrongBlock(state, b.label);
      } else {
        recordWrongBlock(state, b.label);
      }
    }
    for (const fp of falsePos) {
      recordWrongBlock(state, fp);
    }

    this.finalizeQuizScore(state, score, isPerfect);
    this.submittedResult = { score, isPerfect, hits, falsePos, missed };
    this.render();
  }

  submitA2Choice(chosenKey) {
    if (!this.currentQuestion || this.submittedResult) return;
    const q = this.currentQuestion;
    const state = this.getState();
    const isCorrect = chosenKey === q.term.termKey;
    const score = isCorrect ? (this.a2PeekedHint ? 85 : 100) : 0;

    const dim = mapGlossaryCatToDimension(q.term.category);
    recordCategoryAttempt(state, dim, isCorrect);
    if (isCorrect) {
      if (q.isWrongBookDrill) clearWrongTerm(state, q.term.termKey);
    } else {
      recordWrongTerm(state, q.term.termKey);
    }

    this.finalizeQuizScore(state, score, isCorrect && !this.a2PeekedHint);
    this.submittedResult = { score, isCorrect, chosenKey };
    this.render();
  }

  submitA2Typing(userInput) {
    if (!this.currentQuestion || this.submittedResult) return;
    const q = this.currentQuestion;
    const state = this.getState();
    const isCorrect = checkTypedTermMatch(userInput, q.term);
    const score = isCorrect ? (this.a2PeekedHint ? 85 : 100) : 0;

    const dim = mapGlossaryCatToDimension(q.term.category);
    recordCategoryAttempt(state, dim, isCorrect);
    if (isCorrect) {
      if (q.isWrongBookDrill) clearWrongTerm(state, q.term.termKey);
    } else {
      recordWrongTerm(state, q.term.termKey);
    }

    this.finalizeQuizScore(state, score, isCorrect && !this.a2PeekedHint);
    this.submittedResult = { score, isCorrect, userInput };
    this.render();
  }

  submitA3(chosenWorkId) {
    if (!this.currentQuestion || this.submittedResult) return;
    const q = this.currentQuestion;
    const state = this.getState();
    const isCorrect = chosenWorkId === q.answerWork.id;
    const score = isCorrect ? 100 : 0;

    recordCategoryAttempt(state, q.dimKey, isCorrect);
    if (!isCorrect) {
      if (q.kind === 'block') recordWrongBlock(state, q.promptTitleZh);
      if (q.kind === 'term' && q.termKey) recordWrongTerm(state, q.termKey);
    }

    this.finalizeQuizScore(state, score, isCorrect);
    this.submittedResult = { score, isCorrect, chosenWorkId };
    this.render();
  }

  finalizeQuizScore(state, score, isPerfect) {
    state.quizStats.totalAnswered += 1;
    state.quizStats.totalScoreSum += score;
    if (isPerfect || score === 100) {
      state.quizStats.perfectCount += 1;
    }

    if (this.mode === 'daily') {
      const prog = this.ensureDailyProgress();
      prog.scores[prog.index] = score;
    }
    saveUserState(state);
    this.onStateChanged();
  }

  advanceDailyOrNext() {
    if (this.mode !== 'daily') {
      this.nextQuestion();
      return;
    }
    const state = this.getState();
    const prog = this.ensureDailyProgress();
    if (prog.index < this.dailyQuestions.length - 1) {
      prog.index += 1;
      saveUserState(state);
      this.nextQuestion();
    } else {
      prog.completed = true;
      const today = getTodayStr();
      const yesterday = getYesterdayStr();
      if (state.daily.lastCompletedDate !== today) {
        if (state.daily.lastCompletedDate === yesterday) {
          state.daily.streak = (state.daily.streak || 0) + 1;
        } else {
          state.daily.streak = 1;
        }
        state.daily.lastCompletedDate = today;
        state.daily.bestStreak = Math.max(state.daily.bestStreak || 0, state.daily.streak);
      }
      saveUserState(state);
      this.onStateChanged();
      this.currentQuestion = null;
      this.render();
    }
  }

  render() {
    const db = this.getDb();
    const state = this.getState();
    const wrongCount =
      Object.keys(state.wrongBook.blocks || {}).filter((lbl) => db.blockCatalog.has(lbl)).length +
      Object.keys(state.wrongBook.terms || {}).filter((k) => db.termByKey.has(k)).length;
    const prog = this.ensureDailyProgress();

    const modeTabs = [
      { id: 'daily', label: '🔥 每日 5 題挑戰', badge: prog.completed ? '已完成' : `${prog.index + 1}/5` },
      { id: 'a1', label: '🖼️ 看圖猜積木 (A1)', badge: '' },
      { id: 'a2', label: '📖 詞條反推 (A2)', badge: '' },
      { id: 'a3', label: '🔍 以詞找圖 (A3)', badge: '' },
      { id: 'wrongbook', label: '🎯 錯題特訓', badge: wrongCount > 0 ? String(wrongCount) : '' }
    ];

    let bodyHtml = '';
    if (this.mode === 'daily' && prog.completed) {
      bodyHtml = this.renderDailyCompleted(prog, state);
    } else if (this.mode === 'wrongbook' && !this.currentQuestion) {
      bodyHtml = `
        <div class="empty-state-card">
          <div class="empty-emoji">🏆</div>
          <h3>錯題本目前清空！</h3>
          <p>太強了！目前沒有待複習的錯題。去玩「看圖猜積木」或「詞條反推」繼續探索吧！</p>
          <button type="button" class="btn btn-primary" data-quiz-mode="a1">前往看圖猜積木</button>
        </div>
      `;
    } else if (this.currentQuestion) {
      if (this.currentQuestion.type === 'a1') bodyHtml = this.renderA1(this.currentQuestion);
      else if (this.currentQuestion.type === 'a2') bodyHtml = this.renderA2(this.currentQuestion, db);
      else if (this.currentQuestion.type === 'a3') bodyHtml = this.renderA3(this.currentQuestion);
    }

    this.rootEl.innerHTML = `
      <div class="quiz-toolbar">
        <div class="mode-pills" role="group" aria-label="測驗模式切換">
          ${modeTabs
            .map(
              (m) => `
            <button type="button" class="mode-pill ${this.mode === m.id ? 'is-active' : ''}" data-quiz-mode="${m.id}">
              <span>${m.label}</span>
              ${m.badge ? `<span class="mini-badge">${escapeHtml(m.badge)}</span>` : ''}
            </button>`
            )
            .join('')}
        </div>
        <div class="quiz-subcontrols">
          ${this.renderSubControls()}
        </div>
      </div>

      ${this.mode === 'daily' ? this.renderDailyProgressBar(prog) : ''}
      <div class="quiz-stage">${bodyHtml}</div>
    `;

    this.bindEvents(db);
  }

  refreshAfterDbSync() {
    this.dailyQuestions = null;
    if (!this.submittedResult) {
      this.nextQuestion();
    } else {
      this.render();
    }
  }

  renderSubControls() {
    if (this.mode === 'a1') {
      return `
        <div class="segmented" role="group" aria-label="A1 難度選擇">
          <button type="button" class="seg-btn ${this.a1Difficulty === 'beginner' ? 'is-active' : ''}" data-a1-diff="beginner">入門 (5選多)</button>
          <button type="button" class="seg-btn ${this.a1Difficulty === 'master' ? 'is-active' : ''}" data-a1-diff="master">大師 (9+選多)</button>
        </div>
      `;
    }
    if (this.mode === 'a2') {
      return `
        <div class="segmented" role="group" aria-label="A2 作答方式">
          <button type="button" class="seg-btn ${this.a2AnswerMode === 'choice' ? 'is-active' : ''}" data-a2-mode="choice">四選一卡片</button>
          <button type="button" class="seg-btn ${this.a2AnswerMode === 'typing' ? 'is-active' : ''}" data-a2-mode="typing">進階手打填空</button>
        </div>
      `;
    }
    return '';
  }

  renderDailyProgressBar(prog) {
    const dots = [0, 1, 2, 3, 4].map((idx) => {
      const s = prog.scores?.[idx];
      let cls = 'daily-dot';
      let txt = String(idx + 1);
      if (s !== undefined) {
        cls += s >= 70 ? ' is-pass' : ' is-miss';
        txt = `${s}`;
      } else if (!prog.completed && idx === prog.index) {
        cls += ' is-current';
      }
      return `<span class="${cls}" title="第 ${idx + 1} 題">${txt}</span>`;
    });
    return `
      <div class="daily-strip">
        <div class="daily-strip-left">
          <strong>🔥 今日美學五連測</strong>
          <span class="muted-text">每天 5 題（看圖猜積木 ×2、詞條反推 ×2、以詞找圖 ×1）</span>
        </div>
        <div class="daily-dots">${dots.join('')}</div>
      </div>
    `;
  }

  renderDailyCompleted(prog, state) {
    const scores = prog.scores || [];
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
    return `
      <div class="daily-complete-card">
        <div class="empty-emoji">🎉</div>
        <h2>今日挑戰圓滿完成！</h2>
        <p class="score-hero">今日平均得分 <strong>${avg}</strong> 分 · 連續挑戰 <strong>${state.daily.streak || 1}</strong> 天</p>
        <div class="daily-score-chips">
          ${scores.map((s, i) => `<span class="score-pill ${s >= 70 ? 'is-good' : 'is-warn'}">第 ${i + 1} 題：${s} 分</span>`).join('')}
        </div>
        <div class="btn-row-center">
          <button type="button" class="btn btn-primary" data-go-tab="stats">📊 查看雷達圖 & 生成成績分享卡</button>
          <button type="button" class="btn btn-secondary" data-quiz-mode="a1">繼續自由練習</button>
        </div>
      </div>
    `;
  }

  renderA1(q) {
    const w = q.work;
    const res = this.submittedResult;
    const correctSet = new Set(q.correctLabels);

    const optionsHtml = q.options
      .map((opt) => {
        const isSelected = this.selectedLabels.has(opt.label);
        const isCorrect = correctSet.has(opt.label);
        let stateCls = '';
        let badge = '';
        if (res) {
          if (isCorrect && isSelected) {
            stateCls = 'is-hit';
            badge = '✅ 命中';
          } else if (isCorrect && !isSelected) {
            stateCls = 'is-missed';
            badge = '⚠️ 漏選';
          } else if (!isCorrect && isSelected) {
            stateCls = 'is-wrong';
            badge = '❌ 誤選';
          } else {
            stateCls = 'is-dim';
          }
        } else if (isSelected) {
          stateCls = 'is-selected';
        }
        const catInfo = CATEGORY_MAP[opt.category] || { icon: '🧩', label: '積木' };
        return `
          <button type="button" class="block-choice-card ${stateCls}" data-a1-opt="${escapeHtml(opt.label)}" ${res ? 'disabled' : ''}>
            <div class="block-choice-top">
              <span class="cat-tag">${catInfo.icon} ${escapeHtml(catInfo.label)}</span>
              ${badge ? `<span class="result-tag">${badge}</span>` : ''}
            </div>
            <div class="block-choice-zh">${escapeHtml(opt.label)}</div>
            <div class="block-choice-en">${escapeHtml(opt.enTerm)}</div>
          </button>
        `;
      })
      .join('');

    const snippets = (w.blocks || []).map((b) => b.snippet).filter(Boolean);

    const lessonHtml = res
      ? `
      <div class="micro-lesson-panel">
        <div class="lesson-score-banner ${res.isPerfect ? 'is-perfect' : res.score >= 60 ? 'is-good' : 'is-warn'}">
          <div>
            <strong>${res.isPerfect ? '🎯 完美拆解！' : res.score >= 60 ? '👏 眼力不錯！' : '💡 再接再厲！'} 本題得分：${res.score} 分</strong>
            <span>（命中 ${res.hits.length}/${q.correctLabels.length} 塊${res.falsePos.length ? `，誤選 ${res.falsePos.length} 塊` : ''}）</span>
          </div>
          <button type="button" class="btn btn-primary" data-quiz-next>${this.mode === 'daily' ? '下一題 →' : '換下一張圖 →'}</button>
        </div>

        <div class="lesson-work-meta">
          <h4>${w.num ? `#${String(w.num).padStart(4, '0')} ` : ''}《${escapeHtml(w.title)}》</h4>
          <div class="btn-row-inline">
            <button type="button" class="btn btn-chip" data-remix-id="${escapeHtml(w.id)}">✨ 用此圖配方去組咒語</button>
            <button type="button" class="btn btn-chip" data-open-work="${escapeHtml(w.id)}">🔎 完整鑑賞</button>
          </div>
        </div>

        <div class="lesson-grid">
          <div class="lesson-box">
            <h5>💡 為什麼這樣下指令？</h5>
            <div class="why-body">${formatWhyAnalysisHtml(w.whyAnalysis)}</div>
          </div>
          <div class="lesson-box">
            <h5>✨ 定稿 Prompt（已高光積木關鍵句）</h5>
            <div class="prompt-highlight-box">${highlightPromptHtml(w.modifiedPrompt, snippets)}</div>
          </div>
        </div>
      </div>
    `
      : `
      <div class="quiz-action-bar">
        <span class="muted-text">已選 <strong>${this.selectedLabels.size}</strong> 塊（本圖共有 <strong>${q.correctLabels.length}</strong> 塊關鍵積木）</span>
        <div class="btn-row-inline">
          <button type="button" class="btn btn-chip" data-quiz-skip>換一題</button>
          <button type="button" class="btn btn-primary" id="submitA1Btn" ${this.selectedLabels.size === 0 ? 'disabled' : ''}>送出拆解答案</button>
        </div>
      </div>
    `;

    return `
      <div class="quiz-a1-layout">
        <div class="quiz-art-panel">
          <div class="art-frame">
            <img id="quizA1Img" src="${getThumbUrl(w.islandId, 900)}" alt="請觀察這張畫作使用的提示詞積木" loading="eager" decoding="async" />
          </div>
          <div class="art-caption">
            <span>請觀察畫風、光影、構圖、色彩與質感，找出用到的 <strong>${q.correctLabels.length}</strong> 個積木</span>
            <button type="button" class="btn-link" data-open-work-img="${escapeHtml(w.islandId)}" ${res ? '' : 'title="提示：作答後即可觀看完整解析"'}>檢視原圖</button>
          </div>
        </div>
        <div class="quiz-options-panel">
          <div class="quiz-question-head">
            <span class="q-pill">${q.isWrongBookDrill ? '🎯 錯題複習' : '🖼️ 看圖猜積木'} · ${q.difficulty === 'beginner' ? '入門' : '大師'}</span>
            <h3>這張畫作中運用了哪些提示詞積木？</h3>
          </div>
          <div class="block-choice-grid">${optionsHtml}</div>
          ${lessonHtml}
        </div>
      </div>
    `;
  }

  renderA2(q, db) {
    const res = this.submittedResult;
    const t = q.term;
    const firstExId = t.exampleIds && t.exampleIds.length > 0 ? t.exampleIds[0] : '';

    let answerAreaHtml = '';
    if (q.answerMode === 'choice') {
      answerAreaHtml = `
        <div class="a2-choice-grid">
          ${q.options
            .map((opt) => {
              let cls = 'term-choice-btn';
              if (res) {
                if (opt.termKey === t.termKey) cls += ' is-hit';
                else if (opt.termKey === res.chosenKey) cls += ' is-wrong';
                else cls += ' is-dim';
              }
              return `
                <button type="button" class="${cls}" data-a2-opt="${escapeHtml(opt.termKey)}" ${res ? 'disabled' : ''}>
                  <span class="term-zh">${escapeHtml(opt.termZh || opt.termEn)}</span>
                  ${opt.termEn ? `<span class="term-en">${escapeHtml(opt.termEn)}</span>` : ''}
                  <span class="term-cat">${escapeHtml(opt.category)}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      `;
    } else {
      answerAreaHtml = `
        <form id="a2TypingForm" class="a2-typing-form">
          <label class="field">
            <span>請輸入對應的中文或英文詞條（如：明暗對照法 或 Chiaroscuro）</span>
            <div class="typing-row">
              <input id="a2TypingInput" type="text" autocomplete="off" placeholder="輸入詞條名稱..." ${res ? 'disabled' : ''} value="${res ? escapeHtml(res.userInput || '') : ''}" />
              ${res ? '' : '<button type="submit" class="btn btn-primary">送出檢查</button>'}
            </div>
          </label>
        </form>
      `;
    }

    const revealHtml = res
      ? `
      <div class="micro-lesson-panel">
        <div class="lesson-score-banner ${res.isCorrect ? 'is-perfect' : 'is-warn'}">
          <div>
            <strong>${res.isCorrect ? '🎯 答對了！' : '📖 正確答案揭曉'}</strong>
            <span>${escapeHtml(t.termZh || t.termEn)}${t.termEn && t.termZh ? `（${escapeHtml(t.termEn)}）` : ''} · ${res.score} 分</span>
          </div>
          <div class="btn-row-inline">
            <button type="button" class="btn btn-chip" data-add-term="${escapeHtml(t.termKey)}">➕ 加入工坊</button>
            <button type="button" class="btn btn-primary" data-quiz-next>${this.mode === 'daily' ? '下一題 →' : '下一題 →'}</button>
          </div>
        </div>
        <div class="lesson-box">
          <h5>完整詞條解說</h5>
          <p>${escapeHtml(t.explanation)}</p>
        </div>
        ${
          t.exampleIds && t.exampleIds.length > 0
            ? `
          <div class="lesson-examples">
            <h5>實作作品範例（點擊可鑑賞細節）</h5>
            <div class="mini-gallery-row">
              ${t.exampleIds
                .slice(0, 4)
                .map((eid) => {
                  const exWork = db.workById.get(eid);
                  return `
                    <button type="button" class="mini-work-thumb" data-open-work="${escapeHtml(eid)}">
                      <img src="${getThumbUrl(eid, 360)}" alt="${escapeHtml(exWork?.title || '作品範例')}" data-island-img="${escapeHtml(eid)}" data-sz="360" loading="lazy" decoding="async" />
                      <span>${escapeHtml(exWork?.title || '查看作品')}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
            : ''
        }
      </div>
    `
      : `
      <div class="quiz-action-bar">
        ${
          firstExId && !this.a2PeekedHint
            ? '<button type="button" class="btn btn-chip" id="a2PeekBtn">👁️ 偷看 1 張實作範例圖（提示）</button>'
            : '<span></span>'
        }
        <button type="button" class="btn btn-chip" data-quiz-skip>換一題</button>
      </div>
      ${
        this.a2PeekedHint && firstExId
          ? `<div class="peek-hint-box"><img src="${getThumbUrl(firstExId, 480)}" alt="提示作品圖" data-island-img="${escapeHtml(firstExId)}" data-sz="480" /><span>實作參考畫面（提示扣 15 分）</span></div>`
          : ''
      }
    `;

    return `
      <div class="quiz-a2-card">
        <div class="quiz-question-head">
          <span class="q-pill">${q.isWrongBookDrill ? '🎯 錯題複習' : '📖 詞條反推測驗'} · 分類：${escapeHtml(t.category || '詞彙')}</span>
          <h3>根據下方雙語活字典的解釋，這是指哪一個提示詞術語？</h3>
        </div>
        <blockquote class="masked-explanation-box">${escapeHtml(q.maskedExplanation)}</blockquote>
        ${answerAreaHtml}
        ${revealHtml}
      </div>
    `;
  }

  renderA3(q) {
    const res = this.submittedResult;
    const cardsHtml = q.choices
      .map((w, idx) => {
        const isAnswer = w.id === q.answerWork.id;
        let cls = 'a3-img-card';
        let badge = `選項 ${idx + 1}`;
        if (res) {
          if (isAnswer) {
            cls += ' is-hit';
            badge = '✅ 正確作品';
          } else if (w.id === res.chosenWorkId) {
            cls += ' is-wrong';
            badge = '❌ 你的選擇';
          } else {
            cls += ' is-dim';
          }
        }
        return `
          <button type="button" class="${cls}" data-a3-opt="${escapeHtml(w.id)}" ${res ? 'disabled' : ''}>
            <div class="a3-thumb-wrap">
              <img src="${getThumbUrl(w.islandId, 520)}" alt="候選畫作 ${idx + 1}" data-island-img="${escapeHtml(w.islandId)}" data-sz="520" loading="lazy" decoding="async" />
              <span class="a3-badge">${badge}</span>
            </div>
            ${res ? `<div class="a3-card-title">${escapeHtml(w.title)}</div>` : ''}
          </button>
        `;
      })
      .join('');

    const revealHtml = res
      ? `
      <div class="micro-lesson-panel">
        <div class="lesson-score-banner ${res.isCorrect ? 'is-perfect' : 'is-warn'}">
          <div>
            <strong>${res.isCorrect ? '🎯 火眼金睛！完全命中！' : '🔍 答案是《' + escapeHtml(q.answerWork.title) + '》'}</strong>
            <span>本題得分：${res.score} 分</span>
          </div>
          <div class="btn-row-inline">
            <button type="button" class="btn btn-chip" data-open-work="${escapeHtml(q.answerWork.id)}">🔎 鑑賞正解作品</button>
            <button type="button" class="btn btn-primary" data-quiz-next>${this.mode === 'daily' ? '下一題 →' : '下一題 →'}</button>
          </div>
        </div>
        <div class="lesson-grid">
          <div class="lesson-box">
            <h5>💡 為什麼這樣下指令？</h5>
            <div class="why-body">${formatWhyAnalysisHtml(q.answerWork.whyAnalysis)}</div>
          </div>
          <div class="lesson-box">
            <h5>✨ 正解定稿 Prompt</h5>
            <div class="prompt-highlight-box">${highlightPromptHtml(q.answerWork.modifiedPrompt, [q.snippet])}</div>
          </div>
        </div>
      </div>
    `
      : `
      <div class="quiz-action-bar">
        <span class="muted-text">請從上方 4 幅畫作中，選出最符合該技法描述的作品</span>
        <button type="button" class="btn btn-chip" data-quiz-skip>換一題</button>
      </div>
    `;

    return `
      <div class="quiz-a3-card">
        <div class="quiz-question-head">
          <span class="q-pill">🔍 以詞找圖 · ${escapeHtml(q.categoryLabel)}</span>
          <h3>請選出真正運用了「${escapeHtml(q.promptTitleZh)}」${q.promptTitleEn ? ` <span class="mono-inline">(${escapeHtml(q.promptTitleEn)})</span>` : ''} 的畫作</h3>
          <p class="hint-text">${escapeHtml(q.hintText)}</p>
        </div>
        <div class="a3-grid">${cardsHtml}</div>
        ${revealHtml}
      </div>
    `;
  }

  bindEvents() {
    // Attach image fallbacks
    const a1Img = this.rootEl.querySelector('#quizA1Img');
    if (a1Img && this.currentQuestion?.work?.islandId) {
      attachImgFallback(a1Img, this.currentQuestion.work.islandId, 900);
    }
    this.rootEl.querySelectorAll('img[data-island-img]').forEach((img) => {
      attachImgFallback(img, img.dataset.islandImg, Number(img.dataset.sz) || 480);
    });

    this.rootEl.querySelectorAll('[data-quiz-mode]').forEach((btn) => {
      btn.addEventListener('click', () => this.setMode(btn.dataset.quizMode));
    });
    this.rootEl.querySelectorAll('[data-a1-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.a1Difficulty = btn.dataset.a1Diff;
        this.nextQuestion();
      });
    });
    this.rootEl.querySelectorAll('[data-a2-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.a2AnswerMode = btn.dataset.a2Mode;
        this.nextQuestion();
      });
    });

    this.rootEl.querySelectorAll('[data-a1-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lbl = btn.dataset.a1Opt;
        if (this.selectedLabels.has(lbl)) this.selectedLabels.delete(lbl);
        else this.selectedLabels.add(lbl);
        this.render();
      });
    });

    const submitA1Btn = this.rootEl.querySelector('#submitA1Btn');
    if (submitA1Btn) submitA1Btn.addEventListener('click', () => this.submitA1());

    this.rootEl.querySelectorAll('[data-a2-opt]').forEach((btn) => {
      btn.addEventListener('click', () => this.submitA2Choice(btn.dataset.a2Opt));
    });

    const a2Form = this.rootEl.querySelector('#a2TypingForm');
    if (a2Form) {
      a2Form.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = this.rootEl.querySelector('#a2TypingInput')?.value || '';
        if (input.trim()) this.submitA2Typing(input);
      });
    }

    const a2PeekBtn = this.rootEl.querySelector('#a2PeekBtn');
    if (a2PeekBtn) {
      a2PeekBtn.addEventListener('click', () => {
        this.a2PeekedHint = true;
        this.render();
      });
    }

    this.rootEl.querySelectorAll('[data-a3-opt]').forEach((btn) => {
      btn.addEventListener('click', () => this.submitA3(btn.dataset.a3Opt));
    });

    this.rootEl.querySelectorAll('[data-quiz-skip]').forEach((btn) => {
      btn.addEventListener('click', () => this.nextQuestion());
    });
    this.rootEl.querySelectorAll('[data-quiz-next]').forEach((btn) => {
      btn.addEventListener('click', () => this.advanceDailyOrNext());
    });
    this.rootEl.querySelectorAll('[data-open-work]').forEach((btn) => {
      btn.addEventListener('click', () => this.onOpenWorkModal(btn.dataset.openWork));
    });
    this.rootEl.querySelectorAll('[data-open-work-img]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.currentQuestion?.work?.id) {
          this.onOpenWorkModal(this.currentQuestion.work.id);
        }
      });
    });
    this.rootEl.querySelectorAll('[data-remix-id]').forEach((btn) => {
      btn.addEventListener('click', () => this.onRemixWork(btn.dataset.remixId));
    });
    this.rootEl.querySelectorAll('[data-add-term]').forEach((btn) => {
      btn.addEventListener('click', () => this.onAddTermToWorkshop(btn.dataset.addTerm));
    });
    this.rootEl.querySelectorAll('[data-go-tab]').forEach((btn) => {
      btn.addEventListener('click', () => this.onGoToTab(btn.dataset.goTab));
    });
  }
}
