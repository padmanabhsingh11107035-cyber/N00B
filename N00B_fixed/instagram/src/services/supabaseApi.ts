// The Supabase-backed versions of the app's server calls (phase 1: accounts, profiles, follows,
// posts, likes, comments, notifications, settings, media upload).
//
// Every function keeps the exact name, arguments and return shape of the old Express version in
// api.ts, so no screen has to change. The old server's rules now live in the database (see
// supabase/migrations); this file only translates between the screens and those database functions.
import type { PinnedFeedItem, Post, User, StatusNote, AppSettings, AppNotification, Story, Reel, LongVideo, LongVideoPlaylist, DailyChallenge, DailyChallengeEntry, DailyChampion, StoryHighlight, SavedCollection, MusicTrack, Message, ChatConversation, GameLeaderboardEntry, ShopItem, StoreProduct, StoreProductMedia, StoreProductInput, StoreOrder, ShopDetails, ShopAddress, ProfessionalInsights, NoobRoom, NoobRoomParticipant, NoobRoomChatMessage, SongGuessRound, SongGuessLeaderboardEntry } from '../types';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { INITIAL_SETTINGS } from '../data/mockData';
import { compressMedia } from '../utils/mediaCompressor';
import { effectiveMaxSide, videoMaxStep } from '../utils/uploadSavings';
import { clearFeedCache } from '../utils/feedCache';
import { wipeChatCaches } from '../utils/chatCache';
import { AD_MAX_PHOTOS, pagesOf, type ActiveAd, type AdApplication, type AdMediaKind, type AdminAdRow, type AdPage, type AdWhere } from '../utils/ads';
import { uploadWithRetry } from '../utils/xhrUpload';
import { factsOf } from '../utils/videoTranscode';
import { MAX_UPLOAD_BYTES } from '../utils/videoPlan';
import { storageRefusal } from '../utils/storageRoom';
import type { UploadOptions } from '../utils/uploadProgress';
import { uploadImageSettings } from '../utils/devicePrefs';
import { classifySession, type SessionStatus } from '../utils/sessionWatch';
import { recordDiag } from './authDiag';
import { probeService } from './serviceHealth';
import { markAskSource } from '../utils/signupSource';
import { dueNow, readApproxPlace, readDeviceInfo } from '../utils/deviceInfo';
import { preciseFix } from '../utils/preciseLocation';
import { mediaOrigin, isNativeApp } from '../utils/siteUrl';
import { configureAuthedMedia } from './authedMedia';
import { oauthRedirectTo, openNativeAuthPage } from './nativeAuth';
import { cleanLanguageCode } from '../i18n/languages.ts';
import { settingsRefusedMessage } from '../components/Store/shopOpen';
import { getLanguage } from '../i18n/engine.ts';
import { supabase, tabSessions, resolveMedia, toStoredMedia, MEDIA_BUCKET, createIsolatedClient } from './supabase';
import type { DrawState, DrawSpinResult } from '../utils/noobDraw';
import type { TeamMember, MyTeamApplication, TeamAdminState, TeamApplicationRow, ApplicationStatus } from '../utils/ourTeam';
import { isTeamPhotoKey } from '../utils/ourTeam';
import { createE2ee, isMissingFunction } from '../e2ee/service.ts';
import { deviceLabel } from '../e2ee/label.ts';
import { bindMessages } from '../e2ee/messages.ts';
import { openBlob, sealBlob, SealedMediaError, SEAL_CHUNK, SEAL_TAG, type SealedMedia } from '../e2ee/media.ts';
import { browserKeyStore } from '../e2ee/keyring.ts';
import { markSeen, mergeSeen } from '../utils/seenContent';
import { getDeviceId, getDeviceModel } from '../utils/deviceId';
import { clearResume } from '../utils/pageResume';
import type { StoryTraySuggestion } from '../utils/storyTray';

// ----------------------------------------------------------------------------- plumbing

class ApiError extends Error {
  code?: string;
  details?: string;
  constructor(message: string, code?: string, details?: string) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

async function rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new ApiError(error.message, error.code, error.details);
  return data as T;
}

/** A protected admin action (balance change, suspension): when the database says "confirm your password", ask once, then try again. */
async function rpcProtected<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  try { return await rpc<T>(fn, args); } catch (err) {
    if (!(err instanceof ApiError) || !/REAUTH_REQUIRED/.test(err.message)) throw err;
    const { requestAdminPassword } = await import('../components/Common/AdminReauthSheet');
    if (!(await requestAdminPassword())) throw new ApiError('Cancelled: the password was not confirmed.', 'P0001');
    return await rpc<T>(fn, args);
  }
}
export async function adminReauthConfirm(password: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('admin_reauth_confirm', { p_password: password }); } catch (err) { return { success: false, error: errorText(err, 'Could not check the password.') }; }
}

// Lists that load a page at a time (comments, music): the number shown first and added by each "Load more" (migration 20261114000012).
export const LIST_PAGE_SIZE = 100;
/** The paged database function is not installed yet (the migration has not been run): the caller falls back to the old, unpaged one. */
const isMissingRpc = (err: unknown) => err instanceof ApiError && (err.code === 'PGRST202' || err.code === '42883' || /could not find the function|does not exist/i.test(err.message));

/** Is this account suspended? (the profile page then shows "This account has been suspended" instead of the person's content) */
export async function isAccountSuspended(userId: string): Promise<boolean> {
  try { return (await rpc<boolean>('is_account_suspended', { p_user: userId })) === true; } catch { return false; }
}

const errorText = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

// Short in-memory cache for comment/likers/viewers lists: the dominant cost of reopening one of
// these (comments sheet, likes/views sheet) is the network round trip, not query time (confirmed
// directly against production: both execute server-side in single-digit milliseconds) — so the
// highest-leverage fix for "this takes a while to appear" is not repeating that round trip every
// time the same list is reopened a few seconds later. Every write that could change a cached list
// invalidates its entry immediately, so a reopen right after liking/commenting always sees the
// real, fresh state rather than a stale cached one.
const shortCache = new Map<string, { at: number; data: any }>();
const CACHE_MS = 20000;
function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = shortCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve(hit.data);
  return fn().then((data) => {
    shortCache.set(key, { at: Date.now(), data });
    return data;
  });
}
function invalidateCache(key: string) {
  shortCache.delete(key);
}

function mapUser<U extends Partial<User> | null | undefined>(u: U): U {
  if (!u) return u;
  const out: any = { ...u, avatar: resolveMedia((u as any).avatar), liveAvatarVideoUrl: (u as any).liveAvatarVideoUrl ? resolveMedia((u as any).liveAvatarVideoUrl) : (u as any).liveAvatarVideoUrl };
  if (Array.isArray(out.followRequests)) {
    out.followRequests = out.followRequests.map((r: any) => ({ ...r, avatar: resolveMedia(r.avatar) }));
  }
  return out;
}

// The song attached to a post / reel: its address works inside the Android app too, and the cover shows.
function mapAudioTrack(a: any): any {
  if (!a || typeof a !== 'object') return a;
  return { ...a, audioUrl: a.audioUrl ? resolveMedia(a.audioUrl) : a.audioUrl, coverUrl: a.coverUrl ? resolveMedia(a.coverUrl) : a.coverUrl };
}
// ...and when saved, the address is kept without the website's name in it ("/media/..."), so a change of address never breaks old posts.
const withoutSiteName = (u?: string): string | undefined => {
  const origin = mediaOrigin();
  return u && origin && u.startsWith(origin + '/media/') ? u.slice(origin.length) : u;
};
function storedAudioTrack(a: any): any {
  if (!a || typeof a !== 'object') return a ?? null;
  return { ...a, audioUrl: withoutSiteName(a.audioUrl), coverUrl: withoutSiteName(a.coverUrl) };
}

function mapPost(p: any): Post {
  return {
    ...p,
    audioTrack: mapAudioTrack(p.audioTrack),
    userAvatar: resolveMedia(p.userAvatar),
    authorLiveAvatarVideoUrl: p.authorLiveAvatarVideoUrl ? resolveMedia(p.authorLiveAvatarVideoUrl) : p.authorLiveAvatarVideoUrl,
    slides: (p.slides || []).map((s: any) => ({ ...s, mediaUrl: resolveMedia(s.mediaUrl) }))
  };
}

const mapPosts = (list: any[] | null | undefined): Post[] => (Array.isArray(list) ? list.map(mapPost) : []);

function mapComment(c: any) {
  return c
    ? {
        ...c,
        userAvatar: resolveMedia(c.userAvatar),
        authorLiveAvatarVideoUrl: c.authorLiveAvatarVideoUrl ? resolveMedia(c.authorLiveAvatarVideoUrl) : c.authorLiveAvatarVideoUrl,
        // gif/sticker URLs are already absolute (Giphy/Noto CDN); resolveMedia passes those through unchanged.
        mediaUrl: c.mediaUrl ? resolveMedia(c.mediaUrl) : c.mediaUrl
      }
    : c;
}

function mapNotification(n: any): AppNotification {
  return {
    ...n,
    senderAvatar: n.senderAvatar ? resolveMedia(n.senderAvatar) : n.senderAvatar,
    actorAvatar: n.actorAvatar ? resolveMedia(n.actorAvatar) : n.actorAvatar
  };
}

async function currentSession() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

// plain chat files are private to their chat: shown only after downloading them with the signed-in person's token (services/authedMedia.ts)
configureAuthedMedia({ token: async () => (await currentSession())?.access_token ?? null, apikey: (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || '', origin: mediaOrigin() });

export async function fetchHealth(): Promise<{ status: string; usersCount?: number }> {
  try {
    const res = await fetch(`${(import.meta.env.VITE_SUPABASE_URL as string) || ''}/auth/v1/health`, {
      headers: { apikey: (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || '' }
    });
    return { status: res.ok ? 'ok' : 'offline' };
  } catch {
    return { status: 'offline' };
  }
}

// ----------------------------------------------------------------------------- authentication

// A photo chosen on the sign-up screen is picked BEFORE the account exists, so there is nobody to
// upload it as yet. It waits here and is uploaded the moment the account is created.
const pendingAvatarFiles = new Map<string, File>();
const pendingAvatarData = new Map<string, string>();
const PENDING_AVATAR_KEY = 'noob.pendingAvatar.';

// A photo that came back as an inline "data:" string (the screens' fallback when an upload fails) is turned
// back into a real file, so it is uploaded properly instead of being stored inside the database.
function dataUriToFile(uri: string, name = 'photo'): File | null {
  const m = /^data:([^;,]+)(;base64)?,([\s\S]*)$/.exec(uri);
  if (!m) return null;
  try {
    const raw = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const ext = (m[1].split('/')[1] || 'bin').split('+')[0].replace('jpeg', 'jpg');
    return new File([bytes], `${name}.${ext}`, { type: m[1] });
  } catch {
    return null;
  }
}

// The profile of the person who just signed in. A slow or sleepy phone connection sometimes answers this first call with nothing (or fails it) although the sign-in itself worked,
// which used to show up as "Authentication failed" or a sign-up that seemed to fail: so it is asked up to three times before giving up.
async function fetchMyUserWithRetry(): Promise<any> {
  let lastErr: unknown = null;
  for (let i = 0; i < 3; i++) {
    try {
      const u = await rpc<any>('get_my_user');
      if (u && u.id) return u;
    } catch (e) { lastErr = e; }
    await new Promise((r) => setTimeout(r, 500 + i * 700));
  }
  if (lastErr) throw lastErr;
  return null;
}

// Before an account is created: a 6-digit code emailed to the address just typed in, proving it's
// really theirs and really reachable. Verifying does not sign anyone in by itself — check_signup /
// handle_new_user on the database side refuse to create the account at all unless this specific
// email was verified in the last 30 minutes, so this can't be skipped by calling signupUser directly.
export async function requestSignupOtp(email: string, turnstileToken?: string): Promise<{ success: boolean; error?: string; notConfigured?: boolean }> {
  const unavailable = 'Could not send a verification code right now. Please try again later.';
  try {
    const { data, error } = await supabase.functions.invoke('recover-account', { body: { action: 'signup-otp-request', email, ...(turnstileToken ? { turnstileToken } : {}) } });
    if (error) {
      let body: any = null;
      try { body = await (error as any)?.context?.json?.(); } catch { /* use the fallback below */ }
      return { success: false, error: body?.error || unavailable, notConfigured: body?.notConfigured === true };
    }
    return { success: !!data?.success, error: data?.success ? undefined : unavailable };
  } catch (err) {
    return { success: false, error: errorText(err, unavailable) };
  }
}

export interface SignupPayload {
  firstName: string;
  lastName?: string;
  username: string;
  displayName?: string;
  email: string;
  countryCode?: string;
  mobileNumber?: string;
  dateOfBirth?: string;
  gender?: string;
  password: string;
  avatar?: string;
  bio?: string;
  accountType?: 'public' | 'private' | 'business';
  businessCategory?: string;
  businessEmail?: string;
  businessPhone?: string;
  businessAddress?: string;
  agreedToTerms: boolean;
  language?: string; // the preferred language chosen on the sign-up form (English when not given)
  city?: string; // the city typed at sign-up (optional: only saved by saveMyLocation after the account exists)
}

// Verifying the code and creating the account used to be two separate round trips (verify, then
// signupUser's own check_signup + auth.signUp) — now the edge function does both once the code is
// right, in the same request, cutting one full network hop off what used to feel like a long
// "Creating account…" wait. The avatar's pending-upload handling (see signupUser below) stays
// client-side either way, since the file itself only ever lives in this tab's memory pre-login.
export async function verifySignupOtp(code: string, payload: SignupPayload): Promise<{ success: boolean; user?: User; error?: string; suspended?: boolean; message?: string; stage?: 'code' | 'form' }> {
  const unavailable = 'Could not verify that code right now. Please try again later.';
  const createdButNotIn = 'Your account was created. Please log in with your User ID and password.';
  try {
    const t0 = performance.now();
    const { avatar, pendingKey } = prepareSignupAvatar(payload.avatar);
    // The server uses the code up and creates the account in the same request. If the answer is then lost (a weak or sleeping phone connection) or the code is tried a second time,
    // the person would be told "wrong code" although the account exists. Signing in with the User ID and password they just typed settles it: it can only succeed for their own new account.
    let signedInId: string | undefined;
    const signInWithPassword = async (): Promise<boolean> => {
      try {
        const email = await rpc<string>('resolve_login_email', { identifier: payload.username });
        const { data: si, error: siErr } = await supabase.auth.signInWithPassword({ email, password: payload.password });
        if (siErr) return false;
        signedInId = si?.user?.id;
        return !!si?.session;
      } catch { return false; }
    };
    let tokenHash = '';
    let viaPassword = false;
    let answer: any = null;
    let failure: { error?: string; suspended?: boolean; message?: string; stage?: 'code' | 'form'; status?: number } | null = null;
    try {
      const { data, error } = await supabase.functions.invoke('recover-account', {
        body: { action: 'signup-otp-verify', email: payload.email, code, signup: { ...payload, avatar, language: cleanLanguageCode(payload.language) } }
      });
      if (error) {
        let body: any = null;
        try { body = await (error as any)?.context?.json?.(); } catch { /* use the fallback below */ }
        failure = { error: body?.error || unavailable, suspended: body?.suspended, message: body?.message, stage: body?.stage, status: (error as any)?.context?.status };
      } else if (!data?.success) {
        failure = { error: data?.error || unavailable, suspended: data?.suspended, message: data?.message, stage: data?.stage };
      } else {
        answer = data;
      }
    } catch (e) {
      failure = { error: errorText(e, unavailable) };   // no answer at all: the request may still have created the account
    }
    if (failure) {
      const uncertain = !failure.suspended && failure.stage !== 'form' && (failure.status === undefined || failure.status >= 500 || /expired|already used/i.test(failure.error || ''));
      if (!(uncertain && (await signInWithPassword()))) return { success: false, ...failure, error: failure.error };
      viaPassword = true;
    } else if (!answer?.tokenHash) {
      if (!(await signInWithPassword())) return { success: false, error: unavailable };
      viaPassword = true;
    } else {
      tokenHash = answer.tokenHash;
    }
    const t1 = performance.now();
    if (!viaPassword) {
      let ok = false;
      for (let i = 0; i < 2 && !ok; i++) {
        const { data: signedIn, error: signInError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
        if (!signInError) { ok = true; signedInId = signedIn?.user?.id; } else await new Promise((r) => setTimeout(r, 700));
      }
      if (!ok && !(await signInWithPassword())) return { success: false, error: createdButNotIn };
    }
    const t2 = performance.now();

    // The account exists and the person is signed in. Only one thing is still needed to show the app: their profile. The profile photo (an upload and a second save),
    // the welcome email and the chat keys finish in the background; until the photo is saved, the phone's own copy of it is shown.
    const preview = pendingKey ? pendingAvatarPreview(pendingKey) : '';
    // the photo is also kept on the phone until it is saved, so a closed app or a lost connection does not lose it (see recoverPendingSignupAvatar)
    if (pendingKey && signedInId) { try { localStorage.setItem(PENDING_AVATAR_KEY + signedInId, pendingAvatarData.get(pendingKey) || ''); } catch { /* storage full or blocked */ } }
    void uploadPendingSignupAvatar(pendingKey, signedInId).then((key) => { if (key && signedInId) announceOwnAvatar(signedInId, resolveMedia(key)); });
    void supabase.functions.invoke('recover-account', { body: { action: 'welcome' } }).catch(() => undefined);
    let user: any;
    try { user = await fetchMyUserWithRetry(); } catch { user = null; }
    if (!user) return { success: false, error: createdButNotIn };
    const shown = mapUser(user);
    if (preview && shown) shown.avatar = preview;
    markAskSource(shown?.id);   // "where did you hear about NOOB?" is asked once, for this new account only
    void saveMyLocation(payload.city, true);   // the city typed at sign-up (optional) and the approximate place of this connection
    console.info('[sign-up] milliseconds: code and account', Math.round(t1 - t0), '| sign-in', Math.round(t2 - t1), '| profile', Math.round(performance.now() - t2));
    return { success: true, user: startChatKeys(shown, payload.password) as User };
  } catch (err) {
    return { success: false, error: errorText(err, unavailable) };
  }
}

// Shared by signupUser and verifySignupOtp: a data: URI (the upload-failed fallback) can't be sent
// to the account-creation step directly, so it's stashed in memory under a "pending:" key and
// swapped for a real upload once a session exists (see uploadPendingSignupAvatar).
function prepareSignupAvatar(avatarInput: string | undefined): { avatar: string; pendingKey: string } {
  let input = avatarInput || '';
  if (input.startsWith('data:')) {
    const file = dataUriToFile(input, 'avatar');
    if (file) {
      input = `pending:${crypto.randomUUID()}`;
      pendingAvatarFiles.set(input, file);
      pendingAvatarData.set(input, avatarInput || '');
    } else {
      input = '';
    }
  }
  const pendingKey = input.startsWith('pending:') ? input : '';
  // The database requires a non-empty avatar to create an account — the placeholder key itself is
  // harmless and self-explanatory (overwritten within moments by the real upload below); if that
  // upload ever fails, the account still exists with this as a visibly broken avatar instead of the
  // account never having been created at all.
  return { avatar: pendingKey || toStoredMedia(input), pendingKey };
}

// The photo chosen on the sign-up form, shown from the phone's own copy until it is uploaded (a short-lived address that only this page can use).
function pendingAvatarPreview(pendingKey: string): string {
  const file = pendingAvatarFiles.get(pendingKey);
  try { return file ? URL.createObjectURL(file) : ''; } catch { return ''; }
}

// Tells the app that this account's photo is now saved, so the copy it was showing is swapped for the saved one.
function announceOwnAvatar(userId: string, avatar: string): void {
  try { window.dispatchEvent(new CustomEvent('noob:own-avatar', { detail: { userId, avatar } })); } catch { /* nothing is listening */ }
}

async function uploadPendingSignupAvatar(pendingKey: string, userId?: string): Promise<string | null> {
  if (!pendingKey) return null;
  const file = pendingAvatarFiles.get(pendingKey);
  pendingAvatarFiles.delete(pendingKey);
  if (!file) return null;
  try {
    const uploaded = await uploadToStorage(file, 'avatars');
    // This now runs in the background, so a bad moment on the connection must not leave the account with the placeholder: the save is tried three times.
    for (let attempt = 1; ; attempt++) {
      try {
        await rpc('update_my_profile', { p: { avatar: uploaded.objectKey } });
        break;
      } catch (err) {
        if (attempt >= 3) throw err;
        await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
      }
    }
    if (userId) { try { localStorage.removeItem(PENDING_AVATAR_KEY + userId); } catch { /* nothing to clear */ } }
    return uploaded.objectKey;
  } catch (err) {
    console.error('Profile photo upload after sign-up failed — the account keeps the default photo:', err);
    return null;
  }
}

// Called once the app knows the signed-in person has no saved photo: if their sign-up photo was kept on this phone (the app was closed before it uploaded), save it now.
export async function recoverPendingSignupAvatar(userId: string): Promise<string | null> {
  let data = '';
  try { data = localStorage.getItem(PENDING_AVATAR_KEY + userId) || ''; } catch { return null; }
  if (!data.startsWith('data:')) return null;
  const file = dataUriToFile(data, 'avatar');
  if (!file) return null;
  const key = `pending:${crypto.randomUUID()}`;
  pendingAvatarFiles.set(key, file);
  const saved = await uploadPendingSignupAvatar(key, userId);
  return saved ? resolveMedia(saved) : null;
}

// (There is no sign-up call that talks to the login service directly any more: an account can only be made by the emailed-code flow above, where the server checks the code and creates the
// account itself. A direct call to the service's public sign-up address is refused by the database too: see migration 20261027000002_signup_tickets_turn_on.sql.)

// -------------------------------------------------------- "Sign in with Google"
// A full-page OAuth redirect (not a popup — far more reliable inside an installed PWA, which is how
// most people actually use NOOB). Supabase creates the auth.users row itself on return; whether that
// identity already has a NOOB profile is for checkPendingOAuthSignup, once the app reloads, to decide.
export async function signInWithGoogle(): Promise<{ success: boolean; error?: string; unavailable?: boolean }> {
  try {
    // Before leaving for Google: if NOOB's service is switched off (or does not answer) the redirect would land on the host's raw error text, so nothing is started
    if ((await probeService()) !== 'up') return { success: false, unavailable: true, error: 'Sign-in is not available right now. Please try again in a moment.' };
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: oauthRedirectTo(), skipBrowserRedirect: isNativeApp(), queryParams: { prompt: 'select_account' } }
    });
    if (!error && isNativeApp() && data?.url) await openNativeAuthPage(data.url);
    return error ? { success: false, error: error.message } : { success: true };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not start Google sign-in. Please try again.') };
  }
}

export type SocialProvider = 'google' | 'apple' | 'facebook' | 'microsoft' | 'x' | 'discord' | 'github' | 'linkedin' | 'twitch' | 'spotify';
export interface EnabledSocialProvider {
  id: SocialProvider;
  supabaseId: string; // the name the sign-in service knows it by
}

// The three that are switched on today. They are shown at once (before the settings have even been read) and whenever the settings can not be read, so a slow
// or failing network (a weak hotspot, a blocked request) never leaves people with Google alone.
export const DEFAULT_SOCIAL_PROVIDERS: EnabledSocialProvider[] = [
  { id: 'google', supabaseId: 'google' },
  { id: 'facebook', supabaseId: 'facebook' },
  { id: 'discord', supabaseId: 'discord' }
];
const SOCIAL_CACHE_KEY = 'noob_social_providers';
const KNOWN_SOCIAL: SocialProvider[] = ['google', 'apple', 'facebook', 'microsoft', 'x', 'discord', 'github', 'linkedin', 'twitch', 'spotify'];
/** What was read from the settings last time on this device (so the buttons are right from the first moment), or the three above. */
export function cachedSocialProviders(): EnabledSocialProvider[] {
  try {
    const v = JSON.parse(localStorage.getItem(SOCIAL_CACHE_KEY) || 'null');
    if (Array.isArray(v) && v.length && v.every((p) => p && KNOWN_SOCIAL.includes(p.id) && typeof p.supabaseId === 'string')) return v as EnabledSocialProvider[];
  } catch { /* no saved list: use the default */ }
  return DEFAULT_SOCIAL_PROVIDERS;
}

// Which "Continue with …" providers are switched on in the sign-in settings (a public setting). A provider whose setup is not
// finished is simply not offered. If the settings can not be read, the last list read on this device (or the three that are on) is used, and the
// next call tries again — a failure is never remembered for the rest of the visit.
let socialProvidersPromise: Promise<EnabledSocialProvider[]> | null = null;
export function fetchEnabledSocialProviders(): Promise<EnabledSocialProvider[]> {
  if (!socialProvidersPromise) {
    socialProvidersPromise = (async () => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(`${(import.meta.env.VITE_SUPABASE_URL as string) || ''}/auth/v1/settings`, {
          headers: { apikey: (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || '' },
          signal: controller.signal
        });
        clearTimeout(timer);
        if (!res.ok) throw new Error(`settings ${res.status}`);
        const external = (await res.json())?.external || {};
        const out: EnabledSocialProvider[] = [];
        if (external.google) out.push({ id: 'google', supabaseId: 'google' });
        if (external.apple) out.push({ id: 'apple', supabaseId: 'apple' });
        if (external.facebook) out.push({ id: 'facebook', supabaseId: 'facebook' });
        if (external.azure) out.push({ id: 'microsoft', supabaseId: 'azure' });
        if (external.x) out.push({ id: 'x', supabaseId: 'x' });
        else if (external.twitter) out.push({ id: 'x', supabaseId: 'twitter' });
        if (external.discord) out.push({ id: 'discord', supabaseId: 'discord' });
        if (external.github) out.push({ id: 'github', supabaseId: 'github' });
        if (external.linkedin_oidc) out.push({ id: 'linkedin', supabaseId: 'linkedin_oidc' });
        if (external.twitch) out.push({ id: 'twitch', supabaseId: 'twitch' });
        if (external.spotify) out.push({ id: 'spotify', supabaseId: 'spotify' });
        if (!out.length) throw new Error('no provider listed');
        try { localStorage.setItem(SOCIAL_CACHE_KEY, JSON.stringify(out)); } catch { /* private mode: just not saved */ }
        return out;
      } catch {
        socialProvidersPromise = null; // try again next time
        return cachedSocialProviders();
      }
    })();
  }
  return socialProvidersPromise;
}

export async function signInWithProvider(provider: EnabledSocialProvider): Promise<{ success: boolean; error?: string; unavailable?: boolean }> {
  try {
    // same check as for Google above: never send a person to the host's own error text
    if ((await probeService()) !== 'up') return { success: false, unavailable: true, error: 'Sign-in is not available right now. Please try again in a moment.' };
    const options: Record<string, unknown> = { redirectTo: oauthRedirectTo(), skipBrowserRedirect: isNativeApp() };
    if (provider.id === 'google') options.queryParams = { prompt: 'select_account' };
    if (provider.id === 'apple') options.scopes = 'name email';
    if (provider.id === 'discord') options.scopes = 'identify email';
    if (provider.id === 'microsoft') options.scopes = 'email';
    const { data, error } = await supabase.auth.signInWithOAuth({ provider: provider.supabaseId as any, options });
    if (!error && isNativeApp() && data?.url) await openNativeAuthPage(data.url);
    return error ? { success: false, error: error.message } : { success: true };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not start sign-in. Please try again.') };
  }
}

// Called once when the auth screen loads: is there already a real (Google, etc.) session with no NOOB
// profile on it yet? That's exactly the state right after a brand-new "Continue with Google" —
// handle_new_user's trigger saw no username in Google's own metadata and deliberately skipped making a
// profile (see complete_oauth_profile's migration) — versus a RETURNING Google sign-in, which already
// has one and should just go straight into the app like any other login.
export async function checkPendingOAuthSignup(): Promise<{ pending: boolean; email?: string; fullName?: string; pictureUrl?: string }> {
  try {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) return { pending: false };
    const existing = await rpc<any>('get_my_user').catch(() => null);
    if (existing) return { pending: false };
    const m = user.user_metadata || {};
    return {
      pending: true,
      email: String(user.email || m.email || ''),
      fullName: m.full_name || m.name || undefined,
      pictureUrl: m.picture || m.avatar_url || undefined
    };
  } catch {
    return { pending: false };
  }
}

// A NOOB account that was made with the email Google just confirmed.
export interface OAuthAccountChoice {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
}

// Logs in as one of those accounts. Google gave this person an empty, temporary login of its own (no NOOB profile); the server
// checks that the chosen account really was made with the same confirmed email, and hands back a one-time sign-in token for it.
// The temporary Google login is then dropped from this tab, and the real account takes its place.
export async function signInToExistingOAuthAccount(accountId: string): Promise<{ success: boolean; user?: User; error?: string }> {
  const unavailable = 'Could not sign you in right now. Please try again.';
  try {
    const { data, error } = await supabase.functions.invoke('recover-account', { body: { action: 'oauth-login-existing', accountId } });
    if (error) return { success: false, error: await functionError(error, unavailable) };
    if (!data?.tokenHash) return { success: false, error: data?.error || unavailable };
    await supabase.auth.signOut({ scope: 'local' }); // leave the temporary Google identity (this tab only)
    const { error: signInError } = await supabase.auth.verifyOtp({ token_hash: data.tokenHash, type: 'magiclink' });
    if (signInError) return { success: false, error: 'Could not sign you in. Please try again.' };
    const user = await rpc<any>('get_my_user');
    if (!user) return { success: false, error: unavailable };
    return { success: true, user: startChatKeys(mapUser(user)) as User };
  } catch (err) {
    return { success: false, error: errorText(err, unavailable) };
  }
}

// What to do with someone who has just come back from "Continue with Google" (or Apple):
//   signed-in  they already have a NOOB account with that email: they are logged straight into it
//   choose     more than one NOOB account has that email: they pick which one
//   new        no NOOB account yet: they fill in the details Google did not give us (the sign-up page)
//   error      something stopped the automatic login (for example the account is suspended)
//   none       nothing to do (not signed in, or the account is already set up)
export type OAuthSignInResult =
  | { status: 'none' }
  | { status: 'signed-in'; user: User }
  | { status: 'choose'; accounts: OAuthAccountChoice[] }
  | { status: 'new'; email: string; fullName?: string; pictureUrl?: string }
  | { status: 'error'; error: string };

export async function checkOAuthSignIn(): Promise<OAuthSignInResult> {
  const pending = await checkPendingOAuthSignup();
  if (!pending.pending) return { status: 'none' };
  let accounts: OAuthAccountChoice[] = [];
  try {
    const { data, error } = await supabase.functions.invoke('recover-account', { body: { action: 'oauth-existing-accounts' } });
    if (!error && Array.isArray(data?.accounts)) {
      accounts = data.accounts.map((a: any) => ({
        id: String(a.id),
        username: String(a.username || ''),
        displayName: String(a.displayName || a.username || ''),
        avatar: resolveMedia(a.avatar)
      }));
    }
  } catch {
    // the lookup is unavailable: fall through to the sign-up page rather than leaving the person stuck
  }
  if (accounts.length === 1) {
    const res = await signInToExistingOAuthAccount(accounts[0].id);
    if (res.success && res.user) return { status: 'signed-in', user: res.user };
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined); // drop the temporary Google login: the login screen is clean again
    return { status: 'error', error: res.error || 'Could not sign you in.' };
  }
  if (accounts.length > 1) return { status: 'choose', accounts };
  return { status: 'new', email: pending.email || '', fullName: pending.fullName, pictureUrl: pending.pictureUrl };
}

export type OAuthSignupPayload = Omit<SignupPayload, 'password'>;

// The last step of "Sign in with Google": the email code (same signup_otp_request/verify every other
// signup uses — see requestSignupOtp) plus whatever Google didn't already hand over. No password here
// at all — e2ee.ensure() already treats it as optional (this device just makes its own chat key
// instead of restoring a shared one, same as any device that signs in before a password is ever set).
export async function completeOAuthSignup(code: string, payload: OAuthSignupPayload): Promise<{ success: boolean; user?: User; error?: string; suspended?: boolean; message?: string; stage?: 'code' | 'form' }> {
  const unavailable = 'Could not verify that code right now. Please try again later.';
  try {
    const { avatar, pendingKey } = prepareSignupAvatar(payload.avatar);
    const { data, error } = await supabase.functions.invoke('recover-account', {
      body: { action: 'oauth-complete-signup', code, signup: { ...payload, avatar, language: cleanLanguageCode(payload.language) } }
    });
    if (error) {
      let body: any = null;
      try { body = await (error as any)?.context?.json?.(); } catch { /* use the fallback below */ }
      return { success: false, error: body?.error || unavailable, suspended: body?.suspended, message: body?.message, stage: body?.stage };
    }
    if (!data?.success) return { success: false, error: data?.error || unavailable, suspended: data?.suspended, message: data?.message, stage: data?.stage };

    await uploadPendingSignupAvatar(pendingKey);
    const user = await rpc<any>('get_my_user');
    void supabase.functions.invoke('recover-account', { body: { action: 'welcome' } }).catch(() => undefined);
    markAskSource(user?.id);   // "where did you hear about NOOB?" is asked once, for this new account only
    return { success: true, user: startChatKeys(mapUser(user)) as User };
  } catch (err) {
    return { success: false, error: errorText(err, unavailable) };
  }
}

// ----------------------------------------------------------------------------- Login approval by email ("Is this you?", two buttons in an email)
// An account that switched it on is not signed in by the password alone: the right password makes the server email two buttons, and this device waits (checkLoginApproval)
// until "Yes, it's me" is tapped there (then it is signed in at once) or "No, it's not me" (then it is told "Access denied"). Nothing changes for any other account.
export interface LoginApprovalTicket { challengeId: string; pollToken: string; maskedEmail: string; /** when the question expires (ms since 1970) */ expiresAt: number }

// Does the account behind this login box ask for an approval? (Anything unknown, and any failure to ask, means "no": the ordinary login then goes ahead.)
async function loginNeedsApproval(identifier: string): Promise<boolean> {
  try { return (await rpc<boolean>('login_approval_needed', { identifier })) === true; } catch { return false; }
}

async function approvalFailure(error: any, fallback: string): Promise<{ error: string; retryAfter?: number }> {
  let body: any = null;
  try { body = await error?.context?.json?.(); } catch { /* use the fallback */ }
  return { error: body?.error || fallback, retryAfter: typeof body?.retryAfter === 'number' ? body.retryAfter : undefined };
}

function ticketFrom(data: any): LoginApprovalTicket | null {
  if (!data?.challengeId || !data?.pollToken) return null;
  return { challengeId: String(data.challengeId), pollToken: String(data.pollToken), maskedEmail: String(data.maskedEmail || ''), expiresAt: Date.now() + (Number(data.expiresInSeconds) || 600) * 1000 };
}

// Step 1 of such a login: the server checks the password (nothing is signed in) and emails the two buttons.
export async function startLoginApproval(payload: { identifier: string; password: string; device?: string }): Promise<{ success: boolean; required?: boolean; ticket?: LoginApprovalTicket; error?: string; retryAfter?: number }> {
  const unavailable = 'Could not send the approval email. Please try again.';
  try {
    const { data, error } = await supabase.functions.invoke('recover-account', { body: { action: 'login-approval-start', identifier: payload.identifier, password: payload.password, device: payload.device || '' } });
    if (error) return { success: false, ...(await approvalFailure(error, unavailable)) };
    if (!data?.success) return { success: false, error: data?.error || unavailable };
    if (!data.required) return { success: true, required: false };
    const ticket = ticketFrom(data);
    return ticket ? { success: true, required: true, ticket } : { success: false, error: unavailable };
  } catch (err) {
    return { success: false, error: errorText(err, unavailable) };
  }
}

export type LoginApprovalStatus = 'pending' | 'approved' | 'denied' | 'expired' | 'suspended' | 'error';

// Step 2, asked every couple of seconds while waiting. "approved" comes with the signed-in user (the sign-in token the server hands over is used right here); "error" is a failed
// attempt to ask (no network...) after which the screen simply asks again.
export async function checkLoginApproval(ticket: LoginApprovalTicket, password: string): Promise<{ status: LoginApprovalStatus; user?: User; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('recover-account', { body: { action: 'login-approval-status', challengeId: ticket.challengeId, pollToken: ticket.pollToken } });
    if (error) return { status: 'error', error: (await approvalFailure(error, 'Could not check the email answer. Trying again…')).error };
    const status = String(data?.status || '');
    if (status === 'approved' && data?.tokenHash) {
      const { error: signInError } = await supabase.auth.verifyOtp({ token_hash: data.tokenHash, type: 'magiclink' });
      if (signInError) return { status: 'expired', error: 'Could not sign you in. Please log in again.' };
      const user = await rpc<any>('get_my_user');
      if (user?.isSuspended) {
        await supabase.auth.signOut({ scope: 'local' });
        return { status: 'suspended', error: `This account has been suspended by NOOB Administrator.${user.suspendedReason ? ' Reason: ' + user.suspendedReason : ''}` };
      }
      return { status: 'approved', user: startChatKeys(mapUser(user), password) as User };
    }
    if (status === 'pending' || status === 'denied' || status === 'suspended') return { status };
    return { status: 'expired' };   // expired, already used, or not known (any more)
  } catch (err) {
    return { status: 'error', error: errorText(err, 'Could not check the email answer. Trying again…') };
  }
}

// Settings: is it on for the signed-in person? (`hasEmail` false = there is no address to send to, so it cannot be switched on)
export async function fetchMyLoginApproval(): Promise<{ enabled: boolean; hasEmail: boolean } | null> {
  try {
    const r = await rpc<any>('my_login_approval');
    return { enabled: r?.enabled === true, hasEmail: r?.hasEmail !== false };
  } catch { return null; }   // not installed yet, or no network: the screen says it is not available
}

// Settings: switching it on is just that: it sends no email (the question is only ever asked when someone logs in with the right password).
export async function turnOnLoginApproval(): Promise<{ success: boolean; error?: string }> {
  try {
    const r = await rpc<any>('login_approval_turn_on');
    return r?.success ? { success: true } : { success: false, error: r?.error || 'Could not turn it on. Please try again.' };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not turn it on. Please try again.') };
  }
}

// Settings: switching it off asks for the password again.
export async function turnOffLoginApproval(password: string): Promise<{ success: boolean; error?: string }> {
  try {
    const r = await rpc<any>('login_approval_turn_off', { p_password: password });
    return r?.success ? { success: true } : { success: false, error: r?.error || 'Could not turn it off. Please try again.' };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not turn it off. Please try again.') };
  }
}

// The page the email buttons open (/login-approval): sends the one tap (the secret in the link says which button it was).
export async function answerLoginApproval(challengeId: string, token: string): Promise<{ status: 'approved' | 'denied' | 'expired' | 'already' | 'invalid' | 'error'; result?: string; purpose?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('recover-account', { body: { action: 'login-approval-decide', challengeId, token } });
    if (error) return { status: 'error' };
    const s = String(data?.status || '');
    return s === 'approved' || s === 'denied' || s === 'expired' || s === 'already' ? { status: s, result: data?.result, purpose: data?.purpose } : { status: 'invalid' };
  } catch { return { status: 'error' }; }
}

export async function loginUser(payload: {
  identifier: string;
  password?: string;
  /** what the approval email says about this device (e.g. "Chrome on Windows") */
  device?: string;
}): Promise<{ success: boolean; user?: User; error?: string; approval?: LoginApprovalTicket }> {
  const identifier = (payload.identifier || '').trim();
  if (!identifier || !payload.password) return { success: false, error: 'Username/Email and password are required' };
  try {
    // An account that asks for an approval by email is not signed in here: the server checks the password and emails the two buttons, and the screen waits for the answer.
    if (await loginNeedsApproval(identifier)) {
      const started = await startLoginApproval({ identifier, password: payload.password, device: payload.device });
      if (!started.success) return { success: false, error: started.error };
      if (started.required && started.ticket) return { success: false, approval: started.ticket };
      // not required after all (it was switched off a moment ago): the ordinary login below
    }
    const email = await rpc<string>('resolve_login_email', { identifier });
    const { error } = await supabase.auth.signInWithPassword({ email, password: payload.password });
    if (error) {
      // The server's own guard (the login_approval_access_hook, see migration 20261022000003) refuses a plain password login for an account that asks for an approval. If that is what happened
      // (the first question, "does it need one?", could not be answered a moment ago), take the approval road now instead of showing a wrong-password message.
      if (/approval by email/i.test(error.message) || (error as { status?: number }).status === 403) {
        if (await loginNeedsApproval(identifier)) {
          const started = await startLoginApproval({ identifier, password: payload.password, device: payload.device });
          if (started.success && started.required && started.ticket) return { success: false, approval: started.ticket };
          if (!started.success) return { success: false, error: started.error };
        }
      }
      if (/rate|too many/i.test(error.message)) return { success: false, error: 'Too many attempts. Please wait a moment and try again.' };
      if (/banned/i.test(error.message)) return { success: false, error: 'This account has been suspended by NOOB Administrator.' };
      if (/^[+(]?[0-9][0-9 ().-]{5,}$/.test(identifier)) {
        return { success: false, error: 'Incorrect phone number or password. Please check your details.' };
      }
      if (!identifier.includes('@') && !(await rpc<boolean>('username_taken', { candidate: identifier }))) {
        return { success: false, error: 'Account not found. Please click "Create Account" below.' };
      }
      // an email that is on no account: say so (the password is not the problem), instead of "incorrect password"
      if (identifier.includes('@') && (await rpc<boolean>('email_in_use', { candidate: identifier }).catch(() => true)) === false) {
        return { success: false, error: 'Email not found. Please enter the correct email.' };
      }
      return { success: false, error: 'Incorrect password. Please check your credentials.' };
    }
    const user = await fetchMyUserWithRetry();
    if (!user) {
      // the password was right but the profile did not come back (a weak connection): say so, instead of the misleading "Authentication failed"
      await supabase.auth.signOut({ scope: 'local' });
      return { success: false, error: 'You are signed in, but your profile could not be loaded. Please check your connection and try again.' };
    }
    if (user?.isSuspended) {
      await supabase.auth.signOut({ scope: 'local' });
      return {
        success: false,
        error: `This account has been suspended by NOOB Administrator.${user.suspendedReason ? ' Reason: ' + user.suspendedReason : ''}`
      };
    }
    return { success: true, user: startChatKeys(mapUser(user), payload.password) as User };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not log in. Please check your connection and try again.') };
  }
}

// ----------------------------------------------------------------------------- "Switch account": the person's other accounts
export interface LinkedAccount { id: string; username: string; displayName: string; avatar: string; isVerified: boolean }

// The other accounts that share this account's email address or mobile number (public details only; signing in to one still needs its password).
// `state` says what happened, so the screen can tell the person instead of showing nothing: 'ok' (the list, maybe empty), 'missing' (the database function is not
// installed yet) or 'error' (it could not be asked right now).
export async function fetchLinkedAccounts(): Promise<{ accounts: LinkedAccount[]; state: 'ok' | 'missing' | 'error' }> {
  try {
    if (!(await currentSession())) return { accounts: [], state: 'error' };
    const rows = await rpc<any[]>('my_linked_accounts');
    const accounts = (Array.isArray(rows) ? rows : [])
      .filter((r) => r && typeof r.id === 'string' && typeof r.username === 'string')
      .map((r) => ({ id: r.id, username: r.username, displayName: r.displayName || r.username, avatar: resolveMedia(r.avatar || ''), isVerified: !!r.isVerified }));
    return { accounts, state: 'ok' };
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    const text = err instanceof Error ? err.message : '';
    return { accounts: [], state: code === 'PGRST202' || code === '42883' || /could not find the function|does not exist/i.test(text) ? 'missing' : 'error' };
  }
}

// Checks the password of the signed-in account without changing anything (a throw-away client, nothing is saved): used before a lock is set up or turned off.
export async function verifyMyPassword(username: string, password: string): Promise<{ ok: boolean; error?: string }> {
  if (!username || !password) return { ok: false, error: 'Please enter your password.' };
  try {
    const email = await rpc<string>('resolve_login_email', { identifier: username });
    const { error } = await createIsolatedClient().auth.signInWithPassword({ email, password });
    if (!error || /approval by email/i.test(error.message)) return { ok: true };   // an account that asks for an approval by email got past the password itself
    if (/rate|too many/i.test(error.message)) return { ok: false, error: 'Too many attempts. Please wait a moment and try again.' };
    return { ok: false, error: 'Incorrect password.' };
  } catch {
    return { ok: false, error: 'Could not check the password. Check your connection and try again.' };
  }
}

// Signs in to another of the person's accounts, once. The login is saved on this device next to the others (src/services/tabSessions.ts), so the password
// is asked this one time and never again: the password itself is not kept, the saved login is renewed by the app until the person removes the account
// from the list or logs out of it. This tab keeps using its own account until the caller switches (tabSessions.switchTo) and reloads.
export async function signInLinkedAccount(username: string, password: string): Promise<{ success: boolean; id?: string; error?: string }> {
  if (!username || !password) return { success: false, error: 'Please enter the password of this account.' };
  try {
    // an account that asks for an email approval cannot be added with the password alone
    if (await loginNeedsApproval(username)) return { success: false, error: 'This account asks for an approval by email. Log out and log in to it from the login screen.' };
    const email = await rpc<string>('resolve_login_email', { identifier: username });
    const temp = createIsolatedClient();
    const { data, error } = await temp.auth.signInWithPassword({ email, password });
    if (error || !data?.session) {
      if (error && /approval by email/i.test(error.message)) return { success: false, error: 'This account asks for an approval by email. Log out and log in to it from the login screen.' };
      if (error && /rate|too many/i.test(error.message)) return { success: false, error: 'Too many attempts. Please wait a moment and try again.' };
      if (error && /banned/i.test(error.message)) return { success: false, error: 'This account has been suspended by NOOB Administrator.' };
      return { success: false, error: 'Incorrect password. Please check and try again.' };
    }
    const session = data.session;
    const mine = await temp.rpc('get_my_user');
    if ((mine.data as any)?.isSuspended) return { success: false, error: 'This account has been suspended by NOOB Administrator.' };
    // chat keys: with the password, a device that has never seen this account picks up the account's existing chat key (exactly what a normal login does)
    const keys = createE2ee({
      rpc: async (fn, args) => {
        const { data: d, error: e } = await temp.rpc(fn, args);
        if (e) throw new ApiError(e.message, e.code, e.details);
        return d;
      },
      userId: async () => session.user.id,
      storeFor: (id) => browserKeyStore(id),
      seen: seenStore,
      lock: webLocks?.request ? <T,>(name: string, fn: () => Promise<T>) => webLocks.request(name, fn) as Promise<T> : undefined,
      deviceLabel
    });
    await Promise.race([keys.ensure(session.user.id, password).catch(() => undefined), new Promise((r) => setTimeout(r, 8000))]);
    tabSessions.write(JSON.stringify(session));
    return { success: true, id: session.user.id };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not sign in. Please check your connection and try again.') };
  }
}

export async function verifyUsernameExists(username: string): Promise<{ exists: boolean; error?: string }> {
  if (!username || !username.trim()) return { exists: false, error: 'Please enter a username.' };
  try {
    return { exists: await rpc<boolean>('username_taken', { candidate: username }) };
  } catch (err) {
    return { exists: false, error: errorText(err, 'Could not check that username.') };
  }
}

// The message an Edge Function sent back with a failing status (its body is { error: "..." }).
async function functionError(error: any, fallback: string): Promise<string> {
  try {
    const body = await error?.context?.json?.();
    if (body?.error) return String(body.error);
  } catch {
    // not JSON — use the fallback
  }
  return fallback;
}

// "Forgot password": the "recover-account" Edge Function checks mobile number + date of birth + email (with
// guess limits) and answers with a one-time sign-in token, which is exchanged here for a normal session.
export async function recoverAccountAccess(payload: {
  username: string;
  mobileNumber: string;
  dateOfBirth: string;
  email: string;
}): Promise<{ success: boolean; user?: User; error?: string }> {
  const unavailable = 'Recovery is unavailable right now. Please try again later.';
  try {
    const { data, error } = await supabase.functions.invoke('recover-account', { body: payload });
    if (error) return { success: false, error: await functionError(error, unavailable) };
    if (!data?.tokenHash) return { success: false, error: unavailable };
    const { error: signInError } = await supabase.auth.verifyOtp({ token_hash: data.tokenHash, type: 'magiclink' });
    if (signInError) return { success: false, error: 'Could not sign you in. Please try again.' };
    const user = await rpc<any>('get_my_user');
    return { success: true, user: mapUser(user) as User };
  } catch (err) {
    return { success: false, error: errorText(err, unavailable) };
  }
}

// "Forgot password", a second way in: a 6-digit code emailed to the address already on file. `notConfigured` is set when the
// site has not switched this on yet (no email-sending key set) — the screen should fall back to the security-question form.
export async function requestLoginOtp(username: string): Promise<{ success: boolean; maskedEmail?: string; error?: string; notConfigured?: boolean }> {
  const unavailable = 'Recovery is unavailable right now. Please try again later.';
  try {
    const { data, error } = await supabase.functions.invoke('recover-account', { body: { action: 'otp-request', username } });
    if (error) {
      let body: any = null;
      try { body = await (error as any)?.context?.json?.(); } catch { /* use the fallback below */ }
      return { success: false, error: body?.error || unavailable, notConfigured: body?.notConfigured === true };
    }
    if (!data?.maskedEmail) return { success: false, error: unavailable };
    return { success: true, maskedEmail: data.maskedEmail };
  } catch (err) {
    return { success: false, error: errorText(err, unavailable) };
  }
}

// The code from that email, exchanged for a normal session exactly like the security-question path.
export async function verifyLoginOtp(payload: { username: string; code: string }): Promise<{ success: boolean; user?: User; error?: string }> {
  const unavailable = 'Recovery is unavailable right now. Please try again later.';
  try {
    const { data, error } = await supabase.functions.invoke('recover-account', { body: { action: 'otp-verify', username: payload.username, code: payload.code } });
    if (error) return { success: false, error: await functionError(error, unavailable) };
    if (!data?.tokenHash) return { success: false, error: unavailable };
    const { error: signInError } = await supabase.auth.verifyOtp({ token_hash: data.tokenHash, type: 'magiclink' });
    if (signInError) return { success: false, error: 'Could not sign you in. Please try again.' };
    const user = await rpc<any>('get_my_user');
    return { success: true, user: startChatKeys(mapUser(user)) as User };
  } catch (err) {
    return { success: false, error: errorText(err, unavailable) };
  }
}

// ---- Guest support: the help chat on the login page, for people who are not logged in. Every call goes to the "recover-account" function, which asks the database (all limits, all secrets live
// there: 3 uses a browser, 3 codes a chat ...). Every answer is { status: ... }; "unavailable" means the server could not be reached or broke.
export interface GuestSupportAnswer {
  status: string;
  error?: string;
  remaining?: number; limit?: number; uses?: number;
  many?: boolean; suspended?: boolean; accountFound?: boolean;
  maskedEmail?: string; caseId?: string; caseKey?: string; seconds?: number; sendsLeft?: number;
}
async function guestCall(body: Record<string, unknown>): Promise<GuestSupportAnswer> {
  const unavailable = 'Support is unavailable right now. Please try again in a moment.';
  try {
    // a server that is down or restricted may never answer: after 25 seconds the chat says "unavailable" instead of waiting for ever
    const slow = new Promise<{ data: null; error: Error }>((resolve) => setTimeout(() => resolve({ data: null, error: new Error(unavailable) }), 25000));
    const { data, error } = await Promise.race([supabase.functions.invoke('recover-account', { body }), slow]);
    if (error) return { status: 'unavailable', error: await functionError(error, unavailable) };
    if (!data || typeof data.status !== 'string') return { status: 'unavailable', error: unavailable };
    return data as GuestSupportAnswer;
  } catch (err) {
    return { status: 'unavailable', error: errorText(err, unavailable) };
  }
}
export const guestSupportStatus = (browser: string) => guestCall({ action: 'guest-support-status', browser });
export const guestSupportCheckEmail = (browser: string, email: string) => guestCall({ action: 'guest-support-email', browser, email });
export const guestSupportBegin = (browser: string, email: string, issue: string, kind: string) => guestCall({ action: 'guest-support-begin', browser, email, issue, kind });
export const guestSupportCheckId = (browser: string, c: { caseId: string; caseKey: string }, username: string, forgot: boolean) => guestCall({ action: 'guest-support-id', browser, ...c, username, forgot });
export const guestSupportRequestCode = (browser: string, c: { caseId: string; caseKey: string }) => guestCall({ action: 'guest-support-otp-request', browser, ...c });
export const guestSupportClose = (browser: string, c: { caseId: string; caseKey: string }) => guestCall({ action: 'guest-support-close', browser, ...c });
/** The code typed in the chat. Right: the person is signed in (the one-time token is exchanged for a normal session, like every other emailed-code login) and comes back as `user`. */
export async function guestSupportVerifyCode(browser: string, c: { caseId: string; caseKey: string }, code: string): Promise<{ status: string; user?: User; error?: string }> {
  const answer = await guestCall({ action: 'guest-support-otp-verify', browser, ...c, code });
  const tokenHash = (answer as unknown as { tokenHash?: string }).tokenHash;
  if (answer.status !== 'ok' || !tokenHash) return { status: answer.status, error: answer.error };
  try {
    const { error: signInError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
    if (signInError) return { status: 'token_failed' };
    const user = await rpc<any>('get_my_user');
    return { status: 'ok', user: startChatKeys(mapUser(user)) as User };
  } catch (err) {
    return { status: 'token_failed', error: errorText(err, 'Could not sign you in. Please try again.') };
  }
}
/** The AI helper inside a guest chat (it answers only while the chat is open, and the database counts every message: 40 a chat). */
export async function askGuestSupportAssistant(
  message: string,
  conversationHistory: Array<{ sender: 'user' | 'bot'; text: string }>,
  guest: { caseId: string; caseKey: string; browser: string }
): Promise<{ success: boolean; reply: string; error?: string; limited?: boolean }> {
  const fallback = 'Our assistant is taking a short break right now. Please try again in a little while.';
  try {
    const { data, error } = await supabase.functions.invoke(AI_FUNCTION, { body: { action: 'support', message, conversationHistory, lang: getLanguage(), channel: 'text', guest } });
    if (error) {
      const text = await functionError(error, fallback);
      return { success: false, reply: text, error: text, limited: /message limit/i.test(text) };
    }
    return { success: !!data?.success, reply: String(data?.reply || fallback), error: data?.error };
  } catch (err) {
    return { success: false, reply: fallback, error: errorText(err, fallback) };
  }
}

// Log out of THIS device only. (The library's default, "global", also ends the same account's login on every other device: logging
// out on the phone used to sign the laptop out within the hour.) The note lets other tabs of this browser say why they were signed out.
export async function logoutUser(): Promise<{ success: boolean }> {
  recordDiag({ kind: 'explicit-logout' });
  clearResume(); // the page / meeting remembered for the next app start belongs to the account that is signing out
  // Mark this device as signed out in the account's device list / login history while the session is
  // still valid. Best-effort and time-boxed: it must never hold up or break the logout itself.
  // If this same account is still logged in from the other context on this device (the installed app while this is the
  // browser, or the other way round), the device stays registered: ending it would log that other one out too.
  selfEndingLogin = true;
  try {
    const { data: current } = await supabase.auth.getSession();
    const accountId = current.session?.user.id;
    if (!(accountId && tabSessions.hasLoginInOtherContext(accountId))) {
      await Promise.race([
        rpc('end_login', { p_device_id: getDeviceId(), p_reason: 'logout' }).catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, 1500))
      ]);
    }
  } catch {
    // ignore
  }
  clearFeedCache(); // the saved Home feed belongs to the account that is signing out
  wipeChatCaches(); // so do the saved chat lists / message lists (noob_chats_cache_*, noob_msgs_cache_*)
  try { for (const k of Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) || '').filter((k) => k.startsWith('noob_mc_'))) localStorage.removeItem(k); } catch { /* storage is off */ }   // and the remembered contact-search answers
  pendingSealedAttach.length = 0;
  await supabase.auth.signOut({ scope: 'local' });
  // The row update above also reaches this device's own "was I logged out remotely?" listener; ignore that echo.
  setTimeout(() => { selfEndingLogin = false; }, 5000);
  return { success: true };
}

// Rolls (or re-rolls) this account's post-bonus offer — the server remembers the exact amount and
// credits it the moment a post/reel/video actually gets published, so the client never gets to pick
// the number itself (that only ever happens by calling a claim RPC with a self-chosen amount).
export async function requestPostBonusOffer(): Promise<{ available: boolean; amount?: number }> {
  try {
    const res = await rpc<{ available: boolean; amount?: number }>('request_post_bonus_offer');
    return { available: !!res.available, amount: res.amount };
  } catch {
    return { available: false };
  }
}

// ----------------------------------------------------------------------------- single-device login
// true while this device is in the middle of signing itself out (see logoutUser).
let selfEndingLogin = false;

export interface ActiveDeviceSession {
  deviceId: string;
  label: string;
  lastSeenAt: string;
  createdAt: string;
}

// Called right after a successful login/signup, AND once at app boot for an already-open session, so
// a session from before this feature shipped is checked too. Registers this device as the active one
// unless another of this account's devices already is, in which case it reports that list instead so
// the UI can offer to log one of them out before letting this device in.
export async function checkAndRegisterDevice(deviceId: string, deviceLabel: string): Promise<{ conflict: boolean; devices: ActiveDeviceSession[] }> {
  try {
    const res = await rpc<{ conflict: boolean; devices?: ActiveDeviceSession[] }>('upsert_device_session', { p_device_id: deviceId, p_device_label: deviceLabel });
    if (!res.conflict) {
      // Accepted: note it in the login history (best-effort — older databases without it just skip this).
      void getDeviceModel()
        .then((model) => rpc('record_login', { p_device_id: deviceId, p_device_label: deviceLabel, p_device_model: model }))
        .catch(() => undefined);
    }
    return { conflict: !!res.conflict, devices: res.devices || [] };
  } catch {
    // Can't reach the device check — fail OPEN (let the person in) rather than locking everyone out
    // over a network hiccup; the realtime/poll-based remote-logout check still applies once in.
    return { conflict: false, devices: [] };
  }
}

/** Invite rewards (supabase/migrations/20261203000002_invite_rewards.sql): the new person asks once; the server decides. `null` = could not ask (no network), so the app may try again. */
export async function claimInviteReward(ref: string): Promise<{ ok: boolean; reason?: string; amount?: number; inviter?: string } | null> {
  try { return await rpc<{ ok: boolean; reason?: string; amount?: number; inviter?: string }>('claim_invite_reward', { p_ref: ref }); } catch { return null; }
}
export async function fetchInviteStats(): Promise<{ friends: number; points: number; cap: number; amount: number } | null> {
  try { return await rpc<{ friends: number; points: number; cap: number; amount: number }>('my_invite_stats'); } catch { return null; }
}

/** The "allow 2 devices at once" switch of this account (false when it can not be read). */
export async function fetchTwoDeviceSetting(): Promise<boolean | null> {
  try { return !!(await rpc<boolean>('my_two_device_setting')); } catch { return null; }
}
export async function setTwoDeviceSetting(on: boolean): Promise<{ success: boolean; error?: string }> {
  try { const r = await rpc<{ success: boolean }>('set_two_device_setting', { p_on: on }); return { success: !!r?.success }; }
  catch (err) { return { success: false, error: errorText(err, 'Could not save this. Please try again.') }; }
}

// Self-service: revoke one of THIS account's own other devices — never anyone else's.
export async function revokeDeviceSession(deviceId: string): Promise<{ success: boolean }> {
  try {
    const res = await rpc<{ success: boolean }>('revoke_device_session', { p_device_id: deviceId });
    void rpc('end_login', { p_device_id: deviceId, p_reason: 'removed' }).catch(() => undefined);
    return res;
  } catch {
    return { success: false };
  }
}

export interface ActiveDevice {
  deviceId: string;
  label: string;
  model?: string | null;
  loggedInAt: string;
  lastSeenAt: string;
}
export interface LoginHistoryEntry {
  id: string;
  deviceId: string;
  label?: string | null;
  model?: string | null;
  loggedInAt: string;
  loggedOutAt?: string | null;
  endReason?: 'logout' | 'removed' | 'replaced' | null;
}

// The devices signed in right now, plus the recent login history. null = couldn't load (offline, or
// the database update that adds this hasn't been applied yet).
export async function fetchMyDevices(): Promise<{ active: ActiveDevice[]; history: LoginHistoryEntry[] } | null> {
  try {
    const res = await rpc<{ active?: ActiveDevice[]; history?: LoginHistoryEntry[] }>('my_devices');
    return { active: res?.active || [], history: res?.history || [] };
  } catch {
    return null;
  }
}

// Watches this device's own device_sessions row and fires the moment someone logs it out remotely
// (by resolving a conflict on another device) — same "watch one row, react when a column flips"
// pattern as subscribeToLiveStreamEnded.
// userId is this tab's own signed-in account — every tab in the same browser shares one device id,
// so the channel name alone isn't enough to keep two tabs on two different accounts from ever
// colliding; folding userId into the channel name AND re-checking it on every event (RLS already
// restricts which rows reach this client at all, this is a second, cheap belt-and-suspenders check
// against acting on the wrong account's row) means this tab only ever reacts to its OWN account
// being logged out, never another account's row that happens to share this browser's device id.
export function subscribeToDeviceRevoked(deviceId: string, userId: string, onRevoked: () => void): () => void {
  const channel = supabase
    .channel(`device-revoked-${userId}-${deviceId}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'device_sessions', filter: `device_id=eq.${deviceId}` },
      (payload) => {
        const row = payload.new as any;
        if (selfEndingLogin) return; // this device just signed itself out — not a remote logout
        if (row?.revoked_at && row?.user_id === userId) onRevoked();
      })
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

// Has someone logged THIS device out from the "already signed in elsewhere" picker on another phone? The live channel above can miss it (a phone that was asleep,
// a dropped connection), so the app also asks once in a while. true only when the row says so; any doubt (no row, offline) is false, so nobody is signed out by a hiccup.
export async function isThisDeviceRevoked(deviceId: string, userId: string): Promise<boolean> {
  try {
    if (selfEndingLogin) return false;
    const { data, error } = await supabase.from('device_sessions').select('revoked_at').eq('user_id', userId).eq('device_id', deviceId).maybeSingle();
    if (error || !data) return false;
    return !!(data as { revoked_at?: string | null }).revoked_at;
  } catch { return false; }
}

// Routed through the Edge Function (not called as a plain RPC) so it can email a deletion receipt
// to whatever address was on the account, grabbed from delete_my_account's own return value before
// the row is gone — see recover-account's "delete-account" action. Invoked BEFORE signing out
// locally: supabase-js attaches the current session's token automatically, and that token is what
// lets the function run the RPC as this account in the first place.
export async function deleteMyAccount(password: string): Promise<{ success: boolean; message?: string; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('recover-account', { body: { action: 'delete-account', password } });
    await supabase.auth.signOut({ scope: 'local' });
    if (error) return { success: false, error: await functionError(error, 'Could not delete the account.') };
    return { success: !!data?.success, message: data?.message, error: data?.success ? undefined : (data?.error || 'Could not delete the account.') };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not delete the account.') };
  }
}

// Once a person is known to be signed in, this device gets its chat key ready in the background (so a chat is already locked for it before
// anybody writes to them). Never blocks anything, and never fails loudly. `password` is only ever passed right after this same sign-up
// or login call handed it to us — it lets a brand new device pick up the account's own existing key instead of making a separate one,
// so the account reads and sends as a single identity no matter how many devices are signed into it at once.
function startChatKeys<U extends { id?: string } | null | undefined>(user: U, password?: string): U {
  if (user?.id) void e2ee.ensure(user.id, password).catch(() => undefined);
  return user;
}

export async function fetchCurrentUser(): Promise<User | null> {
  try {
    if (!(await currentSession())) return null;
    const user = await rpc<User | null>('get_my_user');
    return user ? (startChatKeys(mapUser(user)) as User) : null;
  } catch {
    return null;
  }
}

// Is this person still logged in, and is the account OK? "suspended" is reported ONLY when the database says so;
// "signed-out" when this browser no longer holds a login; anything that could not be checked is "unknown"
// (and never ends a session). See utils/sessionWatch.ts.
// `expectedUserId` is whose account this tab is showing: if the browser's saved login now belongs to someone else (another tab signed in
// as a different account) the answer is "switched".
export async function checkSessionStatus(expectedUserId?: string): Promise<SessionStatus> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) return classifySession({ sessionCheckFailed: !!error, hasSession: false, profileCheckFailed: false, profileFound: false, isSuspended: false });
    const sessionUserId = data.session.user.id;
    if (expectedUserId && sessionUserId !== expectedUserId) {
      return classifySession({ sessionCheckFailed: false, hasSession: true, profileCheckFailed: false, profileFound: false, isSuspended: false, sessionUserId, expectedUserId });
    }
    // my own account status: a database function (the table's is_suspended column is closed to the API, migration 20261114000009). A database that does not have the function yet
    // (the SQL not run) is asked the old way, so nothing changes in between.
    let row: { is_suspended?: boolean } | null = null;
    let qErr: unknown = null;
    try {
      const st = await rpc<{ found?: boolean; suspended?: boolean } | null>('my_suspension_status');
      row = st?.found ? { is_suspended: !!st.suspended } : null;
    } catch {
      const old = await supabase.from('profiles').select('is_suspended').eq('id', sessionUserId).maybeSingle();
      row = old.data as { is_suspended?: boolean } | null;
      qErr = old.error;
    }
    return classifySession({ sessionCheckFailed: false, hasSession: true, profileCheckFailed: !!qErr, profileFound: !!row, isSuspended: !!row?.is_suspended, sessionUserId, expectedUserId });
  } catch {
    return 'unknown';
  }
}

// For loading the app: like fetchCurrentUser, but a FAILED request is an error ("couldn't load, retry") instead of
// looking like "nobody is logged in", which would drop a signed-in person on the login screen after a connection hiccup.
// Returns null only when there really is no login saved in this browser.
export async function loadSignedInUser(): Promise<User | null> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session) return null;
  const user = await rpc<User | null>('get_my_user');
  return user ? (startChatKeys(mapUser(user)) as User) : null;
}

// The old PUT /users/me only ever accepted these fields; everything else goes through updateFullProfile.
const SELF_UPDATABLE_FIELDS = ['bio', 'statusNote', 'accountType', 'isBusiness', 'businessCategory', 'privacySettings'] as const;

export async function updateCurrentUser(userData: Partial<User>): Promise<User> {
  const patch: Record<string, unknown> = {};
  for (const field of SELF_UPDATABLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(userData, field)) patch[field] = (userData as any)[field];
  }
  if (userData.password) {
    const { error } = await supabase.auth.updateUser({ password: userData.password });
    if (error) throw new Error(error.message);
    void e2ee.rewrapBackup(userData.password).catch(() => undefined);
  }
  if (Object.keys(patch).length === 0) {
    const current = await fetchCurrentUser();
    if (!current) throw new Error('Not authenticated');
    return current;
  }
  const user = await rpc<User>('update_my_profile', { p: patch });
  return mapUser(user) as User;
}

export async function updateUserBio(newBio: string): Promise<User> {
  return updateCurrentUser({ bio: newBio });
}

export async function updateUserStatusNote(note?: StatusNote): Promise<User> {
  return updateCurrentUser({ statusNote: note });
}

export async function updateFullProfile(profileData: Partial<User>): Promise<{ success: boolean; user: User; message?: string }> {
  try {
    const patch: Record<string, unknown> = { ...profileData };
    delete patch.password;
    if (typeof patch.avatar === 'string' && patch.avatar.startsWith('data:')) {
      const file = dataUriToFile(patch.avatar, 'avatar');
      if (file) patch.avatar = (await uploadToStorage(file, 'avatars')).objectKey;
    } else if (typeof patch.avatar === 'string') {
      patch.avatar = toStoredMedia(patch.avatar);
    }
    const user = await rpc<User>('update_my_profile', { p: patch });
    return { success: true, user: mapUser(user) as User, message: 'Profile successfully updated' };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not update your profile.') } as any;
  }
}

// A post's or reel's author is only a small denormalized copy (username, avatar, display name) — this fetches their real, full profile
// for "view profile" from a post/reel/etc. `null` when they don't exist any more, or hid their profile from this viewer.
export async function fetchUserById(id: string): Promise<User | null> {
  try {
    const u = await rpc<any>('user_by_id', { p_id: id });
    return u ? (mapUser(u) as User) : null;
  } catch {
    return null;
  }
}

// The people list (Explore -> People, the start-up list, @-search). The server call is the heaviest one the app makes, so:
//  - a failure is an ERROR the caller can see (fetchUsersStrict), never a quiet empty list that looks like "nobody is here";
//  - a blip (a weak signal, a server that is waking up) is tried again twice before it counts as a failure;
//  - the same request asked twice at once (start-up and Explore opening together) is ONE request;
//  - the last full list is kept, so opening Explore shows people at once and refreshes them in the background.
let usersDirectory: { uid: string; at: number; list: User[] } | null = null;
const usersInFlight = new Map<string, Promise<User[]>>();
const USERS_RETRY_MS = [400, 1200];
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The last full people list for this account (any age), or null. Never fetches. */
export function peekUsersDirectory(uid?: string | null): { list: User[]; at: number } | null {
  return usersDirectory && uid && usersDirectory.uid === uid ? { list: usersDirectory.list, at: usersDirectory.at } : null;
}

export function fetchUsersStrict(search?: string): Promise<User[]> {
  const key = search || '';
  const running = usersInFlight.get(key);
  if (running) return running;
  const run = (async () => {
    const session = await currentSession();
    if (!session) throw new ApiError('Not signed in');
    let lastError: unknown;
    for (let attempt = 0; attempt <= USERS_RETRY_MS.length; attempt++) {
      if (attempt > 0) await sleep(USERS_RETRY_MS[attempt - 1]);
      try {
        const list = (await rpc<User[]>('search_users', { p_search: key }) || []).map((u) => mapUser(u) as User);
        if (!key) usersDirectory = { uid: session.user.id, at: Date.now(), list };
        return list;
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError;
  })().finally(() => { usersInFlight.delete(key); });
  usersInFlight.set(key, run);
  return run;
}

/** Same list, but a failure gives []. For callers that only look people up; the people list itself uses fetchUsersStrict. */
export async function fetchUsers(search?: string): Promise<User[]> {
  try {
    return await fetchUsersStrict(search);
  } catch {
    return [];
  }
}

/** The profile of exactly this username (case does not matter), or null when there is no such person (or the lookup failed). Used by tapped @mentions. */
export async function fetchUserByUsername(username: string): Promise<User | null> {
  const name = String(username || '').trim().replace(/^@+/, '').toLowerCase();
  if (!/^[a-z0-9_.]{1,30}$/.test(name)) return null;
  const list = await fetchUsers(name);
  return list.find((u) => (u.username || '').toLowerCase() === name) || null;
}

export async function toggleFollowUser(userId: string): Promise<{ success: boolean; isFollowing: boolean; isFollowRequested?: boolean; followersCount: number; message?: string }> {
  try {
    return await rpc('toggle_follow', { p_target: userId });
  } catch (err) {
    return { success: false, isFollowing: false, isFollowRequested: false, followersCount: 0, message: errorText(err, 'Could not noob or unnoob. Please try again.'), error: errorText(err, 'Could not noob or unnoob. Please try again.') } as any;
  }
}

// Removes someone from MY OWN followers list — the reverse of toggleFollowUser, which only ever
// changes whether *I* follow someone else.
export async function removeFollower(followerId: string): Promise<{ success: boolean; followersCount?: number; error?: string }> {
  try {
    return await rpc('remove_follower', { p_follower: followerId });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not remove this follower.') };
  }
}

// "Followed by ..." on someone else's profile: accounts *I* follow who also follow them. Only ever
// computed from my following list, never my followers.
export interface MutualFollower { id: string; username: string; displayName?: string; avatar?: string }
export async function fetchMutualFollowers(targetUserId: string): Promise<MutualFollower[]> {
  try {
    const list = await rpc<any[]>('mutual_followers', { p_target: targetUserId });
    return (list || []).map((u) => ({ id: u.id, username: u.username, displayName: u.displayName, avatar: resolveMedia(u.avatar) }));
  } catch {
    return [];
  }
}

export async function acceptFollowRequest(requesterId: string): Promise<{ success: boolean; followersCount: number; followRequests: any[] }> {
  try {
    const res = await rpc<any>('accept_follow_request', { p_requester: requesterId });
    return { ...res, followRequests: (res.followRequests || []).map((r: any) => ({ ...r, avatar: resolveMedia(r.avatar) })) };
  } catch (err) {
    return { success: false, followersCount: 0, followRequests: [], error: errorText(err, 'Could not accept the request.') } as any;
  }
}

export async function declineFollowRequest(requesterId: string): Promise<{ success: boolean; followRequests: any[] }> {
  try {
    const res = await rpc<any>('decline_follow_request', { p_requester: requesterId });
    return { ...res, followRequests: (res.followRequests || []).map((r: any) => ({ ...r, avatar: resolveMedia(r.avatar) })) };
  } catch (err) {
    return { success: false, followRequests: [], error: errorText(err, 'Could not decline the request.') } as any;
  }
}

export async function respondToSuggestedUser(notifId: string, accept: boolean): Promise<{ success: boolean; isFollowing?: boolean; isFollowRequested?: boolean; followersCount?: number }> {
  try {
    const res = await rpc<any>('respond_suggested_user', { p_notif_id: notifId, p_accept: accept });
    return { success: !!res.success, ...(res.follow || {}) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not do that right now.') } as any;
  }
}

// ----------------------------------------------------------------------------- posts

// Which of the latest posts/reels this account has already viewed, per the server's own view records
// (post_views / reel_views), folded into this device's seen list so the Feed and Reels can put what's
// new to this person on top. Posts and reels load together, so they share one request. Best-effort:
// if it fails (offline, or the my_seen_content function isn't installed yet) the device's own list
// is still used.
let seenSyncInFlight: Promise<void> | null = null;
function syncSeenContent(userId: string): Promise<void> {
  if (!seenSyncInFlight) {
    seenSyncInFlight = (async () => {
      try {
        const res = await rpc<{ posts?: string[]; reels?: string[] }>('my_seen_content');
        mergeSeen(userId, 'posts', res?.posts || []);
        mergeSeen(userId, 'reels', res?.reels || []);
      } catch {
        // keep going with what this device already knows
      }
    })().finally(() => {
      setTimeout(() => {
        seenSyncInFlight = null;
      }, 2000);
    });
  }
  return seenSyncInFlight;
}

export async function fetchPosts(_category?: string, _location?: string): Promise<Post[]> {
  // (The old server ignored both filters too — screens filter what they show.)
  try {
    const session = await currentSession();
    if (!session) return []; // logged-out visitors see nothing (and we don't even ask)
    const [list] = await Promise.all([rpc<any[]>('feed_posts'), syncSeenContent(session.user.id)]);
    return mapPosts(list);
  } catch {
    return [];
  }
}

// One page of the Home feed (only used when the build switch VITE_FEED_PAGING=1 is on): `limit` posts strictly after the cursor, newest first.
// Unlike fetchPosts this THROWS when the request fails, so the pager can tell "no more posts" from "could not ask".
export async function fetchPostsPage(limit: number, cursor: { at: string; id: string } | null): Promise<Post[]> {
  const session = await currentSession();
  if (!session) return [];
  const args: Record<string, unknown> = { p_limit: limit };
  if (cursor) { args.p_before_at = cursor.at; args.p_before_id = cursor.id; }
  const [list] = await Promise.all([rpc<any[]>('feed_posts_page', args), cursor ? Promise.resolve() : syncSeenContent(session.user.id)]);
  return mapPosts(list);
}

// Used for a "?post=<id>" deep link or a shared-post chat card — the post may not be in whatever
// feed page happens to already be loaded, so this fetches it directly. Returns null for a post
// that doesn't exist, is archived, or the viewer isn't allowed to see (treated the same either way).
export async function fetchPostById(postId: string): Promise<Post | null> {
  try {
    const res = await rpc<any>('post_by_id', { p_post: postId });
    return res ? mapPost(res) : null;
  } catch {
    return null;
  }
}

export async function fetchLikedPosts(): Promise<Post[]> {
  try {
    if (!(await currentSession())) return [];
    return mapPosts(await rpc<any[]>('liked_posts'));
  } catch {
    return [];
  }
}

export async function fetchSavedPosts(): Promise<Post[]> {
  try {
    if (!(await currentSession())) return [];
    return mapPosts(await rpc<any[]>('saved_posts'));
  } catch {
    return [];
  }
}

export async function fetchArchivedPosts(): Promise<Post[]> {
  try {
    if (!(await currentSession())) return [];
    return mapPosts(await rpc<any[]>('archived_posts'));
  } catch {
    return [];
  }
}

export async function createPost(postData: Partial<Post>): Promise<Post> {
  try {
    const slides = (postData.slides || []).map((s) => {
      const key = toStoredMedia(s.objectKey || s.mediaUrl);
      return { ...s, mediaUrl: key, objectKey: key };
    });
    const post = await rpc<any>('create_post', {
      p_slides: slides,
      p_caption: postData.caption || '',
      p_category: postData.category || 'tech',
      p_hashtags: postData.hashtags || [],
      p_audio: storedAudioTrack(postData.audioTrack),
      p_web_link: postData.webLink || null
    });
    // the "AI info" label (migration 20261117000002): create_post does not take it, so it is switched on right after, for this person's own post; a failure never loses the post
    if (postData.hasAiLabel && post?.id) {
      try { await rpc('post_ai_label_set', { p_post: post.id, p_source: postData.aiSource === 'detected' ? 'detected' : 'creator' }); post.hasAiLabel = true; } catch { /* the post is published; the label can be added again later */ }
    }
    return mapPost(post);
  } catch (err) {
    throw new Error(errorText(err, 'Failed to publish post.'));
  }
}

/** Why a post carries the AI label (asked when someone taps the label): the person said so, or NOOB found a marker in the file. */
export async function fetchPostAiInfo(postId: string): Promise<'creator' | 'detected' | null> {
  try { const r = await rpc<{ source?: string } | null>('post_ai_info', { p_post: postId }); return r?.source === 'detected' ? 'detected' : r ? 'creator' : null; } catch { return null; }
}

/** The "AI info" label on a reel or a story (migration 20261118000002): the owner switches it on right after publishing. A failure never loses the reel / story. */
export async function setContentAiLabel(kind: 'reel' | 'story', id: string, source: 'creator' | 'detected'): Promise<void> {
  try { await rpc('content_ai_label_set', { p_kind: kind, p_id: id, p_source: source }); } catch { /* the content is published; the label can be added by hand later */ }
}
/** Which of these reels / stories carry the label (id -> why). Only for what this person may see. */
export async function fetchContentAiLabels(kind: 'reel' | 'story', ids: string[]): Promise<Record<string, 'creator' | 'detected'>> {
  try {
    const rows = await rpc<Array<{ id: string; source: string }>>('content_ai_labels', { p_kind: kind, p_ids: ids.slice(0, 100) });
    const out: Record<string, 'creator' | 'detected'> = {};
    for (const r of Array.isArray(rows) ? rows : []) out[r.id] = r.source === 'detected' ? 'detected' : 'creator';
    return out;
  } catch { return {}; }
}

export async function toggleLikePost(postId: string): Promise<{ isLiked: boolean; likesCount: number }> {
  try { return await rpc('toggle_post_like', { p_post: postId }); } catch (err) { return { error: errorText(err, 'Could not update the like.') } as any; }
}

export async function fetchPostLikers(postId: string): Promise<{ users: User[] }> {
  try {
    return await cached(`post-likers:${postId}`, async () => {
      const res = await rpc<{ users: User[] }>('post_likers', { p_post: postId });
      return { users: (res.users || []).map((u) => mapUser(u) as User) };
    });
  } catch {
    return { users: [] };
  }
}

/** how many different people viewed each of these posts (only numbers; empty when the database part is not installed yet or there is no signal) */
export async function fetchPostViewCounts(ids: string[]): Promise<Record<string, number>> {
  if (!ids.length) return {};
  try {
    const res = await rpc<Record<string, number>>('post_view_counts', { p_ids: ids.slice(0, 200) });
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(res || {})) if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    return out;
  } catch { return {}; }
}

export async function recordPostView(postId: string) {
  const session = await currentSession();
  if (session) markSeen(session.user.id, 'posts', postId); // so the Feed stops treating it as new right away
  try { return await rpc('record_post_view', { p_post: postId }); } catch { return { success: false }; }
}

// Owner-only — the database refuses anyone but the post's own author.
export async function fetchPostViewers(postId: string): Promise<{ users: User[]; error?: string }> {
  try {
    return await cached(`post-viewers:${postId}`, async () => {
      const res = await rpc<{ users: User[] }>('post_viewers', { p_post: postId });
      return { users: (res.users || []).map((u) => mapUser(u) as User) };
    });
  } catch (err) {
    return { users: [], error: errorText(err, 'Only the post owner can see who viewed it.') };
  }
}

// Repost: put someone else's post / reel / story on your own profile (the Reposts tab). A pointer, nothing is copied.
export type RepostKind = 'post' | 'reel' | 'story';
export async function toggleRepost(kind: RepostKind, id: string): Promise<{ isReposted: boolean; count: number; error?: string }> {
  try { return await rpc('toggle_repost', { p_kind: kind, p_id: id }); } catch (err) { return { isReposted: false, count: 0, error: errorText(err, 'Could not repost.') }; }
}
export async function fetchRepostState(kind: RepostKind, id: string): Promise<{ isReposted: boolean; count: number }> {
  try { return await rpc('repost_state', { p_kind: kind, p_id: id }); } catch { return { isReposted: false, count: 0 }; }
}
export async function fetchRepostStates(kind: RepostKind, ids: string[]): Promise<Record<string, { isReposted: boolean; count: number }>> {
  try { return (await rpc('repost_states', { p_kind: kind, p_ids: ids })) || {}; } catch { return {}; }
}
export interface FeedRepost { kind: 'post' | 'reel'; repostedAt: string; reposter: { id: string; username: string; displayName: string; avatar: string }; item: Post | Reel }
// The latest reposts (posts and reels) of the people you follow, for the Home feed. Empty when the function is not installed yet.
export async function fetchFeedReposts(limit = 20): Promise<FeedRepost[]> {
  try {
    const rows = (await rpc<any[]>('feed_reposts', { p_limit: limit })) || [];
    return rows.map((r): FeedRepost => ({ kind: r.kind === 'reel' ? 'reel' : 'post', repostedAt: r.repostedAt, reposter: { ...r.reposter, avatar: resolveMedia(r.reposter?.avatar) }, item: r.kind === 'reel' ? mapReel(r.item) : mapPost(r.item) }));
  } catch { return []; }
}
export type RepostEntry = { kind: 'post'; at: string; post: Post } | { kind: 'reel'; at: string; reel: Reel } | { kind: 'story'; at: string; story: Story };
export async function fetchUserReposts(userId: string): Promise<RepostEntry[]> {
  try {
    const rows = (await rpc<any[]>('user_reposts', { p_user: userId })) || [];
    return rows.map((r): RepostEntry => r.kind === 'reel' ? { kind: 'reel', at: r.at, reel: mapReel(r.item) } : r.kind === 'story' ? { kind: 'story', at: r.at, story: mapStory(r.item) } : { kind: 'post', at: r.at, post: mapPost(r.item) });
  } catch { return []; }
}

export async function toggleSavePost(postId: string): Promise<{ isSaved: boolean; savesCount: number }> {
  try { return await rpc('toggle_post_save', { p_post: postId }); } catch (err) { return { error: errorText(err, 'Could not update the save.') } as any; }
}

// dislikesCount only ever comes back non-null for the main admin — everyone else only learns
// their own isDisliked state, same as the database itself enforces (see toggle_post_dislike).
export async function toggleDislikePost(postId: string): Promise<{ isDisliked: boolean; isLiked: boolean; likesCount: number; dislikesCount: number | null }> {
  try { return await rpc('toggle_post_dislike', { p_post: postId }); } catch (err) { return { error: errorText(err, 'Could not update that.') } as any; }
}

// Other video posts to watch next — people the viewer follows first, then random, never a private
// account's posts the viewer can't actually see.
export async function fetchFeedVideoUpNext(excludePostId?: string, limit = 20): Promise<Post[]> {
  try {
    const res = (await rpc<any[]>('feed_video_up_next', { p_exclude_post_id: excludePostId || null, p_limit: limit })) || [];
    return res.map(mapPost);
  } catch {
    return [];
  }
}

// One person's video posts for their profile "Feed" tab (migration 20261010000011). Returns null when that function is not installed
// yet or the call failed, so the screen can fall back to the posts it already holds.
export async function fetchUserFeedVideos(userId: string): Promise<Post[] | null> {
  try {
    const res = await rpc<any[]>('user_feed_videos', { p_user: userId });
    return Array.isArray(res) ? res.map(mapPost) : null;
  } catch {
    return null;
  }
}

// One person's long videos (Home > Videos) for their profile "Feed" tab (migration 20261012000004). null when that function is not
// installed yet or the call failed, so the tab can still show the video posts.
export async function fetchUserLongVideos(userId: string): Promise<LongVideo[] | null> {
  try {
    const res = await rpc<any[]>('user_long_videos', { p_user: userId });
    return Array.isArray(res) ? res.map(mapLongVideo) : null;
  } catch {
    return null;
  }
}

export async function toggleArchivePost(postId: string): Promise<{ isArchived: boolean }> {
  try { return await rpc('toggle_post_flag', { p_post: postId, p_flag: 'archive' }); } catch (err) { return { error: errorText(err, 'You can only modify your own posts.') } as any; }
}

export async function toggleCommentsPost(postId: string): Promise<{ isCommentsDisabled: boolean }> {
  try { return await rpc('toggle_post_flag', { p_post: postId, p_flag: 'comments' }); } catch (err) { return { error: errorText(err, 'You can only modify your own posts.') } as any; }
}

export async function toggleLikeCountPost(postId: string): Promise<{ isLikeCountHidden: boolean }> {
  try { return await rpc('toggle_post_flag', { p_post: postId, p_flag: 'like_count' }); } catch (err) { return { error: errorText(err, 'You can only modify your own posts.') } as any; }
}

export async function toggleCommentsReel(reelId: string): Promise<{ isCommentsDisabled: boolean }> {
  try { return await rpc('toggle_reel_flag', { p_reel: reelId, p_flag: 'comments' }); } catch (err) { return { error: errorText(err, 'You can only modify your own reels.') } as any; }
}

export async function toggleLikeCountReel(reelId: string): Promise<{ isLikeCountHidden: boolean }> {
  try { return await rpc('toggle_reel_flag', { p_reel: reelId, p_flag: 'like_count' }); } catch (err) { return { error: errorText(err, 'You can only modify your own reels.') } as any; }
}

export async function deletePost(postId: string): Promise<boolean> {
  const { data, error } = await supabase.from('posts').delete().eq('id', postId).select('id');
  return !error && Array.isArray(data) && data.length > 0;
}

export async function deletePostSlide(postId: string, slideId: string): Promise<{ success: boolean; post?: Post; error?: string }> {
  try {
    const res = await rpc<any>('delete_post_slide', { p_post: postId, p_slide: slideId });
    return { success: true, post: res.post ? mapPost(res.post) : undefined };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not remove that picture.') };
  }
}

// ----------------------------------------------------------------------------- comments

export async function fetchComments(postId: string) {
  try {
    return await cached(`comments:${postId}`, async () => {
      const res = await rpc<{ comments: any[] }>('post_comments', { p_post: postId });
      return Array.isArray(res.comments) ? res.comments.map(mapComment) : [];
    });
  } catch (err) {
    console.error('Error fetching comments:', err);
    return [];
  }
}

export interface CommentsPage { comments: any[]; hasMore: boolean; failed?: boolean; /** top-level comments in this page (the next page starts after the ones already loaded) */ topCount?: number; /** every comment of the post / reel, replies included */ total?: number }
/** The comment lists are paged by THREAD: 20 top-level comments, each with all its replies (migration 20261117000003). */
export const THREAD_PAGE_SIZE = 20;
/** One more try after a short wait: a list that failed once on a weak connection almost always arrives the second time. */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch { await new Promise((r) => setTimeout(r, 600)); return fn(); }
}


/** One page of a post's comments: 20 top-level comments (pinned first, then newest), each with ALL its replies. offset = top-level comments already loaded. A failed first load is tried once more and then says so (failed), it is never shown as "no comments"; an empty list is not remembered. Falls back to the old paging while the migration is not run. */
export async function fetchCommentsPage(postId: string, offset = 0): Promise<CommentsPage> {
  const key = `comments-page:${postId}`;
  const load = async (): Promise<CommentsPage> => {
    try {
      const res = await rpc<any>('post_comments_threads', { p_post: postId, p_limit: THREAD_PAGE_SIZE, p_offset: offset });
      const comments = Array.isArray(res?.comments) ? res.comments.map(mapComment) : [];
      return { comments, hasMore: !!res?.hasMore, topCount: Number(res?.topCount) || 0, total: Number(res?.total) || comments.length };
    } catch (err) {
      if (!isMissingRpc(err)) throw err;
      let comments: any[];
      try {
        const res = await rpc<{ comments: any[] }>('post_comments_page', { p_post: postId, p_limit: LIST_PAGE_SIZE, p_offset: offset });
        comments = Array.isArray(res.comments) ? res.comments.map(mapComment) : [];
      } catch (e2) {
        if (!isMissingRpc(e2)) throw e2;
        comments = offset > 0 ? [] : ((await fetchComments(postId)) as any[]);
      }
      return { comments, hasMore: comments.length >= LIST_PAGE_SIZE, topCount: comments.length, total: comments.length };
    }
  };
  try {
    if (offset > 0) return await withRetry(load);
    const hit = shortCache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.data as CommentsPage;
    const page = await withRetry(load);
    if (page.comments.length > 0) shortCache.set(key, { at: Date.now(), data: page });
    return page;
  } catch (err) {
    console.error('Error fetching comments:', err);
    return { comments: [], hasMore: false, failed: true };
  }
}

export interface CommentMediaInput {
  url: string;
  type: 'image' | 'video' | 'voice' | 'gif' | 'sticker';
  duration?: string;
}

export async function addComment(postId: string, text: string, parentCommentId?: string, media?: CommentMediaInput) {
  try {
    const res = await rpc<{ comment: any }>('add_comment', {
      p_post: postId,
      p_text: text || null,
      p_parent_comment: parentCommentId || null,
      p_media_url: media?.url || null,
      p_media_type: media?.type || null,
      p_media_duration: media?.duration || null
    });
    invalidateCache(`comments:${postId}`); invalidateCache(`comments-page:${postId}`);
    return mapComment(res.comment);
  } catch (err) {
    // Thrown (not swallowed): a caller that clears its input / shows a success animation only on a
    // real success needs to actually find out when this failed, instead of a silent `undefined`.
    throw new Error(errorText(err, 'Could not post the comment.'));
  }
}

export async function deleteComment(postId: string, commentId: string) {
  const { data, error } = await supabase.from('comments').delete().eq('id', commentId).select('id');
  invalidateCache(`comments:${postId}`); invalidateCache(`comments-page:${postId}`);
  if (error || !data || data.length === 0) return { success: false, error: 'You can only delete your own comments.' };
  return { success: true };
}

export async function togglePinComment(postId: string, commentId: string) {
  try {
    const res = await rpc('toggle_pin_comment', { p_comment: commentId });
    invalidateCache(`comments:${postId}`); invalidateCache(`comments-page:${postId}`);
    return res;
  } catch (err) {
    return { success: false, isPinned: false, error: errorText(err, 'Could not pin the comment.') };
  }
}

// Real, persisted comment likes — see migration 20260923000034: this used to be pure client-side
// state in CommentsSheet.tsx (no backend call at all), so a like never survived closing and
// reopening the comment sheet, a reload, or being visible to anyone else.
export async function toggleCommentLike(postId: string, commentId: string) {
  try {
    const res = await rpc<{ success: boolean; isLiked: boolean; likesCount: number }>('toggle_comment_like', { p_comment: commentId });
    invalidateCache(`comments:${postId}`); invalidateCache(`comments-page:${postId}`);
    return res;
  } catch (err) {
    return { success: false, isLiked: false, likesCount: 0, error: errorText(err, 'Could not update the like.') };
  }
}

// ----------------------------------------------------------------------------- notifications

// `failed` is true when the list could not be loaded (network hiccup, session refreshing): callers keep what they
// already show instead of replacing it with an empty list.
export async function fetchAppNotifications(): Promise<{ notifications: AppNotification[]; failed?: boolean }> {
  try {
    if (!(await currentSession())) return { notifications: [] };
    const res = await rpc<{ notifications: any[] }>('my_notifications');
    // a chat message only rings the phone: it is never listed in the app (the database leaves them out too, this keeps the app right before that is run)
    return { notifications: (res.notifications || []).filter((n: any) => n?.type !== 'new_message').map(mapNotification) };
  } catch {
    return { notifications: [], failed: true };
  }
}

// Calls `onChange` (at most a few times a second) when a notification arrives, is removed, or the connection is
// (re)established — so the bell updates the moment something happens instead of on the next timer tick.
export function subscribeToNotificationChanges(onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fire = () => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; onChange(); }, 300);
  };
  const channel = supabase
    .channel(`notification-changes-${crypto.randomUUID()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, fire)
    .subscribe((status) => { if (status === 'SUBSCRIBED') fire(); });
  return () => {
    if (timer) clearTimeout(timer);
    supabase.removeChannel(channel);
  };
}

export async function markNotificationsAsRead(): Promise<{ success: boolean }> {
  try { return await rpc('mark_notifications_read'); } catch { return { success: false }; }
}

// Removes ONE notification from this person's list (a swipe to the left on the card, then the red bin). Hidden for this person only; nothing is deleted for anybody else.
export async function clearOneNotification(id: string): Promise<{ success: boolean }> {
  try {
    const session = await currentSession();
    const uid = session?.user?.id;
    if (!uid) return { success: false };
    const { error } = await supabase.from('notification_clears').upsert({ notification_id: id, user_id: uid }, { onConflict: 'notification_id,user_id', ignoreDuplicates: true });
    return { success: !error };
  } catch { return { success: false }; }
}

export async function clearAllNotifications(): Promise<{ success: boolean }> {
  try { return await rpc('clear_notifications'); } catch { return { success: false }; }
}

// ----------------------------------------------------------------------------- settings

const LOCAL_SETTINGS_KEY = 'noob_settings_v1';

function readLocalSettings(): Partial<AppSettings> {
  try { return JSON.parse(localStorage.getItem(LOCAL_SETTINGS_KEY) || '{}'); } catch { return {}; }
}

// Personal preferences (dark mode, notification switches...) are stored on the device; the shop's
// on/off switch and delivery fee are shared and come from the database.
export async function fetchSettings(): Promise<AppSettings> {
  let shared: Partial<AppSettings> = {};
  try {
    if (await currentSession()) shared = await rpc<Partial<AppSettings>>('get_app_settings');
  } catch { /* fall back to defaults */ }
  return {
    ...INITIAL_SETTINGS,
    ...readLocalSettings(),
    storeEnabled: shared.storeEnabled ?? INITIAL_SETTINGS.storeEnabled,
    storeDeliveryFee: shared.storeDeliveryFee ?? INITIAL_SETTINGS.storeDeliveryFee,
    storeUpiId: shared.storeUpiId ?? '',
    foodStallVisible: shared.foodStallVisible ?? false,
    foodStallEnabled: shared.foodStallEnabled ?? false,
    foodStallComingSoon: shared.foodStallComingSoon ?? false
  } as AppSettings;
}

// Food Stall's own visible/accepting-orders/coming-soon switches — deliberately a separate RPC
// from set_shop_settings so toggling one never touches the general Shop NOOB's own "Accept orders".
export async function setFoodStallSettings(visible?: boolean, enabled?: boolean, comingSoon?: boolean): Promise<AppSettings> {
  const res = await supabase.rpc('set_food_stall_settings', { p_visible: visible ?? null, p_enabled: enabled ?? null, p_coming_soon: comingSoon ?? null });
  if (res.error) throw new Error(res.error.message);
  return fetchSettings();
}

export async function updateSettings(newSettings: Partial<AppSettings>): Promise<AppSettings> {
  const { storeEnabled, storeDeliveryFee, storeUpiId, ...personal } = newSettings;
  if (Object.keys(personal).length) {
    try { localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify({ ...readLocalSettings(), ...personal })); } catch { /* storage full/blocked */ }
  }
  if (storeEnabled !== undefined || storeDeliveryFee !== undefined || storeUpiId !== undefined) {
    // The database function checks who is asking, makes the change and writes it to the admin activity log; if it refuses, its
    // message names the account that is signed in.
    const viaFunction = await supabase.rpc('set_shop_settings', { p_enabled: storeEnabled ?? null, p_fee: storeDeliveryFee ?? null, p_upi_id: storeUpiId ?? null });
    if (viaFunction.error) {
      const notInstalled = viaFunction.error.code === 'PGRST202' || /could not find the function/i.test(viaFunction.error.message || '');
      if (!notInstalled) throw new Error(viaFunction.error.message);
      // (the function is not installed yet: change the settings table directly, as before)
      const shared: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (storeEnabled !== undefined) shared.store_enabled = storeEnabled;
      if (storeDeliveryFee !== undefined) shared.store_delivery_fee = storeDeliveryFee;
      if (storeUpiId !== undefined) shared.store_upi_id = storeUpiId;
      // .select() so a change the database silently refused is noticed instead of looking saved
      const { data, error } = await supabase.from('app_settings').update(shared).eq('id', 1).select('id');
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) {
        const who = await supabase.rpc('get_my_user');
        throw new Error(settingsRefusedMessage((who.data as any)?.username));
      }
    }
  }
  return fetchSettings();
}

export async function updateUserSettings(userConfig: Partial<User>): Promise<User> {
  return updateCurrentUser(userConfig);
}

// ----------------------------------------------------------------------------- media upload

const CHAT_PRIVATE_BUCKET = 'chatmedia';

type MediaFolder = 'posts' | 'reels' | 'stories' | 'avatars' | 'music' | 'covers' | 'stickers' | 'products' | 'chat' | 'instants' | 'comments' | 'videos' | 'daily' | 'songs' | 'team' | 'ads';

const BLOCKED_EXTENSIONS = ['heic', 'heif', 'wma'];

const sizeText = (bytes: number) => (bytes >= 1024 * 1024 * 1024 ? `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB` : `${Math.round(bytes / 1024 / 1024)} MB`);

// What a file may be before it is uploaded (also used for locked chat attachments, before they are locked): not a phone-only photo format, only picture / video / audio, and small enough for storage.
function assertUploadable(file: File, extraBytes = 0): void {
  const ext = (file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'dat';
  const mime = (file.type || '').toLowerCase();
  if (BLOCKED_EXTENSIONS.includes(ext) || mime === 'image/heic' || mime === 'image/heif' || mime === 'audio/x-ms-wma') {
    throw new Error(
      ext === 'wma'
        ? "WMA audio isn't supported by web browsers. Please upload MP3, WAV, or M4A instead."
        : "HEIC/HEIF photos aren't supported by web browsers. On iPhone: Settings > Camera > Formats > select \"Most Compatible\" to save new photos as JPEG, or use \"Options\" when picking a photo to convert it first."
    );
  }
  if (!/^(image|video|audio)\//.test(mime)) throw new Error('Only image, video, and audio files can be uploaded.');
  // Storage takes at most 50 MB a file. Said here, in words, instead of after sending a gigabyte and getting "load error".
  if (file.size > MAX_UPLOAD_BYTES || (extraBytes > 0 && file.size + extraBytes > MAX_UPLOAD_BYTES)) {
    throw new Error(
      mime.startsWith('video/')
        ? `This video is ${sizeText(file.size)}, and uploads can be at most 48 MB. It could not be made smaller on this phone. Try a shorter video, or use a lower video quality in your camera settings.`
        : `This file is ${sizeText(file.size)}, and uploads can be at most 48 MB.`
    );
  }
}

// The per-person storage limit (migration 20261114000013, OFF until the owner switches it on): asked once a minute at most, and any problem answers "go ahead".
// Files this phone has sent since the last answer are added up, so several uploads in a row can not slip past it. Profile pictures are never refused (they replace the old one).
let storageUsageAt = 0;
let storageUsage: { usedBytes: number; capBytes: number | null } | null = null;
async function assertStorageRoom(file: File, folder: MediaFolder): Promise<void> {
  if (folder === 'avatars') return;
  try {
    if (Date.now() - storageUsageAt > 60000) {
      storageUsageAt = Date.now();   // also on failure: a broken answer is not asked again for a minute
      const res = await rpc<any>('my_storage_usage');
      storageUsage = res && typeof res.usedBytes === 'number' ? { usedBytes: res.usedBytes, capBytes: typeof res.capBytes === 'number' ? res.capBytes : null } : null;
    }
  } catch {
    storageUsage = null;
  }
  const refusal = storageRefusal(storageUsage, file.size);
  if (refusal) throw new Error(refusal);
}
function countStorageSent(bytes: number) {
  if (storageUsage) storageUsage = { ...storageUsage, usedBytes: storageUsage.usedBytes + bytes };
}

async function uploadToStorage(file: File, folder: MediaFolder, opts: UploadOptions = {}): Promise<{ success: boolean; objectKey: string; url: string; width?: number; height?: number; bytes?: number }> {
  const ext = (file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'dat';
  assertUploadable(file);
  await assertStorageRoom(file, folder);

  const key = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 9)}.${ext}`;
  // Straight from the browser to storage — the file never passes through any server of ours. Sent as the storage library sends it (a form with the file), but with
  // progress, a new try when the connection drops, and a stop when it stalls (see xhrUpload.ts).
  const base = (import.meta.env.VITE_SUPABASE_URL as string) || '';
  const anon = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || '';
  // a plain chat file goes to the private bucket once the owner has switched that on (VITE_CHAT_PRIVATE_BUCKET=1, default off; docs/PRIVATE-CHAT-MEDIA.md); every other file as always
  const bucket = folder === 'chat' && String(import.meta.env.VITE_CHAT_PRIVATE_BUCKET || '') === '1' ? CHAT_PRIVATE_BUCKET : MEDIA_BUCKET;
  await uploadWithRetry({
    url: `${base}/storage/v1/object/${bucket}/${key}`,
    headers: async () => ({ apikey: anon, Authorization: `Bearer ${(await currentSession())?.access_token || anon}`, 'x-upsert': 'false' }),
    makeBody: () => {
      const form = new FormData();
      form.append('cacheControl', '31536000');
      form.append('', file);
      return form;
    },
    onProgress: (fraction) => opts.onProgress?.({ stage: 'uploading', fraction }),
    onRetry: (attempt, of, reason) => opts.onProgress?.({ stage: 'retrying', fraction: 0, attempt, of, reason }),
    signal: opts.signal
  });
  countStorageSent(file.size);
  const shown = factsOf(file);
  return { success: true, objectKey: key, url: resolveMedia(key), bytes: file.size, ...(shown ? { width: shown.width, height: shown.height } : {}) };
}

// Picture size and quality for a folder: the Settings > Media quality choice, capped per place (avatar 512, story/chat 1280, post 1600) unless High was chosen.
function mediaSettingsFor(folder: MediaFolder): { maxSide: number; quality: number } {
  const base = folder === 'avatars' ? uploadImageSettings('avatar') : folder === 'team' ? { maxSide: 1100, quality: 0.85 } : uploadImageSettings('other');
  return { ...base, maxSide: effectiveMaxSide(folder, base.maxSide) };
}

export async function uploadMediaFile(
  file: File,
  folder: MediaFolder = 'posts',
  opts: UploadOptions = {}
): Promise<{ success: boolean; objectKey: string; url: string; width?: number; height?: number; bytes?: number }> {
  // Invisibly compress images/videos to reduce latency and bandwidth
  // Smaller pictures cost less data every single time they are shown: a profile picture is never displayed bigger than a phone screen
  // (640 px is plenty), and a post picture at 1440 px is sharp on any phone.
  const optimizedFile = opts.skipCompress ? file : await compressMedia(file, { ...mediaSettingsFor(folder), maxStep: videoMaxStep(folder), onProgress: opts.onProgress, signal: opts.signal });   // Settings > Media quality

  if (!(await currentSession())) {
    if (folder === 'avatars') {
      // Sign-up screen: no account yet — hold the photo and upload it right after the account is created.
      const id = `pending:${crypto.randomUUID()}`;
      pendingAvatarFiles.set(id, optimizedFile);
      return { success: true, objectKey: id, url: URL.createObjectURL(optimizedFile) };
    }
    throw new Error('Please log in to upload.');
  }
  return uploadToStorage(optimizedFile, folder, opts);
}

// ----------------------------------------------------------------------------- locked (end-to-end encrypted) chat attachments
// In a chat that is end-to-end encrypted a picture, video or voice note is locked ON THIS DEVICE (src/e2ee/media.ts) before it is uploaded; the stored
// file is random-looking bytes ("chat/<name>.sealed") and its key travels only inside the locked message. Needs migration 20261113000002 on the server.

// Opened files live only here, in memory, for as long as the chat is open - never in localStorage, IndexedDB or a cache of the service worker.
const SEALED_CACHE_BYTES = 96 * 1024 * 1024;
const sealedCache = new Map<string, Blob>();
const sealedPending = new Map<string, Promise<Blob>>();
let sealedCacheSize = 0;
function sealedCachePut(key: string, blob: Blob): void {
  const before = sealedCache.get(key);
  if (before) { sealedCacheSize -= before.size; sealedCache.delete(key); }
  sealedCache.set(key, blob);
  sealedCacheSize += blob.size;
  for (const [k, b] of sealedCache) {          // oldest first
    if (sealedCacheSize <= SEALED_CACHE_BYTES || sealedCache.size <= 1) break;
    if (k === key) continue;
    sealedCache.delete(k);
    sealedCacheSize -= b.size;
  }
}
/** Forgets every opened attachment (leaving the chats, signing out). */
export function clearSealedCache(): void { sealedCache.clear(); sealedPending.clear(); sealedCacheSize = 0; }
/** Already opened in memory (so showing it costs nothing)? */
export function hasSealedAttachment(key: string): boolean { return sealedCache.has(key); }

/** The opened file of a locked attachment (downloads and opens it; the same file asked twice is fetched once). Throws a readable message on failure. */
export async function openSealedAttachment(sealed: { key: string; desc: SealedMedia }): Promise<Blob> {
  const hit = sealedCache.get(sealed.key);
  if (hit) return hit;
  let job = sealedPending.get(sealed.key);
  if (!job) {
    job = (async () => {
      let res: Response;
      try { res = await fetch(resolveMedia(sealed.key)); } catch { throw new Error('Could not download this attachment. Check your connection and try again.'); }
      if (!res.ok) throw new Error(res.status === 404 ? 'This attachment is no longer available.' : 'Could not download this attachment. Please try again.');
      let opened: Blob;
      try { opened = await openBlob(await res.blob(), sealed.desc); }
      catch (err) { throw new Error(err instanceof SealedMediaError ? err.message : 'This attachment could not be opened.'); }
      sealedCachePut(sealed.key, opened);
      return opened;
    })().finally(() => { sealedPending.delete(sealed.key); });
    sealedPending.set(sealed.key, job);
  }
  return job;
}

const SEALED_NOT_READY = 'Locked attachments are not switched on on the server yet, so nothing was sent. Please try again later.';

/**
 * For a picture / video / voice note about to be sent: when the chat is end-to-end encrypted, makes it smaller as usual, locks it on this device, uploads
 * the locked bytes and registers them; returns what sendMessage needs ({ key, desc }). Returns null when the chat is not one that is locked: the caller then
 * uploads and sends it as before. When the chat must be locked but that can not be done this THROWS: nothing readable is ever uploaded instead.
 */
export async function prepareChatAttachment(chatId: string, file: File, opts: UploadOptions & { duration?: string } = {}): Promise<{ key: string; desc: SealedMedia } | null> {
  let info;
  try { info = await e2ee.chatCryptoForSend(chatId); } catch { throw new Error("Could not check this chat's encryption. Please try again."); }
  if (info.mustLock) throw new Error('This device can not keep chat keys (private browsing?), so it can not send private messages. Use a normal browser window.');
  if (!info.encryptable) return null;
  if (!(await currentSession())) throw new Error('Please log in to upload.');
  const optimized = opts.skipCompress ? file : await compressMedia(file, { ...mediaSettingsFor('chat'), maxStep: videoMaxStep('chat'), onProgress: opts.onProgress, signal: opts.signal });
  assertUploadable(optimized, SEAL_TAG * Math.max(1, Math.ceil(optimized.size / SEAL_CHUNK)));
  const shown = factsOf(optimized);
  let sealed;
  try { sealed = await sealBlob(optimized, { ct: optimized.type, dur: opts.duration, w: shown?.width, h: shown?.height }); }
  catch (err) { throw new Error(err instanceof SealedMediaError ? err.message : 'Could not lock this attachment, so it was not sent.'); }
  const key = `chat/${Date.now()}-${Math.random().toString(36).slice(2, 9)}.sealed`;
  const base = (import.meta.env.VITE_SUPABASE_URL as string) || '';
  const anon = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || '';
  try {
    await uploadWithRetry({
      url: `${base}/storage/v1/object/${MEDIA_BUCKET}/${key}`,
      headers: async () => ({ apikey: anon, Authorization: `Bearer ${(await currentSession())?.access_token || anon}`, 'x-upsert': 'false' }),
      makeBody: () => {
        const form = new FormData();
        form.append('cacheControl', '31536000');
        form.append('', new File([sealed.blob], 'attachment.sealed', { type: 'application/octet-stream' }));
        return form;
      },
      onProgress: (fraction) => opts.onProgress?.({ stage: 'uploading', fraction }),
      onRetry: (attempt, of, reason) => opts.onProgress?.({ stage: 'retrying', fraction: 0, attempt, of, reason }),
      signal: opts.signal
    });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') throw err;
    // (the bucket refuses a type it was not told about: the server update has not been installed)
    if (/mime|not supported|unsupported|415|invalid/i.test(errorText(err, ''))) throw new Error(SEALED_NOT_READY);
    throw err;
  }
  try { await rpc('register_sealed_media', { p_chat: chatId, p_key: key }); }
  catch (err) {
    void supabase.storage.from(MEDIA_BUCKET).remove([key]).then(() => undefined, () => undefined);
    throw new Error(isMissingFunction(err) ? SEALED_NOT_READY : errorText(err, 'Could not send that attachment. Please try again.'));
  }
  sealedCachePut(key, optimized);      // what you sent shows at once, without downloading it again (memory only)
  return { key, desc: sealed.desc };
}

// ----------------------------------------------------------------------------- stories & highlights

function mapStory(s: any): Story {
  return {
    ...s,
    mediaUrl: resolveMedia(s.mediaUrl),
    userAvatar: resolveMedia(s.userAvatar),
    authorLiveAvatarVideoUrl: s.authorLiveAvatarVideoUrl ? resolveMedia(s.authorLiveAvatarVideoUrl) : s.authorLiveAvatarVideoUrl,
    comments: (s.comments || []).map(mapComment)
  };
}

export async function fetchStories(): Promise<Story[]> {
  try {
    if (!(await currentSession())) return [];
    return ((await rpc<any[]>('active_stories')) || []).map(mapStory);
  } catch {
    return [];
  }
}

// Everything the home-page story tray shows in one call (migration 20261010000010): the live stories this person may see - their
// own, every public / business account's, the private accounts they follow - plus up to 10 random accounts to follow. Until that
// migration has been run the old list is used, so the tray keeps working either way (just without suggestions).
export async function fetchHomeStoryTray(): Promise<{ stories: Story[]; suggestions: StoryTraySuggestion[] }> {
  const empty = { stories: [] as Story[], suggestions: [] as StoryTraySuggestion[] };
  try {
    if (!(await currentSession())) return empty;
    try {
      const res = await rpc<any>('home_story_tray');
      if (res && Array.isArray(res.stories)) {
        return {
          stories: res.stories.map(mapStory),
          suggestions: (Array.isArray(res.suggestions) ? res.suggestions : [])
            .filter((x: any) => x && x.id && x.username)
            .map((x: any): StoryTraySuggestion => ({ ...x, avatar: resolveMedia(x.avatar) }))
        };
      }
    } catch (err) {
      console.warn('home_story_tray unavailable, using the plain story list:', err);
    }
    return { ...empty, stories: await fetchStories() };
  } catch {
    return empty;
  }
}

export async function createStory(storyData: Partial<Story>): Promise<Story> {
  try {
    const story = await rpc<any>('create_story', {
      p_media_url: toStoredMedia(storyData.mediaUrl),
      p_media_type: storyData.mediaType || 'image',
      p_stickers: storyData.stickers || [],
      p_close_friends: !!storyData.isCloseFriendsOnly
    });
    if (storyData.hasAiLabel && story?.id) await setContentAiLabel('story', story.id, storyData.aiSource === 'detected' ? 'detected' : 'creator');
    return mapStory(story);
  } catch (err) {
    throw new Error(errorText(err, 'Could not post your story.'));
  }
}

export async function recordStoryView(storyId: string) {
  try { return await rpc('record_story_view', { p_story: storyId }); } catch { return { success: false }; }
}

export async function toggleStoryLike(storyId: string): Promise<{ success: boolean; isLiked?: boolean; likesCount?: number; error?: string }> {
  try { return await rpc('toggle_story_like', { p_story: storyId }); } catch (err) { return { success: false, error: errorText(err, 'Could not like this story.') }; }
}

// Story polls (migration 20260927000001): one real vote per person per poll, keyed by the poll
// sticker's position in the story. `voters` is filled only for the story's own owner.
export interface StoryPollResult {
  counts: number[];
  total: number;
  myVote: number | null;
  voters: { username: string; option: number }[];
}

export async function fetchStoryPollResults(storyId: string): Promise<Record<string, StoryPollResult>> {
  try { return (await rpc<Record<string, StoryPollResult>>('story_poll_results', { p_story: storyId })) || {}; } catch { return {}; }
}

export async function voteStoryPoll(storyId: string, stickerIndex: number, option: number): Promise<{ success: boolean; poll?: StoryPollResult; error?: string }> {
  try {
    return await rpc('vote_story_poll', { p_story: storyId, p_sticker: stickerIndex, p_option: option });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not save your vote. Please try again.') };
  }
}

// Story "Notify me" sticker (migration 20261121000003): tap to get a notification when the time on the sticker comes.
export interface StoryNotifyState { mine: boolean; count: number }
export async function fetchStoryNotifyStatus(storyId: string): Promise<Record<string, StoryNotifyState>> {
  try { return (await rpc<Record<string, StoryNotifyState>>('story_notify_status', { p_story: storyId })) || {}; } catch { return {}; }
}
export async function toggleStoryNotify(storyId: string, stickerIndex: number, on: boolean): Promise<{ success: boolean; mine?: boolean; count?: number; error?: string }> {
  try {
    return await rpc('story_notify_toggle', { p_story: storyId, p_sticker: stickerIndex, p_on: on });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not set the reminder. Please try again.') };
  }
}

// Story Questions sticker (migration 20260930000001): free-text answers, private to the story's
// owner — never shown to other viewers, unlike poll results which everyone sees aggregated.
export interface StoryQuestionAnswer {
  id: string;
  username: string;
  avatar: string;
  answer: string;
  createdAt: string;
  /** The question was made anonymous: the server sent no name and no picture. */
  anonymous?: boolean;
}

export async function answerStoryQuestion(storyId: string, stickerIndex: number, answer: string): Promise<{ success: boolean; error?: string }> {
  try {
    return await rpc('answer_story_question', { p_story: storyId, p_sticker: stickerIndex, p_answer: answer });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not send your answer. Please try again.') };
  }
}

export async function fetchStoryQuestionResults(storyId: string): Promise<Record<string, StoryQuestionAnswer[]>> {
  try {
    // Newer servers answer { position: { anonymous, answers: [...] } }, older ones { position: [...] }: both are understood.
    const raw = (await rpc<Record<string, any>>('story_question_results', { p_story: storyId })) || {};
    const out: Record<string, StoryQuestionAnswer[]> = {};
    for (const [pos, value] of Object.entries(raw)) {
      if (Array.isArray(value)) { out[pos] = value; continue; }
      const anonymous = !!value?.anonymous;
      out[pos] = (Array.isArray(value?.answers) ? value.answers : []).map((a: StoryQuestionAnswer) => ({ ...a, anonymous }));
    }
    return out;
  } catch { return {}; }
}

// Today's real comments/likes for one story, by id, regardless of whether it's still in the live
// 24h tray — this is what a highlight page calls to layer live data on top of its fixed snapshot.
export async function fetchStoryById(storyId: string): Promise<Story | null> {
  try {
    const s = await rpc<any>('story_by_id', { p_story: storyId });
    return s ? mapStory(s) : null;
  } catch {
    return null;
  }
}

// Owner-only — the database refuses anyone but the story's own author.
export async function fetchStoryViewers(storyId: string): Promise<{ users: User[]; error?: string }> {
  try {
    const res = await rpc<{ users: User[] }>('story_viewers', { p_story: storyId });
    return { users: (res.users || []).map((u) => mapUser(u) as User) };
  } catch (err) {
    return { users: [], error: errorText(err, 'Only the story owner can see who viewed it.') };
  }
}

export async function addCommentToStory(storyId: string, text: string) {
  try {
    const res = await rpc<{ comment: any }>('add_story_comment', { p_story: storyId, p_text: text });
    return mapComment(res.comment);
  } catch (err) {
    console.error('Could not post the story comment:', err);
    return undefined;
  }
}

// Deleting a story also has to strip its snapshot out of that day's highlight (and remove the
// whole day's highlight if that was its last page) — a plain `.from('stories').delete()` can't do
// that second part, so this goes through delete_story() instead. The database also now refuses a
// direct delete on `stories` from any client, so this RPC is the only way to remove one.
export async function deleteStory(storyId: string): Promise<boolean> {
  try {
    const res = await rpc<{ success: boolean }>('delete_story', { p_story: storyId });
    return !!res?.success;
  } catch {
    return false;
  }
}

function mapHighlight(h: any): StoryHighlight {
  return {
    id: h.id,
    title: h.title,
    coverUrl: resolveMedia(h.coverUrl),
    dayKey: h.dayKey,
    isManual: !!h.isManual,
    items: (h.items || []).map((it: any) => ({ ...it, mediaUrl: resolveMedia(it.mediaUrl) }))
  };
}

// Every story is automatically part of a highlight now (grouped by the day it was posted) — pass
// the profile being viewed; omit it to fetch your own. See the 22 Sep story/highlight redesign.
export async function fetchHighlights(userId?: string): Promise<StoryHighlight[]> {
  try {
    if (!(await currentSession())) return [];
    const list = userId
      ? (await rpc<any[]>('highlights_for_user', { p_user: userId })) || []
      : (await rpc<any[]>('my_highlights')) || [];
    return list.map(mapHighlight);
  } catch {
    return [];
  }
}

/** Like fetchHighlights, but a failure (no session yet, a network hiccup) is `null`, never an empty list, so a screen can tell "none" from "could not load" and try again. */
export async function fetchHighlightsOrNull(userId?: string): Promise<StoryHighlight[] | null> {
  try {
    if (!(await currentSession())) return null;
    const list = userId
      ? (await rpc<any[]>('highlights_for_user', { p_user: userId }))
      : (await rpc<any[]>('my_highlights'));
    if (!Array.isArray(list)) return null;
    return list.map(mapHighlight);
  } catch {
    return null;
  }
}

export async function deleteHighlight(highlightId: string): Promise<boolean> {
  const { data, error } = await supabase.from('highlights').delete().eq('id', highlightId).select('id');
  return !error && Array.isArray(data) && data.length > 0;
}

// A highlight made directly from the profile — separate from the automatic per-day ones stories
// create, and never becomes (or is made from) a 24-hour story. See the manual-highlights migration.
export async function createManualHighlight(
  title: string,
  items: { mediaUrl: string; mediaType: 'image' | 'video' }[]
): Promise<{ success: boolean; highlightId?: string; error?: string }> {
  try {
    const res = await rpc<{ success: boolean; highlightId: string }>('create_manual_highlight', {
      p_title: title,
      p_items: items.map((it) => ({ mediaUrl: toStoredMedia(it.mediaUrl), mediaType: it.mediaType }))
    });
    return res;
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not create the highlight.') };
  }
}

// Any highlight you own can be renamed, including one made automatically from your stories.
export async function renameHighlight(highlightId: string, title: string): Promise<{ success: boolean; error?: string }> {
  try {
    return await rpc('rename_highlight', { p_highlight: highlightId, p_title: title });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not rename the highlight.') };
  }
}

export async function addToHighlight(
  highlightId: string,
  items: { mediaUrl: string; mediaType: 'image' | 'video' }[]
): Promise<{ success: boolean; error?: string }> {
  try {
    return await rpc('add_to_highlight', {
      p_highlight: highlightId,
      p_items: items.map((it) => ({ mediaUrl: toStoredMedia(it.mediaUrl), mediaType: it.mediaType }))
    });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not add to the highlight.') };
  }
}

export async function removeHighlightItem(highlightId: string, itemId: string): Promise<{ success: boolean; error?: string }> {
  try {
    return await rpc('remove_highlight_item', { p_highlight: highlightId, p_item_id: itemId });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not remove that item.') };
  }
}

// ----------------------------------------------------------------------------- reels

function mapReel(r: any): Reel {
  return {
    ...r,
    userAvatar: resolveMedia(r.userAvatar),
    authorLiveAvatarVideoUrl: r.authorLiveAvatarVideoUrl ? resolveMedia(r.authorLiveAvatarVideoUrl) : r.authorLiveAvatarVideoUrl,
    videoUrl: resolveMedia(r.videoUrl),
    thumbnailUrl: resolveMedia(r.thumbnailUrl),
    audioTrack: mapAudioTrack(r.audioTrack)
  };
}

// A smaller initial batch than the server's own default (100) — feed_reels() runs 3 EXISTS subqueries
// per reel (isLiked/isSaved/isFollowing) plus a join, so requesting 100 up front on every app load
// paid for 100 rows of that even though most viewers never get through them all in one sitting.
// ReelsView already reshuffles the same loaded set once a pass finishes (see shuffleReels there), so
// it doesn't need a deep pool to begin with.
export async function fetchReels(): Promise<Reel[]> {
  try {
    const session = await currentSession();
    if (!session) return [];
    const [list] = await Promise.all([rpc<any[]>('feed_reels', { p_limit: 20 }), syncSeenContent(session.user.id)]);
    return (list || []).map(mapReel);
  } catch {
    return [];
  }
}

// ----------------------------------------------------------------------------- long-form videos (Home)

function mapLongVideo(v: any): LongVideo {
  const renditions = Array.isArray(v.renditions) ? v.renditions.filter((r: any) => r && r.url && r.height > 0).map((r: any) => ({ height: Number(r.height), bytes: Number(r.bytes) || 0, url: resolveMedia(r.url) })) : [];
  return { ...v, renditions, userAvatar: resolveMedia(v.userAvatar), videoUrl: resolveMedia(v.videoUrl), thumbnailUrl: v.thumbnailUrl ? resolveMedia(v.thumbnailUrl) : v.thumbnailUrl };
}

// ----------------------------------------------------------------------------- pinned to the Feed page by the admin (migration 20261011000002)

export async function fetchPinnedFeedItems(): Promise<PinnedFeedItem[]> {
  try {
    if (!(await currentSession())) return [];
    const list = (await rpc<any[]>('pinned_feed_items')) || [];
    return list.map((x): PinnedFeedItem => ({
      kind: x.kind,
      itemId: x.itemId,
      pinnedAt: x.pinnedAt,
      post: x.post ? mapPost(x.post) : undefined,
      reel: x.reel ? mapReel(x.reel) : undefined,
      video: x.video ? mapLongVideo(x.video) : undefined
    }));
  } catch {
    return [];
  }
}

export async function setFeedItemPinned(kind: 'post' | 'reel' | 'video', itemId: string, pinned: boolean): Promise<{ success: boolean; pinned?: boolean; error?: string }> {
  try {
    const res = await rpc<any>('admin_set_feed_pin', { p_kind: kind, p_item: itemId, p_pinned: pinned });
    return { success: !!res?.success, pinned: !!res?.pinned };
  } catch (err) {
    return { success: false, error: errorText(err, pinned ? 'Could not pin that.' : 'Could not unpin that.') };
  }
}

export async function fetchLongVideos(): Promise<LongVideo[]> {
  try {
    if (!(await currentSession())) return [];
    return ((await rpc<any[]>('feed_long_videos')) || []).map(mapLongVideo);
  } catch {
    return [];
  }
}

export async function createLongVideo(data: {
  videoUrl: string; thumbnailUrl?: string; title?: string; description?: string; durationSeconds: number;
}): Promise<LongVideo> {
  const res = await rpc<{ video: any }>('create_long_video', {
    p_video_url: toStoredMedia(data.videoUrl),
    p_thumbnail_url: data.thumbnailUrl ? toStoredMedia(data.thumbnailUrl) : null,
    p_title: data.title || '',
    p_description: data.description || '',
    p_duration_seconds: Math.round(data.durationSeconds)
  });
  return mapLongVideo(res.video);
}

export async function toggleLikeLongVideo(videoId: string): Promise<{ isLiked: boolean; likesCount: number }> {
  try { return await rpc('toggle_long_video_like', { p_video: videoId }); } catch (err) { return { error: errorText(err, 'Could not update the like.') } as any; }
}

export async function recordLongVideoView(videoId: string) {
  try { return await rpc('record_long_video_view', { p_video: videoId }); } catch { return { success: false }; }
}

export async function deleteLongVideo(videoId: string): Promise<boolean> {
  try { await rpc('delete_long_video', { p_video: videoId }); return true; } catch { return false; }
}

// Used for a "?video=<id>" deep link or a shared-video chat card.
export async function fetchLongVideoById(videoId: string): Promise<LongVideo | null> {
  try {
    const video = await rpc<any>('get_long_video', { p_video: videoId });
    return video ? mapLongVideo(video) : null;
  } catch {
    return null;
  }
}

export async function fetchLongVideoComments(videoId: string, strict = false) {
  try {
    return await cached(`video-comments:${videoId}`, async () => {
      const res = await withRetry(() => rpc<{ comments: any[] }>('long_video_comments', { p_video: videoId }));
      return Array.isArray(res.comments) ? res.comments.map(mapComment) : [];
    });
  } catch (err) {
    console.error('Error fetching video comments:', err);
    if (strict) throw err;   // the comments sheet shows "could not load" with a Retry button instead of "no comments"
    return [];
  }
}

export async function addLongVideoComment(videoId: string, text: string, parentCommentId?: string, media?: CommentMediaInput) {
  try {
    const res = await rpc<{ comment: any }>('add_long_video_comment', {
      p_video: videoId,
      p_text: text || null,
      p_parent_comment: parentCommentId || null,
      p_media_url: media?.url || null,
      p_media_type: media?.type || null,
      p_media_duration: media?.duration || null
    });
    invalidateCache(`video-comments:${videoId}`);
    return mapComment(res.comment);
  } catch (err) {
    console.error('Could not post the comment:', err);
    throw new Error(errorText(err, 'Could not post the comment. Please try again.'));
  }
}

export async function deleteLongVideoComment(videoId: string, commentId: string) {
  const { data, error } = await supabase.from('comments').delete().eq('id', commentId).select('id');
  invalidateCache(`video-comments:${videoId}`);
  if (error || !data || data.length === 0) return { success: false, error: 'You can only delete your own comments.' };
  return { success: true };
}

export async function toggleLongVideoPinComment(videoId: string, commentId: string) {
  try {
    const res = await rpc('toggle_pin_comment', { p_comment: commentId });
    invalidateCache(`video-comments:${videoId}`);
    return res;
  } catch (err) {
    return { success: false, isPinned: false, error: errorText(err, 'Could not pin the comment.') };
  }
}

export async function toggleLongVideoCommentLike(videoId: string, commentId: string) {
  try {
    const res = await rpc<{ success: boolean; isLiked: boolean; likesCount: number }>('toggle_comment_like', { p_comment: commentId });
    invalidateCache(`video-comments:${videoId}`);
    return res;
  } catch (err) {
    return { success: false, isLiked: false, likesCount: 0, error: errorText(err, 'Could not update the like.') };
  }
}

export async function toggleSaveLongVideo(videoId: string): Promise<{ isSaved: boolean; savesCount: number }> {
  try { return await rpc('toggle_save_long_video', { p_video: videoId }); } catch (err) { return { error: errorText(err, 'Could not update the save.') } as any; }
}

export async function fetchSavedLongVideos(): Promise<LongVideo[]> {
  try {
    if (!(await currentSession())) return [];
    return ((await rpc<any[]>('saved_long_videos')) || []).map(mapLongVideo);
  } catch {
    return [];
  }
}

export async function fetchLikedLongVideos(): Promise<LongVideo[]> {
  try {
    if (!(await currentSession())) return [];
    return ((await rpc<any[]>('liked_long_videos')) || []).map(mapLongVideo);
  } catch {
    return [];
  }
}

export async function fetchLongVideoHistory(): Promise<LongVideo[]> {
  try {
    if (!(await currentSession())) return [];
    return ((await rpc<any[]>('history_long_videos')) || []).map(mapLongVideo);
  } catch {
    return [];
  }
}

// The lower-quality copies of a video (see utils/videoRenditions.ts); only the person who posted it can set them.
export async function setLongVideoRenditions(videoId: string, renditions: Array<{ height: number; url: string; bytes: number }>): Promise<boolean> {
  try { return !!(await rpc<{ success: boolean }>('set_long_video_renditions', { p_video: videoId, p_renditions: renditions }))?.success; } catch { return false; }
}

// Watch history (the Feed / Videos page): each video the person started watching, newest first, with when.
export async function removeFromWatchHistory(videoId: string): Promise<boolean> {
  try { return !!(await rpc<{ success: boolean }>('remove_from_watch_history', { p_video: videoId }))?.success; } catch { return false; }
}
export async function clearWatchHistory(): Promise<boolean> {
  try { return !!(await rpc<{ success: boolean }>('clear_watch_history'))?.success; } catch { return false; }
}

// The plan the person is on now, what renewing costs, and every NOOB Pro plan they ever had (bought, renewed, paid by a friend, won).
export interface SubscriptionHistory {
  current: { tier: string | null; billing: string | null; autoRenew: boolean; endsAt: string | null; purchasedAt: string | null; active: boolean; daysLeft: number | null; renewalPrice: number | null; balance: number; shortfall: number | null };
  history: Array<{ at: string; kind: 'purchase' | 'renewal' | 'friend' | 'prize'; tier: string | null; planName: string | null; billing: string | null; paid: number | null; listPrice: number | null; coupon: string | null; endsAt: string | null; paidBy: string | null }>;
  plans: Array<{ tier: string; monthly: number; yearly: number }>;
}
export async function fetchSubscriptionHistory(): Promise<{ ok: true; data: SubscriptionHistory; error?: undefined } | { ok: false; error: string; data?: undefined }> {
  try {
    return { ok: true, data: await rpc<SubscriptionHistory>('my_subscription_history') };
  } catch (err) {
    const m = errorText(err, 'Could not load your subscription history.');
    return { ok: false, error: /could not find the function|schema cache/i.test(m) ? 'The subscription history needs its database update. It will work as soon as that is done.' : m };
  }
}

// The optional emails (Pro reminders, form emails): on or off for this person. Security and payment emails are never switched off.
export async function fetchEmailUpdates(): Promise<boolean | null> {
  try { return (await rpc<boolean>('my_email_updates')) !== false; } catch { return null; }
}
export async function setEmailUpdates(on: boolean): Promise<boolean> {
  try { return (await rpc<boolean>('set_email_updates', { p_on: on })) === on; } catch { return false; }
}

// NOOB Pro REFUND (NOOB Support > Refund): what a refund would be right now, and the refund itself (the plan ends, the unused days go back to the Wallet at once).
export interface ProRefundQuote {
  eligible: boolean; reason?: string; tier?: string; planName?: string; billing?: string; paid?: number; periodDays?: number; daysUsed?: number;
  daysLeft?: number; charge?: number; refund?: number; paidAt?: string; endsAt?: string;
}
export async function fetchProRefundQuote(): Promise<{ ok: true; data: ProRefundQuote; error?: undefined } | { ok: false; error: string; data?: undefined }> {
  try {
    return { ok: true, data: await rpc<ProRefundQuote>('my_pro_refund_quote') };
  } catch (err) {
    const m = errorText(err, 'Could not check your refund.');
    return { ok: false, error: /could not find the function|schema cache/i.test(m) ? 'Refunds need their database update. They will work as soon as that is done.' : m };
  }
}
export async function refundProPlan(): Promise<{ ok: true; refund: number; user?: User; error?: undefined } | { ok: false; error: string; refund?: undefined; user?: undefined }> {
  try {
    const r = await rpc<{ success: boolean; refund: number; user?: User }>('refund_pro');
    return r?.success ? { ok: true, refund: Number(r.refund), user: r.user } : { ok: false, error: 'The refund could not be made.' };
  } catch (err) {
    return { ok: false, error: errorText(err, 'The refund could not be made.') };
  }
}

export async function fetchMyLongVideoPlaylists(): Promise<LongVideoPlaylist[]> {
  try {
    if (!(await currentSession())) return [];
    const res = (await rpc<any[]>('fetch_my_long_video_playlists')) || [];
    return res.map((p) => ({ ...p, coverThumbnail: p.coverThumbnail ? resolveMedia(p.coverThumbnail) : p.coverThumbnail }));
  } catch {
    return [];
  }
}

export async function fetchPlaylistsForVideo(videoId: string): Promise<(LongVideoPlaylist & { hasVideo: boolean })[]> {
  try {
    if (!(await currentSession())) return [];
    return (await rpc<any[]>('fetch_my_long_video_playlists_with_membership', { p_video_id: videoId })) || [];
  } catch {
    return [];
  }
}

// Same playlists as above (a playlist doesn't care whether a video came from NOOB Videos or the
// Feed) — just a Feed-post-flavored membership check and toggle, backed by post_playlist_items.
export async function fetchPlaylistsForPost(postId: string): Promise<(LongVideoPlaylist & { hasVideo: boolean })[]> {
  try {
    if (!(await currentSession())) return [];
    return (await rpc<any[]>('fetch_my_post_playlists_with_membership', { p_post_id: postId })) || [];
  } catch {
    return [];
  }
}

export async function togglePostInPlaylist(playlistId: string, postId: string): Promise<{ success: boolean; inPlaylist?: boolean; error?: string }> {
  try {
    return await rpc('toggle_post_in_playlist', { p_playlist_id: playlistId, p_post_id: postId });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not update the playlist.') };
  }
}

export async function createLongVideoPlaylist(name: string): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    return await rpc('create_long_video_playlist', { p_name: name });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not create the playlist.') };
  }
}

export async function renameLongVideoPlaylist(playlistId: string, name: string): Promise<{ success: boolean; error?: string }> {
  try {
    return await rpc('rename_long_video_playlist', { p_id: playlistId, p_name: name });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not rename the playlist.') };
  }
}

export async function deleteLongVideoPlaylist(playlistId: string): Promise<{ success: boolean; error?: string }> {
  try {
    return await rpc('delete_long_video_playlist', { p_id: playlistId });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not delete the playlist.') };
  }
}

export async function fetchLongVideoPlaylistItems(playlistId: string): Promise<LongVideo[]> {
  try {
    return ((await rpc<any[]>('fetch_long_video_playlist_items', { p_playlist_id: playlistId })) || []).map(mapLongVideo);
  } catch {
    return [];
  }
}

export async function toggleVideoInPlaylist(playlistId: string, videoId: string): Promise<{ success: boolean; inPlaylist?: boolean; error?: string }> {
  try {
    return await rpc('toggle_video_in_playlist', { p_playlist_id: playlistId, p_video_id: videoId });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not update the playlist.') };
  }
}

export async function toggleLongVideoComments(videoId: string): Promise<{ isCommentsDisabled: boolean }> {
  try { return await rpc('toggle_long_video_flag', { p_video: videoId, p_flag: 'comments' }); } catch (err) { return { error: errorText(err, 'You can only modify your own videos.') } as any; }
}

export async function toggleLongVideoLikeCount(videoId: string): Promise<{ isLikeCountHidden: boolean }> {
  try { return await rpc('toggle_long_video_flag', { p_video: videoId, p_flag: 'like_count' }); } catch (err) { return { error: errorText(err, 'You can only modify your own videos.') } as any; }
}

export async function updateLongVideo(videoId: string, data: { title?: string; description?: string; thumbnailUrl?: string }): Promise<LongVideo> {
  const res = await rpc<{ video: any }>('update_long_video', {
    p_video: videoId,
    p_title: data.title ?? null,
    p_description: data.description ?? null,
    p_thumbnail_url: data.thumbnailUrl ? toStoredMedia(data.thumbnailUrl) : null
  });
  return mapLongVideo(res.video);
}

/** Shows a video of up to 70 seconds in Reels too: the same file, nothing copied (migration 20261122000001). Returns the reel (the same one when it was added before). */
export async function addLongVideoToReels(videoId: string): Promise<Reel> {
  try {
    return mapReel(await rpc<any>('add_long_video_to_reels', { p_video: videoId }));
  } catch (err) {
    throw new Error(errorText(err, 'Could not add this video to Reels.'));
  }
}

/** The id of the reel made from this video, or null when it is not in Reels. */
export async function fetchLongVideoReelId(videoId: string): Promise<string | null> {
  try { return (await rpc<string | null>('long_video_reel_id', { p_video: videoId })) || null; } catch { return null; }
}

export async function fetchLongVideoLikers(videoId: string): Promise<{ users: User[]; error?: string }> {
  try {
    return await cached(`video-likers:${videoId}`, async () => {
      const res = await rpc<{ users: User[] }>('long_video_likers', { p_video: videoId });
      return { users: (res.users || []).map((u) => mapUser(u) as User) };
    });
  } catch (err) {
    return { users: [], error: errorText(err, 'Only the publisher can see who liked this.') };
  }
}

export async function fetchLongVideoViewers(videoId: string): Promise<{ users: User[]; error?: string }> {
  try {
    return await cached(`video-viewers:${videoId}`, async () => {
      const res = await rpc<{ users: User[] }>('long_video_viewers', { p_video: videoId });
      return { users: (res.users || []).map((u) => mapUser(u) as User) };
    });
  } catch (err) {
    return { users: [], error: errorText(err, 'Only the publisher can see who viewed it.') };
  }
}

// ----------------------------------------------------------------------------- Daily NOOB challenge
function mapDailyEntry(e: any): DailyChallengeEntry {
  return { ...e, userAvatar: resolveMedia(e.userAvatar), mediaUrl: resolveMedia(e.mediaUrl) };
}

export async function fetchDailyChallenge(): Promise<DailyChallenge | null> {
  try {
    const res = await rpc<any>('get_daily_challenge');
    return res as DailyChallenge;
  } catch {
    return null;
  }
}

export async function submitDailyChallengeEntry(data: { mediaUrl: string; mediaType: 'image' | 'video'; caption?: string }): Promise<{ success: boolean; error?: string }> {
  try {
    return await rpc('submit_daily_challenge_entry', {
      p_media_url: toStoredMedia(data.mediaUrl),
      p_media_type: data.mediaType,
      p_caption: data.caption || ''
    });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not submit your entry.') };
  }
}

export async function voteDailyChallengeEntry(entryId: string): Promise<{ success: boolean; error?: string }> {
  try {
    return await rpc('vote_daily_challenge_entry', { p_entry_id: entryId });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not cast your vote.') };
  }
}

export async function fetchDailyChallengeEntries(date?: string): Promise<DailyChallengeEntry[]> {
  try {
    const res = await rpc<any[]>('fetch_daily_challenge_entries', date ? { p_date: date } : {});
    return (res || []).map(mapDailyEntry);
  } catch {
    return [];
  }
}

export async function fetchDailyChampions(limit = 20): Promise<DailyChampion[]> {
  try {
    const res = await rpc<any[]>('fetch_daily_champions', { p_limit: limit });
    return (res || []).map((c: any) => ({
      ...c,
      userAvatar: resolveMedia(c.userAvatar),
      podium: Array.isArray(c.podium) ? c.podium.map((p: any) => ({ ...p, userAvatar: resolveMedia(p.userAvatar) })) : undefined
    }));
  } catch {
    return [];
  }
}

export async function deleteDailyChallengeEntry(entryId: string): Promise<{ success: boolean; error?: string }> {
  try {
    // the file is queued for removal by the database itself (and deleted on the server), nothing to do here
    const res = await rpc<any>('delete_daily_challenge_entry', { p_entry_id: entryId });
    return { success: !!res?.success };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not delete your entry.') };
  }
}

// Admin only — directly assigns 1st/2nd/3rd (and pays out their points) for a day's challenge from
// among that day's real entrants, instead of relying on vote counts. Refuses once that day's already
// settled (automatically or manually) so points can never be paid out twice for the same day.
export async function adminAssignDailyChallengeWinners(date: string, firstUserId: string, secondUserId?: string | null, thirdUserId?: string | null): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await rpc<any>('admin_assign_daily_challenge_winners', {
      p_date: date, p_first: firstUserId, p_second: secondUserId || null, p_third: thirdUserId || null
    });
    // the entries' files are queued for removal by the database itself (and deleted on the server)
    return { success: !!res?.success };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not assign winners for that day.') };
  }
}

// Admin only — sets (or schedules ahead) the task shown on Daily NOOB for a given day, overriding
// the auto-rotating prompt pool for that day.
export async function adminSetDailyChallenge(date: string, prompt: string): Promise<{ success: boolean; error?: string }> {
  try {
    return await rpc('admin_set_daily_challenge', { p_date: date, p_prompt: prompt });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not save that task.') };
  }
}

// ----------------------------------------------------------------------------- admin: Daily NOOB page, and the storage cleanup
export interface AdminDailyDay { date: string; entries: number; votes: number; settled: boolean; winner: string | null }
export interface AdminDailyOverview {
  today: string;
  date: string;
  prompt: string | null;
  customPrompt: string | null;
  settled: boolean;
  podium: Array<{ rank: number; userId: string; username: string; votesCount: number }>;
  entries: DailyChallengeEntry[];
  days: AdminDailyDay[];
  filesQueued: number;
}

// Everything the admin's Daily NOOB page shows, in one call. The server first settles any day that has ended (pays the winners, wipes the entries), so a finished day never
// shows up here with its entries.
export async function adminFetchDailyOverview(date?: string): Promise<{ success: boolean; overview?: AdminDailyOverview; error?: string }> {
  try {
    const res = await rpc<any>('admin_daily_overview', date ? { p_date: date } : {});
    return { success: true, overview: { ...res, entries: (res.entries || []).map(mapDailyEntry) } as AdminDailyOverview };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not load Daily NOOB.') };
  }
}

export interface AdminStorageOverview {
  files: number;
  bytes: number;
  folders: Array<{ folder: string; files: number; bytes: number }>;
  queue: { pending: number; due: number; failed: number; bytes: number };
  cleanupEnabled: boolean;
  serverCleanupReady: boolean;
}
export interface AdminUnusedScan { files: number; bytes: number; folders: Array<{ folder: string; files: number; bytes: number }>; sample: string[] }

export async function adminFetchStorageOverview(): Promise<{ success: boolean; overview?: AdminStorageOverview; error?: string }> {
  try {
    return { success: true, overview: await rpc<AdminStorageOverview>('admin_storage_overview') };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not read the storage overview.') };
  }
}

export interface AdminStoragePerson { userId: string; username: string | null; displayName: string | null; files: number; bytes: number; exempt: boolean; overLimit: boolean }
export async function adminFetchStorageByPerson(limit = 50): Promise<{ success: boolean; capBytes?: number | null; people?: AdminStoragePerson[]; error?: string }> {
  try {
    const res = await rpc<{ capBytes: number | null; people: AdminStoragePerson[] }>('admin_storage_by_person', { p_limit: limit });
    return { success: true, capBytes: typeof res.capBytes === 'number' ? res.capBytes : null, people: Array.isArray(res.people) ? res.people : [] };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not read the storage use per person.') };
  }
}

export interface AdminClientError {
  fingerprint: string; kind: 'error' | 'rejection' | 'boundary' | 'user_report'; totalCount: number; firstSeen: string; lastSeen: string;
  page: string; appVersion: string; platform: string; message: string; stack: string | null; note: string | null; users: number;
}
/** The error reports (admins only; the database refuses anybody else). */
export async function adminFetchClientErrors(days = 7): Promise<{ success: boolean; errors?: AdminClientError[]; error?: string }> {
  try {
    const rows = await rpc<any[]>('admin_client_errors', { p_limit: 200, p_since: `${Math.max(1, Math.min(30, Math.floor(days)))} days` });
    return {
      success: true,
      errors: (rows || []).map((r) => ({
        fingerprint: r.fingerprint, kind: r.kind, totalCount: Number(r.total_count) || 1, firstSeen: r.first_seen, lastSeen: r.last_seen, page: r.page || '', appVersion: r.app_version || '',
        platform: r.platform || '', message: r.message || '', stack: r.stack ?? null, note: r.note ?? null, users: Number(r.users) || 0
      }))
    };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not read the error reports.') };
  }
}
export async function adminClearClientErrors(): Promise<{ success: boolean; removed?: number; error?: string }> {
  try {
    return { success: true, removed: Number(await rpc<number>('admin_clear_client_errors')) || 0 };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not clear the error reports.') };
  }
}

export async function adminSetMediaCleanup(on: boolean): Promise<{ success: boolean; error?: string }> {
  try {
    await rpc('admin_set_media_cleanup', { p_on: on });
    return { success: true };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not change that setting.') };
  }
}

export async function adminScanUnusedMedia(minAgeDays = 3): Promise<{ success: boolean; scan?: AdminUnusedScan; error?: string }> {
  try {
    return { success: true, scan: await rpc<AdminUnusedScan>('admin_media_scan', { p_min_age_days: minAgeDays }) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not look for unused files.') };
  }
}

export async function adminQueueUnusedMedia(minAgeDays = 3, limit = 500): Promise<{ success: boolean; queued?: number; remaining?: number; error?: string }> {
  try {
    const res = await rpc<{ queued: number; remaining: number }>('admin_media_queue_unused', { p_min_age_days: minAgeDays, p_limit: limit });
    return { success: true, queued: res.queued, remaining: res.remaining };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not queue the unused files.') };
  }
}

export async function adminCancelMediaQueue(): Promise<{ success: boolean; cancelled?: number; error?: string }> {
  try {
    const res = await rpc<{ cancelled: number }>('admin_media_trash_cancel');
    return { success: true, cancelled: res.cancelled };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not cancel the queue.') };
  }
}

// "Remove due files now": the server normally does this by itself (every 10 minutes); this does the same from the admin's own session, which may delete any file in storage,
// so it also works before the server's function has been updated. The database picks the files (due, and not used by anything), this removes them and reports back.
export async function adminRemoveDueMediaNow(): Promise<{ success: boolean; removed: number; error?: string }> {
  let removed = 0;
  try {
    for (let round = 0; round < 20; round++) {
      const keys = ((await rpc<string[]>('admin_media_purge_take', { p_limit: 50 })) || []).filter((k) => typeof k === 'string' && k.length > 0);
      if (keys.length === 0) break;
      const { error } = await supabase.storage.from(MEDIA_BUCKET).remove(keys);
      await rpc('admin_media_purge_done', { p_keys: keys, p_error: error ? String(error.message || 'remove failed').slice(0, 200) : null });
      if (error) return { success: false, removed, error: error.message || 'Storage refused to remove the files.' };
      removed += keys.length;
      if (keys.length < 50) break;
    }
    return { success: true, removed };
  } catch (err) {
    return { success: false, removed, error: errorText(err, 'Could not remove the files.') };
  }
}

// Called when the app starts: asks the server to settle finished Daily NOOB days and empty the deletion queue (it does nothing if it already did so in the last 10 minutes).
// Never shows or throws anything - the cleanup is not something a person should ever wait for or hear about.
export function pokeMediaCleanup(): void {
  try { void Promise.resolve(supabase.rpc('poke_media_cleanup')).then(() => undefined, () => undefined); } catch { /* not important */ }
}

// ---- Hashtag pages and editing a caption after publishing (supabase/migrations/20261112000001_hashtags_and_edit_post.sql) ----
export type HashtagSort = 'new' | 'top';
const dropHashtagCache = () => { for (const k of [...shortCache.keys()]) if (k.startsWith('tag:')) shortCache.delete(k); };

/** Posts that carry #tag, that this person is allowed to see (same visibility as opening a post by its link). Cached for a few seconds. */
export async function fetchPostsByHashtag(tag: string, sort: HashtagSort = 'new', offset = 0, limit = 60): Promise<Post[]> {
  const t = String(tag || '').replace(/^#+/, '').trim().toLowerCase();
  return cached(`tag:p:${t}:${sort}:${offset}:${limit}`, async () => mapPosts(await rpc<any[]>('posts_by_hashtag', { p_tag: t, p_limit: limit, p_offset: offset, p_sort: sort })));
}

export async function fetchReelsByHashtag(tag: string, sort: HashtagSort = 'new', offset = 0, limit = 60): Promise<Reel[]> {
  const t = String(tag || '').replace(/^#+/, '').trim().toLowerCase();
  return cached(`tag:r:${t}:${sort}:${offset}:${limit}`, async () => {
    const list = await rpc<any[]>('reels_by_hashtag', { p_tag: t, p_limit: limit, p_offset: offset, p_sort: sort });
    return Array.isArray(list) ? list.map(mapReel) : [];
  });
}

export async function fetchHashtagCounts(tag: string): Promise<{ posts: number; reels: number }> {
  const t = String(tag || '').replace(/^#+/, '').trim().toLowerCase();
  return cached(`tag:c:${t}`, async () => {
    const r = await rpc<any>('hashtag_counts', { p_tag: t });
    return { posts: Number(r?.posts) || 0, reels: Number(r?.reels) || 0 };
  });
}

/** Owner only: changes the caption of a post; the hashtags follow the new caption. Returns the post as the server now has it, or an error text. */
export async function updatePostCaption(postId: string, caption: string): Promise<{ success: boolean; post?: Post; error?: string }> {
  try {
    const res = await rpc<any>('update_post_caption', { p_post: postId, p_caption: caption });
    dropHashtagCache();
    return { success: true, post: mapPost(res) };
  } catch (err) {
    return { success: false, error: errorText(err, 'The caption could not be saved.') };
  }
}

export async function updateReelCaption(reelId: string, caption: string): Promise<{ success: boolean; reel?: Reel; error?: string }> {
  try {
    const res = await rpc<any>('update_reel_caption', { p_reel: reelId, p_caption: caption });
    dropHashtagCache();
    return { success: true, reel: mapReel(res) };
  } catch (err) {
    return { success: false, error: errorText(err, 'The caption could not be saved.') };
  }
}

// Used for a "?reel=<id>" deep link or a shared-reel chat card — see fetchPostById's comment.
export async function fetchReelById(reelId: string): Promise<Reel | null> {
  try {
    const res = await rpc<any>('reel_by_id', { p_reel: reelId });
    return res ? mapReel(res) : null;
  } catch {
    return null;
  }
}

export async function createReel(reelData: Partial<Reel>): Promise<Reel> {
  try {
    const reel = await rpc<any>('create_reel', {
      p_video_url: toStoredMedia(reelData.videoUrl),
      p_thumbnail_url: toStoredMedia(reelData.thumbnailUrl),
      p_caption: reelData.caption || '',
      p_audio: storedAudioTrack(reelData.audioTrack),
      p_hashtags: reelData.hashtags || [],
      p_category: reelData.category || 'others'
    });
    if (reelData.hasAiLabel && reel?.id) await setContentAiLabel('reel', reel.id, reelData.aiSource === 'detected' ? 'detected' : 'creator');
    return mapReel(reel);
  } catch (err) {
    throw new Error(errorText(err, 'Failed to publish reel.'));
  }
}

export async function toggleLikeReel(reelId: string): Promise<{ isLiked: boolean; likesCount: number }> {
  try { return await rpc('toggle_reel_like', { p_reel: reelId }); } catch (err) { return { error: errorText(err, 'Could not update the like.') } as any; }
}

export async function fetchReelLikers(reelId: string): Promise<{ users: User[] }> {
  try {
    return await cached(`reel-likers:${reelId}`, async () => {
      const res = await rpc<{ users: User[] }>('reel_likers', { p_reel: reelId });
      return { users: (res.users || []).map((u) => mapUser(u) as User) };
    });
  } catch {
    return { users: [] };
  }
}

// Owner-only — the database refuses anyone but the reel's own author.
export async function fetchReelViewers(reelId: string): Promise<{ users: User[]; error?: string }> {
  try {
    return await cached(`reel-viewers:${reelId}`, async () => {
      const res = await rpc<{ users: User[] }>('reel_viewers', { p_reel: reelId });
      return { users: (res.users || []).map((u) => mapUser(u) as User) };
    });
  } catch (err) {
    return { users: [], error: errorText(err, 'Only the reel owner can see who viewed it.') };
  }
}

export async function toggleSaveReel(reelId: string): Promise<{ isSaved: boolean; savesCount: number }> {
  try { return await rpc('toggle_reel_save', { p_reel: reelId }); } catch (err) { return { error: errorText(err, 'Could not update the save.') } as any; }
}

export async function fetchReelComments(reelId: string) {
  try {
    return await cached(`reel-comments:${reelId}`, async () => {
      const res = await rpc<{ comments: any[] }>('reel_comments', { p_reel: reelId });
      return Array.isArray(res.comments) ? res.comments.map(mapComment) : [];
    });
  } catch (err) {
    console.error('Error fetching reel comments:', err);
    return [];
  }
}

/** One page of a reel's comments; same rules as fetchCommentsPage. */
export async function fetchReelCommentsPage(reelId: string, offset = 0): Promise<CommentsPage> {
  const key = `reel-comments-page:${reelId}`;
  const load = async (): Promise<CommentsPage> => {
    try {
      const res = await rpc<any>('reel_comments_threads', { p_reel: reelId, p_limit: THREAD_PAGE_SIZE, p_offset: offset });
      const comments = Array.isArray(res?.comments) ? res.comments.map(mapComment) : [];
      return { comments, hasMore: !!res?.hasMore, topCount: Number(res?.topCount) || 0, total: Number(res?.total) || comments.length };
    } catch (err) {
      if (!isMissingRpc(err)) throw err;
      let comments: any[];
      try {
        const res = await rpc<{ comments: any[] }>('reel_comments_page', { p_reel: reelId, p_limit: LIST_PAGE_SIZE, p_offset: offset });
        comments = Array.isArray(res.comments) ? res.comments.map(mapComment) : [];
      } catch (e2) {
        if (!isMissingRpc(e2)) throw e2;
        comments = offset > 0 ? [] : ((await fetchReelComments(reelId)) as any[]);
      }
      return { comments, hasMore: comments.length >= LIST_PAGE_SIZE, topCount: comments.length, total: comments.length };
    }
  };
  try {
    if (offset > 0) return await withRetry(load);
    const hit = shortCache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.data as CommentsPage;
    const page = await withRetry(load);
    if (page.comments.length > 0) shortCache.set(key, { at: Date.now(), data: page });
    return page;
  } catch (err) {
    console.error('Error fetching reel comments:', err);
    return { comments: [], hasMore: false, failed: true };
  }
}

export async function addReelComment(reelId: string, text: string, parentCommentId?: string, media?: CommentMediaInput) {
  try {
    const res = await rpc<{ comment: any }>('add_reel_comment', {
      p_reel: reelId,
      p_text: text || null,
      p_parent_comment: parentCommentId || null,
      p_media_url: media?.url || null,
      p_media_type: media?.type || null,
      p_media_duration: media?.duration || null
    });
    invalidateCache(`reel-comments:${reelId}`); invalidateCache(`reel-comments-page:${reelId}`);
    return mapComment(res.comment);
  } catch (err) {
    throw new Error(errorText(err, 'Could not post the comment.'));
  }
}

export async function recordReelView(reelId: string) {
  const session = await currentSession();
  if (session) markSeen(session.user.id, 'reels', reelId);
  try { return await rpc('record_reel_view', { p_reel: reelId }); } catch { return { success: false }; }
}

export async function fetchReelHistory(): Promise<Reel[]> {
  try {
    if (!(await currentSession())) return [];
    return ((await rpc<any[]>('reel_history')) || []).map(mapReel);
  } catch {
    return [];
  }
}

export async function deleteReel(reelId: string): Promise<boolean> {
  const { data, error } = await supabase.from('reels').delete().eq('id', reelId).select('id');
  return !error && Array.isArray(data) && data.length > 0;
}

// ----------------------------------------------------------------------------- music

function mapTrack(t: any): MusicTrack {
  return { ...t, audioUrl: resolveMedia(t.audioUrl), coverUrl: resolveMedia(t.coverUrl), uploaderAvatar: resolveMedia(t.uploaderAvatar) };
}

export async function fetchMusicTracks(): Promise<MusicTrack[]> {
  try {
    if (!(await currentSession())) return [];
    return ((await rpc<any[]>('list_music_tracks')) || []).map(mapTrack);
  } catch {
    return [];
  }
}

/** One page of songs (newest first), `offset` songs skipped. Falls back to the whole (capped) list while the migration is not run. failed = the call did not work (the caller keeps what it has). */
export async function fetchMusicTracksPage(offset = 0, limit = LIST_PAGE_SIZE): Promise<{ tracks: MusicTrack[]; hasMore: boolean; failed?: boolean }> {
  try {
    if (!(await currentSession())) return { tracks: [], hasMore: false };
    try {
      const rows = (await rpc<any[]>('list_music_tracks_page', { p_limit: limit, p_offset: offset })) || [];
      return { tracks: rows.map(mapTrack), hasMore: rows.length >= limit };
    } catch (err) {
      if (!isMissingRpc(err)) throw err;
      if (offset > 0) return { tracks: [], hasMore: false };
      return { tracks: await fetchMusicTracks(), hasMore: false };
    }
  } catch {
    return { tracks: [], hasMore: false, failed: true };
  }
}

export async function uploadMusicTrack(trackData: {
  title: string;
  artist?: string;
  genre?: string;
  audioUrl: string;
  coverUrl?: string;
  duration?: string;
}): Promise<{ success: boolean; track: MusicTrack }> {
  try {
    const res = await rpc<any>('upload_music_track', {
      p: { ...trackData, audioUrl: toStoredMedia(trackData.audioUrl), coverUrl: toStoredMedia(trackData.coverUrl) }
    });
    return { success: true, track: mapTrack(res.track) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not upload the track.') } as any;
  }
}

export async function toggleLikeMusicTrack(trackId: string): Promise<{ success: boolean; isLiked: boolean; likesCount: number }> {
  try { return await rpc('toggle_music_like', { p_track: trackId }); } catch (err) { return { success: false, error: errorText(err, 'Could not update the like.') } as any; }
}

// Renaming is restricted (in the database) to the account that uploaded the track.
export async function renameMusicTrack(trackId: string, title: string): Promise<{ success: boolean; track?: MusicTrack; error?: string }> {
  try {
    const res = await rpc<any>('rename_music_track', { p_track: trackId, p_title: title });
    return { success: true, track: mapTrack(res.track) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not rename the track.') };
  }
}

// Changing a track's cover is uploader-only, same as renaming — and permanently deletes the
// previous cover file from storage right after the new one is saved (the RPC hands back the old
// cover_url; skipped if it isn't a real bucket key, e.g. an older track still on its original
// external placeholder image from before covers were required).
export async function updateMusicTrackCover(trackId: string, newCoverUrl: string): Promise<{ success: boolean; track?: MusicTrack; error?: string }> {
  try {
    const res = await rpc<{ success: boolean; track: any; oldCoverUrl?: string }>('update_music_track_cover', {
      p_track: trackId,
      p_cover_url: toStoredMedia(newCoverUrl)
    });
    const oldKey = toStoredMedia(res.oldCoverUrl);
    if (oldKey && !/^https?:\/\//i.test(oldKey)) {
      await supabase.storage.from(MEDIA_BUCKET).remove([oldKey]);
    }
    return { success: true, track: mapTrack(res.track) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not update the cover image.') };
  }
}

// Admin-only, permanent: removes the row (delete_music_track, which also verifies admin rights
// server-side — the client-side check gating the button is not real security on its own) and
// then the actual audio/cover files from storage. The RPC hands back which storage keys to
// remove; a track uploaded without its own cover just falls back to an external placeholder URL
// (never a real bucket key), so that's skipped rather than mistakenly asked to delete someone
// else's URL. The row is already gone by the time storage cleanup runs, so a storage failure
// here is surfaced but doesn't leave the track resurrected — same trade-off already accepted
// everywhere else in this app that deletes content (nothing else cleans up storage at all today).
export async function deleteMusicTrack(trackId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await rpc<{ success: boolean; audioUrl?: string; coverUrl?: string }>('delete_music_track', { p_track: trackId });
    const keys = [toStoredMedia(res.audioUrl), toStoredMedia(res.coverUrl)].filter(
      (k) => k && !/^https?:\/\//i.test(k)
    ) as string[];
    if (keys.length > 0) {
      const { error } = await supabase.storage.from(MEDIA_BUCKET).remove(keys);
      if (error) return { success: true, error: 'Track deleted, but its file could not be cleared from storage.' };
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not delete this track.') };
  }
}

// ----------------------------------------------------------------------------- custom stickers

export interface MyCustomSticker {
  id: string;
  title: string;
  url: string;
}

export async function fetchMyStickers(): Promise<MyCustomSticker[]> {
  try {
    if (!(await currentSession())) return [];
    return ((await rpc<MyCustomSticker[]>('my_stickers')) || []).map((s) => ({ ...s, url: resolveMedia(s.url) }));
  } catch {
    return [];
  }
}

export async function uploadCustomSticker(file: File, title?: string): Promise<{ success: boolean; error?: string }> {
  try {
    const uploaded = await uploadMediaFile(file, 'stickers');
    await rpc('add_sticker', { p_key: uploaded.objectKey, p_title: title || null });
    return { success: true };
  } catch (err) {
    return { success: false, error: errorText(err, 'Failed to upload sticker.') };
  }
}

export async function deleteCustomSticker(id: string): Promise<{ success: boolean; error?: string }> {
  const { data, error } = await supabase.from('custom_stickers').delete().eq('id', id).select('id');
  if (error || !data || data.length === 0) return { success: false, error: 'You can only delete stickers from your own gallery.' };
  return { success: true };
}

// ----------------------------------------------------------------------------- saved collections

function mapCollection(c: any): SavedCollection {
  return { ...c, coverUrl: resolveMedia(c.coverUrl), coverImage: resolveMedia(c.coverUrl) };
}

export async function fetchCollections(): Promise<SavedCollection[]> {
  try {
    if (!(await currentSession())) return [];
    return ((await rpc<any[]>('my_collections')) || []).map(mapCollection);
  } catch {
    return [];
  }
}

export async function createCollection(payload: Partial<SavedCollection>): Promise<SavedCollection> {
  try {
    const res = await rpc<any>('create_collection', { p_name: payload.name || null, p_cover_url: toStoredMedia(payload.coverUrl || payload.coverImage) || null });
    return mapCollection(res.collection);
  } catch (err) {
    throw new Error(errorText(err, 'Could not create the collection.'));
  }
}

export async function addPostToCollection(collectionId: string, postId: string) {
  try {
    const res = await rpc<any>('add_post_to_collection', { p_collection: collectionId, p_post: postId });
    return { ...res, collection: res.collection ? mapCollection(res.collection) : res.collection };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not add the post.') };
  }
}

export async function removePostFromCollection(collectionId: string, postId: string) {
  try {
    const res = await rpc<any>('remove_post_from_collection', { p_collection: collectionId, p_post: postId });
    return { ...res, collection: res.collection ? mapCollection(res.collection) : res.collection };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not remove the post.') };
  }
}

export async function renameCollection(collectionId: string, name: string) {
  try {
    const res = await rpc<any>('rename_collection', { p_collection: collectionId, p_name: name });
    return { ...res, collection: res.collection ? mapCollection(res.collection) : res.collection };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not rename the collection.') };
  }
}

export async function deleteCollection(collectionId: string) {
  try {
    await rpc<any>('delete_collection', { p_collection: collectionId });
    return { success: true };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not delete the collection.') };
  }
}

// ----------------------------------------------------------------------------- chats & messages

// The database sends "no value" as null; the old server simply left the key out. Screens were written for that.
function dropNulls<T extends Record<string, any>>(o: T): T {
  const out: any = {};
  for (const [k, v] of Object.entries(o)) if (v !== null) out[k] = v;
  return out;
}

// A locked (end-to-end encrypted) message arrives with its envelope in "e2ee". Screens never see the envelope: the places that receive
// chat messages open it right after mapping (see unlockMessages); anywhere else it is shown as locked rather than as an empty message.
function mapMessage(m: any, keepLocked = false): Message {
  const out: any = dropNulls(m);
  if (out.e2ee && !keepLocked) { delete out.e2ee; out.encrypted = true; out.locked = 'no-key'; }
  if (m.senderAvatar) out.senderAvatar = resolveMedia(m.senderAvatar);
  if (m.mediaUrl) out.mediaUrl = resolveMedia(m.mediaUrl);
  if (m.sharedTrack) {
    out.sharedTrack = {
      ...m.sharedTrack,
      coverUrl: m.sharedTrack.coverUrl ? resolveMedia(m.sharedTrack.coverUrl) : m.sharedTrack.coverUrl,
      audioUrl: m.sharedTrack.audioUrl ? resolveMedia(m.sharedTrack.audioUrl) : m.sharedTrack.audioUrl
    };
  }
  if (m.sharedProfile) out.sharedProfile = { ...m.sharedProfile, avatar: resolveMedia(m.sharedProfile.avatar) };
  if (m.sharedPost) {
    out.sharedPost = {
      ...m.sharedPost,
      authorAvatar: resolveMedia(m.sharedPost.authorAvatar),
      thumbnailUrl: m.sharedPost.thumbnailUrl ? resolveMedia(m.sharedPost.thumbnailUrl) : m.sharedPost.thumbnailUrl
    };
  }
  return out as Message;
}

function mapChat(c: any, keepLocked = false): ChatConversation {
  const out: any = dropNulls(c);
  if (c.avatar) out.avatar = resolveMedia(c.avatar);
  out.participants = (c.participants || []).map((p: any) => ({ ...p, avatar: resolveMedia(p.avatar) }));
  if (c.lastMessage) out.lastMessage = mapMessage(c.lastMessage, keepLocked);
  return out as ChatConversation;
}

// A group photo picked on a screen may arrive as an inline "data:" string — upload it as a real file first.
async function storedAvatarFor(value?: string | null): Promise<string | null> {
  if (!value) return null;
  if (value.startsWith('data:')) {
    const file = dataUriToFile(value, 'group');
    return file ? (await uploadToStorage(file, 'avatars')).objectKey : null;
  }
  return toStoredMedia(value);
}

// ----------------------------------------------------------------------------- end-to-end encryption
// This device's chat keys, and locking / opening messages. See src/e2ee/service.ts for the rules it keeps.
const seenStore = {
  get: (k: string): string | null => { try { return localStorage.getItem(`noob_e2ee_seen_v1_${k}`); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(`noob_e2ee_seen_v1_${k}`, v); } catch { /* remembered next time */ } }
};


const webLocks = typeof navigator !== 'undefined' ? (navigator as any).locks : undefined;

export const e2ee = createE2ee({
  rpc,
  userId: async () => (await currentSession())?.user?.id ?? null,
  storeFor: (id) => browserKeyStore(id),
  seen: seenStore,
  lock: webLocks?.request ? <T,>(name: string, fn: () => Promise<T>) => webLocks.request(name, fn) as Promise<T> : undefined,
  deviceLabel
});

const { unlockOne, unlockMessages, prepareSend, prepareEdit } = bindMessages(e2ee);

/** The list of chats, or null when it could not be fetched (no session yet, the network, the server): the caller then KEEPS what it shows and tries again, instead of showing "no conversations". */
export async function fetchChatsStrict(): Promise<ChatConversation[] | null> {
  try {
    if (!(await currentSession())) return null;
    const rows = await rpc<any[] | null>('my_chats');
    if (!Array.isArray(rows)) return null;
    const chats = rows.map((c) => mapChat(c, true));
    await Promise.all(chats.map(async (c) => { if (c.lastMessage) c.lastMessage = await unlockOne(c.id, c.lastMessage); }));
    return chats;
  } catch {
    return null;
  }
}

export async function fetchChats(): Promise<ChatConversation[]> {
  return (await fetchChatsStrict()) ?? [];
}

// Just the numbers behind the unread-chats badge (migration 20261011000001) instead of the whole chat list. null = not installed yet
// or the call failed, so the caller can fall back to the full list.
export async function fetchUnreadChatSummary(): Promise<{ unreadChats: number; unreadMessages: number } | null> {
  try {
    if (!(await currentSession())) return { unreadChats: 0, unreadMessages: 0 };
    const res = await rpc<any>('my_unread_chat_summary');
    if (res && typeof res.unreadChats === 'number') return { unreadChats: res.unreadChats, unreadMessages: Number(res.unreadMessages) || 0 };
    return null;
  } catch {
    return null;
  }
}

export async function createChat(payload: {
  participantIds: string[];
  isGroup?: boolean;
  name?: string;
  avatar?: string;
  description?: string;
}): Promise<ChatConversation> {
  try {
    const res = await rpc<any>('create_chat', {
      p_participant_ids: payload.participantIds || [],
      p_is_group: !!payload.isGroup,
      p_name: payload.name || null,
      p_avatar: await storedAvatarFor(payload.avatar),
      p_description: payload.description || null
    });
    return mapChat(res.chat);
  } catch (err) {
    throw new Error(errorText(err, 'Failed to create chat'));
  }
}

export async function deleteChat(chatId: string): Promise<boolean> {
  try {
    const res = await rpc<{ success: boolean }>('delete_chat', { p_chat: chatId });
    return !!res?.success;
  } catch {
    return false;
  }
}

// `after` (an already-held message's createdAt) switches this to an incremental fetch — only
// messages that are new, or have changed (edited, reacted to, etc.) since then — instead of
// re-downloading the whole recent history on every poll/realtime tick. Omit it for a fresh/full load.
export async function fetchMessages(chatId: string, after?: string): Promise<Message[]> {
  return (await fetchMessageUpdates(chatId, after)).messages;
}

/** The messages of a chat, or null when they could not be fetched (so the caller keeps what it shows instead of an empty chat). */
export async function fetchMessagesStrict(chatId: string): Promise<Message[] | null> {
  void flushSealedAttach(); // opening a chat: retry any locked attachment that was sent but not yet tied to its message
  try {
    const res = await rpc<{ messages: any[] } | null>('chat_messages', { p_chat: chatId, p_after: null });
    if (!res || !Array.isArray(res.messages)) return null;
    return await unlockMessages(chatId, res.messages.map((m) => mapMessage(m, true)));
  } catch {
    return null;
  }
}

// Same, and also says which messages this person has deleted for themselves since (on another device), so this screen can drop them too.
export async function fetchMessageUpdates(chatId: string, after?: string): Promise<{ messages: Message[]; hiddenIds: string[] }> {
  try {
    const res = await rpc<{ messages: any[]; hiddenIds?: string[] }>('chat_messages', { p_chat: chatId, p_after: after || null });
    const messages = await unlockMessages(chatId, (res.messages || []).map((m) => mapMessage(m, true)));
    return { messages, hiddenIds: Array.isArray(res.hiddenIds) ? res.hiddenIds : [] };
  } catch {
    return { messages: [], hiddenIds: [] };
  }
}

// "Delete for me": the message disappears from THIS person's chat only. Everyone else (and the sender) still has it.
export async function hideMessageForMe(messageId: string): Promise<boolean> {
  try {
    const res = await rpc<{ success: boolean }>('hide_message_for_me', { p_message: messageId });
    return !!res?.success;
  } catch {
    return false;
  }
}

// Locked attachments whose follow-up "attach" call failed. Only {messageId, storage name} - no file key - and only in memory.
const pendingSealedAttach: { messageId: string; key: string }[] = [];
let flushingSealedAttach = false;
function queueSealedAttach(messageId: string, key: string): void {
  if (!pendingSealedAttach.some((p) => p.key === key)) pendingSealedAttach.push({ messageId, key });
}
export async function flushSealedAttach(): Promise<void> {
  if (flushingSealedAttach || pendingSealedAttach.length === 0) return;
  flushingSealedAttach = true;
  try {
    for (const item of [...pendingSealedAttach]) {
      try { await rpc('attach_sealed_media', { p_message: item.messageId, p_key: item.key }); }
      catch (err) {
        // "does not belong" means it is already tied or the message is gone: nothing left to do. Anything else (offline, server) stays queued.
        if (!/does not belong/i.test(errorText(err, ''))) continue;
      }
      const i = pendingSealedAttach.findIndex((p) => p.key === item.key);
      if (i >= 0) pendingSealedAttach.splice(i, 1);
    }
  } finally { flushingSealedAttach = false; }
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void flushSealedAttach(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void flushSealedAttach(); });
}

export async function sendMessage(chatId: string, payload: Partial<Message>): Promise<Message & { aiResponse?: Message }> {
  try {
    let media = payload.mediaUrl || '';
    if (media.startsWith('data:')) {
      const file = dataUriToFile(media, 'chat');
      media = file ? (await uploadToStorage(file, 'posts')).objectKey : '';
    }
    // A text message (or a GIF / sticker, which is only a link to a picture) in a chat that CAN be locked is locked on this device. If it can
    // not be locked the message FAILS: it is never quietly sent readable instead. A picture, video or voice note is locked first (prepareChatAttachment) and arrives here as `sealed`.
    const storedMedia = toStoredMedia(media);
    const lockedPayload = await prepareSend(chatId, {
      text: payload.text, storedMedia, mediaType: payload.mediaType, sharedTrack: payload.sharedTrack, gameInvite: payload.gameInvite,
      sharedProfileUserId: payload.sharedProfileUserId, sharedPostId: payload.sharedPostId,
      audioDuration: payload.audioDuration, scheduledAt: payload.scheduledAt, replyToId: payload.replyTo?.messageId, sealed: payload.sealed
    });
    if (payload.sealed && !lockedPayload) throw new Error('This chat can no longer be locked, so the locked attachment was not sent. Please send it again.');
    if (lockedPayload) {
      let locked: { message: any };
      try { locked = await rpc<{ message: any }>('send_message', { p_chat: chatId, p: lockedPayload }); }
      catch (err) {
        // nothing was sent: the locked file that was uploaded for it is taken back (best effort; the server also clears forgotten ones after two days)
        if (payload.sealed) void rpc('discard_sealed_media', { p_key: payload.sealed.key }).catch(() => undefined);
        throw err;
      }
      if (payload.sealed) {
        // ties the locked file to its message, so deleting the message deletes the file too (3 tries; a failure here loses nothing, it only delays cleanup)
        const id = locked.message?.id;
        let attached = false;
        for (let attempt = 0; id && attempt < 3 && !attached; attempt++) {
          try { await rpc('attach_sealed_media', { p_message: id, p_key: payload.sealed.key }); attached = true; } catch { await new Promise((r) => setTimeout(r, 400 * (attempt + 1))); }
        }
        // still not tied: try again later (app comes back to the front, network returns, a chat opens). Kept in memory only - the key is a storage name, never a file key.
        if (id && !attached) queueSealedAttach(id, payload.sealed.key);
      }
      return (await unlockMessages(chatId, [mapMessage(locked.message, true)]))[0];
    }
    const p: Record<string, unknown> = {
      text: payload.text || '',
      mediaUrl: storedMedia || undefined,
      mediaType: payload.mediaType,
      audioDuration: payload.audioDuration,
      scheduledAt: payload.scheduledAt,
      gameInvite: payload.gameInvite,
      sharedProfileUserId: payload.sharedProfileUserId,
      sharedPostId: payload.sharedPostId,
      sharedPostType: payload.sharedPostType,
      // only the id of a quoted message is sent — the database rebuilds the quote from the real message
      replyTo: payload.replyTo?.messageId ? { messageId: payload.replyTo.messageId } : undefined,
      sharedTrack: payload.sharedTrack
        ? { ...payload.sharedTrack, coverUrl: toStoredMedia(payload.sharedTrack.coverUrl), audioUrl: toStoredMedia(payload.sharedTrack.audioUrl) }
        : undefined
    };
    const res = await rpc<{ message: any }>('send_message', { p_chat: chatId, p });
    return mapMessage(res.message);
  } catch (err) {
    throw new Error(errorText(err, 'Failed to send message'));
  }
}

// A locked message is edited by locking the new text again (a plain edit is refused by the database, so it can never overwrite one).
async function editLocked(chatId: string, messageId: string, text: string): Promise<Message> {
  const env = await prepareEdit(chatId, messageId, text);
  const res = await rpc<{ message: any }>('edit_message_e2ee', { p_chat: chatId, p_message: messageId, p_e2ee: env });
  return (await unlockMessages(chatId, [mapMessage(res.message, true)]))[0];
}

export async function editMessage(chatId: string, messageId: string, text: string): Promise<Message> {
  if (e2ee.payloadOf(messageId)) return editLocked(chatId, messageId, text);
  try {
    const res = await rpc<{ message: any }>('edit_message', { p_chat: chatId, p_message: messageId, p_text: text });
    return mapMessage(res.message);
  } catch (err) {
    if (/end-to-end encrypted/i.test(errorText(err, ''))) return editLocked(chatId, messageId, text);
    throw err;
  }
}

// Authors delete their own; group admins delete in their group; the site admin can moderate any message by id.
export async function deleteMessage(_chatId: string, messageId: string): Promise<boolean> {
  const { data, error } = await supabase.from('messages').delete().eq('id', messageId).select('id');
  if (!error && Array.isArray(data) && data.length > 0) return true;
  try {
    const res = await rpc<{ success: boolean }>('admin_delete_message', { p_message: messageId });
    return !!res?.success;
  } catch {
    return false;
  }
}

// One reaction per person per message (WhatsApp/iMessage style): reacting with a new emoji replaces
// your old one on that message, tapping the same emoji again removes it. Persisted on the message
// row itself, so it survives reload and reaches every participant the same way any other message
// edit does (they already poll on any `messages` table change).
export async function toggleMessageReaction(messageId: string, emoji: string): Promise<{ success: boolean; reactions?: Message['reactions']; error?: string }> {
  try {
    return await rpc('toggle_message_reaction', { p_message: messageId, p_emoji: emoji });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not react to that message.') };
  }
}

// "X is typing…" travels over a live Realtime channel per chat — no database writes, no polling of the server.
const TYPING_TTL_MS = 5000;
const typingRooms = new Map<string, { channel: RealtimeChannel; who: Map<string, { user: User; at: number }> }>();
let cachedCard: { id: string; card: Record<string, unknown> } | null = null;

async function myTypingCard() {
  const session = await currentSession();
  if (!session) return null;
  if (cachedCard?.id === session.user.id) return cachedCard.card;
  const { data } = await supabase.from('profiles').select('id, username, display_name, avatar, is_verified').eq('id', session.user.id).maybeSingle();
  if (!data) return null;
  const card = { id: data.id, username: data.username, displayName: data.display_name, avatar: data.avatar, isVerified: data.is_verified };
  cachedCard = { id: session.user.id, card };
  return card;
}

function typingRoom(chatId: string) {
  let room = typingRooms.get(chatId);
  if (room) return room;
  if (typingRooms.size >= 8) {
    const oldest = typingRooms.keys().next().value as string;
    const old = typingRooms.get(oldest);
    if (old) supabase.removeChannel(old.channel);
    typingRooms.delete(oldest);
  }
  const who = new Map<string, { user: User; at: number }>();
  const channel = supabase.channel(`typing:${chatId}`, { config: { broadcast: { self: false } } });
  channel
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      const user = payload?.user;
      if (!user?.id) return;
      if (payload.isTyping) who.set(user.id, { user: { ...user, avatar: resolveMedia(user.avatar) } as User, at: Date.now() });
      else who.delete(user.id);
    })
    .subscribe();
  room = { channel, who };
  typingRooms.set(chatId, room);
  return room;
}

export async function sendTypingStatus(chatId: string, isTyping: boolean): Promise<void> {
  try {
    const card = await myTypingCard();
    if (!card) return;
    await typingRoom(chatId).channel.send({ type: 'broadcast', event: 'typing', payload: { user: card, isTyping } });
  } catch {
    // Best-effort — a dropped typing ping isn't worth surfacing an error for.
  }
}

export async function fetchTypingUsers(chatId: string): Promise<User[]> {
  try {
    const now = Date.now();
    const me = (await currentSession())?.user.id;
    return [...typingRoom(chatId).who.values()].filter((e) => now - e.at < TYPING_TTL_MS && e.user.id !== me).map((e) => e.user);
  } catch {
    return [];
  }
}

// ----------------------------------------------------------------------------- live online/offline presence

const PRESENCE_CHANNEL = 'presence:online-users';
export type PresencePlatform = 'app' | 'pwa' | 'web';
// `hidden`: the person turned Activity status off. Everybody's app then shows them as offline; only the admin panel (which keeps the app running) still counts them.
export interface PresenceEntry { platform: PresencePlatform; online_at: string; hidden?: boolean }

/** Does this person look online to other people? (Not if every one of their connections has Activity status turned off.) */
export const looksOnline = (entries: PresenceEntry[] | undefined): boolean => !!entries && entries.some((e) => !e.hidden);

type PresenceHandle = {
  channel: ReturnType<typeof supabase.channel>;
  ready: Promise<void>;
  listeners: Set<(state: Record<string, PresenceEntry[]>) => void>;
};
let presenceHandle: PresenceHandle | null = null;

// `supabase.channel(topic)` dedupes by topic name — a second call with the same topic string
// returns the SAME channel object rather than a fresh one, and that object throws if you try to
// add an `.on()` listener after `.subscribe()` has already been called on it. An admin account is
// also a normal signed-in user, so both startPresenceHeartbeat (App.tsx, every session) and
// subscribeToOnlinePresence (the admin panel) used to each create their own channel on this same
// topic — the second one collided with the first and crashed the whole app. This single shared
// handle, created at most once per tab, is now the only place either side ever touches the channel.
function getPresenceChannel(selfKey?: string): PresenceHandle {
  if (presenceHandle) return presenceHandle;
  const listeners = new Set<(state: Record<string, PresenceEntry[]>) => void>();
  const channel = supabase.channel(PRESENCE_CHANNEL, { config: { presence: { key: selfKey || crypto.randomUUID() } } });
  let resolveReady: () => void = () => {};
  const ready = new Promise<void>((res) => { resolveReady = res; });
  channel.on('presence', { event: 'sync' }, () => {
    const state = channel.presenceState() as unknown as Record<string, PresenceEntry[]>;
    listeners.forEach((fn) => {
      try { fn(state); } catch { /* one bad listener must not break the rest */ }
    });
  });
  channel.subscribe((status) => { if (status === 'SUBSCRIBED') resolveReady(); });
  presenceHandle = { channel, ready, listeners };
  return presenceHandle;
}

// Call once per signed-in session (App.tsx) to announce "I'm online, here's how" to everyone
// watching the admin panel. Supabase Presence is ephemeral and per-connection — nothing is written
// to the database, and the entry disappears the moment this tab closes or the socket drops, so
// "online" here always reflects a real live connection rather than a stale timestamp.
export function startPresenceHeartbeat(userId: string, platform: PresencePlatform, hidden = false): () => void {
  try {
    const { channel, ready } = getPresenceChannel(userId);
    let cancelled = false;
    ready.then(() => {
      if (!cancelled) channel.track({ platform, online_at: new Date().toISOString(), ...(hidden ? { hidden: true } : {}) }).catch(() => {});
    });
    return () => {
      cancelled = true;
      ready.then(() => channel.untrack().catch(() => {}));
    };
  } catch {
    return () => {};
  }
}

const LAST_SEEN_EVERY_MS = 3 * 60 * 1000;

// Persisted complement to the live Presence above — call once per signed-in session (App.tsx). Writes
// immediately, then every few minutes for as long as the tab stays open, so the admin panel's "last
// seen" for this account keeps advancing while they're active and simply stops once they leave.
// When each of these people was last seen (ISO time), for the people the server allows: they let others see it, the asker lets others see theirs, and the two are
// connected. A person who may not be shown is missing or null. Never throws: an older server without the function just gives nothing.
export async function fetchChatLastSeen(userIds: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  try {
    const list = (await rpc<{ userId: string; lastSeenAt: string | null }[]>('chat_last_seen', { p_users: userIds })) || [];
    for (const row of list) if (row && row.userId) out[row.userId] = row.lastSeenAt || null;
  } catch {
    /* not available (yet) */
  }
  return out;
}

// The operating system and (where the browser shares it) the battery level, and the approximate place of the connection: told to the database about this account, as the Terms and
// the Privacy Policy say. The device (battery included) at every sign of life (about every 3 minutes) and again the moment the app is left, so the administrator sees the battery of the
// LAST visit; the place at most every 6 hours; never a reason for an error on screen.
const localStore = (): Storage | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
async function sendDeviceInfo(force = false): Promise<void> {
  if (!force && !dueNow(localStore(), 'noob_device_info_at', 2 * 60 * 1000)) return;
  const d = await readDeviceInfo();
  await rpc('save_my_device_info', { p_os: d.os, p_battery: d.battery, p_charging: d.charging });
}
export async function saveMyLocation(typedCity?: string, force = false): Promise<void> {
  try {
    const typed = (typedCity || '').trim();
    if (!force && !typed && !dueNow(localStore(), 'noob_location_at', 6 * 60 * 60 * 1000)) return;
    const g = await preciseFix(false);   // the device's own position when the person allowed it, else the connection's approximate place
    const p = g && g.city ? { city: g.city, region: g.region, country: g.country } : await readApproxPlace(mediaOrigin());
    await rpc('save_my_location', { p_typed_city: typed || null, p_city: p?.city || null, p_region: p?.region || null, p_country: p?.country || null });
  } catch { /* never shown to the person */ }
}

export function startLastSeenHeartbeat(platform: PresencePlatform): () => void {
  const touch = () => {
    rpc('touch_last_seen', { p_platform: platform }).catch(() => {});
    void sendDeviceInfo().catch(() => {});
    void saveMyLocation();
  };
  touch();
  const interval = window.setInterval(touch, LAST_SEEN_EVERY_MS);
  // leaving the app (or switching to another one): the battery as it is at that moment is what the administrator should see for the last visit
  const onHide = () => { if (document.visibilityState === 'hidden') void sendDeviceInfo(true).catch(() => {}); };
  document.addEventListener('visibilitychange', onHide);
  return () => { window.clearInterval(interval); document.removeEventListener('visibilitychange', onHide); };
}

// "NOOB is open in front of me" (for as long as the screen shows it): chat alerts on the phone are only for a person who is AWAY, so while this runs they are held back (the red number on
// the Chat icon is enough). Told every 15 seconds while the page is visible, and told "not any more" the moment it is hidden; the database forgets it after 25 seconds by itself
// (migration 20261105000003), so a closed tab or a dead phone can not keep alerts away. Never a reason for an error on screen.
export function startInFrontHeartbeat(): () => void {
  const tell = (on: boolean) => { rpc('touch_in_front', { p_on: on }).catch(() => {}); };
  const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';
  const tick = () => { if (visible()) tell(true); };
  tick();
  const interval = window.setInterval(tick, 15_000);
  const onChange = () => tell(visible());
  document.addEventListener('visibilitychange', onChange);
  window.addEventListener('pagehide', () => tell(false));
  return () => { window.clearInterval(interval); document.removeEventListener('visibilitychange', onChange); tell(false); };
}

// Admin-only read side: calls `onChange` with the full live map (userId -> one entry per open tab/
// device) every time anyone connects or disconnects anywhere in the app. Shares the one channel
// above rather than opening its own — see getPresenceChannel for why that matters.
export function subscribeToOnlinePresence(onChange: (state: Record<string, PresenceEntry[]>) => void): () => void {
  try {
    const { channel, listeners } = getPresenceChannel();
    listeners.add(onChange);
    try { onChange(channel.presenceState() as unknown as Record<string, PresenceEntry[]>); } catch { /* not synced yet */ }
    return () => { listeners.delete(onChange); };
  } catch {
    return () => {};
  }
}

// Calls `onChange` (at most a few times a second) whenever a message or chat membership changes anywhere
// this person can see — replaces asking the server for everything every 5 seconds.
// `onMessageDeleted` is optional and fires immediately (not debounced) with just the deleted
// message's id — messages are hard-deleted, so the incremental sync in fetchMessages/chat_messages
// (which only ever SELECTs rows) has no way to notice one is gone; this is the one case that still
// needs the raw realtime event instead of a follow-up fetch.
export function subscribeToChatChanges(onChange: () => void, onMessageDeleted?: (messageId: string) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fire = () => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; onChange(); }, 250);
  };
  const channel = supabase
    .channel(`chat-changes-${crypto.randomUUID()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, (payload) => {
      if (payload.eventType === 'DELETE' && (payload.old as any)?.id) onMessageDeleted?.((payload.old as any).id);
      fire();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_members' }, fire)
    // Refresh once the connection is (re)established: anything that arrived while it was still opening
    // (or while it was down) would otherwise wait for the slow fallback refresh.
    .subscribe((status) => { if (status === 'SUBSCRIBED') fire(); });
  // A message this person deleted for themselves on another device. Its OWN channel: if that table is not there yet (the database change has not been run), only this
  // one stays quiet, and the main channel above is not affected.
  const hidesChannel = supabase
    .channel(`chat-hides-${crypto.randomUUID()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'message_hides' }, fire)
    .subscribe();
  return () => {
    if (timer) clearTimeout(timer);
    supabase.removeChannel(channel);
    supabase.removeChannel(hidesChannel);
  };
}

export async function toggleChatPin(chatId: string): Promise<{ success: boolean; isPinned?: boolean; error?: string }> {
  try { return await rpc('toggle_chat_flag', { p_chat: chatId, p_flag: 'pin' }); } catch (err) { return { success: false, error: errorText(err, 'Could not pin the chat.') }; }
}

export async function toggleChatMute(chatId: string): Promise<{ success: boolean; isMuted?: boolean; error?: string }> {
  try { return await rpc('toggle_chat_flag', { p_chat: chatId, p_flag: 'mute' }); } catch (err) { return { success: false, error: errorText(err, 'Could not mute the chat.') }; }
}

export async function updateChatSettings(chatId: string, settings: Partial<ChatConversation>) {
  try {
    const res = await rpc<any>('update_chat_settings', {
      p_chat: chatId,
      p: { themeColor: settings.themeColor, vanishMode: settings.vanishMode, readReceiptsEnabled: settings.readReceiptsEnabled, nickname: (settings as any).nickname ?? settings.customNickname }
    });
    return { ...res, chat: mapChat(res.chat) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not update the chat.') };
  }
}

export async function endChat(chatId: string): Promise<{ success: boolean; chat: ChatConversation; message: string }> {
  try {
    const res = await rpc<any>('end_chat', { p_chat: chatId });
    return { ...res, chat: mapChat(res.chat) };
  } catch (err) {
    return { success: false, message: errorText(err, 'Could not end the chat.') } as any;
  }
}

export async function submitChatReview(
  chatId: string,
  rating: number,
  feedback?: string
): Promise<{ success: boolean; review: any; message: string }> {
  try {
    return await rpc('submit_chat_review', { p_chat: chatId, p_rating: rating, p_feedback: feedback || '' });
  } catch (err) {
    return { success: false, message: errorText(err, 'Could not submit the review.') } as any;
  }
}

export async function createGroupChat(
  name: string,
  avatar?: string,
  participantIds?: string[],
  description?: string
): Promise<{ success: boolean; chat: ChatConversation }> {
  try {
    const chat = await createChat({ participantIds: participantIds || [], isGroup: true, name, avatar, description });
    return { success: true, chat };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not create the group.') } as any;
  }
}

export async function updateGroupDetails(
  chatId: string,
  data: { name?: string; avatar?: string; description?: string }
): Promise<{ success: boolean; chat: ChatConversation }> {
  try {
    const res = await rpc<any>('update_group_details', {
      p_chat: chatId, p_name: data.name ?? null, p_avatar: await storedAvatarFor(data.avatar), p_description: data.description ?? null
    });
    return { ...res, chat: mapChat(res.chat) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not update the group.') } as any;
  }
}

export async function manageGroupAdmin(
  chatId: string,
  targetUserId: string,
  action: 'make_admin' | 'remove_admin'
): Promise<{ success: boolean; chat: ChatConversation; adminIds: string[] }> {
  try {
    const res = await rpc<any>('manage_group_admin', { p_chat: chatId, p_target: targetUserId, p_action: action });
    return { ...res, chat: mapChat(res.chat) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not change admin roles.') } as any;
  }
}

// Group admins only: when on, nobody but the group's admins can send messages (members see a notice instead of the message box).
export async function setGroupSendPolicy(
  chatId: string,
  onlyAdmins: boolean
): Promise<{ success: boolean; chat?: ChatConversation; error?: string }> {
  try {
    const res = await rpc<any>('set_group_send_policy', { p_chat: chatId, p_only_admins: onlyAdmins });
    return { ...res, chat: res.chat ? mapChat(res.chat) : undefined };
  } catch (err) {
    return failWith(err, 'Could not change this setting.');
  }
}

export async function removeGroupMember(
  chatId: string,
  targetUserId: string
): Promise<{ success: boolean; chat: ChatConversation; participants: User[] }> {
  try {
    const res = await rpc<any>('remove_group_member', { p_chat: chatId, p_target: targetUserId });
    return { ...res, chat: res.chat ? mapChat(res.chat) : res.chat, participants: (res.participants || []).map((p: any) => ({ ...p, avatar: resolveMedia(p.avatar) })) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not remove that member.') } as any;
  }
}

export async function addGroupMembers(
  chatId: string,
  userIds: string[]
): Promise<{ success: boolean; chat: ChatConversation; participants: User[] }> {
  try {
    const res = await rpc<any>('add_group_members', { p_chat: chatId, p_user_ids: userIds });
    return { ...res, chat: mapChat(res.chat), participants: (res.participants || []).map((p: any) => ({ ...p, avatar: resolveMedia(p.avatar) })) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not add members.') } as any;
  }
}

export async function blockUser(userId: string): Promise<{ success: boolean; message: string; blockedUserIds: string[] }> {
  try { return await rpc('block_user', { p_user: userId }); } catch (err) { return { success: false, message: errorText(err, 'Could not block this user.'), blockedUserIds: [] }; }
}

export async function unblockUser(userId: string): Promise<{ success: boolean; message: string; blockedUserIds: string[] }> {
  try { return await rpc('unblock_user', { p_user: userId }); } catch (err) { return { success: false, message: errorText(err, 'Could not unblock this user.'), blockedUserIds: [] }; }
}

// ----------------------------------------------------------------------------- phase 3: points, games, shop, coupons, Pro, admin

export interface LiveAvatarPreset {
  id: string;
  name: string;
  url: string;
}

export type ScreenshotContentType = 'profile' | 'post' | 'story' | 'reel' | 'chat';

export interface GameRoomPlayer {
  userId: string;
  username: string;
  displayName: string;
  avatar: string;
}

export interface GameRoom {
  code: string;
  gameId: string;
  gameTitle: string;
  status: 'waiting' | 'ready' | 'finished';
  players: GameRoomPlayer[];
  resultsSubmittedBy: string[];
  outcome: { results: Record<string, 'win' | 'tie' | 'loss'>; points: Record<string, number> } | null;
  // Present only for games with true live-synced play — the two players move on this same shared
  // board instead of each playing their own round against a bot. Tic Tac Toe's board is a flat
  // 9-cell array; Chess Blitz's is { fen, lastMove } (see supabase/functions/chess-move) — shape
  // depends entirely on gameId, so callers narrow it themselves based on which game this room is.
  board?: ('X' | 'O' | null)[] | { fen: string; lastMove?: { from: string; to: string } | null } | null;
  turn?: string | null;
}

export interface Coupon {
  id: string;
  code: string;
  title: string;
  type: 'discount' | 'verification';
  discountPercent: number;
  terms: string[];
  targetUsername: string | null;
  usageLimit: 'once' | 'unlimited';
  usedCount: number;
  usedByMe: boolean;
  createdAt: string;
  active: boolean;
}

const failWith = (err: unknown, fallback: string) => ({ success: false as const, error: errorText(err, fallback) });

function mapRoom(room: any): GameRoom | undefined {
  if (!room) return undefined;
  return { ...room, players: (room.players || []).map((p: any) => ({ ...p, avatar: resolveMedia(p.avatar) })) };
}

// A room call answers { success, room } — only the picture links inside the room need translating.
async function roomCall(fn: string, args: Record<string, unknown>, fallback: string) {
  try {
    const res = await rpc<any>(fn, args);
    return { ...res, room: mapRoom(res.room) };
  } catch (err) {
    return failWith(err, fallback);
  }
}

// ---- live profile pictures, contacts, alerts

export async function fetchLiveAvatarPresets(): Promise<{ presets: LiveAvatarPreset[] }> {
  try { return await rpc('live_avatar_presets_list'); } catch { return { presets: [] }; }
}

// NOOB Pro only — the database refuses this for a free account. A custom upload's own video (not a
// curated preset) also carries customVideoUrl — the poster (customUrl) is what every existing "just
// show <img avatar>" spot keeps rendering; the video is what AvatarMedia plays instead, where it's wired in.
export async function applyLiveAvatar(payload: { presetId?: string; customUrl?: string; customVideoUrl?: string }): Promise<{
  success: boolean;
  user?: User;
  error?: string;
}> {
  try {
    const res = await rpc<{ user: User }>('apply_live_avatar', {
      p_preset: payload.presetId || null,
      p_custom_url: payload.customUrl ? toStoredMedia(payload.customUrl) : null,
      p_custom_video_url: payload.customVideoUrl ? toStoredMedia(payload.customVideoUrl) : null
    });
    return { success: true, user: mapUser(res.user) };
  } catch (err) {
    return failWith(err, 'Could not apply that picture.');
  }
}

// Matches a device's contact phone numbers against registered users (native app "Find Friends") —
// the numbers themselves are never sent back, only public profile fields for any matches found.
export async function matchContacts(phoneNumbers: string[]): Promise<User[]> {
  // The database looks at 500 numbers per call and allows 10 calls an hour (a limit that stops anybody from combing through phone numbers; it stays). A phone with a long contact list used
  // up most of that in ONE search, so the next search, or one tap on "Try again", was refused for an hour. So each piece of 500 is remembered for an hour (per account, on this phone):
  // asking again costs nothing, and after a refusal only the pieces that were not answered yet are sent. At most 6 pieces (3000 numbers). A failure is NOT hidden: the caller shows the reason.
  const numbers = [...phoneNumbers].sort().slice(0, 3000);   // sorted: the same contacts always make the same pieces
  const session = await currentSession().catch(() => null);
  const cacheKey = `noob_mc_${session?.user?.id || 'anon'}`;
  const TTL = 60 * 60 * 1000;
  type Saved = { at: number; pieces: Record<string, any[]> };
  let saved: Saved = { at: 0, pieces: {} };
  try { const j = JSON.parse(localStorage.getItem(cacheKey) || 'null') as Saved | null; if (j && j.pieces && Date.now() - j.at < TTL) saved = j; } catch { /* no saved answers */ }
  const hashPiece = (list: string[]): string => { let h = 2166136261; for (const n of list) { for (let i = 0; i < n.length; i++) { h ^= n.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 44; h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + ':' + list.length; };
  const save = () => { try { localStorage.setItem(cacheKey, JSON.stringify({ at: saved.at || Date.now(), pieces: saved.pieces })); } catch { /* storage is full or off: nothing is remembered */ } };
  const found: any[] = [];
  for (let i = 0; i < numbers.length; i += 500) {
    const piece = numbers.slice(i, i + 500), key = hashPiece(piece);
    let answer = saved.pieces[key];
    if (!answer) {
      answer = (await rpc<any[]>('match_contacts', { p_numbers: piece })) || [];   // throws with the real reason (offline, too many searches, ...)
      if (!saved.at) saved.at = Date.now();
      saved.pieces[key] = answer;
      save();   // after every piece: a refusal half-way keeps what was answered
    }
    found.push(...answer);
  }
  const seen = new Set<string>();
  return found.filter((u) => u && !seen.has(u.id) && seen.add(u.id)).map((u) => mapUser(u) as User);
}

// Best-effort only. Deliberately swallows its own errors: a missed screenshot alert should never
// surface as a visible app error.
export async function sendScreenshotAlert(contentType: ScreenshotContentType, contentId: string): Promise<void> {
  try {
    await rpc('screenshot_alert', { p_type: contentType, p_id: contentId });
  } catch {
    // Best-effort — see above.
  }
}

// Unlike the ring:<calleeId> broadcast (only reaches an already-open app), this writes a real
// notification row so the existing Web Push pipeline can reach a fully closed one too.
export async function notifyIncomingRing(chatId: string, calleeId: string): Promise<void> {
  try {
    await rpc('notify_incoming_ring', { p_chat: chatId, p_callee: calleeId });
  } catch {
    // Best-effort — the in-app ring broadcast is the primary path; this is the closed-app backup.
  }
}

// Writes a plain "call ended / missed / declined" line into the chat's own message history.
// Every call is written to the Calls page for each person in the chat (ended with its length, missed, declined); only a MISSED call also leaves a line inside the chat.
export async function logCallEvent(chatId: string, kind: 'missed' | 'ended' | 'declined', durationSeconds?: number): Promise<void> {
  try {
    await rpc('log_call_event', { p_chat: chatId, p_kind: kind, p_duration_seconds: kind === 'ended' ? Math.max(0, Math.round(durationSeconds || 0)) : null });
  } catch {
    // Best-effort — never let a logging failure disrupt the call itself.
  }
}

// Translation (and the AI support assistant) run in one small Edge Function that holds the AI key.
// (It was deployed from the dashboard under the name 'dynamic-handler'; the code is supabase/functions/ai.)
const AI_FUNCTION = 'dynamic-handler';

export interface GifItem { id: string; title: string; url: string; preview?: string }

// Searches the online GIF library through our server (which holds the library's key). When the library is not switched on for the app
// (or anything goes wrong) the answer is simply "not configured" and the chat shows its built-in GIFs.
// Best-effort, fire-and-forget, called once right after a successful sign-up: stamps this account's
// profile_private row with the real IP/OS platform the edge function's own request arrived from
// (never trusted from the client). Never blocks or fails a sign-up over this.
/** On every login: fills a still-empty sign-up address/platform. Writes blanks only, so it can never replace a recorded value. */
export async function noteSignupDevice(): Promise<void> {
  try { await supabase.rpc('note_signup_device'); } catch { /* best-effort only */ }
}

export async function recordSignupDevice(): Promise<void> {
  // 1) the database function (fills only what is still empty; needs migration 20261118000008), 2) the edge function as before. Either one is enough.
  try { await supabase.rpc('note_signup_device'); } catch { /* best-effort only */ }
  try {
    await supabase.functions.invoke(AI_FUNCTION, { body: { action: 'record_signup_device' } });
  } catch {
    // best-effort only
  }
}

export async function searchGifs(query: string, offset = 0, kind: 'gifs' | 'stickers' = 'gifs'): Promise<{ configured: boolean; gifs: GifItem[]; more?: boolean }> {
  try {
    const { data, error } = await supabase.functions.invoke(AI_FUNCTION, { body: { action: 'gifs', q: query, lang: getLanguage(), offset, kind } });
    if (error || !data?.configured) return { configured: false, gifs: [] };
    const gifs = (Array.isArray(data.gifs) ? data.gifs : []).filter((g: any) => g && typeof g.url === 'string' && /^https:\/\//.test(g.url)).map((g: any) => ({ id: String(g.id), title: String(g.title || 'GIF'), url: g.url, preview: typeof g.preview === 'string' ? g.preview : undefined }));
    return { configured: true, gifs, more: !!data.more };
  } catch {
    return { configured: false, gifs: [] };
  }
}

export async function translateMessage(chatId: string, messageId: string): Promise<string> {
  try {
    // a locked message is opened on this device and only that one text is sent to the translator (the server can not read it itself)
    const opened = e2ee.payloadOf(messageId);
    const body = opened ? { action: 'translate-text', text: opened.t, lang: getLanguage() } : { action: 'translate', chatId, messageId, lang: getLanguage() };
    const { data, error } = await supabase.functions.invoke(AI_FUNCTION, { body });
    if (error) return '';
    return (data as any)?.translatedText || '';
  } catch {
    return '';
  }
}

// Chats are end-to-end encrypted — the server never holds readable text, and nobody but the two
// people in a chat can ever open it. The ONE deliberate exception: when a person FILES A REPORT
// against someone they have a direct chat with, their own device (the only place that ever decrypted
// that one conversation to show it on screen) may attach a copy of it, exactly like forwarding those
// messages to NOOB Admin by hand. This never gives admin a standing way to read a chat that was never
// reported — that stays unreadable by anyone but its own members, forever.
async function gatherReportEvidence(targetUserId: string): Promise<Array<{ senderUsername: string; text: string; mediaType?: string; createdAt: string }> | undefined> {
  try {
    const chatId = await rpc<string | null>('find_direct_chat', { p_user: targetUserId });
    if (!chatId) return undefined;
    const messages = await fetchMessages(chatId);
    const evidence = messages
      .filter((m) => !m.locked && (m.text || m.mediaUrl))
      .slice(-30)
      .map((m) => ({
        senderUsername: m.senderUsername || 'unknown',
        text: (m.text || '').slice(0, 500),
        ...(m.mediaUrl ? { mediaType: m.mediaType || 'image' } : {}),
        createdAt: m.createdAt
      }));
    return evidence.length > 0 ? evidence : undefined;
  } catch {
    return undefined; // evidence is a bonus, never a reason to fail the report itself
  }
}

export async function submitSafetyReport(
  targetOrPayload: string | { targetUserId: string; reason: string; details?: string },
  reason?: string,
  details?: string
): Promise<{ success: boolean; reportId?: string; report?: any; message: string; error?: string }> {
  let targetUserId = '';
  let reportReason = 'Cyber Bullying & Harassment';
  let reportDetails = '';

  if (typeof targetOrPayload === 'string') {
    targetUserId = targetOrPayload;
    reportReason = reason || 'Cyber Bullying & Harassment';
    reportDetails = details || '';
  } else {
    targetUserId = targetOrPayload.targetUserId;
    reportReason = targetOrPayload.reason;
    reportDetails = targetOrPayload.details || '';
  }

  try {
    const evidence = await gatherReportEvidence(targetUserId);
    return await rpc('submit_report', { p_target: targetUserId, p_reason: reportReason, p_details: reportDetails, p_evidence: evidence });
  } catch (err) {
    const message = errorText(err, 'Could not file the report.');
    return { success: false, message, error: message };
  }
}

// ---- support ratings

export async function submitSupportReview(
  rating: number,
  feedback?: string
): Promise<{ success: boolean; average: number; count: number }> {
  try {
    return await rpc('submit_support_review', { p_rating: rating, p_feedback: feedback || '' });
  } catch {
    return { success: false, average: 0, count: 0 };
  }
}

export async function fetchSupportRatingSummary(): Promise<{ average: number | null; count: number }> {
  try { return await rpc('support_rating_summary'); } catch { return { average: null, count: 0 }; }
}

// ---- games & NOOB Points

export async function fetchGameLeaderboard(): Promise<{
  leaderboard: GameLeaderboardEntry[];
  currentUserPoints: number;
  currentUserRank: number;
}> {
  try {
    const res = await rpc<any>('game_leaderboard');
    return { ...res, leaderboard: (res.leaderboard || []).map((e: any) => ({ ...e, avatar: resolveMedia(e.avatar) })) };
  } catch {
    return { leaderboard: [], currentUserPoints: 0, currentUserRank: 1 };
  }
}

export async function fetchLeaderboard(_gameId?: string): Promise<GameLeaderboardEntry[]> {
  return (await fetchGameLeaderboard()).leaderboard || [];
}

export async function recordGameMatch(
  gameId: string,
  gameTitle: string,
  result: 'win' | 'tie' | 'loss',
  opponentName?: string,
  vsBot?: boolean
): Promise<{
  success: boolean;
  earnedPoints: number;
  totalNoobPoints: number;
  result: string;
  user?: User;
  error?: string;
}> {
  try {
    const res = await rpc<any>('record_match', {
      p_game_id: gameId, p_title: gameTitle, p_result: result, p_opponent: opponentName || null, p_vs_bot: !!vsBot
    });
    return { ...res, user: mapUser(res.user) };
  } catch (err) {
    return { success: false, earnedPoints: 0, totalNoobPoints: 0, result, error: errorText(err, 'Could not record the match.') };
  }
}

export async function submitSurvivalScore(
  gameId: string,
  gameTitle: string,
  survivalSeconds: number
): Promise<{
  success: boolean;
  earnedPoints: number;
  survivalSeconds: number;
  totalNoobPoints: number;
  user?: User;
  error?: string;
}> {
  try {
    const res = await rpc<any>('submit_survival_score', { p_game_id: gameId, p_title: gameTitle, p_seconds: survivalSeconds });
    return { ...res, user: mapUser(res.user) };
  } catch (err) {
    return { success: false, earnedPoints: 0, survivalSeconds: 0, totalNoobPoints: 0, error: errorText(err, 'Could not save your score.') };
  }
}

// Helix Fall (migration 20261021000001): every level cleared pays 50; every player has one best score on the board.
export interface HelixBoardEntry { rank: number; userId: string; username: string; displayName: string; avatar?: string; score: number; level: number; floors: number; isMe: boolean }
export interface HelixBoard { period: 'today' | 'all'; day: string; total: number; entries: HelixBoardEntry[]; me: { rank: number; score: number } | null }

export async function helixLevelComplete(level: number): Promise<{ success: boolean; earnedPoints: number; totalNoobPoints: number; level: number; user?: User; error?: string }> {
  try {
    const res = await rpc<any>('helix_level_complete', { p_level: level });
    return { ...res, user: mapUser(res.user) };
  } catch (err) {
    return { success: false, earnedPoints: 0, totalNoobPoints: 0, level, error: errorText(err, 'Could not save this level.') };
  }
}

export async function helixSubmitRun(run: { score: number; floors: number; level: number; daily: boolean }): Promise<{ success: boolean; bestScore: number; bestLevel: number; todayBest: number; newBest: boolean; error?: string }> {
  try {
    return await rpc<any>('helix_submit_run', { p_score: run.score, p_floors: run.floors, p_level: run.level, p_daily: run.daily });
  } catch (err) {
    return { success: false, bestScore: 0, bestLevel: 1, todayBest: 0, newBest: false, error: errorText(err, 'Could not save this run.') };
  }
}

export async function helixLeaderboard(period: 'today' | 'all'): Promise<HelixBoard | null> {
  try {
    const res = await rpc<any>('helix_leaderboard', { p_period: period });
    return { ...res, entries: (res.entries || []).map((e: any) => ({ ...e, avatar: e.avatar ? resolveMedia(e.avatar) : e.avatar })) };
  } catch {
    return null;
  }
}

// Color Sort (migration 20261029000001): every player has one row, the highest level they cleared; the board shows the best 50.
export interface ColorSortBoardEntry { rank: number; userId: string; username: string; displayName: string; avatar?: string; level: number; isMe: boolean }
export interface ColorSortBoard { total: number; entries: ColorSortBoardEntry[]; me: { rank: number; level: number } | null }

export async function colorSortLevelDone(level: number): Promise<{ success: boolean; bestLevel?: number; newBest?: boolean; error?: string }> {
  try {
    return await rpc<any>('color_sort_level_done', { p_level: level });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not save this level.') };
  }
}

export async function colorSortLeaderboard(): Promise<ColorSortBoard | null> {
  try {
    const res = await rpc<any>('color_sort_leaderboard', {});
    return { ...res, entries: (res.entries || []).map((e: any) => ({ ...e, avatar: e.avatar ? resolveMedia(e.avatar) : e.avatar })) };
  } catch {
    return null;
  }
}

// The Grievance Officer's inbox (migration 20261103000001): only the NOOB administrator can read and answer complaints.
export interface AdminGrievance { id: string; ticket: string; name?: string; contact: string; username?: string; topic: string; message: string; status: 'open' | 'acknowledged' | 'resolved' | 'rejected'; resolution?: string; createdAt: string; ackAt?: string; resolvedAt?: string; ackLate: boolean; resolveLate: boolean }
export async function adminGrievances(): Promise<{ success: true; items: AdminGrievance[] } | { success: false; error: string }> {
  try { return { success: true, items: (await rpc<AdminGrievance[]>('admin_grievances', {})) || [] }; } catch (err) { return { success: false, error: errorText(err, 'Could not load the complaints.') }; }
}
export async function adminGrievanceUpdate(id: string, status: 'acknowledged' | 'resolved' | 'rejected', resolution?: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc<any>('admin_grievance_update', { p_id: id, p_status: status, p_resolution: resolution || null }); } catch (err) { return { success: false, error: errorText(err, 'Could not save.') }; }
}

// The score games (migration 20261103000002): one best score per player per game; the board shows the best 50 and your own place.
export interface GameScoreBoard { label?: string; higherIsBetter?: boolean; me: { rank: number; best: number } | null; rows: Array<{ rank: number; username: string; displayName: string; avatar?: string; best: number; isMe: boolean }> }
export async function gameScoreSubmit(game: string, score: number): Promise<{ success: boolean; best?: number; newBest?: boolean; error?: string }> {
  try { return await rpc<any>('hosted_score_submit', { p_game: game, p_score: Math.floor(score) }); } catch (err) { return { success: false, error: errorText(err, 'Could not save this score.') }; }
}
export async function gameScoreBoard(game: string): Promise<GameScoreBoard | null> {
  try {
    const res = await rpc<any>('hosted_score_board', { p_game: game, p_limit: 50 });
    return { ...res, rows: (res.rows || []).map((e: any) => ({ ...e, avatar: e.avatar ? resolveMedia(e.avatar) : e.avatar })) };
  } catch { return null; }
}

// Brick Escape (migration 20261030000001): the same ranking as Color Sort, kept in its own table (the highest level each player has cleared).
export async function brickEscapeLevelDone(level: number): Promise<{ success: boolean; bestLevel?: number; newBest?: boolean; error?: string }> {
  try {
    return await rpc<any>('brick_escape_level_done', { p_level: level });
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not save this level.') };
  }
}

export async function brickEscapeLeaderboard(): Promise<ColorSortBoard | null> {
  try {
    const res = await rpc<any>('brick_escape_leaderboard', {});
    return { ...res, entries: (res.entries || []).map((e: any) => ({ ...e, avatar: e.avatar ? resolveMedia(e.avatar) : e.avatar })) };
  } catch {
    return null;
  }
}

export async function sendGameInvite(
  targetUserId: string,
  gameId: string,
  gameTitle: string,
  roomCode?: string
): Promise<{ success: boolean; message: string; chatId: string; invite: any }> {
  try {
    const res = await rpc<any>('send_game_invite', { p_target: targetUserId, p_game_id: gameId, p_title: gameTitle, p_room_code: roomCode || null });
    return { ...res, invite: res.invite ? mapMessage(res.invite) : res.invite };
  } catch (err) {
    return { success: false, message: errorText(err, 'Could not send the invite.'), chatId: '', invite: null };
  }
}

// Real 2-player matches (friend invite rooms + random matchmaking)

export async function joinGameRoom(
  code: string,
  gameId: string,
  gameTitle: string
): Promise<{ success: boolean; room?: GameRoom; error?: string }> {
  return roomCall('join_game_room', { p_code: code, p_game_id: gameId, p_title: gameTitle }, 'Could not join the match.');
}

export async function getGameRoom(code: string): Promise<{ success: boolean; room?: GameRoom; error?: string }> {
  return roomCall('get_game_room', { p_code: code }, 'Match not found or has expired.');
}

export async function submitGameRoomResult(
  code: string,
  result: 'win' | 'tie' | 'loss'
): Promise<{ success: boolean; room?: GameRoom; yourTotalPoints?: number; error?: string }> {
  return roomCall('submit_game_room_result', { p_code: code, p_result: result }, 'Could not save the result.');
}

// One live move into a synced-board match (currently Tic Tac Toe) — the database is authoritative on
// turn order and win detection, and returns the updated shared board for both players.
export async function submitGameRoomMove(
  code: string,
  index: number
): Promise<{ success: boolean; room?: GameRoom; error?: string }> {
  return roomCall('submit_game_room_move', { p_code: code, p_index: index }, 'Could not make that move.');
}

// Chess Blitz's live move sync goes through an Edge Function instead of a plain RPC — move legality
// and checkmate/stalemate detection need a real chess engine (chess.js), which Postgres doesn't
// have, and the result decides a 50-point swing, so it can't be trusted from the client.
async function chessMoveCall(body: Record<string, unknown>, fallback: string): Promise<{ success: boolean; room?: GameRoom; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('chess-move', { body });
    if (error) {
      let errBody: any = null;
      try { errBody = await (error as any)?.context?.json?.(); } catch { /* use the fallback below */ }
      return { success: false, error: errBody?.error || fallback };
    }
    if (!data?.success) return { success: false, error: data?.error || fallback };
    return { success: true, room: mapRoom(data.room) };
  } catch (err) {
    return failWith(err, fallback);
  }
}

export async function submitChessMove(
  code: string,
  from: string,
  to: string,
  promotion?: string
): Promise<{ success: boolean; room?: GameRoom; error?: string }> {
  return chessMoveCall({ action: 'move', code, from, to, promotion }, 'Could not make that move.');
}

export async function resignChessMatch(code: string): Promise<{ success: boolean; room?: GameRoom; error?: string }> {
  return chessMoveCall({ action: 'resign', code }, 'Could not resign the match.');
}

export async function joinMatchmaking(
  gameId: string,
  gameTitle: string
): Promise<{ success: boolean; matched: boolean; room?: GameRoom; error?: string }> {
  const res: any = await roomCall('join_matchmaking', { p_game_id: gameId, p_title: gameTitle }, 'Could not start matchmaking.');
  return res.success === false ? { success: false, matched: false, error: res.error } : res;
}

export async function getMatchmakingStatus(): Promise<{ success: boolean; matched: boolean; room?: GameRoom }> {
  const res: any = await roomCall('matchmaking_status', {}, 'Could not check matchmaking.');
  return res.success === false ? { success: false, matched: false } : res;
}

// Chess Blitz is capped at one round a week for free accounts (four on Pro) — call this once, right before
// letting the player enter any mode. The database answers with { success: false, error, nextAvailableAt } when capped.
export async function startChessRound(): Promise<{ success: boolean; isPro?: boolean; error?: string; nextAvailableAt?: string }> {
  try { return await rpc('start_chess_round'); } catch (err) { return failWith(err, 'Could not start Chess Blitz.'); }
}

export async function cancelMatchmaking(): Promise<{ success: boolean }> {
  try { return await rpc('cancel_matchmaking'); } catch { return { success: false }; }
}

// ---- coupons

export async function fetchMyCoupons(manage = false): Promise<Coupon[]> {
  try { return (await rpc<Coupon[]>('my_coupons', { p_manage: manage })) || []; } catch { return []; }
}

export async function createCoupon(payload: {
  title: string;
  discountPercent: number;
  terms: string;
  targetUsername?: string;
  type?: 'discount' | 'verification';
  usageLimit?: 'once' | 'unlimited';
}): Promise<{ success: boolean; coupon?: Coupon; error?: string }> {
  try { return await rpc('create_coupon', { p: payload }); } catch (err) { return failWith(err, 'Could not create the coupon.'); }
}

export async function deleteCoupon(id: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('delete_coupon', { p_id: id }); } catch (err) { return failWith(err, 'Could not remove the coupon.'); }
}

export async function redeemCouponCode(code: string): Promise<{ success: boolean; coupon?: Coupon; error?: string }> {
  try { return await rpc('redeem_coupon_code', { p_code: code }); } catch (err) { return failWith(err, 'That coupon code is invalid.'); }
}

// ---- Pro, verification, wallet, shop

export async function verifyAccount(payload: {
  password: string;
  method: 'coupon' | 'points_permanent' | 'points_monthly';
  couponCode?: string;
  discountCouponCode?: string;
}): Promise<{ success: boolean; message?: string; user?: User; error?: string }> {
  try {
    const res = await rpc<any>('verify_account', {
      p_password: payload.password, p_method: payload.method,
      p_coupon_code: payload.couponCode || null, p_discount_code: payload.discountCouponCode || null
    });
    return { ...res, user: mapUser(res.user) };
  } catch (err) {
    return failWith(err, 'Verification failed. Please check your credentials.');
  }
}

// NOOB Draw (weekly prize spins, migration 20261012000005). null when the page data could not be read (the function is not installed yet / offline).
export async function fetchNoobDraw(): Promise<DrawState | null> {
  try {
    const res = await rpc<DrawState>('noob_draw_state');
    return res && Array.isArray(res.packs) ? { ...res, history: res.history || [], ticker: res.ticker || [], unlockedAvatars: res.unlockedAvatars || [] } : null;
  } catch {
    return null;
  }
}

// One spin: the free one, or (paid = true) one more for NOOB Points. The prize is chosen and paid out by the server in the same step; the answer carries the prize and the updated account.
export async function spinNoobDraw(packId: string, paid = false): Promise<DrawSpinResult & { user?: User }> {
  try {
    const res = await rpc<any>('noob_draw_spin', paid ? { p_pack: packId, p_paid: true } : { p_pack: packId });
    return { ...res, user: res?.user ? mapUser(res.user) : undefined };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not spin right now. Please try again.') };
  }
}

// "Our Team" (migration 20261013000001): everyone signed in reads the list; the main administrator changes it from the Admin Control Panel.
const mapTeam = (rows: any): TeamMember[] => (Array.isArray(rows) ? rows : [])
  .filter((m) => m && m.id)
  .map((m): TeamMember => ({
    id: String(m.id), name: String(m.name || ''), qualification: String(m.qualification || ''), description: String(m.description || ''),
    photo: m.photo ? resolveMedia(String(m.photo)) : null, photoKey: m.photo ? String(m.photo) : null, position: Number(m.position) || 0, pinned: m.pinned === true,
    userId: m.userId ? String(m.userId) : null, username: m.username ? String(m.username) : null,
    avatar: m.avatar ? resolveMedia(String(m.avatar)) : null, isVerified: !!m.isVerified, isMe: !!m.isMe,
    following: !!m.following, requested: !!m.requested, blocked: !!m.blocked
  }));

// null when the list could not be read (the function is not installed yet / offline), so the page can say so instead of showing "empty".
export async function fetchTeamMembers(): Promise<TeamMember[] | null> {
  try {
    return mapTeam(await rpc<any>('team_list'));
  } catch {
    return null;
  }
}

// A picture the file has been taken from: compressed and stored in the media bucket's "team" folder; only its key is saved with the member.
export async function uploadTeamPhoto(file: File): Promise<{ success: boolean; key?: string; url?: string; error?: string }> {
  try {
    const up = await uploadMediaFile(file, 'team');
    return { success: true, key: up.objectKey, url: up.url };
  } catch (err) {
    return { success: false, error: errorText(err, 'The photo could not be uploaded. Please try again.') };
  }
}

// Files this page uploaded are cleaned up when they are no longer used; a failure here never matters to the person.
const dropTeamPhoto = (key: string | null | undefined) => {
  if (isTeamPhotoKey(key)) void supabase.storage.from(MEDIA_BUCKET).remove([key]).then(() => undefined, () => undefined);
};

// A photo that was uploaded in the admin form but not used in the end (cancelled, or replaced by another one).
export const discardTeamPhoto = (key: string | null | undefined): void => dropTeamPhoto(key);

export async function saveTeamMember(payload: {
  id?: string | null; name: string; qualification: string; description: string; photoKey: string | null; replacedPhotoKey?: string | null;
  username?: string | null;   // the NOOB User ID this card belongs to (blank: none), so "Follow on NOOB" works for them
}): Promise<{ success: boolean; team?: TeamMember[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_team_save', {
      p_id: payload.id || null, p_name: payload.name, p_qualification: payload.qualification, p_description: payload.description, p_photo: payload.photoKey,
      p_username: (payload.username || '').trim() || null
    });
    if (payload.replacedPhotoKey && payload.replacedPhotoKey !== payload.photoKey) dropTeamPhoto(payload.replacedPhotoKey);
    return { success: true, team: mapTeam(res?.team) };
  } catch (err) {
    return { success: false, error: errorText(err, 'The team member could not be saved. Please try again.') };
  }
}

// The stored photo files of someone erased from the page are deleted for real (SQL cannot do that; the Storage API can). Awaited, so that a problem
// can be told to the administrator instead of leaving a photo behind unnoticed. null: all well.
const removeTeamFiles = async (keys: unknown): Promise<string | null> => {
  const list = (Array.isArray(keys) ? keys : []).filter((k): k is string => isTeamPhotoKey(k as string));
  if (list.length === 0) return null;
  try {
    const { error } = await supabase.storage.from(MEDIA_BUCKET).remove(list);
    return error ? 'their photo file could not be deleted from storage' : null;
  } catch {
    return 'their photo file could not be deleted from storage';
  }
};

// Removes a person from the page for good: the card, everything they filled in (the joining form too), and their photo files. Never their account.
export async function deleteTeamMember(id: string): Promise<{ success: boolean; team?: TeamMember[]; state?: TeamAdminState; warning?: string; error?: string }> {
  try {
    const res = await rpc<any>('admin_team_delete', { p_id: id });
    const warning = await removeTeamFiles(res?.removedPhotos);
    return { success: true, team: mapTeam(res?.team), state: mapTeamAdmin(res?.admin), warning: warning || undefined };
  } catch (err) {
    return { success: false, error: errorText(err, 'The team member could not be removed. Please try again.') };
  }
}

// Deletes what someone sent through the joining form, whatever its state (and takes them off the page if they are on it).
export async function eraseTeamApplication(id: string): Promise<{ success: boolean; team?: TeamMember[]; state?: TeamAdminState; warning?: string; error?: string }> {
  try {
    const res = await rpc<any>('admin_team_application_erase', { p_application: id });
    const warning = await removeTeamFiles(res?.removedPhotos);
    return { success: true, team: mapTeam(res?.team), state: mapTeamAdmin(res?.admin), warning: warning || undefined };
  } catch (err) {
    return { success: false, error: errorText(err, 'That application could not be deleted. Please try again.') };
  }
}

// Pins a person to the top of the page (or unpins them). Only the main administrator can, and only the administrator is told who is pinned.
export async function pinTeamMember(id: string, pinned: boolean): Promise<{ success: boolean; team?: TeamMember[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_team_pin', { p_id: id, p_pinned: pinned });
    return { success: true, team: mapTeam(res?.team) };
  } catch (err) {
    return { success: false, error: errorText(err, 'The pin could not be changed. Please try again.') };
  }
}

export async function moveTeamMember(id: string, direction: 'up' | 'down'): Promise<{ success: boolean; team?: TeamMember[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_team_move', { p_id: id, p_direction: direction });
    return { success: true, team: mapTeam(res?.team) };
  } catch (err) {
    return { success: false, error: errorText(err, 'The team could not be reordered. Please try again.') };
  }
}

// ---- joining the team page from the link (migration 20261013000002)
const mapApplicationRow = (a: any): TeamApplicationRow => ({
  id: String(a.id), userId: String(a.userId), username: String(a.username || ''), displayName: String(a.displayName || a.username || ''),
  avatar: a.avatar ? resolveMedia(String(a.avatar)) : null, name: String(a.name || ''), qualification: String(a.qualification || ''),
  description: String(a.description || ''), photo: a.photo ? String(a.photo) : null, photoUrl: a.photo ? resolveMedia(String(a.photo)) : null,
  status: (['pending', 'approved', 'rejected'].includes(a.status) ? a.status : 'pending') as ApplicationStatus,
  createdAt: String(a.createdAt || ''), decidedAt: a.decidedAt ? String(a.decidedAt) : null, onTeam: !!a.onTeam
});
const mapTeamAdmin = (res: any): TeamAdminState => ({
  open: res?.settings?.open !== false, autoPublish: res?.settings?.autoPublish === true,
  applications: (Array.isArray(res?.applications) ? res.applications : []).filter((a: any) => a && a.id).map(mapApplicationRow)
});

// What the join form needs: are applications open, am I already on the page, what I sent before. null when it could not be read.
export async function fetchMyTeamApplication(): Promise<MyTeamApplication | null> {
  try {
    const res = await rpc<any>('team_my_application');
    const a = res?.application;
    return {
      open: res?.open !== false, onTeam: !!res?.onTeam,
      application: a ? {
        status: (['pending', 'approved', 'rejected'].includes(a.status) ? a.status : 'pending') as ApplicationStatus,
        name: String(a.name || ''), qualification: String(a.qualification || ''), description: String(a.description || ''),
        photo: a.photo ? String(a.photo) : null, photoUrl: a.photo ? resolveMedia(String(a.photo)) : null
      } : null
    };
  } catch {
    return null;
  }
}

// The account (User ID, account ID) is the signed-in one; it is never sent from the phone.
export async function submitTeamJoin(payload: { name: string; qualification: string; description: string; photoKey: string | null }): Promise<{ success: boolean; status?: 'pending' | 'approved'; error?: string }> {
  try {
    const res = await rpc<any>('team_apply', { p_name: payload.name, p_qualification: payload.qualification, p_description: payload.description, p_photo: payload.photoKey });
    return { success: true, status: res?.status === 'approved' ? 'approved' : 'pending' };
  } catch (err) {
    return { success: false, error: errorText(err, 'Your application could not be sent. Please try again.') };
  }
}

export async function fetchTeamApplications(): Promise<{ success: boolean; state?: TeamAdminState; error?: string }> {
  try {
    return { success: true, state: mapTeamAdmin(await rpc<any>('admin_team_page_applications')) };
  } catch (err) {
    return { success: false, error: errorText(err, 'The applications could not load.') };
  }
}

export async function decideTeamApplication(id: string, approve: boolean): Promise<{ success: boolean; state?: TeamAdminState; team?: TeamMember[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_team_decide', { p_application: id, p_approve: approve });
    return { success: true, state: mapTeamAdmin(res?.admin), team: mapTeam(res?.team) };
  } catch (err) {
    return { success: false, error: errorText(err, 'That did not work. Please try again.') };
  }
}

export async function saveTeamSettings(settings: { open?: boolean; autoPublish?: boolean }): Promise<{ success: boolean; state?: TeamAdminState; error?: string }> {
  try {
    const res = await rpc<any>('admin_team_settings', { p_open: settings.open ?? null, p_auto_publish: settings.autoPublish ?? null });
    return { success: true, state: mapTeamAdmin(res) };
  } catch (err) {
    return { success: false, error: errorText(err, 'The setting could not be saved.') };
  }
}

export async function upgradeProTier(payload: {
  tierId: string;
  billing: 'monthly' | 'yearly';
  couponCode?: string;
  autoRenew?: boolean;
}): Promise<{ success: boolean; user?: User; error?: string }> {
  try {
    const res = await rpc<any>('upgrade_pro', {
      p_tier: payload.tierId, p_billing: payload.billing, p_coupon: payload.couponCode || null, p_auto_renew: payload.autoRenew !== false
    });
    return { success: true, user: mapUser(res.user) };
  } catch (err) {
    return failWith(err, 'Could not upgrade.');
  }
}

export async function toggleProAutoRenew(enabled: boolean): Promise<{ success: boolean; proAutoRenew?: boolean; error?: string }> {
  try { return await rpc('toggle_pro_auto_renew', { p_enabled: enabled }); } catch (err) { return failWith(err, 'Could not change auto-renew.'); }
}

// UPI-style: the sender's own password confirms every transfer, on top of everything else already
// checked (balance, recipient, amount). Every payment gets its own transferId (its "Payment ID").
export async function transferNoobPoints(payload: {
  recipientId: string;
  amount: number;
  password: string;
  note?: string;
}): Promise<{ success: boolean; user?: User; message?: string; transferId?: string; error?: string }> {
  try {
    const res = await rpc<any>('wallet_transfer', {
      p_recipient: payload.recipientId, p_amount: payload.amount, p_password: payload.password, p_note: payload.note || null
    });
    return { ...res, user: mapUser(res.user) };
  } catch (err) {
    return failWith(err, 'Could not send the points.');
  }
}

export interface WalletTransferSummary {
  transferId: string;
  direction: 'sent' | 'received';
  amount: number;
  createdAt: string;
  otherParty: { id: string; username: string; displayName?: string; avatar?: string };
}

export interface WalletTransferDetail extends WalletTransferSummary {
  reason: string;
}

// The account's own NOOB Points payment history — what the support chat's "Payment Issue" flow lists.
export async function fetchMyWalletTransfers(limit = 30): Promise<{ success: boolean; transfers: WalletTransferSummary[]; error?: string }> {
  try {
    const list = (await rpc<any[]>('my_wallet_transfers', { p_limit: limit })) || [];
    return { success: true, transfers: list.map((t) => ({ ...t, otherParty: { ...t.otherParty, avatar: resolveMedia(t.otherParty?.avatar) } })) };
  } catch (err) {
    return { success: false, transfers: [], error: errorText(err, 'Could not load your payments.') };
  }
}

export async function fetchWalletTransferDetail(transferId: string): Promise<{ success: boolean; transfer?: WalletTransferDetail; error?: string }> {
  try {
    const t = await rpc<any>('wallet_transfer_detail', { p_transfer_id: transferId });
    return { success: true, transfer: { ...t, otherParty: { ...t.otherParty, avatar: resolveMedia(t.otherParty?.avatar) } } };
  } catch (err) {
    return failWith(err, 'Could not load that payment.');
  }
}

export async function fetchShopCatalog(): Promise<{ catalog: ShopItem[]; ownedItemIds: string[] }> {
  try {
    const res = await rpc<any>('shop_catalog');
    return { catalog: res.catalog || [], ownedItemIds: res.ownedItemIds || [] };
  } catch {
    return { catalog: [], ownedItemIds: [] };
  }
}

export async function purchaseShopItem(itemId: string): Promise<{ success: boolean; item?: ShopItem; user?: User; error?: string }> {
  try {
    const res = await rpc<any>('purchase_shop_item', { p_item: itemId });
    return { ...res, user: mapUser(res.user) };
  } catch (err) {
    return failWith(err, 'Could not buy that item.');
  }
}

export async function revealScratchCard(
  scratchCardId: string
): Promise<{ success: boolean; gift?: { type: string; value: number | string; label: string; addons?: Array<{ type: string; value: number | string; label: string }> }; user?: User; alreadyRevealed?: boolean; error?: string }> {
  try {
    const res = await rpc<any>('reveal_scratch_card', { p_card: scratchCardId });
    return { ...res, user: res.user ? mapUser(res.user) : undefined };
  } catch (err) {
    return failWith(err, 'Could not open the scratch card.');
  }
}

// ---- NOOB Shop (physical-goods store) — distinct from the points-redemption catalogue above

const mapProduct = (p: any): StoreProduct => ({
  ...p,
  name: p.name || '',
  title: p.title || p.name || String(p.description || '').split(String.fromCharCode(10))[0].slice(0, 60) || 'Product',
  stock: p.stock ?? null,
  options: p.options || [],
  variants: p.variants || [],
  media: (p.media || []).map((m: StoreProductMedia) => ({ ...m, url: resolveMedia(m.url) }))
});

export async function fetchStoreProducts(): Promise<StoreProduct[]> {
  try { return ((await rpc<any[]>('list_store_products')) || []).map(mapProduct); } catch { return []; }
}

const productForDatabase = (payload: StoreProductInput) => ({
  ...payload,
  media: payload.media.map((m: StoreProductMedia) => ({ ...m, url: toStoredMedia(m.url) }))
});

export async function createStoreProduct(payload: StoreProductInput): Promise<{ success: boolean; product?: StoreProduct; error?: string }> {
  try {
    const res = await rpc<any>('create_store_product', { p: productForDatabase(payload) });
    return { ...res, product: res.product ? mapProduct(res.product) : undefined };
  } catch (err) {
    return failWith(err, 'Could not add the product.');
  }
}

// Edit an existing product: price, description, pictures, how many are in stock, and its versions (colour / size / model ...).
export async function updateStoreProduct(productId: string, payload: StoreProductInput): Promise<{ success: boolean; product?: StoreProduct; error?: string }> {
  try {
    const res = await rpc<any>('update_store_product', { p_id: productId, p: productForDatabase(payload) });
    return { ...res, product: res.product ? mapProduct(res.product) : undefined };
  } catch (err) {
    return failWith(err, 'Could not save the product.');
  }
}

export async function deleteStoreProduct(productId: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('delete_store_product', { p_id: productId }); } catch (err) { return failWith(err, 'Could not remove the product.'); }
}

// ---- shop account details (contact details + address saved for checkout) and orders

export async function getShopDetails(): Promise<{ success: boolean; details: Partial<ShopDetails>; error?: string }> {
  try {
    const res = await rpc<any>('get_shop_details');
    return { success: true, details: res.details || {} };
  } catch (err) {
    return { success: false, details: {}, error: errorText(err, 'Could not load your details.') };
  }
}

export async function saveShopDetails(details: Partial<ShopDetails>): Promise<{ success: boolean; details?: Partial<ShopDetails>; error?: string }> {
  try { return await rpc('save_shop_details', { p: details }); } catch (err) { return failWith(err, 'Could not save your details.'); }
}

// ---- the address book (several saved delivery addresses, one of them the default)

type AddressResult = { success: boolean; addresses: ShopAddress[]; address?: ShopAddress; error?: string };
const addressResult = (res: any): AddressResult => ({ success: true, addresses: res?.addresses || [], address: res?.address });

export async function fetchShopAddresses(): Promise<AddressResult> {
  try { return addressResult(await rpc('my_shop_addresses')); } catch (err) { return { success: false, addresses: [], error: errorText(err, 'Could not load your addresses.') }; }
}

// Adds an address, or changes one when `address.id` is set. The first address saved becomes the default.
export async function saveShopAddress(address: Partial<ShopAddress> & { makeDefault?: boolean }): Promise<AddressResult> {
  try { return addressResult(await rpc('save_shop_address', { p: address })); } catch (err) { return { success: false, addresses: [], error: errorText(err, 'Could not save the address.') }; }
}

export async function setDefaultShopAddress(id: string): Promise<AddressResult> {
  try { return addressResult(await rpc('set_default_shop_address', { p_id: id })); } catch (err) { return { success: false, addresses: [], error: errorText(err, 'Could not change the default address.') }; }
}

export async function deleteShopAddress(id: string): Promise<AddressResult> {
  try { return addressResult(await rpc('delete_shop_address', { p_id: id })); } catch (err) { return { success: false, addresses: [], error: errorText(err, 'Could not remove the address.') }; }
}

const mapOrder = (o: any): StoreOrder => ({
  ...o,
  items: (o.items || []).map((i: any) => ({ ...i, image: i.image ? resolveMedia(i.image) : null })),
  customer: o.customer ? { ...o.customer, avatar: resolveMedia(o.customer.avatar) } : o.customer
});

// Payment is cash on pickup/delivery, or UPI paid directly to the shop's own VPA (see storeUpiId in
// AppSettings) — there is still no payment gateway, so "paid" is never verified automatically; the
// shop owner checks their own UPI app before confirming an order. Prices and stock always come from
// the database regardless of what's sent here.
export async function placeStoreOrder(payload: {
  items: { productId: string; variantKey?: string | null; quantity: number }[];
  deliveryMethod: 'pickup' | 'delivery';
  paymentMethod?: 'cash' | 'upi';
  contact: Partial<ShopDetails>;
  note?: string;
  saveDetails?: boolean;
}): Promise<{ success: boolean; order?: StoreOrder; error?: string }> {
  try {
    const res = await rpc<any>('place_store_order', { p: payload });
    return { ...res, order: res.order ? mapOrder(res.order) : undefined };
  } catch (err) {
    return failWith(err, 'Could not place your order.');
  }
}

// Shop NOOB and the Food Stall are two separate storefronts with separate carts, so an order is never
// both. Food Stall orders are the ones holding Food Stall products; every other order is Shop NOOB's.
export type Storefront = 'shop' | 'food_stall';

let foodIdsCache: { at: number; ids: Set<string> } | null = null;
async function foodProductIdSet(): Promise<Set<string> | null> {
  if (foodIdsCache && Date.now() - foodIdsCache.at < 30000) return foodIdsCache.ids;
  try {
    const rows = ((await rpc<any[]>('list_store_products')) || []).map(mapProduct);
    const ids = new Set(rows.filter((p) => p.category === 'food_stall').map((p) => p.id));
    foodIdsCache = { at: Date.now(), ids };
    return ids;
  } catch {
    return null; // can't tell the storefronts apart right now: show everything rather than hide an order
  }
}

async function onlyStorefront(orders: StoreOrder[], storefront?: Storefront): Promise<StoreOrder[]> {
  if (!storefront) return orders;
  const food = await foodProductIdSet();
  if (!food) return orders;
  const isFood = (o: StoreOrder) => o.items.some((it) => !!it.productId && food.has(it.productId));
  return orders.filter((o) => isFood(o) === (storefront === 'food_stall'));
}

export async function fetchMyStoreOrders(storefront?: Storefront): Promise<{ success: boolean; orders: StoreOrder[]; error?: string }> {
  try {
    const res = await rpc<any>('my_store_orders');
    return { success: true, orders: await onlyStorefront((res.orders || []).map(mapOrder), storefront) };
  } catch (err) {
    return { success: false, orders: [], error: errorText(err, 'Could not load your orders.') };
  }
}

export async function cancelMyStoreOrder(orderId: string): Promise<{ success: boolean; order?: StoreOrder; error?: string }> {
  try {
    const res = await rpc<any>('cancel_my_store_order', { p_id: orderId });
    return { ...res, order: res.order ? mapOrder(res.order) : undefined };
  } catch (err) {
    return failWith(err, 'Could not cancel the order.');
  }
}

// The shop's side: everyone's orders, and moving an order along (needs the "manage the shop" permission).
export async function fetchAdminStoreOrders(status?: string, storefront?: Storefront): Promise<{ success: boolean; orders: StoreOrder[]; openCount: number; error?: string }> {
  try {
    const res = await rpc<any>('admin_store_orders', { p_status: status || null });
    const all: StoreOrder[] = (res.orders || []).map(mapOrder);
    const orders = await onlyStorefront(all, storefront);
    // the server's own open count covers both storefronts; for one storefront, count its own
    const openCount = storefront && orders.length !== all.length
      ? orders.filter((o) => ['placed', 'confirmed', 'ready'].includes(o.status)).length
      : res.openCount || 0;
    return { success: true, orders, openCount };
  } catch (err) {
    return { success: false, orders: [], openCount: 0, error: errorText(err, 'Could not load the orders.') };
  }
}

export async function setStoreOrderStatus(orderId: string, status: string, reason?: string): Promise<{ success: boolean; order?: StoreOrder; error?: string }> {
  try {
    const res = await rpc<any>('admin_set_store_order_status', { p_id: orderId, p_status: status, p_reason: reason || null });
    return { ...res, order: res.order ? mapOrder(res.order) : undefined };
  } catch (err) {
    return failWith(err, 'Could not update the order.');
  }
}

// ---- hide my profile from chosen people (they can not see it, and are not told)

export interface HiddenFromUser { id: string; username: string; displayName?: string; avatar?: string; isVerified?: boolean; hiddenAt?: string }

export async function hideProfileFrom(userId: string): Promise<{ success: boolean; hiddenFromIds?: string[]; error?: string }> {
  try { return await rpc('hide_profile_from', { p_user: userId }); } catch (err) { return failWith(err, 'Could not hide your profile.'); }
}

export async function unhideProfileFrom(userId: string): Promise<{ success: boolean; hiddenFromIds?: string[]; error?: string }> {
  try { return await rpc('unhide_profile_from', { p_user: userId }); } catch (err) { return failWith(err, 'Could not show your profile again.'); }
}

export async function fetchHiddenFrom(): Promise<{ success: boolean; users: HiddenFromUser[]; error?: string }> {
  try {
    const res = await rpc<any>('my_hidden_from');
    return { success: true, users: (res.users || []).map((u: any) => ({ ...u, avatar: resolveMedia(u.avatar) })) };
  } catch (err) {
    return { success: false, users: [], error: errorText(err, 'Could not load the list.') };
  }
}

// ---- insights (a creator's own numbers)

export async function fetchInsights(): Promise<ProfessionalInsights> {
  return (await rpc<{ insights: ProfessionalInsights }>('my_insights')).insights;
}

// ---- AI customer support (runs in the "ai" Edge Function, which holds the AI key)

export async function askAiSupportAssistant(
  message: string,
  conversationHistory?: Array<{ sender: 'user' | 'bot'; text: string }>,
  channel?: 'text' | 'call'
): Promise<{ success: boolean; reply: string; model?: string; user?: any; error?: string; action?: string }> {
  try {
    // lang: the language the person chose for the app, so the assistant answers in it.
    // channel: 'call' tells the assistant this is a spoken voice conversation, not a text chat —
    // no markdown/emojis/bullet points, since those get read out loud as stray symbols.
    const { data, error } = await supabase.functions.invoke(AI_FUNCTION, { body: { action: 'support', message, conversationHistory, lang: getLanguage(), channel: channel || 'text' } });
    if (error) throw error;
    return data as any;
  } catch (err) {
    return {
      success: false,
      reply: 'Our assistant is taking a short break right now. Please try again in a little while.',
      error: errorText(err, 'The assistant is unavailable.')
    };
  }
}

// ---- admin tools (the database refuses everyone except the NOOB administrator)

export async function sendAdminNotification(payload: {
  target?: string;
  title: string;
  message: string;
}): Promise<{ success: boolean; message: string; notification?: any; error?: string }> {
  try {
    return await rpc('admin_send_notification', { p_target: payload.target || 'all', p_title: payload.title, p_message: payload.message });
  } catch (err) {
    const message = errorText(err, 'Could not send the notification.');
    return { success: false, message, error: message };
  }
}

export async function suspendUserAccount(payload: {
  targetUserId: string;
  reason?: string;
  suspend?: boolean;
}): Promise<{ success: boolean; message: string; user?: User; error?: string }> {
  try {
    const res = await rpcProtected<any>('admin_suspend_user', { p_target: payload.targetUserId, p_reason: payload.reason || null, p_suspend: payload.suspend !== false });
    return { ...res, user: mapUser(res.user) };
  } catch (err) {
    const message = errorText(err, 'Could not change the account status.');
    return { success: false, message, error: message };
  }
}

export async function adjustUserPoints(
  targetUserId: string,
  payload: { setTo?: number; delta?: number; reason?: string }
): Promise<{ success: boolean; message?: string; user?: User; error?: string }> {
  try {
    const res = await rpcProtected<any>('admin_adjust_points', {
      p_target: targetUserId, p_set_to: payload.setTo ?? null, p_delta: payload.delta ?? null, p_reason: payload.reason || null
    });
    return { ...res, user: mapUser(res.user) };
  } catch (err) {
    return failWith(err, 'Could not adjust the balance.');
  }
}

// The NOOB administrator gives (or takes away) the verified badge. The person is told by notification and e-mail.
export async function adminSetVerification(targetUserId: string, verified: boolean): Promise<{ success: boolean; verified?: boolean; message?: string; error?: string }> {
  try {
    return await rpc('admin_set_verification', { p_target: targetUserId, p_verified: verified });
  } catch (err) {
    return failWith(err, verified ? 'Could not verify this account.' : 'Could not remove the badge.');
  }
}

// The main administrator starts (tier + days) or ends (tier null) a NOOB Pro subscription for any account, free. Needs migration 20261121000002.
export async function adminSetPro(targetUserId: string, tier: string | null, days = 30): Promise<{ success: boolean; proTier?: string | null; proRenewsAt?: string; message?: string; error?: string }> {
  try {
    return await rpc('admin_set_pro', { p_target: targetUserId, p_tier: tier, p_days: days });
  } catch (err) {
    return failWith(err, tier ? 'Could not start the subscription.' : 'Could not end the subscription.');
  }
}

// The NOOB administrator changes the type of any account (public / private / business). The person is NOT told. Needs migration 20261116000004.
export async function adminSetAccountType(targetUserId: string, accountType: 'public' | 'private' | 'business'): Promise<{ success: boolean; accountType?: string; message?: string; error?: string }> {
  try {
    return await rpc('admin_set_account_type', { p_target: targetUserId, p_type: accountType });
  } catch (err) {
    return failWith(err, 'Could not change the account type.');
  }
}

// The main admin's own delete needs their NOOB account password; a delegate's tap files a request instead
// (see AccountActionRequest below) and never needs one, since they never actually delete anything themselves.
export async function deleteUserAccount(targetUserId: string, password?: string): Promise<{ success: boolean; pending?: boolean; message?: string; error?: string }> {
  try { return await rpc('admin_delete_user', { p_target: targetUserId, p_password: password || null }); } catch (err) { return failWith(err, 'Could not delete the account.'); }
}

// Select as many accounts as you like and delete them together — one password prompt either way.
export async function bulkDeleteUserAccounts(targetUserIds: string[], password: string): Promise<{
  success: boolean; deletedCount?: number; deleted?: string[]; skipped?: { username: string; reason: string }[]; message?: string; error?: string;
}> {
  try { return await rpc('admin_bulk_delete_users', { p_targets: targetUserIds, p_password: password }); }
  catch (err) { return failWith(err, 'Could not delete the selected accounts.'); }
}

// ---- suspend/delete requests from a delegate, waiting on the main administrator ----

export interface AccountActionRequest {
  id: string;
  action: 'suspend' | 'unsuspend' | 'delete';
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  resolvedAt?: string;
  target: { id: string; username: string; displayName?: string; avatar?: string; isVerified?: boolean };
  requestedBy: { id: string; username: string; displayName?: string; avatar?: string };
}

const mapAccountActionRequest = (r: any): AccountActionRequest => ({
  ...r,
  target: { ...r.target, avatar: resolveMedia(r.target?.avatar) },
  requestedBy: { ...r.requestedBy, avatar: resolveMedia(r.requestedBy?.avatar) }
});

// Main admin only — nobody else, even with every other permission ticked, can see this.
export async function fetchAdminActionRequests(): Promise<{ success: boolean; requests: AccountActionRequest[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_action_requests_list');
    return { success: true, requests: (res.requests || []).map(mapAccountActionRequest) };
  } catch (err) {
    return { success: false, requests: [], error: errorText(err, 'Could not load the approval queue.') };
  }
}

export async function resolveAdminActionRequest(
  id: string,
  approve: boolean,
  password?: string
): Promise<{ success: boolean; message?: string; user?: User; error?: string }> {
  try {
    const res = await rpc<any>('admin_resolve_action_request', { p_id: id, p_approve: approve, p_password: password || null });
    return { ...res, user: res.user ? mapUser(res.user) : undefined };
  } catch (err) {
    return failWith(err, 'Could not resolve this request.');
  }
}

export async function fetchAdminUsersList(): Promise<{ success: boolean; users: User[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_users_list');
    return { success: true, users: (res.users || []).map((u: any) => mapUser(u) as User) };
  } catch (err) {
    return { success: false, users: [], error: errorText(err, 'Could not load the accounts.') };
  }
}

// ---- giving other people admin powers (main administrator only) and the activity log

export interface AdminStaffMember {
  userId: string;
  username: string;
  displayName: string;
  avatar?: string;
  isVerified?: boolean;
  permissions: string[];
  grantedAt?: string;
  updatedAt?: string;
  grantedBy?: string | null;
}

export interface AdminAuditEntry {
  id: number;
  at: string;
  actor: string | null;
  action: string;
  target: string | null;
  details: Record<string, any>;
}

const mapStaff = (s: any): AdminStaffMember => ({ ...s, avatar: resolveMedia(s.avatar), permissions: s.permissions || [] });

export async function fetchAdminStaff(): Promise<{ success: boolean; staff: AdminStaffMember[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_staff_list');
    return { success: true, staff: (res.staff || []).map(mapStaff) };
  } catch (err) {
    return { success: false, staff: [], error: errorText(err, 'Could not load the admin team.') };
  }
}

// Replaces everything this person is allowed to do (an empty list removes their admin access completely).
export async function setAdminPermissions(
  userId: string,
  permissions: string[]
): Promise<{ success: boolean; message?: string; staff?: AdminStaffMember | null; error?: string }> {
  try {
    const res = await rpc<any>('admin_set_permissions', { p_user: userId, p_permissions: permissions });
    return { ...res, staff: res.staff ? mapStaff(res.staff) : null };
  } catch (err) {
    return failWith(err, 'Could not change admin access.');
  }
}

export async function fetchAdminAudit(limit = 100): Promise<{ success: boolean; entries: AdminAuditEntry[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_audit_log', { p_limit: limit });
    return { success: true, entries: res.entries || [] };
  } catch (err) {
    return { success: false, entries: [], error: errorText(err, 'Could not load the activity log.') };
  }
}

/** Someone reports one post / reel / video / story to the NOOB team (it lands in Admin > Safety Reports with who reported, what, and whose it is). */
export async function reportContent(type: 'post' | 'reel' | 'video' | 'story', id: string, reason: string, details = ''): Promise<{ success: boolean; message?: string; error?: string }> {
  try { return await rpc('report_content', { p_type: type, p_id: id, p_reason: reason, p_details: details }); } catch (err) { return failWith(err, 'Could not send the report.'); }
}

export async function fetchAdminReports(): Promise<{ success: boolean; reports: any[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_reports');
    return { success: true, reports: (res.reports || []).map((r: any) => ({ ...r, targetAvatar: resolveMedia(r.targetAvatar) })) };
  } catch (err) {
    return { success: false, reports: [], error: errorText(err, 'Could not load the reports.') };
  }
}

export async function takeAdminReportAction(
  reportId: string,
  action: 'resolved' | 'dismissed' | 'banned',
  suspendTarget: boolean = false
): Promise<{ success: boolean; message?: string; report?: any; error?: string }> {
  try { return await rpcProtected('admin_report_action', { p_id: reportId, p_action: action, p_suspend: suspendTarget }); } catch (err) { return failWith(err, 'Could not update the report.'); }
}

// ---- NOOB AI feedback (reports/suggestions submitted from inside NOOB AI) ----

export interface NoobAiFeedbackItem {
  id: string;
  userId: string;
  username: string;
  displayName?: string;
  avatar?: string;
  category: 'issue' | 'suggestion';
  message: string;
  status: 'open' | 'replied' | 'closed';
  adminReply?: string;
  repliedAt?: string;
  createdAt: string;
}

export async function fetchNoobAiFeedback(status?: 'open' | 'replied' | 'closed'): Promise<{ success: boolean; items: NoobAiFeedbackItem[]; error?: string }> {
  try {
    const items = await rpc<any[]>('admin_noob_ai_feedback_list', { p_status: status ?? null });
    return { success: true, items: (items || []).map((f) => ({ ...f, avatar: resolveMedia(f.avatar) })) };
  } catch (err) {
    return { success: false, items: [], error: errorText(err, 'Could not load NOOB AI feedback.') };
  }
}

export async function replyNoobAiFeedback(feedbackId: string, reply: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('admin_reply_noob_ai_feedback', { p_feedback_id: feedbackId, p_reply: reply }); } catch (err) { return failWith(err, 'Could not send that reply.'); }
}

export async function closeNoobAiFeedback(feedbackId: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('admin_close_noob_ai_feedback', { p_feedback_id: feedbackId }); } catch (err) { return failWith(err, 'Could not close that.'); }
}

// ---- Suggestion box (members send suggestions / improvements / issues; the administrator replies) ----

export type SuggestionCategory = 'suggestion' | 'improvement' | 'issue';
export type SuggestionStatus = 'open' | 'replied' | 'closed';

export interface MySuggestion {
  id: string;
  category: SuggestionCategory;
  message: string;
  status: SuggestionStatus;
  adminReply?: string;
  repliedAt?: string;
  createdAt: string;
}

export interface AdminSuggestion extends MySuggestion {
  userId: string;
  username: string;
  displayName?: string;
  avatar?: string;
}

export async function submitAppSuggestion(category: SuggestionCategory, message: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('submit_app_suggestion', { p_category: category, p_message: message }); } catch (err) { return failWith(err, 'Could not send that right now. Please try again.'); }
}

export async function fetchMyAppSuggestions(): Promise<{ success: boolean; items: MySuggestion[]; error?: string }> {
  try {
    return { success: true, items: (await rpc<MySuggestion[]>('my_app_suggestions')) || [] };
  } catch (err) {
    return { success: false, items: [], error: errorText(err, 'Could not load your earlier messages.') };
  }
}

export async function fetchAdminAppSuggestions(status?: SuggestionStatus): Promise<{ success: boolean; items: AdminSuggestion[]; error?: string }> {
  try {
    const items = await rpc<any[]>('admin_app_suggestions_list', { p_status: status ?? null });
    return { success: true, items: (items || []).map((s) => ({ ...s, avatar: resolveMedia(s.avatar) })) };
  } catch (err) {
    return { success: false, items: [], error: errorText(err, 'Could not load the suggestion box.') };
  }
}

export async function replyAppSuggestion(id: string, reply: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('admin_reply_app_suggestion', { p_id: id, p_reply: reply }); } catch (err) { return failWith(err, 'Could not send that reply.'); }
}

export async function closeAppSuggestion(id: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('admin_close_app_suggestion', { p_id: id }); } catch (err) { return failWith(err, 'Could not close that.'); }
}

export async function deleteAppSuggestion(id: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('admin_delete_app_suggestion', { p_id: id }); } catch (err) { return failWith(err, 'Could not delete that.'); }
}

// ---- "Apply to join us" (team_applications) ----

export interface TeamApplication {
  id: string;
  userId: string;
  username: string;
  displayName?: string;
  avatar?: string;
  fullName: string;
  roleInterested: string;
  whyJoin: string;
  experience?: string;
  availability?: string;
  contact?: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

const mapTeamApplication = (a: any): TeamApplication => ({ ...a, avatar: resolveMedia(a.avatar) });

export async function submitTeamApplication(payload: {
  fullName: string;
  role: string;
  why: string;
  experience?: string;
  availability?: string;
  contact?: string;
}): Promise<{ success: boolean; application?: TeamApplication; error?: string }> {
  try {
    const res = await rpc<any>('submit_team_application', {
      p_full_name: payload.fullName,
      p_role: payload.role,
      p_why: payload.why,
      p_experience: payload.experience || '',
      p_availability: payload.availability || '',
      p_contact: payload.contact || ''
    });
    return { success: true, application: mapTeamApplication(res.application) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not submit your application.') };
  }
}

export async function fetchAdminTeamApplications(): Promise<{ success: boolean; applications: TeamApplication[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_team_applications');
    return { success: true, applications: (res.applications || []).map(mapTeamApplication) };
  } catch (err) {
    return { success: false, applications: [], error: errorText(err, 'Could not load applications.') };
  }
}

export async function adminReviewTeamApplication(id: string, status: 'accepted' | 'declined'): Promise<{ success: boolean; application?: TeamApplication; error?: string }> {
  try {
    const res = await rpc<any>('admin_review_team_application', { p_id: id, p_status: status });
    return { success: true, application: mapTeamApplication(res.application) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not update this application.') };
  }
}

// ---- SparkX (IIT Bombay Techfest) team registrations ----

export interface SparkXApplication {
  id: string;
  userId: string;
  username: string;
  displayName?: string;
  avatar?: string;
  fullName: string;
  grade: string;
  schoolName: string;
  contribution: string;
  aiKnowledge: string;
  experience?: string;
  availability?: string;
  contact?: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  meetingInvitedAt?: string;
}

const mapSparkXApplication = (a: any): SparkXApplication => ({ ...a, avatar: resolveMedia(a.avatar) });

export async function submitSparkXApplication(payload: {
  fullName: string;
  grade: string;
  schoolName: string;
  contribution: string;
  aiKnowledge: string;
  experience?: string;
  availability?: string;
  contact?: string;
}): Promise<{ success: boolean; application?: SparkXApplication; error?: string }> {
  try {
    const res = await rpc<any>('submit_sparkx_application', {
      p_full_name: payload.fullName,
      p_grade: payload.grade,
      p_school: payload.schoolName,
      p_contribution: payload.contribution,
      p_ai_knowledge: payload.aiKnowledge,
      p_experience: payload.experience || '',
      p_availability: payload.availability || '',
      p_contact: payload.contact || ''
    });
    return { success: true, application: mapSparkXApplication(res.application) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not submit your application.') };
  }
}

export async function fetchAdminSparkXApplications(): Promise<{ success: boolean; applications: SparkXApplication[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_sparkx_applications');
    return { success: true, applications: (res.applications || []).map(mapSparkXApplication) };
  } catch (err) {
    return { success: false, applications: [], error: errorText(err, 'Could not load applications.') };
  }
}

export async function adminReviewSparkXApplication(id: string, status: 'accepted' | 'declined'): Promise<{ success: boolean; application?: SparkXApplication; error?: string }> {
  try {
    const res = await rpc<any>('admin_review_sparkx_application', { p_id: id, p_status: status });
    return { success: true, application: mapSparkXApplication(res.application) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not update this application.') };
  }
}

// Best-effort emails — never block or fail the caller's real action just because one couldn't be sent.
export async function notifySparkxRegistered(applicationId: string): Promise<void> {
  try {
    await supabase.functions.invoke(AI_FUNCTION, { body: { action: 'sparkx_registered_email', applicationId } });
  } catch {
    // best-effort only
  }
}

export async function notifySparkxReview(applicationId: string, status: 'accepted' | 'declined'): Promise<void> {
  try {
    await supabase.functions.invoke(AI_FUNCTION, { body: { action: 'sparkx_review_email', applicationId, status } });
  } catch {
    // best-effort only
  }
}

export async function sendSparkxMeetingInvite(payload: {
  applicationIds: string[];
  topic: string;
  time: string;
  zoomLink: string;
  meetingId?: string;
  passcode?: string;
}): Promise<{ success: boolean; sent?: number; failed?: number; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke(AI_FUNCTION, { body: { action: 'sparkx_meeting_email', ...payload } });
    if (error) throw error;
    if (data?.error) return { success: false, error: data.error };
    return { success: true, sent: data?.sent, failed: data?.failed };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not send the meeting invite.') };
  }
}

// ---- Platform settings (sign-ups pause, whole-app maintenance lock) ----

export interface PlatformSettings {
  signupsEnabled: boolean;
  maintenanceEnabled: boolean;
  maintenanceMessage: string;
  // NOOB AI (the voice assistant) maintenance lock — migration 20260927000002
  noobAiMaintenance?: boolean;
  // SparkX registration and "join the NOOB team" applications — migration 20260927000003
  sparkxOpen?: boolean;
  joinTeamOpen?: boolean;
  // Live Lounge (the meeting room, not Live Streaming) maintenance lock — migration 20260929000009
  liveLoungeMaintenance?: boolean;
  liveLoungeMaintenanceMessage?: string;
  // NOOB Rooms on/off toggle, for cutting the lobby/room polling's Supabase egress on demand —
  // migration 20261007000002
  noobRoomsEnabled?: boolean;
  noobRoomsDisabledMessage?: string;
  // The Music page is hidden from everyone (bottom bar, side menu) by the administrator — migration 20261015000001
  musicPageHidden?: boolean;
  // The pages the administrator has switched OFF for users (utils/features.ts has the names) — migration 20261023000001
  disabledFeatures?: string[];
}

export async function fetchPublicPlatformSettings(): Promise<PlatformSettings> {
  try {
    return await rpc<PlatformSettings>('public_platform_settings');
  } catch {
    return {
      signupsEnabled: true, maintenanceEnabled: false, maintenanceMessage: '', noobAiMaintenance: false, sparkxOpen: true, joinTeamOpen: true,
      liveLoungeMaintenance: false, liveLoungeMaintenanceMessage: '', noobRoomsEnabled: true, noobRoomsDisabledMessage: '', musicPageHidden: false, disabledFeatures: []
    };
  }
}

export async function adminSetPlatformSettings(payload: {
  signupsEnabled?: boolean;
  maintenanceEnabled?: boolean;
  maintenanceMessage?: string;
  noobAiMaintenance?: boolean;
  sparkxOpen?: boolean;
  joinTeamOpen?: boolean;
  liveLoungeMaintenance?: boolean;
  liveLoungeMaintenanceMessage?: string;
  noobRoomsEnabled?: boolean;
  noobRoomsDisabledMessage?: string;
}): Promise<{ success: boolean; settings?: PlatformSettings; error?: string }> {
  try {
    const settings = await rpc<PlatformSettings>('admin_set_platform_settings', {
      p_signups_enabled: payload.signupsEnabled ?? null,
      p_maintenance_enabled: payload.maintenanceEnabled ?? null,
      p_maintenance_message: payload.maintenanceMessage ?? null,
      ...(payload.noobAiMaintenance !== undefined ? { p_noob_ai_maintenance: payload.noobAiMaintenance } : {}),
      ...(payload.sparkxOpen !== undefined ? { p_sparkx_open: payload.sparkxOpen } : {}),
      ...(payload.joinTeamOpen !== undefined ? { p_join_team_open: payload.joinTeamOpen } : {}),
      ...(payload.liveLoungeMaintenance !== undefined ? { p_live_lounge_maintenance: payload.liveLoungeMaintenance } : {}),
      ...(payload.liveLoungeMaintenanceMessage !== undefined ? { p_live_lounge_maintenance_message: payload.liveLoungeMaintenanceMessage } : {}),
      ...(payload.noobRoomsEnabled !== undefined ? { p_noob_rooms_enabled: payload.noobRoomsEnabled } : {}),
      ...(payload.noobRoomsDisabledMessage !== undefined ? { p_noob_rooms_disabled_message: payload.noobRoomsDisabledMessage } : {})
    });
    return { success: true, settings };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not save platform settings.') };
  }
}

// Hide / show the Music page for everyone (the main administrator only) — migration 20261015000001.
export async function adminSetMusicPageHidden(hidden: boolean): Promise<{ success: boolean; settings?: PlatformSettings; error?: string }> {
  try {
    const settings = await rpc<PlatformSettings>('admin_set_music_page_hidden', { p_hidden: hidden });
    return { success: true, settings };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not change the Music page. If this keeps happening, the latest SQL (20261015000001_music_page_toggle) has not been run yet.') };
  }
}

// Switch one page of the app on or off for users (the main administrator only) — migration 20261023000001.
export async function adminSetFeature(key: string, on: boolean): Promise<{ success: boolean; settings?: PlatformSettings; error?: string }> {
  try {
    const settings = await rpc<PlatformSettings>('admin_set_feature', { p_key: key, p_on: on });
    return { success: true, settings };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err ?? '');
    if (/could not find the function|schema cache/i.test(raw)) return { success: false, error: 'The page switches need the latest SQL (20261023000001_feature_switches), which has not been run yet.' };
    return { success: false, error: errorText(err, 'Could not change the page. Please try again.') };
  }
}

// ---- Birthday gifts: the administrator's list of gifts, add-ons and history (migration 20261105000002) ----
export interface BirthdayItem { id: string; kind: 'points' | 'shop_item' | 'coupon'; value: string | null; label: string; weight?: number; chance?: number; active: boolean }
export interface BirthdayHistoryRow {
  cardId: string; userId: string; username: string | null; displayName: string | null; avatar: string | null;
  gift: { type: string; value: number | string; label: string; addons?: Array<{ type: string; value: number | string; label: string }> };
  givenAt: string; revealed: boolean; revealedAt: string | null;
}
export interface BirthdayOverview { gifts: BirthdayItem[]; addons: BirthdayItem[]; shopItems: Array<{ id: string; name: string }>; history: BirthdayHistoryRow[]; totals: { given: number; revealed: number } }

const birthdayCall = async (fn: string, args: Record<string, unknown>): Promise<{ success: boolean; overview?: BirthdayOverview; error?: string }> => {
  try {
    return { success: true, overview: await rpc<BirthdayOverview>(fn, args) };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err ?? '');
    if (/could not find the function|schema cache/i.test(raw)) return { success: false, error: 'The birthday gifts page needs the latest SQL (20261105000002_birthday_gifts_admin), which has not been run yet.' };
    return { success: false, error: errorText(err, 'Could not reach the birthday gifts. Please try again.') };
  }
};
export const fetchBirthdayOverview = (limit = 200) => birthdayCall('admin_birthday_overview', { p_limit: limit });
export const saveBirthdayGift = (g: Partial<BirthdayItem>) => birthdayCall('admin_birthday_save_gift', { p: g });
export const deleteBirthdayGift = (id: string) => birthdayCall('admin_birthday_delete_gift', { p_id: id });
export const saveBirthdayAddon = (a: Partial<BirthdayItem>) => birthdayCall('admin_birthday_save_addon', { p: a });
export const deleteBirthdayAddon = (id: string) => birthdayCall('admin_birthday_delete_addon', { p_id: id });

// ---- "Wake up NOOB": anyone signed in can ask the NOOB AI computer to start NOOB AI (migration 20260927000004) ----

export async function requestNoobAiWake(): Promise<{ success: boolean; error?: string }> {
  try {
    await rpc('request_noob_ai_wake');
    return { success: true };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not wake NOOB right now.') };
  }
}

// ---- Explore pins (main admin): pinned accounts come first in Explore's people list, newest pin on top ----

export async function fetchAdminExplorePins(): Promise<{ userId: string; pinnedAt: string }[]> {
  try { return (await rpc<{ userId: string; pinnedAt: string }[]>('admin_explore_pins')) || []; } catch { return []; }
}

export async function adminSetExplorePin(userId: string, pinned: boolean): Promise<{ success: boolean; pins?: { userId: string; pinnedAt: string }[]; error?: string }> {
  try {
    const pins = await rpc<{ userId: string; pinnedAt: string }[]>('admin_set_explore_pin', { p_user: userId, p_pinned: pinned });
    return { success: true, pins: pins || [] };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not update the pin.') };
  }
}

// ---- Admin content browser (every post/reel/story, not scoped to who the admin follows) ----

export type AdminContentType = 'posts' | 'reels' | 'videos' | 'stories' | 'instants';

export async function fetchAdminContentFeed(type: AdminContentType, limit = 60): Promise<{ success: boolean; items: any[]; error?: string }> {
  try {
    if (type === 'videos' || type === 'instants') {
      // their own functions (migration 20261012000001); before that update is installed the answer is a clear message, not a wrong list
      const res = await rpc<any>(type === 'videos' ? 'admin_content_videos' : 'admin_content_instants', { p_limit: limit });
      const map = type === 'videos' ? mapLongVideo : (i: any) => ({ ...i, userAvatar: resolveMedia(i.userAvatar), mediaUrl: resolveMedia(i.mediaUrl) });
      return { success: true, items: (res.items || []).map(map) };
    }
    const res = await rpc<any>('admin_content_feed', { p_type: type, p_limit: limit });
    const map = type === 'reels' ? mapReel : type === 'stories' ? mapStory : mapPost;
    return { success: true, items: (res.items || []).map(map) };
  } catch (err) {
    const missing = /could not find the function|schema cache/i.test(String((err as any)?.message || ''));
    return { success: false, items: [], error: missing ? 'This part needs the latest database update to be installed first.' : errorText(err, 'Could not load content.') };
  }
}

export interface AdminContentCursor { at: string; id: string }
export interface AdminContentPage { success: boolean; items: any[]; total: number | null; hasMore: boolean; next: AdminContentCursor | null; error?: string }

/** One page of the admin Content tab (migration 20261114000005): the page after `cursor`, the real total, and where the next page starts. */
export async function fetchAdminContentPage(type: AdminContentType, cursor: AdminContentCursor | null = null, limit = 60): Promise<AdminContentPage> {
  try {
    const res = await rpc<any>('admin_content_page', { p_type: type, p_limit: limit, p_before_at: cursor?.at ?? null, p_before_id: cursor?.id ?? null });
    const map = type === 'videos' ? mapLongVideo
      : type === 'instants' ? (i: any) => ({ ...i, userAvatar: resolveMedia(i.userAvatar), mediaUrl: resolveMedia(i.mediaUrl) })
      : type === 'reels' ? mapReel : type === 'stories' ? mapStory : mapPost;
    return {
      success: true,
      items: (res.items || []).map(map),
      total: typeof res.total === 'number' ? res.total : Number(res.total ?? 0),
      hasMore: !!res.hasMore,
      next: res.hasMore && res.nextAt && res.nextId ? { at: String(res.nextAt), id: String(res.nextId) } : null,
    };
  } catch (err) {
    const missing = /could not find the function|schema cache/i.test(String((err as any)?.message || ''));
    if (missing && !cursor) {
      // the paging update is not installed yet: show what the old functions give (at most 200) and say so, instead of nothing
      const old = await fetchAdminContentFeed(type, 200);
      return { success: old.success, items: old.items, total: null, hasMore: false, next: null, error: old.success ? undefined : old.error };
    }
    return { success: false, items: [], total: null, hasMore: false, next: null, error: errorText(err, 'Could not load content.') };
  }
}

// Admin removal of any chat message (a person deleting their own uses deleteMessage).
export async function deleteChatMessage(
  _chatId: string,
  messageId: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  try { return await rpc('admin_delete_message', { p_message: messageId }); } catch (err) { return failWith(err, 'Could not delete the message.'); }
}

// ---- push notifications (delivery happens in an Edge Function; this only registers the device/browser)

export async function registerPushToken(token: string): Promise<{ success: boolean }> {
  try { return await rpc('register_push_token', { p_token: token }); } catch { return { success: false }; }
}

export async function fetchVapidPublicKey(): Promise<string | null> {
  try { return (await rpc<string | null>('get_vapid_public_key')) || null; } catch { return null; }
}

// Like fetchVapidPublicKey, but says WHY there is no key: `failed` = the question did not get through (no connection - worth asking again later),
// not failed and no key = the server has no notification key yet.
export async function fetchVapidKeyResult(): Promise<{ key: string | null; failed: boolean }> {
  try { return { key: (await rpc<string | null>('get_vapid_public_key')) || null, failed: false }; } catch { return { key: null, failed: true }; }
}

export async function subscribeToPush(subscription: PushSubscription): Promise<boolean> {
  try {
    const res = await rpc<{ success: boolean }>('save_push_subscription', { p_subscription: JSON.parse(JSON.stringify(subscription)) });
    return !!res?.success;
  } catch {
    return false;
  }
}

// Notifications go to ONE device per account. This is the address of the saved subscription (null = none), so a screen can tell
// whether THIS device is the one that gets them. (Read straight from the person's own row; nobody else's is visible.)
export async function fetchMyPushEndpoint(): Promise<string | null> {
  try {
    if (!(await currentSession())) return null;
    const { data, error } = await supabase.from('push_subscriptions').select('subscription').maybeSingle();
    if (error) return null;
    const endpoint = (data as any)?.subscription?.endpoint;
    return typeof endpoint === 'string' ? endpoint : null;
  } catch {
    return null;
  }
}

export async function unsubscribeFromPush(): Promise<boolean> {
  try { return !!(await rpc<{ success: boolean }>('remove_push_subscription'))?.success; } catch { return false; }
}

// ---- Instants: camera-only photos shared from the Chat page with Friends (people you follow who follow you
// back) or Close Friends. Each friend can open one once; unopened ones expire after 24h. ----

export interface CloseFriend {
  id: string;
  username: string;
  displayName?: string;
  avatar?: string;
  isVerified?: boolean;
  isCloseFriend: boolean;
}

export async function fetchCloseFriends(): Promise<{ success: boolean; friends: CloseFriend[]; error?: string }> {
  try {
    const list = (await rpc<any[]>('my_close_friends')) || [];
    return { success: true, friends: list.map((f) => ({ ...f, avatar: resolveMedia(f.avatar) })) };
  } catch (err) {
    return { success: false, friends: [], error: errorText(err, 'Could not load your friends.') };
  }
}

export async function setCloseFriend(userId: string, on: boolean): Promise<{ success: boolean; count?: number; error?: string }> {
  try { return await rpc('set_close_friend', { p_user: userId, p_on: on }); } catch (err) { return failWith(err, 'Could not update your Close Friends.'); }
}

export interface InstantSender {
  userId: string;
  username: string;
  displayName?: string;
  avatar?: string;
  isVerified?: boolean;
}

export interface InstantInboxItem {
  id: string;
  caption: string;
  createdAt: string;
  sender: InstantSender;
}

export interface OpenedInstant {
  id: string;
  mediaUrl: string;
  caption: string;
  createdAt: string;
  sender: InstantSender;
}

export interface InstantArchiveItem {
  id: string;
  mediaUrl: string;
  caption: string;
  audience: 'friends' | 'close_friends';
  createdAt: string;
  expiresAt: string;
  sentTo: number;
  reactions: { username: string; emoji: string }[];
}

const mapInstantSender = (s: any): InstantSender => ({ ...s, avatar: resolveMedia(s?.avatar) });

// Takes a photo just captured with the camera (never the gallery) and shares it with Friends or Close Friends.
export async function sendInstant(file: File, caption: string, audience: 'friends' | 'close_friends'): Promise<{
  success: boolean; id?: string; recipients?: number; createdAt?: string; error?: string;
}> {
  try {
    const uploaded = await uploadMediaFile(file, 'instants');
    return await rpc('send_instant', { p_media_url: uploaded.objectKey, p_caption: caption, p_audience: audience });
  } catch (err) {
    return failWith(err, 'Could not send your instant.');
  }
}

// The "undo" — deletes it from your own archive and takes it back from anyone who has not opened it yet.
export async function deleteInstant(id: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('delete_instant', { p_id: id }); } catch (err) { return failWith(err, 'Could not remove this instant.'); }
}

// Instants waiting for me — no photo yet, that only comes from openInstant() (each can be opened once).
export async function fetchInstantInbox(): Promise<{ success: boolean; instants: InstantInboxItem[]; error?: string }> {
  try {
    const list = (await rpc<any[]>('my_instant_inbox')) || [];
    return { success: true, instants: list.map((i) => ({ ...i, sender: mapInstantSender(i.sender) })) };
  } catch (err) {
    return { success: false, instants: [], error: errorText(err, 'Could not load your instants.') };
  }
}

export async function openInstant(id: string): Promise<{ success: boolean; instant?: OpenedInstant; error?: string }> {
  try {
    const res = await rpc<{ success: boolean; instant: any }>('open_instant', { p_id: id });
    const instant = res.instant;
    return { success: true, instant: { ...instant, mediaUrl: resolveMedia(instant.mediaUrl), sender: mapInstantSender(instant.sender) } };
  } catch (err) {
    return failWith(err, 'This instant is no longer available.');
  }
}

export async function reactToInstant(id: string, emoji: string): Promise<{ success: boolean; reaction?: string; error?: string }> {
  try { return await rpc('react_instant', { p_id: id, p_emoji: emoji }); } catch (err) { return failWith(err, 'Could not send your reaction.'); }
}

// Your own private archive ("Your Instants") — nobody else can see this.
export async function fetchInstantsArchive(): Promise<{ success: boolean; instants: InstantArchiveItem[]; error?: string }> {
  try {
    const list = (await rpc<any[]>('my_instants_archive')) || [];
    return { success: true, instants: list.map((i) => ({ ...i, mediaUrl: resolveMedia(i.mediaUrl) })) };
  } catch (err) {
    return { success: false, instants: [], error: errorText(err, 'Could not load your instants.') };
  }
}

// ----------------------------------------------------------------------------- live streaming

export interface LiveStreamSummary {
  id: string;
  title: string;
  viewerCount: number;
  /** hearts sent so far (the "Live now" boxes on Home show them) */
  totalLikes?: number;
  startedAt: string;
  host: { id: string; username: string; displayName?: string; avatar?: string };
}

export interface LiveStreamComment {
  id: string;
  streamId: string;
  text: string;
  giftAmount?: number | null;
  createdAt: string;
  sender: { id: string; username: string; displayName?: string; avatar?: string };
}

function mapLiveStream(s: any): LiveStreamSummary {
  return { ...s, host: { ...s.host, avatar: resolveMedia(s.host?.avatar) } };
}

function mapLiveStreamComment(c: any): LiveStreamComment {
  return { ...c, sender: { ...c.sender, avatar: resolveMedia(c.sender?.avatar) } };
}

export async function fetchLiveStreams(): Promise<{ success: boolean; streams: LiveStreamSummary[]; error?: string }> {
  try {
    const list = (await rpc<any[]>('list_live_streams')) || [];
    return { success: true, streams: list.map(mapLiveStream) };
  } catch (err) {
    return { success: false, streams: [], error: errorText(err, 'Could not load live streams.') };
  }
}

export async function startLiveStream(title?: string): Promise<{ success: boolean; id?: string; channelName?: string; title?: string; startedAt?: string; error?: string }> {
  try {
    const res = await rpc<any>('start_live_stream', { p_title: title || '' });
    return { success: true, ...res };
  } catch (err) {
    return failWith(err, 'Could not go live.');
  }
}

export async function endLiveStream(streamId: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('end_live_stream', { p_stream_id: streamId }); } catch (err) { return failWith(err, 'Could not end the stream.'); }
}

export async function leaveLiveStream(streamId: string): Promise<void> {
  try { await rpc('live_stream_leave', { p_id: streamId }); } catch { /* best-effort — the viewer is leaving anyway */ }
}

// Mints an Agora RTC token via the "agora-token" Edge Function, which itself calls live_stream_join()
// so privacy and viewer-counting happen in exactly one place (the database), never duplicated here.
export async function joinLiveStream(streamId: string): Promise<{ success: boolean; token?: string; channelName?: string; appId?: string; isHost?: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('agora-token', { body: { streamId } });
    if (error) return { success: false, error: await functionError(error, 'Could not join this stream.') };
    if (!data?.token) return { success: false, error: data?.error || 'Could not join this stream.' };
    return { success: true, ...data };
  } catch (err) {
    return failWith(err, 'Could not join this stream.');
  }
}

export async function sendLiveStreamComment(streamId: string, text: string): Promise<{ success: boolean; comment?: LiveStreamComment; error?: string }> {
  try {
    const res = await rpc<any>('live_stream_comment', { p_stream_id: streamId, p_text: text });
    return { success: true, comment: mapLiveStreamComment(res) };
  } catch (err) {
    return failWith(err, 'Could not send that message.');
  }
}

export async function fetchLiveStreamComments(streamId: string, limit = 50): Promise<{ success: boolean; comments: LiveStreamComment[]; error?: string }> {
  try {
    const list = (await rpc<any[]>('live_stream_comments_recent', { p_stream_id: streamId, p_limit: limit })) || [];
    return { success: true, comments: list.map(mapLiveStreamComment) };
  } catch (err) {
    return { success: false, comments: [], error: errorText(err, 'Could not load chat.') };
  }
}

export async function likeLiveStream(streamId: string): Promise<{ success: boolean; totalLikes?: number; error?: string }> {
  try { return await rpc('live_stream_like', { p_stream_id: streamId }); } catch (err) { return failWith(err, 'Could not like this stream.'); }
}

export async function giftLiveStream(streamId: string, amount: number): Promise<{ success: boolean; transferId?: string; error?: string }> {
  try { return await rpc('live_stream_gift', { p_stream_id: streamId, p_amount: amount }); } catch (err) { return failWith(err, 'Could not send that gift.'); }
}

// New chat messages as they arrive — appended directly (each row is add-only, so there's nothing to
// merge or dedupe against, unlike notifications where a debounce-then-refetch is safer).
export function subscribeToLiveStreamComments(streamId: string, onInsert: (comment: LiveStreamComment) => void): () => void {
  const channel = supabase
    .channel(`live-comments-${streamId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_stream_comments', filter: `stream_id=eq.${streamId}` },
      async (payload) => {
        const row = payload.new as any;
        onInsert(mapLiveStreamComment({
          id: row.id, streamId: row.stream_id, text: row.text, giftAmount: row.gift_amount, createdAt: row.created_at,
          sender: await fetchLiveStreamCommentSender(row.sender_id)
        }));
      })
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

// Realtime only hands back the raw row (no join), so the sender's display name/avatar is looked up once per
// message here — cached briefly since the same person tends to send several messages in a row.
const liveSenderCache = new Map<string, { id: string; username: string; displayName?: string; avatar?: string }>();
async function fetchLiveStreamCommentSender(userId: string) {
  const hit = liveSenderCache.get(userId);
  if (hit) return hit;
  try {
    const u = await fetchUserById(userId);
    const sender = { id: userId, username: u?.username || '', displayName: u?.displayName, avatar: u?.avatar };
    liveSenderCache.set(userId, sender);
    return sender;
  } catch {
    return { id: userId, username: '' };
  }
}

// Purely ephemeral — every viewer's heart-tap animation, decoupled from the durable total_likes counter
// (likeLiveStream() above already persists the count; this is only "make the heart fly for everyone now").
// Fires when this stream's own row flips to 'ended' without the host doing it themselves — the
// signal a host's own view listens for to learn an admin force-ended their broadcast, since
// end_live_stream only updates the database and has no way to reach into the host's Agora session.
export function subscribeToLiveStreamEnded(streamId: string, onEnded: () => void): () => void {
  const channel = supabase
    .channel(`live-ended-${streamId}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'live_streams', filter: `id=eq.${streamId}` },
      (payload) => {
        if ((payload.new as any)?.status === 'ended') onEnded();
      })
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

export function subscribeToLiveStreamHearts(streamId: string, onHeart: () => void): () => void {
  const channel = supabase
    .channel(`live-hearts-${streamId}`, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'heart' }, onHeart)
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

export function broadcastLiveStreamHeart(streamId: string): void {
  supabase.channel(`live-hearts-${streamId}`, { config: { broadcast: { self: false } } }).send({ type: 'broadcast', event: 'heart', payload: {} });
}

// ----------------------------------------------------------------------------- NOOB Live Lounge

export const LIVE_LOUNGE_PRICE = 20_000;

export async function purchaseLiveLounge(password: string): Promise<{ success: boolean; user?: User; error?: string }> {
  try {
    const res = await rpc<any>('purchase_live_lounge', { p_password: password });
    return { ...res, user: mapUser(res.user) };
  } catch (err) {
    return failWith(err, 'Could not complete the purchase.');
  }
}

export async function redeemLiveLoungeCoupon(code: string, password: string): Promise<{ success: boolean; user?: User; error?: string }> {
  try {
    const res = await rpc<any>('redeem_live_lounge_coupon', { p_code: code, p_password: password });
    return { ...res, user: mapUser(res.user) };
  } catch (err) {
    return failWith(err, 'Could not redeem that coupon.');
  }
}

export interface LiveLoungeCoupon {
  code: string;
  createdAt: string;
  redeemedAt?: string | null;
  redeemedBy?: string | null;
}

export async function adminGenerateLiveLoungeCoupons(count: number): Promise<{ success: boolean; codes: string[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_generate_live_lounge_coupons', { p_count: count });
    return { success: true, codes: res.codes || [] };
  } catch (err) {
    return { success: false, codes: [], error: errorText(err, 'Could not generate coupons.') };
  }
}

export async function adminFetchLiveLoungeCoupons(): Promise<{ success: boolean; coupons: LiveLoungeCoupon[]; error?: string }> {
  try {
    const coupons = (await rpc<any[]>('admin_live_lounge_coupons_list')) || [];
    return { success: true, coupons };
  } catch (err) {
    return { success: false, coupons: [], error: errorText(err, 'Could not load coupons.') };
  }
}

// "Ask a friend to pay" — purchaseType currently only supports 'live_lounge'; more will be added here
// as they're wired up server-side.
export async function requestFriendPayment(payerId: string, purchaseType: 'live_lounge'): Promise<{ success: boolean; requestId?: string; error?: string }> {
  try { return await rpc('request_friend_payment', { p_payer: payerId, p_purchase_type: purchaseType }); } catch (err) { return failWith(err, 'Could not send that request.'); }
}

export interface PaymentRequestSummary {
  id: string;
  purchaseType: 'live_lounge' | 'pro' | 'pro_topup';
  amount: number;
  createdAt: string;
  expiresAt: string;
  // NOOB Pro requests: which plan, its price, and the part the person adds from their own wallet (friend pays only the rest)
  planTier?: string | null;
  planBilling?: 'monthly' | 'yearly' | null;
  planName?: string | null;
  planPrice?: number | null;
  requesterPays?: number;
  requester: { id: string; username: string; displayName?: string; avatar?: string };
}

export interface SentPaymentRequest extends Omit<PaymentRequestSummary, 'requester'> {
  payer: { id: string; username: string; displayName?: string; avatar?: string };
}

// Requests I sent and that are still waiting for an answer (migration 20261011000003).
export async function fetchMySentPaymentRequests(): Promise<SentPaymentRequest[]> {
  try {
    const list = (await rpc<any[]>('my_sent_payment_requests')) || [];
    return list.map((r) => ({ ...r, payer: { ...r.payer, avatar: resolveMedia(r.payer?.avatar) } }));
  } catch {
    return [];
  }
}

// Ask a friend to pay for a NOOB Pro plan: 'full' = the whole price, 'topup' = only the points I am missing (my own are taken too).
export async function requestProPayment(payerId: string, tier: string, billing: 'monthly' | 'yearly', mode: 'full' | 'topup', autoRenew = true): Promise<{ success: boolean; requestId?: string; amount?: number; ownPart?: number; error?: string }> {
  try {
    const res = await rpc<any>('request_pro_payment', { p_payer: payerId, p_tier: tier, p_billing: billing, p_mode: mode, p_auto_renew: autoRenew });
    return { success: !!res?.success, requestId: res?.requestId, amount: Number(res?.amount), ownPart: Number(res?.ownPart) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not send that request.') };
  }
}

export async function cancelPaymentRequest(requestId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await rpc<any>('cancel_payment_request', { p_request_id: requestId });
    return { success: !!res?.success };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not cancel that request.') };
  }
}

export async function fetchMyPaymentRequests(): Promise<{ success: boolean; requests: PaymentRequestSummary[]; error?: string }> {
  try {
    const list = (await rpc<any[]>('my_payment_requests')) || [];
    return { success: true, requests: list.map((r) => ({ ...r, requester: { ...r.requester, avatar: resolveMedia(r.requester?.avatar) } })) };
  } catch (err) {
    return { success: false, requests: [], error: errorText(err, 'Could not load payment requests.') };
  }
}

export async function respondPaymentRequest(requestId: string, approve: boolean, password?: string): Promise<{ success: boolean; approved?: boolean; error?: string }> {
  try { return await rpc('respond_payment_request', { p_request_id: requestId, p_approve: approve, p_password: password || null }); } catch (err) { return failWith(err, 'Could not respond to that request.'); }
}

// ----------------------------------------------------------------------------- NOOB Live Lounge room (Zoom-style)

export interface LiveLoungeParticipant {
  userId: string;
  username: string;
  displayName?: string;
  avatar?: string;
  role?: 'host' | 'participant';
}

export interface LiveLoungeRoomChatMessage {
  id: string;
  roomId: string;
  text: string;
  createdAt: string;
  sender: { id: string; username: string; displayName?: string; avatar?: string };
}

export async function startLiveLoungeRoom(title?: string): Promise<{ success: boolean; roomId?: string; roomCode?: string; channelName?: string; title?: string; error?: string }> {
  try {
    const res = await rpc<any>('start_live_lounge_room', { p_title: title || '' });
    return { success: true, ...res };
  } catch (err) {
    return failWith(err, 'Could not start the room.');
  }
}

export async function inviteToLiveLoungeRoom(roomId: string, targetUserId: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('invite_to_live_lounge_room', { p_room_id: roomId, p_target_user_id: targetUserId }); } catch (err) { return failWith(err, 'Could not send that invite.'); }
}

export interface LiveLoungePendingInvite {
  roomId: string;
  title: string;
  roomCode: string;
  hostUsername: string;
  hostAvatar?: string;
  joinedAt: string;
}

export async function fetchPendingLiveLoungeInvites(): Promise<LiveLoungePendingInvite[]> {
  try {
    const list = (await rpc<any[]>('my_pending_live_lounge_invites')) || [];
    return list.map((i) => ({ ...i, hostAvatar: resolveMedia(i.hostAvatar) }));
  } catch {
    return [];
  }
}

export interface LiveLoungeHistoryEntry {
  roomId: string;
  title: string;
  roomCode: string;
  role: 'host' | 'participant';
  roomStatus: 'active' | 'ended';
  joinedAt: string;
  endedAt?: string;
}

export async function fetchLiveLoungeHistory(limit = 30): Promise<LiveLoungeHistoryEntry[]> {
  try {
    return (await rpc<LiveLoungeHistoryEntry[]>('my_live_lounge_history', { p_limit: limit })) || [];
  } catch {
    return [];
  }
}

export async function joinLiveLoungeRoomByCode(code: string, passcode?: string): Promise<{ success: boolean; roomId?: string; title?: string; status?: 'waiting' | 'admitted'; meetingId?: string; error?: string }> {
  try {
    // The passcode is only sent when there is one, so an ordinary room code keeps working even before the meetings update is installed.
    const pass = passcode?.trim();
    const res = await rpc<any>('join_live_lounge_room_by_code', pass ? { p_code: code, p_passcode: pass } : { p_code: code });
    return { success: true, ...res };
  } catch (err) {
    return failWith(err, 'Could not join that room.');
  }
}

// The rules of the meeting a room was made from (null for an ordinary room), as far as this person may know them.
export interface LiveLoungeRoomSettings {
  chatEnabled: boolean;
  hostOnlyScreenShare: boolean;
  waitingRoomTitle: string;
  waitingRoomMessage: string;
  hasPasscode: boolean;
  passcode?: string | null;
  meetingCode: string;
  description: string;
  breakoutEnabled: boolean;
  myBreakoutRoom?: string | null;
}

export async function fetchLiveLoungeRoomMyStatus(roomId: string): Promise<{ status?: string; role?: string; roomStatus?: string; endedReason?: string; title?: string; roomCode?: string; locked?: boolean; meetingId?: string; settings?: LiveLoungeRoomSettings } | null> {
  try { return await rpc('live_lounge_room_my_status', { p_room_id: roomId }); } catch { return null; }
}

// ----------------------------------------------------------------------------- planned meetings (migration 20261011000004)

export type MeetingKind = 'meeting' | 'class' | 'webinar' | 'interview' | 'hangout';
export type MeetingRepeat = 'none' | 'daily' | 'weekly' | 'monthly';

export interface LiveLoungeMeeting {
  id: string;
  hostId: string;
  createdBy: string;
  hostUsername: string;
  hostDisplayName?: string;
  hostAvatar?: string;
  title: string;
  description: string;
  meetingType: MeetingKind;
  instant: boolean;
  scheduledFor: string;
  durationMinutes: number;
  timezone: string;
  recurrence: MeetingRepeat;
  recurrenceInterval: number;
  recurrenceEndDate?: string | null;
  recurrenceCount?: number | null;
  meetingCode: string;
  usesPersonalId: boolean;
  hasPasscode: boolean;
  passcode?: string | null;
  waitingRoom: boolean;
  waitingRoomTitle: string;
  waitingRoomMessage: string;
  joinBeforeHost: boolean;
  chatEnabled: boolean;
  hostOnlyScreenShare: boolean;
  registrationRequired: boolean;
  registrationApproval: 'auto' | 'manual';
  breakoutEnabled: boolean;
  breakoutRooms: { name: string; members: string[] }[];
  interpretation: { language: string; interpreterId?: string }[];
  restrictUsers?: boolean | null;
  restrictDomains?: boolean | null;
  allowedDomains?: string[] | null;
  autoLock?: boolean | null;
  reminderMinutes: number;
  includePasscodeInInvite: boolean;
  status: 'scheduled' | 'cancelled';
  createdAt: string;
  // only in lists and details
  occurrenceStart?: string;
  isHost?: boolean;
  canManage?: boolean;
  liveRoomId?: string | null;
  invitedCount?: number;
  nextOccurrence?: string | null;
  myRegistration?: { status: 'pending' | 'approved' | 'declined'; note: string } | null;
  invitees?: { userId: string; username: string; displayName?: string; avatar?: string; registration?: string | null; joined: boolean }[] | null;
  registrations?: { userId: string; username: string; displayName?: string; avatar?: string; note: string; status: 'pending' | 'approved' | 'declined'; createdAt: string }[] | null;
}

// What the planning form sends.
export interface LiveLoungeMeetingForm {
  hostId?: string;
  title: string;
  description?: string;
  meetingType?: MeetingKind;
  instant?: boolean;
  scheduledFor?: string;
  durationMinutes?: number;
  timezone?: string;
  recurrence?: MeetingRepeat;
  recurrenceInterval?: number;
  recurrenceEndDate?: string | null;
  recurrenceCount?: number | null;
  usesPersonalId?: boolean;
  passcode?: string;
  waitingRoom?: boolean;
  waitingRoomTitle?: string;
  waitingRoomMessage?: string;
  joinBeforeHost?: boolean;
  restrictUsers?: boolean;
  restrictDomains?: boolean;
  allowedDomains?: string[];
  autoLock?: boolean;
  chatEnabled?: boolean;
  hostOnlyScreenShare?: boolean;
  registrationRequired?: boolean;
  registrationApproval?: 'auto' | 'manual';
  breakoutEnabled?: boolean;
  breakoutRooms?: { name: string; members: string[] }[];
  interpretation?: { language: string; interpreterId?: string }[];
  reminderMinutes?: number;
  includePasscodeInInvite?: boolean;
  inviteeIds?: string[];
}

const mapMeeting = (m: any): LiveLoungeMeeting => ({
  ...m,
  hostAvatar: resolveMedia(m.hostAvatar),
  invitees: Array.isArray(m.invitees) ? m.invitees.map((i: any) => ({ ...i, avatar: resolveMedia(i.avatar) })) : m.invitees,
  registrations: Array.isArray(m.registrations) ? m.registrations.map((i: any) => ({ ...i, avatar: resolveMedia(i.avatar) })) : m.registrations
});

export async function saveLiveLoungeMeeting(form: LiveLoungeMeetingForm, meetingId?: string): Promise<{ success: boolean; meeting?: LiveLoungeMeeting; error?: string }> {
  try {
    const res = await rpc<any>('save_live_lounge_meeting', { p: form, p_id: meetingId || null });
    return { success: true, meeting: mapMeeting(res) };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not save the meeting.') };
  }
}

export async function fetchMyLiveLoungeMeetings(days = 60): Promise<LiveLoungeMeeting[] | null> {
  try {
    return ((await rpc<any[]>('my_live_lounge_meetings', { p_days: days })) || []).map(mapMeeting);
  } catch {
    return null;   // not installed yet, or no connection
  }
}

export async function fetchLiveLoungeMeetingDetails(id: string): Promise<{ success: boolean; meeting?: LiveLoungeMeeting; error?: string }> {
  try { return { success: true, meeting: mapMeeting(await rpc<any>('live_lounge_meeting_details', { p_id: id })) }; } catch (err) { return { success: false, error: errorText(err, 'Could not open that meeting.') }; }
}

export async function cancelLiveLoungeMeeting(id: string, occurrence?: string): Promise<{ success: boolean; error?: string }> {
  try { await rpc('cancel_live_lounge_meeting', { p_id: id, p_occurrence: occurrence || null }); return { success: true }; } catch (err) { return { success: false, error: errorText(err, 'Could not cancel the meeting.') }; }
}

export async function startLiveLoungeMeeting(id: string, occurrence?: string): Promise<{ success: boolean; roomId?: string; roomCode?: string; channelName?: string; title?: string; error?: string }> {
  try {
    const res = await rpc<any>('start_live_lounge_meeting', { p_id: id, p_occurrence: occurrence || null });
    return { success: true, ...res };
  } catch (err) {
    return failWith(err, 'Could not start the meeting.');
  }
}

export async function inviteToLiveLoungeMeeting(id: string, userIds: string[], resend = false): Promise<{ success: boolean; sent?: number; error?: string }> {
  try { const res = await rpc<any>('invite_to_live_lounge_meeting', { p_id: id, p_user_ids: userIds, p_resend: resend }); return { success: true, sent: res?.sent }; } catch (err) { return { success: false, error: errorText(err, 'Could not send the invitations.') }; }
}

export async function registerForLiveLoungeMeeting(code: string, note = ''): Promise<{ success: boolean; status?: 'pending' | 'approved' | 'declined'; error?: string }> {
  try { const res = await rpc<any>('register_for_live_lounge_meeting', { p_code: code, p_note: note }); return { success: true, status: res?.status }; } catch (err) { return { success: false, error: errorText(err, 'Could not register.') }; }
}

export async function reviewLiveLoungeRegistration(meetingId: string, userId: string, approve: boolean): Promise<{ success: boolean; error?: string }> {
  try { await rpc('review_live_lounge_registration', { p_meeting: meetingId, p_user: userId, p_approve: approve }); return { success: true }; } catch (err) { return { success: false, error: errorText(err, 'Could not save that decision.') }; }
}

export async function fetchMyLiveLoungePersonalId(): Promise<string | null> {
  try { return (await rpc<string>('live_lounge_my_personal_id')) || null; } catch { return null; }
}

export async function setLiveLoungeRoomLocked(roomId: string, locked: boolean): Promise<{ success: boolean; locked?: boolean; error?: string }> {
  try { const res = await rpc<any>('set_live_lounge_room_locked', { p_room_id: roomId, p_locked: locked }); return { success: true, locked: !!res?.locked }; } catch (err) { return { success: false, error: errorText(err, 'Could not change the lock.') }; }
}

export async function fetchMyLiveLoungeAssistants(): Promise<{ allowed: { userId: string; username: string; avatar?: string }[]; hostsForMe: { userId: string; username: string; avatar?: string }[] }> {
  try {
    const res = await rpc<any>('my_live_lounge_assistants');
    const fix = (l: any[]) => (l || []).map((x) => ({ ...x, avatar: resolveMedia(x.avatar) }));
    return { allowed: fix(res?.allowed), hostsForMe: fix(res?.hostsForMe) };
  } catch {
    return { allowed: [], hostsForMe: [] };
  }
}

export async function setLiveLoungeAssistant(userId: string, allowed: boolean): Promise<{ success: boolean; error?: string }> {
  try { await rpc('set_live_lounge_assistant', { p_user: userId, p_allowed: allowed }); return { success: true }; } catch (err) { return { success: false, error: errorText(err, 'Could not save that.') }; }
}

export async function fetchLiveLoungeRoomParticipants(roomId: string): Promise<{ admitted: LiveLoungeParticipant[]; waiting: LiveLoungeParticipant[] }> {
  try {
    const res = await rpc<any>('live_lounge_room_participants_list', { p_room_id: roomId });
    const map = (u: any): LiveLoungeParticipant => ({ ...u, avatar: resolveMedia(u.avatar) });
    return { admitted: (res.admitted || []).map(map), waiting: (res.waiting || []).map(map) };
  } catch (err) {
    // Never surfaced to the host as an error (the panel just shows nobody waiting instead), which
    // previously made a real failure here indistinguishable from "no one has joined yet" — at least
    // log it so a silent break like that shows up in the console instead of looking like normal quiet.
    console.error('fetchLiveLoungeRoomParticipants failed:', err);
    return { admitted: [], waiting: [] };
  }
}

export async function admitLiveLoungeParticipant(roomId: string, userId: string, admit: boolean): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('live_lounge_room_admit', { p_room_id: roomId, p_user_id: userId, p_admit: admit }); } catch (err) { return failWith(err, 'Could not update that person.'); }
}

// Mints an Agora RTC token via the same "agora-token" Edge Function as Live Streaming, passing roomId
// instead of streamId — live_lounge_room_join() is the one place that checks admission.
export async function joinLiveLoungeRoom(roomId: string): Promise<{ success: boolean; token?: string; channelName?: string; appId?: string; isHost?: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('agora-token', { body: { roomId } });
    if (error) return { success: false, error: await functionError(error, 'Could not join this room.') };
    if (!data?.token) return { success: false, error: data?.error || 'Could not join this room.' };
    return { success: true, ...data };
  } catch (err) {
    return failWith(err, 'Could not join this room.');
  }
}

export async function endLiveLoungeRoom(roomId: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('end_live_lounge_room', { p_room_id: roomId }); } catch (err) { return failWith(err, 'Could not end the room.'); }
}

export async function leaveLiveLoungeRoom(roomId: string): Promise<void> {
  try { await rpc('leave_live_lounge_room', { p_room_id: roomId }); } catch { /* best-effort — leaving anyway */ }
}

export async function sendLiveLoungeRoomChat(roomId: string, text: string): Promise<{ success: boolean; message?: LiveLoungeRoomChatMessage; error?: string }> {
  try {
    const res = await rpc<any>('live_lounge_room_chat_send', { p_room_id: roomId, p_text: text });
    return { success: true, message: { ...res, sender: { ...res.sender, avatar: resolveMedia(res.sender?.avatar) } } };
  } catch (err) {
    return failWith(err, 'Could not send that message.');
  }
}

export async function fetchLiveLoungeRoomChat(roomId: string, limit = 50): Promise<{ success: boolean; messages: LiveLoungeRoomChatMessage[]; error?: string }> {
  try {
    const list = (await rpc<any[]>('live_lounge_room_chat_recent', { p_room_id: roomId, p_limit: limit })) || [];
    return { success: true, messages: list.map((m) => ({ ...m, sender: { ...m.sender, avatar: resolveMedia(m.sender?.avatar) } })) };
  } catch (err) {
    return { success: false, messages: [], error: errorText(err, 'Could not load chat.') };
  }
}

export function subscribeToLiveLoungeRoomChat(roomId: string, onInsert: (message: LiveLoungeRoomChatMessage) => void): () => void {
  const channel = supabase
    .channel(`lounge-chat-${roomId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_lounge_room_chat', filter: `room_id=eq.${roomId}` },
      async (payload) => {
        const row = payload.new as any;
        const sender = await fetchLiveStreamCommentSender(row.sender_id);
        onInsert({ id: row.id, roomId: row.room_id, text: row.text, createdAt: row.created_at, sender });
      })
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

// Participant/waiting-room changes (someone joins the waiting room, gets admitted, or leaves) — the
// caller re-fetches the participants list on every change rather than trying to patch it in place.
export function subscribeToLiveLoungeRoomParticipants(roomId: string, onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fire = () => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; onChange(); }, 300);
  };
  const channel = supabase
    .channel(`lounge-participants-${roomId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'live_lounge_room_participants', filter: `room_id=eq.${roomId}` }, fire)
    .subscribe((status) => { if (status === 'SUBSCRIBED') fire(); });
  return () => {
    if (timer) clearTimeout(timer);
    supabase.removeChannel(channel);
  };
}

// ----------------------------------------------------------------------------- NOOB Rooms (public voice rooms)

function mapNoobRoom(r: any): NoobRoom {
  return { ...r, host: r.host ? { ...r.host, avatar: resolveMedia(r.host.avatar) } : null };
}

export async function listNoobRooms(): Promise<NoobRoom[]> {
  try {
    if (!(await currentSession())) return [];
    return ((await rpc<any[]>('list_noob_rooms')) || []).map(mapNoobRoom);
  } catch {
    return [];
  }
}

export async function startNoobRoom(name: string, category: string, description: string): Promise<{ success: boolean; roomId?: string; error?: string }> {
  try {
    return await rpc('start_noob_room', { p_name: name, p_category: category, p_description: description });
  } catch (err) {
    return failWith(err, 'Could not start the room.');
  }
}

// Mints an Agora RTC token via the same "agora-token" Edge Function as Live Streaming/Live Lounge,
// passing noobRoomId — noob_room_join() is the one place that authorizes and records the join.
export async function joinNoobRoom(roomId: string): Promise<{ success: boolean; token?: string; channelName?: string; appId?: string; isHost?: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('agora-token', { body: { noobRoomId: roomId } });
    if (error) return { success: false, error: await functionError(error, 'Could not join this room.') };
    if (!data?.token) return { success: false, error: data?.error || 'Could not join this room.' };
    return { success: true, ...data };
  } catch (err) {
    return failWith(err, 'Could not join this room.');
  }
}

// explicit = the person tapped Leave (a room they created then ends at once if they were the last one in it); anything else (the screen
// closing by itself) leaves the room open for 90 seconds in case they are just back from a refresh.
export async function leaveNoobRoom(roomId: string, explicit = false): Promise<void> {
  try { await rpc('leave_noob_room', explicit ? { p_room_id: roomId, p_explicit: true } : { p_room_id: roomId }); } catch { /* best-effort — leaving anyway */ }
}

// Leaving when the app/tab is closed. Nothing can be awaited while a page is closing, and an ordinary request is cancelled with the
// page — so this keeps the person's access token in memory ahead of time and sends the leave with `keepalive`, which the browser
// finishes on its own. Whatever this misses (a killed app, a dead phone) the database cleans up when the person stops sending the
// "still here" signal (see 20261010000006_live_rooms_auto_leave.sql).
let exitToken: string | null = null;
async function rememberExitToken(): Promise<void> {
  try { exitToken = (await supabase.auth.getSession()).data.session?.access_token ?? null; } catch { /* keep the last one */ }
}
// Call while a room is open; returns the stop function.
export function keepExitTokenFresh(): () => void {
  void rememberExitToken();
  const timer = setInterval(() => { void rememberExitToken(); }, 5 * 60 * 1000);
  return () => clearInterval(timer);
}
function leaveOnPageExit(fn: string, args: Record<string, unknown>): void {
  if (!exitToken) return;
  try {
    const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || '';
    void fetch(`${(import.meta.env.VITE_SUPABASE_URL as string) || ''}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      keepalive: true,
      headers: { apikey: key, Authorization: `Bearer ${exitToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args)
    }).catch(() => {});
  } catch { /* best-effort */ }
}
export function leaveNoobRoomOnPageExit(roomId: string): void { leaveOnPageExit('leave_noob_room', { p_room_id: roomId }); }

// The "I am still here" signal. 'gone' = the database no longer lists this person (they went quiet for a while), 'unknown' = the
// call itself failed (offline, or the database update has not been applied) — never treated as "gone".
export async function noobRoomHeartbeat(roomId: string): Promise<'here' | 'gone' | 'unknown'> {
  try { return (await rpc<boolean>('noob_room_heartbeat', { p_room_id: roomId })) ? 'here' : 'gone'; } catch { return 'unknown'; }
}

// Puts someone back on the list after a 'gone' (the voice connection itself was never dropped).
export async function rejoinNoobRoom(roomId: string): Promise<{ success: boolean; error?: string }> {
  try { await rpc('noob_room_join', { p_room_id: roomId }); return { success: true }; } catch (err) { return failWith(err, 'Could not get back into this room.'); }
}

export async function endNoobRoom(roomId: string): Promise<{ success: boolean; error?: string }> {
  try { return await rpc('end_noob_room', { p_room_id: roomId }); } catch (err) { return failWith(err, 'Could not end the room.'); }
}

export async function fetchNoobRoomParticipants(roomId: string): Promise<NoobRoomParticipant[]> {
  try {
    const list = (await rpc<any[]>('noob_room_participants_list', { p_room_id: roomId })) || [];
    return list.map((p) => ({ ...p, avatar: resolveMedia(p.avatar) }));
  } catch {
    return [];
  }
}

export function subscribeToNoobRoomParticipants(roomId: string, onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fire = () => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; onChange(); }, 300);
  };
  const channel = supabase
    .channel(`noobroom-participants-${roomId}`)
    // Only people arriving and leaving matter here — the "still here" signal updates a row every few seconds and must not
    // make every phone in the room reload the list each time.
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'noob_room_participants', filter: `room_id=eq.${roomId}` }, fire)
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'noob_room_participants', filter: `room_id=eq.${roomId}` }, fire)
    .subscribe((status) => { if (status === 'SUBSCRIBED') fire(); });
  return () => {
    if (timer) clearTimeout(timer);
    supabase.removeChannel(channel);
  };
}

function mapNoobRoomChatMessage(m: any): NoobRoomChatMessage {
  return { ...m, sender: { ...m.sender, avatar: resolveMedia(m.sender?.avatar) }, mediaUrl: m.mediaUrl ? resolveMedia(m.mediaUrl) : m.mediaUrl };
}

export async function sendNoobRoomChat(roomId: string, text: string, mediaUrl?: string, mediaType?: string): Promise<{ success: boolean; message?: NoobRoomChatMessage; error?: string }> {
  try {
    const res = await rpc<any>('noob_room_chat_send', { p_room_id: roomId, p_text: text, p_media_url: mediaUrl || null, p_media_type: mediaType || null });
    return { success: true, message: mapNoobRoomChatMessage(res) };
  } catch (err) {
    return failWith(err, 'Could not send that message.');
  }
}

export async function fetchNoobRoomChat(roomId: string, limit = 50): Promise<{ success: boolean; messages: NoobRoomChatMessage[]; error?: string }> {
  try {
    const list = (await rpc<any[]>('noob_room_chat_recent', { p_room_id: roomId, p_limit: limit })) || [];
    return { success: true, messages: list.map(mapNoobRoomChatMessage) };
  } catch (err) {
    return { success: false, messages: [], error: errorText(err, 'Could not load chat.') };
  }
}

export function subscribeToNoobRoomChat(roomId: string, onInsert: (message: NoobRoomChatMessage) => void): () => void {
  const channel = supabase
    .channel(`noobroom-chat-${roomId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'noob_room_chat', filter: `room_id=eq.${roomId}` },
      async (payload) => {
        const row = payload.new as any;
        const sender = await fetchLiveStreamCommentSender(row.sender_id);
        onInsert(mapNoobRoomChatMessage({ id: row.id, roomId: row.room_id, text: row.text, mediaUrl: row.media_url, mediaType: row.media_type, createdAt: row.created_at, sender }));
      })
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

// ----------------------------------------------------------------------------- Guess the Song

function mapSongGuessRound(r: any): SongGuessRound {
  return { ...r, clipUrl: r.clipUrl ? resolveMedia(r.clipUrl) : r.clipUrl };
}

export async function fetchSongGuessRound(): Promise<SongGuessRound | null> {
  try {
    if (!(await currentSession())) return null;
    return mapSongGuessRound(await rpc<any>('get_song_guess_round'));
  } catch {
    return null;
  }
}

export async function submitSongGuess(roundNumber: number, chosenIndex: number): Promise<{ success: boolean; isCorrect?: boolean; error?: string }> {
  try {
    return await rpc('submit_song_guess', { p_round_number: roundNumber, p_chosen_index: chosenIndex });
  } catch (err) {
    return failWith(err, 'Could not submit your guess.');
  }
}

export async function fetchSongGuessLeaderboard(limit = 3): Promise<SongGuessLeaderboardEntry[]> {
  try {
    const list = (await rpc<any[]>('fetch_song_guess_leaderboard', { p_limit: limit })) || [];
    return list.map((e) => ({ ...e, avatar: resolveMedia(e.avatar) }));
  } catch {
    return [];
  }
}

export function subscribeToSongGuessRound(onChange: () => void): () => void {
  const channel = supabase
    .channel('song-guess-round')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'song_guess_round', filter: 'id=eq.1' }, onChange)
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

export interface SongGuessPresenceEntry { userId: string; username: string; avatar: string; isVerified?: boolean }

// "Who else is playing right now" — a plain Supabase Presence channel, same ephemeral/nothing-ever-
// written-to-a-table idea as the voice-call and NOOB Rooms presence: tracked only while this screen
// is open, gone the instant it closes.
export function joinSongGuessPresence(
  me: { id: string; username: string; avatar: string; isVerified?: boolean },
  onChange: (state: Record<string, SongGuessPresenceEntry>) => void
): () => void {
  const channel = supabase.channel('song-guess-presence', { config: { presence: { key: me.id } } });
  channel.on('presence', { event: 'sync' }, () => {
    const raw = channel.presenceState<SongGuessPresenceEntry>();
    const out: Record<string, SongGuessPresenceEntry> = {};
    for (const key of Object.keys(raw)) {
      const entry = raw[key]?.[0] as unknown as SongGuessPresenceEntry | undefined;
      if (entry) out[key] = entry;
    }
    onChange(out);
  });
  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      void channel.track({ userId: me.id, username: me.username, avatar: me.avatar, isVerified: me.isVerified }).catch(() => {});
    }
  });
  return () => {
    void channel.untrack().catch(() => {});
    void supabase.removeChannel(channel);
  };
}

export async function adminAddSongGuessTrack(title: string, artist: string, youtubeVideoId: string, clipStartSeconds = 0, clipLengthSeconds = 5): Promise<{ success: boolean; error?: string }> {
  try {
    return await rpc('admin_add_song_guess_track', {
      p_title: title, p_artist: artist, p_audio_url: '', p_clip_start_seconds: clipStartSeconds, p_clip_length_seconds: clipLengthSeconds, p_youtube_video_id: youtubeVideoId
    });
  } catch (err) {
    return failWith(err, 'Could not add that song.');
  }
}

export interface AdminSongGuessTrack {
  id: string;
  title: string;
  artist: string;
  youtubeVideoId: string | null;
  clipStartSeconds: number;
  clipLengthSeconds: number;
  createdAt: string;
}

export async function adminListSongGuessTracks(): Promise<AdminSongGuessTrack[]> {
  try {
    return (await rpc<any[]>('admin_list_song_guess_tracks')) || [];
  } catch {
    return [];
  }
}

export async function adminDeleteSongGuessTrack(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    return await rpc('admin_delete_song_guess_track', { p_id: id });
  } catch (err) {
    return failWith(err, 'Could not delete that song.');
  }
}

// The DIY whiteboard is purely ephemeral (broadcast, never stored) — a fresh join just sees a blank
// board, same as walking up to a real whiteboard mid-meeting.
// One channel instance handles both directions: a broadcast message sent on a channel that was never
// itself subscribed/joined can be silently dropped by Realtime, which is exactly what made strokes
// visible to the person drawing (drawn locally, synchronously) but invisible to everyone else.
// Opening the whiteboard broadcasts to everyone in the room so it appears full-screen for all of
// them, not just the person who clicked it — mirrors the screen-share full-screen/query pattern
// below. A fresh joiner sends 'query' once on connecting; whoever already has it open answers with
// their own 'toggle' broadcast so late joiners see it without polling.
export function connectLiveLoungeWhiteboard(
  roomId: string,
  onDraw: (payload: any) => void,
  onToggle: (open: boolean) => void,
  onQuery: () => void
): { send: (payload: any) => void; toggle: (open: boolean) => void; query: () => void; disconnect: () => void } {
  const channel = supabase
    .channel(`lounge-whiteboard-${roomId}`, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'draw' }, ({ payload }) => onDraw(payload))
    .on('broadcast', { event: 'toggle' }, ({ payload }) => onToggle(!!payload?.open))
    .on('broadcast', { event: 'query' }, () => onQuery())
    .subscribe();
  return {
    send: (payload: any) => { void channel.send({ type: 'broadcast', event: 'draw', payload }); },
    toggle: (open: boolean) => { void channel.send({ type: 'broadcast', event: 'toggle', payload: { open } }); },
    query: () => { void channel.send({ type: 'broadcast', event: 'query', payload: {} }); },
    disconnect: () => { supabase.removeChannel(channel); }
  };
}

// Lets everyone's screen auto-switch to full-screen the moment anyone starts sharing theirs — Agora
// itself has no "this track is a screen share" flag a remote viewer can read, so this is announced
// explicitly. A fresh joiner sends 'query' once on connecting and the current sharer (if any) answers
// with their own 'share' broadcast, so late joiners still see it full-screen without polling.
// Two lightweight, ephemeral host/participant signals sharing one channel: the host muting someone
// (or everyone) and a participant raising their hand. Neither is persisted — same trust model as the
// whiteboard/screen-share broadcasts above (no server-side enforcement; the mute button is only
// exposed to the host in the UI, not blocked at the channel level).
export function connectLiveLoungeControls(
  roomId: string,
  onMute: (payload: { targetUid: number | 'all' }) => void,
  onHand: (payload: { uid: number; raised: boolean }) => void
): { mute: (targetUid: number | 'all') => void; hand: (uid: number, raised: boolean) => void; disconnect: () => void } {
  const channel = supabase
    .channel(`lounge-controls-${roomId}`, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'mute' }, ({ payload }) => onMute(payload))
    .on('broadcast', { event: 'hand' }, ({ payload }) => onHand(payload))
    .subscribe();
  return {
    mute: (targetUid) => { void channel.send({ type: 'broadcast', event: 'mute', payload: { targetUid } }); },
    hand: (uid, raised) => { void channel.send({ type: 'broadcast', event: 'hand', payload: { uid, raised } }); },
    disconnect: () => { supabase.removeChannel(channel); }
  };
}

export function connectLiveLoungeScreenShare(
  roomId: string,
  onShare: (payload: { uid: number; sharing: boolean }) => void,
  onQuery: () => void
): { send: (payload: { uid: number; sharing: boolean }) => void; query: () => void; disconnect: () => void } {
  const channel = supabase
    .channel(`lounge-screenshare-${roomId}`, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'share' }, ({ payload }) => onShare(payload))
    .on('broadcast', { event: 'query' }, () => onQuery())
    .subscribe();
  return {
    send: (payload) => { void channel.send({ type: 'broadcast', event: 'share', payload }); },
    query: () => { void channel.send({ type: 'broadcast', event: 'query', payload: {} }); },
    disconnect: () => { supabase.removeChannel(channel); }
  };
}

// ---- Anonymous Messages (migration 20261015000002) ----
// Everything goes through functions in the database; the tables themselves can not be read from the app. The public feed answer holds {id, body, createdAt} and nothing
// else: no author, no username, no picture, no e-mail - the database never sends them, so there is nothing for the page, its state or its network traffic to leak.
export interface AnonMessage { id: string; body: string; createdAt: string; /** the file key of its picture ("posts/<name>"), when it has one */ mediaKey?: string | null; /** all of its pictures, in order (a post with several) */ mediaKeys?: string[] | null }
export interface AnonAdminMessage extends AnonMessage { hidden: boolean; reportCount: number; reasons: string[] }
export interface AnonPage<T> { messages: T[]; hasMore: boolean }
export const ANON_MAX_LENGTH = 1000;

export async function fetchAnonMessages(opts: { limit?: number; before?: { createdAt: string; id: string } } = {}): Promise<AnonPage<AnonMessage>> {
  const res = await rpc<AnonPage<AnonMessage>>('anon_messages_feed', {
    p_limit: opts.limit ?? 20,
    p_before: opts.before?.createdAt ?? null,
    p_before_id: opts.before?.id ?? null
  });
  return { messages: Array.isArray(res?.messages) ? res.messages : [], hasMore: !!res?.hasMore };
}

/** One thought by its id (its own page); null when it is gone or hidden. */
export async function fetchAnonMessage(id: string): Promise<AnonMessage | null> {
  const m = await rpc<AnonMessage | null>('anon_message_get', { p_id: id });
  return m && typeof m === 'object' ? m : null;
}

/** Publishes a message. `clientKey` makes a double tap or a retry of the SAME composer post only once. Throws the server's own sentence (limits, blocked, ...). */
export async function postAnonMessage(body: string, clientKey: string): Promise<AnonMessage> {
  const res = await rpc<AnonMessage & { duplicate?: boolean }>('anon_message_post', { p_body: body, p_client_key: clientKey });
  return { id: res.id, body: res.body, createdAt: res.createdAt };
}

/** Publishes an anonymous post: one picture (already uploaded, its file key) with optional words. Needs migration 20261116000002. */
export async function postAnonPost(body: string, mediaKeys: string[], clientKey: string): Promise<AnonMessage> {
  // one picture: the first function (migration 20261116000002); several: the one that takes a list (migration 20261116000003)
  const res = mediaKeys.length === 1
    ? await rpc<AnonMessage & { duplicate?: boolean }>('anon_post_create', { p_body: body, p_media_key: mediaKeys[0], p_client_key: clientKey })
    : await rpc<AnonMessage & { duplicate?: boolean }>('anon_post_create_many', { p_body: body, p_media_keys: mediaKeys, p_client_key: clientKey });
  return { id: res.id, body: res.body, createdAt: res.createdAt, mediaKey: res.mediaKey ?? mediaKeys[0], mediaKeys: Array.isArray(res.mediaKeys) && res.mediaKeys.length ? res.mediaKeys : mediaKeys };
}

export async function reportAnonMessage(messageId: string, reason: string): Promise<{ hidden: boolean }> {
  const res = await rpc<{ ok: boolean; hidden: boolean }>('anon_message_report', { p_message: messageId, p_reason: reason });
  return { hidden: !!res?.hidden };
}

// The main administrator only (the database refuses everyone else): the list with report counts, removing (optionally blocking the author without learning who it is), clearing reports.
export async function fetchAnonMessagesAdmin(opts: { limit?: number; onlyReported?: boolean; before?: { createdAt: string; id: string } } = {}): Promise<AnonPage<AnonAdminMessage>> {
  const res = await rpc<AnonPage<AnonAdminMessage>>('anon_messages_admin_feed', {
    p_limit: opts.limit ?? 30,
    p_before: opts.before?.createdAt ?? null,
    p_before_id: opts.before?.id ?? null,
    p_only_reported: !!opts.onlyReported
  });
  return { messages: Array.isArray(res?.messages) ? res.messages : [], hasMore: !!res?.hasMore };
}
export async function adminRemoveAnonMessage(messageId: string, blockAuthor: boolean): Promise<void> {
  await rpc('admin_anon_message_remove', { p_message: messageId, p_block_author: blockAuthor });
}
export async function adminDismissAnonMessageReports(messageId: string): Promise<void> {
  await rpc('admin_anon_message_dismiss', { p_message: messageId });
}

// ---- Fun: whether this person may add and remove questions / polls (the main admin, or a helper with "moderate content") ----
export async function fetchFunCanManage(): Promise<boolean> {
  try { return (await rpc<boolean>('fun_can_manage')) === true; } catch { return false; }
}

// ---- This or That (migration 20261016000001) ----
// Everything goes through functions in the database. The numbers (`results`) come only to someone who has voted on that question (or to a manager);
// before that `results` is null, and a second vote is refused by the database, whatever this page does.
export interface TotResults { a: number; b: number; total: number }
export interface TotQuestion {
  id: string;
  seq: number;
  optionA: string;
  optionB: string;
  emojiA: string;
  emojiB: string;
  /** the day it belongs to (YYYY-MM-DD, India) */
  day: string;
  isToday: boolean;
  myVote: 'a' | 'b' | null;
  results: TotResults | null;
}
export interface TotPage { questions: TotQuestion[]; hasMore: boolean }

export async function fetchTotToday(): Promise<TotQuestion | null> {
  return (await rpc<TotQuestion | null>('tot_today')) ?? null;
}

export async function fetchTotPrevious(opts: { limit?: number; before?: { day: string; seq: number } } = {}): Promise<TotPage> {
  const res = await rpc<TotPage>('tot_previous', { p_limit: opts.limit ?? 10, p_before_day: opts.before?.day ?? null, p_before_seq: opts.before?.seq ?? null });
  return { questions: Array.isArray(res?.questions) ? res.questions : [], hasMore: !!res?.hasMore };
}

/** One vote per person per question - a second one is refused by the database ("You have already voted on this question."). Returns the question with the numbers. */
export async function voteTotQuestion(questionId: string, choice: 'a' | 'b'): Promise<TotQuestion> {
  return rpc<TotQuestion>('tot_vote', { p_question: questionId, p_choice: choice });
}

// Managers only (the database refuses everyone else): every question including the ones for later days, adding, removing.
export async function fetchTotAdmin(opts: { limit?: number; before?: { day: string; seq: number } } = {}): Promise<TotPage> {
  const res = await rpc<TotPage>('tot_admin_list', { p_limit: opts.limit ?? 20, p_before_day: opts.before?.day ?? null, p_before_seq: opts.before?.seq ?? null });
  return { questions: Array.isArray(res?.questions) ? res.questions : [], hasMore: !!res?.hasMore };
}
export async function createTotQuestion(input: { optionA: string; optionB: string; emojiA?: string; emojiB?: string; publishOn?: string }): Promise<TotQuestion> {
  return rpc<TotQuestion>('tot_admin_create', { p_a: input.optionA, p_b: input.optionB, p_emoji_a: input.emojiA ?? '', p_emoji_b: input.emojiB ?? '', p_publish_on: input.publishOn || null });
}
export async function removeTotQuestion(questionId: string): Promise<void> {
  await rpc('tot_admin_remove', { p_question: questionId });
}

// ---- Ask Me Anything (migration 20261016000002) ----
// Everything goes through functions in the database. Nothing that comes back ever holds who asked: not for the owner, not in a published answer, not for an administrator.
export interface AskProfile { userId: string; username: string; displayName: string; avatar: string; isVerified: boolean; enabled: boolean }
export interface AskQuestion { id: string; body: string; createdAt: string; answer: string | null; answeredAt: string | null; answerPublic: boolean; reported: boolean }
export interface AskInboxPage { questions: AskQuestion[]; hasMore: boolean; counts: { new: number; answered: number } }
export interface AskPublicAnswer { id: string; question: string; answer: string; answeredAt: string }
export interface AskReport { id: string; body: string; createdAt: string; reportedAt: string; reason: string | null; toUsername: string }
export const ASK_MAX_LENGTH = 500;
export const ASK_ANSWER_MAX_LENGTH = 1000;

export async function fetchAskProfile(username: string): Promise<AskProfile | null> {
  const p = await rpc<AskProfile | null>('ask_profile_public', { p_username: username });
  return p ? { ...p, avatar: resolveMedia(p.avatar) } : null;
}

/** Sends a question. `clientKey` makes a double tap or a retry of the SAME question send once. Throws the database's own sentence (limits, blocked, switched off...). */
export async function sendAskQuestion(username: string, body: string, clientKey: string): Promise<void> {
  await rpc('ask_send', { p_username: username, p_body: body, p_client_key: clientKey });
}

/** A random id kept on this device, so one device can not flood a person with questions (and the person can block it without learning who it is). */
const guestDeviceId = (): string => {
  try {
    let id = localStorage.getItem('noob_guest_device') || '';
    if (id.length < 16) { id = (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `g${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`); localStorage.setItem('noob_guest_device', id); }
    return id;
  } catch { return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`; }
};
/** Sends a question WITHOUT an account (migration 20261125000001): for people who opened a shared link and are not on NOOB. */
export async function sendAskQuestionGuest(username: string, body: string, clientKey: string): Promise<void> {
  await rpc('ask_send_guest', { p_username: username, p_body: body, p_client_key: clientKey, p_device: guestDeviceId() });
}

export async function fetchAskInbox(opts: { filter?: 'new' | 'answered' | 'all'; limit?: number; before?: { createdAt: string; id: string } } = {}): Promise<AskInboxPage> {
  const res = await rpc<AskInboxPage>('ask_inbox', { p_filter: opts.filter ?? 'new', p_limit: opts.limit ?? 20, p_before: opts.before?.createdAt ?? null, p_before_id: opts.before?.id ?? null });
  return { questions: Array.isArray(res?.questions) ? res.questions : [], hasMore: !!res?.hasMore, counts: { new: res?.counts?.new ?? 0, answered: res?.counts?.answered ?? 0 } };
}
export async function answerAskQuestion(questionId: string, answer: string, isPublic: boolean): Promise<AskQuestion> {
  return rpc<AskQuestion>('ask_answer', { p_question: questionId, p_answer: answer, p_public: isPublic });
}
export async function setAskAnswerPublic(questionId: string, isPublic: boolean): Promise<AskQuestion> {
  return rpc<AskQuestion>('ask_set_public', { p_question: questionId, p_public: isPublic });
}
export async function deleteAskQuestion(questionId: string): Promise<void> { await rpc('ask_delete', { p_question: questionId }); }
export async function reportAskQuestion(questionId: string, reason: string): Promise<void> { await rpc('ask_report', { p_question: questionId, p_reason: reason }); }
/** Deletes the question and stops its sender from asking this person again. The sender is never named. */
export async function blockAskSender(questionId: string): Promise<void> { await rpc('ask_block_sender', { p_question: questionId }); }
export async function fetchAskSettings(): Promise<{ enabled: boolean; username: string }> { return rpc<{ enabled: boolean; username: string }>('ask_my_settings'); }
export async function setAskEnabled(enabled: boolean): Promise<boolean> { return (await rpc<{ enabled: boolean }>('ask_set_enabled', { p_enabled: enabled })).enabled; }

export async function fetchAskPublicAnswers(username: string, opts: { limit?: number; before?: { answeredAt: string; id: string } } = {}): Promise<{ answers: AskPublicAnswer[]; hasMore: boolean }> {
  const res = await rpc<{ answers: AskPublicAnswer[]; hasMore: boolean }>('ask_public_answers', { p_username: username, p_limit: opts.limit ?? 10, p_before: opts.before?.answeredAt ?? null, p_before_id: opts.before?.id ?? null });
  return { answers: Array.isArray(res?.answers) ? res.answers : [], hasMore: !!res?.hasMore };
}

// People who handle reports (the database refuses everyone else).
export async function fetchAskReports(): Promise<AskReport[]> {
  const res = await rpc<{ reports: AskReport[] }>('ask_admin_reports', { p_limit: 30 });
  return Array.isArray(res?.reports) ? res.reports : [];
}
export async function dismissAskReport(questionId: string): Promise<void> { await rpc('ask_admin_dismiss', { p_question: questionId }); }
export async function removeAskQuestionAdmin(questionId: string, banSender: boolean): Promise<void> { await rpc('ask_admin_remove', { p_question: questionId, p_ban_sender: banSender }); }

// ---- Mood Status (migration 20261016000003) ----
// Whether a mood is shown to someone is decided by the database (who may see it, whether it has expired); what comes back is only what that person may see.
export interface MoodStatus { mood: string; note: string; updatedAt: string; visibility?: 'everyone' | 'followers' | 'only_me'; expiresAt?: string | null }
export interface MoodPerson { userId: string; username: string; displayName: string; avatar: string; isVerified: boolean; mood: string; note: string; updatedAt: string }
export interface MoodPage { moods: MoodPerson[]; hasMore: boolean }

const mapMoodPage = (res: MoodPage | null): MoodPage => ({
  moods: Array.isArray(res?.moods) ? res!.moods.map((m) => ({ ...m, avatar: resolveMedia(m.avatar) })) : [],
  hasMore: !!res?.hasMore
});

/** Sets my mood. Nothing is shared with anyone until this is called. `expireHours` null keeps it until changed. */
export async function setMyMood(input: { mood: string; note: string; visibility: 'everyone' | 'followers' | 'only_me'; expireHours: number | null }): Promise<MoodStatus> {
  return rpc<MoodStatus>('mood_set', { p_mood: input.mood, p_note: input.note, p_visibility: input.visibility, p_expire_hours: input.expireHours });
}
/** Sets my mood so that it clears itself at an exact moment (the next 12 midnight of the person's own time zone). An older database that does not have mood_set_until yet
 *  (migration 20261106000001) is asked for the nearest whole number of hours instead, so saving keeps working in both cases. */
export async function setMyMoodUntil(input: { mood: string; note: string; visibility: 'everyone' | 'followers' | 'only_me'; expiresAt: Date }): Promise<MoodStatus> {
  try {
    return await rpc<MoodStatus>('mood_set_until', { p_mood: input.mood, p_note: input.note, p_visibility: input.visibility, p_expires_at: input.expiresAt.toISOString() });
  } catch (err) {
    const text = String((err as { message?: string } | null)?.message ?? err);
    if (!/mood_set_until|could not find|schema cache|PGRST202|not found/i.test(text)) throw err;
    const hours = Math.min(24, Math.max(1, Math.ceil((input.expiresAt.getTime() - Date.now()) / 3_600_000)));
    return setMyMood({ mood: input.mood, note: input.note, visibility: input.visibility, expireHours: hours });
  }
}
export async function clearMyMood(): Promise<void> { await rpc('mood_clear'); }

// ---- Choose avatar (migration 20261106000002): the character a person picked, kept apart from the profile picture ----
/** Saves the avatar I picked. The profile picture is not changed. */
export async function setMyAvatarChoice(avatarId: string): Promise<void> { await rpc('avatar_choice_set', { p_avatar: avatarId }); }
/** The avatar a person picked, if they picked one and I may see it (null otherwise, also when the database does not have the function yet). */
export async function fetchAvatarChoice(userId: string): Promise<string | null> {
  try { const v = await rpc<string | null>('avatar_choice_get', { p_user: userId }); return typeof v === 'string' && v ? v : null; } catch { return null; }
}
export async function fetchMyMood(): Promise<MoodStatus | null> { return (await rpc<MoodStatus | null>('mood_my')) ?? null; }
/** Someone's mood, if this person is allowed to see it (null otherwise - "no mood" and "not allowed" look the same). */
export async function fetchUserMood(userId: string): Promise<MoodStatus | null> {
  try { return (await rpc<MoodStatus | null>('mood_get', { p_user: userId })) ?? null; } catch { return null; }
}
export async function fetchFriendMoods(opts: { limit?: number; before?: { updatedAt: string; userId: string } } = {}): Promise<MoodPage> {
  return mapMoodPage(await rpc<MoodPage>('mood_friends', { p_limit: opts.limit ?? 20, p_before: opts.before?.updatedAt ?? null, p_before_user: opts.before?.userId ?? null }));
}
export async function fetchCommunityMoods(opts: { limit?: number; before?: { updatedAt: string; userId: string }; mood?: string } = {}): Promise<MoodPage> {
  return mapMoodPage(await rpc<MoodPage>('mood_community', { p_limit: opts.limit ?? 20, p_before: opts.before?.updatedAt ?? null, p_before_user: opts.before?.userId ?? null, p_mood: opts.mood ?? null }));
}

// ---- Public Polls (migration 20261016000004) ----
// Everything goes through functions in the database. The numbers (`votes`, `totalVotes`) come only when the poll's rule allows it (`resultsShown`); a second vote is refused by the
// database. Who voted for what is never in any answer - only the totals.
export interface PollOption { id: string; position: number; label: string; votes: number | null }
export interface PollCreator { userId: string; username: string; displayName: string; avatar: string; isVerified: boolean }
export type PollStatus = 'active' | 'completed' | 'expired' | 'hidden' | 'removed';
export type PollResultsRule = 'always' | 'after_vote' | 'after_end';
export interface Poll {
  id: string;
  seq: number;
  question: string;
  options: PollOption[];
  creator: PollCreator;
  createdAt: string;
  endsAt: string;
  ended: boolean;
  status: PollStatus;
  resultsVisibility: PollResultsRule;
  resultsShown: boolean;
  totalVotes: number | null;
  /** the id of the option I voted for */
  myVote: string | null;
  isMine: boolean;
}
export interface PollsPage { polls: Poll[]; hasMore: boolean }
export interface PollReport { poll: Poll; reportCount: number; reasons: string[] }
export const POLL_QUESTION_MAX = 200;
export const POLL_OPTION_MAX = 80;
export const POLL_MAX_OPTIONS = 8;

const mapPoll = (p: Poll): Poll => ({ ...p, creator: { ...p.creator, avatar: resolveMedia(p.creator.avatar) } });

export async function fetchPoll(pollId: string): Promise<Poll | null> {
  const p = await rpc<Poll | null>('poll_get', { p_poll: pollId });
  return p ? mapPoll(p) : null;
}

export async function fetchPolls(opts: { tab?: 'active' | 'ended' | 'mine'; limit?: number; before?: { time: string; seq: number } } = {}): Promise<PollsPage> {
  const res = await rpc<PollsPage>('poll_list', { p_tab: opts.tab ?? 'active', p_limit: opts.limit ?? 10, p_before_time: opts.before?.time ?? null, p_before_seq: opts.before?.seq ?? null });
  return { polls: Array.isArray(res?.polls) ? res.polls.map(mapPoll) : [], hasMore: !!res?.hasMore };
}

export async function createPoll(input: { question: string; options: string[]; durationMinutes: number; results: PollResultsRule }): Promise<Poll> {
  return mapPoll(await rpc<Poll>('poll_create', { p_question: input.question, p_options: input.options, p_duration_minutes: input.durationMinutes, p_results: input.results }));
}

/** One vote per person per poll - a second one is refused by the database ("You have already voted in this poll."). Returns the poll as it now stands for me. */
export async function votePoll(pollId: string, optionId: string): Promise<Poll> {
  return mapPoll(await rpc<Poll>('poll_vote', { p_poll: pollId, p_option: optionId }));
}
export interface PollResponses { total: number; options: Array<{ optionId: string; label: string; voters: Array<{ userId: string; username: string; displayName: string; avatar: string | null; votedAt: string }> }> }
/** who voted for what: only for the person who made the poll and the admin (the database refuses everybody else) */
export async function fetchPollResponses(pollId: string): Promise<PollResponses> {
  const r = await rpc<PollResponses>('poll_responses', { p_poll: pollId });
  return { total: r?.total ?? 0, options: (r?.options ?? []).map((o) => ({ ...o, voters: (o.voters ?? []).map((v) => ({ ...v, avatar: v.avatar ? resolveMedia(v.avatar) : null })) })) };
}
export async function fetchIsAdmin(): Promise<boolean> {
  try { return (await rpc<boolean>('is_admin')) === true; } catch { return false; }
}
export async function removePoll(pollId: string): Promise<void> { await rpc('poll_remove', { p_poll: pollId }); }
export async function reportPoll(pollId: string, reason: string): Promise<{ hidden: boolean }> {
  const res = await rpc<{ ok: boolean; hidden: boolean }>('poll_report', { p_poll: pollId, p_reason: reason });
  return { hidden: !!res?.hidden };
}
// People who handle reports (the database refuses everyone else).
export async function fetchPollReports(): Promise<PollReport[]> {
  const res = await rpc<{ reports: PollReport[] }>('poll_admin_reports', { p_limit: 30 });
  return Array.isArray(res?.reports) ? res.reports.map((r) => ({ ...r, poll: mapPoll(r.poll) })) : [];
}
export async function dismissPollReports(pollId: string): Promise<void> { await rpc('poll_admin_dismiss', { p_poll: pollId }); }

// ---- Likes and comments on the anonymous thoughts and polls of the Home page (migration 20261116000005) ----
export type MixKind = 'anon' | 'poll' | 'featured';
export interface MixStat { likes: number; comments: number; liked: boolean; /** featured items only (migration 20261128000001) */ reposts?: number; saved?: boolean; reposted?: boolean }
export interface MixComment { id: string; body: string; createdAt: string; mine: boolean; user: PollCreator }
export const MIX_COMMENT_MAX = 500;
const mapMixComment = (c: MixComment): MixComment => ({ ...c, user: { ...c.user, avatar: resolveMedia(c.user.avatar) } });
export async function fetchMixStats(kind: MixKind, ids: string[]): Promise<Record<string, MixStat>> {
  if (ids.length === 0) return {};
  const res = await rpc<Record<string, MixStat> | null>('mix_stats', { p_kind: kind, p_ids: ids.slice(0, 60) });
  return res && typeof res === 'object' ? res : {};
}
export async function setMixLike(kind: MixKind, id: string, on: boolean): Promise<{ liked: boolean; likes: number }> {
  const res = await rpc<{ liked: boolean; likes: number }>('mix_like', { p_kind: kind, p_id: id, p_on: on });
  return { liked: !!res?.liked, likes: Number(res?.likes) || 0 };
}
// Save / repost one of NOOB's featured Home items (migration 20261128000001): a private bookmark, and a counted repost.
export async function setMixSave(kind: MixKind, id: string, on: boolean): Promise<boolean> {
  const res = await rpc<{ on: boolean }>('mix_save', { p_kind: kind, p_id: id, p_on: on });
  return !!res?.on;
}
export async function setMixRepost(kind: MixKind, id: string, on: boolean): Promise<{ on: boolean; reposts: number }> {
  const res = await rpc<{ on: boolean; reposts: number }>('mix_repost', { p_kind: kind, p_id: id, p_on: on });
  return { on: !!res?.on, reposts: Number(res?.reposts) || 0 };
}
export async function fetchMixComments(kind: MixKind, id: string, after?: { at: string; id: string }): Promise<{ comments: MixComment[]; hasMore: boolean }> {
  const res = await rpc<{ comments: MixComment[]; hasMore: boolean }>('mix_comments_list', { p_kind: kind, p_id: id, p_limit: 30, p_after: after?.at ?? null, p_after_id: after?.id ?? null });
  return { comments: Array.isArray(res?.comments) ? res.comments.map(mapMixComment) : [], hasMore: !!res?.hasMore };
}
export async function addMixComment(kind: MixKind, id: string, body: string): Promise<MixComment> {
  return mapMixComment(await rpc<MixComment>('mix_comment_add', { p_kind: kind, p_id: id, p_body: body }));
}
export async function removeMixComment(commentId: string): Promise<void> { await rpc('mix_comment_remove', { p_comment: commentId }); }

// ----------------------------------------------------------------------------- NOOB Ads
// A business account sends a request (free): the picture or video is uploaded first, then the request itself. The NOOB admin approves it, chooses the pages and the ad is shown
// at the top of those pages. See supabase/migrations/20261022000006_ads.sql.
const mapAdMedia = <T extends { mediaUrl: string; mediaUrls?: string[] }>(a: T): T & { mediaUrls: string[] } => ({
  ...a,
  mediaUrl: resolveMedia(a.mediaUrl),
  mediaUrls: (a.mediaUrls && a.mediaUrls.length ? a.mediaUrls : [a.mediaUrl]).map((u) => resolveMedia(u))
});

// An ad is ONE video or 1 to 10 photos (the sender chooses which first). The files go up one after the other, then the request itself.
export async function submitAdApplication(input: { kind: AdMediaKind; files: File[]; where: AdWhere; durationDays: number; title: string; link: string; onProgress?: UploadOptions['onProgress'] }): Promise<{ success: boolean; error?: string }> {
  try {
    const { kind, files } = input;
    if (kind === 'video' && files.length !== 1) return { success: false, error: 'A video ad has one video.' };
    if (kind === 'image' && files.length < 1) return { success: false, error: 'Please add at least 1 photo.' };
    if (kind === 'image' && files.length > AD_MAX_PHOTOS) return { success: false, error: `You can add up to ${AD_MAX_PHOTOS} photos.` };
    if (files.some((f) => !(f.type || '').toLowerCase().startsWith(`${kind}/`))) return { success: false, error: kind === 'video' ? 'Please choose a video.' : 'Please choose photos only.' };
    const keys: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const up = await uploadMediaFile(files[i], 'ads', { onProgress: (p) => input.onProgress?.({ ...p, fraction: (i + (p.fraction || 0)) / files.length }) });
      keys.push(up.objectKey);
    }
    await rpc('submit_ad_application', { p: {
      mediaUrls: keys, mediaType: kind, durationDays: input.durationDays, pages: pagesOf(input.where),
      title: input.title.trim(), link: input.link.trim() || null
    } });
    return { success: true };
  } catch (err) {
    return failWith(err, 'Could not send your request. Please try again.');
  }
}

export async function fetchMyAdApplications(): Promise<AdApplication[]> {
  try { return ((await rpc<AdApplication[]>('my_ad_applications')) || []).map(mapAdMedia); } catch { return []; }
}

export type AdminAdFilter = 'pending' | 'live' | 'ended' | 'rejected' | 'all';
export async function adminFetchAdApplications(filter: AdminAdFilter = 'pending'): Promise<{ ok: true; pendingCount: number; rows: AdminAdRow[] } | { ok: false; error: string }> {
  try {
    const res = await rpc<{ pendingCount: number; rows: AdminAdRow[] }>('admin_ad_applications', { p_status: filter === 'all' ? null : filter });
    return { ok: true, pendingCount: Number(res?.pendingCount || 0), rows: (res?.rows || []).map((r) => ({ ...mapAdMedia(r), avatar: resolveMedia(r.avatar) })) };
  } catch (err) {
    return { ok: false, error: errorText(err, 'Could not load the ad requests.') };
  }
}

/** approve (with the pages and the days), reject (with a note), stop a running ad, or change the pages of a running ad */
export async function adminReviewAd(id: string, action: 'approve' | 'reject' | 'stop' | 'pages', opts: { pages?: AdPage[]; days?: number; note?: string } = {}): Promise<{ success: boolean; error?: string; ad?: AdminAdRow }> {
  try {
    const res = await rpc<{ success: boolean; ad: AdminAdRow }>('admin_review_ad', { p_id: id, p_action: action, p_pages: opts.pages ?? null, p_days: opts.days ?? null, p_note: opts.note ?? null });
    return { success: true, ad: res?.ad ? { ...mapAdMedia(res.ad), avatar: resolveMedia(res.ad.avatar) } : undefined };
  } catch (err) {
    return failWith(err, 'Could not save that.');
  }
}

// The ads running on a page. Asked once and kept for a few minutes, so opening Home, Feed or Reels again does not ask the server again.
const adCache = new Map<string, { at: number; ads: ActiveAd[] }>();
const AD_CACHE_MS = 5 * 60 * 1000;
export function resetAdCache(): void { adCache.clear(); }
export async function fetchActiveAds(page: AdPage): Promise<ActiveAd[]> {
  const hit = adCache.get(page);
  if (hit && Date.now() - hit.at < AD_CACHE_MS) return hit.ads;
  try {
    if (!(await currentSession())) return [];
    const ads = ((await rpc<ActiveAd[]>('active_ads', { p_page: page })) || []).map((a) => ({ ...mapAdMedia(a), advertiser: { ...a.advertiser, avatar: resolveMedia(a.advertiser?.avatar) } }));
    adCache.set(page, { at: Date.now(), ads });
    return ads;
  } catch {
    return hit?.ads || [];
  }
}

// ---------------------------------------------------------------------------------------------------------- AI moderator (NOOB Safety) - main administrator only
export type ModerationMode = 'off' | 'watch' | 'enforce';
export interface ModerationSettings { mode: ModerationMode; strictness: 'standard' | 'strict'; strikesToSuspend: number; strikeWindowDays: number; minConfidence: number }
export interface ModerationOverview {
  settings: ModerationSettings;
  counts: { removed24h: number; wordsRemoved24h: number; flagged: number; watched: number; suspended7d: number; waiting: number; failed: number; emailsFailed: number };
}
export interface ModerationLogRow {
  id: string; userId: string; username: string; isSuspended: boolean; kind: string; content: string; media: string[]; category: string; severity: 'mild' | 'severe' | 'critical';
  confidence: number; reason: string; words: string[]; action: 'deleted' | 'words_removed' | 'flagged'; applied: boolean; strikeNo: number; strikeLimit: number;
  suspended: boolean; forgiven: boolean; emailStatus: 'none' | 'pending' | 'sending' | 'sent' | 'failed' | 'skipped'; emailError: string | null; createdAt: string;
}
export interface ModerationVerdict { violation: boolean; severity: string; category: string; confidence: number; words: string[]; reason: string; mediaViolation: boolean }
export interface ModerationHealth { ok: boolean; keys: number; textModels: string[]; visionModels: string[]; email: boolean }

export async function adminModerationOverview(): Promise<{ success: boolean; overview?: ModerationOverview; error?: string }> {
  try {
    const res = await rpc<any>('admin_moderation_overview');
    return { success: true, overview: { settings: res.settings, counts: res.counts } };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not open the moderator.') };
  }
}

export async function adminModerationLog(filter: 'all' | 'removed' | 'flagged' | 'suspended' | 'watched' = 'all', limit = 60): Promise<{ success: boolean; rows: ModerationLogRow[]; error?: string }> {
  try {
    const res = await rpc<any>('admin_moderation_log', { p_filter: filter, p_limit: limit });
    return { success: true, rows: Array.isArray(res?.rows) ? res.rows : [] };
  } catch (err) {
    return { success: false, rows: [], error: errorText(err, 'Could not read the moderation log.') };
  }
}

export async function adminModerationSet(patch: { mode?: ModerationMode; strictness?: 'standard' | 'strict'; strikes?: number; windowDays?: number; minConfidence?: number }): Promise<{ success: boolean; overview?: ModerationOverview; error?: string }> {
  try {
    const res = await rpc<any>('admin_moderation_set', {
      p_mode: patch.mode ?? null, p_strictness: patch.strictness ?? null, p_strikes: patch.strikes ?? null, p_window: patch.windowDays ?? null, p_min_confidence: patch.minConfidence ?? null
    });
    return { success: true, overview: { settings: res.settings, counts: res.counts } };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not change the moderator.') };
  }
}

export async function adminModerationForgive(logId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await rpc<any>('admin_moderation_forgive', { p_log: logId });
    return res?.success ? { success: true } : { success: false, error: res?.error || 'Could not withdraw the warning.' };
  } catch (err) {
    return { success: false, error: errorText(err, 'Could not withdraw the warning.') };
  }
}

export async function adminModerationHealth(): Promise<{ success: boolean; health?: ModerationHealth; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('moderator', { body: { action: 'health' } });
    if (error || !data?.ok) return { success: false, error: 'The moderator function is not reachable. Deploy the "moderator" function first.' };
    return { success: true, health: data };
  } catch {
    return { success: false, error: 'The moderator function is not reachable. Deploy the "moderator" function first.' };
  }
}

// Asks the AI about a piece of text / a picture WITHOUT touching anything - to see how it judges before switching it on.
export async function adminModerationTest(text: string, opts?: { imageUrl?: string; kind?: string; strictness?: 'standard' | 'strict' }): Promise<{ success: boolean; verdict?: ModerationVerdict; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('moderator', { body: { action: 'test', text, imageUrl: opts?.imageUrl || '', kind: opts?.kind || 'comment', strictness: opts?.strictness || 'standard' } });
    if (error) return { success: false, error: 'The moderator function is not reachable. Deploy the "moderator" function first.' };
    if (!data?.ok) return { success: false, error: data?.error || 'The AI did not answer.' };
    return { success: true, verdict: data.verdict };
  } catch {
    return { success: false, error: 'The moderator function is not reachable. Deploy the "moderator" function first.' };
  }
}

// Instagram-style friend activity on a reel: up to 3 people you follow who liked or reposted it. Empty when the function is not installed yet.
export interface ReelFriend { id: string; username: string; avatar: string; kind: 'like' | 'repost' }
export async function fetchReelFriendActivity(id: string, kind: 'reel' | 'post' = 'reel'): Promise<ReelFriend[]> {
  try {
    const rows = (await rpc<any[]>(kind === 'post' ? 'post_friend_activity' : 'reel_friend_activity', kind === 'post' ? { p_post: id } : { p_reel: id })) || [];
    return rows.slice(0, 3).map((r) => ({ id: r.id, username: r.username, avatar: resolveMedia(r.avatar), kind: r.kind === 'repost' ? 'repost' : 'like' }));
  } catch { return []; }
}

// ---- Anonymous posts: the author deletes the whole post or one picture (the app never learns who anyone is; it only learns "this one is mine") ----
export async function fetchMyAnonPosts(ids: string[]): Promise<string[]> {
  try { const r = await rpc<string[]>('anon_my_posts', { p_ids: ids }); return Array.isArray(r) ? r : []; } catch { return []; }
}
export async function deleteMyAnonPost(id: string): Promise<void> {
  await rpc('anon_post_delete', { p_id: id });
}
export async function removeMyAnonPicture(id: string, key: string): Promise<{ deleted: boolean; mediaKeys: string[] }> {
  const r = await rpc<{ deleted?: boolean; mediaKeys?: string[] }>('anon_post_remove_media', { p_id: id, p_key: key });
  return { deleted: !!r?.deleted, mediaKeys: Array.isArray(r?.mediaKeys) ? r.mediaKeys : [] };
}
/** The anonymous posts the signed-in person wrote (only theirs), newest first. */
export async function fetchMyAnonFeed(opts: { limit?: number; before?: { createdAt: string; id: string } } = {}): Promise<AnonPage<AnonMessage>> {
  const res = await rpc<AnonPage<AnonMessage>>('anon_my_feed', { p_limit: opts.limit ?? 20, p_before: opts.before?.createdAt ?? null, p_before_id: opts.before?.id ?? null });
  return { messages: Array.isArray(res?.messages) ? res.messages : [], hasMore: !!res?.hasMore };
}
