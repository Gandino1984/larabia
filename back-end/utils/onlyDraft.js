// back-end/utils/onlyDraft.js
//
// The creator saves drafts by itself while they're being written (front-end
// components/admin/useDraftAutosave.js). Those requests say so — `?draft=1` —
// and are refused once the article is no longer a draft: sent to review or
// published meanwhile (another tab, a co-author), saving it would send it
// back to review (utils/review.js) without anyone having asked for it.
import magazine_article_model from "../models/magazine_article_model.js";

export const NOT_A_DRAFT = 'Este borrador ya se ha enviado a revisión o publicado (quizá desde otra pestaña). Ábrelo de nuevo desde «Mis publicaciones»: lo último que has escrito aquí no se ha guardado';

/** True when it may go on; otherwise answers 404 / 409 and returns false. */
export async function stillDraft(req, res, articleId) {
    if (req.query?.draft !== '1') return true;
    const article = await magazine_article_model.findByPk(articleId, { attributes: ['id_article', 'status_article'] });
    if (!article) {
        res.status(404).json({ error: 'Artículo no encontrado', code: 'no_article' });
        return false;
    }
    if (article.status_article === 'draft') return true;
    res.status(409).json({ error: NOT_A_DRAFT, code: 'not_a_draft' });
    return false;
}
