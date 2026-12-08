import { attachImgFallback, getThumbUrl, GLOSSARY_CATEGORIES } from './config.js';
import { saveUserState } from './data-store.js';
import { escapeHtml, shuffleWithRng } from './utils.js';

export class GlossaryFlashcardsController {
  constructor({ rootEl, getDb, getState, onStateChanged, onOpenWorkModal, onAddTermToWorkshop }) {
    this.rootEl = rootEl;
    this.getDb = getDb;
    this.getState = getState;
    this.onStateChanged = onStateChanged;
    this.onOpenWorkModal = onOpenWorkModal;
    this.onAddTermToWorkshop = onAddTermToWorkshop;

    this.subView = 'glossary'; // 'glossary' | 'flashcards'
    this.selectedCategory = 'all';
    this.searchQuery = '';
    this.visibleLimit = 36;
    this.expandedTermKeys = new Set();

    // Flashcards state
    this.deckFilter = 'all'; // 'all' | 'wrongbook' | 'unmastered' | category
    this.deck = [];
    this.deckIndex = 0;
    this.isFlipped = false;
  }

  getFilteredGlossary() {
    const db = this.getDb();
    const q = this.searchQuery.trim().toLowerCase();
    return db.glossary.filter((g) => {
      if (this.selectedCategory !== 'all' && g.category !== this.selectedCategory) return false;
      if (!q) return true;
      return (
        g.termZh.toLowerCase().includes(q) ||
        g.termEn.toLowerCase().includes(q) ||
        g.explanation.toLowerCase().includes(q)
      );
    });
  }

  buildFlashcardDeck() {
    const db = this.getDb();
    const state = this.getState();
    let list = db.glossary.filter((g) => String(g.explanation || '').trim().length >= 8);

    if (this.deckFilter === 'wrongbook') {
      const wrongKeys = new Set(Object.keys(state.wrongBook.terms || {}));
      list = list.filter((g) => wrongKeys.has(g.termKey));
    } else if (this.deckFilter === 'unmastered') {
      list = list.filter((g) => state.flashcards[g.termKey] !== 'known');
    } else if (this.deckFilter !== 'all') {
      list = list.filter((g) => g.category === this.deckFilter);
    }

    this.deck = shuffleWithRng(list);
    this.deckIndex = 0;
    this.isFlipped = false;
  }

  markFlashcard(status) {
    const card = this.deck[this.deckIndex];
    if (!card) return;
    const state = this.getState();
    state.flashcards[card.termKey] = status;
    saveUserState(state);
    this.onStateChanged();
    if (this.deckIndex < this.deck.length - 1) {
      this.deckIndex += 1;
      this.isFlipped = false;
    } else {
      this.isFlipped = false;
    }
    this.render();
  }

  render() {
    const db = this.getDb();
    const state = this.getState();
    const knownCount = Object.values(state.flashcards || {}).filter((v) => v === 'known').length;

    const headerHtml = `
      <div class="glossary-topbar">
        <div class="segmented" role="group" aria-label="活字典模式切換">
          <button type="button" class="seg-btn ${this.subView === 'glossary' ? 'is-active' : ''}" data-gl-view="glossary">📚 活字典圖鑑 (${db.glossary.length})</button>
          <button type="button" class="seg-btn ${this.subView === 'flashcards' ? 'is-active' : ''}" data-gl-view="flashcards">🃏 閃卡記憶模式 (已熟記 ${knownCount})</button>
        </div>
      </div>
    `;

    if (this.subView === 'flashcards') {
      if (this.deck.length === 0 && this.deckFilter === 'all') {
        this.buildFlashcardDeck();
      }
      this.rootEl.innerHTML = headerHtml + this.renderFlashcardsView(db, state);
    } else {
      this.rootEl.innerHTML = headerHtml + this.renderGlossaryView(db);
    }

    this.bindEvents();
  }

  renderGlossaryView(db) {
    const list = this.getFilteredGlossary();
    const shown = list.slice(0, this.visibleLimit);

    return `
      <div class="glossary-controls panel-card">
        <div class="glossary-filter-row">
          <label class="search-box">
            <span class="search-icon" aria-hidden="true">🔍</span>
            <input id="glSearchInput" type="search" placeholder="搜尋中文、英文術語或關鍵字（如 Chiaroscuro、暈染、Octane）..." value="${escapeHtml(this.searchQuery)}" />
          </label>
          <span class="muted-text">符合 <strong>${list.length}</strong> / ${db.glossary.length} 詞條</span>
        </div>
        <div class="chip-row" role="group" aria-label="詞條分類">
          <button type="button" class="filter-chip ${this.selectedCategory === 'all' ? 'is-active' : ''}" data-gl-cat="all">全部分類</button>
          ${GLOSSARY_CATEGORIES.map(
            (cat) => `
            <button type="button" class="filter-chip ${this.selectedCategory === cat ? 'is-active' : ''}" data-gl-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>
          `
          ).join('')}
        </div>
      </div>

      <div class="glossary-grid">
        ${shown
          .map((g) => {
            const expanded = this.expandedTermKeys.has(g.termKey);
            const hasExamples = g.exampleIds && g.exampleIds.length > 0;
            return `
              <article class="glossary-card">
                <div class="glossary-card-top">
                  <span class="cat-badge">${escapeHtml(g.category || '詞條')}</span>
                  <span class="count-badge">${g.count || g.exampleIds.length} 件實作</span>
                </div>
                <h3 class="glossary-zh">${escapeHtml(g.termZh || g.termEn)}</h3>
                ${g.termEn ? `<div class="glossary-en">${escapeHtml(g.termEn)}</div>` : ''}
                <p class="glossary-exp">${escapeHtml(g.explanation)}</p>
                <div class="glossary-card-actions">
                  ${
                    hasExamples
                      ? `<button type="button" class="btn btn-chip btn-sm" data-toggle-ex="${escapeHtml(g.termKey)}">${expanded ? '收合實例 ▲' : `看實例縮圖 (${g.exampleIds.length}) ▼`}</button>`
                      : '<span class="muted-text">尚無公開實例圖</span>'
                  }
                  <button type="button" class="btn btn-primary btn-sm" data-gl-add="${escapeHtml(g.termKey)}">➕ 加入工坊</button>
                </div>
                ${
                  expanded && hasExamples
                    ? `
                  <div class="glossary-examples-strip">
                    ${g.exampleIds
                      .slice(0, 6)
                      .map((id) => {
                        const w = db.workById.get(id);
                        return `
                          <button type="button" class="mini-work-thumb" data-gl-open-work="${escapeHtml(id)}">
                            <img src="${getThumbUrl(id, 280)}" alt="${escapeHtml(w?.title || '作品')}" data-island-img="${escapeHtml(id)}" data-sz="280" loading="lazy" decoding="async" />
                            <span>${escapeHtml(w?.title || '查看')}</span>
                          </button>
                        `;
                      })
                      .join('')}
                  </div>
                `
                    : ''
                }
              </article>
            `;
          })
          .join('')}
      </div>

      ${
        list.length > this.visibleLimit
          ? `<div class="load-more-wrap"><button type="button" class="btn btn-secondary" id="glLoadMoreBtn">顯示更多詞條（尚餘 ${list.length - this.visibleLimit} 筆）</button></div>`
          : ''
      }
    `;
  }

  renderFlashcardsView(db, state) {
    const filterOpts = [
      { key: 'all', label: '全部詞條' },
      { key: 'unmastered', label: '尚未熟記' },
      { key: 'wrongbook', label: '僅看錯題本' },
      ...GLOSSARY_CATEGORIES.map((c) => ({ key: c, label: c }))
    ];

    const card = this.deck[this.deckIndex];
    const masteredInDeck = this.deck.filter((c) => state.flashcards[c.termKey] === 'known').length;

    if (!card) {
      return `
        <div class="panel-card flashcard-controls">
          <div class="chip-row">
            ${filterOpts
              .map(
                (o) =>
                  `<button type="button" class="filter-chip ${this.deckFilter === o.key ? 'is-active' : ''}" data-fc-filter="${escapeHtml(o.key)}">${escapeHtml(o.label)}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="empty-state-card">
          <div class="empty-emoji">🃏</div>
          <h3>這個篩選條件目前沒有閃卡</h3>
          <p>可以切換回「全部詞條」或先去做測驗收集錯題！</p>
          <button type="button" class="btn btn-primary" data-fc-filter="all">切回全部詞條</button>
        </div>
      `;
    }

    const firstExId = card.exampleIds && card.exampleIds.length > 0 ? card.exampleIds[0] : '';
    const cardStatus = state.flashcards[card.termKey] || '';

    return `
      <div class="panel-card flashcard-controls">
        <div class="chip-row">
          ${filterOpts
            .map(
              (o) =>
                `<button type="button" class="filter-chip ${this.deckFilter === o.key ? 'is-active' : ''}" data-fc-filter="${escapeHtml(o.key)}">${escapeHtml(o.label)}</button>`
            )
            .join('')}
        </div>
        <div class="fc-progress-row">
          <span>第 <strong>${this.deckIndex + 1}</strong> / ${this.deck.length} 張 · 本組已熟記 <strong>${masteredInDeck}</strong> 張</span>
          <button type="button" class="btn btn-chip btn-sm" id="fcShuffleBtn">🔀 重新洗牌</button>
        </div>
      </div>

      <div class="flashcard-stage">
        <div class="flashcard-3d ${this.isFlipped ? 'is-flipped' : ''}" id="fcCardBox" tabindex="0" role="button" aria-label="點擊翻轉閃卡">
          <div class="flashcard-face flashcard-front">
            <div class="fc-face-top">
              <span class="cat-badge">${escapeHtml(card.category || '詞彙')}</span>
              <span class="muted-text">${cardStatus === 'known' ? '✅ 已熟記' : cardStatus === 'review' ? '🔁 待複習' : '點擊卡片或按空白鍵翻面'}</span>
            </div>
            <div class="fc-front-body">
              <div class="fc-hint-label">這段白話解說描述的是哪一個提示詞術語？</div>
              <p class="fc-explanation">${escapeHtml(card.explanation)}</p>
            </div>
            ${
              firstExId
                ? `
              <div class="fc-thumb-preview">
                <img src="${getThumbUrl(firstExId, 320)}" alt="實作參考圖" data-island-img="${escapeHtml(firstExId)}" data-sz="320" />
                <span>實作參考作品</span>
              </div>
            `
                : ''
            }
          </div>

          <div class="flashcard-face flashcard-back">
            <div class="fc-face-top">
              <span class="cat-badge">${escapeHtml(card.category || '詞彙')}</span>
              <span class="count-badge">出現 ${card.count || card.exampleIds.length} 次</span>
            </div>
            <div class="fc-back-answer">
              <h2>${escapeHtml(card.termZh || card.termEn)}</h2>
              <div class="fc-back-en">${escapeHtml(card.termEn)}</div>
              <p class="fc-back-exp">${escapeHtml(card.explanation)}</p>
            </div>
            <div class="fc-back-footer">
              ${
                firstExId
                  ? `<button type="button" class="btn btn-chip btn-sm" data-gl-open-work="${escapeHtml(firstExId)}">🔎 看實作畫作</button>`
                  : ''
              }
              <button type="button" class="btn btn-chip btn-sm" data-gl-add="${escapeHtml(card.termKey)}">➕ 加入工坊</button>
            </div>
          </div>
        </div>

        <div class="fc-actions">
          <button type="button" class="btn btn-chip" id="fcPrevBtn" ${this.deckIndex === 0 ? 'disabled' : ''}>← 上一張</button>
          <button type="button" class="btn btn-secondary" id="fcReviewBtn">🔁 再複習</button>
          <button type="button" class="btn btn-primary" id="fcKnownBtn">✅ 已熟記</button>
          <button type="button" class="btn btn-chip" id="fcNextBtn" ${this.deckIndex >= this.deck.length - 1 ? 'disabled' : ''}>下一張 →</button>
        </div>
      </div>
    `;
  }

  bindEvents() {
    this.rootEl.querySelectorAll('img[data-island-img]').forEach((img) => {
      attachImgFallback(img, img.dataset.islandImg, Number(img.dataset.sz) || 320);
    });

    this.rootEl.querySelectorAll('[data-gl-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.subView = btn.dataset.glView;
        if (this.subView === 'flashcards' && this.deck.length === 0) {
          this.buildFlashcardDeck();
        }
        this.render();
      });
    });

    const searchInput = this.rootEl.querySelector('#glSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        this.visibleLimit = 36;
        this.render();
        const next = this.rootEl.querySelector('#glSearchInput');
        if (next) {
          next.focus();
          next.setSelectionRange(next.value.length, next.value.length);
        }
      });
    }

    this.rootEl.querySelectorAll('[data-gl-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedCategory = btn.dataset.glCat;
        this.visibleLimit = 36;
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-toggle-ex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.toggleEx;
        if (this.expandedTermKeys.has(key)) this.expandedTermKeys.delete(key);
        else this.expandedTermKeys.add(key);
        this.render();
      });
    });

    const moreBtn = this.rootEl.querySelector('#glLoadMoreBtn');
    if (moreBtn) {
      moreBtn.addEventListener('click', () => {
        this.visibleLimit += 36;
        this.render();
      });
    }

    this.rootEl.querySelectorAll('[data-gl-open-work]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onOpenWorkModal(btn.dataset.glOpenWork);
      });
    });

    this.rootEl.querySelectorAll('[data-gl-add]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onAddTermToWorkshop(btn.dataset.glAdd);
      });
    });

    // Flashcard controls
    this.rootEl.querySelectorAll('[data-fc-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.deckFilter = btn.dataset.fcFilter;
        this.buildFlashcardDeck();
        this.render();
      });
    });

    const shuffleBtn = this.rootEl.querySelector('#fcShuffleBtn');
    if (shuffleBtn) {
      shuffleBtn.addEventListener('click', () => {
        this.buildFlashcardDeck();
        this.render();
      });
    }

    const cardBox = this.rootEl.querySelector('#fcCardBox');
    if (cardBox) {
      const flip = (e) => {
        if (e.target && e.target.closest('button')) return;
        this.isFlipped = !this.isFlipped;
        cardBox.classList.toggle('is-flipped', this.isFlipped);
      };
      cardBox.addEventListener('click', flip);
      cardBox.addEventListener('keydown', (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          flip(e);
        }
      });
    }

    const prevBtn = this.rootEl.querySelector('#fcPrevBtn');
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        if (this.deckIndex > 0) {
          this.deckIndex -= 1;
          this.isFlipped = false;
          this.render();
        }
      });
    }

    const nextBtn = this.rootEl.querySelector('#fcNextBtn');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (this.deckIndex < this.deck.length - 1) {
          this.deckIndex += 1;
          this.isFlipped = false;
          this.render();
        }
      });
    }

    const knownBtn = this.rootEl.querySelector('#fcKnownBtn');
    if (knownBtn) knownBtn.addEventListener('click', () => this.markFlashcard('known'));

    const reviewBtn = this.rootEl.querySelector('#fcReviewBtn');
    if (reviewBtn) reviewBtn.addEventListener('click', () => this.markFlashcard('review'));
  }
}
