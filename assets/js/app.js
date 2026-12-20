/**
 * app.js — 全站進入點
 * 渲染共用 Header（漢堡選單、品牌、購物袋、全站搜尋）與 Footer，並依 <body data-page> 初始化各頁。
 * 另含首頁、榮譽榜、常見 QA 頁面邏輯。
 */
import {
  el, clear, icon, link, img, getParams, safeExternalUrl, safeInternalOrExternal, safeAssetPath, statusBox, loadingBox, dataErrorBox,
} from './ui.js';
import {
  getSite, getCatalog, getHonors, getFaq, FAQ_CATEGORIES, EXAM_TYPES, SUBJECTS, examLabel, subjectLabel,
} from './data.js';
import { createSearchForm, initSearchPage } from './search.js';
import { bindCartBadge, initCartPage } from './cart.js';
import { initCoursesPage, initCourseDetailPage, createCourseCard } from './courses.js';
import { initTeachersPage, createTeacherMini } from './teachers.js';
import { initTeacherDetail } from './teacher-detail.js';
import { sortCourses } from './sort.js';

const BRAND = '蕭鎧物理x蕭騏地科';

/** 五個主選單 */
const NAV_ITEMS = [
  { href: 'index.html', label: '首頁', pages: ['home'] },
  { href: 'teachers.html', label: '師資介紹', pages: ['teachers', 'teacher'] },
  { href: 'courses.html', label: '所有商品', pages: ['courses', 'course'] },
  { href: 'honors.html', label: '榮譽榜', pages: ['honors'] },
  { href: 'faq.html', label: '常見 QA', pages: ['faq'] },
];

const SOCIAL = [
  { key: 'line', label: 'LINE', icon: 'chat' },
  { key: 'instagram', label: 'Instagram', icon: 'camera' },
  { key: 'youtube', label: 'YouTube', icon: 'play' },
];

function brandMark() {
  return el('img', { class: 'brand__mark', src: 'assets/images/favicon.svg', alt: '', width: '30', height: '30' });
}

/* ---------- Header ---------- */
function renderHeader(page) {
  const mount = document.getElementById('site-header');
  if (!mount) return null;

  const toggle = el('button', { type: 'button', class: 'icon-btn nav-toggle', 'aria-expanded': 'false', 'aria-controls': 'site-nav', 'aria-label': '開啟選單' }, icon('menu', 26));
  const closeBtn = el('button', { type: 'button', class: 'icon-btn', 'aria-label': '關閉選單' }, icon('close', 24));
  const nav = el('nav', { id: 'site-nav', class: 'site-nav', 'aria-label': '主選單' },
    el('div', { class: 'site-nav__head' }, el('span', { text: BRAND }), closeBtn),
    el('ul', { class: 'site-nav__list' },
      NAV_ITEMS.map((item) => el('li', {},
        el('a', { class: 'site-nav__link', href: item.href, 'aria-current': item.pages.includes(page) ? 'page' : null, text: item.label })))));
  const brand = el('a', { class: 'brand', href: 'index.html', 'aria-label': `${BRAND} 首頁` }, brandMark(), el('span', { class: 'brand__name', text: BRAND }));
  const cartLink = el('a', { class: 'icon-btn cart-link', href: 'cart.html', 'aria-label': '購物袋', 'aria-current': page === 'cart' ? 'page' : null },
    icon('bag', 26), el('span', { class: 'cart-badge', hidden: true, 'aria-hidden': 'true' }));

  const initialQuery = page === 'search' || page === 'courses' ? (getParams().get('q') || '') : '';
  const banner = el('div', { class: 'preview-banner', hidden: true, id: 'preview-banner', role: 'note' });
  const header = el('header', { class: 'site-header' },
    el('div', { class: 'container header-bar' }, toggle, brand, nav, cartLink),
    el('div', { class: 'container header-search' }, createSearchForm({ initialValue: initialQuery })));
  const backdrop = el('div', { class: 'nav-backdrop', 'aria-hidden': 'true' });

  mount.replaceWith(header);
  header.before(banner);
  header.after(backdrop);
  bindCartBadge(cartLink);

  /* 手機漢堡選單 */
  const desktop = window.matchMedia('(min-width: 1024px)');
  const setOpen = (open, { restoreFocus = true } = {}) => {
    header.classList.toggle('nav-open', open);
    backdrop.classList.toggle('is-visible', open);
    document.body.classList.toggle('no-scroll', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? '關閉選單' : '開啟選單');
    if (open) {
      nav.setAttribute('role', 'dialog');
      nav.setAttribute('aria-modal', 'true');
      const first = nav.querySelector('.site-nav__link');
      setTimeout(() => first && first.focus(), 50);
    } else {
      nav.removeAttribute('role');
      nav.removeAttribute('aria-modal');
      if (restoreFocus) toggle.focus();
    }
  };
  toggle.addEventListener('click', () => setOpen(!header.classList.contains('nav-open')));
  closeBtn.addEventListener('click', () => setOpen(false));
  backdrop.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => {
    if (!header.classList.contains('nav-open')) return;
    if (e.key === 'Escape') { setOpen(false); return; }
    if (e.key === 'Tab') { // 焦點留在抽屜內
      const focusables = [...nav.querySelectorAll('a, button')];
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  desktop.addEventListener('change', () => { if (desktop.matches) setOpen(false, { restoreFocus: false }); });
  return header;
}

/* ---------- Footer ---------- */
export function socialLinks(site) {
  const links = site.socialLinks || {};
  return SOCIAL.map((s) => ({ ...s, url: safeExternalUrl(links[s.key]) })).filter((s) => s.url);
}

export function contactItems(site) {
  const c = site.contact || {};
  const items = [];
  if (typeof c.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) items.push({ icon: 'mail', label: c.email, href: `mailto:${c.email}` });
  if (typeof c.phone === 'string' && /^[0-9+\-()# ]{6,20}$/.test(c.phone)) items.push({ icon: 'phone', label: c.phone, href: `tel:${c.phone.replace(/[^0-9+]/g, '')}` });
  const consult = safeExternalUrl(c.consultUrl);
  if (consult) items.push({ icon: 'external', label: '官方諮詢', href: consult });
  return items;
}

function renderFooter(site) {
  const mount = document.getElementById('site-footer');
  if (!mount) return;
  const social = site ? socialLinks(site) : [];
  const contacts = site ? contactItems(site) : [];
  const legal = (site && site.legalInfo) || {};
  const footer = el('footer', { class: 'site-footer' },
    el('div', { class: 'container footer-grid' },
      el('div', {},
        el('p', { class: 'footer-brand', text: BRAND }),
        el('p', { text: (site && site.tagline) || '從基礎到大考，找到適合你的學習路線' }),
        legal.notice ? el('p', { class: 'muted', style: 'color:#c3cddc', text: legal.notice }) : null),
      el('nav', { 'aria-label': '頁尾導覽' },
        el('h2', { class: 'footer-title', text: '網站導覽' }),
        el('ul', { class: 'footer-list' },
          [...NAV_ITEMS, { href: 'cart.html', label: '購物袋' }, { href: 'search.html', label: '全站搜尋' }]
            .map((n) => el('li', {}, el('a', { href: n.href, text: n.label }))))),
      el('div', {},
        el('h2', { class: 'footer-title', text: '社群與聯絡' }),
        social.length || contacts.length
          ? el('ul', { class: 'footer-list' },
            social.map((s) => el('li', {}, link(s.url, { 'aria-label': `${BRAND} ${s.label}（另開新視窗）` }, icon(s.icon, 18), s.label))),
            contacts.map((c) => el('li', {}, link(c.href, {}, icon(c.icon, 18), c.label))))
          : el('p', { text: '官方社群與聯絡方式即將公布。' }))),
    el('div', { class: 'container footer-bottom' },
      el('p', { text: legal.copyright || `© ${new Date().getFullYear()} ${BRAND}` }),
      legal.companyName ? el('p', { text: legal.companyName }) : null,
      el('p', { text: '本站不收集學生姓名、電話、成績等個人資料。' })));
  mount.replaceWith(footer);
}

/* ---------- 首頁 ---------- */
async function initHome() {
  const featuredRoot = document.getElementById('home-featured');
  const teacherRoot = document.getElementById('home-teachers');
  const resourceRoot = document.getElementById('home-resources');
  const honorRoot = document.getElementById('home-honors');
  const faqRoot = document.getElementById('home-faq');
  const contactRoot = document.getElementById('home-contact');
  [featuredRoot, teacherRoot].forEach((n) => clear(n).append(loadingBox()));

  let catalog;
  try {
    catalog = await getCatalog();
  } catch (err) {
    [featuredRoot, teacherRoot].forEach((n) => clear(n).append(dataErrorBox(err)));
    return;
  }
  const { site, courses, teachers, teacherMap } = catalog;

  // 次 CTA：免費試聽（有設定試聽網址則外連，否則前往試聽說明）
  const trial = document.getElementById('cta-trial');
  const trialUrl = safeExternalUrl(site.trialUrl);
  if (trial && trialUrl) {
    trial.href = trialUrl;
    trial.target = '_blank';
    trial.rel = 'noopener noreferrer';
  }

  clear(teacherRoot);
  if (teachers.length) teachers.slice(0, 5).forEach((t) => teacherRoot.append(createTeacherMini(t)));
  else teacherRoot.append(statusBox({ title: '師資資料整理中' }));

  const featured = sortCourses(courses.filter((c) => c.featured), 'featured').slice(0, 6);
  const picks = featured.length ? featured : sortCourses(courses, 'featured').slice(0, 6);
  clear(featuredRoot);
  if (picks.length) picks.forEach((c) => featuredRoot.append(createCourseCard(c, { teacherMap })));
  else featuredRoot.append(statusBox({ title: '課程整理中', message: '正式課程將由業主確認後上架。' }));

  /* 學習資源：未設定連結者標示「即將提供」，不顯示無效按鈕 */
  clear(resourceRoot);
  (Array.isArray(site.resources) ? site.resources : []).forEach((r) => {
    if (!r || !r.title) return;
    const url = safeInternalOrExternal(r.url);
    resourceRoot.append(el('article', { class: 'card resource-card' },
      el('h3', { text: String(r.title) }),
      el('p', { text: String(r.description || '') }),
      url ? link(url, { class: 'btn btn--outline btn--sm' }, '前往查看') : el('span', { class: 'badge badge--outline', text: '即將提供' })));
  });
  if (!resourceRoot.children.length) resourceRoot.append(statusBox({ title: '學習資源整理中' }));

  /* 榮譽榜預覽 */
  try {
    const honors = await getHonors();
    clear(honorRoot);
    if (honors.length) {
      honors.slice(0, 3).forEach((h) => honorRoot.append(honorCard(h)));
    } else {
      honorRoot.append(statusBox({ title: '成果整理中', message: '僅刊登經授權且核實的升學成果，資料整理完成後公布。' }));
    }
  } catch (err) {
    clear(honorRoot).append(dataErrorBox(err));
  }

  /* FAQ 預覽 */
  try {
    const faq = await getFaq();
    clear(faqRoot);
    faq.slice(0, 4).forEach((f) => faqRoot.append(faqItem(f)));
    if (!faq.length) faqRoot.append(statusBox({ title: '常見問題整理中' }));
  } catch (err) {
    clear(faqRoot).append(dataErrorBox(err));
  }

  /* 聯絡資訊 */
  const social = socialLinks(site);
  const contacts = contactItems(site);
  const register = safeExternalUrl(site.contact && site.contact.registerUrl);
  clear(contactRoot).append(el('div', { class: 'contact-box' },
    el('div', {},
      el('h2', { id: 'contact-title', text: '聯絡我們' }),
      el('p', { text: social.length || contacts.length || register
        ? '歡迎透過以下官方管道詢問課程與報名資訊。'
        : '官方社群、客服與報名管道正在準備中，公布後會顯示於此處與頁尾。' })),
    el('div', { class: 'btn-row' },
      register ? link(register, { class: 'btn btn--primary' }, '外部報名') : null,
      social.map((s) => link(s.url, { class: 'btn btn--light' }, icon(s.icon, 18), s.label)),
      contacts.map((c) => link(c.href, { class: 'btn btn--light' }, icon(c.icon, 18), c.label)),
      el('a', { class: 'btn btn--light', href: 'faq.html' }, '常見 QA'))));
}

/* ---------- 榮譽榜 ---------- */
function honorCard(h) {
  return el('article', { class: 'card honor-card' },
    el('div', { class: 'badges' },
      h.year ? el('span', { class: 'badge badge--navy', text: `${h.year} 年` }) : null,
      h.examType ? el('span', { class: 'badge badge--yellow', text: examLabel(h.examType) || h.examType }) : null,
      h.subject ? el('span', { class: 'badge', text: subjectLabel(h.subject) || h.subject }) : null),
    el('h3', { class: 'honor-card__name', text: h.displayName }),
    el('p', { class: 'honor-card__result', text: h.result }));
}

async function initHonors() {
  const filterRoot = document.getElementById('honor-filters');
  const listRoot = document.getElementById('honor-list');
  clear(listRoot).append(loadingBox());
  let honors;
  try {
    honors = await getHonors();
  } catch (err) {
    clear(listRoot).append(dataErrorBox(err));
    return;
  }

  const params = getParams();
  const years = [...new Set(honors.map((h) => h.year).filter(Boolean))].sort((a, b) => b - a);
  const state = {
    year: years.includes(Number(params.get('year'))) ? Number(params.get('year')) : null,
    exam: EXAM_TYPES.some((e) => e.value === params.get('exam')) ? params.get('exam') : null,
    subject: SUBJECTS.some((s) => s.value === params.get('subject')) ? params.get('subject') : null,
  };

  const select = (id, label, options, value) => {
    const s = el('select', { id, class: 'select', disabled: !honors.length },
      el('option', { value: '', text: '全部' }),
      options.map((o) => el('option', { value: String(o.value), text: o.label })));
    s.value = value ? String(value) : '';
    return el('div', { class: 'field' }, el('label', { for: id, text: label }), s);
  };
  const yearField = select('honor-year', '年度', years.map((y) => ({ value: y, label: `${y} 年` })), state.year);
  const examField = select('honor-exam', '考試類型', EXAM_TYPES, state.exam);
  const subjectField = select('honor-subject', '科目', SUBJECTS, state.subject);
  const reset = el('button', { type: 'button', class: 'btn btn--ghost', disabled: !honors.length }, '清除條件');
  clear(filterRoot).append(yearField, examField, subjectField, reset);

  const render = () => {
    const q = new URLSearchParams();
    if (state.year) q.set('year', state.year);
    if (state.exam) q.set('exam', state.exam);
    if (state.subject) q.set('subject', state.subject);
    window.history.replaceState(null, '', q.toString() ? `?${q}` : window.location.pathname);
    clear(listRoot);
    if (!honors.length) {
      listRoot.append(statusBox({ title: '成果整理中', message: '榮譽榜僅刊登取得合法授權且經核實的升學成果，並預設匿名化。資料整理完成後將公布於此。' }));
      return;
    }
    const list = honors.filter((h) => (!state.year || h.year === state.year)
      && (!state.exam || h.examType === state.exam) && (!state.subject || h.subject === state.subject));
    if (!list.length) {
      listRoot.append(statusBox({ title: '此條件下暫無資料', actions: [{ label: '清除條件', onClick: () => reset.click() }] }));
      return;
    }
    list.forEach((h) => listRoot.append(honorCard(h)));
  };

  filterRoot.addEventListener('change', (e) => {
    const v = e.target.value || null;
    if (e.target.id === 'honor-year') state.year = v ? Number(v) : null;
    if (e.target.id === 'honor-exam') state.exam = v;
    if (e.target.id === 'honor-subject') state.subject = v;
    render();
  });
  reset.addEventListener('click', () => {
    state.year = null; state.exam = null; state.subject = null;
    filterRoot.querySelectorAll('select').forEach((s) => { s.value = ''; });
    render();
  });
  render();
}

/* ---------- 常見 QA ---------- */
function faqItem(f) {
  return el('details', { class: 'faq-item', id: `faq-${f.id}` },
    el('summary', {}, el('span', { text: f.question }), f.pending ? el('span', { class: 'badge badge--yellow', text: '待確認' }) : null),
    el('div', { class: 'faq-item__answer' }, el('p', { text: f.answer })));
}

async function initFaq() {
  const navRoot = document.getElementById('faq-nav');
  const root = document.getElementById('faq-root');
  clear(root).append(loadingBox());
  let faq;
  let site = null;
  try {
    faq = await getFaq();
    site = await getSite().catch(() => null);
  } catch (err) {
    clear(root).append(dataErrorBox(err));
    return;
  }
  clear(root);
  clear(navRoot);
  if (!faq.length) {
    root.append(statusBox({ title: '常見問題整理中' }));
    return;
  }
  const categories = [...FAQ_CATEGORIES, '其他'].filter((c) => faq.some((f) => f.category === c));
  categories.forEach((cat, i) => {
    const anchor = `cat-${i + 1}`;
    navRoot.append(el('a', { class: 'chip', href: `#${anchor}`, text: cat }));
    const items = faq.filter((f) => f.category === cat);
    const section = el('section', { class: 'faq-category', 'aria-labelledby': anchor },
      el('h2', { id: anchor, text: cat }),
      el('div', { class: 'faq-list' }, items.map(faqItem)));
    if (cat === '聯絡客服' && site) {
      const social = socialLinks(site);
      const contacts = contactItems(site);
      if (social.length || contacts.length) {
        section.append(el('div', { class: 'btn-row', style: 'margin-top:12px' },
          social.map((s) => link(s.url, { class: 'btn btn--outline btn--sm' }, icon(s.icon, 18), s.label)),
          contacts.map((c) => link(c.href, { class: 'btn btn--outline btn--sm' }, icon(c.icon, 18), c.label))));
      }
    }
    root.append(section);
  });

  const openFromHash = () => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id.startsWith('faq-')) return;
    const target = document.getElementById(id);
    if (target && target.tagName === 'DETAILS') {
      target.open = true;
      target.scrollIntoView({ block: 'start' });
      target.querySelector('summary').focus({ preventScroll: true });
    }
  };
  openFromHash();
  window.addEventListener('hashchange', openFromHash);
}

/* ---------- 啟動 ---------- */
const PAGES = {
  home: initHome,
  teachers: initTeachersPage,
  teacher: initTeacherDetail,
  courses: initCoursesPage,
  course: initCourseDetailPage,
  search: initSearchPage,
  cart: initCartPage,
  honors: initHonors,
  faq: initFaq,
  admin: () => import('./admin.js').then((m) => m.initAdmin()),
};

async function boot() {
  const page = document.body.dataset.page || 'home';
  renderHeader(page);

  let site = null;
  try {
    site = await getSite();
  } catch {
    /* 頁面本身會顯示載入失敗提示；頁尾以預設內容呈現 */
  }
  renderFooter(site);

  if (site) {
    const logo = safeAssetPath(site.logo);
    if (logo) {
      const brand = document.querySelector('.brand');
      clear(brand).append(img({ src: logo, alt: BRAND, lazy: false, className: 'brand__logo' }));
    }
    const banner = document.getElementById('preview-banner');
    if (banner && site.previewMode) {
      banner.textContent = site.previewNotice || '展示版本：內容待業主確認。';
      banner.hidden = false;
    }
  }

  const init = PAGES[page];
  if (init) {
    try {
      await init();
    } catch (err) {
      console.error(err);
      const main = document.getElementById('main');
      if (main) main.prepend(el('div', { class: 'container', style: 'padding-top:16px' }, dataErrorBox(err)));
    }
  }
}

boot();
