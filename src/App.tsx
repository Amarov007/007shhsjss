import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Coins,
  Globe2,
  Newspaper,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { FreeSubTab, PrimarySection, TradingSignal } from './types/trading';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MarketProvider, useMarket } from './context/MarketContext';
import { syncTelegramTheme } from './services/telegramBridge';
import { TopBarAndTicker } from './components/TopBarAndTicker';
import { SignalsDeskView } from './components/SignalsDeskView';
import { RiskDisclaimer } from './components/RiskDisclaimer';
import { BingxCtaButton, SupportButton } from './components/BingxCtaButton';
import { TradingViewLogo } from './components/BrandIcons';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SlidingTabRail } from './components/SlidingTabRail';

const HomeLandingView = lazy(() =>
  import('./components/HomeLandingView').then((m) => ({ default: m.HomeLandingView }))
);
const Square007View = lazy(() =>
  import('./components/Square007View').then((m) => ({ default: m.Square007View }))
);
const MemeCoinsView = lazy(() =>
  import('./components/MemeCoinsView').then((m) => ({ default: m.MemeCoinsView }))
);
const PropFirmsView = lazy(() =>
  import('./components/PropFirmsView').then((m) => ({ default: m.PropFirmsView }))
);
const MarketsExplorerView = lazy(() =>
  import('./components/MarketsExplorerView').then((m) => ({ default: m.MarketsExplorerView }))
);
const LiveChartsView = lazy(() =>
  import('./components/LiveChartsView').then((m) => ({ default: m.LiveChartsView }))
);
const PerformanceView = lazy(() =>
  import('./components/PerformanceView').then((m) => ({ default: m.PerformanceView }))
);

const MarketPulseView = lazy(() =>
  import('./components/MarketPulseView').then((m) => ({ default: m.MarketPulseView }))
);
const PaidVipSectionView = lazy(() =>
  import('./components/PaidVipSectionView').then((m) => ({ default: m.PaidVipSectionView }))
);
const ProfileView = lazy(() =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView }))
);
const AdminDashboardView = lazy(() =>
  import('./components/AdminDashboardView').then((m) => ({ default: m.AdminDashboardView }))
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const SignalDetailDrawer = lazy(() =>
  import('./components/SignalDetailDrawer').then((m) => ({ default: m.SignalDetailDrawer }))
);
const MarketNewsView = lazy(() =>
  import('./components/MarketNewsView').then((m) => ({ default: m.MarketNewsView }))
);
const NotificationCenterModal = lazy(() =>
  import('./components/NotificationCenterModal').then((m) => ({
    default: m.NotificationCenterModal,
  }))
);

const ViewFallback: React.FC = () => (
  <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-8 space-y-3">
    <div className="h-5 w-44 rounded bg-slate-200 dark:bg-white/10" />
    <div className="h-3.5 w-72 rounded bg-slate-200 dark:bg-white/10" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3">
      <div className="h-32 rounded-xl bg-slate-100 dark:bg-white/5" />
      <div className="h-32 rounded-xl bg-slate-100 dark:bg-white/5" />
      <div className="h-32 rounded-xl bg-slate-100 dark:bg-white/5" />
    </div>
  </div>
);

const AppShell: React.FC = () => {
  const { isAdmin } = useAuth();
  const { tickers, setSelectedChartPair, setSelectedChartTimeframe } = useMarket();

  const [activeSection, setActiveSection] = useState<PrimarySection>('home');
  const [freeSubTab, setFreeSubTab] = useState<FreeSubTab>('signals');
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('alliance_theme');
    return saved ? saved === 'dark' : true;
  });

  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [selectedSignal, setSelectedSignal] = useState<TradingSignal | null>(null);
  const [alertSignalIds, setAlertSignalIds] = useState<string[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFirstRenderRef = useRef(true);

  const scrollPageToTop = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    } catch {
      window.scrollTo(0, 0);
    }
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, []);

  const navigateToSection = useCallback(
    (section: PrimarySection, subTab?: FreeSubTab) => {
      setActiveSection(section);
      if (section === 'free_zone' && subTab) {
        setFreeSubTab(subTab);
      }
      scrollPageToTop();
    },
    [scrollPageToTop]
  );

  useLayoutEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    scrollPageToTop();
    const rafId = window.requestAnimationFrame(() => {
      scrollPageToTop();
    });
    const timerId = window.setTimeout(() => {
      scrollPageToTop();
    }, 60);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [activeSection, freeSubTab, scrollPageToTop]);

  useEffect(() => {
    if (activeSection === 'admin' && !isAdmin) {
      setActiveSection('home');
    }
  }, [activeSection, isAdmin]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('alliance_theme', isDark ? 'dark' : 'light');
    syncTelegramTheme(isDark);
  }, [isDark]);

  useEffect(() => {
    const timer = setTimeout(() => {
      import('./components/Square007View');
      import('./components/MemeCoinsView');
      import('./components/PropFirmsView');
      import('./components/MarketsExplorerView');
      import('./components/PaidVipSectionView');
      import('./components/ProfileView');
    }, 650);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 3400);
  }, []);

  const handleToggleAlert = useCallback(
    (signalId: string) => {
      setAlertSignalIds((prev) => {
        const exists = prev.includes(signalId);
        if (exists) {
          showToast('تم إيقاف تنبيه السعر لهذه التوصية.');
          return prev.filter((id) => id !== signalId);
        }
        showToast('تم تفعيل تنبيه السعر اللحظي عند تحقق الهدف أو وقف الخسارة.');
        return [...prev, signalId];
      });
    },
    [showToast]
  );

  const handleOpenChartFromSignal = useCallback(
    (signal: TradingSignal) => {
      setSelectedChartPair(signal.pair);
      setSelectedChartTimeframe(signal.timeframe);
      setActiveSection('free_zone');
      setFreeSubTab('charts');
    },
    [setSelectedChartPair, setSelectedChartTimeframe]
  );

  const handleOpenChartByPair = useCallback(
    (pair: string) => {
      setSelectedChartPair(pair);
      setActiveSection('free_zone');
      setFreeSubTab('charts');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [setSelectedChartPair]
  );

  const freeSubTabs: { id: FreeSubTab; label: string; icon: React.ReactNode }[] = [
    { id: 'signals', label: 'التوصيات الشاملة', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'scalp', label: 'صفقات السكالب', icon: <Zap className="w-3.5 h-3.5" /> },
    { id: 'swing', label: 'صفقات السوينغ', icon: <TrendingUp className="w-3.5 h-3.5" /> },
    { id: 'markets', label: 'أسواق Binance و BingX', icon: <Coins className="w-3.5 h-3.5" /> },
    { id: 'news', label: 'الأخبار اللحظية', icon: <Newspaper className="w-3.5 h-3.5" /> },
    { id: 'charts', label: 'TradingView', icon: <TradingViewLogo className="w-4 h-3.5 shrink-0" /> },
    { id: 'pulse', label: 'جلسات السيولة', icon: <Globe2 className="w-3.5 h-3.5" /> },
    { id: 'performance', label: 'سجل الأداء', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      dir="rtl"
      className="min-h-screen overflow-x-hidden bg-[#F8FAFC] dark:bg-[#09090B] text-[#0F172A] dark:text-white flex flex-col pb-28 md:pb-10"
    >
      <TopBarAndTicker
        activeSection={activeSection}
        freeSubTab={freeSubTab}
        onNavigateSection={navigateToSection}
        onNavigateFreeSubTab={(tab) => navigateToSection('free_zone', tab)}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenNotifications={() => setIsNotificationsOpen(true)}
      />

      {/* Section A: Free Zone Sub-Navigation Bar */}
      {activeSection === 'free_zone' && (
        <div className="border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#09090B]">
          <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2">
            <SlidingTabRail
              items={freeSubTabs}
              value={freeSubTab}
              onChange={(next) => navigateToSection('free_zone', next)}
              ariaLabel="أقسام التوصيات والأسواق"
              variant="subnav"
              size="md"
            />
          </div>
        </div>
      )}

      <main className="flex-1 max-w-[1440px] w-full min-w-0 mx-auto px-3 sm:px-6 py-5 sm:py-8">
        <Suspense fallback={<ViewFallback />}>
          {/* HOME LANDING */}
          {activeSection === 'home' && (
            <HomeLandingView
              onNavigate={navigateToSection}
              onOpenAuth={() => setIsAuthOpen(true)}
              onOpenChartPair={handleOpenChartByPair}
            />
          )}

          {/* SECTION A: FREE ZONE */}
          {activeSection === 'free_zone' && (
            <>
              {freeSubTab === 'signals' && (
                <SignalsDeskView
                  tierScope="FREE"
                  title="التوصيات المباشرة"
                  subtitle="إشارات فورية محدثة من بيانات Binance و BingX."
                  onSelectSignal={setSelectedSignal}
                  onCopySuccess={showToast}
                  onOpenAuth={() => setIsAuthOpen(true)}
                  onGoToPaidSection={() => navigateToSection('paid_zone')}
                />
              )}
              {freeSubTab === 'scalp' && (
                <SignalsDeskView
                  tierScope="FREE"
                  forcedStyle="SCALP"
                  title="صفقات السكالب السريعة"
                  subtitle="فرص مضاربة على إطارات 5m و 15m."
                  onSelectSignal={setSelectedSignal}
                  onCopySuccess={showToast}
                  onOpenAuth={() => setIsAuthOpen(true)}
                  onGoToPaidSection={() => navigateToSection('paid_zone')}
                />
              )}
              {freeSubTab === 'swing' && (
                <SignalsDeskView
                  tierScope="FREE"
                  forcedStyle="SWING"
                  title="صفقات السوينغ"
                  subtitle="صفقات متوسطة المدى على إطارات 1h و 4h."
                  onSelectSignal={setSelectedSignal}
                  onCopySuccess={showToast}
                  onOpenAuth={() => setIsAuthOpen(true)}
                  onGoToPaidSection={() => navigateToSection('paid_zone')}
                />
              )}
              {freeSubTab === 'markets' && (
                <MarketsExplorerView
                  onSelectAnalyzedSignal={setSelectedSignal}
                  onOpenChartPair={handleOpenChartByPair}
                  onOpenNewsTab={() => navigateToSection('free_zone', 'news')}
                  onNotify={showToast}
                />
              )}
              {freeSubTab === 'news' && (
                <MarketNewsView onOpenChartPair={handleOpenChartByPair} onNotify={showToast} />
              )}
              {freeSubTab === 'charts' && <LiveChartsView isDark={isDark} />}
              {freeSubTab === 'pulse' && <MarketPulseView isDark={isDark} />}
              {freeSubTab === 'performance' && <PerformanceView isDark={isDark} />}
            </>
          )}

          {/* 007 SQUARE SOCIAL & LIVE STREAMING */}
          {activeSection === 'square' && (
            <Square007View
              onNotify={showToast}
              onOpenAuth={() => setIsAuthOpen(true)}
              onOpenProfile={() => navigateToSection('profile')}
            />
          )}

          {/* MEME COINS SECTION */}
          {activeSection === 'memes' && (
            <MemeCoinsView
              onOpenAuth={() => setIsAuthOpen(true)}
              onGoToVip={() => navigateToSection('paid_zone')}
              onNotify={showToast}
            />
          )}

          {/* PROP FIRMS HUB */}
          {activeSection === 'prop_firms' && (
            <PropFirmsView
              onNotify={showToast}
              onGoToSignals={() => navigateToSection('free_zone', 'signals')}
            />
          )}

          {/* SECTION B: PAID VIP ZONE */}
          {activeSection === 'paid_zone' && (
            <PaidVipSectionView
              onOpenAuth={() => setIsAuthOpen(true)}
              onGoToProfile={() => navigateToSection('profile')}
              onGoToMemes={() => navigateToSection('memes')}
              onNotify={showToast}
              onSelectSignal={setSelectedSignal}
            />
          )}

          {/* PROFILE & ACCOUNT */}
          {activeSection === 'profile' && (
            <ProfileView
              onOpenAuth={() => setIsAuthOpen(true)}
              onGoToPaidSection={() => navigateToSection('paid_zone')}
              onNotify={showToast}
            />
          )}

          {/* ADMIN PANEL (Strictly locked to server-confirmed admin account) */}
          {activeSection === 'admin' && isAdmin && <AdminDashboardView onNotify={showToast} />}
        </Suspense>

        <RiskDisclaimer className="mt-8" />
      </main>

      <footer className="max-w-[1440px] w-full mx-auto px-3 sm:px-6 pt-6 border-t border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-[#94A3B8] flex flex-col lg:flex-row items-center justify-between gap-4 text-center lg:text-right">
        <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2">
          <span
            dir="ltr"
            className="font-bold text-[#0F172A] dark:text-white font-display"
          >
            Alliance<span className="text-[#0055FF]">-</span>strategy
          </span>
          <span aria-hidden="true">·</span>
          <span>توصيات الذهب والعملات الرقمية وعملات ميم Solana</span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <BingxCtaButton variant="compact" />
          <SupportButton variant="full" />
        </div>
      </footer>

      <Suspense fallback={null}>
        {isAuthOpen && (
          <AuthModal
            isOpen={isAuthOpen}
            onClose={() => setIsAuthOpen(false)}
            onNotify={showToast}
          />
        )}

        {isNotificationsOpen && (
          <NotificationCenterModal
            isOpen={isNotificationsOpen}
            onClose={() => setIsNotificationsOpen(false)}
            onNotify={showToast}
          />
        )}

        {selectedSignal && (
          <SignalDetailDrawer
            signal={selectedSignal}
            livePrice={tickers[selectedSignal.pair]?.price}
            hasAlert={alertSignalIds.includes(selectedSignal.id)}
            onToggleAlert={handleToggleAlert}
            onClose={() => setSelectedSignal(null)}
            onCopySuccess={showToast}
            onOpenChart={handleOpenChartFromSignal}
          />
        )}
      </Suspense>

      {toastMsg && (
        <div className="fixed bottom-20 md:bottom-6 left-6 z-50 max-w-sm rounded-xl bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] px-4 py-3 border border-slate-700 dark:border-slate-200 flex items-center gap-2.5 text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <MarketProvider>
          <AppShell />
        </MarketProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
