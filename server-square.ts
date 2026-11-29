import type { Express, NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import type http from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { WebSocket, WebSocketServer } from 'ws';
import type { AuthenticatedRequest, AuthenticatedSessionUser, AuthService } from './server-auth.ts';

export type SquareSentiment = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export interface SquarePinnedSignal {
  pair: string;
  direction: 'LONG' | 'SHORT';
  entry: string;
  tp: string;
  sl: string;
  updatedAt: number;
}

export interface SquareCommentDto {
  id: string;
  postId: string;
  authorId?: string;
  authorName: string;
  authorHandle: string;
  authorAvatar?: string;
  body: string;
  createdAt: number;
}

export interface SquarePostDto {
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
  comments: SquareCommentDto[];
  createdAt: number;
}

export interface SquareStreamDto {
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

export interface SquareChatMessageDto {
  id: string;
  streamId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar?: string;
  authorRole: 'HOST' | 'VIP' | 'TRADER';
  body: string;
  createdAt: number;
}

export interface SquareCreatorDto {
  name: string;
  handle: string;
  avatar: string;
  verified: boolean;
  badge: string;
  followersLabel: string;
  winBiasLabel: string;
  isFollowing: boolean;
}

interface RegisterSquareDeps {
  db: DatabaseSync;
  authService: AuthService;
  checkRateLimit: (
    key: string,
    maxRequests: number,
    windowMs: number
  ) => { allowed: boolean; retryAfterSec: number };
}

function sanitizePlain(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function extractCashtags(text: string): string[] {
  const matches = text.match(/\$[A-Za-z][A-Za-z0-9]{1,14}/g) ?? [];
  const seen = new Set<string>();
  for (const raw of matches) {
    seen.add(raw.toUpperCase());
  }
  return Array.from(seen).slice(0, 8);
}

function normalizeImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('asset:')) {
    return /^asset:[a-z0-9_-]{2,32}$/.test(trimmed) ? trimmed : null;
  }
  if (trimmed.startsWith('data:image/')) {
    const validMime = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed);
    if (!validMime || trimmed.length > 1_600_000) return null;
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' && parsed.hostname) {
      return parsed.toString().slice(0, 600);
    }
  } catch {
    return null;
  }
  return null;
}

function parseSignalPayload(raw: unknown): SquarePinnedSignal | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const pairRaw = sanitizePlain(obj.pair, 24).toUpperCase().replace(/^\$/, '');
  const entry = sanitizePlain(obj.entry, 32);
  const tp = sanitizePlain(obj.tp, 32);
  const sl = sanitizePlain(obj.sl, 32);
  const direction = obj.direction === 'SHORT' ? 'SHORT' : 'LONG';
  if (!pairRaw || !entry || !tp || !sl) return null;
  return {
    pair: pairRaw,
    direction,
    entry,
    tp,
    sl,
    updatedAt: Date.now(),
  };
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function registerSquareModule(
  app: Express,
  deps: RegisterSquareDeps
): {
  attachWebSocket: (httpServer: http.Server) => void;
  closeWebSocket: () => void;
  syncUserProfile: (user: AuthenticatedSessionUser) => void;
} {
  const { db, authService, checkRateLimit } = deps;

  db.exec(`
    CREATE TABLE IF NOT EXISTS square_posts (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_handle TEXT NOT NULL,
      author_avatar TEXT NOT NULL,
      author_verified INTEGER NOT NULL DEFAULT 0,
      author_badge TEXT NOT NULL DEFAULT 'Trader',
      sentiment TEXT NOT NULL CHECK (sentiment IN ('BULLISH', 'BEARISH', 'NEUTRAL')),
      body TEXT NOT NULL,
      cashtags_json TEXT NOT NULL DEFAULT '[]',
      image_url TEXT,
      signal_json TEXT,
      likes_count INTEGER NOT NULL DEFAULT 0,
      reposts_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_square_posts_created ON square_posts(created_at DESC);

    CREATE TABLE IF NOT EXISTS square_post_likes (
      post_id TEXT NOT NULL,
      actor_key TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (post_id, actor_key)
    );

    CREATE TABLE IF NOT EXISTS square_post_reposts (
      post_id TEXT NOT NULL,
      actor_key TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (post_id, actor_key)
    );

    CREATE TABLE IF NOT EXISTS square_post_comments (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_handle TEXT NOT NULL,
      author_avatar TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_square_comments_post ON square_post_comments(post_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS square_follows (
      follower_key TEXT NOT NULL,
      target_handle TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (follower_key, target_handle)
    );

    CREATE TABLE IF NOT EXISTS square_streams (
      id TEXT PRIMARY KEY,
      host_id TEXT NOT NULL,
      host_name TEXT NOT NULL,
      host_handle TEXT NOT NULL,
      host_avatar TEXT NOT NULL,
      host_verified INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      asset_tag TEXT NOT NULL,
      room_name TEXT NOT NULL,
      is_live INTEGER NOT NULL DEFAULT 1,
      viewer_count INTEGER NOT NULL DEFAULT 1,
      mode TEXT NOT NULL DEFAULT 'webrtc-local',
      pinned_signal_json TEXT,
      started_at INTEGER NOT NULL,
      ended_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_square_streams_live ON square_streams(is_live DESC, started_at DESC);

    CREATE TABLE IF NOT EXISTS square_stream_chat (
      id TEXT PRIMARY KEY,
      stream_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_handle TEXT NOT NULL,
      author_avatar TEXT NOT NULL DEFAULT '',
      author_role TEXT NOT NULL DEFAULT 'TRADER',
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_square_chat_stream ON square_stream_chat(stream_id, created_at ASC);
  `);

  const commentCols = db.prepare(`PRAGMA table_info(square_post_comments)`).all() as Array<{ name?: string }>;
  if (!commentCols.some((c) => c.name === 'author_avatar')) {
    db.exec(`ALTER TABLE square_post_comments ADD COLUMN author_avatar TEXT NOT NULL DEFAULT '';`);
  }
  const chatCols = db.prepare(`PRAGMA table_info(square_stream_chat)`).all() as Array<{ name?: string }>;
  if (!chatCols.some((c) => c.name === 'author_avatar')) {
    db.exec(`ALTER TABLE square_stream_chat ADD COLUMN author_avatar TEXT NOT NULL DEFAULT '';`);
  }

  const postCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM square_posts').get() as { cnt: number };
  if ((postCountRow?.cnt ?? 0) === 0) {
    const now = Date.now();
    const insertPost = db.prepare(`
      INSERT INTO square_posts (
        id, author_id, author_name, author_handle, author_avatar, author_verified, author_badge,
        sentiment, body, cashtags_json, image_url, signal_json, likes_count, reposts_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertComment = db.prepare(`
      INSERT INTO square_post_comments (id, post_id, author_id, author_name, author_handle, body, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    insertPost.run(
      'sq_post_gold_1',
      'creator_marcus',
      'ماركوس فانس',
      '@marcus_macro',
      'asset:avatar_marcus',
      1,
      'رئيس قسم الماكرو والذهب',
      'BULLISH',
      'اخترق الذهب $XAUUSD منطقة العرض لجلسة لندن بزخم واضح وامتصاص حقيقي للسيولة على فريم الساعة. نراقب أي تراجع نحو 2642.50 كدعم شرائي مؤسسي مع تباطؤ مؤشر الدولار $DXY دون 106.20.',
      JSON.stringify(['$XAUUSD', '$DXY']),
      'asset:chart_xauusd',
      JSON.stringify({
        pair: 'XAUUSD',
        direction: 'LONG',
        entry: '2642.50',
        tp: '2678.00',
        sl: '2628.00',
        updatedAt: now - 14 * 60_000,
      }),
      184,
      39,
      now - 14 * 60_000
    );

    insertPost.run(
      'sq_post_btc_2',
      'creator_elena',
      'إيلينا روستوفا',
      '@elena_quant',
      'asset:avatar_elena',
      1,
      'محللة المشتقات والعملات الرقمية',
      'BULLISH',
      'عملية سحب السيولة على $BTCUSDT أسفل قاع نطاق 4 ساعات أخرجت المراكز ذات الرافعة العالية وأعادت استعادة كتلة الأوامر مع ارتفاع الطلب الفوري. نستهدف قمة النطاق بينما يتحرك $ETHUSDT بشكل تدريجي.',
      JSON.stringify(['$BTCUSDT', '$ETHUSDT']),
      'asset:chart_btcusdt',
      JSON.stringify({
        pair: 'BTCUSDT',
        direction: 'LONG',
        entry: '94,400',
        tp: '97,800',
        sl: '92,950',
        updatedAt: now - 42 * 60_000,
      }),
      241,
      64,
      now - 42 * 60_000
    );

    insertPost.run(
      'sq_post_eur_3',
      'creator_david',
      'ديفيد ستيرلينغ',
      '@sterling_fx',
      'asset:avatar_david',
      1,
      'خبير استراتيجيات الفوركس',
      'BEARISH',
      'نلتزم الحذر البيعي على $EURUSD قبل بيانات التضخم الأمريكية. تكوّن قمم هابطة دون 1.0585 وفروق العوائد تصب في صالح الدولار. نترقب استمرار الهبوط نحو 1.0460 مع ثبات نيويورك دون المحور.',
      JSON.stringify(['$EURUSD']),
      null,
      JSON.stringify({
        pair: 'EURUSD',
        direction: 'SHORT',
        entry: '1.0565',
        tp: '1.0460',
        sl: '1.0615',
        updatedAt: now - 95 * 60_000,
      }),
      97,
      19,
      now - 95 * 60_000
    );

    insertPost.run(
      'sq_post_sol_4',
      'creator_aria',
      'آريا تشين',
      '@aria_flow',
      'asset:avatar_aria',
      1,
      'محللة تدفقات البلوكتشين',
      'BULLISH',
      'شهدت عملتا $ETHUSDT و $SOLUSDT تدفقات شراء فورية ملحوظة مع إغلاق الجلسة الآسيوية. غالباً ما يتسارع الدوران نحو عملات الطبقة الأولى بمجرد استقرار $BTCUSDT أعلى VWAP.',
      JSON.stringify(['$ETHUSDT', '$SOLUSDT', '$BTCUSDT']),
      null,
      null,
      128,
      27,
      now - 165 * 60_000
    );

    insertComment.run(
      'sq_cmt_1',
      'sq_post_gold_1',
      'creator_david',
      'ديفيد ستيرلينغ',
      '@sterling_fx',
      'استعادة هيكلية ممتازة للذهب. تراجع العوائد الحقيقية يدعم الوصول إلى هدف 2678.',
      now - 9 * 60_000
    );
    insertComment.run(
      'sq_cmt_2',
      'sq_post_btc_2',
      'creator_aria',
      'آريا تشين',
      '@aria_flow',
      'امتصاص طلبات الشراء الفورية على دفتر أوامر العقود الدائمة كان قوياً جداً قرب 94.2K.',
      now - 25 * 60_000
    );
  } else {
    // Migrate initial English seeded records to Arabic if present
    db.prepare(`
      UPDATE square_posts
      SET author_name = 'ماركوس فانس',
          author_badge = 'رئيس قسم الماكرو والذهب',
          body = 'اخترق الذهب $XAUUSD منطقة العرض لجلسة لندن بزخم واضح وامتصاص حقيقي للسيولة على فريم الساعة. نراقب أي تراجع نحو 2642.50 كدعم شرائي مؤسسي مع تباطؤ مؤشر الدولار $DXY دون 106.20.'
      WHERE id = 'sq_post_gold_1' AND body LIKE '$XAUUSD broke cleanly%'
    `).run();
    db.prepare(`
      UPDATE square_posts
      SET author_name = 'إيلينا روستوفا',
          author_badge = 'محللة المشتقات والعملات الرقمية',
          body = 'عملية سحب السيولة على $BTCUSDT أسفل قاع نطاق 4 ساعات أخرجت المراكز ذات الرافعة العالية وأعادت استعادة كتلة الأوامر مع ارتفاع الطلب الفوري. نستهدف قمة النطاق بينما يتحرك $ETHUSDT بشكل تدريجي.'
      WHERE id = 'sq_post_btc_2' AND body LIKE '$BTCUSDT liquidity sweep%'
    `).run();
    db.prepare(`
      UPDATE square_posts
      SET author_name = 'ديفيد ستيرلينغ',
          author_badge = 'خبير استراتيجيات الفوركس',
          body = 'نلتزم الحذر البيعي على $EURUSD قبل بيانات التضخم الأمريكية. تكوّن قمم هابطة دون 1.0585 وفروق العوائد تصب في صالح الدولار. نترقب استمرار الهبوط نحو 1.0460 مع ثبات نيويورك دون المحور.'
      WHERE id = 'sq_post_eur_3' AND body LIKE 'Staying defensive%'
    `).run();
    db.prepare(`
      UPDATE square_posts
      SET author_name = 'آريا تشين',
          author_badge = 'محللة تدفقات البلوكتشين',
          body = 'شهدت عملتا $ETHUSDT و $SOLUSDT تدفقات شراء فورية ملحوظة مع إغلاق الجلسة الآسيوية. غالباً ما يتسارع الدوران نحو عملات الطبقة الأولى بمجرد استقرار $BTCUSDT أعلى VWAP.'
      WHERE id = 'sq_post_sol_4' AND body LIKE '$ETHUSDT and $SOLUSDT%'
    `).run();
    db.prepare(`
      UPDATE square_post_comments
      SET author_name = 'ديفيد ستيرلينغ',
          body = 'استعادة هيكلية ممتازة للذهب. تراجع العوائد الحقيقية يدعم الوصول إلى هدف 2678.'
      WHERE id = 'sq_cmt_1' AND body LIKE 'Clean structural reclaim%'
    `).run();
    db.prepare(`
      UPDATE square_post_comments
      SET author_name = 'آريا تشين',
          body = 'امتصاص طلبات الشراء الفورية على دفتر أوامر العقود الدائمة كان قوياً جداً قرب 94.2K.'
      WHERE id = 'sq_cmt_2' AND body LIKE 'Spot bid absorption%'
    `).run();
  }

  const streamCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM square_streams').get() as { cnt: number };
  if ((streamCountRow?.cnt ?? 0) === 0) {
    const now = Date.now();
    const insertStream = db.prepare(`
      INSERT INTO square_streams (
        id, host_id, host_name, host_handle, host_avatar, host_verified,
        title, asset_tag, room_name, is_live, viewer_count, mode, pinned_signal_json, started_at, ended_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
    `);
    const insertChat = db.prepare(`
      INSERT INTO square_stream_chat (id, stream_id, author_name, author_handle, author_role, body, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    insertStream.run(
      'sq_stream_gold',
      'creator_david',
      'ديفيد ستيرلينغ',
      '@sterling_fx',
      'asset:avatar_david',
      1,
      'تحليل الذهب $XAUUSD · سيولة تقاطع لندن ونيويورك وفجوات السعر',
      '$XAUUSD',
      '007-square-xauusd-london',
      1,
      342,
      'webrtc-local',
      JSON.stringify({
        pair: 'XAUUSD',
        direction: 'LONG',
        entry: '2644.00',
        tp: '2674.00',
        sl: '2631.50',
        updatedAt: now - 18 * 60_000,
      }),
      now - 28 * 60_000
    );

    insertStream.run(
      'sq_stream_btc',
      'creator_elena',
      'إيلينا روستوفا',
      '@elena_quant',
      'asset:avatar_elena',
      1,
      'غرفة تدفق أوامر العقود على $BTCUSDT والعقود المفتوحة والعملات البديلة',
      '$BTCUSDT',
      '007-square-btcusdt-flow',
      1,
      518,
      'webrtc-local',
      JSON.stringify({
        pair: 'BTCUSDT',
        direction: 'LONG',
        entry: '94,550',
        tp: '97,200',
        sl: '93,300',
        updatedAt: now - 10 * 60_000,
      }),
      now - 45 * 60_000
    );

    insertChat.run(
      'sq_chat_1',
      'sq_stream_gold',
      'ديفيد ستيرلينغ',
      '@sterling_fx',
      'HOST',
      'مرحباً بكم في بث افتتاح نيويورك للذهب XAUUSD. نراقب منطقة الطلب 2642–2644 عن كثب.',
      now - 12 * 60_000
    );
    insertChat.run(
      'sq_chat_2',
      'sq_stream_gold',
      'ماركوس فانس',
      '@marcus_macro',
      'VIP',
      'مؤشر الدولار DXY يرتد من مقاومة 106.15 بالتزامن مع افتتاح الأسهم الأمريكية.',
      now - 6 * 60_000
    );
    insertChat.run(
      'sq_chat_3',
      'sq_stream_btc',
      'إيلينا روستوفا',
      '@elena_quant',
      'HOST',
      'تمت تصفية التمويل المفرط وعادت السيولة للوضع الطبيعي. اسألوا عن أي زوج في الدردشة.',
      now - 8 * 60_000
    );
  } else {
    db.prepare(`
      UPDATE square_streams
      SET host_name = 'ديفيد ستيرلينغ',
          title = 'تحليل الذهب $XAUUSD · سيولة تقاطع لندن ونيويورك وفجوات السعر'
      WHERE id = 'sq_stream_gold' AND title LIKE 'Gold $XAUUSD London-NY%'
    `).run();
    db.prepare(`
      UPDATE square_streams
      SET host_name = 'إيلينا روستوفا',
          title = 'غرفة تدفق أوامر العقود على $BTCUSDT والعقود المفتوحة والعملات البديلة'
      WHERE id = 'sq_stream_btc' AND title LIKE '$BTCUSDT Perp Orderflow%'
    `).run();
    db.prepare(`
      UPDATE square_stream_chat
      SET author_name = 'ديفيد ستيرلينغ',
          body = 'مرحباً بكم في بث افتتاح نيويورك للذهب XAUUSD. نراقب منطقة الطلب 2642–2644 عن كثب.'
      WHERE id = 'sq_chat_1' AND body LIKE 'Welcome to the XAUUSD%'
    `).run();
    db.prepare(`
      UPDATE square_stream_chat
      SET author_name = 'ماركوس فانس',
          body = 'مؤشر الدولار DXY يرتد من مقاومة 106.15 بالتزامن مع افتتاح الأسهم الأمريكية.'
      WHERE id = 'sq_chat_2' AND body LIKE 'DXY rejecting%'
    `).run();
    db.prepare(`
      UPDATE square_stream_chat
      SET author_name = 'إيلينا روستوفا',
          body = 'تمت تصفية التمويل المفرط وعادت السيولة للوضع الطبيعي. اسألوا عن أي زوج في الدردشة.'
      WHERE id = 'sq_chat_3' AND body LIKE 'Funding reset%'
    `).run();
  }

  // Real WebSocket broadcast hub
  const wss = new WebSocketServer({ noServer: true });
  const streamSubscriptions = new Map<WebSocket, string>();

  const getRoomLiveSocketsCount = (streamId: string): number => {
    let count = 0;
    for (const joined of streamSubscriptions.values()) {
      if (joined === streamId) count += 1;
    }
    return count;
  };

  const broadcastEvent = (event: string, payload: unknown) => {
    const serialized = JSON.stringify({ event, payload, ts: Date.now() });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(serialized);
        } catch {
          // ignore send errors on closing sockets
        }
      }
    }
  };

  const attachWebSocket = (httpServer: http.Server) => {
    httpServer.on('upgrade', (req, socket, head) => {
      try {
        const reqUrl = new URL(req.url ?? '/', 'http://localhost');
        if (reqUrl.pathname !== '/ws/square') {
          return;
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      } catch {
        socket.destroy();
      }
    });

    wss.on('connection', (ws) => {
      ws.send(JSON.stringify({ event: 'connected', payload: { channel: '007-square' }, ts: Date.now() }));

      ws.on('message', (raw) => {
        try {
          const parsed = JSON.parse(String(raw)) as { type?: string; streamId?: string };
          if (parsed.type === 'join_stream' && typeof parsed.streamId === 'string') {
            const cleanId = sanitizePlain(parsed.streamId, 80);
            if (cleanId) {
              streamSubscriptions.set(ws, cleanId);
              broadcastEvent('presence:update', {
                streamId: cleanId,
                activeConnections: getRoomLiveSocketsCount(cleanId),
              });
            }
          } else if (parsed.type === 'leave_stream') {
            const prev = streamSubscriptions.get(ws);
            streamSubscriptions.delete(ws);
            if (prev) {
              broadcastEvent('presence:update', {
                streamId: prev,
                activeConnections: getRoomLiveSocketsCount(prev),
              });
            }
          }
        } catch {
          // ignore malformed WS frames
        }
      });

      ws.on('close', () => {
        const prev = streamSubscriptions.get(ws);
        streamSubscriptions.delete(ws);
        if (prev) {
          broadcastEvent('presence:update', {
            streamId: prev,
            activeConnections: getRoomLiveSocketsCount(prev),
          });
        }
      });
    });
  };

  const closeWebSocket = () => {
    try {
      for (const client of wss.clients) {
        client.terminate();
      }
      wss.close();
    } catch {
      // ignore close errors
    }
  };

  const resolveActorKey = (req: Request): string => {
    const authUser = (req as AuthenticatedRequest).authUser;
    if (authUser?.id) return `user:${authUser.id}`;
    const headerSession = sanitizePlain(req.headers['x-square-actor'], 64);
    if (headerSession && /^[A-Za-z0-9_-]{6,64}$/.test(headerSession)) {
      return `guest:${headerSession}`;
    }
    return `ip:${req.ip || 'anon'}`;
  };

  const mapPostRow = (
    row: {
      id: string;
      author_id: string;
      author_name: string;
      author_handle: string;
      author_avatar: string;
      author_verified: number;
      author_badge: string;
      sentiment: SquareSentiment;
      body: string;
      cashtags_json: string;
      image_url: string | null;
      signal_json: string | null;
      likes_count: number;
      reposts_count: number;
      created_at: number;
    },
    actorKey: string,
    commentsByPost: Map<string, SquareCommentDto[]>,
    likedSet: Set<string>,
    repostedSet: Set<string>
  ): SquarePostDto => {
    const comments = commentsByPost.get(row.id) ?? [];
    return {
      id: row.id,
      authorId: row.author_id,
      authorName: row.author_name,
      authorHandle: row.author_handle,
      authorAvatar: row.author_avatar,
      authorVerified: row.author_verified === 1,
      authorBadge: row.author_badge,
      sentiment: row.sentiment,
      body: row.body,
      cashtags: safeJsonParse<string[]>(row.cashtags_json, []),
      imageUrl: row.image_url,
      signal: safeJsonParse<SquarePinnedSignal | null>(row.signal_json, null),
      likesCount: row.likes_count,
      repostsCount: row.reposts_count,
      commentsCount: comments.length,
      likedByMe: likedSet.has(`${row.id}:${actorKey}`),
      repostedByMe: repostedSet.has(`${row.id}:${actorKey}`),
      comments,
      createdAt: row.created_at,
    };
  };

  const mapStreamRow = (row: {
    id: string;
    host_id: string;
    host_name: string;
    host_handle: string;
    host_avatar: string;
    host_verified: number;
    title: string;
    asset_tag: string;
    room_name: string;
    is_live: number;
    viewer_count: number;
    mode: string;
    pinned_signal_json: string | null;
    started_at: number;
    ended_at: number | null;
  }): SquareStreamDto => ({
    id: row.id,
    hostId: row.host_id,
    hostName: row.host_name,
    hostHandle: row.host_handle,
    hostAvatar: row.host_avatar,
    hostVerified: row.host_verified === 1,
    title: row.title,
    assetTag: row.asset_tag,
    roomName: row.room_name,
    isLive: row.is_live === 1,
    viewerCount: row.viewer_count + getRoomLiveSocketsCount(row.id),
    mode: row.mode === 'livekit' ? 'livekit' : 'webrtc-local',
    pinnedSignal: safeJsonParse<SquarePinnedSignal | null>(row.pinned_signal_json, null),
    startedAt: row.started_at,
    endedAt: row.ended_at ?? null,
  });

  // GET /api/square/feed
  app.get('/api/square/feed', authService.optionalAuthenticate, (req: Request, res: Response) => {
    const actorKey = resolveActorKey(req);

    const postRows = db
      .prepare('SELECT * FROM square_posts ORDER BY created_at DESC LIMIT 80')
      .all() as Array<{
      id: string;
      author_id: string;
      author_name: string;
      author_handle: string;
      author_avatar: string;
      author_verified: number;
      author_badge: string;
      sentiment: SquareSentiment;
      body: string;
      cashtags_json: string;
      image_url: string | null;
      signal_json: string | null;
      likes_count: number;
      reposts_count: number;
      created_at: number;
    }>;

    const commentRows = db
      .prepare('SELECT * FROM square_post_comments ORDER BY created_at ASC LIMIT 400')
      .all() as Array<{
      id: string;
      post_id: string;
      author_id: string;
      author_name: string;
      author_handle: string;
      author_avatar?: string;
      body: string;
      created_at: number;
    }>;

    const commentsByPost = new Map<string, SquareCommentDto[]>();
    for (const c of commentRows) {
      const list = commentsByPost.get(c.post_id) ?? [];
      list.push({
        id: c.id,
        postId: c.post_id,
        authorId: c.author_id,
        authorName: c.author_name,
        authorHandle: c.author_handle,
        authorAvatar: c.author_avatar || '',
        body: c.body,
        createdAt: c.created_at,
      });
      commentsByPost.set(c.post_id, list);
    }

    const likedRows = db
      .prepare('SELECT post_id FROM square_post_likes WHERE actor_key = ?')
      .all(actorKey) as Array<{ post_id: string }>;
    const likedSet = new Set(likedRows.map((r) => `${r.post_id}:${actorKey}`));

    const repostedRows = db
      .prepare('SELECT post_id FROM square_post_reposts WHERE actor_key = ?')
      .all(actorKey) as Array<{ post_id: string }>;
    const repostedSet = new Set(repostedRows.map((r) => `${r.post_id}:${actorKey}`));

    const followRows = db
      .prepare('SELECT target_handle FROM square_follows WHERE follower_key = ?')
      .all(actorKey) as Array<{ target_handle: string }>;
    const followedHandles = followRows.map((r) => r.target_handle);
    const followSet = new Set(followedHandles);

    const streamRows = db
      .prepare('SELECT * FROM square_streams ORDER BY is_live DESC, started_at DESC LIMIT 20')
      .all() as Array<{
      id: string;
      host_id: string;
      host_name: string;
      host_handle: string;
      host_avatar: string;
      host_verified: number;
      title: string;
      asset_tag: string;
      room_name: string;
      is_live: number;
      viewer_count: number;
      mode: string;
      pinned_signal_json: string | null;
      started_at: number;
      ended_at: number | null;
    }>;

    const posts = postRows.map((r) => mapPostRow(r, actorKey, commentsByPost, likedSet, repostedSet));
    const streams = streamRows.map(mapStreamRow);

    const creators: SquareCreatorDto[] = [
      {
        name: 'ماركوس فانس',
        handle: '@marcus_macro',
        avatar: 'asset:avatar_marcus',
        verified: true,
        badge: 'رئيس قسم الماكرو والذهب',
        followersLabel: '42.8K',
        winBiasLabel: 'الذهب والماكرو',
        isFollowing: followSet.has('@marcus_macro'),
      },
      {
        name: 'إيلينا روستوفا',
        handle: '@elena_quant',
        avatar: 'asset:avatar_elena',
        verified: true,
        badge: 'محللة المشتقات والبيتكوين',
        followersLabel: '38.4K',
        winBiasLabel: 'بيتكوين وعقود',
        isFollowing: followSet.has('@elena_quant'),
      },
      {
        name: 'ديفيد ستيرلينغ',
        handle: '@sterling_fx',
        avatar: 'asset:avatar_david',
        verified: true,
        badge: 'خبير استراتيجيات الفوركس',
        followersLabel: '29.1K',
        winBiasLabel: 'الذهب والعملات',
        isFollowing: followSet.has('@sterling_fx'),
      },
      {
        name: 'آريا تشين',
        handle: '@aria_flow',
        avatar: 'asset:avatar_aria',
        verified: true,
        badge: 'محللة تدفقات البلوكتشين',
        followersLabel: '21.6K',
        winBiasLabel: 'إيثريوم وسولانا',
        isFollowing: followSet.has('@aria_flow'),
      },
    ];

    res.json({
      success: true,
      posts,
      streams,
      followedHandles,
      creators,
    });
  });

  // POST /api/square/posts
  app.post('/api/square/posts', authService.optionalAuthenticate, (req: Request, res: Response) => {
    const rl = checkRateLimit(`square_post_${req.ip}`, 20, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ success: false, error: `Rate limit reached. Retry in ${rl.retryAfterSec}s.` });
      return;
    }

    const authUser = (req as AuthenticatedRequest).authUser;
    const bodyObj = (req.body ?? {}) as {
      body?: unknown;
      sentiment?: unknown;
      imageUrl?: unknown;
      signal?: unknown;
      authorName?: unknown;
    };

    const text = sanitizePlain(bodyObj.body, 1400);
    if (text.length < 3) {
      res.status(400).json({ success: false, error: 'يجب أن يكون نص المنشور 3 أحرف على الأقل.' });
      return;
    }

    const sentiment: SquareSentiment =
      bodyObj.sentiment === 'BEARISH'
        ? 'BEARISH'
        : bodyObj.sentiment === 'NEUTRAL'
        ? 'NEUTRAL'
        : 'BULLISH';

    const imageUrl = normalizeImageUrl(bodyObj.imageUrl);
    if (bodyObj.imageUrl && !imageUrl) {
      res.status(400).json({ success: false, error: 'صيغة الصورة غير مدعومة أو تتجاوز الحد المسموح (1.5MB).' });
      return;
    }

    const signal = parseSignalPayload(bodyObj.signal);
    const cashtags = extractCashtags(text);
    if (signal && !cashtags.includes(`$${signal.pair}`)) {
      cashtags.unshift(`$${signal.pair}`);
    }

    const authorName = authUser?.name
      ? authUser.name
      : sanitizePlain(bodyObj.authorName, 40) || 'متداول مكتب 007';
    const rawHandle = authUser?.telegramHandle
      ? authUser.telegramHandle
      : `@${authorName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 18) || 'trader_007'}`;

    const postId = `sq_post_${crypto.randomUUID().slice(0, 12)}`;
    const now = Date.now();
    const actorId = authUser?.id ?? resolveActorKey(req);
    const authorAvatar = authUser?.avatarUrl || '';
    const badge = authUser?.isAdmin
      ? 'مكتب 007 الرسمي'
      : authUser?.hasVipAccess
      ? 'محلل VIP'
      : 'محلل مجتمعي';
    const verified = authUser?.isAdmin || authUser?.hasVipAccess ? 1 : 0;

    db.prepare(`
      INSERT INTO square_posts (
        id, author_id, author_name, author_handle, author_avatar, author_verified, author_badge,
        sentiment, body, cashtags_json, image_url, signal_json, likes_count, reposts_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
    `).run(
      postId,
      actorId,
      authorName,
      rawHandle,
      authorAvatar,
      verified,
      badge,
      sentiment,
      text,
      JSON.stringify(cashtags),
      imageUrl,
      signal ? JSON.stringify(signal) : null,
      now
    );

    const dto: SquarePostDto = {
      id: postId,
      authorId: actorId,
      authorName,
      authorHandle: rawHandle,
      authorAvatar,
      authorVerified: verified === 1,
      authorBadge: badge,
      sentiment,
      body: text,
      cashtags,
      imageUrl,
      signal,
      likesCount: 0,
      repostsCount: 0,
      commentsCount: 0,
      likedByMe: false,
      repostedByMe: false,
      comments: [],
      createdAt: now,
    };

    broadcastEvent('post:created', dto);
    res.status(201).json({ success: true, post: dto });
  });

  // POST /api/square/posts/:id/like
  app.post('/api/square/posts/:id/like', authService.optionalAuthenticate, (req: Request, res: Response) => {
    const rl = checkRateLimit(`square_react_${req.ip}`, 90, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ success: false, error: `تم تجاوز حد الطلبات المسموح. يرجى المحاولة بعد ${rl.retryAfterSec} ثانية.` });
      return;
    }
    const postId = sanitizePlain(req.params.id, 64);
    const actorKey = resolveActorKey(req);
    const postRow = db.prepare('SELECT id, likes_count FROM square_posts WHERE id = ? LIMIT 1').get(postId) as
      | { id: string; likes_count: number }
      | undefined;
    if (!postRow) {
      res.status(404).json({ success: false, error: 'المنشور غير موجود.' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM square_post_likes WHERE post_id = ? AND actor_key = ? LIMIT 1')
      .get(postId, actorKey);

    let liked = false;
    let nextCount = postRow.likes_count;
    db.exec('BEGIN IMMEDIATE');
    try {
      if (existing) {
        db.prepare('DELETE FROM square_post_likes WHERE post_id = ? AND actor_key = ?').run(postId, actorKey);
        db.prepare('UPDATE square_posts SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(postId);
        nextCount = Math.max(0, postRow.likes_count - 1);
        liked = false;
      } else {
        db.prepare('INSERT INTO square_post_likes (post_id, actor_key, created_at) VALUES (?, ?, ?)').run(
          postId,
          actorKey,
          Date.now()
        );
        db.prepare('UPDATE square_posts SET likes_count = likes_count + 1 WHERE id = ?').run(postId);
        nextCount = postRow.likes_count + 1;
        liked = true;
      }
      db.exec('COMMIT');
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback
      }
      res.status(500).json({ success: false, error: 'تعذر تحديث الإعجاب.' });
      return;
    }

    broadcastEvent('post:liked', { postId, likesCount: nextCount });
    res.json({ success: true, postId, liked, likesCount: nextCount });
  });

  // POST /api/square/posts/:id/repost
  app.post('/api/square/posts/:id/repost', authService.optionalAuthenticate, (req: Request, res: Response) => {
    const rl = checkRateLimit(`square_react_${req.ip}`, 90, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ success: false, error: `تم تجاوز حد الطلبات المسموح. يرجى المحاولة بعد ${rl.retryAfterSec} ثانية.` });
      return;
    }
    const postId = sanitizePlain(req.params.id, 64);
    const actorKey = resolveActorKey(req);
    const postRow = db.prepare('SELECT id, reposts_count FROM square_posts WHERE id = ? LIMIT 1').get(postId) as
      | { id: string; reposts_count: number }
      | undefined;
    if (!postRow) {
      res.status(404).json({ success: false, error: 'المنشور غير موجود.' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM square_post_reposts WHERE post_id = ? AND actor_key = ? LIMIT 1')
      .get(postId, actorKey);

    let reposted = false;
    let nextCount = postRow.reposts_count;
    db.exec('BEGIN IMMEDIATE');
    try {
      if (existing) {
        db.prepare('DELETE FROM square_post_reposts WHERE post_id = ? AND actor_key = ?').run(postId, actorKey);
        db.prepare('UPDATE square_posts SET reposts_count = MAX(0, reposts_count - 1) WHERE id = ?').run(postId);
        nextCount = Math.max(0, postRow.reposts_count - 1);
        reposted = false;
      } else {
        db.prepare('INSERT INTO square_post_reposts (post_id, actor_key, created_at) VALUES (?, ?, ?)').run(
          postId,
          actorKey,
          Date.now()
        );
        db.prepare('UPDATE square_posts SET reposts_count = reposts_count + 1 WHERE id = ?').run(postId);
        nextCount = postRow.reposts_count + 1;
        reposted = true;
      }
      db.exec('COMMIT');
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback
      }
      res.status(500).json({ success: false, error: 'تعذر تحديث إعادة النشر.' });
      return;
    }

    broadcastEvent('post:reposted', { postId, repostsCount: nextCount });
    res.json({ success: true, postId, reposted, repostsCount: nextCount });
  });

  // POST /api/square/posts/:id/comments
  app.post('/api/square/posts/:id/comments', authService.optionalAuthenticate, (req: Request, res: Response) => {
    const rl = checkRateLimit(`square_comment_${req.ip}`, 40, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ success: false, error: `تم تجاوز حد الطلبات المسموح. يرجى المحاولة بعد ${rl.retryAfterSec} ثانية.` });
      return;
    }
    const postId = sanitizePlain(req.params.id, 64);
    const exists = db.prepare('SELECT id FROM square_posts WHERE id = ? LIMIT 1').get(postId);
    if (!exists) {
      res.status(404).json({ success: false, error: 'المنشور غير موجود.' });
      return;
    }

    const authUser = (req as AuthenticatedRequest).authUser;
    const bodyObj = (req.body ?? {}) as { body?: unknown; authorName?: unknown };
    const text = sanitizePlain(bodyObj.body, 500);
    if (text.length < 1) {
      res.status(400).json({ success: false, error: 'لا يمكن إرسال تعليق فارغ.' });
      return;
    }

    const authorName = authUser?.name
      ? authUser.name
      : sanitizePlain(bodyObj.authorName, 40) || 'متداول مكتب 007';
    const authorHandle = authUser?.telegramHandle
      ? authUser.telegramHandle
      : `@${authorName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 18) || 'trader_007'}`;
    const commentId = `sq_cmt_${crypto.randomUUID().slice(0, 10)}`;
    const now = Date.now();
    const commentAuthorId = authUser?.id ?? resolveActorKey(req);
    const commentAuthorAvatar = authUser?.avatarUrl || '';

    db.prepare(`
      INSERT INTO square_post_comments (id, post_id, author_id, author_name, author_handle, author_avatar, body, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(commentId, postId, commentAuthorId, authorName, authorHandle, commentAuthorAvatar, text, now);

    const comment: SquareCommentDto = {
      id: commentId,
      postId,
      authorId: commentAuthorId,
      authorName,
      authorHandle,
      authorAvatar: commentAuthorAvatar,
      body: text,
      createdAt: now,
    };

    broadcastEvent('comment:created', comment);
    res.status(201).json({ success: true, comment });
  });

  // POST /api/square/follow
  app.post('/api/square/follow', authService.optionalAuthenticate, (req: Request, res: Response) => {
    const rl = checkRateLimit(`square_follow_${req.ip}`, 60, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ success: false, error: `تم تجاوز حد الطلبات المسموح. يرجى المحاولة بعد ${rl.retryAfterSec} ثانية.` });
      return;
    }
    const bodyObj = (req.body ?? {}) as { handle?: unknown };
    const handle = sanitizePlain(bodyObj.handle, 64);
    if (!handle || !handle.startsWith('@')) {
      res.status(400).json({ success: false, error: 'معرّف المحلل غير صالح.' });
      return;
    }
    const actorKey = resolveActorKey(req);
    const existing = db
      .prepare('SELECT 1 FROM square_follows WHERE follower_key = ? AND target_handle = ? LIMIT 1')
      .get(actorKey, handle);

    let following = false;
    if (existing) {
      db.prepare('DELETE FROM square_follows WHERE follower_key = ? AND target_handle = ?').run(actorKey, handle);
      following = false;
    } else {
      db.prepare('INSERT INTO square_follows (follower_key, target_handle, created_at) VALUES (?, ?, ?)').run(
        actorKey,
        handle,
        Date.now()
      );
      following = true;
    }

    const followRows = db
      .prepare('SELECT target_handle FROM square_follows WHERE follower_key = ?')
      .all(actorKey) as Array<{ target_handle: string }>;
    res.json({
      success: true,
      handle,
      following,
      followedHandles: followRows.map((r) => r.target_handle),
    });
  });

  // LiveKit Configuration Check (never exposes private API secrets)
  app.get('/api/square/livekit-config', (_req: Request, res: Response) => {
    const livekitUrl = process.env.LIVEKIT_URL?.trim() || null;
    const hasEnvToken = Boolean(process.env.LIVEKIT_TOKEN?.trim());
    const configured = Boolean(livekitUrl && hasEnvToken);
    res.json({
      success: true,
      configured,
      livekitUrl,
      hasEnvToken,
      mode: configured ? 'livekit' : 'webrtc-preview',
    });
  });

  // LiveKit Session Endpoint (uses env LIVEKIT_URL & LIVEKIT_TOKEN if configured; otherwise signals local WebRTC fallback)
  app.post('/api/square/livekit-token', authService.optionalAuthenticate, (req: Request, res: Response) => {
    const rl = checkRateLimit(`square_lk_${req.ip}`, 30, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ success: false, error: `تم تجاوز حد الطلبات المسموح. يرجى المحاولة بعد ${rl.retryAfterSec} ثانية.` });
      return;
    }
    const livekitUrl = process.env.LIVEKIT_URL?.trim() || null;
    const envToken = process.env.LIVEKIT_TOKEN?.trim() || null;
    const bodyObj = (req.body ?? {}) as { roomName?: unknown };
    const roomName = sanitizePlain(bodyObj.roomName, 80) || `007-square-${Date.now()}`;

    if (livekitUrl && envToken) {
      res.json({
        success: true,
        configured: true,
        mode: 'livekit',
        livekitUrl,
        token: envToken,
        roomName,
      });
      return;
    }

    res.json({
      success: true,
      configured: false,
      mode: 'webrtc-preview',
      livekitUrl: null,
      token: null,
      roomName,
    });
  });

  // POST /api/square/streams (Start a live stream room)
  app.post('/api/square/streams', authService.optionalAuthenticate, (req: Request, res: Response) => {
    const rl = checkRateLimit(`square_stream_start_${req.ip}`, 20, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ success: false, error: `تم تجاوز حد الطلبات المسموح. يرجى المحاولة بعد ${rl.retryAfterSec} ثانية.` });
      return;
    }
    const authUser = (req as AuthenticatedRequest).authUser;
    const actorKey = resolveActorKey(req);
    const bodyObj = (req.body ?? {}) as {
      title?: unknown;
      assetTag?: unknown;
      mode?: unknown;
      pinnedSignal?: unknown;
      hostName?: unknown;
    };

    const title = sanitizePlain(bodyObj.title, 120);
    if (title.length < 3) {
      res.status(400).json({ success: false, error: 'يجب أن يكون عنوان البث 3 أحرف على الأقل.' });
      return;
    }
    const rawTag = sanitizePlain(bodyObj.assetTag, 24).toUpperCase() || '$XAUUSD';
    const assetTag = rawTag.startsWith('$') ? rawTag : `$${rawTag}`;
    const pinnedSignal = parseSignalPayload(bodyObj.pinnedSignal);

    const hostName = authUser?.name
      ? authUser.name
      : sanitizePlain(bodyObj.hostName, 40) || 'مضيف مكتب 007';
    const hostHandle = authUser?.telegramHandle
      ? authUser.telegramHandle
      : `@${hostName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 18) || 'host_007'}`;

    const streamId = `sq_stream_${crypto.randomUUID().slice(0, 10)}`;
    const roomName = `007-square-${streamId}`;
    const mode = bodyObj.mode === 'livekit' ? 'livekit' : 'webrtc-local';
    const now = Date.now();
    const hostAvatar = authUser?.avatarUrl || '';
    const verified = authUser?.isAdmin || authUser?.hasVipAccess ? 1 : 0;

    db.prepare(`
      INSERT INTO square_streams (
        id, host_id, host_name, host_handle, host_avatar, host_verified,
        title, asset_tag, room_name, is_live, viewer_count, mode, pinned_signal_json, started_at, ended_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, NULL)
    `).run(
      streamId,
      actorKey,
      hostName,
      hostHandle,
      hostAvatar,
      verified,
      title,
      assetTag,
      roomName,
      mode,
      pinnedSignal ? JSON.stringify(pinnedSignal) : null,
      now
    );

    db.prepare(`
      INSERT INTO square_stream_chat (id, stream_id, author_name, author_handle, author_avatar, author_role, body, created_at)
      VALUES (?, ?, ?, ?, ?, 'HOST', ?, ?)
    `).run(
      `sq_chat_${crypto.randomUUID().slice(0, 10)}`,
      streamId,
      hostName,
      hostHandle,
      hostAvatar,
      `بدأ البث المباشر على ${assetTag}: ${title}`,
      now
    );

    const streamDto: SquareStreamDto = {
      id: streamId,
      hostId: actorKey,
      hostName,
      hostHandle,
      hostAvatar,
      hostVerified: verified === 1,
      title,
      assetTag,
      roomName,
      isLive: true,
      viewerCount: 1,
      mode,
      pinnedSignal,
      startedAt: now,
      endedAt: null,
    };

    broadcastEvent('stream:started', streamDto);
    res.status(201).json({ success: true, stream: streamDto });
  });

  // POST /api/square/streams/:id/end
  app.post('/api/square/streams/:id/end', authService.optionalAuthenticate, (req: Request, res: Response) => {
    const streamId = sanitizePlain(req.params.id, 64);
    const actorKey = resolveActorKey(req);
    const authUser = (req as AuthenticatedRequest).authUser;

    const row = db.prepare('SELECT id, host_id FROM square_streams WHERE id = ? LIMIT 1').get(streamId) as
      | { id: string; host_id: string }
      | undefined;
    if (!row) {
      res.status(404).json({ success: false, error: 'غرفة البث غير موجودة.' });
      return;
    }

    if (row.host_id !== actorKey && !authUser?.isAdmin) {
      res.status(403).json({ success: false, error: 'فقط المضيف أو المشرف يمكنه إنهاء هذا البث المباشر.' });
      return;
    }

    const now = Date.now();
    db.prepare('UPDATE square_streams SET is_live = 0, ended_at = ? WHERE id = ?').run(now, streamId);
    broadcastEvent('stream:ended', { streamId, endedAt: now });
    res.json({ success: true, streamId, endedAt: now });
  });

  // POST /api/square/streams/:id/pin-signal
  app.post(
    '/api/square/streams/:id/pin-signal',
    authService.optionalAuthenticate,
    (req: Request, res: Response) => {
      const rl = checkRateLimit(`square_pin_${req.ip}`, 40, 60_000);
      if (!rl.allowed) {
        res.status(429).json({ success: false, error: `تم تجاوز حد الطلبات المسموح. يرجى المحاولة بعد ${rl.retryAfterSec} ثانية.` });
        return;
      }

      const streamId = sanitizePlain(req.params.id, 64);
      const actorKey = resolveActorKey(req);
      const authUser = (req as AuthenticatedRequest).authUser;
      const row = db
        .prepare('SELECT id, host_id FROM square_streams WHERE id = ? LIMIT 1')
        .get(streamId) as { id: string; host_id: string } | undefined;
      if (!row) {
        res.status(404).json({ success: false, error: 'غرفة البث غير موجودة.' });
        return;
      }

      if (row.host_id !== actorKey && !authUser?.isAdmin) {
        res.status(403).json({ success: false, error: 'فقط المضيف أو المشرف يمكنه تثبيت الصفقات في هذه الغرفة.' });
        return;
      }

      const bodyObj = (req.body ?? {}) as { signal?: unknown };
      const parsed = bodyObj.signal === null ? null : parseSignalPayload(bodyObj.signal);
      if (bodyObj.signal !== null && !parsed) {
        res.status(400).json({ success: false, error: 'يرجى إكمال قيم الزوج والدخول والهدف ووقف الخسارة.' });
        return;
      }

      db.prepare('UPDATE square_streams SET pinned_signal_json = ? WHERE id = ?').run(
        parsed ? JSON.stringify(parsed) : null,
        streamId
      );
      broadcastEvent('stream:pinned_signal', { streamId, pinnedSignal: parsed });
      res.json({ success: true, streamId, pinnedSignal: parsed });
    }
  );

  // GET /api/square/streams/:id/chat
  app.get('/api/square/streams/:id/chat', (req: Request, res: Response) => {
    const streamId = sanitizePlain(req.params.id, 64);
    const rows = db
      .prepare('SELECT * FROM square_stream_chat WHERE stream_id = ? ORDER BY created_at ASC LIMIT 200')
      .all(streamId) as Array<{
      id: string;
      stream_id: string;
      author_name: string;
      author_handle: string;
      author_avatar?: string;
      author_role: 'HOST' | 'VIP' | 'TRADER';
      body: string;
      created_at: number;
    }>;

    res.json({
      success: true,
      messages: rows.map((r) => ({
        id: r.id,
        streamId: r.stream_id,
        authorName: r.author_name,
        authorHandle: r.author_handle,
        authorAvatar: r.author_avatar || '',
        authorRole: r.author_role,
        body: r.body,
        createdAt: r.created_at,
      })),
    });
  });

  // POST /api/square/streams/:id/chat
  app.post('/api/square/streams/:id/chat', authService.optionalAuthenticate, (req: Request, res: Response) => {
    const rl = checkRateLimit(`square_chat_${req.ip}`, 60, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ success: false, error: `تم تجاوز حد الطلبات المسموح. يرجى المحاولة بعد ${rl.retryAfterSec} ثانية.` });
      return;
    }
    const streamId = sanitizePlain(req.params.id, 64);
    const streamRow = db
      .prepare('SELECT id, host_id FROM square_streams WHERE id = ? LIMIT 1')
      .get(streamId) as { id: string; host_id: string } | undefined;
    if (!streamRow) {
      res.status(404).json({ success: false, error: 'غرفة البث غير موجودة.' });
      return;
    }

    const authUser = (req as AuthenticatedRequest).authUser;
    const actorKey = resolveActorKey(req);
    const bodyObj = (req.body ?? {}) as { body?: unknown; authorName?: unknown };
    const text = sanitizePlain(bodyObj.body, 400);
    if (text.length < 1) {
      res.status(400).json({ success: false, error: 'لا يمكن إرسال رسالة فارغة.' });
      return;
    }

    const authorName = authUser?.name
      ? authUser.name
      : sanitizePlain(bodyObj.authorName, 40) || 'مشاهد 007';
    const authorHandle = authUser?.telegramHandle
      ? authUser.telegramHandle
      : `@${authorName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 18) || 'viewer_007'}`;
    const authorAvatar = authUser?.avatarUrl || '';
    const authorRole: 'HOST' | 'VIP' | 'TRADER' =
      streamRow.host_id === actorKey
        ? 'HOST'
        : authUser?.hasVipAccess || authUser?.isAdmin
        ? 'VIP'
        : 'TRADER';

    const msgId = `sq_chat_${crypto.randomUUID().slice(0, 10)}`;
    const now = Date.now();
    db.prepare(`
      INSERT INTO square_stream_chat (id, stream_id, author_name, author_handle, author_avatar, author_role, body, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(msgId, streamId, authorName, authorHandle, authorAvatar, authorRole, text, now);

    const msgDto: SquareChatMessageDto = {
      id: msgId,
      streamId,
      authorName,
      authorHandle,
      authorAvatar,
      authorRole,
      body: text,
      createdAt: now,
    };

    broadcastEvent('chat:message', msgDto);
    res.status(201).json({ success: true, message: msgDto });
  });

  // Error guard for malformed / oversized JSON on Square endpoints
  app.use('/api/square', (err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err) {
      res.status(400).json({ success: false, error: 'تنسيق بيانات الطلب غير صالح.' });
      return;
    }
    next();
  });

  const syncUserProfile = (user: AuthenticatedSessionUser) => {
    const rawUserId = user.id;
    const prefixedUserId = `user:${user.id}`;
    const nextName = sanitizePlain(user.name, 80) || 'متداول مكتب 007';
    const nextAvatar = user.avatarUrl || '';
    try {
      db.prepare(
        `UPDATE square_posts SET author_name = ?, author_avatar = ? WHERE author_id IN (?, ?)`
      ).run(nextName, nextAvatar, rawUserId, prefixedUserId);

      db.prepare(
        `UPDATE square_post_comments SET author_name = ?, author_avatar = ? WHERE author_id IN (?, ?)`
      ).run(nextName, nextAvatar, rawUserId, prefixedUserId);

      db.prepare(
        `UPDATE square_streams SET host_name = ?, host_avatar = ? WHERE host_id IN (?, ?)`
      ).run(nextName, nextAvatar, rawUserId, prefixedUserId);
    } catch {
      // ignore non-fatal sync failures
    }

    broadcastEvent('profile:updated', {
      userId: rawUserId,
      authorIds: [rawUserId, prefixedUserId],
      name: nextName,
      avatarUrl: nextAvatar,
    });
  };

  return {
    attachWebSocket,
    closeWebSocket,
    syncUserProfile,
  };
}
