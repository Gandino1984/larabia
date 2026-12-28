// front-end/src/components/admin/SectionsField.jsx
//
// The magazine's sections (header buttons) a publication or a project also
// appears in — what it's for, the picker, and who decides (utils/sections.js):
// super admins place it directly; everyone else asks for it. In the creator
// (ArticleEditorBlocks.jsx) and in the project's editor (ProjectEditor.jsx).
import { useTranslation } from 'react-i18next';
import SectionPicker from '../common/SectionPicker';
import { useAuth } from '../../app_context/AuthContext';
import { useSectionCatalog } from '../../app_context/useSectionCatalog';
import { requestedSectionsOf, sameSections, sectionList, sectionsOf } from '../../utils/sections';

/** `of`: the publication or project as it's stored (none yet: null).
 *  `project`: it's a project. */
export default function SectionsField({ of: item = null, project = false, value = [], onChange, idPrefix }) {
  const { t } = useTranslation();
  const { isSuperAdmin } = useAuth();
  const catalog = useSectionCatalog();
  const live = item ? sectionsOf(item) : [];
  const asked = item ? requestedSectionsOf(item) : null;
  const published = !!item && (item.status_article ?? item.status_project) === 'published';
  const none = t('sections.none', 'ninguna');

  return (
    <>
      <p className="pub-step-hint">
        {project
          ? t('sections.editor.hintProject', 'El proyecto aparece siempre en «Proyectos». Si quieres, añade en el desplegable otras secciones del menú en las que también debe aparecer.')
          : t('sections.editor.hintArticle', 'Tu publicación aparece siempre en «Artículos». Si quieres, añade en el desplegable otras secciones del menú en las que también debe aparecer.')}
      </p>
      <SectionPicker catalog={catalog} value={value} onChange={onChange} idPrefix={idPrefix} />
      {/* Who decides, and what readers see meanwhile. (The content itself goes
          through the review of every super admin.) */}
      {isSuperAdmin ? asked !== null && (
        <p className="pub-step-note">
          {t('sections.editor.requestedBy', {
            list: sectionList(asked, catalog, none),
            defaultValue: 'Su autora o autor pidió: {{list}}. Puedes aprobarlo en Admin › Pendientes o dejar marcadas aquí las secciones definitivas.'
          })}
        </p>
      ) : (
        <>
          <p className="pub-step-note">
            {t('sections.editor.approvalNote', 'Las secciones las valida el equipo de edición antes de publicarlas; si no encajan, pueden cambiarlas.')}
          </p>
          {published && !sameSections(value, live) && (
            <p className="pub-step-note">
              {t('sections.editor.pendingChange', {
                list: sectionList(live, catalog, none),
                defaultValue: 'Ahora aparece en: {{list}}. Tu cambio quedará pendiente hasta que se apruebe.'
              })}
            </p>
          )}
        </>
      )}
    </>
  );
}
