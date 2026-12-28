// Admin → Portada (super admins): the order of the featured stories in the
// home hero — the hero shows only these. Galería exhibitions go in the same
// list (kind 'exhibition'). Arrows (or dragging, on a computer) and «Guardar
// el orden»; take one out; feature one of the most liked stories or of the
// Galería's exhibitions (suggestions, not in the hero); add any published
// story or exhibition. Server: /magazine-article/hero.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp, ArrowDown, X, Plus, Search, GripVertical, ExternalLink } from 'lucide-react';
import axiosInstance from '../../../utils/axiosConfig';
import { useAuth } from '../../../app_context/AuthContext';
import { useUI } from '../../../app_context/UIContext';
import { useMagazine } from '../../../app_context/MagazineContext';
import { localDate } from '../../../utils/locale';
import { articleLabelNames } from '../../../utils/articleFilters';
import { isExhibitionSlide, heroKey, heroImageUrl } from '../../../utils/heroItems';
import { exhibitionTitle } from '../../gallery/galleryUtils';
import { Head, Filters, Thumb, SaveBar, Empty, foldText as fold } from './AdminKit';

const sameOrder = (a, b) => a.length === b.length && a.every((x, i) => heroKey(x) === heroKey(b[i]));
// What the order endpoint takes: { kind, id }.
const orderItem = (item) => (isExhibitionSlide(item)
  ? { kind: 'exhibition', id: item.id_exhibition }
  : { kind: 'article', id: item.id_article });
const titleOf = (item) => (isExhibitionSlide(item) ? exhibitionTitle(item) : item.title_article);
// A featured exhibition hidden in the Galería since: listed, not shown.
const isHidden = (item) => isExhibitionSlide(item) && item.public === false;

function AdminHeroTab() {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const { showSuccess, showError, navigateToHome } = useUI();
  const { fetchFeaturedArticles } = useMagazine();
  const [data, setData] = useState({ max: 10, featured: [], liked: [], exhibitions: [], editorials: [] });
  const [order, setOrder] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState(null); // the suggestions shown: liked | exhibitions | editorials
  const [published, setPublished] = useState([]);
  const [dragIndex, setDragIndex] = useState(null);
  const [overIndex, setOverIndex] = useState(null);
  const auth = useMemo(() => ({ headers: { 'x-user-id': currentUser?.id_user } }), [currentUser?.id_user]);

  const load = useCallback(async () => {
    try {
      const res = await axiosInstance.get('/magazine-article/hero', auth);
      const d = res.data?.data || {};
      setData({ max: 10, featured: [], liked: [], exhibitions: [], editorials: [], ...d });
      setOrder(d.featured || []);
    } catch (err) {
      showError(err.response?.data?.error || t('admin.hero.loadError', 'No se pudo cargar la portada'));
    } finally {
      setLoading(false);
    }
  }, [auth, showError, t]);

  useEffect(() => { load(); }, [load]);
  // Published stories, for «Añadir una historia» (what readers can see).
  useEffect(() => {
    axiosInstance.get('/magazine-article', { params: { status: 'published' } })
      .then((res) => setPublished((res.data?.data || []).filter((a) => a.status_article === 'published')))
      .catch(() => setPublished([]));
  }, []);

  const dirty = !sameOrder(order, data.featured);

  const move = (from, to) => {
    if (to < 0 || to >= order.length || from === to) return;
    setOrder((list) => {
      const next = [...list];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const saveOrder = async ({ quiet = false } = {}) => {
    setBusy(true);
    try {
      const res = await axiosInstance.patch('/magazine-article/hero/order', { items: order.map(orderItem) }, auth);
      if (!quiet) showSuccess(res.data?.success || t('admin.hero.saved', 'Orden guardado'));
      await load();
      fetchFeaturedArticles();
      return true;
    } catch (err) {
      showError(err.response?.data?.error || t('admin.hero.saveError', 'No se pudo guardar el orden'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  // In / out of the hero. Unsaved order changes are saved first (adding or
  // removing reloads the list).
  const setFeatured = async (item, featured) => {
    const exhibition = isExhibitionSlide(item);
    const confirmText = exhibition
      ? t('admin.hero.confirmRemoveExhibition', { title: titleOf(item), defaultValue: '¿Quitar «{{title}}» de la portada? La exposición sigue en la Galería.' })
      : t('admin.hero.confirmRemove', { title: titleOf(item), defaultValue: '¿Quitar «{{title}}» de la portada? La historia sigue publicada.' });
    if (!featured && !window.confirm(confirmText)) return;
    if (dirty && !(await saveOrder({ quiet: true }))) return;
    setBusy(true);
    try {
      const url = exhibition
        ? `/magazine-article/hero/exhibition/${item.id_exhibition}`
        : `/magazine-article/hero/${item.id_article}`;
      const res = await axiosInstance.patch(url, { featured }, auth);
      showSuccess(res.data?.success || t('admin.hero.updated', 'Portada actualizada'));
      await load();
      fetchFeaturedArticles();
      if (featured) setQuery('');
    } catch (err) {
      showError(err.response?.data?.error || t('admin.hero.updateError', 'No se pudo cambiar la portada'));
    } finally {
      setBusy(false);
    }
  };

  // «Añadir»: published stories (not in the hero nor among the most liked)
  // and the Galería's public exhibitions not in the hero — by title (an
  // exhibition also by its artist's name).
  const inHero = useMemo(() => new Set([...order, ...data.liked].map(heroKey)), [order, data.liked]);
  const results = useMemo(() => {
    const q = fold(query).trim();
    if (q.length < 2) return [];
    const stories = published
      .map((a) => ({ ...a, kind: 'article', authors: (a.authors || []).map((u) => u.name_user) }))
      .filter((a) => !inHero.has(heroKey(a)) && fold(a.title_article).includes(q));
    const exhibitions = data.exhibitions
      .filter((e) => fold(exhibitionTitle(e)).includes(q) || fold(e.artist?.name_user).includes(q));
    return [...exhibitions, ...stories].slice(0, 8);
  }, [query, published, inHero, data.exhibitions]);

  const meta = (a) => (isExhibitionSlide(a)
    ? [
      t('gallery.title', 'Galería'),
      a.artist?.name_user || null,
      t('gallery.worksCount', { count: a.pieces_count })
    ]
    : [
      articleLabelNames(a, t).join(', ') || null,
      a.date_published ? localDate(a.date_published, { day: 'numeric', month: 'short', year: 'numeric' }) : null,
      (a.authors?.length ? a.authors.join(', ') : a.author_name) || null
    ]).filter(Boolean).join(' · ');

  // Position among what's shown (a hidden exhibition takes no place).
  const shownPositions = useMemo(() => {
    let n = 0;
    return order.map((item) => (isHidden(item) ? null : n++));
  }, [order]);

  // Something that isn't in the hero, to add it.
  const suggestion = (a, i) => (
    <li key={heroKey(a)} className="adm-row adm-in" style={{ '--i': Math.min(i, 7) }}>
      <Thumb src={heroImageUrl(a)} of={titleOf(a)} />
      <span className="adm-item__text">
        <span className="adm-item__over">
          {a.likes !== undefined && !isExhibitionSlide(a) && a.likes > 0 ? `${t('admin.hero.likes', { count: a.likes, defaultValue: '{{count}} me gusta' })} · ` : ''}{meta(a)}
        </span>
        <span className="adm-item__title">{titleOf(a)}</span>
      </span>
      <span className="adm-row__actions">
        <button type="button" className="adm-btn adm-btn--line" onClick={() => setFeatured(a, true)} disabled={busy}>
          <Plus size={16} aria-hidden="true" /> {t('admin.hero.add', 'Añadir')}
        </button>
      </span>
    </li>
  );

  if (loading) return <Empty>{t('common.states.loading', 'Cargando…')}</Empty>;

  // Editorials (Más › Editorial): only a super admin puts one in the hero.
  const editorials = data.editorials.filter((a) => !inHero.has(heroKey(a)));
  const sources = [
    { key: 'liked', label: t('admin.hero.fromLiked', 'Las más gustadas'), list: data.liked },
    { key: 'exhibitions', label: t('admin.hero.exhibitionsTitle', 'Exposiciones de la Galería'), list: data.exhibitions },
    { key: 'editorials', label: t('admin.hero.editorialsTitle', 'Editoriales'), list: editorials }
  ].filter((x) => x.list.length > 0).map((x) => ({ ...x, count: x.list.length }));
  const source = sources.find((x) => x.key === from) || sources[0];
  const searching = query.trim().length >= 2;

  return (
    <section className="adm-section">
      <Head
        title={t('admin.tabs.hero', 'Portada')}
        note={t('admin.hero.intro2', 'Las historias destacadas, en el orden en que se ven. Cámbialo con las flechas o arrastrando.')}
      >
        <button type="button" className="adm-btn" onClick={navigateToHome}>
          <ExternalLink size={16} aria-hidden="true" /> {t('admin.hero.view', 'Ver la portada')}
        </button>
      </Head>

      {order.length === 0 ? (
        <Empty>{t('admin.hero.empty', 'No hay historias destacadas. Añade alguna abajo.')}</Empty>
      ) : (
        <ol className="adm-list">
          {order.map((a, i) => {
            const shownAt = shownPositions[i];
            const over = shownAt !== null && shownAt >= data.max;
            return (
              <li
                key={heroKey(a)}
                className={`adm-row adm-row--slide adm-in ${over || isHidden(a) ? 'is-out' : ''} ${dragIndex === i ? 'is-dragging' : ''} ${overIndex === i && dragIndex !== null && dragIndex !== i ? 'is-drop-target' : ''}`}
                style={{ '--i': Math.min(i, 7) + 1 }}
                draggable
                onDragStart={(e) => { setDragIndex(i); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(e) => { e.preventDefault(); setOverIndex(i); }}
                onDrop={(e) => { e.preventDefault(); if (dragIndex !== null) move(dragIndex, i); setDragIndex(null); setOverIndex(null); }}
                onDragEnd={() => { setDragIndex(null); setOverIndex(null); }}
              >
                <span className="adm-row__pos">{i + 1}</span>
                <Thumb src={heroImageUrl(a)} of={titleOf(a)} />
                <span className="adm-item__text">
                  <span className="adm-item__over">{meta(a)}</span>
                  <span className="adm-item__title">{titleOf(a)}</span>
                  {over && (
                    <span className="adm-item__warn">{t('admin.hero.over', { max: data.max, defaultValue: 'No cabe en la portada (se ven las {{max}} primeras)' })}</span>
                  )}
                  {isHidden(a) && (
                    <span className="adm-item__warn">{t('admin.hero.hiddenExhibition', 'Está oculta en la Galería: no sale en la portada mientras no se publique')}</span>
                  )}
                </span>
                <span className="adm-row__actions">
                  <button type="button" className="adm-icon" onClick={() => move(i, i - 1)} disabled={i === 0 || busy} aria-label={t('admin.hero.up', 'Subir')} title={t('admin.hero.up', 'Subir')}>
                    <ArrowUp size={18} />
                  </button>
                  <button type="button" className="adm-icon" onClick={() => move(i, i + 1)} disabled={i === order.length - 1 || busy} aria-label={t('admin.hero.down', 'Bajar')} title={t('admin.hero.down', 'Bajar')}>
                    <ArrowDown size={18} />
                  </button>
                  <button type="button" className="adm-icon" onClick={() => setFeatured(a, false)} disabled={busy} aria-label={t('admin.hero.remove', 'Quitar de la portada')} title={t('admin.hero.remove', 'Quitar de la portada')}>
                    <X size={18} />
                  </button>
                  <GripVertical size={18} className="adm-row__grip" aria-hidden="true" />
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <h2 className="adm-sub">{t('admin.hero.addTitle', 'Añadir una historia o exposición')}</h2>
      <div className="adm-search">
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          className="adm-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('admin.hero.searchPlaceholder', 'Busca por título…')}
          aria-label={t('admin.hero.addTitle', 'Añadir una historia o exposición')}
        />
      </div>
      {searching ? (
        results.length === 0
          ? <Empty>{t('admin.hero.noResults', 'No hay historias publicadas ni exposiciones con ese título fuera de la portada.')}</Empty>
          : <ul className="adm-list">{results.map(suggestion)}</ul>
      ) : source && (
        <>
          <Filters label={t('admin.hero.suggestions', 'Sugerencias')} value={source.key} onChange={setFrom} options={sources} />
          <ul className="adm-list" key={source.key}>{source.list.map(suggestion)}</ul>
        </>
      )}

      <SaveBar dirty={dirty} saving={busy && dirty} onSave={() => saveOrder()} onUndo={() => setOrder(data.featured)} label={t('admin.hero.save', 'Guardar el orden')} />
    </section>
  );
}

export default AdminHeroTab;
