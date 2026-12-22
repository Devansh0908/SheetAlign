import {
  GroupAlignMode,
  SheetConfig,
  SheetItem,
  SnapLine,
  SnapTarget,
  UsedZone,
  UsedZonePreset,
} from '../types';
import { clamp, getItemAABB, RectMm, round1, uid } from './units';

export function createUsedZonePreset(
  preset: UsedZonePreset,
  sheet: SheetConfig
): UsedZone {
  const halfW = round1(sheet.widthMm / 2);
  const halfH = round1(sheet.heightMm / 2);
  switch (preset) {
    case 'top-half':
      return { id: uid('zone'), label: 'Used (Top)', xMm: 0, yMm: 0, widthMm: sheet.widthMm, heightMm: halfH };
    case 'bottom-half':
      return { id: uid('zone'), label: 'Used (Bottom)', xMm: 0, yMm: halfH, widthMm: sheet.widthMm, heightMm: halfH };
    case 'left-half':
      return { id: uid('zone'), label: 'Used (Left)', xMm: 0, yMm: 0, widthMm: halfW, heightMm: sheet.heightMm };
    case 'right-half':
      return { id: uid('zone'), label: 'Used (Right)', xMm: halfW, yMm: 0, widthMm: halfW, heightMm: sheet.heightMm };
  }
}

export function snapItemToTarget(
  item: SheetItem,
  target: SnapTarget,
  sheet: SheetConfig
): SheetItem {
  const aabb = getItemAABB(item);
  const m = sheet.marginMm;
  let destX = aabb.xMm;
  let destY = aabb.yMm;

  switch (target) {
    case 'tl':
      destX = m;
      destY = m;
      break;
    case 'tr':
      destX = sheet.widthMm - m - aabb.widthMm;
      destY = m;
      break;
    case 'bl':
      destX = m;
      destY = sheet.heightMm - m - aabb.heightMm;
      break;
    case 'br':
      destX = sheet.widthMm - m - aabb.widthMm;
      destY = sheet.heightMm - m - aabb.heightMm;
      break;
    case 'top':
      destY = m;
      break;
    case 'bottom':
      destY = sheet.heightMm - m - aabb.heightMm;
      break;
    case 'left':
      destX = m;
      break;
    case 'right':
      destX = sheet.widthMm - m - aabb.widthMm;
      break;
    case 'center':
      destX = (sheet.widthMm - aabb.widthMm) / 2;
      destY = (sheet.heightMm - aabb.heightMm) / 2;
      break;
  }

  return {
    ...item,
    xMm: round1(item.xMm + (destX - aabb.xMm)),
    yMm: round1(item.yMm + (destY - aabb.yMm)),
  };
}

export function fitItemToSheet(item: SheetItem, sheet: SheetConfig): SheetItem {
  const m = sheet.marginMm;
  const maxW = Math.max(10, sheet.widthMm - m * 2);
  const maxH = Math.max(10, sheet.heightMm - m * 2);
  const aabb = getItemAABB(item);
  const scale = Math.min(maxW / Math.max(aabb.widthMm, 0.1), maxH / Math.max(aabb.heightMm, 0.1));
  const nextW = round1(Math.max(4, item.widthMm * scale));
  const nextH = round1(Math.max(4, item.heightMm * scale));
  const resized: SheetItem = { ...item, widthMm: nextW, heightMm: nextH, xMm: 0, yMm: 0 };
  return snapItemToTarget(resized, 'center', sheet);
}

export function fillItemWidth(item: SheetItem, sheet: SheetConfig): SheetItem {
  const m = sheet.marginMm;
  const maxW = Math.max(10, sheet.widthMm - m * 2);
  const scale = maxW / Math.max(item.widthMm, 0.1);
  const nextW = round1(maxW);
  const nextH = round1(Math.max(4, item.heightMm * (item.lockAspect ? scale : 1)));
  return snapItemToTarget({ ...item, widthMm: nextW, heightMm: nextH }, 'tl', sheet);
}

function fitItemIntoSlot(item: SheetItem, slot: RectMm): SheetItem {
  const aabb = getItemAABB(item);
  const scale = Math.min(
    slot.widthMm / Math.max(aabb.widthMm, 0.1),
    slot.heightMm / Math.max(aabb.heightMm, 0.1),
    1
  );
  const nextItem: SheetItem = {
    ...item,
    widthMm: Math.max(4, round1(item.widthMm * scale)),
    heightMm: Math.max(4, round1(item.heightMm * scale)),
    xMm: 0,
    yMm: 0,
  };
  const nextAabb = getItemAABB(nextItem);
  const cx = slot.xMm + slot.widthMm / 2;
  const cy = slot.yMm + slot.heightMm / 2;
  return {
    ...nextItem,
    xMm: round1(cx - nextAabb.widthMm / 2 - (nextAabb.xMm - nextItem.xMm)),
    yMm: round1(cy - nextAabb.heightMm / 2 - (nextAabb.yMm - nextItem.yMm)),
  };
}

function buildGridSlots(count: 2 | 4 | 6, sheet: SheetConfig, sampleItem?: SheetItem): RectMm[] {
  const m = sheet.marginMm;
  const gap = sheet.gapMm;
  const usableW = Math.max(10, sheet.widthMm - m * 2);
  const usableH = Math.max(10, sheet.heightMm - m * 2);

  const makeSlots = (cols: number, rows: number): RectMm[] => {
    const slotW = (usableW - gap * (cols - 1)) / cols;
    const slotH = (usableH - gap * (rows - 1)) / rows;
    const slots: RectMm[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        slots.push({
          xMm: m + c * (slotW + gap),
          yMm: m + r * (slotH + gap),
          widthMm: slotW,
          heightMm: slotH,
        });
      }
    }
    return slots;
  };

  // Pick the cols x rows arrangement that gives the LARGEST legible fit
  // while strictly preserving every item's original orientation/rotation!
  let candidates: Array<[number, number]>;
  if (count === 2) {
    candidates = [
      [1, 2],
      [2, 1],
    ];
  } else if (count === 4) {
    candidates = [[2, 2]];
  } else {
    // 6-Up: compare 3x2 (tall portrait slots on portrait A4) vs 2x3 (wide landscape slots)
    candidates = [
      [3, 2],
      [2, 3],
    ];
  }

  if (candidates.length === 1) {
    return makeSlots(candidates[0][0], candidates[0][1]);
  }

  const refAabb = sampleItem
    ? getItemAABB(sampleItem)
    : {
        xMm: 0,
        yMm: 0,
        widthMm: sheet.widthMm >= sheet.heightMm ? 150 : 100,
        heightMm: sheet.widthMm >= sheet.heightMm ? 100 : 150,
      };

  let bestCols = candidates[0][0];
  let bestRows = candidates[0][1];
  let bestScale = -1;

  for (const [cols, rows] of candidates) {
    const slotW = (usableW - gap * (cols - 1)) / cols;
    const slotH = (usableH - gap * (rows - 1)) / rows;
    const fitScale = Math.min(
      slotW / Math.max(0.1, refAabb.widthMm),
      slotH / Math.max(0.1, refAabb.heightMm)
    );
    if (fitScale > bestScale) {
      bestScale = fitScale;
      bestCols = cols;
      bestRows = rows;
    }
  }

  return makeSlots(bestCols, bestRows);
}

export function applyGridPreset(
  count: 2 | 4 | 6,
  items: SheetItem[],
  selectedItemId: string | null,
  sheet: SheetConfig
): { items: SheetItem[]; note: string } {
  if (items.length === 0) {
    return { items, note: 'Add an image, PDF, or text item first.' };
  }

  const sample = (selectedItemId ? items.find((it) => it.id === selectedItemId) : null) ?? items[0];
  const slots = buildGridSlots(count, sheet, sample);

  if (items.length === 1) {
    const source = items[0];
    const placed = slots.map((slot, idx) => {
      const clone: SheetItem =
        idx === 0
          ? { ...source }
          : { ...source, id: uid('item'), name: `${source.name} (${idx + 1})` };
      return fitItemIntoSlot(clone, slot);
    });
    return { items: placed, note: `Tiled ${count} copies onto the sheet (orientation preserved).` };
  }

  const arranged = items.map((item, idx) => {
    const slot = slots[idx % slots.length];
    return fitItemIntoSlot(item, slot);
  });
  const note =
    items.length > count
      ? `Arranged in ${count}-up grid; ${items.length - count} extra item(s) stacked — try Auto-Pack.`
      : `Arranged ${items.length} item(s) in ${count}-up grid.`;
  return { items: arranged, note };
}

function subtractRectFromFreeList(free: RectMm[], blocker: RectMm): RectMm[] {
  const next: RectMm[] = [];
  for (const f of free) {
    const noOverlap =
      blocker.xMm >= f.xMm + f.widthMm ||
      blocker.xMm + blocker.widthMm <= f.xMm ||
      blocker.yMm >= f.yMm + f.heightMm ||
      blocker.yMm + blocker.heightMm <= f.yMm;
    if (noOverlap) {
      next.push(f);
      continue;
    }

    if (blocker.xMm > f.xMm) {
      next.push({ xMm: f.xMm, yMm: f.yMm, widthMm: blocker.xMm - f.xMm, heightMm: f.heightMm });
    }
    const bRight = blocker.xMm + blocker.widthMm;
    const fRight = f.xMm + f.widthMm;
    if (bRight < fRight) {
      next.push({ xMm: bRight, yMm: f.yMm, widthMm: fRight - bRight, heightMm: f.heightMm });
    }
    if (blocker.yMm > f.yMm) {
      next.push({ xMm: f.xMm, yMm: f.yMm, widthMm: f.widthMm, heightMm: blocker.yMm - f.yMm });
    }
    const bBottom = blocker.yMm + blocker.heightMm;
    const fBottom = f.yMm + f.heightMm;
    if (bBottom < fBottom) {
      next.push({ xMm: f.xMm, yMm: bBottom, widthMm: f.widthMm, heightMm: fBottom - bBottom });
    }
  }

  return pruneContainedRects(next.filter((r) => r.widthMm > 1 && r.heightMm > 1));
}

function pruneContainedRects(rects: RectMm[]): RectMm[] {
  return rects.filter((a, i) => {
    for (let j = 0; j < rects.length; j++) {
      if (i === j) continue;
      const b = rects[j];
      const contained =
        a.xMm >= b.xMm - 0.01 &&
        a.yMm >= b.yMm - 0.01 &&
        a.xMm + a.widthMm <= b.xMm + b.widthMm + 0.01 &&
        a.yMm + a.heightMm <= b.yMm + b.heightMm + 0.01;
      if (contained) {
        if (
          Math.abs(a.xMm - b.xMm) < 0.01 &&
          Math.abs(a.yMm - b.yMm) < 0.01 &&
          Math.abs(a.widthMm - b.widthMm) < 0.01 &&
          Math.abs(a.heightMm - b.heightMm) < 0.01 &&
          i < j
        ) {
          continue;
        }
        return false;
      }
    }
    return true;
  });
}

export function autoPackItems(
  items: SheetItem[],
  usedZones: UsedZone[],
  sheet: SheetConfig
): { items: SheetItem[]; packedCount: number; unplacedCount: number } {
  if (items.length === 0) {
    return { items, packedCount: 0, unplacedCount: 0 };
  }

  const m = sheet.marginMm;
  const gap = Math.max(0, sheet.gapMm);

  let free: RectMm[] = [
    {
      xMm: m,
      yMm: m,
      widthMm: Math.max(5, sheet.widthMm - m * 2),
      heightMm: Math.max(5, sheet.heightMm - m * 2),
    },
  ];

  for (const zone of usedZones) {
    free = subtractRectFromFreeList(free, {
      xMm: zone.xMm,
      yMm: zone.yMm,
      widthMm: zone.widthMm,
      heightMm: zone.heightMm,
    });
  }

  const sorted = [...items].sort(
    (a, b) => b.widthMm * b.heightMm - a.widthMm * a.heightMm
  );

  const placedMap = new Map<string, SheetItem>();
  let unplacedCount = 0;

  for (const item of sorted) {
    const baseAabb = getItemAABB(item);
    const tryOrientations = [
      { rotDelta: 0, w: baseAabb.widthMm, h: baseAabb.heightMm },
      { rotDelta: 90, w: baseAabb.heightMm, h: baseAabb.widthMm },
    ];

    let bestScore = Infinity;
    let bestRect: RectMm | null = null;
    let bestRotDelta = 0;

    for (const f of free) {
      for (const orient of tryOrientations) {
        if (orient.w <= f.widthMm + 0.05 && orient.h <= f.heightMm + 0.05) {
          const score = f.yMm * 1000 + f.xMm * 10 + (orient.rotDelta === 0 ? 0 : 120);
          if (score < bestScore) {
            bestScore = score;
            bestRect = { xMm: f.xMm, yMm: f.yMm, widthMm: orient.w, heightMm: orient.h };
            bestRotDelta = orient.rotDelta;
          }
        }
      }
    }

    if (bestRect) {
      const newRot = (((item.rotation + bestRotDelta) % 360) + 360) % 360;
      const rotatedItem: SheetItem = { ...item, rotation: newRot };
      const ra = getItemAABB(rotatedItem);
      const nextItem: SheetItem = {
        ...rotatedItem,
        xMm: round1(rotatedItem.xMm + (bestRect.xMm - ra.xMm)),
        yMm: round1(rotatedItem.yMm + (bestRect.yMm - ra.yMm)),
      };
      placedMap.set(item.id, nextItem);

      free = subtractRectFromFreeList(free, {
        xMm: bestRect.xMm - gap,
        yMm: bestRect.yMm - gap,
        widthMm: bestRect.widthMm + gap * 2,
        heightMm: bestRect.heightMm + gap * 2,
      });
    } else {
      unplacedCount++;
      placedMap.set(item.id, item);
    }
  }

  return {
    items: items.map((it) => placedMap.get(it.id) || it),
    packedCount: items.length - unplacedCount,
    unplacedCount,
  };
}

export function findBestInitialPlacement(
  widthMm: number,
  heightMm: number,
  existingItems: SheetItem[],
  usedZones: UsedZone[],
  sheet: SheetConfig
): { xMm: number; yMm: number } {
  const m = sheet.marginMm;
  const gap = Math.max(0, sheet.gapMm);

  let free: RectMm[] = [
    {
      xMm: m,
      yMm: m,
      widthMm: Math.max(5, sheet.widthMm - m * 2),
      heightMm: Math.max(5, sheet.heightMm - m * 2),
    },
  ];

  for (const zone of usedZones) {
    free = subtractRectFromFreeList(free, zone);
  }
  for (const item of existingItems) {
    const aabb = getItemAABB(item);
    free = subtractRectFromFreeList(free, {
      xMm: aabb.xMm - gap,
      yMm: aabb.yMm - gap,
      widthMm: aabb.widthMm + gap * 2,
      heightMm: aabb.heightMm + gap * 2,
    });
  }

  let best: RectMm | null = null;
  let bestScore = Infinity;
  for (const f of free) {
    if (widthMm <= f.widthMm + 0.05 && heightMm <= f.heightMm + 0.05) {
      const score = f.yMm * 1000 + f.xMm;
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
  }

  if (best) {
    return { xMm: round1(best.xMm), yMm: round1(best.yMm) };
  }

  const offset = (existingItems.length % 5) * 4;
  return {
    xMm: round1(clamp(m + offset, 0, Math.max(0, sheet.widthMm - widthMm))),
    yMm: round1(clamp(m + offset, 0, Math.max(0, sheet.heightMm - heightMm))),
  };
}

export function computeMagneticSnap(
  movingItem: SheetItem,
  candidateX: number,
  candidateY: number,
  others: SheetItem[],
  usedZones: UsedZone[],
  sheet: SheetConfig,
  thresholdMm = 2.5
): { xMm: number; yMm: number; lines: SnapLine[] } {
  const probe: SheetItem = { ...movingItem, xMm: candidateX, yMm: candidateY };
  const aabb = getItemAABB(probe);
  const offsetLeft = aabb.xMm - candidateX;
  const offsetTop = aabb.yMm - candidateY;

  const targetXs: number[] = [0, sheet.marginMm, sheet.widthMm / 2, sheet.widthMm - sheet.marginMm, sheet.widthMm];
  const targetYs: number[] = [0, sheet.marginMm, sheet.heightMm / 2, sheet.heightMm - sheet.marginMm, sheet.heightMm];

  for (const o of others) {
    if (o.id === movingItem.id) continue;
    const oa = getItemAABB(o);
    targetXs.push(oa.xMm, oa.xMm + oa.widthMm / 2, oa.xMm + oa.widthMm);
    targetYs.push(oa.yMm, oa.yMm + oa.heightMm / 2, oa.yMm + oa.heightMm);
  }
  for (const z of usedZones) {
    targetXs.push(z.xMm, z.xMm + z.widthMm);
    targetYs.push(z.yMm, z.yMm + z.heightMm);
  }

  let bestDx = Infinity;
  let snapLineX: number | null = null;
  const itemXs = [aabb.xMm, aabb.xMm + aabb.widthMm / 2, aabb.xMm + aabb.widthMm];
  for (const ix of itemXs) {
    for (const tx of targetXs) {
      const diff = tx - ix;
      if (Math.abs(diff) <= thresholdMm && Math.abs(diff) < Math.abs(bestDx)) {
        bestDx = diff;
        snapLineX = tx;
      }
    }
  }

  let bestDy = Infinity;
  let snapLineY: number | null = null;
  const itemYs = [aabb.yMm, aabb.yMm + aabb.heightMm / 2, aabb.yMm + aabb.heightMm];
  for (const iy of itemYs) {
    for (const ty of targetYs) {
      const diff = ty - iy;
      if (Math.abs(diff) <= thresholdMm && Math.abs(diff) < Math.abs(bestDy)) {
        bestDy = diff;
        snapLineY = ty;
      }
    }
  }

  const lines: SnapLine[] = [];
  let finalAabbX = aabb.xMm;
  let finalAabbY = aabb.yMm;
  if (snapLineX !== null) {
    finalAabbX = aabb.xMm + bestDx;
    lines.push({ axis: 'x', posMm: snapLineX });
  }
  if (snapLineY !== null) {
    finalAabbY = aabb.yMm + bestDy;
    lines.push({ axis: 'y', posMm: snapLineY });
  }

  return {
    xMm: round1(finalAabbX - offsetLeft),
    yMm: round1(finalAabbY - offsetTop),
    lines,
  };
}

/**
 * Packs items in exact page order across multiple sheets, respecting safe margins,
 * gap spacing, and any blocked used zones on the first sheet.
 * Creates overflow sheets automatically when the current sheet fills up.
 */
export function packItemsAcrossSheets(
  items: SheetItem[],
  firstSheetUsedZones: UsedZone[],
  sheet: SheetConfig
): Array<{ items: SheetItem[]; usedZones: UsedZone[] }> {
  if (items.length === 0) return [{ items: [], usedZones: firstSheetUsedZones }];

  const m = sheet.marginMm;
  const gap = Math.max(0, sheet.gapMm);

  const buildFree = (zones: UsedZone[]): RectMm[] => {
    let free: RectMm[] = [
      {
        xMm: m,
        yMm: m,
        widthMm: Math.max(5, sheet.widthMm - m * 2),
        heightMm: Math.max(5, sheet.heightMm - m * 2),
      },
    ];
    for (const z of zones) {
      free = subtractRectFromFreeList(free, z);
    }
    return free;
  };

  // Preserve page order (or original array order if unnumbered)
  const ordered = [...items].sort((a, b) => {
    if (a.pageNumber !== undefined && b.pageNumber !== undefined) {
      return a.pageNumber - b.pageNumber;
    }
    return 0;
  });

  const sheetsOut: Array<{ items: SheetItem[]; usedZones: UsedZone[]; free: RectMm[] }> = [
    { items: [], usedZones: firstSheetUsedZones, free: buildFree(firstSheetUsedZones) },
  ];

  const tryPlace = (
    item: SheetItem,
    free: RectMm[]
  ): { rect: RectMm; rotDelta: number } | null => {
    const baseAabb = getItemAABB(item);
    const orients = [
      { rotDelta: 0, w: baseAabb.widthMm, h: baseAabb.heightMm },
      { rotDelta: 90, w: baseAabb.heightMm, h: baseAabb.widthMm },
    ];
    let bestScore = Infinity;
    let best: { rect: RectMm; rotDelta: number } | null = null;
    for (const f of free) {
      for (const o of orients) {
        if (o.w <= f.widthMm + 0.05 && o.h <= f.heightMm + 0.05) {
          const score = f.yMm * 1000 + f.xMm * 10 + (o.rotDelta === 0 ? 0 : 120);
          if (score < bestScore) {
            bestScore = score;
            best = {
              rect: { xMm: f.xMm, yMm: f.yMm, widthMm: o.w, heightMm: o.h },
              rotDelta: o.rotDelta,
            };
          }
        }
      }
    }
    return best;
  };

  for (const item of ordered) {
    let placed = false;
    for (const s of sheetsOut) {
      const hit = tryPlace(item, s.free);
      if (hit) {
        const newRot = (((item.rotation + hit.rotDelta) % 360) + 360) % 360;
        const rotItem: SheetItem = { ...item, rotation: newRot };
        const ra = getItemAABB(rotItem);
        s.items.push({
          ...rotItem,
          xMm: round1(rotItem.xMm + (hit.rect.xMm - ra.xMm)),
          yMm: round1(rotItem.yMm + (hit.rect.yMm - ra.yMm)),
        });
        s.free = subtractRectFromFreeList(s.free, {
          xMm: hit.rect.xMm - gap,
          yMm: hit.rect.yMm - gap,
          widthMm: hit.rect.widthMm + gap * 2,
          heightMm: hit.rect.heightMm + gap * 2,
        });
        placed = true;
        break;
      }
    }

    if (!placed) {
      const fresh = { items: [] as SheetItem[], usedZones: [] as UsedZone[], free: buildFree([]) };
      const hit = tryPlace(item, fresh.free);
      if (hit) {
        const newRot = (((item.rotation + hit.rotDelta) % 360) + 360) % 360;
        const rotItem: SheetItem = { ...item, rotation: newRot };
        const ra = getItemAABB(rotItem);
        fresh.items.push({
          ...rotItem,
          xMm: round1(rotItem.xMm + (hit.rect.xMm - ra.xMm)),
          yMm: round1(rotItem.yMm + (hit.rect.yMm - ra.yMm)),
        });
        fresh.free = subtractRectFromFreeList(fresh.free, {
          xMm: hit.rect.xMm - gap,
          yMm: hit.rect.yMm - gap,
          widthMm: hit.rect.widthMm + gap * 2,
          heightMm: hit.rect.heightMm + gap * 2,
        });
      } else {
        // Larger than printable area: fit centered on new sheet
        fresh.items.push(fitItemToSheet(item, sheet));
      }
      sheetsOut.push(fresh);
    }
  }

  return sheetsOut.map(({ items: sItems, usedZones: sZones }) => ({
    items: sItems,
    usedZones: sZones,
  }));
}

/**
 * Aligns a group of selected items relative to their combined bounding box.
 */
export function alignItemsGroup(
  items: SheetItem[],
  selectedIds: string[],
  mode: GroupAlignMode
): SheetItem[] {
  const idSet = new Set(selectedIds);
  const group = items.filter((it) => idSet.has(it.id) && !it.locked);
  if (group.length < 2) return items;

  const boxes = group.map((it) => ({ item: it, aabb: getItemAABB(it) }));
  const minX = Math.min(...boxes.map((b) => b.aabb.xMm));
  const maxX = Math.max(...boxes.map((b) => b.aabb.xMm + b.aabb.widthMm));
  const minY = Math.min(...boxes.map((b) => b.aabb.yMm));
  const maxY = Math.max(...boxes.map((b) => b.aabb.yMm + b.aabb.heightMm));
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  const updates = new Map<string, { xMm: number; yMm: number }>();
  for (const { item, aabb } of boxes) {
    let dx = 0;
    let dy = 0;
    if (mode === 'left') dx = minX - aabb.xMm;
    else if (mode === 'right') dx = maxX - (aabb.xMm + aabb.widthMm);
    else if (mode === 'center-h') dx = midX - (aabb.xMm + aabb.widthMm / 2);
    else if (mode === 'top') dy = minY - aabb.yMm;
    else if (mode === 'bottom') dy = maxY - (aabb.yMm + aabb.heightMm);
    else if (mode === 'center-v') dy = midY - (aabb.yMm + aabb.heightMm / 2);
    updates.set(item.id, { xMm: round1(item.xMm + dx), yMm: round1(item.yMm + dy) });
  }

  return items.map((it) => {
    const u = updates.get(it.id);
    return u ? { ...it, xMm: u.xMm, yMm: u.yMm } : it;
  });
}

/**
 * Evenly distributes 3+ selected items horizontally or vertically.
 */
export function distributeItemsGroup(
  items: SheetItem[],
  selectedIds: string[],
  axis: 'horizontal' | 'vertical'
): SheetItem[] {
  const idSet = new Set(selectedIds);
  const group = items.filter((it) => idSet.has(it.id) && !it.locked);
  if (group.length < 3) return items;

  const boxes = group
    .map((it) => ({ item: it, aabb: getItemAABB(it) }))
    .sort((a, b) =>
      axis === 'horizontal' ? a.aabb.xMm - b.aabb.xMm : a.aabb.yMm - b.aabb.yMm
    );

  const updates = new Map<string, { xMm: number; yMm: number }>();
  if (axis === 'horizontal') {
    const start = boxes[0].aabb.xMm;
    const end = boxes[boxes.length - 1].aabb.xMm + boxes[boxes.length - 1].aabb.widthMm;
    const totalW = boxes.reduce((s, b) => s + b.aabb.widthMm, 0);
    const gap = (end - start - totalW) / (boxes.length - 1);
    let cursor = start;
    for (const { item, aabb } of boxes) {
      const dx = cursor - aabb.xMm;
      updates.set(item.id, { xMm: round1(item.xMm + dx), yMm: item.yMm });
      cursor += aabb.widthMm + gap;
    }
  } else {
    const start = boxes[0].aabb.yMm;
    const end = boxes[boxes.length - 1].aabb.yMm + boxes[boxes.length - 1].aabb.heightMm;
    const totalH = boxes.reduce((s, b) => s + b.aabb.heightMm, 0);
    const gap = (end - start - totalH) / (boxes.length - 1);
    let cursor = start;
    for (const { item, aabb } of boxes) {
      const dy = cursor - aabb.yMm;
      updates.set(item.id, { xMm: item.xMm, yMm: round1(item.yMm + dy) });
      cursor += aabb.heightMm + gap;
    }
  }

  return items.map((it) => {
    const u = updates.get(it.id);
    return u ? { ...it, xMm: u.xMm, yMm: u.yMm } : it;
  });
}
