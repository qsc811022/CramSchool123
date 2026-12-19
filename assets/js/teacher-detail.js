/**
 * teacher-detail.js — teacher.html?id=...
 * 照片、姓名、科目、已核實學經歷、教學特色、試聽及相關商品（含共用排序元件）
 */
import { el, clear, link, getParams, setPageMeta, statusBox, loadingBox, dataErrorBox } from './ui.js';
import { getCatalog, subjectLabel } from './data.js';
import { sortCourses, normalizeSortKey, createSortControl, DEFAULT_SORT } from './sort.js';
import { createCourseCard } from './courses.js';
import { teacherPhoto, nameNotice } from './teachers.js';

function notFound(root, message = '此教師資料可能尚未公開，或網址有誤。') {
  setPageMeta('找不到教師');
  clear(root).append(statusBox({
    type: 'warning',
    title: '找不到教師',
    message,
    actions: [{ label: '返回師資介紹', href: 'teachers.html', variant: 'btn--navy' }, { label: '回首頁', href: 'index.html' }],
  }));
}

export async function initTeacherDetail() {
  const root = document.getElementById('teacher-detail');
  const params = getParams();
  const id = (params.get('id') || '').trim();
  clear(root).append(loadingBox());
  if (!id) { notFound(root, '網址缺少教師編號。'); return; }

  let catalog;
  try {
    catalog = await getCatalog();
  } catch (err) {
    clear(root).append(dataErrorBox(err));
    return;
  }
  const { teachers, courses, teacherMap } = catalog;
  const teacher = teachers.find((t) => t.id === id); // getTeachers 已排除未發布
  if (!teacher) { notFound(root); return; }

  setPageMeta(`${teacher.name} 老師`, `${teacher.name} 老師｜${teacher.subjects.map(subjectLabel).join('、')}｜${teacher.bio || '師資介紹'}`.slice(0, 150));

  const pending = (text = '待提供') => el('p', { class: 'pending-label', text });
  const credentials = [...teacher.education, ...teacher.experience];

  const profile = el('div', { class: 'teacher-profile' },
    el('div', { class: 'teacher-profile__photo' }, teacherPhoto(teacher, { lazy: false })),
    el('div', {},
      el('div', { class: 'badges' }, teacher.subjects.map((s) => el('span', { class: 'badge badge--navy', text: subjectLabel(s) })), nameNotice(teacher)),
      el('h1', { text: `${teacher.name} 老師` }),
      el('p', { text: teacher.bio || '簡介待提供' }),
      !teacher.nameConfirmed ? el('div', { class: 'notice', role: 'note' }, el('p', { text: '教師姓名依需求截圖暫錄，正式拼寫、照片與授權待業主確認。' })) : null,
      el('div', { class: 'btn-row', style: 'margin-top:16px' },
        teacher.trialUrl ? link(teacher.trialUrl, { class: 'btn btn--primary' }, '免費試聽') : null,
        el('a', { class: 'btn btn--outline', href: `courses.html?subject=${teacher.subjects[0] || ''}` }, `瀏覽${subjectLabel(teacher.subjects[0]) || ''}課程`))));

  const sections = el('div', { class: 'detail-sections' },
    el('section', { class: 'card detail-section', 'aria-labelledby': 't-cred' },
      el('h2', { id: 't-cred', text: '學經歷' }),
      credentials.length ? el('ul', {}, credentials.map((x) => el('li', { text: x }))) : pending('僅刊登已核實資料，待業主提供')),
    el('section', { class: 'card detail-section', 'aria-labelledby': 't-high' },
      el('h2', { id: 't-high', text: '教學特色' }),
      teacher.highlights.length ? el('ul', {}, teacher.highlights.map((x) => el('li', { text: x }))) : pending()));

  /* 相關商品＋排序 */
  const own = courses.filter((c) => c.status === 'published' && c.teacherId === teacher.id);
  let sort = normalizeSortKey(params.get('sort'));
  const grid = el('div', { class: 'card-grid' });
  const renderCourses = () => {
    clear(grid);
    sortCourses(own, sort).forEach((c) => grid.append(createCourseCard(c, { teacherMap })));
  };
  const relatedSection = el('section', { class: 'detail-section', 'aria-labelledby': 't-courses' },
    el('div', { class: 'results-bar' },
      el('h2', { id: 't-courses', style: 'margin:0', text: '相關商品' }),
      own.length ? createSortControl({
        id: 'teacher-sort',
        value: sort,
        onChange: (value) => {
          sort = value;
          const p = new URLSearchParams(window.location.search);
          if (value === DEFAULT_SORT) p.delete('sort'); else p.set('sort', value);
          window.history.replaceState(null, '', `?${p.toString()}`);
          renderCourses();
        },
      }) : null),
    own.length ? grid : statusBox({ title: '尚無公開課程', message: '課程上架後會顯示於此。', actions: [{ label: '瀏覽所有商品', href: 'courses.html' }] }));
  renderCourses();

  clear(root).append(
    el('nav', { class: 'breadcrumb', 'aria-label': '麵包屑' },
      el('ol', {},
        el('li', {}, el('a', { href: 'index.html', text: '首頁' })),
        el('li', {}, el('a', { href: 'teachers.html', text: '師資介紹' })),
        el('li', {}, el('span', { 'aria-current': 'page', text: `${teacher.name} 老師` })))),
    profile,
    sections,
    relatedSection);
}
