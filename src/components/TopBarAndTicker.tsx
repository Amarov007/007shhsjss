import React from 'react';
import {
  Bell,
  Building2,
  Crown,
  Flame,
  Home,
  Layers,
  LogIn,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { FreeSubTab, PrimarySection } from '../types/trading';
import { useAuth } from '../context/AuthContext';
import { useMarket } from '../context/MarketContext';
import { CORE_SIGNAL_PAIRS } from '../services/marketDataService';
import { triggerTelegramHaptic } from '../services/telegramBridge';
import { playLuggageLockClick } from '../utils/soundEffects';
import { formatPrice } from '../services/quantEngine';
import { AssetLogo } from './AssetLogo';
import { BingxCtaButton, SupportButton } from './BingxCtaButton';
import { VipCrownedButton } from './VipCrownedButton';
import { AllianceLogo, Square007Logo } from './BrandIcons';
import { getFearGreedTone } from './FearGreedGauge';

interface TopBarAndTickerProps {
  activeSection: PrimarySection;
  freeSubTab?: FreeSubTab;
  onNavigateSection: (section: PrimarySection) => void;
  onNavigateFreeSubTab?: (tab: FreeSubTab) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenAuth: () => void;
  onOpenNotifications: () => void;
}

export const TopBarAndTicker: React.FC<TopBarAndTickerProps> = ({
  activeSection,
  freeSubTab = 'signals',
  onNavigateSection,
  onNavigateFreeSubTab,
  isDark,
  onToggleTheme,
  onOpenAuth,
  onOpenNotifications,
}) => {
  const {
    user,
    hasVipAccess,
    isAdmin,
    isTelegramMiniApp,
    unreadBroadcastCount,
  } = useAuth();
  const { tickers, fearGreed, connectionStatus, isLoading, reconnect } = useMarket();

  const tickerItems = CORE_SIGNAL_PAIRS.map((pair) => tickers[pair]).filter(
    (t): t is NonNullable<typeof t> => Boolean(t)
  );

  const handleNav = (section: PrimarySection, subTab?: FreeSubTab) => {
    triggerTelegramHaptic('light');
    playLuggageLockClick(1.0);
    onNavigateSection(section);
    if (section === 'free_zone' && subTab && onNavigateFreeSubTab) {
      onNavigateFreeSubTab(subTab);
    }
  };

  return (
    <>
      {/* Clean 3-Zone Top Header */}
      <header className="sticky top-0 z-40 bg-white dark:bg-[#09090B] border-b border-slate-200 dark:border-white/10">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-15 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Zone 1: Original Brand Logo + Optional Telegram Bot Badge */}
          <button
            type="button"
            onClick={() => handleNav('home')}
            className="flex items-center gap-2 shrink-0 cursor-pointer active:scale-[0.98] transition-transform"
            aria-label="Alliance-strategy"
          >
            <AllianceLogo compact />
            {isTelegramMiniApp && (
              <span className="hidden xl:inline-flex items-center px-2 py-0.5 rounded-lg bg-[#0055FF]/12 text-[#0055FF] text-[10px] font-bold whitespace-nowrap shrink-0">
                Bot Mini App
              </span>
            )}
          </button>

          {/* Zone 2: Desktop Primary Navigation with Centered Crown VIP Anchor */}
          <nav className="hidden md:flex flex-1 lg:grid lg:grid-cols-[1fr_auto_1fr] items-center justify-center gap-2.5 lg:gap-4 text-xs lg:text-sm font-medium min-w-0">
            <div className="flex items-center justify-end gap-3 lg:gap-5">
              <button
                type="button"
                onClick={() => handleNav('home')}
                className={`whitespace-nowrap shrink-0 h-16 flex items-center border-b-2 transition-colors cursor-pointer ${
                  activeSection === 'home'
                    ? 'text-[#0055FF] border-[#0055FF] font-semibold'
                    : 'text-slate-600 dark:text-[#94A3B8] border-transparent hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                <span>الرئيسية</span>
              </button>

              <button
                type="button"
                onClick={() => handleNav('free_zone', 'signals')}
                className={`whitespace-nowrap shrink-0 h-16 flex items-center border-b-2 transition-colors cursor-pointer ${
                  activeSection === 'free_zone'
                    ? 'text-[#0055FF] border-[#0055FF] font-semibold'
                    : 'text-slate-600 dark:text-[#94A3B8] border-transparent hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                <span>التوصيات</span>
              </button>

              <button
                type="button"
                onClick={() => handleNav('square')}
                className={`whitespace-nowrap shrink-0 h-16 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  activeSection === 'square'
                    ? 'text-[#0055FF] border-[#0055FF] font-semibold'
                    : 'text-slate-600 dark:text-[#94A3B8] border-transparent hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                <Square007Logo size="xs" />
                <span>007 سكوير</span>
              </button>

              <button
                type="button"
                onClick={() => handleNav('memes')}
                className={`whitespace-nowrap shrink-0 h-16 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  activeSection === 'memes'
                    ? 'text-[#0055FF] border-[#0055FF] font-semibold'
                    : 'text-slate-600 dark:text-[#94A3B8] border-transparent hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                <Flame className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                <span>عملات الميم</span>
              </button>
            </div>

            <div className="flex items-center justify-center px-1 lg:px-2 shrink-0">
              <VipCrownedButton
                variant="header"
                label="القسم VIP"
                active={activeSection === 'paid_zone'}
                onClick={() => {
                  playLuggageLockClick(1.1);
                  onNavigateSection('paid_zone');
                }}
              />
            </div>

            <div className="flex items-center justify-start gap-3 lg:gap-5">
              <button
                type="button"
                onClick={() => handleNav('prop_firms')}
                className={`whitespace-nowrap shrink-0 h-16 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  activeSection === 'prop_firms'
                    ? 'text-[#0055FF] border-[#0055FF] font-semibold'
                    : 'text-slate-600 dark:text-[#94A3B8] border-transparent hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                <span>شركات التمويل</span>
              </button>

              <button
                type="button"
                onClick={() => handleNav('profile')}
                className={`whitespace-nowrap shrink-0 h-16 flex items-center border-b-2 transition-colors cursor-pointer ${
                  activeSection === 'profile'
                    ? 'text-[#0055FF] border-[#0055FF] font-semibold'
                    : 'text-slate-600 dark:text-[#94A3B8] border-transparent hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                <span>حسابي</span>
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => handleNav('admin')}
                  className={`whitespace-nowrap shrink-0 h-16 flex items-center border-b-2 transition-colors cursor-pointer ${
                    activeSection === 'admin'
                      ? 'text-[#0055FF] border-[#0055FF] font-semibold'
                      : 'text-slate-600 dark:text-[#94A3B8] border-transparent hover:text-[#0F172A] dark:hover:text-white'
                  }`}
                >
                  <span>الإدارة</span>
                </button>
              )}
            </div>
          </nav>

          {/* Zone 3: Bell, BingX CTA, Support, Theme & Account */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden xl:block">
              <BingxCtaButton variant="compact" />
            </div>

            <button
              type="button"
              onClick={() => {
                triggerTelegramHaptic('light');
                onOpenNotifications();
              }}
              aria-label="مركز الإشعارات"
              className="relative p-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121216] text-slate-700 dark:text-[#94A3B8] hover:text-[#0055FF] hover:border-[#0055FF]/40 transition-colors active:scale-[0.98] cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadBroadcastCount > 0 && (
                <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#EF4444] text-white font-mono-num tabular-nums text-[10px] font-bold flex items-center justify-center leading-none">
                  {unreadBroadcastCount > 99 ? '99+' : unreadBroadcastCount}
                </span>
              )}
            </button>

            <SupportButton variant="icon-label" />

            <button
              type="button"
              onClick={() => {
                triggerTelegramHaptic('light');
                onToggleTheme();
              }}
              aria-label={isDark ? 'الوضع النهاري' : 'الوضع الليلي'}
              className="p-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121216] text-slate-700 dark:text-[#94A3B8] hover:text-[#0055FF] transition-colors active:scale-[0.98] cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => handleNav('profile')}
                className="px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white transition-all active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer max-w-[175px]"
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="w-6 h-6 rounded-full object-cover border border-white/45 shrink-0"
                  />
                ) : hasVipAccess ? (
                  <Crown className="w-4 h-4 text-[#FCD34D] shrink-0" />
                ) : (
                  <User className="w-4 h-4 shrink-0" />
                )}
                <span className="truncate">{user.name}</span>
                {hasVipAccess && (
                  <span className="text-[10px] font-extrabold text-[#FCD34D] px-1 rounded bg-black/25 shrink-0">
                    VIP
                  </span>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  triggerTelegramHaptic('light');
                  onOpenAuth();
                }}
                aria-label="تسجيل الدخول"
                className="p-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white transition-all active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center justify-center cursor-pointer"
              >
                <LogIn className="w-4 h-4 shrink-0" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Ultra-Fast Live Market Ticker Strip */}
      <div className="border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#121216] overflow-hidden">
        <div className="max-w-[1440px] mx-auto flex items-center">
          <div className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 border-l border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] text-[11px] sm:text-xs font-medium shrink-0">
            {connectionStatus === 'connected' ? (
              <>
                <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                <span className="text-slate-600 dark:text-[#94A3B8] whitespace-nowrap">
                  بث فوري
                </span>
              </>
            ) : connectionStatus === 'connecting' ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 text-[#0055FF] animate-spin" />
                <span className="text-slate-600 dark:text-[#94A3B8] whitespace-nowrap">
                  اتصال...
                </span>
              </>
            ) : (
              <button
                type="button"
                onClick={reconnect}
                disabled={isLoading}
                className="flex items-center gap-1.5 text-[#EF4444] hover:underline font-semibold whitespace-nowrap cursor-pointer"
              >
                <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                <span>انقطع الاتصال · إعادة</span>
              </button>
            )}
          </div>

          <div className="relative flex-1 overflow-hidden py-2">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-6 z-10 bg-gradient-to-l from-white dark:from-[#121216] to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-6 z-10 bg-gradient-to-r from-white dark:from-[#121216] to-transparent"
            />
            {tickerItems.length > 0 ? (
              <div className="animate-ticker-rtl flex items-center gap-7 px-4">
                {[...tickerItems, ...tickerItems].map((t, idx) => {
                  const isUp = t.change24h >= 0;
                  return (
                    <div
                      key={`${t.pair}-${idx}`}
                      className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-xs"
                    >
                      <AssetLogo pair={t.pair} isGold={t.isGold} size="sm" />
                      <span
                        className={`font-semibold ${
                          t.isGold ? 'text-[#F59E0B]' : 'text-[#0F172A] dark:text-white'
                        }`}
                      >
                        {t.symbolLabel}
                      </span>
                      <span
                        dir="ltr"
                        className="font-mono-num tabular-nums min-w-[78px] text-left shrink-0 text-[#0F172A] dark:text-white font-semibold"
                      >
                        ${formatPrice(t.price, t.decimals)}
                      </span>
                      <span
                        dir="ltr"
                        className={`font-mono-num tabular-nums font-medium min-w-[60px] text-left shrink-0 ${
                          isUp ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {isUp ? '+' : ''}
                        {t.change24h.toFixed(2)}%
                      </span>
                    </div>
                  );
                })}
                {fearGreed && (() => {
                  const fgTone = getFearGreedTone(fearGreed.value);
                  return (
                    <div className="flex items-center gap-2 whitespace-nowrap shrink-0 text-xs">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: fgTone.color }}
                      />
                      <span className="text-slate-500 dark:text-[#94A3B8]">الخوف والطمع:</span>
                      <span
                        className="font-mono-num tabular-nums font-bold"
                        style={{ color: fgTone.color }}
                      >
                        {fearGreed.value}/100
                      </span>
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-[#94A3B8]">
                        ({fearGreed.arabicLabel})
                      </span>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="px-4 text-xs text-slate-400 truncate">
                {connectionStatus === 'disconnected'
                  ? 'انقطع الاتصال بمزود البيانات المباشر.'
                  : 'جاري تحميل أسعار Binance و BingX المباشرة...'}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Telegram Mini App & Mobile Thumb-Zone Curved Half-Arch Dock with Dead-Center VIP */}
      <nav
        aria-label="التنقل السريع"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 overflow-visible bg-white/[0.98] dark:bg-[#121216]/[0.98] px-1.5 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        {/* Sculpted Parabolic Half-Arch Silhouette */}
        <svg
          aria-hidden="true"
          viewBox="0 0 400 24"
          preserveAspectRatio="none"
          className="pointer-events-none select-none absolute -top-[22px] inset-x-0 w-full h-[23px] overflow-visible drop-shadow-[0_-6px_14px_rgba(15,23,42,0.08)] dark:drop-shadow-[0_-8px_20px_rgba(0,0,0,0.65)]"
        >
          <defs>
            <linearGradient id="allianceArchBorder" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.16" />
              <stop offset="28%" stopColor="currentColor" stopOpacity="0.22" />
              <stop offset="50%" stopColor="#F59E0B" stopOpacity="0.72" />
              <stop offset="72%" stopColor="currentColor" stopOpacity="0.22" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.16" />
            </linearGradient>
          </defs>
          <path
            d="M 0,23 Q 200,-4 400,23 L 400,25 L 0,25 Z"
            className="fill-white/[0.98] dark:fill-[#121216]/[0.98]"
          />
          <path
            d="M 0,23 Q 200,-4 400,23"
            fill="none"
            stroke="url(#allianceArchBorder)"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
            className="text-slate-400 dark:text-white"
          />
        </svg>

        <div className="relative z-10 grid grid-cols-[1fr_auto_1fr] items-end gap-1">
          {/* Right Wing */}
          <div className="flex items-center justify-around gap-0.5 min-w-0">
            <button
              type="button"
              onClick={() => handleNav('home')}
              className={`min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeSection === 'home'
                  ? 'text-[#0055FF] bg-[#0055FF]/8'
                  : 'text-slate-500 dark:text-[#94A3B8]'
              }`}
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>الرئيسية</span>
            </button>

            <button
              type="button"
              onClick={() => handleNav('free_zone', 'signals')}
              className={`min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeSection === 'free_zone' && freeSubTab !== 'markets'
                  ? 'text-[#0055FF] bg-[#0055FF]/8'
                  : 'text-slate-500 dark:text-[#94A3B8]'
              }`}
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span>التوصيات</span>
            </button>

            <button
              type="button"
              onClick={() => handleNav('square')}
              className={`min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeSection === 'square'
                  ? 'text-[#0055FF] bg-[#0055FF]/8'
                  : 'text-slate-500 dark:text-[#94A3B8]'
              }`}
            >
              <Square007Logo size="xs" />
              <span>سكوير</span>
            </button>
          </div>

          {/* Exact Mathematical Center VIP Anchor at Half-Arch Peak */}
          <div className="flex items-center justify-center px-1.5 pb-1 shrink-0">
            <VipCrownedButton
              variant="mobile"
              active={activeSection === 'paid_zone'}
              onClick={() => handleNav('paid_zone')}
            />
          </div>

          {/* Left Wing */}
          <div className="flex items-center justify-around gap-0.5 min-w-0">
            <button
              type="button"
              onClick={() => handleNav('memes')}
              className={`min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeSection === 'memes'
                  ? 'text-[#0055FF] bg-[#0055FF]/8'
                  : 'text-slate-500 dark:text-[#94A3B8]'
              }`}
            >
              <Flame className="w-4 h-4 shrink-0 text-[#F59E0B]" />
              <span>الميم</span>
            </button>

            {!isAdmin && (
              <button
                type="button"
                onClick={() => handleNav('prop_firms')}
                className={`min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  activeSection === 'prop_firms'
                    ? 'text-[#0055FF] bg-[#0055FF]/8'
                    : 'text-slate-500 dark:text-[#94A3B8]'
                }`}
              >
                <Building2 className="w-4 h-4 shrink-0 text-[#10B981]" />
                <span>التمويل</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleNav('profile')}
              className={`min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeSection === 'profile'
                  ? 'text-[#0055FF] bg-[#0055FF]/8'
                  : 'text-slate-500 dark:text-[#94A3B8]'
              }`}
            >
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="w-4 h-4 rounded-full object-cover border border-[#0055FF]/40 shrink-0"
                />
              ) : (
                <User className="w-4 h-4 shrink-0" />
              )}
              <span>حسابي</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => handleNav('admin')}
                className={`min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  activeSection === 'admin'
                    ? 'text-[#0055FF] bg-[#0055FF]/8'
                    : 'text-slate-500 dark:text-[#94A3B8]'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>الإدارة</span>
              </button>
            )}
          </div>
        </div>
      </nav>
    </>
  );
};
