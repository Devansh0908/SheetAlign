export type ThemeMode = 'dark' | 'light';
export type PaperPresetId = 'a4' | 'a5' | 'letter' | 'legal' | 'label4x6' | 'custom';
export type Orientation = 'portrait' | 'landscape';
export type ItemKind = 'image' | 'pdf' | 'text';
export type TextAlign = 'left' | 'center' | 'right';
export type SnapTarget = 'tl' | 'tr' | 'bl' | 'br' | 'center' | 'top' | 'bottom' | 'left' | 'right';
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
  hasTrimmedDiff: boolean;
  trimThreshold: number;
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
  version: 2;
  savedAt: string;
  sheet: SheetConfig;
  guides: GuideSettings;
  pages: SheetPage[];
}
