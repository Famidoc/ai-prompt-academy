import { ACADEMY_URL, attachImgFallback, getThumbUrl, ISLAND_URL } from './config.js';
import {
  fetchLivePublicDb,
  loadInitialDb,
  loadUserState,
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

function openSettingsModal() {
  const dlg = document.getElementById('settingsModal');
  if (!dlg) return;
  const keyInput = document.getElementById('settingsGeminiKey');
  const modelInput = document.getElementById('settingsGeminiModel');
  const syncInfo = document.getElementById('settingsDbSyncInfo');

  if (keyInput) keyInput.value = state.geminiApiKey || '';
  if (modelInput) modelInput.value = state.geminiModel || 'gemini-2.5-flash';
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
    const liveDb = await fetchLivePublicDb();
    db = liveDb;
    updateHeaderBadges();
    const changed = liveDb.generatedAt !== prevStamp || liveDb.works.length !== prevCount;
    if (changed) {
      quizCtrl?.render();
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

  document.getElementById('settingsForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    state.geminiApiKey = document.getElementById('settingsGeminiKey')?.value.trim() || '';
    state.geminiModel = document.getElementById('settingsGeminiModel')?.value.trim() || 'gemini-2.5-flash';
    saveUserState(state);
    workshopCtrl?.render();
    document.getElementById('settingsModal')?.close();
    showToast('已儲存本機設定！');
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
