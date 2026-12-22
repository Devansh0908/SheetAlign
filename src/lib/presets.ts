import { SheetPresetTemplate } from '../types';

export const PRESETS_STORAGE_KEY = 'sheetalign_presets_v1';

export const BUILT_IN_PRESETS: SheetPresetTemplate[] = [
  {
    id: 'builtin_a4_clean',
    name: 'A4 Clean (5 mm margin)',
    builtIn: true,
    sheet: {
      preset: 'a4',
      orientation: 'portrait',
      widthMm: 210,
      heightMm: 297,
      marginMm: 5,
      gapMm: 4,
      gridStepMm: 10,
    },
    guides: { showCutLines: true, showCropMarks: false, showMargin: true },
    usedZones: [],
  },
  {
    id: 'builtin_a4_reused_top',
    name: 'A4 Reused (Top Half Used)',
    builtIn: true,
    sheet: {
      preset: 'a4',
      orientation: 'portrait',
      widthMm: 210,
      heightMm: 297,
      marginMm: 5,
      gapMm: 4,
      gridStepMm: 10,
    },
    guides: { showCutLines: true, showMargin: true },
    usedZones: [
      { label: 'Used (Top)', xMm: 0, yMm: 0, widthMm: 210, heightMm: 148.5 },
    ],
  },
  {
    id: 'builtin_4x6_label',
    name: '4×6" Shipping Label',
    builtIn: true,
    sheet: {
      preset: 'label4x6',
      orientation: 'portrait',
      widthMm: 101.6,
      heightMm: 152.4,
      marginMm: 2,
      gapMm: 2,
      gridStepMm: 5,
    },
    guides: { showCutLines: false, showCropMarks: false, showMargin: true },
    usedZones: [],
  },
];

export function loadCustomPresets(): SheetPresetTemplate[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomPresets(presets: SheetPresetTemplate[]): void {
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore quota errors
  }
}
