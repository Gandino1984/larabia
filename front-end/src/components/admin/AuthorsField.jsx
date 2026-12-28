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
 *  who already do and may not be on that list. */
export default function AuthorsField({ value, onChange, people, known = [], id }) {
  const { t } = useTranslation();
  const { currentUser, isSuperAdmin } = useAuth();
  const { showInfo } = useUI();
  const personOf = (userId) => people.find((p) => p.id_user === userId) || known.find((p) => p.id_user === userId);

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
    onChange([...value, userId]);
  };

  return (
    <>
      <div className="authors-list-compact">
        {value.map((userId, index) => {
          const person = personOf(userId);
          return (
            <div key={userId} className="author-item-compact">
              <span className="author-order">{index + 1}.</span>
              {person?.image_user
                ? <img src={userPhotoUrl(person.image_user)} alt="" className="author-avatar-tiny" />
                : <User className="author-icon-placeholder" size={14} aria-hidden="true" />}
              <span className="author-name-compact">{person?.name_user || t('editor.author.unknown', { id: userId })}</span>
              {isPending(person) && (
                <span className="author-pending-compact">{t('editor.author.pendingInvite', 'pendiente de aceptar')}</span>
              )}
              {index === 0 && <span className="first-author-badge-compact">{t('editor.author.firstBadge')}</span>}
              {index > 0 && (
                <button
                  type="button"
                  className="btn-first-author-compact"
                  onClick={() => onChange([userId, ...value.filter((x) => x !== userId)])}
                  title={t('editor.author.makeFirstTitle', 'Que firme en primer lugar')}
                >
                  {t('editor.author.makeFirst', 'Poner primero')}
                </button>
              )}
              {value.length > 1 && (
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
          {people.filter((p) => !value.includes(p.id_user)).map((p) => (
            <option key={p.id_user} value={p.id_user}>
              {isPending(p) ? `${p.name_user} · ${t('editor.author.pendingInvite', 'pendiente de aceptar')}` : p.name_user}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
