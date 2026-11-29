export type SquareSentiment = 'BULLISH' | 'BEARISH' | 'NEUTRAL';
export type SquareFeedTab = 'for_you' | 'following' | 'analysis' | 'live';

export interface SquarePinnedSignal {
  pair: string;
  direction: 'LONG' | 'SHORT';
  entry: string;
  tp: string;
  sl: string;
  updatedAt: number;
}

export interface SquareComment {
  id: string;
  postId: string;
  authorId?: string;
  authorName: string;
  authorHandle: string;
  authorAvatar?: string;
  body: string;
  createdAt: number;
}

export interface SquarePost {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  authorVerified: boolean;
  authorBadge: string;
  sentiment: SquareSentiment;
  body: string;
  cashtags: string[];
  imageUrl: string | null;
  signal: SquarePinnedSignal | null;
  likesCount: number;
  repostsCount: number;
  commentsCount: number;
  likedByMe: boolean;
  repostedByMe: boolean;
  comments: SquareComment[];
  createdAt: number;
}

export interface SquareStream {
  id: string;
  hostId: string;
  hostName: string;
  hostHandle: string;
  hostAvatar: string;
  hostVerified: boolean;
  title: string;
  assetTag: string;
  roomName: string;
  isLive: boolean;
  viewerCount: number;
  mode: 'livekit' | 'webrtc-local';
  pinnedSignal: SquarePinnedSignal | null;
  startedAt: number;
  endedAt: number | null;
}

export interface SquareChatMessage {
  id: string;
  streamId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar?: string;
  authorRole: 'HOST' | 'VIP' | 'TRADER';
  body: string;
  createdAt: number;
}

export interface SquareCreator {
  name: string;
  handle: string;
  avatar: string;
  verified: boolean;
  badge: string;
  followersLabel: string;
  winBiasLabel: string;
  isFollowing: boolean;
}

const SQUARE_ACTOR_STORAGE_KEY = 'alliance_007_square_actor';

export function getSquareActorId(): string {
  try {
    const existing = localStorage.getItem(SQUARE_ACTOR_STORAGE_KEY);
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const generated = `sq_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    localStorage.setItem(SQUARE_ACTOR_STORAGE_KEY, generated);
    return generated;
  } catch {
    return 'sq_guest_session';
  }
}

export function buildSquareHeaders(token?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'x-square-actor': getSquareActorId(),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function formatRelativeTimeAr(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `منذ ${diffHr} س`;
  const diffDays = Math.floor(diffHr / 24);
  return `منذ ${diffDays} ي`;
}

export const formatRelativeTimeEn = formatRelativeTimeAr;
