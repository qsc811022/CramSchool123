/**
 * sort.js — 商品六種排列方式與共用排序下拉元件
 * 規則：先篩選再排序；同值依 sortOrder、id 穩定排序；洽詢價格與無日期商品置末。
 */
import { el } from './ui.js';

export const SORT_OPTIONS = [
  { value: 'featured', label: '特色' },
  { value: 'newest', label: '最新上架' },
  { value: 'oldest', label: '最早上架' },
  { value: 'price-asc', label: '價格由低到高' },
  { value: 'price-desc', label: '價格由高到低' },
  { value: 'name', label: '商品名稱' },
];

export const DEFAULT_SORT = 'featured';

export function normalizeSortKey(value) {
  return SORT_OPTIONS.some((o) => o.value === value) ? value : DEFAULT_SORT;
}

const collator = new Intl.Collator('zh-Hant-TW');

const toTime = (value) => {
  if (typeof value !== 'string' || !value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
};
const toPrice = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
const toOrder = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** 數值比較；null 一律置末。direction: 1 升冪、-1 降冪 */
function compareNullsLast(a, b, direction = 1) {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return direction * (a - b);
}

function tieBreak(a, b) {
  const order = compareNullsLast(toOrder(a.sortOrder), toOrder(b.sortOrder), 1);
  if (order) return order;
  const idA = String(a.id);
  const idB = String(b.id);
  return idA < idB ? -1 : idA > idB ? 1 : 0;
}

const COMPARATORS = {
  featured: (a, b) => ((b.featured === true) - (a.featured === true)) || tieBreak(a, b),
  newest: (a, b) => compareNullsLast(toTime(a.publishedAt), toTime(b.publishedAt), -1) || tieBreak(a, b),
  oldest: (a, b) => compareNullsLast(toTime(a.publishedAt), toTime(b.publishedAt), 1) || tieBreak(a, b),
  'price-asc': (a, b) => compareNullsLast(toPrice(a.price), toPrice(b.price), 1) || tieBreak(a, b),
  'price-desc': (a, b) => compareNullsLast(toPrice(a.price), toPrice(b.price), -1) || tieBreak(a, b),
  name: (a, b) => collator.compare(String(a.title || ''), String(b.title || '')) || tieBreak(a, b),
};

/** 回傳新陣列，不修改原陣列 */
export function sortCourses(list, key = DEFAULT_SORT) {
  const comparator = COMPARATORS[normalizeSortKey(key)];
  return [...list].sort(comparator);
}

/**
 * 排序下拉元件（商品列表、教師詳細頁共用）
 * @param {{id: string, value: string, onChange: (value: string) => void}} options
 */
export function createSortControl({ id = 'sort-select', value = DEFAULT_SORT, onChange }) {
  const select = el('select', { id, class: 'select', name: 'sort' },
    SORT_OPTIONS.map((o) => el('option', { value: o.value, text: o.label })));
  select.value = normalizeSortKey(value);
  select.addEventListener('change', () => onChange && onChange(select.value));
  const wrap = el('div', { class: 'sort-control' },
    el('label', { for: id, text: '排列方式' }),
    select);
  wrap.setValue = (v) => { select.value = normalizeSortKey(v); };
  return wrap;
}
