import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  BarChart2,
  Eye,
  Flame,
  Radio,
  Search,
  Sparkles,
  TrendingUp,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Square007Logo } from './BrandIcons';
import { SlidingTabRail } from './SlidingTabRail';
import { useMarket } from '../context/MarketContext';
import { formatPrice } from '../services/quantEngine';
import { getAuthToken } from '../services/serverAuth';
import { copyTextWithFallback } from '../utils/safeUrl';
import { resolveSquareAssetUrl, SQUARE_TRENDING_PAIRS } from './square/squareAssets';
import { CreatePostComposer } from './square/CreatePostComposer';
import { ActiveBroadcastSession, GoLiveStudioModal } from './square/GoLiveStudioModal';
import { LiveStreamRoomModal } from './square/LiveStreamRoomModal';
import { SquarePostCard } from './square/SquarePostCard';
import {
  buildSquareHeaders,
  getSquareActorId,
  SquareChatMessage,
  SquareCreator,
  SquareFeedTab,
  SquarePinnedSignal,
  SquarePost,
  SquareSentiment,
  SquareStream,
} from './square/squareTypes';

interface Square007ViewProps {
  onNotify: (msg: string) => void;
  onOpenAuth: () => void;
  onOpenProfile?: () => void;
}

export const Square007View: React.FC<Square007ViewProps> = ({
  onNotify,
  onOpenAuth,
  onOpenProfile,
}) => {
  const { user } = useAuth();
  const { tickers } = useMarket();
  const token = useMemo(() => getAuthToken(), [user?.id, user?.role]);

  const [activeTab, setActiveTab] = useState<SquareFeedTab>('for_you');
  const [selectedAssetFilter, setSelectedAssetFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [posts, setPosts] = useState<SquarePost[]>([]);
  const [streams, setStreams] = useState<SquareStream[]>([]);
  const [creators, setCreators] = useState<SquareCreator[]>([]);
  const [followedHandles, setFollowedHandles] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);

  const [isGoLiveOpen, setIsGoLiveOpen] = useState(false);
  const [activeRoomStreamId, setActiveRoomStreamId] = useState<string | null>(null);
  const [broadcastSession, setBroadcastSession] = useState<ActiveBroadcastSession | null>(null);
  const [latestChatMsg, setLatestChatMsg] = useState<SquareChatMessage | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; alt: string } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const activeRoomIdRef = useRef<string | null>(null);
  const broadcastSessionRef = useRef<ActiveBroadcastSession | null>(null);
  const actorId = useMemo(() => getSquareActorId(), []);
  const displayName = user?.name || 'متداول مكتب 007';
  const myAvatarSrc = useMemo(() => resolveSquareAssetUrl(user?.avatarUrl), [user?.avatarUrl]);

  useEffect(() => {
    if (!user?.id) return;
    const idSet = new Set([user.id, `user:${user.id}`]);
    const nextAvatar = user.avatarUrl || '';
    setPosts((prev) =>
      prev.map((p) => {
        const postMatch = idSet.has(p.authorId);
        const commentMatch = p.comments.some((c) => c.authorId && idSet.has(c.authorId));
        if (!postMatch && !commentMatch) return p;
        return {
          ...p,
          ...(postMatch ? { authorName: user.name, authorAvatar: nextAvatar } : {}),
          comments: commentMatch
            ? p.comments.map((c) =>
                c.authorId && idSet.has(c.authorId)
                  ? { ...c, authorName: user.name, authorAvatar: nextAvatar }
                  : c
              )
            : p.comments,
        };
      })
    );
    setStreams((prev) =>
      prev.map((s) =>
        idSet.has(s.hostId) ? { ...s, hostName: user.name, hostAvatar: nextAvatar } : s
      )
    );
  }, [user?.id, user?.name, user?.avatarUrl]);

  useEffect(() => {
    broadcastSessionRef.current = broadcastSession;
  }, [broadcastSession]);

  useEffect(() => {
    activeRoomIdRef.current = activeRoomStreamId;
  }, [activeRoomStreamId]);

  const stopActiveBroadcastMedia = useCallback(async (session: ActiveBroadcastSession | null) => {
    if (!session) return;
    if (session.mediaStream) {
      session.mediaStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
    }
    if (session.livekitRoom) {
      try {
        await session.livekitRoom.disconnect();
      } catch {
        // ignore
      }
    }
  }, []);

  const fetchSquareFeed = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch('/api/square/feed', {
        headers: buildSquareHeaders(token),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setLoadError(data?.error || 'تعذّر تحميل تغذية 007 سكوير.');
        return;
      }
      setPosts(Array.isArray(data.posts) ? data.posts : []);
      setStreams(Array.isArray(data.streams) ? data.streams : []);
      setCreators(Array.isArray(data.creators) ? data.creators : []);
      setFollowedHandles(Array.isArray(data.followedHandles) ? data.followedHandles : []);
    } catch {
      setLoadError('خطأ في الشبكة أثناء الاتصال بخادم 007 سكوير.');
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchSquareFeed();
  }, [fetchSquareFeed]);

  // Real-time WebSocket Subscription (/ws/square) with Reconnect
  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/square`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (activeRoomIdRef.current) {
          ws.send(JSON.stringify({ type: 'join_stream', streamId: activeRoomIdRef.current }));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as { event?: string; payload?: unknown };
          if (msg.event === 'post:created' && msg.payload) {
            const incoming = msg.payload as SquarePost;
            setPosts((prev) => (prev.some((p) => p.id === incoming.id) ? prev : [incoming, ...prev]));
          } else if (msg.event === 'post:liked' && msg.payload) {
            const { postId, likesCount } = msg.payload as { postId: string; likesCount: number };
            setPosts((prev) =>
              prev.map((p) => (p.id === postId ? { ...p, likesCount } : p))
            );
          } else if (msg.event === 'post:reposted' && msg.payload) {
            const { postId, repostsCount } = msg.payload as { postId: string; repostsCount: number };
            setPosts((prev) =>
              prev.map((p) => (p.id === postId ? { ...p, repostsCount } : p))
            );
          } else if (msg.event === 'comment:created' && msg.payload) {
            const cmt = msg.payload as SquarePost['comments'][number];
            setPosts((prev) =>
              prev.map((p) => {
                if (p.id !== cmt.postId) return p;
                if (p.comments.some((existing) => existing.id === cmt.id)) return p;
                const nextComments = [...p.comments, cmt];
                return { ...p, comments: nextComments, commentsCount: nextComments.length };
              })
            );
          } else if (msg.event === 'stream:started' && msg.payload) {
            const incomingStream = msg.payload as SquareStream;
            setStreams((prev) =>
              prev.some((s) => s.id === incomingStream.id) ? prev : [incomingStream, ...prev]
            );
          } else if (msg.event === 'stream:ended' && msg.payload) {
            const { streamId, endedAt } = msg.payload as { streamId: string; endedAt: number };
            setStreams((prev) =>
              prev.map((s) => (s.id === streamId ? { ...s, isLive: false, endedAt } : s))
            );
          } else if (msg.event === 'stream:pinned_signal' && msg.payload) {
            const { streamId, pinnedSignal } = msg.payload as {
              streamId: string;
              pinnedSignal: SquarePinnedSignal | null;
            };
            setStreams((prev) =>
              prev.map((s) => (s.id === streamId ? { ...s, pinnedSignal } : s))
            );
          } else if (msg.event === 'chat:message' && msg.payload) {
            setLatestChatMsg(msg.payload as SquareChatMessage);
          } else if (msg.event === 'profile:updated' && msg.payload) {
            const { authorIds, name, avatarUrl } = msg.payload as {
              userId: string;
              authorIds: string[];
              name: string;
              avatarUrl: string;
            };
            const idSet = new Set(Array.isArray(authorIds) ? authorIds : []);
            if (idSet.size > 0) {
              setPosts((prev) =>
                prev.map((p) => {
                  const postMatch = idSet.has(p.authorId);
                  const commentMatch = p.comments.some((c) => c.authorId && idSet.has(c.authorId));
                  if (!postMatch && !commentMatch) return p;
                  return {
                    ...p,
                    ...(postMatch ? { authorName: name, authorAvatar: avatarUrl } : {}),
                    comments: commentMatch
                      ? p.comments.map((c) =>
                          c.authorId && idSet.has(c.authorId)
                            ? { ...c, authorName: name, authorAvatar: avatarUrl }
                            : c
                        )
                      : p.comments,
                  };
                })
              );
              setStreams((prev) =>
                prev.map((s) =>
                  idSet.has(s.hostId) ? { ...s, hostName: name, hostAvatar: avatarUrl } : s
                )
              );
            }
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = setTimeout(connect, 3500);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Lightbox Escape Key Listener
  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  useEffect(() => {
    return () => {
      if (broadcastSessionRef.current) {
        stopActiveBroadcastMedia(broadcastSessionRef.current);
      }
    };
  }, [stopActiveBroadcastMedia]);

  const wsSend = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const handlePublishPost = async (payload: {
    body: string;
    sentiment: SquareSentiment;
    imageUrl: string | null;
    signal: SquarePinnedSignal | null;
  }): Promise<boolean> => {
    setIsPublishing(true);
    try {
      const res = await fetch('/api/square/posts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildSquareHeaders(token),
        },
        body: JSON.stringify({
          ...payload,
          authorName: displayName,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.post) {
        onNotify(data?.error || 'تعذّر نشر التحليل.');
        return false;
      }
      setPosts((prev) =>
        prev.some((p) => p.id === data.post.id) ? prev : [data.post as SquarePost, ...prev]
      );
      onNotify('تم نشر التحليل في 007 سكوير.');
      return true;
    } catch {
      onNotify('حدث خطأ في الاتصال أثناء نشر المنشور.');
      return false;
    } finally {
      setIsPublishing(false);
    }
  };

  const handleToggleLike = async (postId: string) => {
    try {
      const res = await fetch(`/api/square/posts/${encodeURIComponent(postId)}/like`, {
        method: 'POST',
        headers: buildSquareHeaders(token),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? { ...p, likedByMe: Boolean(data.liked), likesCount: Number(data.likesCount) }
              : p
          )
        );
      }
    } catch {
      onNotify('تعذّر تحديث الإعجاب.');
    }
  };

  const handleToggleRepost = async (postId: string) => {
    try {
      const res = await fetch(`/api/square/posts/${encodeURIComponent(postId)}/repost`, {
        method: 'POST',
        headers: buildSquareHeaders(token),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? {
                  ...p,
                  repostedByMe: Boolean(data.reposted),
                  repostsCount: Number(data.repostsCount),
                }
              : p
          )
        );
      }
    } catch {
      onNotify('تعذّر تحديث إعادة النشر.');
    }
  };

  const handleSubmitComment = async (postId: string, commentBody: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/square/posts/${encodeURIComponent(postId)}/comments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildSquareHeaders(token),
        },
        body: JSON.stringify({ body: commentBody, authorName: displayName }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.comment) {
        onNotify(data?.error || 'تعذّر إرسال التعليق.');
        return false;
      }
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== postId) return p;
          if (p.comments.some((c) => c.id === data.comment.id)) return p;
          const nextComments = [...p.comments, data.comment];
          return { ...p, comments: nextComments, commentsCount: nextComments.length };
        })
      );
      return true;
    } catch {
      onNotify('تعذّر إرسال التعليق بسبب خطأ في الشبكة.');
      return false;
    }
  };

  const handleToggleFollow = async (handle: string) => {
    try {
      const res = await fetch('/api/square/follow', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildSquareHeaders(token),
        },
        body: JSON.stringify({ handle }),
      });
      const data = await res.json();
      if (res.ok && data?.success && Array.isArray(data.followedHandles)) {
        setFollowedHandles(data.followedHandles);
        setCreators((prev) =>
          prev.map((c) =>
            c.handle === handle ? { ...c, isFollowing: Boolean(data.following) } : c
          )
        );
        onNotify(data.following ? `تمت متابعة ${handle}` : `تم إلغاء متابعة ${handle}`);
      }
    } catch {
      onNotify('تعذّر تحديث حالة المتابعة.');
    }
  };

  const handleSharePost = async (post: SquarePost) => {
    const shareSummary = `${post.authorName} (${post.authorHandle}) على 007 سكوير [${post.sentiment}]: "${post.body.slice(0, 140)}"`;
    const copied = await copyTextWithFallback(shareSummary);
    onNotify(
      copied ? 'تم نسخ ملخص التحليل إلى الحافظة.' : 'تعذّر النسخ التلقائي — يرجى النسخ يدوياً.'
    );
  };

  const handleBroadcastStarted = (session: ActiveBroadcastSession) => {
    setIsGoLiveOpen(false);
    setBroadcastSession(session);
    setStreams((prev) =>
      prev.some((s) => s.id === session.stream.id) ? prev : [session.stream, ...prev]
    );
    setActiveRoomStreamId(session.stream.id);
    onNotify('غرفة البث المباشر أصبحت نشطة الآن على 007 سكوير.');
  };

  const handleEndStream = async (streamId: string) => {
    try {
      const res = await fetch(`/api/square/streams/${encodeURIComponent(streamId)}/end`, {
        method: 'POST',
        headers: buildSquareHeaders(token),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setStreams((prev) =>
          prev.map((s) => (s.id === streamId ? { ...s, isLive: false, endedAt: data.endedAt } : s))
        );
        if (broadcastSession?.stream.id === streamId) {
          await stopActiveBroadcastMedia(broadcastSession);
          setBroadcastSession(null);
        }
        setActiveRoomStreamId(null);
        onNotify('تم إنهاء البث المباشر.');
      } else {
        onNotify(data?.error || 'تعذّر إنهاء البث المباشر.');
      }
    } catch {
      onNotify('حدث خطأ في الشبكة أثناء إنهاء البث.');
    }
  };

  const liveStreams = useMemo(() => streams.filter((s) => s.isLive), [streams]);

  const filteredStreams = useMemo(() => {
    return liveStreams.filter((s) => {
      if (selectedAssetFilter && s.assetTag.toUpperCase() !== selectedAssetFilter.toUpperCase()) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          s.title.toLowerCase().includes(q) ||
          s.hostName.toLowerCase().includes(q) ||
          s.assetTag.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [liveStreams, selectedAssetFilter, searchQuery]);

  const filteredPosts = useMemo(() => {
    return posts.filter((post) => {
      if (activeTab === 'following' && !followedHandles.includes(post.authorHandle)) {
        return false;
      }
      if (activeTab === 'analysis' && !post.signal && !post.imageUrl) {
        return false;
      }
      if (selectedAssetFilter) {
        const upperTag = selectedAssetFilter.toUpperCase();
        const matchesCashtag = post.cashtags.some((t) => t.toUpperCase() === upperTag);
        const matchesSignal = post.signal && `$${post.signal.pair}`.toUpperCase() === upperTag;
        if (!matchesCashtag && !matchesSignal) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          post.body.toLowerCase().includes(q) ||
          post.authorName.toLowerCase().includes(q) ||
          post.authorHandle.toLowerCase().includes(q) ||
          post.cashtags.some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [posts, activeTab, followedHandles, selectedAssetFilter, searchQuery]);

  const trendingStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of posts) {
      for (const tag of p.cashtags) {
        const upper = tag.toUpperCase();
        counts.set(upper, (counts.get(upper) ?? 0) + 1);
      }
    }
    return SQUARE_TRENDING_PAIRS.map((cfg) => ({
      ...cfg,
      ticker: tickers[cfg.pairKey],
      mentions: counts.get(cfg.cashtag) ?? 0,
    }));
  }, [posts, tickers]);

  const activeRoomStream = useMemo(
    () => streams.find((s) => s.id === activeRoomStreamId) ?? null,
    [streams, activeRoomStreamId]
  );

  const isBroadcasterInActiveRoom = Boolean(
    activeRoomStream &&
      (broadcastSession?.stream.id === activeRoomStream.id ||
        Boolean(user?.isAdmin) ||
        (user?.id && activeRoomStream.hostId === `user:${user.id}`) ||
        activeRoomStream.hostId === `guest:${actorId}`)
  );

  return (
    <section
      dir="rtl"
      lang="ar"
      className="space-y-5 text-[#0F172A] dark:text-white"
    >
      {/* Active Broadcaster Resume Banner (if room modal closed while live) */}
      {broadcastSession && !activeRoomStreamId && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F43F5E] animate-ping" />
            <span className="font-bold text-[#0F172A] dark:text-white">
              أنت في بث مباشر الآن: {broadcastSession.stream.title}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveRoomStreamId(broadcastSession.stream.id)}
              className="px-3 py-1.5 rounded-lg bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-bold cursor-pointer"
            >
              العودة إلى الغرفة
            </button>
            <button
              type="button"
              onClick={() => handleEndStream(broadcastSession.stream.id)}
              className="px-3 py-1.5 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-xs font-bold cursor-pointer"
            >
              إنهاء البث
            </button>
          </div>
        </div>
      )}

      {/* 1. Header & Navigation Bar */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-none p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Square007Logo size="md" />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#0F172A] dark:text-white font-display">
                007 سكوير
              </h1>
              <span className="px-2 py-0.5 rounded-md bg-[#0055FF]/10 border border-[#0055FF]/25 text-[10px] font-bold text-[#0055FF] dark:text-[#60A5FA]">
                ساحة التحليل والبث
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
              بثوث تداول مباشرة · تحليلات فنية موثّقة · نبض السوق لحظياً
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1 sm:flex-initial sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#94A3B8] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن رمز $ أو محلل..."
              className="w-full rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 focus:border-[#0055FF] focus:outline-none pr-8 pl-3 py-2 text-xs text-[#0F172A] dark:text-white placeholder-slate-400 dark:placeholder-slate-500"
            />
          </div>

          <button
            type="button"
            onClick={() => setIsGoLiveOpen(true)}
            className="px-4 py-2 rounded-xl bg-[#F43F5E] hover:bg-[#E11D48] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>ابدأ البث</span>
          </button>
        </div>
      </div>

      {/* Tabs + Trending Ticker Filter Bar */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex-1 min-w-0">
            <SlidingTabRail
              items={[
                { id: 'for_you', label: 'لك', icon: <Sparkles className="w-3.5 h-3.5" /> },
                { id: 'following', label: 'المتابَعون', icon: <Users className="w-3.5 h-3.5" /> },
                { id: 'analysis', label: 'تحليلات السوق', icon: <BarChart2 className="w-3.5 h-3.5" /> },
                { id: 'live', label: 'بث مباشر', badge: liveStreams.length, icon: <Video className="w-3.5 h-3.5" /> },
              ]}
              value={activeTab}
              onChange={setActiveTab}
              ariaLabel="تبويبات 007 سكوير"
              variant="panel"
              size="sm"
            />
          </div>

          {selectedAssetFilter && (
            <button
              type="button"
              onClick={() => setSelectedAssetFilter(null)}
              className="px-3 py-1.5 rounded-lg bg-[#0055FF]/10 border border-[#0055FF]/35 text-[#0055FF] dark:text-[#60A5FA] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <span>تصفية: <span dir="ltr" className="font-mono">{selectedAssetFilter}</span></span>
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Clickable Trending Ticker Bar */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <span className="text-[11px] font-bold text-slate-500 dark:text-[#94A3B8] flex items-center gap-1 shrink-0 ml-1">
            <Flame className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span>الأكثر تداولاً:</span>
          </span>
          {trendingStats.map((item) => {
            const isSelected = selectedAssetFilter === item.cashtag;
            const change = item.ticker?.change24h ?? 0;
            return (
              <button
                key={item.cashtag}
                type="button"
                dir="ltr"
                onClick={() =>
                  setSelectedAssetFilter((curr) => (curr === item.cashtag ? null : item.cashtag))
                }
                className={`px-3 py-1.5 rounded-xl border text-xs font-mono flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#0055FF]/10 border-[#0055FF] text-[#0055FF] dark:text-[#60A5FA]'
                    : 'bg-white dark:bg-[#121216] border-slate-200 dark:border-white/10 hover:border-[#0055FF]/40 text-[#0F172A] dark:text-slate-200'
                }`}
              >
                <span className="font-bold">{item.cashtag}</span>
                {item.ticker && (
                  <>
                    <span className="text-slate-500 dark:text-[#94A3B8] tabular-nums">
                      ${formatPrice(item.ticker.price, item.decimals)}
                    </span>
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        change >= 0 ? 'text-emerald-600 dark:text-[#10B981]' : 'text-rose-600 dark:text-[#F43F5E]'
                      }`}
                    >
                      {change >= 0 ? '+' : ''}
                      {change.toFixed(2)}%
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Top Horizontal "Live Now" Analysts Strip */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-none p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#F43F5E] animate-pulse" />
            <h2 className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-white">
              مباشر الآن · بثوث المحللين الفورية
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setIsGoLiveOpen(true)}
            className="text-xs font-semibold text-[#0055FF] dark:text-[#60A5FA] hover:underline cursor-pointer"
          >
            + إطلاق بث مباشر
          </button>
        </div>

        {filteredStreams.length === 0 ? (
          <div className="rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-4 text-xs text-slate-600 dark:text-[#94A3B8] flex flex-wrap items-center justify-between gap-3">
            <span>
              لا توجد بثوث مباشرة مطابقة للتصفية الحالية. يمكنك بدء بث مباشر بالصوت ومشاركة الشارت الآن.
            </span>
            <button
              type="button"
              onClick={() => setIsGoLiveOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-[#0055FF] hover:bg-[#0044CC] text-white font-bold cursor-pointer"
            >
              ابدأ البث
            </button>
          </div>
        ) : (
          <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1">
            {filteredStreams.map((stream) => {
              const avatarSrc = resolveSquareAssetUrl(stream.hostAvatar);
              return (
                <button
                  key={stream.id}
                  type="button"
                  onClick={() => setActiveRoomStreamId(stream.id)}
                  className="min-w-[265px] max-w-[300px] text-right rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 hover:border-[#0055FF]/55 p-3 space-y-2.5 shrink-0 cursor-pointer transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#F43F5E] text-white text-[10px] font-extrabold tracking-wider">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                      مباشر
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-[#94A3B8] flex items-center gap-1 tabular-nums">
                      <Eye className="w-3 h-3 text-emerald-600 dark:text-[#10B981]" />
                      {stream.viewerCount.toLocaleString()}
                    </span>
                  </div>

                  <div className="text-xs font-bold text-[#0F172A] dark:text-white line-clamp-2 group-hover:text-[#0055FF] dark:group-hover:text-[#60A5FA] transition-colors">
                    {stream.title}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200 dark:border-white/10">
                    <div className="flex items-center gap-2 min-w-0">
                      {avatarSrc ? (
                        <img
                          src={avatarSrc}
                          alt={stream.hostName}
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-full object-cover border border-slate-200 dark:border-white/15"
                        />
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-[#0055FF]/12 text-[#0055FF] text-[10px] font-bold flex items-center justify-center">
                          {stream.hostName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate flex items-center gap-1">
                        {stream.hostName}
                        {stream.hostVerified && <BadgeCheck className="w-3 h-3 text-[#0055FF]" />}
                      </span>
                    </div>
                    <span dir="ltr" className="text-[11px] font-mono font-semibold text-[#0055FF] dark:text-[#60A5FA]">
                      {stream.assetTag}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Responsive 3-Column Desktop Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Sidebar: Profile & Channels */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-4 sticky top-20">
          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-none p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Square007Logo size="xs" />
                <div className="text-xs font-bold text-[#0F172A] dark:text-white truncate">ملفك في 007 سكوير</div>
              </div>
              {user ? (
                onOpenProfile && (
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    className="text-[11px] font-semibold text-[#0055FF] dark:text-[#60A5FA] hover:underline cursor-pointer shrink-0"
                  >
                    تعديل الهوية
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="text-[11px] font-semibold text-[#0055FF] dark:text-[#60A5FA] hover:underline cursor-pointer shrink-0"
                >
                  تسجيل الدخول
                </button>
              )}
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3 flex items-center gap-2.5">
              {myAvatarSrc ? (
                <img
                  src={myAvatarSrc}
                  alt={displayName}
                  className="w-10 h-10 rounded-full object-cover border border-[#0055FF]/35 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-[#0055FF]/12 border border-[#0055FF]/30 text-[#0055FF] font-bold text-xs flex items-center justify-center shrink-0">
                  {displayName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs font-bold text-[#0F172A] dark:text-white truncate">{displayName}</div>
                <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
                  {user?.hasVipAccess ? 'عضو VIP موثّق في المكتب' : 'وضع المحلل والمجتمع'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-2.5">
                <div className="text-sm font-extrabold font-mono text-[#0F172A] dark:text-white tabular-nums">
                  {followedHandles.length}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-[#94A3B8]">المتابَعون</div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-2.5">
                <div className="text-sm font-extrabold font-mono text-[#0055FF] dark:text-[#60A5FA] tabular-nums">
                  {liveStreams.length}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-[#94A3B8]">غرف البث</div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-none p-4 space-y-2">
            <div className="text-xs font-bold text-slate-500 dark:text-[#94A3B8] mb-1">
              قنوات الساحة
            </div>
            {(
              [
                { id: 'for_you', label: 'التغذية المقترحة لك' },
                { id: 'following', label: 'المحللون المتابَعون' },
                { id: 'analysis', label: 'الشارتات والصفقات' },
                { id: 'live', label: 'غرف البث الصوتي والمرئي' },
              ] as const
            ).map((nav) => (
              <button
                key={nav.id}
                type="button"
                onClick={() => setActiveTab(nav.id)}
                className={`w-full text-right px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === nav.id
                    ? 'bg-[#0055FF]/10 text-[#0055FF] dark:text-[#60A5FA] border border-[#0055FF]/30'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 border border-transparent'
                }`}
              >
                {nav.label}
              </button>
            ))}
          </div>
        </aside>

        {/* Center Column: Post Composer + Analysis Feed */}
        <div className="lg:col-span-6 space-y-4 min-w-0">
          {activeTab !== 'live' && (
            <CreatePostComposer
              authorDisplayName={displayName}
              authorAvatar={user?.avatarUrl || ''}
              isSubmitting={isPublishing}
              onPublish={handlePublishPost}
              onError={onNotify}
            />
          )}

          {activeTab === 'live' ? (
            <div className="space-y-3">
              {filteredStreams.map((stream) => (
                <div
                  key={stream.id}
                  className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-none p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F43F5E] text-white text-[10px] font-bold">
                        مباشر
                      </span>
                      <span dir="ltr" className="text-xs font-mono font-bold text-[#0055FF] dark:text-[#60A5FA]">
                        {stream.assetTag}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-[#94A3B8] tabular-nums">
                        · {stream.viewerCount.toLocaleString()} مشاهد
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">{stream.title}</h3>
                    <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      المضيف: <span className="text-slate-700 dark:text-slate-200">{stream.hostName}</span>{' '}
                      <span dir="ltr" className="inline-block">({stream.hostHandle})</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveRoomStreamId(stream.id)}
                    className="px-4 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
                  >
                    دخول غرفة البث
                  </button>
                </div>
              ))}
            </div>
          ) : isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 space-y-3 animate-pulse"
                >
                  <div className="h-4 w-44 rounded bg-slate-200 dark:bg-white/10" />
                  <div className="h-3 w-full rounded bg-slate-200 dark:bg-white/10" />
                  <div className="h-3 w-4/5 rounded bg-slate-200 dark:bg-white/10" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <div className="rounded-2xl bg-white dark:bg-[#121216] border border-rose-500/35 p-5 text-center space-y-3">
              <p className="text-xs text-rose-600 dark:text-[#F43F5E]">{loadError}</p>
              <button
                type="button"
                onClick={fetchSquareFeed}
                className="px-4 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-bold cursor-pointer"
              >
                إعادة تحميل التغذية
              </button>
            </div>
          ) : filteredPosts.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-8 text-center space-y-2.5">
              <div className="text-sm font-bold text-[#0F172A] dark:text-white">لا توجد منشورات مطابقة لهذه التصفية</div>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                {activeTab === 'following'
                  ? 'تابع أبرز المحللين من القائمة الجانبية أو المنشورات لتخصيص خلاصة المتابعة.'
                  : 'امسح تصفية الأصل أو انشر أول تحليل فني لهذا الزوج.'}
              </p>
              {(selectedAssetFilter || activeTab === 'following') && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAssetFilter(null);
                    setActiveTab('for_you');
                    setSearchQuery('');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-bold cursor-pointer"
                >
                  عرض جميع المنشورات
                </button>
              )}
            </div>
          ) : (
            filteredPosts.map((post) => (
              <SquarePostCard
                key={post.id}
                post={post}
                isFollowing={followedHandles.includes(post.authorHandle)}
                onToggleFollow={handleToggleFollow}
                onToggleLike={handleToggleLike}
                onToggleRepost={handleToggleRepost}
                onSubmitComment={handleSubmitComment}
                onSelectCashtag={(tag) => setSelectedAssetFilter(tag)}
                onExpandImage={(url, alt) => setLightboxImage({ url, alt })}
                onSharePost={handleSharePost}
              />
            ))
          )}
        </div>

        {/* Right/End Sidebar: Trending Cashtags & Top Creators */}
        <aside className="lg:col-span-3 space-y-4 sticky top-20">
          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-none p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A] dark:text-white">
              <TrendingUp className="w-4 h-4 text-[#0055FF]" />
              <span>الأصول الأكثر تداولاً</span>
            </div>
            <div className="space-y-2">
              {trendingStats.map((item, idx) => (
                <button
                  key={item.cashtag}
                  type="button"
                  onClick={() =>
                    setSelectedAssetFilter((curr) => (curr === item.cashtag ? null : item.cashtag))
                  }
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#09090B] hover:bg-slate-100 dark:hover:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-right cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">#{idx + 1}</span>
                      <span dir="ltr" className="text-xs font-bold font-mono text-[#0055FF] dark:text-[#60A5FA]">
                        {item.cashtag}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
                      {item.mentions} {item.mentions === 1 ? 'منشور' : 'منشورات'}
                    </div>
                  </div>
                  {item.ticker && (
                    <div dir="ltr" className="text-left font-mono tabular-nums">
                      <div className="text-xs font-semibold text-[#0F172A] dark:text-white">
                        ${formatPrice(item.ticker.price, item.decimals)}
                      </div>
                      <div
                        className={`text-[10px] font-semibold ${
                          item.ticker.change24h >= 0 ? 'text-emerald-600 dark:text-[#10B981]' : 'text-rose-600 dark:text-[#F43F5E]'
                        }`}
                      >
                        {item.ticker.change24h >= 0 ? '+' : ''}
                        {item.ticker.change24h.toFixed(2)}%
                      </div>
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-none p-4 space-y-3">
            <div className="text-xs font-bold text-[#0F172A] dark:text-white">أبرز المحللين المعتمدين</div>
            <div className="space-y-2.5">
              {creators.map((creator) => {
                const avatarSrc = resolveSquareAssetUrl(creator.avatar);
                const isFollowing = followedHandles.includes(creator.handle);
                return (
                  <div
                    key={creator.handle}
                    className="flex items-center justify-between gap-2.5 rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {avatarSrc ? (
                        <img
                          src={avatarSrc}
                          alt={creator.name}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-white/15 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-[#0055FF]/12 text-[#0055FF] text-xs font-bold flex items-center justify-center shrink-0">
                          {creator.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#0F172A] dark:text-white truncate flex items-center gap-1">
                          {creator.name}
                          {creator.verified && (
                            <BadgeCheck className="w-3.5 h-3.5 text-[#0055FF] shrink-0" />
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-[#94A3B8] truncate">
                          {creator.followersLabel} · {creator.winBiasLabel}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleFollow(creator.handle)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap cursor-pointer shrink-0 transition-colors ${
                        isFollowing
                          ? 'bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-white/15'
                          : 'bg-[#0055FF] hover:bg-[#0044CC] text-white'
                      }`}
                    >
                      {isFollowing ? 'متابَع' : 'متابعة'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {/* Go Live Studio Modal */}
      <GoLiveStudioModal
        isOpen={isGoLiveOpen}
        token={token}
        defaultHostName={displayName}
        onClose={() => setIsGoLiveOpen(false)}
        onBroadcastStarted={handleBroadcastStarted}
      />

      {/* Live Stream Viewer Room Modal */}
      <LiveStreamRoomModal
        stream={activeRoomStream}
        localMediaStream={
          activeRoomStream && broadcastSession?.stream.id === activeRoomStream.id
            ? broadcastSession.mediaStream
            : null
        }
        token={token}
        viewerName={displayName}
        isBroadcaster={isBroadcasterInActiveRoom}
        onClose={() => setActiveRoomStreamId(null)}
        onEndStream={handleEndStream}
        onSignalUpdated={(streamId, pinnedSignal) => {
          setStreams((prev) =>
            prev.map((s) => (s.id === streamId ? { ...s, pinnedSignal } : s))
          );
        }}
        onNotify={onNotify}
        wsSend={wsSend}
        latestChatMessage={latestChatMsg}
      />

      {/* Chart Screenshot Lightbox Modal */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-slate-900/85 dark:bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-5xl w-full rounded-2xl overflow-hidden bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/15"
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="إغلاق معاينة الشارت"
              className="absolute top-3 left-3 z-10 p-2 rounded-xl bg-slate-900/80 border border-white/20 text-white hover:text-[#60A5FA] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.alt}
              className="w-full max-h-[85vh] object-contain"
            />
          </div>
        </div>
      )}
    </section>
  );
};
