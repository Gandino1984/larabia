// Admin → Portada (super admins): the order of the featured stories in the
// home hero — the hero shows only these. Galería exhibitions go in the same
// list (kind 'exhibition'). Arrows (or dragging, on a computer) and «Guardar
// el orden»; take one out; feature one of the most liked stories or of the
// Galería's exhibitions (suggestions, not in the hero); add any published
// story or exhibition. Server: /magazine-article/hero.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp, ArrowDown, X, Pin, Plus, Search, Heart, GripVertical, Save, Undo2, ExternalLink } from 'lucide-react';
import axiosInstance from '../../../utils/axiosConfig';
import { useAuth } from '../../../app_context/AuthContext';
import { useUI } from '../../../app_context/UIContext';
import { useMagazine } from '../../../app_context/MagazineContext';
import { localDate } from '../../../utils/locale';
import { categoryLabel } from '../../../utils/articleFilters';
import { isExhibitionSlide, heroKey, heroImageUrl } from '../../../utils/heroItems';
import { exhibitionTitle } from '../../gallery/galleryUtils';
import './AdminHeroTab.css';

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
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
  const [published, setPublished] = useState([]);
  const [dragIndex, setDragIndex] = useState(null);
  const [overIndex, setOverIndex] = useState(null);
  const auth = useMemo(() => ({ headers: { 'x-user-id': currentUser?.id_user } }), [currentUser]);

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
      a.category_article && a.category_article !== 'general' ? categoryLabel(a.category_article, t) : null,
      a.date_published ? localDate(a.date_published, { day: 'numeric', month: 'short', year: 'numeric' }) : null,
      (a.authors?.length ? a.authors.join(', ') : a.author_name) || null
    ]).filter(Boolean).join(' · ');

  const thumb = (a) => (heroImageUrl(a)
    ? <img src={heroImageUrl(a)} alt="" className="admin-hero__thumb" loading="lazy" />
    : <span className="admin-hero__thumb admin-hero__thumb--empty" aria-hidden="true" />);

  // Position among what's shown (a hidden exhibition takes no place).
  const shownPositions = useMemo(() => {
    let n = 0;
    return order.map((item) => (isHidden(item) ? null : n++));
  }, [order]);

  // A row of the suggestion lists (most liked, Galería, search results).
  const suggestionRow = (a, { icon, label, extra = null }) => (
    <li key={heroKey(a)} className="admin-hero__item">
      {thumb(a)}
      <span className="admin-hero__text">
        <span className="admin-hero__title">{titleOf(a)}</span>
        <span className="admin-hero__meta">{extra}{meta(a)}</span>
      </span>
      <span className="admin-hero__actions">
        <button type="button" className="admin-hero__btn" onClick={() => setFeatured(a, true)} disabled={busy}>
          {icon} {label}
        </button>
      </span>
    </li>
  );

  if (loading) return <p className="admin-hero__empty">{t('common.states.loading', 'Cargando…')}</p>;

  return (
    <section className="admin-hero">
      <div className="admin-hero__head">
        <h2>{t('admin.hero.title', 'Historias destacadas de la portada')}</h2>
        <button type="button" className="admin-hero__link" onClick={navigateToHome}>
          <ExternalLink size={15} /> {t('admin.hero.view', 'Ver la portada')}
        </button>
      </div>
      <p className="admin-hero__intro">
        {t('admin.hero.intro', 'Se ven en la portada en este orden, de la primera a la última. Cámbialo con las flechas (o arrastrando, en un ordenador) y pulsa «Guardar el orden».')}
      </p>

      {order.length === 0 ? (
        <p className="admin-hero__empty">{t('admin.hero.empty', 'No hay historias destacadas. Añade alguna abajo.')}</p>
      ) : (
        <ol className="admin-hero__list">
          {order.map((a, i) => {
            const shownAt = shownPositions[i];
            const over = shownAt !== null && shownAt >= data.max;
            return (
            <li
              key={heroKey(a)}
              className={`admin-hero__item ${over || isHidden(a) ? 'is-over' : ''} ${dragIndex === i ? 'is-dragging' : ''} ${overIndex === i && dragIndex !== null && dragIndex !== i ? 'is-drop-target' : ''}`}
              draggable
              onDragStart={(e) => { setDragIndex(i); e.dataTransfer.effectAllowed = 'move'; }}
              onDragOver={(e) => { e.preventDefault(); setOverIndex(i); }}
              onDrop={(e) => { e.preventDefault(); if (dragIndex !== null) move(dragIndex, i); setDragIndex(null); setOverIndex(null); }}
              onDragEnd={() => { setDragIndex(null); setOverIndex(null); }}
            >
              <GripVertical size={18} className="admin-hero__grip" aria-hidden="true" />
              <span className="admin-hero__pos">{i + 1}</span>
              {thumb(a)}
              <span className="admin-hero__text">
                <span className="admin-hero__title">{titleOf(a)}</span>
                <span className="admin-hero__meta">{meta(a)}</span>
                {over && (
                  <span className="admin-hero__over">{t('admin.hero.over', { max: data.max, defaultValue: 'No cabe en la portada (se ven las {{max}} primeras)' })}</span>
                )}
                {isHidden(a) && (
                  <span className="admin-hero__over">{t('admin.hero.hiddenExhibition', 'Está oculta en la Galería: no sale en la portada mientras no se publique')}</span>
                )}
              </span>
              <span className="admin-hero__actions">
                <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0 || busy} aria-label={t('admin.hero.up', 'Subir')} title={t('admin.hero.up', 'Subir')}>
                  <ArrowUp size={16} />
                </button>
                <button type="button" onClick={() => move(i, i + 1)} disabled={i === order.length - 1 || busy} aria-label={t('admin.hero.down', 'Bajar')} title={t('admin.hero.down', 'Bajar')}>
                  <ArrowDown size={16} />
                </button>
                <button type="button" className="admin-hero__remove" onClick={() => setFeatured(a, false)} disabled={busy} aria-label={t('admin.hero.remove', 'Quitar de la portada')} title={t('admin.hero.remove', 'Quitar de la portada')}>
                  <X size={16} />
                </button>
              </span>
            </li>
            );
          })}
        </ol>
      )}

      {order.length > 1 && (
        <div className="admin-hero__save">
          <button type="button" className="admin-hero__btn admin-hero__btn--primary" onClick={() => saveOrder()} disabled={!dirty || busy}>
            <Save size={16} /> {t('admin.hero.save', 'Guardar el orden')}
          </button>
          {dirty && (
            <>
              <button type="button" className="admin-hero__btn" onClick={() => setOrder(data.featured)} disabled={busy}>
                <Undo2 size={16} /> {t('admin.hero.undo', 'Deshacer los cambios')}
              </button>
              <span className="admin-hero__dirty" role="status">{t('admin.hero.unsaved', 'Hay cambios sin guardar')}</span>
            </>
          )}
        </div>
      )}

      {/* Editorials (Más › Editorial): only a super admin puts one in the hero. */}
      {data.editorials.filter((a) => !inHero.has(heroKey(a))).length > 0 && (
        <div className="admin-hero__section">
          <h3>{t('admin.hero.editorialsTitle', 'Editoriales')}</h3>
          <p className="admin-hero__hint">
            {t('admin.hero.editorialsHint', 'Las editoriales publicadas que no están en la portada. Destaca una para que salga entre las historias.')}
          </p>
          <ul className="admin-hero__list admin-hero__list--plain">
            {data.editorials.filter((a) => !inHero.has(heroKey(a))).map((a) => suggestionRow(a, { icon: <Pin size={15} />, label: t('admin.hero.pin', 'Destacar') }))}
          </ul>
        </div>
      )}

      {data.exhibitions.length > 0 && (
        <div className="admin-hero__section">
          <h3>{t('admin.hero.exhibitionsTitle', 'Exposiciones de la Galería')}</h3>
          <p className="admin-hero__hint">
            {t('admin.hero.exhibitionsHint', 'Destaca una para que salga en la portada entre las historias, con su primera imagen, su texto y su artista. «Entrar» lleva a la exposición.')}
          </p>
          <ul className="admin-hero__list admin-hero__list--plain">
            {data.exhibitions.map((a) => suggestionRow(a, { icon: <Pin size={15} />, label: t('admin.hero.pin', 'Destacar') }))}
          </ul>
        </div>
      )}

      {data.liked.length > 0 && (
        <div className="admin-hero__section">
          <h3>{t('admin.hero.likedTitle', 'Las más gustadas (no salen en la portada)')}</h3>
          <p className="admin-hero__hint">
            {t('admin.hero.likedHint', 'En la portada solo salen las destacadas. Estas son las historias con más «me gusta» que no lo están: destaca una para añadirla.')}
          </p>
          <ul className="admin-hero__list admin-hero__list--plain">
            {data.liked.map((a) => suggestionRow(a, {
              icon: <Pin size={15} />,
              label: t('admin.hero.pin', 'Destacar'),
              extra: <><Heart size={12} aria-hidden="true" /> {a.likes} · </>
            }))}
          </ul>
        </div>
      )}

      <div className="admin-hero__section">
        <h3>{t('admin.hero.addTitle', 'Añadir una historia o exposición')}</h3>
        <div className="admin-hero__search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('admin.hero.searchPlaceholder', 'Busca por título…')}
            aria-label={t('admin.hero.addTitle', 'Añadir una historia o exposición')}
          />
        </div>
        {query.trim().length >= 2 && (
          results.length === 0 ? (
            <p className="admin-hero__hint">{t('admin.hero.noResults', 'No hay historias publicadas ni exposiciones con ese título fuera de la portada.')}</p>
          ) : (
            <ul className="admin-hero__list admin-hero__list--plain">
              {results.map((a) => suggestionRow(a, { icon: <Plus size={15} />, label: t('admin.hero.add', 'Añadir') }))}
            </ul>
          )
        )}
      </div>
    </section>
  );
}

export default AdminHeroTab;
