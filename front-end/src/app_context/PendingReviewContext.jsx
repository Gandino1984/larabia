// front-end/src/app_context/PendingReviewContext.jsx
//
// Shared in-app "notification" state for the super-admin review queue.
// Holds the articles, projects and contests awaiting approval — and the
// published publications whose author asked to change their magazine
// sections — so both the admin
// panel badge and the pending tab read one source of truth. Super-admin only
// — for anyone else it stays empty and makes no requests.
import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import axiosInstance from '../utils/axiosConfig';
import { useAuth } from './AuthContext';

const PendingReviewContext = createContext(null);

export const PendingReviewProvider = ({ children }) => {
  const { currentUser, isSuperAdmin, isAdmin } = useAuth();
  const [pendingArticles, setPendingArticles] = useState([]);
  // Editorials waiting for review (each item says which super admins have
  // approved it — review_state; back-end utils/review.js).
  const [pendingEditorials, setPendingEditorials] = useState([]);
  const [pendingProjects, setPendingProjects] = useState([]);
  // Contests (Talleres) by admins, waiting for a super admin.
  const [pendingContests, setPendingContests] = useState([]);
  // Paying members' accounts someone asked to delete: every super admin
  // approves it (back-end user_deletion_controller.js).
  const [pendingDeletions, setPendingDeletions] = useState([]);
  // Published publications with a section change waiting (utils/sections.js).
  const [sectionRequestArticles, setSectionRequestArticles] = useState([]);
  const [sectionRequestProjects, setSectionRequestProjects] = useState([]);
  // «Espacio abierto» proposals nobody has opened yet.
  const [newProposals, setNewProposals] = useState(0);
  // Works the artists hung, waiting for review (Admin › Galería).
  const [galleryPending, setGalleryPending] = useState(0);
  // «Reportar un error»: how many nobody has looked at, and the latest of
  // them (the bell). Refreshed every minute and when the tab gets focus.
  const [newReports, setNewReports] = useState(0);
  const [latestReports, setLatestReports] = useState([]);
  // «Propón una actividad»: proposals of workshops and open calls nobody has
  // decided on — for admins AND super admins (both review them).
  const [newActivityProposals, setNewActivityProposals] = useState(0);
  const [latestActivityProposals, setLatestActivityProposals] = useState([]);
  const reviewsActivities = isAdmin || isSuperAdmin;
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!isSuperAdmin || !currentUser?.id_user) {
      setPendingArticles([]);
      setPendingEditorials([]);
      setPendingProjects([]);
      setPendingContests([]);
      setPendingDeletions([]);
      setSectionRequestArticles([]);
      setSectionRequestProjects([]);
      setNewProposals(0);
      setGalleryPending(0);
      setNewReports(0);
      setLatestReports([]);
      return;
    }
    setLoading(true);
    const authHeader = { headers: { 'x-user-id': currentUser.id_user } };
    try {
      const [articlesRes, projectsRes, proposalsRes, galleryRes, contestsRes, deletionsRes] = await Promise.allSettled([
        axiosInstance.get('/magazine-article/pending', authHeader),
        axiosInstance.get('/magazine-project/pending', authHeader),
        axiosInstance.get('/open-space/proposals/count', authHeader),
        axiosInstance.get('/gallery/review/count', authHeader),
        axiosInstance.get('/magazine-workshop/review/pending', authHeader),
        axiosInstance.get('/user/deletions', authHeader)
      ]);
      if (articlesRes.status === 'fulfilled' && !articlesRes.value.data.error) {
        setPendingArticles(articlesRes.value.data.data || []);
        setPendingEditorials(articlesRes.value.data.editorials || []);
        setSectionRequestArticles(articlesRes.value.data.sectionRequests || []);
      }
      if (projectsRes.status === 'fulfilled' && !projectsRes.value.data.error) {
        setPendingProjects(projectsRes.value.data.data || []);
        setSectionRequestProjects(projectsRes.value.data.sectionRequests || []);
      }
      if (proposalsRes.status === 'fulfilled') {
        setNewProposals(proposalsRes.value.data?.data?.new || 0);
      }
      if (galleryRes.status === 'fulfilled') {
        setGalleryPending(galleryRes.value.data?.data?.pending || 0);
      }
      if (contestsRes.status === 'fulfilled' && !contestsRes.value.data.error) {
        setPendingContests(contestsRes.value.data.data || []);
      }
      if (deletionsRes.status === 'fulfilled' && !deletionsRes.value.data.error) {
        setPendingDeletions(deletionsRes.value.data.data || []);
      }
    } catch (err) {
      console.error('Error fetching pending review queue:', err);
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, currentUser]);

  // Load (or clear) the queue whenever the super-admin status changes.
  useEffect(() => {
    refresh();
  }, [refresh]);

  const refreshReports = useCallback(async () => {
    if (!isSuperAdmin || !currentUser?.id_user) return;
    try {
      const res = await axiosInstance.get('/bug-reports/count', { headers: { 'x-user-id': currentUser.id_user } });
      if (!res.data?.error) {
        setNewReports(res.data?.data?.new || 0);
        setLatestReports(res.data?.data?.latest || []);
      }
    } catch {
      // Next time.
    }
  }, [isSuperAdmin, currentUser]);
  useEffect(() => {
    if (!isSuperAdmin) return undefined;
    refreshReports();
    const timer = setInterval(refreshReports, 60000);
    const onFocus = () => refreshReports();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [isSuperAdmin, refreshReports]);

  const refreshActivityProposals = useCallback(async () => {
    if (!reviewsActivities || !currentUser?.id_user) { setNewActivityProposals(0); setLatestActivityProposals([]); return; }
    try {
      const res = await axiosInstance.get('/activity-proposals/count', { headers: { 'x-user-id': currentUser.id_user } });
      if (!res.data?.error) {
        setNewActivityProposals(res.data?.data?.new || 0);
        setLatestActivityProposals(res.data?.data?.latest || []);
      }
    } catch {
      // Next time.
    }
  }, [reviewsActivities, currentUser]);
  useEffect(() => {
    refreshActivityProposals();
    if (!reviewsActivities) return undefined;
    const timer = setInterval(refreshActivityProposals, 60000);
    window.addEventListener('focus', refreshActivityProposals);
    return () => { clearInterval(timer); window.removeEventListener('focus', refreshActivityProposals); };
  }, [reviewsActivities, refreshActivityProposals]);

  // Everything waiting for review needs EVERY super admin: an item counts for
  // those who haven't approved it yet (an account everyone has approved to
  // delete and is still there, for all: `ready`).
  const forMe = (list) => list.filter((x) => x.ready || !x.review_state?.approved_by_me).length;
  const editorialsForMe = forMe(pendingEditorials);
  const totalPending = forMe(pendingArticles) + forMe(pendingProjects) + forMe(pendingContests) + forMe(pendingDeletions)
    + sectionRequestArticles.length + sectionRequestProjects.length + editorialsForMe;
  // Everything waiting for the super admin (the Admin badge in the header).
  const totalAttention = totalPending + newProposals + galleryPending + newReports + (isSuperAdmin ? newActivityProposals : 0);

  const value = {
    pendingArticles,
    pendingEditorials,
    editorialsForMe,
    pendingProjects,
    pendingContests,
    pendingDeletions,
    sectionRequestArticles,
    sectionRequestProjects,
    totalPending,
    newProposals,
    galleryPending,
    newReports,
    latestReports,
    newActivityProposals,
    latestActivityProposals,
    refreshActivityProposals,
    refreshReports,
    totalAttention,
    loading,
    refresh,
    setPendingArticles,
    setPendingProjects
  };

  return (
    <PendingReviewContext.Provider value={value}>
      {children}
    </PendingReviewContext.Provider>
  );
};

export const usePendingReview = () => {
  const ctx = useContext(PendingReviewContext);
  if (!ctx) {
    throw new Error('usePendingReview must be used within a PendingReviewProvider');
  }
  return ctx;
};

export default PendingReviewContext;
