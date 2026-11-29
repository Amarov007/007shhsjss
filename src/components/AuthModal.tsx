import React, { useEffect, useState } from 'react';
import { ExternalLink, Loader2, Lock, Send, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  buildTelegramBotUrl,
  getTelegramInitDataRaw,
  getTelegramUserProfile,
  triggerTelegramLink,
} from '../services/telegramBridge';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';
import { SupportButton } from './BingxCtaButton';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

type AuthMode = 'login' | 'register' | 'telegram';

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onNotify }) => {
  const {
    login,
    register,
    loginWithTelegram,
    pendingReferral,
    platformConfig,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [telegramHandle, setTelegramHandle] = useState('');
  const [referralCodeInput, setReferralCodeInput] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);

  const detectedTgUser = isOpen ? getTelegramUserProfile() : null;
  const hasSignedInitData = isOpen ? Boolean(getTelegramInitDataRaw()) : false;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    if (pendingReferral?.code && !referralCodeInput) {
      setReferralCodeInput(pendingReferral.code);
      setMode('register');
    }
    const tgUser = getTelegramUserProfile();
    if (tgUser?.username && !telegramHandle) {
      setTelegramHandle(`@${tgUser.username}`);
    }
    if (tgUser?.first_name && !name) {
      setName([tgUser.first_name, tgUser.last_name].filter(Boolean).join(' '));
    }
  }, [isOpen, pendingReferral]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setShowForgotHelp(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');

    if (mode === 'login') {
      setIsSubmitting(true);
      try {
        const res = await login(email, password);
        if (res.success) {
          onNotify('تم تسجيل الدخول إلى Alliance-strategy.');
          onClose();
        } else {
          setError(res.error ?? 'تعذر تسجيل الدخول.');
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (mode === 'register') {
      if (name.trim().length < 2) {
        setError('يرجى إدخال الاسم الكامل.');
        return;
      }
      if (password.length < 8) {
        setError('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.');
        return;
      }
      setIsSubmitting(true);
      try {
        const res = await register({
          name,
          email,
          password,
          telegramHandle,
          referralCodeInput,
        });
        if (res.success) {
          onNotify('تم إنشاء حسابك في Alliance-strategy بنجاح.');
          onClose();
        } else {
          setError(res.error ?? 'تعذر إنشاء الحساب.');
        }
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const handleMiniAppTelegramLogin = async () => {
    if (isSubmitting) return;
    setError('');
    setIsSubmitting(true);
    try {
      const res = await loginWithTelegram({
        referralCodeInput,
      });
      if (res.success) {
        onNotify(
          res.isNew ? 'تم التسجيل السريع عبر تيليغرام بنجاح.' : 'مرحباً بعودتك عبر تيليغرام.'
        );
        onClose();
      } else {
        setError(res.error ?? 'تعذر التحقق من توقيع جلسة تيليغرام.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const botUrl = buildTelegramBotUrl(platformConfig.telegramBotUsername);

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-7 overflow-hidden max-h-[92vh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="absolute top-4 left-4 p-2 rounded-xl text-slate-500 hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mb-5">
          <div
            dir="ltr"
            className="text-sm font-bold tracking-tight text-[#0F172A] dark:text-white font-display mb-2 text-right"
          >
            Alliance<span className="text-[#0055FF]">-</span>strategy
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] dark:text-white font-display">
            {mode === 'login'
              ? 'تسجيل الدخول إلى Alliance-strategy'
              : mode === 'register'
              ? 'إنشاء حساب جديد'
              : 'الدخول الآمن عبر تيليغرام'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
            {mode === 'login'
              ? 'سجّل الدخول عبر الخادم لإدارة محفظتك وتوصيات عملات الميم والـ VIP.'
              : mode === 'register'
              ? 'أنشئ حساباً مشفراً بكلمة مرور من 8 أحرف على الأقل.'
              : 'يتم قبول هوية تيليغرام حصرياً عبر التوقيع الرقمي الرسمي لـ Telegram Mini App.'}
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 mb-5">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              mode === 'login' ? 'bg-[#0055FF] text-white' : 'text-slate-600 dark:text-[#94A3B8]'
            }`}
          >
            دخول
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-[#0055FF] text-white'
                : 'text-slate-600 dark:text-[#94A3B8]'
            }`}
          >
            حساب جديد
          </button>
          <button
            type="button"
            onClick={() => switchMode('telegram')}
            className={`py-2 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 cursor-pointer ${
              mode === 'telegram'
                ? 'bg-[#0055FF] text-white'
                : 'text-slate-600 dark:text-[#94A3B8]'
            }`}
          >
            <Send className="w-3 h-3" />
            <span>تيليغرام</span>
          </button>
        </div>

        {mode === 'telegram' ? (
          <div className="space-y-4">
            {detectedTgUser && hasSignedInitData ? (
              <div className="rounded-xl bg-[#0055FF]/8 border border-[#0055FF]/30 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0055FF]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>تم التحقق من جلسة Telegram Mini App الموقعة</span>
                </div>
                <div className="text-xs text-[#0F172A] dark:text-white">
                  الحساب:{' '}
                  <strong className="font-mono-num" dir="ltr">
                    {detectedTgUser.username
                      ? `@${detectedTgUser.username}`
                      : `ID #${detectedTgUser.id}`}
                  </strong>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                    كود الإحالة (اختياري)
                  </label>
                  <input
                    type="text"
                    value={referralCodeInput}
                    onChange={(e) => setReferralCodeInput(e.target.value.toUpperCase())}
                    placeholder="مثال: AL-8X2K"
                    dir="ltr"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                  />
                </div>

                {error && <p className="text-xs text-[#EF4444]">{error}</p>}

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleMiniAppTelegramLogin}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>متابعة الدخول الآمن عبر تيليغرام</span>
                </button>
              </div>
            ) : (
              <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed">
                    <div className="font-bold text-[#0F172A] dark:text-white">
                      حماية الهوية الموقّعة (HMAC initData)
                    </div>
                    <p>
                      لحماية حسابك من انتحال المعرفات، لا يقبل الخادم إدخال معرف تيليغرام يدوياً لتسجيل الدخول. افتح المنصة من داخل بوت تيليغرام الرسمي أو استخدم البريد الإلكتروني وكلمة المرور.
                    </p>
                  </div>
                </div>

                <a
                  href={botUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (triggerTelegramLink(botUrl)) e.preventDefault();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>فتح البوت (@{platformConfig.telegramBotUsername})</span>
                </a>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                  الاسم الكامل
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="الاسم الكامل"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                البريد الإلكتروني
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                dir="ltr"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8]">
                  كلمة المرور {mode === 'register' && '(8 أحرف على الأقل)'}
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => setShowForgotHelp((prev) => !prev)}
                    className="text-[11px] font-semibold text-[#0055FF] hover:underline cursor-pointer"
                  >
                    نسيت كلمة المرور؟
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                minLength={mode === 'register' ? 8 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                dir="ltr"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
              />
              {mode === 'register' && <PasswordStrengthMeter password={password} />}
            </div>

            {mode === 'login' && showForgotHelp && (
              <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3 space-y-2 text-xs text-slate-600 dark:text-[#94A3B8]">
                <p>
                  تم إيقاف إعادة التعيين المحلية لحماية الحسابات. لإصدار كلمة مرور مؤقتة من الخادم، تواصل مع إدارة المنصة مع تزويدهم ببريدك المسجل.
                </p>
                <SupportButton variant="full" />
              </div>
            )}

            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                    معرف تيليغرام (اختياري)
                  </label>
                  <input
                    type="text"
                    value={telegramHandle}
                    onChange={(e) => setTelegramHandle(e.target.value)}
                    placeholder="@username"
                    dir="ltr"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8]">
                      كود الإحالة (اختياري)
                    </label>
                    {pendingReferral && (
                      <span className="text-[10px] font-semibold text-[#10B981]">
                        {pendingReferral.source === 'telegram'
                          ? 'مرتبط عبر تيليغرام Mini App'
                          : 'مرتبط عبر رابط إحالة'}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={referralCodeInput}
                    onChange={(e) => setReferralCodeInput(e.target.value.toUpperCase())}
                    placeholder="مثال: AL-8X2K"
                    dir="ltr"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                  />
                </div>
              </>
            )}

            {error && <p className="text-xs text-[#EF4444]">{error}</p>}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-60 text-white text-sm font-semibold transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
