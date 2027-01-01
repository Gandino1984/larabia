// front-end/src/components/admin/JointPicker.jsx
//
// In the creator, once an editorial is a joint one (ArticleEditorBlocks.jsx):
// which — a new one, or one that another super admin has started and where
// whoever signs this text has none yet (one per super admin). Also for a text
// that was already written, while it's a draft. With no others to choose
// from, there's nothing to ask: it's a new one.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axiosInstance from '../../utils/axiosConfig';
import { editorialEntries, jointSigners, jointTitle } from '../../utils/editorials';

const OWN = 'own';
const TITLE_MAX = 70; // in the list; the whole one is said under it
const clip = (title) => (title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX).trimEnd()}…` : title);
const signsFirst = (article, userId) => (article.authors?.[0]?.id_user ?? article.author_id) === userId;

/**
 * @param joint      the one it's in now
 * @param own        the person's own one: new, or started by them
 * @param isOwn      `joint` is that one
 * @param articleId  this text (null: never saved)
 * @param signer     who signs it first
 * @param userId     who is writing
 */
function JointPicker({ joint, own, isOwn, articleId, signer, userId, onOwn, onPick }) {
  const { t, i18n } = useTranslation();
  const [entries, setEntries] = useState([]);

  useEffect(() => {
    let alive = true;
    axiosInstance.get('/magazine-article/', { params: { category: 'editorial' }, headers: { 'x-user-id': userId } })
      .then((res) => { if (alive) setEntries(editorialEntries(res.data?.data)); })
      .catch(() => { /* then, only a new one (or the one it's in) */ });
    return () => { alive = false; };
  }, [userId]);

  const others = entries.filter((e) => e.joint && e.joint.id !== own?.id
    && ![...e.texts, ...e.waiting].some((a) => a.id_article !== articleId && signsFirst(a, signer)));
  // The one it's in, before the list comes (or if it can't).
  if (!isOwn && !others.some((e) => e.joint.id === joint.id)) others.unshift({ joint, texts: [], waiting: [] });
  if (!others.length) return null;

  const nameOf = ({ joint: j, texts, waiting }) => {
    const signers = (list) => jointSigners(list.filter((a) => a.id_article !== articleId), i18n.language);
    const by = signers(texts)
      ? t('editorial.joint.by', { count: texts.length, names: signers(texts), defaultValue: 'Textos de {{names}}' })
      : signers(waiting) && t('editorial.joint.writing', { names: signers(waiting), defaultValue: 'Aún sin publicar: {{names}}' });
    return [clip(jointTitle(j, i18n.language)), by].filter(Boolean).join(' · ');
  };

  return (
    <div className="cine-fields">
      <div className="form-group">
        <label htmlFor="pub-joint-which">{t('editorial.joint.which', '¿En cuál va tu texto?')}</label>
        <select
          id="pub-joint-which"
          value={isOwn ? OWN : String(joint.id)}
          onChange={(e) => (e.target.value === OWN ? onOwn() : onPick(others.find((x) => String(x.joint.id) === e.target.value).joint))}
        >
          <option value={OWN}>{own?.id ? t('editorial.joint.pickOwn', 'La que has empezado tú') : t('editorial.joint.pickNew', 'Empezar una nueva')}</option>
          {others.map((e) => <option key={e.joint.id} value={e.joint.id}>{nameOf(e)}</option>)}
        </select>
      </div>
    </div>
  );
}

export default JointPicker;
