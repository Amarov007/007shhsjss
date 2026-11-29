import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BadgeCheck,
  Eye,
  Maximize2,
  Minimize2,
  Pin,
  PinOff,
  Radio,
  Send,
  StopCircle,
  Users,
  X,
} from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { formatPrice } from '../../services/quantEngine';
import { resolveSquareAssetUrl } from './squareAssets';
import {
  buildSquareHeaders,
  formatRelativeTimeAr,
  SquareChatMessage,
  SquarePinnedSignal,
  SquareStream,
} from './squareTypes';

interface LiveStreamRoomModalProps {
  stream: SquareStream | null;
  localMediaStream: MediaStream | null;
  token?: string | null;
  viewerName: string;
  isBroadcaster: boolean;
  onClose: () => void;
  onEndStream: (streamId: string) => Promise<void>;
  onSignalUpdated: (streamId: string, signal: SquarePinnedSignal | null) => void;
  onNotify: (msg: string) => void;
  wsSend: (payload: Record<string, unknown>) => void;
  latestChatMessage: SquareChatMessage | null;
}

export const LiveStreamRoomModal: React.FC<LiveStreamRoomModalProps> = ({
  stream,
  localMediaStream,
  token,
  viewerName,
  isBroadcaster,
  onClose,
  onEndStream,
  onSignalUpdated,
  onNotify,
  wsSend,
  latestChatMessage,
}) => {
  const { tickers } = useMarket();
  const [messages, setMessages] = useState<SquareChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pinEditorOpen, setPinEditorOpen] = useState(false);
  const [endingBusy, setEndingBusy] = useState(false);

  const [pinPair, setPinPair] = useState('XAUUSD');
  const [pinDir, setPinDir] = useState<'LONG' | 'SHORT'>('LONG');
  const [pinEntry, setPinEntry] = useState('');
  const [pinTp, setPinTp] = useState('');
  const [pinSl, setPinSl] = useState('');
  const [pinSaving, setPinSaving] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const matchedTicker = useMemo(() => {
    if (!stream) return null;
    const rawPair = stream.assetTag.replace(/^\$/, '').toUpperCase();
    const candidates = [
      rawPair,
      rawPair.replace(/^([A-Z]{3})([A-Z]{3,4})$/, '$1/$2'),
      `${rawPair.replace(/USDT$/, '')}/USDT`,
    ];
    for (const key of candidates) {
      if (tickers[key]) return tickers[key];
    }
    return null;
  }, [stream, tickers]);

  useEffect(() => {
    if (!stream) return;
    setPinPair(stream.pinnedSignal?.pair || stream.assetTag.replace(/^\$/, ''));
    setPinDir(stream.pinnedSignal?.direction || 'LONG');
    setPinEntry(stream.pinnedSignal?.entry || '');
    setPinTp(stream.pinnedSignal?.tp || '');
    setPinSl(stream.pinnedSignal?.sl || '');
  }, [stream]);

  useEffect(() => {
    if (videoRef.current && localMediaStream) {
      videoRef.current.srcObject = localMediaStream;
    }
  }, [localMediaStream, stream?.id]);

  useEffect(() => {
    if (!stream) return;
    wsSend({ type: 'join_stream', streamId: stream.id });
    setLoadingChat(true);

    let cancelled = false;
    fetch(`/api/square/streams/${encodeURIComponent(stream.id)}/chat`)
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data?.success && Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
      })
      .catch(() => {
        // leave chat empty on network failure
      })
      .finally(() => {
        if (!cancelled) setLoadingChat(false);
      });

    return () => {
      cancelled = true;
      wsSend({ type: 'leave_stream', streamId: stream.id });
    };
  }, [stream?.id, wsSend]);

  useEffect(() => {
    if (!stream || !latestChatMessage || latestChatMessage.streamId !== stream.id) return;
    setMessages((prev) => {
      if (prev.some((m) => m.id === latestChatMessage.id)) return prev;
      return [...prev, latestChatMessage];
    });
  }, [latestChatMessage, stream]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!stream) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stream, onClose]);

  if (!stream) return null;

  const hostAvatarSrc = resolveSquareAssetUrl(stream.hostAvatar);

  const handleToggleFullscreen = async () => {
    if (!stageRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await stageRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      onNotify('وضع ملء الشاشة مقيد من حاوية العرض الحالية.');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || sendingChat) return;
    setSendingChat(true);
    try {
      const res = await fetch(`/api/square/streams/${encodeURIComponent(stream.id)}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildSquareHeaders(token),
        },
        body: JSON.stringify({
          body: trimmed,
          authorName: viewerName,
        }),
      });
      const data = await res.json();
      if (res.ok && data?.success && data?.message) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === data.message.id)) return prev;
          return [...prev, data.message];
        });
        setChatInput('');
      } else {
        onNotify(data?.error || 'تعذّر إرسال رسالة الدردشة.');
      }
    } catch {
      onNotify('تعذّر الاتصال بخادم الدردشة المباشرة.');
    } finally {
      setSendingChat(false);
    }
  };

  const handleSavePinnedSignal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinPair.trim() || !pinEntry.trim() || !pinTp.trim() || !pinSl.trim()) {
      onNotify('أكمل حقول الزوج والدخول والهدف والوقف قبل التثبيت.');
      return;
    }
    setPinSaving(true);
    try {
      const signalPayload: SquarePinnedSignal = {
        pair: pinPair.trim().toUpperCase().replace(/^\$/, ''),
        direction: pinDir,
        entry: pinEntry.trim(),
        tp: pinTp.trim(),
        sl: pinSl.trim(),
        updatedAt: Date.now(),
      };
      const res = await fetch(`/api/square/streams/${encodeURIComponent(stream.id)}/pin-signal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildSquareHeaders(token),
        },
        body: JSON.stringify({ signal: signalPayload }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        onSignalUpdated(stream.id, data.pinnedSignal);
        setPinEditorOpen(false);
        onNotify('تم تحديث الصفقة المثبتة لجميع المشاهدين.');
      } else {
        onNotify(data?.error || 'تعذّر تحديث الصفقة المثبتة.');
      }
    } catch {
      onNotify('خطأ في الشبكة أثناء تثبيت الصفقة.');
    } finally {
      setPinSaving(false);
    }
  };

  const handleClearPinnedSignal = async () => {
    setPinSaving(true);
    try {
      const res = await fetch(`/api/square/streams/${encodeURIComponent(stream.id)}/pin-signal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildSquareHeaders(token),
        },
        body: JSON.stringify({ signal: null }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        onSignalUpdated(stream.id, null);
        setPinEditorOpen(false);
        onNotify('تمت إزالة الصفقة المثبتة من البث.');
      }
    } catch {
      onNotify('تعذّر إزالة الصفقة المثبتة.');
    } finally {
      setPinSaving(false);
    }
  };

  const handleEndBroadcast = async () => {
    setEndingBusy(true);
    await onEndStream(stream.id);
    setEndingBusy(false);
  };

  return (
    <div
      dir="rtl"
      lang="ar"
      className="fixed inset-0 z-50 bg-slate-900/70 dark:bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
    >
      <div className="w-full max-w-6xl rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 text-[#0F172A] dark:text-white shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Top Room Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 dark:bg-[#09090B] border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {hostAvatarSrc ? (
              <img
                src={hostAvatarSrc}
                alt={stream.hostName}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover border border-[#0055FF]/40 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-[#0055FF]/12 border border-[#0055FF]/35 text-[#0055FF] font-bold text-xs flex items-center justify-center shrink-0">
                {stream.hostName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                {stream.isLive ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#F43F5E] text-white text-[10px] font-extrabold tracking-wider">
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                    مباشر
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-[#94A3B8] text-[10px] font-bold">
                    منتهي
                  </span>
                )}
                <h2 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-white truncate">
                  {stream.title}
                </h2>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                <span className="text-slate-700 dark:text-slate-200 font-medium flex items-center gap-1">
                  {stream.hostName}
                  {stream.hostVerified && <BadgeCheck className="w-3.5 h-3.5 text-[#0055FF]" />}
                </span>
                <span aria-hidden="true">·</span>
                <span dir="ltr" className="text-[#0055FF] dark:text-[#60A5FA] font-mono font-semibold">
                  {stream.assetTag}
                </span>
                <span aria-hidden="true">·</span>
                <span className="flex items-center gap-1 tabular-nums">
                  <Eye className="w-3.5 h-3.5 text-emerald-600 dark:text-[#10B981]" />
                  {stream.viewerCount.toLocaleString()} مشاهد
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isBroadcaster && (
              <button
                type="button"
                onClick={() => setPinEditorOpen((prev) => !prev)}
                className="px-3 py-1.5 rounded-xl bg-[#0055FF]/10 hover:bg-[#0055FF]/20 border border-[#0055FF]/35 text-[#0055FF] dark:text-[#60A5FA] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Pin className="w-3.5 h-3.5" />
                <span>{stream.pinnedSignal ? 'تعديل الصفقة المثبتة' : 'تثبيت صفقة'}</span>
              </button>
            )}

            {isBroadcaster && stream.isLive && (
              <button
                type="button"
                onClick={handleEndBroadcast}
                disabled={endingBusy}
                className="px-3 py-1.5 rounded-xl bg-[#F43F5E] hover:bg-[#E11D48] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>{endingBusy ? 'جاري الإنهاء...' : 'إنهاء البث'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق غرفة البث"
              className="p-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Stage + Live Chat Grid */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Video Stage + Pinned Signal Banner */}
          <div className="lg:col-span-8 flex flex-col bg-slate-50 dark:bg-[#09090B] min-h-0 overflow-y-auto">
            <div ref={stageRef} className="relative aspect-video w-full bg-[#09090B] shrink-0">
              {localMediaStream ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted={isBroadcaster}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="w-full h-full flex flex-col justify-between p-5 sm:p-7 bg-gradient-to-br from-[#0F172A] via-[#121216] to-[#09090B]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-black/50 border border-white/10 text-xs font-mono text-slate-200">
                      <Radio className="w-3.5 h-3.5 text-[#F43F5E]" />
                      <span>الغرفة: <span dir="ltr" className="inline-block">{stream.roomName}</span></span>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-[#0055FF]/20 border border-[#0055FF]/40 text-[11px] font-mono font-bold text-[#60A5FA]">
                      {stream.mode === 'livekit' ? 'بث LIVEKIT مباشر' : 'تغذية مكتب التداول'}
                    </span>
                  </div>

                  {/* Live Market Feed Centerpiece for Seeded Analyst Desk Rooms */}
                  <div className="my-auto py-4 text-center space-y-3">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#10B981]/15 border border-[#10B981]/35 text-[11px] font-semibold text-[#10B981]">
                      <Activity className="w-3.5 h-3.5" />
                      <span>متابعة الأوامر والسيولة قيد البث المباشر</span>
                    </div>
                    <div dir="ltr" className="text-2xl sm:text-4xl font-extrabold font-mono text-white tracking-tight">
                      {stream.assetTag}{' '}
                      {matchedTicker ? (
                        <span className="text-[#F59E0B] tabular-nums">
                          ${formatPrice(matchedTicker.price, matchedTicker.decimals)}
                        </span>
                      ) : null}
                    </div>
                    {matchedTicker && (
                      <div dir="ltr" className="flex items-center justify-center gap-4 text-xs font-mono tabular-nums text-[#94A3B8]">
                        <span
                          className={
                            matchedTicker.change24h >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'
                          }
                        >
                          24h: {matchedTicker.change24h >= 0 ? '+' : ''}
                          {matchedTicker.change24h.toFixed(2)}%
                        </span>
                        <span>H: ${formatPrice(matchedTicker.high24h, matchedTicker.decimals)}</span>
                        <span>L: ${formatPrice(matchedTicker.low24h, matchedTicker.decimals)}</span>
                      </div>
                    )}
                    <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
                      ابدأ بثك الخاص عبر زر &laquo;ابدأ البث&raquo; لمشاركة شاشة TradingView أو MT5 أو الكاميرا عبر WebRTC.
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                    <span>بث صوتي وتوصيات فورية · زمن استجابة منخفض</span>
                    <span>بدأ {formatRelativeTimeAr(stream.startedAt)}</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'تكبير ملء الشاشة'}
                className="absolute bottom-3 left-3 p-2 rounded-lg bg-black/75 hover:bg-black border border-white/15 text-white cursor-pointer"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>

            {/* Pinned Signal Banner */}
            {stream.pinnedSignal && (
              <div className="m-3 sm:m-4 rounded-xl bg-white dark:bg-[#121216] border border-[#0055FF]/35 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-[#0055FF]/12 text-[#0055FF] flex items-center justify-center shrink-0">
                    <Pin className="w-3.5 h-3.5" />
                  </span>
                  <div>
                    <div className="text-[10px] font-bold text-[#0055FF] dark:text-[#60A5FA]">
                      صفقة بث مباشر مثبتة
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          stream.pinnedSignal.direction === 'LONG'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#10B981]'
                            : 'bg-rose-500/15 text-rose-700 dark:text-[#F43F5E]'
                        }`}
                      >
                        {stream.pinnedSignal.direction === 'LONG' ? 'شراء LONG' : 'بيع SHORT'}
                      </span>
                      <span dir="ltr" className="text-sm font-bold font-mono text-[#0F172A] dark:text-white">
                        ${stream.pinnedSignal.pair}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                  <div>
                    <span className="text-slate-500 dark:text-[#94A3B8] ml-1">الدخول:</span>
                    <span dir="ltr" className="text-[#0F172A] dark:text-white font-bold inline-block">
                      {stream.pinnedSignal.entry}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-[#94A3B8] ml-1">الهدف:</span>
                    <span dir="ltr" className="text-emerald-600 dark:text-[#10B981] font-bold inline-block">
                      {stream.pinnedSignal.tp}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-[#94A3B8] ml-1">الوقف:</span>
                    <span dir="ltr" className="text-rose-600 dark:text-[#F43F5E] font-bold inline-block">
                      {stream.pinnedSignal.sl}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Live Pinned Signal Editor Drawer */}
            {pinEditorOpen && (
              <form
                onSubmit={handleSavePinnedSignal}
                className="mx-3 sm:mx-4 mb-4 rounded-xl bg-white dark:bg-[#121216] border border-[#0055FF]/35 p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0055FF] dark:text-[#60A5FA]">
                    تحديث الصفقة المثبتة في البث
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPinDir('LONG')}
                      className={`px-2.5 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                        pinDir === 'LONG'
                          ? 'bg-[#10B981] text-white'
                          : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-[#94A3B8]'
                      }`}
                    >
                      شراء LONG
                    </button>
                    <button
                      type="button"
                      onClick={() => setPinDir('SHORT')}
                      className={`px-2.5 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                        pinDir === 'SHORT'
                          ? 'bg-[#F43F5E] text-white'
                          : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-[#94A3B8]'
                      }`}
                    >
                      بيع SHORT
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={pinPair}
                    onChange={(e) => setPinPair(e.target.value)}
                    placeholder="الزوج"
                    className="rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-white font-mono"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={pinEntry}
                    onChange={(e) => setPinEntry(e.target.value)}
                    placeholder="الدخول"
                    className="rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-white font-mono"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={pinTp}
                    onChange={(e) => setPinTp(e.target.value)}
                    placeholder="الهدف (TP)"
                    className="rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-emerald-600 dark:text-[#10B981] font-mono"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={pinSl}
                    onChange={(e) => setPinSl(e.target.value)}
                    placeholder="الوقف (SL)"
                    className="rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-rose-600 dark:text-[#F43F5E] font-mono"
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  {stream.pinnedSignal && (
                    <button
                      type="button"
                      disabled={pinSaving}
                      onClick={handleClearPinnedSignal}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] hover:bg-rose-500/15 text-rose-600 dark:text-[#F43F5E] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <PinOff className="w-3.5 h-3.5" />
                      <span>إلغاء التثبيت</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={pinSaving}
                    className="px-3.5 py-1.5 rounded-lg bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-bold cursor-pointer"
                  >
                    {pinSaving ? 'جاري التحديث...' : 'تثبيت الصفقة الآن'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Real-Time Live Chat Sidebar */}
          <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#121216] flex flex-col min-h-[280px] max-h-[420px] lg:max-h-none">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A] dark:text-white">
                <Users className="w-4 h-4 text-[#0055FF]" />
                <span>الدردشة المباشرة للغرفة</span>
              </div>
              <span className="text-[11px] text-emerald-600 dark:text-[#10B981] font-mono">مزامنة فورية</span>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {loadingChat ? (
                <div className="text-xs text-slate-500 dark:text-[#94A3B8] py-4 text-center">جاري تحميل رسائل الغرفة...</div>
              ) : messages.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-[#94A3B8] py-4 text-center">
                  مرحباً بك في بث {stream.hostName}. شارك سؤالك أو تعليقك في الدردشة أدناه.
                </div>
              ) : (
                messages.map((msg) => {
                  const msgAvatar = resolveSquareAssetUrl(msg.authorAvatar);
                  return (
                    <div
                      key={msg.id}
                      className="rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 px-3 py-2 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {msgAvatar ? (
                            <img
                              src={msgAvatar}
                              alt={msg.authorName}
                              className="w-5 h-5 rounded-full object-cover border border-slate-200 dark:border-white/15 shrink-0"
                            />
                          ) : (
                            <div className="w-5 h-5 rounded-full bg-[#0055FF]/12 text-[#0055FF] text-[9px] font-bold flex items-center justify-center shrink-0">
                              {msg.authorName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          {msg.authorRole === 'HOST' && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-[#F43F5E] text-[9px] font-bold">
                              المضيف
                            </span>
                          )}
                          {msg.authorRole === 'VIP' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-[#FBBF24] text-[9px] font-bold">
                              VIP
                            </span>
                          )}
                          <span className="font-semibold text-[#0F172A] dark:text-white truncate">{msg.authorName}</span>
                        </div>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
                          {formatRelativeTimeAr(msg.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-200 leading-relaxed break-words">{msg.body}</p>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={handleSendChat}
              className="p-3 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#09090B] flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={400}
                placeholder="اسأل عن هذه الفرصة..."
                className="flex-1 rounded-xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 focus:border-[#0055FF] focus:outline-none px-3 py-2 text-xs text-[#0F172A] dark:text-white placeholder-slate-400 dark:placeholder-slate-500"
              />
              <button
                type="submit"
                disabled={sendingChat || !chatInput.trim()}
                className="px-3 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>إرسال</span>
              </button>
            </form>
          </aside>
        </div>
      </div>
    </div>
  );
};
