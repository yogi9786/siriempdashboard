/**
 * Standard Jewelry Schemes for Siri Samruddhi Gold Palace
 * 3 active schemes:
 * 1. SIRI SAMRUDDHI GOLDEN NIDHI (One-Time Payment, 2 pts)
 * 2. SAMRUDDHI GOLDEN DREAM (Monthly Savings, 5 pts)
 * 3. SIRISAMRUDDHI GOLDEN AMBARI (Monthly Savings, 3 pts)
 */

export const SCHEMES = [
  'SIRI SAMRUDDHI GOLDEN NIDHI',
  'SAMRUDDHI GOLDEN DREAM',
  'SIRISAMRUDDHI GOLDEN AMBARI',
] as const;

export type SchemeName = (typeof SCHEMES)[number];

export const SCHEME_NONE = 'None' as const;

export const DEFAULT_SCHEME: SchemeName = 'SIRI SAMRUDDHI GOLDEN NIDHI';

export const SCHEMES_WITH_NONE = [
  SCHEME_NONE,
  ...SCHEMES,
] as const;

export const isRealScheme = (name?: string | null): boolean => {
  if (!name) return false;
  const trimmed = name.trim();
  return (
    trimmed !== '' &&
    trimmed.toLowerCase() !== 'none' &&
    trimmed.toLowerCase() !== 'no scheme' &&
    trimmed.toLowerCase() !== '-- no scheme / none --'
  );
};

export interface SchemeFormConfig {
  defaultGroupCode: string;
  isOneTime: boolean;
  amountOptions: number[] | null; // null = free-form input (e.g. Nidhi)
  points: number;
  badge: string;
  description: string;
}

export const SCHEME_FORM_CONFIG: Record<SchemeName, SchemeFormConfig> = {
  'SIRI SAMRUDDHI GOLDEN NIDHI': {
    defaultGroupCode: 'SSGN',
    isOneTime: true,
    amountOptions: null,
    points: 2,
    badge: 'Nidhi • One-Time (+2 Pts)',
    description: 'One-time gold treasure purchase / deposit scheme with weight calculation',
  },
  'SAMRUDDHI GOLDEN DREAM': {
    defaultGroupCode: 'HO J',
    isOneTime: false,
    amountOptions: [2000, 3000, 4000, 5000, 8000, 10000, 15000, 20000, 25000, 50000],
    points: 5,
    badge: 'Dream • Monthly (+5 Pts)',
    description: 'Monthly gold savings plan (₹2,000 – ₹50,000)',
  },
  'SIRISAMRUDDHI GOLDEN AMBARI': {
    defaultGroupCode: 'YLSGA',
    isOneTime: false,
    amountOptions: [3000, 5000, 6000, 8000, 10000, 12000, 15000, 20000, 25000, 30000, 50000],
    points: 3,
    badge: 'Ambari • Monthly (+3 Pts)',
    description: 'Royal heritage monthly savings plan (₹3,000 – ₹50,000)',
  },
};

export const PAYMENT_MODES = [
  'Cash',
  'Cheque',
  'Card',
  'E-Tran',
  'Others',
  'GV',
  'Advance',
] as const;

export const MEMBER_TYPES = ['New', 'Existing', 'Privilege'] as const;

export const getSchemeConfig = (name?: string | null): SchemeFormConfig => {
  const u = (name || '').toUpperCase();
  if (u.includes('NIDHI')) return SCHEME_FORM_CONFIG['SIRI SAMRUDDHI GOLDEN NIDHI'];
  if (u.includes('AMBARI')) return SCHEME_FORM_CONFIG['SIRISAMRUDDHI GOLDEN AMBARI'];
  return SCHEME_FORM_CONFIG['SAMRUDDHI GOLDEN DREAM'];
};

export const SCHEME_DETAILS: Record<
  string,
  {
    badge: string;
    description: string;
    icon: string;
    color: string;
  }
> = {
  'SIRI SAMRUDDHI GOLDEN NIDHI': {
    badge: 'Nidhi Plan',
    description: 'One-time auspicious gold treasure scheme',
    icon: '🏛️',
    color: 'from-yellow-600 to-amber-700',
  },
  'SAMRUDDHI GOLDEN DREAM': {
    badge: 'Dream Plan',
    description: 'Premier monthly gold savings & wealth creation scheme',
    icon: '✨',
    color: 'from-amber-500 to-yellow-600',
  },
  'SIRISAMRUDDHI GOLDEN AMBARI': {
    badge: 'Ambari Plan',
    description: 'Royal bridal advance booking & heritage gold scheme',
    icon: '👑',
    color: 'from-amber-600 to-orange-600',
  },
  // Legacy aliases
  'SIRISAMRUDDHI GOLDEN DREAMS': {
    badge: 'Dreams Plan',
    description: 'Premier monthly gold savings & wealth creation scheme',
    icon: '✨',
    color: 'from-amber-500 to-yellow-600',
  },
  'SIRISAMRUDDHI GOLDEN NIDHI': {
    badge: 'Nidhi Plan',
    description: 'One-time auspicious gold treasure scheme',
    icon: '🏛️',
    color: 'from-yellow-600 to-amber-700',
  },
};
