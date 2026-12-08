import { ACADEMY_URL, CATEGORIES, RANKS } from './config.js';
import { clearWrongBlock, clearWrongTerm, saveUserState } from './data-store.js';
import { escapeHtml, showToast } from './utils.js';

export function getPlayerRank(totalAnswered) {
  let current = RANKS[0];
  for (const r of RANKS) {
    if (totalAnswered >= r.minAnswered) current = r;
  }
  return current;
}

export function getDimensionPercentages(state) {
  return CATEGORIES.map((cat) => {
    const st = state.categoryStats?.[cat.key] || { correct: 0, total: 0 };
    const pct = st.total > 0 ? Math.round((st.correct / st.total) * 100) : 0;
    return { ...cat, correct: st.correct, total: st.total, pct };
  });
}

function buildRadarSvg(dims) {
  const cx = 160;
  const cy = 155;
  const maxR = 100;
  const n = dims.length;

  const pointAt = (idx, radius) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  };

  const rings = [0.25, 0.5, 0.75, 1].map((ratio) => {
    const pts = dims.map((_, i) => pointAt(i, maxR * ratio).map((v) => v.toFixed(1)).join(',')).join(' ');
    return `<polygon points="${pts}" class="radar-grid-ring" />`;
  });

  const axes = dims
    .map((_, i) => {
      const [x, y] = pointAt(i, maxR);
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="radar-axis" />`;
    })
    .join('');

  const dataPoints = dims
    .map((d, i) => {
      const r = d.total > 0 ? Math.max(12, (d.pct / 100) * maxR) : 8;
      return pointAt(i, r).map((v) => v.toFixed(1)).join(',');
    })
    .join(' ');

  const dots = dims
    .map((d, i) => {
      const r = d.total > 0 ? Math.max(12, (d.pct / 100) * maxR) : 8;
      const [x, y] = pointAt(i, r);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" class="radar-dot" />`;
    })
    .join('');

  const labels = dims
    .map((d, i) => {
      const [x, y] = pointAt(i, maxR + 26);
      return `
        <text x="${x.toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" class="radar-label">${escapeHtml(d.icon)} ${escapeHtml(d.label)}</text>
        <text x="${x.toFixed(1)}" y="${(y + 12).toFixed(1)}" text-anchor="middle" class="radar-sublabel">${d.total > 0 ? `${d.pct}% (${d.correct}/${d.total})` : '尚未作答'}</text>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 320 310" class="radar-svg" role="img" aria-label="六維美學能力雷達圖">
      ${rings.join('')}
      ${axes}
      <polygon points="${dataPoints}" class="radar-area" />
      ${dots}
      ${labels}
    </svg>
  `;
}

export class StatsRadarController {
  constructor({ rootEl, getDb, getState, onStateChanged, onStartWrongBookQuiz, onGoToTab }) {
    this.rootEl = rootEl;
    this.getDb = getDb;
    this.getState = getState;
    this.onStateChanged = onStateChanged;
    this.onStartWrongBookQuiz = onStartWrongBookQuiz;
    this.onGoToTab = onGoToTab;
  }

  drawShareCard(canvas) {
    const state = this.getState();
    const dims = getDimensionPercentages(state);
    const totalAns = state.quizStats?.totalAnswered || 0;
    const avgScore = totalAns > 0 ? Math.round((state.quizStats.totalScoreSum || 0) / totalAns) : 0;
    const knownCount = Object.values(state.flashcards || {}).filter((v) => v === 'known').length;
    const streak = state.daily?.streak || 0;
    const rank = getPlayerRank(totalAns);

    const isDark = state.theme === 'obsidian';
    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Background
    ctx.fillStyle = isDark ? '#0d1520' : '#f8f5ef';
    ctx.fillRect(0, 0, W, H);

    // Inner frame
    ctx.strokeStyle = isDark ? '#2d415c' : '#d8cbb8';
    ctx.lineWidth = 4;
    ctx.strokeRect(42, 42, W - 84, H - 84);

    // Header
    ctx.fillStyle = isDark ? '#e5a94c' : '#c44d34';
    ctx.font = 'bold 34px "Noto Sans TC", sans-serif';
    ctx.fillText('雲巔咒語學院 · 美學能力檢定卡', 84, 128);

    ctx.fillStyle = isDark ? '#edf2f7' : '#1e2631';
    ctx.font = 'bold 64px "Noto Serif TC", serif';
    ctx.fillText(`${rank.badge} ${rank.title}`, 84, 214);

    ctx.fillStyle = isDark ? '#a0aec0' : '#5c6675';
    ctx.font = '26px "Noto Sans TC", sans-serif';
    ctx.fillText(rank.desc.slice(0, 32), 84, 266);

    // Radar chart on Canvas
    const cx = W / 2;
    const cy = 605;
    const maxR = 235;
    const n = dims.length;
    const pt = (idx, r) => {
      const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
      return [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
    };

    ctx.strokeStyle = isDark ? '#26384f' : '#dfd5c6';
    ctx.lineWidth = 2;
    for (const ratio of [0.25, 0.5, 0.75, 1]) {
      ctx.beginPath();
      dims.forEach((_, i) => {
        const [x, y] = pt(i, maxR * ratio);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.stroke();
    }
    dims.forEach((_, i) => {
      const [x, y] = pt(i, maxR);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(x, y);
      ctx.stroke();
    });

    // Data polygon
    ctx.beginPath();
    dims.forEach((d, i) => {
      const r = d.total > 0 ? Math.max(24, (d.pct / 100) * maxR) : 18;
      const [x, y] = pt(i, r);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = isDark ? 'rgba(229, 169, 76, 0.28)' : 'rgba(196, 77, 52, 0.24)';
    ctx.fill();
    ctx.strokeStyle = isDark ? '#e5a94c' : '#c44d34';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Dimension labels
    ctx.textAlign = 'center';
    dims.forEach((d, i) => {
      const [x, y] = pt(i, maxR + 58);
      ctx.fillStyle = isDark ? '#edf2f7' : '#1e2631';
      ctx.font = 'bold 28px "Noto Sans TC", sans-serif';
      ctx.fillText(d.label, x, y);
      ctx.fillStyle = isDark ? '#e5a94c' : '#c44d34';
      ctx.font = '24px "JetBrains Mono", monospace';
      ctx.fillText(d.total > 0 ? `${d.pct}%` : '—', x, y + 32);
    });

    // KPI boxes
    ctx.textAlign = 'left';
    const kpis = [
      { label: '累計測驗', val: `${totalAns} 題` },
      { label: '平均得分', val: `${avgScore} 分` },
      { label: '每日連勝', val: `${streak} 天` },
      { label: '熟記詞條', val: `${knownCount} 個` }
    ];
    const boxW = 216;
    const gap = 22;
    const startX = 84;
    const boxY = 980;
    kpis.forEach((k, idx) => {
      const x = startX + idx * (boxW + gap);
      ctx.fillStyle = isDark ? '#152030' : '#fffdf9';
      ctx.fillRect(x, boxY, boxW, 148);
      ctx.strokeStyle = isDark ? '#2c405a' : '#e6dfd3';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, boxY, boxW, 148);

      ctx.fillStyle = isDark ? '#9fb0c7' : '#5c6675';
      ctx.font = '24px "Noto Sans TC", sans-serif';
      ctx.fillText(k.label, x + 24, boxY + 52);

      ctx.fillStyle = isDark ? '#e5a94c' : '#c44d34';
      ctx.font = 'bold 40px "JetBrains Mono", sans-serif';
      ctx.fillText(k.val, x + 24, boxY + 112);
    });

    // Footer
    ctx.fillStyle = isDark ? '#9fb0c7' : '#5c6675';
    ctx.font = '24px "Noto Sans TC", sans-serif';
    ctx.fillText('來雲巔咒語學院測測你的 AI 繪圖咒語力：', 84, 1215);
    ctx.fillStyle = isDark ? '#4ecdc4' : '#2a7b5c';
    ctx.font = 'bold 24px "JetBrains Mono", monospace';
    ctx.fillText(ACADEMY_URL, 84, 1258);
  }

  render() {
    const db = this.getDb();
    const state = this.getState();
    const dims = getDimensionPercentages(state);
    const totalAns = state.quizStats?.totalAnswered || 0;
    const avgScore = totalAns > 0 ? Math.round((state.quizStats.totalScoreSum || 0) / totalAns) : 0;
    const knownCount = Object.values(state.flashcards || {}).filter((v) => v === 'known').length;
    const streak = state.daily?.streak || 0;
    const rank = getPlayerRank(totalAns);

    const wrongBlocks = Object.entries(state.wrongBook?.blocks || {});
    const wrongTerms = Object.entries(state.wrongBook?.terms || {});
    const wrongTotal = wrongBlocks.length + wrongTerms.length;

    this.rootEl.innerHTML = `
      <div class="stats-hero-card panel-card">
        <div class="rank-showcase">
          <div class="rank-badge-lg">${rank.badge}</div>
          <div>
            <div class="rank-kicker">目前學員段位</div>
            <h2>${escapeHtml(rank.title)}</h2>
            <p class="hint-text">${escapeHtml(rank.desc)}</p>
          </div>
        </div>
        <div class="kpi-strip">
          <div class="kpi-box"><span>累計答題</span><strong>${totalAns}</strong></div>
          <div class="kpi-box"><span>平均分數</span><strong>${avgScore}</strong></div>
          <div class="kpi-box"><span>每日連勝</span><strong>${streak} 天</strong></div>
          <div class="kpi-box"><span>熟記詞條</span><strong>${knownCount}</strong></div>
        </div>
      </div>

      <div class="stats-two-col">
        <section class="panel-card">
          <div class="panel-head">
            <h3>🕸️ 六維美學能力雷達圖</h3>
            ${totalAns === 0 ? '<button type="button" class="btn btn-primary btn-sm" id="statsStartQuizBtn">去做幾題測驗 →</button>' : ''}
          </div>
          <div class="radar-wrap">${buildRadarSvg(dims)}</div>
        </section>

        <section class="panel-card">
          <div class="panel-head">
            <h3>🖼️ 一鍵生成成績分享卡</h3>
            <div class="btn-row-inline">
              <button type="button" class="btn btn-primary btn-sm" id="downloadShareCardBtn">⬇️ 下載 PNG 分享卡</button>
            </div>
          </div>
          <div class="share-canvas-wrap">
            <canvas id="shareCardCanvas" class="share-canvas"></canvas>
          </div>
        </section>
      </div>

      <section class="panel-card">
        <div class="panel-head">
          <h3>🎯 待加強錯題本 (${wrongTotal})</h3>
          ${
            wrongTotal > 0
              ? '<button type="button" class="btn btn-primary btn-sm" id="startWrongDrillBtn">立即開始錯題特訓 →</button>'
              : ''
          }
        </div>
        ${
          wrongTotal === 0
            ? '<p class="hint-text">目前沒有待加強的錯題紀錄！多挑戰幾次「看圖猜積木」與「詞條反推」來檢驗你的盲點。</p>'
            : `
          <div class="wrong-list">
            ${wrongBlocks
              .map(
                ([lbl, info]) => `
              <div class="wrong-item">
                <div>
                  <span class="cat-badge">積木</span>
                  <strong>${escapeHtml(lbl)}</strong>
                  <span class="muted-text">（答錯 ${info.misses} 次）</span>
                </div>
                <button type="button" class="btn-link" data-clear-wblock="${escapeHtml(lbl)}">標記已掌握</button>
              </div>
            `
              )
              .join('')}
            ${wrongTerms
              .map(([key, info]) => {
                const term = db.termByKey.get(key);
                return `
                  <div class="wrong-item">
                    <div>
                      <span class="cat-badge">詞條</span>
                      <strong>${escapeHtml(term ? `${term.termZh || term.termEn}${term.termEn && term.termZh ? ` (${term.termEn})` : ''}` : key)}</strong>
                      <span class="muted-text">（答錯 ${info.misses} 次）</span>
                    </div>
                    <button type="button" class="btn-link" data-clear-wterm="${escapeHtml(key)}">標記已掌握</button>
                  </div>
                `;
              })
              .join('')}
          </div>
        `
        }
      </section>
    `;

    const canvas = this.rootEl.querySelector('#shareCardCanvas');
    if (canvas) this.drawShareCard(canvas);
    this.bindEvents(canvas);
  }

  bindEvents(canvas) {
    const state = this.getState();

    const startQuizBtn = this.rootEl.querySelector('#statsStartQuizBtn');
    if (startQuizBtn) startQuizBtn.addEventListener('click', () => this.onGoToTab('quiz'));

    const drillBtn = this.rootEl.querySelector('#startWrongDrillBtn');
    if (drillBtn) drillBtn.addEventListener('click', () => this.onStartWrongBookQuiz());

    const dlBtn = this.rootEl.querySelector('#downloadShareCardBtn');
    if (dlBtn && canvas) {
      dlBtn.addEventListener('click', () => {
        const link = document.createElement('a');
        link.download = `cloudpeak-prompt-academy-card-${Date.now()}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        showToast('已下載美學能力檢定卡 PNG！');
      });
    }

    this.rootEl.querySelectorAll('[data-clear-wblock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        clearWrongBlock(state, btn.dataset.clearWblock);
        saveUserState(state);
        this.onStateChanged();
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-clear-wterm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        clearWrongTerm(state, btn.dataset.clearWterm);
        saveUserState(state);
        this.onStateChanged();
        this.render();
      });
    });
  }
}
