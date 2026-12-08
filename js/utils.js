export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatWhyAnalysisHtml(text) {
  const clean = String(text || '').trim();
  if (!clean) return '<p class="muted-text">此作品尚無文字分析筆記。</p>';
  const lines = clean.split(/\n+/).filter((l) => l.trim());
  return lines
    .map((line) => {
      let safe = escapeHtml(line.trim());
      safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      return `<p>${safe}</p>`;
    })
    .join('');
}

export function highlightPromptHtml(promptText, snippets = []) {
  const raw = String(promptText || '');
  if (!raw) return '';
  const validSnippets = snippets
    .map((s) => String(s || '').trim())
    .filter((s) => s.length >= 2 && !s.startsWith('--ar'));

  if (validSnippets.length === 0) {
    return escapeHtml(raw);
  }

  // Find non-overlapping match intervals on raw text
  const intervals = [];
  for (const sn of validSnippets) {
    const idx = raw.toLowerCase().indexOf(sn.toLowerCase());
    if (idx !== -1) {
      intervals.push([idx, idx + sn.length]);
    }
  }
  if (intervals.length === 0) {
    return escapeHtml(raw);
  }
  intervals.sort((a, b) => a[0] - b[0]);
  const merged = [intervals[0]];
  for (let i = 1; i < intervals.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = intervals[i];
    if (cur[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], cur[1]);
    } else {
      merged.push(cur);
    }
  }

  let out = '';
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) {
      out += escapeHtml(raw.slice(cursor, start));
    }
    out += `<mark class="prompt-hl">${escapeHtml(raw.slice(start, end))}</mark>`;
    cursor = end;
  }
  if (cursor < raw.length) {
    out += escapeHtml(raw.slice(cursor));
  }
  return out;
}

export function mulberry32(seedNum) {
  let a = seedNum >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function shuffleWithRng(arr, rng = Math.random) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

let toastTimer = null;
export function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2600);
}
