// magazine-front/src/components/workshops/WorkshopsList.jsx
//
// The Talleres section: workshops and contests (utils/contests.js). On top,
// the spotlight (the next workshop and the next convocatoria, taking turns —
// WorkshopSpotlight). Below, a paper folder with two tabs — Talleres and
// Convocatorias: the one picked comes to the front, joined to the folder;
// the other stays behind. Inside: the «Filtros» dropdown (every filter — the
// children's workshops as «Público», the calendar, the grid / carousel
// switch, the finished ones — and «Mis talleres y convocatorias») and the
// cards, each saying what it is. «Crear taller» sits right of the title.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localDate } from '../../utils/locale';
import { Calendar, MapPin, Users, Lock, LayoutGrid, GalleryHorizontal, ChevronLeft, ChevronRight, Plus, Hourglass, HandHelping, CreditCard, Info } from 'lucide-react';
import { useUI } from '../../app_context/UIContext';
import { useWorkshop } from '../../app_context/WorkshopContext';
import { useAuth } from '../../app_context/AuthContext';
import { useWorkshopAccess, canManageWorkshop } from '../../app_context/useWorkshopAccess';
import WorkshopOptions from './WorkshopOptions';
import WorkshopAccessTag from './WorkshopAccessTag';
import { workshopPrice, formatPrice } from '../../utils/price';
import WorkshopKindTag, { WorkshopReviewTag } from './WorkshopKindTag';
import { ContestDates, ContestAwards } from './ContestInfo';
import { isContest, contestPhase } from '../../utils/contests';
import WorkshopSpotDialog from './WorkshopSpotDialog';
import WorkshopFilters from './WorkshopFilters';
import WorkshopCalendar from './WorkshopCalendar';
import WorkshopSpotlight from './WorkshopSpotlight';
import WorkshopsIntro from './WorkshopsIntro';
import { spotlightItems } from '../../utils/workshopSpotlight';
import { Person } from './WorkshopParticipantsPanel';
import { EMPTY_WORKSHOP_FILTERS, applyWorkshopFilters, countActiveWorkshopFilters, isPastWorkshop } from '../../utils/workshopFilters';
import { useDragScroll } from '../../hooks/useDragScroll';
import useKeptPart from '../../hooks/useKeptPart';
import { partAtLoad } from '../../utils/viewMemory';
import AuthorChip from '../common/AuthorChip';
import RollText from '../common/RollText';
import WorkshopMap from '../maps/WorkshopMap';
// Grid / carousel toggle + carousel: the same pieces as the article lists;
// the cards' options bar, the article cards' one.
import '../magazine/ArticleCard.css';
import '../magazine/ProjectDetail.css';
import '../magazine/ArticlesCarousel.css';
import './Workshops.css';
import { workshopTitle, workshopDescription } from '../../utils/contentLang';

const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
const resolveImg = (img) => {
  if (!img) return null;
  if (img.startsWith('http://') || img.startsWith('https://')) return img;
  return `${apiUrl}/${img.startsWith('/') ? img.slice(1) : img}`;
};

const formatDate = (d) => {
  if (!d) return null;
  try {
    return localDate(d, {
      year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  } catch { return null; }
};

// The folder's tabs: workshops (children's ones too: «Público» in the
// filters) and contests.
const TABS = ['workshops', 'contests'];
const tabOf = (w) => (isContest(w) ? 'contests' : 'workshops');

// A card's colour: finished (greyed out, still legible), full (orange: ask
// for a place) or with places left (green). A contest: sign-ups soon (blue),
// open (green), closed (orange), resolved (gold), then finished (grey).
const statusOf = (w) => {
  if (isPastWorkshop(w)) return 'past';
  if (isContest(w)) return contestPhase(w);
  return w.is_full ? 'full' : 'open';
};

function WorkshopsList() {
  const { t } = useTranslation();
  const { navigateToWorkshopDetail, navigateToWorkshopEditor, navigateToMyWorkshops, showInfo } = useUI();
  const {
    workshops, loading, fetchWorkshops, setSelectedWorkshop, focusWorkshopId, setFocusWorkshopId,
    reserveWorkshop, setDetailFocus, startWorkshopCheckout
  } = useWorkshop();
  const [tab, setTab] = useState(() => partAtLoad('talleres')?.tab || 'workshops');
  // «Cómo funcionan» (WorkshopsIntro): folded until (i) opens it.
  const [introOpen, setIntroOpen] = useState(false);
  // Every filter (WorkshopFilters): search, calendar days / month,
  // instructor, audience, places, access, order, and `when` — the finished
  // ones, shown by default ('all'), hidden with its switch ('upcoming').
  const [filters, setFilters] = useState(() => ({ ...EMPTY_WORKSHOP_FILTERS, ...partAtLoad('talleres')?.filters }));
  useKeptPart('talleres', { tab, filters });
  // Admins and super admins create workshops (the workshop editor, also from
  // Admin → Talleres); «Mis talleres» for whoever manages one — its
  // talleristas on the team, like an article's authors.
  const { currentUser, isAdmin, isSuperAdmin, canCreateContent } = useAuth();
  const canCreateWorkshop = isAdmin || isSuperAdmin;
  // The full workshop someone is asking a place in (WorkshopSpotDialog).
  const [spotFor, setSpotFor] = useState(null);
  const managesAny = canCreateWorkshop
    || workshops.some((w) => canManageWorkshop(w, currentUser, { isSuperAdmin, canCreateContent }));

  // Grid vs horizontal carousel (desktop; mobile is always a vertical list),
  // remembered like the articles' view.
  const [viewMode, setViewMode] = useState(() => {
    try { return localStorage.getItem('larabia_workshops_view') || 'grid'; } catch { return 'grid'; }
  });
  const changeViewMode = useCallback((mode) => {
    setViewMode(mode);
    try { localStorage.setItem('larabia_workshops_view', mode); } catch { /* ignore */ }
  }, []);
  const carouselRef = useRef(null);
  const scrollCarousel = useCallback((dir) => {
    const track = carouselRef.current;
    if (!track) return;
    const card = track.querySelector('.workshop-card');
    const amount = card ? card.offsetWidth + 24 : track.clientWidth * 0.8;
    track.scrollBy({ left: dir * amount, behavior: 'smooth' });
  }, []);
  useDragScroll(carouselRef, viewMode === 'carousel');

  // A shared link opened signed out (App.jsx): once the list is in, its card
  // — in its tab; finished ones are shown by default — scrolled into view and
  // ringed, with a note to sign in (here, not in App: on a phone the
  // loading screen still covered the page and hid it).
  const [sharedId, setSharedId] = useState(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    fetchWorkshops().then((res) => {
      if (focusWorkshopId == null) return;
      setFocusWorkshopId(null);
      const w = (res?.data || []).find((x) => x.id_workshop === focusWorkshopId);
      if (!w) return;
      setTab(tabOf(w));
      setSharedId(w.id_workshop);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchWorkshops]);
  useEffect(() => {
    if (sharedId == null) return;
    const timer = setTimeout(() => {
      document.querySelector(`.workshop-card[data-workshop-id="${sharedId}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      const shared = workshops.find((x) => x.id_workshop === sharedId);
      showInfo(isContest(shared)
        ? t('contests.sharedSignIn', 'Te han compartido esta convocatoria. Inicia sesión para abrirla y participar.')
        : t('workshops.sharedSignIn', 'Te han compartido este taller. Inicia sesión para abrirlo y reservar plaza.'));
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedId]);

  // Anyone sees the list; opening a workshop needs a signed-in account
  // (booking it, a subscription — see WorkshopDetail).
  const { guard, status: accessStatus, bookingStatus } = useWorkshopAccess();
  const locked = accessStatus !== 'allowed';
  const openWorkshop = (w) => {
    if (!guard()) return;
    setSelectedWorkshop(w);
    navigateToWorkshopDetail();
  };

  // The spotlight: «Reservar plaza» books right there (signed out: sign in
  // first; a workshop for socios/as: the membership window), as on the
  // workshop page; the cards then refresh in place.
  const [bookingId, setBookingId] = useState(null);
  // Not a socio/a (a workshop for socios/as with a price): pay the place on
  // Stripe — the place is held while they pay.
  const payPlace = async (w) => {
    setBookingId(w.id_workshop);
    const res = await startWorkshopCheckout(w.id_workshop);
    if (!res.redirecting) setBookingId(null);
    if (res.code === 'login_required') guard('login');
    else if (res.code) fetchWorkshops({ quiet: true });
  };
  const bookFromSpotlight = async (w) => {
    if (accessStatus !== 'allowed') { guard('login'); return; }
    if (w.can_pay && workshopPrice(w) > 0) { payPlace(w); return; }
    if (!(w.free_workshop === true || w.free_workshop === 1) && bookingStatus === 'subscribe') { guard('subscribe'); return; }
    setBookingId(w.id_workshop);
    const res = await reserveWorkshop(w.id_workshop);
    setBookingId(null);
    if (res.success || res.code === 'limit_reached') fetchWorkshops({ quiet: true });
    else if (res.code) guard(res.code === 'login_required' ? 'login' : 'subscribe');
  };
  // «Enviar mi propuesta»: the convocatoria's page, at its «Participar» box.
  const participate = (w) => {
    if (!guard()) return;
    setDetailFocus('participate');
    setSelectedWorkshop(w);
    navigateToWorkshopDetail();
  };
  const spotItems = useMemo(() => spotlightItems(workshops), [workshops]);

  // Filters first; the tabs then split workshops and contests (their counts
  // follow the filters).
  const filtered = applyWorkshopFilters(workshops, filters);
  const filtersActive = countActiveWorkshopFilters(filters) > 0;
  const counts = Object.fromEntries(TABS.map((key) => [key, filtered.filter(w => tabOf(w) === key).length]));
  const contestsTab = tab === 'contests';
  const visible = filtered.filter(w => tabOf(w) === tab);
  // The finished ones of this tab (with the other filters): the button says
  // how many there are.
  const pastCount = applyWorkshopFilters(workshops, { ...filters, when: 'all' })
    .filter(w => tabOf(w) === tab && isPastWorkshop(w)).length;
  // The calendar shows this tab's workshops that match the other filters.
  const tabWorkshops = useMemo(() => workshops.filter(w => tabOf(w) === tab), [workshops, tab]);
  const calendarItems = useMemo(
    () => applyWorkshopFilters(tabWorkshops, { ...filters, days: [], month: '' }),
    [tabWorkshops, filters]
  );
  const calendar = (
    <WorkshopCalendar key={tab} items={calendarItems} filters={filters} onChange={setFilters} contests={contestsTab} />
  );
  // Grid or carousel (desktop; phones always get the vertical list): with the filters.
  const viewToggle = (
    <div className="articles-view-toggle workshops-view-toggle" data-mode={viewMode} role="group" aria-label={t('article.list.viewMode')}>
      <button
        type="button"
        className={`view-toggle-btn ${viewMode === 'grid' ? 'view-toggle-btn--active' : ''}`}
        onClick={() => changeViewMode('grid')}
        title={t('article.list.viewGrid')}
        aria-pressed={viewMode === 'grid'}
      >
        <LayoutGrid size={18} />
      </button>
      <button
        type="button"
        className={`view-toggle-btn ${viewMode === 'carousel' ? 'view-toggle-btn--active' : ''}`}
        onClick={() => changeViewMode('carousel')}
        title={t('article.list.viewCarousel')}
        aria-pressed={viewMode === 'carousel'}
      >
        <GalleryHorizontal size={18} />
      </button>
    </div>
  );

  const renderCard = (w) => {
    const cover = resolveImg(w.cover_image_workshop);
    const dateStr = formatDate(w.date_workshop);
    const status = statusOf(w);
    const past = status === 'past';
    const contest = isContest(w);
    // Who asked for an extra place: only its creator and the super admins get
    // the list (the server sends it to nobody else); the rest, how many.
    const requesters = !past ? (w.spot_requests || []) : [];
    return (
      <article
        key={w.id_workshop}
        data-workshop-id={w.id_workshop}
        data-status={status}
        className={`workshop-card workshop-card--${status} ${sharedId === w.id_workshop ? 'is-shared' : ''}`}
        onClick={() => openWorkshop(w)}
      >
        {/* --cover: the blurred copy that fills the frame around the poster. */}
        <div className="workshop-card-image" style={cover ? { '--cover': `url("${cover}")` } : undefined}>
          {cover
            ? <img src={cover} alt={workshopTitle(w)} onError={(e) => { e.target.style.display = 'none'; }} />
            : <div className="workshop-card-image--placeholder"><Users size={32} /></div>}
          <span className={`workshop-badge workshop-badge--${status}`}>
            {past ? t('workshops.status.past', 'Finalizado')
              : contest ? {
                soon: t('contests.status.soon', 'Próximamente'),
                open: t('contests.status.open', 'Inscripciones abiertas'),
                closed: t('contests.status.closed', 'Inscripciones cerradas'),
                resolved: t('contests.status.resolved', 'Resuelto')
              }[status]
              : status === 'full' ? t('workshops.full')
              : t('workshops.status.open', 'Plazas libres')}
          </span>
          {locked && (
            <span className="workshop-badge workshop-badge--locked">
              <Lock size={12} /> {t('workshops.lockedBadgeLogin', 'Inicia sesión para entrar')}
            </span>
          )}
        </div>
        <div className="workshop-card-body">
          {/* Workshop or contest; who books a workshop; a contest's review
              (only its managers see it before it's published). No price on
              the cards (the association's decision, 2026-12-23): it's on the
              workshop's page and in the spotlight. */}
          <div className="workshop-card-tags">
            <WorkshopKindTag workshop={w} />
            {!contest && <WorkshopAccessTag workshop={w} />}
            <WorkshopReviewTag workshop={w} />
          </div>
          <h3 className="workshop-card-title">{workshopTitle(w)}</h3>
          {contest ? (
            <>
              <ContestDates workshop={w} />
              <p className="workshop-meta">
                <Users size={15} />{' '}
                {t('contests.signedUp', { count: w.reservation_count || 0 })}
              </p>
              <ContestAwards workshop={w} />
            </>
          ) : (
            <>
              {/* Created without a date: it's still to be set. */}
              <p className="workshop-meta"><Calendar size={15} /> {dateStr || t('workshops.dateTbd', 'Fecha por definir')}</p>
              <p className="workshop-meta"><MapPin size={15} /> {w.location_workshop || t('workshops.map.defaultPlace', 'Matiko, Uribarri')}</p>
              {/* Where: small map preview (the workshop's place or the default). */}
              <WorkshopMap lat={w.lat_workshop} lng={w.lng_workshop} compact />
              <p className="workshop-meta">
                <Users size={15} />{' '}
                {w.capacity_workshop != null
                  ? t('workshops.spots', { left: w.spots_left, total: w.capacity_workshop })
                  : t('workshops.participants', { count: w.reservation_count })}
              </p>
            </>
          )}
          {/* Requests for an extra place waiting for an answer: who (its
              creator, super admins — answered on its page or in the bell),
              or how many. */}
          {requesters.length > 0 ? (
            <div className="workshop-card-requesters">
              <p className="workshop-meta workshop-meta--requests">
                <Hourglass size={15} /> {t('workshops.extra.count', { count: requesters.length })}
              </p>
              <ul>
                {requesters.map(r => <li key={r.id_user}><Person person={r} /></li>)}
              </ul>
              <p className="workshop-card-requesters__hint">{t('workshops.extra.cardAnswerHint', 'Respóndelas desde la página del taller o la campana.')}</p>
            </div>
          ) : !past && w.spot_request_count > 0 && (
            <p className="workshop-meta workshop-meta--requests">
              <Hourglass size={15} /> {t('workshops.extra.count', { count: w.spot_request_count })}
            </p>
          )}
          {/* Who teaches it: photo + name, opens the author's card. */}
          {w.authors?.length > 0 && (
            <div className="workshop-card-authors">
              {w.authors.map(a => (
                <AuthorChip key={a.id_user || a.name_user} author={a.id_user ? a : null} name={a.name_user} tone="dark" />
              ))}
            </div>
          )}
        </div>
        {/* «Recomienda el taller» (everyone, always in sight) and the ⋯
            options of its managers: edit / delete. */}
        <div className="article-engagement-bar workshop-card-bar">
          <WorkshopOptions workshop={w} />
          {/* Full and not finished: ask for an extra place (socios/as;
              anyone signed in if it's free). */}
          {past ? null : w.my_spot_request?.status === 'accepted' && w.my_spot_request.awaiting_payment && !w.reserved_by_me ? (
            // An extra place opened for them: theirs once paid.
            <button
              type="button"
              className="workshop-card-request workshop-card-request--pay"
              onClick={(e) => { e.stopPropagation(); payPlace(w); }}
            >
              <CreditCard size={16} /> {t('workshops.pay.payOpened', { price: formatPrice(workshopPrice(w)), defaultValue: 'Pagar {{price}} y reservar' })}
            </button>
          ) : w.my_spot_request?.status === 'pending' ? (
            <span className="workshop-card-request workshop-card-request--sent">
              <Hourglass size={15} /> {t('workshops.extra.cardPending', 'Plaza solicitada')}
            </span>
          ) : w.can_request_spot ? (
            <button
              type="button"
              className="workshop-card-request"
              onClick={(e) => { e.stopPropagation(); setSpotFor(w); }}
            >
              <HandHelping size={16} /> {t('workshops.extra.cardAsk', 'Solicitar plaza')}
            </button>
          ) : null}
        </div>
      </article>
    );
  };

  return (
    <div className="workshops-page">
      <div className="workshops-container">
        <header className="workshops-header">
          <div className="workshops-header-content">
            {/* The title and, right of it, (i): how they work (WorkshopsIntro). */}
            <div className="workshops-title-row">
              <h1>{t('workshops.title')}</h1>
              <button
                type="button"
                className="ws-intro-toggle"
                onClick={() => setIntroOpen((o) => !o)}
                aria-expanded={introOpen}
                aria-controls="ws-intro"
                aria-label={t('workshops.intro.toggle', 'Cómo funcionan los talleres y las convocatorias')}
                title={t('workshops.intro.label', 'Cómo funcionan')}
              >
                <Info size={20} aria-hidden="true" />
                <span className="ws-intro-toggle__text" aria-hidden="true">{t('workshops.intro.more', 'Más info')}</span>
              </button>
            </div>
            <p className="workshops-subtitle">{t('workshops.subtitle')}</p>
          </div>
          {/* Right of the title and its description, on phones too (shorter
              there: «Crear»). «Mis talleres y convocatorias» is in «Filtros». */}
          {canCreateWorkshop && (
            <button
              type="button"
              className="workshops-create-btn workshops-header-create"
              onClick={() => navigateToWorkshopEditor(null, 'talleres', contestsTab ? 'contest' : 'workshop')}
              aria-label={contestsTab ? t('contests.create', 'Crear convocatoria') : t('workshops.create', 'Crear taller')}
            >
              <Plus size={18} aria-hidden="true" />
              {/* The header bar's rolling text on hover (RollText). */}
              <span className="workshops-header-create__long"><RollText text={contestsTab ? t('contests.create', 'Crear convocatoria') : t('workshops.create', 'Crear taller')} /></span>
              <span className="workshops-header-create__short" aria-hidden="true"><RollText text={t('common.buttons.create', 'Crear')} /></span>
            </button>
          )}
        </header>

        {/* How they work and how to get in: folded, (i) opens it. */}
        <WorkshopsIntro open={introOpen} />

        <>
            {spotFor && <WorkshopSpotDialog workshop={spotFor} onClose={() => setSpotFor(null)} />}

            {/* The next workshop and the next convocatoria, taking turns. */}
            {spotItems.length > 0 && (
              <div className="workshops-showcase">
                <WorkshopSpotlight
                  items={spotItems}
                  onBook={bookFromSpotlight}
                  onPay={payPlace}
                  onAskSpot={setSpotFor}
                  onOpen={openWorkshop}
                  onParticipate={participate}
                  busyId={bookingId}
                  hold={!!spotFor}
                />
              </div>
            )}

            {/* The folder: its tabs, and everything else inside it. */}
            <section className={`ws-folder ws-folder--${tab}`}>
              <div className="ws-folder__tabs" role="tablist" aria-label={t('workshops.tabsLabel', 'Talleres o convocatorias')}>
                {TABS.map(key => (
                  <button
                    key={key}
                    id={`ws-folder-tab-${key}`}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    aria-controls="ws-folder-panel"
                    className={`ws-folder__tab ${tab === key ? 'is-active' : ''}`}
                    onClick={() => setTab(key)}
                  >
                    <span className="ws-folder__tab-label">
                      {key === 'contests' ? t('contests.tab', 'Convocatorias') : t('workshops.tabGeneral', 'Talleres')}
                    </span>
                    <span className="ws-folder__tab-count">{counts[key]}</span>
                  </button>
                ))}
              </div>
              <div className="ws-folder__panel" id="ws-folder-panel" role="tabpanel" aria-labelledby={`ws-folder-tab-${tab}`}>

            <div className="ws-folder__toolbar">
              <WorkshopFilters
                workshops={tabWorkshops}
                filters={filters}
                onChange={setFilters}
                contests={contestsTab}
                calendar={calendar}
                viewToggle={viewToggle}
                pastCount={pastCount}
                onMine={managesAny ? () => navigateToMyWorkshops('talleres') : null}
              />
            </div>

            {/* The cards, re-keyed per tab: they come in with a short slide
                (the filters above stay as they are — the calendar too). */}
            <div className="ws-folder__content" key={tab}>
            {loading && <div className="workshops-loading"><div className="workshops-spinner" /></div>}

            {!loading && visible.length === 0 && (
              <div className="workshops-empty">
                <p>
                  {filtersActive
                    ? (contestsTab
                      ? t('contests.noResults', 'Ninguna convocatoria coincide con los filtros.')
                      : t('workshops.filters.noResults', 'Ningún taller coincide con los filtros.'))
                    : contestsTab
                    ? (filters.when === 'upcoming'
                      ? t('contests.emptyUpcoming', 'No hay convocatorias abiertas ni próximas.')
                      : t('contests.empty', 'Todavía no hay convocatorias.'))
                    : filters.when === 'upcoming'
                    ? t('workshops.emptyUpcoming', 'No hay talleres próximos.')
                    : t('workshops.empty')}
                </p>
                {filtersActive && (
                  <button
                    type="button"
                    className="workshop-clear-btn"
                    onClick={() => setFilters(prev => ({ ...EMPTY_WORKSHOP_FILTERS, sort: prev.sort, when: prev.when }))}
                  >
                    {t('filters.clear', 'Limpiar filtros')}
                  </button>
                )}
              </div>
            )}

            {!loading && visible.length > 0 && (
          viewMode === 'carousel' ? (
            <div className="articles-carousel-wrap workshops-carousel-wrap">
              <button type="button" className="carousel-arrow carousel-arrow--prev" onClick={() => scrollCarousel(-1)} aria-label={t('common.buttons.previous', 'Anterior')}>
                <ChevronLeft size={44} />
              </button>
              <div className="articles-carousel workshops-carousel" ref={carouselRef}>
                {visible.map(renderCard)}
              </div>
              <button type="button" className="carousel-arrow carousel-arrow--next" onClick={() => scrollCarousel(1)} aria-label={t('common.buttons.next', 'Siguiente')}>
                <ChevronRight size={44} />
              </button>
            </div>
          ) : (
          <div className="workshops-grid">
            {visible.map(renderCard)}
          </div>
          )
            )}
              </div>
              </div>
            </section>
          </>
      </div>
    </div>
  );
}

export default WorkshopsList;
