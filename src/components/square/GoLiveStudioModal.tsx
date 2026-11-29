import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  MonitorUp,
  Radio,
  SlidersHorizontal,
  Video,
  X,
  AlertTriangle,
} from 'lucide-react';
import { Room } from 'livekit-client';
import {
  buildSquareHeaders,
  SquarePinnedSignal,
  SquareStream,
} from './squareTypes';
import { Square007Logo } from '../BrandIcons';

export interface ActiveBroadcastSession {
  stream: SquareStream;
  mediaStream: MediaStream | null;
  livekitRoom: Room | null;
  micEnabled: boolean;
  camEnabled: boolean;
  screenEnabled: boolean;
}

interface GoLiveStudioModalProps {
  isOpen: boolean;
  token?: string | null;
  defaultHostName: string;
  onClose: () => void;
  onBroadcastStarted: (session: ActiveBroadcastSession) => void;
}

const ASSET_TAG_OPTIONS = ['$XAUUSD', '$BTCUSDT', '$EURUSD', '$ETHUSDT', '$SOLUSDT'];

export const GoLiveStudioModal: React.FC<GoLiveStudioModalProps> = ({
  isOpen,
  token,
  defaultHostName,
  onClose,
  onBroadcastStarted,
}) => {
  const [title, setTitle] = useState('غرفة الشارت المباشرة: قراءة السيولة والمستويات الرئيسية');
  const [assetTag, setAssetTag] = useState('$XAUUSD');
  const [customAsset, setCustomAsset] = useState('');
  const [hostName, setHostName] = useState(defaultHostName);

  const [pinInitialSignal, setPinInitialSignal] = useState(false);
  const [sigDirection, setSigDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [sigEntry, setSigEntry] = useState('');
  const [sigTp, setSigTp] = useState('');
  const [sigSl, setSigSl] = useState('');

  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(false);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isLaunching, setIsLaunching] = useState(false);

  const [livekitConfigured, setLivekitConfigured] = useState(false);
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const transferredToRoomRef = useRef(false);

  const stopTracks = useCallback((stream: MediaStream | null) => {
    if (!stream) return;
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // ignore stop error
      }
    });
  }, []);

  useEffect(() => {
    setHostName(defaultHostName);
  }, [defaultHostName]);

  useEffect(() => {
    if (!isOpen) return;
    transferredToRoomRef.current = false;
    setMediaError(null);
    setSubmitError(null);

    let cancelled = false;
    fetch('/api/square/livekit-config')
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data?.success) {
          setLivekitConfigured(Boolean(data.configured));
        }
      })
      .catch(() => {
        // local WebRTC preview fallback remains active
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    previewStreamRef.current = previewStream;
    if (videoRef.current) {
      videoRef.current.srcObject = previewStream;
    }
  }, [previewStream]);

  useEffect(() => {
    if (!isOpen && !transferredToRoomRef.current && previewStreamRef.current) {
      stopTracks(previewStreamRef.current);
      setPreviewStream(null);
      setCamEnabled(false);
      setScreenEnabled(false);
    }
  }, [isOpen, stopTracks]);

  useEffect(() => {
    return () => {
      if (!transferredToRoomRef.current && previewStreamRef.current) {
        stopTracks(previewStreamRef.current);
      }
    };
  }, [stopTracks]);

  const explainMediaError = (err: unknown, source: 'screen' | 'camera' | 'mic'): string => {
    const name = err instanceof DOMException ? err.name : '';
    const srcLabel = source === 'screen' ? 'مشاركة الشاشة' : source === 'camera' ? 'الكاميرا' : 'الميكروفون';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return source === 'screen'
        ? 'تم رفض إذن مشاركة الشاشة أو حظره من المتصفح. يمكنك المحاولة مجدداً أو البث بوضع المكتب الصوتي والصفقات.'
        : 'تم رفض إذن الكاميرا أو الميكروفون. اسمح بالوصول من إعدادات المتصفح أو ابدأ البث بدون وسائط.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return `لم يتم العثور على جهاز ${srcLabel}. يمكنك مع ذلك بدء جلسة بث مباشر مع الدردشة وتثبيت الصفقات.`;
    }
    return `تعذّر تشغيل معاينة ${srcLabel} (${err instanceof Error ? err.message : 'الجهاز غير متاح'}).`;
  };

  const handleToggleScreenShare = async () => {
    setMediaError(null);
    if (screenEnabled && previewStream) {
      stopTracks(previewStream);
      setPreviewStream(null);
      setScreenEnabled(false);
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaError('مشاركة الشاشة غير مدعومة في هذا المتصفح.');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: false,
      });

      if (micEnabled && navigator.mediaDevices?.getUserMedia) {
        try {
          const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          audioStream.getAudioTracks().forEach((track) => displayStream.addTrack(track));
        } catch {
          setMicEnabled(false);
        }
      }

      const [videoTrack] = displayStream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => {
          setScreenEnabled(false);
          setPreviewStream((curr) => {
            if (curr === displayStream) return null;
            return curr;
          });
        };
      }

      stopTracks(previewStream);
      setPreviewStream(displayStream);
      setScreenEnabled(true);
      setCamEnabled(false);
    } catch (err) {
      setMediaError(explainMediaError(err, 'screen'));
    }
  };

  const handleToggleCamera = async () => {
    setMediaError(null);
    if (camEnabled && previewStream) {
      stopTracks(previewStream);
      setPreviewStream(null);
      setCamEnabled(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError('الوصول إلى الكاميرا غير مدعوم في هذا المتصفح.');
      return;
    }

    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: micEnabled,
      });
      stopTracks(previewStream);
      setPreviewStream(camStream);
      setCamEnabled(true);
      setScreenEnabled(false);
    } catch (err) {
      setMediaError(explainMediaError(err, 'camera'));
    }
  };

  const handleToggleMic = async () => {
    setMediaError(null);
    const nextMic = !micEnabled;
    if (previewStream) {
      const audioTracks = previewStream.getAudioTracks();
      if (audioTracks.length > 0) {
        audioTracks.forEach((t) => {
          t.enabled = nextMic;
        });
        setMicEnabled(nextMic);
        return;
      }
      if (nextMic && navigator.mediaDevices?.getUserMedia) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          micStream.getAudioTracks().forEach((t) => previewStream.addTrack(t));
          setMicEnabled(true);
          return;
        } catch (err) {
          setMediaError(explainMediaError(err, 'mic'));
          setMicEnabled(false);
          return;
        }
      }
    }
    setMicEnabled(nextMic);
  };

  const handleStartLive = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const cleanTitle = title.trim();
    if (cleanTitle.length < 3) {
      setSubmitError('يرجى إدخال عنوان للبث المباشر (3 أحرف على الأقل).');
      return;
    }

    const chosenTag = (customAsset.trim() || assetTag).toUpperCase();
    const normalizedTag = chosenTag.startsWith('$') ? chosenTag : `$${chosenTag}`;

    let pinnedSignal: SquarePinnedSignal | null = null;
    if (pinInitialSignal) {
      if (!sigEntry.trim() || !sigTp.trim() || !sigSl.trim()) {
        setSubmitError('أكمل حقول الدخول والهدف والوقف للصفقة المثبتة أو قم بإلغائها.');
        return;
      }
      pinnedSignal = {
        pair: normalizedTag.replace(/^\$/, ''),
        direction: sigDirection,
        entry: sigEntry.trim(),
        tp: sigTp.trim(),
        sl: sigSl.trim(),
        updatedAt: Date.now(),
      };
    }

    setIsLaunching(true);
    try {
      let lkRoom: Room | null = null;
      let mode: 'livekit' | 'webrtc-local' = 'webrtc-local';

      try {
        const lkRes = await fetch('/api/square/livekit-token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...buildSquareHeaders(token),
          },
          body: JSON.stringify({
            roomName: `007-square-${Date.now()}`,
          }),
        });
        const lkData = await lkRes.json();
        if (lkData?.configured && lkData?.livekitUrl && lkData?.token) {
          try {
            const room = new Room({ adaptiveStream: true, dynacast: true });
            await room.connect(lkData.livekitUrl, lkData.token);
            if (micEnabled) await room.localParticipant.setMicrophoneEnabled(true);
            if (camEnabled) await room.localParticipant.setCameraEnabled(true);
            if (screenEnabled) await room.localParticipant.setScreenShareEnabled(true);
            lkRoom = room;
            mode = 'livekit';
          } catch {
            // Fall back cleanly to local WebRTC preview if LiveKit server rejects sandbox token
            mode = 'webrtc-local';
          }
        }
      } catch {
        mode = 'webrtc-local';
      }

      const res = await fetch('/api/square/streams', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildSquareHeaders(token),
        },
        body: JSON.stringify({
          title: cleanTitle,
          assetTag: normalizedTag,
          mode,
          hostName: hostName.trim() || defaultHostName,
          pinnedSignal,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.stream) {
        if (lkRoom) await lkRoom.disconnect();
        setSubmitError(data?.error || 'تعذّر بدء غرفة البث المباشر.');
        setIsLaunching(false);
        return;
      }

      transferredToRoomRef.current = true;
      onBroadcastStarted({
        stream: data.stream as SquareStream,
        mediaStream: previewStreamRef.current,
        livekitRoom: lkRoom,
        micEnabled,
        camEnabled,
        screenEnabled,
      });
    } catch {
      setSubmitError('حدث خطأ في الشبكة أثناء تهيئة غرفة البث.');
    } finally {
      setIsLaunching(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      dir="rtl"
      lang="ar"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 dark:bg-black/80 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 text-[#0F172A] dark:text-white shadow-2xl overflow-hidden my-auto">
        {/* Studio Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-3 bg-slate-50 dark:bg-[#09090B]">
          <div className="flex items-center gap-2.5">
            <Square007Logo size="sm" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-white">
                007 سكوير · استوديو البث المباشر
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                {livekitConfigured
                  ? 'تم ربط خادم LiveKit Cloud · البث المباشر جاهز'
                  : 'معاينة WebRTC المحلية لمشاركة الشاشة والكاميرا نشطة'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الاستوديو"
            className="p-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white hover:border-[#0055FF]/50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleStartLive} className="p-5 space-y-4">
          {/* WebRTC Preview Stage */}
          <div className="relative aspect-video w-full rounded-xl bg-[#09090B] border border-slate-200 dark:border-white/10 overflow-hidden flex items-center justify-center">
            {previewStream ? (
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-contain bg-black"
              />
            ) : (
              <div className="text-center px-6 space-y-2">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-[#121216] border border-white/10 flex items-center justify-center text-[#F59E0B]">
                  <MonitorUp className="w-6 h-6" />
                </div>
                <div className="text-sm font-semibold text-white">
                  معاينة شاشة الشارت (TradingView / MT5) أو الكاميرا
                </div>
                <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
                  اضغط على مشاركة الشاشة لبث التحليلات مباشرة، أو فعّل الكاميرا، أو ابدأ البث الصوتي فوراً مع الدردشة وتثبيت الصفقات.
                </p>
              </div>
            )}

            <div className="absolute top-3 right-3 flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-black/75 border border-white/10 text-[10px] font-mono font-bold text-[#F59E0B]">
                {livekitConfigured ? 'LIVEKIT جاهز' : 'معاينة WEBRTC'}
              </span>
              {screenEnabled && (
                <span className="px-2 py-0.5 rounded bg-[#10B981]/20 border border-[#10B981]/40 text-[10px] font-bold text-[#10B981]">
                  الشاشة نشطة
                </span>
              )}
              {camEnabled && (
                <span className="px-2 py-0.5 rounded bg-[#10B981]/20 border border-[#10B981]/40 text-[10px] font-bold text-[#10B981]">
                  الكاميرا مفعّلة
                </span>
              )}
            </div>
          </div>

          {/* Media Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 rounded-xl p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleScreenShare}
                className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  screenEnabled
                    ? 'bg-[#10B981] text-white'
                    : 'bg-white dark:bg-[#121216] hover:bg-slate-100 dark:hover:bg-white/10 text-[#0F172A] dark:text-white border border-slate-200 dark:border-white/10'
                }`}
              >
                <MonitorUp className="w-3.5 h-3.5" />
                <span>{screenEnabled ? 'إيقاف مشاركة الشاشة' : 'مشاركة شاشة الشارت'}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleCamera}
                className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  camEnabled
                    ? 'bg-[#0055FF] text-white'
                    : 'bg-white dark:bg-[#121216] hover:bg-slate-100 dark:hover:bg-white/10 text-[#0F172A] dark:text-white border border-slate-200 dark:border-white/10'
                }`}
              >
                {camEnabled ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
                <span>{camEnabled ? 'الكاميرا مفعّلة' : 'تفعيل الكاميرا'}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleMic}
                className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  micEnabled
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-[#10B981] border border-emerald-500/35'
                    : 'bg-rose-500/10 text-rose-700 dark:text-[#F43F5E] border border-rose-500/35'
                }`}
              >
                {micEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                <span>{micEnabled ? 'الميكروفون نشط' : 'الميكروفون مكتوم'}</span>
              </button>
            </div>

            <span dir="ltr" className="text-[11px] text-slate-500 dark:text-[#94A3B8] flex items-center gap-1">
              <Video className="w-3.5 h-3.5 text-[#0055FF]" />
              <span>720p WebRTC</span>
            </span>
          </div>

          {mediaError && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-700 dark:text-[#FBBF24] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{mediaError}</span>
            </div>
          )}

          {/* Stream Metadata Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                عنوان البث المباشر
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                placeholder="مثال: تحليل سيولة الذهب $XAUUSD مع افتتاح نيويورك"
                className="w-full rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 focus:border-[#0055FF] focus:outline-none px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                اسم المحلل المضيف
              </label>
              <input
                type="text"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                maxLength={40}
                className="w-full rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 focus:border-[#0055FF] focus:outline-none px-3.5 py-2 text-sm text-[#0F172A] dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                الأصل الرئيسي للبث
              </label>
              <div className="flex items-center gap-2">
                <select
                  dir="ltr"
                  value={assetTag}
                  onChange={(e) => {
                    setAssetTag(e.target.value);
                    setCustomAsset('');
                  }}
                  className="flex-1 rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 focus:border-[#0055FF] focus:outline-none px-3 py-2 text-sm text-[#0F172A] dark:text-white font-mono"
                >
                  {ASSET_TAG_OPTIONS.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  dir="ltr"
                  value={customAsset}
                  onChange={(e) => setCustomAsset(e.target.value)}
                  placeholder="$PAIR مخصص"
                  className="w-28 rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 focus:border-[#0055FF] focus:outline-none px-2.5 py-2 text-xs text-[#0F172A] dark:text-white font-mono"
                />
              </div>
            </div>
          </div>

          {/* Optional Initial Pinned Signal */}
          <div className="rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setPinInitialSignal((prev) => !prev)}
                className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#0055FF] cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#0055FF]" />
                <span>تثبيت صفقة مبدئية أثناء البث المباشر</span>
              </button>
              <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                {pinInitialSignal ? 'مفعّل' : 'اختياري'}
              </span>
            </div>

            {pinInitialSignal && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSigDirection('LONG')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      sigDirection === 'LONG'
                        ? 'bg-[#10B981] text-white'
                        : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-[#94A3B8]'
                    }`}
                  >
                    شراء
                  </button>
                  <button
                    type="button"
                    onClick={() => setSigDirection('SHORT')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      sigDirection === 'SHORT'
                        ? 'bg-[#F43F5E] text-white'
                        : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-[#94A3B8]'
                    }`}
                  >
                    بيع
                  </button>
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={sigEntry}
                  onChange={(e) => setSigEntry(e.target.value)}
                  placeholder="الدخول"
                  className="rounded-lg bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-white font-mono"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={sigTp}
                  onChange={(e) => setSigTp(e.target.value)}
                  placeholder="الهدف (TP)"
                  className="rounded-lg bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-emerald-600 dark:text-[#10B981] font-mono"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={sigSl}
                  onChange={(e) => setSigSl(e.target.value)}
                  placeholder="الوقف (SL)"
                  className="rounded-lg bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-rose-600 dark:text-[#F43F5E] font-mono"
                />
              </div>
            )}
          </div>

          {submitError && (
            <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-600 dark:text-[#F43F5E]">
              {submitError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isLaunching}
              className="px-5 py-2.5 rounded-xl bg-[#F43F5E] hover:bg-[#E11D48] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Radio className="w-4 h-4" />
              <span>{isLaunching ? 'جاري فتح الغرفة...' : 'بدء البث المباشر'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
