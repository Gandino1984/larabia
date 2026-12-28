// magazine-front/src/components/workshops/WorkshopDetail.jsx
//
// A workshop's page — or a convocatoria's (kind 'contest', utils/contests.js):
// its days, the section its works are published in, its prizes and winners
// (when it's also a contest), «Participar» while sign-ups are open, the
// participant's work and its review, and the published works to vote
// (CallVoting.jsx).
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localDate } from '../../utils/locale';
import { ArrowLeft, Calendar, MapPin, Users, Send, Pencil, Undo2, Paperclip, BookOpen, Hourglass, CheckCircle2, XCircle, CreditCard, Flame } from 'lucide-react';
import axiosInstance from '../../utils/axiosConfig';
import { useUI } from '../../app_context/UIContext';
import { useAuth } from '../../app_context/AuthContext';
import { useWorkshop } from '../../app_context/WorkshopContext';
import AuthorChip from '../common/AuthorChip';
import WorkshopMap from '../maps/WorkshopMap';
import { useWorkshopAccess, canManageWorkshop } from '../../app_context/useWorkshopAccess';
import WorkshopOptions from './WorkshopOptions';
import WorkshopParticipantsPanel from './WorkshopParticipantsPanel';
import WorkshopAccessTag, { WorkshopPriceTag } from './WorkshopAccessTag';
import { workshopPrice, formatPrice } from '../../utils/price';
import WorkshopExtraSpot from './WorkshopExtraSpot';
import LegalConsent from '../legal/LegalConsent';
import { useSubscription } from '../../app_context/SubscriptionContext';
import WorkshopKindTag, { WorkshopReviewTag, WorkshopFinishedTag } from './WorkshopKindTag';
import { ContestDates, ContestAwards } from './ContestInfo';
import ContestEntryModal from './ContestEntryModal';
import ContestEntriesPanel from './ContestEntriesPanel';
import { CallWorks } from './CallVoting';
import { useMagazine } from '../../app_context/MagazineContext';
import { useSectionCatalog } from '../../app_context/useSectionCatalog';
import { sectionLabel } from '../../utils/sections';
import { isPastWorkshop } from '../../utils/workshopFilters';
import { isContest, contestPhase, formatDay, reviewStateOf } from '../../utils/contests';
import '../magazine/ArticleCard.css';
import '../magazine/ProjectDetail.css';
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

/** The participant's work: where its review stands (and its article, once accepted). */
function EntryReview({ entry, section, onOpen }) {
  const { t } = useTranslation();
  const status = entry.status_entry || 'sent';
  const published = entry.article?.status_article === 'published';
  return (
    <div className={`contest-entry-review contest-entry-review--${published ? 'published' : status}`} role="status">
      {status === 'declined' ? <XCircle size={16} aria-hidden="true" />
        : status === 'accepted' ? <CheckCircle2 size={16} aria-hidden="true" />
          : <Hourglass size={16} aria-hidden="true" />}
      <span>
        {status === 'declined'
          ? (entry.decline_reason_entry
            ? t('calls.entry.declinedReason', { reason: entry.decline_reason_entry, defaultValue: 'Tu obra no ha sido seleccionada: {{reason}}' })
            : t('calls.entry.declined', 'Tu obra no ha sido seleccionada.'))
          : status === 'accepted'
            ? (published
              ? t('calls.entry.published', { section, defaultValue: '¡Tu obra está publicada en {{section}}!' })
              : t('calls.entry.accepted', { section, defaultValue: '¡Tu obra ha sido aceptada! La estamos preparando para publicarla en {{section}}.' }))
            : t('calls.entry.review', { section, defaultValue: 'En revisión: un super admin la leerá antes de publicarla en {{section}}.' })}
        {published && (
          <> <button type="button" className="contest-entry-review__link" onClick={() => onOpen(entry.article.id_article)}>{t('calls.entry.openWork', 'Ver tu obra')}</button></>
        )}
      </span>
    </div>
  );
}

function WorkshopDetail() {
  const { t, i18n } = useTranslation();
  const { navigateToTalleres, navigateToArticle, workshopFromAdmin, navigateBackFromWorkshop, showSuccess, showError } = useUI();
  const { fetchArticleById } = useMagazine();
  const sectionCatalog = useSectionCatalog();
  // A contest: the entry form (sending the work = taking part).
  const [entryForm, setEntryForm] = useState(false);
  const { currentUser, isSuperAdmin, canCreateContent } = useAuth();
  const {
    selectedWorkshop, fetchWorkshopById, reserveWorkshop, cancelWorkshopReservation, loading,
    respondToWorkshopInvitation, detailFocus, setDetailFocus, startWorkshopCheckout
  } = useWorkshop();
  // Opened from the spotlight's «Enviar mi propuesta»: the «Participar» box,
  // scrolled into view and ringed for a moment.
  const [boxFocus, setBoxFocus] = useState(false);
  // Going to Stripe to pay a place (not a socio/a).
  const [paying, setPaying] = useState(false);

  const id = selectedWorkshop?.id_workshop;

  // Opening a workshop needs a signed-in account; booking, a subscription
  // (the magazine team books without one).
  const { guard } = useWorkshopAccess();
  // Their membership (the level's portal, to move up when the month is used up).
  const subscription = useSubscription();

  useEffect(() => {
    window.scrollTo(0, 0);
    if (!id) return;
    const focus = detailFocus;
    setDetailFocus(null);
    fetchWorkshopById(id).then((res) => {
      // Not allowed to open it (signed out): back to the list, to sign in.
      if (res?.code) {
        navigateToTalleres();
        guard(res.code === 'subscription_required' ? 'subscribe' : 'login');
        return;
      }
      if (focus === 'participate') setBoxFocus(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    if (!boxFocus) return undefined;
    const box = document.querySelector('.workshop-reserve-box');
    box?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const timer = setTimeout(() => setBoxFocus(false), 2600);
    return () => clearTimeout(timer);
  }, [boxFocus]);

  const w = selectedWorkshop;
  const isReserved = useMemo(
    () => !!(w?.reserved_by_me || w?.participants?.some(p => p.id_user === currentUser?.id_user)),
    [w, currentUser]
  );
  // The participants — like an article's author: super admins (any
  // workshop), or an admin who created or teaches it (edit / delete: the ⋯
  // options, same rule).
  const canManage = canManageWorkshop(w, currentUser, { isSuperAdmin, canCreateContent });

  // null (can book) | 'login_required' | 'subscription_required' | 'blocked'
  const bookingCode = !currentUser ? 'login_required' : (w?.booking_code || null);

  // Back to the workshops list (the header's arrow does the same, but this one
  // is in plain sight).
  const backButton = (
    <button type="button" className="workshop-back-btn" onClick={navigateBackFromWorkshop}>
      <ArrowLeft size={18} />
      <span>{workshopFromAdmin ? t('admin.page.back', 'Volver a Administración') : t('workshops.backToList', 'Volver a talleres y convocatorias')}</span>
    </button>
  );

  if (!w) {
    return (
      <div className="workshops-page">
        <div className="workshops-container">
          {backButton}
          <p className="workshops-empty">{t('workshops.notFound')}</p>
        </div>
      </div>
    );
  }

  const cover = resolveImg(w.cover_image_workshop);
  const dateStr = formatDate(w.date_workshop);
  const contest = isContest(w);
  const phase = contest ? contestPhase(w) : null;
  const review = reviewStateOf(w);

  const handleReserve = async () => {
    if (bookingCode === 'login_required') { guard('login'); return; }
    if (bookingCode === 'subscription_required') { guard('subscribe'); return; }
    const res = await reserveWorkshop(id);
    if (res.success || res.code === 'limit_reached') fetchWorkshopById(id);
    else if (res.code) guard(res.code === 'login_required' ? 'login' : 'subscribe');
  };

  // Someone invited the reader: their place is held until they answer.
  const invitation = !isReserved ? w.my_invitation : null;
  const handleInvitation = async (response) => {
    if (response === 'decline'
      && !confirm(t('workshops.invitation.confirmDecline', '¿Rechazar la invitación? La plaza quedará libre para otra persona.'))) return;
    const res = await respondToWorkshopInvitation(invitation, response);
    if (res.code) guard(res.code === 'login_required' ? 'login' : 'subscribe');
  };

  // A contest: withdraw their work (and sign-up) while sign-ups are open.
  // The participant's published work.
  const openWork = async (articleId) => {
    const r = await fetchArticleById(articleId);
    if (r?.success) navigateToArticle();
  };

  const withdrawEntry = async () => {
    if (!window.confirm(t('contests.entry.confirmWithdraw', '¿Retirar tu obra? Dejarás de participar en la convocatoria (podrás volver a enviarla mientras sigan abiertas las inscripciones).'))) return;
    try {
      const res = await axiosInstance.delete(`/magazine-workshop/contests/${id}/entry`, { headers: { 'x-user-id': currentUser?.id_user } });
      showSuccess(res.data?.success || t('contests.entry.withdrawn', 'Has retirado tu obra'));
      fetchWorkshopById(id);
    } catch (err) {
      showError(err.response?.data?.error || t('contests.entry.withdrawError', 'No se pudo retirar la obra'));
    }
  };

  // Not a socio/a: pay the place on Stripe (it's held while they pay).
  // «Probar el pago»: a super admin pays a place for real (they'd book it
  // free), to try the payments end to end.
  const handleTestPay = async () => {
    setPaying(true);
    const res = await startWorkshopCheckout(id, { test: true });
    if (!res.redirecting) setPaying(false);
  };
  const handlePay = async () => {
    setPaying(true);
    const res = await startWorkshopCheckout(id);
    if (!res.redirecting) setPaying(false);
    if (res.code === 'login_required') guard('login');
    else if (res.code) fetchWorkshopById(id);
  };
  const price = workshopPrice(w);
  // Invited, not a socio/a, a workshop for socios/as: they can pay their place.
  const invitedCanPay = !!invitation && bookingCode === 'subscription_required' && w.can_pay && price > 0;
  const joinFromInvitation = () => (subscription?.canJoin ? subscription.openModal('workshops') : guard('subscribe'));
  // An extra place opened for them, waiting for their payment.
  const openedForMe = w.my_spot_request?.status === 'accepted' && w.my_spot_request.awaiting_payment && !isReserved;

  // A socio/a's workshops of a month (back-end workshop_allowance.js): its
  // name, and what to show once they're used up.
  const monthName = (ym) => {
    const [y, m] = String(ym || '').split('-').map(Number);
    if (!y || !m) return '';
    return new Intl.DateTimeFormat(i18n.language || 'es', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 15)));
  };
  const limitNote = w?.allowance ? (
    <p className="workshop-booking-note workshop-allowance-note is-used-up">
      {t('workshops.allowance.reached', { limit: w.allowance.limit, month: monthName(w.allowance.month), defaultValue: 'Ya has reservado los {{limit}} talleres de tu cuota en {{month}}. Puedes pagar esta plaza o subir de cuota.' })}
    </p>
  ) : null;
  // Not a socio/a, a workshop for socios/as: paying this place, or joining
  // (with the membership they book places without paying them).
  const joinOption = subscription?.canJoin ? (
    <div className="workshop-join-option">
      <p className="workshop-join-option__or" aria-hidden="true"><span>{t('workshops.join.or', 'o')}</span></p>
      <p className="workshop-join-option__text">
        {t('workshops.join.text', 'Hazte socio/a de La Rabia y reserva plaza sin pagarla: con la cuota de 3 € al mes, 2 talleres al mes; con la de 5 €, 5; con la de 10 €, todos.')}
      </p>
      <button type="button" className="workshop-btn workshop-btn--join" onClick={() => subscription.openModal('workshops')}>
        <Flame size={16} aria-hidden="true" /> {t('subscription.button', 'Hazte socio/a')}
      </button>
    </div>
  ) : null;
  const upgradeButton = subscription?.mine?.status ? (
    <button type="button" className="workshop-btn workshop-btn--upgrade" onClick={subscription.openPortal} disabled={subscription.busy}>
      {t('workshops.allowance.upgrade', 'Subir de cuota')}
    </button>
  ) : null;

  const handleCancel = async () => {
    const res = await cancelWorkshopReservation(id);
    if (res.success) fetchWorkshopById(id);
  };

  // A paid place (conditions of the workshops, ?legal=talleres): it isn't
  // refunded if they can't come — they can free it for someone else — unless
  // the date changed after they paid (refund_offer): then cancelling gives
  // the money back.
  const handleCancelPaid = async () => {
    const offer = !!w.paid_by_me?.refund_offer;
    const paidPrice = formatPrice((w.paid_by_me?.amount_cents || 0) / 100);
    const question = offer
      ? t('workshops.pay.confirmRefund', { price: paidPrice, defaultValue: '¿Cancelar tu plaza? Te devolvemos {{price}}: llegará a tu tarjeta en 5–10 días.' })
      : t('workshops.pay.confirmRelease', { price: paidPrice, defaultValue: '¿Liberar tu plaza? Lo que pagaste ({{price}}) no se devuelve: la plaza quedará libre para otra persona y, si luego quieres volver, tendrás que reservar y pagar de nuevo.' });
    if (!window.confirm(question)) return;
    const res = await cancelWorkshopReservation(id, { release: !offer });
    if (res.success) fetchWorkshopById(id);
  };

  return (
    <div className="workshops-page">
      <div className="workshops-container workshop-detail">
        <div className="workshop-detail-toolbar">
          {backButton}
          {/* «Recomienda el taller» (everyone, always in sight) and the ⋯
              options of its managers: edit / delete. project-options: the
              project header's look. */}
          <WorkshopOptions
            workshop={w}
            align="end"
            className="project-options"
            shareClassName="workshop-share-btn workshop-share-btn--page"
            onDeleted={navigateToTalleres}
          />
        </div>
        {cover && (
          <div className={`workshop-detail-cover ${isPastWorkshop(w) ? 'is-past' : ''}`}>
            <img src={cover} alt={workshopTitle(w)} onError={(e) => { e.target.style.display = 'none'; }} />
          </div>
        )}

        <h1 className="workshop-detail-title">{workshopTitle(w)}</h1>

        {/* A contest its managers see before it's published: where its
            review stands (sent back: why). */}
        {canManage && review !== 'approved' && (
          <p className={`workshop-review-note workshop-review-note--${review}`} role="status">
            {review === 'rejected'
              ? t('contests.review.rejectedNote', { reason: w.rejection_reason_workshop || t('contests.review.noReason', 'sin motivo'), defaultValue: 'Lo han devuelto: {{reason}}. Edítalo y guárdalo para enviarlo de nuevo a revisión.' })
              : t('contests.review.pendingNote', 'En revisión: se publicará cuando lo aprueben todos los super admins.')}
          </p>
        )}

        <div className="workshop-detail-meta">
          <WorkshopKindTag workshop={w} />
          <WorkshopFinishedTag workshop={w} />
          {!contest && <WorkshopAccessTag workshop={w} />}
          {!contest && <WorkshopPriceTag workshop={w} />}
          <WorkshopReviewTag workshop={w} />
          {contest ? (
            <>
              <ContestDates workshop={w} as="span" />
              <span className="workshop-meta">
                <Users size={16} />{' '}
                {t('contests.signedUp', { count: w.reservation_count || 0 })}
              </span>
            </>
          ) : (
            <>
              <span className="workshop-meta"><Calendar size={16} /> {dateStr || t('workshops.dateTbd', 'Fecha por definir')}</span>
              <span className="workshop-meta"><MapPin size={16} /> {w.location_workshop || t('workshops.map.defaultPlace', 'Matiko, Uribarri')}</span>
              <span className="workshop-meta">
                <Users size={16} />{' '}
                {w.capacity_workshop != null
                  ? t('workshops.spots', { left: w.spots_left, total: w.capacity_workshop })
                  : t('workshops.participants', { count: w.reservation_count })}
              </span>
            </>
          )}
        </div>

        {w.authors?.length > 0 && (
          <div className="workshop-detail-authors">
            <span className="workshop-detail-label">{contest ? t('contests.organizers', 'Organizan') : t('workshops.instructors')}:</span>
            <div className="workshop-detail-authors-list">
              {w.authors.map(a => (
                <AuthorChip key={a.id_user} author={a} tone="light" />
              ))}
            </div>
          </div>
        )}

        {workshopDescription(w) && (
          <p className="workshop-detail-description">{workshopDescription(w)}</p>
        )}

        {/* A convocatoria: where the works it accepts are published. */}
        {contest && w.section_workshop && (
          <p className="workshop-call-section">
            <BookOpen size={16} aria-hidden="true" />
            <span>{t('calls.section', { section: sectionLabel(w.section_workshop, sectionCatalog), defaultValue: 'Las obras aceptadas se publican en {{section}} y se someten a votación.' })}</span>
          </p>
        )}

        {/* A contest's prizes; its winners from the jury's day on (its
            managers, who fill them in, see them before — said so). */}
        {contest && (
          <>
            <ContestAwards workshop={w} showWinners={phase === 'resolved' || canManage} />
            {canManage && phase !== 'resolved' && w.awards_workshop && Object.values(w.awards_workshop).some((a) => a?.winner) && (
              <p className="workshop-booking-note">{t('contests.winnersHidden', { day: formatDay(w.resolution_date_workshop), defaultValue: 'Las ganadoras y los ganadores solo los ves tú (y quien gestiona la convocatoria) hasta el día del fallo: {{day}}.' })}</p>
            )}
          </>
        )}

        {/* Where it takes place (set by its creator on the map). */}
        {!contest && <WorkshopMap lat={w.lat_workshop} lng={w.lng_workshop} label={w.location_workshop || workshopTitle(w)} />}

        {/* Reservation action (a contest: its sign-up) */}
        <div className={`workshop-reserve-box ${boxFocus ? 'is-focused' : ''}`}>
          {contest ? (
            review !== 'approved' ? (
              <p className="workshop-contest-note">{t('contests.signup.unpublished', 'Las inscripciones se abrirán cuando se publique la convocatoria.')}</p>
            ) : isPastWorkshop(w) ? (
              <p className="workshop-full-note">{t('contests.signup.finished', 'Esta convocatoria ya ha terminado.')}</p>
            ) : w.my_entry ? (
              // Their work is in: change or withdraw it while sign-ups are open.
              <div className="contest-my-entry">
                <p className="workshop-reserved-note">
                  {t('contests.entry.yours', { title: w.my_entry.title_entry, defaultValue: 'Has enviado «{{title}}»: ya participas en la convocatoria.' })}
                </p>
                {w.my_entry.has_file && (
                  <span className="contest-my-entry__file"><Paperclip size={14} aria-hidden="true" /> {w.my_entry.file_name_entry}</span>
                )}
                <EntryReview entry={w.my_entry} section={sectionLabel(w.section_workshop, sectionCatalog)} onOpen={openWork} />
                {phase === 'open' && w.my_entry.status_entry !== 'accepted' ? (
                  <div className="contest-my-entry__actions">
                    <button className="workshop-btn workshop-btn--reserve" onClick={() => setEntryForm(true)}>
                      <Pencil size={16} aria-hidden="true" /> {t('contests.entry.change', 'Cambiar mi obra')}
                    </button>
                    <button className="workshop-btn workshop-btn--cancel" onClick={withdrawEntry} disabled={loading}>
                      <Undo2 size={16} aria-hidden="true" /> {t('contests.entry.withdraw', 'Retirar mi obra')}
                    </button>
                  </div>
                ) : (
                  phase !== 'open' && (
                  <p className="workshop-booking-note">
                    {phase === 'closed'
                      ? (w.with_prizes_workshop
                        ? t('contests.entry.lockedClosed', { day: formatDay(w.resolution_date_workshop), defaultValue: 'Las inscripciones están cerradas: tu obra ya no se puede cambiar. El jurado dará a conocer a las ganadoras y los ganadores el {{day}}.' })
                        : t('calls.entry.lockedClosed', { day: formatDay(w.resolution_date_workshop), defaultValue: 'Las inscripciones están cerradas: tu obra ya no se puede cambiar. Los resultados de la votación se publicarán el {{day}}.' }))
                      : (w.with_prizes_workshop ? t('contests.signup.resolved', 'El jurado ya ha decidido.') : t('calls.signup.resolved', 'La votación ha terminado: mira los resultados.'))}
                  </p>
                  )
                )}
              </div>
            ) : bookingCode === 'blocked' ? (
              <p className="workshop-full-note">{t('contests.signup.blocked', 'No puedes inscribirte en esta convocatoria.')}</p>
            ) : phase === 'soon' ? (
              <p className="workshop-contest-note">{t('contests.signup.soon', { day: formatDay(w.registration_start_workshop), defaultValue: 'Las inscripciones se abren el {{day}}: desde ese día podrás enviar tu obra aquí.' })}</p>
            ) : phase === 'closed' ? (
              <p className="workshop-contest-note">
                {w.with_prizes_workshop
                  ? t('contests.signup.closed', { day: formatDay(w.resolution_date_workshop), defaultValue: 'Las inscripciones están cerradas. El jurado dará a conocer a las ganadoras y los ganadores el {{day}}.' })
                  : t('calls.signup.closed', { day: formatDay(w.resolution_date_workshop), defaultValue: 'Las inscripciones están cerradas. Los resultados de la votación se publicarán el {{day}}.' })}
              </p>
            ) : phase === 'resolved' ? (
              <p className="workshop-contest-note">{w.with_prizes_workshop ? t('contests.signup.resolved', 'El jurado ya ha decidido.') : t('calls.signup.resolved', 'La votación ha terminado: mira los resultados.')}</p>
            ) : (
              <>
                <button className="workshop-btn workshop-btn--reserve" onClick={() => setEntryForm(true)}>
                  <Send size={16} aria-hidden="true" /> {t('contests.entry.participate', 'Participar: enviar mi obra')}
                </button>
                <p className="workshop-booking-note">
                  {t('contests.signup.until', { day: formatDay(w.registration_end_workshop), defaultValue: 'Puedes enviar tu obra hasta el {{day}}. Para participar hace falta una cuenta en la revista.' })}
                </p>
              </>
            )
          ) : isPastWorkshop(w) ? (
            // Finished: no booking, no extra places (the server says so too).
            <p className="workshop-full-note">{t('workshops.finishedNote', 'Este taller ya ha terminado.')}</p>
          ) : review !== 'approved' && !isReserved ? (
            // In review or sent back (only its managers see it): no places
            // until it's published (the server refuses them too).
            <p className="workshop-full-note">{t('workshops.review.bookingClosed', 'Las reservas se abrirán cuando se publique el taller.')}</p>
          ) : invitation ? (
            <>
              <p className="workshop-invitation-note">
                {t('workshops.invitation.note', {
                  name: invitation.inviter?.name_user || '',
                  defaultValue: '{{name}} te ha invitado a este taller. Tu plaza está guardada hasta que respondas.'
                })}
              </p>
              {/* Not a socio/a, in a workshop for socios/as: the invitation is
                  the way in, not a free place — they pay it, or become a
                  socio/a and accept it (2026-12-25). */}
              {bookingCode === 'subscription_required' && (
                <p className="workshop-booking-note">
                  {invitedCanPay
                    ? t('workshops.invitation.payOrJoin', 'Las plazas de este taller son para socios/as: puedes pagar tu plaza, o hacerte socio/a y aceptar la invitación sin pagarla.')
                    : t('workshops.invitation.joinFirst', 'Las plazas de este taller son para socios/as: hazte socio/a de la revista y después acepta la invitación.')}
                </p>
              )}
              <div className="workshop-invitation-actions">
                {bookingCode === 'subscription_required' ? (
                  <>
                    {invitedCanPay && (
                      <button className="workshop-btn workshop-btn--reserve" onClick={handlePay} disabled={paying}>
                        <CreditCard size={16} aria-hidden="true" /> {t('workshops.invitation.pay', { price: formatPrice(price), defaultValue: 'Pagar mi plaza · {{price}}' })}
                      </button>
                    )}
                    <button className={`workshop-btn ${invitedCanPay ? 'workshop-btn--join' : 'workshop-btn--reserve'}`} onClick={joinFromInvitation} disabled={loading}>
                      {invitedCanPay
                        ? <><Flame size={16} aria-hidden="true" /> {t('subscription.button', 'Hazte socio/a')}</>
                        : t('workshops.invitation.joinToAccept', 'Hazte socio/a para aceptar')}
                    </button>
                  </>
                ) : (
                  <button className="workshop-btn workshop-btn--reserve" onClick={() => handleInvitation('accept')} disabled={loading}>
                    {t('workshops.invitation.accept', 'Aceptar y reservar plaza')}
                  </button>
                )}
                <button className="workshop-btn workshop-btn--decline" onClick={() => handleInvitation('decline')} disabled={loading}>
                  {t('workshops.invitation.decline', 'Rechazar')}
                </button>
              </div>
              {invitedCanPay && (
                <>
                  <p className="workshop-booking-note">{t('workshops.pay.refundRule', 'Si no puedes venir, lo que pagas no se devuelve; si La Rabia cancela el taller o cambia su fecha, sí.')}</p>
                  <LegalConsent i18nKey="workshops.pay.consent" defaultValue="Al pagar aceptas las {{talleres}}." docs={{ talleres: 'talleres' }} className="legal-consent workshop-booking-note" />
                </>
              )}
            </>
          ) : isReserved && w.paid_by_me ? (
            // Paid (not a socio/a): free it without a refund, or — the date
            // changed after they paid — cancel it with one.
            <>
              <p className="workshop-reserved-note">
                {t('workshops.pay.paidNote', { price: formatPrice((w.paid_by_me.amount_cents || 0) / 100), defaultValue: 'Has pagado {{price}}: tu plaza está reservada.' })}
              </p>
              <p className="workshop-booking-note">
                {w.paid_by_me.refund_offer
                  ? t('workshops.pay.refundOfferNote', 'El taller ha cambiado de fecha: si ya no te viene bien, puedes cancelar tu plaza y te devolvemos lo que pagaste.')
                  : t('workshops.pay.noRefundNote', 'Si no puedes venir, lo que pagaste no se devuelve, pero puedes liberar tu plaza para que la aproveche otra persona.')}
              </p>
              <button className="workshop-btn workshop-btn--cancel" onClick={handleCancelPaid} disabled={loading}>
                {w.paid_by_me.refund_offer
                  ? t('workshops.pay.cancelRefund', { price: formatPrice((w.paid_by_me.amount_cents || 0) / 100), defaultValue: 'Cancelar y recuperar {{price}}' })
                  : t('workshops.pay.release', 'Liberar mi plaza')}
              </button>
              <LegalConsent i18nKey="workshops.pay.conditions" defaultValue="Más información en las {{talleres}}." docs={{ talleres: 'talleres' }} className="legal-consent workshop-booking-note" />
            </>
          ) : isReserved ? (
            <>
              <p className="workshop-reserved-note">{t('workshops.reservedNote')}</p>
              <button className="workshop-btn workshop-btn--cancel" onClick={handleCancel} disabled={loading}>
                {t('workshops.cancelReservation')}
              </button>
            </>
          ) : bookingCode === 'blocked' ? (
            <p className="workshop-full-note">{t('workshops.bookingNote.blocked', 'No puedes reservar plaza en este taller.')}</p>
          ) : openedForMe ? (
            // The super admins opened an extra place for them: theirs once paid.
            <div className="workshop-extra">
              <p className="workshop-extra__status workshop-extra__status--ok">
                <CheckCircle2 size={16} aria-hidden="true" />
                {t('workshops.pay.openedForYou', { price: formatPrice(price), defaultValue: 'Se ha abierto una plaza para ti. Págala ({{price}}) para confirmarla: está guardada a tu nombre.' })}
              </p>
              <div>
                <button className="workshop-btn workshop-btn--reserve" onClick={handlePay} disabled={paying}>
                  <CreditCard size={16} aria-hidden="true" /> {t('workshops.pay.payOpened', { price: formatPrice(price), defaultValue: 'Pagar {{price}} y reservar' })}
                </button>
              </div>
              <p className="workshop-booking-note">{t('workshops.pay.refundRule', 'Si no puedes venir, lo que pagas no se devuelve; si La Rabia cancela el taller o cambia su fecha, sí.')}</p>
              <LegalConsent i18nKey="workshops.pay.consent" defaultValue="Al pagar aceptas las {{talleres}}." docs={{ talleres: 'talleres' }} className="legal-consent workshop-booking-note" />
            </div>
          ) : w.is_full ? (
            <WorkshopExtraSpot workshop={w} />
          ) : w.can_pay && price > 0 ? (
            // Not a socio/a — or past their workshops of that month: they pay
            // the place online (or move up a level).
            <>
              {bookingCode === 'limit_reached' && limitNote}
              <button className="workshop-btn workshop-btn--reserve" onClick={handlePay} disabled={paying}>
                <CreditCard size={16} aria-hidden="true" /> {t('workshops.pay.reserve', { price: formatPrice(price), defaultValue: 'Reservar plaza · {{price}}' })}
              </button>
              <p className="workshop-booking-note">
                {bookingCode === 'limit_reached' || (bookingCode === 'subscription_required' && joinOption)
                  ? t('workshops.pay.noteMember', 'Pagas con tarjeta en la página segura de Stripe.')
                  : t('workshops.pay.note', 'Pagas con tarjeta en la página segura de Stripe. Los socios/as de La Rabia reservan sin pagar.')}
              </p>
              <p className="workshop-booking-note">{t('workshops.pay.refundRule', 'Si no puedes venir, lo que pagas no se devuelve; si La Rabia cancela el taller o cambia su fecha, sí.')}</p>
              <LegalConsent i18nKey="workshops.pay.consent" defaultValue="Al pagar aceptas las {{talleres}}." docs={{ talleres: 'talleres' }} className="legal-consent workshop-booking-note" />
              {bookingCode === 'limit_reached' && upgradeButton}
              {bookingCode === 'subscription_required' && joinOption}
            </>
          ) : bookingCode === 'limit_reached' ? (
            // Past their workshops of that month and this one can't be paid
            // (no price, or payments not open yet): a higher level.
            <>
              {limitNote}
              {upgradeButton}
            </>
          ) : (
            <>
              <button className="workshop-btn workshop-btn--reserve" onClick={handleReserve} disabled={loading}>
                {t('workshops.reserve')}
              </button>
              {bookingCode ? (
                <>
                  <p className="workshop-booking-note">
                    {bookingCode === 'login_required'
                      ? t('workshops.bookingNote.login', 'Para reservar plaza, inicia sesión con tu cuenta de socio/a.')
                      : t('workshops.bookingNote.subscribe', 'Las reservas son exclusivas para socios/as de La Rabia.')}
                  </p>
                  {bookingCode === 'subscription_required' && joinOption}
                </>
              ) : w.allowance && (
                // A socio/a with a monthly limit: what's left for that month.
                <p className="workshop-booking-note workshop-allowance-note">
                  {t('workshops.allowance.left', { left: w.allowance.left, limit: w.allowance.limit, month: monthName(w.allowance.month), defaultValue: 'Con tu cuota te quedan {{left}} de {{limit}} talleres en {{month}}.' })}
                </p>
              )}
              {/* Super admins book it free; this pays it for real, to try
                  the payments (refunded by deleting the workshop). */}
              {isSuperAdmin && price > 0 && subscription?.enabled && (
                <div className="workshop-test-pay">
                  <button type="button" className="workshop-test-pay__btn" onClick={handleTestPay} disabled={paying}>
                    <CreditCard size={15} aria-hidden="true" /> {t('workshops.pay.test', { price: formatPrice(price), defaultValue: 'Probar el pago · {{price}}' })}
                  </button>
                  <p className="workshop-test-pay__note">{t('workshops.pay.testNote', 'Solo super admins: paga esta plaza de verdad con tu tarjeta, para probar los pagos. Se te devuelve si borras el taller.')}</p>
                </div>
              )}
            </>
          )}
        </div>

        {/* A convocatoria: its published works, to vote (anyone). */}
        {contest && review === 'approved' && <CallWorks key={`works-${w.id_workshop}`} call={w} />}

        {/* The works that came in, and their review (its managers). */}
        {contest && canManage && <ContestEntriesPanel key={w.entry_count} contest={w} onChange={() => fetchWorkshopById(id)} />}

        {/* Participants: the workshop's managers only. */}
        {canManage && w.participants && <WorkshopParticipantsPanel workshop={w} />}

        {entryForm && (
          <ContestEntryModal
            contest={w}
            entry={w.my_entry || null}
            onClose={() => setEntryForm(false)}
            onSent={() => fetchWorkshopById(id)}
          />
        )}
      </div>
    </div>
  );
}

export default WorkshopDetail;
