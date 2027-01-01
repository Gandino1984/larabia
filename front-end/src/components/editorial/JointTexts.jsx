// front-end/src/components/editorial/JointTexts.jsx
//
// At the foot of a text of a joint editorial (utils/editorials.js): the other
// ones, as they're published. Nothing at all if it's the only one so far.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axiosInstance from '../../utils/axiosConfig';
import { useAuth } from '../../app_context/AuthContext';
import { FootArticles } from '../magazine/RelatedArticles';
import { jointTitle } from '../../utils/editorials';

/** `preview`: to look at only. */
export default function JointTexts({ article, preview = false }) {
  const { t, i18n } = useTranslation();
  const { currentUser } = useAuth();
  const [texts, setTexts] = useState({ of: null, list: [] });
  const id = article?.joint_editorial ? article.id_article : null;

  useEffect(() => {
    if (!id) return undefined;
    let here = true;
    axiosInstance.get(`/magazine-article/joint/${id}`, { headers: { 'x-user-id': currentUser?.id_user } })
      .then(({ data }) => { if (here) setTexts({ of: id, list: (data.data || []).filter((a) => a.id_article !== id) }); })
      .catch(() => { /* it reads the same without them */ });
    return () => { here = false; };
  }, [id, currentUser?.id_user]);

  return (
    <FootArticles
      id="joint-texts-title"
      title={t('editorial.joint.others', { title: jointTitle(article?.joint_editorial, i18n.language), defaultValue: 'También en «{{title}}»' })}
      list={id && texts.of === id ? texts.list : []}
      preview={preview}
    />
  );
}
