export const COMPANY_DESIGNATIONS: string[] = [
  'SALES EXECUTIVE',
  'SENIOR SALES EXECUTIVE',
  'TRAINEE SALES EXECUTIVE',
  'CASHIER',
];

export const MANAGER_DESIGNATIONS: string[] = [
  'FLOOR MANAGER',
  'ASST FLOOR MANAGER',
  'COUNTER MANAGER',
  'MARKETING MANAGER',
];

const CUSTOM_DESIGNATIONS_KEY = 'siri_custom_designations';

export function getCustomDesignations(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_DESIGNATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x.trim()) : [];
  } catch {
    return [];
  }
}

export function saveCustomDesignation(designation: string): string[] {
  const clean = designation.trim().toUpperCase();
  if (!clean) return getCustomDesignations();
  const existing = getCustomDesignations();
  if (!existing.includes(clean)) {
    const updated = [...existing, clean];
    try {
      localStorage.setItem(CUSTOM_DESIGNATIONS_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }
    return updated;
  }
  return existing;
}
