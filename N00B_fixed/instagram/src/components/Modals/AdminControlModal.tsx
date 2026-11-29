import { MAIN_SITE } from '../../utils/siteUrl';
import { countryName } from '../../utils/userLocations';
import React, { useState, useEffect, useRef } from 'react';
import './adminUserDetail.css';
import { useIsPhone, usePhoneItems, PhoneTopBar, PhoneHome, PhoneBottomBar } from './AdminPhone';
import { formatNoobPoints } from '../../utils/formatPoints';
import {
  ShieldAlert,
  Send,
  UserX,
  UserCheck,
  Search,
  Bell,
  CheckCircle2,
  AlertTriangle,
  Users,
  X,
  Loader2,
  RefreshCw,
  Trash2,
  Coins,
  Info,
  Mail,
  Phone,
  Cake,
  MapPin,
  Briefcase,
  Globe2,
  Fingerprint,
  ShieldCheck,
  History,
  MessageSquareLock,
  ChevronDown,
  ChevronUp,
  LogOut,
  Image,
  Film,
  Camera,
  Settings,
  ToggleLeft,
  Music,
  ToggleRight,
  Gift,
  ShoppingBag,
  Share2,
  Trophy,
  HardDrive,
  Bug,
  Copy,
  Check,
  Link as LinkIcon,
  Smartphone,
  BadgeCheck,
  Rocket,
  UserCircle,
  Bot,
  Pin,
  PinOff,
  Handshake,
  ShieldPlus,
  ChevronLeft,
  ChevronRight,
  Play,
  Inbox,
  KeyRound,
  CheckSquare,
  Square,
  Sparkles,
  Ticket,
  Plus,
  Radio,
  ClipboardList,
  UtensilsCrossed,
  Lightbulb,
  BellRing,
  BellOff, GraduationCap, BarChart3, Megaphone , Scale } from 'lucide-react';
import { User } from '../../types';
import { AdminOrdersPanel } from './AdminOrdersPanel';
import { AdminFoodStallPanel } from './AdminFoodStallPanel';
import { AdminSignInPanel } from './AdminSignInPanel';
import { AdminTeamPanel } from './AdminTeamPanel';
import { AdminAnalyticsPanel } from './AdminAnalyticsPanel';
import { siteOrigin } from '../../utils/siteUrl';
import { hasNativeApp } from '../../utils/appPlatform';
import { AdminUserLogsPanel } from './AdminUserLogsPanel';
import { AdminSignupSourcesPanel } from './AdminSignupSourcesPanel';
import { AdminAccountsPanel } from './AdminAccountsPanel';
import { AdminVisitorsPanel } from './AdminVisitorsPanel';
const AdminUserDataPage = React.lazy(() => import('./AdminUserDataPage').then((m) => ({ default: m.AdminUserDataPage })));
import { AdminUserTransactions } from './AdminUserTransactions';
import { phoneFacts } from '../../utils/phoneLookup';
import { AdminDailyNoobPanel } from './AdminDailyNoobPanel';
import { AdminStoragePanel } from './AdminStoragePanel';
import { AdminErrorsPanel } from './AdminErrorsPanel';
import { AdminAdsPanel } from './AdminAdsPanel';
import { AdminModerationPanel } from './AdminModerationPanel';
import { AdminFeaturesPanel } from './AdminFeaturesPanel';
import { AdminBirthdayPanel } from './AdminBirthdayPanel';
import { adminFetchAdApplications } from '../../services/api';
import { AdminSuggestionsPanel } from './AdminSuggestionsPanel';
import { AdminGrievancesPanel } from './AdminGrievancesPanel';
import {
  fetchAdminUsersList, suspendUserAccount, deleteUserAccount, bulkDeleteUserAccounts, fetchAdminActionRequests, resolveAdminActionRequest,
  sendAdminNotification, fetchAdminReports, takeAdminReportAction, adjustUserPoints, adminSetVerification, adminSetPro, adminSetAccountType,
  fetchNoobAiFeedback, replyNoobAiFeedback, closeNoobAiFeedback, fetchAdminAppSuggestions,
  fetchAdminStaff, setAdminPermissions, fetchAdminAudit,
  fetchAdminTeamApplications, adminReviewTeamApplication, fetchAdminSparkXApplications, adminReviewSparkXApplication, notifySparkxReview, sendSparkxMeetingInvite, fetchAdminContentPage, deletePost, deleteReel, deleteStory, deleteLongVideo,
  fetchPublicPlatformSettings, adminSetPlatformSettings, adminSetMusicPageHidden, fetchSettings, updateSettings,
  fetchAdminExplorePins, adminSetExplorePin,
  adminGenerateLiveLoungeCoupons, adminFetchLiveLoungeCoupons,
  subscribeToOnlinePresence,
  fetchTeamApplications
} from '../../services/api';
import { usePinnedFeedItems, toggleFeedPin, refreshPinnedFeed } from '../../services/pinnedFeed';
import type { AdminStaffMember, AdminAuditEntry, TeamApplication, SparkXApplication, AccountActionRequest, LiveLoungeCoupon, NoobAiFeedbackItem, PresenceEntry } from '../../services/api';
import { ADMIN_PERMISSIONS, can, isMainAdmin, permissionLabel } from '../../adminAccess';
import { VerifiedBadge } from '../Common/VerifiedBadge';
import { formatExactDateTime, formatRelativeTime } from '../../utils/formatTime';
import { batteryBadge } from '../../utils/deviceInfo';

interface AdminControlModalProps {
  currentUser: User;
  onClose: () => void;
  // Rendered as the admin's entire home screen instead of a dialog over the app — see App.tsx,
  // which routes the main admin account here directly on login rather than into the normal tabs.
  fullPage?: boolean;
  onLogout?: () => void;
  // "Use as User" — steps out of the admin console into the real app, exactly as any other member
  // sees it. Only ever passed (and shown) in fullPage mode; getting back in is a computer icon on
  // the admin's own profile page (see App.tsx's viewAsUser + ProfileView).
  onUseAsUser?: () => void;
}

type AdminTab = 'signupSources' | 'userLogs' | 'accounts' | 'visitors' | 'users' | 'reports' | 'notify' | 'staff' | 'activity' | 'content' | 'orders' | 'foodStall' | 'noobAi' | 'suggestions' | 'grievances' | 'signIn' | 'joinRequests' | 'sparkxRequests' | 'accountRequests' | 'team' | 'analytics' | 'daily' | 'storage' | 'errors' | 'ads' | 'moderation' | 'pages' | 'gifts' | 'settings';

// One line of the activity log, in plain words.
function describeAudit(e: AdminAuditEntry): string {
  const who = e.actor ? `@${e.actor}` : 'An admin';
  const target = e.target ? `@${e.target}` : '';
  const d = e.details || {};
  switch (e.action) {
    case 'admin_access_set': return `${who} set admin access for ${target}: ${(d.permissions || []).map(permissionLabel).join(', ') || 'nothing'}.`;
    case 'admin_access_removed': return `${who} removed all admin access from ${target}.`;
    case 'account_suspended': return `${who} suspended ${target}${d.reason ? ` (${d.reason})` : ''}.`;
    case 'account_restored': return `${who} restored ${target}.`;
    case 'account_deleted': return `${who} permanently deleted the account @${d.username || e.target || 'unknown'}.`;
    case 'points_adjusted': return `${who} changed ${target}'s NOOB points from ${Number(d.from ?? 0).toLocaleString()} to ${Number(d.to ?? 0).toLocaleString()}${d.reason ? ` (${d.reason})` : ''}.`;
    case 'notification_sent': return `${who} sent a notification ${target ? `to ${target}` : 'to everyone'}.`;
    case 'report_resolved': return `${who} resolved a report about ${target}${d.suspended ? ' and suspended them' : ''}.`;
    case 'report_dismissed': return `${who} dismissed a report about ${target}.`;
    case 'report_banned': return `${who} banned ${target} over a report.`;
    case 'coupon_created': return `${who} created the coupon ${d.code || ''}.`;
    case 'coupon_removed': return `${who} removed a coupon.`;
    case 'shop_settings_changed': return `${who} changed the shop settings${d.ordersOn === true ? ': orders ON' : d.ordersOn === false ? ': orders OFF' : ''}${d.deliveryCharge != null ? `${d.ordersOn == null ? ':' : ','} delivery charge ${d.deliveryCharge}` : ''}.`;
    case 'product_added': return `${who} added a shop product.`;
    case 'product_updated': return `${who} edited a shop product.`;
    case 'product_removed': return `${who} removed a shop product.`;
    case 'message_deleted': return `${who} deleted a chat message.`;
    case 'platform_settings_changed': {
      const parts = [
        d.signupsEnabled != null && `sign-ups ${d.signupsEnabled ? 'ON' : 'OFF'}`,
        d.maintenanceEnabled != null && `maintenance ${d.maintenanceEnabled ? 'ON' : 'OFF'}`,
        d.noobAiMaintenance != null && `NOOB AI lock ${d.noobAiMaintenance ? 'ON' : 'OFF'}`,
        d.sparkxOpen != null && `SparkX registration ${d.sparkxOpen ? 'OPEN' : 'CLOSED'}`,
        d.joinTeamOpen != null && `team applications ${d.joinTeamOpen ? 'OPEN' : 'CLOSED'}`,
      ].filter(Boolean);
      return `${who} changed platform settings${parts.length ? ': ' + parts.join(', ') : ''}.`;
    }
    case 'team_application_approved': return `${who} added ${d.name || target || 'an applicant'} to the Our Team page.`;
    case 'team_application_rejected': return `${who} turned down ${d.name || target || 'an applicant'} for the Our Team page.`;
    case 'team_settings_changed': return `${who} changed the Our Team page settings${d.open === true ? ': applications OPEN' : d.open === false ? ': applications CLOSED' : ''}${d.autoPublish === true ? ': publish straight away ON' : d.autoPublish === false ? ': publish straight away OFF' : ''}.`;
    case 'team_member_added': return `${who} added ${d.name || 'someone'} to the Our Team page.`;
    case 'team_member_updated': return `${who} edited ${d.name || 'a member'} on the Our Team page.`;
    case 'team_member_pinned': return `${who} pinned ${d.name || 'a member'} to the top of the Our Team page.`;
    case 'team_member_unpinned': return `${who} unpinned ${d.name || 'a member'} on the Our Team page.`;
    case 'team_member_removed': return `${who} removed ${target || 'someone'} from the Our Team page and deleted what they filled in.`;
    case 'team_member_moved': return `${who} moved ${d.name || 'a member'} ${d.direction === 'up' ? 'up' : 'down'} on the Our Team page.`;
    case 'explore_pin': return `${who} pinned ${target || 'an account'} to the top of Explore.`;
    case 'explore_unpin': return `${who} unpinned ${target || 'an account'} from Explore.`;
    default: return `${who}: ${e.action.replace(/_/g, ' ')}${target ? ` — ${target}` : ''}.`;
  }
}

export const AdminControlModal: React.FC<AdminControlModalProps> = ({ currentUser, onClose, fullPage = false, onLogout, onUseAsUser }) => {
  // What this person may do. The database enforces every one of these again — this only decides which buttons appear.
  const main = isMainAdmin(currentUser);
  const canViewAccounts = can(currentUser, 'view_accounts');
  const canSuspend = can(currentUser, 'suspend_accounts');
  const canDelete = can(currentUser, 'delete_accounts');
  const canAdjustPoints = can(currentUser, 'adjust_points');
  const canHandleReports = can(currentUser, 'handle_reports');
  const canNotify = can(currentUser, 'send_notifications');
  const canManageStore = can(currentUser, 'manage_store');
  const canOpenAccounts = canViewAccounts || canSuspend || canDelete || canAdjustPoints || canHandleReports;

  const [teamPendingCount, setTeamPendingCount] = useState(0);   // people waiting to be added to the Our Team page
  // the number on the "Our Team" tab: people who sent the joining form and wait for a yes (read once when the console opens)
  useEffect(() => {
    if (!main) return;
    let alive = true;
    void fetchTeamApplications().then((r) => { if (alive && r.success && r.state) setTeamPendingCount(r.state.applications.filter((a) => a.status === 'pending').length); });
    return () => { alive = false; };
  }, [main]);
  // how many ad requests wait (the number on the Ads tab)
  const [adsPending, setAdsPending] = useState(0);
  useEffect(() => {
    if (!main) return;
    let alive = true;
    void adminFetchAdApplications('pending').then((r) => { if (alive && r.ok) setAdsPending(r.pendingCount); });
    return () => { alive = false; };
  }, [main]);
  const [showUserData, setShowUserData] = useState(false);   // the full-screen "User's data" map page (a page of its own, not a tab: it covers the whole screen)
  const [activeTab, setActiveTab] = useState<AdminTab>(canOpenAccounts ? 'users' : canHandleReports ? 'reports' : canNotify ? 'notify' : canManageStore ? 'orders' : 'users');
  // Phones: a bottom bar, a home screen and one page per section (AdminPhone.tsx). The sections are read from the hidden tab strip, so nothing is listed twice.
  const phone = useIsPhone();
  const [phoneView, setPhoneView] = useState<'home' | 'section'>('home');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const phoneItems = usePhoneItems(String(phone));
  const phoneTitle = phoneItems.find((i) => i.key === activeTab)?.label || 'Admin';
  const openPhoneSection = (key: string) => { setActiveTab(key as AdminTab); setPhoneView('section'); setExpandedUserId(null); };
  const [usersList, setUsersList] = useState<User[]>([]);

  // Admin team (main admin only): who has which powers, and the editor for ticking them
  const [staffList, setStaffList] = useState<AdminStaffMember[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffEditor, setStaffEditor] = useState<{ userId: string; username: string; displayName?: string; avatar?: string; existing: boolean } | null>(null);
  const [editorPerms, setEditorPerms] = useState<string[]>([]);
  const [savingStaff, setSavingStaff] = useState(false);
  const [auditEntries, setAuditEntries] = useState<AdminAuditEntry[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [reportsList, setReportsList] = useState<any[]>([]);
  const [reportKind, setReportKind] = useState<'all' | 'account' | 'post' | 'reel' | 'video' | 'story'>('all');
  const [reportState, setReportState] = useState<'pending_review' | 'done' | 'all'>('pending_review');
  const [expandedEvidence, setExpandedEvidence] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadingReports, setLoadingReports] = useState(false);
  const [suggestionOpenCount, setSuggestionOpenCount] = useState(0);
  const [grievanceOpenCount, setGrievanceOpenCount] = useState(0);
  const [aiFeedbackList, setAiFeedbackList] = useState<NoobAiFeedbackItem[]>([]);
  const [loadingAiFeedback, setLoadingAiFeedback] = useState(false);
  const [aiFeedbackReplyDrafts, setAiFeedbackReplyDrafts] = useState<Record<string, string>>({});
  const [aiFeedbackBusyId, setAiFeedbackBusyId] = useState<string | null>(null);
  const [aiFeedbackFilter, setAiFeedbackFilter] = useState<'open' | 'replied' | 'closed' | 'all'>('open');
  const [searchQuery, setSearchQuery] = useState('');
  // Set by tapping the "Suspended" stat card — filters Account Moderation down to just those accounts.
  const [suspendedOnlyFilter, setSuspendedOnlyFilter] = useState(false);
  // Show everyone, only the people who switched notifications on, or only those who have not.
  const [notifFilter, setNotifFilter] = useState<'all' | 'on' | 'off'>('all');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Live online/offline + app-vs-web, per user — not fetched, just whoever is currently connected
  // to the shared presence channel (see startPresenceHeartbeat in supabaseApi.ts). Updates itself
  // the instant anyone connects or disconnects anywhere in the app.
  const [onlinePresence, setOnlinePresence] = useState<Record<string, PresenceEntry[]>>({});
  useEffect(() => {
    if (!canOpenAccounts) return;   // (the "online now" count at the top is on every tab, so the live list is followed on every tab)
    return subscribeToOnlinePresence(setOnlinePresence);
  }, [canOpenAccounts]);

  // Notification form states
  const [notifTargetType, setNotifTargetType] = useState<'all' | 'specific'>('all');
  const [notifTargetUsername, setNotifTargetUsername] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [isSendingNotif, setIsSendingNotif] = useState(false);

  // Suspension modal prompt states
  const [selectedUserForSuspend, setSelectedUserForSuspend] = useState<User | null>(null);
  const [suspendReason, setSuspendReason] = useState('Violation of NOOB Community Guidelines');

  // Delete-account confirmation state — deleting always needs the main admin's own NOOB password (nothing
  // else on this panel does); the same small prompt is reused for one account, several selected at once, or
  // approving a delegate's delete request.
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'single'; user: User }
    | { kind: 'bulk'; ids: string[] }
    | { kind: 'request'; request: AccountActionRequest }
    | null
  >(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletePasswordError, setDeletePasswordError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Selecting several accounts at once in the Account Moderation list, to delete them together
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());

  // Suspend/delete requests filed by a delegate, waiting on the main admin — this queue, and the page that
  // shows it, is visible and operable only here: not even another admin with every other permission ticked
  // can see or act on it.
  const [accountRequests, setAccountRequests] = useState<AccountActionRequest[]>([]);
  const [loadingAccountRequests, setLoadingAccountRequests] = useState(false);
  const [resolvingRequestId, setResolvingRequestId] = useState<string | null>(null);

  // Full account-details view (email, phone, DOB/age, etc.) — never shows
  // the password, which the server already strips before this data ever
  // reaches the client (GET /api/admin/users returns sanitizeUser(), not
  // the raw record).
  const [selectedUserForDetails, setSelectedUserForDetails] = useState<User | null>(null);
  // the user details page: its list takes the keyboard as soon as it opens (arrows, Page Up / Down, Home / End, Space scroll it; Esc closes), and values can be copied
  const userDetailBodyRef = useRef<HTMLDivElement>(null);
  const [audCopied, setAudCopied] = useState('');
  const audCopy = (key: string, value: string) => {
    try { void navigator.clipboard?.writeText(value); } catch { /* no clipboard: nothing to do */ }
    setAudCopied(key);
    window.setTimeout(() => setAudCopied((k) => (k === key ? '' : k)), 1400);
  };
  // tapping Followers / Following / Posts in the header shows that list in place of the details (Back returns)
  const [audList, setAudList] = useState<'followers' | 'following' | 'posts' | null>(null);
  const [audPosts, setAudPosts] = useState<{ loading: boolean; error: boolean; items: any[] }>({ loading: false, error: false, items: [] });
  const [audPostsKey, setAudPostsKey] = useState(0);
  const detailsOpenId = selectedUserForDetails?.id ?? null;
  useEffect(() => {
    if (!detailsOpenId) return undefined;
    const box = userDetailBodyRef.current;
    if (box) { box.scrollTop = 0; try { box.focus({ preventScroll: true }); } catch { box.focus(); } }
    const onKey = (e: KeyboardEvent) => {
      const el = userDetailBodyRef.current;
      if (!el) return;
      if (e.key === 'Escape') { e.preventDefault(); setSelectedUserForDetails(null); return; }
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const page = Math.max(120, el.clientHeight - 60);
      const by = e.key === 'ArrowDown' ? 60 : e.key === 'ArrowUp' ? -60 : e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey && t?.tagName !== 'BUTTON') ? page
        : e.key === 'PageUp' || (e.key === ' ' && e.shiftKey && t?.tagName !== 'BUTTON') ? -page : 0;
      if (by) { e.preventDefault(); el.scrollBy({ top: by }); }
      else if (e.key === 'Home') { e.preventDefault(); el.scrollTo({ top: 0 }); }
      else if (e.key === 'End') { e.preventDefault(); el.scrollTo({ top: el.scrollHeight }); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailsOpenId]);
  useEffect(() => { setAudList(null); setAudPosts({ loading: false, error: false, items: [] }); }, [detailsOpenId]);
  useEffect(() => { const box = userDetailBodyRef.current; if (box) { box.scrollTop = 0; try { box.focus({ preventScroll: true }); } catch { box.focus(); } } }, [audList]);
  // this person's posts: the admin's own list of every post is read page by page (newest first) and this person's are kept; it stops at the end, or after 1,000 posts
  useEffect(() => {
    if (audList !== 'posts' || !detailsOpenId) return undefined;
    let off = false;
    setAudPosts({ loading: true, error: false, items: [] });
    (async () => {
      const mine: any[] = [];
      let cursor: any = null;
      for (let page = 0; page < 10 && !off; page++) {
        const res = await fetchAdminContentPage('posts', cursor, 100);
        if (off) return;
        if (!res.success) { setAudPosts({ loading: false, error: true, items: mine }); return; }
        for (const it of res.items as any[]) if (it.userId === detailsOpenId) mine.push(it);
        setAudPosts({ loading: !!res.next, error: false, items: [...mine] });
        if (!res.next) break;
        cursor = res.next;
      }
      if (!off) setAudPosts((v) => ({ ...v, loading: false }));
    })();
    return () => { off = true; };
  }, [audList, detailsOpenId, audPostsKey]);

  // Points-adjustment modal state
  const [selectedUserForPoints, setSelectedUserForPoints] = useState<User | null>(null);
  const [pointsInput, setPointsInput] = useState('');
  const [pointsReason, setPointsReason] = useState('');

  // Content browser (posts / reels / videos / stories / instants, admin-wide — not scoped to who the admin follows)
  const [contentType, setContentType] = useState<'posts' | 'reels' | 'videos' | 'stories' | 'instants'>('posts');
  const pinnedNow = usePinnedFeedItems();
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [contentItems, setContentItems] = useState<any[]>([]);
  const [loadingContent, setLoadingContent] = useState(false);
  // paging: the real total, where the next page starts, and a guard so a slow answer for "posts" can not land on the "reels" list
  const [contentTotal, setContentTotal] = useState<number | null>(null);
  const [contentNext, setContentNext] = useState<{ at: string; id: string } | null>(null);
  const [loadingMoreContent, setLoadingMoreContent] = useState(false);
  const contentRequest = useRef(0);
  const contentSentinel = useRef<HTMLDivElement | null>(null);
  const [deletingContentId, setDeletingContentId] = useState<string | null>(null);

  // "Apply to join us" submissions
  const [joinRequests, setJoinRequests] = useState<TeamApplication[]>([]);
  const [loadingJoinRequests, setLoadingJoinRequests] = useState(false);

  // SparkX (IIT Bombay Techfest) team registrations
  const [sparkxRequests, setSparkxRequests] = useState<SparkXApplication[]>([]);
  const [loadingSparkxRequests, setLoadingSparkxRequests] = useState(false);
  const [selectedSparkxIds, setSelectedSparkxIds] = useState<Set<string>>(new Set());
  // Defaults to the standing SparkX interview Zoom room so the admin doesn't have
  // to re-type the same meeting details for every batch — still fully editable
  // per-invite (e.g. to change just the date/time) before sending.
  const [meetingForm, setMeetingForm] = useState({
    topic: 'NOOB',
    time: 'Sep 28, 2026 02:30 PM Mumbai, Kolkata, New Delhi',
    zoomLink: 'https://us05web.zoom.us/j/89253144144?pwd=ODdC9BWC4pjusv0qDFEmwDhbGzA4ug.1',
    meetingId: '892 5314 4144',
    passcode: 'tV4GCx'
  });
  const [sendingMeetingInvite, setSendingMeetingInvite] = useState(false);
  const meetingFormRef = useRef<HTMLDivElement | null>(null);

  // Platform-wide toggles: pause sign-ups, whole-app maintenance lock, shop orders
  const [signupsEnabled, setSignupsEnabled] = useState(true);
  const [maintenanceEnabled, setMaintenanceEnabled] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [storeOrdersEnabled, setStoreOrdersEnabled] = useState(true);
  const [noobAiMaintenance, setNoobAiMaintenance] = useState(false);
  const [sparkxOpen, setSparkxOpen] = useState(true);
  const [joinTeamOpen, setJoinTeamOpen] = useState(true);
  const [liveLoungeMaintenance, setLiveLoungeMaintenance] = useState(false);
  const [liveLoungeMaintenanceMessage, setLiveLoungeMaintenanceMessage] = useState('');
  const [noobRoomsEnabled, setNoobRoomsEnabled] = useState(true);
  const [musicPageHidden, setMusicPageHidden] = useState(false);
  const [noobRoomsDisabledMessage, setNoobRoomsDisabledMessage] = useState('');
  // Explore pins (main admin): userId -> when it was pinned. Pinned accounts come first in Explore, newest on top.
  const [explorePins, setExplorePins] = useState<Record<string, string>>({});
  const [pinBusyId, setPinBusyId] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [loadingSettings, setLoadingSettings] = useState(false);

  // NOOB Live Lounge coupons (Platform tab)
  const [liveLoungeCoupons, setLiveLoungeCoupons] = useState<LiveLoungeCoupon[]>([]);
  const [loadingLoungeCoupons, setLoadingLoungeCoupons] = useState(false);
  const [loungeGenerateCount, setLoungeGenerateCount] = useState('1');
  const [generatingLoungeCoupons, setGeneratingLoungeCoupons] = useState(false);
  const [justGeneratedCodes, setJustGeneratedCodes] = useState<string[]>([]);

  // Shareable links: the app itself and the "apply to join us" form (Platform tab); each account's profile link
  // is copied from its own row in Account Moderation.
  const [copiedLinkKey, setCopiedLinkKey] = useState<string | null>(null);
  const baseUrl = `${siteOrigin()}/`;
  const appLink = siteOrigin();
  const joinTeamLink = `${baseUrl}?join=team`;
  const profileLinkFor = (username: string) => `${baseUrl}?profile=${encodeURIComponent(username)}`;

  const copyLink = async (key: string, url: string) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLinkKey(key);
      setTimeout(() => setCopiedLinkKey((k) => (k === key ? null : k)), 2000);
    } catch {
      // clipboard blocked — nothing more to do
    }
  };

  const shareLink = async (key: string, title: string, url: string) => {
    if (!url) return;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // cancelled — not an error
        return;
      }
    }
    copyLink(key, url);
  };

  useEffect(() => {
    if (canOpenAccounts) loadUsers(); else setLoading(false);
    if (canHandleReports) loadReports();
    if (main) {
      loadStaff();
      loadJoinRequests();
      loadSparkxRequests();
      loadAccountRequests();
      loadAiFeedback();
      void fetchAdminAppSuggestions('open').then((r) => { if (r.success) setSuggestionOpenCount(r.items.length); });
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'activity' && main) loadAudit();
    if (activeTab === 'content' && main) loadContent(contentType);
    if (activeTab === 'noobAi' && main) loadAiFeedback();
    if (activeTab === 'joinRequests' && main) loadJoinRequests();
    if (activeTab === 'sparkxRequests' && main) loadSparkxRequests();
    if (activeTab === 'accountRequests' && main) loadAccountRequests();
    if (activeTab === 'settings' && main) { loadSettings(); loadLiveLoungeCoupons(); }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'content' && main) loadContent(contentType);
  }, [contentType]);

  const loadContent = async (type: 'posts' | 'reels' | 'videos' | 'stories' | 'instants') => {
    const ticket = ++contentRequest.current;
    setLoadingContent(true);
    setLoadingMoreContent(false);
    setContentItems([]);
    setContentTotal(null);
    setContentNext(null);
    refreshPinnedFeed(true);
    const res = await fetchAdminContentPage(type, null);
    if (ticket !== contentRequest.current) return;
    if (res.success) { setContentItems(res.items); setContentTotal(res.total); setContentNext(res.next); }
    else setStatusMessage({ text: res.error || 'Could not load content.', type: 'error' });
    setLoadingContent(false);
  };

  // the next page (the Load more button, and automatically when the end of the list scrolls into view)
  const loadMoreContent = async () => {
    if (!contentNext || loadingMoreContent || loadingContent) return;
    const ticket = contentRequest.current;
    setLoadingMoreContent(true);
    const res = await fetchAdminContentPage(contentType, contentNext);
    if (ticket !== contentRequest.current) return;
    if (res.success) {
      setContentItems((prev) => { const seen = new Set(prev.map((x) => x.id)); return [...prev, ...res.items.filter((x) => !seen.has(x.id))]; });
      setContentNext(res.next);
      if (res.total !== null) setContentTotal(res.total);
    } else setStatusMessage({ text: res.error || 'Could not load more.', type: 'error' });
    setLoadingMoreContent(false);
  };

  useEffect(() => {
    const el = contentSentinel.current;
    if (!el || !contentNext || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) loadMoreContent(); }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [contentNext, loadingMoreContent, loadingContent, contentType, contentItems.length]);

  // What can be pinned to the Feed page: posts, reels and videos (stories vanish after a day and instants are private photos).
  const pinKindOf = (): 'post' | 'reel' | 'video' | null => (contentType === 'posts' ? 'post' : contentType === 'reels' ? 'reel' : contentType === 'videos' ? 'video' : null);
  const handleToggleFeedPin = async (item: any) => {
    const kind = pinKindOf();
    if (!kind) return;
    setPinningId(item.id);
    const res = await toggleFeedPin(kind, item.id);
    setStatusMessage(
      res.success
        ? { text: res.pinned ? 'Pinned to the top of the Feed.' : 'Unpinned from the Feed.', type: 'success' }
        : { text: res.error || 'Could not change the pin.', type: 'error' }
    );
    setPinningId(null);
  };

  const loadJoinRequests = async () => {
    setLoadingJoinRequests(true);
    const res = await fetchAdminTeamApplications();
    if (res.success) setJoinRequests(res.applications);
    else setStatusMessage({ text: res.error || 'Could not load applications.', type: 'error' });
    setLoadingJoinRequests(false);
  };

  const loadSparkxRequests = async () => {
    setLoadingSparkxRequests(true);
    const res = await fetchAdminSparkXApplications();
    if (res.success) setSparkxRequests(res.applications);
    else setStatusMessage({ text: res.error || 'Could not load applications.', type: 'error' });
    setLoadingSparkxRequests(false);
  };

  const loadAccountRequests = async () => {
    setLoadingAccountRequests(true);
    const res = await fetchAdminActionRequests();
    if (res.success) setAccountRequests(res.requests);
    else setStatusMessage({ text: res.error || 'Could not load the approval queue.', type: 'error' });
    setLoadingAccountRequests(false);
  };

  const requestActionLabel = (a: 'suspend' | 'unsuspend' | 'delete') => (a === 'delete' ? 'delete' : a === 'unsuspend' ? 'restore' : 'suspend');

  const handleResolveAccountRequest = async (request: AccountActionRequest, approve: boolean) => {
    if (approve && request.action === 'delete') {
      // deleting still needs the main admin's own password, even when it's really a delegate's request
      setDeleteTarget({ kind: 'request', request });
      return;
    }
    setResolvingRequestId(request.id);
    const res = await resolveAdminActionRequest(request.id, approve);
    if (res.success) {
      setStatusMessage({ text: approve ? `${requestActionLabel(request.action)} approved for @${request.target.username}.` : 'Request declined.', type: 'success' });
      loadAccountRequests();
      if (approve) loadUsers();
    } else {
      setStatusMessage({ text: res.error || 'Could not resolve this request.', type: 'error' });
    }
    setResolvingRequestId(null);
  };

  const loadSettings = async () => {
    setLoadingSettings(true);
    const [s, shop] = await Promise.all([fetchPublicPlatformSettings(), fetchSettings()]);
    setSignupsEnabled(s.signupsEnabled);
    setMaintenanceEnabled(s.maintenanceEnabled);
    setMaintenanceMessage(s.maintenanceMessage);
    setNoobAiMaintenance(!!s.noobAiMaintenance);
    setSparkxOpen(s.sparkxOpen !== false);
    setJoinTeamOpen(s.joinTeamOpen !== false);
    setLiveLoungeMaintenance(!!s.liveLoungeMaintenance);
    setLiveLoungeMaintenanceMessage(s.liveLoungeMaintenanceMessage || '');
    setNoobRoomsEnabled(s.noobRoomsEnabled !== false);
    setMusicPageHidden(s.musicPageHidden === true);
    setNoobRoomsDisabledMessage(s.noobRoomsDisabledMessage || '');
    setStoreOrdersEnabled(shop.storeEnabled);
    setLoadingSettings(false);
  };

  const loadLiveLoungeCoupons = async () => {
    setLoadingLoungeCoupons(true);
    const res = await adminFetchLiveLoungeCoupons();
    if (res.success) setLiveLoungeCoupons(res.coupons);
    setLoadingLoungeCoupons(false);
  };

  const handleGenerateLoungeCoupons = async () => {
    const count = Math.min(100, Math.max(1, Math.floor(Number(loungeGenerateCount)) || 1));
    setGeneratingLoungeCoupons(true);
    setJustGeneratedCodes([]);
    try {
      const res = await adminGenerateLiveLoungeCoupons(count);
      if (res.success) {
        setJustGeneratedCodes(res.codes);
        loadLiveLoungeCoupons();
      } else {
        setStatusMessage({ text: res.error || 'Could not generate coupons.', type: 'error' });
      }
    } finally {
      setGeneratingLoungeCoupons(false);
    }
  };

  const handleToggleStoreOrders = async () => {
    setSavingSettings(true);
    try {
      const next = !storeOrdersEnabled;
      await updateSettings({ storeEnabled: next });
      setStoreOrdersEnabled(next);
    } catch (err: any) {
      setStatusMessage({ text: err?.message || 'Could not save.', type: 'error' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleReviewJoinRequest = async (id: string, status: 'accepted' | 'declined') => {
    const res = await adminReviewTeamApplication(id, status);
    if (res.success) {
      setStatusMessage({ text: `Application ${status}.`, type: 'success' });
      loadJoinRequests();
    } else {
      setStatusMessage({ text: res.error || 'Could not update this application.', type: 'error' });
    }
  };

  const handleReviewSparkxRequest = async (id: string, status: 'accepted' | 'declined') => {
    const res = await adminReviewSparkXApplication(id, status);
    if (res.success) {
      setStatusMessage({ text: `Application ${status}. An email is on its way to the applicant.`, type: 'success' });
      loadSparkxRequests();
      void notifySparkxReview(id, status);
    } else {
      setStatusMessage({ text: res.error || 'Could not update this application.', type: 'error' });
    }
  };

  const toggleSparkxSelection = (id: string) => {
    setSelectedSparkxIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  // Per-candidate "Invite" button: selects just this one applicant and jumps
  // to the (already default-filled) meeting form, instead of making the
  // admin hunt for the checkbox and scroll up themselves.
  const handleInviteOne = (id: string) => {
    setSelectedSparkxIds(new Set([id]));
    setTimeout(() => meetingFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const handleSendMeetingInvite = async () => {
    if (selectedSparkxIds.size === 0 || !meetingForm.time.trim() || !meetingForm.zoomLink.trim()) return;
    setSendingMeetingInvite(true);
    const res = await sendSparkxMeetingInvite({
      applicationIds: Array.from(selectedSparkxIds),
      topic: meetingForm.topic.trim() || 'NOOB',
      time: meetingForm.time.trim(),
      zoomLink: meetingForm.zoomLink.trim(),
      meetingId: meetingForm.meetingId.trim(),
      passcode: meetingForm.passcode.trim()
    });
    setSendingMeetingInvite(false);
    if (res.success) {
      setStatusMessage({
        text: `Meeting invite sent to ${res.sent} applicant${res.sent === 1 ? '' : 's'}.${res.failed ? ` ${res.failed} could not be emailed (no address on file).` : ''}`,
        type: 'success'
      });
      setSelectedSparkxIds(new Set());
      loadSparkxRequests();
    } else {
      setStatusMessage({ text: res.error || 'Could not send the meeting invite.', type: 'error' });
    }
  };

  const handleDeleteContent = async (item: any) => {
    if (!confirm('Permanently remove this?')) return;
    setDeletingContentId(item.id);
    const ok =
      contentType === 'posts' ? await deletePost(item.id)
      : contentType === 'reels' ? await deleteReel(item.id)
      : contentType === 'videos' ? await deleteLongVideo(item.id)
      : await deleteStory(item.id);
    if (ok) { setContentItems((prev) => prev.filter((x) => x.id !== item.id)); setContentTotal((n) => (n === null ? n : Math.max(0, n - 1))); }
    else setStatusMessage({ text: 'Could not remove this.', type: 'error' });
    setDeletingContentId(null);
  };

  const handleToggleSignups = async () => {
    setSavingSettings(true);
    const res = await adminSetPlatformSettings({ signupsEnabled: !signupsEnabled });
    if (res.success && res.settings) setSignupsEnabled(res.settings.signupsEnabled);
    else setStatusMessage({ text: res.error || 'Could not save.', type: 'error' });
    setSavingSettings(false);
  };

  const handleToggleMaintenance = async () => {
    setSavingSettings(true);
    const res = await adminSetPlatformSettings({ maintenanceEnabled: !maintenanceEnabled });
    if (res.success && res.settings) setMaintenanceEnabled(res.settings.maintenanceEnabled);
    else setStatusMessage({ text: res.error || 'Could not save.', type: 'error' });
    setSavingSettings(false);
  };

  const handleToggleSparkx = async () => {
    setSavingSettings(true);
    const res = await adminSetPlatformSettings({ sparkxOpen: !sparkxOpen });
    if (res.success && res.settings) setSparkxOpen(res.settings.sparkxOpen !== false);
    else setStatusMessage({ text: res.error || 'Could not save.', type: 'error' });
    setSavingSettings(false);
  };

  const handleToggleJoinTeam = async () => {
    setSavingSettings(true);
    const res = await adminSetPlatformSettings({ joinTeamOpen: !joinTeamOpen });
    if (res.success && res.settings) setJoinTeamOpen(res.settings.joinTeamOpen !== false);
    else setStatusMessage({ text: res.error || 'Could not save.', type: 'error' });
    setSavingSettings(false);
  };

  const pinsToMap = (pins: { userId: string; pinnedAt: string }[]) => Object.fromEntries(pins.map((x) => [x.userId, x.pinnedAt]));
  const handleTogglePin = async (user: User) => {
    const pinned = !!explorePins[user.id];
    setPinBusyId(user.id);
    const res = await adminSetExplorePin(user.id, !pinned);
    if (res.success && res.pins) {
      setExplorePins(pinsToMap(res.pins));
      setStatusMessage({ text: pinned ? `@${user.username} unpinned from Explore.` : `@${user.username} is now first in Explore.`, type: 'success' });
    } else {
      setStatusMessage({ text: res.error || 'Could not update the pin.', type: 'error' });
    }
    setPinBusyId(null);
  };

  const handleToggleNoobAiMaintenance = async () => {
    setSavingSettings(true);
    const res = await adminSetPlatformSettings({ noobAiMaintenance: !noobAiMaintenance });
    if (res.success && res.settings) setNoobAiMaintenance(!!res.settings.noobAiMaintenance);
    else setStatusMessage({ text: res.error || 'Could not save.', type: 'error' });
    setSavingSettings(false);
  };

  const handleSaveMaintenanceMessage = async () => {
    setSavingSettings(true);
    const res = await adminSetPlatformSettings({ maintenanceMessage });
    if (res.success) setStatusMessage({ text: 'Maintenance message saved.', type: 'success' });
    else setStatusMessage({ text: res.error || 'Could not save.', type: 'error' });
    setSavingSettings(false);
  };

  const handleToggleLiveLoungeMaintenance = async () => {
    setSavingSettings(true);
    const res = await adminSetPlatformSettings({ liveLoungeMaintenance: !liveLoungeMaintenance });
    if (res.success && res.settings) setLiveLoungeMaintenance(!!res.settings.liveLoungeMaintenance);
    else setStatusMessage({ text: res.error || 'Could not save.', type: 'error' });
    setSavingSettings(false);
  };

  const handleSaveLiveLoungeMaintenanceMessage = async () => {
    setSavingSettings(true);
    const res = await adminSetPlatformSettings({ liveLoungeMaintenanceMessage });
    if (res.success) setStatusMessage({ text: 'Live Lounge lock message saved.', type: 'success' });
    else setStatusMessage({ text: res.error || 'Could not save.', type: 'error' });
    setSavingSettings(false);
  };

  const handleToggleNoobRoomsEnabled = async () => {
    setSavingSettings(true);
    const res = await adminSetPlatformSettings({ noobRoomsEnabled: !noobRoomsEnabled });
    if (res.success && res.settings) setNoobRoomsEnabled(res.settings.noobRoomsEnabled !== false);
    else setStatusMessage({ text: res.error || 'Could not save.', type: 'error' });
    setSavingSettings(false);
  };

  const handleToggleMusicPageHidden = async () => {
    setSavingSettings(true);
    const res = await adminSetMusicPageHidden(!musicPageHidden);
    if (res.success && res.settings) {
      setMusicPageHidden(res.settings.musicPageHidden === true);
      setStatusMessage({ text: res.settings.musicPageHidden === true ? 'The Music page is hidden for everyone.' : 'The Music page is back for everyone.', type: 'success' });
    } else setStatusMessage({ text: res.error || 'Could not save.', type: 'error' });
    setSavingSettings(false);
  };

  const handleSaveNoobRoomsDisabledMessage = async () => {
    setSavingSettings(true);
    const res = await adminSetPlatformSettings({ noobRoomsDisabledMessage });
    if (res.success) setStatusMessage({ text: 'NOOB Rooms off-message saved.', type: 'success' });
    else setStatusMessage({ text: res.error || 'Could not save.', type: 'error' });
    setSavingSettings(false);
  };

  const loadStaff = async () => {
    setLoadingStaff(true);
    const res = await fetchAdminStaff();
    if (res.success) setStaffList(res.staff);
    else setStatusMessage({ text: res.error || 'Could not load the admin team.', type: 'error' });
    setLoadingStaff(false);
  };

  const loadAudit = async () => {
    setLoadingAudit(true);
    const res = await fetchAdminAudit(200);
    if (res.success) setAuditEntries(res.entries);
    else setStatusMessage({ text: res.error || 'Could not load the activity log.', type: 'error' });
    setLoadingAudit(false);
  };

  const openStaffEditor = (
    who: { userId: string; username: string; displayName?: string; avatar?: string },
    current: string[] = [],
    existing: boolean = current.length > 0
  ) => {
    setStaffEditor({ ...who, existing });
    setEditorPerms(current);
  };

  // From an account's row: make this person an admin (every power ticked, untick what they shouldn't have),
  // or change the access they already have. Many people can be admins at the same time.
  const openAdminAccessFor = (user: User) => {
    const member = staffList.find((m) => m.userId === user.id);
    openStaffEditor(
      { userId: user.id, username: user.username, displayName: user.displayName, avatar: user.avatar },
      member ? member.permissions : ADMIN_PERMISSIONS.map((p) => p.key),
      !!member
    );
  };

  // Content browser: the post / reel / story shown full size
  const [contentPreview, setContentPreview] = useState<{ item: any; index: number } | null>(null);
  const mediaOf = (item: any): { url: string; type: string; poster?: string }[] =>
    contentType === 'posts'
      ? (item.slides || []).map((s: any) => ({ url: s.mediaUrl, type: s.mediaType }))
      : contentType === 'reels' || contentType === 'videos'
        ? [{ url: item.videoUrl, type: 'video', poster: item.thumbnailUrl }]
        : [{ url: item.mediaUrl, type: item.mediaType || 'image' }];

  const togglePerm = (key: string) =>
    setEditorPerms((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));

  const saveStaff = async (permissions: string[] = editorPerms) => {
    if (!staffEditor) return;
    if (permissions.length === 0 && !staffEditor.existing) {
      setStatusMessage({ text: 'Tick at least one thing this person is allowed to do.', type: 'error' });
      return;
    }
    try {
      setSavingStaff(true);
      const res = await setAdminPermissions(staffEditor.userId, permissions);
      if (res.success) {
        setStatusMessage({ text: res.message || 'Admin access updated.', type: 'success' });
        setStaffEditor(null);
        setStaffSearch('');
        await Promise.all([loadStaff(), canOpenAccounts ? loadUsers() : Promise.resolve()]);
      } else {
        setStatusMessage({ text: res.error || 'Could not change admin access.', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err?.message || 'Error communicating with server.', type: 'error' });
    } finally {
      setSavingStaff(false);
    }
  };

  const removeStaffAccess = async (member: AdminStaffMember) => {
    if (!confirm(`Remove ALL admin access from @${member.username}? They will no longer see the Admin Control Panel.`)) return;
    try {
      setSavingStaff(true);
      const res = await setAdminPermissions(member.userId, []);
      if (res.success) {
        setStatusMessage({ text: res.message || `@${member.username} no longer has admin access.`, type: 'success' });
        await Promise.all([loadStaff(), canOpenAccounts ? loadUsers() : Promise.resolve()]);
      } else {
        setStatusMessage({ text: res.error || 'Could not remove admin access.', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err?.message || 'Error communicating with server.', type: 'error' });
    } finally {
      setSavingStaff(false);
    }
  };

  const loadUsers = async () => {
    try {
      setLoading(true);
      const [res, pins] = await Promise.all([fetchAdminUsersList(), main ? fetchAdminExplorePins() : Promise.resolve([])]);
      setExplorePins(pinsToMap(pins));
      if (res.success && res.users) {
        setUsersList(res.users);
      } else if (!res.success) {
        setStatusMessage({ text: res.error || 'Failed to load user accounts', type: 'error' });
      }
    } catch (e: any) {
      console.error('Error loading admin users:', e);
      setStatusMessage({ text: 'Failed to load user accounts', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const loadReports = async () => {
    try {
      setLoadingReports(true);
      const res = await fetchAdminReports();
      if (res.success && res.reports) {
        setReportsList(res.reports);
      }
    } catch (e: any) {
      console.error('Error loading reports:', e);
    } finally {
      setLoadingReports(false);
    }
  };

  const handleReportAction = async (reportId: string, action: 'resolved' | 'dismissed', suspend: boolean = false) => {
    try {
      setActionLoading(reportId);
      const res = await takeAdminReportAction(reportId, action, suspend);
      if (res.success) {
        setStatusMessage({
          text: suspend ? 'Offender account suspended and report resolved.' : `Report marked as ${action}.`,
          type: 'success'
        });
        await Promise.all([loadReports(), loadUsers()]);
      } else {
        setStatusMessage({ text: res.error || 'Failed to update report status', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err?.message || 'Error updating report', type: 'error' });
    } finally {
      setActionLoading(null);
    }
  };

  const loadAiFeedback = async () => {
    try {
      setLoadingAiFeedback(true);
      const res = await fetchNoobAiFeedback();
      if (res.success) setAiFeedbackList(res.items);
    } catch (e) {
      console.error('Error loading NOOB AI feedback:', e);
    } finally {
      setLoadingAiFeedback(false);
    }
  };

  const handleReplyAiFeedback = async (id: string) => {
    const reply = (aiFeedbackReplyDrafts[id] || '').trim();
    if (!reply) return;
    setAiFeedbackBusyId(id);
    const res = await replyNoobAiFeedback(id, reply);
    if (res.success) {
      setAiFeedbackReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      setStatusMessage({ text: 'Reply sent — they\'ll get a notification.', type: 'success' });
      await loadAiFeedback();
    } else {
      setStatusMessage({ text: res.error || 'Could not send that reply.', type: 'error' });
    }
    setAiFeedbackBusyId(null);
  };

  const handleCloseAiFeedback = async (id: string) => {
    setAiFeedbackBusyId(id);
    const res = await closeNoobAiFeedback(id);
    if (res.success) await loadAiFeedback();
    else setStatusMessage({ text: res.error || 'Could not close that.', type: 'error' });
    setAiFeedbackBusyId(null);
  };

  const handleToggleSuspend = async (targetUser: User, shouldSuspend: boolean, reason?: string) => {
    try {
      setActionLoading(targetUser.id);
      const res = await suspendUserAccount({
        targetUserId: targetUser.id,
        reason: shouldSuspend ? reason || suspendReason : undefined,
        suspend: shouldSuspend
      });

      if (res.success) {
        setStatusMessage({
          text: res.message || `Account @${targetUser.username} has been ${shouldSuspend ? 'suspended' : 'unsuspended'}.`,
          type: 'success'
        });
        setSelectedUserForSuspend(null);
        await loadUsers();
      } else {
        setStatusMessage({ text: res.error || 'Failed to update account status.', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err?.message || 'Error communicating with server.', type: 'error' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeletePasswordError('');
    try {
      if (deleteTarget.kind === 'single') {
        const res = await deleteUserAccount(deleteTarget.user.id, deletePassword);
        if (!res.success) { setDeletePasswordError(res.error || 'Could not delete this account.'); return; }
        setStatusMessage({ text: res.pending ? (res.message || 'Your request has been sent for approval.') : (res.message || `Account @${deleteTarget.user.username} has been permanently deleted.`), type: 'success' });
        await loadUsers();
      } else if (deleteTarget.kind === 'bulk') {
        const res = await bulkDeleteUserAccounts(deleteTarget.ids, deletePassword);
        if (!res.success) { setDeletePasswordError(res.error || 'Could not delete these accounts.'); return; }
        setStatusMessage({ text: res.message || `${res.deletedCount || 0} accounts deleted.`, type: 'success' });
        setSelectedUserIds(new Set());
        await loadUsers();
      } else {
        const res = await resolveAdminActionRequest(deleteTarget.request.id, true, deletePassword);
        if (!res.success) { setDeletePasswordError(res.error || 'Could not approve this delete.'); return; }
        setStatusMessage({ text: res.message || `@${deleteTarget.request.target.username} deleted.`, type: 'success' });
        await Promise.all([loadUsers(), loadAccountRequests()]);
      }
      setDeleteTarget(null);
      setDeletePassword('');
    } catch (err: any) {
      setDeletePasswordError(err?.message || 'Error communicating with server.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const toggleUserSelected = (id: string) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleAdjustPoints = async (targetUser: User, setTo: number) => {
    try {
      setActionLoading(targetUser.id);
      const res = await adjustUserPoints(targetUser.id, { setTo, reason: pointsReason.trim() || undefined });
      if (res.success) {
        setStatusMessage({ text: res.message || `@${targetUser.username}'s balance updated.`, type: 'success' });
        setSelectedUserForPoints(null);
        setPointsInput('');
        setPointsReason('');
        await loadUsers();
      } else {
        setStatusMessage({ text: res.error || 'Failed to adjust balance.', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err?.message || 'Error communicating with server.', type: 'error' });
    } finally {
      setActionLoading(null);
    }
  };

  // Give (or take away) the verified badge. The person is told by notification, and for a new badge by e-mail too.
  const handleSetVerification = async (target: User, verified: boolean) => {
    if (!verified && !confirm(`Remove the verified badge from @${target.username}?`)) return;
    setActionLoading(target.id);
    const res = await adminSetVerification(target.id, verified);
    setActionLoading(null);
    if (res.success) {
      setStatusMessage({ text: res.message || (verified ? 'Verified.' : 'Badge removed.'), type: 'success' });
      setSelectedUserForDetails((cur) => (cur && cur.id === target.id ? { ...cur, isVerified: verified, verificationTier: verified ? 'premium' : undefined } : cur));
      void loadUsers();
    } else {
      setStatusMessage({ text: res.error || 'Could not change the badge.', type: 'error' });
    }
  };

  // Start (or end) a NOOB Pro subscription for someone, free, like the verified badge. The person is told by notification.
  const [proTierPick, setProTierPick] = useState('pro');
  const [proDaysPick, setProDaysPick] = useState('30');
  const handleSetPro = async (target: User, tier: string | null) => {
    if (!tier && !confirm(`End the NOOB Pro subscription of @${target.username}?`)) return;
    setActionLoading(target.id);
    const res = await adminSetPro(target.id, tier, Math.max(1, Math.min(3650, Math.floor(Number(proDaysPick)) || 30)));
    setActionLoading(null);
    if (res.success) {
      setStatusMessage({ text: res.message || (tier ? 'Subscription started.' : 'Subscription ended.'), type: 'success' });
      setSelectedUserForDetails((cur) => (cur && cur.id === target.id ? { ...cur, proTier: tier || undefined, proRenewsAt: res.proRenewsAt } : cur));
      void loadUsers();
    } else {
      setStatusMessage({ text: res.error || 'Could not change the subscription.', type: 'error' });
    }
  };

  // Change the type of an account (public / private / business). The person is NOT told: no notification, no e-mail.
  const handleSetAccountType = async (target: User, type: 'public' | 'private' | 'business') => {
    if ((target.accountType || 'public') === type) return;
    if (!confirm(`Change @${target.username} from ${target.accountType || 'public'} to ${type}?

They will not be told.`)) return;
    setActionLoading(target.id);
    const res = await adminSetAccountType(target.id, type);
    setActionLoading(null);
    if (res.success) {
      setStatusMessage({ text: res.message || 'Account type changed.', type: 'success' });
      setSelectedUserForDetails((cur) => (cur && cur.id === target.id ? { ...cur, accountType: type, isBusiness: type === 'business' } : cur));
      void loadUsers();
    } else {
      setStatusMessage({ text: res.error || 'Could not change the account type.', type: 'error' });
    }
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifMessage.trim()) {
      setStatusMessage({ text: 'Please enter both a title and message.', type: 'error' });
      return;
    }

    if (notifTargetType === 'specific' && !notifTargetUsername.trim()) {
      setStatusMessage({ text: 'Please specify the target username.', type: 'error' });
      return;
    }

    try {
      setIsSendingNotif(true);
      const target = notifTargetType === 'all' ? 'all' : notifTargetUsername.trim();
      const res = await sendAdminNotification({
        target,
        title: notifTitle.trim(),
        message: notifMessage.trim()
      });

      if (res.success) {
        setStatusMessage({
          text: res.message || 'Notification dispatched successfully!',
          type: 'success'
        });
        setNotifTitle('');
        setNotifMessage('');
        setNotifTargetUsername('');
      } else {
        setStatusMessage({ text: res.error || 'Failed to dispatch notification.', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err?.message || 'Network error while dispatching notification.', type: 'error' });
    } finally {
      setIsSendingNotif(false);
    }
  };

  const calculateAge = (dob?: string): string => {
    if (!dob) return 'Not provided';
    const birth = new Date(dob);
    if (isNaN(birth.getTime())) return 'Not provided';
    const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    const monthDiff = now.getMonth() - birth.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < birth.getDate())) age--;
    return `${age} years old`;
  };

  const filteredUsers = usersList.filter(
    (u) =>
      (!suspendedOnlyFilter || u.isSuspended) &&
      (notifFilter === 'all' || (notifFilter === 'on' ? !!u.pushEnabled : !u.pushEnabled)) &&
      (u.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.displayName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.email?.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const suspendedCount = usersList.filter((u) => u.isSuspended).length;
  const notifOnCount = usersList.filter((u) => u.pushEnabled).length;
  const pushKindLabel = (k?: string) => ({ chrome: 'Chrome / Android', apple: 'iPhone / Safari', firefox: 'Firefox', edge: 'Microsoft Edge', other: 'Other browser' } as Record<string, string>)[k || ''] || '';

  return (
    <div
      id="admin-control-modal-backdrop"
      className={
        fullPage
          ? 'fixed inset-0 z-50 bg-black flex items-center justify-center'
          : 'fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200'
      }
    >
      <div
        className={
          fullPage
            ? 'w-full h-full bg-zinc-950 flex flex-col'
            : 'w-full max-w-2xl bg-zinc-950 border border-noob/40 rounded-3xl overflow-hidden shadow-[0_0_50px_rgba(255,255,255,0.15)] flex flex-col max-h-[90vh]'
        }
      >
        {/* Modal Header */}
        {phone ? (
          <PhoneTopBar home={phoneView === 'home'} title={phoneTitle} subtitle={`@${currentUser.username} · ${main ? 'Master admin' : 'Admin team'}`} onBack={() => setPhoneView('home')} fullPage={!!fullPage} onClose={onClose} onUseAsUser={onUseAsUser} onLogout={onLogout} />
        ) : (
        <>
        <div className="p-3 sm:p-5 bg-gradient-to-r from-zinc-900 via-zinc-950 to-zinc-900 border-b border-zinc-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-[24%] overflow-hidden border-2 border-noob shadow-[0_0_12px_rgba(255,255,255,0.4)] bg-black p-0.5">
              <img src="/noob-logo-circle.png" alt="NOOB Logo" className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-base sm:text-lg font-black text-white tracking-tight truncate">NOOB Admin<span className="hidden sm:inline"> Control Panel</span></h2>
                <VerifiedBadge size="sm" />
              </div>
              <p className="text-xs text-zinc-400" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><span className="hidden sm:inline">{main ? 'Master Platform Overseer' : 'Admin Team Member'} • Logged in as </span>@{currentUser.username}<span className="sm:hidden"> • {main ? 'Master admin' : 'Team'}</span></p>
            </div>
          </div>

          {fullPage ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={onUseAsUser}
                aria-label="Use as User"
                title="Browse NOOB exactly as a normal member sees it — switch back anytime from the computer icon on your profile page"
                className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-noob/20 hover:border-noob/40 border border-transparent text-zinc-400 hover:text-noob transition-colors cursor-pointer flex items-center gap-2 text-xs font-bold"
              >
                <UserCircle className="w-4 h-4" /> <span className="hidden sm:inline">Use as User</span>
              </button>
              <button
                onClick={onLogout}
                aria-label="Log Out"
                className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-red-950 text-zinc-400 hover:text-red-400 transition-colors cursor-pointer flex items-center gap-2 text-xs font-bold"
              >
                <LogOut className="w-4 h-4" /> <span className="hidden sm:inline">Log Out</span>
              </button>
            </div>
          ) : (
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
        </>
        )}

        {/* Status Toast */}
        {statusMessage && (
          <div
            className={`px-4 py-2.5 text-xs font-bold flex items-center justify-between ${
              statusMessage.type === 'success'
                ? 'bg-noob/15 text-noob border-b border-noob/30'
                : 'bg-red-500/15 text-red-400 border-b border-red-500/30'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
            <button
              onClick={() => setStatusMessage(null)}
              className="text-zinc-400 hover:text-white text-xs underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Stats Row — each stat jumps straight to the list it's counting */}
        {!phone && (
        <div className="grid grid-cols-4 divide-x divide-zinc-800/80 bg-zinc-900/50 border-b border-zinc-800 text-center py-2.5 px-3">
          <button
            onClick={() => {
              setSuspendedOnlyFilter(false);
              setActiveTab('users');
            }}
            disabled={!canOpenAccounts}
            className="cursor-pointer disabled:cursor-default hover:bg-white/5 rounded-lg py-0.5 transition-colors"
          >
            <span className="text-[11px] text-zinc-400 block font-medium">Accounts</span>
            <span className="text-sm font-black text-white">{usersList.length}<span className="ml-1.5 text-[11px] font-bold text-emerald-400" data-testid="admin-online-now">{(Object.values(onlinePresence) as PresenceEntry[][]).filter((p) => p && p.length > 0).length} online now</span></span>
          </button>
          <button
            onClick={() => {
              setSuspendedOnlyFilter(true);
              setActiveTab('users');
            }}
            disabled={!canOpenAccounts}
            className="cursor-pointer disabled:cursor-default hover:bg-white/5 rounded-lg py-0.5 transition-colors"
          >
            <span className="text-[11px] text-zinc-400 block font-medium">Suspended</span>
            <span className="text-sm font-black text-red-400">{suspendedCount}</span>
          </button>
          <button onClick={() => setActiveTab('reports')} disabled={!canHandleReports} className="cursor-pointer disabled:cursor-default hover:bg-white/5 rounded-lg py-0.5 transition-colors">
            <span className="text-[11px] text-zinc-400 block font-medium">Reports</span>
            <span className="text-sm font-black text-amber-400">{reportsList.length}</span>
          </button>
          <button onClick={() => setActiveTab('staff')} disabled={!main} className="cursor-pointer disabled:cursor-default hover:bg-white/5 rounded-lg py-0.5 transition-colors">
            <span className="text-[11px] text-zinc-400 block font-medium">Admin Role</span>
            <span className="text-sm font-black text-noob block"><span className="sm:hidden">{main ? 'Main' : 'Team'}</span><span className="hidden sm:inline">{main ? 'Authorized' : 'Delegate'}</span></span>
          </button>
        </div>
        )}

        {/* Tab Navigation */}
        <div id="admin-tabs" className={`${phone ? 'hidden ' : ''}flex items-center gap-1.5 px-4 pt-3 border-b border-zinc-800 bg-zinc-950 overflow-x-auto scrollbar-none`}>
          {canOpenAccounts && (
            <button
              onClick={() => setActiveTab('users')} data-admin-tab="users"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'users'
                  ? 'border-noob text-noob'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Users className="w-4 h-4" /> Account Moderation ({usersList.length})
            </button>
          )}

          {canHandleReports && (
            <button
              onClick={() => setActiveTab('reports')} data-admin-tab="reports"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'reports'
                  ? 'border-amber-400 text-amber-400'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <ShieldAlert className="w-4 h-4" /> Safety Reports ({reportsList.length})
            </button>
          )}

          {canNotify && (
            <button
              onClick={() => setActiveTab('notify')} data-admin-tab="notify"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'notify'
                  ? 'border-noob text-noob'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Bell className="w-4 h-4" /> Custom Notification
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('staff')} data-admin-tab="staff"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'staff'
                  ? 'border-sky-400 text-sky-400'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-4 h-4" /> Admin Team ({staffList.length})
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('activity')} data-admin-tab="activity"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'activity'
                  ? 'border-sky-400 text-sky-400'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <History className="w-4 h-4" /> Activity Log
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('content')} data-admin-tab="content"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'content'
                  ? 'border-noob text-noob'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Image className="w-4 h-4" /> Content
            </button>
          )}

          {canManageStore && (
            <button
              onClick={() => setActiveTab('orders')} data-admin-tab="orders"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'orders'
                  ? 'border-noob text-noob'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <ClipboardList className="w-4 h-4" /> Shop Orders
            </button>
          )}

          {canManageStore && (
            <button
              onClick={() => setActiveTab('foodStall')} data-admin-tab="foodStall"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'foodStall'
                  ? 'border-noob text-noob'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <UtensilsCrossed className="w-4 h-4" /> Food Stall
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('noobAi')} data-admin-tab="noobAi"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'noobAi'
                  ? 'border-noob text-noob'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Bot className="w-4 h-4" /> NOOB AI
              {aiFeedbackList.filter((f) => f.status === 'open').length > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-black text-[10px] font-black flex items-center justify-center">
                  {aiFeedbackList.filter((f) => f.status === 'open').length}
                </span>
              )}
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('grievances')} data-admin-tab="grievances"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'grievances'
                  ? 'border-rose-400 text-rose-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Scale className="w-4 h-4" /> Grievances
              {grievanceOpenCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center">{grievanceOpenCount}</span>
              )}
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('suggestions')} data-admin-tab="suggestions"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'suggestions'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Lightbulb className="w-4 h-4" /> Suggestions
              {suggestionOpenCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-black text-[10px] font-black flex items-center justify-center">
                  {suggestionOpenCount}
                </span>
              )}
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('signIn')} data-admin-tab="signIn"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'signIn'
                  ? 'border-noob text-noob'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <KeyRound className="w-4 h-4" /> Sign-in
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('joinRequests')} data-admin-tab="joinRequests"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'joinRequests'
                  ? 'border-violet-400 text-violet-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Briefcase className="w-4 h-4" /> Join Requests ({joinRequests.filter((a) => a.status === 'pending').length})
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('sparkxRequests')} data-admin-tab="sparkxRequests"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'sparkxRequests'
                  ? 'border-orange-400 text-orange-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Rocket className="w-4 h-4" /> SparkX ({sparkxRequests.filter((a) => a.status === 'pending').length})
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('accountRequests')} data-admin-tab="accountRequests"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'accountRequests'
                  ? 'border-rose-400 text-rose-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Inbox className="w-4 h-4" /> Approvals ({accountRequests.filter((r) => r.status === 'pending').length})
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('team')} data-admin-tab="team"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'team'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Users className="w-4 h-4" /> Our Team
              {teamPendingCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-black text-[10px] font-black flex items-center justify-center">{teamPendingCount}</span>
              )}
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('analytics')} data-admin-tab="analytics"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'analytics'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <BarChart3 className="w-4 h-4" /> Analytics
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('daily')} data-admin-tab="daily"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'daily'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Trophy className="w-4 h-4" /> Daily NOOB
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('storage')} data-admin-tab="storage"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'storage'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <HardDrive className="w-4 h-4" /> Storage
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('errors')} data-admin-tab="errors"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'errors'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
              data-testid="admin-tab-errors"
            >
              <Bug className="w-4 h-4" /> Errors
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('ads')} data-admin-tab="ads"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'ads'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
              data-testid="admin-tab-ads"
            >
              <Megaphone className="w-4 h-4" /> Ads{adsPending > 0 ? ` (${adsPending})` : ''}
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('moderation')} data-admin-tab="moderation"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'moderation'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
              data-testid="admin-tab-moderation"
            >
              <ShieldAlert className="w-4 h-4" /> Moderator
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('gifts')} data-admin-tab="gifts"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'gifts'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
              data-testid="admin-tab-gifts"
            >
              <Gift className="w-4 h-4" /> Gifts
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('pages')} data-admin-tab="pages"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'pages'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
              data-testid="admin-tab-pages"
            >
              <ToggleRight className="w-4 h-4" /> Pages
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('signupSources')} data-admin-tab="signupSources"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'signupSources'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
              data-testid="admin-tab-sources"
            >
              <Megaphone className="w-4 h-4" /> Where from
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('userLogs')} data-admin-tab="userLogs"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'userLogs'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <History className="w-4 h-4" /> User logs
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('accounts')} data-admin-tab="accounts"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'accounts'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Coins className="w-4 h-4" /> Accounts
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('visitors')} data-admin-tab="visitors"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'visitors'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Globe2 className="w-4 h-4" /> Visitors
            </button>
          )}

          {main && (
            <button
              onClick={() => setShowUserData(true)}
              className="pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer border-transparent text-zinc-400 hover:text-white"
              data-testid="admin-tab-userdata"
            >
              <MapPin className="w-4 h-4" /> User's data
            </button>
          )}

          {main && (
            <button
              onClick={() => setActiveTab('settings')} data-admin-tab="settings"
              className={`pb-2.5 px-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'settings'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Settings className="w-4 h-4" /> Platform
            </button>
          )}
        </div>

        {/* Modal Body */}
        {phone && phoneView === 'home' ? (
          <div className="overflow-y-auto flex-1">
            <PhoneHome items={phoneItems} stats={{ accounts: usersList.length, suspended: suspendedCount, reports: reportsList.length, role: main ? 'Main admin' : 'Team' }} canAccounts={canOpenAccounts} canReports={canHandleReports} onOpen={openPhoneSection} onStat={(k) => { if (k === 'reports') { openPhoneSection('reports'); } else { setSuspendedOnlyFilter(k === 'suspended'); openPhoneSection('users'); } }} />
          </div>
        ) : (
        <>
        <div className={`p-4 sm:p-5 overflow-y-auto flex-1 space-y-4${phone ? ' apx-page' : ''}`}>
          {!(main || canOpenAccounts || canHandleReports || canNotify) ? (
            <div className="py-12 px-4 text-center space-y-2">
              <ShieldCheck className="w-8 h-8 text-sky-400 mx-auto" />
              <h4 className="text-sm font-bold text-white">Your admin access is active</h4>
              <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                {currentUser.adminPermissions && currentUser.adminPermissions.length > 0
                  ? `You can: ${currentUser.adminPermissions.map(permissionLabel).join(', ')}. These work directly where they happen (in the Shop, Coupons, posts, reels, stories and chats) — there is nothing more to manage in this panel.`
                  : 'You do not have any admin powers right now.'}
              </p>
            </div>
          ) : activeTab === 'users' ? (
            <div className="space-y-3">
              {/* Search bar & Refresh */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={canViewAccounts ? 'Search accounts by @username, name, or email...' : 'Search accounts by @username or name...'}
                    className="w-full bg-zinc-900 text-xs text-white pl-9 pr-3 py-2.5 rounded-xl border border-zinc-800 outline-none focus:border-noob"
                  />
                </div>
                <button
                  onClick={loadUsers}
                  className="p-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 rounded-xl border border-zinc-800 cursor-pointer"
                  title="Refresh User List"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {/* Who has notifications switched on */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 apx-chips">
                {([
                  ['all', 'Everyone', usersList.length],
                  ['on', 'Notifications on', notifOnCount],
                  ['off', 'Notifications off', usersList.length - notifOnCount]
                ] as const).map(([key, label, n]) => (
                  <button
                    key={key}
                    onClick={() => setNotifFilter(key)}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap cursor-pointer border ${
                      notifFilter === key ? 'border-noob text-noob bg-noob/10' : 'border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {key === 'on' ? <BellRing className="w-3 h-3" /> : key === 'off' ? <BellOff className="w-3 h-3" /> : <Users className="w-3 h-3" />}
                    {label} ({n})
                  </button>
                ))}
              </div>

              {suspendedOnlyFilter && (
                <button
                  onClick={() => setSuspendedOnlyFilter(false)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-500/10 border border-red-500/30 text-red-300 text-[11px] font-bold cursor-pointer"
                >
                  Showing suspended only <X className="w-3 h-3" />
                </button>
              )}

              {main && selectedUserIds.size > 0 && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-red-500/10 border border-red-500/30">
                  <span className="text-xs font-bold text-red-300">{selectedUserIds.size} selected</span>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setSelectedUserIds(new Set())} className="text-xs text-zinc-400 hover:text-white cursor-pointer px-2">
                      Clear
                    </button>
                    <button
                      onClick={() => setDeleteTarget({ kind: 'bulk', ids: Array.from(selectedUserIds) })}
                      className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete Selected
                    </button>
                  </div>
                </div>
              )}

              {/* Users List */}
              {loading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-400">
                  <Loader2 className="w-6 h-6 animate-spin text-noob" />
                  <span className="text-xs">Loading accounts database...</span>
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="py-10 text-center text-zinc-500 text-xs">
                  No accounts found matching "{searchQuery}".
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredUsers.map((user) => {
                    const isMainRow = user.username.toLowerCase() === 'noob';
                    // nobody acts on their own account, on the main admin, or (for delegates) on any other admin
                    const isSelf = user.id === currentUser.id || isMainRow || (!main && !!user.isStaff);
                    const isSuspended = Boolean(user.isSuspended);
                    const presence = onlinePresence[user.id];
                    const isOnline = !!presence?.length;
                    const onApp = !!presence?.some((p) => p.platform === 'app');
                    const onWeb = !!presence?.some((p) => p.platform === 'web');
                    // Has the real Android app, not just a browser or the website on the home screen: on it right now, or last seen on it within the last 14 days.
                    // Someone who deleted the app and now opens NOOB in a browser is last seen on the web, so the tick goes at once.
                    const hasApp = hasNativeApp({ liveOnApp: onApp, lastSeenPlatform: user.lastSeenPlatform, lastSeenAt: user.lastSeenAt });

                    return (
                      <div
                        key={user.id}
                        className={`p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-all ${
                          isSuspended
                            ? 'bg-red-950/20 border-red-500/30'
                            : 'bg-zinc-900/60 border-zinc-800/80 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {main && !isMainRow && (
                            <button
                              type="button"
                              onClick={() => toggleUserSelected(user.id)}
                              title={selectedUserIds.has(user.id) ? 'Deselect' : 'Select for bulk delete'}
                              className="p-0.5 text-zinc-500 hover:text-white cursor-pointer shrink-0"
                            >
                              {selectedUserIds.has(user.id) ? <CheckSquare className="w-4 h-4 text-red-400" /> : <Square className="w-4 h-4" />}
                            </button>
                          )}
                          <img
                            src={user.avatar || '/noob-logo-circle.png'}
                            alt={user.username}
                            className="w-10 h-10 rounded-full object-cover border border-zinc-700 shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-black text-white truncate">@{user.username}</span>
                              {user.isVerified && <VerifiedBadge size="sm" />}
                              {hasApp && <span title="Has the NOOB Android app installed" aria-label="Has the NOOB Android app installed" data-testid="app-tick" className="inline-flex items-center justify-center w-4 h-4 rounded-full ring-1 ring-white/30 shrink-0" style={{ backgroundColor: '#0095f6' }}><Check className="w-2.5 h-2.5 text-white" strokeWidth={4} /></span>}
                              {isOnline ? (
                                <span className="flex items-center gap-1 text-[10px] bg-emerald-500/15 text-emerald-400 px-2 py-0.5 rounded-full font-bold border border-emerald-500/30 shrink-0">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                  Online
                                  {onApp && <Smartphone className="w-2.5 h-2.5" />}
                                  {onWeb && <Globe2 className="w-2.5 h-2.5" />}
                                </span>
                              ) : (
                                <span className="flex items-center gap-1 text-[10px] text-zinc-500 px-1.5 py-0.5 shrink-0" title={user.lastSeenAt ? `Last seen ${formatExactDateTime(user.lastSeenAt)}` : undefined}>
                                  <span className="w-1.5 h-1.5 rounded-full bg-zinc-600" />
                                  {user.lastSeenAt ? `Last seen ${formatRelativeTime(user.lastSeenAt)}` : 'Offline'}
                                  {user.lastSeenPlatform === 'app' && <Smartphone className="w-2.5 h-2.5" />}
                                  {(user.lastSeenPlatform === 'web' || user.lastSeenPlatform === 'pwa') && <Globe2 className="w-2.5 h-2.5" />}
                                </span>
                              )}
                              {(user.deviceOs || user.approxCity || user.signupCity) && (
                                <span className="text-[10px] text-zinc-400 px-1.5 py-0.5 shrink-0 truncate max-w-[16rem]" data-testid="device-info"
                                  title={`${user.deviceOs || 'Device unknown'}${typeof user.deviceBattery === 'number' ? `, battery ${user.deviceBattery}%${user.deviceCharging ? ' (charging)' : ''}` : ''}${user.signupCity ? `, typed city: ${user.signupCity}` : ''}${user.approxCity || user.approxRegion || user.approxCountry ? `, connection: ${[user.approxCity, user.approxRegion, user.approxCountry].filter(Boolean).join(', ')}` : ''}${user.deviceInfoAt ? ` (read ${formatExactDateTime(user.deviceInfoAt)})` : ''}`}>
                                  {user.deviceOs ? `${user.deviceOs}` : ''}
                                  {(user.approxCity || user.signupCity) ? ` · 📍${user.approxCity ? [user.approxCity, user.approxRegion, countryName(user.approxCountry)].filter(Boolean).join(', ') : user.signupCity}` : ''}
                                </span>
                              )}
                              {(() => {
                                const b = batteryBadge(user);
                                if (!b) return null;
                                const tone = b.tone === 'low' ? 'bg-red-500/15 text-red-300 border-red-500/30' : b.tone === 'mid' ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : b.tone === 'ok' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-zinc-800/60 text-zinc-500 border-zinc-700/60';
                                return (
                                  <span
                                    data-testid="battery-chip"
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${tone}`}
                                    title={`Battery at their last visit: ${b.text}${user.deviceInfoAt ? ` (read ${formatExactDateTime(user.deviceInfoAt)})` : ''}`}
                                  >
                                    {`🔋 ${b.text}`}{user.deviceInfoAt && b.level !== null ? ` · ${formatRelativeTime(user.deviceInfoAt)}` : ''}
                                  </span>
                                );
                              })()}
                              {isSuspended && (
                                <span className="text-[10px] bg-red-500/20 text-red-400 px-2 py-0.5 rounded-full font-bold border border-red-500/30">
                                  Suspended
                                </span>
                              )}
                              {isMainRow ? (
                                <span className="text-[10px] bg-noob/20 text-noob px-2 py-0.5 rounded-full font-bold border border-noob/30">
                                  Primary Admin
                                </span>
                              ) : user.isStaff ? (
                                <span className="text-[10px] bg-sky-500/20 text-sky-300 px-2 py-0.5 rounded-full font-bold border border-sky-500/30">
                                  Admin Team
                                </span>
                              ) : null}
                            </div>
                            <span className="text-[11px] text-zinc-400 block truncate">
                              {user.displayName || user.email || 'NOOB Member'} • {user.followersCount || 0} followers • {(user.noobPoints || 0).toLocaleString()} noobs
                            </span>
                            {user.pushEnabled ? (
                              <span className="flex items-center gap-1 text-[10px] text-emerald-400 font-semibold" title={user.pushUpdatedAt ? `Notifications were last confirmed on ${formatExactDateTime(user.pushUpdatedAt)}` : undefined}>
                                <BellRing className="w-3 h-3 shrink-0" /> Notifications on{pushKindLabel(user.pushKind) ? ` · ${pushKindLabel(user.pushKind)}` : ''}
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-[10px] text-zinc-500 font-semibold" title="This person has not allowed notifications (or turned them off)">
                                <BellOff className="w-3 h-3 shrink-0" /> Notifications off
                              </span>
                            )}
                            {isSuspended && user.suspendedReason && (
                              <span className="text-[10px] text-red-400/80 block truncate">
                                Reason: {user.suspendedReason}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Action buttons */}
                        {phone && (<button type="button" className="apx-manage" aria-expanded={expandedUserId === user.id} onClick={() => setExpandedUserId(expandedUserId === user.id ? null : user.id)} data-testid="apx-manage">{expandedUserId === user.id ? 'Hide actions' : 'Actions'}</button>)}
                        <div className={`sm:shrink-0 flex flex-wrap items-center gap-1.5${phone ? (expandedUserId === user.id ? ' apx-actions' : ' hidden') : ''}`}>
                          <button
                            onClick={() => copyLink(`profile:${user.id}`, profileLinkFor(user.username))}
                            title={`Copy @${user.username}'s profile link`}
                            aria-label={`Copy @${user.username}'s profile link`}
                            className="px-3 py-1.5 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                          >
                            {copiedLinkKey === `profile:${user.id}` ? <Check className="w-3.5 h-3.5 text-noob" /> : <LinkIcon className="w-3.5 h-3.5" />}
                            <span className="hidden sm:inline">{copiedLinkKey === `profile:${user.id}` ? 'Copied!' : 'Share'}</span>
                          </button>
                          {main && !isMainRow && user.id !== currentUser.id && (
                            <button
                              onClick={() => openAdminAccessFor(user)}
                              title={user.isStaff ? 'Change this admin\'s access' : 'Give admin panel access'}
                              aria-label={user.isStaff ? `Change @${user.username}'s admin access` : `Make @${user.username} an admin`}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border ${
                                user.isStaff
                                  ? 'bg-sky-500/25 text-sky-200 border-sky-400/50 hover:bg-sky-500/35'
                                  : 'bg-sky-500/10 text-sky-300 border-sky-500/30 hover:bg-sky-500/20'
                              }`}
                            >
                              {user.isStaff ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldPlus className="w-3.5 h-3.5" />}
                              <span className="hidden sm:inline">{user.isStaff ? 'Admin' : 'Make admin'}</span>
                            </button>
                          )}
                          {main && (
                            <button
                              onClick={() => handleTogglePin(user)}
                              disabled={pinBusyId === user.id}
                              title={explorePins[user.id] ? 'Unpin from the top of Explore' : 'Pin to the top of Explore (people never see that it is pinned)'}
                              aria-label={explorePins[user.id] ? `Unpin @${user.username} from Explore` : `Pin @${user.username} to the top of Explore`}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border disabled:opacity-50 ${
                                explorePins[user.id]
                                  ? 'bg-violet-500/25 text-violet-200 border-violet-400/50 hover:bg-violet-500/35'
                                  : 'bg-violet-500/10 text-violet-300 border-violet-500/30 hover:bg-violet-500/20'
                              }`}
                            >
                              {explorePins[user.id] ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                              <span className="hidden sm:inline">{explorePins[user.id] ? 'Pinned' : 'Pin'}</span>
                            </button>
                          )}
                          {canViewAccounts && (
                            <button
                              onClick={() => setSelectedUserForDetails(user)}
                              title="View full account details (email, phone, age, etc.)"
                              className="px-3 py-1.5 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 border border-sky-500/30 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                            >
                              <Info className="w-3.5 h-3.5" />
                              Details
                            </button>
                          )}
                          {canAdjustPoints && (
                            <button
                              onClick={() => {
                                setSelectedUserForPoints(user);
                                setPointsInput(String(user.noobPoints || 0));
                                setPointsReason('');
                              }}
                              disabled={actionLoading === user.id || (!main && isSelf)}
                              title="Set this account's NOOB Points balance"
                              className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Coins className="w-3.5 h-3.5" />
                              Points
                            </button>
                          )}
                          {isSelf ? (
                            <span className="text-[11px] text-zinc-500 font-bold px-3 py-1.5">Immune</span>
                          ) : (
                            <>
                              {canSuspend && (isSuspended ? (
                                <button
                                  onClick={() => handleToggleSuspend(user, false)}
                                  disabled={actionLoading === user.id}
                                  className="px-3 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/40 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                                >
                                  <UserCheck className="w-3.5 h-3.5" />
                                  {actionLoading === user.id ? 'Unsuspending...' : 'Unsuspend'}
                                </button>
                              ) : (
                                <button
                                  onClick={() => setSelectedUserForSuspend(user)}
                                  disabled={actionLoading === user.id}
                                  className="px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                                >
                                  <UserX className="w-3.5 h-3.5" />
                                  Suspend
                                </button>
                              ))}
                              {canDelete && (
                                <button
                                  onClick={() => {
                                    if (main) { setDeleteTarget({ kind: 'single', user }); return; }
                                    // a delegate never deletes directly — this files a request for the main admin, no password needed
                                    setActionLoading(user.id);
                                    deleteUserAccount(user.id).then((res) => {
                                      setStatusMessage({ text: res.message || (res.success ? 'Request sent.' : 'Could not send the request.'), type: res.success ? 'success' : 'error' });
                                    }).finally(() => setActionLoading(null));
                                  }}
                                  disabled={actionLoading === user.id}
                                  title={main ? 'Permanently delete this account and their content' : 'Ask the NOOB administrator to delete this account'}
                                  className="p-1.5 bg-zinc-900 hover:bg-red-600 text-zinc-400 hover:text-white border border-zinc-800 hover:border-red-600 rounded-xl transition-all cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /><span className="sm:hidden ml-1.5 font-bold text-xs">{main ? 'Delete account' : 'Ask to delete'}</span>
                                </button>
                              )}
                              {!canSuspend && !canDelete && !canAdjustPoints && !canViewAccounts && (
                                <span className="text-[11px] text-zinc-600 px-3 py-1.5">View only</span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : activeTab === 'reports' ? (
            /* Safety Reports Moderation Tab */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-400" />
                  <span className="text-xs font-bold text-white">Trust &amp; Safety Incident Reports</span>
                </div>
                <button
                  onClick={loadReports}
                  className="text-xs text-noob hover:underline flex items-center gap-1 cursor-pointer font-medium"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingReports ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>

              {!loadingReports && reportsList.length > 0 && (() => {
                const kindOf = (r: any) => r.contentType || 'account';
                const pending = reportsList.filter((r) => r.status === 'pending_review');
                const weekAgo = Date.now() - 7 * 86400000;
                const lastWeek = reportsList.filter((r) => new Date(r.createdAt).getTime() > weekAgo).length;
                const counts: Record<string, number> = {};
                for (const r of reportsList) counts[r.targetUsername] = (counts[r.targetUsername] || 0) + 1;
                const repeat = Object.entries(counts).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5);
                const kinds: { id: typeof reportKind; label: string }[] = [
                  { id: 'all', label: 'All' }, { id: 'account', label: 'Accounts' }, { id: 'post', label: 'Posts' },
                  { id: 'reel', label: 'Reels' }, { id: 'video', label: 'Videos' }, { id: 'story', label: 'Stories' }
                ];
                const chip = (on: boolean) => `text-[11px] font-bold px-2.5 py-1 rounded-full border cursor-pointer ${on ? 'bg-noob/20 text-noob border-noob/40' : 'bg-zinc-900 text-zinc-400 border-zinc-800'}`;
                return (
                  <div className="space-y-2.5" data-testid="report-dashboard">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="p-2.5 bg-zinc-900/60 rounded-xl border border-zinc-800 text-center"><div className="text-lg font-black text-amber-300">{pending.length}</div><div className="text-[10px] text-zinc-400">Waiting</div></div>
                      <div className="p-2.5 bg-zinc-900/60 rounded-xl border border-zinc-800 text-center"><div className="text-lg font-black text-white">{lastWeek}</div><div className="text-[10px] text-zinc-400">Last 7 days</div></div>
                      <div className="p-2.5 bg-zinc-900/60 rounded-xl border border-zinc-800 text-center"><div className="text-lg font-black text-white">{reportsList.length}</div><div className="text-[10px] text-zinc-400">All time</div></div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {kinds.map((k) => {
                        const n = k.id === 'all' ? pending.length : pending.filter((r) => kindOf(r) === k.id).length;
                        return <button key={k.id} type="button" className={chip(reportKind === k.id)} onClick={() => setReportKind(k.id)}>{k.label}{n ? ` (${n})` : ''}</button>;
                      })}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className={chip(reportState === 'pending_review')} onClick={() => setReportState('pending_review')}>Waiting</button>
                      <button type="button" className={chip(reportState === 'done')} onClick={() => setReportState('done')}>Handled</button>
                      <button type="button" className={chip(reportState === 'all')} onClick={() => setReportState('all')}>Everything</button>
                    </div>
                    {repeat.length > 0 && (
                      <div className="p-2.5 bg-rose-500/10 rounded-xl border border-rose-500/20 text-[11px] text-rose-200" data-testid="report-repeat">
                        <span className="font-bold">Reported more than once: </span>
                        {repeat.map(([u, n]) => `@${u} (${n})`).join(', ')}
                      </div>
                    )}
                  </div>
                );
              })()}

              {loadingReports ? (
                <div className="py-12 text-center">
                  <Loader2 className="w-7 h-7 animate-spin text-noob mx-auto mb-2" />
                  <p className="text-xs text-zinc-400">Loading safety reports...</p>
                </div>
              ) : reportsList.length === 0 ? (
                <div className="py-12 text-center bg-zinc-900/40 rounded-2xl border border-zinc-800 p-6 space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-noob mx-auto" />
                  <h4 className="text-sm font-bold text-white">Zero Pending Incidents</h4>
                  <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                    All submitted reports have been reviewed, or no safety violations have been flagged by members.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {reportsList.filter((r) => (reportKind === 'all' || (r.contentType || 'account') === reportKind) && (reportState === 'all' || (reportState === 'pending_review' ? r.status === 'pending_review' : r.status !== 'pending_review'))).map((rep) => (
                    <div
                      key={rep.id}
                      className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 space-y-3 hover:border-zinc-700 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={rep.targetAvatar || '/noob-logo-circle.png'}
                            alt={rep.targetUsername}
                            className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0"
                          />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-white">@{rep.targetUsername}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold border border-rose-500/30">
                                {rep.contentType ? `Reported ${rep.contentType}` : 'Reported Account'}
                              </span>
                            </div>
                            <span className="text-[11px] text-zinc-400 block">
                              Reported by <span className="text-zinc-300 font-medium">@{rep.reporterUsername || 'Anonymous'}</span> • {new Date(rep.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                            rep.status === 'resolved'
                              ? 'bg-emerald-500/20 text-noob border-emerald-500/30'
                              : rep.status === 'dismissed'
                              ? 'bg-zinc-800 text-zinc-400 border-zinc-700'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {rep.status === 'pending_review' ? 'Pending Review' : rep.status}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-zinc-400">Violation:</span>
                        <span className="px-2 py-0.5 rounded-lg bg-rose-950/60 text-rose-300 border border-rose-800/40 text-[11px] font-bold">
                          {rep.reason}
                        </span>
                      </div>

                      {rep.contentType && rep.contentPath && (
                        <div className="p-2.5 bg-zinc-950/80 rounded-xl border border-zinc-800/80 text-xs text-zinc-300 leading-relaxed space-y-1" data-testid="report-content-info">
                          <span className="text-[10px] font-bold text-zinc-500 block uppercase">Reported {rep.contentType}</span>
                          <a href={`${MAIN_SITE}${rep.contentPath}`} target="_blank" rel="noopener noreferrer" className="text-noob font-bold underline break-all">{MAIN_SITE}{rep.contentPath}</a>
                          <span className="block">Made by <span className="text-white font-bold">@{rep.targetUsername}</span> <span className="text-zinc-500 break-all">({rep.targetUserId})</span></span>
                          <span className="block">Reported by <span className="text-white font-bold">@{rep.reporterUsername || 'Anonymous'}</span> <span className="text-zinc-500 break-all">({rep.reporterId})</span></span>
                        </div>
                      )}

                      {rep.details && (
                        <div className="p-2.5 bg-zinc-950/80 rounded-xl border border-zinc-800/80 text-xs text-zinc-300 leading-relaxed">
                          <span className="text-[10px] font-bold text-zinc-500 block uppercase mb-0.5">Details</span>
                          {rep.details}
                        </div>
                      )}

                      {Array.isArray(rep.evidence) && rep.evidence.length > 0 && (
                        <div className="rounded-xl border border-amber-800/40 bg-amber-950/20 overflow-hidden">
                          <button
                            onClick={() =>
                              setExpandedEvidence((prev) => {
                                const next = new Set(prev);
                                next.has(rep.id) ? next.delete(rep.id) : next.add(rep.id);
                                return next;
                              })
                            }
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left cursor-pointer"
                          >
                            <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                              <MessageSquareLock className="w-3.5 h-3.5" />
                              Reported chat ({rep.evidence.length} message{rep.evidence.length === 1 ? '' : 's'} the reporter shared)
                            </span>
                            {expandedEvidence.has(rep.id) ? <ChevronUp className="w-3.5 h-3.5 text-amber-400" /> : <ChevronDown className="w-3.5 h-3.5 text-amber-400" />}
                          </button>
                          {expandedEvidence.has(rep.id) && (
                            <div className="px-2.5 pb-2.5 space-y-1.5 max-h-56 overflow-y-auto">
                              <p className="text-[10px] text-amber-200/70 leading-snug pb-1">
                                Only this one reported conversation — attached by the reporter's own device when they filed
                                this report. This chat is end-to-end encrypted; NOOB never has any other way to read it.
                              </p>
                              {rep.evidence.map((m: any, i: number) => (
                                <div key={i} className="text-[11px] bg-zinc-950/60 rounded-lg px-2 py-1.5">
                                  <span className="font-bold text-zinc-300">@{m.senderUsername}: </span>
                                  <span className="text-zinc-400">{m.text || (m.mediaType ? `[${m.mediaType}]` : '')}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {rep.status !== 'resolved' && rep.status !== 'dismissed' && (
                        <div className="flex items-center gap-2 pt-1 border-t border-zinc-800/60">
                          <button
                            onClick={() => handleReportAction(rep.id, 'resolved', true)}
                            disabled={actionLoading === rep.id}
                            className="flex-1 py-2 px-2.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" /> Suspend &amp; Resolve
                          </button>
                          <button
                            onClick={() => handleReportAction(rep.id, 'resolved', false)}
                            disabled={actionLoading === rep.id}
                            className="flex-1 py-2 px-2.5 bg-zinc-800 hover:bg-zinc-700 text-noob disabled:opacity-50 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Resolve Report
                          </button>
                          <button
                            onClick={() => handleReportAction(rep.id, 'dismissed', false)}
                            disabled={actionLoading === rep.id}
                            className="py-2 px-3 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white disabled:opacity-50 rounded-xl text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeTab === 'noobAi' && main ? (
            /* NOOB AI: every issue report and suggestion sent from inside NOOB AI */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bot className="w-4 h-4 text-violet-400" />
                  <span className="text-xs font-bold text-white">NOOB AI — issues &amp; suggestions</span>
                </div>
                <button
                  onClick={loadAiFeedback}
                  className="text-xs text-noob hover:underline flex items-center gap-1 cursor-pointer font-medium"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingAiFeedback ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>
              <p className="text-[11px] text-zinc-500 leading-snug">
                Sent from the About Me page of NOOB AI. Reply to send the person a notification, and mark it solved once it is dealt with.
              </p>

              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {([
                  ['open', 'Open'],
                  ['replied', 'Replied'],
                  ['closed', 'Solved'],
                  ['all', 'All']
                ] as const).map(([key, label]) => {
                  const count = key === 'all' ? aiFeedbackList.length : aiFeedbackList.filter((f) => f.status === key).length;
                  return (
                    <button
                      key={key}
                      onClick={() => setAiFeedbackFilter(key)}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap cursor-pointer border ${
                        aiFeedbackFilter === key ? 'border-noob text-noob bg-noob/10' : 'border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {label} ({count})
                    </button>
                  );
                })}
              </div>

              {loadingAiFeedback && aiFeedbackList.length === 0 ? (
                <div className="py-10 text-center"><Loader2 className="w-6 h-6 animate-spin text-noob mx-auto" /></div>
              ) : (
                (() => {
                  const shown = aiFeedbackList.filter((f) => aiFeedbackFilter === 'all' || f.status === aiFeedbackFilter);
                  if (shown.length === 0) {
                    return (
                      <div className="py-10 text-center text-xs text-zinc-500">
                        {aiFeedbackList.length === 0 ? 'Nothing has been reported or suggested yet.' : 'Nothing here.'}
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-2">
                      {shown.map((f) => (
                        <div key={f.id} className="p-3 bg-zinc-900/60 rounded-2xl border border-zinc-800 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <img src={f.avatar || '/noob-logo-circle.png'} alt={f.username} className="w-6 h-6 rounded-full object-cover shrink-0" />
                              <span className="text-xs font-bold text-white truncate">@{f.username}</span>
                              <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full shrink-0 ${f.category === 'issue' ? 'bg-rose-500/20 text-rose-300' : 'bg-sky-500/20 text-sky-300'}`}>
                                {f.category === 'issue' ? 'Issue' : 'Suggestion'}
                              </span>
                            </div>
                            <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full shrink-0 ${
                              f.status === 'closed' ? 'bg-zinc-800 text-zinc-400' : f.status === 'replied' ? 'bg-emerald-500/20 text-noob' : 'bg-amber-500/20 text-amber-300'
                            }`}>
                              {f.status === 'closed' ? 'solved' : f.status}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-300 whitespace-pre-wrap break-words">{f.message}</p>
                          <p className="text-[10px] text-zinc-600">{new Date(f.createdAt).toLocaleString()}</p>
                          {f.adminReply && <p className="text-[11px] text-zinc-500"><span className="text-zinc-400 font-bold">Your reply: </span>{f.adminReply}</p>}
                          {f.status !== 'closed' && (
                            <div className="flex items-center gap-1.5">
                              <input
                                value={aiFeedbackReplyDrafts[f.id] || ''}
                                onChange={(e) => setAiFeedbackReplyDrafts((prev) => ({ ...prev, [f.id]: e.target.value }))}
                                placeholder={f.adminReply ? 'Send another reply…' : 'Reply — they get a notification'}
                                maxLength={2000}
                                className="flex-1 min-w-0 bg-zinc-950 text-xs text-white px-2.5 py-1.5 rounded-lg border border-zinc-800 outline-none focus:border-violet-400"
                              />
                              <button
                                onClick={() => handleReplyAiFeedback(f.id)}
                                disabled={aiFeedbackBusyId === f.id || !(aiFeedbackReplyDrafts[f.id] || '').trim()}
                                className="px-2.5 py-1.5 bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold rounded-lg cursor-pointer disabled:opacity-40"
                              >
                                Reply
                              </button>
                              <button
                                onClick={() => handleCloseAiFeedback(f.id)}
                                disabled={aiFeedbackBusyId === f.id}
                                className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-bold rounded-lg cursor-pointer disabled:opacity-40 whitespace-nowrap"
                              >
                                Mark solved
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()
              )}
            </div>
          ) : activeTab === 'notify' ? (
            /* Custom Notification Dispatch Form */
            <form onSubmit={handleSendNotification} className="space-y-4">
              <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 space-y-3">
                <span className="text-xs font-bold text-white block">1. Select Target Recipient</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNotifTargetType('all')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      notifTargetType === 'all'
                        ? 'bg-noob text-black border-noob shadow-[0_0_12px_rgba(255,255,255,0.3)]'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                    }`}
                  >
                    <Users className="w-4 h-4" /> Broadcast to All Users
                  </button>

                  <button
                    type="button"
                    onClick={() => setNotifTargetType('specific')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      notifTargetType === 'specific'
                        ? 'bg-noob text-black border-noob shadow-[0_0_12px_rgba(255,255,255,0.3)]'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                    }`}
                  >
                    <Send className="w-4 h-4" /> Direct to Specific Account
                  </button>
                </div>

                {notifTargetType === 'specific' && (
                  <div className="pt-2">
                    <label className="text-xs text-zinc-400 block mb-1">Target Account Username</label>
                    <input
                      type="text"
                      value={notifTargetUsername}
                      onChange={(e) => setNotifTargetUsername(e.target.value)}
                      placeholder="e.g. gamer_pro (without @)"
                      className="w-full bg-zinc-950 text-xs text-white p-2.5 rounded-xl border border-zinc-800 outline-none focus:border-noob"
                    />
                  </div>
                )}
              </div>

              <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 space-y-3">
                <span className="text-xs font-bold text-white block">2. Compose Notification</span>
                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Notification Title</label>
                  <input
                    type="text"
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    placeholder="e.g. ⚡ Official Community Announcement"
                    className="w-full bg-zinc-950 text-xs text-white p-2.5 rounded-xl border border-zinc-800 outline-none focus:border-noob"
                  />
                </div>

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Notification Message</label>
                  <textarea
                    rows={4}
                    value={notifMessage}
                    onChange={(e) => setNotifMessage(e.target.value)}
                    placeholder="Write your official message to members here..."
                    className="w-full bg-zinc-950 text-xs text-white p-2.5 rounded-xl border border-zinc-800 outline-none focus:border-noob resize-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSendingNotif}
                className="w-full py-3 bg-noob hover:bg-noob/90 text-black font-black text-xs rounded-2xl flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(255,255,255,0.3)] transition-all cursor-pointer disabled:opacity-50"
              >
                {isSendingNotif ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Dispatching Notification...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" /> Dispatch Official Notification
                  </>
                )}
              </button>
            </form>
          ) : activeTab === 'staff' && main ? (
            /* Admin Team: give other people admin powers — only the ones ticked */
            <div className="space-y-4">
              <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 space-y-3">
                <div className="space-y-1">
                  <span className="text-xs font-bold text-white flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-sky-400" /> Give someone admin access
                  </span>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Pick a member, then tick exactly what they may do. They can only use what you tick, everything they do is written to the
                    Activity Log, and you can change or remove their access at any time.
                  </p>
                </div>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                    placeholder="Search a member by @username or name..."
                    className="w-full bg-zinc-950 text-xs text-white pl-9 pr-3 py-2.5 rounded-xl border border-zinc-800 outline-none focus:border-sky-400"
                  />
                </div>
                {staffSearch.trim() && (
                  <div className="space-y-1.5">
                    {usersList
                      .filter((u) => !u.isStaff && u.username.toLowerCase() !== 'noob' && !u.isAi &&
                        (u.username.toLowerCase().includes(staffSearch.trim().toLowerCase().replace(/^@/, '')) ||
                          u.displayName?.toLowerCase().includes(staffSearch.trim().toLowerCase())))
                      .slice(0, 6)
                      .map((u) => (
                        <div key={u.id} className="flex items-center justify-between gap-3 p-2 rounded-xl bg-zinc-950/70 border border-zinc-800">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img src={u.avatar || '/noob-logo-circle.png'} alt="" className="w-8 h-8 rounded-full object-cover border border-zinc-700 shrink-0" referrerPolicy="no-referrer" />
                            <div className="min-w-0">
                              <span className="text-xs font-bold text-white block truncate">@{u.username}</span>
                              <span className="text-[10px] text-zinc-500 block truncate">{u.displayName || 'NOOB Member'}</span>
                            </div>
                          </div>
                          <button
                            onClick={() => openStaffEditor({ userId: u.id, username: u.username, displayName: u.displayName, avatar: u.avatar })}
                            className="px-3 py-1.5 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 rounded-xl text-xs font-bold cursor-pointer shrink-0"
                          >
                            Choose
                          </button>
                        </div>
                      ))}
                    {usersList.filter((u) => !u.isStaff && u.username.toLowerCase().includes(staffSearch.trim().toLowerCase().replace(/^@/, ''))).length === 0 && (
                      <p className="text-[11px] text-zinc-500 text-center py-2">No matching member without admin access.</p>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">Current admin team ({staffList.length})</span>
                  <button onClick={loadStaff} className="text-xs text-sky-300 hover:underline flex items-center gap-1 cursor-pointer font-medium">
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingStaff ? 'animate-spin' : ''}`} /> Refresh
                  </button>
                </div>
                {staffList.length === 0 ? (
                  <div className="py-8 text-center bg-zinc-900/40 rounded-2xl border border-zinc-800 text-xs text-zinc-500">
                    Nobody else has admin access yet. Only you can use this panel.
                  </div>
                ) : (
                  staffList.map((m) => (
                    <div key={m.userId} className="p-3 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img src={m.avatar || '/noob-logo-circle.png'} alt="" className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0" referrerPolicy="no-referrer" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-black text-white truncate">@{m.username}</span>
                              {m.isVerified && <VerifiedBadge size="sm" />}
                            </div>
                            <span className="text-[10px] text-zinc-500 block truncate">
                              {m.permissions.length} of {ADMIN_PERMISSIONS.length} powers{m.grantedAt ? ` • since ${formatExactDateTime(m.grantedAt)}` : ''}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => openStaffEditor(m, m.permissions)}
                            disabled={savingStaff}
                            className="px-3 py-1.5 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Edit access
                          </button>
                          <button
                            onClick={() => removeStaffAccess(m)}
                            disabled={savingStaff}
                            className="px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {m.permissions.map((p) => (
                          <span key={p} className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700 font-semibold">
                            {permissionLabel(p)}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : activeTab === 'activity' && main ? (
            /* Activity Log: what every admin did */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-sky-400" /> What the admin team has done
                </span>
                <button onClick={loadAudit} className="text-xs text-sky-300 hover:underline flex items-center gap-1 cursor-pointer font-medium">
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>
              {loadingAudit && auditEntries.length === 0 ? (
                <div className="py-12 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-sky-400 mx-auto mb-2" />
                  <p className="text-xs text-zinc-400">Loading the activity log...</p>
                </div>
              ) : auditEntries.length === 0 ? (
                <div className="py-10 text-center bg-zinc-900/40 rounded-2xl border border-zinc-800 text-xs text-zinc-500">
                  Nothing yet. Every admin action from now on is recorded here.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {auditEntries.map((e) => (
                    <div key={e.id} className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800/80">
                      <p className="text-xs text-zinc-200 leading-relaxed">{describeAudit(e)}</p>
                      <span className="text-[10px] text-zinc-500">{formatExactDateTime(e.at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeTab === 'content' && main ? (
            /* Content browser: every post/reel/video/story/instant on the platform, not just who the admin follows */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 p-1 bg-zinc-900 rounded-xl border border-zinc-800 overflow-x-auto">
                  {(['posts', 'reels', 'videos', 'stories', 'instants'] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setContentType(t)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-all cursor-pointer ${
                        contentType === t ? 'bg-noob text-black' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-zinc-400 shrink-0" data-testid="admin-content-count">
                  {contentTotal !== null ? `${contentTotal} ${contentType}` : ''}
                </span>
                <button onClick={() => loadContent(contentType)} className="text-xs text-noob hover:underline flex items-center gap-1 cursor-pointer font-medium shrink-0">
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingContent ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>
              {pinKindOf() ? (
                <p className="text-[11px] text-zinc-500">Tap <Pin className="w-3 h-3 inline -mt-0.5" /> on any {contentType === 'posts' ? 'post' : contentType === 'reels' ? 'reel' : 'video'} to pin it to the top of the Feed (up to 5 pins in all).</p>
              ) : contentType === 'instants' ? (
                <p className="text-[11px] text-zinc-500">Instants are private photos people send to their friends, so you can look at them here but they cannot be pinned.</p>
              ) : (
                <p className="text-[11px] text-zinc-500">Stories disappear after 24 hours, so they cannot be pinned.</p>
              )}

              {loadingContent ? (
                <div className="py-12 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-noob mx-auto mb-2" />
                  <p className="text-xs text-zinc-400">Loading {contentType}...</p>
                </div>
              ) : contentItems.length === 0 ? (
                <div className="py-10 text-center bg-zinc-900/40 rounded-2xl border border-zinc-800 text-xs text-zinc-500">
                  No {contentType} yet.
                </div>
              ) : (
                <div className={`grid gap-3 ${contentType === 'videos' ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'}`}>
                  {contentItems.map((item) => {
                    const media = mediaOf(item);
                    const first = media[0];
                    const pinKind = pinKindOf();
                    const isPinned = !!pinKind && pinnedNow.some((p) => p.kind === pinKind && p.itemId === item.id);
                    return (
                      <div key={item.id} className="rounded-2xl bg-zinc-900/60 border border-zinc-800/80 overflow-hidden flex flex-col">
                        {/* the picture / video itself — tap to see it full size */}
                        <button
                          type="button"
                          onClick={() => first?.url && setContentPreview({ item, index: 0 })}
                          className={`relative w-full bg-black cursor-pointer group ${contentType === 'posts' ? 'aspect-[4/5]' : contentType === 'videos' ? 'aspect-video' : contentType === 'instants' ? 'aspect-[3/4]' : 'aspect-[9/16]'}`}
                          title="Open full size"
                        >
                          {isPinned && (
                            <span className="absolute top-2 left-2 z-10 flex items-center gap-1 text-[10px] font-bold bg-noob text-black px-1.5 py-0.5 rounded-full"><Pin className="w-3 h-3" /> Pinned</span>
                          )}
                          {!first?.url ? (
                            <span className="absolute inset-0 flex items-center justify-center text-zinc-600">
                              {contentType === 'reels' || contentType === 'videos' ? <Film className="w-7 h-7" /> : contentType === 'stories' || contentType === 'instants' ? <Camera className="w-7 h-7" /> : <Image className="w-7 h-7" />}
                            </span>
                          ) : first.type === 'video' ? (
                            <>
                              {first.poster ? (
                                <img src={first.poster} alt="" className="absolute inset-0 w-full h-full object-cover" referrerPolicy="no-referrer" />
                              ) : (
                                <video src={`${first.url}#t=0.5`} muted playsInline preload="metadata" className="absolute inset-0 w-full h-full object-cover" />
                              )}
                              <span className="absolute inset-0 flex items-center justify-center">
                                <span className="w-10 h-10 rounded-full bg-black/60 flex items-center justify-center"><Play className="w-5 h-5 text-white fill-white ml-0.5" /></span>
                              </span>
                            </>
                          ) : first.type === 'code' ? (
                            <span className="absolute inset-0 p-3 text-[10px] text-emerald-300 font-mono text-left overflow-hidden">{'</>'} Code post</span>
                          ) : (
                            <img src={first.url} alt="" className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform" referrerPolicy="no-referrer" />
                          )}
                          {media.length > 1 && (
                            <span className="absolute top-2 right-2 text-[10px] font-bold bg-black/70 text-white px-1.5 py-0.5 rounded-full">1/{media.length}</span>
                          )}
                        </button>
                        <div className="p-2.5 flex items-start gap-2">
                          <div className="min-w-0 flex-1">
                            <span className="text-xs font-bold text-white block truncate">@{item.username}</span>
                            <span className="text-[11px] text-zinc-400 block truncate">{(item.title || item.caption || item.text || 'No caption').slice(0, 80)}</span>
                            <span className="text-[10px] text-zinc-500">
                              {formatExactDateTime(item.createdAt)}
                              {contentType === 'instants' ? ` · sent to ${item.sentTo} (${item.audience === 'close_friends' ? 'close friends' : 'friends'})` : ''}
                            </span>
                          </div>
                          {pinKind && (
                            <button
                              onClick={() => handleToggleFeedPin(item)}
                              disabled={pinningId === item.id}
                              title={isPinned ? 'Unpin from the Feed' : 'Pin to the top of the Feed'}
                              className={`p-2 border rounded-xl transition-all cursor-pointer shrink-0 disabled:opacity-50 ${isPinned ? 'bg-noob text-black border-noob' : 'bg-zinc-900 hover:bg-noob hover:text-black text-zinc-400 border-zinc-800 hover:border-noob'}`}
                            >
                              {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                            </button>
                          )}
                          {contentType !== 'instants' && (
                            <button
                              onClick={() => handleDeleteContent(item)}
                              disabled={deletingContentId === item.id}
                              title="Remove"
                              className="p-2 bg-zinc-900 hover:bg-red-600 text-zinc-400 hover:text-white border border-zinc-800 hover:border-red-600 rounded-xl transition-all cursor-pointer shrink-0 disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {!loadingContent && contentNext && (
                <div ref={contentSentinel} className="py-3 text-center">
                  <button onClick={loadMoreContent} disabled={loadingMoreContent} className="px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-bold text-noob hover:bg-zinc-800 disabled:opacity-60 cursor-pointer">
                    {loadingMoreContent ? 'Loading...' : `Load more (${contentItems.length} of ${contentTotal ?? '?'})`}
                  </button>
                </div>
              )}
            </div>
          ) : activeTab === 'orders' && canManageStore ? (
            <AdminOrdersPanel />
          ) : activeTab === 'foodStall' && canManageStore ? (
            <AdminFoodStallPanel />
          ) : activeTab === 'grievances' && main ? (
            <AdminGrievancesPanel onOpenCountChange={setGrievanceOpenCount} />
          ) : activeTab === 'suggestions' && main ? (
            <AdminSuggestionsPanel onOpenCountChange={setSuggestionOpenCount} />
          ) : activeTab === 'signIn' && main ? (
            <AdminSignInPanel />
          ) : activeTab === 'joinRequests' && main ? (
            /* "Apply to join us" submissions */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-violet-300" /> Team Applications
                </span>
                <button onClick={loadJoinRequests} className="text-xs text-violet-300 hover:underline flex items-center gap-1 cursor-pointer font-medium">
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingJoinRequests ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>

              {loadingJoinRequests ? (
                <div className="py-12 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-violet-300 mx-auto mb-2" />
                  <p className="text-xs text-zinc-400">Loading applications...</p>
                </div>
              ) : joinRequests.length === 0 ? (
                <div className="py-10 text-center bg-zinc-900/40 rounded-2xl border border-zinc-800 text-xs text-zinc-500">
                  No applications yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {joinRequests.map((app) => (
                    <div key={app.id} className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <img src={app.avatar || '/noob-logo-circle.png'} alt={app.username} className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0" />
                          <div>
                            <span className="text-xs font-bold text-white block">{app.fullName} <span className="text-zinc-500 font-normal">@{app.username}</span></span>
                            <span className="text-[11px] text-violet-300 font-semibold">{app.roleInterested}</span>
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border shrink-0 ${
                            app.status === 'accepted'
                              ? 'bg-emerald-500/20 text-noob border-emerald-500/30'
                              : app.status === 'declined'
                              ? 'bg-zinc-800 text-zinc-400 border-zinc-700'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {app.status}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-300 leading-relaxed">{app.whyJoin}</p>
                      {app.experience && <p className="text-[11px] text-zinc-400"><span className="text-zinc-500 font-bold">Experience: </span>{app.experience}</p>}
                      {app.availability && <p className="text-[11px] text-zinc-400"><span className="text-zinc-500 font-bold">Availability: </span>{app.availability}</p>}
                      {app.contact && <p className="text-[11px] text-zinc-400"><span className="text-zinc-500 font-bold">Contact: </span>{app.contact}</p>}
                      <span className="text-[10px] text-zinc-500 block">{formatExactDateTime(app.createdAt)}</span>
                      {app.status === 'pending' && (
                        <div className="flex items-center gap-2 pt-1 border-t border-zinc-800/60">
                          <button
                            onClick={() => handleReviewJoinRequest(app.id, 'accepted')}
                            className="flex-1 py-2 px-2.5 bg-noob hover:opacity-90 text-black rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Accept
                          </button>
                          <button
                            onClick={() => handleReviewJoinRequest(app.id, 'declined')}
                            className="flex-1 py-2 px-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            Decline
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeTab === 'sparkxRequests' && main ? (
            /* SparkX (IIT Bombay Techfest) team registrations */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white flex items-center gap-2">
                  <Rocket className="w-4 h-4 text-orange-300" /> SparkX Applications
                </span>
                <button onClick={loadSparkxRequests} className="text-xs text-orange-300 hover:underline flex items-center gap-1 cursor-pointer font-medium">
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSparkxRequests ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>

              {selectedSparkxIds.size > 0 && (
                <div ref={meetingFormRef} className="p-4 bg-orange-500/10 border border-orange-500/30 rounded-2xl space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-orange-200 flex items-center gap-1.5">
                      <Send className="w-3.5 h-3.5" /> Schedule meeting — {selectedSparkxIds.size} selected
                    </span>
                    <button onClick={() => setSelectedSparkxIds(new Set())} className="text-[11px] text-zinc-400 hover:text-white cursor-pointer">Clear</button>
                  </div>
                  <input
                    type="text"
                    value={meetingForm.topic}
                    onChange={(e) => setMeetingForm((f) => ({ ...f, topic: e.target.value }))}
                    placeholder="Topic (e.g. NOOB)"
                    className="w-full bg-zinc-900 text-xs text-white px-3 py-2 rounded-xl border border-zinc-800 outline-none focus:border-orange-400"
                  />
                  <input
                    type="text"
                    value={meetingForm.time}
                    onChange={(e) => setMeetingForm((f) => ({ ...f, time: e.target.value }))}
                    placeholder="Time (e.g. Sep 28, 2026 02:30 PM Mumbai, Kolkata, New Delhi) *"
                    className="w-full bg-zinc-900 text-xs text-white px-3 py-2 rounded-xl border border-zinc-800 outline-none focus:border-orange-400"
                  />
                  <input
                    type="text"
                    value={meetingForm.zoomLink}
                    onChange={(e) => setMeetingForm((f) => ({ ...f, zoomLink: e.target.value }))}
                    placeholder="Zoom meeting link *"
                    className="w-full bg-zinc-900 text-xs text-white px-3 py-2 rounded-xl border border-zinc-800 outline-none focus:border-orange-400"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={meetingForm.meetingId}
                      onChange={(e) => setMeetingForm((f) => ({ ...f, meetingId: e.target.value }))}
                      placeholder="Meeting ID (optional)"
                      className="flex-1 bg-zinc-900 text-xs text-white px-3 py-2 rounded-xl border border-zinc-800 outline-none focus:border-orange-400"
                    />
                    <input
                      type="text"
                      value={meetingForm.passcode}
                      onChange={(e) => setMeetingForm((f) => ({ ...f, passcode: e.target.value }))}
                      placeholder="Passcode (optional)"
                      className="flex-1 bg-zinc-900 text-xs text-white px-3 py-2 rounded-xl border border-zinc-800 outline-none focus:border-orange-400"
                    />
                  </div>
                  <button
                    onClick={handleSendMeetingInvite}
                    disabled={sendingMeetingInvite || !meetingForm.time.trim() || !meetingForm.zoomLink.trim()}
                    className="w-full py-2.5 bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    {sendingMeetingInvite && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {sendingMeetingInvite ? 'Sending…' : `Send invite to ${selectedSparkxIds.size} applicant${selectedSparkxIds.size === 1 ? '' : 's'}`}
                  </button>
                </div>
              )}

              {loadingSparkxRequests ? (
                <div className="py-12 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-orange-300 mx-auto mb-2" />
                  <p className="text-xs text-zinc-400">Loading applications...</p>
                </div>
              ) : sparkxRequests.length === 0 ? (
                <div className="py-10 text-center bg-zinc-900/40 rounded-2xl border border-zinc-800 text-xs text-zinc-500">
                  No applications yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {sparkxRequests.map((app) => {
                    const selected = selectedSparkxIds.has(app.id);
                    return (
                    <div key={app.id} className={`p-4 rounded-2xl border space-y-2.5 ${selected ? 'bg-orange-500/10 border-orange-400/40' : 'bg-zinc-900/60 border-zinc-800'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => toggleSparkxSelection(app.id)}
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${selected ? 'bg-orange-500 border-orange-400' : 'border-zinc-600 hover:border-orange-400'}`}
                            title="Select for a meeting invite"
                            aria-label="Select for a meeting invite"
                          >
                            {selected && <Check className="w-3.5 h-3.5 text-black" />}
                          </button>
                          <img src={app.avatar || '/noob-logo-circle.png'} alt={app.username} className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0" />
                          <div>
                            <span className="text-xs font-bold text-white block">{app.fullName} <span className="text-zinc-500 font-normal">@{app.username}</span></span>
                            <span className="text-[11px] text-orange-300 font-semibold">{app.grade} · {app.schoolName}</span>
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border shrink-0 ${
                            app.status === 'accepted'
                              ? 'bg-emerald-500/20 text-noob border-emerald-500/30'
                              : app.status === 'declined'
                              ? 'bg-zinc-800 text-zinc-400 border-zinc-700'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {app.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400"><span className="text-zinc-500 font-bold">Can contribute: </span>{app.contribution}</p>
                      <p className="text-[11px] text-zinc-400"><span className="text-zinc-500 font-bold">AI knowledge: </span>{app.aiKnowledge}</p>
                      {app.experience && <p className="text-[11px] text-zinc-400"><span className="text-zinc-500 font-bold">Experience: </span>{app.experience}</p>}
                      {app.availability && <p className="text-[11px] text-zinc-400"><span className="text-zinc-500 font-bold">Availability: </span>{app.availability}</p>}
                      {app.contact && <p className="text-[11px] text-zinc-400"><span className="text-zinc-500 font-bold">Contact: </span>{app.contact}</p>}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-zinc-500">{formatExactDateTime(app.createdAt)}</span>
                        {app.meetingInvitedAt && (
                          <span className="text-[10px] text-orange-300 font-semibold flex items-center gap-1">
                            <Send className="w-3 h-3" /> Meeting invite sent {formatExactDateTime(app.meetingInvitedAt)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 pt-1 border-t border-zinc-800/60">
                        {app.status === 'pending' && (
                          <>
                            <button
                              onClick={() => handleReviewSparkxRequest(app.id, 'accepted')}
                              className="flex-1 py-2 px-2.5 bg-noob hover:opacity-90 text-black rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Accept
                            </button>
                            <button
                              onClick={() => handleReviewSparkxRequest(app.id, 'declined')}
                              className="flex-1 py-2 px-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-[11px] font-bold transition-colors cursor-pointer"
                            >
                              Decline
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => handleInviteOne(app.id)}
                          className="flex-1 py-2 px-2.5 bg-orange-500 hover:bg-orange-400 text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" /> Invite
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : activeTab === 'accountRequests' && main ? (
            /* Suspend/delete requests filed by a delegate — only the main admin can see or act on this, even
               another admin with every other permission ticked has no access to this tab at all */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white flex items-center gap-2">
                  <Inbox className="w-4 h-4 text-rose-300" /> Approval Requests
                </span>
                <button onClick={loadAccountRequests} className="text-xs text-rose-300 hover:underline flex items-center gap-1 cursor-pointer font-medium">
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingAccountRequests ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>

              {loadingAccountRequests ? (
                <div className="py-12 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-rose-300 mx-auto mb-2" />
                  <p className="text-xs text-zinc-400">Loading requests...</p>
                </div>
              ) : accountRequests.length === 0 ? (
                <div className="py-10 text-center bg-zinc-900/40 rounded-2xl border border-zinc-800 text-xs text-zinc-500">
                  Nothing waiting on you right now.
                </div>
              ) : (
                <div className="space-y-3">
                  {accountRequests.map((r) => (
                    <div key={r.id} className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img src={r.target.avatar || '/noob-logo-circle.png'} alt={r.target.username} className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0" referrerPolicy="no-referrer" />
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-white block truncate">
                              {requestActionLabel(r.action)} @{r.target.username}
                            </span>
                            <span className="text-[11px] text-zinc-400 block truncate">Asked by @{r.requestedBy.username}</span>
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border shrink-0 ${
                            r.status === 'approved'
                              ? 'bg-emerald-500/20 text-noob border-emerald-500/30'
                              : r.status === 'rejected'
                              ? 'bg-zinc-800 text-zinc-400 border-zinc-700'
                              : r.action === 'delete'
                              ? 'bg-red-500/20 text-red-300 border-red-500/30'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {r.status === 'pending' ? r.action : r.status}
                        </span>
                      </div>
                      {r.reason && <p className="text-xs text-zinc-300 leading-relaxed">Reason: {r.reason}</p>}
                      <span className="text-[10px] text-zinc-500 block">{formatExactDateTime(r.createdAt)}</span>
                      {r.status === 'pending' && (
                        <div className="flex items-center gap-2 pt-1 border-t border-zinc-800/60">
                          <button
                            onClick={() => handleResolveAccountRequest(r, true)}
                            disabled={resolvingRequestId === r.id}
                            className="flex-1 py-2 px-2.5 bg-noob hover:opacity-90 text-black rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                          >
                            {r.action === 'delete' && <KeyRound className="w-3.5 h-3.5" />}
                            {resolvingRequestId === r.id ? 'Working...' : 'Approve'}
                          </button>
                          <button
                            onClick={() => handleResolveAccountRequest(r, false)}
                            disabled={resolvingRequestId === r.id}
                            className="flex-1 py-2 px-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                          >
                            Decline
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeTab === 'team' && main ? (
            <AdminTeamPanel onPendingChange={setTeamPendingCount} />
          ) : activeTab === 'signupSources' && main ? (
            <AdminSignupSourcesPanel />
          ) : activeTab === 'userLogs' && main ? (
            <AdminUserLogsPanel />
          ) : activeTab === 'accounts' && main ? (
            <AdminAccountsPanel />
          ) : activeTab === 'visitors' && main ? (
            <AdminVisitorsPanel />
          ) : activeTab === 'analytics' && main ? (
            <AdminAnalyticsPanel />
          ) : activeTab === 'daily' && main ? (
            <AdminDailyNoobPanel />
          ) : activeTab === 'storage' && main ? (
            <AdminStoragePanel />
          ) : activeTab === 'errors' && main ? (
            <AdminErrorsPanel />
          ) : activeTab === 'ads' && main ? (
            <AdminAdsPanel onPendingChange={setAdsPending} />
          ) : activeTab === 'moderation' && main ? (
            <AdminModerationPanel />
          ) : activeTab === 'pages' && main ? (
            <AdminFeaturesPanel />
          ) : activeTab === 'gifts' && main ? (
            <AdminBirthdayPanel />
          ) : activeTab === 'settings' && main ? (
            /* Platform-wide toggles */
            <div className="space-y-3">
              {loadingSettings ? (
                <div className="py-12 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-noob mx-auto mb-2" />
                </div>
              ) : (
                <>
                  <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-white block">New sign-ups</span>
                      <span className="text-[11px] text-zinc-400">
                        {signupsEnabled ? 'Anyone can create a NOOB account.' : 'New accounts are paused — the sign-up screen shows a notice instead.'}
                      </span>
                    </div>
                    <button onClick={handleToggleSignups} disabled={savingSettings} className="shrink-0 cursor-pointer disabled:opacity-50">
                      {signupsEnabled ? <ToggleRight className="w-9 h-9 text-noob" /> : <ToggleLeft className="w-9 h-9 text-zinc-600" />}
                    </button>
                  </div>

                  <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold text-white block">Whole-app maintenance lock</span>
                        <span className="text-[11px] text-zinc-400">
                          {maintenanceEnabled ? 'Everyone but you sees the message below instead of the app.' : 'The app is open to everyone.'}
                        </span>
                      </div>
                      <button onClick={handleToggleMaintenance} disabled={savingSettings} className="shrink-0 cursor-pointer disabled:opacity-50">
                        {maintenanceEnabled ? <ToggleRight className="w-9 h-9 text-amber-400" /> : <ToggleLeft className="w-9 h-9 text-zinc-600" />}
                      </button>
                    </div>
                    <div>
                      <label className="text-[11px] text-zinc-400 block mb-1.5">Message shown while locked</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={maintenanceMessage}
                          onChange={(e) => setMaintenanceMessage(e.target.value)}
                          className="flex-1 bg-zinc-950 text-xs text-white px-3 py-2 rounded-xl border border-zinc-800 outline-none focus:border-amber-400"
                        />
                        <button
                          onClick={handleSaveMaintenanceMessage}
                          disabled={savingSettings}
                          className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </div>


                  <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-white flex items-center gap-2">
                        <Bot className="w-4 h-4 text-violet-400" /> NOOB AI maintenance lock
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {noobAiMaintenance
                          ? 'NOOB AI is locked: everyone but you sees "NOOB AI is under maintenance" (in the app, at ai.noobsocials.com and on NOOB devices).'
                          : 'NOOB AI (the voice assistant) is open to everyone.'}
                      </span>
                    </div>
                    <button onClick={handleToggleNoobAiMaintenance} disabled={savingSettings} className="shrink-0 cursor-pointer disabled:opacity-50" aria-label="NOOB AI maintenance lock">
                      {noobAiMaintenance ? <ToggleRight className="w-9 h-9 text-violet-400" /> : <ToggleLeft className="w-9 h-9 text-zinc-600" />}
                    </button>
                  </div>

                  <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold text-white flex items-center gap-2">
                          <Radio className="w-4 h-4 text-rose-400" /> NOOB Live Room lock
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {liveLoungeMaintenance
                            ? 'Locked: hosting or joining a Live Lounge room shows the message below instead (you\'re exempt). Live Streaming ("Go Live") is unaffected.'
                            : 'Live Lounge (the meeting room) is open to everyone with access.'}
                        </span>
                      </div>
                      <button onClick={handleToggleLiveLoungeMaintenance} disabled={savingSettings} className="shrink-0 cursor-pointer disabled:opacity-50" aria-label="NOOB Live Room lock">
                        {liveLoungeMaintenance ? <ToggleRight className="w-9 h-9 text-rose-400" /> : <ToggleLeft className="w-9 h-9 text-zinc-600" />}
                      </button>
                    </div>
                    <div>
                      <label className="text-[11px] text-zinc-400 block mb-1.5">Message shown while locked</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={liveLoungeMaintenanceMessage}
                          onChange={(e) => setLiveLoungeMaintenanceMessage(e.target.value)}
                          className="flex-1 bg-zinc-950 text-xs text-white px-3 py-2 rounded-xl border border-zinc-800 outline-none focus:border-rose-400"
                        />
                        <button
                          onClick={handleSaveLiveLoungeMaintenanceMessage}
                          disabled={savingSettings}
                          className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold text-white flex items-center gap-2">
                          <Music className="w-4 h-4 text-noob" /> Hide the Music page
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {musicPageHidden
                            ? 'Hidden: the Music tab is gone from the bottom bar (and the side menu on computers) for everyone, and the other icons spread out to fill the space. Nothing is deleted. Switch it off to bring the page back. It reaches people within a couple of minutes.'
                            : 'Showing: everyone has the Music tab. Switch this on to hide the page for everyone; the other icons in the bottom bar then grow to fill the space.'}
                        </span>
                      </div>
                      <button onClick={handleToggleMusicPageHidden} disabled={savingSettings} className="shrink-0 cursor-pointer disabled:opacity-50" aria-label="Hide the Music page">
                        {musicPageHidden ? <ToggleRight className="w-9 h-9 text-noob" /> : <ToggleLeft className="w-9 h-9 text-zinc-600" />}
                      </button>
                    </div>
                  </div>

                  <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold text-white flex items-center gap-2">
                          <Trophy className="w-4 h-4 text-red-400" /> NOOB Rooms on/off
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {noobRoomsEnabled
                            ? 'NOOB Rooms is open to everyone. The lobby and any open room poll Supabase continuously while in use.'
                            : "Off: starting or joining a room shows the message below instead (you're exempt). Turn it back on any time — nothing is deleted."}
                        </span>
                      </div>
                      <button onClick={handleToggleNoobRoomsEnabled} disabled={savingSettings} className="shrink-0 cursor-pointer disabled:opacity-50" aria-label="NOOB Rooms on/off">
                        {noobRoomsEnabled ? <ToggleRight className="w-9 h-9 text-noob" /> : <ToggleLeft className="w-9 h-9 text-zinc-600" />}
                      </button>
                    </div>
                    <div>
                      <label className="text-[11px] text-zinc-400 block mb-1.5">Message shown while off</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={noobRoomsDisabledMessage}
                          onChange={(e) => setNoobRoomsDisabledMessage(e.target.value)}
                          className="flex-1 bg-zinc-950 text-xs text-white px-3 py-2 rounded-xl border border-zinc-800 outline-none focus:border-red-400"
                        />
                        <button
                          onClick={handleSaveNoobRoomsDisabledMessage}
                          disabled={savingSettings}
                          className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-white flex items-center gap-2">
                        <Rocket className="w-4 h-4 text-orange-300" /> SparkX registration
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {sparkxOpen ? 'Open: the rocket on the feed opens the SparkX registration form.' : 'Closed: the rocket shows "Registration closed".'}
                      </span>
                    </div>
                    <button onClick={handleToggleSparkx} disabled={savingSettings} className="shrink-0 cursor-pointer disabled:opacity-50" aria-label="SparkX registration">
                      {sparkxOpen ? <ToggleRight className="w-9 h-9 text-orange-300" /> : <ToggleLeft className="w-9 h-9 text-zinc-600" />}
                    </button>
                  </div>

                  <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-white flex items-center gap-2">
                        <Handshake className="w-4 h-4 text-violet-300" /> Join the NOOB team
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {joinTeamOpen ? 'Open: the join button shows on the feed and Explore.' : 'Closed: the join button is hidden; shared join links say "Applications closed".'}
                      </span>
                    </div>
                    <button onClick={handleToggleJoinTeam} disabled={savingSettings} className="shrink-0 cursor-pointer disabled:opacity-50" aria-label="Join the NOOB team applications">
                      {joinTeamOpen ? <ToggleRight className="w-9 h-9 text-violet-400" /> : <ToggleLeft className="w-9 h-9 text-zinc-600" />}
                    </button>
                  </div>

                  <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-white flex items-center gap-2">
                        <ShoppingBag className="w-4 h-4 text-orange-400" /> Shop NOOB orders
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {storeOrdersEnabled ? 'Customers can place new orders.' : 'New orders are paused — the delivery charge stays as set in the Shop.'}
                      </span>
                    </div>
                    <button onClick={handleToggleStoreOrders} disabled={savingSettings} className="shrink-0 cursor-pointer disabled:opacity-50">
                      {storeOrdersEnabled ? <ToggleRight className="w-9 h-9 text-orange-400" /> : <ToggleLeft className="w-9 h-9 text-zinc-600" />}
                    </button>
                  </div>

                  {/* Shareable links */}
                  <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 space-y-4">
                    <span className="text-xs font-bold text-white flex items-center gap-2">
                      <LinkIcon className="w-4 h-4 text-cyan-400" /> Share Links
                    </span>

                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-white block">NOOB App</span>
                        <span className="text-[10px] text-zinc-500 truncate block">{appLink}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => copyLink('app', appLink)}
                          className="p-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg cursor-pointer"
                          title="Copy link"
                        >
                          {copiedLinkKey === 'app' ? <Check className="w-3.5 h-3.5 text-noob" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => shareLink('app', 'NOOB', appLink)}
                          className="p-2 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 rounded-lg cursor-pointer"
                          title="Share"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-3 border-t border-zinc-800/60">
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-white block">Apply to Join Us</span>
                        <span className="text-[10px] text-zinc-500 truncate block">{joinTeamLink}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => copyLink('join', joinTeamLink)}
                          className="p-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg cursor-pointer"
                          title="Copy link"
                        >
                          {copiedLinkKey === 'join' ? <Check className="w-3.5 h-3.5 text-noob" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => shareLink('join', 'Join the NOOB team', joinTeamLink)}
                          className="p-2 bg-violet-500/15 hover:bg-violet-500/25 text-violet-300 rounded-lg cursor-pointer"
                          title="Share"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                  </div>

                  {/* NOOB Live Lounge coupons */}
                  <div className="p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800 space-y-3">
                    <span className="text-xs font-bold text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-purple-400" /> NOOB Live Lounge coupons
                    </span>
                    <p className="text-[11px] text-zinc-400">
                      Each code gives one account a free, forever unlock of Live Streaming + the Live Lounge meeting room — a one-time 20,000,000,000-point purchase otherwise.
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={loungeGenerateCount}
                        onChange={(e) => setLoungeGenerateCount(e.target.value)}
                        className="w-20 bg-zinc-950 text-xs text-white px-3 py-2 rounded-xl border border-zinc-800 outline-none focus:border-purple-400"
                      />
                      <button
                        onClick={handleGenerateLoungeCoupons}
                        disabled={generatingLoungeCoupons}
                        className="flex items-center gap-1.5 px-3 py-2 bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-300 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" /> {generatingLoungeCoupons ? 'Generating…' : 'Generate'}
                      </button>
                    </div>

                    {justGeneratedCodes.length > 0 && (
                      <div className="p-3 bg-purple-500/10 border border-purple-500/30 rounded-xl space-y-1">
                        <span className="text-[10px] font-bold text-purple-300 uppercase">Just generated — copy these now</span>
                        {justGeneratedCodes.map((c) => (
                          <p key={c} className="text-xs font-mono text-white">{c}</p>
                        ))}
                      </div>
                    )}

                    {loadingLoungeCoupons ? (
                      <div className="py-4 text-center"><Loader2 className="w-4 h-4 animate-spin text-purple-400 mx-auto" /></div>
                    ) : liveLoungeCoupons.length > 0 && (
                      <div className="max-h-48 overflow-y-auto space-y-1 pt-1 border-t border-zinc-800/60">
                        {liveLoungeCoupons.map((c) => (
                          <div key={c.code} className="flex items-center justify-between text-[11px] py-1">
                            <span className="font-mono text-zinc-300">{c.code}</span>
                            {c.redeemedBy ? (
                              <span className="text-zinc-500">used by @{c.redeemedBy}</span>
                            ) : (
                              <span className="text-noob font-bold flex items-center gap-1"><Ticket className="w-3 h-3" /> unused</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-zinc-500">You do not have access to this section.</div>
          )}
        </div>
        </>
        )}

        {/* Modal Footer */}
        {!phone && (
        <div className="p-3 bg-zinc-900/80 border-t border-zinc-800 flex items-center justify-between text-[11px] text-zinc-400">
          <span>NOOB Admin Engine v2.0 • Real-time Account Oversight</span>
          {!fullPage && (
            <button onClick={onClose} className="text-white hover:underline cursor-pointer font-bold">
              Close Panel
            </button>
          )}
        </div>
        )}
        {phone && <PhoneBottomBar items={phoneItems} view={phoneView} activeKey={activeTab} onHome={() => setPhoneView('home')} onOpen={openPhoneSection} />}
      </div>

      {/* Confirmation Sub-Modal for Suspending */}
      {selectedUserForSuspend && (
        <div className="fixed inset-0 z-60 bg-black/90 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-zinc-950 border border-red-500/50 rounded-3xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-red-400">
              <ShieldAlert className="w-6 h-6" />
              <h3 className="text-base font-black text-white">Suspend @{selectedUserForSuspend.username}?</h3>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Suspending this account will block their login access and flag their profile. You can reverse this anytime from the admin panel.
            </p>

            <div>
              <label className="text-xs text-zinc-300 font-bold block mb-1">Reason for Suspension</label>
              <input
                type="text"
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="e.g. Violation of community safety guidelines"
                className="w-full bg-zinc-900 text-xs text-white p-2.5 rounded-xl border border-zinc-800 outline-none focus:border-red-500"
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={() => setSelectedUserForSuspend(null)}
                className="flex-1 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleToggleSuspend(selectedUserForSuspend, true, suspendReason)}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-black shadow-lg cursor-pointer"
              >
                Confirm Suspension
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Points-adjustment sub-modal */}
      {selectedUserForPoints && (
        <div className="fixed inset-0 z-60 bg-black/90 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-zinc-950 border border-amber-500/50 rounded-3xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-amber-400">
              <Coins className="w-6 h-6" />
              <h3 className="text-base font-black text-white">Adjust @{selectedUserForPoints.username}'s Points</h3>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Current balance: <span className="text-white font-bold">{(selectedUserForPoints.noobPoints || 0).toLocaleString()} noobs</span>.
              Set a new balance below — use this to correct a duped/exploited amount.
            </p>

            <div>
              <label className="text-xs text-zinc-300 font-bold block mb-1">New Balance</label>
              <input
                type="number"
                min={0}
                value={pointsInput}
                onChange={(e) => setPointsInput(e.target.value)}
                className="w-full bg-zinc-900 text-xs text-white p-2.5 rounded-xl border border-zinc-800 outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="text-xs text-zinc-300 font-bold block mb-1">Reason (optional)</label>
              <input
                type="text"
                value={pointsReason}
                onChange={(e) => setPointsReason(e.target.value)}
                placeholder="e.g. Corrected an exploited game-payout bug"
                className="w-full bg-zinc-900 text-xs text-white p-2.5 rounded-xl border border-zinc-800 outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={() => setSelectedUserForPoints(null)}
                className="flex-1 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const parsed = Number(pointsInput);
                  if (!Number.isFinite(parsed) || parsed < 0) {
                    setStatusMessage({ text: 'Enter a valid, non-negative number.', type: 'error' });
                    return;
                  }
                  handleAdjustPoints(selectedUserForPoints, parsed);
                }}
                disabled={actionLoading === selectedUserForPoints.id}
                className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black rounded-xl text-xs font-black shadow-lg cursor-pointer"
              >
                {actionLoading === selectedUserForPoints.id ? 'Updating...' : 'Update Balance'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Account Details Sub-Modal — everything GET /api/admin/users
          returns except the password, which the server never sends here in
          the first place (sanitizeUser strips it before this data leaves
          the server). */}
      {selectedUserForDetails && (
        <div className="fixed inset-0 z-60 bg-black/90 flex items-center justify-center p-4" data-testid="admin-user-details">
          <div className="aud w-full max-w-lg rounded-3xl shadow-2xl flex flex-col max-h-[85vh] overflow-hidden" role="dialog" aria-modal="true" aria-label="User details">
            <div className="aud-head">
              <div className="aud-top">
                <button type="button" onClick={() => setSelectedUserForDetails(null)} className="aud-x" aria-label="Back" title="Back (Esc)">
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <img
                  src={selectedUserForDetails.avatar || '/noob-logo-circle.png'}
                  alt={selectedUserForDetails.username}
                  className="aud-ava"
                  referrerPolicy="no-referrer"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h3 className="aud-name block truncate">
                      {selectedUserForDetails.displayName || selectedUserForDetails.username}
                    </h3>
                    {selectedUserForDetails.isVerified && <VerifiedBadge size="sm" />}
                  </div>
                  <span className="aud-user block truncate">@{selectedUserForDetails.username}</span>
                </div>
              </div>
              <div className="aud-tags">
                <span className="aud-tag" data-k="acc">{selectedUserForDetails.accountType || 'public'}</span>
                {selectedUserForDetails.isBusiness && <span className="aud-tag">Business</span>}
                <span className="aud-tag">{selectedUserForDetails.proTier ? `Pro ${selectedUserForDetails.proTier}` : 'Free plan'}</span>
                <span className="aud-tag">{selectedUserForDetails.isVerified ? 'Verified' : 'Not verified'}</span>
                {selectedUserForDetails.isSuspended && <span className="aud-tag" data-k="bad">Suspended</span>}
              </div>
              <div className="aud-nums">
                {([['followers', 'Followers', selectedUserForDetails.followersCount], ['following', 'Following', selectedUserForDetails.followingCount], ['posts', 'Posts', selectedUserForDetails.postsCount]] as const).map(([k, label, n]) => (
                  <button key={k} type="button" className="aud-num" data-on={audList === k ? '1' : undefined} aria-pressed={audList === k} onClick={() => setAudList(audList === k ? null : k)} data-testid={`aud-open-${k}`} title={`See ${label.toLowerCase()}`}>
                    <b className="block truncate">{(n || 0).toLocaleString()}</b><span>{label}</span>
                  </button>
                ))}
                <div className="aud-num"><b className="block truncate">{formatNoobPoints(selectedUserForDetails.noobPoints || 0)}</b><span>NOOBs</span></div>
              </div>
            </div>

            {audList && (() => {
              const u = selectedUserForDetails;
              const people = audList === 'followers' ? usersList.filter((x) => x.id !== u.id && (x.followingIds || []).includes(u.id))
                : audList === 'following' ? (u.followingIds || []).map((id) => usersList.find((x) => x.id === id)).filter((x): x is User => !!x) : [];
              const title = audList === 'followers' ? 'Followers' : audList === 'following' ? 'Following' : 'Posts';
              const count = audList === 'posts' ? audPosts.items.length : people.length;
              return (
                <div ref={userDetailBodyRef} tabIndex={0} className="aud-body" data-testid="admin-user-details-list" aria-label={`${title}, scrollable`}>
                  <div className="aud-listhead">
                    <button type="button" className="aud-x" onClick={() => setAudList(null)} aria-label="Back to the details" title="Back to the details"><ChevronLeft className="w-5 h-5" /></button>
                    <div className="min-w-0 flex-1">
                      <p className="aud-name block truncate !text-[16px]">{title} of @{u.username}</p>
                      <p className="aud-user block truncate">{audList === 'posts' && audPosts.loading ? 'Loading…' : `${count.toLocaleString()} shown`}</p>
                    </div>
                  </div>
                  {audList !== 'posts' ? (
                    people.length === 0 ? <p className="aud-empty">{audList === 'followers' ? 'Nobody follows this account yet.' : 'This account does not follow anyone yet.'}</p> : (
                      <div className="aud-box">
                        {people.map((x) => (
                          <div key={x.id} className="flex items-center gap-3">
                            <button type="button" className="aud-person min-w-0" onClick={() => { setAudList(null); setSelectedUserForDetails(x); }} title="Open this person's details">
                              <img src={x.avatar || '/noob-logo-circle.png'} alt="" className="w-10 h-10 rounded-full object-cover shrink-0" referrerPolicy="no-referrer" loading="lazy" />
                              <span className="min-w-0 flex-1 text-left">
                                <span className="flex items-center gap-1 min-w-0"><span className="aud-pn block truncate">{x.displayName || x.username}</span>{x.isVerified && <VerifiedBadge size="sm" />}</span>
                                <span className="aud-pu block truncate">@{x.username}</span>
                              </span>
                              <ChevronRight className="w-4 h-4 shrink-0 opacity-50" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )
                  ) : audPosts.loading && audPosts.items.length === 0 ? <p className="aud-empty">Loading the posts…</p>
                    : audPosts.error ? <p className="aud-empty">Could not load the posts. <button type="button" className="underline cursor-pointer" onClick={() => setAudPostsKey((k) => k + 1)}>Try again</button></p>
                    : audPosts.items.length === 0 ? <p className="aud-empty">This account has no posts.</p> : (
                      <div className="aud-posts">
                        {audPosts.items.map((post) => {
                          const first = post.slides?.[0];
                          return (
                            <div key={post.id} className="aud-post">
                              <span className="aud-post-m">
                                {first && first.mediaType === 'image' ? <img src={first.mediaUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                                  : first && first.mediaType === 'video' ? <video src={first.mediaUrl} muted playsInline preload="metadata" />
                                  : <span className="aud-post-t">{(post.caption || 'Text post').slice(0, 80)}</span>}
                                {(post.slides?.length || 0) > 1 && <span className="aud-post-n">{post.slides.length}</span>}
                              </span>
                              <span className="aud-post-c block truncate">{post.caption || 'No caption'}</span>
                              <span className="aud-post-s block truncate">{(post.likesCount || 0).toLocaleString()} likes · {(post.commentsCount || 0).toLocaleString()} comments · {formatRelativeTime(post.createdAt)}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                </div>
              );
            })()}
            <div ref={audList ? undefined : userDetailBodyRef} tabIndex={0} className={audList ? "hidden" : "aud-body"} data-testid="admin-user-details-body" aria-label="User details, scrollable">
              {/* Contact Information */}
              <div className="space-y-2">
                <span className="aud-h">
                  <Mail className="w-3.5 h-3.5" /> Contact Information
                </span>
                <div className="aud-box">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500">Email</span>
                    <span className="aud-val"><span>{selectedUserForDetails.email || 'Not provided'}</span>{selectedUserForDetails.email ? <button type="button" className="aud-copy" data-done={audCopied === 'email' ? '1' : undefined} onClick={() => audCopy('email', String(selectedUserForDetails.email))} aria-label="Copy" title="Copy">{audCopied === 'email' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}</button> : null}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500 flex items-center gap-1"><Phone className="w-3 h-3" /> Phone</span>
                    <span className="aud-val"><span>{selectedUserForDetails.mobileNumber ? `${selectedUserForDetails.countryCode || ''} ${selectedUserForDetails.mobileNumber}`.trim() : 'Not provided'}</span>{selectedUserForDetails.mobileNumber ? <button type="button" className="aud-copy" data-done={audCopied === 'phone' ? '1' : undefined} onClick={() => audCopy('phone', String(selectedUserForDetails.mobileNumber))} aria-label="Copy" title="Copy">{audCopied === 'phone' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}</button> : null}</span>
                  </div>
                  {(() => {
                    const pf = phoneFacts(selectedUserForDetails.countryCode, selectedUserForDetails.mobileNumber);
                    if (!pf) return null;
                    const signedUpAs = [selectedUserForDetails.firstName, selectedUserForDetails.lastName].filter(Boolean).join(' ') || selectedUserForDetails.displayName;
                    return (
                      <div className="aud-sub space-y-1.5" data-testid="phone-lookup">
                        <div className="flex items-center justify-between gap-3 text-[11px]"><span className="text-zinc-500">Full number</span><span className="text-zinc-200 font-mono">{pf.e164}</span></div>
                        <div className="flex items-center justify-between gap-3 text-[11px]"><span className="text-zinc-500">Country</span><span className="text-zinc-200">{pf.countryName || pf.iso || 'Unknown'}</span></div>
                        <div className="flex items-center justify-between gap-3 text-[11px]"><span className="text-zinc-500">Name given at sign-up</span><span className="text-zinc-200 text-right" data-testid="phone-signup-name">{signedUpAs || 'Not provided'}</span></div>
                        <p className="text-[10px] leading-snug text-zinc-500">This is the name the person typed in themselves. NOOB cannot see the name a phone company has on record for a number.</p>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Personal Details */}
              <div className="space-y-2">
                <span className="aud-h">
                  <Cake className="w-3.5 h-3.5" /> Personal Details
                </span>
                <div className="aud-box">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500">Date of Birth</span>
                    <span className="text-xs text-white font-medium">
                      {selectedUserForDetails.dateOfBirth || 'Not provided'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500">Age</span>
                    <span className="text-xs text-white font-medium">
                      {calculateAge(selectedUserForDetails.dateOfBirth)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500">Gender</span>
                    <span className="text-xs text-white font-medium">{selectedUserForDetails.gender || 'Not provided'}</span>
                  </div>
                  {selectedUserForDetails.pronouns && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-zinc-500">Pronouns</span>
                      <span className="text-xs text-white font-medium">{selectedUserForDetails.pronouns}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500 flex items-center gap-1"><MapPin className="w-3 h-3" /> City</span>
                    <span className="text-xs text-white font-medium">{selectedUserForDetails.city || 'Not provided'}</span>
                  </div>
                  {selectedUserForDetails.website && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-zinc-500 flex items-center gap-1"><Globe2 className="w-3 h-3" /> Website</span>
                      <span className="text-xs text-white font-medium truncate max-w-[60%]">{selectedUserForDetails.website}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Business Details (only if this is a business account) */}
              {selectedUserForDetails.isBusiness && (
                <div className="space-y-2">
                  <span className="aud-h">
                    <Briefcase className="w-3.5 h-3.5" /> Business Details
                  </span>
                  <div className="aud-box">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-zinc-500">Category</span>
                      <span className="text-xs text-white font-medium">{selectedUserForDetails.businessCategory || 'Not provided'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-zinc-500">Business Email</span>
                      <span className="text-xs text-white font-medium break-all text-right">{selectedUserForDetails.businessEmail || 'Not provided'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-zinc-500">Business Phone</span>
                      <span className="text-xs text-white font-medium">{selectedUserForDetails.businessPhone || 'Not provided'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-zinc-500">Address</span>
                      <span className="text-xs text-white font-medium text-right">{selectedUserForDetails.businessAddress || 'Not provided'}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Account Info */}
              <div className="space-y-2">
                <span className="aud-h">
                  <Fingerprint className="w-3.5 h-3.5" /> Account Info
                </span>
                <div className="aud-box">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500">Account ID</span>
                    <span className="aud-val"><span>{selectedUserForDetails.id}</span>{selectedUserForDetails.id ? <button type="button" className="aud-copy" data-done={audCopied === 'id' ? '1' : undefined} onClick={() => audCopy('id', String(selectedUserForDetails.id))} aria-label="Copy" title="Copy">{audCopied === 'id' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}</button> : null}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500">Account Type</span>
                    <span className="text-xs text-white font-medium capitalize">{selectedUserForDetails.accountType}</span>
                  </div>
                  {main && (
                    <div className="space-y-1.5" data-testid="admin-account-type">
                      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Change the account type">
                        {(['public', 'private', 'business'] as const).map((t) => {
                          const on = (selectedUserForDetails.accountType || 'public') === t;
                          return (
                            <button
                              key={t}
                              type="button"
                              onClick={() => void handleSetAccountType(selectedUserForDetails, t)}
                              disabled={on || actionLoading === selectedUserForDetails.id}
                              aria-pressed={on}
                              data-testid={`admin-set-type-${t}`}
                              className={`py-1.5 rounded-lg text-[11px] font-bold capitalize cursor-pointer transition-colors ${on ? 'bg-white text-black' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'} disabled:cursor-default disabled:opacity-60`}
                            >
                              {t}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[10px] text-zinc-500">Changing the type does not notify the person.</p>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500">Verification</span>
                    <span className="text-xs text-white font-medium capitalize">
                      {selectedUserForDetails.isVerified ? selectedUserForDetails.verificationTier || 'Verified' : 'Not Verified'}
                    </span>
                  </div>
                  {main && (
                    <button
                      onClick={() => handleSetVerification(selectedUserForDetails, !selectedUserForDetails.isVerified)}
                      disabled={actionLoading === selectedUserForDetails.id}
                      className={`w-full py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors ${
                        selectedUserForDetails.isVerified
                          ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700 border border-zinc-700'
                          : 'bg-white text-black hover:bg-zinc-200'
                      }`}
                    >
                      {actionLoading === selectedUserForDetails.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BadgeCheck className="w-3.5 h-3.5" />}
                      {selectedUserForDetails.isVerified ? 'Remove verified badge' : 'Verify this account (badge + notification + e-mail)'}
                    </button>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500">NOOB Pro</span>
                    <span className="text-xs text-white font-medium capitalize">{selectedUserForDetails.proTier ? `${selectedUserForDetails.proTier}${selectedUserForDetails.proRenewsAt ? ` · until ${new Date(selectedUserForDetails.proRenewsAt).toLocaleDateString()}` : ''}` : 'None'}</span>
                  </div>
                  {main && (
                    <div className="space-y-2" data-testid="admin-pro-controls">
                      <div className="flex gap-2">
                        <select value={proTierPick} onChange={(e) => setProTierPick(e.target.value)} aria-label="Pro plan" className="flex-1 min-w-0 px-2 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white">
                          {['starter', 'plus', 'pro', 'elite', 'ultimate'].map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
                        </select>
                        <input value={proDaysPick} onChange={(e) => setProDaysPick(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" aria-label="Days" className="w-20 px-2 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white text-center" />
                        <span className="self-center text-[11px] text-zinc-500">days</span>
                      </div>
                      <button
                        onClick={() => handleSetPro(selectedUserForDetails, proTierPick)}
                        disabled={actionLoading === selectedUserForDetails.id}
                        className="w-full py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 bg-white text-black hover:bg-zinc-200 transition-colors"
                      >
                        {actionLoading === selectedUserForDetails.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BadgeCheck className="w-3.5 h-3.5" />}
                        {selectedUserForDetails.proTier ? 'Change / extend the subscription (free, with notification)' : 'Start a subscription (free, with notification)'}
                      </button>
                      {selectedUserForDetails.proTier && (
                        <button onClick={() => handleSetPro(selectedUserForDetails, null)} disabled={actionLoading === selectedUserForDetails.id} className="w-full py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 border border-zinc-700 transition-colors">End the subscription</button>
                      )}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500 flex items-center gap-1">
                      {selectedUserForDetails.pushEnabled ? <BellRing className="w-3 h-3" /> : <BellOff className="w-3 h-3" />} Notifications
                    </span>
                    <span className={`text-xs font-medium text-right ${selectedUserForDetails.pushEnabled ? 'text-emerald-400' : 'text-zinc-400'}`}>
                      {selectedUserForDetails.pushEnabled
                        ? `On${pushKindLabel(selectedUserForDetails.pushKind) ? ` · ${pushKindLabel(selectedUserForDetails.pushKind)}` : ''}${selectedUserForDetails.pushUpdatedAt ? ` · confirmed ${formatRelativeTime(selectedUserForDetails.pushUpdatedAt)}` : ''}`
                        : 'Off — has not allowed notifications'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-zinc-500">NOOB Pro</span>
                    <span className="text-xs text-white font-medium capitalize">
                      {selectedUserForDetails.proTier ? `${selectedUserForDetails.proTier} (${selectedUserForDetails.proBilling || 'monthly'})` : 'Free plan'}
                    </span>
                  </div>
                  {selectedUserForDetails.isSuspended && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-zinc-500">Suspension Reason</span>
                      <span className="text-xs text-red-400 font-medium text-right">{selectedUserForDetails.suspendedReason || 'Not specified'}</span>
                    </div>
                  )}
                  {/* Exact join time and last known IP — kept together at the
                      bottom of the card since these two are the pieces an
                      admin actually pulls this panel up to check. */}
                  <div className="space-y-2.5">
                    {(selectedUserForDetails as any).createdAt && (
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[11px] text-zinc-500 shrink-0">Joined</span>
                        <span className="text-xs text-white font-medium text-right break-all">
                          {formatExactDateTime((selectedUserForDetails as any).createdAt)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-zinc-500 shrink-0 flex items-center gap-1">
                        <Fingerprint className="w-3 h-3" /> IP Address
                      </span>
                      <span className="aud-val"><span>{(selectedUserForDetails as any).ipAddress || 'Not recorded'}</span>{(selectedUserForDetails as any).ipAddress ? <button type="button" className="aud-copy" data-done={audCopied === 'ip' ? '1' : undefined} onClick={() => audCopy('ip', String((selectedUserForDetails as any).ipAddress))} aria-label="Copy" title="Copy">{audCopied === 'ip' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}</button> : null}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-zinc-500 shrink-0 flex items-center gap-1">
                        <Smartphone className="w-3 h-3" /> Sign-up Platform
                      </span>
                      <span className="text-[11px] text-zinc-300 text-right">
                        {(selectedUserForDetails as any).signupPlatform || 'Not recorded'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* every NOOB Points transaction of this user */}
              <AdminUserTransactions userId={selectedUserForDetails.id} />

              {/* Platform Activity Stats */}
              <div className="space-y-2">
                <span className="aud-h">
                  <Users className="w-3.5 h-3.5" /> Platform Stats
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <div className="aud-stat p-2.5 text-center">
                    <span className="text-sm font-black text-white block">{selectedUserForDetails.followersCount || 0}</span>
                    <span className="text-[10px] text-zinc-500">Followers</span>
                  </div>
                  <div className="aud-stat p-2.5 text-center">
                    <span className="text-sm font-black text-white block">{selectedUserForDetails.followingCount || 0}</span>
                    <span className="text-[10px] text-zinc-500">Following</span>
                  </div>
                  <div className="aud-stat p-2.5 text-center">
                    <span className="text-sm font-black text-white block">{selectedUserForDetails.postsCount || 0}</span>
                    <span className="text-[10px] text-zinc-500">Posts</span>
                  </div>
                  <div className="aud-stat p-2.5 text-center">
                    <span className="text-sm font-black text-amber-400 block">{(selectedUserForDetails.noobPoints || 0).toLocaleString()}</span>
                    <span className="text-[10px] text-zinc-500">NOOB Points</span>
                  </div>
                  <div className="aud-stat p-2.5 text-center">
                    <span className="text-sm font-black text-white block">{selectedUserForDetails.gamesPlayedCount || 0}</span>
                    <span className="text-[10px] text-zinc-500">Games Played</span>
                  </div>
                  <div className="aud-stat p-2.5 text-center">
                    <span className="text-sm font-black text-white block">{selectedUserForDetails.gamesWonCount || 0}</span>
                    <span className="text-[10px] text-zinc-500">Games Won</span>
                  </div>
                </div>
              </div>

              {selectedUserForDetails.bio && (
                <div className="space-y-2">
                  <span className="aud-h">Bio</span>
                  <div className="aud-box !py-3 text-[13px] leading-relaxed break-words">
                    {selectedUserForDetails.bio}
                  </div>
                </div>
              )}
            </div>

            <div className="aud-foot">
              <span className="aud-hint block truncate">Scroll with the wheel, touchpad or the arrow keys. Esc closes.</span>
              <button type="button" onClick={() => setSelectedUserForDetails(null)} className="aud-close">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation — one account, several selected, or approving a delegate's request. Deleting is
          the only action on this panel that asks for the NOOB account's own password; nothing else does. */}
      {deleteTarget && (() => {
        const needsPassword = deleteTarget.kind !== 'single' || main;
        const title =
          deleteTarget.kind === 'single' ? `Delete @${deleteTarget.user.username}?` :
          deleteTarget.kind === 'bulk' ? `Delete ${deleteTarget.ids.length} accounts?` :
          `Approve deleting @${deleteTarget.request.target.username}?`;
        const body =
          deleteTarget.kind === 'request'
            ? `@${deleteTarget.request.requestedBy.username} asked for this. Approving permanently deletes the account along with everything it made — this cannot be undone.`
            : 'This permanently deletes the account along with every post, reel, and comment it authored. This cannot be undone — suspend the account instead if you just want to block their access.';
        const close = () => { setDeleteTarget(null); setDeletePassword(''); setDeletePasswordError(''); };
        return (
          <div className="fixed inset-0 z-60 bg-black/90 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-zinc-950 border border-red-500/50 rounded-3xl p-5 space-y-4 shadow-2xl">
              <div className="flex items-center gap-3 text-red-400">
                <Trash2 className="w-6 h-6" />
                <h3 className="text-base font-black text-white">{title}</h3>
              </div>

              <p className="text-xs text-zinc-400 leading-relaxed">{body}</p>

              {needsPassword && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-zinc-400 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" /> Your NOOB account password
                  </label>
                  <input
                    type="password"
                    autoFocus
                    value={deletePassword}
                    onChange={(e) => { setDeletePassword(e.target.value); setDeletePasswordError(''); }}
                    onKeyDown={(e) => { if (e.key === 'Enter' && deletePassword && !deleteBusy) handleConfirmDelete(); }}
                    placeholder="Password"
                    className="w-full bg-zinc-900 text-xs text-white px-3 py-2.5 rounded-xl border border-zinc-800 outline-none focus:border-red-500"
                  />
                  {deletePasswordError && <p className="text-[11px] text-red-400">{deletePasswordError}</p>}
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <button onClick={close} className="flex-1 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 rounded-xl text-xs font-bold cursor-pointer">
                  Cancel
                </button>
                <button
                  onClick={handleConfirmDelete}
                  disabled={deleteBusy || (needsPassword && !deletePassword)}
                  className="flex-1 py-2.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded-xl text-xs font-black shadow-lg cursor-pointer"
                >
                  {deleteBusy ? 'Working...' : deleteTarget.kind === 'request' ? 'Approve & Delete' : 'Permanently Delete'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Admin access editor: tick exactly what this person may do */}
      {contentPreview && (() => {
        const media = mediaOf(contentPreview.item);
        const m = media[contentPreview.index];
        const go = (d: number) => setContentPreview((p) => (p ? { ...p, index: (p.index + d + media.length) % media.length } : p));
        return (
          <div className="fixed inset-0 z-[120] bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4" onClick={() => setContentPreview(null)}>
            <div className="w-full max-w-lg flex items-center justify-between mb-3" onClick={(e) => e.stopPropagation()}>
              <div className="min-w-0">
                <span className="text-sm font-bold text-white block truncate">@{contentPreview.item.username}</span>
                <span className="text-[11px] text-zinc-400">{formatExactDateTime(contentPreview.item.createdAt)}</span>
              </div>
              <button onClick={() => setContentPreview(null)} className="p-2 rounded-full bg-zinc-800 text-white cursor-pointer" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative w-full max-w-lg max-h-[75vh] flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
              {m?.type === 'video' ? (
                <video key={m.url} src={m.url} controls autoPlay playsInline className="max-h-[75vh] max-w-full rounded-2xl bg-black" />
              ) : m?.url ? (
                <img src={m.url} alt="" className="max-h-[75vh] max-w-full rounded-2xl object-contain" referrerPolicy="no-referrer" />
              ) : null}
              {media.length > 1 && (
                <>
                  <button onClick={() => go(-1)} className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 text-white cursor-pointer" aria-label="Previous">
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button onClick={() => go(1)} className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 text-white cursor-pointer" aria-label="Next">
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  <span className="absolute bottom-2 left-1/2 -translate-x-1/2 text-[11px] font-bold bg-black/70 text-white px-2 py-0.5 rounded-full">
                    {contentPreview.index + 1}/{media.length}
                  </span>
                </>
              )}
            </div>
            {(contentPreview.item.title || contentPreview.item.caption || contentPreview.item.text) && (
              <p className="w-full max-w-lg text-xs text-zinc-300 mt-3" onClick={(e) => e.stopPropagation()}>
                {contentPreview.item.title || contentPreview.item.caption || contentPreview.item.text}
              </p>
            )}
          </div>
        );
      })()}

      {staffEditor && (
        <div className="fixed inset-0 z-60 bg-black/90 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-zinc-950 border border-sky-500/40 rounded-3xl shadow-2xl flex flex-col max-h-[88vh]">
            <div className="p-5 border-b border-zinc-800 flex items-center gap-3 shrink-0">
              <img src={staffEditor.avatar || '/noob-logo-circle.png'} alt="" className="w-10 h-10 rounded-full object-cover border border-zinc-700 shrink-0" referrerPolicy="no-referrer" />
              <div className="min-w-0">
                <h3 className="text-sm font-black text-white truncate">
                  {staffEditor.existing ? 'Change' : 'Give'} admin access — @{staffEditor.username}
                </h3>
                <p className="text-[11px] text-zinc-400">Tick everything this person is allowed to do. Anything left unticked stays blocked.</p>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-2">
              <div className="flex items-center justify-end gap-3 text-[11px] font-bold">
                <button type="button" onClick={() => setEditorPerms(ADMIN_PERMISSIONS.map((p) => p.key))} className="text-sky-300 hover:underline cursor-pointer">Tick all</button>
                <button type="button" onClick={() => setEditorPerms([])} className="text-zinc-400 hover:underline cursor-pointer">Untick all</button>
              </div>
              {ADMIN_PERMISSIONS.map((p) => {
                const checked = editorPerms.includes(p.key);
                return (
                  <label
                    key={p.key}
                    className={`flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition-colors ${
                      checked ? 'bg-sky-500/10 border-sky-500/40' : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePerm(p.key)}
                      className="mt-0.5 w-4 h-4 accent-sky-400 cursor-pointer shrink-0"
                    />
                    <span className="min-w-0">
                      <span className="text-xs font-bold text-white block">{p.label}</span>
                      <span className="text-[11px] text-zinc-400 block leading-snug">{p.description}</span>
                    </span>
                  </label>
                );
              })}
              {editorPerms.includes('delete_accounts') && (
                <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl p-2.5 leading-snug">
                  Deleting an account can not be undone. Only give this to someone you fully trust.
                </p>
              )}
            </div>

            <div className="p-4 border-t border-zinc-800 shrink-0 space-y-2">
              <p className="text-[10px] text-zinc-500 text-center">@{staffEditor.username} gets a notification when their access changes.</p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setStaffEditor(null)}
                  disabled={savingStaff}
                  className="flex-1 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => saveStaff()}
                  disabled={savingStaff || (editorPerms.length === 0 && !staffEditor.existing)}
                  className="flex-1 py-2.5 bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-black rounded-xl text-xs font-black shadow-lg cursor-pointer"
                >
                  {savingStaff ? 'Saving...' : editorPerms.length === 0 ? 'Remove all access' : `Save (${editorPerms.length} allowed)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {showUserData && main && (
        <React.Suspense fallback={null}>
          <AdminUserDataPage onBack={() => setShowUserData(false)} />
        </React.Suspense>
      )}
    </div>
  );
};
