import {
  ACADEMY_URL,
  attachImgFallback,
  DEFAULT_GEMINI_MODEL,
  getThumbUrl,
  ISLAND_URL,
  parseAvailableGeminiModels,
  RECOMMENDED_GEMINI_MODELS
} from './config.js';
import {
  fetchLivePublicDb,
  loadInitialDb,
  loadUserState,
  pruneStaleWrongBook,
  resetLearningProgress,
  saveUserState
} from './data-store.js';
import { GlossaryFlashcardsController } from './glossary-flashcards.js';
import { PromptWorkshopController } from './prompt-builder.js';
import { buildAcademyQrSvg, downloadAcademyQrCard } from './qr-share.js';
import { QuizArenaController } from './quiz-engine.js';
import { StatsRadarController } from './stats-radar.js';
import { copyToClipboard, escapeHtml, formatWhyAnalysisHtml, highlightPromptHtml, showToast } from './utils.js';

let db = null;
let state = loadUserState();
let activeTab = 'quiz';

let quizCtrl = null;
let workshopCtrl = null;
let glossaryCtrl = null;
let statsCtrl = null;
let detectedGeminiModels = null;

const CUSTOM_MODEL_VALUE = '__custom__';

function applyTheme(theme) {
  const isDark = theme === 'obsidian';
  document.documentElement.dataset.theme = isDark ? 'obsidian' : 'paper';
  document.body.dataset.theme = isDark ? 'obsidian' : 'paper';

  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  if (metaScheme) metaScheme.content = isDark ? 'dark' : 'light';

  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) metaThemeColor.content = isDark ? '#0d1520' : '#f8f5ef';

  const toggleBtn = document.getElementById('themeToggleBtn');
  if (toggleBtn) {
    toggleBtn.textContent = isDark ? '☀️' : '🌙';
    toggleBtn.title = isDark ? '切換為宣紙藝廊亮色' : '切換為曜石夜讀深色';
    toggleBtn.setAttribute('aria-label', toggleBtn.title);
  }
}

function setupLightDismissFallback() {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const outside = (e, dialog) => {
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };
  document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
      pressedOutside = false;
    });
  });
}

function switchTab(tabId) {
  activeTab = tabId;
  const tabMap = {
    quiz: { btn: 'tabBtnQuiz', panel: 'tabQuiz' },
    glossary: { btn: 'tabBtnGlossary', panel: 'tabGlossary' },
    stats: { btn: 'tabBtnStats', panel: 'tabStats' },
    workshop: { btn: 'tabBtnWorkshop', panel: 'tabWorkshop' }
  };

  for (const [id, ids] of Object.entries(tabMap)) {
    const btn = document.getElementById(ids.btn);
    const panel = document.getElementById(ids.panel);
    const selected = id === tabId;
    if (btn) {
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
      btn.classList.toggle('is-active', selected);
    }
    if (panel) {
      panel.hidden = !selected;
      panel.classList.toggle('is-active', selected);
    }
  }

  if (tabId === 'stats' && statsCtrl) {
    statsCtrl.render();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openWorkModal(workId) {
  const work = db?.workById?.get(workId);
  if (!work) return;
  const dlg = document.getElementById('workModal');
  const titleEl = document.getElementById('workModalTitle');
  const bodyEl = document.getElementById('workModalBody');
  if (!dlg || !bodyEl) return;

  if (titleEl) {
    titleEl.textContent = `${work.num ? `#${String(work.num).padStart(4, '0')} ` : ''}《${work.title}》`;
  }

  const snippets = (work.blocks || []).map((b) => b.snippet).filter(Boolean);
  const nonAr = (work.blocks || []).filter((b) => b.category !== 'aspectRatio');
  const arBlock = (work.blocks || []).find((b) => b.category === 'aspectRatio');

  bodyEl.innerHTML = `
    <div class="work-modal-grid">
      <div class="work-modal-art">
        <img id="modalWorkImg" src="${getThumbUrl(work.islandId, 1100)}" alt="${escapeHtml(work.title)}" />
        <div class="work-modal-actions">
          <button type="button" class="btn btn-primary" id="modalRemixBtn">✨ 用此圖配方去組咒語</button>
          <a class="btn btn-secondary" href="${ISLAND_URL}" target="_blank" rel="noopener noreferrer">前往雲巔美術館 ↗</a>
        </div>
      </div>
      <div class="work-modal-details">
        <div class="modal-block-pills">
          ${nonAr.map((b) => `<span class="cat-badge">${escapeHtml(b.label)} <small>${escapeHtml(b.enTerm)}</small></span>`).join('')}
          ${arBlock ? `<span class="cat-badge">${escapeHtml(arBlock.label)}</span>` : ''}
        </div>

        <div class="lesson-box">
          <div class="panel-head">
            <h5>✨ 定稿 Prompt</h5>
            <button type="button" class="btn btn-chip btn-sm" id="modalCopyPromptBtn">📋 複製 Prompt</button>
          </div>
          <div class="prompt-highlight-box">${highlightPromptHtml(work.modifiedPrompt, snippets)}</div>
        </div>

        <div class="lesson-box">
          <h5>💡 為什麼這樣下指令？</h5>
          <div class="why-body">${formatWhyAnalysisHtml(work.whyAnalysis)}</div>
        </div>

        ${
          work.workTerms && work.workTerms.length > 0
            ? `
          <div class="lesson-box">
            <h5>📖 本圖關鍵雙語詞條</h5>
            <div class="modal-terms-list">
              ${work.workTerms
                .map(
                  (t) =>
                    `<div class="modal-term-item"><strong>${escapeHtml(t.termZh)}${t.termEn ? ` (${escapeHtml(t.termEn)})` : ''}</strong><p>${escapeHtml(t.explanation)}</p></div>`
                )
                .join('')}
            </div>
          </div>
        `
            : ''
        }
      </div>
    </div>
  `;

  const img = bodyEl.querySelector('#modalWorkImg');
  if (img) attachImgFallback(img, work.islandId, 1100);

  bodyEl.querySelector('#modalCopyPromptBtn')?.addEventListener('click', async () => {
    await copyToClipboard(work.modifiedPrompt);
    showToast('已複製定稿 Prompt！');
  });

  bodyEl.querySelector('#modalRemixBtn')?.addEventListener('click', () => {
    dlg.close();
    workshopCtrl.applyWorkRemix(work.id);
    switchTab('workshop');
  });

  dlg.showModal();
}

function updateHeaderBadges() {
  const badge = document.getElementById('dbCountBadge');
  if (badge && db) {
    badge.textContent = `${db.works.length} 件公開畫作 · ${db.glossary.length} 詞條`;
  }
  const streakEl = document.getElementById('headerStreakBadge');
  if (streakEl) {
    streakEl.textContent = `🔥 ${state.daily?.streak || 0} 天`;
  }
}

function setDetectModelsStatus(message, tone = '') {
  const statusEl = document.getElementById('detectModelsStatus');
  if (!statusEl) return;
  statusEl.textContent = message || '';
  statusEl.classList.remove('is-ok', 'is-err');
  if (tone === 'ok') statusEl.classList.add('is-ok');
  else if (tone === 'err') statusEl.classList.add('is-err');
}

function populateGeminiModelSelect(currentModel) {
  const selectEl = document.getElementById('settingsGeminiModelSelect');
  const customInput = document.getElementById('settingsGeminiModelCustom');
  if (!selectEl) return;

  const targetModel = String(currentModel || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
  selectEl.innerHTML = '';

  const appendGroup = (label, items) => {
    if (!items || items.length === 0) return;
    const grp = document.createElement('optgroup');
    grp.label = label;
    for (const item of items) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.label;
      grp.appendChild(opt);
    }
    selectEl.appendChild(grp);
  };

  if (detectedGeminiModels && detectedGeminiModels.length > 0) {
    appendGroup(`✅ 此 API Key 可用模型（共 ${detectedGeminiModels.length} 個）`, detectedGeminiModels);
    const detectedIds = new Set(detectedGeminiModels.map((m) => m.id));
    const extraRecs = RECOMMENDED_GEMINI_MODELS.filter((m) => !detectedIds.has(m.id));
    if (extraRecs.length > 0) {
      appendGroup('📝 其他推薦參考', extraRecs);
    }
  } else {
    appendGroup('🌟 推薦模型', RECOMMENDED_GEMINI_MODELS);
  }

  const customOpt = document.createElement('option');
  customOpt.value = CUSTOM_MODEL_VALUE;
  customOpt.textContent = '✏️ 自訂輸入模型名稱...';
  selectEl.appendChild(customOpt);

  const hasExactOption = [...selectEl.options].some((o) => o.value === targetModel);
  if (hasExactOption) {
    selectEl.value = targetModel;
    if (customInput) {
      customInput.hidden = true;
      customInput.value = '';
    }
  } else {
    selectEl.value = CUSTOM_MODEL_VALUE;
    if (customInput) {
      customInput.hidden = false;
      customInput.value = targetModel;
    }
  }
}

async function detectAvailableGeminiModels() {
  const keyInput = document.getElementById('settingsGeminiKey');
  const selectEl = document.getElementById('settingsGeminiModelSelect');
  const customInput = document.getElementById('settingsGeminiModelCustom');
  const detectBtn = document.getElementById('detectGeminiModelsBtn');
  const apiKey = String(keyInput?.value || '').trim();

  if (!apiKey) {
    setDetectModelsStatus('⚠️ 請先在上方填入您的 Gemini API Key，再點擊偵測。', 'err');
    keyInput?.focus();
    return;
  }

  const currentModel =
    selectEl?.value === CUSTOM_MODEL_VALUE
      ? String(customInput?.value || '').trim() || DEFAULT_GEMINI_MODEL
      : String(selectEl?.value || state.geminiModel || DEFAULT_GEMINI_MODEL).trim();

  if (detectBtn) {
    detectBtn.disabled = true;
    detectBtn.textContent = '⏳ 偵測中...';
  }
  setDetectModelsStatus('正在連線 Gemini API 查詢此 Key 支援的模型清單...');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, { signal: controller.signal });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error?.message || `HTTP ${res.status}`);
    }
    const list = parseAvailableGeminiModels(json?.models);
    if (list.length === 0) {
      throw new Error('找不到支援文字生成的 Gemini 模型');
    }

    detectedGeminiModels = list;
    const isCurrentAvailable = list.some((m) => m.id === currentModel);
    const nextModel = isCurrentAvailable ? currentModel : list[0].id;
    populateGeminiModelSelect(nextModel);

    if (isCurrentAvailable) {
      setDetectModelsStatus(`✅ 偵測完成！找到 ${list.length} 個可用模型，目前選用的 ${nextModel} 確認可用。`, 'ok');
    } else {
      setDetectModelsStatus(
        `✅ 偵測完成！找到 ${list.length} 個可用模型（原 ${currentModel} 未在可用清單中，已自動選取 ${nextModel}，請按「儲存設定」生效）。`,
        'ok'
      );
    }
  } catch (err) {
    const msg = err?.name === 'AbortError' ? '連線逾時' : err?.message || '未知錯誤';
    setDetectModelsStatus(`❌ 偵測失敗：${msg}（仍可使用上方推薦選單或自訂輸入）`, 'err');
  } finally {
    clearTimeout(timer);
    if (detectBtn) {
      detectBtn.disabled = false;
      detectBtn.textContent = '🔄 偵測此 Key 可用模型';
    }
  }
}

function openSettingsModal() {
  const dlg = document.getElementById('settingsModal');
  if (!dlg) return;
  const keyInput = document.getElementById('settingsGeminiKey');
  const syncInfo = document.getElementById('settingsDbSyncInfo');

  if (keyInput) keyInput.value = state.geminiApiKey || '';
  populateGeminiModelSelect(state.geminiModel || DEFAULT_GEMINI_MODEL);
  if (!detectedGeminiModels) {
    setDetectModelsStatus('可從推薦清單挑選，或填入 Key 後點擊「偵測此 Key 可用模型」讀取最新清單。');
  }
  if (syncInfo && db) {
    const dt = db.generatedAt ? new Date(db.generatedAt).toLocaleString('zh-TW') : '內建快照';
    syncInfo.textContent = `${db.works.length} 件作品 / ${db.glossary.length} 詞條（版本時間：${dt}）`;
  }
  dlg.showModal();
}

function openHelpModal() {
  const dlg = document.getElementById('helpModal');
  if (dlg) dlg.showModal();
}

function openQrModal() {
  const dlg = document.getElementById('qrModal');
  if (!dlg) return;
  const container = document.getElementById('qrSvgContainer');
  if (container && !container.hasChildNodes()) {
    container.innerHTML = buildAcademyQrSvg();
  }
  const urlLink = document.getElementById('qrUrlLink');
  if (urlLink) {
    urlLink.href = ACADEMY_URL;
    urlLink.textContent = ACADEMY_URL;
  }
  const shareBtn = document.getElementById('qrNativeShareBtn');
  if (shareBtn) {
    shareBtn.hidden = typeof navigator.share !== 'function';
  }
  dlg.showModal();
}

async function syncFromLiveGas(manual = false) {
  const btn = document.getElementById('syncDbBtn');
  if (btn) btn.disabled = true;
  try {
    const prevStamp = db?.generatedAt || '';
    const prevCount = db?.works?.length || 0;
    const prevGlossaryCount = db?.glossary?.length || 0;
    const liveDb = await fetchLivePublicDb();
    db = liveDb;
    const pruned = pruneStaleWrongBook(state, db);
    updateHeaderBadges();
    const changed =
      liveDb.generatedAt !== prevStamp ||
      liveDb.works.length !== prevCount ||
      liveDb.glossary.length !== prevGlossaryCount ||
      pruned;
    if (changed) {
      quizCtrl?.refreshAfterDbSync();
      workshopCtrl?.render();
      glossaryCtrl?.render();
      if (activeTab === 'stats') statsCtrl?.render();
      showToast(`✨ 已同步最新雲端資料庫（${liveDb.works.length} 作品 / ${liveDb.glossary.length} 詞條）`);
    } else if (manual) {
      showToast(`✅ 資料庫已是最新（${liveDb.works.length} 作品 / ${liveDb.glossary.length} 詞條）`);
    }
  } catch (err) {
    if (manual) {
      showToast(`⚠️ 雲端同步暫時無法連線（目前使用離線快照）：${err.message}`);
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function init() {
  applyTheme(state.theme);
  setupLightDismissFallback();

  // Bind dialog close buttons
  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dlg = document.getElementById(btn.dataset.closeDialog);
      if (dlg) dlg.close();
    });
  });

  // Tab navigation
  document.querySelectorAll('[data-nav-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.navTab));
  });

  // Theme toggle
  document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
    state.theme = state.theme === 'obsidian' ? 'paper' : 'obsidian';
    saveUserState(state);
    applyTheme(state.theme);
    if (activeTab === 'stats') statsCtrl?.render();
  });

  // Help & QR Share modals
  document.getElementById('helpBtn')?.addEventListener('click', openHelpModal);
  document.getElementById('qrShareBtn')?.addEventListener('click', openQrModal);
  document.querySelectorAll('[data-open-help]').forEach((btn) => {
    btn.addEventListener('click', openHelpModal);
  });
  document.querySelectorAll('[data-open-qr]').forEach((btn) => {
    btn.addEventListener('click', openQrModal);
  });
  document.querySelectorAll('[data-help-go-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.helpGoTab;
      document.getElementById('helpModal')?.close();
      if (targetTab) switchTab(targetTab);
    });
  });
  document.getElementById('qrCopyUrlBtn')?.addEventListener('click', async () => {
    const ok = await copyToClipboard(ACADEMY_URL);
    showToast(ok ? '已複製學院網址！' : '無法自動複製，請手動複製連結');
  });
  document.getElementById('qrDownloadBtn')?.addEventListener('click', () => {
    downloadAcademyQrCard(ACADEMY_URL);
    showToast('已下載 QR Code 分享圖卡！');
  });
  document.getElementById('qrNativeShareBtn')?.addEventListener('click', async () => {
    if (typeof navigator.share !== 'function') return;
    try {
      await navigator.share({
        title: '雲巔咒語學院 — AI Prompt Academy',
        text: '先練功，再上工！免費看畫學 AI 繪圖 Prompt 的互動 PWA 學院：',
        url: ACADEMY_URL
      });
    } catch (err) {
      if (err && err.name !== 'AbortError') {
        showToast('系統分享暫時無法使用，可改用複製網址或下載 QR 圖卡');
      }
    }
  });

  // Manual sync & settings
  document.getElementById('syncDbBtn')?.addEventListener('click', () => syncFromLiveGas(true));
  document.getElementById('settingsBtn')?.addEventListener('click', openSettingsModal);

  document.getElementById('settingsGeminiModelSelect')?.addEventListener('change', (e) => {
    const customInput = document.getElementById('settingsGeminiModelCustom');
    if (!customInput) return;
    const isCustom = e.target.value === CUSTOM_MODEL_VALUE;
    customInput.hidden = !isCustom;
    if (isCustom) customInput.focus();
  });

  document.getElementById('detectGeminiModelsBtn')?.addEventListener('click', detectAvailableGeminiModels);

  document.getElementById('settingsForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    state.geminiApiKey = document.getElementById('settingsGeminiKey')?.value.trim() || '';
    const selectEl = document.getElementById('settingsGeminiModelSelect');
    const customInput = document.getElementById('settingsGeminiModelCustom');
    let chosenModel = DEFAULT_GEMINI_MODEL;
    if (selectEl) {
      chosenModel =
        selectEl.value === CUSTOM_MODEL_VALUE
          ? String(customInput?.value || '').trim() || DEFAULT_GEMINI_MODEL
          : String(selectEl.value || '').trim() || DEFAULT_GEMINI_MODEL;
    }
    state.geminiModel = chosenModel;
    state.geminiModelManual = true;
    saveUserState(state);
    workshopCtrl?.render();
    document.getElementById('settingsModal')?.close();
    showToast(`已儲存本機設定！（目前模型：${state.geminiModel}）`);
  });

  document.getElementById('resetProgressBtn')?.addEventListener('click', () => {
    if (!window.confirm('確定要清除本機的所有測驗戰績、錯題本與閃卡熟記進度嗎？（收藏的 Prompt 會保留）')) {
      return;
    }
    state = resetLearningProgress(state);
    updateHeaderBadges();
    quizCtrl?.nextQuestion();
    glossaryCtrl?.render();
    statsCtrl?.render();
    document.getElementById('settingsModal')?.close();
    showToast('已重設本機學習進度');
  });

  // Load initial snapshot/cache immediately
  const initial = await loadInitialDb();
  db = initial.db;
  pruneStaleWrongBook(state, db);
  updateHeaderBadges();

  // Initialize controllers
  quizCtrl = new QuizArenaController({
    rootEl: document.getElementById('quizRoot'),
    getDb: () => db,
    getState: () => state,
    onStateChanged: () => updateHeaderBadges(),
    onOpenWorkModal: openWorkModal,
    onRemixWork: (workId) => {
      workshopCtrl.applyWorkRemix(workId);
      switchTab('workshop');
    },
    onAddTermToWorkshop: (termKey) => {
      workshopCtrl.addGlossaryTerm(termKey);
      switchTab('workshop');
    },
    onGoToTab: switchTab
  });

  workshopCtrl = new PromptWorkshopController({
    rootEl: document.getElementById('workshopRoot'),
    getDb: () => db,
    getState: () => state,
    onStateChanged: () => updateHeaderBadges(),
    onOpenWorkModal: openWorkModal,
    onOpenSettings: openSettingsModal
  });

  glossaryCtrl = new GlossaryFlashcardsController({
    rootEl: document.getElementById('glossaryRoot'),
    getDb: () => db,
    getState: () => state,
    onStateChanged: () => updateHeaderBadges(),
    onOpenWorkModal: openWorkModal,
    onAddTermToWorkshop: (termKey) => {
      workshopCtrl.addGlossaryTerm(termKey);
      switchTab('workshop');
    }
  });

  statsCtrl = new StatsRadarController({
    rootEl: document.getElementById('statsRoot'),
    getDb: () => db,
    getState: () => state,
    onStateChanged: () => updateHeaderBadges(),
    onStartWrongBookQuiz: () => {
      quizCtrl.setMode('wrongbook');
      switchTab('quiz');
    },
    onGoToTab: switchTab
  });

  quizCtrl.nextQuestion();
  workshopCtrl.render();
  glossaryCtrl.render();
  statsCtrl.render();

  // Register Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  }

  // Background check for live updates
  syncFromLiveGas(false);
}

init().catch((err) => {
  const quizRoot = document.getElementById('quizRoot');
  if (quizRoot) {
    quizRoot.innerHTML = `<div class="empty-state-card"><h3>資料載入失敗</h3><p>${escapeHtml(err.message)}</p></div>`;
  }
});
