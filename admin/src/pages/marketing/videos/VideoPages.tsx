import { Link, useParams } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import { useSeo } from '@/lib/seo';
import { NotFoundPage } from '@/pages/NotFoundPage';
import '@/styles/videos.css';

import { ARTICLES, articleHref } from '../help/content';
import {
  LESSON_GROUPS,
  LESSONS,
  durationLabel,
  findLesson,
  formatDuration,
  lessonHref,
  lessonPoster,
  lessonsIn,
  type Lesson,
} from './catalog';
import { BotDownloadButton, LessonPlayer } from './LessonPlayer';

const DEVICE_LABEL: Record<Lesson['orientation'], string> = {
  landscape: 'Kompyuter',
  portrait: 'Telefon',
};

/** `/video-darslar` — barcha darslar, guruhlar bo'yicha. */
export function VideoLessonsPage() {
  useSeo(
    'Video darslar',
    "CSCRM bo'yicha video darslar: ilovaga kirish, xizmatlar va narxlar, xodimlar va vakolatlar, maosh, kassa, buyurtmalar va hisobotlar.",
  );
  const groups = LESSON_GROUPS.map((g) => ({ ...g, lessons: lessonsIn(g.id) })).filter((g) => g.lessons.length > 0);

  return (
    <section className="section--tight">
      <div className="container lessons">
        <div className="section-head">
          <span className="eyebrow">Video darslar</span>
          <h1>CSCRM&apos;ni videoda o&apos;rganing</h1>
          <p>
            Har bir dars — bitta imkoniyat, qisqa va tushunarli. Saytda ko&apos;ring yoki Telegram
            bot orqali telefoningizga oling.
          </p>
        </div>

        {groups.length === 0 ? (
          <p className="lessons__empty muted">Darslar tez orada shu yerda paydo bo&apos;ladi.</p>
        ) : (
          groups.map((g) => (
            <section key={g.id} className="lessons__group" aria-labelledby={`lessons-${g.id}`}>
              <header className="lessons__group-head">
                <h2 id={`lessons-${g.id}`}>{g.title}</h2>
                <p className="muted">{g.description}</p>
              </header>
              <ul className="lessons__grid">
                {g.lessons.map((l) => (
                  <li key={l.id}>
                    <LessonCard lesson={l} />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}

        <aside className="card lessons__help">
          <span className="icon-box">
            <Icon name="help" />
          </span>
          <div>
            <h2>Matn ko&apos;rinishida kerakmi?</h2>
            <p className="muted">Har bir imkoniyat yordam markazida bosqichma-bosqich yozilgan.</p>
          </div>
          <Link className="btn btn--ghost" to="/yordam">
            Yordam markazi
          </Link>
        </aside>
      </div>
    </section>
  );
}

function LessonCard({ lesson }: { lesson: Lesson }) {
  return (
    <Link className="lesson-card card" to={lessonHref(lesson)}>
      <span className={`lesson-card__thumb lesson-card__thumb--${lesson.orientation}`}>
        <img src={lessonPoster(lesson)} alt="" loading="lazy" decoding="async" />
        <span className="lesson-card__play" aria-hidden="true">
          <Icon name="play" size={22} />
        </span>
        <span className="lesson-card__time" aria-label={durationLabel(lesson.duration)}>
          {formatDuration(lesson.duration)}
        </span>
      </span>
      <span className="lesson-card__body">
        <span className="lesson-card__device">{DEVICE_LABEL[lesson.orientation]}</span>
        <span className="lesson-card__title">{lesson.title}</span>
        <span className="lesson-card__summary muted">{lesson.summary}</span>
      </span>
    </Link>
  );
}

/** `/video-darslar/:id` — bitta dars. */
export function VideoLessonPage() {
  const { id } = useParams();
  const lesson = findLesson(id);
  if (!lesson) return <NotFoundPage />;
  return <LessonView key={lesson.id} lesson={lesson} />;
}

function LessonView({ lesson }: { lesson: Lesson }) {
  useSeo(`${lesson.title} — video dars`, lesson.summary);
  const group = LESSON_GROUPS.find((g) => g.id === lesson.group)!;
  const siblings = lessonsIn(lesson.group);
  const index = siblings.findIndex((l) => l.id === lesson.id);
  const next = siblings[index + 1] ?? LESSONS.find((l) => l.group !== lesson.group && !siblings.includes(l));
  const article = lesson.article ? ARTICLES.find((a) => a.slug === lesson.article) : undefined;

  return (
    <section className="section--tight">
      <div className="container lesson">
        <nav className="lesson__crumbs" aria-label="Sahifa yo'li">
          <Link to="/video-darslar">Video darslar</Link>
          <Icon name="chevron-right" size={14} />
          <span>{group.title}</span>
        </nav>

        <div className={`lesson__layout lesson__layout--${lesson.orientation}`}>
          <LessonPlayer lesson={lesson} />

          <div className="lesson__info">
            <span className="eyebrow">
              {DEVICE_LABEL[lesson.orientation]} · {formatDuration(lesson.duration)}
            </span>
            <h1>{lesson.title}</h1>
            <p className="lesson__summary">{lesson.summary}</p>

            <div className="lesson__actions">
              <BotDownloadButton lesson={lesson} />
              {article && (
                <Link className="btn btn--ghost" to={articleHref(article)}>
                  <Icon name="doc" size={18} />
                  Matnli qo&apos;llanma
                </Link>
              )}
            </div>
            <p className="lesson__note muted">
              Bot videoni telefoningizga yuboradi — internet bo&apos;lmaganda ham Telegram&apos;da
              qayta ko&apos;rish mumkin.
            </p>

            {next && (
              <Link className="lesson__next card" to={lessonHref(next)}>
                <span className="muted">Keyingi dars</span>
                <strong>{next.title}</strong>
                <Icon name="arrow-right" size={18} />
              </Link>
            )}
          </div>
        </div>

        {siblings.length > 1 && (
          <section className="lesson__more" aria-labelledby="lesson-more-title">
            <h2 id="lesson-more-title">{group.title}: boshqa darslar</h2>
            <ul className="lessons__grid">
              {siblings
                .filter((l) => l.id !== lesson.id)
                .map((l) => (
                  <li key={l.id}>
                    <LessonCard lesson={l} />
                  </li>
                ))}
            </ul>
          </section>
        )}
      </div>
    </section>
  );
}
