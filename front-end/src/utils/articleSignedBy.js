// front-end/src/utils/articleSignedBy.js
/** The ids of who signs an article, in order: its `authors`, or the older
 *  `author_id` when it has none (as the server does: utils/ownership.js). */
export default function articleSignedBy(article) {
  if (article?.authors?.length) return article.authors.map((a) => a.id_user);
  return article?.author_id ? [article.author_id] : [];
}
