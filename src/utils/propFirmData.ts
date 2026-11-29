export interface PropFirmChallenge {
  id: string;
  name: string;
  label?: string;
  steps: number;
  phases?: number;
  profitTarget1: string;
  profitTarget2?: string;
  phase1TargetPct: number;
  phase2TargetPct: number;
  dailyDrawdownPct: number;
  maxDrawdownPct: number;
  profitSplitPct: number;
  maxDailyLoss: string;
  maxTotalLoss: string;
  minTradingDays: number;
  timeLimitDays?: number | string;
  priceUsd: number;
}

export interface PropFirmItemMinimal {
  name: string;
  logoUrl: string | string[];
  accentHex: string;
  monogram: string;
}

export interface PropFirmItem {
  id: string;
  name: string;
  arabicName: string;
  logoUrl: string | string[];
  accentHex: string;
  monogram: string;
  tagline: string;
  arabicTagline: string;
  focusLabel: string;
  focusCategory: 'forex_gold' | 'crypto' | 'all';
  referralCode: string;
  referralUrl: string;
  profitSplit: string;
  maxProfitSplitPct: number;
  maxAllocation: string;
  maxCapitalUsd: number;
  challengeFee10k: number;
  startingFeeUsd: number;
  scalingCapUsd: number;
  payoutSpeed: string;
  payoutCadence: string;
  foundedYear: number;
  platforms: string[];
  features: string[];
  highlights: string[];
  challenges: PropFirmChallenge[];
  accountSizesUsd: number[];
  allowsGoldXau: boolean;
  allowsCrypto: boolean;
  hasInstantFunding: boolean;
  allowsNewsTrading: boolean;
  allowsWeekendHolding: boolean;
  allowsEA: boolean;
  cautionNote?: string;
  rating: number;
  isVipRecommended?: boolean;
}

export type PropFirmFocus = 'all' | 'instant' | '2phase' | 'forex_gold' | 'crypto' | 'high_split' | 'low_fee';

export const PROP_FIRMS_LIST: PropFirmItem[] = [
  {
    id: 'propw',
    name: 'PropW',
    arabicName: 'بروب دبليو',
    logoUrl: [
      '/prop-logos/propw-icon.svg',
      'https://www.google.com/s2/favicons?domain=propw.com&sz=128',
      'https://www.propw.com/favicon.ico',
    ],
    accentHex: '#0284C7',
    monogram: 'PW',
    tagline: 'Institutional-grade prop firm with ultra-fast payouts and exceptional execution.',
    arabicTagline: 'منصة تمويل مؤسسية رائدة مع سرعة فائقة في معالجة الأرباح وسحبها دون قيود.',
    focusLabel: 'الأقوى في سرعة السحب',
    focusCategory: 'forex_gold',
    referralCode: '26587413',
    referralUrl: 'https://www.propw.com/en_US/referral-code?r=26587413',
    profitSplit: 'حتى 90%',
    maxProfitSplitPct: 90,
    maxAllocation: '$200,000',
    maxCapitalUsd: 200000,
    challengeFee10k: 89,
    startingFeeUsd: 89,
    scalingCapUsd: 1000000,
    payoutSpeed: 'فوري (أوتوماتيكي)',
    payoutCadence: 'عند الطلب (خلال ساعات)',
    foundedYear: 2023,
    platforms: ['MT5', 'PropW Trader'],
    features: ['سحب أرباح فوري', 'دون قيود على تداول الأخبار', 'رافعة مالية 1:100', 'منصة MT5 متطورة'],
    highlights: ['سرعة فائقة في السحب الأوتوماتيكي', 'دعم كامل للتداول وقت الأخبار', 'لوحة تحكم شفافة واحترافية'],
    challenges: [
      {
        id: '1',
        name: 'تحدي المرحلة الواحدة',
        label: 'مرحلة واحدة سريعة',
        steps: 1,
        phases: 1,
        profitTarget1: '10%',
        phase1TargetPct: 10,
        phase2TargetPct: 0,
        dailyDrawdownPct: 4,
        maxDrawdownPct: 8,
        profitSplitPct: 90,
        maxDailyLoss: '4%',
        maxTotalLoss: '8%',
        minTradingDays: 1,
        timeLimitDays: 'غير محدود',
        priceUsd: 89,
      },
      {
        id: '2',
        name: 'تحدي المرحلتين الكلاسيكي',
        label: 'مرحلتين احترافي',
        steps: 2,
        phases: 2,
        profitTarget1: '8%',
        profitTarget2: '5%',
        phase1TargetPct: 8,
        phase2TargetPct: 5,
        dailyDrawdownPct: 5,
        maxDrawdownPct: 10,
        profitSplitPct: 90,
        maxDailyLoss: '5%',
        maxTotalLoss: '10%',
        minTradingDays: 3,
        timeLimitDays: 'غير محدود',
        priceUsd: 79,
      },
    ],
    accountSizesUsd: [5000, 10000, 25000, 50000, 100000, 200000],
    allowsGoldXau: true,
    allowsCrypto: true,
    hasInstantFunding: false,
    allowsNewsTrading: true,
    allowsWeekendHolding: true,
    allowsEA: true,
    cautionNote: 'يجب الالتزام بحد الخسارة اليومي 4% لضمان عدم خرق الحساب.',
    rating: 4.9,
    isVipRecommended: true,
  },
  {
    id: 'finotive',
    name: 'Finotive Funding',
    arabicName: 'فينوتيف فاندينج',
    logoUrl: [
      '/prop-logos/finotive.png',
      'https://www.google.com/s2/favicons?domain=finotivefunding.com&sz=128',
      'https://finotivefunding.com/favicon.ico',
    ],
    accentHex: '#7C3AED',
    monogram: 'FF',
    tagline: 'Flexible funding programs tailored for elite professional traders.',
    arabicTagline: 'برامج تمويل مرنة ومتنوعة تناسب جميع استراتيجيات التداول الاحترافية.',
    focusLabel: 'أعلى نسبة أرباح',
    focusCategory: 'all',
    referralCode: 'V4ZP7XY',
    referralUrl: 'https://finotivefunding.com/V4ZP7XY',
    profitSplit: 'حتى 95%',
    maxProfitSplitPct: 95,
    maxAllocation: '$300,000',
    maxCapitalUsd: 300000,
    challengeFee10k: 95,
    startingFeeUsd: 95,
    scalingCapUsd: 2000000,
    payoutSpeed: 'خلال 24 ساعة',
    payoutCadence: 'أسبوعي / شهري',
    foundedYear: 2021,
    platforms: ['MT4', 'MT5', 'Finotive Platform'],
    features: ['برامج حسابات ممولة بدون وقت محدد', 'إمكانية السحب اليومي', 'دعم فني مباشر 24/7'],
    highlights: ['أرباح تصل إلى 95%', 'حسابات فورية ومرحلتين', 'مرونة عالية في قواعد التداول'],
    challenges: [
      {
        id: 'f1',
        name: 'فينوتيف كلاسيك مرحلتين',
        label: 'مرحلتين',
        steps: 2,
        phases: 2,
        profitTarget1: '10%',
        profitTarget2: '5%',
        phase1TargetPct: 10,
        phase2TargetPct: 5,
        dailyDrawdownPct: 5,
        maxDrawdownPct: 10,
        profitSplitPct: 95,
        maxDailyLoss: '5%',
        maxTotalLoss: '10%',
        minTradingDays: 3,
        timeLimitDays: 'غير محدود',
        priceUsd: 95,
      },
    ],
    accountSizesUsd: [10000, 25000, 50000, 100000, 200000, 300000],
    allowsGoldXau: true,
    allowsCrypto: true,
    hasInstantFunding: true,
    allowsNewsTrading: true,
    allowsWeekendHolding: true,
    allowsEA: true,
    rating: 4.8,
    isVipRecommended: true,
  },
  {
    id: 'wemastertrade',
    name: 'WeMasterTrade',
    arabicName: 'وي ماستر تريد',
    logoUrl: [
      '/prop-logos/wemastertrade.png',
      'https://www.google.com/s2/favicons?domain=wemastertrade.com&sz=128',
      'https://my.wemastertrade.com/favicon.ico',
    ],
    accentHex: '#059669',
    monogram: 'WMT',
    tagline: 'Real market conditions and competitive spreads for serious traders.',
    arabicTagline: 'بيئة تداول حقيقية مع شروط مرنة وسبريد تنافسي للغاية.',
    focusLabel: 'أقل تكلفة رسوم',
    focusCategory: 'forex_gold',
    referralCode: 'BF000395',
    referralUrl: 'https://my.wemastertrade.com/register?ref=BF000395',
    profitSplit: 'حتى 90%',
    maxProfitSplitPct: 90,
    maxAllocation: '$400,000',
    maxCapitalUsd: 400000,
    challengeFee10k: 79,
    startingFeeUsd: 79,
    scalingCapUsd: 1500000,
    payoutSpeed: 'أسبوعي منتظم',
    payoutCadence: 'كل أسبوعين',
    foundedYear: 2022,
    platforms: ['MT5', 'cTrader'],
    features: ['تداول فوركس وعملات رقمية وذهب', 'منصة تداول احترافية', 'أدوات تحليل متقدمة مجانية'],
    highlights: ['رسوم تحدي منخفضة جداً', 'سبريد منعدم على حسابات VIP', 'دعم كامل للاكسبيرتات (EA)'],
    challenges: [
      {
        id: 'w1',
        name: 'تحدي وي ماستر القياسي',
        label: 'مرحلتين',
        steps: 2,
        phases: 2,
        profitTarget1: '8%',
        profitTarget2: '4%',
        phase1TargetPct: 8,
        phase2TargetPct: 4,
        dailyDrawdownPct: 5,
        maxDrawdownPct: 10,
        profitSplitPct: 90,
        maxDailyLoss: '5%',
        maxTotalLoss: '10%',
        minTradingDays: 2,
        timeLimitDays: 'غير محدود',
        priceUsd: 79,
      },
    ],
    accountSizesUsd: [5000, 10000, 25000, 50000, 100000, 400000],
    allowsGoldXau: true,
    allowsCrypto: true,
    hasInstantFunding: false,
    allowsNewsTrading: true,
    allowsWeekendHolding: true,
    allowsEA: true,
    rating: 4.8,
    isVipRecommended: false,
  },
  {
    id: 'fundingpips',
    name: 'Funding Pips',
    arabicName: 'فاندينج بيبس',
    logoUrl: [
      '/prop-logos/fundingpips.png',
      'https://www.google.com/s2/favicons?domain=fundingpips.com&sz=128',
      'https://app.fundingpips.com/favicon.ico',
    ],
    accentHex: '#D97706',
    monogram: 'FP',
    tagline: 'The trader-first prop firm with transparent rules and excellent reputation.',
    arabicTagline: 'واحدة من أشهر شركات التمويل العالمية للمتداولين المحترفين بشفافية تامة.',
    focusLabel: 'الأكثر ثقة وشعبية',
    focusCategory: 'all',
    referralCode: 'G8U45WEA',
    referralUrl: 'https://app.fundingpips.com/register?referral_code=G8U45WEA',
    profitSplit: 'حتى 90%',
    maxProfitSplitPct: 90,
    maxAllocation: '$300,000',
    maxCapitalUsd: 300000,
    challengeFee10k: 85,
    startingFeeUsd: 85,
    scalingCapUsd: 2000000,
    payoutSpeed: 'فوري عند الطلب',
    payoutCadence: 'عند الطلب',
    foundedYear: 2022,
    platforms: ['MT5', 'Match-Trader'],
    features: ['تقييم مرحلتين سهل وواضح', 'سبريد منعدم على الأزواج الرئيسية', 'برنامج مكافآت الولاء'],
    highlights: ['سمعة عالمية ممتازة بين المتداولين العرب', 'سرعة قياسية في تفعيل الحسابات الممولة', 'دعم جميع الاستراتيجيات'],
    challenges: [
      {
        id: 'fp1',
        name: 'تقييم فاندينج بيبس الاحترافي',
        label: 'مرحلتين',
        steps: 2,
        phases: 2,
        profitTarget1: '8%',
        profitTarget2: '5%',
        phase1TargetPct: 8,
        phase2TargetPct: 5,
        dailyDrawdownPct: 5,
        maxDrawdownPct: 10,
        profitSplitPct: 90,
        maxDailyLoss: '5%',
        maxTotalLoss: '10%',
        minTradingDays: 3,
        timeLimitDays: 'غير محدود',
        priceUsd: 85,
      },
    ],
    accountSizesUsd: [5000, 10000, 25000, 50000, 100000, 300000],
    allowsGoldXau: true,
    allowsCrypto: true,
    hasInstantFunding: false,
    allowsNewsTrading: true,
    allowsWeekendHolding: true,
    allowsEA: true,
    rating: 4.9,
    isVipRecommended: true,
  },
];

export const PROP_PASSING_CHECKLIST = [
  { id: 'risk_mgmt', title: 'إدارة المخاطر الصارمة', desc: 'عدم تجاوز 1% خسارة في الصفقة الواحدة والالتزام بالحد الأقصى اليومي.', detail: 'حافظ على مخاطرة ثابتة بكل صفقة.' },
  { id: 'news_rule', title: 'تجنب تداول الأخبار القوية', desc: 'الابتعاد عن فتح صفقات قبل وبعد صدور بيانات التضخم أو الفائدة بـ 15 دقيقة.', detail: 'الالتزام بأوقات إيقاف التداول وقت الأخبار.' },
  { id: 'lot_scaling', title: 'التدرج في حجم العقود', desc: 'الحفاظ على ثبات حجم الوت (Lot Size) وعدم المضاعفة العشوائية عند الخسارة.', detail: 'تجنب القفزات الكبيرة في حجم العقود.' },
  { id: 'consistency', title: 'تحقيق الاستمرارية', desc: 'التركيز على ارباح مستقرة بدلاً من السعي خلف صفقة واحدة ضخمة.', detail: 'الاستمرارية أهم من الأرباح السريعة.' },
];

export function applyPropFirmOverrides(adminConfigs?: Record<string, any> | any[] | null): PropFirmItem[] {
  try {
    const saved = localStorage.getItem('alliance_prop_firms_admin_v1');
    const configs = adminConfigs || (saved ? JSON.parse(saved) : null);
    if (!configs) return PROP_FIRMS_LIST;

    return PROP_FIRMS_LIST.map((firm) => {
      let found: any = null;
      if (Array.isArray(configs)) {
        found = configs.find((c: any) => c.id === firm.id || c.firmId === firm.id);
      } else if (typeof configs === 'object') {
        found = configs[firm.id];
      }
      if (!found) return firm;
      return {
        ...firm,
        name: found.name || firm.name,
        referralCode: found.referralCode || found.code || firm.referralCode,
        referralUrl: found.referralUrl || found.url || firm.referralUrl,
        profitSplit: found.profitSplit || firm.profitSplit,
        maxAllocation: found.maxAllocation || firm.maxAllocation,
        challengeFee10k: found.challengeFee10k !== undefined ? Number(found.challengeFee10k) : firm.challengeFee10k,
      };
    });
  } catch (e) {
    return PROP_FIRMS_LIST;
  }
}
