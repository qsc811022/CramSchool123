// 資料驗證：node tests/validate-data.mjs
// 檢查 ID 唯一、教師關聯、價格非負、圖片檔案存在、連結為 https、無草稿混入公開資料。
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { validateCourses, SUBJECTS, EXAM_TYPES, FAQ_CATEGORIES } from '../assets/js/data.js';
import { safeAssetPath, safeExternalUrl } from '../assets/js/ui.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warnings = [];
const read = async (name) => {
  try { return JSON.parse(await readFile(path.join(root, 'data', `${name}.json`), 'utf8')); }
  catch (err) { errors.push(`data/${name}.json 無法解析：${err.message}`); return null; }
};
const exists = async (p) => { try { await access(path.join(root, p)); return true; } catch { return false; } };

const [site, teachers, courses, honors, faq] = await Promise.all(['site', 'teachers', 'courses', 'honors', 'faq'].map(read));

// site.json
if (site) {
  if (site.brandName !== '蕭鎧物理x蕭騏地科') errors.push('site.json brandName 必須是「蕭鎧物理x蕭騏地科」');
  for (const [k, v] of Object.entries(site.socialLinks || {})) if (v !== null && !safeExternalUrl(v)) errors.push(`site.socialLinks.${k} 必須是 https 網址或 null`);
  for (const k of ['consultUrl', 'registerUrl']) { const v = site.contact && site.contact[k]; if (v && !safeExternalUrl(v)) errors.push(`site.contact.${k} 必須是 https 網址或 null`); }
  if (site.logo && !(await exists(site.logo))) errors.push(`site.logo 檔案不存在：${site.logo}`);
}

// teachers.json
const teacherIds = new Set();
if (Array.isArray(teachers)) {
  for (const t of teachers) {
    if (!t.id || teacherIds.has(t.id)) errors.push(`教師 id 缺漏或重複：${t.id}`);
    teacherIds.add(t.id);
    if (!Array.isArray(t.subjects) || !t.subjects.length || t.subjects.some((s) => !SUBJECTS.some((x) => x.value === s))) errors.push(`教師 ${t.id} subjects 無效`);
    if (t.photo && (!safeAssetPath(t.photo) || (!/^https:/.test(t.photo) && !(await exists(t.photo))))) errors.push(`教師 ${t.id} 照片不存在或路徑無效：${t.photo}`);
    if (t.trialUrl && !safeExternalUrl(t.trialUrl)) errors.push(`教師 ${t.id} trialUrl 必須是 https`);
    if (t.published && t.nameConfirmed !== true) warnings.push(`教師 ${t.id}（${t.name}）姓名尚未確認，正式上線前需業主核對`);
  }
} else errors.push('teachers.json 必須是陣列');

// courses.json
if (Array.isArray(courses)) {
  const check = validateCourses(courses, { teacherIds });
  for (const item of check.items) for (const e of item.errors) errors.push(`商品 ${item.id || `#${item.index + 1}`}：${e}`);
  for (const c of courses) {
    if (c.status === 'draft') errors.push(`商品 ${c.id} 為草稿，草稿不得放入公開 data/courses.json`);
    for (const p of [c.cover, ...(c.images || [])].filter(Boolean)) {
      if (!/^https:/.test(p) && safeAssetPath(p) && !(await exists(p))) errors.push(`商品 ${c.id} 圖片不存在：${p}`);
    }
    if (c.price === null || c.price === undefined) warnings.push(`商品 ${c.id} 未定價（前台顯示「洽詢」）`);
  }
} else errors.push('courses.json 必須是陣列');

// honors.json
if (Array.isArray(honors)) {
  const ids = new Set();
  for (const h of honors) {
    if (!h.id || ids.has(h.id)) errors.push(`榮譽 id 缺漏或重複：${h.id}`);
    ids.add(h.id);
    if (h.examType && !EXAM_TYPES.some((x) => x.value === h.examType)) errors.push(`榮譽 ${h.id} examType 無效`);
    if (h.subject && !SUBJECTS.some((x) => x.value === h.subject)) errors.push(`榮譽 ${h.id} subject 無效`);
    for (const k of Object.keys(h)) if (/proof|license|consent|phone|email|score/i.test(k)) errors.push(`榮譽 ${h.id} 含不得公開的欄位：${k}`);
  }
} else errors.push('honors.json 必須是陣列');

// faq.json
if (Array.isArray(faq)) {
  const ids = new Set();
  for (const f of faq) {
    if (!f.id || ids.has(f.id)) errors.push(`FAQ id 缺漏或重複：${f.id}`);
    ids.add(f.id);
    if (!FAQ_CATEGORIES.includes(f.category)) errors.push(`FAQ ${f.id} category 不在規格分類內：${f.category}`);
  }
} else errors.push('faq.json 必須是陣列');

for (const w of warnings) console.log(`  ! ${w}`);
for (const e of errors) console.log(`  ✗ ${e}`);
console.log(errors.length ? `\n資料驗證失敗：${errors.length} 個錯誤、${warnings.length} 個提醒` : `\n資料驗證通過（${warnings.length} 個提醒）`);
process.exit(errors.length ? 1 : 0);
