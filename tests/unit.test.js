/**
 * unit.test.js — 純邏輯單元測試（瀏覽器 tests/index.html 與 Node tests/run-node.mjs 共用）
 * 不依賴任何測試框架。
 */
import { sortCourses, normalizeSortKey, SORT_OPTIONS } from '../assets/js/sort.js';
import { tokenize, matchesTokens, searchAll, buildSuggestions, normalizeText } from '../assets/js/search.js';
import { parseFilters, filtersToQuery, filterCourses } from '../assets/js/courses.js';
import { createCart, createStorage, reconcileCart, maxQuantityFor, cartToText, CART_KEY } from '../assets/js/cart.js';
import { validateCourse, validateCourses, normalizeCourse } from '../assets/js/data.js';
import { safeExternalUrl, safeAssetPath, formatPrice } from '../assets/js/ui.js';
import { checkImageMeta, sniffImageType, parseImport, buildPublicExport } from '../assets/js/admin.js';

/* ---------- 迷你測試框架 ---------- */
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
class AssertionError extends Error {}
const assert = (cond, msg = 'assertion failed') => { if (!cond) throw new AssertionError(msg); };
const eq = (actual, expected, msg = '') => {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new AssertionError(`${msg}\n    expected: ${e}\n    actual:   ${a}`);
};

/* ---------- 測試資料（僅供測試，不會出現在網站） ---------- */
const fixture = [
  { id: 'a', title: '高一物理', grade: 10, subject: 'physics', examType: null, teacherId: 't1', productType: 'video', price: 3000, status: 'published', featured: false, sortOrder: 30, publishedAt: '2026-01-10T00:00:00+08:00', tags: [] },
  { id: 'b', title: '學測物理', grade: 12, subject: 'physics', examType: 'gsat', teacherId: 't1', productType: 'video', price: null, status: 'published', featured: true, sortOrder: 20, publishedAt: '2026-03-01T00:00:00+08:00', tags: ['衝刺'] },
  { id: 'c', title: '分科化學', grade: 12, subject: 'chemistry', examType: 'ast', teacherId: 't2', productType: 'video', price: 1500, status: 'published', featured: true, sortOrder: 10, publishedAt: null, tags: [] },
  { id: 'd', title: '物理講義', grade: 12, subject: 'physics', examType: 'gsat', teacherId: 't1', productType: 'handout', price: 1500, status: 'published', featured: false, sortOrder: 10, publishedAt: '2026-02-01T00:00:00+08:00', maxQuantity: 3, tags: [] },
  { id: 'e', title: 'Physics Draft', grade: 10, subject: 'physics', examType: null, teacherId: null, productType: 'video', price: 100, status: 'draft', featured: true, sortOrder: 1, publishedAt: '2026-05-01T00:00:00+08:00', tags: [] },
  { id: 'f', title: '地科總複習', grade: 12, subject: 'earth', examType: 'gsat', teacherId: null, productType: 'video', price: 900, status: 'closed', featured: false, sortOrder: 40, publishedAt: '2026-04-01T00:00:00+08:00', tags: [] },
];
const teachers = [
  { id: 't1', name: '測試甲', subjects: ['physics'], bio: '', highlights: [], published: true },
  { id: 't2', name: '測試乙', subjects: ['chemistry'], bio: '', highlights: [], published: true },
  { id: 't3', name: '未發布', subjects: ['physics'], bio: '', highlights: [], published: false },
];
const faq = [
  { id: 'q1', category: '試聽方式', question: '可以試聽物理嗎', answer: '可以', published: true },
  { id: 'q2', category: '退費規則', question: '退費', answer: '待確認', published: true },
];
const teacherMap = new Map(teachers.map((t) => [t.id, t]));
const ids = (list) => list.map((c) => c.id);
const published = fixture.filter((c) => c.status === 'published');

/* ---------- 排序 ---------- */
test('排序：六種選項皆存在', () => {
  eq(SORT_OPTIONS.map((o) => o.value), ['featured', 'newest', 'oldest', 'price-asc', 'price-desc', 'name']);
});
test('排序：特色（featured 優先，再依 sortOrder，同值依 id）', () => {
  eq(ids(sortCourses(published, 'featured')), ['c', 'b', 'd', 'a']);
});
test('排序：最新上架，無日期置末', () => {
  eq(ids(sortCourses(published, 'newest')), ['b', 'd', 'a', 'c']);
});
test('排序：最早上架，無日期置末', () => {
  eq(ids(sortCourses(published, 'oldest')), ['a', 'd', 'b', 'c']);
});
test('排序：價格由低到高，洽詢置末，同價依 sortOrder、id', () => {
  eq(ids(sortCourses(published, 'price-asc')), ['c', 'd', 'a', 'b']);
});
test('排序：價格由高到低，洽詢置末', () => {
  eq(ids(sortCourses(published, 'price-desc')), ['a', 'c', 'd', 'b']);
});
test('排序：商品名稱使用 zh-Hant-TW collator', () => {
  const collator = new Intl.Collator('zh-Hant-TW');
  const expected = [...published].sort((x, y) => collator.compare(x.title, y.title)).map((c) => c.id);
  eq(ids(sortCourses(published, 'name')), expected);
});
test('排序：不修改原陣列、無效排序值回到預設', () => {
  const copy = [...published];
  sortCourses(published, 'price-desc');
  eq(ids(published), ids(copy));
  eq(normalizeSortKey('hot'), 'featured');
  eq(normalizeSortKey(null), 'featured');
});

/* ---------- 搜尋 ---------- */
test('搜尋：前後空白清理、英文大小寫忽略、全形轉半形', () => {
  eq(tokenize('  Physics   物理 '), ['physics', '物理']);
  eq(normalizeText('ＡＢＣ'), 'abc');
});
test('搜尋：多關鍵字 AND 比對', () => {
  assert(matchesTokens('學測物理 高三', tokenize('物理 高三')));
  assert(!matchesTokens('學測物理 高三', tokenize('物理 高一')));
});
test('搜尋：「物理」可找到已發布物理課程與師資，不含草稿與已下架', () => {
  const r = searchAll('物理', { courses: fixture, teachers, faq });
  eq(ids(r.courses).sort(), ['a', 'b', 'd']);
  eq(ids(r.teachers), ['t1']);
  eq(ids(r.faq), ['q1']);
});
test('搜尋：草稿英文標題不會被搜到', () => {
  const r = searchAll('draft', { courses: fixture, teachers, faq });
  eq(r.courses.length, 0);
});
test('搜尋：空字串、特殊字元與超長字串不拋錯', () => {
  for (const q of ['', '   ', '.*+?^${}()|[]\\', '<script>alert(1)</script>', '%', 'x'.repeat(5000), null, undefined]) {
    const r = searchAll(q, { courses: fixture, teachers, faq });
    assert(Array.isArray(r.courses), `query ${String(q).slice(0, 10)} 失敗`);
  }
  eq(searchAll('', { courses: fixture, teachers, faq }).total, 0);
});
test('搜尋：可用教師姓名找到課程', () => {
  const r = searchAll('測試乙', { courses: fixture, teachers, faq });
  eq(ids(r.courses), ['c']);
});
test('搜尋建議：最多 6 筆', () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ ...fixture[0], id: `m${i}` }));
  const r = searchAll('物理', { courses: many, teachers, faq });
  eq(buildSuggestions(r).length, 6);
});

/* ---------- 篩選＋URL 狀態 ---------- */
test('篩選：年級＋科目篩選後切換六種排序，結果仍符合篩選', () => {
  const f = { grade: 12, subject: 'physics', exam: null, q: '' };
  for (const o of SORT_OPTIONS) {
    const result = sortCourses(filterCourses(fixture, f, teacherMap), o.value);
    eq(ids(result).sort(), ['b', 'd'], `sort=${o.value}`);
  }
});
test('篩選：考試類型＋關鍵字交集', () => {
  eq(ids(filterCourses(fixture, { grade: null, subject: null, exam: 'gsat', q: '講義' }, teacherMap)), ['d']);
});
test('URL 狀態：解析與序列化可往返，無效值被忽略', () => {
  const f = parseFilters(new URLSearchParams('grade=12&subject=physics&exam=gsat&q=%20物理%20&sort=price-asc'));
  eq(f, { grade: 12, subject: 'physics', exam: 'gsat', q: '物理', sort: 'price-asc' });
  eq(filtersToQuery(f), new URLSearchParams({ grade: '12', subject: 'physics', exam: 'gsat', q: '物理', sort: 'price-asc' }).toString());
  const bad = parseFilters(new URLSearchParams('grade=9&subject=math&exam=x&sort=hot'));
  eq(bad, { grade: null, subject: null, exam: null, q: '', sort: 'featured' });
  eq(filtersToQuery(bad), '');
});

/* ---------- 購物袋 ---------- */
const memoryStorage = () => createStorage({});
const byId = (id) => fixture.find((c) => c.id === id);

test('購物袋：停用 localStorage/sessionStorage 時改用記憶體備援', () => {
  const throwing = { getItem() { throw new Error('x'); }, setItem() { throw new Error('denied'); }, removeItem() {} };
  eq(createStorage({ localStorage: throwing, sessionStorage: throwing }).kind, 'memory');
  eq(createStorage({ localStorage: throwing, sessionStorage: { setItem() {}, getItem() { return null; }, removeItem() {} } }).kind, 'sessionStorage');
});
test('購物袋：影音課程每項最多 1 份', () => {
  const cart = createCart(memoryStorage());
  eq(cart.add(byId('a')).ok, true);
  const second = cart.add(byId('a'));
  eq(second.ok, false);
  eq(second.reason, 'limit');
  eq(cart.count(), 1);
});
test('購物袋：實體教材依 maxQuantity 限制', () => {
  const cart = createCart(memoryStorage());
  eq(maxQuantityFor(byId('d')), 3);
  cart.add(byId('d')); cart.add(byId('d')); cart.add(byId('d'));
  eq(cart.add(byId('d')).reason, 'limit');
  eq(cart.setQty('d', 10, byId('d')), 3);
  eq(cart.setQty('d', 2, byId('d')), 2);
  eq(cart.count(), 2);
});
test('購物袋：下架或草稿商品不可加入', () => {
  const cart = createCart(memoryStorage());
  eq(cart.add(byId('f')).reason, 'unavailable');
  eq(cart.add(byId('e')).reason, 'unavailable');
  eq(cart.add(null).reason, 'unavailable');
  eq(cart.count(), 0);
});
test('購物袋：移除、數量 0 視為移除、清空', () => {
  const cart = createCart(memoryStorage());
  cart.add(byId('a')); cart.add(byId('b')); cart.add(byId('d'));
  cart.remove('a');
  eq(ids(cart.items()), ['b', 'd']);
  cart.setQty('d', 0, byId('d'));
  eq(ids(cart.items()), ['b']);
  cart.clear();
  eq(cart.items(), []);
});
test('購物袋：重新整理保留（同一儲存體重新建立）且只存 id 與 qty', () => {
  const storage = memoryStorage();
  createCart(storage).add(byId('d'));
  const raw = JSON.parse(storage.getItem(CART_KEY));
  eq(raw, { version: 1, items: [{ id: 'd', qty: 1 }] });
  eq(createCart(storage).items(), [{ id: 'd', qty: 1 }]);
});
test('購物袋：損毀或舊版資料安全忽略', () => {
  const storage = memoryStorage();
  storage.setItem(CART_KEY, '{not json');
  eq(createCart(storage).items(), []);
  storage.setItem(CART_KEY, JSON.stringify({ version: 0, items: [{ id: 'a', qty: 1 }] }));
  eq(createCart(storage).items(), []);
  storage.setItem(CART_KEY, JSON.stringify({ version: 1, items: [{ id: 'a', qty: -1 }, { id: 'b', qty: 1.5 }, { id: 'c', qty: 2 }, { id: 'c', qty: 1 }, 5] }));
  eq(createCart(storage).items(), [{ id: 'c', qty: 2 }]);
});
test('購物袋比對：下架、不存在商品不可購買；未知價格不計入小計', () => {
  const items = [{ id: 'a', qty: 1 }, { id: 'b', qty: 1 }, { id: 'd', qty: 2 }, { id: 'f', qty: 1 }, { id: 'zzz', qty: 1 }];
  const { lines, summary } = reconcileCart(items, fixture);
  eq(lines.map((l) => l.available), [true, true, true, false, false]);
  eq(summary.knownSubtotal, 3000 + 1500 * 2);
  eq(summary.inquiryCount, 1);
  eq(summary.unavailableCount, 2);
  eq(summary.itemCount, 4);
  assert(lines[4].reason.includes('不存在'));
});
test('購物袋比對：價格變更時以最新公開資料計算；超過上限的數量會修正', () => {
  const updated = fixture.map((c) => (c.id === 'd' ? { ...c, price: 2000, maxQuantity: 1 } : c));
  const { lines, summary } = reconcileCart([{ id: 'd', qty: 3 }], updated);
  eq(lines[0].qty, 1);
  eq(lines[0].adjusted, true);
  eq(summary.knownSubtotal, 2000);
});
test('購物袋：複製清單文字不含個資且標示非訂單', () => {
  const text = cartToText(reconcileCart([{ id: 'b', qty: 1 }], fixture));
  assert(text.includes('學測物理 × 1｜洽詢'));
  assert(text.includes('非訂單'));
});

/* ---------- 資料驗證 ---------- */
const valid = {
  id: 'demo-g10-physics', title: '高一物理基礎課程（展示範例）', grade: 10, subject: 'physics', examType: null, teacherId: null,
  productType: 'video', price: null, currency: 'TWD', cover: 'assets/images/placeholder.svg', description: '展示用商品，正式內容待確認',
  syllabus: [], durationMinutes: null, trialUrl: null, purchaseUrl: null, status: 'draft', featured: false, sortOrder: 10,
};
test('驗證：規格書範例資料模型通過', () => {
  eq(validateCourse(valid), []);
});
test('驗證：價格為負、教師不存在、http 連結、錯誤 ID 都會被擋下', () => {
  const errors = validateCourse({ ...valid, id: 'Bad ID', price: -1, teacherId: 'nobody', trialUrl: 'http://x.com', purchaseUrl: 'javascript:alert(1)' }, { teacherIds: new Set(['t1']) });
  assert(errors.some((e) => e.startsWith('id')));
  assert(errors.some((e) => e.startsWith('price')));
  assert(errors.some((e) => e.startsWith('teacherId')));
  assert(errors.some((e) => e.startsWith('trialUrl')));
  assert(errors.some((e) => e.startsWith('purchaseUrl')));
});
test('驗證：ID 重複會被偵測', () => {
  const r = validateCourses([valid, { ...valid }]);
  eq(r.ok, false);
  assert(r.items[0].errors.some((e) => e.includes('重複')));
});
test('驗證：非陣列資料', () => {
  eq(validateCourses({}).ok, false);
});
test('正規化：缺欄位補預設、不安全路徑改為預設封面', () => {
  const c = normalizeCourse({ id: 'x', title: 't', cover: 'javascript:alert(1)', price: -5, status: 'weird' });
  eq(c.cover, 'assets/images/placeholder.svg');
  eq(c.price, null);
  eq(c.status, 'draft');
  eq(c.images, []);
});

/* ---------- URL 與格式 ---------- */
test('安全：外部連結只接受 https', () => {
  eq(safeExternalUrl('https://example.com/a'), 'https://example.com/a');
  eq(safeExternalUrl('http://example.com'), null);
  eq(safeExternalUrl('javascript:alert(1)'), null);
  eq(safeExternalUrl(''), null);
  eq(safeExternalUrl(null), null);
});
test('安全：圖片路徑只接受站內相對路徑或 https', () => {
  eq(safeAssetPath('assets/images/a.jpg'), 'assets/images/a.jpg');
  eq(safeAssetPath('/assets/a.jpg'), null);
  eq(safeAssetPath('../secret.jpg'), null);
  eq(safeAssetPath('data:image/svg+xml,<svg/>'), null);
  eq(safeAssetPath('//evil.com/a.jpg'), null);
});
test('格式：未提供價格顯示「洽詢」', () => {
  eq(formatPrice(null), '洽詢');
  eq(formatPrice(-1), '洽詢');
  eq(formatPrice(12000), 'NT$12,000');
  eq(formatPrice(0), 'NT$0');
});

/* ---------- 管理預覽 ---------- */
test('管理：圖片接受 JPEG/PNG/WebP、拒絕 SVG 與超過 5MB', () => {
  eq(checkImageMeta({ name: 'a.jpg', type: 'image/jpeg', size: 1000 }), null);
  eq(checkImageMeta({ name: 'a.webp', type: 'image/webp', size: 5 * 1024 * 1024 }), null);
  assert(checkImageMeta({ name: 'a.svg', type: 'image/svg+xml', size: 10 }).includes('SVG'));
  assert(checkImageMeta({ name: 'a.png.svg', type: 'image/png', size: 10 }).includes('SVG'));
  assert(checkImageMeta({ name: 'a.gif', type: 'image/gif', size: 10 }).includes('僅接受'));
  assert(checkImageMeta({ name: 'a.png', type: 'image/png', size: 5 * 1024 * 1024 + 1 }).includes('5MB'));
});
test('管理：以檔頭辨識真實圖片格式', () => {
  eq(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  eq(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png');
  eq(sniffImageType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])), 'image/webp');
  eq(sniffImageType(new TextEncoder().encode('<svg xmlns=')), null);
});
test('管理：匯入錯誤格式有提示', () => {
  eq(parseImport('{bad').ok, false);
  assert(parseImport('{bad').error.includes('JSON 格式錯誤'));
  eq(parseImport('"text"').ok, false);
  eq(parseImport('[1,2]').ok, false);
  eq(parseImport('{"courses":[{"id":"a"}]}').ok, true);
  eq(parseImport('[{"id":"a"}]').courses.length, 1);
});
test('管理：公開匯出排除草稿並依 sortOrder 排序', () => {
  eq(ids(buildPublicExport(fixture)), ['c', 'd', 'b', 'a', 'f']);
});

/* ---------- 執行 ---------- */
export async function run() {
  const results = [];
  for (const t of tests) {
    try {
      await t.fn();
      results.push({ name: t.name, ok: true });
    } catch (err) {
      results.push({ name: t.name, ok: false, error: err && err.message ? err.message : String(err) });
    }
  }
  return results;
}
