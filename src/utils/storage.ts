import type { MugguComponent, MugguDesign } from '../types/muggu';
import { sanitizeComponent, sanitizeDesign } from './validate';

const CUSTOM_COMPONENTS_KEY = 'chukkala_muggulu_custom_components_v1';
const SAVED_MUGGULU_KEY = 'chukkala_muggulu_saved_designs_v1';
const ACTIVE_MUGGU_KEY = 'chukkala_muggulu_active_draft_v1';

export function loadCustomComponents(): MugguComponent[] {
  try {
    const raw = localStorage.getItem(CUSTOM_COMPONENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeComponent)
      .filter((c): c is MugguComponent => c !== null)
      .map((c) => ({ ...c, builtIn: false }));
  } catch {
    return [];
  }
}

export function saveCustomComponents(components: MugguComponent[]): void {
  try {
    localStorage.setItem(CUSTOM_COMPONENTS_KEY, JSON.stringify(components));
  } catch {
    // Ignore quota errors
  }
}

export function loadSavedMuggulu(): MugguDesign[] {
  try {
    const raw = localStorage.getItem(SAVED_MUGGULU_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeDesign)
      .filter((d): d is MugguDesign => d !== null)
      .map((d) => ({ ...d, builtIn: false }));
  } catch {
    return [];
  }
}

export function saveSavedMuggulu(muggulu: MugguDesign[]): void {
  try {
    localStorage.setItem(SAVED_MUGGULU_KEY, JSON.stringify(muggulu));
  } catch {
    // Ignore quota errors
  }
}

export function loadActiveDraft(): MugguDesign | null {
  try {
    const raw = localStorage.getItem(ACTIVE_MUGGU_KEY);
    if (!raw) return null;
    return sanitizeDesign(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveActiveDraft(design: MugguDesign): void {
  try {
    localStorage.setItem(ACTIVE_MUGGU_KEY, JSON.stringify(design));
  } catch {
    // Ignore quota errors
  }
}
