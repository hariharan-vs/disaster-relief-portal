import type { SavedSubmissionRef } from '../types/portal';

const STORAGE_KEY = 'drp_my_submissions_v1';
const MAX_ITEMS = 25;

export function getSavedSubmissions(): SavedSubmissionRef[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSubmissionRef(ref: SavedSubmissionRef): void {
  const existing = getSavedSubmissions().filter(
    (item) => item.trackingShortCode !== ref.trackingShortCode,
  );
  const next = [ref, ...existing].slice(0, MAX_ITEMS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
