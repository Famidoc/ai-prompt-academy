import {
  ASPECT_OPTIONS,
  attachImgFallback,
  BLOCK_GROUPS,
  BLOCK_PHRASES,
  DEFAULT_GEMINI_MODEL,
  getThumbUrl,
  IDEA_MOODS,
  IDEA_THEMES,
  RANDOM_IDEAS
} from './config.js';
import { saveUserState } from './data-store.js';
import { copyToClipboard, escapeHtml, showToast } from './utils.js';

export class PromptWorkshopController {
  constructor({ rootEl, getDb, getState, onStateChanged, onOpenWorkModal, onOpenSettings }) {
    this.rootEl = rootEl;
    this.getDb = getDb;
    this.getState = getState;
    this.onStateChanged = onStateChanged;
    this.onOpenWorkModal = onOpenWorkModal;
    this.onOpenSettings = onOpenSettings;

    this.subjectText = '';
    this.activeGroup = 'style';
    this.selectedBlocks = new Map(); // label -> { category, label, enTerm }
    this.selectedTerms = new Map(); // termKey -> termObj
    this.selectedAspect = '3:4';
    this.outputLang = 'zh'; // 'zh' | 'en' | 'bilingual'
    this.targetModel = 'gemini'; // 'gemini' | 'chatgpt'
    this.termSearchQuery = '';
    this.remixSourceWork = null;
    this.aiRefineLoading = false;
    this.aiRefineResult = '';
    this.randomIdeaLoading = false;
    this.recentRandomIdeas = [];
    this.lastIdeaNotice = null;
    this.outputMode = 'direct'; // 'direct' | 'pack'
  }

  applyWorkRemix(workId) {
    const db = this.getDb();
    const work = db.workById.get(workId);
    if (!work) return;
    this.selectedBlocks.clear();
    this.remixSourceWork = work;

    for (const b of work.blocks || []) {
      if (b.category === 'aspectRatio') {
        const m = String(b.label || '').match(/(\d+:\d+)/);
        if (m) this.selectedAspect = m[1];
      } else {
        this.selectedBlocks.set(b.label, {
          category: b.category,
          label: b.label,
          enTerm: b.enTerm || ''
        });
      }
    }
    this.aiRefineResult = '';
    this.render();
    showToast(`已套用《${work.title}》的 ${this.selectedBlocks.size} 塊美學配方！`);
  }

  addGlossaryTerm(termKey) {
    const db = this.getDb();
    const term = db.termByKey.get(termKey);
    if (!term) return;
    this.selectedTerms.set(term.termKey, term);
    this.render();
    showToast(`已加入詞條：${term.termZh || term.termEn}`);
  }

  toggleBlock(block) {
    if (this.selectedBlocks.has(block.label)) {
      this.selectedBlocks.delete(block.label);
    } else {
      this.selectedBlocks.set(block.label, {
        category: block.category,
        label: block.label,
        enTerm: block.enTerm || ''
      });
    }
    this.render();
  }

  buildDirectPrompt() {
    const subject = this.subjectText.trim() || '清晨薄霧中在海邊燈塔旁寫生的旅人，海風輕拂衣角';
    const blocks = [...this.selectedBlocks.values()];
    const terms = [...this.selectedTerms.values()];
    const aspectInfo = ASPECT_OPTIONS.find((a) => a.ratio === this.selectedAspect) || ASPECT_OPTIONS[1];

    const byCat = { style: [], lighting: [], composition: [], palette: [], texture: [] };
    for (const b of blocks) {
      if (byCat[b.category]) byCat[b.category].push(b);
    }

    const zhParts = [];
    const enParts = [];

    const pushPhrase = (b) => {
      const p = BLOCK_PHRASES[b.label];
      if (p) {
        zhParts.push(p.zh);
        enParts.push(p.en);
      } else {
        zhParts.push(b.label);
        if (b.enTerm) enParts.push(b.enTerm);
      }
    };

    for (const cat of ['style', 'composition', 'lighting', 'palette', 'texture']) {
      for (const b of byCat[cat]) pushPhrase(b);
    }

    const termZhList = terms.map((t) => (t.termZh && t.termEn ? `${t.termZh} (${t.termEn})` : t.termZh || t.termEn));
    const termEnList = terms.map((t) => t.termEn || t.termZh);

    const buildZh = () => {
      const stylePrefix = byCat.style.length
        ? byCat.style.map((b) => BLOCK_PHRASES[b.label]?.zh || b.label).join('、')
        : '精緻藝術插畫風格';
      const restZh = [...byCat.composition, ...byCat.lighting, ...byCat.palette, ...byCat.texture]
        .map((b) => BLOCK_PHRASES[b.label]?.zh || b.label);

      if (this.targetModel === 'gemini') {
        const segs = [
          `請為我生成一張「${stylePrefix}」的畫面：${subject}。`
        ];
        if (restZh.length) segs.push(`畫面特色與技法融入：${restZh.join('；')}。`);
        if (termZhList.length) segs.push(`進階美學修飾細節：${termZhList.join('、')}。`);
        segs.push(`細節豐富、層次分明，採${aspectInfo.descZh}。`);
        return segs.join('');
      } else {
        const segs = [
          `Create an image of ${subject}（主體設定）.`
        ];
        segs.push(`風格呈現：${stylePrefix}。`);
        if (restZh.length) segs.push(`光影與構圖細節：${restZh.join('，')}。`);
        if (termZhList.length) segs.push(`關鍵質感詞彙：${termZhList.join('、')}。`);
        segs.push(`請以高畫質、完整構圖繪製，畫幅比例設定為 ${aspectInfo.ratio}（${aspectInfo.descZh}）。`);
        return segs.join(' ');
      }
    };

    const buildEn = () => {
      const styleEn = byCat.style.length
        ? byCat.style.map((b) => BLOCK_PHRASES[b.label]?.en || b.enTerm || b.label).join(', ')
        : 'refined fine-art illustration';
      const restEn = [...byCat.composition, ...byCat.lighting, ...byCat.palette, ...byCat.texture]
        .map((b) => BLOCK_PHRASES[b.label]?.en || b.enTerm || b.label);

      const core = [
        `${styleEn} depicting: ${subject}.`,
        restEn.length ? `Visual direction: ${restEn.join(', ')}.` : '',
        termEnList.length ? `Artistic details and modifiers: ${termEnList.join(', ')}.` : '',
        this.targetModel === 'gemini'
          ? `Rich micro-details, balanced composition, rendered in ${aspectInfo.descEn}.`
          : `Cohesive storytelling, crisp material fidelity, ${aspectInfo.descEn} (aspect ratio ${aspectInfo.ratio}).`
      ]
        .filter(Boolean)
        .join(' ');
      return core;
    };

    if (this.outputLang === 'zh') return buildZh();
    if (this.outputLang === 'en') return buildEn();
    return `【中文直出咒語】\n${buildZh()}\n\n【English Prompt】\n${buildEn()}`;
  }

  findMatchedHistoryWorks() {
    const db = this.getDb();
    const chosen = new Set([...this.selectedBlocks.keys()]);
    if (chosen.size === 0) {
      return db.works.slice(0, 2);
    }
    return db.works
      .map((w) => {
        const overlap = (w.blocks || []).filter((b) => chosen.has(b.label)).length;
        return { work: w, overlap };
      })
      .filter((x) => x.overlap > 0)
      .sort((a, b) => b.overlap - a.overlap || (b.work.num || 0) - (a.work.num || 0))
      .slice(0, 2)
      .map((x) => x.work);
  }

  buildAiRefinePack() {
    const subject = this.subjectText.trim() || '（請填入你想畫的主題）';
    const blocks = [...this.selectedBlocks.values()].map((b) => `${b.label} (${b.enTerm})`).join('、') || '自由發揮';
    const terms = [...this.selectedTerms.values()].map((t) => `${t.termZh} (${t.termEn})`).join('、');
    const matched = this.findMatchedHistoryWorks();
    const aspectInfo = ASPECT_OPTIONS.find((a) => a.ratio === this.selectedAspect) || ASPECT_OPTIONS[1];
    const targetName = this.targetModel === 'gemini' ? 'Gemini (Imagen / NanoBanana)' : 'ChatGPT Image';

    const refExamples = matched
      .map((w, i) => `參考範例 ${i + 1}《${w.title}》：\n${w.modifiedPrompt}`)
      .join('\n\n');

    return [
      `你是一位專精 AI 繪圖的美學指導與 Prompt 建築師。我想使用 ${targetName} 創作一張圖片，請幫我把以下發想擴寫成可直接繪圖的大師級咒語：`,
      '',
      `【我的創作發想】\n${subject}`,
      `【指定畫幅比例】\n${aspectInfo.label}`,
      `【選用的美學積木】\n${blocks}`,
      terms ? `【指定加入的雙語詞條】\n${terms}` : '',
      '',
      refExamples ? `【風格參考基準（雲巔美術館實戰定稿）】\n${refExamples}\n` : '',
      '請給我：',
      '1. 【即用中文版 Prompt】與【English Version Prompt】（自然流暢、畫面具象，直接可畫）。',
      '2. 【關鍵修飾詞亮點解說】：簡要說明你補上了哪些光影、材質或鏡頭詞彙來提升成品張力。'
    ]
      .filter((line) => line !== undefined)
      .join('\n')
      .replace(/\n{3,}/g, '\n\n');
  }

  getModelAdviceHtml() {
    const db = this.getDb();
    const byStyle = db.stats?.modelWinRates?.byStyle || {};
    const overall = db.stats?.modelWinRates?.overall || { total: 0, gemini: 0, chatgpt: 0, both: 0 };
    const selectedStyles = [...this.selectedBlocks.values()].filter((b) => b.category === 'style');

    let stats = overall;
    let scopeName = '全部公開畫作';
    if (selectedStyles.length > 0 && byStyle[selectedStyles[0].label]) {
      stats = byStyle[selectedStyles[0].label];
      scopeName = `「${selectedStyles[0].label}」畫風`;
    }

    const total = stats.total || 0;
    if (total === 0) {
      return '<div class="advice-banner">⚖️ 挑選畫風積木後，將顯示張醫師實戰的 Gemini vs ChatGPT 勝率推薦。</div>';
    }
    const gPct = Math.round(((stats.gemini + stats.both * 0.5) / total) * 100);
    const cPct = 100 - gPct;
    const rec = gPct >= 58 ? 'Gemini 表現較佳' : cPct >= 58 ? 'ChatGPT 表現較佳' : '雙模型表現旗鼓相當';

    return `
      <div class="advice-banner">
        <div class="advice-top">
          <span>⚖️ <strong>實戰模型參考（${escapeHtml(scopeName)}，共 ${total} 件）</strong></span>
          <span class="advice-badge">${rec}</span>
        </div>
        <div class="win-bar">
          <div class="win-bar-g" style="width:${gPct}%">Gemini ${gPct}%</div>
          <div class="win-bar-c" style="width:${cPct}%">ChatGPT ${cPct}%</div>
        </div>
      </div>
    `;
  }

  extractGeminiText(json, joiner = '\n') {
    const parts = json?.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) return '';
    const nonThought = parts
      .filter((p) => p && !p.thought && typeof p.text === 'string')
      .map((p) => p.text);
    if (nonThought.length > 0) return nonThought.join(joiner).trim();
    return parts
      .filter((p) => p && typeof p.text === 'string')
      .map((p) => p.text)
      .join(joiner)
      .trim();
  }

  buildIdeaGenerationConfig(model) {
    if (/^gemini-(?:[3-9]|\d{2,})/i.test(String(model || '').trim())) {
      return {
        thinkingConfig: { thinkingLevel: 'LOW' }
      };
    }
    return {
      temperature: 1.2,
      topP: 0.95
    };
  }

  async postGeminiGenerate(endpoint, text, generationConfig, signal) {
    const send = async (cfg) => {
      const payload = { contents: [{ parts: [{ text }] }] };
      if (cfg) payload.generationConfig = cfg;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => ({}));
      return { res, json };
    };

    let { res, json } = await send(generationConfig);
    if (res.status === 400 && generationConfig) {
      ({ res, json } = await send(null));
    }
    if (!res.ok) {
      throw new Error(json?.error?.message || `HTTP ${res.status}`);
    }
    return json;
  }

  async runInAppGeminiRefine() {
    const state = this.getState();
    const apiKey = String(state.geminiApiKey || '').trim();
    if (!apiKey) {
      this.onOpenSettings();
      return;
    }
    const model = String(state.geminiModel || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
    this.aiRefineLoading = true;
    this.aiRefineResult = '';
    this.render();

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const json = await this.postGeminiGenerate(endpoint, this.buildAiRefinePack(), null);
      const text = this.extractGeminiText(json, '\n');
      if (!text) throw new Error('模型未回傳文字內容');
      this.aiRefineResult = text;
    } catch (err) {
      this.aiRefineResult = `❌ 站內精修失敗：${err.message}\n（請確認您的 Gemini API Key 是否有效，或先使用上方免 Key 的即時咒語與精修指令包）`;
    } finally {
      this.aiRefineLoading = false;
      this.render();
    }
  }

  pickLocalRandomIdea() {
    const current = this.subjectText.trim();
    const recentSet = new Set(this.recentRandomIdeas.slice(-6));
    let pool = RANDOM_IDEAS.filter((idea) => idea !== current && !recentSet.has(idea));
    if (pool.length === 0) {
      pool = RANDOM_IDEAS.filter((idea) => idea !== current);
    }
    if (pool.length === 0) {
      pool = RANDOM_IDEAS;
    }
    const picked = pool[Math.floor(Math.random() * pool.length)];
    this.recentRandomIdeas.push(picked);
    if (this.recentRandomIdeas.length > 10) {
      this.recentRandomIdeas = this.recentRandomIdeas.slice(-10);
    }
    return picked;
  }

  buildRandomIdeaPrompt() {
    const theme = IDEA_THEMES[Math.floor(Math.random() * IDEA_THEMES.length)];
    const mood = IDEA_MOODS[Math.floor(Math.random() * IDEA_MOODS.length)];
    const angles = [
      '黎明薄霧',
      '午後暴雨',
      '午夜微光',
      '微距視角',
      '高空俯瞰',
      '窗框窺視',
      '水面倒影',
      '逆光剪影'
    ];
    const angle = angles[Math.floor(Math.random() * angles.length)];
    const seed = Math.floor(1000 + Math.random() * 9000);
    const chosenBlocks = [...this.selectedBlocks.values()]
      .filter((b) => b.category !== 'aspectRatio')
      .map((b) => b.label)
      .slice(0, 5);
    const recentAvoid = this.recentRandomIdeas.slice(-6);

    return [
      '你是一位富有想像力與電影鏡頭感的視覺創作顧問。請為 AI 繪圖發想一個令人驚喜的畫面主體靈感。',
      '',
      `【創意種子 #${seed}】`,
      `【本次隨機探索題材】${theme}`,
      `【期望氛圍調性】${mood}`,
      `【光線／鏡頭切點】${angle}`,
      chosenBlocks.length ? `【創作者已預選的畫面元素參考】${chosenBlocks.join('、')}` : '',
      recentAvoid.length ? `【請避免重複類似主角或題材】\n- ${recentAvoid.join('\n- ')}` : '',
      '',
      '輸出規則（務必嚴格遵守）：',
      '1. 以繁體中文輸出「唯一一句」25～55 字的畫面描述，包含具體主體、動態或奇特細節、場景與光影／情緒線索。',
      '2. 不要寫出任何畫風或渲染術語名稱（例如水彩、油畫、3D、攝影、寫實、賽博龐克等），因為畫風會由使用者在下一步挑選積木決定。',
      '3. 不要加引號、標題、編號、項目符號或任何前言與解釋，直接輸出那一句話即可。'
    ]
      .filter(Boolean)
      .join('\n');
  }

  async generateRandomIdea() {
    if (this.randomIdeaLoading) return;
    const state = this.getState();
    const apiKey = String(state.geminiApiKey || '').trim();

    if (!apiKey) {
      this.subjectText = this.pickLocalRandomIdea();
      this.lastIdeaNotice = { type: 'local', text: '🎲 本次從內建 12 則精選靈感抽出' };
      this.render();
      showToast('🎲 已抽出內建靈感（在 ⚙️ 設定個人 Gemini API Key 即可解鎖 AI 無限發想）');
      return;
    }

    const model = String(state.geminiModel || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
    this.randomIdeaLoading = true;
    this.render();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const json = await this.postGeminiGenerate(
        endpoint,
        this.buildRandomIdeaPrompt(),
        this.buildIdeaGenerationConfig(model),
        controller.signal
      );
      const rawText = this.extractGeminiText(json, ' ');
      const cleaned = rawText
        .replace(/[\r\n]+/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/^(?:\d+[\.、\)]\s*|[•\-\*]\s*|靈感[：:]\s*|主體[：:]\s*)+/u, '')
        .replace(/^[「『"']+|[」』"']+$/g, '')
        .trim();

      if (!cleaned) {
        throw new Error('模型未回傳有效靈感文字');
      }

      this.subjectText = cleaned;
      this.recentRandomIdeas.push(cleaned);
      if (this.recentRandomIdeas.length > 10) {
        this.recentRandomIdeas = this.recentRandomIdeas.slice(-10);
      }
      this.lastIdeaNotice = { type: 'ai', text: `✨ 剛才由 ${model} 即時發想（全新 AI 靈感）` };
      showToast(`✨ ${model} 已為你發想全新靈感！`);
    } catch (err) {
      const msg = err?.name === 'AbortError' ? '連線逾時' : err?.message || '未知錯誤';
      this.subjectText = this.pickLocalRandomIdea();
      this.lastIdeaNotice = { type: 'error', text: `⚠️ ${model} 呼叫失敗（${msg}），本次改用內建靈感庫` };
      showToast(`⚠️ Gemini 發想失敗（${msg}），已改用內建靈感庫`);
    } finally {
      clearTimeout(timer);
      this.randomIdeaLoading = false;
      this.render();
    }
  }

  saveCurrentPrompt() {
    const state = this.getState();
    const promptText = this.buildDirectPrompt();
    const entry = {
      id: `p_${Date.now()}`,
      subject: this.subjectText.trim() || '未命名創作發想',
      blocks: [...this.selectedBlocks.keys()],
      aspect: this.selectedAspect,
      targetModel: this.targetModel,
      prompt: promptText,
      createdAt: new Date().toISOString()
    };
    state.savedPrompts = [entry, ...(state.savedPrompts || [])].slice(0, 30);
    saveUserState(state);
    this.onStateChanged();
    this.render();
    showToast('已收藏至「我的咒語收藏夾」！');
  }

  openRemixDrawer() {
    const db = this.getDb();
    const dlg = document.getElementById('remixDialog');
    const body = document.getElementById('remixDialogBody');
    if (!dlg || !body) return;

    let search = '';
    const renderGrid = () => {
      const q = search.trim().toLowerCase();
      const list = db.works
        .filter((w) => {
          if (!q) return true;
          return (
            w.title.toLowerCase().includes(q) ||
            w.modifiedPrompt.toLowerCase().includes(q) ||
            (w.blocks || []).some((b) => b.label.toLowerCase().includes(q))
          );
        })
        .slice(0, 48);

      const gridEl = body.querySelector('#remixGrid');
      if (!gridEl) return;
      gridEl.innerHTML = list
        .map(
          (w) => `
          <div class="remix-card">
            <img src="${getThumbUrl(w.islandId, 360)}" alt="${escapeHtml(w.title)}" data-island-img="${escapeHtml(w.islandId)}" data-sz="360" loading="lazy" decoding="async" />
            <div class="remix-card-info">
              <div class="remix-card-title">${w.num ? `#${w.num} ` : ''}${escapeHtml(w.title)}</div>
              <div class="remix-card-tags">${(w.blocks || []).filter((b) => b.category !== 'aspectRatio').slice(0, 3).map((b) => `<span>${escapeHtml(b.label)}</span>`).join('')}</div>
              <button type="button" class="btn btn-primary btn-sm" data-pick-remix="${escapeHtml(w.id)}">🎨 抽取此圖配方</button>
            </div>
          </div>
        `
        )
        .join('');

      gridEl.querySelectorAll('img[data-island-img]').forEach((img) => {
        attachImgFallback(img, img.dataset.islandImg, 360);
      });
      gridEl.querySelectorAll('[data-pick-remix]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.applyWorkRemix(btn.dataset.pickRemix);
          dlg.close();
        });
      });
    };

    body.innerHTML = `
      <div class="remix-search-bar">
        <input id="remixSearchInput" type="search" placeholder="搜尋作品名稱、畫風（例如：水彩、逆光、微縮、狐狸）..." />
      </div>
      <p class="hint-text">任選一幅張醫師的作品，系統會自動拆下它的畫風、光影、構圖、質感與畫幅配方放進工坊，您只需輸入自己的新主體即可！</p>
      <div id="remixGrid" class="remix-grid"></div>
    `;

    body.querySelector('#remixSearchInput').addEventListener('input', (e) => {
      search = e.target.value;
      renderGrid();
    });
    renderGrid();
    dlg.showModal();
  }

  openBlockExamplesModal(label) {
    const db = this.getDb();
    const entry = db.blockCatalog.get(label);
    if (!entry) return;
    const dlg = document.getElementById('remixDialog');
    const body = document.getElementById('remixDialogBody');
    if (!dlg || !body) return;

    const works = entry.exampleIds.map((id) => db.workById.get(id)).filter(Boolean).slice(0, 12);
    body.innerHTML = `
      <div class="block-examples-head">
        <h3>🧩 ${escapeHtml(entry.label)} <span class="mono-inline">(${escapeHtml(entry.enTerm)})</span></h3>
        <button type="button" class="btn btn-primary btn-sm" id="toggleThisBlockBtn">
          ${this.selectedBlocks.has(label) ? '✓ 已選用此積木（點擊取消）' : '＋ 選用此積木'}
        </button>
      </div>
      <p class="hint-text">共 ${entry.count} 件公開作品使用此積木，點擊圖片可開啟完整創作解析。</p>
      <div class="remix-grid">
        ${works
          .map(
            (w) => `
          <div class="remix-card">
            <img src="${getThumbUrl(w.islandId, 360)}" alt="${escapeHtml(w.title)}" data-island-img="${escapeHtml(w.islandId)}" data-sz="360" loading="lazy" decoding="async" />
            <div class="remix-card-info">
              <div class="remix-card-title">${escapeHtml(w.title)}</div>
              <button type="button" class="btn btn-chip btn-sm" data-open-ex-work="${escapeHtml(w.id)}">🔎 鑑賞作品</button>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    `;
    body.querySelector('#toggleThisBlockBtn').addEventListener('click', () => {
      this.toggleBlock(entry);
      dlg.close();
    });
    body.querySelectorAll('img[data-island-img]').forEach((img) => attachImgFallback(img, img.dataset.islandImg, 360));
    body.querySelectorAll('[data-open-ex-work]').forEach((btn) => {
      btn.addEventListener('click', () => {
        dlg.close();
        this.onOpenWorkModal(btn.dataset.openExWork);
      });
    });
    dlg.showModal();
  }

  render() {
    const db = this.getDb();
    const state = this.getState();

    // Group visual blocks
    const blocksInGroup =
      this.activeGroup === 'aspectRatio'
        ? []
        : [...db.blockCatalog.values()]
            .filter((b) => b.category === this.activeGroup)
            .sort((a, b) => b.count - a.count);

    // Filtered glossary terms for extra seasoning
    const q = this.termSearchQuery.trim().toLowerCase();
    const filteredTerms = q
      ? db.glossary
          .filter(
            (g) =>
              g.termZh.toLowerCase().includes(q) ||
              g.termEn.toLowerCase().includes(q) ||
              g.category.toLowerCase().includes(q)
          )
          .slice(0, 18)
      : db.glossary.slice(0, 12);

    const directPrompt = this.buildDirectPrompt();
    const packPrompt = this.buildAiRefinePack();
    const displayedOutput = this.outputMode === 'direct' ? directPrompt : packPrompt;
    const hasApiKey = Boolean(String(state.geminiApiKey || '').trim());

    this.rootEl.innerHTML = `
      <div class="workshop-grid">
        <div class="workshop-left">
          <!-- Step 1 -->
          <section class="panel-card">
            <div class="panel-head">
              <div>
                <span class="step-tag">STEP 1</span>
                <h3>創作發想與以圖偷師</h3>
              </div>
              <div class="btn-row-inline">
                <button
                  type="button"
                  class="btn btn-chip ${hasApiKey ? 'is-ai-ready' : ''}"
                  id="randomIdeaBtn"
                  title="${hasApiKey ? '由 Gemini API 即時發想全新靈感' : '從內建 12 則靈感隨機挑選（設定 API Key 可升級 AI 發想）'}"
                  ${this.randomIdeaLoading ? 'disabled' : ''}
                >${this.randomIdeaLoading ? '⏳ AI 發想中...' : hasApiKey ? '✨ AI 隨機靈感' : '🎲 隨機靈感'}</button>
                <button type="button" class="btn btn-primary btn-sm" id="openRemixBtn">🖼️ 以圖偷師 Remix</button>
              </div>
            </div>
            ${
              this.remixSourceWork
                ? `<div class="remix-banner">✨ 目前已借用《${escapeHtml(this.remixSourceWork.title)}》的美學配方，請在下方輸入您的新主體！<button type="button" class="btn-link" id="clearRemixBtn">清除配方</button></div>`
                : ''
            }
            <label class="field">
              <span>想畫什麼？（主體、動作、場景或情緒）</span>
              <textarea id="workshopSubjectInput" rows="3" placeholder="例如：雨夜裡在京都木造老屋簷下看書的橘貓，窗內透出暖黃燈光...">${escapeHtml(this.subjectText)}</textarea>
            </label>
            <div class="idea-source-bar">
              ${
                hasApiKey
                  ? `<span>✨ 已啟用 Gemini AI 隨機發想（<code>${escapeHtml(state.geminiModel || DEFAULT_GEMINI_MODEL)}</code>）</span><button type="button" class="btn-link" id="wsStep1SettingsBtn">更換模型 / Key</button>`
                  : `<span>🎲 目前從內建 12 則靈感隨機挑選；設定個人 Gemini API Key 可解鎖 <strong>AI 無限隨機發想</strong></span><button type="button" class="btn-link" id="wsStep1SettingsBtn">設定 API Key ⚙️</button>`
              }
            </div>
            ${
              this.lastIdeaNotice
                ? `<div class="idea-feedback-line is-${this.lastIdeaNotice.type}">${escapeHtml(this.lastIdeaNotice.text)}</div>`
                : ''
            }
          </section>

          <!-- Step 2: Visual Block Selector -->
          <section class="panel-card">
            <div class="panel-head">
              <div>
                <span class="step-tag">STEP 2</span>
                <h3>看圖選積木（點卡片挑選，點 🔎 看實例）</h3>
              </div>
              <button type="button" class="btn btn-chip" id="clearWorkshopBlocksBtn">清空已選 (${this.selectedBlocks.size + this.selectedTerms.size})</button>
            </div>

            <div class="group-tabs" role="tablist" aria-label="視覺積木分類">
              ${BLOCK_GROUPS.map(
                (g) => `
                <button type="button" class="group-tab ${this.activeGroup === g.key ? 'is-active' : ''}" data-ws-group="${g.key}">
                  ${g.icon} ${g.label}
                </button>
              `
              ).join('')}
            </div>

            ${
              this.activeGroup === 'aspectRatio'
                ? `
              <div class="aspect-grid">
                ${ASPECT_OPTIONS.map(
                  (a) => `
                  <button type="button" class="aspect-card ${this.selectedAspect === a.ratio ? 'is-selected' : ''}" data-ws-aspect="${a.ratio}">
                    <strong>${a.ratio}</strong>
                    <span>${a.label.replace(a.ratio, '').trim()}</span>
                  </button>
                `
                ).join('')}
              </div>
            `
                : `
              <div class="visual-block-grid">
                ${blocksInGroup
                  .map((b) => {
                    const isSel = this.selectedBlocks.has(b.label);
                    const repId = b.exampleIds[0] || '';
                    return `
                      <div class="visual-block-card ${isSel ? 'is-selected' : ''}" data-ws-block="${escapeHtml(b.label)}" tabindex="0" role="button" aria-pressed="${isSel}">
                        <div class="vb-thumb">
                          ${
                            repId
                              ? `<img src="${getThumbUrl(repId, 320)}" alt="${escapeHtml(b.label)}" data-island-img="${escapeHtml(repId)}" data-sz="320" loading="lazy" decoding="async" />`
                              : '<div class="vb-noimg">🎨</div>'
                          }
                          <button type="button" class="vb-peek-btn" title="看此積木實作範例" data-peek-block="${escapeHtml(b.label)}">🔎</button>
                          ${isSel ? '<span class="vb-check">✓</span>' : ''}
                        </div>
                        <div class="vb-meta">
                          <div class="vb-zh">${escapeHtml(b.label)}</div>
                          <div class="vb-en">${escapeHtml(b.enTerm)} · ${b.count}作</div>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
            }

            <div class="term-seasoning-box">
              <div class="term-seasoning-head">
                <h4>📖 雙語活字典進階加料（${db.glossary.length} 詞條可選）</h4>
                <input id="wsTermSearch" type="search" placeholder="搜尋詞條（如 Octane、逆光、留白）..." value="${escapeHtml(this.termSearchQuery)}" />
              </div>
              ${
                this.selectedTerms.size > 0
                  ? `<div class="selected-chips-row">${[...this.selectedTerms.values()]
                      .map(
                        (t) =>
                          `<button type="button" class="picked-chip" data-remove-term="${escapeHtml(t.termKey)}">${escapeHtml(t.termZh || t.termEn)} ✕</button>`
                      )
                      .join('')}</div>`
                  : ''
              }
              <div class="term-suggest-row">
                ${filteredTerms
                  .map((t) => {
                    const picked = this.selectedTerms.has(t.termKey);
                    return `<button type="button" class="suggest-chip ${picked ? 'is-selected' : ''}" data-toggle-term="${escapeHtml(t.termKey)}" title="${escapeHtml(t.explanation)}">${picked ? '✓ ' : '+ '}${escapeHtml(t.termZh || t.termEn)} <small>${escapeHtml(t.termEn)}</small></button>`;
                  })
                  .join('')}
              </div>
            </div>
          </section>
        </div>

        <!-- Step 3: Output & Recommendations -->
        <div class="workshop-right">
          <section class="panel-card sticky-panel">
            <div class="panel-head">
              <div>
                <span class="step-tag">STEP 3</span>
                <h3>即時理想 Prompt 生成</h3>
              </div>
              <button type="button" class="btn btn-chip" id="savePromptBtn">⭐ 收藏配方</button>
            </div>

            ${this.getModelAdviceHtml()}

            <div class="output-controls-row">
              <div class="segmented" role="group" aria-label="輸出模式">
                <button type="button" class="seg-btn ${this.outputMode === 'direct' ? 'is-active' : ''}" data-out-mode="direct">🎯 直接繪圖 Prompt</button>
                <button type="button" class="seg-btn ${this.outputMode === 'pack' ? 'is-active' : ''}" data-out-mode="pack">📦 AI 精修指令包</button>
              </div>
              <div class="segmented" role="group" aria-label="目標繪圖模型">
                <button type="button" class="seg-btn ${this.targetModel === 'gemini' ? 'is-active' : ''}" data-out-model="gemini">Gemini</button>
                <button type="button" class="seg-btn ${this.targetModel === 'chatgpt' ? 'is-active' : ''}" data-out-model="chatgpt">ChatGPT</button>
              </div>
            </div>

            ${
              this.outputMode === 'direct'
                ? `
              <div class="lang-pills">
                <button type="button" class="filter-chip ${this.outputLang === 'zh' ? 'is-active' : ''}" data-out-lang="zh">繁體中文</button>
                <button type="button" class="filter-chip ${this.outputLang === 'en' ? 'is-active' : ''}" data-out-lang="en">English</button>
                <button type="button" class="filter-chip ${this.outputLang === 'bilingual' ? 'is-active' : ''}" data-out-lang="bilingual">中英雙語</button>
              </div>
            `
                : '<p class="hint-text">此指令包已融入您的發想、積木與雲巔美術館相似實例，貼給 Gemini 或 ChatGPT 可再生成更細膩的大師咒語。</p>'
            }

            <pre id="workshopPromptPre" class="prompt-output-pre">${escapeHtml(displayedOutput)}</pre>

            <div class="btn-row-inline wrap">
              <button type="button" class="btn btn-primary" id="copyWorkshopPromptBtn">📋 一鍵複製 Prompt</button>
              <a class="btn btn-secondary" href="https://gemini.google.com/app" target="_blank" rel="noopener noreferrer">開啟 Gemini 繪圖 ↗</a>
              <a class="btn btn-secondary" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">開啟 ChatGPT ↗</a>
            </div>

            <div class="direct-ai-refine-box">
              <div class="panel-head">
                <h4>✨ 站內 AI 一鍵精修（選配個人 Gemini API Key）</h4>
                <button type="button" class="btn-link" id="wsSettingsKeyBtn">${hasApiKey ? '已設定 Key ⚙️' : '設定 API Key'}</button>
              </div>
              <div class="btn-row-inline">
                <button type="button" class="btn btn-secondary btn-sm" id="runGeminiRefineBtn" ${this.aiRefineLoading ? 'disabled' : ''}>
                  ${this.aiRefineLoading ? '⏳ 精修擴寫中...' : hasApiKey ? '✨ 用我的 Gemini Key 站內擴寫' : '🔑 填入 API Key 即可站內擴寫'}
                </button>
                ${
                  this.aiRefineResult
                    ? '<button type="button" class="btn btn-chip btn-sm" id="copyAiRefineBtn">📋 複製精修版</button>'
                    : ''
                }
              </div>
              ${this.aiRefineResult ? `<pre class="prompt-output-pre compact">${escapeHtml(this.aiRefineResult)}</pre>` : ''}
            </div>

            ${
              state.savedPrompts && state.savedPrompts.length > 0
                ? `
              <div class="saved-prompts-box">
                <h4>⭐ 我的咒語收藏夾 (${state.savedPrompts.length})</h4>
                <div class="saved-prompts-list">
                  ${state.savedPrompts
                    .slice(0, 6)
                    .map(
                      (sp) => `
                    <div class="saved-prompt-item">
                      <div class="saved-prompt-head">
                        <strong>${escapeHtml(sp.subject.slice(0, 26))}</strong>
                        <div class="btn-row-inline">
                          <button type="button" class="btn-link" data-copy-saved="${escapeHtml(sp.id)}">複製</button>
                          <button type="button" class="btn-link danger" data-del-saved="${escapeHtml(sp.id)}">刪除</button>
                        </div>
                      </div>
                      <div class="saved-prompt-preview">${escapeHtml(sp.prompt.slice(0, 88))}...</div>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              </div>
            `
                : ''
            }
          </section>
        </div>
      </div>
    `;

    this.bindEvents(displayedOutput);
  }

  bindEvents(displayedOutput) {
    const state = this.getState();

    this.rootEl.querySelectorAll('img[data-island-img]').forEach((img) => {
      attachImgFallback(img, img.dataset.islandImg, Number(img.dataset.sz) || 320);
    });

    const subj = this.rootEl.querySelector('#workshopSubjectInput');
    if (subj) {
      subj.addEventListener('input', (e) => {
        this.subjectText = e.target.value;
        const pre = this.rootEl.querySelector('#workshopPromptPre');
        if (pre) {
          pre.textContent = this.outputMode === 'direct' ? this.buildDirectPrompt() : this.buildAiRefinePack();
        }
      });
    }

    const randomBtn = this.rootEl.querySelector('#randomIdeaBtn');
    if (randomBtn) {
      randomBtn.addEventListener('click', () => this.generateRandomIdea());
    }

    const step1SettingsBtn = this.rootEl.querySelector('#wsStep1SettingsBtn');
    if (step1SettingsBtn) {
      step1SettingsBtn.addEventListener('click', () => this.onOpenSettings());
    }

    const remixBtn = this.rootEl.querySelector('#openRemixBtn');
    if (remixBtn) remixBtn.addEventListener('click', () => this.openRemixDrawer());

    const clearRemixBtn = this.rootEl.querySelector('#clearRemixBtn');
    if (clearRemixBtn) {
      clearRemixBtn.addEventListener('click', () => {
        this.remixSourceWork = null;
        this.render();
      });
    }

    const clearAllBtn = this.rootEl.querySelector('#clearWorkshopBlocksBtn');
    if (clearAllBtn) {
      clearAllBtn.addEventListener('click', () => {
        this.selectedBlocks.clear();
        this.selectedTerms.clear();
        this.remixSourceWork = null;
        this.render();
      });
    }

    this.rootEl.querySelectorAll('[data-ws-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeGroup = btn.dataset.wsGroup;
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-ws-aspect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedAspect = btn.dataset.wsAspect;
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-ws-block]').forEach((card) => {
      const db = this.getDb();
      const label = card.dataset.wsBlock;
      const act = () => {
        const entry = db.blockCatalog.get(label);
        if (entry) this.toggleBlock(entry);
      };
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-peek-block]')) return;
        act();
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          act();
        }
      });
    });

    this.rootEl.querySelectorAll('[data-peek-block]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openBlockExamplesModal(btn.dataset.peekBlock);
      });
    });

    const termSearch = this.rootEl.querySelector('#wsTermSearch');
    if (termSearch) {
      termSearch.addEventListener('input', (e) => {
        this.termSearchQuery = e.target.value;
        this.render();
        const nextInput = this.rootEl.querySelector('#wsTermSearch');
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
        }
      });
    }

    this.rootEl.querySelectorAll('[data-toggle-term]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.toggleTerm;
        if (this.selectedTerms.has(key)) this.selectedTerms.delete(key);
        else {
          const term = this.getDb().termByKey.get(key);
          if (term) this.selectedTerms.set(key, term);
        }
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-remove-term]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedTerms.delete(btn.dataset.removeTerm);
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-out-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.outputMode = btn.dataset.outMode;
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-out-model]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.targetModel = btn.dataset.outModel;
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-out-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.outputLang = btn.dataset.outLang;
        this.render();
      });
    });

    const copyBtn = this.rootEl.querySelector('#copyWorkshopPromptBtn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        const latest = this.outputMode === 'direct' ? this.buildDirectPrompt() : this.buildAiRefinePack();
        const ok = await copyToClipboard(latest || displayedOutput);
        showToast(ok ? '已複製 Prompt 到剪貼簿！' : '複製失敗，請手動選取複製');
      });
    }

    const saveBtn = this.rootEl.querySelector('#savePromptBtn');
    if (saveBtn) saveBtn.addEventListener('click', () => this.saveCurrentPrompt());

    const keyBtn = this.rootEl.querySelector('#wsSettingsKeyBtn');
    if (keyBtn) keyBtn.addEventListener('click', () => this.onOpenSettings());

    const refineBtn = this.rootEl.querySelector('#runGeminiRefineBtn');
    if (refineBtn) refineBtn.addEventListener('click', () => this.runInAppGeminiRefine());

    const copyRefineBtn = this.rootEl.querySelector('#copyAiRefineBtn');
    if (copyRefineBtn) {
      copyRefineBtn.addEventListener('click', async () => {
        const ok = await copyToClipboard(this.aiRefineResult);
        showToast(ok ? '已複製 AI 精修結果！' : '複製失敗');
      });
    }

    this.rootEl.querySelectorAll('[data-copy-saved]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const item = (state.savedPrompts || []).find((x) => x.id === btn.dataset.copySaved);
        if (item) {
          await copyToClipboard(item.prompt);
          showToast('已複製收藏的 Prompt！');
        }
      });
    });

    this.rootEl.querySelectorAll('[data-del-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.savedPrompts = (state.savedPrompts || []).filter((x) => x.id !== btn.dataset.delSaved);
        saveUserState(state);
        this.onStateChanged();
        this.render();
      });
    });
  }
}
