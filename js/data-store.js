import { DEFAULT_GEMINI_MODEL, PUBLIC_GAS_URL } from './config.js';

const DB_CACHE_KEY = 'cpa_public_db_v4';
const STATE_KEY = 'cpa_state_v1';

const GLOSSARY_STOPWORDS = new Set([
  '背景', '細節', '特徵', '主體', '風格', '光影', '色彩', '構圖', '解析', '關鍵詞',
  '特殊參數建議', '長寬比', '權重', '解析度', '對比', '質感', '氛圍', '建議',
  '環境與載體', '風格與技法', '光影與色彩', '關於主體', '關於風格', '關於光影',
  '結果', '效果', '作用', '原理', '說明', '重點', '備註', '備注', '範例', '提示',
  '原因', '注意', '小結', '總結', '應用', '優點', '缺點', '功能', '目的', '意義',
  '下一步', '動作', '動作細節', '仰天動作', '回復', '突發事件', '初始狀態',
  '具體的時間安排', '保持一致性', '對應你的圖片', '常見材質', '表情變化',
  '視覺感受', '視覺吼叫', '配色組合', '風格保持', '精靈動作', '精靈反應',
  '音效', '音效結合', '特殊修飾詞解析', '修飾詞解析'
]);

/**
 * Filter out non-term narrative labels, video script timestamps, or AI-chat boilerplate.
 */
export function isValidGlossaryTerm(item) {
  if (!item || typeof item !== 'object') return false;
  const z = String(item.termZh || '').replace(/\s+/g, ' ').trim();
  const e = String(item.termEn || '').replace(/\s+/g, ' ').trim();
  const x = String(item.explanation || '').replace(/\s+/g, ' ').trim();
  if (/^(?:[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF])/.test(z)) return false;
  const zNoBullet = z.replace(/^[•\-\*·▪▫●\s]+/, '').trim();
  const zClean = zNoBullet.replace(/[\(（].*?[\)）]/g, '').replace(/\s+/g, '').trim();
  if (!zNoBullet && !e) return false;
  if (GLOSSARY_STOPWORDS.has(zClean)) return false;
  if (/^[\d\s:\-\.]+$/.test(zClean || e)) return false;
  if (/[（(][^）)]*$/.test(z)) return false;
  if (/^(?:階段|步驟|鏡頭|場景|秒數)\s*\d+/i.test(zNoBullet)) return false;
  if (/^Seconds?\s*\d+/i.test(zNoBullet) || /^Seconds?\s*\d+/i.test(e)) return false;
  if (/(?:您想試試看|你上傳的那|image_0\.png)/i.test(x)) return false;
  if (x.length < 6) return false;
  return true;
}

export function pruneStaleWrongBook(state, db) {
  if (!state?.wrongBook?.terms || !db?.termByKey) return false;
  let changed = false;
  for (const key of Object.keys(state.wrongBook.terms)) {
    if (!db.termByKey.has(key)) {
      delete state.wrongBook.terms[key];
      changed = true;
    }
  }
  if (changed) saveUserState(state);
  return changed;
}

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
    geminiModel: DEFAULT_GEMINI_MODEL,
    geminiModelManual: false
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
    const result = {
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
    if (result.geminiModel === 'gemini-2.5-flash' && !result.geminiModelManual) {
      result.geminiModel = DEFAULT_GEMINI_MODEL;
    }
    return result;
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
  fresh.geminiModelManual = Boolean(state.geminiModelManual);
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

const BLOCK_CONFLICT_RULES = [
  { triggers: ['低飽和粉彩色調', '黑白局部抽色'], drop: '高飽和鮮豔色彩' },
  { triggers: ['明暗對照法'], drop: '柔和漫射光' },
  { triggers: ['微距淺景深'], drop: '廣角全景' }
];

/**
 * Filter out mutually exclusive lower-priority blocks when a stronger signal exists.
 */
export function resolveBlockConflicts(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) return [];
  const labels = new Set(blocks.map((b) => b?.label).filter(Boolean));
  const dropLabels = new Set();
  for (const rule of BLOCK_CONFLICT_RULES) {
    if (rule.triggers.some((t) => labels.has(t))) {
      dropLabels.add(rule.drop);
    }
  }
  if (dropLabels.size === 0) return blocks;
  return blocks.filter((b) => !dropLabels.has(b?.label));
}

function normalizeDb(raw) {
  const rawWorks = Array.isArray(raw?.works) ? raw.works : [];
  const works = rawWorks.map((w) => {
    if (!w) return w;
    const next = { ...w };
    if (Array.isArray(w.blocks)) {
      next.blocks = resolveBlockConflicts(w.blocks);
    }
    if (Array.isArray(w.workTerms)) {
      next.workTerms = w.workTerms.filter(isValidGlossaryTerm);
    }
    return next;
  });
  const glossary = (Array.isArray(raw?.glossary) ? raw.glossary : []).filter(
    (g) => g && g.termKey && isValidGlossaryTerm(g)
  );
  const workById = new Map();
  for (const w of works) {
    if (w && w.id) workById.set(w.id, w);
  }
  const termByKey = new Map();
  for (const g of glossary) {
    termByKey.set(g.termKey, g);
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

  const stats = raw?.stats
    ? { ...raw.stats, totalPublicWorks: works.length, totalGlossaryTerms: glossary.length }
    : {
        totalPublicWorks: works.length,
        totalGlossaryTerms: glossary.length,
        modelWinRates: { overall: { total: 0, gemini: 0, chatgpt: 0, both: 0 }, byStyle: {} }
      };

  return {
    schemaVersion: raw?.schemaVersion || 1,
    generatedAt: raw?.generatedAt || '',
    stats,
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
    localStorage.removeItem('cpa_public_db_v2');
    localStorage.removeItem('cpa_public_db_v3');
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
