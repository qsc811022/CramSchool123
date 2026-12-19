/**
 * courses.js — 商品卡片、所有商品列表（篩選＋排序＋URL 狀態）、商品詳細頁
 */
import {
  el, clear, img, link, formatPrice, formatDuration, formatDate, getParams, setPageMeta, statusBox, loadingBox, dataErrorBox,
  announce, toast,
} from './ui.js';
import {
  getCatalog, getFaq, GRADES, SUBJECTS, EXAM_TYPES, gradeShort, gradeName, subjectLabel, examLabel, productTypeLabel,
} from './data.js';
import { sortCourses, normalizeSortKey, createSortControl, DEFAULT_SORT } from './sort.js';
import { tokenize, matchesTokens, courseHaystack, MAX_QUERY_LENGTH } from './search.js';
import { getCart, maxQuantityFor } from './cart.js';

/* ---------- 商品卡片 ---------- */
export function createCourseCard(course, { teacherMap = new Map(), headingLevel = 'h3' } = {}) {
  const href = `course.html?id=${encodeURIComponent(course.id)}`;
  const teacher = course.teacherId ? teacherMap.get(course.teacherId) : null;
  const priceKnown = course.price !== null;
  return el('article', { class: 'course-card' },
    el('a', { class: 'course-card__media', href, tabindex: '-1', 'aria-hidden': 'true' },
      img({ src: course.cover, alt: '' })),
    el('div', { class: 'course-card__body' },
      el('div', { class: 'badges' },
        el('span', { class: 'badge badge--navy', text: gradeShort(course.grade) || '年級待定' }),
        el('span', { class: 'badge', text: subjectLabel(course.subject) || '科目待定' }),
        course.examType ? el('span', { class: 'badge badge--yellow', text: examLabel(course.examType) }) : null),
      el(headingLevel, { class: 'course-card__title' }, el('a', { href, text: course.title })),
      el('dl', { class: 'meta-list' },
        el('dt', { text: '授課教師' }), el('dd', { text: teacher ? `${teacher.name} 老師` : '待公布' }),
        el('dt', { text: '商品類型' }), el('dd', { text: productTypeLabel(course.productType) || '待確認' })),
      el('div', { class: 'course-card__footer' },
        el('p', { class: priceKnown ? 'price' : 'price price--inquiry', text: priceKnown ? formatPrice(course.price, course.currency) : '價格洽詢' }),
        el('span', { class: course.status === 'published' ? 'badge badge--success' : 'badge badge--danger', text: course.status === 'published' ? '開放報名' : '已下架' })),
      el('a', { class: 'btn btn--outline btn--block', href, 'aria-label': `查看詳情：${course.title}` }, '查看詳情')));
}

/* ---------- 篩選邏輯（純函式） ---------- */
export function parseFilters(params) {
  const grade = Number(params.get('grade'));
  const subject = params.get('subject');
  const exam = params.get('exam');
  return {
    grade: GRADES.some((g) => g.value === grade) ? grade : null,
    subject: SUBJECTS.some((s) => s.value === subject) ? subject : null,
    exam: EXAM_TYPES.some((e) => e.value === exam) ? exam : null,
    q: (params.get('q') || '').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LENGTH),
    sort: normalizeSortKey(params.get('sort')),
  };
}

export function filtersToQuery(f) {
  const p = new URLSearchParams();
  if (f.grade) p.set('grade', String(f.grade));
  if (f.subject) p.set('subject', f.subject);
  if (f.exam) p.set('exam', f.exam);
  if (f.q) p.set('q', f.q);
  if (f.sort && f.sort !== DEFAULT_SORT) p.set('sort', f.sort);
  return p.toString();
}

export function filterCourses(courses, f, teacherMap = new Map()) {
  const tokens = tokenize(f.q);
  return courses.filter((c) => c.status === 'published'
    && (!f.grade || c.grade === f.grade)
    && (!f.subject || c.subject === f.subject)
    && (!f.exam || c.examType === f.exam)
    && (!tokens.length || matchesTokens(courseHaystack(c, teacherMap), tokens)));
}

/* ---------- courses.html ---------- */
export async function initCoursesPage() {
  const filterRoot = document.getElementById('course-filters');
  const listRoot = document.getElementById('course-list');
  const countNode = document.getElementById('result-count');
  const sortSlot = document.getElementById('sort-slot');
  const activeRoot = document.getElementById('active-filters');

  let state = parseFilters(getParams());
  listRoot.setAttribute('aria-busy', 'true');
  clear(listRoot).append(loadingBox());

  let catalog;
  try {
    catalog = await getCatalog();
  } catch (err) {
    listRoot.removeAttribute('aria-busy');
    countNode.textContent = '';
    clear(listRoot).append(dataErrorBox(err));
    return;
  }
  const { courses, teacherMap } = catalog;

  /* 篩選面板 */
  const chipGroup = (name, legend, options) => el('fieldset', { class: 'chip-group' },
    el('legend', { text: legend }),
    el('div', { class: 'chips' },
      [{ value: '', label: '全部' }, ...options].map((o) => el('label', { class: 'chip' },
        el('input', { type: 'radio', name, value: String(o.value) }),
        el('span', { text: o.label })))));

  const keyword = el('input', { id: 'filter-q', class: 'input', type: 'search', name: 'q', placeholder: '在商品中搜尋', maxlength: String(MAX_QUERY_LENGTH), autocomplete: 'off' });
  const clearBtn = el('button', { type: 'button', class: 'btn btn--ghost btn--block' }, '清除全部條件');
  const form = el('form', { class: 'filter-form', 'aria-label': '商品篩選條件', novalidate: true },
    chipGroup('grade', '年級', GRADES.map((g) => ({ value: g.value, label: g.name }))),
    chipGroup('subject', '科目', SUBJECTS),
    chipGroup('exam', '考試類型', EXAM_TYPES),
    el('div', { class: 'field' }, el('label', { for: 'filter-q', text: '關鍵字' }), keyword),
    clearBtn);
  const summaryText = el('span', { text: '篩選條件' });
  const panel = el('details', { class: 'filter-panel' }, el('summary', {}, summaryText), el('div', { class: 'filter-panel__body' }, form));
  clear(filterRoot).append(panel);

  const desktop = window.matchMedia('(min-width: 1024px)');
  const syncPanel = () => { if (desktop.matches) panel.open = true; };
  syncPanel();
  desktop.addEventListener('change', syncPanel);

  const sortControl = createSortControl({
    id: 'course-sort',
    value: state.sort,
    onChange: (value) => { state = { ...state, sort: value }; apply({ push: true }); announce(`已依「${sortControl.querySelector('option:checked').textContent}」排列`); },
  });
  clear(sortSlot).append(sortControl);

  const syncForm = () => {
    for (const name of ['grade', 'subject', 'exam']) {
      const value = state[name] ? String(state[name]) : '';
      form.querySelectorAll(`input[name="${name}"]`).forEach((input) => { input.checked = input.value === value; });
    }
    keyword.value = state.q;
    sortControl.setValue(state.sort);
    const headerForm = document.querySelector('.header-search .search-form');
    if (headerForm && headerForm.setQuery) headerForm.setQuery(state.q);
  };

  const renderActive = () => {
    clear(activeRoot);
    const tags = [];
    if (state.grade) tags.push(['grade', gradeName(state.grade)]);
    if (state.subject) tags.push(['subject', subjectLabel(state.subject)]);
    if (state.exam) tags.push(['exam', examLabel(state.exam)]);
    if (state.q) tags.push(['q', `關鍵字：${state.q}`]);
    summaryText.textContent = tags.length ? `篩選條件（${tags.length}）` : '篩選條件';
    tags.forEach(([key, label]) => activeRoot.append(el('button', {
      type: 'button',
      class: 'chip',
      'aria-label': `移除條件：${label}`,
      onClick: () => { state = { ...state, [key]: key === 'q' ? '' : null }; syncForm(); apply({ push: true }); },
    }, `${label} ✕`)));
  };

  const apply = ({ push = false } = {}) => {
    const query = filtersToQuery(state);
    const url = `${window.location.pathname}${query ? `?${query}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) {
      window.history[push ? 'pushState' : 'replaceState'](null, '', url);
    }
    const result = sortCourses(filterCourses(courses, state, teacherMap), state.sort);
    listRoot.removeAttribute('aria-busy');
    clear(listRoot);
    countNode.textContent = `共 ${result.length} 項商品`;
    renderActive();

    if (!result.length) {
      const g11 = state.grade === 11 && !state.subject && !state.exam && !state.q;
      listRoot.append(statusBox({
        title: g11 ? '高二課程規劃中' : '找不到符合條件的商品',
        message: g11 ? '高二實力養成課程將依實際開課科目陸續新增，目前尚無公開課程。' : '請調整年級、科目、考試類型或關鍵字，或清除全部條件重新瀏覽。',
        actions: [{ label: '清除全部條件', onClick: resetAll }],
      }));
      return;
    }
    result.forEach((c) => listRoot.append(createCourseCard(c, { teacherMap })));
  };

  const resetAll = () => {
    state = { grade: null, subject: null, exam: null, q: '', sort: state.sort };
    syncForm();
    apply({ push: true });
    announce('已清除全部篩選條件');
  };

  form.addEventListener('change', (e) => {
    const { name, value } = e.target;
    if (name === 'grade') state = { ...state, grade: value ? Number(value) : null };
    else if (name === 'subject' || name === 'exam') state = { ...state, [name]: value || null };
    else return;
    apply({ push: true });
  });
  const onKeyword = () => {
    state = { ...state, q: keyword.value.replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LENGTH) };
    const headerForm = document.querySelector('.header-search .search-form');
    if (headerForm && headerForm.setQuery) headerForm.setQuery(state.q);
    apply();
  };
  let keywordTimer = null;
  keyword.addEventListener('input', () => { clearTimeout(keywordTimer); keywordTimer = setTimeout(onKeyword, 200); });
  form.addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(keywordTimer); onKeyword(); });
  clearBtn.addEventListener('click', resetAll);

  // Header 全站搜尋欄在本頁：與現有分類條件交集
  document.addEventListener('site-search', (e) => {
    state = { ...state, q: e.detail.query };
    syncForm();
    apply({ push: true });
    document.getElementById('results-heading').scrollIntoView({ block: 'start' });
  });
  document.addEventListener('search:clear', () => { if (state.q) { state = { ...state, q: '' }; syncForm(); apply(); } });

  window.addEventListener('popstate', () => { state = parseFilters(getParams()); syncForm(); apply(); });

  syncForm();
  apply();
}

/* ---------- course.html ---------- */
const DETAIL_FAQ_CATEGORIES = ['試聽方式', '觀看期限', '付款方式', '退費規則'];

function notFound(root, message = '此商品可能已移除、尚未公開，或網址有誤。') {
  setPageMeta('找不到商品');
  clear(root).append(statusBox({
    type: 'warning',
    title: '找不到商品',
    message,
    actions: [{ label: '返回所有商品', href: 'courses.html', variant: 'btn--navy' }, { label: '回首頁', href: 'index.html' }],
  }));
}

export async function initCourseDetailPage() {
  const root = document.getElementById('course-detail');
  const id = (getParams().get('id') || '').trim();
  clear(root).append(loadingBox());

  if (!id) { notFound(root, '網址缺少商品編號。'); return; }

  let catalog;
  let faq = [];
  try {
    catalog = await getCatalog({ includeClosed: true });
    faq = await getFaq().catch(() => []);
  } catch (err) {
    clear(root).append(dataErrorBox(err));
    return;
  }
  const { site, courses, teacherMap } = catalog;
  const course = courses.find((c) => c.id === id);
  if (!course) { notFound(root); return; }

  const teacher = course.teacherId ? teacherMap.get(course.teacherId) : null;
  const isOpen = course.status === 'published';
  const priceText = course.price !== null ? formatPrice(course.price, course.currency) : '價格洽詢';
  setPageMeta(course.title, `${course.title}｜${gradeName(course.grade) || ''} ${subjectLabel(course.subject) || ''}｜${course.description || '課程資訊'}`.slice(0, 150));

  const cart = getCart();

  /* 圖片：主圖＋縮圖 */
  const gallerySources = [...new Set([course.cover, ...course.images])];
  const mainImg = img({ src: gallerySources[0], alt: `${course.title} 封面`, lazy: false });
  mainImg.setAttribute('fetchpriority', 'high');
  const thumbs = gallerySources.length > 1
    ? el('div', { class: 'gallery__thumbs', role: 'group', 'aria-label': '商品圖片' },
      gallerySources.map((src, i) => {
        const btn = el('button', { type: 'button', class: 'gallery__thumb', 'aria-label': `顯示第 ${i + 1} 張圖片`, 'aria-pressed': i === 0 ? 'true' : 'false' },
          img({ src, alt: '' }));
        btn.addEventListener('click', () => {
          mainImg.src = src;
          mainImg.alt = `${course.title} 圖片 ${i + 1}`;
          btn.parentElement.querySelectorAll('.gallery__thumb').forEach((b) => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
        });
        return btn;
      }))
    : null;

  /* 加入購物袋按鈕（主區與手機固定列共用狀態） */
  const addButtons = [];
  const max = maxQuantityFor(course);
  const refreshAdd = () => {
    const qty = cart.quantityOf(course.id);
    addButtons.forEach((btn) => {
      if (!isOpen) { btn.disabled = true; btn.textContent = '已下架，暫停報名'; return; }
      const full = qty >= max;
      btn.disabled = full;
      btn.textContent = full ? (max === 1 ? '已在購物袋' : `已達上限 ${max} 份`) : (qty ? `再加入一份（已有 ${qty}）` : '加入購物袋');
    });
  };
  const makeAddButton = (extraClass = '') => {
    const btn = el('button', { type: 'button', class: `btn btn--primary ${extraClass}` }, '加入購物袋');
    btn.addEventListener('click', () => {
      const result = cart.add(course);
      if (result.ok) {
        toast(result.limited ? `已加入，此商品最多 ${result.max} 份` : '已加入購物袋', { href: 'cart.html', label: '查看購物袋' });
      } else if (result.reason === 'limit') {
        toast(`此商品每項最多 ${result.max} 份`, { href: 'cart.html', label: '查看購物袋' });
      }
      refreshAdd();
    });
    addButtons.push(btn);
    return btn;
  };
  window.addEventListener('cart:change', refreshAdd);

  const trialUrl = course.trialUrl || (teacher && teacher.trialUrl) || null;
  const actions = el('div', { class: 'detail-actions' },
    makeAddButton(),
    isOpen && course.purchaseUrl ? link(course.purchaseUrl, { class: 'btn btn--navy' }, '外部報名') : null,
    isOpen && trialUrl ? link(trialUrl, { class: 'btn btn--outline' }, '免費試聽') : null);

  const infoRows = [
    ['年級', gradeName(course.grade)],
    ['科目', subjectLabel(course.subject)],
    ['考試類型', examLabel(course.examType)],
    ['商品類型', productTypeLabel(course.productType)],
    ['授課教師', teacher ? el('a', { href: `teacher.html?id=${encodeURIComponent(teacher.id)}`, text: `${teacher.name} 老師` }) : '待公布'],
    ['時數', formatDuration(course.durationMinutes) || el('span', { class: 'pending-label', text: '待提供' })],
    ['觀看期限', course.accessPeriod || el('span', { class: 'pending-label', text: '待提供' })],
    ['上架日期', formatDate(course.publishedAt)],
  ].filter(([, v]) => v);

  const breadcrumb = el('nav', { class: 'breadcrumb', 'aria-label': '麵包屑' },
    el('ol', {},
      el('li', {}, el('a', { href: 'index.html', text: '首頁' })),
      el('li', {}, el('a', { href: 'courses.html', text: '所有商品' })),
      course.grade ? el('li', {}, el('a', { href: `courses.html?grade=${course.grade}`, text: gradeName(course.grade) })) : null,
      el('li', {}, el('span', { 'aria-current': 'page', text: course.title }))));

  const info = el('div', { class: 'detail-info' },
    el('div', { class: 'badges' },
      el('span', { class: 'badge badge--navy', text: gradeShort(course.grade) || '年級待定' }),
      el('span', { class: 'badge', text: subjectLabel(course.subject) || '科目待定' }),
      course.examType ? el('span', { class: 'badge badge--yellow', text: examLabel(course.examType) }) : null,
      el('span', { class: 'badge badge--outline', text: productTypeLabel(course.productType) || '' })),
    el('h1', { text: course.title }),
    teacher ? el('p', { class: 'muted' }, '授課教師：', el('a', { href: `teacher.html?id=${encodeURIComponent(teacher.id)}`, text: `${teacher.name} 老師` })) : null,
    !isOpen ? el('div', { class: 'notice notice--danger', role: 'note' }, el('p', { text: '此商品已下架，暫停報名，以下資訊僅供參考。' })) : null,
    el('div', { class: 'detail-price' },
      el('p', { class: course.price !== null ? 'price' : 'price price--inquiry', text: priceText }),
      el('span', { class: isOpen ? 'badge badge--success' : 'badge badge--danger', text: isOpen ? '開放報名' : '已下架' })),
    actions,
    el('p', { class: 'detail-note', text: `${max === 1 ? '此類商品每項限購 1 份。' : `此商品每項最多 ${max} 份。`}加入購物袋不等於完成購買，本站不處理付款；實際報名與費用以官方公告為準。` }),
    el('dl', { class: 'info-table' }, infoRows.map(([k, v]) => [el('dt', { text: k }), el('dd', {}, v)])));

  /* 下方內容區塊：課程介紹、適合對象、課綱、教材、觀看期限、相關商品、FAQ */
  const pending = (label = '待提供') => el('p', { class: 'pending-label', text: label });
  const listOrPending = (items, ordered = false) => (items.length ? el(ordered ? 'ol' : 'ul', {}, items.map((t) => el('li', { text: t }))) : pending());
  const section = (id, title, body) => el('section', { class: 'card detail-section', 'aria-labelledby': id }, el('h2', { id, text: title }), body);

  const related = sortCourses(courses.filter((c) => c.id !== course.id && c.status === 'published'
    && (c.subject === course.subject || c.grade === course.grade)), 'featured').slice(0, 3);
  const relatedFaq = faq.filter((f) => DETAIL_FAQ_CATEGORIES.includes(f.category)).slice(0, 4);

  const sections = el('div', { class: 'detail-sections' },
    section('sec-intro', '課程介紹', course.description ? el('p', { text: course.description }) : pending()),
    section('sec-audience', '適合對象', listOrPending(course.audience)),
    section('sec-syllabus', '課程大綱', listOrPending(course.syllabus, true)),
    section('sec-materials', '教材', listOrPending(course.materials)),
    section('sec-access', '觀看期限', course.accessPeriod ? el('p', { text: course.accessPeriod }) : pending('待提供（以官方公告為準）')),
    related.length ? el('section', { class: 'detail-section', 'aria-labelledby': 'sec-related' },
      el('h2', { id: 'sec-related', text: '相關商品' }),
      el('div', { class: 'card-grid' }, related.map((c) => createCourseCard(c, { teacherMap })))) : null,
    relatedFaq.length ? el('section', { class: 'detail-section', 'aria-labelledby': 'sec-faq' },
      el('h2', { id: 'sec-faq', text: '常見問題' }),
      el('div', { class: 'faq-list' }, relatedFaq.map((f) => el('details', { class: 'faq-item' },
        el('summary', {}, f.question, f.pending ? el('span', { class: 'badge badge--yellow', text: '待確認' }) : null),
        el('div', { class: 'faq-item__answer' }, el('p', { text: f.answer }))))),
      el('p', {}, el('a', { href: 'faq.html', text: '查看全部常見 QA →' }))) : null);

  clear(root).append(
    breadcrumb,
    el('div', { class: 'detail-grid' },
      el('div', { class: 'gallery' }, el('div', { class: 'gallery__main' }, mainImg), thumbs),
      info),
    sections);

  /* 手機固定操作列 */
  document.querySelectorAll('.action-bar').forEach((n) => n.remove());
  const bar = el('div', { class: 'action-bar', role: 'region', 'aria-label': '快速操作' },
    el('div', { class: 'action-bar__price' },
      el('small', { text: isOpen ? '價格' : '已下架' }),
      el('p', { class: course.price !== null ? 'price' : 'price price--inquiry', text: priceText })),
    makeAddButton());
  document.body.append(bar);
  document.body.classList.add('has-action-bar');
  refreshAdd();

  /* 結構化資料：只在非展示模式、已公開且有真實價格時輸出 */
  if (!site.previewMode && isOpen && course.price !== null) {
    const ld = el('script', { type: 'application/ld+json' });
    ld.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: course.title,
      description: course.description || undefined,
      offers: { '@type': 'Offer', price: course.price, priceCurrency: course.currency, availability: 'https://schema.org/InStock' },
    });
    document.head.append(ld);
  }
}
