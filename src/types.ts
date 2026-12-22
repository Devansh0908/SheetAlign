export type ThemeMode = 'dark' | 'light';
export type PaperPresetId = 'a4' | 'a5' | 'letter' | 'legal' | 'label4x6' | 'custom';
export type Orientation = 'portrait' | 'landscape';
export type ItemKind = 'image' | 'pdf' | 'text';
export type TextAlign = 'left' | 'center' | 'right';
export type SnapTarget = 'tl' | 'tr' | 'bl' | 'br' | 'center' | 'top' | 'bottom' | 'left' | 'right';
export type GroupAlignMode = 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom';
export type UsedZonePreset = 'top-half' | 'bottom-half' | 'left-half' | 'right-half';

export interface SheetConfig {
  preset: PaperPresetId;
  orientation: Orientation;
  widthMm: number;
  heightMm: number;
  marginMm: number;
  gapMm: number;
  gridStepMm: number;
}

export interface GuideSettings {
  showGrid: boolean;
  showRulers: boolean;
  showMargin: boolean;
  showCutLines: boolean;
  showCropMarks: boolean;
  snapEnabled: boolean;
  autoTrimOnUpload: boolean;
}

export interface CropInsets {
  topMm: number;
  rightMm: number;
  bottomMm: number;
  leftMm: number;
}

export interface NormalizedBox {
  x: number; // 0..1 from left
  y: number; // 0..1 from top
  w: number; // 0..1 width
  h: number; // 0..1 height
}

export interface MediaAsset {
  rawDataUrl: string;
  rawWidthPx: number;
  rawHeightPx: number;
  naturalWidthMm: number;
  naturalHeightMm: number;
  trimmedDataUrl: string;
  trimmedWidthPx: number;
  trimmedHeightPx: number;
  trimmedWidthMm: number;
  trimmedHeightMm: number;
  trimBoxNorm: NormalizedBox; // normalized crop region inside original page
  hasTrimmedDiff: boolean;
  trimThreshold: number;
  trimPaddingMm: number;
  // Vector-native PDF reference (bytes cached in memory outside JSON serialization)
  pdfKey?: string;
  pdfPageIndex?: number; // 0-based page index
  // Crisp B&W threshold cache
  bwDataUrl?: string;
  bwThreshold?: number;
}

export interface SheetItem {
  id: string;
  kind: ItemKind;
  name: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotation: number; // degrees, clockwise
  lockAspect: boolean;
  locked?: boolean;
  opacity?: number; // 0.1..1
  // Media fields (image / pdf)
  autoTrim?: boolean;
  bwMode?: boolean;
  bwThreshold?: number; // 80..240, default 185
  crop?: CropInsets;
  media?: MediaAsset;
  sourcePdf?: string;
  pageNumber?: number;
  // Text fields
  text?: string;
  fontSizePt?: number;
  fontWeight?: 'normal' | 'bold';
  color?: string;
  textAlign?: TextAlign;
}

export interface UsedZone {
  id: string;
  label: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface SheetPage {
  id: string;
  name: string;
  items: SheetItem[];
  usedZones: UsedZone[];
}

export interface SnapLine {
  axis: 'x' | 'y';
  posMm: number;
}

export interface Selection {
  type: 'item' | 'zone';
  id: string;
  ids?: string[]; // populated for multi-item selection
}

export interface HistorySnapshot {
  pages: SheetPage[];
  activePageId: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'neutral' | 'error';
}

export interface LayoutProjectFile {
  format: 'sheetalign-layout';
  version: 2 | 3;
  savedAt: string;
  sheet: SheetConfig;
  guides: GuideSettings;
  pages: SheetPage[];
}

export interface SheetPresetTemplate {
  id: string;
  name: string;
  builtIn?: boolean;
  sheet: SheetConfig;
  guides?: Partial<GuideSettings>;
  usedZones: Array<Omit<UsedZone, 'id'>>;
}

export interface VirtualPrinterStatus {
  installed: boolean;
  watcherRunning: boolean;
  spoolJobCount: number;
  spoolDir?: string;
}
