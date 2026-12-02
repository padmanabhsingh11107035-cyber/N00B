import { haptic } from '../../utils/haptics';
import { EmptyState } from '../Common/EmptyState';
import React, { useState, useEffect, useRef } from 'react';
import { linkify } from '../Common/Linkified';
import { useCommentsBox } from '../../utils/useVisualViewport';
import { useSheetDrag } from '../../utils/sheetDrag';
import { formatRelativeTime } from '../../utils/formatTime';
import { SheetGrip, CLOSE_X_CLASS } from '../Common/SheetGrip';
import { MessageCircle, X, Send, Heart, Pin, Trash2, ShieldCheck, CheckSquare, Square, CornerDownRight, ChevronDown, ChevronUp } from 'lucide-react';
import { Post, PostComment, User } from '../../types';
import { sendLike } from '../../utils/likeSync';
import { applyLikes } from '../../utils/likeLedger';
import { fetchCommentsPage, addComment, deleteComment, togglePinComment, toggleCommentLike, fetchUserById } from '../../services/api';
import { VerifiedBadge } from '../Common/VerifiedBadge';
import { CommentMediaComposer, CommentAttachmentPreview, CommentMediaView, type CommentAttachment } from './CommentMediaComposer';
import confetti from 'canvas-confetti';
import { AvatarMedia } from '../Common/AvatarMedia';

interface CommentsSheetProps {
  post: Post;
  currentUser: User;
  onClose: () => void;
  // Tapping a commenter's picture or name (or the @name a reply is aimed at) opens that person's profile.
  onNavigateToProfile?: (user: User) => void;
}

export const CommentsSheet: React.FC<CommentsSheetProps> = ({ post, currentUser, onClose, onNavigateToProfile }) => {
  const drag = useSheetDrag(onClose);   // drag the grey bar or the title down to close
  const openProfile = async (userId?: string) => {
    if (!userId || !onNavigateToProfile) return;
    const user = await fetchUserById(userId);
    if (user) onNavigateToProfile(user);   // the sheet stays open underneath: Back from the profile comes back to the comments
  };
  const [comments, setComments] = useState<PostComment[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedCommentIds, setSelectedCommentIds] = useState<string[]>([]);
  const [isBulkMode, setIsBulkMode] = useState(false);
  // Replying to a comment (yours or anyone's) — always resolves to the top-level comment's id, even
  // when tapping "Reply" on a reply, since threads are flattened to one level (matching the backend).
  const [replyingTo, setReplyingTo] = useState<{ topLevelId: string; username: string } | null>(null);
  const swipe = useRef<{ x: number; y: number; dx: number; live: boolean; fired: boolean } | null>(null);   // a comment dragged to the right: Reply
  const [expandedThreads, setExpandedThreads] = useState<string[]>([]);
  const [commentError, setCommentError] = useState('');
  const [attachment, setAttachment] = useState<CommentAttachment | null>(null);
  // "Load more": comments come 100 at a time (newest first); loadedCount is how many the server has already handed over.
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const loadedCount = useRef(0);   // top-level comments loaded so far (the next page starts after them)
  const [loadError, setLoadError] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const [countDelta, setCountDelta] = useState(0);   // comments added / deleted here since the list was loaded
  // the sheet rises from the bottom on every screen and is 30-50 % of the page tall, by the number of comments (a few: low, so the post stays in view; many: up to half)
  const box = useCommentsBox(loading ? 3 : comments.filter((c) => !c.parentId).length);

  const isPostOwner = post.userId === currentUser.id || post.username === currentUser.username;

  useEffect(() => {
    loadComments();
  }, [post.id]);

  const loadComments = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const page = await fetchCommentsPage(post.id, 0);
      if (page.failed) {   // could not reach the server (tried twice): say so, never "no comments yet"
        setLoadError(true);
        setComments([]);
        return;
      }
      loadedCount.current = page.topCount ?? page.comments.length;
      setHasMore(page.hasMore);
      setMoreError('');
      setTotal(page.total ?? page.comments.length);
      setCountDelta(0);
      setComments(applyLikes(page.comments, 'comment'));
    } catch (err) {
      console.error(err);
      setLoadError(true);
      setComments([]);
    } finally {
      setLoading(false);
    }
  };

  const loadMore = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    setMoreError('');
    const page = await fetchCommentsPage(post.id, loadedCount.current);
    if (page.failed) setMoreError('Could not load more comments. Tap to try again.');
    else {
      loadedCount.current += page.topCount ?? page.comments.length;
      setHasMore(page.hasMore);
      // a comment can move between pages while people write: never show one twice
      setComments((prev) => { const have = new Set(prev.map((c) => c.id)); return [...prev, ...applyLikes(page.comments.filter((c) => !have.has(c.id)), 'comment')]; });
    }
    setLoadingMore(false);
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() && !attachment) return;

    setCommentError('');
    try {
      const media = attachment
        ? { url: attachment.objectKey || attachment.url, type: attachment.type, duration: attachment.duration }
        : undefined;
      const newC = await addComment(post.id, inputText.trim(), replyingTo?.topLevelId, media);
      if (!newC) throw new Error('Could not post the comment.');
      haptic('success');
      // Only clear the input / close the reply composer / celebrate on an ACTUAL success — clearing
      // these unconditionally used to make a silently-failed save look identical to a real one (the
      // text vanished, confetti fired, but nothing was ever saved).
      setComments(prev => [...(Array.isArray(prev) ? prev : []), newC]);
      setCountDelta((d) => d + 1);
      if (replyingTo) setExpandedThreads((prev) => (prev.includes(replyingTo.topLevelId) ? prev : [...prev, replyingTo.topLevelId]));
      setInputText('');
      setAttachment(null);
      setReplyingTo(null);
      confetti({ particleCount: 20, spread: 45, origin: { y: 0.9 } });
    } catch (err) {
      console.error(err);
      setCommentError(err instanceof Error ? err.message : 'Could not post the comment. Please try again.');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await deleteComment(post.id, commentId);
      setCountDelta((d) => d - comments.filter((c) => c.id === commentId || c.parentId === commentId).length);
      // A deleted top-level comment takes its replies with it (cascade on the server) — drop both here.
      setComments(prev => (Array.isArray(prev) ? prev.filter((c) => c.id !== commentId && c.parentId !== commentId) : []));
    } catch (err) {
      console.error(err);
    }
  };

  const handleTogglePin = async (commentId: string) => {
    try {
      const res = await togglePinComment(post.id, commentId);
      setComments(prev =>
        (Array.isArray(prev) ? prev : []).map((c) => (c.id === commentId ? { ...c, isPinned: res.isPinned } : c))
      );
    } catch (err) {
      console.error(err);
    }
  };

  // Optimistic, but reconciled with the real (persisted) result — a like used to just flip local
  // state with no backend call at all, so it silently reset the moment the sheet was closed and
  // reopened. Rolled back on failure instead of trusting the optimistic flip.
  const handleToggleLike = (commentId: string) => {
    const before = comments.find((item) => item.id === commentId);
    if (!before) return;
    const want = !before.isLiked;
    const show = (isLiked: boolean, likesCount: number) => setComments((cur) => cur.map((item) => (item.id === commentId ? { ...item, isLiked, likesCount } : item)));
    show(want, Math.max(0, before.likesCount + (want ? 1 : -1)));
    sendLike(`comment:${commentId}`, want, () => toggleCommentLike(post.id, commentId).then((r: any) => (r.success ? r : { error: r.error || 'The like was not saved.' })), (r) => show(r.isLiked, r.likesCount), () => show(before.isLiked, before.likesCount));
  };

  const handleBulkDelete = async () => {
    for (const cId of selectedCommentIds) {
      await deleteComment(post.id, cId);
    }
    setCountDelta((d) => d - comments.filter((c) => selectedCommentIds.includes(c.id) || selectedCommentIds.includes(c.parentId || '')).length);
    setComments(prev => (Array.isArray(prev) ? prev.filter((c) => !selectedCommentIds.includes(c.id) && !selectedCommentIds.includes(c.parentId || '')) : []));
    setSelectedCommentIds([]);
    setIsBulkMode(false);
  };

  const toggleSelectComment = (cId: string) => {
    if (selectedCommentIds.includes(cId)) {
      setSelectedCommentIds(selectedCommentIds.filter((id) => id !== cId));
    } else {
      setSelectedCommentIds([...selectedCommentIds, cId]);
    }
  };

  const toggleThread = (topLevelId: string) => {
    setExpandedThreads((prev) => (prev.includes(topLevelId) ? prev.filter((id) => id !== topLevelId) : [...prev, topLevelId]));
  };

  // Top-level comments (pinned first), each with its own flat list of replies.
  const safeComments = Array.isArray(comments) ? comments : [];
  const topLevel = safeComments.filter((c) => !c.parentId);
  const repliesOf = (topLevelId: string) => safeComments.filter((c) => c.parentId === topLevelId);
  const sortedTopLevel = [...topLevel].sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return 0;
  });

  const CommentRow: React.FC<{ c: PostComment; isReply?: boolean }> = ({ c, isReply }) => {
    const canDelete = isPostOwner || c.userId === currentUser.id;
    const isSelected = selectedCommentIds.includes(c.id);
    const topLevelId = c.parentId || c.id;

    return (
      <div
        data-testid="comment-row"
        onTouchStart={(e) => { const t = e.touches[0]; swipe.current = { x: t.clientX, y: t.clientY, dx: 0, live: false, fired: false }; }}
        onTouchMove={(e) => {
          const s = swipe.current; if (!s) return;
          const t = e.touches[0]; const dx = t.clientX - s.x; const dy = t.clientY - s.y;
          if (!s.live) { if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.6) s.live = true; else if (Math.abs(dy) > 12) { swipe.current = null; return; } else return; }
          s.dx = Math.max(0, Math.min(90, dx));
          e.currentTarget.style.transform = `translateX(${s.dx}px)`;
          if (s.dx > 64 && !s.fired) { s.fired = true; haptic('tap'); }
        }}
        onTouchEnd={(e) => {
          const s = swipe.current; swipe.current = null;
          e.currentTarget.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)'; e.currentTarget.style.transform = '';
          const el = e.currentTarget; window.setTimeout(() => { el.style.transition = ''; }, 240);
          if (s && s.live && s.dx > 64) setReplyingTo({ topLevelId, username: c.username });
        }}
        className={`flex items-start justify-between gap-3 p-2 rounded-xl transition-colors ${
          c.isPinned ? 'bg-noob/5 border border-noob/20' : 'hover:bg-neutral-900/40'
        } ${isReply ? 'ml-8 border-l border-neutral-800 pl-3' : ''}`}
      >
        <div className="flex items-start gap-2.5 flex-1 min-w-0">
          {isBulkMode && !isReply && (
            <button onClick={() => toggleSelectComment(c.id)} className="mt-1 text-noob cursor-pointer">
              {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-gray-500" />}
            </button>
          )}
          <button type="button" onClick={() => openProfile(c.userId)} className="flex-shrink-0 cursor-pointer" aria-label={`View ${c.username}'s profile`}>
            <AvatarMedia
              src={c.userAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80'}
              isLiveAvatar={c.authorIsLiveAvatar}
              liveAvatarVideoUrl={c.authorLiveAvatarVideoUrl}
              alt={c.username}
              className="w-8 h-8 rounded-full object-cover"
            />
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span onClick={() => openProfile(c.userId)} className="text-xs font-bold text-white cursor-pointer hover:underline">{c.username}</span>
              {c.isVerified && <VerifiedBadge size="xs" />}
              {c.isPinned && (
                <span className="flex items-center gap-0.5 text-[9px] text-noob bg-noob/10 px-1.5 py-0.2 rounded font-semibold">
                  <Pin className="w-2.5 h-2.5" /> Pinned
                </span>
              )}
              <span className="text-[10px] text-gray-400">{formatRelativeTime(c.createdAt)}</span>
            </div>
            <p translate="no" className="text-xs text-gray-200 mt-1 whitespace-pre-line leading-relaxed break-words">
              {isReply && c.replyToUsername && c.replyToUsername !== c.username && (
                <span onClick={() => openProfile(c.replyToUserId)} className="text-noob font-semibold mr-1 cursor-pointer hover:underline">@{c.replyToUsername}</span>
              )}
              {linkify(c.text)}
            </p>
            {c.mediaUrl && c.mediaType && <CommentMediaView url={c.mediaUrl} type={c.mediaType} duration={c.mediaDuration} />}
            <button
              type="button"
              onClick={() => setReplyingTo({ topLevelId, username: c.username })}
              className="text-[10px] font-bold text-gray-400 hover:text-white mt-1 cursor-pointer"
            >
              Reply
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1 shrink-0">
          {isPostOwner && !isReply && (
            <button
              onClick={() => handleTogglePin(c.id)}
              className={`p-1 rounded hover:bg-neutral-800 transition-colors ${c.isPinned ? 'text-noob' : 'text-gray-400'}`}
              title={c.isPinned ? 'Unpin comment' : 'Pin comment'}
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && !isBulkMode && (
            <button
              onClick={() => handleDeleteComment(c.id)}
              className="p-1 text-gray-400 hover:text-red-400 rounded hover:bg-neutral-800"
              title="Delete comment"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={() => handleToggleLike(c.id)}
            className={`flex items-center gap-1 text-[11px] p-1 ${c.isLiked ? 'text-red-500' : 'text-gray-400 hover:text-white'}`}
          >
            <Heart className={`w-3.5 h-3.5 ${c.isLiked ? 'fill-current' : ''}`} />
            {c.likesCount > 0 && <span>{c.likesCount}</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div id="comments-sheet-modal" className="cmt-wrap fixed inset-0 z-50" data-noob-sheet="1">
      <div ref={drag.backdropRef} className="cmt-backdrop absolute inset-0 bg-black/45" onClick={drag.closeAnimated} aria-hidden="true" />
      <div
        ref={drag.sheetRef}
        style={box.style}
        data-testid="comments-sheet"
        className="cmt-sheet relative mx-auto w-full max-w-lg bg-zinc-950 border border-neutral-800 rounded-t-3xl flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Header: the grey bar and this row are the handle (drag down to close) */}
        <SheetGrip drag={drag} alwaysBar>
        <div className="flex items-center justify-between px-4 pb-3 sm:pt-3 border-b border-neutral-800">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-white tracking-tight">Comments</h3>
            <span className="text-xs text-gray-400" data-testid="comments-count">({Math.max(0, (total ?? comments.length) + countDelta)})</span>
          </div>

          <div className="flex items-center gap-2">
            {isPostOwner && comments.length > 0 && (
              <button
                onClick={() => setIsBulkMode(!isBulkMode)}
                className={`text-xs font-semibold px-2 py-1 rounded transition-colors ${
                  isBulkMode ? 'bg-noob text-black' : 'text-gray-400 hover:text-white'
                }`}
              >
                {isBulkMode ? 'Cancel' : 'Bulk Manage'}
              </button>
            )}
            <button
              onClick={drag.closeAnimated}
              aria-label="Close"
              className={`${CLOSE_X_CLASS} text-gray-400 hover:text-white p-1 rounded-full hover:bg-neutral-800`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        </SheetGrip>

        {/* Bulk Action Bar */}
        {isBulkMode && (
          <div className="bg-neutral-900 px-4 py-2 flex items-center justify-between border-b border-neutral-800 text-xs">
            <span className="text-gray-300 font-medium">
              {selectedCommentIds.length} comments selected
            </span>
            <button
              disabled={selectedCommentIds.length === 0}
              onClick={handleBulkDelete}
              className="flex items-center gap-1.5 px-3 py-1 bg-red-500/20 text-red-400 border border-red-500/40 rounded-lg hover:bg-red-500 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete Selected
            </button>
          </div>
        )}

        {/* Comments List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-1">
          {loading ? (
            <div className="text-center py-8 text-xs text-gray-500" data-testid="comments-loading">Loading comments...</div>
          ) : loadError ? (
            <div className="text-center py-8 text-xs text-gray-400" role="alert" data-testid="comments-error">
              <p className="mb-2">The comments could not be loaded.</p>
              <button type="button" onClick={loadComments} className="px-3 py-1.5 rounded-full bg-neutral-800 text-white font-bold cursor-pointer" data-testid="comments-retry">Try again</button>
            </div>
          ) : sortedTopLevel.length === 0 ? (
            <EmptyState compact icon={<MessageCircle />} title="No comments yet" text="Start the conversation!" testId="comments-empty" />
          ) : (
            sortedTopLevel.map((c, rowIndex) => {
              const replies = repliesOf(c.id);
              const isExpanded = expandedThreads.includes(c.id);
              return (
                <div key={c.id} className="py-1.5 cmt-row" style={{ animationDelay: `${Math.min(rowIndex, 8) * 28}ms` }}>
                  <CommentRow c={c} />
                  {replies.length > 0 && (
                    <div className="ml-8 mt-1">
                      <button
                        type="button"
                        onClick={() => toggleThread(c.id)}
                        className="flex items-center gap-1 text-[10px] font-bold text-gray-400 hover:text-white cursor-pointer mb-1"
                      >
                        <CornerDownRight className="w-3 h-3" />
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        {isExpanded ? 'Hide' : 'View'} {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
                      </button>
                      {isExpanded && (
                        <div className="space-y-1.5">
                          {replies.map((r) => (
                            <CommentRow key={r.id} c={r} isReply />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
          {!loading && (hasMore || moreError) && (
            <button
              type="button"
              data-testid="comments-load-more"
              onClick={loadMore}
              disabled={loadingMore}
              className="w-full py-2.5 text-xs font-bold text-gray-300 hover:text-white cursor-pointer disabled:opacity-50"
            >
              {loadingMore ? 'Loading...' : moreError || 'Load more comments'}
            </button>
          )}
        </div>

        {/* Input Form with Line Breaks Support */}
        <form
          onSubmit={handleSendComment}
          className="p-3 bg-neutral-900 border-t border-neutral-800"
        >
          {commentError && (
            <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-400">
              {commentError}
            </div>
          )}
          {replyingTo && (
            <div className="flex items-center justify-between mb-2 px-1">
              <span className="text-[11px] text-gray-400">
                Replying to <span className="text-noob font-semibold">@{replyingTo.username}</span>
              </span>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="text-[11px] text-gray-500 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
          {attachment && <CommentAttachmentPreview attachment={attachment} onRemove={() => setAttachment(null)} />}
          <div className="mb-2">
            <CommentMediaComposer onAttachmentChange={setAttachment} onInsertEmoji={(emoji) => setInputText((prev) => prev + emoji)} />
          </div>
          <div className="flex items-center gap-2">
            <img
              src={currentUser.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80'}
              alt={currentUser.username}
              className="w-8 h-8 rounded-full object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="flex-1 flex items-center bg-black rounded-xl border border-neutral-700 px-3 py-1.5 focus-within:border-noob">
              <textarea
                rows={1}
                placeholder={replyingTo ? `Reply to @${replyingTo.username}...` : 'Add a comment...'}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendComment(e);
                  }
                }}
                className="w-full bg-transparent text-xs text-white placeholder-gray-400 focus:outline-none resize-none"
              />
            </div>
            <button
              type="submit"
              disabled={!inputText.trim() && !attachment}
              className="px-3.5 py-2 bg-noob text-black font-bold text-xs rounded-xl disabled:opacity-40 hover:scale-105 transition-transform cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
