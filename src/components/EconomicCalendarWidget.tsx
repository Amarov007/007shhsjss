import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Calendar, Clock, Flame, ShieldAlert } from 'lucide-react';
import { playSupportResistanceAlertSound } from '../utils/soundEffects';

interface EconomicEvent {
  id: string;
  time: string;
  currency: string;
  event: string;
  arabicEvent: string;
  importance: 'high' | 'medium' | 'low';
  actual: string;
  forecast: string;
  previous: string;
  countdownSeconds: number;
}

const INITIAL_EVENTS: EconomicEvent[] = [
  {
    id: 'e1',
    time: 'بعد 18 دقيقة',
    currency: 'USD',
    event: 'US CPI Inflation Rate (YoY)',
    arabicEvent: 'مؤشر أسعار المستهلكين الأمريكي (التضخم السنوي)',
    importance: 'high',
    actual: '--',
    forecast: '2.7%',
    previous: '2.8%',
    countdownSeconds: 1080,
  },
  {
    id: 'e2',
    time: 'بعد ساعة و 15 دقيقة',
    currency: 'EUR',
    event: 'ECB Monetary Policy Meeting & Rate Decision',
    arabicEvent: 'قرار الفائدة ومؤتمر البنك المركزي الأوروبي',
    importance: 'high',
    actual: '--',
    forecast: '3.25%',
    previous: '3.50%',
    countdownSeconds: 4500,
  },
  {
    id: 'e3',
    time: 'بعد 4 ساعات',
    currency: 'XAU',
    event: 'Gold Reserves & Central Bank Flows Report',
    arabicEvent: 'تقرير احتياطيات الذهب وتدفقات البنوك المركزية',
    importance: 'medium',
    actual: '--',
    forecast: 'إيجابي',
    previous: 'محايد',
    countdownSeconds: 14400,
  },
  {
    id: 'e4',
    time: 'غداً',
    currency: 'USD',
    event: 'Non-Farm Employment Change (NFP)',
    arabicEvent: 'تقرير الوظائف غير الزراعية (التقارير الأهم للأجور)',
    importance: 'high',
    actual: '--',
    forecast: '185K',
    previous: '142K',
    countdownSeconds: 86400,
  },
];

function formatCountdown(secs: number): string {
  if (secs <= 0) return 'صدر الآن LIVE';
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (hrs > 0) return `بعد ${hrs}س ${mins}د`;
  if (mins > 0) return `بعد ${mins}د ${s}ث`;
  return `بعد ${s} ثانية`;
}

export const EconomicCalendarWidget: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const [events, setEvents] = useState<EconomicEvent[]>(INITIAL_EVENTS);
  const [soundAlertEnabled, setSoundAlertEnabled] = useState(true);
  const [filterMode, setFilterMode] = useState<'all' | 'USD' | 'EUR' | 'XAU' | 'high'>('all');

  const filteredEvents = useMemo(() => {
    if (filterMode === 'all') return events;
    if (filterMode === 'high') return events.filter((e) => e.importance === 'high');
    return events.filter((e) => e.currency === filterMode);
  }, [events, filterMode]);

  // Live countdown ticker
  useEffect(() => {
    const timer = setInterval(() => {
      setEvents((prev) =>
        prev.map((ev) => {
          if (ev.countdownSeconds <= 0) return ev;
          const nextSec = ev.countdownSeconds - 1;
          return {
            ...ev,
            countdownSeconds: nextSec,
            time: formatCountdown(nextSec),
          };
        })
      );
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const triggeredIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!soundAlertEnabled) return;
    const justTriggered = events.find(
      (ev) =>
        ev.countdownSeconds === 0 &&
        ev.time === 'صدر الآن LIVE' &&
        !triggeredIdsRef.current.has(ev.id)
    );
    if (justTriggered) {
      triggeredIdsRef.current.add(justTriggered.id);
      playSupportResistanceAlertSound();
      onNotify(`تنبيه عاجل: صدر الآن خبر ${justTriggered.arabicEvent}! احذر تقلبات السعر.`);
    }
  }, [events, soundAlertEnabled, onNotify]);

  return (
    <div className="bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 rounded-2xl p-5 shadow-lg relative overflow-hidden">
      <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/5 rounded-full blur-2xl pointer-events-none" />

      <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100 dark:border-white/5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display font-bold text-slate-900 dark:text-white text-base">
              المفكرة الاقتصادية الحية
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              متابعة لحظية لأهم بيانات الفائدة والتضخم مع عداد تنازلي للتقلبات
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setSoundAlertEnabled(!soundAlertEnabled);
            onNotify(soundAlertEnabled ? 'تم إيقاف التنبيهات الصوتية للأخبار' : 'تم تفعيل التنبيهات الصوتية الحية');
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
            soundAlertEnabled
              ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30'
              : 'bg-slate-100 dark:bg-white/5 text-slate-400'
          }`}
          title="تنبيهات صوتية فورية عند صدور الأخبار"
        >
          <Bell className="w-3.5 h-3.5" />
          <span>{soundAlertEnabled ? 'التنبيه الصوتي مفعل' : 'صامت'}</span>
        </button>
      </div>

      {/* Interactive Currency & Impact Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        {(
          [
            { id: 'all', label: 'كل الأحداث' },
            { id: 'high', label: 'عالية الأهمية فقط' },
            { id: 'USD', label: 'USD' },
            { id: 'EUR', label: 'EUR' },
            { id: 'XAU', label: 'XAU' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterMode(tab.id)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              filterMode === tab.id
                ? 'bg-[#0055FF] text-white'
                : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filteredEvents.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-white/10 p-6 text-center space-y-2 text-xs text-slate-500 dark:text-[#94A3B8]">
            <div>لا توجد أحداث اقتصادية مطابقة لهذا الفلتر حالياً.</div>
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className="px-3 py-1.5 rounded-lg bg-[#0055FF] text-white font-semibold cursor-pointer"
            >
              إظهار كل الأحداث
            </button>
          </div>
        ) : (
          filteredEvents.map((ev) => {
          const isUrgent = ev.countdownSeconds <= 1200; // less than 20 mins
          return (
            <div
              key={ev.id}
              className={`p-3.5 rounded-xl border transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-3 ${
                isUrgent
                  ? 'bg-amber-500/5 border-amber-500/30 dark:bg-amber-500/10'
                  : 'bg-slate-50 dark:bg-white/[0.02] border-slate-200 dark:border-white/5'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-lg bg-slate-900 dark:bg-white/10 text-white font-mono font-bold text-xs flex items-center justify-center shrink-0">
                  {ev.currency}
                </div>
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {ev.arabicEvent}
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-bold flex items-center gap-1 ${
                        ev.importance === 'high'
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                      }`}
                    >
                      <Flame className="w-3 h-3" />
                      {ev.importance === 'high' ? 'أهمية عالية (تقلبات قوية)' : 'أهمية متوسطة'}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                    <span>السابق: <strong className="text-slate-700 dark:text-slate-300 font-mono">{ev.previous}</strong></span>
                    <span>المتوقع: <strong className="text-slate-700 dark:text-slate-300 font-mono">{ev.forecast}</strong></span>
                    <span>الفعلي: <strong className="text-blue-600 dark:text-blue-400 font-mono font-bold">{ev.actual}</strong></span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                <div
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold ${
                    isUrgent
                      ? 'bg-rose-500 text-white'
                      : 'bg-slate-200 dark:bg-white/10 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{ev.time}</span>
                </div>
              </div>
            </div>
          );
        })
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/5 flex items-center justify-between text-xs text-slate-500">
        <span className="flex items-center gap-1">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
          تنبيه تداول: يُنصح بإغلاق الصفقات أو تفعيل وقف الخسارة قبل صدور بيانات التضخم والفائدة بـ 10 دقائق.
        </span>
        <span className="font-mono text-blue-600 dark:text-blue-400 font-bold">مباشر 24/7</span>
      </div>
    </div>
  );
};
