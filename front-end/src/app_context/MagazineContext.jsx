// magazine-front/src/app_context/MagazineContext.jsx
import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import i18n from '../i18n/config';
import axiosInstance from '../utils/axiosConfig';
import { uploadAndProcessAudio } from '../utils/audioUpload';
import { useUI } from './UIContext';
import { useAuth } from './AuthContext';

const MagazineContext = createContext();

export const MagazineProvider = ({ children }) => {
  const { showSuccess, showError } = useUI();
  const { currentUser, canCreateContent } = useAuth();

  const [articles, setArticles] = useState([]);
  const [allArticles, setAllArticles] = useState([]);
  const [editorArticles, setEditorArticles] = useState([]);
  const [featuredArticles, setFeaturedArticles] = useState([]);
  const [featuredLoaded, setFeaturedLoaded] = useState(false);
  const [selectedArticle, setSelectedArticle] = useState(null);
  const [projects, setProjects] = useState([]);
  const [selectedProject, setSelectedProject] = useState(null);
  const [editors, setEditors] = useState([]);
  const [pendingInvitations, setPendingInvitations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState({
    category: null,
    searchTerm: ''
  });

  // Fetch all articles
  const fetchArticles = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filters.category) params.category = filters.category;

      const response = await axiosInstance.get('/magazine-article', { params });

      if (!response.data.error) {
        let articlesList = response.data.data || [];

        // Apply search filter on client side
        if (filters.searchTerm) {
          const searchLower = filters.searchTerm.toLowerCase();
          articlesList = articlesList.filter(article =>
            article.title_article.toLowerCase().includes(searchLower) ||
            article.excerpt_article?.toLowerCase().includes(searchLower) ||
            article.content_article.toLowerCase().includes(searchLower)
          );
        }

        setArticles(articlesList);
      } else {
        // No articles comes as an empty list; an error is a real one.
        setArticles([]);
        showError(response.data.error);
      }
    } catch (err) {
      console.error('Error fetching articles:', err);
      // Only show error for actual network/server errors, not 404
      if (err.response?.status !== 404) {
        showError(i18n.t('messages.error.loadArticles', 'Error al cargar los artículos'));
      }
      setArticles([]);
    } finally {
      setLoading(false);
    }
  }, [filters, showError]);

  // Fetch all published articles without any category filter (used for global search)
  const fetchAllArticles = useCallback(async () => {
    try {
      const response = await axiosInstance.get('/magazine-article');
      if (!response.data.error) {
        setAllArticles(response.data.data || []);
      }
    } catch (err) {
      console.error('Error fetching all articles:', err);
    }
  }, []);

  // Fetch all articles including drafts (for editor use)
  const fetchEditorArticles = useCallback(async () => {
    try {
      // Send identity so the back-end applies role visibility: authors get their
      // OWN drafts/pending back (not just published). Without the header the
      // caller is treated as an anonymous visitor and drafts are hidden.
      // The editorials too: they're written (and followed) in the creator.
      const response = await axiosInstance.get('/magazine-article', {
        params: { status: 'all', include_editorials: 1 },
        headers: { 'x-user-id': currentUser?.id_user }
      });

      if (!response.data.error) {
        setEditorArticles(response.data.data || []);
      } else {
        setEditorArticles([]);
      }
    } catch (err) {
      console.error('Error fetching editor articles:', err);
      setEditorArticles([]);
    }
  }, [currentUser]);

  // Fetch all published projects
  const fetchProjects = useCallback(async () => {
    try {
      const response = await axiosInstance.get('/magazine-project', { params: { status: 'published' } });
      if (!response.data.error) {
        setProjects(response.data.data || []);
      } else {
        setProjects([]);
      }
    } catch (err) {
      console.error('Error fetching projects:', err);
      setProjects([]);
    }
  }, []);

  // Fetch the hero's slides: featured stories and Galería exhibitions (?gallery=1,
  // utils/heroItems.js) — uses a short timeout so the preloader is never blocked
  // long by cold-start retries. A 5s timeout + 1 fast retry = at most ~6s before
  // featuredLoaded is set to true and the preloader can proceed.
  const fetchFeaturedArticles = useCallback(async () => {
    try {
      const response = await axiosInstance.get('/magazine-article/featured', {
        params: { gallery: 1 },
        timeout: 5000,
        _skipRetry: true
      });

      if (!response.data.error) {
        setFeaturedArticles(response.data.data || []);
      }
    } catch (err) {
      console.error('Error fetching featured articles:', err);
      // Retry once after a short pause (covers cold-start where backend just needs
      // a moment to be ready), then give up so featuredLoaded is set quickly.
      try {
        await new Promise(r => setTimeout(r, 1500));
        const retry = await axiosInstance.get('/magazine-article/featured', {
          params: { gallery: 1 },
          timeout: 5000,
          _skipRetry: true
        });
        if (!retry.data.error) {
          setFeaturedArticles(retry.data.data || []);
        }
      } catch {
        // Backend unreachable — continue with empty featured list
      }
    } finally {
      setFeaturedLoaded(true);
    }
  }, []);

  // Fetch editors (users with is_editor=true). Super admins also get the
  // authors they invited who haven't answered yet, to credit them.
  const fetchEditors = useCallback(async () => {
    try {
      const response = await axiosInstance.get('/magazine-article/editors', {
        headers: { 'x-user-id': currentUser?.id_user }
      });

      if (!response.data.error) {
        setEditors(response.data.data || []);
        return { success: true, data: response.data.data };
      } else {
        console.error('Error fetching editors:', response.data.error);
        return { error: response.data.error };
      }
    } catch (err) {
      console.error('Error fetching editors:', err);
      return { error: i18n.t('messages.error.loadEditors', 'Error al cargar editores') };
    }
  }, [currentUser?.id_user]);

  // Fetch article by ID
  const fetchArticleById = useCallback(async (id_article) => {
    setLoading(true);
    try {
      // Send identity so authors/super admins can open their own drafts and
      // pending articles (e.g. preview from the approval panel).
      const response = await axiosInstance.get(`/magazine-article/by-id/${id_article}`, {
        headers: { 'x-user-id': currentUser?.id_user }
      });

      if (!response.data.error) {
        setSelectedArticle(response.data.data);
        return { success: true, data: response.data.data };
      } else {
        showError(response.data.error);
        return { error: response.data.error };
      }
    } catch (err) {
      console.error('Error fetching article:', err);
      showError(i18n.t('messages.error.loadArticle', 'Error al cargar el artículo'));
      return { error: i18n.t('messages.error.loadArticle', 'Error al cargar el artículo') };
    } finally {
      setLoading(false);
    }
  }, [currentUser, showError]);

  // Track article view (called once per navigation to the article)
  const trackArticleView = useCallback(async (id_article) => {
    try {
      await axiosInstance.post(`/magazine-article/track-view/${id_article}`);
    } catch (err) {
      // Non-critical — silently ignore
    }
  }, []);

  // Create article
  const createArticle = useCallback(async (articleData) => {
    try {
      // The server decides from the caller's role whether it may be
      // published directly (super admins); without the header it was always
      // saved as a draft.
      const response = await axiosInstance.post('/magazine-article/create', articleData, {
        headers: { 'x-user-id': currentUser?.id_user }
      });

      if (!response.data.error) {
        showSuccess(response.data.success || i18n.t('messages.success.articleCreated', 'Artículo creado exitosamente'));
        await Promise.all([fetchArticles(), fetchEditorArticles(), fetchAllArticles()]);
        return { success: true, data: response.data.data };
      } else {
        showError(response.data.error);
        return { error: response.data.error };
      }
    } catch (err) {
      console.error('Error creating article:', err);
      showError(i18n.t('messages.error.createArticle', 'Error al crear el artículo'));
      return { error: i18n.t('messages.error.createArticle', 'Error al crear el artículo') };
    }
  }, [currentUser, fetchArticles, fetchEditorArticles, fetchAllArticles, showSuccess, showError]);

  // Update article
  const updateArticle = useCallback(async (id_article, articleData) => {
    try {
      const response = await axiosInstance.patch(`/magazine-article/update/${id_article}`, articleData, {
        headers: { 'x-user-id': currentUser?.id_user }
      });

      if (!response.data.error) {
        showSuccess(response.data.success || i18n.t('messages.success.articleUpdated', 'Artículo actualizado exitosamente'));
        await Promise.all([fetchArticles(), fetchEditorArticles(), fetchAllArticles()]);
        if (selectedArticle?.id_article === id_article) {
          setSelectedArticle(response.data.data);
        }
        return { success: true, data: response.data.data };
      } else {
        showError(response.data.error);
        return { error: response.data.error };
      }
    } catch (err) {
      console.error('Error updating article:', err);
      showError(i18n.t('messages.error.updateArticle', 'Error al actualizar el artículo'));
      return { error: i18n.t('messages.error.updateArticle', 'Error al actualizar el artículo') };
    }
  }, [fetchArticles, fetchEditorArticles, fetchAllArticles, selectedArticle, showSuccess, showError, currentUser]);

  // Delete article
  const deleteArticle = useCallback(async (id_article) => {
    try {
      const response = await axiosInstance.delete(`/magazine-article/remove-by-id/${id_article}`, {
        headers: { 'x-user-id': currentUser?.id_user }
      });

      if (!response.data.error) {
        showSuccess(response.data.message || i18n.t('messages.success.articleDeleted', 'Artículo eliminado exitosamente'));
        await Promise.all([fetchArticles(), fetchEditorArticles(), fetchAllArticles()]);
        if (selectedArticle?.id_article === id_article) {
          setSelectedArticle(null);
        }
        return { success: true };
      } else {
        showError(response.data.error);
        return { error: response.data.error };
      }
    } catch (err) {
      console.error('Error deleting article:', err);
      const msg = err.response?.data?.error || i18n.t('messages.error.deleteArticle', 'Error al eliminar el artículo');
      showError(msg);
      return { error: msg };
    }
  }, [fetchArticles, fetchEditorArticles, fetchAllArticles, selectedArticle, showSuccess, showError, currentUser]);

  // One of several authors takes their own name off.
  const stopSigning = useCallback(async (id_article) => {
    try {
      const res = await axiosInstance.post(`/magazine-article/stop-signing/${id_article}`, {}, { headers: { 'x-user-id': currentUser?.id_user } });
      showSuccess(res.data.success);
      await Promise.all([fetchArticles(), fetchEditorArticles(), fetchAllArticles()]);
      return { success: true, data: res.data.data };
    } catch (err) {
      console.error('Error taking the name off:', err);
      const msg = err.response?.data?.error || i18n.t('messages.error.updateArticle', 'Error al actualizar el artículo');
      showError(msg);
      return { error: msg };
    }
  }, [currentUser, fetchArticles, fetchEditorArticles, fetchAllArticles, showSuccess, showError]);

  // Upload cover image
  const uploadCoverImage = useCallback(async (id_article, imageFile) => {
    try {
      const formData = new FormData();
      formData.append('image', imageFile);

      const response = await axiosInstance.post('/magazine-article/upload-cover-image', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'x-article-id': id_article
        }
      });

      if (!response.data.error) {
        showSuccess(response.data.message || i18n.t('messages.success.imageUploaded', 'Imagen subida exitosamente'));
        // The lists that show covers — the home sections (Barrio…), the hero,
        // the articles page — were refreshed by createArticle / updateArticle,
        // before the cover existed: the new article kept the default image
        // until the page was reloaded.
        await Promise.all([fetchAllArticles(), fetchArticles(), fetchFeaturedArticles()]);
        return { success: true, data: response.data.data };
      } else {
        showError(response.data.error);
        return { error: response.data.error };
      }
    } catch (err) {
      console.error('Error uploading cover image:', err);
      const msg = err.response?.data?.error || err.response?.data?.details || i18n.t('messages.error.uploadImage', 'Error al subir la imagen');
      showError(msg);
      return { error: msg };
    }
  }, [showSuccess, showError, fetchAllArticles, fetchArticles, fetchFeaturedArticles]);

  // Article Blocks API Functions

  // Fetch blocks by article ID
  const fetchBlocksByArticleId = useCallback(async (article_id) => {
    try {
      const response = await axiosInstance.get(`/article-blocks/by-article/${article_id}`);

      if (!response.data.error) {
        return { success: true, data: response.data.data };
      } else {
        return { error: response.data.error };
      }
    } catch (err) {
      console.error('Error fetching blocks:', err);
      return { error: i18n.t('messages.error.loadBlocks', 'Error al cargar bloques') };
    }
  }, []);

  // Create a new block
  const createBlock = useCallback(async (blockData) => {
    try {
      const response = await axiosInstance.post('/article-blocks/create', blockData);

      if (!response.data.error) {
        return { success: true, data: response.data.data };
      } else {
        showError(response.data.error);
        return { error: response.data.error };
      }
    } catch (err) {
      console.error('Error creating block:', err);
      showError(i18n.t('messages.error.createBlock', 'Error al crear bloque'));
      return { error: i18n.t('messages.error.createBlock', 'Error al crear bloque') };
    }
  }, [showError]);

  // Update a block
  const updateBlock = useCallback(async (id_block, blockData) => {
    try {
      const response = await axiosInstance.patch(`/article-blocks/update/${id_block}`, blockData);

      if (!response.data.error) {
        return { success: true, data: response.data.data };
      } else {
        showError(response.data.error);
        return { error: response.data.error };
      }
    } catch (err) {
      console.error('Error updating block:', err);
      showError(i18n.t('messages.error.updateBlock', 'Error al actualizar bloque'));
      return { error: i18n.t('messages.error.updateBlock', 'Error al actualizar bloque') };
    }
  }, [showError]);

  // Delete a block
  const deleteBlock = useCallback(async (id_block) => {
    try {
      const response = await axiosInstance.delete(`/article-blocks/remove-by-id/${id_block}`);

      if (!response.data.error) {
        return { success: true };
      } else {
        showError(response.data.error);
        return { error: response.data.error };
      }
    } catch (err) {
      console.error('Error deleting block:', err);
      showError(i18n.t('messages.error.deleteBlock', 'Error al eliminar bloque'));
      return { error: i18n.t('messages.error.deleteBlock', 'Error al eliminar bloque') };
    }
  }, [showError]);

  // Reorder blocks
  const reorderBlocks = useCallback(async (article_id, blocks) => {
    try {
      const response = await axiosInstance.post(`/article-blocks/reorder/${article_id}`, { blocks });

      if (!response.data.error) {
        return { success: true };
      } else {
        showError(response.data.error);
        return { error: response.data.error };
      }
    } catch (err) {
      console.error('Error reordering blocks:', err);
      showError(i18n.t('messages.error.reorderBlocks', 'Error al reordenar bloques'));
      return { error: i18n.t('messages.error.reorderBlocks', 'Error al reordenar bloques') };
    }
  }, [showError]);

  // Upload block image
  // onProgress(pct): the upload's progress, 0–100 (the comic panels show it).
  const uploadBlockImage = useCallback(async (imageFile, onProgress) => {
    try {
      // DEBUG: Log file being uploaded
      console.log('📤 MagazineContext.uploadBlockImage - Uploading file:', {
        name: imageFile.name,
        type: imageFile.type,
        size: imageFile.size
      });

      const formData = new FormData();
      formData.append('image', imageFile);

      const response = await axiosInstance.post('/article-blocks/upload-image', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        },
        onUploadProgress: (e) => {
          if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100));
        }
      });

      if (!response.data.error) {
        const data = response.data.data;

        // Always confirm it (it used to say something only when the image
        // was converted to WebP — a WebP, GIF… upload went by in silence).
        if (data.converted) {
          const savedKB = data.savedSpace;
          const savedPercent = Math.round((savedKB / data.originalSize) * 100);
          showSuccess(i18n.t('messages.success.imageConverted', {
            from: data.originalFormat, to: data.finalFormat || 'WebP', saved: savedKB, percent: savedPercent, size: data.finalSize,
            defaultValue: 'Imagen subida y optimizada: de {{from}} a {{to}}. Espacio ahorrado: {{saved}}KB ({{percent}}%) · Tamaño final: {{size}}KB'
          }));
        } else {
          showSuccess(i18n.t('messages.success.imageUploaded', 'Imagen subida exitosamente'));
        }

        return data.image_url;
      } else {
        console.error('❌ Backend returned error:', response.data.error);
        throw Object.assign(new Error(response.data.error), { serverMessage: response.data.error });
      }
    } catch (err) {
      console.error('❌ Error uploading block image:', err);
      if (err.response) {
        console.error('Backend response:', err.response.data);
      }
      // The server's reason when there is one (it was shown, then replaced
      // by the generic message straight away).
      showError(err.serverMessage || err.response?.data?.error
        || i18n.t('messages.error.uploadBlockImage', 'Error al subir imagen del bloque'));
      throw err;
    }
  }, [showError, showSuccess]);

  // Upload audio for comic panels and micro-perfiles through the shared
  // pipeline (any size; stored as AAC with normalised volume, original
  // discarded). `onProgress` receives the 0–100 upload percent; the promise
  // resolves once the server has finished converting (→ the AAC's path).
  const uploadPanelAudio = useCallback(async (audioFile, onProgress) => {
    try {
      return await uploadAndProcessAudio(audioFile, currentUser?.id_user, onProgress);
    } catch (err) {
      console.error('Error uploading panel audio:', err);
      showError(err.message || i18n.t('messages.error.uploadPanelAudio', 'Error al subir audio del panel'));
      throw err;
    }
  }, [currentUser, showError]);

  // Invite a co-author to an article
  const inviteCoAuthor = useCallback(async (article_id, invitee_user_id) => {
    try {
      const response = await axiosInstance.post('/magazine-article/invite-coauthor',
        { article_id, invitee_user_id },
        { headers: { 'x-user-id': currentUser?.id_user } }
      );
      if (!response.data.error) {
        showSuccess(response.data.success || i18n.t('messages.success.invitationSent', 'Invitación enviada'));
        return { success: true };
      } else {
        showError(response.data.error);
        return { error: response.data.error };
      }
    } catch (err) {
      console.error('Error inviting co-author:', err);
      const msg = err.response?.data?.error || i18n.t('messages.error.sendInvitation', 'Error al enviar la invitación');
      showError(msg);
      return { error: msg };
    }
  }, [currentUser, showSuccess, showError]);

  // What they've been asked to sign and haven't answered (the bell; also every
  // minute from there).
  const fetchPendingInvitations = useCallback(async () => {
    if (!currentUser) { setPendingInvitations([]); return; }
    try {
      const response = await axiosInstance.get('/magazine-article/pending-invitations', {
        headers: { 'x-user-id': currentUser.id_user }
      });
      const now = response.data.data || [];
      setPendingInvitations(prev => (JSON.stringify(prev) === JSON.stringify(now) ? prev : now));
    } catch (err) {
      console.error('Error fetching pending invitations:', err);
    }
  }, [currentUser]);

  // Submit a draft article for super-admin approval.
  // Available to article authors + super admins. Used by the editor UI's
  // "Publicar" button when the user isn't a super admin.
  // { review: true }: the president asks for the other super admins' review
  // instead of publishing it (back-end utils/review.js).
  const submitForApproval = useCallback(async (id_article, { review = false } = {}) => {
    try {
      const res = await axiosInstance.post(
        `/magazine-article/submit-for-approval/${id_article}`,
        review ? { review: true } : {},
        { headers: { 'x-user-id': currentUser?.id_user } }
      );
      if (res.data.error) {
        showError(res.data.error);
        return { error: res.data.error };
      }
      showSuccess(res.data.success || i18n.t('messages.success.submittedForApproval', 'Artículo enviado para aprobación'));
      await Promise.all([fetchArticles(), fetchEditorArticles(), fetchAllArticles()]);
      return { success: true, data: res.data.data };
    } catch (err) {
      console.error('Error submitting for approval:', err);
      const msg = err.response?.data?.error || i18n.t('messages.error.submitForApproval', 'Error al enviar el artículo para aprobación');
      showError(msg);
      return { error: msg };
    }
  }, [currentUser, fetchArticles, fetchEditorArticles, fetchAllArticles, showSuccess, showError]);

  // Take a published / in-review article back to draft (its authors or a
  // super admin).
  const revertToDraft = useCallback(async (id_article) => {
    try {
      const res = await axiosInstance.patch(
        `/magazine-article/revert-to-draft/${id_article}`,
        {},
        { headers: { 'x-user-id': currentUser?.id_user } }
      );
      if (res.data.error) {
        showError(res.data.error);
        return { error: res.data.error };
      }
      showSuccess(res.data.success || i18n.t('messages.success.revertedToDraft', 'Artículo devuelto a borrador'));
      await Promise.all([fetchArticles(), fetchEditorArticles(), fetchAllArticles()]);
      return { success: true, data: res.data.data };
    } catch (err) {
      console.error('Error reverting to draft:', err);
      const msg = err.response?.data?.error || i18n.t('messages.error.revertToDraft', 'Error al pasar el artículo a borrador');
      showError(msg);
      return { error: msg };
    }
  }, [currentUser, fetchArticles, fetchEditorArticles, fetchAllArticles, showSuccess, showError]);

  // Sign it or not (SignInvitationBar, the bell). No: it's asked first.
  const answerSignInvitation = useCallback(async (invitation, accept) => {
    const id = invitation.article_id;
    if (!accept && !window.confirm([
      i18n.t('signBar.confirmDecline', { title: invitation.article?.title_article || '', defaultValue: '¿No firmar «{{title}}»? Se avisará a quien te invitó.' }),
      invitation.article?.status_article !== 'published' && i18n.t('signBar.confirmDeclineDraft', 'No podrás leerla mientras no se publique.')
    ].filter(Boolean).join('\n\n'))) return { cancelled: true };
    const headers = { 'x-user-id': currentUser?.id_user };
    let result;
    try {
      const res = await axiosInstance.patch(`/magazine-article/invitation/${invitation.id}/respond`, { response: accept ? 'accepted' : 'rejected' }, { headers });
      showSuccess(res.data.success);
      result = { success: true };
    } catch (err) {
      console.error('Error answering an invitation:', err);
      const msg = err.response?.data?.error || i18n.t('messages.error.respondInvitation', 'Error al responder la invitación');
      showError(msg);
      result = { error: msg };
    }
    if (result.success && accept) {
      // On the page they're reading: with their name, and theirs to edit.
      try {
        const { data } = await axiosInstance.get(`/magazine-article/by-id/${id}`, { headers });
        setSelectedArticle(prev => (prev?.id_article === id ? { ...prev, ...data.data } : prev));
      } catch { /* the next time it's opened */ }
      fetchEditorArticles();
      if (invitation.article?.status_article === 'published') { fetchArticles(); fetchAllArticles(); }
    }
    await fetchPendingInvitations();
    return result;
  }, [currentUser, fetchPendingInvitations, fetchEditorArticles, fetchArticles, fetchAllArticles, showSuccess, showError]);

  // Load all articles on mount (no category filter — used for global search)
  useEffect(() => {
    fetchAllArticles();
  }, [fetchAllArticles]);

  // Load featured articles on mount
  useEffect(() => {
    fetchFeaturedArticles();
  }, [fetchFeaturedArticles]);

  // Load editors only for users who can create content (not needed for regular visitors)
  useEffect(() => {
    if (canCreateContent) {
      fetchEditors();
    }
  }, [canCreateContent, fetchEditors]);

  // Load pending invitations when user changes
  useEffect(() => { fetchPendingInvitations(); }, [fetchPendingInvitations]);

  const value = {
    articles,
    allArticles,
    editorArticles,
    featuredArticles,
    featuredLoaded,
    selectedArticle,
    projects,
    selectedProject,
    setSelectedProject,
    editors,
    pendingInvitations,
    loading,
    filters,
    setFilters,
    fetchArticles,
    fetchAllArticles,
    fetchEditorArticles,
    fetchFeaturedArticles,
    fetchProjects,
    fetchArticleById,
    trackArticleView,
    fetchEditors,
    createArticle,
    updateArticle,
    deleteArticle,
    stopSigning,
    uploadCoverImage,
    setSelectedArticle,
    inviteCoAuthor,
    fetchPendingInvitations,
    answerSignInvitation,
    submitForApproval,
    revertToDraft,
    // Block functions
    fetchBlocksByArticleId,
    createBlock,
    updateBlock,
    deleteBlock,
    reorderBlocks,
    uploadBlockImage,
    uploadPanelAudio
  };

  return <MagazineContext.Provider value={value}>{children}</MagazineContext.Provider>;
};

export const useMagazine = () => {
  const context = useContext(MagazineContext);
  if (!context) {
    throw new Error('useMagazine must be used within a MagazineProvider');
  }
  return context;
};

export default MagazineContext;
