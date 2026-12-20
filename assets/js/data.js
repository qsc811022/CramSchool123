/**
 * data.js — JSON 資料載入、正規化、分類定義與驗證
 * 資料來源：data/{site,teachers,courses,honors,faq}.json（相對路徑，支援 GitHub Pages 子路徑）
 */
import { isValidPrice, safeAssetPath, safeExternalUrl } from './ui.js';

/* ---------- 分類定義（結構性設定） ---------- */
export const GRADES = [
  { value: 10, short: '高一', name: '高一基礎奠定', desc: '高一國文、物理、化學、生物、地科' },
  { value: 11, short: '高二', name: '高二實力養成', desc: '依實際開課科目陸續新增' },
  { value: 12, short: '高三', name: '高三衝刺搶分', desc: '學測複習、分科測驗' },
];

/** 五個科目入口（依需求圖片順序） */
export const SUBJECTS = [
  { value: 'physics', label: '物理', en: 'physics' },
  { value: 'earth', label: '地科', en: 'earth science' },
  { value: 'chemistry', label: '化學', en: 'chemistry' },
  { value: 'biology', label: '生物', en: 'biology' },
  { value: 'chinese', label: '國文', en: 'chinese' },
];

export const EXAM_TYPES = [
  { value: 'gsat', label: '學測複習', en: 'gsat' },
  { value: 'ast', label: '分科測驗', en: 'ast' },
];

export const PRODUCT_TYPES = [
  { value: 'video', label: '影音課程' },
  { value: 'handout', label: '紙本講義' },
  { value: 'ebook', label: '電子教材' },
  { value: 'bundle', label: '課程套組' },
];

export const STATUSES = [
  { value: 'published', label: '開放報名' },
  { value: 'closed', label: '已下架' },
  { value: 'draft', label: '草稿' },
];

const findLabel = (list, value, key = 'label') => (list.find((item) => item.value === value) || {})[key] || null;
export const gradeShort = (v) => findLabel(GRADES, v, 'short');
export const gradeName = (v) => findLabel(GRADES, v, 'name');
export const subjectLabel = (v) => findLabel(SUBJECTS, v);
export const examLabel = (v) => findLabel(EXAM_TYPES, v);
export const productTypeLabel = (v) => findLabel(PRODUCT_TYPES, v);
export const statusLabel = (v) => findLabel(STATUSES, v);

export const PLACEHOLDER_COVER = 'assets/images/placeholder.svg';
export const PLACEHOLDER_TEACHER = 'assets/images/teachers/placeholder.svg';

/* ---------- 載入 ---------- */
export class DataLoadError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DataLoadError';
  }
}

const cache = new Map();

export function loadJSON(name) {
  if (!cache.has(name)) {
    const promise = fetch(`data/${name}.json`, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new DataLoadError(`無法載入 ${name}.json（HTTP ${res.status}）`);
        return res.json().catch(() => { throw new DataLoadError(`${name}.json 格式錯誤`); });
      })
      .catch((err) => {
        cache.delete(name);
        throw err instanceof DataLoadError ? err : new DataLoadError(`無法載入 ${name}.json`);
      });
    cache.set(name, promise);
  }
  return cache.get(name);
}

const asArray = (data, key) => {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data[key])) return data[key];
  throw new DataLoadError(`${key}.json 應為陣列`);
};

export async function getSite() {
  const site = await loadJSON('site');
  if (!site || typeof site !== 'object') throw new DataLoadError('site.json 格式錯誤');
  return { ...site, brandName: '蕭鎧物理x蕭騏地科' }; // 品牌名稱固定
}

/**
 * 公開商品：草稿一律排除。
 * @param {{includeClosed?: boolean}} options includeClosed 為 true 時保留「已下架」商品（詳情頁與購物袋比對用）
 */
export async function getCourses({ includeClosed = false } = {}) {
  const raw = asArray(await loadJSON('courses'), 'courses');
  return raw
    .filter((c) => c && typeof c === 'object')
    .map(normalizeCourse)
    .filter((c) => c.id && (c.status === 'published' || (includeClosed && c.status === 'closed')));
}

export async function getTeachers() {
  const raw = asArray(await loadJSON('teachers'), 'teachers');
  return raw
    .filter((t) => t && typeof t === 'object')
    .map(normalizeTeacher)
    .filter((t) => t.id && t.published)
    .sort((a, b) => (a.sortOrder - b.sortOrder) || a.id.localeCompare(b.id));
}

export async function getHonors() {
  const raw = asArray(await loadJSON('honors'), 'honors');
  return raw
    .filter((h) => h && typeof h === 'object' && h.published === true && h.id)
    .map((h) => ({
      id: String(h.id),
      year: Number.isInteger(h.year) ? h.year : null,
      examType: h.examType || null,
      subject: h.subject || null,
      displayName: typeof h.displayName === 'string' && h.displayName.trim() ? h.displayName.trim() : '匿名同學',
      result: typeof h.result === 'string' ? h.result.trim() : '',
      published: true,
    }))
    .filter((h) => h.result);
}

export const FAQ_CATEGORIES = ['如何選課', '試聽方式', '教材配送', '觀看期限', '付款方式', '退費規則', '聯絡客服'];

export async function getFaq() {
  const raw = asArray(await loadJSON('faq'), 'faq');
  return raw
    .filter((f) => f && typeof f === 'object' && f.published === true && f.id && f.question)
    .map((f) => ({
      id: String(f.id),
      category: FAQ_CATEGORIES.includes(f.category) ? f.category : '其他',
      question: String(f.question),
      answer: String(f.answer || '待確認'),
      pending: f.pending === true,
      sortOrder: Number.isFinite(f.sortOrder) ? f.sortOrder : 999,
      published: true,
    }))
    .sort((a, b) => {
      const ca = FAQ_CATEGORIES.indexOf(a.category);
      const cb = FAQ_CATEGORIES.indexOf(b.category);
      return ((ca === -1 ? 99 : ca) - (cb === -1 ? 99 : cb)) || (a.sortOrder - b.sortOrder);
    });
}

/** 常用組合：站點、商品、師資 */
export async function getCatalog({ includeClosed = false } = {}) {
  const [site, courses, teachers] = await Promise.all([getSite(), getCourses({ includeClosed }), getTeachers()]);
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  return { site, courses, teachers, teacherMap };
}

/* ---------- 正規化 ---------- */
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const strArray = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : []);

export function normalizeCourse(c) {
  const grade = Number(c.grade);
  const publishedAt = str(c.publishedAt);
  return {
    id: str(c.id) || '',
    title: str(c.title) || '未命名商品',
    grade: Number.isInteger(grade) ? grade : null,
    subject: str(c.subject),
    examType: str(c.examType),
    teacherId: str(c.teacherId),
    productType: str(c.productType) || 'video',
    price: isValidPrice(c.price) ? c.price : null,
    currency: str(c.currency) || 'TWD',
    cover: safeAssetPath(c.cover) || PLACEHOLDER_COVER,
    images: strArray(c.images).map(safeAssetPath).filter(Boolean),
    description: str(c.description),
    audience: strArray(c.audience),
    syllabus: strArray(c.syllabus),
    materials: strArray(c.materials),
    durationMinutes: Number.isInteger(c.durationMinutes) && c.durationMinutes > 0 ? c.durationMinutes : null,
    accessPeriod: str(c.accessPeriod),
    trialUrl: safeExternalUrl(c.trialUrl),
    purchaseUrl: safeExternalUrl(c.purchaseUrl),
    status: ['draft', 'published', 'closed'].includes(c.status) ? c.status : 'draft',
    featured: c.featured === true,
    sortOrder: Number.isFinite(c.sortOrder) ? c.sortOrder : null,
    publishedAt: publishedAt && !Number.isNaN(Date.parse(publishedAt)) ? publishedAt : null,
    tags: strArray(c.tags),
    maxQuantity: Number.isInteger(c.maxQuantity) && c.maxQuantity > 0 ? c.maxQuantity : null,
  };
}

export function normalizeTeacher(t) {
  return {
    id: str(t.id) || '',
    name: str(t.name) || '待公布',
    nameConfirmed: t.nameConfirmed === true,
    subjects: strArray(t.subjects).filter((s) => SUBJECTS.some((x) => x.value === s)),
    photo: safeAssetPath(t.photo),
    bio: str(t.bio),
    highlights: strArray(t.highlights),
    education: strArray(t.education),
    experience: strArray(t.experience),
    trialUrl: safeExternalUrl(t.trialUrl),
    published: t.published === true,
    sortOrder: Number.isFinite(t.sortOrder) ? t.sortOrder : 999,
  };
}

/* ---------- 驗證（管理預覽、匯入、Node 驗證腳本共用） ---------- */
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,79}$/;
const valueSet = (list) => new Set(list.map((x) => x.value));
const GRADE_SET = valueSet(GRADES);
const SUBJECT_SET = valueSet(SUBJECTS);
const EXAM_SET = valueSet(EXAM_TYPES);
const TYPE_SET = valueSet(PRODUCT_TYPES);
const STATUS_SET = valueSet(STATUSES);

const isNullish = (v) => v === null || v === undefined || v === '';

/**
 * 驗證單筆商品原始資料，回傳錯誤訊息陣列（空陣列代表通過）。
 * @param {object} c
 * @param {{teacherIds?: Set<string>}} ctx
 */
export function validateCourse(c, ctx = {}) {
  const errors = [];
  if (!c || typeof c !== 'object' || Array.isArray(c)) return ['資料必須是物件'];

  if (typeof c.id !== 'string' || !ID_PATTERN.test(c.id)) errors.push('id 必填，僅能使用小寫英數與連字號（2–80 字）');
  if (typeof c.title !== 'string' || !c.title.trim()) errors.push('title 課程名稱必填');
  if (!GRADE_SET.has(c.grade)) errors.push('grade 年級必須是 10、11 或 12');
  if (!SUBJECT_SET.has(c.subject)) errors.push(`subject 科目必須是 ${[...SUBJECT_SET].join('/')}`);
  if (!isNullish(c.examType) && !EXAM_SET.has(c.examType)) errors.push('examType 考試類型必須是 gsat、ast 或 null');
  if (!isNullish(c.teacherId)) {
    if (typeof c.teacherId !== 'string') errors.push('teacherId 必須是字串或 null');
    else if (ctx.teacherIds && !ctx.teacherIds.has(c.teacherId)) errors.push(`teacherId「${c.teacherId}」找不到對應教師`);
  }
  if (!TYPE_SET.has(c.productType)) errors.push('productType 必須是 video、handout、ebook 或 bundle');
  if (!isNullish(c.price) && !isValidPrice(c.price)) errors.push('price 價格必須是 0 以上的數字，未定價請填 null');
  if (!isNullish(c.currency) && c.currency !== 'TWD') errors.push('currency 目前僅支援 TWD');
  if (!isNullish(c.cover) && !safeAssetPath(c.cover)) errors.push('cover 圖片必須是站內相對路徑（例如 assets/images/xxx.jpg）或 https 網址');
  if (!isNullish(c.images)) {
    if (!Array.isArray(c.images)) errors.push('images 必須是陣列');
    else if (c.images.some((p) => !safeAssetPath(p))) errors.push('images 內含無效圖片路徑');
  }
  for (const key of ['audience', 'syllabus', 'materials', 'tags']) {
    if (!isNullish(c[key]) && (!Array.isArray(c[key]) || c[key].some((x) => typeof x !== 'string'))) errors.push(`${key} 必須是字串陣列`);
  }
  for (const key of ['trialUrl', 'purchaseUrl']) {
    if (!isNullish(c[key]) && !safeExternalUrl(c[key])) errors.push(`${key} 必須是 https:// 開頭的有效網址或 null`);
  }
  if (!STATUS_SET.has(c.status)) errors.push('status 必須是 published、closed 或 draft');
  if (!isNullish(c.publishedAt) && (typeof c.publishedAt !== 'string' || Number.isNaN(Date.parse(c.publishedAt)))) errors.push('publishedAt 必須是 ISO 8601 日期或 null');
  if (!isNullish(c.sortOrder) && !Number.isFinite(c.sortOrder)) errors.push('sortOrder 必須是數字');
  if (!isNullish(c.durationMinutes) && !(Number.isInteger(c.durationMinutes) && c.durationMinutes > 0)) errors.push('durationMinutes 必須是正整數或 null');
  if (!isNullish(c.maxQuantity) && !(Number.isInteger(c.maxQuantity) && c.maxQuantity >= 1 && c.maxQuantity <= 99)) errors.push('maxQuantity 必須是 1–99 的整數或 null');
  if (!isNullish(c.featured) && typeof c.featured !== 'boolean') errors.push('featured 必須是 true 或 false');
  return errors;
}

/**
 * 驗證商品清單（含 ID 唯一性）。
 * @returns {{ok: boolean, items: Array<{index:number,id:string,errors:string[]}>, count:number}}
 */
export function validateCourses(list, ctx = {}) {
  if (!Array.isArray(list)) return { ok: false, count: 0, items: [{ index: -1, id: '', errors: ['商品資料必須是陣列'] }] };
  const seen = new Map();
  const items = [];
  list.forEach((c, index) => {
    const errors = validateCourse(c, ctx);
    const id = c && typeof c.id === 'string' ? c.id : '';
    if (id) {
      if (seen.has(id)) errors.push(`id「${id}」重複（與第 ${seen.get(id) + 1} 筆相同）`);
      else seen.set(id, index);
    }
    if (errors.length) items.push({ index, id, errors });
  });
  return { ok: items.length === 0, count: list.length, items };
}
