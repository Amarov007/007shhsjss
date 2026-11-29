import React, { useEffect } from 'react';
import {
  Bell,
  BellRing,
  Check,
  CheckCheck,
  Crown,
  Loader2,
  Megaphone,
  Send,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { BroadcastNotification, BroadcastPriority } from '../types/trading';
import { useAuth } from '../context/AuthContext';
import { copyTextWithFallback } from '../utils/safeUrl';
import {
  buildTelegramBotUrl,
  triggerTelegramHaptic,
  triggerTelegramLink,
} from '../services/telegramBridge';

interface NotificationCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

function getPriorityStyle(priority: BroadcastPriority): {
  label: string;
  badgeClass: string;
  icon: React.ReactNode;
} {
  switch (priority) {
    case 'urgent':
      return {
        label: 'عاجل',
        badgeClass: 'bg-[#EF4444]/12 text-[#EF4444] border-[#EF4444]/30',
        icon: <Zap className="w-3.5 h-3.5" />,
      };
    case 'signal':
      return {
        label: 'تنبيه توصية',
        badgeClass: 'bg-[#10B981]/12 text-[#10B981] border-[#10B981]/30',
        icon: <Sparkles className="w-3.5 h-3.5" />,
      };
    case 'vip':
      return {
        label: 'خاص VIP',
        badgeClass: 'bg-[#F59E0B]/15 text-[#D97706] dark:text-[#F59E0B] border-[#F59E0B]/35',
        icon: <Crown className="w-3.5 h-3.5" />,
      };
    default:
      return {
        label: 'إعلان',
        badgeClass: 'bg-[#0055FF]/12 text-[#0055FF] border-[#0055FF]/30',
        icon: <Megaphone className="w-3.5 h-3.5" />,
      };
  }
}

function formatArabicTimeAgo(timestamp: number): string {
  const diffMin = Math.max(1, Math.floor((Date.now() - timestamp) / 60000));
  if (diffMin < 60) return `منذ ${diffMin} دقيقة`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `منذ ${diffH} ساعة`;
  return new Date(timestamp).toLocaleDateString('ar-EG');
}

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  isOpen,
  onClose,
  onNotify,
}) => {
  const {
    user,
    visibleBroadcasts,
    readBroadcastIds,
    unreadBroadcastCount,
    platformConfig,
    telegramBotStatus,
    generateTelegramLinkToken,
    markBroadcastRead,
    markAllBroadcastsRead,
  } = useAuth();
  const [linkingBot, setLinkingBot] = React.useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const readSet = new Set(readBroadcastIds);
  const botUsername = telegramBotStatus?.botUsername || platformConfig.telegramBotUsername;
  const botUrl = buildTelegramBotUrl(botUsername);
  const isBotFullyLinked = Boolean(telegramBotStatus?.link?.telegramChatId);

  const handleOpenItem = (item: BroadcastNotification) => {
    if (!readSet.has(item.id)) {
      triggerTelegramHaptic('light');
      markBroadcastRead(item.id);
    }
  };

  const handleQuickLinkBot = async () => {
    if (!user) {
      if (!triggerTelegramLink(botUrl)) {
        window.location.href = botUrl;
      }
      return;
    }
    if (linkingBot) return;
    setLinkingBot(true);
    try {
      const res = await generateTelegramLinkToken();
      if (!res.success || !res.deepLinkUrl) {
        onNotify(res.error ?? 'تعذر توليد رابط الربط حالياً.');
        return;
      }
      if (res.startCommand) {
        await copyTextWithFallback(res.startCommand);
      }
      triggerTelegramHaptic('success');
      onNotify('تم نسخ أمر الربط وتجهيز البوت — أرسل /start داخل المحادثة لإتمام الربط.');
      if (!triggerTelegramLink(res.deepLinkUrl)) {
        const anchor = document.createElement('a');
        anchor.href = res.deepLinkUrl;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.click();
      }
    } finally {
      setLinkingBot(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside
        aria-label="مركز الإشعارات والتنبيهات"
        className="relative z-10 w-full max-w-md h-full bg-white dark:bg-[#09090B] border-r border-slate-200 dark:border-white/10 flex flex-col overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0055FF]/12 text-[#0055FF] flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-white font-display">
                مركز الإشعارات وبوت تيليغرام
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                {unreadBroadcastCount > 0 ? (
                  <span>
                    لديك{' '}
                    <strong className="font-mono-num tabular-nums text-[#0055FF]">
                      {unreadBroadcastCount}
                    </strong>{' '}
                    إشعار غير مقروء
                  </span>
                ) : (
                  'جميع الإشعارات مقروءة'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الإشعارات"
            className="p-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Actions Bar */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#121216] flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={unreadBroadcastCount === 0}
            onClick={() => {
              triggerTelegramHaptic('success');
              markAllBroadcastsRead();
              onNotify('تم تحديد جميع الإشعارات كمقروءة.');
            }}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-[#0F172A] dark:text-white hover:border-[#0055FF] disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5 text-[#10B981]" />
            <span>تحديد الكل كمقروء</span>
          </button>

          {isBotFullyLinked ? (
            <a
              href={botUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                triggerTelegramHaptic('light');
                if (triggerTelegramLink(botUrl)) {
                  e.preventDefault();
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-[#10B981]/12 text-[#10B981] hover:bg-[#10B981] hover:text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Check className="w-3 h-3" />
              <span>البوت مرتبط · فتح</span>
            </a>
          ) : (
            <button
              type="button"
              disabled={linkingBot}
              onClick={handleQuickLinkBot}
              className="px-3 py-1.5 rounded-lg bg-[#0055FF]/10 hover:bg-[#0055FF] text-[#0055FF] hover:text-white disabled:opacity-60 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              {linkingBot ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Send className="w-3 h-3" />
              )}
              <span>{user ? 'ربط حسابي بالبوت' : 'فتح بوت تيليغرام'}</span>
            </button>
          )}
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {visibleBroadcasts.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#F8FAFC] dark:bg-[#121216] border border-slate-200 dark:border-white/10 mx-auto flex items-center justify-center text-slate-400">
                <Bell className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold text-[#0F172A] dark:text-white">
                لا توجد إشعارات مرسلة حالياً
              </div>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8] max-w-xs mx-auto leading-relaxed">
                ستظهر هنا تنبيهات الإدارة، إشعارات الفرص العاجلة، وتحديثات بوت تيليغرام فور إرسالها.
              </p>
            </div>
          ) : (
            visibleBroadcasts.map((item) => {
              const isUnread = !readSet.has(item.id);
              const style = getPriorityStyle(item.priority);
              return (
                <article
                  key={item.id}
                  onClick={() => handleOpenItem(item)}
                  className={`rounded-2xl border p-4 space-y-2.5 transition-colors cursor-pointer ${
                    isUnread
                      ? 'bg-[#0055FF]/[0.04] dark:bg-[#0055FF]/[0.08] border-[#0055FF]/40'
                      : 'bg-[#F8FAFC] dark:bg-[#121216] border-slate-200 dark:border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-bold ${style.badgeClass}`}
                      >
                        {style.icon}
                        <span>{style.label}</span>
                      </span>
                      {item.includeTelegramBot && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#0055FF]/10 text-[#0055FF] text-[10px] font-semibold">
                          <Send className="w-2.5 h-2.5" />
                          <span>بوت تيليغرام</span>
                        </span>
                      )}
                      {isUnread && (
                        <span className="px-2 py-0.5 rounded-md bg-[#0055FF] text-white text-[10px] font-bold">
                          جديد
                        </span>
                      )}
                    </div>

                    <span className="font-mono-num tabular-nums text-[10px] text-slate-400 shrink-0">
                      {formatArabicTimeAgo(item.createdAt)}
                    </span>
                  </div>

                  <h3 className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-white leading-snug">
                    {item.title}
                  </h3>

                  <p className="text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed whitespace-pre-line break-words">
                    {item.message}
                  </p>
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
