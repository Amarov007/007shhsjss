import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Camera,
  Check,
  Clock,
  Coins,
  Copy,
  Crown,
  ExternalLink,
  Gift,
  ImagePlus,
  KeyRound,
  Loader2,
  LogOut,
  PlusCircle,
  QrCode,
  RefreshCw,
  Save,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  Unlink,
  Users,
  Wallet,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useAuth } from '../context/AuthContext';
import { isValidUsdtTxId, isValidUsdtWalletAddress } from '../services/integrityGuard';
import { SlidingTabRail } from './SlidingTabRail';
import {
  buildTelegramBotUrl,
  buildTelegramMiniAppReferralLink,
  buildTelegramShareUrl,
  buildWebReferralLink,
  triggerTelegramHaptic,
  triggerTelegramLink,
} from '../services/telegramBridge';
import { copyTextWithFallback, getSafeHttpUrl } from '../utils/safeUrl';
import { BingxCtaButton, SupportButton } from './BingxCtaButton';
import { CopyValueButton } from './CopyValueButton';
import { NumericInput } from './NumericInput';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';
import { VipCrownedButton } from './VipCrownedButton';

interface ProfileViewProps {
  onOpenAuth: () => void;
  onGoToPaidSection: () => void;
  onNotify: (msg: string) => void;
}

type ProfileSectionTab = 'account' | 'wallet' | 'rewards' | 'referrals';

const ALLOWED_AVATAR_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);
const MAX_RAW_AVATAR_FILE_BYTES = 6 * 1024 * 1024;
const MAX_AVATAR_DATA_URL_LENGTH = 440_000;

async function processAvatarFileToDataUrl(file: File): Promise<string> {
  if (!ALLOWED_AVATAR_MIME_TYPES.has(file.type)) {
    throw new Error('يرجى اختيار صورة بصيغة PNG أو JPG أو WEBP أو GIF.');
  }
  if (file.size > MAX_RAW_AVATAR_FILE_BYTES) {
    throw new Error('حجم الصورة المختارة كبير جداً (الحد الأقصى 6 ميغابايت).');
  }

  const readAsDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('تعذر قراءة بيانات الصورة.'));
      };
      reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
      reader.readAsDataURL(blob);
    });

  // Preserve small animated GIFs directly if within server size limit
  if (file.type === 'image/gif') {
    const rawUrl = await readAsDataUrl(file);
    if (rawUrl.length <= MAX_AVATAR_DATA_URL_LENGTH) {
      return rawUrl;
    }
  }

  const rawUrl = await readAsDataUrl(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('ملف الصورة غير صالح أو تالف.'));
    image.src = rawUrl;
  });

  const targetSize = 256;
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  const side = Math.max(1, Math.min(srcWidth, srcHeight));
  const sx = Math.max(0, Math.floor((srcWidth - side) / 2));
  const sy = Math.max(0, Math.floor((srcHeight - side) / 2));

  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر معالجة الصورة في المتصفح.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

  const webp = canvas.toDataURL('image/webp', 0.86);
  const candidate =
    webp.startsWith('data:image/webp;base64,') && webp.length <= MAX_AVATAR_DATA_URL_LENGTH
      ? webp
      : canvas.toDataURL('image/jpeg', 0.86);

  if (candidate.length > MAX_AVATAR_DATA_URL_LENGTH) {
    return canvas.toDataURL('image/jpeg', 0.7);
  }
  return candidate;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  onOpenAuth,
  onGoToPaidSection,
  onNotify,
}) => {
  const {
    user,
    allUsers,
    payments,
    depositIntents,
    commissions,
    withdrawals,
    tasks,
    taskSubmissions,
    pointsLedger,
    platformConfig,
    depositWalletAddress,
    freeAccessStatus,
    isTelegramMiniApp,
    hasProAccess,
    hasVipAccess,
    telegramBotStatus,
    refreshTelegramBotStatus,
    generateTelegramLinkToken,
    updateTelegramBotPrefs,
    unlinkTelegramBot,
    updateProfile,
    changePassword,
    createDepositIntent,
    cancelDepositIntent,
    verifyWalletDeposit,
    submitWithdrawal,
    submitTaskCompletion,
    logout,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<ProfileSectionTab>('account');
  const [name, setName] = useState(user?.name ?? '');
  const [telegramHandle, setTelegramHandle] = useState(user?.telegramHandle ?? '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl ?? '');
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedType, setCopiedType] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showQrBox, setShowQrBox] = useState(false);
  const [qrMode, setQrMode] = useState<'tg' | 'web'>('tg');
  const [affiliateTab, setAffiliateTab] = useState<'referred' | 'commissions' | 'withdrawals'>(
    'referred'
  );
  const [rewardsTab, setRewardsTab] = useState<'tasks' | 'ledger'>('tasks');
  const [linkTokenInfo, setLinkTokenInfo] = useState<{
    token: string;
    startCommand: string;
    deepLinkUrl: string;
    expiresAt: number;
  } | null>(null);
  const [isGeneratingLink, setIsGeneratingLink] = useState(false);
  const [isRefreshingBot, setIsRefreshingBot] = useState(false);
  const [botAlertsEnabled, setBotAlertsEnabled] = useState<boolean>(true);
  const [botSignalPushEnabled, setBotSignalPushEnabled] = useState<boolean>(true);

  useEffect(() => {
    if (telegramBotStatus?.link) {
      setBotAlertsEnabled(telegramBotStatus.link.alertsEnabled);
      setBotSignalPushEnabled(telegramBotStatus.link.signalPushEnabled);
    }
  }, [telegramBotStatus]);

  // Security / Change Password
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [isUpdatingPwd, setIsUpdatingPwd] = useState(false);

  // Task Proof Inputs
  const [proofNotes, setProofNotes] = useState<Record<string, string>>({});
  const [taskError, setTaskError] = useState('');

  // USDT BEP20 2-Step Deposit Intent + Verification
  const [depositBaseAmount, setDepositBaseAmount] = useState<number>(59);
  const [isCreatingIntent, setIsCreatingIntent] = useState(false);
  const [topUpTxId, setTopUpTxId] = useState('');
  const [topUpError, setTopUpError] = useState('');
  const [topUpSuccessMsg, setTopUpSuccessMsg] = useState('');
  const [isVerifyingDeposit, setIsVerifyingDeposit] = useState(false);

  // BEP20 Withdrawal
  const [wdAmount, setWdAmount] = useState<number>(platformConfig.minWithdrawalUsd);
  const [wdWallet, setWdWallet] = useState('');
  const [wdError, setWdError] = useState('');
  const [isSubmittingWd, setIsSubmittingWd] = useState(false);

  useEffect(() => {
    setName(user?.name ?? '');
    setTelegramHandle(user?.telegramHandle ?? '');
    setAvatarUrl(user?.avatarUrl ?? '');
  }, [user]);

  useEffect(() => {
    setWdAmount(platformConfig.minWithdrawalUsd);
  }, [platformConfig.minWithdrawalUsd]);

  const referredUsers = useMemo(() => {
    if (!user) return [];
    return allUsers.filter(
      (u) =>
        u.id !== user.id &&
        (u.referredByUserId === user.id ||
          (u.referredByCode &&
            u.referredByCode.toUpperCase() === user.referralCode.toUpperCase()))
    );
  }, [allUsers, user]);

  const userCommissions = useMemo(() => {
    if (!user) return [];
    return commissions.filter((c) => c.referrerUserId === user.id);
  }, [commissions, user]);

  const userWithdrawals = useMemo(() => {
    if (!user) return [];
    return withdrawals.filter((w) => w.userId === user.id);
  }, [withdrawals, user]);

  const userSubmissionsByTaskId = useMemo(() => {
    const map: Record<string, (typeof taskSubmissions)[number]> = {};
    if (!user) return map;
    taskSubmissions
      .filter((s) => s.userId === user.id)
      .forEach((s) => {
        if (!map[s.taskId] || s.createdAt > map[s.taskId].createdAt) {
          map[s.taskId] = s;
        }
      });
    return map;
  }, [taskSubmissions, user]);

  const userPointsLedger = useMemo(() => {
    if (!user) return [];
    return pointsLedger.filter((entry) => entry.userId === user.id);
  }, [pointsLedger, user]);

  const activeTasks = useMemo(() => tasks.filter((t) => t.isActive), [tasks]);

  if (!user) {
    return (
      <section className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-8 sm:p-10 text-center max-w-lg mx-auto space-y-5">
        <h2 className="text-xl font-bold text-[#0F172A] dark:text-white font-display">
          حساب Alliance-strategy
        </h2>
        <p className="text-sm text-slate-600 dark:text-[#94A3B8]">
          سجّل الدخول لإدارة اشتراكك، شحن محفظة USDT، المهام والمكافآت، وربط بوت تيليغرام.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-5 py-2.5 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-semibold transition-all active:scale-[0.98] cursor-pointer"
          >
            تسجيل الدخول / إنشاء حساب
          </button>
          <SupportButton variant="full" />
        </div>
        <div className="pt-1 flex justify-center">
          <BingxCtaButton variant="button" />
        </div>
      </section>
    );
  }

  const userPayments = payments.filter((p) => p.userId === user.id);
  const webRefLink = buildWebReferralLink(user.referralCode);
  const tgMiniAppRefLink = buildTelegramMiniAppReferralLink(
    platformConfig.telegramBotUsername,
    user.referralCode
  );
  const tgShareHref = buildTelegramShareUrl(
    tgMiniAppRefLink,
    `انضم إلى Alliance-strategy عبر رابط الدعوة الخاص بي (${user.referralCode})`
  );

  const daysRemaining = hasProAccess
    ? user.subscriptionExpiresAt
      ? Math.max(0, Math.ceil((user.subscriptionExpiresAt - Date.now()) / (24 * 60 * 60 * 1000)))
      : 0
    : freeAccessStatus.daysRemaining;

  const planTitle =
    user.role === 'admin'
      ? 'مدير المنصة'
      : user.role === 'vip'
      ? 'الباقة المؤسسية VIP'
      : user.role === 'pro'
      ? 'باقة المحترف Pro'
      : 'الخطة المجانية';

  const bep20DepositAddress = depositWalletAddress || platformConfig.wallets.USDT_BEP20;
  const userHasPassword = Boolean(user.hasPassword);
  const botUrl = buildTelegramBotUrl(platformConfig.telegramBotUsername, user.referralCode);

  const convertedCount =
    new Set(userCommissions.map((c) => c.referredUserId)).size || userCommissions.length;
  const rewards = platformConfig.referralRewards;
  const tierInfo =
    convertedCount > rewards.tier2MaxCount
      ? {
          name: 'شريك نخبة',
          progressPct: 100,
          remaining: 0,
          nextName: 'أعلى مستوى',
        }
      : convertedCount > rewards.tier1MaxCount
      ? {
          name: 'شريك ذهبي',
          progressPct: Math.min(100, Math.round((convertedCount / (rewards.tier2MaxCount + 1)) * 100)),
          remaining: rewards.tier2MaxCount + 1 - convertedCount,
          nextName: 'شريك نخبة',
        }
      : {
          name: 'شريك فضي',
          progressPct: Math.min(100, Math.round((convertedCount / (rewards.tier1MaxCount + 1)) * 100)),
          remaining: rewards.tier1MaxCount + 1 - convertedCount,
          nextName: 'شريك ذهبي',
        };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isProcessingAvatar) return;
    setIsProcessingAvatar(true);
    try {
      const processed = await processAvatarFileToDataUrl(file);
      setAvatarUrl(processed);
      const res = await updateProfile({ avatarUrl: processed });
      if (res.success) {
        onNotify('تم تحديث صورتك الشخصية ومزامنتها في المنصة و007 سكوير.');
      } else {
        onNotify(res.error ?? 'تعذر حفظ الصورة الشخصية.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر رفع الصورة الشخصية.');
    } finally {
      setIsProcessingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (isSavingProfile || isProcessingAvatar) return;
    setIsSavingProfile(true);
    try {
      const res = await updateProfile({ avatarUrl: '' });
      if (res.success) {
        setAvatarUrl('');
        onNotify('تمت إزالة الصورة الشخصية والعودة للأحرف الافتراضية.');
      } else {
        onNotify(res.error ?? 'تعذر إزالة الصورة.');
      }
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingProfile) return;
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      onNotify('يرجى إدخال اسم ظاهر لا يقل عن حرفين.');
      return;
    }
    setIsSavingProfile(true);
    try {
      const res = await updateProfile({ name: cleanName, telegramHandle, avatarUrl });
      if (res.success) {
        onNotify('تم حفظ اسمك وصورتك ومزامنتها مع حسابك و007 سكوير بنجاح.');
      } else {
        onNotify(res.error ?? 'تعذر حفظ بيانات الحساب.');
      }
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpdatingPwd) return;
    setPwdError('');
    if (newPwd.length < 8) {
      setPwdError('يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError('كلمتا المرور غير متطابقتين.');
      return;
    }
    setIsUpdatingPwd(true);
    try {
      const res = await changePassword(currentPwd, newPwd);
      if (!res.success) {
        setPwdError(res.error ?? 'تعذر تحديث كلمة المرور.');
        return;
      }
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      onNotify('تم تحديث كلمة المرور وتجديد جلسة الأمان بنجاح.');
    } finally {
      setIsUpdatingPwd(false);
    }
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopy = async (value: string, type: string, message: string) => {
    const ok = await copyTextWithFallback(value);
    if (ok) {
      setCopiedType(type);
      onNotify(message);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedType(null), 1800);
    } else {
      onNotify('تعذر النسخ التلقائي — يرجى النسخ يدوياً.');
    }
  };

  const handleCreateDepositIntent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreatingIntent) return;
    setTopUpError('');
    setTopUpSuccessMsg('');
    if (!Number.isFinite(depositBaseAmount) || depositBaseAmount < 1) {
      setTopUpError('أدخل مبلغ إيداع صالح (1 USDT على الأقل).');
      return;
    }
    setIsCreatingIntent(true);
    try {
      const res = await createDepositIntent(depositBaseAmount);
      if (!res.success || !res.intent) {
        setTopUpError(res.error ?? 'تعذر إنشاء مبلغ الإيداع الفريد.');
        return;
      }
      onNotify(
        `تم حجز المبلغ الفريد $${res.intent.exactAmountUsd.toFixed(4)} USDT لمدة ساعتين.`
      );
    } finally {
      setIsCreatingIntent(false);
    }
  };

  const handleTopUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifyingDeposit) return;

    setTopUpError('');
    setTopUpSuccessMsg('');

    const cleanTx = topUpTxId.trim();
    if (!isValidUsdtTxId(cleanTx, 'USDT_BEP20')) {
      setTopUpError(
        'صيغة رقم المعاملة (BEP20 TxHash) غير صالحة — يجب أن تبدأ بـ 0x وتحتوي 64 رمزاً سداسياً.'
      );
      return;
    }

    setIsVerifyingDeposit(true);
    try {
      const res = await verifyWalletDeposit(cleanTx);
      if (!res.success) {
        setTopUpError(res.error ?? 'تعذر التحقق من المعاملة على شبكة BSC.');
        return;
      }
      setTopUpTxId('');
      const credited = typeof res.amountUsd === 'number' ? res.amountUsd : 0;
      const successText =
        res.message ||
        `تم التحقق الفوري من شبكة BSC وإضافة $${credited.toFixed(4)} USDT إلى رصيدك بنجاح.`;
      setTopUpSuccessMsg(successText);
      onNotify(successText);
    } finally {
      setIsVerifyingDeposit(false);
    }
  };

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingWd) return;
    setWdError('');
    if (!Number.isFinite(wdAmount) || wdAmount < platformConfig.minWithdrawalUsd) {
      setWdError(`الحد الأدنى لطلب السحب هو $${platformConfig.minWithdrawalUsd}.`);
      return;
    }
    if (!isValidUsdtWalletAddress(wdWallet.trim(), 'USDT_BEP20')) {
      setWdError('يرجى إدخال عنوان محفظة BEP20 صحيح يبدأ بـ 0x (42 رمزاً سداسياً).');
      return;
    }
    setIsSubmittingWd(true);
    try {
      const res = await submitWithdrawal({
        amountUsd: wdAmount,
        walletAddress: wdWallet.trim(),
      });
      if (!res.success) {
        setWdError(res.error ?? 'تعذر إرسال طلب السحب.');
        return;
      }
      setWdWallet('');
      onNotify('تم إرسال طلب السحب بنجاح وهو قيد المراجعة.');
    } finally {
      setIsSubmittingWd(false);
    }
  };

  const handleCompleteTask = (taskId: string) => {
    setTaskError('');
    const note = proofNotes[taskId]?.trim();
    const res = submitTaskCompletion(taskId, note);
    if (!res.success) {
      setTaskError(res.error ?? 'تعذر إرسال إتمام المهمة.');
      return;
    }
    setProofNotes((prev) => ({ ...prev, [taskId]: '' }));
    onNotify(
      res.instantCredited
        ? 'تم توثيق المهمة وإضافة النقاط بنجاح.'
        : 'تم إرسال طلب التحقق للإدارة بنجاح.'
    );
  };

  const statusColorClass =
    user.subscriptionStatus === 'active'
      ? 'text-[#10B981]'
      : user.subscriptionStatus === 'pending_verification'
      ? 'text-[#F59E0B]'
      : freeAccessStatus.isFreeExpired
      ? 'text-[#EF4444]'
      : 'text-[#0055FF]';

  const statusText =
    user.subscriptionStatus === 'active'
      ? 'نشطة ومفعّلة'
      : user.subscriptionStatus === 'pending_verification'
      ? 'قيد التحقق'
      : user.subscriptionStatus === 'rejected'
      ? 'مرفوضة'
      : freeAccessStatus.isFreeExpired
      ? 'منتهية'
      : 'خطة مجانية';

  const userInitial = (user.name || user.email || 'U').trim().charAt(0).toUpperCase();

  return (
    <section className="max-w-5xl mx-auto space-y-5">
      {/* Compact Account Header + 3 Key Metrics */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <input
              ref={avatarFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleAvatarSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => avatarFileInputRef.current?.click()}
              disabled={isProcessingAvatar}
              title="تغيير الصورة الشخصية"
              className="relative group w-12 h-12 rounded-2xl bg-[#0055FF]/12 text-[#0055FF] font-bold text-base flex items-center justify-center shrink-0 overflow-hidden border border-slate-200 dark:border-white/15 hover:border-[#0055FF] transition-colors cursor-pointer"
            >
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{userInitial}</span>
              )}
              <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                {isProcessingAvatar ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
              </span>
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-white font-display truncate">
                  {user.name}
                </h1>
                {hasVipAccess && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F59E0B]/15 text-[#F59E0B] text-[11px] font-bold">
                    <Crown className="w-3 h-3" />
                    <span>VIP</span>
                  </span>
                )}
                <span className="text-slate-300 dark:text-white/20" aria-hidden="true">
                  ·
                </span>
                <span className={`text-xs font-semibold ${statusColorClass}`}>
                  {planTitle} ({statusText})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate" dir="ltr">
                  {user.email}
                  {user.telegramHandle ? ` · ${user.telegramHandle}` : ''}
                  {isTelegramMiniApp ? ' · Telegram Mini App' : ''}
                </p>
                {user.uid && (
                  <button
                    type="button"
                    onClick={() => handleCopy(user.uid, 'uid', 'تم نسخ معرف UID الخاص بك.')}
                    title="نسخ معرف UID الفريد"
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 hover:border-[#0055FF]/50 text-[11px] font-mono-num tabular-nums text-[#0F172A] dark:text-white transition-colors cursor-pointer shrink-0"
                    dir="ltr"
                  >
                    <span className="text-slate-400 dark:text-[#94A3B8] font-semibold">UID</span>
                    <span className="font-bold text-[#0055FF] dark:text-[#60A5FA]">{user.uid}</span>
                    {copiedType === 'uid' ? (
                      <Check className="w-3 h-3 text-[#10B981]" />
                    ) : (
                      <Copy className="w-3 h-3 text-slate-400" />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <SupportButton variant="full" />
            <button
              type="button"
              onClick={() => {
                logout();
                onNotify('تم تسجيل الخروج.');
              }}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-white/10 text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>

        {/* Hairline-divided 3-KPI strip */}
        <div className="grid grid-cols-3 border-t border-slate-200 dark:border-white/10 divide-x divide-x-reverse divide-slate-200 dark:divide-white/10 bg-[#F8FAFC]/60 dark:bg-[#09090B]/50">
          <div className="px-4 py-3 text-center sm:text-right">
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">رصيد USDT</div>
            <div className="font-mono-num tabular-nums text-base sm:text-lg font-bold text-[#10B981] mt-0.5">
              ${user.walletBalanceUsd.toFixed(2)}
            </div>
          </div>
          <div className="px-4 py-3 text-center sm:text-right">
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">نقاط المكافآت</div>
            <div className="font-mono-num tabular-nums text-base sm:text-lg font-bold text-[#F59E0B] mt-0.5">
              {user.pointsBalance ?? 0} نقطة
            </div>
          </div>
          <div className="px-4 py-3 text-center sm:text-right">
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">المدة المتبقية</div>
            <div className="font-mono-num tabular-nums text-base sm:text-lg font-bold text-[#0055FF] mt-0.5">
              {daysRemaining} يوم
            </div>
          </div>
        </div>
      </div>

      {/* Clean Single-Line Section Tabs */}
      <SlidingTabRail
        items={[
          { id: 'account', label: 'الحساب والأمان', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          { id: 'wallet', label: 'المحفظة والشحن', icon: <Coins className="w-3.5 h-3.5" /> },
          { id: 'rewards', label: 'المهام والنقاط', icon: <Gift className="w-3.5 h-3.5" /> },
          { id: 'referrals', label: 'الإحالات والسحب', icon: <Share2 className="w-3.5 h-3.5" /> },
        ]}
        value={activeTab}
        onChange={setActiveTab}
        ariaLabel="أقسام الحساب الشخصي"
        variant="panel"
        stretch
      />

      {/* TAB 1: ACCOUNT & SECURITY */}
      {activeTab === 'account' && (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10">
          {/* Subscription & Quick Actions */}
          <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs text-slate-500 dark:text-[#94A3B8]">الاشتراك الحالي (موثق من الخادم)</div>
              <div className="text-base font-bold text-[#0F172A] dark:text-white flex items-center gap-2">
                {hasVipAccess ? (
                  <Crown className="w-4 h-4 text-[#F59E0B]" />
                ) : (
                  <Clock className="w-4 h-4 text-[#0055FF]" />
                )}
                <span>{planTitle}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {hasVipAccess && (
                <a
                  href={platformConfig.telegramVipChannelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl border border-[#0055FF]/30 text-[#0055FF] hover:bg-[#0055FF]/8 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <span>قناة VIP الخاصة</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <VipCrownedButton
                variant="cta"
                label={hasProAccess ? 'إدارة باقات VIP' : 'الترقية إلى VIP'}
                onClick={onGoToPaidSection}
              />
            </div>
          </div>

          {/* Profile Details & Password Grid */}
          <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                الهوية الشخصية ومعرف تيليغرام
              </h2>

              {/* Avatar Upload & Preview Box */}
              <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-full bg-[#0055FF]/12 border border-[#0055FF]/30 text-[#0055FF] font-bold text-sm flex items-center justify-center shrink-0 overflow-hidden">
                    {avatarUrl ? (
                      <img src={avatarUrl} alt={name || user.name} className="w-full h-full object-cover" />
                    ) : (
                      <span>{userInitial}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F172A] dark:text-white">
                      الصورة الشخصية
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      تظهر في حسابك والشريط العلوي ومنشورات وبثوث 007 سكوير
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isProcessingAvatar}
                    onClick={() => avatarFileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 hover:border-[#0055FF] text-xs font-semibold text-[#0F172A] dark:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {isProcessingAvatar ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0055FF]" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5 text-[#0055FF]" />
                    )}
                    <span>{avatarUrl ? 'تغيير الصورة' : 'رفع صورة'}</span>
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      disabled={isSavingProfile || isProcessingAvatar}
                      onClick={handleRemoveAvatar}
                      className="px-2.5 py-1.5 rounded-lg border border-rose-500/30 text-[#EF4444] hover:bg-rose-500/10 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>إزالة</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                    الاسم الظاهر (في الموقع و007 سكوير)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="اكتب الاسم الذي سيظهر للجميع..."
                    className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                    معرف تيليغرام
                  </label>
                  <input
                    type="text"
                    value={telegramHandle}
                    onChange={(e) => setTelegramHandle(e.target.value)}
                    placeholder="@username"
                    dir="ltr"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={isSavingProfile || isProcessingAvatar}
                className="px-4 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer"
              >
                {isSavingProfile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>حفظ الاسم والصورة</span>
              </button>
            </form>

            <form onSubmit={handleChangePassword} className="space-y-4">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-white flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-[#0055FF]" />
                <span>الأمان وكلمة المرور (تشفير scrypt)</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {userHasPassword && (
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                      الحالية
                    </label>
                    <input
                      type="password"
                      required
                      value={currentPwd}
                      onChange={(e) => setCurrentPwd(e.target.value)}
                      placeholder="••••••••"
                      dir="ltr"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                    />
                  </div>
                )}
                <div className={userHasPassword ? '' : 'sm:col-span-2'}>
                  <label className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                    {userHasPassword ? 'الجديدة (8+)' : 'كلمة مرور جديدة (8+)'}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPwd}
                    onChange={(e) => setNewPwd(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                    التأكيد
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPwd}
                    onChange={(e) => setConfirmPwd(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                  />
                </div>
              </div>
              {newPwd && <PasswordStrengthMeter password={newPwd} />}
              {pwdError && <p className="text-xs text-[#EF4444]">{pwdError}</p>}
              <button
                type="submit"
                disabled={isUpdatingPwd}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 hover:border-[#0055FF] text-xs font-semibold text-[#0F172A] dark:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {isUpdatingPwd && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{userHasPassword ? 'تحديث كلمة المرور' : 'تعيين كلمة المرور'}</span>
              </button>
            </form>
          </div>

          {/* Website <-> Telegram Bot Live Sync & Linking */}
          <div className="p-5 sm:p-6 bg-[#F8FAFC]/60 dark:bg-[#09090B]/40 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Send className="w-4 h-4 text-[#0055FF]" />
                  <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                    الربط المباشر مع بوت تيليغرام (@
                    <span className="font-mono-num">
                      {telegramBotStatus?.botUsername || platformConfig.telegramBotUsername}
                    </span>
                    )
                  </h2>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                      telegramBotStatus?.link?.telegramChatId
                        ? 'bg-[#10B981]/12 text-[#10B981]'
                        : telegramBotStatus?.linked
                        ? 'bg-[#0055FF]/12 text-[#0055FF]'
                        : 'bg-slate-200/80 dark:bg-white/10 text-slate-500 dark:text-[#94A3B8]'
                    }`}
                  >
                    {telegramBotStatus?.link?.telegramChatId
                      ? 'متصل ومربوط بالكامل'
                      : telegramBotStatus?.linked
                      ? 'بانتظار تأكيد /start في البوت'
                      : 'غير مرتبط بعد'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  اربط حسابك بالبوت لاستلام التوصيات وتنبيهات أسعار عملات الميم والإشعارات اللحظية.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isGeneratingLink}
                  onClick={async () => {
                    if (isGeneratingLink) return;
                    setIsGeneratingLink(true);
                    try {
                      const res = await generateTelegramLinkToken();
                      if (!res.success || !res.token || !res.deepLinkUrl || !res.startCommand) {
                        onNotify(res.error ?? 'تعذر إنشاء رابط الربط.');
                        return;
                      }
                      setLinkTokenInfo({
                        token: res.token,
                        startCommand: res.startCommand,
                        deepLinkUrl: res.deepLinkUrl,
                        expiresAt: res.expiresAt ?? Date.now() + 15 * 60 * 1000,
                      });
                      triggerTelegramHaptic('success');
                      onNotify('تم توليد رمز الربط الفوري (صالح لـ 15 دقيقة). افتح البوت لإتمام الربط.');
                    } finally {
                      setIsGeneratingLink(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isGeneratingLink ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {telegramBotStatus?.link?.telegramChatId
                      ? 'تجديد ربط البوت'
                      : 'توليد رابط ربط البوت'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isRefreshingBot}
                  onClick={async () => {
                    setIsRefreshingBot(true);
                    try {
                      await refreshTelegramBotStatus();
                      onNotify('تم تحديث حالة الربط مع بوت تيليغرام.');
                    } finally {
                      setIsRefreshingBot(false);
                    }
                  }}
                  aria-label="تحديث حالة البوت"
                  className="p-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121216] text-slate-600 dark:text-[#94A3B8] hover:text-[#0055FF] hover:border-[#0055FF] transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingBot ? 'animate-spin' : ''}`} />
                </button>

                {telegramBotStatus?.linked && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await unlinkTelegramBot();
                      if (res.success) {
                        setLinkTokenInfo(null);
                        onNotify('تم فصل ارتباط الحساب ببوت تيليغرام.');
                      }
                    }}
                    className="px-3 py-2 rounded-xl border border-[#EF4444]/30 text-[#EF4444] hover:bg-[#EF4444]/10 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>فصل</span>
                  </button>
                )}
              </div>
            </div>

            {linkTokenInfo && (
              <div className="rounded-xl bg-white dark:bg-[#121216] border border-[#0055FF]/35 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-bold text-[#0F172A] dark:text-white">
                    اضغط لفتح البوت وتأكيد الربط، أو انسخ الأمر التالي وأرسله للبوت:
                  </div>
                  <div className="flex items-center gap-2">
                    <code
                      dir="ltr"
                      className="px-2.5 py-1 rounded-lg bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs font-bold text-[#0055FF]"
                    >
                      {linkTokenInfo.startCommand}
                    </code>
                    <CopyValueButton
                      value={linkTokenInfo.startCommand}
                      label="أمر ربط البوت"
                      onCopied={onNotify}
                      size="sm"
                      showText
                    />
                  </div>
                </div>

                <a
                  href={linkTokenInfo.deepLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    triggerTelegramHaptic('light');
                    if (triggerTelegramLink(linkTokenInfo.deepLinkUrl)) e.preventDefault();
                  }}
                  className="px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#0ea572] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>فتح البوت وإتمام الربط</span>
                </a>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="flex flex-wrap items-center gap-5">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A] dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={botAlertsEnabled}
                    onChange={async (e) => {
                      const next = e.target.checked;
                      setBotAlertsEnabled(next);
                      triggerTelegramHaptic(next ? 'success' : 'warning');
                      await updateTelegramBotPrefs({ alertsEnabled: next });
                      onNotify(
                        next
                          ? 'تم تفعيل تنبيهات الإدارة الفورية عبر البوت.'
                          : 'تم إيقاف تنبيهات الإدارة عبر البوت مؤقتاً.'
                      );
                    }}
                    className="accent-[#0055FF]"
                  />
                  <span>تنبيهات الإدارة عبر البوت</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A] dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={botSignalPushEnabled}
                    onChange={async (e) => {
                      const next = e.target.checked;
                      setBotSignalPushEnabled(next);
                      triggerTelegramHaptic(next ? 'success' : 'warning');
                      await updateTelegramBotPrefs({ signalPushEnabled: next });
                      onNotify(
                        next
                          ? 'تم تفعيل إرسال التوصيات إلى محادثة البوت.'
                          : 'تم إيقاف إرسال التوصيات إلى البوت.'
                      );
                    }}
                    className="accent-[#0055FF]"
                  />
                  <span>استلام التوصيات في البوت</span>
                </label>

                <a
                  href={botUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (triggerTelegramLink(botUrl)) e.preventDefault();
                  }}
                  className="text-xs font-semibold text-[#0055FF] hover:underline inline-flex items-center gap-1"
                >
                  <span>فتح البوت مباشرة</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <BingxCtaButton variant="compact" />
            </div>

            {telegramBotStatus && telegramBotStatus.outbox.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
                <div className="text-[11px] font-bold text-slate-500 dark:text-[#94A3B8]">
                  آخر رسائل المزامنة مع البوت:
                </div>
                <div className="space-y-1.5">
                  {telegramBotStatus.outbox.slice(0, 3).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 text-[11px] px-3 py-2 rounded-lg bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10"
                    >
                      <span className="font-medium text-[#0F172A] dark:text-white truncate">
                        {item.title}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-semibold ${
                            item.deliveryStatus === 'sent'
                              ? 'text-[#10B981]'
                              : item.deliveryStatus === 'queued'
                              ? 'text-[#F59E0B]'
                              : 'text-[#EF4444]'
                          }`}
                        >
                          {item.deliveryStatus === 'sent'
                            ? 'أُرسلت للبوت'
                            : item.deliveryStatus === 'queued'
                            ? 'بانتظار الربط'
                            : 'تعذر الإرسال'}
                        </span>
                        <span className="font-mono-num tabular-nums text-slate-400">
                          {new Date(item.createdAt).toLocaleTimeString('ar-EG', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: WALLET & 2-STEP BSC VERIFIED DEPOSIT */}
      {activeTab === 'wallet' && (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10">
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                  شحن المحفظة الآمن عبر USDT (شبكة BEP20 فقط)
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                  الخطوة 1: أنشئ مبلغ إيداع فريد مخصص لحسابك. الخطوة 2: حوّل المبلغ الدقيق ثم الصق TxHash للتحقق بعد 12 تأكيد شبكة.
                </p>
              </div>
              <div className="text-left">
                <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] block">
                  الرصيد المتاح (الموثق بالخادم)
                </span>
                <span className="font-mono-num tabular-nums text-xl font-bold text-[#10B981]">
                  ${user.walletBalanceUsd.toFixed(2)}
                </span>
              </div>
            </div>

            {/* Step 1: Generate Unique Exact Deposit Amount */}
            <form
              onSubmit={handleCreateDepositIntent}
              className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#0F172A] dark:text-white">
                  1. توليد مبلغ إيداع فريد (صالح لمدة ساعتين — بحد أقصى 3 طلبات مفتوحة)
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[29, 59, 69, 139, 449].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDepositBaseAmount(preset)}
                      className={`px-2.5 py-1 rounded-lg font-mono-num text-[11px] font-semibold border cursor-pointer ${
                        depositBaseAmount === preset
                          ? 'bg-[#0055FF] text-white border-[#0055FF]'
                          : 'bg-white dark:bg-[#121216] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#94A3B8]'
                      }`}
                    >
                      ${preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
                <div className="sm:w-52">
                  <label className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                    المبلغ الأساسي المطلوب (USDT)
                  </label>
                  <NumericInput
                    value={depositBaseAmount}
                    onValueChange={setDepositBaseAmount}
                    fallbackValue={59}
                    min={1}
                    max={50000}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 font-mono-num text-xs font-bold text-[#0F172A] dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isCreatingIntent}
                  className="px-4 py-2.5 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {isCreatingIntent ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <PlusCircle className="w-3.5 h-3.5" />
                  )}
                  <span>توليد مبلغ إيداع فريد</span>
                </button>
              </div>
            </form>

            {/* Open Reserved Deposit Intents */}
            {depositIntents.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-[#0F172A] dark:text-white">
                  طلبات الإيداع المفتوحة (حوّل المبلغ الدقيق حتى 4 خانات عشرية):
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {depositIntents.map((intent) => (
                    <div
                      key={intent.id}
                      className="rounded-xl bg-[#0055FF]/6 border border-[#0055FF]/30 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            dir="ltr"
                            className="font-mono-num tabular-nums text-base font-extrabold text-[#10B981]"
                          >
                            {intent.exactAmountUsd.toFixed(4)} USDT
                          </span>
                          <CopyValueButton
                            value={intent.exactAmountUsd.toFixed(4)}
                            label="المبلغ الدقيق"
                            onCopied={onNotify}
                            size="sm"
                            showText
                          />
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] font-mono-num">
                          ينتهي:{' '}
                          {new Date(intent.expiresAt).toLocaleTimeString('ar-EG', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {intent.minConfirmations ? ` · يتطلب ${intent.minConfirmations} تأكيد` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => cancelDepositIntent(intent.id)}
                        className="p-2 rounded-lg text-[#EF4444] hover:bg-[#EF4444]/10 cursor-pointer shrink-0"
                        title="إلغاء الطلب"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Step 2: Deposit Address + TxHash Verification */}
            <form onSubmit={handleTopUpSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              <div className="lg:col-span-5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3.5 flex items-center gap-3.5">
                <div className="p-2 rounded-lg bg-white shrink-0 border border-slate-200">
                  <QRCodeSVG value={bep20DepositAddress} size={86} />
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="text-[11px] font-mono-num font-bold text-[#0055FF]">
                    USDT · BEP20 (BSC)
                  </div>
                  <div className="flex items-center gap-1.5">
                    <code
                      dir="ltr"
                      className="flex-1 truncate px-2 py-1.5 rounded-lg bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 font-mono-num text-[11px] text-[#0F172A] dark:text-white"
                    >
                      {bep20DepositAddress}
                    </code>
                    <CopyValueButton
                      value={bep20DepositAddress}
                      label="عنوان محفظة USDT BEP20"
                      onCopied={onNotify}
                      size="sm"
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-8">
                  <label className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                    2. رقم معاملة الإيداع بعد التحويل (BEP20 TxHash)
                  </label>
                  <input
                    type="text"
                    required
                    disabled={isVerifyingDeposit}
                    value={topUpTxId}
                    onChange={(e) => {
                      setTopUpTxId(e.target.value);
                      if (topUpError) setTopUpError('');
                    }}
                    placeholder="0x... (66 خانة)"
                    dir="ltr"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF] disabled:opacity-60"
                  />
                </div>

                <div className="sm:col-span-4">
                  <button
                    type="submit"
                    disabled={isVerifyingDeposit}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#10B981] hover:bg-[#0ea572] disabled:opacity-70 disabled:cursor-not-allowed text-white text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    {isVerifyingDeposit ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>جاري التحقق...</span>
                      </>
                    ) : (
                      <span>تحقق وشحن الرصيد</span>
                    )}
                  </button>
                </div>

                {topUpError && (
                  <div className="sm:col-span-12">
                    <p className="text-xs text-[#EF4444] font-medium">{topUpError}</p>
                  </div>
                )}

                {topUpSuccessMsg && !topUpError && (
                  <div className="sm:col-span-12">
                    <p className="text-xs text-[#10B981] font-medium">{topUpSuccessMsg}</p>
                  </div>
                )}
              </div>
            </form>
          </div>

          <div className="p-5 sm:p-6">
            <h3 className="text-sm font-bold text-[#0F172A] dark:text-white mb-3">
              سجل المعاملات وشحن الرصيد
            </h3>
            {userPayments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#94A3B8] py-4">
                لا توجد عمليات إيداع موثقة مسجلة حتى الآن.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="text-slate-500 dark:text-[#94A3B8] border-b border-slate-200 dark:border-white/10">
                      <th className="py-2 font-medium">العملية</th>
                      <th className="py-2 font-medium">المبلغ</th>
                      <th className="py-2 font-medium">الوسيلة</th>
                      <th className="py-2 font-medium">الحالة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                    {userPayments.map((pay) => (
                      <tr key={pay.id} className="hover:bg-[#F8FAFC] dark:hover:bg-white/[0.03]">
                        <td className="py-2.5 font-medium text-[#0F172A] dark:text-white">
                          <div>
                            {pay.purpose === 'wallet_topup' ? 'شحن رصيد USDT (BEP20)' : pay.planName}
                          </div>
                        </td>
                        <td className="py-2.5 font-mono-num tabular-nums font-semibold text-[#0F172A] dark:text-white">
                          ${pay.amountUsd.toFixed(4)}
                        </td>
                        <td className="py-2.5 font-mono-num text-slate-500 dark:text-[#94A3B8]">
                          {pay.method === 'WALLET_BALANCE' ? 'رصيد الحساب' : 'USDT BEP20'}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`font-semibold ${
                              pay.status === 'approved'
                                ? 'text-[#10B981]'
                                : pay.status === 'pending'
                                ? 'text-[#F59E0B]'
                                : 'text-[#EF4444]'
                            }`}
                          >
                            {pay.status === 'approved'
                              ? 'موثق'
                              : pay.status === 'pending'
                              ? 'قيد المراجعة'
                              : 'مرفوض'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REWARDS & TASKS */}
      {activeTab === 'rewards' && (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-4">
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                مركز المهام ونقاط الولاء
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                أكمل المهام المتاحة لكسب نقاط ولاء موثقة ومراجعتها عبر الإدارة.
              </p>
            </div>

            <SlidingTabRail
              items={[
                { id: 'tasks', label: 'المهام', badge: activeTasks.length },
                { id: 'ledger', label: 'السجل', badge: userPointsLedger.length },
              ]}
              value={rewardsTab}
              onChange={setRewardsTab}
              ariaLabel="تبويبات المهام والنقاط"
              variant="subtle"
              size="sm"
            />
          </div>

          {taskError && (
            <div className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 px-3.5 py-2 text-xs text-[#EF4444]">
              {taskError}
            </div>
          )}

          {rewardsTab === 'tasks' && (
            <div className="divide-y divide-slate-200 dark:divide-white/10">
              {activeTasks.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
                  لا توجد مهام متاحة حالياً.
                </p>
              ) : (
                activeTasks.map((task) => {
                  const submission = userSubmissionsByTaskId[task.id];
                  const isApproved = submission?.status === 'approved';
                  const isPending = submission?.status === 'pending';

                  return (
                    <div
                      key={task.id}
                      className="py-4 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
                            {task.title}
                          </h3>
                          <span className="font-mono-num tabular-nums text-xs font-bold text-[#F59E0B]">
                            +{task.pointsReward} نقطة
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
                          {task.description}
                        </p>
                        {getSafeHttpUrl(task.actionUrl) && (
                          <a
                            href={getSafeHttpUrl(task.actionUrl)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0055FF] hover:underline"
                          >
                            <span>فتح الرابط</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      <div className="w-full md:w-72 shrink-0 space-y-2">
                        {isApproved ? (
                          <div className="py-2 px-3 rounded-lg bg-[#10B981]/12 text-[#10B981] text-xs font-semibold flex items-center justify-center gap-1.5">
                            <Check className="w-3.5 h-3.5" />
                            <span>مكتملة</span>
                          </div>
                        ) : isPending ? (
                          <div className="py-2 px-3 rounded-lg bg-[#F59E0B]/12 text-[#F59E0B] text-xs font-semibold flex items-center justify-center gap-1.5">
                            <Clock className="w-3.5 h-3.5" />
                            <span>قيد المراجعة</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            {task.requiresApproval && (
                              <input
                                type="text"
                                value={proofNotes[task.id] ?? ''}
                                onChange={(e) =>
                                  setProofNotes((prev) => ({ ...prev, [task.id]: e.target.value }))
                                }
                                placeholder={task.completionCondition || 'المعرف / UID'}
                                className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => handleCompleteTask(task.id)}
                              className="px-3.5 py-2 rounded-lg bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              {task.requiresApproval ? 'إرسال' : 'تحقق فوري'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {rewardsTab === 'ledger' &&
            (userPointsLedger.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#94A3B8] py-6 text-center">
                لا توجد حركات نقاط مسجلة حتى الآن.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="text-slate-500 dark:text-[#94A3B8] border-b border-slate-200 dark:border-white/10">
                      <th className="py-2 font-medium">الوصف</th>
                      <th className="py-2 font-medium">النقاط</th>
                      <th className="py-2 font-medium">التاريخ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                    {userPointsLedger.map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2.5 font-medium text-[#0F172A] dark:text-white">
                          {entry.description}
                        </td>
                        <td
                          dir="ltr"
                          className={`py-2.5 font-mono-num tabular-nums font-bold text-right ${
                            entry.pointsDelta >= 0 ? 'text-[#10B981]' : 'text-[#F59E0B]'
                          }`}
                        >
                          {entry.pointsDelta >= 0 ? `+${entry.pointsDelta}` : entry.pointsDelta}
                        </td>
                        <td className="py-2.5 font-mono-num text-slate-500 dark:text-[#94A3B8]">
                          {new Date(entry.createdAt).toLocaleDateString('ar-EG')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
        </div>
      )}

      {/* TAB 4: REFERRALS & WITHDRAWALS */}
      {activeTab === 'referrals' && (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10">
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Award className="w-4 h-4 text-[#F59E0B]" />
                <span className="text-sm font-bold text-[#0F172A] dark:text-white">
                  {tierInfo.name}
                </span>
                <span className="text-slate-300 dark:text-white/20" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  {tierInfo.remaining > 0
                    ? `يتبقى ${tierInfo.remaining} إحالة مفعّلة للترقية إلى ${tierInfo.nextName}`
                    : tierInfo.nextName}
                </span>
              </div>
              <CopyValueButton
                value={user.referralCode}
                label="كود الإحالة"
                onCopied={onNotify}
                size="sm"
                showText
              />
            </div>

            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#0055FF] transition-all duration-300"
                style={{ width: `${Math.max(6, tierInfo.progressPct)}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">إجمالي المكافآت</div>
                <div className="font-mono-num tabular-nums text-base font-bold text-[#10B981]">
                  ${user.totalEarnedCommissionUsd.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">الإحالات المفعّلة</div>
                <div className="font-mono-num tabular-nums text-base font-bold text-[#0055FF]">
                  {convertedCount}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">إجمالي المسجلين</div>
                <div className="font-mono-num tabular-nums text-base font-bold text-[#0F172A] dark:text-white flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  <span>{referredUsers.length}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-[#94A3B8] w-16 shrink-0">
                  الموقع
                </span>
                <code
                  dir="ltr"
                  className="flex-1 truncate px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-slate-700 dark:text-[#94A3B8]"
                >
                  {webRefLink}
                </code>
                <CopyValueButton
                  value={webRefLink}
                  label="رابط الموقع"
                  onCopied={onNotify}
                  size="sm"
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[#0055FF] w-16 shrink-0">
                  تيليغرام
                </span>
                <code
                  dir="ltr"
                  className="flex-1 truncate px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-slate-700 dark:text-[#94A3B8]"
                >
                  {tgMiniAppRefLink}
                </code>
                <CopyValueButton
                  value={tgMiniAppRefLink}
                  label="رابط تيليغرام"
                  onCopied={onNotify}
                  size="sm"
                />
                <a
                  href={tgShareHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (triggerTelegramLink(tgShareHref)) e.preventDefault();
                  }}
                  aria-label="مشاركة على تيليغرام"
                  className="p-2 rounded-xl border border-[#0055FF]/30 text-[#0055FF] hover:bg-[#0055FF] hover:text-white transition-colors shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    `منصة Alliance-strategy لتوصيات الأسواق وعملات الميم.\nرابط التسجيل: ${tgMiniAppRefLink}\nكود الدعوة: ${user.referralCode}`,
                    'promo',
                    'تم نسخ رسالة الدعوة بنجاح.'
                  )
                }
                className="text-xs font-semibold text-[#0055FF] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedType === 'promo' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedType === 'promo' ? 'تم نسخ نص الدعوة' : 'نسخ نص دعوة جاهز'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowQrBox((prev) => !prev)}
                className="text-xs font-semibold text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-[#0055FF]" />
                <span>{showQrBox ? 'إخفاء رمز QR' : 'عرض رمز QR للمشاركة'}</span>
              </button>
            </div>

            {showQrBox && (
              <div className="pt-2 flex flex-wrap items-center gap-4">
                <div className="p-2 rounded-xl bg-white border border-slate-200">
                  <QRCodeSVG
                    value={qrMode === 'tg' ? tgMiniAppRefLink : webRefLink}
                    size={96}
                    level="M"
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setQrMode('tg')}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        qrMode === 'tg'
                          ? 'bg-[#0055FF] text-white'
                          : 'bg-[#F8FAFC] dark:bg-[#09090B] text-slate-600 dark:text-[#94A3B8]'
                      }`}
                    >
                      تيليغرام
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrMode('web')}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        qrMode === 'web'
                          ? 'bg-[#0055FF] text-white'
                          : 'bg-[#F8FAFC] dark:bg-[#09090B] text-slate-600 dark:text-[#94A3B8]'
                      }`}
                    >
                      الموقع
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    امسح الرمز لفتح المنصة برابط الإحالة الخاص بك مباشرة.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Withdrawal + Affiliate History */}
          <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleWithdrawalSubmit} className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-white flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-[#0055FF]" />
                  <span>سحب الرصيد (BEP20)</span>
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] font-mono-num">
                  الحد الأدنى ${platformConfig.minWithdrawalUsd}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                    المبلغ ($)
                  </label>
                  <NumericInput
                    value={wdAmount}
                    onValueChange={setWdAmount}
                    fallbackValue={platformConfig.minWithdrawalUsd}
                    min={platformConfig.minWithdrawalUsd}
                    max={50000}
                    className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                    الشبكة
                  </label>
                  <div className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs font-bold text-[#0055FF]">
                    USDT BEP20
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                  عنوان محفظتك (BEP20)
                </label>
                <input
                  type="text"
                  required
                  value={wdWallet}
                  onChange={(e) => setWdWallet(e.target.value)}
                  placeholder="0x..."
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                />
              </div>

              {wdError && <p className="text-xs text-[#EF4444]">{wdError}</p>}

              <button
                type="submit"
                disabled={isSubmittingWd || user.walletBalanceUsd < platformConfig.minWithdrawalUsd}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-50 text-white text-xs font-semibold transition-all cursor-pointer"
              >
                {isSubmittingWd ? 'جاري إرسال الطلب...' : 'إرسال طلب السحب'}
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  سجل الإحالات والسحب
                </h3>
                <SlidingTabRail
                  items={[
                    { id: 'referred', label: 'المدعوون', badge: referredUsers.length },
                    { id: 'commissions', label: 'المكافآت', badge: userCommissions.length },
                    { id: 'withdrawals', label: 'السحوبات', badge: userWithdrawals.length },
                  ]}
                  value={affiliateTab}
                  onChange={setAffiliateTab}
                  ariaLabel="تبويبات الإحالات والسحب"
                  variant="subtle"
                  size="sm"
                />
              </div>

              {affiliateTab === 'referred' &&
                (referredUsers.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] py-8 text-center">
                    لا يوجد مسجلون عبر رابطك حتى الآن.
                  </p>
                ) : (
                  <div className="overflow-x-auto max-h-56 overflow-y-auto">
                    <table className="w-full text-right text-xs">
                      <thead>
                        <tr className="text-slate-500 dark:text-[#94A3B8] border-b border-slate-200 dark:border-white/10">
                          <th className="py-2 font-medium">المستخدم</th>
                          <th className="py-2 font-medium">الخطة</th>
                          <th className="py-2 font-medium">التاريخ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                        {referredUsers.map((refUser) => (
                          <tr key={refUser.id}>
                            <td className="py-2 font-semibold text-[#0F172A] dark:text-white">
                              {refUser.name}
                            </td>
                            <td className="py-2 text-slate-600 dark:text-[#94A3B8]">
                              {refUser.role === 'vip'
                                ? 'VIP'
                                : refUser.role === 'pro'
                                ? 'Pro'
                                : 'مجانية'}
                            </td>
                            <td className="py-2 font-mono-num text-slate-500 dark:text-[#94A3B8]">
                              {new Date(refUser.createdAt).toLocaleDateString('ar-EG')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}

              {affiliateTab === 'commissions' &&
                (userCommissions.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] py-8 text-center">
                    لم تُسجّل مكافآت إحالة بعد.
                  </p>
                ) : (
                  <div className="overflow-x-auto max-h-56 overflow-y-auto">
                    <table className="w-full text-right text-xs">
                      <thead>
                        <tr className="text-slate-500 dark:text-[#94A3B8] border-b border-slate-200 dark:border-white/10">
                          <th className="py-2 font-medium">المشترك</th>
                          <th className="py-2 font-medium">الباقة</th>
                          <th className="py-2 font-medium">المكافأة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                        {userCommissions.map((c) => (
                          <tr key={c.id}>
                            <td className="py-2 font-semibold text-[#0F172A] dark:text-white">
                              {c.referredUserName}
                            </td>
                            <td className="py-2 text-slate-600 dark:text-[#94A3B8]">{c.planName}</td>
                            <td className="py-2 font-mono-num tabular-nums font-bold text-[#10B981]">
                              +${c.commissionUsd.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}

              {affiliateTab === 'withdrawals' &&
                (userWithdrawals.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] py-8 text-center">
                    لا توجد طلبات سحب مسجلة حتى الآن.
                  </p>
                ) : (
                  <div className="overflow-x-auto max-h-56 overflow-y-auto">
                    <table className="w-full text-right text-xs">
                      <thead>
                        <tr className="text-slate-500 dark:text-[#94A3B8] border-b border-slate-200 dark:border-white/10">
                          <th className="py-2 font-medium">المحفظة</th>
                          <th className="py-2 font-medium">المبلغ</th>
                          <th className="py-2 font-medium">الحالة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                        {userWithdrawals.map((w) => (
                          <tr key={w.id}>
                            <td
                              className="py-2 font-mono-num text-slate-500 dark:text-[#94A3B8] truncate max-w-[150px]"
                              dir="ltr"
                            >
                              {w.walletAddress}
                            </td>
                            <td className="py-2 font-mono-num tabular-nums font-bold text-[#EF4444]">
                              -${w.amountUsd.toFixed(2)}
                            </td>
                            <td className="py-2">
                              <span
                                className={`font-semibold ${
                                  w.status === 'approved'
                                    ? 'text-[#10B981]'
                                    : w.status === 'pending'
                                    ? 'text-[#F59E0B]'
                                    : 'text-[#EF4444]'
                                }`}
                              >
                                {w.status === 'approved'
                                  ? 'مكتمل'
                                  : w.status === 'pending'
                                  ? 'قيد المراجعة'
                                  : 'مرفوض'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
