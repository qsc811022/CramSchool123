/**
 * cart.js — 純前端購物袋（MVP）
 * localStorage key：xiaokai-cart-v1，只保存 { id, qty }，不保存任何個資或支付資訊。
 * 每次載入都重新比對公開商品資料；下架商品不可購買，未知價格不計入小計。
 */
import {
  el, clear, img, link, formatPrice, isValidPrice, safeExternalUrl, statusBox, loadingBox, dataErrorBox, announce, toast,
} from './ui.js';
import { getCatalog, gradeShort, subjectLabel, productTypeLabel } from './data.js';

export const CART_KEY = 'xiaokai-cart-v1';
export const CART_EVENT = 'cart:change';
const HARD_LIMIT = 99;

/* ---------- 儲存層：localStorage → sessionStorage → 記憶體 ---------- */
export function createStorage(globalObj = globalThis) {
  for (const name of ['localStorage', 'sessionStorage']) {
    try {
      const store = globalObj[name];
      if (!store) continue;
      const probe = '__xiaokai_probe__';
      store.setItem(probe, '1');
      store.removeItem(probe);
      return {
        kind: name,
        getItem: (k) => store.getItem(k),
        setItem: (k, v) => store.setItem(k, v),
        removeItem: (k) => store.removeItem(k),
      };
    } catch {
      /* 被停用或無痕模式配額為 0，改用下一種 */
    }
  }
  const memory = new Map();
  return {
    kind: 'memory',
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => { memory.set(k, String(v)); },
    removeItem: (k) => { memory.delete(k); },
  };
}

/** 每項商品可購買數量上限：影音課程與電子教材每項 1 份；實體教材依 maxQuantity 設定 */
export function maxQuantityFor(course) {
  if (!course) return 1;
  if (course.productType === 'video' || course.productType === 'ebook') return 1;
  if (Number.isInteger(course.maxQuantity) && course.maxQuantity >= 1) return Math.min(course.maxQuantity, HARD_LIMIT);
  return course.productType === 'handout' ? 5 : 1;
}

export function isPurchasable(course) {
  return Boolean(course) && course.status === 'published';
}

/* ---------- 購物袋模型 ---------- */
export function createCart(storage = createStorage(), { onChange } = {}) {
  const read = () => {
    try {
      const raw = storage.getItem(CART_KEY);
      if (!raw) return [];
      const data = JSON.parse(raw);
      if (!data || data.version !== 1 || !Array.isArray(data.items)) return [];
      const seen = new Set();
      const items = [];
      for (const item of data.items) {
        if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
        if (!Number.isInteger(item.qty) || item.qty < 1) continue;
        seen.add(item.id);
        items.push({ id: item.id, qty: Math.min(item.qty, HARD_LIMIT) });
      }
      return items;
    } catch {
      return [];
    }
  };

  const write = (items) => {
    try {
      if (items.length) storage.setItem(CART_KEY, JSON.stringify({ version: 1, items: items.map(({ id, qty }) => ({ id, qty })) }));
      else storage.removeItem(CART_KEY);
    } catch {
      /* 寫入失敗（配額不足）時保留畫面狀態 */
    }
    if (onChange) onChange(items);
    return items;
  };

  return {
    storageKind: storage.kind,
    items: read,
    count: () => read().reduce((sum, i) => sum + i.qty, 0),
    has: (id) => read().some((i) => i.id === id),
    quantityOf: (id) => (read().find((i) => i.id === id) || { qty: 0 }).qty,

    /** 加入購物袋；回傳 { ok, qty, max, limited, reason } */
    add(course, qty = 1) {
      if (!isPurchasable(course)) return { ok: false, qty: 0, max: 0, limited: false, reason: 'unavailable' };
      const max = maxQuantityFor(course);
      const items = read();
      const existing = items.find((i) => i.id === course.id);
      const current = existing ? existing.qty : 0;
      const wanted = current + Math.max(1, Math.floor(qty) || 1);
      const next = Math.min(wanted, max);
      if (next === current) return { ok: false, qty: current, max, limited: true, reason: 'limit' };
      if (existing) existing.qty = next;
      else items.push({ id: course.id, qty: next });
      write(items);
      return { ok: true, qty: next, max, limited: wanted > max, reason: null };
    },

    /** 設定數量（會依商品上限修正）；qty < 1 視為移除 */
    setQty(id, qty, course) {
      const items = read();
      const item = items.find((i) => i.id === id);
      if (!item) return 0;
      const value = Math.floor(Number(qty));
      if (!Number.isFinite(value) || value < 1) {
        write(items.filter((i) => i.id !== id));
        return 0;
      }
      item.qty = Math.min(value, course ? maxQuantityFor(course) : HARD_LIMIT);
      write(items);
      return item.qty;
    },

    remove(id) {
      write(read().filter((i) => i.id !== id));
    },

    clear() {
      write([]);
    },
  };
}

/**
 * 與目前公開商品資料比對：重新取得價格、狀態與上限。
 * @param {Array<{id:string,qty:number}>} items
 * @param {Array<object>} courses 需包含「已下架」商品，才能顯示其名稱
 */
export function reconcileCart(items, courses) {
  const map = new Map(courses.map((c) => [c.id, c]));
  const lines = items.map((item) => {
    const course = map.get(item.id) || null;
    const available = isPurchasable(course);
    const max = maxQuantityFor(course);
    const qty = Math.max(1, Math.min(item.qty, max));
    const unitPrice = course && isValidPrice(course.price) ? course.price : null;
    let reason = null;
    if (!course) reason = '此商品已不存在或已下架，無法購買';
    else if (!available) reason = '此商品已下架，暫停報名';
    return {
      id: item.id,
      qty,
      max,
      course,
      available,
      reason,
      unitPrice,
      lineTotal: available && unitPrice !== null ? unitPrice * qty : null,
      adjusted: qty !== item.qty,
    };
  });
  const availableLines = lines.filter((l) => l.available);
  return {
    lines,
    summary: {
      itemCount: availableLines.reduce((s, l) => s + l.qty, 0),
      knownSubtotal: availableLines.reduce((s, l) => s + (l.lineTotal || 0), 0),
      pricedCount: availableLines.filter((l) => l.unitPrice !== null).length,
      inquiryCount: availableLines.filter((l) => l.unitPrice === null).length,
      unavailableCount: lines.length - availableLines.length,
    },
  };
}

/** 複製用的純文字清單（不含任何個資） */
export function cartToText({ lines, summary }, brandName = '蕭鎧物理x蕭騏地科') {
  const rows = lines.map((l, i) => {
    const title = l.course ? l.course.title : `商品 ${l.id}`;
    const price = !l.available ? '不可購買' : (l.unitPrice === null ? '洽詢' : formatPrice(l.unitPrice));
    return `${i + 1}. ${title} × ${l.qty}｜${price}`;
  });
  return [
    `${brandName}｜購物袋清單`,
    ...rows,
    `已知價格小計：${formatPrice(summary.knownSubtotal)}`,
    summary.inquiryCount ? `洽詢價格項目：${summary.inquiryCount} 項（未計入小計）` : null,
    '※ 此清單非訂單，不含付款或個人資料。',
  ].filter(Boolean).join('\n');
}

/* ---------- 單例與 Header 徽章 ---------- */
let instance = null;
export function getCart() {
  if (!instance) {
    instance = createCart(createStorage(), {
      onChange: () => window.dispatchEvent(new CustomEvent(CART_EVENT)),
    });
  }
  return instance;
}

export function bindCartBadge(linkNode) {
  const badge = linkNode.querySelector('.cart-badge');
  const render = () => {
    const count = getCart().count();
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.hidden = count === 0;
    linkNode.setAttribute('aria-label', count ? `購物袋，共 ${count} 件商品` : '購物袋，目前是空的');
  };
  render();
  window.addEventListener(CART_EVENT, render);
  window.addEventListener('storage', (e) => { if (e.key === CART_KEY || e.key === null) render(); });
  window.addEventListener('pageshow', render);
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 改用備援 */ }
  const area = el('textarea', { class: 'visually-hidden', readonly: true });
  area.value = text;
  document.body.append(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  area.remove();
  return ok;
}

/* ---------- cart.html ---------- */
export async function initCartPage() {
  const root = document.getElementById('cart-root');
  clear(root).append(loadingBox());
  const cart = getCart();

  let catalog;
  try {
    catalog = await getCatalog({ includeClosed: true });
  } catch (err) {
    clear(root).append(dataErrorBox(err));
    return;
  }
  const { site, courses, teacherMap } = catalog;

  const render = () => {
    const items = cart.items();
    const state = reconcileCart(items, courses);
    // 將被上限修正的數量寫回
    state.lines.filter((l) => l.adjusted).forEach((l) => cart.setQty(l.id, l.qty, l.course));
    clear(root);

    if (cart.storageKind !== 'localStorage') {
      root.append(el('div', { class: 'notice', role: 'note' },
        el('p', { text: cart.storageKind === 'sessionStorage'
          ? '瀏覽器已停用長期儲存，購物袋只會保留到關閉此分頁為止。'
          : '瀏覽器已停用儲存功能，購物袋只會保留在目前頁面，重新整理後將清空。' })));
    }

    if (!state.lines.length) {
      root.append(statusBox({
        title: '購物袋是空的',
        message: '可以先瀏覽課程，把想詢問或報名的商品加入購物袋。',
        actions: [{ label: '探索課程', href: 'courses.html', variant: 'btn--primary' }],
      }));
      return;
    }

    const list = el('ul', { class: 'cart-list', 'aria-label': '購物袋商品' });
    state.lines.forEach((line) => list.append(renderLine(line)));

    const s = state.summary;
    const registerUrl = safeExternalUrl(site.contact && site.contact.registerUrl);
    const consultUrl = safeExternalUrl(site.contact && site.contact.consultUrl);

    const summary = el('aside', { class: 'card cart-summary', 'aria-labelledby': 'cart-summary-title' },
      el('h2', { id: 'cart-summary-title', text: '購物袋摘要' }),
      el('div', { class: 'summary-row' }, el('span', { text: '可報名商品' }), el('span', { text: `${s.itemCount} 件` })),
      s.inquiryCount ? el('div', { class: 'summary-row' }, el('span', { text: '洽詢價格項目（未計入小計）' }), el('span', { text: `${s.inquiryCount} 項` })) : null,
      s.unavailableCount ? el('div', { class: 'summary-row' }, el('span', { text: '不可購買項目' }), el('span', { text: `${s.unavailableCount} 項` })) : null,
      el('div', { class: 'summary-row summary-row--total' }, el('span', { text: '已知價格小計' }), el('span', { text: formatPrice(s.knownSubtotal) })),
      el('p', { class: 'detail-note', text: '購物袋不等於完成購買：本站不建立訂單、不處理付款，也不保留名額或庫存。實際費用與報名方式以官方回覆為準。' }),
      el('button', { type: 'button', class: 'btn btn--navy btn--block', onClick: async () => {
        const ok = await copyText(cartToText(reconcileCart(cart.items(), courses)));
        toast(ok ? '已複製商品清單' : '無法自動複製，請手動選取文字');
      } }, '複製商品清單'),
      registerUrl ? link(registerUrl, { class: 'btn btn--primary btn--block' }, '前往外部報名') : null,
      consultUrl ? link(consultUrl, { class: 'btn btn--outline btn--block' }, '官方諮詢') : null,
      !registerUrl && !consultUrl ? el('p', { class: 'notice notice--info', text: '外部報名與官方諮詢管道待公布，可先複製清單保存。' }) : null,
      el('button', { type: 'button', class: 'btn btn--danger btn--block', onClick: () => {
        if (window.confirm('確定要清空購物袋嗎？')) {
          cart.clear();
          announce('購物袋已清空');
          render();
        }
      } }, '清空購物袋'));

    root.append(el('div', { class: 'cart-layout' }, el('section', { 'aria-label': '商品清單' }, list), summary));
  };

  const renderLine = (line) => {
    const c = line.course;
    const title = c ? c.title : `商品編號：${line.id}`;
    const href = c ? `course.html?id=${encodeURIComponent(c.id)}` : null;
    const teacher = c && c.teacherId ? teacherMap.get(c.teacherId) : null;

    const controls = el('div', { class: 'cart-line__controls' });
    if (line.available) {
      if (line.max > 1) {
        const qtyId = `qty-${line.id}`;
        const input = el('input', { id: qtyId, type: 'number', inputmode: 'numeric', min: '1', max: String(line.max), value: String(line.qty), 'aria-label': `${title} 數量` });
        const dec = el('button', { type: 'button', 'aria-label': '減少數量', disabled: line.qty <= 1 }, '−');
        const inc = el('button', { type: 'button', 'aria-label': '增加數量', disabled: line.qty >= line.max }, '+');
        const commit = (value) => {
          const next = cart.setQty(line.id, Math.max(1, Math.min(value, line.max)), c);
          announce(`${title} 數量已更新為 ${next}`);
          render();
          const again = document.getElementById(qtyId);
          if (again) again.focus();
        };
        dec.addEventListener('click', () => commit(line.qty - 1));
        inc.addEventListener('click', () => commit(line.qty + 1));
        input.addEventListener('change', () => commit(Number.parseInt(input.value, 10) || 1));
        controls.append(el('div', { class: 'qty' }, dec, input, inc), el('span', { class: 'qty-limit', text: `每項最多 ${line.max} 份` }));
      } else {
        controls.append(el('span', { class: 'qty-limit', text: '數量 1（此類商品每項限 1 份）' }));
      }
    }
    controls.append(el('button', { type: 'button', class: 'link-btn', 'aria-label': `移除 ${title}`, onClick: () => {
      cart.remove(line.id);
      announce(`已移除 ${title}`);
      render();
    } }, '移除'));

    return el('li', { class: `cart-line${line.available ? '' : ' cart-line--unavailable'}` },
      el('div', { class: 'cart-line__thumb' }, img({ src: c ? c.cover : null, alt: '' })),
      el('div', {},
        el('h3', { class: 'cart-line__title' }, href ? el('a', { href, text: title }) : title),
        c ? el('p', { class: 'cart-line__meta', text: [gradeShort(c.grade), subjectLabel(c.subject), productTypeLabel(c.productType), teacher ? `${teacher.name} 老師` : null].filter(Boolean).join('｜') }) : null,
        line.available
          ? el('p', { class: line.unitPrice === null ? 'price price--inquiry' : 'price', text: line.unitPrice === null ? '價格洽詢' : `${formatPrice(line.unitPrice)}${line.qty > 1 ? ` × ${line.qty}` : ''}` })
          : el('p', { class: 'badge badge--danger', text: line.reason })),
      controls);
  };

  render();
  window.addEventListener('storage', (e) => { if (e.key === CART_KEY) render(); });
}
