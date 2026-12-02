export interface StatusNote {
  text: string;
  musicTrack?: string;
  location?: string;
  prompt?: string;
  createdAt: string;
  createdAtTimestamp?: number;
  expiresAt?: number;
}

export type AccountType = 'public' | 'private' | 'business';

export interface User {
  id: string;
  username: string;
  displayName: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  countryCode?: string;
  mobileNumber?: string;
  dateOfBirth?: string;
  // Write-only: accepted by PUT /api/users/me to change the password, but
  // the server strips it (sanitizeUser) before a User object is ever sent
  // back down to a client — never populated when reading a user.
  password?: string;
  avatar: string;
  isLiveAvatar?: boolean;
  // Set only when isLiveAvatar is a real uploaded video (not a curated GIF/WebP preset) — `avatar` is
  // that video's poster frame, this is the matching clip to actually play. See AvatarMedia.
  liveAvatarVideoUrl?: string;
  bio: string;
  accountType: AccountType;
  agreedToTerms?: boolean;
  website?: string;
  city?: string;
  gender?: string;
  pronouns?: string;
  socialLinks?: {
    instagram?: string;
    twitter?: string;
    discord?: string;
    youtube?: string;
    github?: string;
    spotify?: string;
    tiktok?: string;
    /** the look of the profile cover: "g:<n>" a colour set, "c:#rrggbb" one colour, "i:<file key>" a photo */
    cover?: string;
  };
  interests?: string[];
  externalLinks?: { title: string; url: string }[];
  customLinks?: { title: string; url: string }[];
  businessEmail?: string;
  businessPhone?: string;
  businessAddress?: string;
  businessCategory?: string;
  businessAddresses?: string[];
  crossProfiles?: string[];
  isVerified: boolean;
  verificationTier?: 'standard' | 'plus' | 'premium' | 'max';
  proTier?: string;
  proBilling?: 'monthly' | 'yearly';
  proAutoRenew?: boolean;
  proRenewsAt?: string;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  noobPoints?: number;
  hasLiveLounge?: boolean;
  noobTransactions?: NoobTransaction[];
  purchasedItemIds?: string[];
  gamesWonCount?: number;
  gamesPlayedCount?: number;
  isAi?: boolean;
  isBusiness: boolean;
  isFollowing?: boolean;
  isFollower?: boolean;
  followingIds?: string[];
  followers?: string[];
  isFollowRequested?: boolean;
  followRequests?: {
    userId: string;
    username: string;
    displayName: string;
    avatar: string;
    requestedAt: string;
  }[];
  isCloseFriend?: boolean;
  isRestricted?: boolean;
  isBlocked?: boolean;
  blockedUserIds?: string[];
  hideStoryFrom?: boolean;
  highlights?: { id: string; title: string; coverUrl: string; storyIds: string[] }[];
  statusNote?: StatusNote;
  isAdmin?: boolean;
  // What the main administrator has allowed this person to do in the Admin Control Panel (see adminAccess.ts). Empty for most people.
  adminPermissions?: string[];
  // Shown to administrators in the accounts list: this account is an administrator of some kind.
  isStaff?: boolean;
  // People this account has hidden its profile from (only present on your own record).
  hiddenFromIds?: string[];
  isSuspended?: boolean;
  suspendedReason?: string;
  // Last known IP address (captured at signup, refreshed on every login) —
  // admin-only: sanitizePublicUser strips this before any other user can
  // ever see it.
  ipAddress?: string;
  // When this account was last seen active, and whether that was the installed app or a web
  // browser — admin-only, same visibility as ipAddress. Persists after they go offline (unlike the
  // live Presence-based online/offline status, which only ever reflects a connection right now).
  lastSeenAt?: string;
  lastSeenPlatform?: 'app' | 'pwa' | 'web';
  // what the administrator sees about the device and the place (see the Terms): the system, the battery level, the city typed at sign-up and the approximate place of the connection
  deviceOs?: string | null;
  deviceBattery?: number | null;
  deviceCharging?: boolean | null;
  deviceInfoAt?: string | null;
  signupCity?: string | null;
  approxCity?: string | null;
  approxRegion?: string | null;
  approxCountry?: string | null;
  // Admin-only: has this person switched notifications on (a saved push registration exists), when that was last confirmed, and
  // roughly what kind of phone / browser it is. The registration itself never leaves the server.
  pushEnabled?: boolean;
  pushUpdatedAt?: string;
  pushKind?: 'chrome' | 'apple' | 'firefox' | 'edge' | 'other';
  // Web Push subscription (browser-issued, opaque to the app) — set once
  // the user grants push permission and subscribes; also stripped by
  // sanitizePublicUser.
  pushSubscription?: any;
  // FCM device tokens (native Android app only, via @capacitor/push-notifications)
  // — a user can have several if they've installed the app on multiple devices.
  pushTokens?: string[];
  privacySettings: {
    hideTaggedPhotos: boolean;
    blockedWords: string[];
    hiddenStoryUsernames?: string[];
    // Private accounts only: auto-accept anyone who requests to follow, without following them
    // back (that stays a separate, manual action either way).
    autoAcceptFollowRequests?: boolean;
  };
}

export type NotificationType =
  | 'invite_reward'
  | 'new_device_login'
  | 'noob_draw_ready'
  | 'admin_broadcast'
  | 'admin_direct'
  | 'story_reminder'
  | 'new_follower'
  | 'follow_request_accepted'
  | 'follow_request_received'
  | 'post_like'
  | 'post_comment'
  | 'mention'
  | 'music_share'
  | 'game_challenge'
  | 'points_transfer'
  | 'points_earned'
  | 'points_removed'
  | 'birthday_wish'
  | 'birthday_follower_alert'
  | 'new_message'
  | 'screenshot_alert'
  | 'store_order'
  | 'call_started'
  | 'live_lounge_invite'
  | 'live_lounge_meeting'
  | 'ai_feedback_reply'
  | 'suggestion_reply'
  | 'suggested_user'
  | 'system';

export interface AppNotification {
  id: string;
  type: NotificationType;
  actorId?: string;
  actorUsername?: string;
  actorDisplayName?: string;
  actorAvatar?: string;
  senderId?: string;
  senderUsername?: string;
  senderDisplayName?: string;
  senderAvatar?: string;
  senderIsVerified?: boolean;
  targetUserId?: string; // 'all' or specific user id/username
  targetUsername?: string;
  title?: string;
  message?: string;
  text?: string;
  detail?: string;
  targetId?: string;
  time?: string;
  timestamp?: number;
  createdAt?: string;
  isRead?: boolean;
  actionStatus?: 'pending' | 'accepted' | 'declined';
  scratchCardId?: string;
  /** a like / comment on a poll ('poll') or an anonymous thought ('anon'): the one it is about */
  mixKind?: 'anon' | 'poll';
  mixId?: string;
  chatId?: string;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  genre: string;
  audioUrl: string;
  coverUrl: string;
  duration?: string;
  uploaderId: string;
  uploaderUsername: string;
  uploaderAvatar?: string;
  likesCount: number;
  playsCount: number;
  isLiked?: boolean;
  createdAt: string;
}

export interface GameInvite {
  id: string;
  gameId: string;
  gameTitle: string;
  fromUserId: string;
  fromUsername: string;
  fromAvatar: string;
  toUserId: string;
  toUsername: string;
  status: 'pending' | 'accepted' | 'declined' | 'completed';
  roomCode: string;
  createdAt: string;
}

export interface NoobTransaction {
  id: string;
  amount: number;
  reason: string;
  timestamp: string;
  balanceAfter: number;
}

export interface ShopItem {
  id: string;
  name: string;
  type: 'sticker' | 'gif' | 'emoji';
  content: string;
  assetUrl?: string;
  price: number;
  category: string;
}

// NOOB Shop (physical-goods store: admin-added products, real-world
// delivery/pickup) — distinct from ShopItem above, which is the unrelated
// points-redemption sticker/GIF/emoji catalog.
export interface StoreProductMedia {
  type: 'photo' | 'video';
  url: string;
}

// A kind of choice a product comes in ("Colour": Red, Blue) — up to 3 per product.
export interface StoreProductOption {
  name: string;
  values: string[];
}

// One buyable version of a product (Red / Small) with its own stock. `key` looks like "Colour=Red|Size=S".
export interface StoreProductVariant {
  key: string;
  options: Record<string, string>;
  stock: number;
}

export interface StoreProduct {
  id: string;
  // The product's name (shown on the shop shelf). Empty for products made before names existed — use `title` for display.
  name: string;
  // What to show as the name: the name, or the first line of the description for older products.
  title: string;
  price: number;
  description: string;
  media: StoreProductMedia[];
  // Worked out by the database: any version in stock, or stock above 0, or (when nothing is counted) the plain In-Stock switch.
  inStock: boolean;
  // How many are in stock. null = not counted (the plain In-Stock switch is used). Ignored when the product has versions.
  stock: number | null;
  options: StoreProductOption[];
  variants: StoreProductVariant[];
  // Free-text grouping (e.g. "food_stall") so a dedicated storefront can show just its own
  // products out of the one shared catalog — unset for ordinary Shop NOOB products.
  category?: string | null;
  createdAt: string;
  updatedAt?: string | null;
}

// Contact details and address saved for the shop ("account details"). Every field is text; empty means not given.
export interface ShopDetails {
  fullName: string;
  phone: string;
  altPhone: string;
  email: string;
  addressLine1: string;
  addressLine2: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  deliveryNotes: string;
  // the exact spot the customer pinned on the map (both, or neither)
  lat?: number | null;
  lng?: number | null;
}

// One saved delivery address in the person's address book (only they can ever see it).
export interface ShopAddress {
  id: string;
  label: string; // "Home", "Work"... (may be empty)
  isDefault: boolean;
  fullName: string;
  phone: string;
  altPhone: string;
  addressLine1: string;
  addressLine2: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  deliveryNotes: string;
  // the exact spot the customer pinned on the map (both, or neither)
  lat?: number | null;
  lng?: number | null;
  updatedAt?: string;
}

export type StoreOrderStatus = 'placed' | 'confirmed' | 'ready' | 'completed' | 'cancelled';

export interface StoreOrderItem {
  productId: string | null;
  name: string;
  variantKey: string | null;
  variantLabel: string | null;
  unitPrice: number;
  quantity: number;
  image?: string | null;
}

export interface StoreOrder {
  id: string;
  orderNo: number;
  status: StoreOrderStatus;
  deliveryMethod: 'pickup' | 'delivery';
  paymentMethod: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  note: string;
  contact: Partial<ShopDetails>;
  items: StoreOrderItem[];
  cancelledBy?: 'customer' | 'shop' | null;
  cancelReason?: string | null;
  statusHistory: { status: StoreOrderStatus; at: string; by: 'customer' | 'shop' }[];
  createdAt: string;
  updatedAt: string;
  // only when the shop owner looks at orders
  customer?: { id: string; username: string; displayName?: string; avatar?: string } | null;
}

// What the admin sends when adding or editing a product.
export interface StoreProductInput {
  name?: string;
  price: number;
  description: string;
  media: StoreProductMedia[];
  inStock: boolean;
  stock?: number | null;
  options?: StoreProductOption[];
  variants?: { options: Record<string, string>; stock: number }[];
}

export interface PostSlide {
  id: string;
  mediaUrl: string;
  objectKey?: string;
  mediaType: 'image' | 'video' | 'code';
  caption?: string;
  filter?: string;
  // Point-based people tags (up to 68) — a pin at (x, y) on this slide, distinct from the
  // post-level single "collaborator" tag (Post.taggedUsers). Was previously typed as string[]
  // but never populated by any UI, so safe to give it the richer shape point-tagging needs.
  taggedUsers?: { userId: string; username: string; displayName?: string; avatar?: string; x: number; y: number }[];
  productTags?: { id: string; name: string; price: string; link: string }[];
  // Same draggable/resizable/rotatable layer system as Story.stickers (text, emoji/GIF stickers,
  // mentions, hashtags, links, location — no per-slide backend for poll/questions, so those two
  // Story-only sticker types are never created here even though the shared type allows them).
  stickers?: Story['stickers'];
}

export interface PostComment {
  id: string;
  postId: string;
  reelId?: string;
  userId: string;
  username: string;
  userAvatar: string;
  authorIsLiveAvatar?: boolean;
  authorLiveAvatarVideoUrl?: string;
  isVerified?: boolean;
  text: string;
  createdAt: string;
  likesCount: number;
  isLiked?: boolean;
  isPinned?: boolean;
  // One optional attachment per comment — a photo/video/voice note the person recorded or picked,
  // or a GIF/sticker they chose from the panel. Never more than one; text and an attachment can
  // both be set on the same comment.
  mediaUrl?: string;
  mediaType?: 'image' | 'video' | 'voice' | 'gif' | 'sticker';
  mediaDuration?: string;
  // Replies: parentId is set on a reply, always pointing at the top-level comment (threads are
  // flattened to one level — replying to a reply attaches to ITS parent, like Instagram).
  // replyToUsername is who a reply is actually answering, which may be a repliers rather than the
  // top-level comment's own author.
  parentId?: string;
  replyToUserId?: string;
  replyToUsername?: string;
}

export interface Post {
  id: string;
  userId: string;
  username: string;
  displayName?: string;
  userAvatar: string;
  authorIsLiveAvatar?: boolean;
  authorLiveAvatarVideoUrl?: string;
  isVerified: boolean;
  caption: string;
  location?: string;
  createdAt: string;
  slides: PostSlide[];
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  savesCount: number;
  isLiked: boolean;
  isSaved: boolean;
  isDisliked: boolean;
  // Only ever populated for the main admin — the real number is never sent to anyone else,
  // not even the post's own owner (see toggle_post_dislike / post_json server-side).
  dislikesCount?: number | null;
  isPinnedToProfile?: boolean;
  isArchived?: boolean;
  isCommentsDisabled?: boolean;
  isLikeCountHidden?: boolean;
  isSponsored?: boolean;
  isCollab?: boolean;
  collabUsername?: string;
  collabUserAvatar?: string;
  collabUserDisplayName?: string;
  taggedUsers?: { userId?: string; username: string; displayName?: string; avatar?: string }[];
  hasAiLabel?: boolean;
  /** why the AI label is on: the person said so ('creator') or NOOB found a made-with-AI marker in the file ('detected') */
  aiSource?: 'creator' | 'detected';
  hashtags: string[];
  // Was a plain string, never actually populated by the DB (posts.audio_track is jsonb and always
  // this richer shape) — fixed to match, since nothing read the stale string type.
  audioTrack?: { title: string; artist?: string; coverUrl?: string; audioUrl?: string; trackId?: string };
  category?: 'robotics' | 'code' | 'cad' | 'gaming' | 'fashion' | 'art' | 'tech' | 'others';
  textBgStyle?: string;
  webLink?: string; // For verified links in posts
  scheduledFor?: string;
}

export interface Story {
  /** only used when publishing: the "AI info" label (see content_ai_label_set) */
  hasAiLabel?: boolean;
  aiSource?: 'creator' | 'detected';
  id: string;
  userId: string;
  username: string;
  userAvatar: string;
  authorIsLiveAvatar?: boolean;
  authorLiveAvatarVideoUrl?: string;
  isVerified: boolean;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  durationSeconds: number;
  createdAt: string;
  expiresAt: string;
  isCloseFriendsOnly: boolean;
  isViewed: boolean;
  viewedBy?: string[];
  isLiked?: boolean;
  likesCount?: number;
  filter?: string;
  stickers?: {
    type: 'poll' | 'quiz' | 'slider' | 'countdown' | 'add_yours' | 'location' | 'weather' | 'mention' | 'music' | 'text' | 'sticker' | 'hashtag' | 'link' | 'draw' | 'question' | 'anon_messages' | 'effect';
    data: any;
    x: number; // percentage, center-anchored
    y: number;
    width?: number; // percentage of canvas width — layer size, used by draggable/resizable stickers
    rotation?: number; // degrees
  }[];
  comments?: {
    id: string;
    username: string;
    userAvatar: string;
    text: string;
    createdAt: string;
  }[];
}

export interface HighlightStoryItem {
  id: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  stickers?: Story['stickers'];
  createdAt: string;
}

export interface StoryHighlight {
  id: string;
  title: string;
  coverUrl: string;
  dayKey: string;
  // Full, self-contained snapshots — a highlight keeps working even after the original
  // `Story` rows it was built from expire and are deleted. See the 22 Sep story/highlight
  // redesign (auto-created per calendar day, no manual "add to highlight" step anymore).
  items: HighlightStoryItem[];
  // true = created directly from the profile (see manual-highlights migration), false = auto-built
  // from a day's stories. Both kinds can be renamed and have items added/removed at any time;
  // an auto highlight's items also stay in sync with posting/deleting the actual story.
  isManual: boolean;
}

export interface Reel {
  /** only used when publishing: the "AI info" label (see content_ai_label_set) */
  hasAiLabel?: boolean;
  aiSource?: 'creator' | 'detected';
  id: string;
  userId: string;
  username: string;
  userAvatar: string;
  authorIsLiveAvatar?: boolean;
  authorLiveAvatarVideoUrl?: string;
  thumbnailUrl?: string;
  isVerified: boolean;
  videoUrl: string;
  caption: string;
  audioTrack: {
    title: string;
    artist: string;
    coverUrl?: string;
    audioUrl?: string;
    trackId?: string;
  };
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  savesCount: number;
  viewsCount: number;
  isLiked: boolean;
  isSaved: boolean;
  isFollowing: boolean;
  hashtags: string[];
  createdAt: string;
  durationSeconds: number;
  webLink?: string;
  isTrialReel?: boolean;
  aiTranslationAvailable?: boolean;
  isCollab?: boolean;
  collabUsername?: string;
  collabUserAvatar?: string;
  collabUserDisplayName?: string;
  taggedUsers?: { userId?: string; username: string; displayName?: string; avatar?: string }[];
  category?: string;
  isCommentsDisabled?: boolean;
  isLikeCountHidden?: boolean;
}

// A long-form, YouTube-style upload (up to 5 hours) — shown only on the Home video feed, never mixed
// into Reels. Deliberately minimal next to Reel: no audio track, hashtags, collab or tagging fields.
export interface LongVideo {
  id: string;
  userId: string;
  username: string;
  userAvatar: string;
  isVerified: boolean;
  videoUrl: string;
  thumbnailUrl?: string;
  title: string;
  description: string;
  durationSeconds: number;
  likesCount: number;
  viewsCount: number;
  commentsCount: number;
  savesCount: number;
  isCommentsDisabled: boolean;
  isLikeCountHidden: boolean;
  isLiked: boolean;
  isSaved: boolean;
  createdAt: string;
  /** Only in the watch history: when this person last watched it. */
  watchedAt?: string;
  /** Lower-quality copies of the video (480p, 240p ...), when the person who posted it has made them. */
  renditions?: Array<{ height: number; url: string; bytes: number }>;
}

// Something the NOOB admin pinned to the top of the Feed page: a post, a reel or a video.
export interface PinnedFeedItem {
  kind: 'post' | 'reel' | 'video';
  itemId: string;
  pinnedAt: string;
  post?: Post;
  reel?: Reel;
  video?: LongVideo;
}

export interface LongVideoPlaylist {
  id: string;
  name: string;
  videosCount: number;
  createdAt: string;
  coverThumbnail?: string;
}

export type NoobRoomActivityType = 'guess_song' | 'meme_battle' | 'mini_game' | 'truth_or_dare';

export interface NoobRoom {
  id: string;
  name: string;
  category: string;
  description: string;
  activityType: NoobRoomActivityType | null;
  participantCount: number;
  host: { id: string; username: string; avatar: string } | null;
  createdAt: string;
}

export interface NoobRoomParticipant {
  userId: string;
  username: string;
  avatar: string;
}

export interface SongGuessRound {
  roundNumber: number;
  options: string[];
  phaseEndsAt: string;
  myAnswer: { chosenIndex: number; isCorrect: boolean } | null;
  clipUrl: string | null;
  youtubeVideoId: string | null;
  clipStartSeconds: number;
  clipLengthSeconds: number;
  revealedTitle: string | null;
  revealedArtist: string | null;
  myScore: number;
  tracksReady: boolean;
}

export interface SongGuessLeaderboardEntry {
  userId: string;
  username: string;
  avatar: string;
  isVerified: boolean;
  points: number;
}

export interface NoobRoomChatMessage {
  id: string;
  roomId: string;
  text: string;
  mediaUrl?: string | null;
  mediaType?: 'image' | 'video' | 'gif' | 'sticker' | null;
  createdAt: string;
  sender: { id: string; username: string; displayName?: string; avatar: string };
}

export interface DailyChallenge {
  challengeDate: string;
  prompt: string;
  hasSubmitted: boolean;
  myVoteEntryId?: string;
}

export interface DailyChallengeEntry {
  id: string;
  userId: string;
  username: string;
  userAvatar: string;
  isVerified: boolean;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string;
  votesCount: number;
  createdAt: string;
}

export interface DailyChampion {
  challengeDate: string;
  userId: string;
  username: string;
  userAvatar: string;
  isVerified: boolean;
  votesCount: number;
  prompt: string;
  // 1st, 2nd and 3rd of that day (older days only have the winner)
  podium?: { rank: number; userId: string; username: string; userAvatar: string; isVerified: boolean; votesCount: number }[];
}

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  senderUsername?: string;
  senderDisplayName?: string;
  senderAvatar?: string;
  text: string;
  translatedText?: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video' | 'audio' | 'code' | 'game_invite' | 'sticker';
  audioDuration?: string;
  // A picture / video / voice note that is end-to-end locked: `key` is where the LOCKED file is stored, `desc` holds its own key and details. The opened file is
  // never part of the message (it lives only in memory while the chat is open), so nothing readable is ever saved with the message.
  sealed?: { key: string; desc: import('./e2ee/media.ts').SealedMedia };
  createdAt: string;
  isEdited?: boolean;
  isPinned?: boolean;
  isDisappearing?: boolean;
  isViewed?: boolean;
  reactions?: { emoji: string; count: number; users: string[] }[];
  sharedTrack?: { title: string; artist: string; coverUrl?: string; audioUrl?: string };
  // Send-time only: which account to share — the server looks the account up itself and builds
  // `sharedProfile` below from the real row, rather than trusting a client-supplied name/avatar.
  sharedProfileUserId?: string;
  sharedProfile?: { userId: string; username: string; displayName?: string; avatar?: string; isVerified?: boolean };
  // Send-time only: which post/reel to share — the server looks it up itself and builds
  // `sharedPost` below from the real row, rather than trusting a client-supplied caption/thumbnail.
  sharedPostId?: string;
  sharedPostType?: 'post' | 'reel' | 'video';
  sharedPost?: {
    type: 'post' | 'reel' | 'video';
    id: string;
    authorUsername: string;
    authorAvatar?: string;
    authorIsVerified?: boolean;
    caption?: string;
    thumbnailUrl?: string;
    thumbnailMediaType?: string;
  };
  gameInvite?: {
    gameId: string;
    gameTitle: string;
    fromUsername: string;
    fromAvatar: string;
    roomCode: string;
  };
  replyTo?: {
    messageId: string;
    senderUsername?: string;
    textPreview: string;
  };
  status?: 'sent' | 'delivered' | 'read';
  scheduledAt?: string;
  // end-to-end encryption: true when the message was locked on the sender's device; "locked" is set when it can not be opened on this one
  encrypted?: boolean;
  locked?: 'no-key' | 'unverified-sender' | 'damaged';
}

export interface ChatConversation {
  id: string;
  participants: User[];
  isGroup: boolean;
  groupName?: string;
  name?: string;
  avatar?: string;
  creatorId?: string;
  adminIds?: string[];
  isGlobalDefault?: boolean;
  // Group setting: when true only the group's admins can send messages (everyone else sees a notice instead of the message box).
  onlyAdminsCanSend?: boolean;
  description?: string;
  isAi?: boolean;
  // true when every member currently has an active device key (the Global Lounge and the AI chat are
  // never encryptable). Shown as a plain "encrypted" / "not encrypted" tag, in the chat list and in
  // the open chat's own header — it never claims a chat is locked when it is not.
  isEncryptable?: boolean;
  isEnded?: boolean;
  endedAt?: string;
  review?: {
    rating: number;
    feedback?: string;
    createdAt: string;
  };
  lastMessage?: Message;
  unreadCount: number;
  isPinned: boolean;
  isMuted: boolean;
  themeColor: string;
  vanishMode: boolean;
  customNickname?: string;
  readReceiptsEnabled: boolean;
  createdAt: string;
}

export interface SavedCollection {
  id: string;
  name: string;
  coverImage?: string;
  coverUrl?: string;
  postIds?: string[];
  posts?: Post[];
  postsCount?: number;
  isCollaborative: boolean;
  collaboratorUsernames?: string[];
  isPrivate?: boolean;
}

export interface GameLeaderboardEntry {
  id?: string;
  userId?: string;
  username: string;
  avatar: string;
  score: number;
  noobsPoints?: number;
  date?: string;
}

export interface GameScore {
  id: string;
  gameId: string;
  gameTitle: string;
  username: string;
  userAvatar: string;
  score: number;
  noobsPoints: number;
  date: string;
}

export interface ProfessionalInsights {
  accountsReached: number;
  accountsEngaged: number;
  totalFollowers: number;
  profileActivity: number;
  skipRate: number;
  shareRate: number;
  likeRate: number;
  saveRate: number;
  repostRate: number;
  commentRate: number;
  reachHistory: { date: string; value: number }[];
  audienceDemographics: { category: string; percentage: number }[];
}

export interface AppSettings {
  darkMode: boolean;
  biometricLockEnabled: boolean;
  biometricLocked: boolean;
  e2eEncryptionEnabled: boolean;
  offlineMode: boolean;
  hideLikeCountsGlobal: boolean;
  pushNotifications: {
    messages: boolean;
    postsFromFriends: boolean;
    storyUpdates: boolean;
    liveRooms: boolean;
  };
  teenAccountSafety: {
    enabled: boolean;
    dailyLimitMinutes: number;
    nightModeBlockActive: boolean;
  };
  hiddenWords: string[];
  sensitiveContentFilter: 'standard' | 'less' | 'more';
  syncStatus: {
    lastSynced: string;
    syncedDevicesCount: number;
    activeSessions: { id: string; device: string; location: string; lastActive: string }[];
  };
  // NOOB Shop: admin-controlled kill switch for checkout, and the flat
  // delivery charge applied when a buyer picks Delivery over Pickup.
  storeEnabled: boolean;
  storeDeliveryFee: number;
  // The shop owner's own UPI VPA (e.g. "name@okhdfcbank") — shown to a buyer who picks UPI at
  // checkout so they can pay it directly from their own UPI app. Empty/unset hides the UPI option.
  storeUpiId?: string;
  // NOOB Food Stall: its own pair of switches, independent of storeEnabled/the general Shop NOOB.
  // foodStallVisible controls whether anyone even sees the entry point (home banner + ☰ menu);
  // foodStallEnabled controls whether its own checkout is accepting orders. Both start off.
  foodStallVisible?: boolean;
  foodStallEnabled?: boolean;
  // Shows the entry point but hides the real menu/price/ordering details behind a plain
  // "Coming Soon" badge with nothing to tap — a middle ground between invisible and fully live.
  foodStallComingSoon?: boolean;
}

