import { buildPaymentReceipt, showPaymentReceipt } from '../../utils/paymentReceipt';
import './newChatPage.css';
import { showErrorDialog } from '../../utils/errorDialog';
import { useFeatureOn } from '../../utils/featureFlags';
import { EmojiPanel } from './EmojiPanel';
import { setChatMutedFor, fetchChatMuteUntil, muteExpired, muteUntilLabel } from '../../services/chatMuteApi';
import { AnimatedStickerPanel, GifPanel } from './StickerGifPanels';
import { ChatEncryptionModal, EncryptionSettingsModal } from './EncryptionModals';
import { ChatThemeModal } from './ChatThemeModal';
import { LoginScene } from '../Auth/LoginScene';
import '../Auth/loginHero.css';
import { EndToEndEncryption } from '../Legal/EndToEndEncryption';
import { ChatCallModal } from './ChatCallModal';
import { useChatCrypto } from './useChatCrypto';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { linkify } from '../Common/Linkified';
import { createPortal } from 'react-dom';
import {
  Archive,
  ChevronDown,
  Search,
  Pin,
  BellOff,
  Bell,
  MoreVertical,
  Phone,
  Send,
  Mic,
  Image,
  Sparkles,
  Globe,
  Edit2,
  Trash2,
  Clock,
  Music,
  ShieldCheck,
  LockOpen,
  Flame,
  Check,
  CheckCheck,
  Palette,
  ScreenShare,
  X,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Gamepad2,
  Users,
  Plus,
  RefreshCw,
  UserPlus,
  Star,
  PowerOff,
  ShieldAlert,
  AlertTriangle,
  Heart,
  Bot,
  UserX,
  UserCheck,
  Shield,
  Crown,
  Settings,
  Info,
  Lock,
  MessageCircle,
  SquarePen,
  ArrowDownLeft,
  Filter,
  Smile,
  Reply,
  Copy,
  Paperclip,
  Film,
  UserCircle2,
  Youtube,
  MapPinned
} from 'lucide-react';
import { openFamily, preloadFamily } from '../Family/familyStore';
import { copyText, messageCopyText } from '../../utils/clipboard';
import { showNotice } from '../../utils/likeSync';
import { ChatConversation, Message, User, ShopItem } from '../../types';
import { can } from '../../adminAccess';
import { setVisibleInterval } from '../../utils/visibleInterval';
import { forceStripColour } from '../../utils/statusStrip';
import { useHeadColour } from '../../utils/chatHeadColour';
import { MessagesList } from './MessagesList';
import './chatRoom.css';
import { ChatCamera } from './ChatCamera';
import { Sticker as StickerIcon } from 'lucide-react';
import { CardBubble, LocationSheet, PollSheet, EventSheet } from './ChatCards';
import { parseCard, cardText, cardSummary, type ChatCard } from './chatCardFormat';
import { fetchChatAnswers, setChatAnswer, type Answers } from '../../services/chatAnswersApi';
import { MapPin as LocationIcon, BarChart3 as PollIcon, CalendarDays as EventIcon } from 'lucide-react';

const CURATED_GIFS = [
  { id: 'g1', title: 'Victory Dance', url: 'https://i.giphy.com/media/artj92V8o75VPL7AeQ/giphy.gif' },
  { id: 'g2', title: 'GG Game Over', url: 'https://i.giphy.com/media/l41JGlWa1xOjJSsV2/giphy.gif' },
  { id: 'g3', title: 'Mind Blown', url: 'https://i.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif' },
  { id: 'g4', title: 'High Five', url: 'https://i.giphy.com/media/3oEjHV0z8S7WM4MwnK/giphy.gif' },
  { id: 'g5', title: 'Popcorn Time', url: 'https://i.giphy.com/media/gl0mkIZOW6Nwc/giphy.gif' },
  { id: 'g6', title: 'Celebration Cheers', url: 'https://i.giphy.com/media/BPJmthQ3YRwD6QqcVD/giphy.gif' },
  { id: 'g7', title: 'Office Celebration', url: 'https://i.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif' },
  { id: 'g8', title: 'Big Laugh', url: 'https://i.giphy.com/media/xT9IgG50Fb7Mi0prBC/giphy.gif' },
  { id: 'g9', title: 'Suspicious Look', url: 'https://i.giphy.com/media/l3q2K5jinAlChoCLS/giphy.gif' },
  { id: 'g10', title: 'Congratulations', url: 'https://i.giphy.com/media/xT0xezQGU5xCDJuCPe/giphy.gif' },
  { id: 'g11', title: 'Uh Oh', url: 'https://i.giphy.com/media/3o6Zt6ML6BklcajjsA/giphy.gif' },
  { id: 'g12', title: 'Trophy Win', url: 'https://i.giphy.com/media/26u4cqiYI30juCOGY/giphy.gif' },
  { id: 'g13', title: 'Whoo-Hoo!', url: 'https://i.giphy.com/media/xT5LMHxhOfscxPfIfm/giphy.gif' },
  { id: 'g14', title: 'Brilliant!', url: 'https://i.giphy.com/media/26BRBKqUiq586bRVm/giphy.gif' },
  { id: 'g15', title: 'Aw, Sad', url: 'https://i.giphy.com/media/l0HlBO7eyXzSZkJri/giphy.gif' },
  { id: 'g16', title: 'Arcade Bots', url: 'https://i.giphy.com/media/xUPGcguWZHRC2HyBRS/giphy.gif' },
  { id: 'g17', title: 'Cosmic Mind Blown', url: 'https://i.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif' }
];

const CURATED_STICKERS = [
  { id: 's1', label: 'NOOB Crown', emoji: '👑' },
  { id: 's2', label: 'Super Fire', emoji: '🔥' },
  { id: 's3', label: 'Pro Gamer', emoji: '🎮' },
  { id: 's4', label: 'Diamond', emoji: '💎' },
  { id: 's5', label: '100 Point', emoji: '💯' },
  { id: 's6', label: 'Rocket Win', emoji: '🚀' },
  { id: 's7', label: 'Bullseye', emoji: '🎯' },
  { id: 's8', label: 'Champion', emoji: '⭐' },
  { id: 's9', label: 'Big Laugh', emoji: '🤣' },
  { id: 's10', label: 'Sending Love', emoji: '😍' },
  { id: 's11', label: 'Heart', emoji: '❤️' },
  { id: 's12', label: 'Clapping', emoji: '👏' },
  { id: 's13', label: 'Thumbs Up', emoji: '👍' },
  { id: 's14', label: 'Fist Bump', emoji: '👊' },
  { id: 's15', label: 'Praying', emoji: '🙏' },
  { id: 's16', label: 'Mind Blown', emoji: '🤯' },
  { id: 's17', label: 'Cool Shades', emoji: '😎' },
  { id: 's18', label: 'Party Popper', emoji: '🎉' },
  { id: 's19', label: 'Birthday Cake', emoji: '🎂' },
  { id: 's20', label: 'Balloons', emoji: '🎈' },
  { id: 's21', label: 'Gift', emoji: '🎁' },
  { id: 's22', label: 'Trophy', emoji: '🏆' },
  { id: 's23', label: 'Medal', emoji: '🥇' },
  { id: 's24', label: 'Skull', emoji: '💀' },
  { id: 's25', label: 'Crying Laughing', emoji: '😂' },
  { id: 's26', label: 'Sobbing', emoji: '😭' },
  { id: 's27', label: 'Shocked', emoji: '😱' },
  { id: 's28', label: 'Ghost', emoji: '👻' },
  { id: 's29', label: 'Angry', emoji: '😡' },
  { id: 's30', label: 'Sleepy', emoji: '😴' },
  { id: 's31', label: 'Pizza Time', emoji: '🍕' },
  { id: 's32', label: 'Cheers', emoji: '🥂' },
  { id: 's33', label: 'Puppy', emoji: '🐶' },
  { id: 's34', label: 'Kitty', emoji: '🐱' },
  { id: 's35', label: 'Unicorn', emoji: '🦄' },
  { id: 's36', label: 'Rainbow', emoji: '🌈' },
  { id: 's37', label: 'Lightning', emoji: '⚡' },
  { id: 's38', label: 'Sparkles', emoji: '✨' },
  { id: 's39', label: 'Explosion', emoji: '💥' },
  { id: 's40', label: 'Handshake', emoji: '🤝' }
];
import {
  fetchChats,
  fetchChatsStrict,
  fetchMessagesStrict,
  toggleChatPin,
  subscribeToChatChanges,
  fetchMessages,
  sendMessage,
  uploadMediaFile,
  prepareChatAttachment,
  clearSealedCache,
  toggleMessageReaction,
  editMessage,
  deleteMessage,
  fetchMessageUpdates,
  hideMessageForMe,
  sendTypingStatus,
  fetchChatLastSeen,
  fetchTypingUsers,
  translateMessage,
  updateChatSettings,
  fetchUsers,
  createChat,
  fetchMyStickers,
  uploadCustomSticker,
  deleteCustomSticker,
  MyCustomSticker,
  fetchShopCatalog,
  purchaseShopItem,
  fetchUserById,
  e2ee,
  subscribeToOnlinePresence,
  looksOnline,
  type PresenceEntry
} from '../../services/api';
import { useSetting, useAccountSettings } from '../../services/settingsApi';
const ChatSettingsPage = React.lazy(() => import('../Settings/pages/chats').then((m) => ({ default: m.ChatSettingsPage })));
import { VerifiedBadge } from '../Common/VerifiedBadge';
import { CreateGroupModal } from './CreateGroupModal';
import { GroupDetailsModal } from './GroupDetailsModal';
import { InstantsStack } from './InstantsStack';
import { CallLogsPage } from './CallLogsPage';
import { bubbleStyle, ownBubbleColor, isDefaultAccent } from '../../utils/bubbleColor';
import { Phone as CallIcon, Camera, ArrowLeft } from 'lucide-react';
import { InstantCamera } from './InstantCamera';
import { InstantViewer } from './InstantViewer';
import { InstantsArchive } from './InstantsArchive';
import { CloseFriendsPicker } from './CloseFriendsPicker';
import type { InstantInboxItem } from '../../services/api';
import { safeJsonStringify, safeLocalStorageSet } from '../../utils/safeJson';
import { cacheSafeMessages, cacheSafeChats } from '../../utils/chatCache';
import { useScreenshotAlert } from '../../utils/useScreenshotAlert';
import { formatClockTime } from '../../utils/formatTime';
import { formatLastSeen } from '../../utils/lastSeen';
import { playChatTone } from '../../utils/chatTone';
import { describeProgress, explainUploadError, type UploadProgress } from '../../utils/uploadProgress';
import { UploadProgressPage } from '../Common/UploadProgressPage';
import { mediaMayLoad } from '../../utils/chatMedia';
import { ChatMedia } from './ChatMedia';
import { chatMediaKeyOf, rememberChatMedia } from '../../services/authedMedia';
import { SealedAttachment } from './SealedAttachment';
import confetti from 'canvas-confetti';

interface ChatViewProps {
  currentUser: User;
  onPlayGame?: (gameId: string, challengerUsername: string, roomCode?: string) => void;
  pendingChatUser?: User | null;
  onPendingChatUserHandled?: () => void;
  // Opens an existing chat directly by id (e.g. from a "new message"
  // notification) instead of resolving/creating one from a target user.
  pendingChatId?: string | null;
  onPendingChatIdHandled?: () => void;
  // Opens a chat AND its call screen directly — how accepting an incoming call ring (answered from
  // anywhere in the app, see useIncomingCalls) hands off into the real call.
  pendingCallChatId?: string | null;
  onPendingCallChatIdHandled?: () => void;
  onMobileViewChange?: (view: 'list' | 'chat') => void;
  onUserUpdated?: (user: User) => void;
  onNavigateToProfile?: (user: User) => void;
  onNavigateToPost?: (postId: string) => void;
  onNavigateToReel?: (reelId: string) => void;
  onNavigateToVideo?: (videoId: string) => void;
}

// Swipe threshold (mobile): left opens Reply, right opens the React/Edit/Delete menu —
// same gesture feel as WhatsApp, just mirrored for the second action.
const SWIPE_REPLY_THRESHOLD = 56;

type FilterTab = 'all' | 'unread' | 'favourites' | 'groups';

// A message's text: web links are blue links, and @name of a member of this chat is a blue name that opens that person's profile.
const MENTION_RE = /(^|[^A-Za-z0-9_])@([A-Za-z0-9_.]{1,30})/g;
function renderMessageWithLinks(text: string, members: User[] = [], onOpen?: (u: User) => void): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  linkify(text, { mentions: false }).forEach((part, i) => {
    if (typeof part !== 'string' || !members.length) { out.push(part); return; }
    let last = 0;
    let m: RegExpExecArray | null;
    MENTION_RE.lastIndex = 0;
    while ((m = MENTION_RE.exec(part)) !== null) {
      const who = members.find((u) => (u.username || '').toLowerCase() === m![2].toLowerCase().replace(/\.+$/, ''));
      if (!who) continue;
      const nameLen = (who.username || '').length;
      const start = m.index + m[1].length;
      if (start > last) out.push(part.slice(last, start));
      out.push(
        <button key={`m${i}-${start}`} type="button" data-testid="chat-mention" onClick={(e) => { e.stopPropagation(); onOpen?.(who); }}
          className="noob-link font-bold cursor-pointer bg-transparent border-0 p-0 align-baseline" style={{ textDecoration: 'none' }}>@{who.username}</button>
      );
      last = start + 1 + nameLen;
      MENTION_RE.lastIndex = last;
    }
    out.push(last ? part.slice(last) : part);
  });
  return out;
}

// Chat colours saved before the black-and-white look (the old orange) are shown as white now.
const oldAccent = (c?: string | null): string | undefined => (c && c.toLowerCase() === '#d97757' ? '#ffffff' : c || undefined);

/** WhatsApp-style day heading above the first message of each day: "Today", "Yesterday", "Mon, 17 Nov" this week, "17 Nov 2026" before that. Empty when the day is the same as the message before. */
function chatDayHeading(iso: string | undefined, prevIso: string | null): string {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d.getTime())) return '';
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  if (prevIso) { const p = new Date(prevIso); if (!isNaN(p.getTime()) && day(p) === day(d)) return ''; }
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const ChatView: React.FC<ChatViewProps> = ({
  currentUser,
  onPlayGame,
  pendingChatUser,
  onPendingChatUserHandled,
  pendingChatId,
  onPendingChatIdHandled,
  pendingCallChatId,
  onPendingCallChatIdHandled,
  onMobileViewChange,
  onUserUpdated,
  onNavigateToProfile,
  onNavigateToPost,
  onNavigateToReel,
  onNavigateToVideo
}) => {
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [onlinePresence, setOnlinePresence] = useState<Record<string, PresenceEntry[]>>({});
  const [messages, setMessages] = useState<Message[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [activeFilterTab, setActiveFilterTab] = useState<FilterTab>('all');
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showGroupDetails, setShowGroupDetails] = useState(false);

  // Instants — camera-only photos shared with Friends/Close Friends, view once, gone in 24h
  const [showInstantCamera, setShowInstantCamera] = useState(false);
  // the INSTANT word on the story camera opens this page with the Instants camera (a flag when the page was not open yet, an event when it was)
  useEffect(() => {
    const open = () => { try { sessionStorage.removeItem('noob_open_instant'); } catch { /* nothing to clear */ } setShowInstantCamera(true); };
    try { if (sessionStorage.getItem('noob_open_instant') === '1') open(); } catch { /* storage blocked */ }
    window.addEventListener('noob-open-instant', open);
    return () => window.removeEventListener('noob-open-instant', open);
  }, []);
  const [instantViewerQueue, setInstantViewerQueue] = useState<InstantInboxItem[] | null>(null);
  const [showInstantsArchive, setShowInstantsArchive] = useState(false);
  const [showCloseFriendsPicker, setShowCloseFriendsPicker] = useState(false);
  const [instantsRefreshKey, setInstantsRefreshKey] = useState(0);
  const [inputText, setInputText] = useState('');
  // @mention: the text after an "@" that is being typed (null when no one is being mentioned), and where that "@" is
  const [mention, setMention] = useState<{ q: string; at: number } | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  // Why the last message could not be sent (shown above the message box for a few seconds).
  const [sendError, setSendError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [inChatSearchQuery, setInChatSearchQuery] = useState('');
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [chatBlockedNotice, setChatBlockedNotice] = useState('');
  const [isEditingMessageId, setIsEditingMessageId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showCallModal, setShowCallModal] = useState(false);
  const callsOn = useFeatureOn('calls');   // the administrator can switch calls off
  const familyOn = useFeatureOn('family'); // the administrator can switch Family Map off
  // True only when THIS person tapped "Start a call" themselves — false when the call screen was
  // opened by accepting someone else's ring (see the pendingCallChatId effect below). Controls
  // whether ChatCallModal rings the other chat members at all.
  const [callIsOutgoing, setCallIsOutgoing] = useState(false);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showSearchField, setShowSearchField] = useState(false);
  const [showCallLogs, setShowCallLogs] = useState(false);
  const [newChatSearch, setNewChatSearch] = useState('');
  const [globalChatTheme, setGlobalChatTheme] = useState<string>(() => {
    try { if (!localStorage.getItem('noob_mono_bubbles_v1')) return '#ffffff'; } catch { /* storage off */ }
    return oldAccent(localStorage.getItem('noob_chat_theme')) || '#ffffff';
  });
  // The colour picked for each chat, kept on this device. It always wins over what the server (or the other person, or a refresh of the list) says, so a pick can never flip to another colour by itself.
  const [chatThemes, setChatThemes] = useState<Record<string, string>>(() => {
    try {
      // one time: everybody starts on the black-and-white message boxes (a colour can be picked again on the Chat colour page)
      if (!localStorage.getItem('noob_mono_bubbles_v1')) { localStorage.setItem('noob_mono_bubbles_v1', '1'); localStorage.removeItem('noob_chat_themes'); localStorage.removeItem('noob_chat_theme'); return {}; } const v = JSON.parse(localStorage.getItem('noob_chat_themes') || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
  });
  const [showLeftMenu, setShowLeftMenu] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [activePickerTab, setActivePickerTab] = useState<'emojis' | 'gifs' | 'stickers' | 'premium'>('emojis');
  const [replyingToMessage, setReplyingToMessage] = useState<Message | null>(null);
  const [typingUsers, setTypingUsers] = useState<User[]>([]);
  const isTypingSentRef = useRef(false);
  const typingStopTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeTrackingRef = useRef<{ id: string; startX: number; startY: number; locked: boolean } | null>(null);
  // Press-and-hold (or right-click on desktop) a message to react or reach Reply/Edit/Delete —
  // replacing a hover-only action bar that never worked on a touchscreen (no real hover state, so
  // reaching those actions on a phone was the actual complaint). The menu opens at the touch/click
  // point, clamped to stay on screen.
  const [activeMessageMenu, setActiveMessageMenu] = useState<{ message: Message; x: number; y: number } | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFiredRef = useRef(false);
  const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
  const [myStickers, setMyStickers] = useState<MyCustomSticker[]>([]);
  const [isUploadingSticker, setIsUploadingSticker] = useState(false);
  const [stickerUploadError, setStickerUploadError] = useState<string | null>(null);
  const [shopCatalog, setShopCatalog] = useState<ShopItem[]>([]);
  const [ownedItemIds, setOwnedItemIds] = useState<string[]>([]);
  const [purchasingItemId, setPurchasingItemId] = useState<string | null>(null);
  const [shopError, setShopError] = useState<string | null>(null);
  const stickerFileInputRef = useRef<HTMLInputElement>(null);

  // Photo / video attachments, and voice messages (record with the mic, like WhatsApp). Photo and
  // video get two separate single-type inputs rather than one combined accept — the same pattern
  // used for highlight uploads, since a combined image/video accept type was the one concrete
  // difference from every proven-working picker elsewhere in the app.
  const chatPhotoInputRef = useRef<HTMLInputElement>(null);
  const chatVideoInputRef = useRef<HTMLInputElement>(null);
  const [showCamera, setShowCamera] = useState(false);   // the live camera (ChatCamera): a picture taken there is sent like a chosen photo
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  // Location / poll / event (ChatCards.tsx): which make-one screen is open, and the votes / answers of the poll and event messages in this chat
  const [cardSheet, setCardSheet] = useState<'loc' | 'poll' | 'event' | null>(null);
  const [timeShownId, setTimeShownId] = useState<string | null>(null);   // the bubbles show no time; tapping one shows its time (tap again to hide)
  const [answers, setAnswers] = useState<Answers>({});
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [attachProgress, setAttachProgress] = useState<UploadProgress | null>(null);   // "Making the video smaller... 40%" / "Uploading... 70%"
  const attachAbortRef = useRef<AbortController | null>(null);
  const [attachIsVideo, setAttachIsVideo] = useState(false);   // a video goes up on a full page with a bar; a photo only needs the small strip
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const [scheduledTime, setScheduledTime] = useState('');
  const [showChatActionsMenu, setShowChatActionsMenu] = useState(false);
  
  // Mobile responsive view: on small screens, showList vs showChat
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeChatIdRef = useRef<string | null>(activeChatId);
  // Mirrors the newest message's createdAt currently on screen — the cursor the next sync passes to
  // fetchMessages so it only asks for what's new/changed since then, not the whole history again.
  const latestMessageAtRef = useRef<string | undefined>(undefined);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const chatActionsMenuRef = useRef<HTMLDivElement>(null);
  const leftMenuRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const [leftMenuPos, setLeftMenuPos] = useState<{ top: number; right: number } | null>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const creatingChatWithRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    latestMessageAtRef.current = messages.length ? messages[messages.length - 1].createdAt : undefined;
  }, [messages]);

  // Real online/offline — a green dot only while the other person is actually connected right now
  // (Supabase Presence), never a stale/offline indicator.
  useEffect(() => subscribeToOnlinePresence(setOnlinePresence), []);
  // Your own Activity status decides too: if you hide yours, you do not see the green dot on other people either.
  const activityStatusOn = useSetting('activity.status');
  // Settings > Chats: how the chat list and the chats look, sound and behave (the account's own choices, kept by the server)
  const cs = useAccountSettings();
  const listTime = (iso?: string | null) => {
    const d = iso ? new Date(iso) : null;
    if (!d || isNaN(d.getTime())) return 'Active';
    const now = new Date();
    const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(now) - day(d)) / 86400000);
    if (diff <= 0) return d.toLocaleTimeString('en-US', cs['chat.timeFormat'] === '24h' ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : { hour: 'numeric', minute: '2-digit', hour12: true });
    if (diff === 1) return 'Yesterday';
    if (diff < 7) return d.toLocaleDateString('en-US', { weekday: 'short' });
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  };
  const fmtClock = (iso?: string | null) => formatClockTime(iso, cs['chat.timeFormat'] !== '24h');   // 2nd argument: 12-hour clock?
  const [loadedMedia, setLoadedMedia] = useState<Set<string>>(new Set());   // received pictures / videos the person tapped to load
  const [lastSeenMap, setLastSeenMap] = useState<Record<string, string | null>>({});
  const [showChatSettings, setShowChatSettings] = useState(false);
  const isUserOnline = (userId: string) => activityStatusOn && looksOnline(onlinePresence[userId]);

  useEffect(() => {
    onMobileViewChange?.(mobileView);
    return () => onMobileViewChange?.('list');
  }, [mobileView, onMobileViewChange]);

  useEffect(() => {
    if (!chatBlockedNotice) return;
    const timer = setTimeout(() => setChatBlockedNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [chatBlockedNotice]);

  // Load this user's private sticker gallery the moment they open the Stickers tab
  useEffect(() => {
    if (showEmojiPicker && activePickerTab === 'stickers') {
      fetchMyStickers().then(setMyStickers).catch(() => {});
    }
  }, [showEmojiPicker, activePickerTab]);

  useEffect(() => {
    if (showEmojiPicker && activePickerTab === 'premium') {
      fetchShopCatalog()
        .then(({ catalog, ownedItemIds: owned }) => {
          setShopCatalog(catalog);
          setOwnedItemIds(owned);
        })
        .catch(() => {});
    }
  }, [showEmojiPicker, activePickerTab]);

  const handlePurchaseItem = async (item: ShopItem) => {
    setPurchasingItemId(item.id);
    setShopError(null);
    try {
      const res = await purchaseShopItem(item.id);
      if (res.success && res.user) {
        setOwnedItemIds((prev) => [...prev, item.id]);
        onUserUpdated?.(res.user);
        showPaymentReceipt(buildPaymentReceipt({ paidFor: `Chat shop: ${item.name}`, amount: item.price }));
      } else {
        setShopError(res.error || 'Could not complete purchase.');
      }
    } catch (err) {
      console.error(err);
      setShopError('Could not complete purchase.');
    } finally {
      setPurchasingItemId(null);
    }
  };

  const handleSendShopItem = (item: ShopItem) => {
    if (!ownedItemIds.includes(item.id)) return;
    if (item.assetUrl) {
      handleSendCustomSticker(item.assetUrl);
    } else {
      handleSendSticker(item.content);
    }
  };

  const handleUploadSticker = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setStickerUploadError('Please choose a photo to turn into a sticker.');
      setTimeout(() => setStickerUploadError(null), 3000);
      return;
    }
    setIsUploadingSticker(true);
    setStickerUploadError(null);
    try {
      const result = await uploadCustomSticker(file, file.name.replace(/\.[^/.]+$/, ''));
      if (result.success) {
        const refreshed = await fetchMyStickers();
        setMyStickers(refreshed);
      } else {
        setStickerUploadError(result.error || 'Failed to create sticker.');
        setTimeout(() => setStickerUploadError(null), 3000);
      }
    } catch (err) {
      console.error(err);
      setStickerUploadError('Failed to create sticker.');
      setTimeout(() => setStickerUploadError(null), 3000);
    } finally {
      setIsUploadingSticker(false);
    }
  };

  const handleDeleteMyCustomSticker = async (id: string) => {
    setMyStickers((prev) => prev.filter((s) => s.id !== id));
    try {
      await deleteCustomSticker(id);
    } catch (err) {
      console.error(err);
    }
  };

  // the three-dots menu of the list is placed from the button's position: a turned or resized screen closes it
  useEffect(() => {
    if (!showLeftMenu) return;
    const close = () => setShowLeftMenu(false);
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [showLeftMenu]);

  // Close menus on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (chatActionsMenuRef.current && !chatActionsMenuRef.current.contains(e.target as Node)) {
        setShowChatActionsMenu(false);
      }
      if (leftMenuRef.current && !leftMenuRef.current.contains(e.target as Node) && !menuPanelRef.current?.contains(e.target as Node)) {
        setShowLeftMenu(false);
      }
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(e.target as Node)) {
        setShowEmojiPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Local Storage persistence cache key
  const CACHE_KEY_CHATS = `noob_chats_cache_${currentUser.id}`;
  const CACHE_KEY_MSGS = `noob_msgs_cache_${currentUser.id}`;
  // The saved chat list is only trusted for 10 minutes: an older copy shows people and chats that have since changed, then jumps to the real list.
  const CHATS_CACHE_FRESH_MS = 10 * 60 * 1000;
  const saveChatsCache = (list: ChatConversation[]) => {
    safeLocalStorageSet(CACHE_KEY_CHATS, safeJsonStringify(cacheSafeChats(list)));
    safeLocalStorageSet(CACHE_KEY_CHATS + '_at', String(Date.now()));
  };

  // Initial load
  useEffect(() => {
    // The chat LIST is never drawn from a saved copy first: an old copy shows chats that are gone or changed, then jumps to the real list.
    // The list shows grey placeholder rows until the real one arrives. The saved copy is only an offline fallback (see loadChats).
    loadChats();
    loadAllUsers();

    // Cross-device real-time sync. Messages and membership changes now arrive LIVE over Supabase Realtime
    // (instant, and nothing is fetched while nothing happens). A slow 30s poll stays as a safety net in case
    // the live connection drops.
    const unsubscribe = subscribeToChatChanges(
      () => { syncLiveChatData(); },
      (deletedId) => { setMessages((prev) => (prev.some((m) => m.id === deletedId) ? prev.filter((m) => m.id !== deletedId) : prev)); }
    );
    const stopInterval = setVisibleInterval(() => {
      syncLiveChatData();
    }, 30000);   // rests while the page is hidden

    return () => {
      unsubscribe();
      stopInterval();
    };
  }, []);

  // Before the screen is drawn: swap to the new chat's own saved messages (or an empty chat with a skeleton). The previous chat's messages must never stay on screen
  // while the new ones are on their way (that was the flash of "other chats" when opening a chat).
  useLayoutEffect(() => {
    if (!activeChatId) return;
    let cached: Message[] = [];
    try { const c = localStorage.getItem(`${CACHE_KEY_MSGS}_${activeChatId}`); if (c) { const p = JSON.parse(c); if (Array.isArray(p)) cached = p; } } catch { /* no saved copy */ }
    setMessages(cached);
    setMessagesLoading(cached.length === 0);
  }, [activeChatId]);

  useEffect(() => {
    if (activeChatId) {
      loadMessages(activeChatId);
      setInChatSearchQuery('');
      setShowInChatSearch(false);
      setShowChatActionsMenu(false);
    }
  }, [activeChatId]);

  // "X is typing…" — polled frequently (much faster than the general
  // message sync) since this only feels smooth if it appears and clears
  // within a second or two, the way WhatsApp's does. Reset immediately on
  // switching chats so a moment-ago typing indicator from the PREVIOUS
  // conversation never flashes in the newly-opened one before the first
  // poll for it lands.
  useEffect(() => {
    setTypingUsers([]);
    if (!activeChatId) return;
    const chatId = activeChatId;

    // Asks every 1.5 s while somebody is typing (or just was); a quiet chat is asked less and less often (up to every 3 s), which keeps the same feel and saves most of the asks.
    let quiet = 0;
    let timer = 0;
    const poll = async () => {
      if (document.visibilityState === 'visible') {   // a tab nobody is looking at asks nothing (every ask is bytes out of the database plan)
        const users = await fetchTypingUsers(chatId);
        if (activeChatIdRef.current !== chatId) return;
        setTypingUsers(users);
        quiet = users.length > 0 ? 0 : Math.min(quiet + 1, 8);
      }
      timer = window.setTimeout(poll, quiet < 3 ? 1500 : quiet < 6 ? 2200 : 3000);
    };
    void poll();
    return () => {
      window.clearTimeout(timer);
      // Navigating away mid-type would otherwise leave the OTHER person
      // staring at a stuck "typing…" for the rest of its TTL — tell the
      // server it stopped the moment this chat is no longer the open one.
      if (isTypingSentRef.current) {
        isTypingSentRef.current = false;
        if (typingStopTimeoutRef.current) clearTimeout(typingStopTimeoutRef.current);
        sendTypingStatus(chatId, false);
      }
    };
  }, [activeChatId]);

  // Following the conversation. The list used to jump to the bottom every time the messages were refreshed (new message, read tick,
  // reaction, sync...), which threw anyone reading older messages back down. Now it only follows when the person is already at (or
  // near) the bottom, or has just sent something themselves; if they have scrolled up, nothing moves and a "new messages" button
  // appears instead. Opening a chat starts at the newest message.
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const justOpenedChatRef = useRef(true);
  const lastSeenMessageIdRef = useRef<string | null>(null);
  const [newBelowCount, setNewBelowCount] = useState(0);
  const [showJumpDown, setShowJumpDown] = useState(false);

  const scrollMessagesToBottom = (smooth: boolean) => {
    const el = messagesScrollRef.current;
    if (!el) return;
    // a short hop is animated; a long way (older messages far above) lands straight away instead of crawling past everything
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && distance < 1200 ? 'smooth' : ('instant' as ScrollBehavior) });
  };

  const handleMessagesScroll = () => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = gap < 140;
    stickToBottomRef.current = nearBottom;
    setShowJumpDown(!nearBottom && gap > 320);
    if (nearBottom) setNewBelowCount(0);
  };

  // A different conversation: start again from the newest message.
  useEffect(() => {
    justOpenedChatRef.current = true;
    stickToBottomRef.current = true;
    lastSeenMessageIdRef.current = null;
    setNewBelowCount(0);
    setShowJumpDown(false);
  }, [activeChatId]);

  useEffect(() => {
    if (messages.length === 0) return;
    const last = messages[messages.length - 1];
    const previousLastId = lastSeenMessageIdRef.current;
    lastSeenMessageIdRef.current = last.id;
    const newMessageArrived = last.id !== previousLastId;
    const sentByMe = last.senderId === currentUser.id;

    if (newMessageArrived && !sentByMe && previousLastId !== null && !justOpenedChatRef.current) {
      const chatIsMuted = !!conversations.find((c) => c.id === activeChatId)?.isMuted;
      if (!chatIsMuted) { if (cs['chat.sounds']) playChatTone('in'); }
      if (cs['chat.vibrate'] && typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(30);
    }
    if (justOpenedChatRef.current) {
      justOpenedChatRef.current = false;
      scrollMessagesToBottom(false);
      // pictures and videos fill in a moment later and make the list taller: stay at the bottom while that happens
      const t1 = setTimeout(() => { if (stickToBottomRef.current) scrollMessagesToBottom(false); }, 350);
      const t2 = setTimeout(() => { if (stickToBottomRef.current) scrollMessagesToBottom(false); }, 1100);
      return () => { clearTimeout(t1); clearTimeout(t2); };
    }
    if (stickToBottomRef.current || (newMessageArrived && sentByMe)) {
      stickToBottomRef.current = true;
      scrollMessagesToBottom(true);
    } else if (newMessageArrived && !sentByMe && previousLastId !== null) {
      setNewBelowCount((n) => n + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  // "X is typing…" appearing only moves the view if the person is at the bottom already.
  useEffect(() => {
    if (stickToBottomRef.current) scrollMessagesToBottom(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typingUsers.length]);

  const chatsLoadedRef = useRef(false);
  const chatRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (chatRetryRef.current) clearTimeout(chatRetryRef.current); }, []);
  // A failed fetch (no session yet, a dropped connection, a slow server) never empties the list: what is on screen stays, and the list is asked for again (2, 4, 8 ... seconds).
  // Offline fallback only: after two failed asks (no connection), the last saved list is better than an empty page. Only if saved in the last 10 minutes.
  const restoreCachedChats = () => {
    try {
      const raw = localStorage.getItem(CACHE_KEY_CHATS);
      const savedAt = Number(localStorage.getItem(CACHE_KEY_CHATS + '_at') || 0);
      if (!raw || Date.now() - savedAt > CHATS_CACHE_FRESH_MS) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) setConversations((cur) => (cur.length ? cur : parsed));
    } catch { /* no usable copy */ }
  };

  const loadChats = async (attempt = 0): Promise<void> => {
    const data = await fetchChatsStrict();
    if (data === null) {
      if (attempt === 2) restoreCachedChats();
      if (attempt < 8) {
        if (chatRetryRef.current) clearTimeout(chatRetryRef.current);
        chatRetryRef.current = setTimeout(() => { chatRetryRef.current = null; void loadChats(attempt + 1); }, Math.min(30000, 1500 * 2 ** attempt));
      }
      return;
    }
    chatsLoadedRef.current = true;
    // Ensure Chat Page is exclusively for genuine user-to-user peer messaging & groups
    const realChats = data.filter(
      (c: any) =>
        !c.isAi &&
        c.id !== 'c_ai_assistant' &&
        // Only ever exclude a chat by its OWN server-set isAi flag (a participant's username must never hide a chat)
        !c.participants?.some((p: any) => p.isAi)
    );
    setConversations(realChats);
    saveChatsCache(realChats);
    // timed mutes: remember the end times, and show a mute whose time has passed as not muted (the server switches it off too)
    void fetchChatMuteUntil().then((m) => {
      setMuteUntil(m);
      if (realChats.some((c: any) => c.isMuted && muteExpired(m[c.id]))) {
        setConversations((list) => list.map((c) => (c.isMuted && muteExpired(m[c.id]) ? { ...c, isMuted: false } : c)));
      }
    });
    if (realChats.length > 0 && !activeChatIdRef.current) {
      setActiveChatId(realChats[0].id);
    }
  };

  const loadAllUsers = async () => {
    try {
      const users = await fetchUsers();
      setAllUsers(users);
    } catch (err) {
      console.error(err);
    }
  };

  // Safety net: the same message can arrive by two routes at once (the send answer and the live update). One id is shown once.
  useEffect(() => {
    setMessages((prev) => {
      const seen = new Set<string>();
      const out = prev.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
      return out.length === prev.length ? prev : out;
    });
  }, [messages]);

  // Fast live sync across all tabs & devices
  // The chat LIST (every chat, its last message, and up to 500 people for the everyone-included Lounge) is the heavy part of this
  // refresh, and a busy chat fires a refresh for every message. So the list is downloaded at most once every few seconds (a burst of
  // messages becomes one download); the open chat's NEW MESSAGES are still fetched at once, every time, so nothing feels slower.
  const lastListFetchRef = useRef(0);
  const listRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (listRefreshTimerRef.current) clearTimeout(listRefreshTimerRef.current); }, []);
  const CHAT_LIST_MIN_GAP_MS = 4000;

  const syncLiveChatData = async () => {
    try {
      const sinceList = Date.now() - lastListFetchRef.current;
      if (sinceList >= CHAT_LIST_MIN_GAP_MS) {
      lastListFetchRef.current = Date.now();
      const data = await fetchChatsStrict();
      if (data === null) throw new Error('chat list not fetched');   // keep what is shown
      const realChats = data.filter(
        (c: any) =>
          !c.isAi &&
          c.id !== 'c_ai_assistant' &&
          // Only ever exclude a chat by its OWN server-set isAi flag — matching
          // on a participant's username here used to also match any ordinary
          // human who happened to register "noob_ai", which silently hid that
          // chat (including the everyone-included Global Lounge) for every
          // single member, app-wide.
          !c.participants?.some((p: any) => p.isAi)
      );
      setConversations(realChats);
      saveChatsCache(realChats);
      } else if (!listRefreshTimerRef.current) {
        // too soon: do the list refresh once the gap is over (a single trailing refresh covers every event in between)
        listRefreshTimerRef.current = setTimeout(() => { listRefreshTimerRef.current = null; void syncLiveChatData(); }, CHAT_LIST_MIN_GAP_MS - sinceList + 50);
      }

      const currentActiveId = activeChatIdRef.current;
      if (currentActiveId) {
        // Only ask for what's new or changed since the newest message already on screen — not the
        // whole last-300 again. (undefined cursor = this chat hasn't been loaded yet this session;
        // falls back to a full fetch, same as before.)
        const cursor = latestMessageAtRef.current;
        const update = await fetchMessageUpdates(currentActiveId, cursor);
        const delta = update.messages;
        const hiddenIds = update.hiddenIds;
        // Same guard as loadMessages: if the person switched to a different
        // chat while this poll's request was in flight, its response is for
        // a conversation that isn't even open anymore — applying it would
        // overwrite whatever chat is actually on screen right now.
        if (activeChatIdRef.current !== currentActiveId || (delta.length === 0 && hiddenIds.length === 0)) return;
        setMessages((prev) => {
          const byId = new Map<string, Message>(prev.filter((m) => !m.chatId || m.chatId === currentActiveId).map((m) => [m.id, m]));
          for (const m of delta) byId.set(m.id, m);
          // my own message that is still "sending" (temp_...) and has just arrived from the server: keep the real one only
          const mineNow = delta.filter((d) => d.senderId === currentUser.id);
          if (mineNow.length) for (const [id, m] of Array.from(byId)) if (id.startsWith('temp_') && mineNow.some((d) => d.text === m.text && (d.mediaUrl || '') === (m.mediaUrl || ''))) byId.delete(id);
          for (const id of hiddenIds) byId.delete(id);   // deleted for me on another device
          return Array.from(byId.values()).sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        });
      }
    } catch (err) {
      // Background sync silent catch
    }
  };

  const loadMessages = async (chatId: string) => {
    try {
      // Check cache first for instant opening
      try {
        const cached = localStorage.getItem(`${CACHE_KEY_MSGS}_${chatId}`);
        if (cached) {
          setMessages(JSON.parse(cached));
        }
      } catch (e) {}

      let data = await fetchMessagesStrict(chatId);
      if (data === null) { await new Promise((r) => setTimeout(r, 1500)); data = await fetchMessagesStrict(chatId); }   // one more try; a failed fetch never empties the chat
      if (data === null) return;
      // The user can switch to a different chat before this fetch resolves
      // (e.g. clicking through the list quickly) — if a slower, older
      // request for the PREVIOUS chat lands after that switch, applying it
      // here would silently replace the chat someone is now looking at with
      // a different conversation's messages. Only apply it if this fetch's
      // chat is still the one actually open.
      if (activeChatIdRef.current !== chatId) return;
      setMessages(data);
      safeLocalStorageSet(`${CACHE_KEY_MSGS}_${chatId}`, safeJsonStringify(cacheSafeMessages(data)));
    } catch (err) {
      console.error(err);
    } finally {
      if (activeChatIdRef.current === chatId) setMessagesLoading(false);
    }
  };

  // Helper: check if a user is a Friend (Follows currentUser OR CurrentUser follows them)
  const isUserFriend = (u: User) => {
    if (u.id === currentUser.id || u.isAi) return false;
    const isFollowing = u.isFollowing || currentUser.followingIds?.includes(u.id);
    const isFollower = u.followingIds?.includes(currentUser.id);
    return !!(isFollowing || isFollower);
  };

  // Same eligibility rule used everywhere a chat can be started: a real
  // follow relationship in either direction, or (while the community is
  // tiny) anyone at all, so a fresh install with a couple of users isn't a
  // dead end.
  const canStartChatWith = (u: User) =>
    isUserFriend(u) || (allUsers.length <= 4 && u.id !== currentUser.id && !u.isAi);

  const handleStartChatWithUser = async (user: User) => {
    // Check if a chat already exists — must include the target user AND the
    // viewer themselves, or a stale/cached conversations list could match a
    // chat between two other people and drop the viewer straight into it.
    // This runs BEFORE the follow-relationship gate below: if a chat is
    // already there (e.g. reopening it from a "new message" notification),
    // always let the viewer back into it, even if the two aren't (or are no
    // longer) mutual follows — that gate only matters for starting a
    // genuinely NEW chat.
    const existing = conversations.find(
      (c) =>
        !c.isGroup &&
        c.participants?.some((p) => p.id === user.id) &&
        c.participants?.some((p) => p.id === currentUser.id)
    );
    if (existing) {
      setActiveChatId(existing.id);
      setMobileView('chat');
      setSearchQuery('');
      return;
    }

    // Private chats are limited to users with a follow relationship in
    // either direction (matches the "Connected Friends" list rules).
    if (!canStartChatWith(user)) {
      showErrorDialog(`Follow @${user.username} to chat with them. You can only message someone if you noob them or they noob you.`, { title: 'Follow to chat' });
      return;
    }
    setChatBlockedNotice('');

    // Guard against duplicate chats: a repeated call for the same user
    // (double-tapping "Message", or the pendingChatUser effect re-firing)
    // before the first createChat() below resolves would otherwise still
    // see no existing chat and create another one.
    if (creatingChatWithRef.current.has(user.id)) return;
    creatingChatWithRef.current.add(user.id);

    // Create the chat on the server (not just local state) so it survives
    // the next live-sync poll instead of getting wiped out and falling
    // back to the first real chat (the global lounge).
    try {
      const newChat = await createChat({ participantIds: [user.id, currentUser.id], isGroup: false });
      setConversations((prev) => {
        if (prev.some((c) => c.id === newChat.id)) return prev;
        const updated = [newChat, ...prev];
        saveChatsCache(updated);
        return updated;
      });
      setActiveChatId(newChat.id);
      setMobileView('chat');
      setSearchQuery('');
    } catch (err) {
      console.error('Failed to start chat:', err);
      showErrorDialog('Could not start the chat. Please try again.');
    } finally {
      creatingChatWithRef.current.delete(user.id);
    }
  };

  // Opens a chat with a user handed off from elsewhere in the app (e.g. the
  // "Message" button on a profile), once the friends list has loaded.
  useEffect(() => {
    if (pendingChatUser && allUsers.length > 0) {
      handleStartChatWithUser(pendingChatUser);
      onPendingChatUserHandled?.();
    }
  }, [pendingChatUser, allUsers]);

  // Opens a chat by id handed off from elsewhere (e.g. tapping a "new
  // message" notification) once the conversation list has loaded.
  useEffect(() => {
    if (pendingChatId && conversations.some((c) => c.id === pendingChatId)) {
      setActiveChatId(pendingChatId);
      setMobileView('chat');
      onPendingChatIdHandled?.();
    }
  }, [pendingChatId, conversations]);

  // Accepting an incoming call ring (from anywhere in the app — see useIncomingCalls) hands off
  // here: open that chat and its call screen directly, without ringing anyone (callIsOutgoing stays
  // false), since the ring already happened and this IS the answer to it.
  useEffect(() => {
    if (pendingCallChatId && conversations.some((c) => c.id === pendingCallChatId)) {
      setActiveChatId(pendingCallChatId);
      setMobileView('chat');
      setCallIsOutgoing(false);
      setShowCallModal(true);
      onPendingCallChatIdHandled?.();
    }
  }, [pendingCallChatId, conversations]);

  const handleTogglePin = async (chatId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    // at once: the pin shows (or goes) the moment it is tapped; the server's answer only confirms it, and a failure puts it back
    const wasPinned = !!conversations.find((c) => c.id === chatId)?.isPinned;
    setConversations((list) => list.map((c) => (c.id === chatId ? { ...c, isPinned: !wasPinned } : c)));
    try {
      const data = await toggleChatPin(chatId);
      if (data.success) {
        setConversations((list) => list.map((c) => (c.id === chatId ? { ...c, isPinned: data.isPinned } : c)));
      } else {
        setConversations((list) => list.map((c) => (c.id === chatId ? { ...c, isPinned: wasPinned } : c)));
      }
    } catch (err) {
      console.error(err);
      setConversations((list) => list.map((c) => (c.id === chatId ? { ...c, isPinned: wasPinned } : c)));
    }
  };

  const [muteToast, setMuteToast] = useState<string | null>(null);
  const [muteUntil, setMuteUntil] = useState<Record<string, string>>({});
  const [muteSheetFor, setMuteSheetFor] = useState<string | null>(null);
  // hours: 8, 168 (a week), null = always, -1 = unmute
  const handleSetMute = async (chatId: string, hours: number | null) => {
    const wasMuted = !!conversations.find((c) => c.id === chatId)?.isMuted;
    const wasUntil = muteUntil[chatId];
    const setMuted = (v: boolean) => setConversations((list) => list.map((c) => (c.id === chatId ? { ...c, isMuted: v } : c)));
    const setUntil = (u: string | null | undefined) => setMuteUntil((m) => { const n = { ...m }; if (u) n[chatId] = u; else delete n[chatId]; return n; });
    setMuted(hours !== -1);
    if (hours === null || hours === -1) setUntil(null);
    else setUntil(new Date(Date.now() + hours * 3600_000).toISOString());
    const r = await setChatMutedFor(chatId, hours);
    if (r.success) { setMuted(!!r.isMuted); setUntil(r.until); }
    else {
      setMuted(wasMuted);
      setUntil(wasUntil);
      setMuteToast(r.error || 'Could not change the mute setting.');
      window.setTimeout(() => setMuteToast(null), 3500);
    }
  };
  // a mute whose end time passes while the chat is open switches off on screen (the server does it too)
  useEffect(() => {
    const t = window.setInterval(() => {
      const now = Date.now();
      setConversations((list) => (list.some((c) => c.isMuted && muteExpired(muteUntil[c.id], now)) ? list.map((c) => (c.isMuted && muteExpired(muteUntil[c.id], now) ? { ...c, isMuted: false } : c)) : list));
    }, 30000);
    return () => window.clearInterval(t);
  }, [muteUntil]);

  const activeChat = conversations.find((c) => c.id === activeChatId) || conversations[0];
  const activeTheme = (activeChat && chatThemes[activeChat.id]) || globalChatTheme;
  const headerPartner = activeChat?.participants.find((p) => p.id !== currentUser.id);
  // When the other person was last seen (only what the server allows: they and I both let it be seen, and we are connected). Asked again every minute while the chat is open.
  const lastSeenPartnerId = activeChat && !activeChat.isGroup ? headerPartner?.id : undefined;
  useEffect(() => {
    if (!lastSeenPartnerId) return;
    let alive = true;
    const load = () => { void fetchChatLastSeen([lastSeenPartnerId]).then((m) => { if (alive) setLastSeenMap((prev) => ({ ...prev, ...m })); }); };
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [lastSeenPartnerId]);

  // End-to-end encryption: is the open chat locked, its security code, and the two screens that explain it
  const [encryptionTick, setEncryptionTick] = useState(0);
  const chatCrypto = useChatCrypto(activeChat?.id, encryptionTick);
  const [showEncryption, setShowEncryption] = useState(false);
  const [showEncryptionSettings, setShowEncryptionSettings] = useState(false);
  const [showE2eePage, setShowE2eePage] = useState(false);   // the "End-to-End Encryption" page (like the Privacy Policy)

  // A group set to "only admins can send messages": everyone else sees a notice instead of the message box.
  // (adminIds is the same list the database uses, so this always agrees with what the server will accept.)
  const sendBlocked = !!activeChat?.isGroup && !!activeChat.onlyAdminsCanSend && !activeChat.adminIds?.includes(currentUser.id);

  // The server refused (or could not deliver) a message: take it off the screen, give the typed text back, and say why.
  const reportSendFailure = (optimisticId: string, err: unknown, restoreText?: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
    if (restoreText) setInputText(restoreText);
    const reason = err instanceof Error && err.message ? err.message : 'Your message could not be sent.';
    setSendError(reason);
    window.setTimeout(() => setSendError((current) => (current === reason ? '' : current)), 6000);
  };
  useScreenshotAlert('chat', activeChat?.id, !!activeChat);

  // Pings "I'm typing" at most once per pause-cycle (not on every keystroke —
  // the server only needs to know typing is happening, not each character),
  // and schedules the matching "stopped" ping for ~3s after the last
  // keystroke, mirroring WhatsApp's own timing for when the indicator clears
  // on the other end.
  const updateMention = (value: string, caret: number | null) => {
    const upto = value.slice(0, caret ?? value.length);
    const m = /(^|\s)@([A-Za-z0-9_.]*)$/.exec(upto);
    setMention(m ? { q: m[2], at: upto.length - m[2].length - 1 } : null);
  };
  const pickMention = (u: User) => {
    if (!mention) return;
    const el = composerInputRef.current;
    const caret = el?.selectionStart ?? inputText.length;
    const next = inputText.slice(0, mention.at) + '@' + u.username + ' ' + inputText.slice(caret);
    setInputText(next);
    setMention(null);
    const pos = mention.at + 1 + (u.username || '').length + 1;
    window.setTimeout(() => { try { el?.focus(); el?.setSelectionRange(pos, pos); } catch { /* ignore */ } }, 0);
  };
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);
    updateMention(e.target.value, e.target.selectionStart);
    if (!activeChat) return;

    if (typingStopTimeoutRef.current) clearTimeout(typingStopTimeoutRef.current);

    if (e.target.value.trim() && cs['chat.typing']) {   // "Typing indicator" off: nobody is told
      if (!isTypingSentRef.current) {
        isTypingSentRef.current = true;
        sendTypingStatus(activeChat.id, true);
      }
      typingStopTimeoutRef.current = setTimeout(() => {
        isTypingSentRef.current = false;
        sendTypingStatus(activeChat.id, false);
      }, 3000);
    } else if (isTypingSentRef.current) {
      isTypingSentRef.current = false;
      sendTypingStatus(activeChat.id, false);
    }
  };

  // The message box grows with what is typed (up to about 6 lines) so the whole message is always visible; it shrinks back when sent.
  useEffect(() => {
    const el = composerInputRef.current; if (!el) return;
    el.style.height = 'auto';
    // never 0: measured while the chat is still hidden / not laid out yet, the box used to stay 0 px tall and the first click did nothing
    el.style.height = Math.max(32, Math.min(el.scrollHeight, 140)) + 'px';
  }, [inputText, activeChat?.id]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !activeChat) return;

    const textToSend = inputText.trim();
    const replyToSend = replyingToMessage
      ? { messageId: replyingToMessage.id, senderUsername: replyingToMessage.senderUsername, textPreview: cardSummary(replyingToMessage.text).slice(0, 120) || '' }
      : undefined;
    setInputText('');
    setScheduledTime('');
    setReplyingToMessage(null);
    if (cs['chat.sounds']) playChatTone('out');
    if (typingStopTimeoutRef.current) clearTimeout(typingStopTimeoutRef.current);
    if (isTypingSentRef.current) {
      isTypingSentRef.current = false;
      sendTypingStatus(activeChat.id, false);
    }

    // Ultra-fast instant optimistic message with delivered state
    const optimisticMsg: Message = {
      id: `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      chatId: activeChat.id,
      senderId: currentUser.id || 'u_me',
      senderUsername: currentUser.username,
      senderDisplayName: currentUser.displayName,
      senderAvatar: currentUser.avatar,
      text: textToSend,
      replyTo: replyToSend,
      createdAt: new Date().toISOString(),
      isEdited: false,
      status: 'delivered',
      scheduledAt: scheduledTime || undefined
    };

    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      const response = await sendMessage(activeChat.id, {
        senderId: currentUser.id,
        senderUsername: currentUser.username,
        senderDisplayName: currentUser.displayName,
        senderAvatar: currentUser.avatar,
        text: textToSend,
        replyTo: replyToSend,
        scheduledAt: scheduledTime || undefined
      });

      // Replace optimistic message with saved server response
      setMessages((prev) => {
        const next = prev.map((m) => (m.id === optimisticMsg.id ? { ...response, status: 'delivered' } : m));
        safeLocalStorageSet(`${CACHE_KEY_MSGS}_${activeChat.id}`, safeJsonStringify(cacheSafeMessages(next)));
        return next;
      });

      // Sync conversation list last message
      setConversations((prev) => {
        const next = prev.map((c) =>
          c.id === activeChat.id
            ? { ...c, lastMessage: { ...response, status: 'delivered' } }
            : c
        );
        saveChatsCache(next);
        return next;
      });

      // Rapidly mark double tick as read
      setTimeout(() => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === response.id || m.id === optimisticMsg.id
              ? { ...m, status: 'read', isViewed: true }
              : m
          )
        );
      }, 500);
    } catch (err) {
      console.error(err);
      reportSendFailure(optimisticMsg.id, err, textToSend);
    }
  };

  const handleSendGif = async (gifUrl: string) => {
    if (!activeChat) return;
    setShowEmojiPicker(false);
    const optimisticMsg: Message = {
      id: `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      chatId: activeChat.id,
      senderId: currentUser.id,
      senderUsername: currentUser.username,
      senderDisplayName: currentUser.displayName,
      senderAvatar: currentUser.avatar,
      text: '',
      mediaUrl: gifUrl,
      mediaType: 'image',
      createdAt: new Date().toISOString(),
      isEdited: false,
      status: 'delivered'
    };
    setMessages((prev) => [...prev, optimisticMsg]);
    try {
      const response = await sendMessage(activeChat.id, {
        senderId: currentUser.id,
        senderUsername: currentUser.username,
        senderDisplayName: currentUser.displayName,
        senderAvatar: currentUser.avatar,
        text: '',
        mediaUrl: gifUrl,
        mediaType: 'image'
      });
      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === optimisticMsg.id
            ? { ...response, mediaUrl: response?.mediaUrl || gifUrl, mediaType: 'image', status: 'delivered' }
            : m
        );
        safeLocalStorageSet(`${CACHE_KEY_MSGS}_${activeChat.id}`, safeJsonStringify(cacheSafeMessages(next)));
        return next;
      });
      setConversations((prev) => {
        const next = prev.map((c) =>
          c.id === activeChat.id
            ? {
                ...c,
                lastMessage: {
                  ...response,
                  mediaUrl: response?.mediaUrl || gifUrl,
                  status: 'delivered',
                  text: '📷 GIF'
                }
              }
            : c
        );
        saveChatsCache(next);
        return next;
      });
    } catch (err) {
      console.error(err);
      reportSendFailure(optimisticMsg.id, err);
    }
  };

  const handleSendSticker = async (stickerEmoji: string) => {
    if (!activeChat) return;
    setShowEmojiPicker(false);
    const optimisticMsg: Message = {
      id: `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      chatId: activeChat.id,
      senderId: currentUser.id,
      senderUsername: currentUser.username,
      senderDisplayName: currentUser.displayName,
      senderAvatar: currentUser.avatar,
      text: stickerEmoji,
      mediaType: 'sticker',
      createdAt: new Date().toISOString(),
      isEdited: false,
      status: 'delivered'
    };
    setMessages((prev) => [...prev, optimisticMsg]);
    try {
      const response = await sendMessage(activeChat.id, {
        senderId: currentUser.id,
        senderUsername: currentUser.username,
        senderDisplayName: currentUser.displayName,
        senderAvatar: currentUser.avatar,
        text: stickerEmoji,
        mediaType: 'sticker'
      });
      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === optimisticMsg.id ? { ...response, mediaType: 'sticker', status: 'delivered' } : m
        );
        safeLocalStorageSet(`${CACHE_KEY_MSGS}_${activeChat.id}`, safeJsonStringify(cacheSafeMessages(next)));
        return next;
      });
    } catch (err) {
      console.error(err);
      reportSendFailure(optimisticMsg.id, err);
    }
  };

  const handleSendCustomSticker = async (stickerUrl: string) => {
    if (!activeChat) return;
    setShowEmojiPicker(false);
    const optimisticMsg: Message = {
      id: `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      chatId: activeChat.id,
      senderId: currentUser.id,
      senderUsername: currentUser.username,
      senderDisplayName: currentUser.displayName,
      senderAvatar: currentUser.avatar,
      text: '',
      mediaUrl: stickerUrl,
      mediaType: 'sticker',
      createdAt: new Date().toISOString(),
      isEdited: false,
      status: 'delivered'
    };
    setMessages((prev) => [...prev, optimisticMsg]);
    try {
      const response = await sendMessage(activeChat.id, {
        senderId: currentUser.id,
        senderUsername: currentUser.username,
        senderDisplayName: currentUser.displayName,
        senderAvatar: currentUser.avatar,
        text: '',
        mediaUrl: stickerUrl,
        mediaType: 'sticker'
      });
      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === optimisticMsg.id
            ? { ...response, mediaUrl: response?.mediaUrl || stickerUrl, mediaType: 'sticker', status: 'delivered' }
            : m
        );
        safeLocalStorageSet(`${CACHE_KEY_MSGS}_${activeChat.id}`, safeJsonStringify(cacheSafeMessages(next)));
        return next;
      });
    } catch (err) {
      console.error(err);
      reportSendFailure(optimisticMsg.id, err);
    }
  };

  // A location, poll or event goes out as a text message (see chatCardFormat.ts), so it is locked like any text in an encrypted chat.
  const sendCard = async (card: ChatCard) => {
    if (!activeChat) return;
    setCardSheet(null);
    const text = cardText(card);
    const optimisticMsg: Message = {
      id: `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      chatId: activeChat.id,
      senderId: currentUser.id,
      senderUsername: currentUser.username,
      senderDisplayName: currentUser.displayName,
      senderAvatar: currentUser.avatar,
      text,
      createdAt: new Date().toISOString(),
      isEdited: false,
      status: 'delivered'
    };
    setMessages((prev) => [...prev, optimisticMsg]);
    if (cs['chat.sounds']) playChatTone('out');
    try {
      const response = await sendMessage(activeChat.id, {
        senderId: currentUser.id,
        senderUsername: currentUser.username,
        senderDisplayName: currentUser.displayName,
        senderAvatar: currentUser.avatar,
        text
      });
      setMessages((prev) => {
        const next = prev.map((m) => (m.id === optimisticMsg.id ? { ...response, status: 'delivered' as const } : m));
        safeLocalStorageSet(`${CACHE_KEY_MSGS}_${activeChat.id}`, safeJsonStringify(cacheSafeMessages(next)));
        return next;
      });
      setConversations((prev) => {
        const next = prev.map((c) => (c.id === activeChat.id ? { ...c, lastMessage: { ...response, status: 'delivered' as const } } : c));
        saveChatsCache(next);
        return next;
      });
    } catch (err) {
      console.error(err);
      reportSendFailure(optimisticMsg.id, err);
    }
  };

  // Votes and answers: loaded when the chat opens or a new poll / event arrives, then every 15 s while the page is in front.
  const answerIdsKey = messages
    .filter((m) => !String(m.id).startsWith('temp_') && m.text && m.text.includes('\u2063{') && (() => { const c = parseCard(m.text); return !!c && c.k !== 'loc'; })())
    .map((m) => m.id)
    .slice(-100)
    .join(',');
  useEffect(() => {
    const chatId = activeChat?.id;
    if (!chatId || !answerIdsKey) { setAnswers({}); return; }
    const ids = answerIdsKey.split(',');
    let alive = true;
    const load = async () => { const a = await fetchChatAnswers(chatId, ids); if (alive && a) setAnswers(a); };
    void load();
    const stop = setVisibleInterval(() => { void load(); }, 15000);
    return () => { alive = false; stop(); };
  }, [activeChat?.id, answerIdsKey]);

  // the last message I sent in the open chat: "Seen" goes under it once it is read
  const lastMineId = (() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].senderId === currentUser.id || messages[i].senderId === 'u_me') return messages[i].id;
    return null;
  })();

  const answerCard = async (messageId: string, choice: number[]) => {
    const before = answers[messageId] || [];
    const mine = before.filter((a) => a.u !== currentUser.id);
    setAnswers((prev) => ({ ...prev, [messageId]: choice.length ? [...mine, { u: currentUser.id, c: choice }] : mine }));
    const r = await setChatAnswer(messageId, choice);
    if (!r.success) {
      setAnswers((prev) => ({ ...prev, [messageId]: before }));
      showNotice(r.error || 'Could not save your answer.');
    }
  };

  // Shared by photo/video attachments and voice messages below — same optimistic-then-confirm
  // pattern as handleSendGif/handleSendCustomSticker above, just generalized over the media type.
  const sendMediaMessage = async (mediaUrl: string, mediaType: 'image' | 'video' | 'audio', audioDuration?: string, sealed?: Message['sealed']) => {
    if (!activeChat) return;
    const optimisticMsg: Message = {
      id: `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      chatId: activeChat.id,
      senderId: currentUser.id,
      senderUsername: currentUser.username,
      senderDisplayName: currentUser.displayName,
      senderAvatar: currentUser.avatar,
      text: '',
      mediaUrl: sealed ? undefined : mediaUrl,
      sealed,
      mediaType,
      audioDuration,
      createdAt: new Date().toISOString(),
      isEdited: false,
      status: 'delivered'
    };
    setMessages((prev) => [...prev, optimisticMsg]);
    try {
      const response = await sendMessage(activeChat.id, {
        senderId: currentUser.id,
        senderUsername: currentUser.username,
        senderDisplayName: currentUser.displayName,
        senderAvatar: currentUser.avatar,
        text: '',
        mediaUrl: sealed ? undefined : mediaUrl,
        sealed,
        mediaType,
        audioDuration
      });
      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === optimisticMsg.id
            ? { ...response, mediaUrl: sealed ? undefined : response?.mediaUrl || mediaUrl, sealed: sealed ? response?.sealed || sealed : undefined, mediaType, audioDuration, status: 'delivered' }
            : m
        );
        safeLocalStorageSet(`${CACHE_KEY_MSGS}_${activeChat.id}`, safeJsonStringify(cacheSafeMessages(next)));
        return next;
      });
      setConversations((prev) => {
        const label = mediaType === 'audio' ? '🎤 Voice message' : mediaType === 'video' ? '🎥 Video' : '📷 Photo';
        const next = prev.map((c) =>
          c.id === activeChat.id
            ? { ...c, lastMessage: { ...response, mediaUrl: sealed ? undefined : response?.mediaUrl || mediaUrl, sealed: undefined, status: 'delivered', text: label } }
            : c
        );
        saveChatsCache(next);
        return next;
      });
    } catch (err) {
      console.error(err);
      reportSendFailure(optimisticMsg.id, err);
    }
  };

  // Photo/video attachment: no `multiple`, and photo/video use two entirely separate single-type
  // inputs. uploadMediaFile already refuses anything that isn't image/video/audio (a zip's mime type
  // never matches), and the storage bucket itself is configured to only accept those three types too
  // — so a zip attachment (the DoS concern) is refused twice over, independent of this UI.
  const handleAttachFile = (e: React.ChangeEvent<HTMLInputElement>, mediaType: 'image' | 'video') => {
    const file = e.target.files?.[0];
    const ref = mediaType === 'video' ? chatVideoInputRef : chatPhotoInputRef;
    if (ref.current) ref.current.value = '';
    return attachFile(file, mediaType);
  };
  const attachFile = async (file: File | undefined, mediaType: 'image' | 'video') => {
    setShowAttachMenu(false);
    if (!file || !activeChat) return;
    // A picture is shrunk before it is sent, so only an absurdly big one is refused here. A video of any size is let in: it is made smaller on the phone first (to fit the 48 MB
    // an upload may be), and if it can not be made small enough the upload says so in words.
    if (mediaType === 'image' && file.size > 15 * 1024 * 1024) {
      setSendError('That image is too large — please keep it under 15MB.');
      window.setTimeout(() => setSendError((c) => (c.startsWith('That ') ? '' : c)), 6000);
      return;
    }
    const abort = new AbortController();
    attachAbortRef.current = abort;
    setAttachProgress({ stage: 'uploading', fraction: 0 });
    setAttachIsVideo(mediaType === 'video');
    setIsUploadingAttachment(true);
    try {
      // In an end-to-end encrypted chat the file is locked on this phone first and only the locked bytes are uploaded (null = not such a chat: as before).
      const lockedFile = await prepareChatAttachment(activeChat.id, file, { signal: abort.signal, onProgress: setAttachProgress });
      if (lockedFile) {
        await sendMediaMessage('', mediaType, undefined, lockedFile);
      } else {
        const uploaded = await uploadMediaFile(file, 'chat', { signal: abort.signal, onProgress: setAttachProgress });
        rememberChatMedia(uploaded.objectKey, file);      // shown from memory at once (the private download would race the message that tells the database about the file)
        await sendMediaMessage(uploaded.objectKey || uploaded.url, mediaType);
      }
    } catch (err) {
      const message = explainUploadError(err);
      setSendError(message);
      window.setTimeout(() => setSendError((c) => (c === message ? '' : c)), 8000);
    } finally {
      setIsUploadingAttachment(false);
      setAttachProgress(null);
      attachAbortRef.current = null;
    }
  };

  // Voice messages: hold the mic to record, release to send (tap-to-lock isn't implemented — a
  // press-and-hold, like WhatsApp's basic gesture, is enough here). Recording stays entirely local
  // until the person lets go; nothing is uploaded if they cancel.
  const startRecordingVoice = async () => {
    if (!activeChat || isRecordingVoice) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingStreamRef.current = stream;
      recordedChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : undefined;
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorder.ondataavailable = (e) => { if (e.data.size > 0) recordedChunksRef.current.push(e.data); };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoice(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    } catch {
      setSendError('Microphone access was blocked. Please allow it in your browser settings to send voice messages.');
      window.setTimeout(() => setSendError((c) => (c.startsWith('Microphone') ? '' : c)), 6000);
    }
  };

  const stopRecordingVoice = (shouldSend: boolean) => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || !isRecordingVoice) return;
    const durationSeconds = recordingSeconds;
    if (recordingTimerRef.current) { clearInterval(recordingTimerRef.current); recordingTimerRef.current = null; }
    setIsRecordingVoice(false);
    recorder.onstop = async () => {
      recordingStreamRef.current?.getTracks().forEach((t) => t.stop());
      recordingStreamRef.current = null;
      if (!shouldSend || durationSeconds < 1) return; // too short to be a real message, or cancelled
      const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
      const ext = (recorder.mimeType || 'audio/webm').includes('mp4') ? 'm4a' : 'webm';
      const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: blob.type });
      const mm = Math.floor(durationSeconds / 60);
      const ss = String(durationSeconds % 60).padStart(2, '0');
      setIsUploadingAttachment(true);
      try {
        const lockedFile = await prepareChatAttachment(activeChat.id, file, { duration: `${mm}:${ss}` });
        if (lockedFile) {
          await sendMediaMessage('', 'audio', `${mm}:${ss}`, lockedFile);
        } else {
          const uploaded = await uploadMediaFile(file, 'chat');
          rememberChatMedia(uploaded.objectKey, file);
          await sendMediaMessage(uploaded.objectKey || uploaded.url, 'audio', `${mm}:${ss}`);
        }
      } catch (err) {
        setSendError(err instanceof Error ? err.message : 'Could not send that voice message.');
        window.setTimeout(() => setSendError((c) => (c === (err instanceof Error ? err.message : 'Could not send that voice message.') ? '' : c)), 6000);
      } finally {
        setIsUploadingAttachment(false);
      }
    };
    recorder.stop();
  };

  useEffect(() => {
    // Safety net: leaving the chat (or the whole component unmounting) mid-recording must not leave
    // the microphone silently open.
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      clearSealedCache();      // opened (decrypted) attachments are kept in memory only while the chats are open
    };
  }, []);

  const handleSelectEmoji = (emoji: string) => {
    setInputText((prev) => prev + emoji);
  };

  const handleTranslate = async (msgId: string) => {
    if (!activeChat) return;
    try {
      const translated = await translateMessage(activeChat.id, msgId);
      setMessages(
        messages.map((m) => (m.id === msgId ? { ...m, translatedText: translated } : m))
      );
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveEdit = async (msgId: string) => {
    if (!activeChat || !editingText.trim()) return;
    try {
      const updated = await editMessage(activeChat.id, msgId, editingText.trim());
      setMessages(messages.map((m) => (m.id === msgId ? updated : m)));
      setIsEditingMessageId(null);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteMsg = async (msgId: string) => {
    if (!activeChat) return;
    if (cs['chat.confirmDelete'] && !window.confirm('Delete this message for everyone?')) return;
    if (msgId.startsWith('temp_')) { showNotice('That message is still sending. Try again in a moment.'); return; }
    try {
      const ok = await deleteMessage(activeChat.id, msgId);
      if (!ok) { showNotice('Could not delete that message. Please check your connection and try again.'); return; }
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    } catch (err) {
      console.error(err);
      showNotice('Could not delete that message. Please try again.');
    }
  };

  // "Delete for me": gone from this person's chat only (like WhatsApp); everyone else, and the sender, still has the message.
  const handleDeleteForMe = async (msgId: string) => {
    if (!activeChat) return;
    if (cs['chat.confirmDelete'] && !window.confirm('Delete this message for you?')) return;
    const ok = await hideMessageForMe(msgId);
    if (!ok) { showNotice('Could not delete that message. Please try again.'); return; }
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    try {
      const key = `${CACHE_KEY_MSGS}_${activeChat.id}`;
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      if (Array.isArray(saved)) safeLocalStorageSet(key, safeJsonStringify(saved.filter((m: any) => m && m.id !== msgId)));
    } catch { /* the saved copy is rebuilt on the next load */ }
  };

  // Mobile swipe-to-reply: swiping a bubble left past SWIPE_REPLY_THRESHOLD
  // opens the WhatsApp-style reply composer for that message. Horizontal-only
  // drags never fight the vertical message-list scroll, since the list has
  // no horizontal overflow for the browser to pan in the first place.
  //
  // The drag itself is driven straight against the DOM (via refs), not
  // React state — updating a piece of state on every touchmove used to
  // re-render every visible message bubble on every tick of every swipe,
  // which is exactly the kind of per-frame setState that shows up as jank
  // on a real phone. React only gets involved once, at the end of the
  // gesture, to actually open the reply composer.
  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
  };
  const openMessageMenu = (message: Message, x: number, y: number) => {
    // Clamped so the menu never renders partway off the edge of a narrow phone screen.
    const clampedX = Math.max(90, Math.min(window.innerWidth - 90, x));
    const clampedY = Math.max(120, Math.min(window.innerHeight - 40, y));
    setActiveMessageMenu({ message, x: clampedX, y: clampedY });
  };
  const handleBubbleTouchStart = (e: React.TouchEvent, msgId: string, msg: Message) => {
    swipeTrackingRef.current = {
      id: msgId,
      startX: e.touches[0].clientX,
      startY: e.touches[0].clientY,
      locked: false
    };
    (e.currentTarget as HTMLElement).style.transition = 'none';
    longPressFiredRef.current = false;
    const touchX = e.touches[0].clientX;
    const touchY = e.touches[0].clientY;
    clearLongPressTimer();
    longPressTimerRef.current = setTimeout(() => {
      longPressFiredRef.current = true;
      swipeTrackingRef.current = null; // a long-press wins over a swipe that hasn't locked in yet
      const row = e.currentTarget as HTMLElement;
      row.style.transform = '';
      if (navigator.vibrate) navigator.vibrate(15);
      openMessageMenu(msg, touchX, touchY);
    }, 450);
  };
  const handleBubbleTouchMove = (e: React.TouchEvent, msg: Message) => {
    const t = swipeTrackingRef.current;
    if (!t || t.id !== msg.id) return;
    const dx = e.touches[0].clientX - t.startX;
    const dy = e.touches[0].clientY - t.startY;
    if (!t.locked) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return; // not enough movement yet to tell a swipe from a still finger
      clearLongPressTimer(); // real movement — this is a scroll or a swipe, not a hold
      if (Math.abs(dy) > Math.abs(dx)) return; // vertical scroll gesture, ignore
      t.locked = true;
    }
    const clamped = Math.max(-90, Math.min(90, dx));
    const row = e.currentTarget as HTMLElement;
    row.style.transform = clamped ? `translateX(${clamped}px)` : '';
    const replyIcon = row.parentElement?.querySelector<HTMLElement>('.swipe-reply-icon');
    if (replyIcon) replyIcon.style.opacity = String(Math.min(1, Math.max(0, -clamped) / SWIPE_REPLY_THRESHOLD));
    const menuIcon = row.parentElement?.querySelector<HTMLElement>('.swipe-menu-icon');
    if (menuIcon) menuIcon.style.opacity = String(Math.min(1, Math.max(0, clamped) / SWIPE_REPLY_THRESHOLD));
  };
  const handleBubbleTouchEnd = (e: React.TouchEvent, msg: Message) => {
    clearLongPressTimer();
    const t = swipeTrackingRef.current;
    swipeTrackingRef.current = null;
    const row = e.currentTarget as HTMLElement;
    row.style.transition = 'transform 0.2s ease';
    row.style.transform = '';
    const replyIcon = row.parentElement?.querySelector<HTMLElement>('.swipe-reply-icon');
    if (replyIcon) replyIcon.style.opacity = '0';
    const menuIcon = row.parentElement?.querySelector<HTMLElement>('.swipe-menu-icon');
    if (menuIcon) menuIcon.style.opacity = '0';
    if (longPressFiredRef.current) return; // the menu already opened; do not also treat this as a swipe
    if (!t || t.id !== msg.id) return;
    const dx = e.changedTouches[0].clientX - t.startX;
    if (!t.locked) return;
    if (dx <= -SWIPE_REPLY_THRESHOLD) {
      setReplyingToMessage(msg);
    } else if (dx >= SWIPE_REPLY_THRESHOLD) {
      if (navigator.vibrate) navigator.vibrate(15);
      openMessageMenu(msg, e.changedTouches[0].clientX, e.changedTouches[0].clientY);
    }
  };
  const handleBubbleContextMenu = (e: React.MouseEvent, msg: Message) => {
    e.preventDefault(); // right-click (or a trackpad's equivalent) opens the same menu, on desktop
    openMessageMenu(msg, e.clientX, e.clientY);
  };
  const handleToggleReaction = async (messageId: string, emoji: string) => {
    setActiveMessageMenu(null);
    // Optimistic: flip my own reaction locally right away, then reconcile with whatever the server
    // actually stored (it is the source of truth for everyone else's reactions too).
    const meId = currentUser.id;
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const existing = m.reactions || [];
        const mine = existing.find((r) => r.users.includes(meId));
        let next = existing.map((r) => ({ ...r, users: r.users.filter((u) => u !== meId) })).filter((r) => r.users.length > 0);
        if (!mine || mine.emoji !== emoji) {
          const target = next.find((r) => r.emoji === emoji);
          next = target
            ? next.map((r) => (r.emoji === emoji ? { ...r, users: [...r.users, meId], count: r.users.length + 1 } : r))
            : [...next, { emoji, count: 1, users: [meId] }];
        }
        next = next.map((r) => ({ ...r, count: r.users.length }));
        return { ...m, reactions: next };
      })
    );
    try {
      const res = await toggleMessageReaction(messageId, emoji);
      if (res.success && res.reactions) {
        setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions: res.reactions } : m)));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateTheme = async (hex: string) => {
    if (activeChat) {
      const next = { ...chatThemes, [activeChat.id]: hex };
      setChatThemes(next);
      safeLocalStorageSet('noob_chat_themes', JSON.stringify(next));
    } else {
      setGlobalChatTheme(hex);
      safeLocalStorageSet('noob_chat_theme', hex);
    }
    if (activeChat) {
      setConversations((list) => list.map((c) => (c.id === activeChat.id ? { ...c, themeColor: hex } : c)));
      try {
        await updateChatSettings(activeChat.id, { themeColor: hex });
      } catch (err) {
        console.error(err);
      }
    }
  };

  // Vanish mode is gone from the app: a chat that still has it switched on gets it switched off the first time it is opened.
  useEffect(() => {
    if (activeChat?.vanishMode) {
      void updateChatSettings(activeChat.id, { vanishMode: false });
      setConversations((list) => list.map((c) => (c.id === activeChat.id ? { ...c, vanishMode: false } : c)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChat?.id, activeChat?.vanishMode]);

  const handleToggleVanishMode = async () => {
    if (!activeChat) return;
    const newVanish = !activeChat.vanishMode;
    await updateChatSettings(activeChat.id, { vanishMode: newVanish });
    setConversations(
      conversations.map((c) => (c.id === activeChat.id ? { ...c, vanishMode: newVanish } : c))
    );
  };

  // Filter Friends: all users who follow me OR whom I follow
  const myFriends = allUsers.filter((u) => canStartChatWith(u));

  // Synthesize contacts for friends who don't have an active conversation yet
  const friendsWithoutConversation = myFriends.filter(
    (friend) => !conversations.some((c) => !c.isGroup && c.participants?.some((p) => p.id === friend.id))
  );

  // Unified items list:
  // 1. Group chats (isGroup: true) - includes default lounge & custom groups
  // 2. Direct conversations with friends
  const visibleConversations = conversations.filter((c) => {
    if (c.isGroup) return true;
    const partner = c.participants?.find((p) => p.id !== currentUser.id);
    if (!partner) return true;
    return isUserFriend(partner) || myFriends.some((f) => f.id === partner.id);
  });

  // Sort: Global lounge & Pinned chats first
  const sortedConversations = [...visibleConversations].sort((a, b) => {
    if (a.isGlobalDefault && !b.isGlobalDefault) return -1;
    if (!a.isGlobalDefault && b.isGlobalDefault) return 1;
    if (cs['chat.pinnedOnTop']) {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return 0;
    }
    // pinned chats are not kept on top: the newest chat is first
    return new Date(b.lastMessage?.createdAt || b.createdAt || 0).getTime() - new Date(a.lastMessage?.createdAt || a.createdAt || 0).getTime();
  });

  // Apply Filter Tab: 'all' | 'unread' | 'favourites' | 'groups'
  const filteredByTab = sortedConversations.filter((c) => {
    if (activeFilterTab === 'unread') return (c.unreadCount || 0) > 0;
    if (activeFilterTab === 'favourites') return c.isPinned;
    if (activeFilterTab === 'groups') return c.isGroup;
    return true;
  });

  const queryClean = searchQuery.toLowerCase().trim();

  const finalFilteredConversations = filteredByTab.filter((c) => {
    if (!queryClean) return true;
    const name = c.isGroup
      ? c.name || 'Group Chat'
      : c.customNickname || c.participants?.[0]?.displayName || c.participants?.[0]?.username || '';
    const username = c.participants?.[0]?.username || '';
    const lastMsgText = cardSummary(c.lastMessage?.text);
    return (
      name.toLowerCase().includes(queryClean) ||
      username.toLowerCase().includes(queryClean) ||
      lastMsgText.toLowerCase().includes(queryClean)
    );
  });

  // Followers and people you follow are NOT listed down the chat list with a "Chat" button any more. They show up only while you search, so "Search or start a new chat" still starts one.
  const filteredFriendsWithoutChat =
    activeFilterTab === 'groups' || !queryClean
      ? []
      : friendsWithoutConversation.filter((f) => {
          return (
            f.username.toLowerCase().includes(queryClean) ||
            (f.displayName && f.displayName.toLowerCase().includes(queryClean))
          );
        });

  // Filter in-chat messages if in-chat search query is active
  const filteredMessages = inChatSearchQuery.trim()
    ? messages.filter((m) =>
        (m.text || '').toLowerCase().includes(inChatSearchQuery.toLowerCase().trim())
      )
    : messages;

  // The colour of the phone's own status bar (the browser theme colour). It is only a colour: nothing in the layout depends on it.
  // Green while the list or a chat is on screen (a chat in the light theme is white), and only while this page is really on screen (the page stays mounted, hidden, when another tab is open).
  const [stripOn, setStripOn] = useState(false);
  const headColour = useHeadColour(currentUser.id);   // the top of the Messages list: the colour the person chose (yellow by default)
  useLayoutEffect(() => {
    const check = () => { const el = document.getElementById('chat-view-container'); setStripOn(!!el && el.getClientRects().length > 0 && !document.hidden); };
    check();
    // leaving or entering the Chat page is noticed in the SAME frame (the page name changes, see App.tsx), not up to a quarter of a second later: the strip colour of this page must be gone the moment another page shows
    const onPage = () => { check(); if (document.documentElement.getAttribute('data-page') !== 'chat') forceStripColour(null); };
    const id = window.setInterval(check, 250);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('noob-page', onPage);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', check); window.removeEventListener('noob-page', onPage); };
  }, []);
  useLayoutEffect(() => {
    const light = document.documentElement.getAttribute('data-theme') === 'light';
    forceStripColour(stripOn ? (mobileView === 'chat' ? (light ? '#ffffff' : '#000000') : headColour) : null);   // an open chat: black (white in light); the Messages list keeps its green
  }, [mobileView, stripOn, headColour]);
  // On a phone (Light and Dark): the Messages list has a coloured top (the colour the person chose), but the phone washes the area behind the clock with the colour of the PAGE behind it (white in Light,
  // dark in Dark), which turned the top grey / dark. While the coloured top is on screen, the page colour behind it is that same colour; everywhere else it goes back to the theme's own.
  useLayoutEffect(() => {
    const root = document.documentElement;
    // Light AND Dark: in Dark mode the page colour behind the clock was left dark, so the phone put a dark shade over the top of the coloured header. Now both modes show the header's own colour there.
    const on = stripOn && mobileView !== 'chat' && root.classList.contains('phone-edge');
    // The page colour is not written onto the page any more (that stayed on for a moment after leaving Chat and the next page flashed blue). It is a variable plus a mark, and index.css paints
    // it only while the page name is "chat" (html[data-page="chat"][data-chat-top]): the instant another page opens, the colour is gone with no code having to run.
    if (on) { root.style.setProperty('--chat-head-colour', headColour); root.setAttribute('data-chat-top', '1'); }
    else { root.removeAttribute('data-chat-top'); }
    return () => { root.removeAttribute('data-chat-top'); root.style.removeProperty('--chat-head-colour'); };
  }, [mobileView, stripOn, headColour]);
  useEffect(() => () => forceStripColour(null), []);
  // coming back from a chat on a phone: the page itself may have been left scrolled by the chat's keyboard
  useLayoutEffect(() => { if (mobileView === 'list') { try { window.scrollTo(0, 0); } catch { /* ignore */ } } }, [mobileView]);


  // the place of each of my messages among my messages (its colour comes from it)
  const ownOrder = new Map<string, number>();
  { let n = 0; for (const m of messages) if (m.senderId === currentUser.id || m.senderId === 'u_me') ownOrder.set(m.id, n++); }

  return (
    <div
      id="chat-view-container"
      data-view={mobileView}
      data-noob-keep="1"
      className={`w-full max-w-6xl mx-auto ${mobileView === 'list' ? 'bg-[#0a0c0e]' : 'bg-zinc-950'} border-zinc-800/80 shadow-2xl overflow-hidden flex flex-col ${
        mobileView === 'chat'
          ? 'fixed inset-0 z-50 h-[100dvh] max-w-none rounded-none border-0'
          : 'edge-own max-md:fixed max-md:inset-x-0 max-md:top-0 max-md:bottom-[var(--nav-h)] max-md:z-30 md:relative md:h-[calc(100dvh-var(--nav-h))] lg:h-[calc(100dvh-1.5rem-var(--nav-h))] xl:h-[calc(100dvh-1.5rem)] md:min-h-[460px] rounded-none border-0 shadow-none'
      }`}
    >

      {/* WhatsApp/Signal Style Main Container */}
      <div className="flex-1 flex overflow-hidden relative">

        {/* LEFT COLUMN: the Messages page (its own component: MessagesList.tsx). */}
        <MessagesList
          currentUser={currentUser}
          mobileView={mobileView}
          activeChatId={activeChatId}
          setActiveChatId={setActiveChatId}
          setMobileView={setMobileView}
          visibleConversations={visibleConversations}
          sortedConversations={sortedConversations}
          rows={finalFilteredConversations}
          friendsWithoutConversation={friendsWithoutConversation}
          filteredFriendsWithoutChat={filteredFriendsWithoutChat}
          chatsLoaded={chatsLoadedRef.current}
          activeFilterTab={activeFilterTab}
          setActiveFilterTab={setActiveFilterTab}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          showSearchField={showSearchField}
          setShowSearchField={setShowSearchField}
          showLeftMenu={showLeftMenu}
          setShowLeftMenu={setShowLeftMenu}
          leftMenuRef={leftMenuRef}
          menuPanelRef={menuPanelRef}
          leftMenuPos={leftMenuPos}
          setLeftMenuPos={setLeftMenuPos}
          callsOn={callsOn}
          familyOn={familyOn}
          openFamily={openFamily}
          preloadFamily={preloadFamily}
          settings={cs}
          listTime={listTime}
          isUserOnline={isUserOnline}
          instantsRefreshKey={instantsRefreshKey}
          onOpenInstantCamera={() => setShowInstantCamera(true)}
          onOpenInstantViewer={(queue) => setInstantViewerQueue(queue)}
          onStartChatWithUser={handleStartChatWithUser}
          onShowCallLogs={() => setShowCallLogs(true)}
          onShowNewChat={() => setShowNewChatModal(true)}
          onShowCreateGroup={() => setShowCreateGroup(true)}
          onShowSettings={() => setShowSettingsModal(true)}
          onShowInstantsArchive={() => setShowInstantsArchive(true)}
          onShowE2ee={() => setShowE2eePage(true)}
          onShowChatSettings={() => setShowChatSettings(true)}
        />

        {/* RIGHT COLUMN: Active Conversation View */}
        <section
          className={`chat-v2 flex-1 flex flex-col bg-zinc-950 relative min-w-0 ${
            mobileView === 'list' ? 'hidden' : 'flex'
          }`}
          style={{
            background: activeChat?.vanishMode
              ? 'radial-gradient(circle at 50% 50%, #170b22 0%, #09090b 100%)'
              : undefined
          }}
        >
          {/* Laptop / computer, no chat open yet: a friendly empty side (hidden everywhere else, see index.css) */}
          <div className="chat-desk-empty" aria-hidden="true">
            <LoginScene />
            <h2>Your messages, your people</h2>
            <p>Pick a chat on the left to start talking. Text messages in private chats are end-to-end encrypted.</p>
          </div>

          {/* Active Chat Header */}
          <div className="chat-bar chat-top relative z-10 pl-1 pr-1 py-2 border-b border-zinc-800/80 bg-zinc-900/90 backdrop-blur-md flex items-center justify-between gap-1 shrink-0">
            <div className="flex items-center gap-1 min-w-0 flex-1">
              {/* Back to the list of chats (on every screen size: the list first, a chat opens full screen) */}
              <button
                onClick={() => setMobileView('list')}
                className="p-2 hover:bg-zinc-800/70 text-zinc-200 rounded-full cursor-pointer"
                title="Back to chats"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>

              <div
                className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer group pl-1"
                onClick={() => {
                  if (activeChat?.isGroup) {
                    setShowGroupDetails(true);
                  } else {
                    const otherUser = activeChat?.participants.find((p) => p.id !== currentUser.id);
                    if (otherUser && onNavigateToProfile) onNavigateToProfile(otherUser);
                  }
                }}
                title={activeChat?.isGroup ? 'Click to view group details & members' : 'View profile'}
              >
                <div className="relative shrink-0">
                  {activeChat?.isGroup ? (
                    <img
                      src={activeChat.avatar || '/noob-logo-circle.png'}
                      alt=""
                      className="chat-head-pic w-10 h-10 rounded-full object-cover"
                    />
                  ) : (
                    <div className="relative">
                      <img
                        src={
                          headerPartner?.avatar ||
                          currentUser.avatar ||
                          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80'
                        }
                        alt=""
                        className="chat-head-pic w-10 h-10 rounded-full object-cover"
                      />
                      {headerPartner && isUserOnline(headerPartner.id) && (
                        <span className="absolute bottom-0 right-0 w-3 h-3 bg-noob rounded-full border border-black" />
                      )}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h3 className="text-[17px] leading-tight font-semibold text-white truncate min-w-0">
                      {activeChat?.isGroup
                        ? activeChat.name || 'Group Chat'
                        : activeChat?.customNickname ||
                          activeChat?.participants.find((p) => p.id !== currentUser.id)?.displayName ||
                          'Active Chat'}
                    </h3>

                    {!activeChat?.isGroup &&
                      activeChat?.participants.find((p) => p.id !== currentUser.id)?.isVerified && (
                        <VerifiedBadge size="xs" />
                      )}
                    {activeChat?.isMuted && <BellOff className="w-[14px] h-[14px] shrink-0 text-zinc-400" data-testid="chat-header-muted-icon" aria-label="Notifications muted" />}
                    {muteSheetFor && typeof document !== 'undefined' && createPortal(
                      <div className="fixed inset-0 z-[400] flex items-end justify-center bg-black/50" data-testid="chat-mute-sheet" onClick={() => setMuteSheetFor(null)}>
                        <div role="dialog" aria-label="Mute notifications" className="w-full max-w-md rounded-t-2xl bg-zinc-950 border border-white/10 p-3 pb-6" onClick={(e) => e.stopPropagation()}>
                          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-zinc-700" />
                          <p className="px-2 pb-2 text-sm font-bold text-white">Mute notifications</p>
                          {([['8 hours', 8], ['1 week', 168], ['Always', null]] as [string, number | null][]).map(([label, hours]) => (
                            <button key={label} type="button" data-testid={`chat-mute-${hours === null ? 'always' : hours}`} onClick={() => { const id = muteSheetFor; setMuteSheetFor(null); void handleSetMute(id, hours); }}
                              className="w-full px-3 py-3 rounded-xl hover:bg-zinc-900 text-left text-sm font-semibold text-zinc-100 cursor-pointer">{label}</button>
                          ))}
                          {conversations.find((c) => c.id === muteSheetFor)?.isMuted && (
                            <button type="button" data-testid="chat-mute-off" onClick={() => { const id = muteSheetFor; setMuteSheetFor(null); void handleSetMute(id, -1); }}
                              className="w-full px-3 py-3 rounded-xl hover:bg-zinc-900 text-left text-sm font-semibold text-emerald-400 cursor-pointer">Unmute</button>
                          )}
                          <button type="button" onClick={() => setMuteSheetFor(null)} className="w-full mt-1 px-3 py-3 rounded-xl text-left text-sm font-semibold text-zinc-400 cursor-pointer">Cancel</button>
                        </div>
                      </div>, document.body)}
                    {muteToast && (
                      <div role="status" data-testid="chat-mute-toast" className="fixed left-1/2 -translate-x-1/2 top-16 z-[80] max-w-[90vw] px-3 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold border border-white/10 shadow-xl">{muteToast}</div>
                    )}
                  </div>

                  <div className="chat-sub text-[13px] leading-tight text-zinc-400 flex items-center gap-x-2 min-w-0 overflow-hidden whitespace-nowrap">
                    {activeChat?.isGroup && (
                      <span className="chat-head-members truncate min-w-0" data-testid="chat-head-members">
                        {(() => {
                          const others = (activeChat.participants || []).filter((p) => p.id !== currentUser.id);
                          const first = (u: User) => (u.displayName || u.username || '').split(' ')[0] || u.username;
                          if (others.length === 0) return 'Only you';
                          if (others.length <= 2) return others.map(first).join(' and ');
                          return `${others.slice(0, 2).map(first).join(', ')} and ${others.length - 2} more`;
                        })()}
                      </span>
                    )}
                    {!activeChat?.isGroup && headerPartner && (isUserOnline(headerPartner.id) ? (
                      <span className="text-noob font-semibold" data-testid="chat-online-text">Online</span>
                    ) : lastSeenMap[headerPartner.id] ? (
                      <span className="chat-last-seen text-zinc-300 font-medium min-w-0 truncate" data-testid="chat-last-seen" style={{ fontSize: 11, lineHeight: 1.2 }}>{formatLastSeen(lastSeenMap[headerPartner.id], cs['chat.timeFormat'] !== '24h')}</span>
                    ) : null)}
                    {!activeChat?.isGroup && activeChat?.vanishMode && (
                      <span className="text-noob font-medium flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" /> Vanish Mode On
                      </span>
                    )}
                    {/* Only says "encrypted" when this chat really is: the server is asked, and the answer is shown as it is */}
                    {chatCrypto?.peer?.changed && (
                      <span className="text-amber-300 shrink-0 flex items-center" title="Security code changed" aria-label="Security code changed" data-testid="chat-code-changed"><ShieldCheck className="w-3.5 h-3.5" /></span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Top Right Actions: Clean 3-Dot Dropdown Menu */}
            <div className="flex items-center gap-1.5 text-zinc-300 shrink-0 relative" ref={chatActionsMenuRef}>
              {/* Call — any real chat, 1:1 or group, except the AI chat, the Global Lounge, or while
                  a group's "only admins can send" restriction is on (that turns calling off for
                  everyone, admins included, same as it does typing) */}
              {callsOn && activeChat && !activeChat.isGlobalDefault && !activeChat.isAi && !activeChat.onlyAdminsCanSend && (
                <button
                  onClick={() => {
                    setCallIsOutgoing(true);
                    setShowCallModal(true);
                  }}
                  className="chat-icon-btn p-2.5 rounded-full text-zinc-200 hover:bg-zinc-800/70 transition-colors cursor-pointer"
                  title="Start a call"
                >
                  <Phone className="w-[22px] h-[22px]" />
                </button>
              )}
              {/* Three Dots More Actions Button */}
              <button
                onClick={() => setShowChatActionsMenu(!showChatActionsMenu)}
                className={`chat-icon-btn p-2.5 rounded-full transition-colors cursor-pointer text-zinc-200 ${showChatActionsMenu ? 'bg-zinc-800/80' : 'hover:bg-zinc-800/70'}`}
                title="Chat actions and options"
              >
                <MoreVertical className="w-[22px] h-[22px]" />
              </button>

              {/* Three Dots Dropdown Menu */}
              {showChatActionsMenu && (
                <>
                  <div
                    className="fixed inset-0 z-40 bg-black/40"
                    onClick={() => setShowChatActionsMenu(false)}
                  />
                  <div className="absolute right-0 top-full mt-2 w-60 bg-zinc-950 border border-zinc-700/80 rounded-2xl p-1.5 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150 backdrop-blur-xl divide-y divide-zinc-900 force-dark">
                  <div className="p-1 space-y-0.5">
                    {/* Option: Group Info (if group) */}
                    {activeChat?.isGroup && (
                      <button
                        onClick={() => {
                          setShowChatActionsMenu(false);
                          setShowGroupDetails(true);
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 flex items-center justify-between text-left text-xs font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5">
                          <Info className="w-4 h-4 text-purple-400" /> Group Info &amp; Admins
                        </span>
                        <span className="text-[10px] text-purple-300 bg-purple-500/20 px-1.5 py-0.5 rounded font-bold">
                          {(activeChat.participants || []).length}
                        </span>
                      </button>
                    )}

                    {/* Option: Search in conversation */}
                    <button
                      onClick={() => {
                        setShowChatActionsMenu(false);
                        setShowInChatSearch(!showInChatSearch);
                        if (showInChatSearch) setInChatSearchQuery('');
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 flex items-center gap-2.5 text-left text-xs font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
                    >
                      <Search className="w-4 h-4 text-cyan-400" /> Search in Chat
                    </button>

                    {/* Option: Pin / Unpin */}
                    <button
                      onClick={(e) => {
                        setShowChatActionsMenu(false);
                        if (activeChat) handleTogglePin(activeChat.id, e);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 flex items-center justify-between text-left text-xs font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Pin className={`w-4 h-4 ${activeChat?.isPinned ? 'text-amber-400 fill-amber-400' : 'text-zinc-400'}`} />
                        {activeChat?.isPinned ? 'Unpin Conversation' : 'Pin Conversation'}
                      </span>
                      {activeChat?.isPinned && (
                        <span className="text-[10px] text-amber-400 font-bold">Pinned</span>
                      )}
                    </button>

                    {/* Option: Mute / Unmute notifications */}
                    <button
                      data-testid="chat-mute-toggle"
                      aria-label={activeChat?.isMuted ? 'Unmute notifications' : 'Mute notifications'}
                      onClick={() => {
                        setShowChatActionsMenu(false);
                        if (activeChat) setMuteSheetFor(activeChat.id);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 flex items-center gap-2.5 text-left text-xs font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
                    >
                      {activeChat?.isMuted ? <Bell className="w-4 h-4 text-zinc-400" /> : <BellOff className="w-4 h-4 text-zinc-400" />}
                      {activeChat?.isMuted ? (activeChat && muteUntil[activeChat.id] ? muteUntilLabel(muteUntil[activeChat.id]) : 'Muted') : 'Mute notifications'}
                    </button>

                    {/* Option: Theme & Nickname */}
                    <button
                      onClick={() => {
                        setShowChatActionsMenu(false);
                        setShowSettingsModal(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 flex items-center gap-2.5 text-left text-xs font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
                    >
                      <Palette className="w-4 h-4 text-emerald-400" /> Chat Theme &amp; Nickname
                    </button>
                  </div>
                </div>
                </>
              )}

            </div>
          </div>

          {/* In-Chat Search Bar Drawer */}
          {showInChatSearch && (
            <div className="px-4 py-2 bg-zinc-900 border-b border-zinc-800 flex items-center gap-2 animate-in slide-in-from-top duration-200">
              <Search className="w-3.5 h-3.5 text-noob shrink-0" />
              <input
                type="text"
                autoFocus
                placeholder="Find in conversation..."
                value={inChatSearchQuery}
                onChange={(e) => setInChatSearchQuery(e.target.value)}
                className="flex-1 bg-transparent text-xs text-white placeholder-zinc-500 focus:outline-none"
              />
              {inChatSearchQuery && (
                <span className="text-[10px] text-noob font-bold px-2 py-0.5 bg-noob/10 rounded-full">
                  {filteredMessages.length} found
                </span>
              )}
              <button
                onClick={() => {
                  setShowInChatSearch(false);
                  setInChatSearchQuery('');
                }}
                className="text-zinc-400 hover:text-white p-1"
                title="Close search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Messages History Container */}
          <div ref={messagesScrollRef} onScroll={handleMessagesScroll} className={`chat-v2-scroll ${cs['chat.wallpaper'] === 'plain' ? 'bg-page' : cs['chat.wallpaper'] === 'dark' ? 'bg-black' : 'chat-wallpaper'} flex-1 overflow-y-auto p-4 space-y-3 scroll-smooth`}>
            {/* Encryption notice banner */}
            {cs['chat.encryptionNotice'] && (
            <div className="flex justify-center my-2">
              <div className="px-3.5 py-1.5 rounded-full bg-zinc-900/90 border border-zinc-800/80 text-zinc-400 text-[10px] font-medium flex items-center gap-1.5 shadow-sm">
                {chatCrypto?.encryptable ? <Lock className="w-3 h-3 text-noob shrink-0" /> : <LockOpen className="w-3 h-3 text-amber-300 shrink-0" />}
                <span>
                  {chatCrypto === null ? 'Checking privacy of this chat…' : chatCrypto.encryptable ? (
                    <>This chat is{' '}<button type="button" onClick={() => setShowEncryption(true)} className="text-blue-400 hover:text-blue-300 underline underline-offset-2 decoration-blue-400/70 font-semibold cursor-pointer">end-to-end encrypted</button>: only the people in it can read the text messages.</>
                  ) : (
                    <>This chat is <button type="button" onClick={() => setShowEncryption(true)} className="text-amber-300 underline underline-offset-2 font-semibold cursor-pointer">not end-to-end encrypted</button> right now.</>
                  )}
                </span>
              </div>
            </div>
            )}

            {messagesLoading && filteredMessages.length === 0 && !inChatSearchQuery && (
              <div className="space-y-3 pt-2" data-testid="chat-skeleton" aria-hidden="true">
                {[['w-40', false], ['w-56', true], ['w-32', false], ['w-48', true], ['w-24', false]].map(([w, mine], i) => (
                  <div key={i} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}><div className={`${w} h-10 rounded-2xl bg-white/10 animate-pulse`} /></div>
                ))}
              </div>
            )}

            {filteredMessages.length === 0 && inChatSearchQuery && (
              <div className="py-8 text-center text-zinc-500 text-xs">
                No messages matching "{inChatSearchQuery}" in this chat.
              </div>
            )}

            {filteredMessages.map((m, mIdx) => {
              const dayHeading = chatDayHeading(m.createdAt, mIdx > 0 ? filteredMessages[mIdx - 1].createdAt : null);
              // messages from the same person close together form one block: the name only above the first, the picture and the time only at the last
              const sameRun = (a?: Message, b?: Message) => !!a && !!b && a.senderId === b.senderId && Math.abs(Date.parse(b.createdAt) - Date.parse(a.createdAt)) < 5 * 60 * 1000;
              const prevMsg = mIdx > 0 ? filteredMessages[mIdx - 1] : undefined;
              const nextMsg = filteredMessages[mIdx + 1];
              const runFirst = !!dayHeading || !sameRun(prevMsg, m);
              const runLast = !sameRun(m, nextMsg) || (!!nextMsg && !!chatDayHeading(nextMsg.createdAt, m.createdAt));
              const isMine =
                m.senderId === currentUser.id ||
                m.senderId === 'u_me' ||
                (!!m.senderUsername && !!currentUser.username && m.senderUsername.toLowerCase() === currentUser.username.toLowerCase()) ||
                ((currentUser.username?.toLowerCase() === 'noob' || currentUser.id === 'u_noob_admin') && (m.senderUsername?.toLowerCase() === 'noob' || m.senderId === 'u_noob_admin'));
              const isNoobMaster = currentUser.id === 'u_noob_admin' || currentUser.username?.toLowerCase() === 'noob';
              const isGroupAdmin = !!(activeChat?.isGroup && (
                activeChat.creatorId === currentUser.id ||
                activeChat.adminIds?.includes(currentUser.id) ||
                isNoobMaster
              ));
              const canDeleteAsAdmin = isGroupAdmin || isNoobMaster || can(currentUser, 'moderate_chats');
              const senderUser =
                activeChat?.participants?.find((p) => p.id === m.senderId) ||
                (m.senderUsername ? {
                  id: m.senderId,
                  username: m.senderUsername,
                  displayName: m.senderDisplayName || m.senderUsername,
                  avatar: m.senderAvatar || '/noob-logo-circle.png',
                  isVerified: m.senderIsVerified
                } : null);

              const senderAvatar = m.senderAvatar || senderUser?.avatar || '/noob-logo-circle.png';
              const senderName = m.senderDisplayName || senderUser?.displayName || m.senderUsername || senderUser?.username || 'NOOB Member';
              const senderVerified = !!(m.senderIsVerified || senderUser?.isVerified);
              const isSticker = m.mediaType === 'sticker';

              return (
                <div
                  key={m.id}
                  className={`relative flex flex-col group ${isMine ? 'items-end' : 'items-start'}`}
                  style={{ marginBlockEnd: runLast ? 10 : 2 }}
                >
                  {dayHeading && <div className="chat-day self-center my-2 px-3 py-1 rounded-full text-[11.5px] font-semibold" data-testid="chat-day-heading">{dayHeading}</div>}
                  <div
                    className="swipe-reply-icon absolute inset-y-0 right-0 flex items-center pr-1 text-noob pointer-events-none"
                    style={{ opacity: 0 }}
                  >
                    <Reply className="w-4 h-4" />
                  </div>
                  <div
                    className="swipe-menu-icon absolute inset-y-0 left-0 flex items-center pl-1 text-noob pointer-events-none"
                    style={{ opacity: 0 }}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </div>
                  <div
                    className={`flex flex-col w-full select-none ${isMine ? 'items-end' : 'items-start'} ${activeChat?.isGroup && !isMine ? 'relative pl-9' : ''}`}
                    style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
                    onTouchStart={(e) => handleBubbleTouchStart(e, m.id, m)}
                    onTouchMove={(e) => handleBubbleTouchMove(e, m)}
                    onTouchEnd={(e) => handleBubbleTouchEnd(e, m)}
                    onContextMenu={(e) => handleBubbleContextMenu(e, m)}
                  >
                  {/* In group chats: the picture beside the last message of a block, the name above the first */}
                  {activeChat?.isGroup && !isMine && runLast && (
                    <img src={senderAvatar} alt="" className="msg-pic absolute left-0 bottom-0 w-7 h-7 rounded-full object-cover" referrerPolicy="no-referrer" data-testid="msg-run-pic" />
                  )}
                  {activeChat?.isGroup && !isMine && runFirst && (
                    <div className="msg-who flex items-center gap-1.5 mb-1 px-1 text-[11px] font-semibold">
                      <span>{senderName}</span>
                      {senderVerified && <VerifiedBadge size="xs" />}
                    </div>
                  )}

                  <div
                    className={
                      isSticker
                        ? 'max-w-[62%] relative'
                        : `msg-b2 max-w-[78%] px-3.5 py-2 text-[14px] leading-snug relative ${isMine ? 'is-mine' : 'is-theirs'} ${runFirst ? 'run-first' : ''} ${runLast ? 'run-last' : ''} ${
                            isMine
                              ? (isDefaultAccent(activeTheme) ? 'msg-bub-mine' : 'text-white')
                              : 'msg-bub-theirs'
                          }`
                    }
                    onClick={(e) => { if (!(e.target as HTMLElement).closest('button, a, input, textarea, audio, video')) setTimeShownId((v) => (v === m.id ? null : m.id)); }}
                    style={
                      !isSticker && isMine && !isDefaultAccent(activeTheme)
                        ? bubbleStyle(ownBubbleColor(activeTheme, ownOrder.get(m.id) ?? 0))
                        : undefined
                    }
                  >
                    {/* Quoted reply preview */}
                    {m.replyTo && (
                      <div className="mb-1.5 pl-2 border-l-2 border-noob/70 bg-black/30 rounded-md py-1 px-2">
                        <span className="text-[10px] font-bold text-noob block">
                          {m.replyTo.senderUsername ? `@${m.replyTo.senderUsername}` : 'Original message'}
                        </span>
                        <span className="text-[10px] text-zinc-400 truncate block">
                          {cardSummary(m.replyTo.textPreview) || 'Attachment'}
                        </span>
                      </div>
                    )}

                    {/* Shared Music track */}
                    {m.sharedTrack && (
                      <div className="mb-2 p-2 bg-black/60 rounded-xl flex items-center gap-2 border border-zinc-700">
                        <Music className="w-4 h-4 text-noob animate-pulse" />
                        <div className="truncate">
                          <span className="text-[11px] font-bold text-white block">
                            {m.sharedTrack.title}
                          </span>
                          <span className="text-[9px] text-zinc-400">{m.sharedTrack.artist}</span>
                        </div>
                      </div>
                    )}

                    {/* Game Invite Challenge Card */}
                    {m.gameInvite && (
                      <div className="mb-2 p-3 bg-gradient-to-r from-emerald-950/90 via-zinc-900 to-zinc-900 rounded-xl border border-noob/40 shadow-lg space-y-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-noob/20 border-noob/40 flex items-center justify-center text-noob">
                            <Gamepad2 className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-xs font-bold text-white block">
                              🎮 {m.gameInvite.gameTitle}
                            </span>
                            <span className="text-[10px] text-noob">
                              Challenged by @{m.gameInvite.fromUsername}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (onPlayGame && m.gameInvite) {
                              onPlayGame(
                                m.gameInvite.gameId,
                                m.gameInvite.fromUsername,
                                m.gameInvite.roomCode
                              );
                            }
                          }}
                          className="w-full py-1.5 bg-noob hover:bg-emerald-400 text-black font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-md shadow-noob/20 cursor-pointer"
                        >
                          <Gamepad2 className="w-3.5 h-3.5" /> Accept & Play Duel
                        </button>
                      </div>
                    )}

                    {/* Shared Profile Card */}
                    {m.sharedProfile && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!onNavigateToProfile || !m.sharedProfile) return;
                          const user = await fetchUserById(m.sharedProfile.userId);
                          if (user) onNavigateToProfile(user);
                        }}
                        className="mb-2 w-full p-2.5 bg-black/60 rounded-xl flex items-center gap-2.5 border border-zinc-700 hover:border-noob/50 transition-colors cursor-pointer text-left"
                      >
                        <img
                          src={m.sharedProfile.avatar || '/noob-logo-circle.png'}
                          alt={m.sharedProfile.username}
                          className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <span className="text-xs font-bold text-white truncate" translate="no">
                              {m.sharedProfile.displayName || m.sharedProfile.username}
                            </span>
                            {m.sharedProfile.isVerified && <VerifiedBadge size="xs" />}
                          </div>
                          <span className="text-[10px] text-zinc-400 truncate block" translate="no">@{m.sharedProfile.username}</span>
                        </div>
                        <UserCircle2 className="w-4 h-4 text-noob shrink-0" />
                      </button>
                    )}

                    {/* Shared Post / Reel Card */}
                    {m.sharedPost && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!m.sharedPost) return;
                          if (m.sharedPost.type === 'reel') onNavigateToReel?.(m.sharedPost.id);
                          else if (m.sharedPost.type === 'video') onNavigateToVideo?.(m.sharedPost.id);
                          else onNavigateToPost?.(m.sharedPost.id);
                        }}
                        className="mb-2 w-full p-2.5 bg-black/60 rounded-xl flex items-center gap-2.5 border border-zinc-700 hover:border-noob/50 transition-colors cursor-pointer text-left"
                      >
                        <div className="w-12 h-12 rounded-lg overflow-hidden bg-zinc-900 border border-zinc-700 shrink-0 flex items-center justify-center">
                          {m.sharedPost.thumbnailUrl ? (
                            <img
                              src={m.sharedPost.thumbnailUrl}
                              alt={m.sharedPost.type}
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          ) : m.sharedPost.type === 'reel' ? (
                            <Film className="w-5 h-5 text-zinc-500" />
                          ) : m.sharedPost.type === 'video' ? (
                            <Youtube className="w-5 h-5 text-zinc-500" />
                          ) : (
                            <Image className="w-5 h-5 text-zinc-500" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <span className="text-xs font-bold text-white truncate" translate="no">
                              @{m.sharedPost.authorUsername}
                            </span>
                            {m.sharedPost.authorIsVerified && <VerifiedBadge size="xs" />}
                          </div>
                          <span className="text-[10px] text-zinc-400 truncate block">
                            {m.sharedPost.type === 'reel' ? 'Reel' : m.sharedPost.type === 'video' ? 'Video' : 'Post'}
                            {m.sharedPost.caption ? ` · ${m.sharedPost.caption}` : ''}
                          </span>
                        </div>
                        {m.sharedPost.type === 'reel' ? (
                          <Film className="w-4 h-4 text-noob shrink-0" />
                        ) : m.sharedPost.type === 'video' ? (
                          <Youtube className="w-4 h-4 text-noob shrink-0" />
                        ) : (
                          <Image className="w-4 h-4 text-noob shrink-0" />
                        )}
                      </button>
                    )}

                    {/* Voice message: a real playable <audio> element, not just a label — this used to
                        show a hardcoded "Voice Recording (0:14)" badge and then fall through to the
                        <img> branch below (nothing actually sent 'audio' messages, so it never got
                        exercised until now). */}
                    {m.sealed && (
                      <SealedAttachment message={m} allowed={isMine || loadedMedia.has(m.id) || mediaMayLoad(cs['chat.autoLoad'])} onAsk={() => setLoadedMedia((prev) => new Set(prev).add(m.id))} />
                    )}

                    {m.mediaType === 'audio' && m.mediaUrl && (
                      <div className="mb-2 flex items-center gap-2 bg-black/40 border border-white/10 rounded-xl px-3 py-2 min-w-[180px]">
                        <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <ChatMedia src={m.mediaUrl} kind="audio" className="h-8 flex-1 min-w-0" style={{ maxWidth: 220 }} />
                        {m.audioDuration && <span className="text-[10px] text-zinc-400 shrink-0">{m.audioDuration}</span>}
                      </div>
                    )}

                    {/* Settings > Chats > Photos and videos: a received picture / video that is not loaded by itself waits for a tap (what you sent yourself always shows) */}
                    {m.mediaUrl && !m.sealed && !isSticker && m.mediaType !== 'audio' && !(isMine || loadedMedia.has(m.id) || mediaMayLoad(cs['chat.autoLoad'])) && (
                      <button
                        type="button"
                        data-testid="media-tap-to-load"
                        onClick={() => setLoadedMedia((prev) => new Set(prev).add(m.id))}
                        className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-4 py-5 text-xs font-semibold text-zinc-200 min-w-[200px] cursor-pointer hover:bg-black/60"
                      >
                        <span>{m.mediaType === 'video' ? '🎥' : '📷'}</span> Tap to load {m.mediaType === 'video' ? 'video' : 'photo'}
                      </button>
                    )}

                    {/* Media / GIF / Video Display (stickers render separately, chrome-free, below) */}
                    {m.mediaUrl && !m.sealed && !isSticker && m.mediaType !== 'audio' && (isMine || loadedMedia.has(m.id) || mediaMayLoad(cs['chat.autoLoad'])) && (
                      <div className="mb-2 rounded-xl overflow-hidden min-h-[100px] max-w-xs sm:max-w-sm bg-black/40 border border-white/10 shadow-md">
                        {m.mediaType === 'video' ? (
                          <ChatMedia src={m.mediaUrl} kind="video" className="w-full max-h-72 rounded-xl object-contain" />
                        ) : chatMediaKeyOf(m.mediaUrl) ? (
                          <ChatMedia src={m.mediaUrl} kind="image" alt="Attachment" className="w-full max-h-72 min-h-[100px] rounded-xl object-contain bg-black/30" />
                        ) : (
                          <img
                            src={m.mediaUrl}
                            alt="GIF / Attachment"
                            className="w-full max-h-72 min-h-[100px] rounded-xl object-contain bg-black/30"
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              const img = e.currentTarget;
                              if (!img.dataset.hasFailed) {
                                img.dataset.hasFailed = 'true';
                                img.src = 'https://i.giphy.com/media/BPJmthQ3YRwD6QqcVD/giphy.gif';
                              }
                            }}
                          />
                        )}
                      </div>
                    )}

                    {/* Message Body */}
                    {isEditingMessageId === m.id ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          className="w-full bg-black/60 text-xs text-white p-1.5 rounded-lg border border-zinc-600 outline-none"
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => setIsEditingMessageId(null)}
                            className="px-2 py-0.5 text-[10px] text-zinc-400 hover:text-white"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => handleSaveEdit(m.id)}
                            className="px-2 py-0.5 text-[10px] bg-noob text-black font-bold rounded"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : isSticker && m.mediaUrl ? (
                      <img
                        src={m.mediaUrl}
                        alt="Sticker"
                        className="w-36 h-36 object-contain"
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          const img = e.currentTarget;
                          if (!img.dataset.hasFailed) {
                            img.dataset.hasFailed = 'true';
                            img.src = 'https://i.giphy.com/media/BPJmthQ3YRwD6QqcVD/giphy.gif';
                          }
                        }}
                      />
                    ) : isSticker && m.text ? (
                      <p className="text-7xl leading-none">{m.text}</p>
                    ) : m.locked ? (
                      <div className="text-xs flex items-start gap-1.5 text-zinc-400">
                        <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="italic">
                            {m.locked === 'no-key'
                              ? 'This message is locked and can not be opened on this device.'
                              : m.locked === 'unverified-sender'
                                ? 'This message could not be checked, so it is not shown.'
                                : 'This message is damaged, so it is not shown.'}
                          </p>
                          {m.locked === 'no-key' && (
                            <button
                              type="button"
                              onClick={() => setShowEncryptionSettings(true)}
                              className="text-[10px] font-bold text-noob hover:underline cursor-pointer"
                            >
                              Restore my key backup to read older messages
                            </button>
                          )}
                        </div>
                      </div>
                    ) : parseCard(m.text) ? (
                      <CardBubble
                        card={parseCard(m.text)!}
                        answers={answers[m.id] || []}
                        me={currentUser}
                        people={activeChat?.participants || []}
                        canAnswer={!String(m.id).startsWith('temp_')}
                        onAnswer={(c) => { void answerCard(m.id, c); }}
                      />
                    ) : m.text ? (
                      <p translate="no" data-testid="msg-text" className={`leading-relaxed whitespace-pre-wrap break-words ${cs['chat.fontSize'] === 'small' ? 'text-[12px]' : cs['chat.fontSize'] === 'large' ? 'text-[17px]' : ''}`}>{renderMessageWithLinks(m.text, activeChat?.participants || [], onNavigateToProfile)}</p>
                    ) : !m.mediaUrl && !m.sealed && !m.sharedTrack && !m.gameInvite && !m.sharedProfile && !m.sharedPost ? (
                      <p className="italic text-zinc-400 text-xs flex items-center gap-1">
                        📷 <span>Shared Attachment</span>
                      </p>
                    ) : null}

                    {/* Translated text */}
                    {m.translatedText && (
                      <p translate="no" className="mt-1.5 pt-1.5 border-t border-zinc-700/60 text-[11px] text-cyan-300 italic">
                        🌐 {m.translatedText}
                      </p>
                    )}

                    {/* Time and ticks: only on the last message of a block (or an edited one) */}
                    {(timeShownId === m.id || m.isEdited) && (
                    <div className="msg-meta flex items-center justify-end gap-1.5 mt-0.5 text-[10px]">
                      <span>{fmtClock(m.createdAt)}</span>
                      {m.isEdited && <span className="italic">(edited)</span>}

                      {/* Double Check Tick Icons for Outgoing Messages */}
                      {isMine && (
                        <div className="flex items-center shrink-0 ml-0.5">
                          {/* two grey ticks once it is sent, two blue ones only once somebody has seen it (the same in the chat list and after coming back to the chat) */}
                          {m.status === 'read' ? (
                            <CheckCheck className="msg-tick-read w-3.5 h-3.5" title="Seen" />
                          ) : (
                            <CheckCheck className="w-3.5 h-3.5" title="Sent" />
                          )}
                        </div>
                      )}
                    </div>
                    )}
                  </div>
                  {isMine && !activeChat?.isGroup && m.status === 'read' && m.id === lastMineId && <span className="chat-seen" data-testid="chat-seen">Seen</span>}

                  {/* Reactions — tap one to add/switch/remove yours. Press-and-hold (or right-click)
                      the bubble itself for Reply/Edit/Delete/Translate and to add a new reaction;
                      that replaced a hover-only bar that a touchscreen could never reliably reach. */}
                  {!!m.reactions?.length && (
                    <div className={`flex flex-wrap gap-1 mt-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
                      {m.reactions.map((r) => (
                        <button
                          key={r.emoji}
                          type="button"
                          onClick={() => handleToggleReaction(m.id, r.emoji)}
                          className={`px-1.5 py-0.5 rounded-full text-[11px] flex items-center gap-1 border cursor-pointer transition-colors ${
                            r.users.includes(currentUser.id)
                              ? 'bg-noob/15 border-noob/40 text-noob'
                              : 'bg-zinc-800/80 border-zinc-700 text-zinc-300 hover:bg-zinc-700'
                          }`}
                          title={r.users.includes(currentUser.id) ? 'Tap to remove your reaction' : 'Tap to react'}
                        >
                          <span>{r.emoji}</span>
                          {r.count > 1 && <span className="text-[10px] font-bold">{r.count}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                  </div>
                </div>
              );
            })}

            {/* "X is typing…" — the bubble itself matches an ordinary
                incoming message's exact styling so it reads as a natural
                part of the conversation rather than a bolted-on system
                widget. Groups additionally stack the actual typers'
                avatars above it (mirroring the reference screenshot), since
                "someone is typing" is ambiguous the moment there's more
                than one other participant. */}
            {typingUsers.length > 0 && (
              <div className="flex flex-col items-start">
                {activeChat?.isGroup && (
                  <div className="flex items-center -space-x-1.5 mb-1 px-1">
                    {typingUsers.slice(0, 3).map((u) => (
                      <img
                        key={u.id}
                        src={u.avatar || '/noob-logo-circle.png'}
                        alt={u.username}
                        className="w-4 h-4 rounded-full object-cover border border-zinc-700 ring-1 ring-black"
                        referrerPolicy="no-referrer"
                      />
                    ))}
                  </div>
                )}
                <div className="max-w-[82%] px-3.5 py-3 rounded-2xl bg-zinc-900 border border-zinc-800">
                  <div className="flex items-center gap-1">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="w-2 h-2 rounded-full bg-zinc-300 animate-bounce"
                        style={{ animationDelay: `${i * 0.15}s` }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
            {/* "Jump to the newest message": only while scrolled up; counts messages that arrived meanwhile */}
            {showJumpDown && (
              <div className="sticky bottom-3 h-0 flex justify-end pointer-events-none">
                <button
                  type="button"
                  onClick={() => { stickToBottomRef.current = true; setNewBelowCount(0); setShowJumpDown(false); scrollMessagesToBottom(true); }}
                  aria-label={newBelowCount > 0 ? `${newBelowCount} new message${newBelowCount === 1 ? '' : 's'}, jump to the newest` : 'Jump to the newest message'}
                  className="pointer-events-auto -translate-y-full mb-1 flex items-center gap-1.5 px-3 py-2 rounded-full bg-zinc-900/95 border border-noob/40 text-noob text-xs font-bold shadow-lg shadow-black/40 cursor-pointer hover:bg-zinc-800"
                >
                  {newBelowCount > 0 ? `${newBelowCount} new message${newBelowCount === 1 ? '' : 's'}` : 'Latest'} <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Press-and-hold / right-click menu: quick reactions plus Reply/Translate/Edit/Delete.
              This is now the ONE reliable way to reach those actions on every device — a hover-only
              bar never worked on a touchscreen, which was the actual complaint. */}
          {activeMessageMenu && (
            <>
              <div className="fixed inset-0 z-[115]" onClick={() => setActiveMessageMenu(null)} onContextMenu={(e) => { e.preventDefault(); setActiveMessageMenu(null); }} />
              <div
                ref={(el) => {
                  if (!el || !activeMessageMenu) return;
                  // keep the whole menu on the screen: a message near the bottom or the side opens it upwards / inwards
                  const w = el.offsetWidth, h = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
                  el.style.left = `${Math.max(w / 2 + 8, Math.min(activeMessageMenu.x, vw - w / 2 - 8))}px`;
                  el.style.top = `${Math.max(8, Math.min(activeMessageMenu.y, vh - h - 12))}px`;
                }}
                className="fixed z-[116] -translate-x-1/2 bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl p-2 flex flex-col gap-1 min-w-[180px] max-h-[calc(100dvh-24px)] overflow-y-auto"
                style={{ left: activeMessageMenu.x, top: activeMessageMenu.y }}
              >
                <div className="flex items-center justify-between gap-1 px-1 pb-1.5 border-b border-zinc-800 mb-1">
                  {QUICK_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => handleToggleReaction(activeMessageMenu.message.id, emoji)}
                      className="text-lg hover:scale-125 transition-transform cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => { setReplyingToMessage(activeMessageMenu.message); setActiveMessageMenu(null); }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-zinc-800 text-xs font-bold text-white cursor-pointer text-left"
                >
                  <Reply className="w-3.5 h-3.5" /> Reply
                </button>
                {!!messageCopyText(activeMessageMenu.message) && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyText(messageCopyText(activeMessageMenu.message));
                      setActiveMessageMenu(null);
                      showNotice(ok ? 'Copied' : 'Could not copy');
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-zinc-800 text-xs font-bold text-white cursor-pointer text-left"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copy
                  </button>
                )}
                {!activeMessageMenu.message.locked && !parseCard(activeMessageMenu.message.text) && (
                  <button
                    type="button"
                    onClick={() => { handleTranslate(activeMessageMenu.message.id); setActiveMessageMenu(null); }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-zinc-800 text-xs font-bold text-white cursor-pointer text-left"
                  >
                    <Globe className="w-3.5 h-3.5" /> Translate
                  </button>
                )}
                {(activeMessageMenu.message.senderId === currentUser.id || activeMessageMenu.message.senderId === 'u_me') && !activeMessageMenu.message.locked && !parseCard(activeMessageMenu.message.text) && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingMessageId(activeMessageMenu.message.id);
                      setEditingText(activeMessageMenu.message.text);
                      setActiveMessageMenu(null);
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-zinc-800 text-xs font-bold text-white cursor-pointer text-left"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { handleDeleteForMe(activeMessageMenu.message.id); setActiveMessageMenu(null); }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-red-500/10 text-xs font-bold text-rose-300 cursor-pointer text-left"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete for me
                </button>
                {(activeMessageMenu.message.senderId === currentUser.id ||
                  activeMessageMenu.message.senderId === 'u_me' ||
                  can(currentUser, 'moderate_chats') ||
                  !!(activeChat?.isGroup && (activeChat.creatorId === currentUser.id || activeChat.adminIds?.includes(currentUser.id)))) && (
                  <button
                    type="button"
                    onClick={() => { handleDeleteMsg(activeMessageMenu.message.id); setActiveMessageMenu(null); }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-red-500/10 text-xs font-bold text-rose-400 cursor-pointer text-left"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete for everyone
                  </button>
                )}
              </div>
            </>
          )}

          {/* Bottom Message Input Bar */}
          <div className="chat-bar p-3 sm:p-4 bg-zinc-900/95 border-t border-zinc-800/90 shrink-0 relative">
            {sendError && !sendBlocked && (
              <div role="alert" className="flex items-center gap-2 mb-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span className="flex-1">{sendError}</span>
                <button type="button" onClick={() => setSendError('')} className="text-red-300/70 hover:text-red-200 cursor-pointer" aria-label="Dismiss">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {isUploadingAttachment && attachProgress && attachIsVideo && <UploadProgressPage progress={attachProgress} onCancel={() => attachAbortRef.current?.abort()} />}
            {isUploadingAttachment && attachProgress && !attachIsVideo && (
              <div data-testid="chat-upload-progress" className="mb-2 px-3 py-2 rounded-xl bg-zinc-800/80 border border-zinc-700/70 text-xs text-zinc-200">
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="flex-1 min-w-0">{describeProgress(attachProgress)}</span>
                  <button type="button" onClick={() => attachAbortRef.current?.abort()} className="text-zinc-400 hover:text-white underline cursor-pointer shrink-0">Cancel</button>
                </div>
                <div className="mt-1.5 h-1 rounded-full bg-zinc-700 overflow-hidden"><div className="h-full bg-noob transition-all duration-300" style={{ width: `${Math.round(attachProgress.fraction * 100)}%` }} /></div>
              </div>
            )}
            {sendBlocked ? (
              <div className="flex items-center justify-center gap-2 py-3 rounded-2xl bg-zinc-800/70 border border-zinc-700/70 text-xs sm:text-sm text-zinc-300 font-semibold">
                <Lock className="w-4 h-4 text-purple-400 shrink-0" />
                Only admins can send messages
              </div>
            ) : (
            <>
            {/* Replying-to preview, WhatsApp-style */}
            {replyingToMessage && (
              <div className="flex items-center gap-2 mb-2 pl-3 pr-2 py-1.5 rounded-xl bg-zinc-800/80 border-l-4 border-noob">
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-bold text-noob block">
                    Replying to {replyingToMessage.senderId === currentUser.id ? 'yourself' : `@${replyingToMessage.senderUsername || 'them'}`}
                  </span>
                  <span className="text-[11px] text-zinc-400 truncate block">
                    {cardSummary(replyingToMessage.text) || (replyingToMessage.mediaType === 'sticker' ? 'Sticker' : 'Attachment')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyingToMessage(null)}
                  className="p-1 rounded-full hover:bg-zinc-700 text-zinc-400 hover:text-white cursor-pointer shrink-0"
                  title="Cancel reply"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Emojis, GIFs & Stickers Picker Popover */}
            {showEmojiPicker && (
              <div
                ref={emojiPickerRef}
                className="absolute bottom-full left-4 mb-2 w-80 sm:w-96 bg-zinc-950 border border-zinc-700/90 rounded-3xl p-3.5 shadow-2xl z-40 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150"
              >
                {/* Tab selector */}
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2 mb-3">
                  <div className="flex items-center gap-1 bg-zinc-900/90 p-1 rounded-xl overflow-x-auto no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setActivePickerTab('emojis')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        activePickerTab === 'emojis'
                          ? 'bg-noob text-black shadow-sm'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Emojis 😊
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePickerTab('gifs')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        activePickerTab === 'gifs'
                          ? 'bg-noob text-black shadow-sm'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      GIFs 🎬
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePickerTab('stickers')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        activePickerTab === 'stickers'
                          ? 'bg-noob text-black shadow-sm'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Stickers 🎨
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePickerTab('premium')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                        activePickerTab === 'premium'
                          ? 'bg-noob text-black shadow-sm'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Premium 💎
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker(false)}
                    className="text-zinc-500 hover:text-white p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Tab content */}
                <div className="max-h-72 overflow-y-auto pr-1">
                  {activePickerTab === 'emojis' && <EmojiPanel onPick={handleSelectEmoji} />}

                  {activePickerTab === 'gifs' && <GifPanel curated={CURATED_GIFS} onPick={handleSendGif} />}

                  {activePickerTab === 'stickers' && (
                    <div className="space-y-3">
                      <input
                        ref={stickerFileInputRef}
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadSticker(file);
                          e.target.value = '';
                        }}
                      />

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                            My Stickers · Only you can see these
                          </span>
                          <button
                            type="button"
                            onClick={() => stickerFileInputRef.current?.click()}
                            disabled={isUploadingSticker}
                            className="flex items-center gap-1 text-[10px] font-bold text-noob hover:text-emerald-300 disabled:opacity-50 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> {isUploadingSticker ? 'Creating...' : 'Add Sticker'}
                          </button>
                        </div>

                        {stickerUploadError && (
                          <p className="text-[10px] text-rose-400 font-semibold mb-1.5">{stickerUploadError}</p>
                        )}

                        {myStickers.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => stickerFileInputRef.current?.click()}
                            className="w-full py-3 rounded-xl border border-dashed border-zinc-700 hover:border-noob/60 text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                          >
                            Turn any photo into a sticker, kept in your own private gallery
                          </button>
                        ) : (
                          <div className="grid grid-cols-4 gap-2">
                            {myStickers.map((stk) => (
                              <div
                                key={stk.id}
                                className="group relative rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800 hover:border-noob/50 transition-all"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSendCustomSticker(stk.url)}
                                  className="flex items-center justify-center w-full aspect-square p-1.5 cursor-pointer"
                                >
                                  <img
                                    src={stk.url}
                                    alt={stk.title}
                                    className="max-w-full max-h-full object-contain group-hover:scale-110 transition-transform"
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMyCustomSticker(stk.id)}
                                  title="Remove from my gallery"
                                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1.5">
                          Community Stickers
                        </span>
                        <div className="grid grid-cols-4 gap-2">
                          {CURATED_STICKERS.map((stk) => (
                            <button
                              key={stk.id}
                              type="button"
                              onClick={() => handleSendSticker(stk.emoji)}
                              className="flex flex-col items-center justify-center p-2 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-noob/50 transition-all cursor-pointer group"
                            >
                              <span className="text-3xl group-hover:scale-110 transition-transform">
                                {stk.emoji}
                              </span>
                              <span className="text-[9px] font-bold text-zinc-400 group-hover:text-white mt-1 text-center truncate max-w-full">
                                {stk.label}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <AnimatedStickerPanel onPick={handleSendGif} />
                    </div>
                  )}

                  {activePickerTab === 'premium' && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between px-0.5">
                        <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1">
                          <Sparkles className="w-3 h-3" /> Your balance
                        </span>
                        <span className="text-xs font-black text-white">
                          {(currentUser.noobPoints || 0).toLocaleString()} pts
                        </span>
                      </div>

                      {shopError && (
                        <p className="text-[10px] text-rose-400 font-semibold bg-rose-950/30 border border-rose-900/40 rounded-lg p-1.5">
                          {shopError}
                        </p>
                      )}

                      {['Reactions', 'GIF Packs', 'Legendary'].map((category) => (
                        <div key={category}>
                          <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1.5">
                            {category}
                          </span>
                          <div className="grid grid-cols-4 gap-2">
                            {shopCatalog
                              .filter((item) => item.category === category)
                              .map((item) => {
                                const owned = ownedItemIds.includes(item.id);
                                const isPurchasing = purchasingItemId === item.id;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => (owned ? handleSendShopItem(item) : handlePurchaseItem(item))}
                                    disabled={isPurchasing}
                                    className={`relative flex flex-col items-center justify-center p-2 rounded-2xl border transition-all cursor-pointer group disabled:opacity-50 ${
                                      owned
                                        ? 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 hover:border-noob/50'
                                        : 'bg-zinc-900/60 border-zinc-800/80 hover:border-amber-500/50'
                                    }`}
                                    title={owned ? `Send ${item.name}` : `Buy for ${item.price.toLocaleString()} pts`}
                                  >
                                    {item.assetUrl ? (
                                      <img
                                        src={item.assetUrl}
                                        alt={item.name}
                                        className={`w-9 h-9 object-contain rounded-lg transition-transform ${owned ? 'group-hover:scale-110' : 'opacity-50 grayscale'}`}
                                        loading="lazy"
                                      />
                                    ) : (
                                      <span className={`text-2xl transition-transform ${owned ? 'group-hover:scale-110' : 'opacity-50 grayscale'}`}>
                                        {item.content}
                                      </span>
                                    )}
                                    <span className="text-[8px] font-bold text-zinc-400 group-hover:text-white mt-1 text-center truncate max-w-full">
                                      {item.name}
                                    </span>
                                    {!owned && (
                                      <span className="text-[8px] font-black text-amber-400 mt-0.5">
                                        {isPurchasing ? '...' : `${item.price.toLocaleString()} pts`}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {isRecordingVoice ? (
              <div className="flex items-center gap-2 bg-black/80 border border-red-500/40 rounded-2xl px-3.5 py-2.5">
                <button
                  type="button"
                  onClick={() => stopRecordingVoice(false)}
                  className="p-1.5 rounded-full text-zinc-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  title="Cancel recording"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0" />
                <span className="flex-1 text-xs font-bold text-red-300">
                  Recording... {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={() => stopRecordingVoice(true)}
                  className="px-3.5 py-1.5 bg-noob hover:bg-emerald-400 text-black font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" /> Send
                </button>
              </div>
            ) : (
            <form onSubmit={handleSendMessage} className="flex items-end gap-1.5 relative" data-testid="chat-composer">
              {mention && (() => {
                const q = mention.q.toLowerCase();
                const list = (activeChat?.participants || [])
                  .filter((u) => u.id !== currentUser.id && !u.isAi && ((u.username || '').toLowerCase().includes(q) || (u.displayName || '').toLowerCase().includes(q)))
                  .slice(0, 40);
                if (!list.length) return null;
                return (
                  <div className="absolute left-0 right-0 bottom-full mb-2 max-h-64 overflow-y-auto rounded-2xl bg-[#101314] border border-white/10 shadow-2xl p-1 z-40" data-testid="mention-list" role="listbox" aria-label="Mention someone">
                    {list.map((u) => (
                      <button key={u.id} type="button" role="option" data-testid="mention-option" onMouseDown={(e) => e.preventDefault()} onClick={() => pickMention(u)}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left hover:bg-white/10 cursor-pointer">
                        <img src={u.avatar} alt="" className="w-9 h-9 rounded-full object-cover shrink-0" />
                        <span className="min-w-0">
                          <span className="block text-[14px] font-bold text-white truncate">{u.displayName || u.username}</span>
                          <span className="block text-[12px] text-zinc-400 truncate">@{u.username}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                );
              })()}
              <div className="cmp-pill flex-1 min-w-0 flex items-end gap-1 rounded-[24px] p-1">
                <button type="button" onClick={() => setShowCamera(true)} disabled={isUploadingAttachment} className="cmp-cam w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-60" title="Take a photo" aria-label="Camera" data-testid="composer-camera">
                  {isUploadingAttachment ? <RefreshCw className="w-[18px] h-[18px] animate-spin" /> : <Camera className="w-[19px] h-[19px]" />}
                </button>
                  <textarea
                    ref={composerInputRef}
                    rows={1}
                    placeholder="Message..."
                    aria-label="Message"
                    data-testid="chat-input"
                    value={inputText}
                    onChange={handleInputChange}
                    onKeyDown={(e) => {
                      // Enter sends (Shift+Enter = new line). On a phone the Enter key stays a new line; the Send button sends.
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) {
                        e.preventDefault();
                        if (inputText.trim()) e.currentTarget.form?.requestSubmit();
                      }
                    }}
                    onKeyUp={(e) => { if (e.key !== 'Enter') updateMention(e.currentTarget.value, e.currentTarget.selectionStart); }}
                    onClick={(e) => updateMention(e.currentTarget.value, e.currentTarget.selectionStart)}
                    className="chat-input-grow cmp-input flex-1 w-full min-w-0 bg-transparent text-[15px] focus:outline-none py-1.5 mb-[2px] resize-none leading-snug"
                    style={{ minHeight: 32, maxHeight: 140, overflowY: 'auto' }}
                  />
                {!inputText.trim() ? (
                  <>
                    <button type="button" onClick={startRecordingVoice} disabled={isUploadingAttachment} className="cmp-icon w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50" title="Record a voice message" aria-label="Voice message" data-testid="composer-mic">
                      <Mic className="w-[21px] h-[21px]" />
                    </button>
                    <button type="button" onClick={() => chatPhotoInputRef.current?.click()} disabled={isUploadingAttachment} className="cmp-icon w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50" title="Choose a picture" aria-label="Picture" data-testid="composer-gallery">
                      <Image className="w-[21px] h-[21px]" />
                    </button>
                    <button type="button" onClick={() => setShowAttachMenu((v) => !v)} disabled={isUploadingAttachment} className={`cmp-icon w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50 ${showAttachMenu ? 'is-open' : ''}`} title="More" aria-label="More: location, poll, event, GIF, stickers" aria-expanded={showAttachMenu} data-testid="composer-plus">
                      <Plus className="w-[22px] h-[22px] transition-transform" style={{ transform: showAttachMenu ? 'rotate(45deg)' : undefined }} />
                    </button>
                  </>
                ) : (
                  <button type="submit" className="cmp-send w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer" aria-label="Send" data-testid="composer-send">
                    <Send className="w-[17px] h-[17px]" />
                  </button>
                )}
              </div>
              {showAttachMenu && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowAttachMenu(false)} aria-hidden="true" data-noob-keep />
                  <div className="cmp-grid absolute bottom-full mb-2 left-0 right-0 sm:left-auto sm:w-[360px] z-40 rounded-[22px] p-4 grid grid-cols-4 gap-y-4 gap-x-1" data-testid="attach-grid">
                    <button type="button" data-testid="attach-photo" onClick={() => { setShowAttachMenu(false); chatPhotoInputRef.current?.click(); }} className="cmp-item flex flex-col items-center gap-1.5 cursor-pointer">
                      <span className="cmp-item-ring w-12 h-12 rounded-full flex items-center justify-center" style={{ color: '#3b82f6' }}><Image className="w-[22px] h-[22px]" /></span>
                      <span className="text-[11.5px] font-medium">Photos</span>
                    </button>
                    <button type="button" data-testid="attach-camera" onClick={() => { setShowAttachMenu(false); setShowCamera(true); }} className="cmp-item flex flex-col items-center gap-1.5 cursor-pointer">
                      <span className="cmp-item-ring w-12 h-12 rounded-full flex items-center justify-center" style={{ color: '#e5e7eb' }}><Camera className="w-[22px] h-[22px]" /></span>
                      <span className="text-[11.5px] font-medium">Camera</span>
                    </button>
                    <button type="button" data-testid="attach-video" onClick={() => { setShowAttachMenu(false); chatVideoInputRef.current?.click(); }} className="cmp-item flex flex-col items-center gap-1.5 cursor-pointer">
                      <span className="cmp-item-ring w-12 h-12 rounded-full flex items-center justify-center" style={{ color: '#a78bfa' }}><Film className="w-[22px] h-[22px]" /></span>
                      <span className="text-[11.5px] font-medium">Video</span>
                    </button>
                    <button type="button" data-testid="attach-location" onClick={() => { setShowAttachMenu(false); setCardSheet('loc'); }} className="cmp-item flex flex-col items-center gap-1.5 cursor-pointer">
                      <span className="cmp-item-ring w-12 h-12 rounded-full flex items-center justify-center" style={{ color: '#10b981' }}><LocationIcon className="w-[22px] h-[22px]" /></span>
                      <span className="text-[11.5px] font-medium">Location</span>
                    </button>
                    <button type="button" data-testid="attach-poll" onClick={() => { setShowAttachMenu(false); setCardSheet('poll'); }} className="cmp-item flex flex-col items-center gap-1.5 cursor-pointer">
                      <span className="cmp-item-ring w-12 h-12 rounded-full flex items-center justify-center" style={{ color: '#f59e0b' }}><PollIcon className="w-[22px] h-[22px]" /></span>
                      <span className="text-[11.5px] font-medium">Poll</span>
                    </button>
                    <button type="button" data-testid="attach-event" onClick={() => { setShowAttachMenu(false); setCardSheet('event'); }} className="cmp-item flex flex-col items-center gap-1.5 cursor-pointer">
                      <span className="cmp-item-ring w-12 h-12 rounded-full flex items-center justify-center" style={{ color: '#ef4444' }}><EventIcon className="w-[22px] h-[22px]" /></span>
                      <span className="text-[11.5px] font-medium">Event</span>
                    </button>
                    <button type="button" data-testid="attach-gif" onClick={() => { setShowAttachMenu(false); setActivePickerTab('gifs'); setShowEmojiPicker(true); }} className="cmp-item flex flex-col items-center gap-1.5 cursor-pointer">
                      <span className="cmp-item-ring w-12 h-12 rounded-full flex items-center justify-center" style={{ color: '#ec4899' }}><span className="text-[13px] font-black tracking-tight">GIF</span></span>
                      <span className="text-[11.5px] font-medium">GIF</span>
                    </button>
                    <button type="button" data-testid="attach-stickers" onClick={() => { setShowAttachMenu(false); setActivePickerTab('stickers'); setShowEmojiPicker(true); }} className="cmp-item flex flex-col items-center gap-1.5 cursor-pointer">
                      <span className="cmp-item-ring w-12 h-12 rounded-full flex items-center justify-center" style={{ color: '#22d3ee' }}><StickerIcon className="w-[22px] h-[22px]" /></span>
                      <span className="text-[11.5px] font-medium">Stickers</span>
                    </button>
                  </div>
                </>
              )}
              <input ref={chatPhotoInputRef} type="file" accept="image/*" onChange={(e) => handleAttachFile(e, 'image')} className="sr-only" />
              <input ref={chatVideoInputRef} type="file" accept="video/*" onChange={(e) => handleAttachFile(e, 'video')} className="sr-only" />
              {showCamera && <ChatCamera onClose={() => setShowCamera(false)} onSend={(file) => { setShowCamera(false); void attachFile(file, 'image'); }} />}
                {cardSheet === 'loc' && <LocationSheet onClose={() => setCardSheet(null)} onSend={(c) => { void sendCard(c); }} />}
                {cardSheet === 'poll' && <PollSheet onClose={() => setCardSheet(null)} onSend={(c) => { void sendCard(c); }} />}
                {cardSheet === 'event' && <EventSheet onClose={() => setCardSheet(null)} onSend={(c) => { void sendCard(c); }} />}
            </form>
            )}
            </>
            )}
          </div>
        </section>
      </div>

      {/* MODALS */}
      {showCallLogs && (
        <CallLogsPage
          currentUserId={currentUser.id}
          chats={Object.fromEntries(conversations.map((c) => {
            const partner = c.participants?.find((p) => p.id !== currentUser.id) || c.participants?.[0] || currentUser;
            return [c.id, { id: c.id, name: c.isGroup ? c.name || 'Group Chat' : c.customNickname || partner.displayName || partner.username, avatar: (c.isGroup ? c.avatar : partner.avatar) || '' }];
          }))}
          onClose={() => setShowCallLogs(false)}
          onOpenChat={(id) => { setShowCallLogs(false); setActiveChatId(id); setMobileView('chat'); }}
        />
      )}

      {showInstantCamera && (
        <InstantCamera
          currentUser={currentUser}
          onClose={() => setShowInstantCamera(false)}
          onSent={() => setInstantsRefreshKey((k) => k + 1)}
        />
      )}
      {instantViewerQueue && (
        <InstantViewer
          queue={instantViewerQueue}
          onDone={() => {
            setInstantViewerQueue(null);
            setInstantsRefreshKey((k) => k + 1);
          }}
        />
      )}
      {showInstantsArchive && (
        <InstantsArchive
          onClose={() => setShowInstantsArchive(false)}
          onOpenCloseFriends={() => setShowCloseFriendsPicker(true)}
        />
      )}
      {showCloseFriendsPicker && <CloseFriendsPicker onClose={() => setShowCloseFriendsPicker(false)} />}

      {/* 1. Create Group Chat Modal */}
      <CreateGroupModal
        isOpen={showCreateGroup}
        currentUser={currentUser}
        availableUsers={allUsers}
        onClose={() => setShowCreateGroup(false)}
        onGroupCreated={(newChat) => {
          setConversations([newChat, ...conversations]);
          setActiveChatId(newChat.id);
          setMobileView('chat');
        }}
      />

      {/* 2. Group Details & Admin Management Modal */}
      {activeChat && activeChat.isGroup && (
        <GroupDetailsModal
          isOpen={showGroupDetails}
          chat={activeChat}
          currentUser={currentUser}
          allUsers={allUsers}
          onClose={() => setShowGroupDetails(false)}
          onChatUpdated={(updatedChat) => {
            setConversations(
              conversations.map((c) => (c.id === updatedChat.id ? updatedChat : c))
            );
          }}
        />
      )}

      {showE2eePage && <EndToEndEncryption onClose={() => setShowE2eePage(false)} />}

      {/* Settings > Chats, opened from the gear at the top of the chat list: the same page as in "Settings and activity" */}
      {showChatSettings && (
        <div className="fixed inset-0 z-[70] bg-page overflow-y-auto overscroll-contain" data-testid="chat-settings-overlay">
          <React.Suspense fallback={null}>
            <ChatSettingsPage back={() => setShowChatSettings(false)} />
          </React.Suspense>
        </div>
      )}

      {/* End-to-end encryption: what this chat's lock means, and my keys & backup */}
      {showEncryption && (
        <ChatEncryptionModal
          info={chatCrypto}
          title={
            activeChat?.isGroup
              ? activeChat.name || 'Group Chat'
              : activeChat?.customNickname || activeChat?.participants.find((p) => p.id !== currentUser.id)?.displayName || 'Chat'
          }
          onClose={() => setShowEncryption(false)}
          onOpenSettings={() => setShowEncryptionSettings(true)}
          onAcknowledge={async () => {
            if (chatCrypto?.peer) await e2ee.acknowledge(chatCrypto.peer.userId, chatCrypto.peer.fingerprint);
            setEncryptionTick((t) => t + 1);
          }}
        />
      )}
      {showEncryptionSettings && (
        <EncryptionSettingsModal
          onClose={() => setShowEncryptionSettings(false)}
          onRestored={() => {
            setEncryptionTick((t) => t + 1);
            if (activeChatId) loadMessages(activeChatId);
            loadChats();
          }}
        />
      )}

      {/* Call — 1:1 or group */}
      {showCallModal && activeChat && !activeChat.isGlobalDefault && !activeChat.isAi && !activeChat.onlyAdminsCanSend && (
        <ChatCallModal
          chatId={activeChat.id}
          chatName={
            activeChat.isGroup
              ? activeChat.name || 'Group Chat'
              : activeChat.participants.find((p) => p.id !== currentUser.id)?.displayName ||
                activeChat.participants.find((p) => p.id !== currentUser.id)?.username ||
                'Chat'
          }
          currentUser={currentUser}
          isGroup={activeChat.isGroup}
          ringMembers={
            callIsOutgoing
              ? activeChat.participants
                  .filter((p) => p.id !== currentUser.id)
                  .map((p) => ({ id: p.id, username: p.username, displayName: p.displayName, avatar: p.avatar }))
              : undefined
          }
          onClose={() => {
            setShowCallModal(false);
            setCallIsOutgoing(false);
          }}
        />
      )}

      {/* 3. Chat colour page (full screen) */}
      {showSettingsModal && (
        <ChatThemeModal
          current={activeTheme}
          chatName={activeChat?.name || 'Chat'}
          onPick={handleUpdateTheme}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {/* 4. New message: a full-screen page (Instagram look) with the people you can message */}
      {showNewChatModal && (() => {
        const q = newChatSearch.trim().toLowerCase();
        const canList = allUsers.filter((u) => u.id !== currentUser.id).filter((u) => canStartChatWith(u));
        const people = canList.filter((u) => !q || u.username.toLowerCase().includes(q) || u.displayName?.toLowerCase().includes(q));
        const closeNew = () => { setShowNewChatModal(false); setNewChatSearch(''); };
        return (
          <div className="ncm-page" data-testid="new-chat-page" role="dialog" aria-label="New message">
            <header className="ncm-top">
              <button type="button" onClick={closeNew} className="ncm-icon" aria-label="Back"><ArrowLeft size={24} strokeWidth={2} /></button>
              <h3 className="ncm-title">New message</h3>
              <span />
            </header>
            <div className="ncm-search">
              <Search size={18} className="ncm-search-i" />
              <input
                type="text"
                placeholder="Search"
                aria-label="Search people by name or @username"
                value={newChatSearch}
                onChange={(e) => setNewChatSearch(e.target.value)}
                className="ncm-input"
                autoFocus
              />
              {newChatSearch && <button type="button" className="ncm-clear" onClick={() => setNewChatSearch('')} aria-label="Clear"><X size={14} strokeWidth={2.6} /></button>}
            </div>
            <p className="ncm-hint">You can message people who follow you or who you follow.</p>
            <div className="ncm-sec">{q ? 'Results' : 'Suggested'}</div>
            <div className="ncm-list">
              {people.map((u) => (
                <button
                  type="button"
                  key={u.id}
                  onClick={() => { handleStartChatWithUser(u); closeNew(); }}
                  className="ncm-row"
                  data-testid="new-chat-row"
                >
                  <span className="ncm-av">
                    <img src={u.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100'} alt={u.username} />
                  </span>
                  <span className="ncm-who">
                    <span className="ncm-name"><span className="block truncate">{u.displayName || u.username}</span>{u.isVerified && <VerifiedBadge size="xs" />}</span>
                    <span className="ncm-handle">@{u.username}</span>
                  </span>
                  <span className="ncm-chat">Chat</span>
                </button>
              ))}
              {canList.length === 0 && (
                <div className="ncm-empty">Follow someone (or get followed back) to start a direct chat with them.</div>
              )}
              {canList.length > 0 && people.length === 0 && <div className="ncm-empty">No one found for "{newChatSearch.trim()}".</div>}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
