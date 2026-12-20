// 端對端與 RWD 驗收測試（無第三方套件，透過 Chrome DevTools Protocol）
// 使用方式：
//   1. 在專案「上一層」資料夾執行：python -m http.server 8765   （模擬 GitHub Pages 子路徑）
//   2. 啟動 Chrome：chrome --headless=new --remote-debugging-port=9333 --user-data-dir=<暫存資料夾>
//   3. BASE_URL=http://127.0.0.1:8765/<專案資料夾>/ node tests/e2e-cdp.mjs
//   可選：SHOT_DIR=<資料夾> 另存截圖
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/CramSchool/';
const PORT = process.env.CDP_PORT || '9333';
const SHOT_DIR = process.env.SHOT_DIR || '';
const WIDTHS = [320, 375, 390, 768, 1024, 1440];
const PAGES = ['index.html', 'teachers.html', 'teacher.html?id=xiao-kai', 'courses.html', 'course.html?id=demo-g12-gsat-physics',
  'search.html?q=物理', 'cart.html', 'honors.html', 'faq.html', 'admin-preview.html'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));

let seq = 0;
const pending = new Map();
const listeners = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
  } else if (msg.method) listeners.forEach((fn) => fn(msg));
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});

const consoleErrors = [];
listeners.push((m) => {
  if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/favicon/.test(m.params.entry.url || '')) consoleErrors.push(`${m.params.entry.text} ${m.params.entry.url || ''}`);
});
await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');

const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const setWidth = (width) => send('Emulation.setDeviceMetricsOverride', { width, height: width < 768 ? 800 : 900, deviceScaleFactor: 1, mobile: width < 1024 });
const waitFor = async (expression, timeout = 5000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(`Boolean(${expression})`).catch(() => false)) return true;
    await sleep(100);
  }
  throw new Error(`等待逾時：${expression}`);
};
const goto = async (url) => {
  await send('Page.navigate', { url: BASE + url });
  await waitFor('document.readyState === "complete"');
  await waitFor('!document.querySelector(".loading")', 5000).catch(() => {});
  await sleep(150);
};

const results = [];
const check = async (name, fn) => {
  const before = consoleErrors.length;
  try {
    await fn();
    if (consoleErrors.length > before) throw new Error(`Console 錯誤：${consoleErrors.slice(before).join(' | ')}`);
    results.push({ name, ok: true });
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
  }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

/* ---------- 1. RWD：各頁各寬度無水平溢出 ---------- */
const OVERFLOW_JS = `(() => {
  const w = document.documentElement.clientWidth;
  const offenders = [...document.querySelectorAll('body *')].filter((el) => {
    const s = getComputedStyle(el);
    if (s.position === 'fixed' || s.visibility === 'hidden' || s.display === 'none') return false;
    if (el.closest('.site-nav') && innerWidth < 1024) return false;
    if (el.closest('.table-wrap, .visually-hidden')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && (r.right > w + 1 || r.left < -1);
  }).slice(0, 3).map((el) => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').join('.') : '') + ' right=' + Math.round(el.getBoundingClientRect().right));
  return { scroll: document.documentElement.scrollWidth, width: w, offenders };
})()`;

for (const width of WIDTHS) {
  await setWidth(width);
  for (const page of PAGES) {
    await check(`RWD ${width}px ${page}`, async () => {
      await goto(page);
      const r = await evaluate(OVERFLOW_JS);
      expect(r.scroll <= r.width && r.offenders.length === 0, `水平溢出 scrollWidth=${r.scroll} > ${r.width}：${r.offenders.join(', ')}`);
      const header = await evaluate(`(() => {
        const q = (s) => document.querySelector(s)?.getBoundingClientRect();
        const search = q('.header-search .search-form'), cart = q('.cart-link'), toggle = q('.nav-toggle'), brand = q('.brand');
        const overlap = (a, b) => a && b && a.width && b.width && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
        return { hasSearch: !!search && search.width > 0, overlap: overlap(search, cart) || overlap(brand, cart) || (toggle.width ? overlap(toggle, brand) : false) };
      })()`);
      expect(header.hasSearch, '缺少全站搜尋欄');
      expect(!header.overlap, 'Header 元件重疊');
      if (SHOT_DIR && (width === 375 || width === 1440)) {
        const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        await writeFile(path.join(SHOT_DIR, `${width}-${page.replace(/[^a-z0-9]+/gi, '_')}.png`), Buffer.from(shot.data, 'base64'));
      }
    });
  }
}

/* ---------- 2. 功能 ---------- */
await setWidth(375);

await check('手機漢堡選單可開啟、Escape 關閉，五個主選單完整', async () => {
  await goto('index.html');
  await evaluate('document.querySelector(".nav-toggle").click()');
  await sleep(350);
  const open = await evaluate(`({ expanded: document.querySelector('.nav-toggle').getAttribute('aria-expanded'), visible: getComputedStyle(document.querySelector('.site-nav')).visibility, links: [...document.querySelectorAll('.site-nav__link')].map(a => a.textContent) })`);
  expect(open.expanded === 'true' && open.visible === 'visible', '選單未開啟');
  expect(JSON.stringify(open.links) === JSON.stringify(['首頁', '師資介紹', '所有商品', '榮譽榜', '常見 QA']), `主選單錯誤：${open.links}`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(350);
  expect(await evaluate(`document.querySelector('.nav-toggle').getAttribute('aria-expanded')`) === 'false', 'Escape 未關閉選單');
});

await check('搜尋建議：最多 6 筆、方向鍵、Escape 關閉', async () => {
  await goto('index.html');
  await evaluate(`(() => { const i = document.querySelector('.search-input'); i.focus(); i.value = '高一'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await waitFor(`document.querySelectorAll('.suggestions [role=option]').length > 0`);
  const n = await evaluate(`document.querySelectorAll('.suggestions [role=option]').length`);
  expect(n > 0 && n <= 6, `建議數量 ${n}`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
  expect(await evaluate(`document.querySelector('.search-input').getAttribute('aria-activedescendant')`), '方向鍵未選取建議');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  expect(await evaluate(`document.querySelector('.suggestions').hidden`), 'Escape 未關閉建議');
});

await check('搜尋欄：空查詢提示、Enter 送出到 search.html', async () => {
  await goto('index.html');
  await evaluate(`document.querySelector('.search-form').requestSubmit()`);
  expect(await evaluate(`!document.querySelector('.search-hint').hidden`), '空查詢未提示');
  await evaluate(`(() => { const i = document.querySelector('.search-input'); i.value = '  物理  '; document.querySelector('.search-form').requestSubmit(); })()`);
  await sleep(500);
  await waitFor(`location.pathname.endsWith('search.html')`);
  await waitFor(`document.querySelector('#search-results .result-count')`);
  expect(await evaluate(`new URLSearchParams(location.search).get('q')`) === '物理', 'q 未清理前後空白');
});

await check('search.html：「物理」找到課程與師資；空字串、特殊字元、無結果不出錯', async () => {
  await goto('search.html?q=物理');
  const r = await evaluate(`({ courses: !!document.getElementById('sg-courses'), teachers: document.getElementById('sg-teachers')?.textContent || '', draft: document.body.textContent.includes('已下架') })`);
  expect(r.courses && r.teachers.includes('師資'), '物理搜尋缺少課程或師資');
  expect(!(await evaluate(`[...document.querySelectorAll('.course-card a')].some(a => a.href.includes('demo-g12-gsat-earth'))`)), '已下架商品出現在搜尋');
  await goto('search.html?q=');
  expect((await evaluate(`document.querySelector('.status__title').textContent`)) === '請輸入關鍵字', '空查詢提示錯誤');
  await goto(`search.html?q=${encodeURIComponent('<img src=x onerror=alert(1)>.*[')}`);
  expect((await evaluate(`document.querySelector('.status__title').textContent`)) === '找不到符合的結果', '特殊字元處理錯誤');
  expect(!(await evaluate(`!!document.querySelector('#search-results img[src=x]')`)), '發生 HTML 注入');
});

await check('商品列表：年級＋科目篩選後切換六種排序仍符合篩選、洽詢置末、URL 保存', async () => {
  await goto('courses.html?grade=12&subject=physics');
  const options = await evaluate(`[...document.querySelectorAll('#course-sort option')].map(o => o.value)`);
  expect(JSON.stringify(options) === JSON.stringify(['featured', 'newest', 'oldest', 'price-asc', 'price-desc', 'name']), '排序選項不正確');
  for (const v of options) {
    await evaluate(`(() => { const s = document.getElementById('course-sort'); s.value = '${v}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const r = await evaluate(`({ n: document.querySelectorAll('#course-list .course-card').length, ok: [...document.querySelectorAll('#course-list .course-card')].every(c => c.textContent.includes('高三') && c.textContent.includes('物理')), url: location.search })`);
    expect(r.n === 3 && r.ok, `sort=${v} 結果不符篩選（${r.n}）`);
    expect(r.url.includes('grade=12') && r.url.includes('subject=physics') && (v === 'featured' || r.url.includes(`sort=${v}`)), `URL 狀態錯誤 ${r.url}`);
  }
  await send('Page.reload');
  await waitFor(`document.querySelectorAll('#course-list .course-card').length === 3`);
  expect(await evaluate(`document.getElementById('course-sort').value`) === 'name', '重新整理後排序未恢復');
  expect(await evaluate(`document.querySelector('input[name=grade][value="12"]').checked`), '重新整理後年級未恢復');
});

await check('商品列表：返回上一頁保留篩選狀態', async () => {
  await goto('courses.html?grade=10&sort=newest');
  await evaluate(`document.querySelector('#course-list .course-card__title a').click()`);
  await waitFor(`location.pathname.endsWith('course.html')`);
  await waitFor(`document.querySelector('.detail-info')`);
  await send('Page.navigateToHistoryEntry', { entryId: (await send('Page.getNavigationHistory')).entries.slice(-2)[0].id });
  await waitFor(`location.pathname.endsWith('courses.html') && document.querySelectorAll('#course-list .course-card').length > 0`);
  expect(await evaluate(`location.search.includes('grade=10') && document.getElementById('course-sort').value === 'newest'`), '返回後狀態遺失');
});

await check('商品列表：高二無課程顯示規劃中、清除條件、header 搜尋與分類交集', async () => {
  await goto('courses.html?grade=11');
  expect((await evaluate(`document.querySelector('#course-list .status__title').textContent`)) === '高二課程規劃中', '高二空狀態錯誤');
  await evaluate(`document.querySelector('#course-list .status button').click()`);
  const all = await evaluate(`document.querySelectorAll('#course-list .course-card').length`);
  expect(all === 11, `清除後應顯示 11 項公開商品，實際 ${all}`);
  await goto('courses.html?grade=12');
  await evaluate(`(() => { const i = document.querySelector('.header-search .search-input'); i.value = '物理'; document.querySelector('.header-search .search-form').requestSubmit(); })()`);
  await sleep(200);
  const r = await evaluate(`({ path: location.pathname, s: location.search, n: document.querySelectorAll('#course-list .course-card').length })`);
  expect(r.path.endsWith('courses.html') && r.s.includes('grade=12') && r.s.includes('q='), `未在列表內交集搜尋 ${r.s}`);
  expect(r.n === 3, `高三＋物理應為 3 項，實際 ${r.n}`);
});

await check('商品詳情：無效、缺失、下架 ID 正確處理', async () => {
  await goto('course.html?id=not-exist');
  expect((await evaluate(`document.querySelector('.status__title').textContent`)) === '找不到商品', '無效 ID');
  expect(await evaluate(`!!document.querySelector('.status a[href="courses.html"]')`), '缺少返回入口');
  await goto('course.html');
  expect((await evaluate(`document.querySelector('.status__title').textContent`)) === '找不到商品', '缺失 ID');
  await goto('course.html?id=demo-g12-gsat-earth');
  const closed = await evaluate(`({ notice: !!document.querySelector('.notice--danger'), disabled: [...document.querySelectorAll('.detail-actions button')].every(b => b.disabled) })`);
  expect(closed.notice && closed.disabled, '下架商品未標示或仍可加入');
});

await check('商品詳情：完整區塊、洽詢價格、無效連結不顯示按鈕', async () => {
  await goto('course.html?id=demo-g10-physics');
  const r = await evaluate(`({
    h2: [...document.querySelectorAll('.detail-section h2')].map(h => h.textContent),
    price: document.querySelector('.detail-price .price').textContent,
    trial: [...document.querySelectorAll('a')].some(a => a.textContent === '免費試聽'),
    ext: [...document.querySelectorAll('a')].some(a => a.textContent === '外部報名'),
    crumb: !!document.querySelector('.breadcrumb'),
    bar: !!document.querySelector('.action-bar'),
  })`);
  for (const h of ['課程介紹', '適合對象', '課程大綱', '教材', '觀看期限', '相關商品', '常見問題']) expect(r.h2.includes(h), `缺少區塊 ${h}`);
  expect(r.price === '價格洽詢', '價格應為洽詢');
  expect(!r.trial && !r.ext, '未設定連結卻顯示按鈕');
  expect(r.crumb && r.bar, '缺少麵包屑或手機操作列');
});

await check('購物袋：加入、上限、徽章、重新整理保留、數量、移除、清空', async () => {
  await goto('cart.html');
  await evaluate(`localStorage.removeItem('xiaokai-cart-v1')`);
  await goto('course.html?id=demo-g12-gsat-physics');
  await evaluate(`document.querySelector('.detail-actions button').click()`);
  expect(await evaluate(`document.querySelector('.cart-badge').textContent`) === '1', '徽章未更新');
  expect(await evaluate(`document.querySelector('.detail-actions button').disabled`), '影音課程應限 1 份');
  await goto('course.html?id=demo-g12-ast-physics-handout');
  await evaluate(`document.querySelector('.detail-actions button').click()`);
  await evaluate(`document.querySelector('.detail-actions button').click()`);
  expect(await evaluate(`document.querySelector('.cart-badge').textContent`) === '3', '講義數量錯誤');
  // 模擬已下架商品殘留在購物袋
  await evaluate(`(() => { const d = JSON.parse(localStorage.getItem('xiaokai-cart-v1')); d.items.push({ id: 'demo-g12-gsat-earth', qty: 1 }, { id: 'deleted-item', qty: 1 }); localStorage.setItem('xiaokai-cart-v1', JSON.stringify(d)); })()`);
  await goto('cart.html');
  const r = await evaluate(`({ lines: document.querySelectorAll('.cart-line').length, unavailable: document.querySelectorAll('.cart-line--unavailable').length, total: document.querySelector('.summary-row--total').textContent, stored: localStorage.getItem('xiaokai-cart-v1') })`);
  expect(r.lines === 4 && r.unavailable === 2, `購物袋行數錯誤 ${r.lines}/${r.unavailable}`);
  expect(r.total.includes('NT$0'), '未知價格不得計入小計');
  expect(!/name|phone|email|price/i.test(r.stored), 'localStorage 存了不該存的資料');
  await evaluate(`document.querySelector('.qty button[aria-label="增加數量"]').click()`);
  expect(await evaluate(`document.querySelector('.qty input').value`) === '3', '數量增加失敗');
  expect(await evaluate(`document.querySelector('.qty button[aria-label="增加數量"]').disabled`), '已達上限仍可增加');
  await evaluate(`[...document.querySelectorAll('.cart-line--unavailable .link-btn')].forEach(b => b.click())`);
  await sleep(50);
  await evaluate(`document.querySelectorAll('.cart-line--unavailable .link-btn').forEach(b => b.click())`);
  expect(await evaluate(`document.querySelectorAll('.cart-line').length`) === 2, '移除失敗');
  await evaluate(`window.confirm = () => true; [...document.querySelectorAll('.cart-summary button')].find(b => b.textContent === '清空購物袋').click()`);
  expect((await evaluate(`document.querySelector('.status__title').textContent`)) === '購物袋是空的', '清空失敗');
  expect(await evaluate(`document.querySelector('.cart-badge').hidden`), '清空後徽章未隱藏');
});

await check('師資：五個科目入口、篩選、無效／缺失 ID', async () => {
  await goto('teachers.html');
  const entries = await evaluate(`[...document.querySelectorAll('#subject-entries .chip')].map(b => b.textContent)`);
  expect(JSON.stringify(entries) === JSON.stringify(['全部科目', '物理', '地科', '化學', '生物', '國文']), `科目入口 ${entries}`);
  await evaluate(`[...document.querySelectorAll('#subject-entries .chip')][3].click()`);
  expect(await evaluate(`document.querySelectorAll('#teacher-list .teacher-card').length`) === 1, '科目篩選錯誤');
  expect(await evaluate(`location.search`) === '?subject=chemistry', '篩選未寫入 URL');
  await goto('teacher.html?id=nobody');
  expect((await evaluate(`document.querySelector('.status__title').textContent`)) === '找不到教師', '無效教師 ID');
  await goto('teacher.html');
  expect((await evaluate(`document.querySelector('.status__title').textContent`)) === '找不到教師', '缺失教師 ID');
  await goto('teacher.html?id=xiao-kai&sort=name');
  expect(await evaluate(`document.getElementById('teacher-sort').value`) === 'name', '教師頁排序未讀取 URL');
});

await check('榮譽榜：無資料顯示成果整理中；FAQ 使用 details 並可由錨點開啟', async () => {
  await goto('honors.html');
  expect((await evaluate(`document.querySelector('#honor-list .status__title').textContent`)) === '成果整理中', '榮譽榜空狀態');
  await goto('faq.html#faq-refund-policy');
  await sleep(200);
  const r = await evaluate(`({ n: document.querySelectorAll('details.faq-item').length, open: document.getElementById('faq-refund-policy')?.open, cats: [...document.querySelectorAll('#faq-nav a')].map(a => a.textContent) })`);
  expect(r.n === 9 && r.open, 'FAQ 錨點未展開');
  expect(JSON.stringify(r.cats) === JSON.stringify(['如何選課', '試聽方式', '教材配送', '觀看期限', '付款方式', '退費規則', '聯絡客服']), 'FAQ 分類錯誤');
});

await check('頁尾：社群連結有效且另開新視窗，無無效按鈕', async () => {
  await goto('index.html');
  const r = await evaluate(`[...document.querySelectorAll('a')].filter(a => !a.getAttribute('href') || a.getAttribute('href') === '#' || /^(javascript|http:)/.test(a.getAttribute('href'))).length`);
  expect(r === 0, `發現 ${r} 個無效連結`);
  const footer = await evaluate(`[...document.querySelectorAll('.site-footer a[href^="https://"]')].map(a => a.href + '|' + a.target)`);
  expect(footer.some((s) => s.startsWith('https://www.youtube.com/@xiaokai.xiaochi|_blank')), '頁尾缺少 YouTube 連結');
  expect(footer.some((s) => s.startsWith('https://lin.ee/r3sEMR3|_blank')), '頁尾缺少 LINE@ 連結');
});

await check('資料載入失敗時顯示提示', async () => {
  await send('Fetch.enable', { patterns: [{ urlPattern: '*data/courses.json*' }] });
  const handler = (m) => { if (m.method === 'Fetch.requestPaused') send('Fetch.failRequest', { requestId: m.params.requestId, errorReason: 'Failed' }); };
  listeners.push(handler);
  const before = consoleErrors.length;
  await goto('courses.html');
  await waitFor(`document.querySelector('.status--error')`);
  expect((await evaluate(`document.querySelector('.status--error .status__title').textContent`)) === '資料載入失敗', '未顯示載入失敗');
  listeners.splice(listeners.indexOf(handler), 1);
  await send('Fetch.disable');
  consoleErrors.length = before; // 網路失敗本身會產生預期的 console 錯誤
});

await check('管理預覽：載入資料、驗證錯誤提示、新增並匯出', async () => {
  await goto('admin-preview.html');
  await evaluate(`localStorage.removeItem('xiaokai-admin-draft-v1')`);
  await goto('admin-preview.html');
  await waitFor(`document.querySelectorAll('.admin-table tbody tr').length === 12`);
  await evaluate(`(() => { const f = document.querySelector('.admin-form'); f.elements.id.value = 'Bad ID'; f.elements.title.value = ''; f.elements.price.value = '-5'; f.requestSubmit(); })()`);
  const errs = await evaluate(`[...document.querySelectorAll('.admin-form .error-list li')].map(li => li.textContent)`);
  expect(errs.length >= 3, `表單錯誤提示不足：${errs}`);
  await evaluate(`(() => { const f = document.querySelector('.admin-form'); f.elements.id.value = 'test-new-course'; f.elements.title.value = '測試新增商品'; f.elements.price.value = '1200'; f.elements.status.value = 'published'; f.requestSubmit(); })()`);
  expect(await evaluate(`document.querySelectorAll('.admin-table tbody tr').length`) === 13, '新增失敗');
  expect(await evaluate(`JSON.parse(localStorage.getItem('xiaokai-admin-draft-v1')).courses.some(c => c.id === 'test-new-course' && c.price === 1200)`), '草稿未保存');
  expect(await evaluate(`document.querySelector('#admin-preview .course-card .price').textContent`) === 'NT$1,200', '預覽價格錯誤');
  await evaluate(`localStorage.removeItem('xiaokai-admin-draft-v1')`);
});

await check('瀏覽器單元測試頁全部通過', async () => {
  await goto('tests/index.html');
  await waitFor(`document.body.dataset.testsDone`);
  expect(await evaluate(`document.body.dataset.testsDone`) === 'pass', await evaluate(`document.getElementById('summary').textContent`));
});

/* ---------- 報告 ---------- */
let failed = 0;
for (const r of results) {
  if (r.ok) console.log(`  ✓ ${r.name}`);
  else { failed += 1; console.log(`  ✗ ${r.name}\n    ${r.error}`); }
}
console.log(`\n${results.length - failed} passed, ${failed} failed, ${results.length} total`);
await fetch(`http://127.0.0.1:${PORT}/json/close/${target.id}`).catch(() => {});
ws.close();
process.exit(failed ? 1 : 0);
