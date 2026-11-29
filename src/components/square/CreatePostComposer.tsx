import React, { useMemo, useRef, useState } from 'react';
import {
  ImagePlus,
  Send,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Minus,
  X,
} from 'lucide-react';
import { resolveSquareAssetUrl } from './squareAssets';
import { SquarePinnedSignal, SquareSentiment } from './squareTypes';

interface CreatePostComposerProps {
  authorDisplayName: string;
  authorAvatar?: string;
  isSubmitting: boolean;
  onPublish: (payload: {
    body: string;
    sentiment: SquareSentiment;
    imageUrl: string | null;
    signal: SquarePinnedSignal | null;
  }) => Promise<boolean>;
  onError: (msg: string) => void;
}

const QUICK_CASHTAGS = ['$XAUUSD', '$BTCUSDT', '$ETHUSDT', '$EURUSD', '$SOLUSDT'];
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);
const MAX_IMAGE_BYTES = 1_100_000;

export const CreatePostComposer: React.FC<CreatePostComposerProps> = ({
  authorDisplayName,
  authorAvatar,
  isSubmitting,
  onPublish,
  onError,
}) => {
  const [body, setBody] = useState('');
  const [sentiment, setSentiment] = useState<SquareSentiment>('BULLISH');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>('');
  const [attachSignal, setAttachSignal] = useState(false);
  const [pair, setPair] = useState('XAUUSD');
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [entry, setEntry] = useState('');
  const [tp, setTp] = useState('');
  const [sl, setSl] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const detectedCashtags = useMemo(() => {
    const matches = body.match(/\$[A-Za-z][A-Za-z0-9]{1,14}/g) ?? [];
    return Array.from(new Set(matches.map((t) => t.toUpperCase()))).slice(0, 6);
  }, [body]);

  const handleInsertCashtag = (tag: string) => {
    const trimmed = body.trimEnd();
    const next = trimmed ? `${trimmed} ${tag} ` : `${tag} `;
    setBody(next);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      onError('يرجى رفع صورة شارت بصيغة PNG أو JPG أو WEBP أو GIF.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      onError('يجب ألا يتجاوز حجم صورة الشارت 1.1 ميغابايت.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
        setImageName(file.name);
      }
    };
    reader.onerror = () => {
      onError('تعذّر قراءة صورة الشارت المختارة.');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedBody = body.trim();
    if (trimmedBody.length < 3) {
      onError('اكتب 3 أحرف على الأقل من تحليلك قبل النشر.');
      return;
    }

    let signalPayload: SquarePinnedSignal | null = null;
    if (attachSignal) {
      const cleanPair = pair.trim().toUpperCase().replace(/^\$/, '');
      if (!cleanPair || !entry.trim() || !tp.trim() || !sl.trim()) {
        onError('أكمل حقول الزوج والدخول والهدف والوقف أو أوقف خيار إرفاق صفقة.');
        return;
      }
      signalPayload = {
        pair: cleanPair,
        direction,
        entry: entry.trim(),
        tp: tp.trim(),
        sl: sl.trim(),
        updatedAt: Date.now(),
      };
    }

    const ok = await onPublish({
      body: trimmedBody,
      sentiment,
      imageUrl: imageDataUrl,
      signal: signalPayload,
    });

    if (ok) {
      setBody('');
      setSentiment('BULLISH');
      setImageDataUrl(null);
      setImageName('');
      setAttachSignal(false);
      setEntry('');
      setTp('');
      setSl('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-none p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {resolveSquareAssetUrl(authorAvatar) ? (
            <img
              src={resolveSquareAssetUrl(authorAvatar)!}
              alt={authorDisplayName}
              className="w-9 h-9 rounded-full object-cover border border-[#0055FF]/35 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-[#0055FF]/12 border border-[#0055FF]/30 text-[#0055FF] font-bold text-xs flex items-center justify-center shrink-0">
              {authorDisplayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#0F172A] dark:text-white truncate">
              شارك تحليلك باسم <span className="text-[#0055FF] dark:text-[#60A5FA]">{authorDisplayName}</span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
              استخدم وسوم $ مثل $XAUUSD أو $BTCUSDT للإشارة إلى الأسواق
            </div>
          </div>
        </div>

        {/* Sentiment Selector */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#09090B] p-1 rounded-xl border border-slate-200 dark:border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => setSentiment('BULLISH')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
              sentiment === 'BULLISH'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#10B981] border border-emerald-500/35'
                : 'text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white border border-transparent'
            }`}
          >
            <TrendingUp className="w-3 h-3" />
            <span>صاعد</span>
          </button>
          <button
            type="button"
            onClick={() => setSentiment('BEARISH')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
              sentiment === 'BEARISH'
                ? 'bg-rose-500/15 text-rose-700 dark:text-[#F43F5E] border border-rose-500/35'
                : 'text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white border border-transparent'
            }`}
          >
            <TrendingDown className="w-3 h-3" />
            <span>هابط</span>
          </button>
          <button
            type="button"
            onClick={() => setSentiment('NEUTRAL')}
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
              sentiment === 'NEUTRAL'
                ? 'bg-white dark:bg-white/10 text-[#0F172A] dark:text-white border border-slate-200 dark:border-white/20 shadow-xs'
                : 'text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white border border-transparent'
            }`}
          >
            <Minus className="w-3 h-3" />
            <span>محايد</span>
          </button>
        </div>
      </div>

      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={1400}
        rows={3}
        placeholder="شارك قراءتك للشارت ومناطق السيولة والمستويات السعرية... مثال: $XAUUSD يستعيد دعم 2642 على فريم الساعة."
        className="w-full rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 focus:border-[#0055FF] focus:outline-none px-3.5 py-3 text-sm text-[#0F172A] dark:text-white placeholder-slate-400 dark:placeholder-slate-500 resize-y"
      />

      {/* Quick Cashtag Helpers + Live Tag Detection */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
          {QUICK_CASHTAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => handleInsertCashtag(tag)}
              className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.04] hover:bg-[#0055FF]/12 border border-slate-200 dark:border-white/10 hover:border-[#0055FF]/40 text-[11px] font-mono font-medium text-slate-700 dark:text-slate-200 hover:text-[#0055FF] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
            >
              {tag}
            </button>
          ))}
        </div>
        {detectedCashtags.length > 0 && (
          <div className="text-[11px] text-[#0055FF] dark:text-[#60A5FA] font-mono" dir="ltr">
            الوسوم: {detectedCashtags.join(' · ')}
          </div>
        )}
      </div>

      {/* Uploaded Chart Image Preview */}
      {imageDataUrl && (
        <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#09090B]">
          <img
            src={imageDataUrl}
            alt={imageName || 'معاينة صورة الشارت'}
            className="w-full max-h-64 object-cover"
          />
          <button
            type="button"
            onClick={() => {
              setImageDataUrl(null);
              setImageName('');
              if (fileInputRef.current) fileInputRef.current.value = '';
            }}
            aria-label="إزالة صورة الشارت"
            className="absolute top-2 left-2 p-1.5 rounded-lg bg-slate-900/80 border border-white/15 text-white hover:text-rose-400 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Attach Trade Signal Sub-form */}
      {attachSignal && (
        <div className="rounded-xl bg-slate-50 dark:bg-[#09090B] border border-[#0055FF]/30 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#0055FF] dark:text-[#60A5FA]">
              بطاقة صفقة مرفقة
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setDirection('LONG')}
                className={`px-2.5 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                  direction === 'LONG'
                    ? 'bg-[#10B981] text-white'
                    : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-[#94A3B8]'
                }`}
              >
                شراء LONG
              </button>
              <button
                type="button"
                onClick={() => setDirection('SHORT')}
                className={`px-2.5 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                  direction === 'SHORT'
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
              value={pair}
              onChange={(e) => setPair(e.target.value)}
              placeholder="الزوج (XAUUSD)"
              className="rounded-lg bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 focus:border-[#0055FF] focus:outline-none px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-white font-mono"
            />
            <input
              type="text"
              dir="ltr"
              value={entry}
              onChange={(e) => setEntry(e.target.value)}
              placeholder="الدخول (مثال: 2642.5)"
              className="rounded-lg bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 focus:border-[#0055FF] focus:outline-none px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-white font-mono"
            />
            <input
              type="text"
              dir="ltr"
              value={tp}
              onChange={(e) => setTp(e.target.value)}
              placeholder="الهدف (TP)"
              className="rounded-lg bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 focus:border-[#10B981] focus:outline-none px-2.5 py-1.5 text-xs text-emerald-600 dark:text-[#10B981] font-mono"
            />
            <input
              type="text"
              dir="ltr"
              value={sl}
              onChange={(e) => setSl(e.target.value)}
              placeholder="وقف الخسارة (SL)"
              className="rounded-lg bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 focus:border-[#F43F5E] focus:outline-none px-2.5 py-1.5 text-xs text-rose-600 dark:text-[#F43F5E] font-mono"
            />
          </div>
        </div>
      )}

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.04] hover:bg-slate-200/70 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <ImagePlus className="w-3.5 h-3.5 text-[#0055FF]" />
            <span>صورة الشارت</span>
          </button>

          <button
            type="button"
            onClick={() => setAttachSignal((prev) => !prev)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              attachSignal
                ? 'bg-[#0055FF]/12 border-[#0055FF]/40 text-[#0055FF] dark:text-[#60A5FA]'
                : 'bg-slate-100 dark:bg-white/[0.04] hover:bg-slate-200/70 dark:hover:bg-white/10 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>إرفاق صفقة</span>
          </button>
        </div>

        <button
          type="submit"
          disabled={isSubmitting || body.trim().length < 3}
          className="px-4 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{isSubmitting ? 'جاري النشر...' : 'نشر التحليل'}</span>
        </button>
      </div>
    </form>
  );
};
