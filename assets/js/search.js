/**
 * search.js — 全站搜尋：比對邏輯、共用搜尋欄（含建議）、search.html 結果頁
 * 規則：中文子字串、英文忽略大小寫、前後空白清理、多關鍵字 AND；不搜尋草稿。
 */
import { el, clear, icon, debounce, getParams, setPageMeta, statusBox, loadingBox, dataErrorBox } from './ui.js';
import {
  getCatalog, getFaq, subjectLabel, gradeShort, gradeName, examLabel, productTypeLabel, SUBJECTS, EXAM_TYPES,
} from './data.js';
import { createCourseCard } from './courses.js';

export const MAX_SUGGESTIONS = 6;
export const MAX_QUERY_LENGTH = 100;

/* ---------- 純函式（可於 Node 測試） ---------- */
export function normalizeText(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function tokenize(query) {
  return normalizeText(String(query ?? '').slice(0, MAX_QUERY_LENGTH)).split(' ').filter(Boolean);
}

export function matchesTokens(haystack, tokens) {
  if (!tokens.length) return false;
  const text = normalizeText(haystack);
  return tokens.every((t) => text.includes(t));
}

const enOf = (list, value) => (list.find((x) => x.value === value) || {}).en || '';

export function courseHaystack(course, teacherMap = new Map()) {
  const teacher = course.teacherId ? teacherMap.get(course.teacherId) : null;
  return [
    course.title,
    course.description,
    ...(course.tags || []),
    subjectLabel(course.subject), course.subject, enOf(SUBJECTS, course.subject),
    gradeShort(course.grade), gradeName(course.grade),
    examLabel(course.examType), course.examType, enOf(EXAM_TYPES, course.examType),
    productTypeLabel(course.productType),
    teacher ? teacher.name : '',
  ].filter(Boolean).join(' ');
}

export function teacherHaystack(teacher) {
  return [
    teacher.name,
    `${teacher.name}老師`,
    teacher.bio,
    ...(teacher.subjects || []).flatMap((s) => [subjectLabel(s), s, enOf(SUBJECTS, s)]),
    ...(teacher.highlights || []),
  ].filter(Boolean).join(' ');
}

export function faqHaystack(faq) {
  return [faq.category, faq.question, faq.answer].filter(Boolean).join(' ');
}

/** 全站搜尋：只回傳已發布資料 */
export function searchAll(query, { courses = [], teachers = [], faq = [] } = {}) {
  const tokens = tokenize(query);
  if (!tokens.length) return { tokens, courses: [], teachers: [], faq: [], total: 0 };
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const result = {
    tokens,
    courses: courses.filter((c) => c.status === 'published' && matchesTokens(courseHaystack(c, teacherMap), tokens)),
    teachers: teachers.filter((t) => t.published === true && matchesTokens(teacherHaystack(t), tokens)),
    faq: faq.filter((f) => f.published === true && matchesTokens(faqHaystack(f), tokens)),
  };
  result.total = result.courses.length + result.teachers.length + result.faq.length;
  return result;
}

/** 本機建議：最多 6 筆，課程優先 */
export function buildSuggestions(result, limit = MAX_SUGGESTIONS) {
  const items = [
    ...result.courses.map((c) => ({ type: '課程', label: c.title, href: `course.html?id=${encodeURIComponent(c.id)}` })),
    ...result.teachers.map((t) => ({ type: '師資', label: `${t.name} 老師`, href: `teacher.html?id=${encodeURIComponent(t.id)}` })),
    ...result.faq.map((f) => ({ type: 'QA', label: f.question, href: `faq.html#faq-${encodeURIComponent(f.id)}` })),
  ];
  return items.slice(0, limit);
}

/* ---------- 搜尋資料（建議與結果頁共用） ---------- */
let indexPromise = null;
function loadSearchIndex() {
  if (!indexPromise) {
    indexPromise = Promise.all([getCatalog(), getFaq()])
      .then(([catalog, faq]) => ({ courses: catalog.courses, teachers: catalog.teachers, faq }))
      .catch((err) => { indexPromise = null; throw err; });
  }
  return indexPromise;
}

/* ---------- 共用搜尋欄 ---------- */
let formCounter = 0;

/**
 * 建立全站搜尋表單。商品列表頁會攔截送出，改為與目前分類條件交集。
 */
export function createSearchForm({ initialValue = '' } = {}) {
  formCounter += 1;
  const uid = `site-search-${formCounter}`;
  const listId = `${uid}-list`;
  const hintId = `${uid}-hint`;

  const input = el('input', {
    id: uid,
    class: 'search-input',
    type: 'search',
    name: 'q',
    placeholder: '搜尋課程、科目、老師',
    autocomplete: 'off',
    enterkeyhint: 'search',
    maxlength: String(MAX_QUERY_LENGTH),
    role: 'combobox',
    'aria-expanded': 'false',
    'aria-controls': listId,
    'aria-autocomplete': 'list',
    'aria-describedby': hintId,
  });
  input.value = initialValue;

  const clearBtn = el('button', { type: 'button', class: 'search-clear', 'aria-label': '清除搜尋' }, icon('close', 18));
  const submitBtn = el('button', { type: 'submit', class: 'search-submit', 'aria-label': '搜尋' }, icon('search', 20));
  const list = el('ul', { id: listId, class: 'suggestions', role: 'listbox', 'aria-label': '搜尋建議', hidden: true });
  const hint = el('p', { id: hintId, class: 'search-hint', 'aria-live': 'polite', hidden: true });

  const form = el('form', { class: 'search-form', role: 'search', action: 'search.html', method: 'get', novalidate: true },
    el('label', { for: uid, class: 'visually-hidden', text: '搜尋課程、科目、老師' }),
    el('div', { class: 'search-field' }, input, clearBtn, submitBtn),
    list,
    hint);

  let options = [];
  let activeIndex = -1;
  let requestId = 0;

  const syncClear = () => { clearBtn.hidden = !input.value; };
  syncClear();

  const close = () => {
    list.hidden = true;
    clear(list);
    options = [];
    activeIndex = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };

  const setActive = (index) => {
    const items = list.querySelectorAll('[role="option"]');
    items.forEach((node, i) => node.setAttribute('aria-selected', i === index ? 'true' : 'false'));
    activeIndex = index;
    if (index >= 0 && items[index]) {
      input.setAttribute('aria-activedescendant', items[index].id);
      items[index].scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  };

  const showInfo = (text) => {
    clear(list);
    list.append(el('li', { class: 'suggestion suggestion--info', role: 'presentation', text }));
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  };

  const renderSuggestions = (items) => {
    clear(list);
    options = items;
    activeIndex = -1;
    if (!items.length) { showInfo('沒有符合的建議，按 Enter 查看完整搜尋結果'); return; }
    items.forEach((item, i) => {
      const option = el('li', { id: `${listId}-${i}`, class: 'suggestion', role: 'option', 'aria-selected': 'false' },
        el('span', { class: 'suggestion__type', text: item.type }),
        el('span', { class: 'suggestion__label', text: item.label }));
      option.addEventListener('mousedown', (e) => e.preventDefault()); // 保持輸入框焦點
      option.addEventListener('click', () => { window.location.href = item.href; });
      list.append(option);
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  };

  const update = debounce(async () => {
    const query = input.value;
    if (!tokenize(query).length) { close(); return; }
    const current = ++requestId;
    try {
      const index = await loadSearchIndex();
      if (current !== requestId) return;
      renderSuggestions(buildSuggestions(searchAll(query, index)));
    } catch {
      if (current === requestId) showInfo('搜尋資料載入失敗，請稍後再試');
    }
  }, 200);

  input.addEventListener('input', () => {
    hint.hidden = true;
    syncClear();
    update();
  });

  input.addEventListener('keydown', (e) => {
    const open = !list.hidden && options.length > 0;
    if (e.key === 'ArrowDown' && open) {
      e.preventDefault();
      setActive((activeIndex + 1) % options.length);
    } else if (e.key === 'ArrowUp' && open) {
      e.preventDefault();
      setActive(activeIndex <= 0 ? options.length - 1 : activeIndex - 1);
    } else if (e.key === 'Escape') {
      if (!list.hidden) { e.preventDefault(); close(); }
    } else if (e.key === 'Enter' && open && activeIndex >= 0) {
      e.preventDefault();
      window.location.href = options[activeIndex].href;
    }
  });

  input.addEventListener('blur', () => setTimeout(close, 150));

  clearBtn.addEventListener('click', () => {
    input.value = '';
    syncClear();
    close();
    hint.hidden = true;
    input.focus();
    form.dispatchEvent(new CustomEvent('search:clear', { bubbles: true }));
  });

  form.addEventListener('submit', (e) => {
    const query = input.value.replace(/\s+/g, ' ').trim();
    input.value = query;
    update.cancel();
    close();
    if (!query) {
      e.preventDefault();
      hint.textContent = '請輸入要搜尋的課程、科目或老師名稱';
      hint.hidden = false;
      input.focus();
      return;
    }
    if (document.body.dataset.page === 'courses') {
      // 商品列表內搜尋：與現有分類條件交集
      e.preventDefault();
      document.dispatchEvent(new CustomEvent('site-search', { detail: { query } }));
    }
  });

  form.setQuery = (value) => { input.value = value || ''; syncClear(); };
  return form;
}

/* ---------- search.html ---------- */
export async function initSearchPage() {
  const root = document.getElementById('search-results');
  const heading = document.getElementById('search-heading');
  const query = (getParams().get('q') || '').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LENGTH);

  if (!tokenize(query).length) {
    heading.textContent = '全站搜尋';
    clear(root).append(statusBox({
      title: '請輸入關鍵字',
      message: '可以搜尋課程名稱、科目（例如：物理、化學）、年級或老師名稱；多個關鍵字請以空白分隔。',
      actions: [{ label: '瀏覽所有商品', href: 'courses.html' }, { label: '查看師資', href: 'teachers.html' }],
    }));
    return;
  }

  heading.textContent = `「${query}」的搜尋結果`;
  setPageMeta(`搜尋：${query}`);
  clear(root).append(loadingBox('搜尋中…'));

  let index;
  try {
    index = await loadSearchIndex();
  } catch (err) {
    clear(root).append(dataErrorBox(err));
    return;
  }

  const result = searchAll(query, index);
  clear(root);
  root.append(el('p', { class: 'result-count', role: 'status', text: `共找到 ${result.total} 筆結果` }));

  if (!result.total) {
    root.append(statusBox({
      title: '找不到符合的結果',
      message: '請嘗試減少關鍵字、改用科目名稱（例如：物理），或直接瀏覽所有商品。',
      actions: [{ label: '瀏覽所有商品', href: 'courses.html' }, { label: '常見 QA', href: 'faq.html' }],
    }));
    return;
  }

  const teacherMap = new Map(index.teachers.map((t) => [t.id, t]));

  if (result.courses.length) {
    root.append(el('section', { class: 'search-group', 'aria-labelledby': 'sg-courses' },
      el('div', { class: 'section-head' },
        el('h2', { id: 'sg-courses' }, '課程 ', el('span', { class: 'badge', text: String(result.courses.length) })),
        el('a', { class: 'section-head__link', href: `courses.html?q=${encodeURIComponent(query)}`, text: '在所有商品中篩選 →' })),
      el('div', { class: 'card-grid' }, result.courses.map((c) => createCourseCard(c, { teacherMap })))));
  }

  if (result.teachers.length) {
    root.append(el('section', { class: 'search-group', 'aria-labelledby': 'sg-teachers' },
      el('h2', { id: 'sg-teachers' }, '師資 ', el('span', { class: 'badge', text: String(result.teachers.length) })),
      el('ul', { class: 'result-list' }, result.teachers.map((t) => el('li', { class: 'card result-item' },
        el('h3', {}, el('a', { href: `teacher.html?id=${encodeURIComponent(t.id)}`, text: `${t.name} 老師` })),
        el('p', { text: `${t.subjects.map(subjectLabel).join('、')}｜${t.bio || '簡介待提供'}` }))))));
  }

  if (result.faq.length) {
    root.append(el('section', { class: 'search-group', 'aria-labelledby': 'sg-faq' },
      el('h2', { id: 'sg-faq' }, '常見問題 ', el('span', { class: 'badge', text: String(result.faq.length) })),
      el('ul', { class: 'result-list' }, result.faq.map((f) => el('li', { class: 'card result-item' },
        el('h3', {}, el('a', { href: `faq.html#faq-${encodeURIComponent(f.id)}`, text: f.question })),
        el('p', { text: `${f.category}｜${f.answer}` }))))));
  }
}
