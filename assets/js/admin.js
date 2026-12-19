/**
 * admin.js — 商品管理預覽（本機工具，非安全後台）
 * 新增、編輯、刪除、排序、封面選檔預覽、JSON 匯入／匯出、資料驗證。
 * 不會修改伺服器檔案；localStorage 只保存非敏感的展示草稿。
 */
import { el, clear, formatPrice, statusBox, safeAssetPath } from './ui.js';
import {
  loadJSON, validateCourse, validateCourses, normalizeCourse, GRADES, SUBJECTS, EXAM_TYPES, PRODUCT_TYPES, STATUSES,
  gradeShort, subjectLabel, statusLabel,
} from './data.js';
import { createCourseCard } from './courses.js';

export const DRAFT_KEY = 'xiaokai-admin-draft-v1';
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/* ---------- 圖片檢查（可測試） ---------- */
export function checkImageMeta({ name = '', type = '', size = 0 }) {
  const lower = String(name).toLowerCase();
  if (type === 'image/svg+xml' || lower.endsWith('.svg') || lower.endsWith('.svgz')) return '不接受 SVG 圖片，請改用 JPEG、PNG 或 WebP。';
  if (!ACCEPTED_IMAGE_TYPES.includes(type)) return '僅接受 JPEG、PNG 或 WebP 圖片。';
  if (size > MAX_IMAGE_BYTES) return `圖片超過 5MB（目前 ${(size / 1024 / 1024).toFixed(1)}MB），請壓縮後再上傳。`;
  if (size === 0) return '圖片檔案是空的。';
  return null;
}

/** 以檔案開頭位元組確認真實格式，避免副檔名偽裝 */
export function sniffImageType(bytes) {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
    && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

/** 解析匯入的 JSON 文字；接受陣列或 { courses: [] } */
export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { ok: false, error: `JSON 格式錯誤：${err.message}` };
  }
  const list = Array.isArray(data) ? data : (data && Array.isArray(data.courses) ? data.courses : null);
  if (!list) return { ok: false, error: '檔案內容必須是商品陣列，或包含 courses 陣列的物件。' };
  if (list.some((x) => !x || typeof x !== 'object' || Array.isArray(x))) return { ok: false, error: '陣列中的每一筆商品都必須是物件。' };
  return { ok: true, courses: list };
}

/** 公開匯出：排除草稿，依 sortOrder 排序 */
export function buildPublicExport(courses) {
  return courses
    .filter((c) => c.status === 'published' || c.status === 'closed')
    .slice()
    .sort((a, b) => (a.sortOrder ?? 1e9) - (b.sortOrder ?? 1e9) || String(a.id).localeCompare(String(b.id)));
}

/* ---------- 頁面 ---------- */
export async function initAdmin() {
  const msgRoot = document.getElementById('admin-messages');
  const tableRoot = document.getElementById('admin-table');
  const formRoot = document.getElementById('admin-form');
  const previewRoot = document.getElementById('admin-preview');
  const toolbar = document.getElementById('admin-toolbar');

  let storage = null;
  try { storage = window.localStorage; storage.setItem('__probe__', '1'); storage.removeItem('__probe__'); } catch { storage = null; }

  let courses = [];
  let teachers = [];
  let editingIndex = -1; // -1 表示新增
  const pendingImages = new Map(); // 路徑 → { url, name }

  const message = (type, title, lines = []) => {
    clear(msgRoot).append(el('div', { class: `notice ${type === 'error' ? 'notice--danger' : type === 'info' ? 'notice--info' : ''}`, role: type === 'error' ? 'alert' : 'status' },
      el('p', {}, el('strong', { text: title })),
      lines.length ? el('ul', { class: 'error-list' }, lines.slice(0, 30).map((l) => el('li', { text: l }))) : null,
      lines.length > 30 ? el('p', { text: `…另有 ${lines.length - 30} 則訊息` }) : null));
    msgRoot.scrollIntoView({ block: 'nearest' });
  };

  const teacherIds = () => new Set(teachers.map((t) => t.id));

  const persist = () => {
    if (!storage) return;
    try {
      storage.setItem(DRAFT_KEY, JSON.stringify({ version: 1, savedAt: new Date().toISOString(), courses }));
    } catch {
      message('error', '無法儲存本機草稿（儲存空間不足或被停用），請盡快匯出 JSON。');
    }
  };

  const download = (filename, data) => {
    const blob = new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /* ---------- 載入 ---------- */
  try {
    const rawTeachers = await loadJSON('teachers');
    teachers = Array.isArray(rawTeachers) ? rawTeachers.filter((t) => t && t.id) : [];
  } catch (err) {
    message('error', `教師資料載入失敗：${err.message}，教師關聯將無法驗證。`);
  }

  const loadPublic = async () => {
    const raw = await loadJSON('courses');
    const parsed = parseImport(JSON.stringify(raw));
    if (!parsed.ok) throw new Error(parsed.error);
    return parsed.courses;
  };

  let draft = null;
  if (storage) {
    try { draft = JSON.parse(storage.getItem(DRAFT_KEY) || 'null'); } catch { draft = null; }
  }
  if (draft && draft.version === 1 && Array.isArray(draft.courses)) {
    courses = draft.courses;
    message('info', `已載入本機草稿（${new Date(draft.savedAt).toLocaleString('zh-TW')} 儲存，共 ${courses.length} 筆）。如需改用網站目前資料，請按「重新載入公開資料」。`);
  } else {
    try {
      courses = await loadPublic();
    } catch (err) {
      message('error', `無法載入 data/courses.json：${err.message}。可改用「匯入 JSON」。`);
    }
  }
  if (!storage) message('error', '瀏覽器已停用 localStorage，草稿不會被保存，請記得匯出 JSON。');

  /* ---------- 工具列 ---------- */
  const importInput = el('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', id: 'import-file' });
  clear(toolbar).append(
    el('button', { type: 'button', class: 'btn btn--primary btn--sm', onClick: () => openEditor(-1) }, '＋ 新增商品'),
    el('label', { class: 'btn btn--navy btn--sm', for: 'import-file', tabindex: '0', role: 'button',
      onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); importInput.click(); } } }, '匯入 JSON'),
    importInput,
    el('button', { type: 'button', class: 'btn btn--outline btn--sm', onClick: exportPublic }, '匯出公開 courses.json'),
    el('button', { type: 'button', class: 'btn btn--outline btn--sm', onClick: exportAll }, '匯出完整草稿'),
    el('button', { type: 'button', class: 'btn btn--ghost btn--sm', onClick: reloadPublic }, '重新載入公開資料'),
    el('button', { type: 'button', class: 'btn btn--danger btn--sm', onClick: clearDraft }, '清除本機草稿'));

  importInput.addEventListener('change', async () => {
    const file = importInput.files && importInput.files[0];
    importInput.value = '';
    if (!file) return;
    if (!/\.json$/i.test(file.name) && file.type !== 'application/json') { message('error', '請選擇 .json 檔案。'); return; }
    if (file.size > 2 * 1024 * 1024) { message('error', 'JSON 檔案超過 2MB，請確認內容是否正確。'); return; }
    const parsed = parseImport(await file.text());
    if (!parsed.ok) { message('error', '匯入失敗', [parsed.error]); return; }
    const check = validateCourses(parsed.courses, { teacherIds: teacherIds() });
    const duplicate = check.items.some((i) => i.errors.some((e) => e.includes('重複')));
    if (duplicate) {
      message('error', '匯入失敗：商品 ID 重複', describe(check));
      return;
    }
    if (courses.length && !window.confirm(`匯入將取代目前 ${courses.length} 筆草稿，確定嗎？`)) return;
    courses = parsed.courses;
    persist();
    editingIndex = -1;
    renderTable();
    openEditor(-1);
    if (check.ok) message('info', `已匯入 ${courses.length} 筆商品，驗證全部通過。`);
    else message('error', `已匯入 ${courses.length} 筆商品，但有 ${check.items.length} 筆需要修正（列表中以 ⚠ 標示）：`, describe(check));
  });

  function describe(check) {
    return check.items.flatMap((i) => i.errors.map((e) => `第 ${i.index + 1} 筆${i.id ? `（${i.id}）` : ''}：${e}`));
  }

  function exportPublic() {
    const list = buildPublicExport(courses);
    const check = validateCourses(list, { teacherIds: teacherIds() });
    if (!check.ok) { message('error', '公開資料有錯誤，請修正後再匯出：', describe(check)); return; }
    download('courses.json', list);
    const pend = [...pendingImages.keys()].filter((p) => list.some((c) => c.cover === p || (c.images || []).includes(p)));
    message('info', `已匯出 ${list.length} 筆公開商品（已排除 ${courses.length - list.length} 筆草稿）。請以此檔取代 data/courses.json 後提交至 GitHub。`,
      pend.length ? [`請一併提交以下圖片檔：${pend.join('、')}`] : []);
  }

  function exportAll() {
    const check = validateCourses(courses, { teacherIds: teacherIds() });
    download('courses.drafts.json', courses);
    message(check.ok ? 'info' : 'error', `已匯出完整草稿 ${courses.length} 筆（含草稿，請勿放入公開儲存庫）。${check.ok ? '' : '注意：仍有錯誤待修正。'}`, check.ok ? [] : describe(check));
  }

  async function reloadPublic() {
    if (!window.confirm('將以網站目前的 data/courses.json 取代本機草稿，未匯出的修改會遺失。確定嗎？')) return;
    try {
      courses = await loadPublic();
      persist();
      renderTable();
      openEditor(-1);
      message('info', `已重新載入公開資料，共 ${courses.length} 筆。`);
    } catch (err) {
      message('error', `載入失敗：${err.message}`);
    }
  }

  function clearDraft() {
    if (!window.confirm('確定清除本機草稿？未匯出的修改會遺失。')) return;
    if (storage) storage.removeItem(DRAFT_KEY);
    message('info', '已清除本機草稿。重新整理頁面會改為載入網站公開資料。');
  }

  /* ---------- 列表 ---------- */
  const ordered = () => courses
    .map((c, index) => ({ c, index }))
    .sort((a, b) => (a.c.sortOrder ?? 1e9) - (b.c.sortOrder ?? 1e9) || String(a.c.id).localeCompare(String(b.c.id)));

  const renumber = (orderList) => {
    orderList.forEach(({ c }, i) => { c.sortOrder = (i + 1) * 10; });
  };

  const move = (index, delta) => {
    const list = ordered();
    const pos = list.findIndex((x) => x.index === index);
    const target = pos + delta;
    if (target < 0 || target >= list.length) return;
    [list[pos], list[target]] = [list[target], list[pos]];
    renumber(list);
    persist();
    renderTable();
    const btn = tableRoot.querySelector(`[data-move="${index}:${delta}"]`);
    if (btn && !btn.disabled) btn.focus();
  };

  const coverSrc = (path) => (pendingImages.has(path) ? pendingImages.get(path).url : (safeAssetPath(path) || 'assets/images/placeholder.svg'));

  function renderTable() {
    const ids = teacherIds();
    const counts = new Map();
    courses.forEach((c) => counts.set(c.id, (counts.get(c.id) || 0) + 1));
    const list = ordered();
    const rows = list.map(({ c, index }, pos) => {
      const errors = validateCourse(c, { teacherIds: ids });
      if (counts.get(c.id) > 1) errors.push('id 重複');
      return el('tr', { class: index === editingIndex ? 'is-editing' : null },
        el('td', {}, el('div', { class: 'row-actions' },
          el('button', { type: 'button', class: 'btn btn--ghost btn--sm', 'aria-label': `上移 ${c.title || c.id}`, disabled: pos === 0, dataset: { move: `${index}:-1` }, onClick: () => move(index, -1) }, '↑'),
          el('button', { type: 'button', class: 'btn btn--ghost btn--sm', 'aria-label': `下移 ${c.title || c.id}`, disabled: pos === list.length - 1, dataset: { move: `${index}:1` }, onClick: () => move(index, 1) }, '↓'))),
        el('td', {}, el('img', { src: coverSrc(c.cover), alt: '', loading: 'lazy' })),
        el('td', {}, el('strong', { text: c.title || '（未命名）' }), el('br'), el('small', { class: 'muted', text: c.id || '（無 ID）' })),
        el('td', { text: `${gradeShort(c.grade) || '?'}／${subjectLabel(c.subject) || '?'}` }),
        el('td', { text: formatPrice(c.price) }),
        el('td', {}, el('span', { class: c.status === 'published' ? 'badge badge--success' : c.status === 'closed' ? 'badge badge--danger' : 'badge', text: statusLabel(c.status) || '未知' })),
        el('td', {}, errors.length
          ? el('span', { class: 'badge badge--danger', title: errors.join('\n'), text: `⚠ ${errors.length}` })
          : el('span', { class: 'badge badge--success', text: '✓' })),
        el('td', {}, el('div', { class: 'row-actions' },
          el('button', { type: 'button', class: 'btn btn--navy btn--sm', onClick: () => openEditor(index) }, '編輯'),
          el('button', { type: 'button', class: 'btn btn--danger btn--sm', onClick: () => removeCourse(index) }, '刪除'))));
    });
    clear(tableRoot).append(
      el('p', { class: 'result-count', text: `共 ${courses.length} 筆（公開 ${courses.filter((c) => c.status === 'published').length}、已下架 ${courses.filter((c) => c.status === 'closed').length}、草稿 ${courses.filter((c) => c.status === 'draft').length}）` }),
      courses.length
        ? el('div', { class: 'table-wrap' }, el('table', { class: 'admin-table' },
          el('caption', { class: 'visually-hidden', text: '商品清單' }),
          el('thead', {}, el('tr', {}, ['排序', '封面', '名稱／ID', '年級／科目', '價格', '狀態', '驗證', '操作'].map((h) => el('th', { scope: 'col', text: h })))),
          el('tbody', {}, rows)))
        : statusBox({ title: '目前沒有商品', message: '按「新增商品」或「匯入 JSON」開始。' }));
  }

  function removeCourse(index) {
    const c = courses[index];
    if (!window.confirm(`確定刪除「${c.title || c.id}」？`)) return;
    courses.splice(index, 1);
    if (editingIndex === index) editingIndex = -1;
    else if (editingIndex > index) editingIndex -= 1;
    persist();
    renderTable();
    openEditor(editingIndex);
    message('info', `已刪除「${c.title || c.id}」。記得匯出 JSON 才會生效。`);
  }

  /* ---------- 編輯表單 ---------- */
  const field = (name, label, control, help) => el('div', { class: 'field' },
    el('label', { for: `f-${name}`, text: label }), control, help ? el('p', { class: 'field__help', text: help }) : null);
  const input = (name, attrs = {}) => el('input', { id: `f-${name}`, name, class: 'input', ...attrs });
  const textarea = (name, attrs = {}) => el('textarea', { id: `f-${name}`, name, class: 'textarea', ...attrs });
  const select = (name, options, includeNone) => el('select', { id: `f-${name}`, name, class: 'select' },
    includeNone ? el('option', { value: '', text: includeNone }) : null,
    options.map((o) => el('option', { value: String(o.value), text: o.label })));

  const form = el('form', { class: 'card admin-form', novalidate: true, 'aria-labelledby': 'editor-title' });
  const coverPreview = el('img', { class: 'cover-preview', alt: '封面預覽', src: 'assets/images/placeholder.svg' });
  const coverFile = el('input', { id: 'f-cover-file', type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'input' });
  const coverMsg = el('p', { class: 'field__help', 'aria-live': 'polite' });
  const errorBox = el('div', { 'aria-live': 'assertive' });

  form.append(
    el('h2', { id: 'editor-title', text: '新增商品' }),
    errorBox,
    el('fieldset', {}, el('legend', { text: '基本資料' }),
      el('div', { class: 'field-row' },
        field('id', 'ID（網址使用，小寫英數與 -）', input('id', { required: true, pattern: '[a-z0-9][a-z0-9-]+', autocomplete: 'off' })),
        field('title', '課程名稱', input('title', { required: true }))),
      el('div', { class: 'field-row' },
        field('grade', '年級', select('grade', GRADES.map((g) => ({ value: g.value, label: g.name })))),
        field('subject', '科目', select('subject', SUBJECTS))),
      el('div', { class: 'field-row' },
        field('examType', '考試類型', select('examType', EXAM_TYPES, '無（一般課程）')),
        field('teacherId', '授課教師', select('teacherId', teachers.map((t) => ({ value: t.id, label: `${t.name}（${t.id}）` })), '待公布'))),
      el('div', { class: 'field-row' },
        field('productType', '商品類型', select('productType', PRODUCT_TYPES)),
        field('status', '狀態', select('status', STATUSES), '草稿不會出現在公開匯出檔')),
      el('label', { class: 'checkbox' }, el('input', { type: 'checkbox', name: 'featured', id: 'f-featured' }), '設為特色商品')),
    el('fieldset', {}, el('legend', { text: '價格與上架' }),
      el('div', { class: 'field-row' },
        field('price', '價格（NT$）', input('price', { type: 'number', min: '0', step: '1', inputmode: 'numeric' }), '未定價請留空，前台會顯示「洽詢」'),
        field('maxQuantity', '每項購買上限', input('maxQuantity', { type: 'number', min: '1', max: '99', step: '1' }), '影音課程與電子教材固定 1 份；紙本講義預設 5')),
      el('div', { class: 'field-row' },
        field('publishedAt', '上架時間', input('publishedAt', { placeholder: '2026-12-20T10:00:00+08:00' }), 'ISO 8601，可留空'),
        field('sortOrder', '排序值', input('sortOrder', { type: 'number', step: '1' }), '數字越小越前面'))),
    el('fieldset', {}, el('legend', { text: '封面與圖片' }),
      field('cover', '封面路徑', input('cover', { placeholder: 'assets/images/courses/xxx.jpg' }), '站內相對路徑'),
      el('div', { class: 'field' },
        el('label', { for: 'f-cover-file', text: '選擇封面圖片（JPEG／PNG／WebP，5MB 以內）' }),
        coverFile, coverMsg, coverPreview),
      field('images', '其他圖片（每行一個路徑）', textarea('images', { rows: '2' }))),
    el('fieldset', {}, el('legend', { text: '課程內容' }),
      field('description', '商品說明', textarea('description', { rows: '3' })),
      el('div', { class: 'field-row' },
        field('audience', '適合對象（每行一項）', textarea('audience')),
        field('syllabus', '課程大綱（每行一項）', textarea('syllabus'))),
      el('div', { class: 'field-row' },
        field('materials', '教材（每行一項）', textarea('materials')),
        field('tags', '搜尋標籤（每行一項）', textarea('tags'))),
      el('div', { class: 'field-row' },
        field('durationMinutes', '時數（分鐘）', input('durationMinutes', { type: 'number', min: '1', step: '1' })),
        field('accessPeriod', '觀看期限', input('accessPeriod', { placeholder: '例如：購買後 12 個月' })))),
    el('fieldset', {}, el('legend', { text: '外部連結（僅限 https）' }),
      field('trialUrl', '免費試聽連結', input('trialUrl', { type: 'url', placeholder: 'https://' })),
      field('purchaseUrl', '外部報名連結', input('purchaseUrl', { type: 'url', placeholder: 'https://' }))),
    el('div', { class: 'btn-row' },
      el('button', { type: 'submit', class: 'btn btn--primary' }, '儲存到草稿'),
      el('button', { type: 'button', class: 'btn btn--ghost', onClick: () => openEditor(-1) }, '清空表單')));
  clear(formRoot).append(form);

  const lines = (v) => v.split('\n').map((s) => s.trim()).filter(Boolean);
  const numOrNull = (v) => (v === '' ? null : Number(v));

  /** 讀取表單 → 原始商品物件（保留未在表單中的欄位） */
  const readForm = () => {
    const f = form.elements;
    const base = editingIndex >= 0 ? { ...courses[editingIndex] } : {};
    return {
      ...base,
      id: f.id.value.trim(),
      title: f.title.value.trim(),
      grade: Number(f.grade.value),
      subject: f.subject.value,
      examType: f.examType.value || null,
      teacherId: f.teacherId.value || null,
      productType: f.productType.value,
      price: numOrNull(f.price.value),
      currency: 'TWD',
      cover: f.cover.value.trim() || 'assets/images/placeholder.svg',
      images: lines(f.images.value),
      description: f.description.value.trim(),
      audience: lines(f.audience.value),
      syllabus: lines(f.syllabus.value),
      materials: lines(f.materials.value),
      durationMinutes: numOrNull(f.durationMinutes.value),
      accessPeriod: f.accessPeriod.value.trim() || null,
      trialUrl: f.trialUrl.value.trim() || null,
      purchaseUrl: f.purchaseUrl.value.trim() || null,
      status: f.status.value,
      featured: f.featured.checked,
      sortOrder: numOrNull(f.sortOrder.value),
      maxQuantity: numOrNull(f.maxQuantity.value),
      publishedAt: f.publishedAt.value.trim() || null,
      tags: lines(f.tags.value),
    };
  };

  const fillForm = (c) => {
    const f = form.elements;
    const set = (name, v) => { f[name].value = v === null || v === undefined ? '' : String(v); };
    set('id', c.id); set('title', c.title); set('grade', c.grade ?? 10); set('subject', c.subject ?? 'physics');
    set('examType', c.examType); set('teacherId', c.teacherId); set('productType', c.productType ?? 'video');
    set('status', c.status ?? 'draft'); f.featured.checked = c.featured === true;
    set('price', c.price); set('maxQuantity', c.maxQuantity); set('publishedAt', c.publishedAt); set('sortOrder', c.sortOrder);
    set('cover', c.cover); set('images', (c.images || []).join('\n'));
    set('description', c.description); set('audience', (c.audience || []).join('\n')); set('syllabus', (c.syllabus || []).join('\n'));
    set('materials', (c.materials || []).join('\n')); set('tags', (c.tags || []).join('\n'));
    set('durationMinutes', c.durationMinutes); set('accessPeriod', c.accessPeriod);
    set('trialUrl', c.trialUrl); set('purchaseUrl', c.purchaseUrl);
    coverFile.value = '';
    coverMsg.textContent = '';
    clear(errorBox);
    updatePreview();
  };

  function openEditor(index) {
    editingIndex = index;
    const title = form.querySelector('#editor-title');
    if (index >= 0 && courses[index]) {
      title.textContent = `編輯：${courses[index].title || courses[index].id}`;
      fillForm(courses[index]);
      form.elements.id.focus();
    } else {
      editingIndex = -1;
      title.textContent = '新增商品';
      const maxOrder = courses.reduce((m, c) => Math.max(m, Number.isFinite(c.sortOrder) ? c.sortOrder : 0), 0);
      fillForm({ grade: 10, subject: 'physics', productType: 'video', status: 'draft', sortOrder: maxOrder + 10, price: null, cover: 'assets/images/placeholder.svg' });
    }
    renderTable();
  }

  function updatePreview() {
    const raw = readForm();
    const course = normalizeCourse({ ...raw, status: raw.status === 'draft' ? 'published' : raw.status });
    const teacherMap = new Map(teachers.map((t) => [t.id, { id: t.id, name: t.name }]));
    const card = createCourseCard(course, { teacherMap });
    const cardImg = card.querySelector('img');
    if (cardImg && pendingImages.has(raw.cover)) cardImg.src = pendingImages.get(raw.cover).url;
    coverPreview.src = coverSrc(raw.cover);
    clear(previewRoot).append(
      el('h2', { text: '前台卡片預覽' }),
      raw.status === 'draft' ? el('p', { class: 'notice', text: '此商品為草稿：公開網站不會顯示，以下僅為預覽。' }) : null,
      el('div', { class: 'admin-preview-card' }, card));
  }

  let previewTimer = null;
  form.addEventListener('input', () => { clearTimeout(previewTimer); previewTimer = setTimeout(updatePreview, 150); });
  form.addEventListener('change', updatePreview);

  coverFile.addEventListener('change', async () => {
    const file = coverFile.files && coverFile.files[0];
    if (!file) return;
    const problem = checkImageMeta(file);
    if (problem) { coverMsg.textContent = problem; coverMsg.className = 'field__error'; coverFile.value = ''; return; }
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const real = sniffImageType(head);
    if (!real || real !== file.type) {
      coverMsg.textContent = '檔案內容與圖片格式不符，僅接受真正的 JPEG、PNG 或 WebP。';
      coverMsg.className = 'field__error';
      coverFile.value = '';
      return;
    }
    const id = form.elements.id.value.trim() || 'new-course';
    const path = `assets/images/courses/${id}-cover.${EXT[real]}`;
    const old = pendingImages.get(path);
    if (old) URL.revokeObjectURL(old.url);
    const url = URL.createObjectURL(file);
    pendingImages.set(path, { url, name: `${id}-cover.${EXT[real]}` });
    form.elements.cover.value = path;
    coverMsg.className = 'field__help';
    clear(coverMsg).append(
      `已設定封面路徑為 ${path}（僅在瀏覽器預覽）。請 `,
      el('a', { href: url, download: `${id}-cover.${EXT[real]}`, text: '下載此圖片檔' }),
      ' 並放到 assets/images/courses/ 資料夾，再與匯出的 JSON 一起提交。');
    updatePreview();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = readForm();
    const errors = validateCourse(raw, { teacherIds: teacherIds() });
    if (courses.some((c, i) => c.id === raw.id && i !== editingIndex)) errors.push(`id「${raw.id}」已被其他商品使用`);
    clear(errorBox);
    if (errors.length) {
      errorBox.append(el('div', { class: 'notice notice--danger', role: 'alert' },
        el('p', {}, el('strong', { text: '無法儲存，請修正以下欄位：' })),
        el('ul', { class: 'error-list' }, errors.map((x) => el('li', { text: x })))));
      errorBox.scrollIntoView({ block: 'nearest' });
      return;
    }
    // 移除空值欄位以保持 JSON 精簡（必要欄位保留 null）
    if (raw.maxQuantity === null) delete raw.maxQuantity;
    if (editingIndex >= 0) courses[editingIndex] = raw;
    else { courses.push(raw); editingIndex = courses.length - 1; }
    persist();
    renderTable();
    updatePreview();
    form.querySelector('#editor-title').textContent = `編輯：${raw.title}`;
    message('info', `已儲存「${raw.title}」到本機草稿。完成後請匯出 JSON 並提交至 GitHub。`);
  });

  renderTable();
  openEditor(-1);
}
