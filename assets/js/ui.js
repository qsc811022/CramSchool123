/**
 * ui.js — 共用 DOM 與格式化工具
 * 所有資料文字一律以 textContent / createTextNode 輸出，避免 HTML 注入。
 * 本模組頂層不存取 document，以便在 Node 單元測試中匯入。
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 建立元素：el('a', { class: 'btn', href: 'x', text: '文字' }, child...) */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = String(value);
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, String(value));
  }
  appendChildren(node, children);
  return node;
}

export function appendChildren(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
  return node;
}

/* ---------- 圖示（固定路徑資料，非使用者輸入） ---------- */
const ICONS = {
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  search: ['M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13z', 'M20 20l-4.8-4.8'],
  bag: ['M5 8h14l-1.2 12.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8L5 8z', 'M9 8V6.5a3 3 0 0 1 6 0V8'],
  chat: ['M4 5h16v11H9l-5 4V5z'],
  camera: ['M4 7h4l2-2h4l2 2h4v12H4z', 'M12 10a3 3 0 1 0 0 6a3 3 0 1 0 0-6z'],
  play: ['M3 6.5A2.5 2.5 0 0 1 5.5 4h13A2.5 2.5 0 0 1 21 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z', 'M10 9l5 3l-5 3z'],
  mail: ['M3 6h18v12H3z', 'M3 7l9 6l9-6'],
  phone: ['M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z'],
  layers: ['M12 3l9 5l-9 5l-9-5z', 'M3 13l9 5l9-5'],
  grid: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  eye: ['M2 12s3.5-7 10-7s10 7 10 7s-3.5 7-10 7S2 12 2 12z', 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z'],
  headphones: ['M4 15v-3a8 8 0 0 1 16 0v3', 'M4 15h3v5H4z', 'M17 15h3v5h-3z'],
  external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v6H4V6h6'],
};

export function icon(name, size = 22) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of ICONS[name] || []) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/* ---------- URL 驗證 ---------- */

/** 外部連結只接受 https://，其餘一律回傳 null（不顯示按鈕） */
export function safeExternalUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** 站內相對路徑（GitHub Pages 子路徑相容）或 https 圖片 */
export function safeAssetPath(path) {
  if (typeof path !== 'string') return null;
  const value = path.trim();
  if (!value) return null;
  if (/^https:\/\//i.test(value)) return safeExternalUrl(value);
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null; // javascript:, data:, http: 等
  if (value.startsWith('/') || value.startsWith('\\') || value.includes('..')) return null;
  return value;
}

/** 站內頁面連結（可含 query 與 hash），不允許協定與絕對路徑 */
export function safeInternalOrExternal(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  const value = url.trim();
  if (/^https:\/\//i.test(value)) return safeExternalUrl(value);
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('/') || value.startsWith('\\') || value.includes('..')) return null;
  return value;
}

export function isExternal(url) {
  return /^https:\/\//i.test(url || '');
}

/** 建立連結；外部連結自動加上 target 與 rel */
export function link(href, props = {}, ...children) {
  const attrs = { ...props, href };
  if (isExternal(href)) {
    attrs.target = '_blank';
    attrs.rel = 'noopener noreferrer';
  }
  return el('a', attrs, ...children);
}

/* ---------- 格式化 ---------- */
const numberFormat = new Intl.NumberFormat('zh-TW');

export function isValidPrice(price) {
  return typeof price === 'number' && Number.isFinite(price) && price >= 0;
}

export function formatPrice(price, currency = 'TWD') {
  if (!isValidPrice(price)) return '洽詢';
  const prefix = currency === 'TWD' ? 'NT$' : `${currency} `;
  return prefix + numberFormat.format(price);
}

export function formatDuration(minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h} 小時 ${m} 分鐘`;
  if (h) return `${h} 小時`;
  return `${m} 分鐘`;
}

export function formatDate(value) {
  if (!value) return null;
  const t = Date.parse(value);
  if (Number.isNaN(t)) return null;
  return new Intl.DateTimeFormat('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Taipei' }).format(new Date(t));
}

/* ---------- 頁面工具 ---------- */
export function getParams() {
  return new URLSearchParams(window.location.search);
}

export function setPageMeta(title, description) {
  document.title = title ? `${title}｜蕭鎧物理x蕭騏地科` : '蕭鎧物理x蕭騏地科';
  if (description) {
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', description);
  }
}

export function debounce(fn, wait = 200) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
  wrapped.cancel = () => clearTimeout(timer);
  return wrapped;
}

/** 狀態方塊：載入失敗、無結果、找不到資料 */
export function statusBox({ type = 'info', title, message, actions = [] }) {
  return el('div', { class: `status status--${type}`, role: type === 'error' ? 'alert' : 'status' },
    el('p', { class: 'status__title', text: title }),
    message ? el('p', { text: message }) : null,
    actions.length
      ? el('div', { class: 'status__actions' },
        actions.map((a) => (a.onClick
          ? el('button', { type: 'button', class: `btn ${a.variant || 'btn--outline'}`, text: a.label, onClick: a.onClick })
          : el('a', { class: `btn ${a.variant || 'btn--outline'}`, href: a.href, text: a.label }))))
      : null);
}

export function loadingBox(text = '資料載入中…') {
  return el('p', { class: 'loading', role: 'status', text });
}

export function dataErrorBox(error) {
  return statusBox({
    type: 'error',
    title: '資料載入失敗',
    message: `${error && error.message ? error.message : '無法讀取網站資料'}。請確認網路連線後重新整理；若在本機開啟，請使用 http 伺服器預覽（例如 python -m http.server 8000）。`,
    actions: [{ label: '重新整理', onClick: () => window.location.reload() }],
  });
}

/** 螢幕閱讀器播報 */
export function announce(message) {
  let region = document.getElementById('sr-live');
  if (!region) {
    region = el('div', { id: 'sr-live', class: 'visually-hidden', 'aria-live': 'polite', role: 'status' });
    document.body.append(region);
  }
  region.textContent = '';
  setTimeout(() => { region.textContent = message; }, 50);
}

let toastTimer = null;
export function toast(message, action) {
  document.querySelectorAll('.toast').forEach((n) => n.remove());
  const node = el('div', { class: 'toast', role: 'status' },
    el('span', { text: message }),
    action ? el('a', { href: action.href, text: action.label }) : null);
  document.body.append(node);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.remove(), 4000);
}

/** 圖片：失敗時回退到預設圖 */
export function img({ src, alt = '', fallback = 'assets/images/placeholder.svg', lazy = true, className, width, height }) {
  const safe = safeAssetPath(src) || fallback;
  const node = el('img', {
    src: safe,
    alt,
    class: className,
    loading: lazy ? 'lazy' : null,
    decoding: 'async',
    width,
    height,
  });
  node.addEventListener('error', () => {
    if (!node.src.endsWith(fallback)) node.src = fallback;
  }, { once: true });
  return node;
}
