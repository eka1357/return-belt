// Live SVG workshop stage renderer matching art/frames/01-gameplay.png and art/README.md.
// ViewBox: 0 0 366 426 (matches the 366x426 Belt Stage inside 390x844 at y=126..552).

import { getNextLoadInfo } from '../../sim/engine.js';
import { PALETTE, appendBoltArt, appendRaiderArt, svgEl } from './svg-art.js';

// Horizontal centers of cells 0..6 inside the 366-wide stage (global x - 12).
export const CELL_XS = [55, 96, 137, 178.5, 219.5, 260.5, 301.5];
const SCRAP_X = 21;
const TILL_X = 333;
const BELT_TOP = 240;
const BOLT_Y = 232;
const RAIDER_Y = 224;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function cellToX(cell) {
  if (cell < 0) {
    return CELL_XS[0] + (SCRAP_X - CELL_XS[0]) * clamp(-cell, 0, 1);
  }
  if (cell >= CELL_XS.length - 1) {
    const last = CELL_XS.length - 1;
    return CELL_XS[last] + (TILL_X - CELL_XS[last]) * clamp(cell - last, 0, 1);
  }
  const lo = Math.floor(cell);
  const hi = Math.min(CELL_XS.length - 1, lo + 1);
  const frac = cell - lo;
  return CELL_XS[lo] + (CELL_XS[hi] - CELL_XS[lo]) * frac;
}

export class GameStageRenderer {
  constructor(svgElement) {
    this.svg = svgElement;
    this.fxList = [];
    this.riveterSlams = new Map(); // cell -> startMs
    this.tillPopStartMs = -9999;
    this.scrapFlashStartMs = -9999;
    this.breachStartMs = -9999;
    this.riveterCells = [3];
    this.chuteNetOwned = false;
    this.doorPlates = 0;
    this.buildScene();
  }

  configureDefenders({ riveterCells = [3], chuteNet = false, doorPlates = 0 } = {}) {
    const keyBefore = `${this.riveterCells.join(',')}|${this.chuteNetOwned}|${this.doorPlates}`;
    const keyAfter = `${riveterCells.join(',')}|${Boolean(chuteNet)}|${doorPlates}`;
    if (keyBefore === keyAfter) return;
    this.riveterCells = [...riveterCells];
    this.chuteNetOwned = Boolean(chuteNet);
    this.doorPlates = doorPlates;
    this.buildScene();
  }

  clearFx() {
    this.fxList = [];
    this.riveterSlams.clear();
    this.tillPopStartMs = -9999;
    this.scrapFlashStartMs = -9999;
    this.netFlashStartMs = -9999;
    this.breachStartMs = -9999;
    if (this.fxLayer) this.fxLayer.innerHTML = '';
    if (this.shakeGroup) this.shakeGroup.setAttribute('transform', 'translate(0, 0)');
    if (this.doorFlashRect) this.doorFlashRect.setAttribute('opacity', '0');
    if (this.scrapFlashPoly) this.scrapFlashPoly.setAttribute('opacity', '0');
    if (this.netFlashPoly) this.netFlashPoly.setAttribute('opacity', '0');
    if (this.chuteNetGroup) this.chuteNetGroup.setAttribute('transform', 'translate(21, 34)');
    if (this.tillGroup) this.tillGroup.setAttribute('transform', 'translate(304, 306)');
  }

  triggerEvents(events, nowMs = performance.now()) {
    for (const ev of events) {
      if (ev.type === 'hit') {
        this.riveterSlams.set(ev.pos, nowMs);
        this.fxList.push({
          ...ev,
          startMs: nowMs,
          durationMs: ev.killed ? 560 : 380,
        });
      } else if (ev.type === 'bank') {
        this.tillPopStartMs = nowMs;
        this.fxList.push({ ...ev, startMs: nowMs, durationMs: 760 });
      } else if (ev.type === 'net_catch') {
        this.netFlashStartMs = nowMs;
        this.fxList.push({ ...ev, type: 'net_catch', startMs: nowMs, durationMs: 1100 });
      } else if (ev.type === 'scrap') {
        this.scrapFlashStartMs = nowMs;
        this.fxList.push({ ...ev, startMs: nowMs, durationMs: 760 });
      } else if (ev.type === 'breach') {
        this.breachStartMs = nowMs;
        this.fxList.push({ ...ev, startMs: nowMs, durationMs: 650 });
      }
    }
  }

  triggerPraise(text, pos, nowMs = performance.now(), durationMs = 1200) {
    this.fxList = this.fxList.filter((fx) => fx.type !== 'praise');
    this.fxList.push({
      type: 'praise',
      text,
      pos,
      startMs: nowMs,
      durationMs: Math.max(850, durationMs),
    });
  }

  buildScene() {
    this.svg.innerHTML = '';
    this.riveterPistons = new Map();
    this.cellRects = [];

    const defs = svgEl('defs', {}, this.svg);

    // 45° Brass/Slate hazard stripes for cells 0 & 1
    const hazard = svgEl(
      'pattern',
      { id: 'gs-hazard', width: 14, height: 14, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      defs
    );
    svgEl('rect', { width: 14, height: 14, fill: PALETTE.slate }, hazard);
    svgEl('rect', { width: 7, height: 14, fill: PALETTE.brass }, hazard);

    // Scrap chute red hazard lip
    const hazardRed = svgEl(
      'pattern',
      { id: 'gs-hazard-red', width: 12, height: 12, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      defs
    );
    svgEl('rect', { width: 12, height: 12, fill: '#2A161A' }, hazardRed);
    svgEl('rect', { width: 6, height: 12, fill: PALETTE.ember }, hazardRed);

    // Workshop wall grid
    const wallGrid = svgEl('pattern', { id: 'gs-wall-grid', width: 24, height: 24, patternUnits: 'userSpaceOnUse' }, defs);
    svgEl('path', { d: 'M 24 0 L 0 0 0 24', fill: 'none', stroke: '#222C40', 'stroke-width': 1 }, wallGrid);

    // Belt chevron clipPath
    const beltClip = svgEl('clipPath', { id: 'gs-belt-clip' }, defs);
    svgEl('rect', { x: 34, y: 246, width: 288, height: 42, rx: 9 }, beltClip);

    // Root shake group (small screen shake on breach)
    this.shakeGroup = svgEl('g', { id: 'gs-shake' }, this.svg);

    // Outer workshop wall
    svgEl(
      'rect',
      {
        x: 0,
        y: 0,
        width: 366,
        height: 426,
        rx: 20,
        fill: '#1F283A',
        stroke: PALETTE.ink,
        'stroke-width': 3.5,
      },
      this.shakeGroup
    );
    svgEl('rect', { x: 4, y: 4, width: 358, height: 418, rx: 16, fill: 'url(#gs-wall-grid)', opacity: 0.7 }, this.shakeGroup);

    // Top girder beam & rivets
    svgEl('rect', { x: 4, y: 4, width: 358, height: 20, rx: 10, fill: PALETTE.panel }, this.shakeGroup);
    svgEl('line', { x1: 4, y1: 24, x2: 362, y2: 24, stroke: PALETTE.ink, 'stroke-width': 2.5 }, this.shakeGroup);
    for (const rx of [22, 183, 344]) {
      svgEl('circle', { cx: rx, cy: 14, r: 3.5, fill: PALETTE.slate, stroke: '#394966', 'stroke-width': 1.2 }, this.shakeGroup);
    }

    // Lower workshop floor deck & support legs
    svgEl('rect', { x: 4, y: 322, width: 358, height: 100, rx: 14, fill: '#151B28' }, this.shakeGroup);
    svgEl('line', { x1: 4, y1: 322, x2: 362, y2: 322, stroke: PALETTE.ink, 'stroke-width': 3 }, this.shakeGroup);
    for (const lx of [70, 174, 278]) {
      svgEl(
        'rect',
        { x: lx, y: 306, width: 18, height: 56, rx: 4, fill: PALETTE.panel, stroke: PALETTE.ink, 'stroke-width': 3 },
        this.shakeGroup
      );
    }

    // Warm spotlight cones behind every riveter cell
    for (const cell of this.riveterCells) {
      const cx = CELL_XS[cell];
      svgEl(
        'polygon',
        {
          points: `${cx - 24},24 ${cx + 24},24 ${cx + 28},246 ${cx - 28},246`,
          fill: PALETTE.brass,
          opacity: cell === 3 ? 0.06 : 0.05,
        },
        this.shakeGroup
      );
    }

    // Armed Warning Glow Aura around Scrap Zone (Cells 0 & 1)
    this.scrapAuraGroup = svgEl('g', { id: 'gs-scrap-aura', opacity: 0 }, this.shakeGroup);
    this.scrapAuraRect = svgEl(
      'rect',
      {
        x: 32,
        y: 192,
        width: 88,
        height: 122,
        rx: 14,
        fill: PALETTE.ember,
        'fill-opacity': 0.16,
        stroke: PALETTE.brass,
        'stroke-width': 2.6,
        'stroke-dasharray': '7 5',
      },
      this.scrapAuraGroup
    );

    // Optional gantry beam if a Second Riveter is installed
    if (this.riveterCells.some((c) => c !== 3)) {
      svgEl(
        'rect',
        {
          x: 78,
          y: 112,
          width: 242,
          height: 8,
          rx: 4,
          fill: PALETTE.panelMid,
          stroke: PALETTE.ink,
          'stroke-width': 2.4,
        },
        this.shakeGroup
      );
    }

    // --- LOADER HOPPER (above Cell 0, cx=55; compact body x=6..74 clears any cell-1 second riveter) ---
    const loader = svgEl('g', { id: 'gs-loader', transform: 'translate(4, 32)' }, this.shakeGroup);
    svgEl(
      'polygon',
      {
        points: '30,114 68,114 61,154 39,154',
        fill: '#1B2434',
        stroke: PALETTE.ink,
        'stroke-width': 3,
        'stroke-linejoin': 'round',
      },
      loader
    );
    svgEl(
      'rect',
      {
        x: 2,
        y: 4,
        width: 72,
        height: 112,
        rx: 14,
        fill: PALETTE.panel,
        stroke: PALETTE.ink,
        'stroke-width': 3.5,
      },
      loader
    );
    svgEl('rect', { x: 6, y: 8, width: 64, height: 11, rx: 5, fill: PALETTE.panelHi, opacity: 0.7 }, loader);
    svgEl('circle', { cx: 12, cy: 17, r: 2.3, fill: PALETTE.slate }, loader);
    svgEl('circle', { cx: 64, cy: 17, r: 2.3, fill: PALETTE.slate }, loader);

    // Preview window inside Loader
    svgEl(
      'rect',
      {
        x: 10,
        y: 23,
        width: 56,
        height: 44,
        rx: 9,
        fill: PALETTE.slateDeep,
        stroke: PALETTE.ink,
        'stroke-width': 2.5,
      },
      loader
    );
    this.loaderPreviewGroup = svgEl('g', { transform: 'translate(38, 45)' }, loader);

    // Loader countdown pill
    this.loaderPillRect = svgEl(
      'rect',
      {
        x: 8,
        y: 73,
        width: 60,
        height: 35,
        rx: 10,
        fill: PALETTE.brass,
        stroke: PALETTE.ink,
        'stroke-width': 3,
      },
      loader
    );
    this.loaderPillShine = svgEl(
      'rect',
      { x: 11, y: 76, width: 54, height: 7, rx: 3, fill: PALETTE.brassHi, opacity: 0.75 },
      loader
    );
    this.loaderArrowPath = svgEl(
      'path',
      {
        d: 'M 22,86 L 22,97 M 17,92 L 22,99 L 27,92',
        fill: 'none',
        stroke: PALETTE.ink,
        'stroke-width': 2.8,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      loader
    );
    this.loaderCountText = svgEl(
      'text',
      {
        x: 47,
        y: 99,
        'text-anchor': 'middle',
        fill: PALETTE.ink,
        'font-size': 23,
        'font-weight': 900,
      },
      loader
    );
    this.loaderCountText.textContent = '1';

    this.loaderDropChevron = svgEl(
      'path',
      {
        d: 'M 44,161 L 50,168 L 56,161',
        fill: 'none',
        stroke: PALETTE.brass,
        'stroke-width': 3.2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      loader
    );

    // --- RIVETER PRESSES (built-in cell 3 + optional purchased second riveter) ---
    for (const cell of this.riveterCells) {
      if (cell === 3) {
        this.buildMainRiveter(cell);
      } else {
        this.buildAuxiliaryRiveter(cell);
      }
    }

    // --- WORKSHOP DOOR (right of cell 6) ---
    const door = svgEl('g', { id: 'gs-door', transform: 'translate(320, 72)' }, this.shakeGroup);
    svgEl(
      'rect',
      {
        x: 0,
        y: 0,
        width: 44,
        height: 168,
        rx: 11,
        fill: PALETTE.panel,
        stroke: PALETTE.ink,
        'stroke-width': 3.5,
      },
      door
    );
    svgEl('rect', { x: 4, y: 4, width: 36, height: 10, rx: 4, fill: PALETTE.panelHi, opacity: 0.7 }, door);
    svgEl(
      'rect',
      {
        x: 7,
        y: 22,
        width: 30,
        height: 130,
        rx: 7,
        fill: PALETTE.slate,
        stroke: PALETTE.ink,
        'stroke-width': 3,
      },
      door
    );
    // Armored door panels (reinforced with brass plating when door plates are bought!)
    const plate1Fill = this.doorPlates >= 1 ? PALETTE.brassLo : PALETTE.panel;
    const plate1Stroke = this.doorPlates >= 1 ? PALETTE.brass : PALETTE.ink;
    const plate2Fill = this.doorPlates >= 2 ? PALETTE.brassLo : PALETTE.panel;
    const plate2Stroke = this.doorPlates >= 2 ? PALETTE.brass : PALETTE.ink;
    svgEl(
      'rect',
      { x: 12, y: 34, width: 20, height: 40, rx: 4, fill: plate1Fill, stroke: plate1Stroke, 'stroke-width': 2.2 },
      door
    );
    svgEl(
      'rect',
      { x: 12, y: 84, width: 20, height: 56, rx: 4, fill: plate2Fill, stroke: plate2Stroke, 'stroke-width': 2.2 },
      door
    );
    this.doorLamp = svgEl(
      'rect',
      { x: 13, y: 9, width: 18, height: 7, rx: 3.5, fill: PALETTE.teal, stroke: PALETTE.ink, 'stroke-width': 1.8 },
      door
    );
    // Breach flash overlay on door
    this.doorFlashRect = svgEl(
      'rect',
      { x: 2, y: 2, width: 40, height: 164, rx: 9, fill: PALETTE.ember, opacity: 0 },
      door
    );

    // --- SCRAP CHUTE (left of cell 0) ---
    const scrap = svgEl('g', { id: 'gs-scrap', transform: 'translate(2, 242)' }, this.shakeGroup);
    svgEl(
      'polygon',
      {
        points: '4,10 38,10 34,92 8,92',
        fill: PALETTE.emberPit,
        stroke: PALETTE.ink,
        'stroke-width': 3.5,
        'stroke-linejoin': 'round',
      },
      scrap
    );
    svgEl('polygon', { points: '10,24 32,24 29,86 12,86', fill: PALETTE.ember, opacity: 0.22 }, scrap);
    this.scrapFlashPoly = svgEl(
      'polygon',
      { points: '6,12 36,12 32,88 10,88', fill: PALETTE.ember, opacity: 0 },
      scrap
    );
    svgEl(
      'rect',
      { x: 2, y: 2, width: 38, height: 12, rx: 4, fill: 'url(#gs-hazard-red)', stroke: PALETTE.ink, 'stroke-width': 3 },
      scrap
    );
    svgEl(
      'path',
      {
        d: 'M 14,38 L 21,46 L 28,38 M 14,51 L 21,59 L 28,51',
        fill: 'none',
        stroke: PALETTE.ember,
        'stroke-width': 3.2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      scrap
    );

    // Chute Net mesh visual when purchased!
    this.chuteNetGroup = null;
    this.netFlashPoly = null;
    this.chuteNetCatchGroup = null;
    if (this.chuteNetOwned) {
      const net = svgEl('g', { id: 'gs-chute-net', transform: 'translate(21, 34)' }, scrap);
      this.chuteNetGroup = net;
      svgEl(
        'path',
        {
          d: 'M -15,0 L 15,0 L 11,26 L -11,26 Z',
          fill: PALETTE.tealLo,
          'fill-opacity': 0.55,
          stroke: PALETTE.tealHi,
          'stroke-width': 2.4,
          'stroke-linejoin': 'round',
        },
        net
      );
      svgEl('line', { x1: -5, y1: 0, x2: -4, y2: 26, stroke: PALETTE.tealHi, 'stroke-width': 1.5 }, net);
      svgEl('line', { x1: 5, y1: 0, x2: 4, y2: 26, stroke: PALETTE.tealHi, 'stroke-width': 1.5 }, net);
      svgEl('line', { x1: -13, y1: 13, x2: 13, y2: 13, stroke: PALETTE.tealHi, 'stroke-width': 1.5 }, net);
      this.netFlashPoly = svgEl(
        'path',
        {
          d: 'M -17,-3 L 17,-3 L 13,28 L -13,28 Z',
          fill: PALETTE.tealHi,
          opacity: 0,
        },
        net
      );
      this.chuteNetCatchGroup = svgEl('g', { opacity: 0, transform: 'translate(0, 12)' }, net);
      appendBoltArt(this.chuteNetCatchGroup, { radius: 9, showDanger: false, showShadow: false });
    }

    // --- 7-CELL CONVEYOR BELT (NO CELL NUMBERS!) ---
    svgEl(
      'rect',
      {
        x: 28,
        y: BELT_TOP,
        width: 300,
        height: 58,
        rx: 14,
        fill: PALETTE.panel,
        stroke: PALETTE.ink,
        'stroke-width': 3.5,
      },
      this.shakeGroup
    );
    svgEl(
      'rect',
      {
        x: 34,
        y: BELT_TOP + 6,
        width: 288,
        height: 42,
        rx: 9,
        fill: PALETTE.slateDeep,
        stroke: PALETTE.ink,
        'stroke-width': 2.5,
      },
      this.shakeGroup
    );

    // 7 cell segments (cells 0 & 1 hazard-striped, no cell numbers)
    const cellXsLeft = [35, 76, 118, 159, 200, 241, 282];
    const cellWidths = [40, 40, 39, 39, 39, 39, 39];
    this.hazardOverlays = [];
    for (let c = 0; c < 7; c++) {
      const isHazard = c === 0 || c === 1;
      const isRiveter = this.riveterCells.includes(c);
      const isDoor = c === 6;
      if (isHazard) {
        svgEl(
          'rect',
          {
            x: cellXsLeft[c],
            y: BELT_TOP + 7,
            width: cellWidths[c],
            height: 40,
            rx: c === 0 ? 6 : 4,
            fill: 'url(#gs-hazard)',
            opacity: 0.92,
          },
          this.shakeGroup
        );
        const overlay = svgEl(
          'rect',
          {
            x: cellXsLeft[c],
            y: BELT_TOP + 7,
            width: cellWidths[c],
            height: 40,
            rx: c === 0 ? 6 : 4,
            fill: PALETTE.ember,
            'fill-opacity': 0,
            stroke: PALETTE.brass,
            'stroke-width': 2.2,
            'stroke-opacity': 0,
          },
          this.shakeGroup
        );
        this.hazardOverlays.push(overlay);
      } else {
        svgEl(
          'rect',
          {
            x: cellXsLeft[c],
            y: BELT_TOP + 8,
            width: cellWidths[c],
            height: 38,
            rx: isDoor ? 6 : 4,
            fill: isDoor ? '#1A2C34' : isRiveter ? '#232E44' : '#1D2638',
            stroke: isRiveter ? PALETTE.brass : isDoor ? PALETTE.teal : 'none',
            'stroke-width': isRiveter || isDoor ? 1.6 : 0,
            'stroke-opacity': 0.7,
          },
          this.shakeGroup
        );
      }
    }

    // Cell divider seams
    for (const dx of [75.5, 116.5, 158, 199, 240, 281]) {
      svgEl('line', { x1: dx, y1: BELT_TOP + 7, x2: dx, y2: BELT_TOP + 47, stroke: PALETTE.ink, 'stroke-width': 2.5 }, this.shakeGroup);
    }

    // Animated Belt Chevrons (direction shows the NEXT move's direction!)
    this.chevronGroup = svgEl('g', { 'clip-path': 'url(#gs-belt-clip)' }, this.shakeGroup);
    this.chevrons = [];
    for (let i = -1; i <= 8; i++) {
      const path = svgEl(
        'path',
        {
          d: 'M -5,-8 L 5,0 L -5,8',
          fill: 'none',
          stroke: PALETTE.teal,
          'stroke-width': 3.6,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        this.chevronGroup
      );
      this.chevrons.push(path);
    }

    // Brass anvil plates embedded in the belt top rail for every riveter cell
    for (const cell of this.riveterCells) {
      const cx = CELL_XS[cell];
      svgEl(
        'rect',
        {
          x: cx - 19,
          y: BELT_TOP - 3,
          width: 38,
          height: 8,
          rx: 3.5,
          fill: PALETTE.brass,
          stroke: PALETTE.ink,
          'stroke-width': 2.6,
        },
        this.shakeGroup
      );
    }

    // Belt roller wheels
    const rollers = svgEl('g', { fill: PALETTE.panelMid, stroke: PALETTE.ink, 'stroke-width': 2.4 }, this.shakeGroup);
    for (let c = 0; c < 7; c++) {
      const fill = this.riveterCells.includes(c) ? PALETTE.brass : c === 6 ? PALETTE.teal : PALETTE.panelMid;
      svgEl('circle', { cx: CELL_XS[c], cy: BELT_TOP + 58, r: 6, fill }, rollers);
    }

    // Dynamic entity layer (bolts & raiders above belt, below FX)
    this.entitiesLayer = svgEl('g', { id: 'gs-entities' }, this.shakeGroup);

    // SCRAP badge pill (12px bone on solid ember fill)
    const scrapPill = svgEl('g', { transform: 'translate(6, 332)' }, this.shakeGroup);
    svgEl(
      'rect',
      { x: 0, y: 0, width: 60, height: 26, rx: 8, fill: PALETTE.ember, stroke: PALETTE.ink, 'stroke-width': 2.8 },
      scrapPill
    );
    const scrapTxt = svgEl(
      'text',
      { x: 30, y: 17.5, 'text-anchor': 'middle', fill: PALETTE.bone, 'font-size': 12, 'font-weight': 900, 'letter-spacing': 0.6 },
      scrapPill
    );
    scrapTxt.textContent = 'SCRAP';

    // TILL box cleanly below belt end cap (12px unclipped Bone label)
    this.tillGroup = svgEl('g', { id: 'gs-till', transform: 'translate(304, 306)' }, this.shakeGroup);
    this.tillBody = svgEl(
      'rect',
      { x: 0, y: 0, width: 58, height: 72, rx: 12, fill: PALETTE.tealLo, stroke: PALETTE.ink, 'stroke-width': 3.2 },
      this.tillGroup
    );
    svgEl('rect', { x: 4, y: 4, width: 50, height: 9, rx: 4, fill: PALETTE.teal }, this.tillGroup);
    const tillTxt = svgEl(
      'text',
      { x: 29, y: 27, 'text-anchor': 'middle', fill: PALETTE.bone, 'font-size': 12, 'font-weight': 900, 'letter-spacing': 0.8 },
      this.tillGroup
    );
    tillTxt.textContent = 'TILL';
    const tillHex = svgEl('g', { transform: 'translate(29, 50)' }, this.tillGroup);
    svgEl(
      'polygon',
      {
        points: '0,-13 11.5,-6.5 11.5,6.5 0,13 -11.5,6.5 -11.5,-6.5',
        fill: PALETTE.teal,
        stroke: PALETTE.ink,
        'stroke-width': 2.5,
        'stroke-linejoin': 'round',
      },
      tillHex
    );
    svgEl('polygon', { points: '0,-5 4.3,-2.5 4.3,2.5 0,5 -4.3,2.5 -4.3,-2.5', fill: PALETTE.slate }, tillHex);

    // Belt direction banner (lower deck, centered)
    this.dirBannerGroup = svgEl('g', { transform: 'translate(74, 379)' }, this.shakeGroup);
    this.dirBannerRect = svgEl(
      'rect',
      { x: 0, y: 0, width: 218, height: 36, rx: 11, fill: '#152834', stroke: PALETTE.teal, 'stroke-width': 3 },
      this.dirBannerGroup
    );
    this.dirBannerArrows = svgEl(
      'path',
      {
        d: 'M 20,11 L 29,18 L 20,25 M 32,11 L 41,18 L 32,25',
        fill: 'none',
        stroke: PALETTE.teal,
        'stroke-width': 3.2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      this.dirBannerGroup
    );
    this.dirBannerText = svgEl(
      'text',
      {
        x: 122,
        y: 23,
        'text-anchor': 'middle',
        fill: PALETTE.bone,
        'font-size': 14,
        'font-weight': 900,
        'letter-spacing': 1.1,
      },
      this.dirBannerGroup
    );
    this.dirBannerText.textContent = 'BELT · FORWARD';

    // Shift 1 one-time "Tap to reverse" onboarding hint (sits cleanly over lower deck, never over belt!)
    this.hintGroup = svgEl('g', { id: 'gs-shift1-hint', transform: 'translate(74, 379)', opacity: 0 }, this.shakeGroup);
    svgEl(
      'rect',
      {
        x: 0,
        y: 0,
        width: 218,
        height: 36,
        rx: 11,
        fill: PALETTE.brass,
        stroke: PALETTE.ink,
        'stroke-width': 3.2,
      },
      this.hintGroup
    );
    svgEl('rect', { x: 5, y: 4, width: 208, height: 8, rx: 4, fill: PALETTE.brassHi, opacity: 0.7 }, this.hintGroup);
    const hintText = svgEl(
      'text',
      {
        x: 109,
        y: 23.5,
        'text-anchor': 'middle',
        fill: PALETTE.ink,
        'font-size': 14,
        'font-weight': 900,
        'letter-spacing': 0.9,
      },
      this.hintGroup
    );
    hintText.textContent = 'TAP TO REVERSE ↓';

    // Foreground FX layer (sparks, bursts, +1 / -1 popups)
    this.fxLayer = svgEl('g', { id: 'gs-fx' }, this.shakeGroup);
  }

  buildMainRiveter(cell) {
    const cx = CELL_XS[cell];
    const g = svgEl('g', { id: `gs-riveter-${cell}`, transform: `translate(${cx - 46}, 26)` }, this.shakeGroup);
    // Guide rails (tight within cell 3 footprint)
    svgEl('rect', { x: 29, y: 74, width: 8, height: 48, fill: PALETTE.panelMid, stroke: PALETTE.ink, 'stroke-width': 2.8 }, g);
    svgEl('rect', { x: 55, y: 74, width: 8, height: 48, fill: PALETTE.panelMid, stroke: PALETTE.ink, 'stroke-width': 2.8 }, g);

    // Moving piston + 38px hammer head
    const piston = svgEl('g', { 'data-riveter-piston': String(cell) }, g);
    svgEl('rect', { x: 38, y: 72, width: 16, height: 54, fill: '#9BA8BC', stroke: PALETTE.ink, 'stroke-width': 2.8 }, piston);
    svgEl('rect', { x: 41.5, y: 76, width: 4, height: 46, fill: PALETTE.bone, opacity: 0.45 }, piston);
    svgEl('rect', { x: 27, y: 118, width: 38, height: 24, rx: 7, fill: PALETTE.brass, stroke: PALETTE.ink, 'stroke-width': 3.2 }, piston);
    svgEl('rect', { x: 31, y: 122, width: 30, height: 6, rx: 3, fill: PALETTE.brassHi, opacity: 0.75 }, piston);
    svgEl('rect', { x: 31, y: 134, width: 30, height: 4, rx: 2, fill: PALETTE.brassLo }, piston);
    svgEl('rect', { x: 36, y: 142, width: 20, height: 8, rx: 3, fill: PALETTE.bone, stroke: PALETTE.ink, 'stroke-width': 2.6 }, piston);
    this.riveterPistons.set(cell, piston);

    // Housing drawn over top of piston shaft so piston slides neatly out of it
    svgEl('rect', { x: 2, y: 4, width: 88, height: 72, rx: 14, fill: PALETTE.panel, stroke: PALETTE.ink, 'stroke-width': 3.5 }, g);
    svgEl('rect', { x: 8, y: 10, width: 76, height: 24, rx: 8, fill: PALETTE.brass, stroke: PALETTE.ink, 'stroke-width': 2.8 }, g);
    svgEl('rect', { x: 12, y: 13, width: 68, height: 6, rx: 3, fill: PALETTE.brassHi, opacity: 0.7 }, g);
    const label = svgEl(
      'text',
      { x: 46, y: 26.5, 'text-anchor': 'middle', fill: PALETTE.ink, 'font-size': 12, 'font-weight': 900, 'letter-spacing': 0.8 },
      g
    );
    label.textContent = 'RIVETER';
    svgEl('rect', { x: 14, y: 42, width: 64, height: 22, rx: 7, fill: PALETTE.slate, stroke: PALETTE.ink, 'stroke-width': 2.5 }, g);
    svgEl('circle', { cx: 28, cy: 53, r: 4.5, fill: PALETTE.brass, stroke: PALETTE.ink, 'stroke-width': 1.8 }, g);
    svgEl('rect', { x: 39, y: 48.5, width: 32, height: 9, rx: 4, fill: PALETTE.panel }, g);
    svgEl('rect', { x: 41, y: 50.5, width: 20, height: 5, rx: 2.5, fill: PALETTE.brass }, g);
  }

  buildAuxiliaryRiveter(cell) {
    const cx = CELL_XS[cell];
    const g = svgEl('g', { id: `gs-riveter-${cell}`, transform: `translate(${cx}, 102)` }, this.shakeGroup);
    // Moving piston + 38px hammer head (Teal-accented crown stripe to distinguish purchased defender)
    const piston = svgEl('g', { 'data-riveter-piston': String(cell) }, g);
    svgEl('rect', { x: -7, y: 18, width: 14, height: 32, fill: '#9BA8BC', stroke: PALETTE.ink, 'stroke-width': 2.6 }, piston);
    svgEl('rect', { x: -19, y: 42, width: 38, height: 24, rx: 7, fill: PALETTE.brass, stroke: PALETTE.ink, 'stroke-width': 3.2 }, piston);
    svgEl('rect', { x: -15, y: 46, width: 30, height: 6, rx: 3, fill: PALETTE.brassHi, opacity: 0.75 }, piston);
    svgEl('rect', { x: -10, y: 66, width: 20, height: 8, rx: 3, fill: PALETTE.bone, stroke: PALETTE.ink, 'stroke-width': 2.6 }, piston);
    this.riveterPistons.set(cell, piston);

    // Compact 38px gantry collar strictly inside single 41px cell footprint
    svgEl(
      'rect',
      { x: -19, y: 0, width: 38, height: 28, rx: 8, fill: PALETTE.panel, stroke: PALETTE.ink, 'stroke-width': 3 },
      g
    );
    svgEl('rect', { x: -14, y: 5, width: 28, height: 8, rx: 3.5, fill: PALETTE.teal, stroke: PALETTE.ink, 'stroke-width': 1.8 }, g);
    svgEl('circle', { cx: 0, cy: 20, r: 3, fill: PALETTE.brass, stroke: PALETTE.ink, 'stroke-width': 1.4 }, g);
  }

  render({
    prevSnapshot,
    currSnapshot,
    slideT,
    nowMs,
    armedTap = false,
    shiftNumber = 1,
    showShift1Hint = false,
    caughtBoltId = null,
    config,
  }) {
    const easedT = easeOutCubic(clamp(slideT, 0, 1));
    const s = currSnapshot;
    const reverseBeats = config?.reverseBeats ?? 2;

    // 1. Determine NEXT move's direction for belt chevrons (art/README.md Section 7)
    const isReversingNext =
      (s.phase === 'ready' && armedTap) || s.phase === 'reversing';
    const nextDir = isReversingNext ? -1 : 1;

    // Animate chevrons cleanly in nextDir
    const scrollPx = ((nowMs * (nextDir > 0 ? 0.045 : -0.045)) % 41.1 + 41.1) % 41.1;
    const hazardEndX = 117;
    this.chevrons.forEach((node, idx) => {
      const x = 35 + idx * 41.1 + scrollPx - 20;
      const rot = nextDir > 0 ? 0 : 180;
      const overHazard = x < hazardEndX;
      const stroke = isReversingNext
        ? overHazard
          ? PALETTE.bone
          : PALETTE.brass
        : overHazard
          ? PALETTE.bone
          : PALETTE.teal;
      node.setAttribute('transform', `translate(${x.toFixed(1)}, ${BELT_TOP + 27}) rotate(${rot})`);
      node.setAttribute('stroke', stroke);
    });

    // 2. Scrap zone glow (cells 0 & 1) when armed — extra vivid pulse in Shift 2 (onboarding!)
    const isArmedPreview = s.phase === 'ready' && armedTap;
    const isShift2Glow = shiftNumber === 2 && isArmedPreview;
    if (isArmedPreview) {
      const pulse = isShift2Glow ? 0.65 + 0.35 * Math.sin(nowMs * 0.01) : 1;
      this.scrapAuraGroup.setAttribute('opacity', pulse.toFixed(2));
      this.scrapAuraRect.setAttribute('fill-opacity', isShift2Glow ? '0.28' : '0.14');
      this.scrapAuraRect.setAttribute('stroke-width', isShift2Glow ? '3.4' : '2.5');
      for (const ov of this.hazardOverlays) {
        ov.setAttribute('fill-opacity', isShift2Glow ? '0.32' : '0.18');
        ov.setAttribute('stroke-opacity', '1');
      }
    } else {
      this.scrapAuraGroup.setAttribute('opacity', '0');
      for (const ov of this.hazardOverlays) {
        ov.setAttribute('fill-opacity', '0');
        ov.setAttribute('stroke-opacity', '0');
      }
    }

    // 3. Loader Hopper preview & countdown (engine-projected via getNextLoadInfo!)
    this.renderLoader(s, isArmedPreview);

    // 4. Chute Net caught bolt visual & teal catch flash/dip
    const catchingNow = Boolean(
      caughtBoltId &&
        s.bolts.some((b) => b.id === caughtBoltId && b.status === 'scrapped' && b.endBeat === s.beat)
    );
    if (this.chuteNetCatchGroup) {
      const showTucked = s.counters.scraps > 0 && (!catchingNow || easedT >= 0.82);
      this.chuteNetCatchGroup.setAttribute('opacity', showTucked ? '1' : '0');
    }
    if (this.netFlashPoly && this.chuteNetGroup) {
      const netDt = nowMs - this.netFlashStartMs;
      if (netDt >= 0 && netDt < 520) {
        const op = (1 - netDt / 520) * 0.88;
        this.netFlashPoly.setAttribute('opacity', op.toFixed(2));
        const dipY = netDt < 280 ? Math.sin((netDt / 280) * Math.PI) * 4.5 : 0;
        this.chuteNetGroup.setAttribute('transform', `translate(21, ${(34 + dipY).toFixed(1)})`);
      } else {
        this.netFlashPoly.setAttribute('opacity', '0');
        this.chuteNetGroup.setAttribute('transform', 'translate(21, 34)');
      }
    }

    // 5. Riveter slam animations (per cell!)
    for (const [cell, piston] of this.riveterPistons.entries()) {
      const startMs = this.riveterSlams.get(cell);
      let dropY = 0;
      if (startMs !== undefined) {
        const dt = nowMs - startMs;
        if (dt < 380) {
          if (dt < 75) {
            dropY = 54 * easeOutCubic(dt / 75);
          } else if (dt < 145) {
            dropY = 54;
          } else {
            dropY = 54 * (1 - easeOutCubic((dt - 145) / 235));
          }
        } else {
          this.riveterSlams.delete(cell);
        }
      }
      piston.setAttribute('transform', `translate(0, ${dropY.toFixed(1)})`);
    }

    // 6. Till pop on bank
    const tillDt = nowMs - this.tillPopStartMs;
    if (tillDt >= 0 && tillDt < 340) {
      const p = tillDt / 340;
      const scale = p < 0.35 ? 1 + 0.18 * (p / 0.35) : 1 + 0.18 * (1 - (p - 0.35) / 0.65);
      this.tillGroup.setAttribute(
        'transform',
        `translate(333, 342) scale(${scale.toFixed(3)}) translate(-29, -36)`
      );
      this.tillBody.setAttribute('fill', PALETTE.teal);
    } else {
      this.tillGroup.setAttribute('transform', 'translate(304, 306)');
      this.tillBody.setAttribute('fill', PALETTE.tealLo);
    }

    // 7. Scrap chute red flash
    const scrapDt = nowMs - this.scrapFlashStartMs;
    if (scrapDt >= 0 && scrapDt < 460) {
      const op = (1 - scrapDt / 460) * 0.85;
      this.scrapFlashPoly.setAttribute('opacity', op.toFixed(2));
    } else {
      this.scrapFlashPoly.setAttribute('opacity', '0');
    }

    // 8. Breach door flash & small screen shake
    const breachDt = nowMs - this.breachStartMs;
    if (breachDt >= 0 && breachDt < 520) {
      const flash = Math.max(0, 1 - breachDt / 420);
      this.doorFlashRect.setAttribute('opacity', (flash * 0.82).toFixed(2));
      this.doorLamp.setAttribute('fill', PALETTE.ember);
      if (breachDt < 300) {
        const decay = 1 - breachDt / 300;
        const dx = Math.sin(breachDt * 0.085) * 5.5 * decay;
        const dy = Math.cos(breachDt * 0.07) * 2.5 * decay;
        this.shakeGroup.setAttribute('transform', `translate(${dx.toFixed(1)}, ${dy.toFixed(1)})`);
      } else {
        this.shakeGroup.setAttribute('transform', 'translate(0, 0)');
      }
    } else {
      this.doorFlashRect.setAttribute('opacity', '0');
      this.doorLamp.setAttribute('fill', PALETTE.teal);
      this.shakeGroup.setAttribute('transform', 'translate(0, 0)');
    }

    // 9. Belt direction banner & Shift 1 one-time hint
    this.renderDirectionBanner(s, isArmedPreview, showShift1Hint, nowMs);

    // 10. Entities (bolts & raiders easing over first 40% of beat; no ghosts on later beats!)
    this.renderEntities(prevSnapshot, currSnapshot, easedT, isArmedPreview, reverseBeats, nowMs, caughtBoltId);

    // 11. Foreground FX particles & +1 / -1 popups
    this.renderFx(nowMs);
  }

  renderLoader(state, isArmedPreview) {
    const info = getNextLoadInfo(state, { armedTap: isArmedPreview });
    this.loaderPreviewGroup.innerHTML = '';

    if (!info) {
      const emptyTxt = svgEl(
        'text',
        { x: 0, y: 4, 'text-anchor': 'middle', fill: PALETTE.boneDim, 'font-size': 12, 'font-weight': 900 },
        this.loaderPreviewGroup
      );
      emptyTxt.textContent = 'CLEAR';
      this.loaderPillRect.setAttribute('fill', PALETTE.slate);
      this.loaderPillShine.setAttribute('opacity', '0');
      this.loaderArrowPath.setAttribute('opacity', '0');
      this.loaderCountText.setAttribute('x', '38');
      this.loaderCountText.setAttribute('fill', PALETTE.boneDim);
      this.loaderCountText.setAttribute('font-size', '12');
      this.loaderCountText.setAttribute('y', '95');
      this.loaderCountText.textContent = 'DONE';
      this.loaderDropChevron.setAttribute('opacity', '0');
      return;
    }

    const entry = state.scheduledLoads.find((l) => l.id === info.id);
    if (info.type === 'raider') {
      const hp = entry?.hp ?? 2;
      appendRaiderArt(this.loaderPreviewGroup, {
        hp,
        maxHp: hp,
        scale: 0.56,
        showPips: true,
        showShadow: false,
      });
    } else {
      const willScrapOnDrop = isArmedPreview && info.beatsUntil === 1;
      appendBoltArt(this.loaderPreviewGroup, {
        radius: 15,
        showDanger: false,
        showShadow: false,
      });
      if (willScrapOnDrop) {
        // Subtle warning dot in loader if dropping directly into an armed reverse beat
        const warn = svgEl('g', { transform: 'translate(18, -12)' }, this.loaderPreviewGroup);
        svgEl('polygon', { points: '0,-8 8,0 0,8 -8,0', fill: PALETTE.ember, stroke: PALETTE.ink, 'stroke-width': 2 }, warn);
        const ex = svgEl('text', { x: 0, y: 3.8, 'text-anchor': 'middle', fill: PALETTE.bone, 'font-size': 12, 'font-weight': 900 }, warn);
        ex.textContent = '!';
      }
    }

    const urgent = info.beatsUntil <= 1;
    this.loaderPillRect.setAttribute('fill', urgent ? PALETTE.brass : PALETTE.panelMid);
    this.loaderPillShine.setAttribute('opacity', urgent ? '0.75' : '0.25');
    this.loaderArrowPath.setAttribute('opacity', '1');
    this.loaderArrowPath.setAttribute('stroke', urgent ? PALETTE.ink : PALETTE.bone);
    this.loaderCountText.setAttribute('x', '46');
    this.loaderCountText.setAttribute('y', '99');
    this.loaderCountText.setAttribute('font-size', '23');
    this.loaderCountText.setAttribute('fill', urgent ? PALETTE.ink : PALETTE.bone);
    this.loaderCountText.textContent = String(info.beatsUntil);
    this.loaderDropChevron.setAttribute('opacity', urgent ? '1' : '0.35');
  }

  renderDirectionBanner(state, isArmedPreview, showShift1Hint, nowMs) {
    if (showShift1Hint) {
      const bob = Math.sin(nowMs * 0.008) * 2.5;
      this.hintGroup.setAttribute('opacity', '1');
      this.hintGroup.setAttribute('transform', `translate(74, ${(379 + bob).toFixed(1)})`);
      this.dirBannerGroup.setAttribute('opacity', '0');
      return;
    }

    this.hintGroup.setAttribute('opacity', '0');
    this.dirBannerGroup.setAttribute('opacity', '1');

    if (isArmedPreview) {
      this.dirBannerRect.setAttribute('fill', '#2D2215');
      this.dirBannerRect.setAttribute('stroke', PALETTE.brass);
      this.dirBannerArrows.setAttribute('d', 'M 26,11 L 17,18 L 26,25 M 38,11 L 29,18 L 38,25');
      this.dirBannerArrows.setAttribute('stroke', PALETTE.brass);
      this.dirBannerText.textContent = 'ARMED · REVERSE';
    } else if (state.phase === 'reversing' || (state.direction < 0 && state.phase !== 'ready')) {
      this.dirBannerRect.setAttribute('fill', '#3B2610');
      this.dirBannerRect.setAttribute('stroke', PALETTE.brassHi);
      this.dirBannerArrows.setAttribute('d', 'M 26,11 L 17,18 L 26,25 M 38,11 L 29,18 L 38,25');
      this.dirBannerArrows.setAttribute('stroke', PALETTE.brassHi);
      this.dirBannerText.textContent = 'REVERSING BELT';
    } else if (state.phase === 'rearming') {
      this.dirBannerRect.setAttribute('fill', '#1A2334');
      this.dirBannerRect.setAttribute('stroke', PALETTE.panelBorder);
      this.dirBannerArrows.setAttribute('d', 'M 20,11 L 29,18 L 20,25 M 32,11 L 41,18 L 32,25');
      this.dirBannerArrows.setAttribute('stroke', PALETTE.boneMuted);
      this.dirBannerText.textContent = 'REARMING BELT';
    } else {
      this.dirBannerRect.setAttribute('fill', '#132730');
      this.dirBannerRect.setAttribute('stroke', PALETTE.teal);
      this.dirBannerArrows.setAttribute('d', 'M 20,11 L 29,18 L 20,25 M 32,11 L 41,18 L 32,25');
      this.dirBannerArrows.setAttribute('stroke', PALETTE.teal);
      this.dirBannerText.textContent = 'BELT · FORWARD';
    }
  }

  renderEntities(prev, curr, easedT, isArmedPreview, reverseBeats, nowMs, caughtBoltId = null) {
    this.entitiesLayer.innerHTML = '';

    // Bolts
    for (const b of curr.bolts) {
      if (b.status !== 'on_belt' && b.endBeat !== curr.beat) continue;

      const prevB = prev.bolts.find((p) => p.id === b.id);
      const fromCell = prevB ? prevB.pos : b.prevPos;
      const toCell = b.pos;
      const isFreshDrop = b.loadedOnBeat === curr.beat;
      const isCaughtByNet = b.status === 'scrapped' && caughtBoltId !== null && b.id === caughtBoltId;

      let x = cellToX(fromCell + (toCell - fromCell) * easedT);
      let y = BOLT_Y;
      let scale = 1;
      let opacity = 1;

      if (isFreshDrop && easedT < 0.35) {
        // Drop down out of the loader funnel onto cell 0
        const dropP = easedT / 0.35;
        y = 188 + (BOLT_Y - 188) * dropP;
        x = cellToX(0);
      } else if (isCaughtByNet) {
        // First scrapped bolt with Chute Net drops smoothly into the teal net pocket (23, 288)
        const netP = isFreshDrop ? Math.max(0, (easedT - 0.35) / 0.65) : easedT;
        const startX = cellToX(fromCell);
        x = startX + (23 - startX) * clamp(netP * 1.15, 0, 1);
        const dropP = Math.max(0, (netP - 0.22) / 0.78);
        y = BOLT_Y + (288 - BOLT_Y) * easeOutCubic(clamp(dropP, 0, 1));
        scale = 1 - 0.45 * clamp(dropP, 0, 1);
        opacity = easedT >= 0.82 ? clamp(1 - (easedT - 0.82) / 0.18, 0, 1) : 1;
      } else {
        if (isFreshDrop) {
          const moveP = (easedT - 0.35) / 0.65;
          x = cellToX(fromCell + (toCell - fromCell) * moveP);
        }
        if (b.status === 'scrapped') {
          const fallP = Math.max(0, (easedT - 0.35) / 0.65);
          y = BOLT_Y + fallP * 48;
          opacity = clamp(1 - Math.max(0, easedT - 0.55) * 2.2, 0, 1);
        } else if (b.status === 'banked') {
          const bankP = Math.max(0, (easedT - 0.35) / 0.65);
          y = BOLT_Y + bankP * 34;
          opacity = clamp(1 - Math.max(0, easedT - 0.55) * 2.2, 0, 1);
        }
      }

      if (opacity <= 0.02) continue;

      // Warning mark appears on any bolt the armed reverse will scrap (pos < reverseBeats)
      const showDanger = b.status === 'on_belt' && isArmedPreview && b.pos < reverseBeats;

      const wrap = svgEl(
        'g',
        {
          transform:
            scale === 1
              ? `translate(${x.toFixed(1)}, ${y.toFixed(1)})`
              : `translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${scale.toFixed(3)})`,
          opacity: opacity.toFixed(2),
          'data-entity': 'bolt',
          'data-id': b.id,
        },
        this.entitiesLayer
      );
      appendBoltArt(wrap, { radius: 19, showDanger, showShadow: b.status === 'on_belt' });
    }

    // Raiders
    for (const r of curr.raiders) {
      if (r.status !== 'alive' && r.endBeat !== curr.beat) continue;

      const prevR = prev.raiders.find((p) => p.id === r.id);
      const fromCell = prevR ? prevR.pos : r.prevPos;
      const toCell = r.pos;
      const isFreshSpawn = r.spawnedOnBeat === curr.beat;

      let x = cellToX(fromCell + (toCell - fromCell) * easedT);
      let y = RAIDER_Y;
      let opacity = 1;

      if (isFreshSpawn && easedT < 0.35) {
        const dropP = easedT / 0.35;
        y = 180 + (RAIDER_Y - 180) * dropP;
        x = cellToX(0);
      } else if (isFreshSpawn) {
        const moveP = (easedT - 0.35) / 0.65;
        x = cellToX(fromCell + (toCell - fromCell) * moveP);
      }

      if (r.status === 'killed') {
        opacity = clamp(1 - Math.max(0, easedT - 0.35) * 2.8, 0, 1);
      } else if (r.status === 'breached') {
        opacity = clamp(1 - Math.max(0, easedT - 0.4) * 2.5, 0, 1);
      }

      if (opacity <= 0.02) continue;

      // Hit white-flash on the raider right when the riveter slams
      const slamStart = this.riveterSlams.get(r.pos);
      const hitFlash =
        slamStart !== undefined &&
        nowMs - slamStart >= 45 &&
        nowMs - slamStart <= 170 &&
        prevR &&
        prevR.hp > r.hp;

      const wrap = svgEl(
        'g',
        {
          transform: `translate(${x.toFixed(1)}, ${y.toFixed(1)})`,
          opacity: opacity.toFixed(2),
          'data-entity': 'raider',
          'data-id': r.id,
        },
        this.entitiesLayer
      );
      appendRaiderArt(wrap, {
        hp: r.hp,
        maxHp: r.maxHp,
        scale: 1,
        showPips: true,
        showShadow: true,
        hitFlash,
      });
    }
  }

  renderFx(nowMs) {
    this.fxLayer.innerHTML = '';
    this.fxList = this.fxList.filter((fx) => nowMs - fx.startMs < fx.durationMs);

    for (const fx of this.fxList) {
      const p = clamp((nowMs - fx.startMs) / fx.durationMs, 0, 1);
      const fade = 1 - p;

      if (fx.type === 'hit') {
        const cx = CELL_XS[fx.pos] ?? CELL_XS[3];
        const cy = RAIDER_Y - 6;

        // Expanding impact ring
        svgEl(
          'circle',
          {
            cx,
            cy,
            r: (12 + p * (fx.killed ? 38 : 24)).toFixed(1),
            fill: 'none',
            stroke: fx.killed ? PALETTE.brassHi : PALETTE.bone,
            'stroke-width': (4 * fade).toFixed(1),
            opacity: (fade * 0.9).toFixed(2),
          },
          this.fxLayer
        );

        // Chunky sparks / kill burst shards
        const count = fx.killed ? 8 : 4;
        const spread = fx.killed ? 44 : 24;
        for (let i = 0; i < count; i++) {
          const angle = (Math.PI * 2 * i) / count - Math.PI / 6;
          const dist = 10 + easeOutCubic(p) * spread;
          const sx = cx + Math.cos(angle) * dist;
          const sy = cy + Math.sin(angle) * dist;
          const col = i % 3 === 0 ? PALETTE.ember : i % 3 === 1 ? PALETTE.brassHi : PALETTE.bone;
          const r = (fx.killed ? 6 : 4) * fade;
          svgEl(
            'rect',
            {
              x: (sx - r).toFixed(1),
              y: (sy - r).toFixed(1),
              width: (r * 2).toFixed(1),
              height: (r * 2).toFixed(1),
              rx: 1.5,
              fill: col,
              stroke: PALETTE.ink,
              'stroke-width': 1.6,
              opacity: fade.toFixed(2),
            },
            this.fxLayer
          );
        }
      } else if (fx.type === 'bank') {
        // Floating +1 Teal popup rising above Till
        const py = 286 - easeOutCubic(p) * 32;
        const g = svgEl('g', { transform: `translate(333, ${py.toFixed(1)})`, opacity: fade.toFixed(2) }, this.fxLayer);
        svgEl(
          'rect',
          { x: -24, y: -14, width: 48, height: 28, rx: 9, fill: PALETTE.teal, stroke: PALETTE.ink, 'stroke-width': 2.8 },
          g
        );
        const t = svgEl(
          'text',
          { x: 0, y: 5.5, 'text-anchor': 'middle', fill: PALETTE.ink, 'font-size': 15, 'font-weight': 900 },
          g
        );
        t.textContent = '+1';
      } else if (fx.type === 'net_catch') {
        // Floating SAVED! Teal popup rising cleanly over the Chute Net
        const elapsed = Math.max(0, nowMs - fx.startMs);
        const popMs = 150;
        let scale = 1;
        if (elapsed < popMs) {
          const q = elapsed / popMs;
          scale = q < 0.6 ? 0.62 + 0.5 * easeOutCubic(q / 0.6) : 1.12 - 0.12 * easeOutCubic((q - 0.6) / 0.4);
        }
        const alpha = p > 0.75 ? clamp(1 - (p - 0.75) / 0.25, 0, 1) : 1;
        const py = 230 - easeOutCubic(p) * 28;
        const g = svgEl(
          'g',
          {
            'data-fx': 'net_catch',
            transform: `translate(46, ${py.toFixed(1)}) scale(${scale.toFixed(3)})`,
            opacity: alpha.toFixed(2),
          },
          this.fxLayer
        );
        svgEl(
          'rect',
          { x: -38, y: -14, width: 76, height: 28, rx: 9, fill: PALETTE.teal, stroke: PALETTE.ink, 'stroke-width': 2.8 },
          g
        );
        svgEl('rect', { x: -33, y: -11, width: 66, height: 5.5, rx: 2.8, fill: PALETTE.tealHi, opacity: 0.65 }, g);
        const t = svgEl(
          'text',
          { x: 0, y: 5, 'text-anchor': 'middle', fill: PALETTE.ink, 'font-size': 13.5, 'font-weight': 900, 'letter-spacing': 0.6 },
          g
        );
        t.textContent = 'SAVED!';
      } else if (fx.type === 'scrap') {
        // Floating -1 Bone-on-Ember popup rising from Scrap Chute
        const py = 232 - easeOutCubic(p) * 30;
        const g = svgEl('g', { transform: `translate(32, ${py.toFixed(1)})`, opacity: fade.toFixed(2) }, this.fxLayer);
        svgEl(
          'rect',
          { x: -24, y: -14, width: 48, height: 28, rx: 9, fill: PALETTE.ember, stroke: PALETTE.ink, 'stroke-width': 2.8 },
          g
        );
        const t = svgEl(
          'text',
          { x: 0, y: 5.5, 'text-anchor': 'middle', fill: PALETTE.bone, 'font-size': 15, 'font-weight': 900 },
          g
        );
        t.textContent = '-1';
      } else if (fx.type === 'breach') {
        // Floating BREACH badge near Workshop Door (Bone on Ember)
        const py = 128 - easeOutCubic(p) * 24;
        const g = svgEl('g', { transform: `translate(290, ${py.toFixed(1)})`, opacity: fade.toFixed(2) }, this.fxLayer);
        svgEl(
          'rect',
          { x: -42, y: -14, width: 84, height: 28, rx: 9, fill: PALETTE.ember, stroke: PALETTE.ink, 'stroke-width': 2.8 },
          g
        );
        const t = svgEl(
          'text',
          { x: 0, y: 5, 'text-anchor': 'middle', fill: PALETTE.bone, 'font-size': 12.5, 'font-weight': 900, 'letter-spacing': 0.6 },
          g
        );
        t.textContent = 'BREACH!';
      } else if (fx.type === 'praise') {
        // Bone text on a Brass plate over the press that landed the 2nd/3rd hit, with short scale-up pop.
        const elapsed = Math.max(0, nowMs - fx.startMs);
        const popMs = Math.min(180, fx.durationMs * 0.2);
        let scale = 1;
        if (elapsed < popMs) {
          const q = elapsed / popMs;
          scale =
            q < 0.62
              ? 0.58 + (1.14 - 0.58) * easeOutCubic(q / 0.62)
              : 1.14 - 0.14 * easeOutCubic((q - 0.62) / 0.38);
        }
        const alpha = p > 0.82 ? clamp(1 - (p - 0.82) / 0.18, 0, 1) : 1;
        const cx = clamp(CELL_XS[fx.pos] ?? CELL_XS[3], 98, 268);
        const baseY = fx.pos === 3 ? 66 : 86;
        const py = baseY - easeOutCubic(p) * 8;

        const g = svgEl(
          'g',
          {
            'data-fx': 'praise',
            'data-praise-text': fx.text,
            'data-praise-cell': String(fx.pos),
            transform: `translate(${cx.toFixed(1)}, ${py.toFixed(1)}) scale(${scale.toFixed(3)})`,
            opacity: alpha.toFixed(2),
          },
          this.fxLayer
        );
        svgEl('rect', { x: -90, y: -17, width: 180, height: 42, rx: 12, fill: PALETTE.ink }, g);
        svgEl(
          'rect',
          { x: -90, y: -21, width: 180, height: 42, rx: 12, fill: PALETTE.brass, stroke: PALETTE.ink, 'stroke-width': 3.6 },
          g
        );
        svgEl('rect', { x: -84, y: -17, width: 168, height: 9, rx: 4.5, fill: PALETTE.brassHi, opacity: 0.65 }, g);
        svgEl('rect', { x: -84, y: 13, width: 168, height: 4, rx: 2, fill: PALETTE.brassLo, opacity: 0.7 }, g);
        svgEl('circle', { cx: -80, cy: 0, r: 2.5, fill: PALETTE.ink }, g);
        svgEl('circle', { cx: 80, cy: 0, r: 2.5, fill: PALETTE.ink }, g);
        const t = svgEl(
          'text',
          {
            x: 0,
            y: 7.5,
            'text-anchor': 'middle',
            fill: PALETTE.bone,
            stroke: PALETTE.ink,
            'stroke-width': 4,
            'paint-order': 'stroke',
            'font-size': 21.5,
            'font-weight': 900,
            'letter-spacing': 0.5,
          },
          g
        );
        t.textContent = fx.text;
      }
    }
  }
}
