import { PUBLIC_GAS_URL } from './config.js';

const DB_CACHE_KEY = 'cpa_public_db_v2';
const STATE_KEY = 'cpa_state_v1';

function createDefaultState() {
  return {
    theme: 'paper', // 'paper' | 'obsidian'
    categoryStats: {
      style: { correct: 0, total: 0 },
      lighting: { correct: 0, total: 0 },
      composition: { correct: 0, total: 0 },
      texture: { correct: 0, total: 0 },
      palette: { correct: 0, total: 0 },
      rendering: { correct: 0, total: 0 }
    },
    wrongBook: {
      blocks: {},
      terms: {}
    },
    daily: {
      lastCompletedDate: '',
      streak: 0,
      bestStreak: 0,
      todayProgress: null
    },
    flashcards: {},
    quizStats: {
      totalAnswered: 0,
      totalScoreSum: 0,
      perfectCount: 0
    },
    savedPrompts: [],
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash'
  };
}

export function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayStr() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function loadUserState() {
  const base = createDefaultState();
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      ...base,
      ...parsed,
      categoryStats: { ...base.categoryStats, ...(parsed.categoryStats || {}) },
      wrongBook: {
        blocks: { ...(parsed.wrongBook?.blocks || {}) },
        terms: { ...(parsed.wrongBook?.terms || {}) }
      },
      daily: { ...base.daily, ...(parsed.daily || {}) },
      flashcards: { ...(parsed.flashcards || {}) },
      quizStats: { ...base.quizStats, ...(parsed.quizStats || {}) },
      savedPrompts: Array.isArray(parsed.savedPrompts) ? parsed.savedPrompts : []
    };
  } catch {
    return base;
  }
}

export function saveUserState(state) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export function resetLearningProgress(state) {
  const fresh = createDefaultState();
  fresh.theme = state.theme;
  fresh.geminiApiKey = state.geminiApiKey;
  fresh.geminiModel = state.geminiModel;
  fresh.savedPrompts = state.savedPrompts;
  saveUserState(fresh);
  return fresh;
}

export function recordCategoryAttempt(state, dimKey, isCorrect) {
  if (!state.categoryStats[dimKey]) {
    state.categoryStats[dimKey] = { correct: 0, total: 0 };
  }
  state.categoryStats[dimKey].total += 1;
  if (isCorrect) {
    state.categoryStats[dimKey].correct += 1;
  }
}

export function recordWrongBlock(state, label) {
  if (!label) return;
  const cur = state.wrongBook.blocks[label] || { misses: 0, lastAt: '' };
  state.wrongBook.blocks[label] = {
    misses: cur.misses + 1,
    lastAt: new Date().toISOString()
  };
}

export function clearWrongBlock(state, label) {
  if (label && state.wrongBook.blocks[label]) {
    delete state.wrongBook.blocks[label];
  }
}

export function recordWrongTerm(state, termKey) {
  if (!termKey) return;
  const cur = state.wrongBook.terms[termKey] || { misses: 0, lastAt: '' };
  state.wrongBook.terms[termKey] = {
    misses: cur.misses + 1,
    lastAt: new Date().toISOString()
  };
}

export function clearWrongTerm(state, termKey) {
  if (termKey && state.wrongBook.terms[termKey]) {
    delete state.wrongBook.terms[termKey];
  }
}

function normalizeDb(raw) {
  const works = Array.isArray(raw?.works) ? raw.works : [];
  const glossary = Array.isArray(raw?.glossary) ? raw.glossary : [];
  const workById = new Map();
  for (const w of works) {
    if (w && w.id) workById.set(w.id, w);
  }
  const termByKey = new Map();
  for (const g of glossary) {
    if (g && g.termKey) termByKey.set(g.termKey, g);
  }

  // Build block index with representative artworks
  const blockCatalog = new Map();
  for (const w of works) {
    for (const b of w.blocks || []) {
      if (!b || !b.label) continue;
      if (!blockCatalog.has(b.label)) {
        blockCatalog.set(b.label, {
          category: b.category,
          label: b.label,
          enTerm: b.enTerm || '',
          count: 0,
          exampleIds: []
        });
      }
      const entry = blockCatalog.get(b.label);
      entry.count += 1;
      if (w.islandId && entry.exampleIds.length < 18 && !entry.exampleIds.includes(w.islandId)) {
        entry.exampleIds.push(w.islandId);
      }
    }
  }

  return {
    schemaVersion: raw?.schemaVersion || 1,
    generatedAt: raw?.generatedAt || '',
    stats: raw?.stats || {
      totalPublicWorks: works.length,
      totalGlossaryTerms: glossary.length,
      modelWinRates: { overall: { total: 0, gemini: 0, chatgpt: 0, both: 0 }, byStyle: {} }
    },
    works,
    glossary,
    workById,
    termByKey,
    blockCatalog
  };
}

function readCachedDb() {
  try {
    const raw = localStorage.getItem(DB_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.works) || parsed.works.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedDb(rawPayload) {
  try {
    localStorage.removeItem('cpa_public_db_v1');
    localStorage.setItem(DB_CACHE_KEY, JSON.stringify(rawPayload));
  } catch {
    // Ignore storage quota issues
  }
}

export async function loadInitialDb() {
  const cached = readCachedDb();
  if (cached) {
    return { db: normalizeDb(cached), source: 'cache' };
  }
  const res = await fetch('./data/public-db.json', { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`無法載入本地資料庫 (${res.status})`);
  }
  const json = await res.json();
  writeCachedDb(json);
  return { db: normalizeDb(json), source: 'snapshot' };
}

export async function fetchLivePublicDb(timeoutMs = 14000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `${PUBLIC_GAS_URL}?action=getPublicLearningDb`;
    // Keep simple GET request with no custom headers to avoid GAS CORS preflight
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`雲端回應異常 (${res.status})`);
    }
    const json = await res.json();
    if (!json || !json.ok || !Array.isArray(json.works) || json.works.length === 0) {
      throw new Error(json?.error || '雲端資料格式無效');
    }
    writeCachedDb(json);
    return normalizeDb(json);
  } finally {
    clearTimeout(timer);
  }
}
