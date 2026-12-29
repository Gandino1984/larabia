// front-end/src/components/admin/AuthorsField.jsx
//
// Who signs a publication or a project: the list (the first one signs it),
// and who else can be added. In the creator (ArticleEditorBlocks.jsx) and in
// the project's editor (ProjectEditor.jsx).
import { useTranslation } from 'react-i18next';
import { User, X } from 'lucide-react';
import { useAuth } from '../../app_context/AuthContext';
import { useUI } from '../../app_context/UIContext';
import { userPhotoUrl } from '../../utils/userPhoto';

// Authors a super admin signed up who haven't accepted yet: they can already
// be credited (provisionally — if they decline, the magazine signs instead).
const isPending = (person) => person?.author_invite_status === 'pending';

/** `value`: their ids, in order. `people`: who can sign it; `known`: others
 *  who already do and may not be on that list.
 *  An article's (back-end utils/articleAuthors.js):
 *    `signed`  who signs it already, as the server has it. Anyone else on the
 *             list gets an invitation when it's saved — nobody signs without
 *             saying yes — and goes from `value` to `invited`;
 *    `invited`  asked, no answer yet: [{ id_user, name_user, inviter_user_id }];
 *             `onCancelInvite(person)` takes it back;
 *    `first`  whoever signs it first and isn't a super admin: putting someone
 *             else first hands that over, so it's asked;
 *    `coAuthor`  signs it after others: only adds people (asked too: they
 *             can't take them off afterwards);
 *    `mustSign`  their own name isn't one more on the list: taking it off is
 *             `onLeave` (none: a publication not saved yet, nobody to leave it to). */
export default function AuthorsField({ value, onChange, people, known = [], id, signed, invited = [], onCancelInvite, first = false, coAuthor = false, mustSign = false, onLeave }) {
  const { t } = useTranslation();
  const { currentUser, isSuperAdmin } = useAuth();
  const { showInfo } = useUI();
  const personOf = (userId) => people.find((p) => p.id_user === userId) || known.find((p) => p.id_user === userId);
  const toAsk = (userId) => !!signed && !signed.includes(userId) && userId !== currentUser?.id_user && !isPending(personOf(userId));
  const signing = value.filter((x) => !toAsk(x));

  const add = (rawId) => {
    const userId = parseInt(rawId, 10);
    if (!userId || value.includes(userId)) return;
    const person = personOf(userId);
    // A super admin who is still the only author and adds someone who hasn't
    // joined yet is writing on their behalf: it goes out in that person's
    // name, not the super admin's (who can add themselves back).
    if (isSuperAdmin && isPending(person) && value.length === 1 && value[0] === currentUser?.id_user) {
      onChange([userId]);
      showInfo(t('editor.author.onBehalf', {
        name: person.name_user,
        defaultValue: 'Se publicará en nombre de {{name}}. Si también quieres figurar, vuelve a añadirte.'
      }));
      return;
    }
    if (coAuthor && !window.confirm(t('editor.author.confirmAdd', {
      name: person?.name_user,
      defaultValue: '¿Invitar a {{name}} a firmar? Podrá leer esta publicación y, si acepta, editarla. Después, solo quien firma en primer lugar o un super admin podrá quitar su nombre.'
    }))) return;
    onChange([...value, userId]);
  };
  const putFirst = (userId) => {
    if (first && !window.confirm(t('editor.author.confirmFirst', {
      name: personOf(userId)?.name_user,
      defaultValue: '¿Poner a {{name}} en primer lugar? Desde entonces será quien pueda quitar firmas o eliminar la publicación, en vez de ti.'
    }))) return;
    onChange([userId, ...value.filter((x) => x !== userId)]);
  };

  return (
    <>
      <div className="authors-list-compact">
        {value.map((userId, index) => {
          const person = personOf(userId);
          const own = mustSign && userId === currentUser?.id_user;
          const asked = toAsk(userId);
          return (
            <div key={userId} className="author-item-compact">
              {!asked && <span className="author-order">{signing.indexOf(userId) + 1}.</span>}
              {person?.image_user
                ? <img src={userPhotoUrl(person.image_user)} alt="" className="author-avatar-tiny" />
                : <User className="author-icon-placeholder" size={14} aria-hidden="true" />}
              <span className="author-name-compact">{person?.name_user || t('editor.author.unknown', { id: userId })}</span>
              {isPending(person) && (
                <span className="author-pending-compact">{t('editor.author.pendingInvite', 'pendiente de aceptar')}</span>
              )}
              {asked && <span className="author-asked-compact">{t('editor.author.toInvite', 'recibirá la invitación al guardar')}</span>}
              {index === 0 && <span className="first-author-badge-compact">{t('editor.author.firstBadge')}</span>}
              {index > 0 && !coAuthor && !asked && (
                <button
                  type="button"
                  className="btn-first-author-compact"
                  onClick={() => putFirst(userId)}
                  title={t('editor.author.makeFirstTitle', 'Que firme en primer lugar')}
                >
                  {t('editor.author.makeFirst', 'Poner primero')}
                </button>
              )}
              {own && onLeave && signing.length > 1 && (
                <button type="button" className="btn-first-author-compact btn-leave-compact" onClick={onLeave}>
                  {t('editor.leave.button', 'Dejar de firmar')}
                </button>
              )}
              {(asked || (signing.length > 1 && !own && !coAuthor)) && (
                <button
                  type="button"
                  className="btn-remove-author-compact"
                  onClick={() => onChange(value.filter((x) => x !== userId))}
                  title={t('editor.author.remove')}
                  aria-label={`${t('editor.author.remove')}: ${person?.name_user || userId}`}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
        {invited.filter((p) => !value.includes(p.id_user)).map((person) => (
          <div key={person.id_user} className="author-item-compact is-asked">
            {person.image_user
              ? <img src={userPhotoUrl(person.image_user)} alt="" className="author-avatar-tiny" />
              : <User className="author-icon-placeholder" size={14} aria-hidden="true" />}
            <span className="author-name-compact">{person.name_user}</span>
            <span className="author-asked-compact">{t('editor.author.invited', 'invitación enviada, aún sin firmar')}</span>
            {onCancelInvite && (!coAuthor || person.inviter_user_id === currentUser?.id_user) && (
              <button
                type="button"
                className="btn-remove-author-compact"
                onClick={() => onCancelInvite(person)}
                title={t('editor.author.cancelInvite', 'Retirar la invitación')}
                aria-label={`${t('editor.author.cancelInvite', 'Retirar la invitación')}: ${person.name_user}`}
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="add-author-row-compact">
        <select
          id={id}
          className="author-selector-compact"
          value=""
          onChange={(e) => add(e.target.value)}
          aria-label={t('editor.author.add')}
        >
          <option value="">{t('editor.author.add')}</option>
          {people.filter((p) => !value.includes(p.id_user) && !invited.some((i) => i.id_user === p.id_user)).map((p) => (
            <option key={p.id_user} value={p.id_user}>
              {isPending(p) ? `${p.name_user} · ${t('editor.author.pendingInvite', 'pendiente de aceptar')}` : p.name_user}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
