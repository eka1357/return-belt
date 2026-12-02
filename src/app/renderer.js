import { getNextLoadInfo } from '../sim/engine.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BELT_Y = 178;
const CELL_XS = [82, 126, 170, 214, 258, 302, 346];
const SCRAP_X = 32;
const TILL_X = 398;
const GATE_X = 382;
const LOADER_X = CELL_XS[0];
const RIVETER_X = CELL_XS[3];

function el(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function cellToX(cell) {
  if (cell < 0) return SCRAP_X;
  if (cell >= 6) return CELL_XS[6];
  const lo = Math.floor(cell);
  const hi = Math.min(6, lo + 1);
  const frac = cell - lo;
  return CELL_XS[lo] + (CELL_XS[hi] - CELL_XS[lo]) * frac;
}

export class WorkshopRenderer {
  constructor(svgElement) {
    this.svg = svgElement;
    this.fxList = [];
    this.buildStaticScene();
  }

  buildStaticScene() {
    this.svg.innerHTML = '';
    const defs = el('defs', {}, this.svg);

    const stripePat = el(
      'pattern',
      { id: 'hazardStripes', width: 10, height: 10, patternTransform: 'rotate(45)', patternUnits: 'userSpaceOnUse' },
      defs
    );
    el('rect', { width: 10, height: 10, fill: '#2a1a16' }, stripePat);
    el('rect', { width: 5, height: 10, fill: '#d97706' }, stripePat);

    // Background workshop frame
    el('rect', { x: 0, y: 0, width: 440, height: 270, rx: 14, fill: '#111824' }, this.svg);
    el('rect', { x: 6, y: 6, width: 428, height: 258, rx: 10, fill: '#151e2c', stroke: '#263449', 'stroke-width': 1.5 }, this.svg);

    // Subtle floor deck
    el('rect', { x: 10, y: BELT_Y + 26, width: 420, height: 54, rx: 6, fill: '#0e141f' }, this.svg);

    // --- SCRAP CHUTE (< 0) ---
    this.scrapGroup = el('g', { id: 'scrap-chute' }, this.svg);
    el('polygon', {
      points: '10,164 56,164 50,234 16,234',
      fill: '#261414',
      stroke: '#7f1d1d',
      'stroke-width': 2,
    }, this.scrapGroup);
    el('rect', { x: 10, y: 158, width: 46, height: 8, rx: 2, fill: 'url(#hazardStripes)' }, this.scrapGroup);
    el('text', {
      x: 33, y: 214, 'text-anchor': 'middle', fill: '#fca5a5',
      'font-size': 9.5, 'font-weight': 800, 'letter-spacing': 0.5,
    }, this.scrapGroup).textContent = 'SCRAP';
    el('text', {
      x: 33, y: 226, 'text-anchor': 'middle', fill: '#f87171',
      'font-size': 8.5, 'font-weight': 700, class: 'harness-label',
    }, this.scrapGroup).textContent = '< 0';
    this.scrapGlow = el('polygon', {
      points: '10,164 56,164 50,234 16,234',
      fill: '#ef4444', opacity: 0,
    }, this.scrapGroup);

    // --- CONVEYOR BELT TRACK (Cells 0..6) ---
    el('rect', {
      x: 58, y: BELT_Y - 12, width: 314, height: 32, rx: 8,
      fill: '#1e293b', stroke: '#475569', 'stroke-width': 2,
    }, this.svg);
    el('rect', {
      x: 62, y: BELT_Y - 7, width: 306, height: 22, rx: 5,
      fill: '#0f172a',
    }, this.svg);

    // Belt arrows group (animated continuously in belt direction)
    this.beltArrowsClip = el('clipPath', { id: 'beltClip' }, defs);
    el('rect', { x: 64, y: BELT_Y - 7, width: 302, height: 22, rx: 4 }, this.beltArrowsClip);
    this.beltArrowsGroup = el('g', { 'clip-path': 'url(#beltClip)' }, this.svg);
    this.arrowNodes = [];
    for (let i = -1; i <= 11; i++) {
      const arrow = el('path', {
        d: 'M -5,-5 L 3,0 L -5,5',
        fill: 'none',
        stroke: '#38bdf8',
        'stroke-width': 2.5,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }, this.beltArrowsGroup);
      this.arrowNodes.push(arrow);
    }

    // Cell pads and numbers 0..6
    for (let c = 0; c <= 6; c++) {
      const cx = CELL_XS[c];
      const isSpecial = c === 0 || c === 3 || c === 6;
      el('rect', {
        x: cx - 17, y: BELT_Y + 23, width: 34, height: 22, rx: 5,
        fill: c === 3 ? '#1e293b' : c === 6 ? '#1b2824' : '#162030',
        stroke: c === 3 ? '#f59e0b' : c === 6 ? '#10b981' : '#334155',
        'stroke-width': isSpecial ? 1.5 : 1,
      }, this.svg);
      el('text', {
        x: cx, y: BELT_Y + 38, 'text-anchor': 'middle',
        fill: c === 3 ? '#fcd34d' : c === 6 ? '#6ee7b7' : '#cbd5e1',
        'font-size': 12, 'font-weight': 800, class: 'harness-label',
      }, this.svg).textContent = String(c);
    }

    // Belt direction badge at bottom-center
    this.dirPillBg = el('rect', {
      x: 146, y: 234, width: 148, height: 24, rx: 12,
      fill: '#0f293a', stroke: '#38bdf8', 'stroke-width': 1.5,
    }, this.svg);
    this.dirPillText = el('text', {
      x: 220, y: 250, 'text-anchor': 'middle', fill: '#7dd3fc',
      'font-size': 11, 'font-weight': 800, 'letter-spacing': 0.6,
    }, this.svg);
    this.dirPillText.textContent = 'BELT >>> FORWARD';

    // --- LOADER HOPPER (Cell 0, top left) ---
    this.loaderGroup = el('g', { id: 'loader-hopper' }, this.svg);
    el('rect', {
      x: LOADER_X - 34, y: 16, width: 68, height: 74, rx: 9,
      fill: '#1b2638', stroke: '#475569', 'stroke-width': 2,
    }, this.loaderGroup);
    el('text', {
      x: LOADER_X, y: 31, 'text-anchor': 'middle', fill: '#94a3b8',
      'font-size': 9.5, 'font-weight': 800, 'letter-spacing': 0.7, class: 'harness-label',
    }, this.loaderGroup).textContent = 'LOADER 0';
    // Chute funnel down toward cell 0
    el('polygon', {
      points: `${LOADER_X - 18},90 ${LOADER_X + 18},90 ${LOADER_X + 12},118 ${LOADER_X - 12},118`,
      fill: '#0f172a', stroke: '#475569', 'stroke-width': 1.5,
    }, this.loaderGroup);
    // Suspended incoming bolt inside loader
    this.loaderBoltGroup = el('g', { opacity: 0 }, this.loaderGroup);
    el('polygon', {
      points: `${LOADER_X},40 ${LOADER_X + 11},46 ${LOADER_X + 11},58 ${LOADER_X},64 ${LOADER_X - 11},58 ${LOADER_X - 11},46`,
      fill: '#fbbf24', stroke: '#fef3c7', 'stroke-width': 1.6,
    }, this.loaderBoltGroup);
    el('circle', { cx: LOADER_X, cy: 52, r: 4, fill: '#92400e' }, this.loaderBoltGroup);

    this.loaderBadgeBg = el('rect', {
      x: LOADER_X - 28, y: 69, width: 56, height: 18, rx: 5,
      fill: '#0f172a', stroke: '#475569', 'stroke-width': 1.2,
    }, this.loaderGroup);
    this.loaderBadgeText = el('text', {
      x: LOADER_X, y: 81.5, 'text-anchor': 'middle', fill: '#94a3b8',
      'font-size': 10, 'font-weight': 900,
    }, this.loaderGroup);
    this.loaderBadgeText.textContent = 'EMPTY';

    // --- RIVETER PRESS (Cell 3, top center) ---
    this.riveterGroup = el('g', { id: 'riveter-press' }, this.svg);
    el('rect', {
      x: RIVETER_X - 30, y: 16, width: 60, height: 38, rx: 8,
      fill: '#232b38', stroke: '#f59e0b', 'stroke-width': 2,
    }, this.riveterGroup);
    el('text', {
      x: RIVETER_X, y: 31, 'text-anchor': 'middle', fill: '#fcd34d',
      'font-size': 9.5, 'font-weight': 800, 'letter-spacing': 0.7,
    }, this.riveterGroup).textContent = 'RIVETER';
    el('text', {
      x: RIVETER_X, y: 44, 'text-anchor': 'middle', fill: '#fbbf24',
      'font-size': 9, 'font-weight': 800, class: 'harness-label',
    }, this.riveterGroup).textContent = 'CELL 3 (1 DMG)';
    // Piston shaft + hammer head
    this.pistonGroup = el('g', {}, this.riveterGroup);
    el('rect', { x: RIVETER_X - 6, y: 54, width: 12, height: 42, fill: '#64748b' }, this.pistonGroup);
    el('rect', {
      x: RIVETER_X - 18, y: 92, width: 36, height: 14, rx: 4,
      fill: '#f59e0b', stroke: '#fef3c7', 'stroke-width': 1.5,
    }, this.pistonGroup);
    // Anvil plate under cell 3
    el('rect', {
      x: RIVETER_X - 16, y: BELT_Y - 14, width: 32, height: 5, rx: 2,
      fill: '#f59e0b',
    }, this.riveterGroup);

    // --- WORKSHOP GATE & BRASS TILL (Cell 6, right side) ---
    this.workshopGroup = el('g', { id: 'workshop-till' }, this.svg);
    // Workshop wall / gate
    this.gateRect = el('rect', {
      x: GATE_X - 14, y: 20, width: 62, height: 108, rx: 8,
      fill: '#1e293b', stroke: '#94a3b8', 'stroke-width': 2,
    }, this.workshopGroup);
    el('text', {
      x: GATE_X + 17, y: 36, 'text-anchor': 'middle', fill: '#e2e8f0',
      'font-size': 8.5, 'font-weight': 800, 'letter-spacing': 0.5,
    }, this.workshopGroup).textContent = 'WORKSHOP';
    // Doorway silhouette
    this.doorGlow = el('rect', {
      x: GATE_X - 4, y: 46, width: 42, height: 74, rx: 5,
      fill: '#0f172a', stroke: '#475569', 'stroke-width': 1.5,
    }, this.workshopGroup);
    el('text', {
      x: GATE_X + 17, y: 86, 'text-anchor': 'middle', fill: '#94a3b8',
      'font-size': 9, 'font-weight': 800, class: 'harness-label',
    }, this.workshopGroup).textContent = 'GATE 6';

    // Brass Till (lower right, beside cell 6)
    this.tillRect = el('rect', {
      x: GATE_X - 14, y: 144, width: 62, height: 90, rx: 9,
      fill: '#142923', stroke: '#10b981', 'stroke-width': 2,
    }, this.workshopGroup);
    el('text', {
      x: GATE_X + 17, y: 162, 'text-anchor': 'middle', fill: '#6ee7b7',
      'font-size': 9.5, 'font-weight': 800, 'letter-spacing': 0.6,
    }, this.workshopGroup).textContent = 'TILL';
    this.tillCountText = el('text', {
      x: GATE_X + 17, y: 200, 'text-anchor': 'middle', fill: '#fef08a',
      'font-size': 22, 'font-weight': 900,
    }, this.workshopGroup);
    this.tillCountText.textContent = '0';
    el('text', {
      x: GATE_X + 17, y: 220, 'text-anchor': 'middle', fill: '#a7f3d0',
      'font-size': 8.5, 'font-weight': 700,
    }, this.workshopGroup).textContent = 'BANKED';

    // Dynamic entity & FX layers
    this.entitiesLayer = el('g', { id: 'entities-layer' }, this.svg);
    this.fxLayer = el('g', { id: 'fx-layer' }, this.svg);
  }

  triggerEvents(events) {
    const now = performance.now();
    for (const ev of events) {
      this.fxList.push({
        ...ev,
        startMs: now,
        durationMs: ev.type === 'breach' || ev.type === 'bank' || ev.type === 'scrap' ? 1100 : 750,
      });
    }
  }

  clearFx() {
    this.fxList = [];
    this.fxLayer.innerHTML = '';
    this.pistonGroup.setAttribute('transform', 'translate(0,0)');
    this.scrapGlow.setAttribute('opacity', '0');
    this.doorGlow.setAttribute('fill', '#0f172a');
    this.doorGlow.setAttribute('stroke', '#475569');
    this.tillRect.setAttribute('fill', '#142923');
    this.tillRect.setAttribute('stroke', '#10b981');
  }

  render({ prevSnapshot, currSnapshot, slideT, animNowMs, previewReverse = false }) {
    const t = easeOutCubic(clamp(slideT, 0, 1));
    const displayDir = previewReverse ? -1 : currSnapshot.direction;

    // 1. Update belt chevron motion & badge
    const speed = displayDir > 0 ? 0.055 : -0.055;
    const phase = ((animNowMs * speed) % 28 + 28) % 28;
    const arrowColor = previewReverse
      ? '#fb923c'
      : displayDir > 0
        ? '#38bdf8'
        : '#f59e0b';

    this.arrowNodes.forEach((node, idx) => {
      const x = 66 + idx * 28 + phase - 28;
      const rot = displayDir > 0 ? 0 : 180;
      node.setAttribute('transform', `translate(${x}, ${BELT_Y + 4}) rotate(${rot})`);
      node.setAttribute('stroke', arrowColor);
    });

    if (previewReverse) {
      this.dirPillBg.setAttribute('fill', '#3b1d0b');
      this.dirPillBg.setAttribute('stroke', '#fb923c');
      this.dirPillText.setAttribute('fill', '#fed7aa');
      this.dirPillText.textContent = '<<< ARMED TO REVERSE';
    } else if (displayDir < 0) {
      this.dirPillBg.setAttribute('fill', '#3a2209');
      this.dirPillBg.setAttribute('stroke', '#f59e0b');
      this.dirPillText.setAttribute('fill', '#fde68a');
      this.dirPillText.textContent = '<<< BELT REVERSING';
    } else {
      this.dirPillBg.setAttribute('fill', '#0f293a');
      this.dirPillBg.setAttribute('stroke', '#38bdf8');
      this.dirPillText.setAttribute('fill', '#7dd3fc');
      this.dirPillText.textContent = 'BELT >>> FORWARD';
    }

    // 2. Update Loader Hopper & incoming bolt countdown
    const nextLoad = getNextLoadInfo(currSnapshot);
    if (nextLoad) {
      this.loaderBoltGroup.setAttribute('opacity', '1');
      if (nextLoad.beatsUntil <= 1) {
        const pulse = 0.75 + 0.25 * Math.sin(animNowMs * 0.014);
        this.loaderBadgeBg.setAttribute('fill', '#78350f');
        this.loaderBadgeBg.setAttribute('stroke', '#fbbf24');
        this.loaderBadgeBg.setAttribute('opacity', String(pulse));
        this.loaderBadgeText.setAttribute('fill', '#fef08a');
        this.loaderBadgeText.textContent = 'NEXT!';
      } else {
        this.loaderBadgeBg.setAttribute('fill', '#1e293b');
        this.loaderBadgeBg.setAttribute('stroke', '#f59e0b');
        this.loaderBadgeBg.setAttribute('opacity', '1');
        this.loaderBadgeText.setAttribute('fill', '#fde68a');
        this.loaderBadgeText.textContent = `IN ${nextLoad.beatsUntil}`;
      }
    } else {
      this.loaderBoltGroup.setAttribute('opacity', '0.12');
      this.loaderBadgeBg.setAttribute('fill', '#0f172a');
      this.loaderBadgeBg.setAttribute('stroke', '#334155');
      this.loaderBadgeBg.setAttribute('opacity', '1');
      this.loaderBadgeText.setAttribute('fill', '#64748b');
      this.loaderBadgeText.textContent = 'EMPTY';
    }

    // 3. Update Till count
    this.tillCountText.textContent = String(currSnapshot.counters.banks);

    // 4. Render entities (Bolts and Raiders)
    this.entitiesLayer.innerHTML = '';

    for (const bolt of currSnapshot.bolts) {
      const prevBolt = prevSnapshot?.bolts.find((b) => b.id === bolt.id);
      const justLoaded = bolt.loadedOnBeat === currSnapshot.beat && !prevBolt;

      if (bolt.status === 'banked' || bolt.status === 'scrapped') {
        if (bolt.endBeat !== currSnapshot.beat || slideT >= 1) continue;
      }

      let x;
      let y = BELT_Y - 8;
      let opacity = 1;

      if (justLoaded && slideT < 0.28) {
        // Drop smoothly from loader hopper into cell 0 before sliding
        const dropT = easeOutCubic(slideT / 0.28);
        x = CELL_XS[0];
        y = 114 + (BELT_Y - 8 - 114) * dropT;
      } else {
        const moveT = justLoaded ? easeOutCubic((slideT - 0.28) / 0.72) : t;
        const startPos = justLoaded ? 0 : (prevBolt ? prevBolt.pos : bolt.prevPos);
        const endPos = bolt.pos;
        const interpCell = startPos + (endPos - startPos) * moveT;
        x = cellToX(interpCell);
        if (bolt.status === 'scrapped') {
          y = BELT_Y - 8 + Math.max(0, moveT - 0.45) * 65;
          opacity = 1 - Math.max(0, moveT - 0.65) * 2.5;
        } else if (bolt.status === 'banked') {
          x = cellToX(interpCell) + moveT * 18;
          opacity = 1 - Math.max(0, moveT - 0.6) * 2;
        }
      }

      const g = el('g', { transform: `translate(${x}, ${y})`, opacity: clamp(opacity, 0, 1) }, this.entitiesLayer);
      el('polygon', {
        points: '0,-13 11,-6 11,7 0,13 -11,7 -11,-6',
        fill: '#fbbf24', stroke: '#fef9c3', 'stroke-width': 2,
      }, g);
      el('circle', { cx: 0, cy: 0, r: 4, fill: '#92400e' }, g);
      el('text', {
        x: 0, y: -17, 'text-anchor': 'middle', fill: '#fde68a',
        'font-size': 8.5, 'font-weight': 800,
      }, g).textContent = 'BOLT';
    }

    for (const raider of currSnapshot.raiders) {
      const prevRaider = prevSnapshot?.raiders.find((r) => r.id === raider.id);
      if (raider.status === 'killed') {
        if (raider.endBeat !== currSnapshot.beat || slideT >= 0.85) continue;
      }
      if (raider.status === 'breached') {
        if (raider.endBeat !== currSnapshot.beat || slideT >= 1) continue;
      }

      const startPos = prevRaider ? prevRaider.pos : raider.prevPos;
      const interpCell = startPos + (raider.pos - startPos) * t;
      const x = cellToX(interpCell);
      let y = BELT_Y - 22;
      let opacity = 1;
      let scale = 1;

      if (raider.status === 'killed') {
        const dieT = clamp((slideT - 0.35) / 0.5, 0, 1);
        scale = 1 - dieT * 0.45;
        opacity = 1 - dieT;
      } else if (raider.status === 'breached') {
        opacity = 1 - Math.max(0, slideT - 0.6) * 2;
      }

      const g = el(
        'g',
        { transform: `translate(${x}, ${y}) scale(${scale})`, opacity: clamp(opacity, 0, 1) },
        this.entitiesLayer
      );
      const isDamaged = raider.hp <= 1;
      el('rect', {
        x: -16, y: -14, width: 32, height: 26, rx: 6,
        fill: isDamaged ? '#991b1b' : '#dc2626',
        stroke: isDamaged ? '#fca5a5' : '#fecaca',
        'stroke-width': 2,
      }, g);
      // Spikes / bumper
      el('polygon', { points: '16,-9 23,-2 16,5', fill: '#f87171' }, g);
      // Crack lines when damaged (1 HP left)
      if (isDamaged) {
        el('path', {
          d: 'M -8,-12 L -2,-3 L -7,4 L -1,10',
          fill: 'none', stroke: '#fef08a', 'stroke-width': 2, 'stroke-linecap': 'round',
        }, g);
      }
      // Visible HP pips above raider
      for (let i = 0; i < raider.maxHp; i++) {
        const pipX = (i - (raider.maxHp - 1) / 2) * 11;
        const active = i < Math.max(0, raider.hp);
        el('rect', {
          x: pipX - 4, y: -23, width: 8, height: 5, rx: 1.5,
          fill: active ? '#f87171' : '#334155',
          stroke: '#fee2e2', 'stroke-width': 0.8,
        }, g);
      }
      el('text', {
        x: 0, y: 3, 'text-anchor': 'middle', fill: '#fff',
        'font-size': 8.5, 'font-weight': 900,
      }, g).textContent = `${Math.max(0, raider.hp)}HP`;
    }

    // 5. Render active FX (Riveter slam, Hit, Breach, Bank, Scrap)
    this.fxLayer.innerHTML = '';
    this.pistonGroup.setAttribute('transform', 'translate(0,0)');
    this.scrapGlow.setAttribute('opacity', '0');
    this.doorGlow.setAttribute('fill', '#0f172a');
    this.doorGlow.setAttribute('stroke', '#475569');
    this.tillRect.setAttribute('fill', '#142923');
    this.tillRect.setAttribute('stroke', '#10b981');

    this.fxList = this.fxList.filter((fx) => animNowMs - fx.startMs < fx.durationMs);
    for (const fx of this.fxList) {
      const p = clamp((animNowMs - fx.startMs) / fx.durationMs, 0, 1);
      const fade = 1 - Math.pow(p, 1.8);

      if (fx.type === 'hit') {
        const slamY = p < 0.35 ? (p / 0.35) * 46 : Math.max(0, (1 - (p - 0.35) / 0.65) * 46);
        this.pistonGroup.setAttribute('transform', `translate(0, ${slamY})`);
        el('circle', {
          cx: RIVETER_X, cy: BELT_Y - 18, r: 10 + p * 26,
          fill: 'none', stroke: '#fde047', 'stroke-width': 3, opacity: fade,
        }, this.fxLayer);
        el('rect', {
          x: RIVETER_X - 38, y: 112 - p * 10, width: 76, height: 20, rx: 6,
          fill: '#f59e0b', opacity: fade,
        }, this.fxLayer);
        el('text', {
          x: RIVETER_X, y: 126 - p * 10, 'text-anchor': 'middle', fill: '#111827',
          'font-size': 10.5, 'font-weight': 900, opacity: fade,
        }, this.fxLayer).textContent = fx.killed ? 'RAIDER STOPPED!' : 'RIVET HIT!';
      } else if (fx.type === 'bank') {
        this.tillRect.setAttribute('fill', '#065f46');
        this.tillRect.setAttribute('stroke', '#fde047');
        el('rect', {
          x: GATE_X - 18, y: 122 - p * 14, width: 70, height: 22, rx: 6,
          fill: '#10b981', stroke: '#fef08a', 'stroke-width': 1.5, opacity: fade,
        }, this.fxLayer);
        el('text', {
          x: GATE_X + 17, y: 137 - p * 14, 'text-anchor': 'middle', fill: '#052e16',
          'font-size': 10.5, 'font-weight': 900, opacity: fade,
        }, this.fxLayer).textContent = '+1 BANKED';
      } else if (fx.type === 'scrap') {
        this.scrapGlow.setAttribute('opacity', String(0.6 * fade));
        el('rect', {
          x: 6, y: 130 - p * 12, width: 72, height: 22, rx: 6,
          fill: '#dc2626', stroke: '#fecaca', 'stroke-width': 1.5, opacity: fade,
        }, this.fxLayer);
        el('text', {
          x: 42, y: 145 - p * 12, 'text-anchor': 'middle', fill: '#fff',
          'font-size': 10, 'font-weight': 900, opacity: fade,
        }, this.fxLayer).textContent = 'BOLT SCRAPPED';
      } else if (fx.type === 'breach') {
        this.doorGlow.setAttribute('fill', '#7f1d1d');
        this.doorGlow.setAttribute('stroke', '#f87171');
        el('rect', {
          x: GATE_X - 28, y: 70 - p * 10, width: 84, height: 24, rx: 6,
          fill: '#ef4444', stroke: '#fee2e2', 'stroke-width': 1.8, opacity: fade,
        }, this.fxLayer);
        el('text', {
          x: GATE_X + 14, y: 86 - p * 10, 'text-anchor': 'middle', fill: '#fff',
          'font-size': 11, 'font-weight': 900, opacity: fade,
        }, this.fxLayer).textContent = 'BREACH!';
      }
    }
  }
}
