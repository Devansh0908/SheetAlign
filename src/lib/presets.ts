import { AppSettings, SavedAsset, SavedSnippet, SheetPresetTemplate } from '../types';

export const PRESETS_STORAGE_KEY = 'sheetalign_presets_v1';
export const SETTINGS_STORAGE_KEY = 'sheetalign_settings_v1';
export const SAVED_ASSETS_KEY = 'sheetalign_saved_assets_v1';
export const SAVED_SNIPPETS_KEY = 'sheetalign_saved_snippets_v1';
export const AUTOSAVE_KEY = 'sheetalign_autosave_v1';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  unit: 'mm',
  screenDpiScale: 1.0,
  printerOffsetXMm: 0,
  printerOffsetYMm: 0,
  inkSaver: false,
  watermarkText: '',
  footerEnabled: false,
  footerPrefix: '',
  autoSave: true,
  onboardingDone: false,
};

export const BUILT_IN_PRESETS: SheetPresetTemplate[] = [
  {
    id: 'builtin_a4_clean',
    name: 'A4 Clean (5 mm margin)',
    builtIn: true,
    category: 'sheet',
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
    category: 'sheet',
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
    name: '4×6" Thermal Label',
    builtIn: true,
    category: 'courier',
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
  {
    id: 'builtin_shiprocket_4up',
    name: 'Shiprocket / Delhivery (4-Up A4)',
    builtIn: true,
    category: 'courier',
    gridCount: 4,
    sheet: {
      preset: 'a4',
      orientation: 'portrait',
      widthMm: 210,
      heightMm: 297,
      marginMm: 5,
      gapMm: 4,
      gridStepMm: 10,
    },
    guides: { showCutLines: true, showCropMarks: false, autoTrimOnUpload: true },
    usedZones: [],
  },
  {
    id: 'builtin_amazon_2up',
    name: 'Amazon / Flipkart (2-Up A4)',
    builtIn: true,
    category: 'courier',
    gridCount: 2,
    sheet: {
      preset: 'a4',
      orientation: 'portrait',
      widthMm: 210,
      heightMm: 297,
      marginMm: 5,
      gapMm: 5,
      gridStepMm: 10,
    },
    guides: { showCutLines: true, autoTrimOnUpload: true },
    usedZones: [],
  },
  {
    id: 'builtin_meesho_6up',
    name: 'Meesho / Small Labels (6-Up A4)',
    builtIn: true,
    category: 'courier',
    gridCount: 6,
    sheet: {
      preset: 'a4',
      orientation: 'portrait',
      widthMm: 210,
      heightMm: 297,
      marginMm: 4,
      gapMm: 3,
      gridStepMm: 10,
    },
    guides: { showCutLines: true, autoTrimOnUpload: true },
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

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    return { ...DEFAULT_APP_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export function saveAppSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

export function loadSavedAssets(): SavedAsset[] {
  try {
    const raw = localStorage.getItem(SAVED_ASSETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistSavedAssets(assets: SavedAsset[]): void {
  try {
    localStorage.setItem(SAVED_ASSETS_KEY, JSON.stringify(assets));
  } catch {
    // Ignore quota errors
  }
}

export function loadSavedSnippets(): SavedSnippet[] {
  try {
    const raw = localStorage.getItem(SAVED_SNIPPETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistSavedSnippets(snippets: SavedSnippet[]): void {
  try {
    localStorage.setItem(SAVED_SNIPPETS_KEY, JSON.stringify(snippets));
  } catch {
    // Ignore quota errors
  }
}
