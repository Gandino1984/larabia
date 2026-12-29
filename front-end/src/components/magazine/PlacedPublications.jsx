// front-end/src/components/magazine/PlacedPublications.jsx
//
// The publications someone placed in a section whose page is about something
// else — «Podcasts», the Galería (utils/sections.js): its projects and its
// articles, underneath what the page is for. Nothing when there are none.
// `except`: the ones the page already shows.
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useMagazine } from '../../app_context/MagazineContext';
import { inSection } from '../../utils/sections';
import ArticleCard from './ArticleCard';
import SectionProjects from './SectionProjects';
import './PlacedPublications.css';

export default function PlacedPublications({ sectionKey, title, except = null }) {
  const { t } = useTranslation();
  const { allArticles, projects } = useMagazine();
  const articles = useMemo(() => (allArticles || []).filter((a) => (
    a.status_article === 'published' && inSection(a, sectionKey) && !except?.(a)
  )), [allArticles, sectionKey, except]);
  const hasProjects = (projects || []).some((p) => p.status_project === 'published' && inSection(p, sectionKey));
  // Its projects are asked for by SectionProjects: it's always there.
  if (!articles.length && !hasProjects) return <SectionProjects sectionKey={sectionKey} />;
  return (
    <section className="placed" aria-labelledby={`placed-${sectionKey}`}>
      <h2 id={`placed-${sectionKey}`} className="placed__title">{title}</h2>
      <SectionProjects sectionKey={sectionKey} />
      {articles.length > 0 && (
        <>
          {hasProjects && <h3 className="placed__sub">{t('sections.page.articles', 'Artículos')}</h3>}
          <div className="placed__grid">
            {articles.map((article) => <ArticleCard key={article.id_article} article={article} />)}
          </div>
        </>
      )}
    </section>
  );
}
