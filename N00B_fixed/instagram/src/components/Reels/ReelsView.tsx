import { haptic } from '../../utils/haptics';
import { EmptyState } from '../Common/EmptyState';
import { createPortal } from 'react-dom';
import { RepostButton } from '../Common/RepostButton';
import { ReelFriendBubbles } from './ReelFriendBubbles';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { isIos, currentPushEnv } from '../../utils/pushSupport';
import { Camera as CameraIcon, Search as SearchIcon } from 'lucide-react';
import { linkify } from '../Common/Linkified';
import { EditCaptionSheet } from '../Common/EditCaptionSheet';
import { announceCaptionEdited, onCaptionEdited } from '../../utils/captionEvents';
import { useCommentsBox } from '../../utils/useVisualViewport';
import { useSheetDrag } from '../../utils/sheetDrag';
import { SheetGrip, CLOSE_X_CLASS } from '../Common/SheetGrip';
import { flushSync } from 'react-dom';
import { LoadingPage } from '../Common/LoadingPages';
import { orderUnseenFirst } from '../../utils/seenContent';
import { navKey } from '../../utils/keyboardNav';
import { can, isMainAdmin } from '../../adminAccess';
import { Heart, MessageCircle, Send, Bookmark, Music, ExternalLink, Sparkles, Globe, Check, Film, ArrowLeft, Trash2, Pencil, MoreVertical, Flag, Link2, Pin, MessageSquareOff, EyeOff, CornerDownRight, ChevronDown, ChevronUp, Volume2, VolumeX, Info, CircleCheck, CircleX } from 'lucide-react';
import { Reel, User } from '../../types';
import { openContentReport } from '../Common/ContentReportSheet';
import { OptionsSheet } from '../Common/OptionsSheet';
import { setInterest, notInterestedIds, saveReasons, hiddenAuthorIds, interested as isInterested, notInterested as isNotInterested } from '../../utils/feedInterest';
import { NotInterestedSheet } from '../Common/NotInterestedSheet';
const dropNotInterested = <T extends { id: string; userId?: string }>(list: T[]): T[] => { const no = notInterestedIds('reel'); const authors = hiddenAuthorIds(); return no.size || authors.size ? list.filter((r) => !no.has(r.id) && !(r.userId && authors.has(r.userId))) : list; };
import { ContentAiBadge } from '../Common/ContentAiBadge';
import { LikeReactionBurst } from '../Common/LikeReactionBurst';
import { reactionEmojiForCategory } from '../../utils/categoryReaction';
import { AvatarMedia } from '../Common/AvatarMedia';
import { LiveStreamBar } from '../LiveStream/LiveStreamBar';
import { CommentMediaComposer, CommentAttachmentPreview, CommentMediaView, type CommentAttachment } from '../Feed/CommentMediaComposer';
// Lazy-loaded: pulls in the Agora SDK, only needed once someone actually opens a live stream —
// shares the same chunk as App.tsx's own dynamic import() of this component.
const LiveStreamView = React.lazy(() => import('../LiveStream/LiveStreamView').then((m) => ({ default: m.LiveStreamView })));
import type { LiveStreamSummary } from '../../services/api';
import { likeCountHiddenFor, useSetting } from '../../services/settingsApi';
import { sendLike } from '../../utils/likeSync';
import {
  toggleLikeReel,
  toggleSaveReel,
  recordReelView,
  fetchReelCommentsPage,
  addReelComment,
  fetchReelLikers,
  fetchReelViewers,
  deleteReel,
  updateReelCaption,
  fetchUserById,
  toggleCommentsReel,
  toggleLikeCountReel
} from '../../services/api';
import { VerifiedBadge } from '../Common/VerifiedBadge';
import { LikesViewsSheet } from '../Common/LikesViewsSheet';
import { SharePostSheet } from '../Common/SharePostSheet';
import { safeExternalUrl } from '../../utils/safeUrl';
import { AdBanner } from '../Ads/AdBanner';
import { ReelsAdHost } from '../Ads/ReelsAdHost';
import { contentUrl } from '../../utils/routes';
import confetti from 'canvas-confetti';
import { useScreenshotAlert } from '../../utils/useScreenshotAlert';
import { getReelPlayer, releaseReelPlayer, getSoundPreference, setSoundPreference, playReel, unmuteInTap, onRealTap } from '../../utils/reelAudio';
import { getSongPlayer, loadSong, pauseSong, stopSong } from '../../utils/songSound';
import { usePinnedFeedItems, toggleFeedPin } from '../../services/pinnedFeed';
import { usePageHidden } from '../../utils/pageLayers';
import { useScreenAwake } from '../../utils/screenAwake';
import { prefetchReel, prefetchedReel, cancelReelPrefetch, markReelInUse, clearReelPrefetch } from '../../utils/reelPrefetch';
import { preloadStoryPictures } from '../../utils/preloadStoryMedia';
import './reels.css';

interface ToggleFollowResult {
  success: boolean;
  isFollowing: boolean;
  isFollowRequested?: boolean;
  followersCount: number;
  message?: string;
}

interface ReelsViewProps {
  reels: Reel[];
  currentUser: User;
  initialReelId?: string;
  onToggleFollowUser?: (userId: string) => Promise<ToggleFollowResult | void>;
  onGoBack?: () => void;
  onNavigateToProfile?: (user: User) => void;
  // "Use this sound": open the reel creator with this reel's song already chosen
  onUseSound?: (sound: { title: string; artist?: string; coverUrl?: string; audioUrl?: string; trackId?: string }) => void;
  // the camera at the top left (make a reel) and the magnifier at the top right (search)
  onCreateReel?: () => void;
  onOpenSearch?: () => void;
}

// Fisher-Yates shuffle — used to randomize reel order and to reshuffle
// into a fresh order once a full pass finishes, so playback never repeats
// the same sequence back-to-back.
function shuffleReels<T>(arr: T[]): T[] {
  const shuffled = [...arr];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export const ReelsView: React.FC<ReelsViewProps> = ({
  reels,
  currentUser,
  initialReelId,
  onToggleFollowUser,
  onGoBack,
  onNavigateToProfile,
  onUseSound,
  onCreateReel,
  onOpenSearch
}) => {
  const commentsDrag = useSheetDrag(() => setShowComments(false));   // drag the grey bar or the title down to close
  const hideOthersCounts = useSetting('likes.hideOthers');
  const [currentIndex, setCurrentIndex] = useState(0);
  // Sound: on unless the person switched it off. `soundBlocked` = the browser refused sound (no real tap yet), so the reel plays silently and
  // the sound is refused by the phone until the next real tap (see src/utils/reelAudio.ts for why).
  const [soundWanted, setSoundWanted] = useState(() => getSoundPreference());
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  // A profile opened over the reels (the author's name was tapped): the reel waits where it is, silent, and carries on when "Go to previous page" brings the reels back.
  const pageHidden = usePageHidden();
  const pageHiddenRef = useRef(pageHidden);
  pageHiddenRef.current = pageHidden;
  const playing = isPlaying && !pageHidden;
  useScreenAwake(!pageHidden);   // the screen must not dim and switch off while reels are being watched
  const [isVideoBuffering, setIsVideoBuffering] = useState(true);
  const [videoFailed, setVideoFailed] = useState(false);
  const [showHeartAnim, setShowHeartAnim] = useState(false);
  const [likeBurstKey, setLikeBurstKey] = useState(0);
  const [showComments, setShowComments] = useState(false);
  const [showReelOptionsMenu, setShowReelOptionsMenu] = useState(false);
  const [reelMenuView, setReelMenuView] = useState<'menu' | 'why'>('menu');
  const [askingReel, setAskingReel] = useState(false);   // "Not interested": asking why
  const [reelNote, setReelNote] = useState('');
  // The "Interested / Not interested" buttons are asked on only some reels (about one in four, always the same ones for the same reel), never on a reel that was already answered, and they go away
  // the moment the person answers (the thank-you message shows instead).
  const [answeredChips, setAnsweredChips] = useState<Set<string>>(() => new Set());
  const chipsWanted = (id: string): boolean => {
    if (answeredChips.has(id) || isInterested('reel', id) || isNotInterested('reel', id)) return false;
    let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    return h % 4 === 0;
  };
  const answerChips = (id: string) => setAnsweredChips((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  const [showLikesViewsSheet, setShowLikesViewsSheet] = useState(false);
  const [likesViewsInitialTab, setLikesViewsInitialTab] = useState<'likes' | 'views'>('likes');
  const [showShareSheet, setShowShareSheet] = useState(false);
  const [shareLinkCopied, setShareLinkCopied] = useState(false);
  const [aiVoiceTranslationActive, setAiVoiceTranslationActive] = useState(false);
  const [localReels, setLocalReels] = useState<Reel[]>(reels);
  // Google ads between reels (Android app only, components/Ads/ReelsAdHost.tsx): every sixth swipe an ad page can come up over the reels; it never changes the list of reels
  const [swipes, setSwipes] = useState(0);
  const [adOpen, setAdOpen] = useState(false);
  const [reelComments, setReelComments] = useState<any[]>([]);
  // "Load more": comments come 100 at a time (newest first)
  const [reelCommentsMore, setReelCommentsMore] = useState(false);
  const [loadingMoreReelComments, setLoadingMoreReelComments] = useState(false);
  const [reelCommentsMoreError, setReelCommentsMoreError] = useState('');
  const reelCommentsLoaded = useRef(0);
  const [isLoadingComments, setIsLoadingComments] = useState(false);
  const [reelCommentsError, setReelCommentsError] = useState(false);
  const [reelCommentsReload, setReelCommentsReload] = useState(0);   // bumped by "Try again"
  // the sheet rises from the bottom on every screen and is 30-50 % of the page tall, by the number of comments
  const commentsBox = useCommentsBox(isLoadingComments ? 3 : reelComments.filter((c) => !c.parentId).length, showComments);
  const [commentInput, setCommentInput] = useState('');
  const [isPostingComment, setIsPostingComment] = useState(false);
  // Replying to a comment (yours or anyone's) — always resolves to the top-level comment's id, even
  // replying to a reply, since threads are flattened one level deep (matches the backend).
  const [replyingToComment, setReplyingToComment] = useState<{ topLevelId: string; username: string } | null>(null);
  const [expandedReplyThreads, setExpandedReplyThreads] = useState<string[]>([]);
  const [commentError, setCommentError] = useState('');
  const [commentAttachment, setCommentAttachment] = useState<CommentAttachment | null>(null);
  const [liveOverlay, setLiveOverlay] = useState<{ stream: LiveStreamSummary } | null>(null);
  // What the touch / wheel / key handlers (put on the page once) need to see of the latest render.
  const live = useRef<{
    currentIndex: number;
    localReels: Reel[];
    anyModalOpen: boolean;
    handleTap: () => void;
    slideTo: (dir: 1 | -1) => void;
    snapBack: () => void;
  }>({ currentIndex: 0, localReels: [], anyModalOpen: false, handleTap: () => undefined, slideTo: () => undefined, snapBack: () => undefined });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoUrlRef = useRef('');   // the reel's normal address (the fallback when its in-memory copy cannot be played)
  const playerRef = useRef<HTMLDivElement>(null);
  // Tapping a creator's name/avatar needs their full profile, which the reel itself only carries a
  // denormalized sliver of (username, avatar) — fetching it only ON tap means a real network wait
  // before the profile even starts to open. Instead, the creator of the reel someone is CURRENTLY
  // watching (and the very next one, so a fast swiper is covered too) is looked up quietly in the
  // background the moment it's shown; by the time anyone actually taps, it's usually already in hand.
  const profileCacheRef = useRef<Map<string, User>>(new Map());

  // The page starts over only when the SET of reels changes (never because a like changed one of them)
  const reelsKey = reels.map((r) => r.id).join('|');
  useEffect(() => {
    if (initialReelId) {
      // Deep-linked reel (e.g. opened from a share or profile grid) plays
      // first, with the rest of the feed shuffled behind it.
      const target = reels.find((r) => r.id === initialReelId);
      const rest = reels.filter((r) => r.id !== initialReelId);
      setLocalReels(dropNotInterested(target ? [target, ...orderUnseenFirst(rest, currentUser.id, 'reels')] : orderUnseenFirst(reels, currentUser.id, 'reels')));
    } else {
      // Reels this person hasn't watched yet come first (newest first), the rest shuffled behind them.
      setLocalReels(dropNotInterested(orderUnseenFirst(reels, currentUser.id, 'reels')));
    }
    setCurrentIndex(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reelsKey, initialReelId]);
  // A like (or a count) that changed in the app's list is copied into the reels on this page IN PLACE: the order and the reel being watched never change because of it.
  useEffect(() => {
    const fresh = new Map<string, Reel>(reels.map((r): [string, Reel] => [r.id, r]));
    setLocalReels((prev) => {
      let changed = false;
      const next = prev.map((r) => {
        const f = fresh.get(r.id);
        if (f && (f.isLiked !== r.isLiked || f.likesCount !== r.likesCount)) { changed = true; return { ...r, isLiked: f.isLiked, likesCount: f.likesCount }; }
        return r;
      });
      return changed ? next : prev;
    });
  }, [reels]);

  const currentReel = localReels[currentIndex] || localReels[0];
  const nextReel = localReels[currentIndex + 1];
  // The NEXT reel is only downloaded ahead of time once the person has stayed on this one for a moment, and only on a fast connection
  // that is not set to save data. Skimming past reels used to download every one of them in full (the biggest source of wasted data).
  const [nextWarm, setNextWarm] = useState(false);
  useEffect(() => {
    setNextWarm(false);
    const t = setTimeout(() => setNextWarm(true), 1200);
    return () => clearTimeout(t);
  }, [currentReel?.id]);
  const connection = (typeof navigator !== 'undefined' ? (navigator as any).connection : undefined) as { saveData?: boolean; effectiveType?: string } | undefined;
  const fastConnection = !connection || (!connection.saveData && (!connection.effectiveType || connection.effectiveType === '4g'));
  const connectionOk = !connection || (!connection.saveData && connection.effectiveType !== '2g' && connection.effectiveType !== 'slow-2g');
  // whether the reel being watched has been downloaded in full (set from the video's own events)
  const [currentLoaded, setCurrentLoaded] = useState(false);
  const currentLoadedRef = useRef(false);
  // The next reel's video is fetched whole, in the background, and played from memory when it is reached (see src/utils/reelPrefetch.ts) — a hidden
  // <video preload> did nothing on an iPhone, so every swipe there started a cold download. The pictures of the next few reels (what is seen while a
  // finger drags) are fetched at once, they are small.
  useEffect(() => {
    if (!nextWarm || !connectionOk || !nextReel?.videoUrl) return;
    if (!fastConnection && !currentLoaded) return;   // on a slower connection the reel being watched gets the line first
    prefetchReel(nextReel.videoUrl);
  }, [nextWarm, connectionOk, fastConnection, currentLoaded, nextReel?.videoUrl]);
  useEffect(() => {
    preloadStoryPictures([1, 2, 3].map((n) => localReels[currentIndex + n]?.thumbnailUrl).concat(localReels[currentIndex - 1]?.thumbnailUrl));
  }, [currentIndex, localReels]);
  const isFollowingCreator = !!currentReel && !!currentUser.followingIds?.includes(currentReel.userId);
  const isReelOwner = !!currentReel && currentReel.userId === currentUser.id;
  useScreenshotAlert('reel', currentReel?.id, !!currentReel && !isReelOwner);
  // may remove other people's content: the main admin, or an admin who was given the "moderate content" permission
  const isMasterAdmin = can(currentUser, 'moderate_content');
  const pinnedItems = usePinnedFeedItems();

  useEffect(() => {
    for (const r of [currentReel, nextReel]) {
      if (!r || profileCacheRef.current.has(r.userId)) continue;
      fetchUserById(r.userId)
        .then((user) => {
          if (user) profileCacheRef.current.set(r.userId, user);
        })
        .catch(() => undefined);
    }
  }, [currentReel, nextReel]);

  // A watch is told to the server once per reel per time the page is open (the server counts one view per person however often they watch; this just saves the repeats).
  const viewedReelsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (currentReel && !viewedReelsRef.current.has(currentReel.id)) {
      viewedReelsRef.current.add(currentReel.id);
      recordReelView(currentReel.id).catch(console.error);
    }
    // Always start a freshly-shown reel playing, matching TikTok/Reels-style
    // auto-advance — otherwise a reel paused via tap would carry that paused
    // state into the next one, which reads as "the next reel is stuck."
    setIsPlaying(true);
    // A brand new <video> element mounts for each reel (key={currentReel.id}),
    // so its buffering state must reset too — otherwise a spinner from the
    // previous reel could stay hidden/shown incorrectly for this one.
    setIsVideoBuffering(true);
    setVideoFailed(false);
    setShowReelOptionsMenu(false);
  }, [currentIndex, currentReel]);

  // A broken video (the file itself is missing/corrupt, not just slow) moves on by itself after a moment — long enough to actually
  // read the message, short enough that one bad upload doesn't strand anyone on it.
  useEffect(() => {
    if (!videoFailed) return;
    const t = setTimeout(() => live.current.slideTo(1), 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoFailed]);

  // Every reel plays through ONE video element that lives for the whole session (see src/utils/reelAudio.ts): the phone gives the permission to
  // make sound to that element, so once it has it, every reel can have sound without asking again.
  const playerHostRef = useRef<HTMLDivElement>(null);
  const [coverFit, setCoverFit] = useState(true);   // the video's shape fits the page: it fills it edge to edge; otherwise the whole picture is shown
  const hasReels = !!currentReel;
  const soundBlockedRef = useRef(false);
  const soundWantedRef = useRef(soundWanted);
  soundWantedRef.current = soundWanted;
  const tapUnmutedAtRef = useRef(0);
  // The song attached to this reel (a NOOB Songs pick or a recording) is its sound: the picture plays silently and the song plays in its place, from the
  // start, starting over each time the video loops (see src/utils/songSound.ts). A reel with no song just plays its own sound.
  const songUrl = currentReel?.audioTrack?.audioUrl || '';
  const songUrlRef = useRef('');
  songUrlRef.current = songUrl;
  const setBlocked = (blocked: boolean) => {
    soundBlockedRef.current = blocked;
    setSoundBlocked(blocked);
  };

  // put the shared element on the page, and listen to it
  useEffect(() => {
    const host = playerHostRef.current;
    if (!host) return;
    const video = getReelPlayer();
    host.appendChild(video);
    videoRef.current = video;
    const onWaiting = () => setIsVideoBuffering(true);
    const onReady = () => setIsVideoBuffering(false);
    const onError = (e: Event) => {
      // A missing/corrupt file on our end, not a slow network — the buffering spinner would otherwise spin forever on a
      // frozen black frame, which reads as "the app is broken" rather than "this one video can't be played."
      if (!video.getAttribute('src')) return; // the element was just emptied between two reels
      if ((video.getAttribute('src') || '').startsWith('blob:') && videoUrlRef.current) {
        // the copy kept in memory could not be played: play the reel from its normal address instead
        video.src = videoUrlRef.current;
        void video.play().catch(() => undefined);
        return;
      }
      console.warn('Video failed to load source:', e);
      setIsVideoBuffering(false);
      setVideoFailed(true);
    };
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onReady);
    video.addEventListener('canplay', onReady);
    video.addEventListener('error', onError);
    const checkLoaded = () => {
      if (currentLoadedRef.current || !(video.duration > 0) || !video.buffered.length) return;
      if (video.buffered.end(video.buffered.length - 1) >= video.duration - 0.3) {
        currentLoadedRef.current = true;
        setCurrentLoaded(true);
      }
    };
    video.addEventListener('progress', checkLoaded);
    video.addEventListener('canplaythrough', checkLoaded);
    video.addEventListener('loadeddata', checkLoaded);
    let lastTime = 0;
    const onTime = () => {
      const t = video.currentTime;
      if (progressRef.current && video.duration > 0) progressRef.current.style.width = `${Math.min(100, (t / video.duration) * 100)}%`;
      if (timeRef.current && video.duration > 0) timeRef.current.textContent = `${fmtTime(t)} / ${fmtTime(video.duration)}`;
      if (songUrlRef.current && t + 0.4 < lastTime) loadSong(songUrlRef.current, true);   // the video started over: so does its song
      lastTime = t;
    };
    video.addEventListener('timeupdate', onTime);
    // every upright or square video fills the whole page, from the top of the screen to the bottom bar (the sides or the top are trimmed a little when its shape differs); only a wide (landscape) video is shown whole in the middle
    const fit = () => {
      const h = playerHostRef.current;
      if (!h || !(video.videoWidth > 0) || !(video.videoHeight > 0) || !(h.clientHeight > 0)) return;
      const near = video.videoWidth / video.videoHeight < 1.1;
      video.style.objectFit = near ? 'cover' : 'contain';
      video.style.objectPosition = 'center';
      setCoverFit(near);
    };
    video.addEventListener('loadedmetadata', fit);
    video.addEventListener('resize', fit);
    window.addEventListener('resize', fit);
    fit();
    return () => {
      video.removeEventListener('loadedmetadata', fit);
      video.removeEventListener('resize', fit);
      window.removeEventListener('resize', fit);
      video.removeEventListener('timeupdate', onTime);
      stopSong();
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('error', onError);
      video.removeEventListener('progress', checkLoaded);
      video.removeEventListener('canplaythrough', checkLoaded);
      video.removeEventListener('loadeddata', checkLoaded);
      videoRef.current = null;
      releaseReelPlayer();
      clearReelPrefetch();
    };
  }, [hasReels]);

  // a new reel: load it into the element
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !currentReel) return;
    currentLoadedRef.current = false;
    setCurrentLoaded(false);
    const bar = progressRef.current;
    if (bar) {
      bar.style.transition = 'none';
      bar.style.width = '0%';
      void bar.offsetWidth;
      bar.style.transition = '';
    }
    video.removeAttribute('src');
    video.load();
    if (currentReel.thumbnailUrl) video.poster = currentReel.thumbnailUrl;
    else video.removeAttribute('poster');
    // already fetched ahead of time: played from memory, so it starts at once; otherwise streamed (and a fetch of it still running is stopped, it would only compete)
    cancelReelPrefetch(currentReel.videoUrl);
    markReelInUse(currentReel.videoUrl);
    videoUrlRef.current = currentReel.videoUrl;
    video.src = prefetchedReel(currentReel.videoUrl) || currentReel.videoUrl;
  }, [currentReel?.id]);

  // play / pause: always asks for sound first, and plays silently when the browser refuses (so a reel never sits on a frozen frame)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const withSong = !!songUrl;
    if (!playing) {
      video.pause();
      if (withSong) pauseSong();
      return;
    }
    let live = true;
    const startVideoSound = () =>
      playReel(video, soundWantedRef.current).then((result) => {
        if (!live) return;
        if (result === 'sound') setBlocked(false);
        else if (result === 'silent' && soundWantedRef.current) setBlocked(true);
      });
    if (withSong) {
      // the picture plays silently; the song is the sound (or asks for a tap, like a video does)
      const song = loadSong(songUrl);
      void playReel(video, false);
      playReel(song, soundWantedRef.current).then((result) => {
        if (!live) return;
        if (result === 'sound') setBlocked(false);
        else if (result === 'silent' && soundWantedRef.current) setBlocked(true);
        else if (result === 'failed') {
          stopSong();   // the song file cannot be played: fall back to the video's own sound
          void startVideoSound();
        }
      });
    } else {
      stopSong();
      void startVideoSound();
    }
    return () => {
      live = false;
    };
  }, [playing, currentReel?.id]);

  // While sound is refused, the next REAL tap (touchend / click / key, not touchstart or pointerdown) switches it on, right inside that tap.
  useEffect(
    () =>
      onRealTap(() => {
        const target = songUrlRef.current ? getSongPlayer() : videoRef.current;
        if (!target || !soundBlockedRef.current || !soundWantedRef.current || pageHiddenRef.current) return;   // not while a profile is open over the reels
        tapUnmutedAtRef.current = Date.now();
        unmuteInTap(target).then((on) => {
          if (on) setBlocked(false);
        });
      }),
    []
  );

  const toggleSound = () => {
    if (soundWantedRef.current && Date.now() - tapUnmutedAtRef.current < 700) return; // this very tap already switched the sound on
    const video = videoRef.current;
    const next = !soundWanted;
    setSoundWanted(next);
    soundWantedRef.current = next;
    setSoundPreference(next);
    if (!video) return;
    const target = songUrlRef.current ? getSongPlayer() : video;   // a reel with a song: the song is what the speaker button controls
    if (!next) {
      target.muted = true;
      setBlocked(false);
      return;
    }
    unmuteInTap(target).then((on) => setBlocked(!on));
  };

  // Load real comments for the currently-open reel instead of showing
  // static placeholder text.
  useEffect(() => {
    if (!showComments || !currentReel) return;
    let cancelled = false;
    setIsLoadingComments(true);
    setReelCommentsError(false);
    reelCommentsLoaded.current = 0;
    setReelCommentsMore(false);
    setReelCommentsMoreError('');
    fetchReelCommentsPage(currentReel.id, 0)
      .then((page) => {
        if (cancelled) return;
        if (page.failed) { setReelCommentsError(true); setReelComments([]); return; }   // say so: never "no comments yet" for a list that did not arrive
        reelCommentsLoaded.current = page.topCount ?? page.comments.length;
        setReelCommentsMore(page.hasMore);
        setReelComments(page.comments);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingComments(false);
      });
    return () => {
      cancelled = true;
    };
    // the reel's id, not the reel object: the object is renewed whenever a like count changes, which used to reload (and blank) the list again and again
  }, [showComments, currentReel?.id, reelCommentsReload]);

  const loadMoreReelComments = async () => {
    if (!currentReel || loadingMoreReelComments) return;
    const reelId = currentReel.id;
    setLoadingMoreReelComments(true);
    setReelCommentsMoreError('');
    const page = await fetchReelCommentsPage(reelId, reelCommentsLoaded.current);
    if (page.failed) setReelCommentsMoreError('Could not load more comments. Tap to try again.');
    else {
      reelCommentsLoaded.current += page.topCount ?? page.comments.length;
      setReelCommentsMore(page.hasMore);
      // a comment can move between pages while people write: never show one twice
      setReelComments((prev) => { const have = new Set(prev.map((c) => c.id)); return [...prev, ...page.comments.filter((c) => !have.has(c.id))]; });
    }
    setLoadingMoreReelComments(false);
  };

  const handleToggleLike = () => {
    if (!currentReel) return;
    const before = currentReel;
    const want = !before.isLiked;
    if (want) { setLikeBurstKey((k) => k + 1); haptic('tap'); }
    const show = (isLiked: boolean, likesCount: number) =>
      setLocalReels((prev) => prev.map((r) => (r.id === before.id ? { ...r, isLiked, likesCount } : r)));
    show(want, Math.max(0, before.likesCount + (want ? 1 : -1)));
    sendLike(`reel:${before.id}`, want, () => toggleLikeReel(before.id), (r) => show(r.isLiked, r.likesCount), () => show(before.isLiked, before.likesCount));
  };

  const goToProfile = async (userId: string) => {
    if (!onNavigateToProfile) return;
    const cached = profileCacheRef.current.get(userId);
    if (cached) {
      onNavigateToProfile(cached);
      return;
    }
    const user = await fetchUserById(userId);
    if (user) onNavigateToProfile(user);
  };

  const handleDoubleTap = () => {
    if (!currentReel.isLiked) {
      handleToggleLike();
    }
    setShowHeartAnim(true);
    confetti({ particleCount: 30, spread: 60, origin: { y: 0.6 } });
    setTimeout(() => setShowHeartAnim(false), 800);
  };

  // One tap pauses/plays; a second tap arriving quickly upgrades it to a like instead (Instagram/TikTok style) — never both. The first
  // tap's pause is deliberately held back for this short window so a real double-tap never also flashes a pause icon on its way to liking.
  const lastTapAtRef = useRef(0);
  const pendingTapRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const DOUBLE_TAP_MS = 280;
  const handleTap = () => {
    const now = Date.now();
    if (now - tapUnmutedAtRef.current < 700) return; // this tap only switched the sound on
    if (pendingTapRef.current && now - lastTapAtRef.current < DOUBLE_TAP_MS) {
      clearTimeout(pendingTapRef.current);
      pendingTapRef.current = null;
      lastTapAtRef.current = 0;
      handleDoubleTap();
      return;
    }
    lastTapAtRef.current = now;
    pendingTapRef.current = setTimeout(() => {
      pendingTapRef.current = null;
      setIsPlaying((p) => !p);
    }, DOUBLE_TAP_MS);
  };

  const handleToggleSave = async () => {
    if (!currentReel) return;
    try {
      const res = await toggleSaveReel(currentReel.id);
      setLocalReels(
        localReels.map((r) =>
          r.id === currentReel.id ? { ...r, isSaved: res.isSaved, savesCount: res.savesCount } : r
        )
      );
    } catch (err) {
      console.error(err);
    }
  };

  const copyReelLink = async () => {
    if (!currentReel) return;
    const shareUrl = contentUrl('reel', currentReel.id);
    try {
      if (!navigator.clipboard || !window.isSecureContext) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(textarea);
    }
    setShareLinkCopied(true);
    setTimeout(() => setShareLinkCopied(false), 2000);
  };

  // People whose follow request is waiting (a private account): the Follow button says "Requested" for them. It says so at once on the tap
  // (a public account turns into "Following" at once instead, from the app's own list), and the server's answer sets it right.
  const [requestedIds, setRequestedIds] = useState<Set<string>>(new Set());
  const setRequested = (id: string, on: boolean) => setRequestedIds((prev) => {
    if (prev.has(id) === on) return prev;
    const next = new Set(prev);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  const handleToggleFollowCreator = async () => {
    if (!currentReel || !onToggleFollowUser) return;
    const id = currentReel.userId;
    const wasRequested = requestedIds.has(id);
    if (!isFollowingCreator) setRequested(id, !wasRequested);
    try {
      const res = await onToggleFollowUser(id);
      if (res) setRequested(id, !!res.isFollowRequested && !res.isFollowing);
      else setRequested(id, wasRequested);
    } catch (err) {
      console.error(err);
      setRequested(id, wasRequested);
    }
  };

  // Drag the line under the reel to move the video: let go where you want to watch from, or skip a part (and go back to it). The video rests while the
  // finger is down, and carries on from there when it lifts. Works with a finger, a mouse and a pen (pointer events; the bar says touch-action: none).
  const [seekTime, setSeekTime] = useState<number | null>(null);
  const seekWasPlayingRef = useRef(false);
  const seekingRef = useRef(false);   // a finger / mouse is down on the bar (a ref, so the very first move is not missed while the screen catches up)
  const fmtTime = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
  const seekTo = (clientX: number, bar: HTMLElement) => {
    const video = videoRef.current;
    if (!video || !(video.duration > 0)) return;
    const r = bar.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width)));
    video.currentTime = ratio * video.duration;
    if (progressRef.current) {
      progressRef.current.style.transition = 'none';
      progressRef.current.style.width = `${ratio * 100}%`;
    }
    setSeekTime(ratio * video.duration);
  };
  const beginSeek = (e: React.PointerEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!video || !(video.duration > 0)) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    seekWasPlayingRef.current = !video.paused;
    seekingRef.current = true;
    video.pause();
    seekTo(e.clientX, e.currentTarget);
  };
  const moveSeek = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!seekingRef.current) return;
    seekTo(e.clientX, e.currentTarget);
  };
  const endSeek = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!seekingRef.current) return;
    seekingRef.current = false;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const video = videoRef.current;
    if (progressRef.current) progressRef.current.style.transition = '';
    setSeekTime(null);
    if (video && seekWasPlayingRef.current) void video.play().catch(() => undefined);
  };

  const handlePostComment = async () => {
    if (!currentReel || (!commentInput.trim() && !commentAttachment) || isPostingComment) return;
    setCommentError('');
    try {
      setIsPostingComment(true);
      const media = commentAttachment
        ? { url: commentAttachment.objectKey || commentAttachment.url, type: commentAttachment.type, duration: commentAttachment.duration }
        : undefined;
      const comment = await addReelComment(currentReel.id, commentInput.trim(), replyingToComment?.topLevelId, media);
      if (!comment) throw new Error('Could not post the comment.');
      setReelComments((prev) => [comment, ...prev]);
      setLocalReels(
        localReels.map((r) =>
          r.id === currentReel.id ? { ...r, commentsCount: (r.commentsCount || 0) + 1 } : r
        )
      );
      setCommentInput('');
      setCommentAttachment(null);
      if (replyingToComment) {
        setExpandedReplyThreads((prev) => (prev.includes(replyingToComment.topLevelId) ? prev : [...prev, replyingToComment.topLevelId]));
      }
      setReplyingToComment(null);
    } catch (err) {
      console.error(err);
      setCommentError(err instanceof Error ? err.message : 'Could not post the comment. Please try again.');
    } finally {
      setIsPostingComment(false);
    }
  };

  const handleToggleReelComments = async () => {
    if (!currentReel) return;
    try {
      const res = await toggleCommentsReel(currentReel.id);
      if ('isCommentsDisabled' in res) {
        setLocalReels((prev) => prev.map((r) => (r.id === currentReel.id ? { ...r, isCommentsDisabled: res.isCommentsDisabled } : r)));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleReelLikeCount = async () => {
    if (!currentReel) return;
    try {
      const res = await toggleLikeCountReel(currentReel.id);
      if ('isLikeCountHidden' in res) {
        setLocalReels((prev) => prev.map((r) => (r.id === currentReel.id ? { ...r, isLikeCountHidden: res.isLikeCountHidden } : r)));
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Owner: "Edit caption". The reel in the list changes at once; other lists hear about it through captionEvents.
  const [showEditReelCaption, setShowEditReelCaption] = useState(false);
  useEffect(() => onCaptionEdited((d) => {
    if (d.kind !== 'reel') return;
    setLocalReels((prev) => prev.map((r) => (r.id === d.id ? { ...r, caption: d.caption, hashtags: d.hashtags } : r)));
  }), []);

  const handleDeleteReel = async () => {
    if (!currentReel) return;
    if (!window.confirm('Delete this reel? It will be removed for good and cannot be brought back.')) return;
    const deletedId = currentReel.id;
    try {
      const success = await deleteReel(deletedId);
      if (!success) return;
      setLocalReels((prev) => prev.filter((r) => r.id !== deletedId));
      // Deleting shifts every later reel down one slot, so clamp the index
      // rather than leaving it pointing past the new (shorter) array end.
      setCurrentIndex((prev) => Math.min(prev, Math.max(0, localReels.length - 2)));
    } catch (err) {
      console.error('Failed to delete reel:', err);
    }
  };

  // Swipe (touch) / scroll (wheel) / arrow-key navigation between reels.
  //
  // The reels move WITH the finger (like a normal scrolling list): while it drags, the reel before and the reel after are already there, so the next one slides
  // up under the finger and its top is seen before it is chosen. Letting go far enough (or with a flick) finishes the slide to that reel; letting go early
  // slides back. The track below holds the reel before / this reel / the reel after, one screen apart, and is moved by hand (not through React) while dragging.
  const SLIDE_MS = 260;
  const SLOT_GAP = 4;   // the reels before / after wait a hair further away, so not even a sliver of them shows at rest
  const pagerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const timeRef = useRef<HTMLSpanElement | null>(null);
  const onIos = useMemo(() => isIos(currentPushEnv()), []);   // iPhone: the strips behind the clock and the home bar are a little blurred; Android: not
  const animatingRef = useRef(false);
  const wheelLockRef = useRef(0);
  const anyModalOpen = showComments || showReelOptionsMenu || showLikesViewsSheet || adOpen;

  const snapBack = () => {
    const track = trackRef.current;
    if (!track) return;
    track.style.transition = 'transform 220ms cubic-bezier(0.22, 0.8, 0.22, 1)';
    track.style.transform = 'translate3d(0, 0, 0)';
  };

  const slideTo = (dir: 1 | -1) => {
    const track = trackRef.current;
    const pager = pagerRef.current;
    const target = currentIndex + dir;
    if (!track || !pager || animatingRef.current) return;
    if (target < 0 || target >= localReels.length) {
      snapBack();
      return;
    }
    animatingRef.current = true;
    wheelLockRef.current = Date.now() + SLIDE_MS + 300;
    track.style.transition = `transform ${SLIDE_MS}ms cubic-bezier(0.22, 0.8, 0.22, 1)`;
    track.style.transform = `translate3d(0, ${-dir * (pager.clientHeight + SLOT_GAP)}px, 0)`;
    window.setTimeout(() => {
      // the new reel is put in the middle slot and the track goes back to rest in the same moment, so nothing flashes in between
      flushSync(() => setCurrentIndex(target));
      setSwipes((n) => n + 1);
      track.style.transition = 'none';
      track.style.transform = 'translate3d(0, 0, 0)';
      animatingRef.current = false;
    }, SLIDE_MS + 20);
  };

  live.current = { currentIndex, localReels, anyModalOpen, handleTap, slideTo, snapBack };

  // The list never ends: a little before the last reel, the whole set is added again in a fresh order (never starting with the reel just shown),
  // so the next reel is always there to be seen under the finger.
  useEffect(() => {
    if (localReels.length < 2 || currentIndex < localReels.length - 2) return;
    setLocalReels((prev) => {
      const unique: Reel[] = Array.from(new Map<string, Reel>(prev.map((r) => [r.id, r] as [string, Reel])).values());
      if (unique.length < 2) return prev;
      const pass = shuffleReels(unique);
      if (pass[0].id === prev[prev.length - 1].id) [pass[0], pass[1]] = [pass[1], pass[0]];
      return [...prev, ...pass];
    });
  }, [currentIndex, localReels.length]);

  useEffect(() => {
    const el = pagerRef.current;
    if (!el) return;
    let active = false;
    let locked = false;
    let startX = 0;
    let startY = 0;
    let lastY = 0;
    let lastT = 0;
    let vy = 0;
    let onControl = false;
    let onVideo = false;

    const onStart = (e: TouchEvent) => {
      if (live.current.anyModalOpen || animatingRef.current || e.touches.length !== 1) {
        active = false;
        return;
      }
      const t = e.touches[0];
      const target = e.target as Element | null;
      if (target?.closest('[data-reel-seek]')) {   // dragging the seek bar is not a swipe to the next reel
        active = false;
        return;
      }
      active = true;
      locked = false;
      startX = t.clientX;
      startY = lastY = t.clientY;
      lastT = performance.now();
      vy = 0;
      onControl = !!target?.closest('button, a, input, textarea');
      onVideo = !!target?.closest('[data-reel-tap]');
    };

    // A touchmove has to be a real (non-passive) listener to be allowed to stop the page from scrolling by itself with the reels.
    const onMove = (e: TouchEvent) => {
      if (!active) return;
      const t = e.touches[0];
      const dy = t.clientY - startY;
      const dx = t.clientX - startX;
      if (!locked) {
        if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return; // still could be a tap
        if (Math.abs(dx) > Math.abs(dy)) {
          active = false; // sideways: not for the reels
          return;
        }
        locked = true;
      }
      e.preventDefault();
      const now = performance.now();
      const dt = now - lastT;
      if (dt > 0) vy = 0.6 * vy + 0.4 * ((t.clientY - lastY) / dt);
      lastY = t.clientY;
      lastT = now;
      const L = live.current;
      let y = dy;
      if ((y > 0 && L.currentIndex === 0) || (y < 0 && !L.localReels[L.currentIndex + 1])) y *= 0.25; // nothing there: it only gives a little
      const track = trackRef.current;
      if (!track) return;
      track.style.transition = 'none';
      track.style.transform = `translate3d(0, ${y}px, 0)`;
    };

    const onEnd = (e: TouchEvent) => {
      if (!active) return;
      active = false;
      const L = live.current;
      if (!locked) {
        // Not a swipe — a tap. Handled here directly (with the browser's own click suppressed) rather than through onClick/onDoubleClick, which on a real
        // phone is an unreliable way to tell a single tap from a double one. Taps on the buttons are left to the buttons.
        if (onVideo && !onControl) {
          e.preventDefault();
          L.handleTap();
        }
        return;
      }
      e.preventDefault();
      const dy = lastY - startY;
      const h = el.clientHeight || 1;
      const speed = performance.now() - lastT > 80 ? 0 : vy;
      const fast = Math.abs(speed) > 0.45;
      const dir: 1 | -1 = fast ? (speed < 0 ? 1 : -1) : dy < 0 ? 1 : -1;
      if (fast || Math.abs(dy) > h * 0.22) L.slideTo(dir);
      else L.snapBack();
    };

    const onCancel = () => {
      if (active && locked) live.current.snapBack();
      active = false;
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: false });
    el.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onCancel);
    };
  }, [hasReels]);

  const handleWheel = (e: React.WheelEvent) => {
    if (anyModalOpen || Date.now() < wheelLockRef.current) return;
    if (e.deltaY > 20) slideTo(1);
    else if (e.deltaY < -20) slideTo(-1);
  };

  useEffect(() => {
    // On a computer: S / ↓ = next reel, W / ↑ = previous (like swiping up / down on a phone).
    const handleKeyDown = (e: KeyboardEvent) => {
      if (pageHiddenRef.current || anyModalOpen || Date.now() < wheelLockRef.current) return;   // not while another page is showing
      const dir = navKey(e);
      if (dir === 'down') { e.preventDefault(); slideTo(1); }
      else if (dir === 'up') { e.preventDefault(); slideTo(-1); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyModalOpen, currentIndex, localReels]);

  if (!currentReel || localReels.length === 0) {
    return (
      <div className="fixed inset-0 z-30 bg-black media-dark flex flex-col items-center justify-center text-center px-4 pb-[var(--nav-h)]">
        {onGoBack && (
          <button
            onClick={onGoBack}
            className="absolute top-3 left-3 p-1.5 bg-zinc-900 border border-zinc-800 rounded-full text-white/80 hover:text-white"
            title="Go back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <div className="w-16 h-16 rounded-3xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-4 text-noob">
          <Film className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-bold text-white mb-1">No Reels Yet</h3>
        <p className="text-xs text-zinc-400 max-w-xs leading-relaxed">
          Be the first to record and share a reel with the NOOB community!
        </p>
      </div>
    );
  }

  // One reel as a page (laid out like Roblox's Moments): the picture as wide as the screen and sitting right above the writing (a wide video leaves room
  // above it), the like / comment / share / save buttons on its bottom edge, then who posted it, the caption, the likes, how far the video has played, and its
  // sound with the Follow button. The reel before and the reel after are drawn the same way (without the live video), so while a finger drags, the next
  // reel is already there under it.
  const renderCard = (reel: Reel, isCur: boolean) => {
    const countHidden = likeCountHiddenFor(reel.isLikeCountHidden, reel.userId, currentUser.id, hideOthersCounts);
    const hasCollab = !!(reel.isCollab || reel.collabUsername || (reel.taggedUsers && reel.taggedUsers.length > 0));
    const own = reel.userId === currentUser.id;
    const following = !!currentUser.followingIds?.includes(reel.userId);
    const likeEmoji = reactionEmojiForCategory(reel.category);
    const cover = reel.audioTrack?.coverUrl;
    const soundCover = (size: string) => (
      <span className={`${size} rounded-lg overflow-hidden bg-[#1d1e23] flex items-center justify-center shrink-0`}>
        {cover ? <img src={cover} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" draggable={false} /> : <Music className="w-1/2 h-1/2 text-zinc-400" />}
      </span>
    );
    return (
      <div className={`absolute inset-0 ${isCur ? '' : 'pointer-events-none'}`} data-testid={isCur ? 'reel-card' : 'reel-card-peek'}>
        {/* The video fills the whole page (as in YouTube Shorts): edge to edge when its shape fits the page, the whole picture (not cropped) when it does not. Tapping it pauses / plays (twice: likes). */}
        <div data-reel-tap className="relative w-full h-full overflow-hidden bg-black cursor-pointer" onClick={isCur ? handleTap : undefined}>
          {reel.thumbnailUrl && (
            <img
              src={reel.thumbnailUrl}
              alt=""
              draggable={false}
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full ${isCur && !coverFit ? 'object-contain' : 'object-cover'} transition-opacity duration-150 ${isCur && !isVideoBuffering ? 'opacity-0' : ''}`}
            />
          )}
          {isCur && <div ref={playerHostRef} className="absolute inset-0 w-full h-full" />}

          {/* soft dark edges so the white writing and icons read on any video */}
          <div className="absolute inset-x-0 top-0 h-28 pointer-events-none bg-gradient-to-b from-black/50 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-[48%] pointer-events-none bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

          {/* Buffering spinner — without this, a slow-loading video just looks frozen on a black frame, which reads as broken rather than loading. */}
          {isCur && isVideoBuffering && !videoFailed && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
              <div className="w-10 h-10 rounded-full border-[3px] border-white/20 border-t-white animate-spin" />
            </div>
          )}

          {/* A missing/broken video file — clearly says so instead of a frozen black frame, and moves on by itself so nobody gets stuck. */}
          {isCur && videoFailed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 pointer-events-none z-20 text-center px-8">
              <Film className="w-8 h-8 text-zinc-500" />
              <p className="text-xs text-zinc-400">This video couldn't be loaded.</p>
            </div>
          )}

          {/* Double-tap heart animation */}
          {isCur && showHeartAnim && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30 animate-ping">
              <Heart className="w-28 h-28 text-[#ff4d8d] fill-[#ff4d8d] drop-shadow-[0_0_24px_rgba(255,77,141,.9)]" />
            </div>
          )}

          {/* Paused-state indicator — tap feedback for the play/pause toggle */}
          {isCur && !isPlaying && !showHeartAnim && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
              <div className="rv-glass rv-play">
                <div className="w-0 h-0 border-y-[14px] border-y-transparent border-l-[22px] border-l-white ml-1" />
              </div>
            </div>
          )}

          {/* Like / comment / share / save / menu: plain icons down the right edge */}
          <div className="rv-rail absolute right-3 bottom-[26px] z-20 flex flex-col items-center gap-[18px] text-white" data-testid="reel-actions">
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleLike();
                }}
                className={`relative cursor-pointer active:scale-90 transition-transform ${reel.isLiked ? 'rv-liked text-red-500' : 'text-white'}`}
                aria-label={reel.isLiked ? 'Unlike' : 'Like'}
                data-testid="reel-like-button"
              >
                <Heart className={`w-[30px] h-[30px] ${reel.isLiked ? 'fill-current' : ''}`} strokeWidth={1.8} />
                {isCur && <LikeReactionBurst emoji={likeEmoji} burstKey={likeBurstKey} />}
              </button>
              {!countHidden && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (reel.likesCount > 0) {
                      setLikesViewsInitialTab('likes');
                      setShowLikesViewsSheet(true);
                    }
                  }}
                  disabled={reel.likesCount === 0}
                  className="rv-count text-[13px] font-semibold leading-none cursor-pointer disabled:cursor-default"
                  aria-label={reel.likesCount === 0 ? 'No likes yet' : `${reel.likesCount.toLocaleString()} ${reel.likesCount === 1 ? 'like' : 'likes'}`}
                >
                  {reel.likesCount.toLocaleString()}
                </button>
              )}
            </div>
            {!reel.isCommentsDisabled && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowComments(true);
                }}
                className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition-transform"
                aria-label="Comments"
              >
                <MessageCircle className="w-[29px] h-[29px]" strokeWidth={1.8} />
                <span className="rv-count text-[13px] font-semibold leading-none">{reel.commentsCount}</span>
              </button>
            )}
            <RepostButton kind="reel" id={reel.id} ownerId={reel.userId} currentUserId={currentUser.id} stacked iconClass="w-[29px] h-[29px]" />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowShareSheet(true);
              }}
              className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition-transform"
              aria-label="Share"
            >
              <Send className="w-[27px] h-[27px] -rotate-12" strokeWidth={1.8} />
              <span className="rv-count text-[13px] font-semibold leading-none">{reel.sharesCount}</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleSave();
              }}
              className={`cursor-pointer active:scale-90 transition-transform ${reel.isSaved ? 'rv-saved text-noob' : 'text-white'}`}
              aria-label={reel.isSaved ? 'Remove from saved' : 'Save'}
            >
              <Bookmark className={`w-[28px] h-[28px] ${reel.isSaved ? 'fill-current' : ''}`} strokeWidth={1.8} />
            </button>
            {/* the reel's own menu */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setReelMenuView('menu');
                  setShowReelOptionsMenu((v) => !v);
                }}
                className="p-1 text-white cursor-pointer"
                aria-label="Reel options"
                title="Reel options"
              >
                <MoreVertical className="w-6 h-6" />
              </button>

              {isCur && showReelOptionsMenu && (
                <OptionsSheet label="Reel options" testId="reel-menu-sheet" onClose={() => setShowReelOptionsMenu(false)}>
                    {reelMenuView === 'why' ? (
                      <div className="pm-why" data-testid="reel-why">
                        <h3>Why you're seeing this reel</h3>
                        <p>{currentUser.followingIds?.includes(currentReel.userId) ? `You noob @${currentReel.username}, so their reels show for you.` : `@${currentReel.username} is not someone you noob: NOOB suggests reels that many people watch and like.`}</p>
                        {(currentReel.likesCount || 0) > 20 && <p>Many people have liked or reposted it.</p>}
                        <button type="button" onClick={() => setReelMenuView('menu')} className="pm-solo">Back</button>
                      </div>
                    ) : (<div className="pm-group">
                    {!isReelOwner && currentReel && (
                      <>
                        <button type="button" onClick={() => setReelMenuView('why')} data-testid="reel-why-btn"><Info className="w-6 h-6" /> Why you're seeing this reel</button>
                        <button type="button" onClick={() => { setInterest('reel', currentReel.id, 'yes'); setReelNote('Thanks. We will show you more reels like this.'); window.setTimeout(() => setReelNote(''), 2600); setShowReelOptionsMenu(false); }} data-testid="reel-interested"><CircleCheck className="w-6 h-6" /> Interested</button>
                        <button type="button" onClick={() => { setShowReelOptionsMenu(false); setAskingReel(true); }} data-testid="reel-not-interested"><CircleX className="w-6 h-6" /> Not interested</button>
                      </>
                    )}
                    <button
                      onClick={() => {
                        setShowReelOptionsMenu(false);
                        copyReelLink();
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
                    >
                      <Link2 className="w-4 h-4 text-sky-400" /> {shareLinkCopied ? 'Link copied' : 'Copy link'}
                    </button>
                    {onUseSound && currentReel?.audioTrack?.audioUrl && (
                      <button
                        data-testid="reel-use-sound"
                        onClick={() => {
                          setShowReelOptionsMenu(false);
                          const t = currentReel.audioTrack!;
                          onUseSound({ title: t.title, artist: t.artist, coverUrl: t.coverUrl, audioUrl: t.audioUrl, trackId: t.trackId });
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
                      >
                        <Music className="w-4 h-4 text-violet-400" /> Use this sound
                      </button>
                    )}
                    {!isReelOwner && currentReel && (
                      <button
                        onClick={() => { setShowReelOptionsMenu(false); openContentReport({ type: 'reel', id: currentReel.id }); }}
                        className="pm-danger w-full px-3 py-2 text-left text-xs text-red-400 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
                        data-testid="reel-report"
                      >
                        <Flag className="w-4 h-4" /> Report
                      </button>
                    )}
                    {(isReelOwner || isMasterAdmin) && (
                      <button
                        onClick={() => {
                          setShowReelOptionsMenu(false);
                          setLikesViewsInitialTab('likes');
                          setShowLikesViewsSheet(true);
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
                      >
                        <Heart className="w-4 h-4 text-red-400" /> Likes{isReelOwner ? ' & Views' : ''}
                      </button>
                    )}
                    {isReelOwner && (
                      <>
                        <button
                          onClick={() => {
                            setShowReelOptionsMenu(false);
                            handleToggleReelComments();
                          }}
                          className="w-full px-3 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
                        >
                          <MessageSquareOff className="w-4 h-4 text-purple-400" /> {currentReel.isCommentsDisabled ? 'Turn On Comments' : 'Turn Off Comments'}
                        </button>
                        <button
                          onClick={() => {
                            setShowReelOptionsMenu(false);
                            handleToggleReelLikeCount();
                          }}
                          className="w-full px-3 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
                        >
                          <EyeOff className="w-4 h-4 text-cyan-400" /> {currentReel.isLikeCountHidden ? 'Unhide Like Count' : 'Hide Like Count'}
                        </button>
                      </>
                    )}
                    {isMainAdmin(currentUser) && (
                      <button
                        onClick={async () => {
                          setShowReelOptionsMenu(false);
                          const res = await toggleFeedPin('reel', currentReel.id);
                          if (!res.success) alert(res.error || 'Could not change the pin.');
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
                      >
                        <Pin className="w-4 h-4 text-noob" /> {pinnedItems.some((p) => p.kind === 'reel' && p.itemId === currentReel.id) ? 'Unpin from Feed' : 'Pin to Feed'}
                      </button>
                    )}
                    {isReelOwner && (
                      <button
                        onClick={() => {
                          setShowReelOptionsMenu(false);
                          setShowEditReelCaption(true);
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
                        data-testid="reel-edit-caption"
                      >
                        <Pencil className="w-4 h-4 text-green-400" /> Edit caption
                      </button>
                    )}
                    {(isReelOwner || isMasterAdmin) && (
                      <button
                        onClick={() => {
                          setShowReelOptionsMenu(false);
                          handleDeleteReel();
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-red-400 hover:bg-zinc-800 flex items-center gap-2 border-t border-zinc-800 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" /> Delete Reel
                      </button>
                    )}
                    </div>)}
                </OptionsSheet>
              )}
              {isCur && askingReel && currentReel && <NotInterestedSheet what="reel" onClose={() => setAskingReel(false)} onDone={(r) => { setInterest('reel', currentReel.id, 'no'); saveReasons('reel', currentReel.id, r, currentReel.userId); answerChips(currentReel.id); setAskingReel(false); setReelNote('Thanks. You will see fewer reels like this.'); window.setTimeout(() => setReelNote(''), 2600); }} />}
              {isCur && reelNote && createPortal(<div className="pm-toast" role="status" data-testid="reel-interest-note">{reelNote}</div>, document.body)}
            </div>
            {soundCover('rv-disc w-[38px] h-[38px]')}
          </div>

          {/* who posted it, the caption and the sound, at the bottom left */}
          <div className="rv-scrim" aria-hidden="true" />
          <div className="rv-info absolute left-4 right-[72px] bottom-[26px] z-10 pointer-events-none [&_button]:pointer-events-auto [&_a]:pointer-events-auto text-white">
            {isCur && <ReelFriendBubbles reelId={reel.id} onOpenProfile={goToProfile} />}
            {isCur && !own && chipsWanted(reel.id) && (
              <div className="rv-chips pointer-events-auto">
                <button type="button" data-testid="reel-chip-interested" onClick={(e) => { e.stopPropagation(); setInterest('reel', reel.id, 'yes'); answerChips(reel.id); setReelNote('Thanks. We will show you more reels like this.'); window.setTimeout(() => setReelNote(''), 2600); }}><CircleCheck className="w-4 h-4" /> Interested</button>
                <button type="button" data-testid="reel-chip-not-interested" onClick={(e) => { e.stopPropagation(); setAskingReel(true); }}><CircleX className="w-4 h-4" /> Not interested</button>
              </div>
            )}
            <div className="flex items-center gap-2.5 pointer-events-auto">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goToProfile(reel.userId);
                }}
                className="rv-av relative flex items-center shrink-0 cursor-pointer"
                aria-label={`Open ${reel.username}'s profile`}
              >
                <AvatarMedia
                  src={reel.userAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80'}
                  isLiveAvatar={reel.authorIsLiveAvatar}
                  liveAvatarVideoUrl={reel.authorLiveAvatarVideoUrl}
                  alt={reel.username}
                  className="w-[36px] h-[36px] rounded-full object-cover"
                />
                {hasCollab && (
                  <span className="-ml-3 mt-3 w-5 h-5 rounded-full ring-2 ring-black bg-zinc-800 overflow-hidden">
                    <img
                      src={reel.collabUserAvatar || reel.taggedUsers?.[0]?.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80'}
                      alt={reel.collabUsername || 'Tagged user'}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </span>
                )}
              </button>
              <div className="min-w-0 flex items-center gap-1.5">
                <span
                  translate="no"
                  onClick={(e) => {
                    e.stopPropagation();
                    goToProfile(reel.userId);
                  }}
                  className="rv-name text-[16px] font-bold text-white truncate cursor-pointer"
                >
                  {reel.username}
                </span>
                {reel.isVerified && <VerifiedBadge size="xs" />}
                {hasCollab && (
                  <>
                    <span className="text-[13px] text-white/70 shrink-0">and</span>
                    <span translate="no" className="text-[15px] font-bold text-white truncate">
                      @{reel.collabUsername || reel.taggedUsers?.[0]?.username}
                    </span>
                  </>
                )}
                {isCur && reel.isTrialReel && <span className="px-2 py-0.5 bg-yellow-500/80 text-black text-[10px] font-bold rounded-full shrink-0">Trial Reel</span>}
              </div>
              {!own && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleFollowCreator();
                  }}
                  className={`rv-follow shrink-0 h-8 px-4 rounded-full text-[14px] font-semibold cursor-pointer active:scale-95 transition-transform ${
                    following || requestedIds.has(reel.userId) ? 'rv-following bg-white/20 text-white border border-transparent' : 'bg-transparent text-white border border-white/80'
                  }`}
                >
                  {following ? 'Noobed' : requestedIds.has(reel.userId) ? 'Requested' : 'Noob'}
                </button>
              )}
            </div>

            {isCur && (
              <div className="rv-chiprow pointer-events-auto">
                {pinnedItems.some((p) => p.kind === 'reel' && p.itemId === reel.id) && <span className="rv-chip" data-testid="reel-pinned-chip"><Pin className="w-3.5 h-3.5" /> Pinned</span>}
                <ContentAiBadge kind="reel" id={reel.id} className="pointer-events-auto" />
              </div>
            )}

            {reel.caption && (
              <p translate="no" className="rv-caption mt-2.5 text-[15px] leading-snug text-white line-clamp-2 pointer-events-auto">
                {linkify(reel.caption)}
              </p>
            )}

          {/* Outbound Web Link (Meta-Verified) */}
          {safeExternalUrl(reel.webLink) && (
            <a
              href={safeExternalUrl(reel.webLink) as string}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="mt-2 inline-flex items-center gap-1 bg-white/5 border border-noob/40 px-2 py-0.5 rounded-full text-[11px] text-noob font-medium max-w-full"
            >
              <ExternalLink className="w-3 h-3 shrink-0" /> <span className="truncate">{reel.webLink}</span>
            </a>
          )}

          {/* AI Voice Translation Button */}
          {reel.aiTranslationAvailable && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setAiVoiceTranslationActive(!aiVoiceTranslationActive);
              }}
              className={`mt-2 flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                aiVoiceTranslationActive ? 'bg-noob text-black border-noob' : 'bg-white/5 text-purple-300 border-purple-500/40'
              }`}
            >
              <Globe className="w-3 h-3" />
              <span>{aiVoiceTranslationActive ? 'AI Voice Dubbed (EN)' : 'AI Translate Voice'}</span>
            </button>
          )}

            {/* its sound */}
            <div className="rv-sound mt-2.5 flex items-center gap-2 pointer-events-auto" data-testid={isCur ? 'reel-sound-bar' : undefined}>
              {isCur && isPlaying ? <span className="rv-eq" aria-hidden="true"><i /><i /><i /></span> : <Music className="w-4 h-4 shrink-0" />}
              <p translate="no" className="min-w-0 text-[14px] text-white truncate">
                {(reel.audioTrack?.title || 'Original audio')} · {reel.audioTrack?.artist || reel.username}
              </p>
            </div>
          </div>

          <div className="rv-meta" data-testid={isCur ? 'reel-meta' : undefined}>
            <span ref={isCur ? timeRef : undefined} className="rv-time tabular-nums">0:00 / 0:00</span>
          </div>

          {/* how far the video has played: a thin line on the bottom edge (touch it to move through the video) */}
          <div
            data-reel-seek
            data-testid={isCur ? 'reel-seek' : undefined}
            role="slider"
            aria-label="Move through this reel"
            aria-valuemin={0}
            aria-valuemax={100}
            className="rv-seek absolute inset-x-0 bottom-0 z-20 py-[9px] -mb-[7px] touch-none cursor-pointer select-none"
            onPointerDown={isCur ? beginSeek : undefined}
            onPointerMove={isCur ? moveSeek : undefined}
            onPointerUp={isCur ? endSeek : undefined}
            onPointerCancel={isCur ? endSeek : undefined}
            onClick={(e) => e.stopPropagation()}
          >
            {isCur && seekTime !== null && (
              <div className="absolute -top-6 left-0 right-0 flex justify-center pointer-events-none" data-testid="reel-seek-time">
                <span className="px-2 py-0.5 rounded-full bg-black/75 text-[11px] font-semibold text-white tabular-nums">
                  {fmtTime(seekTime)} / {fmtTime(videoRef.current?.duration || 0)}
                </span>
              </div>
            )}
            <div className={`${isCur && seekTime !== null ? 'h-[7px]' : 'h-[3px]'} rv-track bg-white/25 overflow-hidden transition-[height] duration-100`} data-testid={isCur ? 'reel-progress' : undefined}>
              <div ref={isCur ? progressRef : undefined} className="rv-fill h-full bg-white transition-[width] duration-300 ease-linear" style={{ width: '0%' }} />
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
    {/* `fixed inset-0` anchors to the true viewport regardless of where this
        component happens to sit in the page's normal flow — a height like
        `calc(100vh-80px)` on a normally-flowing element only avoids the
        floating bottom nav if that element starts at y=0, which it doesn't
        here, so it still overlapped the nav until this switched to `fixed`. */}
    <div data-noob-keep="1" data-ios={onIos ? '1' : undefined} className="rv-root edge-own fixed inset-0 z-30 bg-[#0f0f11] media-dark flex items-center justify-center">
      {/* the bottom of the Reels page (where the bottom bar is on the other pages): one big comment bar, like the reply bar of a story */}
      <div className="rv-cbar-wrap">
        <button
          type="button"
          className="rv-cbar"
          data-testid="reels-comment-bar"
          disabled={!currentReel || !!currentReel.isCommentsDisabled}
          onClick={() => { if (currentReel && !currentReel.isCommentsDisabled) setShowComments(true); }}
          aria-label="Comments"
        >
          <img src={currentUser.avatar || '/noob-logo-circle.png'} alt="" className="rv-cbar-ava" referrerPolicy="no-referrer" />
          <span className="rv-cbar-txt">{currentReel?.isCommentsDisabled ? 'Comments are turned off' : 'Add a comment…'}</span>
          {!currentReel?.isCommentsDisabled && <span className="rv-cbar-ico"><MessageCircle className="w-7 h-7" strokeWidth={1.8} />{currentReel && currentReel.commentsCount > 0 && <b>{currentReel.commentsCount}</b>}</span>}
        </button>
      </div>
      <div
        id="reels-page-container"
        data-ios={onIos ? '1' : undefined}
        className="rv-page relative w-full h-full sm:max-h-[860px] sm:max-w-[440px] mx-auto bg-[#0f0f11] sm:rounded-2xl overflow-hidden select-none sm:shadow-2xl sm:border border-neutral-800"
      >
      {/* the title bar floats over the top of the video */}
      <div className="rv-safe-top" aria-hidden="true" data-testid="reels-safe-top" />
      <div className="absolute top-0 inset-x-0 z-30" data-testid="reels-topbar" style={{ paddingTop: 'max(0px, calc(var(--sat, env(safe-area-inset-top, 0px)) - 2px))' }}>
      <LiveStreamBar onOpenLive={(s) => setLiveOverlay({ stream: s })} />

      {/* Title bar: Back, "Reels", and the sound button */}
      <div className="relative shrink-0 h-14 px-3 flex items-center justify-between text-white">
        <div className="flex items-center gap-3 min-w-0">
          {onGoBack && (
            <button type="button" onClick={onGoBack} className="rv-glass rv-round text-white cursor-pointer" title="Go back" aria-label="Go back">
              <ArrowLeft className="w-6 h-6" />
            </button>
          )}
          {onCreateReel && (
            <button type="button" onClick={onCreateReel} className="rv-glass rv-round text-white cursor-pointer" title="Make a reel" aria-label="Make a reel" data-testid="reels-camera">
              <CameraIcon className="w-6 h-6" />
            </button>
          )}
          <h2 className="rv-glass rv-title leading-none text-white">Reels</h2>
        </div>
        <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={toggleSound}
          className="rv-glass rv-round text-white cursor-pointer"
          title={soundWanted && !soundBlocked ? 'Sound on' : 'Sound off'}
          aria-label={soundWanted && !soundBlocked ? 'Turn sound off' : 'Turn sound on'}
          data-testid="reel-sound-button"
        >
          {soundWanted && !soundBlocked ? <Volume2 className="w-6 h-6" /> : <VolumeX className="w-6 h-6" />}
        </button>
        {onOpenSearch && (
          <button type="button" onClick={onOpenSearch} className="rv-glass rv-round text-white cursor-pointer" title="Search" aria-label="Search" data-testid="reels-search">
            <SearchIcon className="w-6 h-6" />
          </button>
        )}
        </div>
      </div>
      </div>

      {/* The reels: the one before, this one, the one after — one screen apart, moved together by the finger */}
      <div ref={pagerRef} className="absolute inset-0 overflow-hidden touch-none overscroll-none" onWheel={handleWheel} data-testid="reels-pager">
        <div ref={trackRef} className="absolute inset-0 will-change-transform" data-testid="reels-track">
          <div className="absolute inset-0" style={{ transform: `translateY(calc(-100% - ${SLOT_GAP}px))` }}>
            {localReels[currentIndex - 1] ? renderCard(localReels[currentIndex - 1], false) : null}
          </div>
          <div className="absolute inset-0">{renderCard(currentReel, !adOpen)}</div>
          <div className="absolute inset-0" style={{ transform: `translateY(calc(100% + ${SLOT_GAP}px))` }}>
            {nextReel ? renderCard(nextReel, false) : null}
          </div>
        </div>
        <ReelsAdHost swipes={swipes} isAdmin={isMainAdmin(currentUser)} onOpenChange={setAdOpen} />
        {/* An ad at the top of Reels (NOOB Ads), when one is running here; it floats over the top of the reel and never takes a swipe */}
        <div className="absolute top-[72px] inset-x-3 z-30 pointer-events-none"><div className="pointer-events-auto"><AdBanner page="reels" compact /></div></div>
      </div>

      {showEditReelCaption && currentReel && createPortal(
        <EditCaptionSheet
          title="Edit caption"
          initial={currentReel.caption || ''}
          onClose={() => setShowEditReelCaption(false)}
          onSave={async (text) => {
            const res = await updateReelCaption(currentReel.id, text);
            if (!res.success || !res.reel) return res.error || 'The caption could not be saved.';
            announceCaptionEdited({ kind: 'reel', id: currentReel.id, caption: res.reel.caption, hashtags: res.reel.hashtags || [] });
            return null;
          }}
        />,
        document.body
      )}

      {/* 4. Sliding Comments Sheet Overlay */}
      {showComments && createPortal(
        <div className="cmt-wrap fixed inset-0 z-[60]" data-noob-sheet="1" onClick={(e) => e.stopPropagation()} id="reel-comments-sheet-modal">
        <div ref={commentsDrag.backdropRef} className="cmt-backdrop absolute inset-0 bg-black/45" onClick={commentsDrag.closeAnimated} aria-hidden="true" />
        <div
          ref={commentsDrag.sheetRef}
          style={commentsBox.style}
          data-testid="comments-sheet"
          className="cmt-sheet relative mx-auto w-full max-w-lg bg-zinc-950 border border-neutral-800 rounded-t-3xl px-4 pb-4 flex flex-col shadow-2xl overflow-hidden"
        >
          <SheetGrip drag={commentsDrag} className="-mx-4 px-4" alwaysBar>
          <div className="flex items-center justify-between pb-2 sm:pt-3 border-b border-neutral-800">
            <h4 className="text-xs font-bold text-white">Reel Comments</h4>
            <button onClick={commentsDrag.closeAnimated} aria-label="Close" className={`${CLOSE_X_CLASS} text-gray-400 hover:text-white cursor-pointer`}>
              ✕
            </button>
          </div>
          </SheetGrip>
          <div className="flex-1 overflow-y-auto py-3 space-y-1 text-xs text-gray-300">
            {isLoadingComments ? (
              <p className="text-center text-gray-500 py-6" data-testid="comments-loading">Loading comments...</p>
            ) : reelCommentsError ? (
              <div className="text-center text-gray-400 py-6" role="alert" data-testid="comments-error">
                <p className="mb-2">The comments could not be loaded.</p>
                <button type="button" onClick={() => setReelCommentsReload((n) => n + 1)} className="px-3 py-1.5 rounded-full bg-neutral-800 text-white font-bold cursor-pointer" data-testid="comments-retry">Try again</button>
              </div>
            ) : reelComments.filter((c) => !c.parentId).length === 0 ? (
              <EmptyState compact icon={<MessageCircle />} title="No comments yet" text="Be the first to comment!" testId="comments-empty" />
            ) : (
              reelComments
                .filter((c) => !c.parentId)
                .map((c) => {
                  const replies = reelComments.filter((r) => r.parentId === c.id);
                  const isExpanded = expandedReplyThreads.includes(c.id);
                  return (
                    <div key={c.id} className="py-1">
                      <div translate="no" className="p-2 bg-neutral-900 rounded-lg">
                        <span className="font-bold text-noob">@{c.username}:</span> {linkify(c.text)}
                        {c.mediaUrl && c.mediaType && <CommentMediaView url={c.mediaUrl} type={c.mediaType} duration={c.mediaDuration} />}
                        <button
                          type="button"
                          onClick={() => setReplyingToComment({ topLevelId: c.id, username: c.username })}
                          className="block mt-1 text-[10px] font-bold text-gray-400 hover:text-white cursor-pointer"
                        >
                          Reply
                        </button>
                      </div>
                      {replies.length > 0 && (
                        <div className="ml-6 mt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedReplyThreads((prev) =>
                                prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                              )
                            }
                            className="flex items-center gap-1 text-[10px] font-bold text-gray-400 hover:text-white cursor-pointer mb-1"
                          >
                            <CornerDownRight className="w-3 h-3" />
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            {isExpanded ? 'Hide' : 'View'} {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
                          </button>
                          {isExpanded && (
                            <div className="space-y-1.5">
                              {replies.map((r) => (
                                <div key={r.id} translate="no" className="p-2 bg-neutral-900/70 rounded-lg border-l border-neutral-800">
                                  {r.replyToUsername && r.replyToUsername !== r.username && (
                                    <span className="text-noob font-semibold mr-1">@{r.replyToUsername}</span>
                                  )}
                                  <span className="font-bold text-noob">@{r.username}:</span> {r.text}
                                  {r.mediaUrl && r.mediaType && <CommentMediaView url={r.mediaUrl} type={r.mediaType} duration={r.mediaDuration} />}
                                  <button
                                    type="button"
                                    onClick={() => setReplyingToComment({ topLevelId: c.id, username: r.username })}
                                    className="block mt-1 text-[10px] font-bold text-gray-400 hover:text-white cursor-pointer"
                                  >
                                    Reply
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
            )}
            {!isLoadingComments && (reelCommentsMore || reelCommentsMoreError) && (
              <button
                type="button"
                data-testid="reel-comments-load-more"
                onClick={loadMoreReelComments}
                disabled={loadingMoreReelComments}
                className="w-full py-2.5 text-xs font-bold text-gray-300 hover:text-white cursor-pointer disabled:opacity-50"
              >
                {loadingMoreReelComments ? 'Loading...' : reelCommentsMoreError || 'Load more comments'}
              </button>
            )}
          </div>
          {commentError && (
            <div className="mx-1 mb-1.5 px-2.5 py-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-400">
              {commentError}
            </div>
          )}
          {replyingToComment && (
            <div className="flex items-center justify-between px-1 pb-1.5">
              <span className="text-[11px] text-gray-400">
                Replying to <span className="text-noob font-semibold">@{replyingToComment.username}</span>
              </span>
              <button type="button" onClick={() => setReplyingToComment(null)} className="text-[11px] text-gray-500 hover:text-white cursor-pointer">
                Cancel
              </button>
            </div>
          )}
          {commentAttachment && <CommentAttachmentPreview attachment={commentAttachment} onRemove={() => setCommentAttachment(null)} />}
          <div className="pt-2 border-t border-neutral-800">
            <CommentMediaComposer onAttachmentChange={setCommentAttachment} onInsertEmoji={(emoji) => setCommentInput((prev) => prev + emoji)} />
            <div className="flex items-center gap-2 mt-2">
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handlePostComment();
                }}
                placeholder={replyingToComment ? `Reply to @${replyingToComment.username}...` : 'Add a comment...'}
                className="flex-1 bg-neutral-900 border border-neutral-800 rounded-full px-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-noob"
              />
              <button
                onClick={handlePostComment}
                disabled={(!commentInput.trim() && !commentAttachment) || isPostingComment}
                className="px-3 py-2 rounded-full bg-noob text-black text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Post
              </button>
            </div>
          </div>
        </div>
        </div>
        , document.body)}

      {showLikesViewsSheet && (
        <LikesViewsSheet
          likes={{ label: 'Likes', fetchUsers: () => fetchReelLikers(currentReel.id) }}
          views={
            currentReel.userId === currentUser.id
              ? { label: 'Views', fetchUsers: () => fetchReelViewers(currentReel.id) }
              : undefined
          }
          viewsCount={currentReel.userId === currentUser.id ? currentReel.viewsCount : undefined}
          ownerUsername={currentReel.username}
          currentUserId={currentUser.id}
          onToggleFollowUser={onToggleFollowUser}
          onNavigateToUser={onNavigateToProfile}
          initialTab={likesViewsInitialTab}
          onClose={() => setShowLikesViewsSheet(false)}
        />
      )}

      {showShareSheet && currentReel && (
        <SharePostSheet type="reel" currentUser={currentUser} itemId={currentReel.id} ownerUsername={currentReel.username} ownerId={currentReel.userId} onClose={() => setShowShareSheet(false)} />
      )}
      </div>
    </div>

    {liveOverlay && (
      <React.Suspense fallback={<LoadingPage />}>
        <LiveStreamView
          currentUser={currentUser}
          mode="view"
          stream={liveOverlay.stream}
          onClose={() => setLiveOverlay(null)}
        />
      </React.Suspense>
    )}
    </>
  );
};
