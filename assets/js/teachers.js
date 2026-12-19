/**
 * teachers.js — 教師卡片與師資介紹頁（五個科目入口篩選）
 */
import { el, clear, img, link, getParams, statusBox, loadingBox, dataErrorBox, announce } from './ui.js';
import { getCatalog, SUBJECTS, subjectLabel, PLACEHOLDER_TEACHER } from './data.js';
import { sortCourses } from './sort.js';

export function teacherCourses(teacher, courses) {
  return sortCourses(courses.filter((c) => c.status === 'published' && c.teacherId === teacher.id), 'featured');
}

export function nameNotice(teacher) {
  return teacher.nameConfirmed ? null : el('span', { class: 'badge badge--yellow', text: '姓名暫錄・待確認' });
}

export function teacherPhoto(teacher, { lazy = true } = {}) {
  return img({
    src: teacher.photo || PLACEHOLDER_TEACHER,
    fallback: PLACEHOLDER_TEACHER,
    alt: teacher.photo ? `${teacher.name} 老師照片` : `${teacher.name} 老師照片待提供（示意圖）`,
    lazy,
  });
}

/** 完整教師卡片：姓名、科目、照片、簡介、教學特色、相關課程、試聽連結 */
export function createTeacherCard(teacher, { courses = [] } = {}) {
  const href = `teacher.html?id=${encodeURIComponent(teacher.id)}`;
  const related = teacherCourses(teacher, courses).slice(0, 3);
  return el('article', { class: 'teacher-card' },
    el('div', { class: 'teacher-card__photo' }, teacherPhoto(teacher)),
    el('div', { class: 'teacher-card__body' },
      el('div', { class: 'badges' }, teacher.subjects.map((s) => el('span', { class: 'badge badge--navy', text: subjectLabel(s) })), nameNotice(teacher)),
      el('h3', { class: 'teacher-card__name' }, el('a', { href, text: `${teacher.name} 老師` })),
      el('p', { class: 'teacher-card__bio', text: teacher.bio || '簡介待提供' }),
      el('div', { class: 'teacher-card__block' },
        el('h4', { text: '教學特色' }),
        teacher.highlights.length
          ? el('ul', {}, teacher.highlights.map((h) => el('li', { text: h })))
          : el('p', { class: 'pending-label', text: '待提供' })),
      el('div', { class: 'teacher-card__block' },
        el('h4', { text: '相關課程' }),
        related.length
          ? el('ul', {}, related.map((c) => el('li', {}, el('a', { href: `course.html?id=${encodeURIComponent(c.id)}`, text: c.title }))))
          : el('p', { class: 'pending-label', text: '尚無公開課程' })),
      el('div', { class: 'btn-row' },
        el('a', { class: 'btn btn--navy btn--sm', href, 'aria-label': `查看 ${teacher.name} 老師介紹` }, '老師介紹'),
        teacher.trialUrl ? link(teacher.trialUrl, { class: 'btn btn--outline btn--sm' }, '免費試聽') : null)));
}

/** 首頁精簡卡片 */
export function createTeacherMini(teacher) {
  return el('a', { class: 'teacher-mini', href: `teacher.html?id=${encodeURIComponent(teacher.id)}` },
    teacherPhoto(teacher),
    el('strong', { text: `${teacher.name} 老師` }),
    el('span', { text: teacher.subjects.map(subjectLabel).join('、') }));
}

/* ---------- teachers.html ---------- */
export async function initTeachersPage() {
  const entryRoot = document.getElementById('subject-entries');
  const listRoot = document.getElementById('teacher-list');
  const countNode = document.getElementById('teacher-count');
  clear(listRoot).append(loadingBox());

  let catalog;
  try {
    catalog = await getCatalog();
  } catch (err) {
    clear(listRoot).append(dataErrorBox(err));
    return;
  }
  const { teachers, courses } = catalog;
  const initial = getParams().get('subject');
  let subject = SUBJECTS.some((s) => s.value === initial) ? initial : null;

  const buttons = [{ value: null, label: '全部科目' }, ...SUBJECTS].map((s) => {
    const btn = el('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', dataset: { subject: s.value || '' } }, s.label);
    btn.addEventListener('click', () => {
      subject = s.value;
      const url = subject ? `?subject=${subject}` : window.location.pathname;
      window.history.replaceState(null, '', url);
      render();
      announce(`顯示${s.label}教師`);
    });
    return btn;
  });
  clear(entryRoot).append(...buttons);

  const render = () => {
    buttons.forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.subject || null) === subject)));
    const list = teachers.filter((t) => !subject || t.subjects.includes(subject));
    countNode.textContent = `共 ${list.length} 位教師`;
    clear(listRoot);
    if (!list.length) {
      listRoot.append(statusBox({ title: '此科目師資整理中', message: '正式師資資料將由業主確認後公布。', actions: [{ label: '查看全部教師', onClick: () => buttons[0].click() }] }));
      return;
    }
    list.forEach((t) => listRoot.append(createTeacherCard(t, { courses })));
  };
  render();
}
