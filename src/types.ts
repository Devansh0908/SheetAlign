export type ThemeMode = 'dark' | 'light';
export type DisplayUnit = 'mm' | 'cm' | 'in';
export type PaperPresetId = 'a4' | 'a5' | 'letter' | 'legal' | 'label4x6' | 'custom';
export type Orientation = 'portrait' | 'landscape';
export type ItemKind = 'image' | 'pdf' | 'text' | 'rect' | 'draw' | 'stamp' | 'qr' | 'barcode';
export type EditorTool = 'select' | 'text' | 'whiteout' | 'pen' | 'highlighter' | 'line' | 'arrow' | 'ellipse' | 'used-zone';
export type DrawKind = 'pen' | 'highlighter' | 'line' | 'arrow' | 'ellipse';
export type StampKind = 'PAID' | 'FRAGILE' | 'COD' | 'URGENT' | 'RETURN' | 'CONFIDENTIAL' | 'COPY' | 'DRAFT';
export type FontFamily = 'sans' | 'serif' | 'mono';
export type TextAlign = 'left' | 'center' | 'right' | 'justify';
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

export interface AppSettings {
  unit: DisplayUnit;
  screenDpiScale: number; // 0.7..1.5 calibration multiplier for true 1:1 on-screen zoom
  printerOffsetXMm: number; // -15..+15 mm feed skew compensation
  printerOffsetYMm: number; // -15..+15 mm feed skew compensation
  inkSaver: boolean; // reduces dense dark fills slightly for laser toner savings
  watermarkText: string; // optional subtle sheet watermark
  footerEnabled: boolean; // optional "Sheet 1 of N · Date" footer
  footerPrefix: string;
  autoSave: boolean;
  onboardingDone: boolean;
}

export interface CropInsets {
  topMm: number;
  rightMm: number;
  bottomMm: number;
  leftMm: number;
}

export interface NormalizedBox {
  x: number;
  y: number;
  w: number;
  h: number;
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
  trimBoxNorm: NormalizedBox;
  hasTrimmedDiff: boolean;
  trimThreshold: number;
  trimPaddingMm: number;
  pdfKey?: string;
  pdfPageIndex?: number;
  bwDataUrl?: string;
  bwThreshold?: number;
}

export interface NormPoint {
  x: number; // 0..1 within item box
  y: number; // 0..1 within item box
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
  // Media fields (image / pdf / qr / barcode)
  autoTrim?: boolean;
  bwMode?: boolean;
  bwThreshold?: number;
  crop?: CropInsets;
  media?: MediaAsset;
  sourcePdf?: string;
  pageNumber?: number;
  // Text & Stamp fields
  text?: string;
  fontFamily?: FontFamily;
  fontSizePt?: number;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textDecoration?: 'none' | 'underline';
  lineHeight?: number;
  letterSpacingPt?: number;
  paddingMm?: number;
  borderRadiusMm?: number;
  color?: string;
  textAlign?: TextAlign;
  stampKind?: StampKind;
  // Rect / Whiteout fields
  fillColor?: string;
  strokeColor?: string;
  strokeWidthMm?: number;
  // Draw fields (pen / highlighter / line / arrow / ellipse)
  drawKind?: DrawKind;
  points?: NormPoint[];
  // Generator metadata
  codeData?: string;
  codeFormat?: 'qr' | 'CODE128' | 'EAN13';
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
  ids?: string[];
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
  version: 2 | 3 | 4;
  savedAt: string;
  sheet: SheetConfig;
  guides: GuideSettings;
  pages: SheetPage[];
  embeddedPdfs?: Record<string, string>;
}

export interface SavedSnippet {
  id: string;
  name: string;
  text: string;
  fontFamily?: FontFamily;
  fontSizePt?: number;
  fontWeight?: 'normal' | 'bold';
  paddingMm?: number;
  fillColor?: string;
}

export interface SheetPresetTemplate {
  id: string;
  name: string;
  builtIn?: boolean;
  category?: 'sheet' | 'courier';
  gridCount?: 2 | 4 | 6;
  sheet: SheetConfig;
  guides?: Partial<GuideSettings>;
  usedZones: Array<Omit<UsedZone, 'id'>>;
}

export interface SavedAsset {
  id: string;
  name: string;
  dataUrl: string;
  widthMm: number;
  heightMm: number;
}

export interface JobHistoryEntry {
  id: string;
  name: string;
  kind: 'pdf' | 'image';
  pages?: number;
  addedAt: string;
}

export interface VirtualPrinterStatus {
  installed: boolean;
  watcherRunning: boolean;
  spoolJobCount: number;
  spoolDir?: string;
}
