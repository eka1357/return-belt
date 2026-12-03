// Reusable SVG art helpers implementing art/README.md tokens and silhouettes.
// Palette: Slate #1A2130, Panel #253044, Brass #E0A33A, Teal #2BB3A3, Ember #E5553B, Bone #F3EBDD.

export const SVG_NS = 'http://www.w3.org/2000/svg';

export const PALETTE = Object.freeze({
  slate: '#1A2130',
  slateDeep: '#141A26',
  slateWell: '#111622',
  ink: '#0E131D',
  panel: '#253044',
  panelHi: '#364662',
  panelMid: '#32405A',
  panelBorder: '#4D5D78',
  brass: '#E0A33A',
  brassHi: '#F5C969',
  brassLo: '#A97018',
  brassLip: '#8C590F',
  teal: '#2BB3A3',
  tealHi: '#5DE0D0',
  tealLo: '#187A6F',
  tealLip: '#125951',
  ember: '#E5553B',
  emberHi: '#FF826A',
  emberLo: '#A12D1A',
  emberPit: '#2B1519',
  bone: '#F3EBDD',
  boneMuted: '#B4BECE',
  boneDim: '#8C99AF',
});

export function svgEl(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) {
      node.setAttribute(k, String(v));
    }
  }
  if (parent) parent.appendChild(node);
  return node;
}

export function heartSvgMarkup(full, size = 24, cracked = false) {
  const fill = full ? PALETTE.ember : PALETTE.slate;
  const stroke = full ? PALETTE.ink : PALETTE.panelBorder;
  const sw = full ? 2.6 : 2.4;
  const extra = full
    ? `<path d="M -7,-7 C -7,-9 -5,-10 -3,-9.5" fill="none" stroke="#FF9B88" stroke-width="2.2" stroke-linecap="round" />`
    : `<path d="M -1,-9 L 2,-3 L -3,2 L 1,8" fill="none" stroke="${PALETTE.ember}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />`;
  return `<svg class="heart-icon${cracked ? ' heart-crack-pop' : ''}" viewBox="-15 -16 30 30" width="${size}" height="${size}" aria-hidden="true">
    <path d="M 0,10 C -1,9 -12,2 -12,-5 C -12,-10 -8,-13 -4,-13 C -1.5,-13 0,-11 0,-10 C 0,-11 1.5,-13 4,-13 C 8,-13 12,-10 12,-5 C 12,2 1,9 0,10 Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" />
    ${extra}
  </svg>`;
}

export function boltIconMarkup(size = 26, { muted = false } = {}) {
  const op = muted ? ' opacity="0.55"' : '';
  return `<svg class="bolt-icon" viewBox="-15 -16 30 32" width="${size}" height="${size}" aria-hidden="true">
    <polygon points="0,-13 11.5,-6.5 11.5,6.5 0,13 -11.5,6.5 -11.5,-6.5" fill="${PALETTE.teal}"${op} stroke="${PALETTE.ink}" stroke-width="2.6" stroke-linejoin="round" />
    <polygon points="0,-10 8.5,-5 8.5,0 0,-3 -8.5,0 -8.5,-5" fill="${PALETTE.tealHi}" opacity="${muted ? '0.25' : '0.55'}" />
    <polygon points="0,-5 4.3,-2.5 4.3,2.5 0,5 -4.3,2.5 -4.3,-2.5" fill="${PALETTE.slate}" stroke="${PALETTE.ink}" stroke-width="1.5" />
  </svg>`;
}

export function starSvgMarkup(earned, size = 68) {
  if (earned) {
    return `<svg class="star-svg star-earned" viewBox="-38 -38 76 76" width="${size}" height="${size}" aria-hidden="true">
      <polygon points="0,-32 9.5,-11 32,-8.5 15,6.5 20,28 0,17 -20,28 -15,6.5 -32,-8.5 -9.5,-11" fill="${PALETTE.brass}" stroke="${PALETTE.ink}" stroke-width="3.8" stroke-linejoin="round" />
      <polygon points="0,-22 5.5,-8.5 20,-6.5 0,-1 -20,-6.5 -5.5,-8.5" fill="${PALETTE.brassHi}" opacity="0.7" />
    </svg>`;
  }
  return `<svg class="star-svg star-empty" viewBox="-38 -38 76 76" width="${size}" height="${size}" aria-hidden="true">
    <polygon points="0,-32 9.5,-11 32,-8.5 15,6.5 20,28 0,17 -20,28 -15,6.5 -32,-8.5 -9.5,-11" fill="${PALETTE.slate}" stroke="${PALETTE.panelBorder}" stroke-width="3.4" stroke-linejoin="round" />
    <polygon points="0,-21 6,-7.5 21,-5.5 10,4.2 13,18.5 0,11 -13,18.5 -10,4.2 -21,-5.5 -6,-7.5" fill="none" stroke="${PALETTE.panelHi}" stroke-width="2" stroke-dasharray="4 3" />
  </svg>`;
}

export function miniStarSvgMarkup(earned, size = 14) {
  if (earned) {
    return `<svg class="mini-star is-earned" viewBox="-20 -20 40 40" width="${size}" height="${size}" aria-hidden="true">
      <polygon points="0,-16 4.8,-5.5 16,-4.2 7.5,3.2 10,14 0,8.5 -10,14 -7.5,3.2 -16,-4.2 -4.8,-5.5" fill="${PALETTE.brass}" stroke="${PALETTE.ink}" stroke-width="2.6" stroke-linejoin="round" />
    </svg>`;
  }
  return `<svg class="mini-star is-empty" viewBox="-20 -20 40 40" width="${size}" height="${size}" aria-hidden="true">
    <polygon points="0,-16 4.8,-5.5 16,-4.2 7.5,3.2 10,14 0,8.5 -10,14 -7.5,3.2 -16,-4.2 -4.8,-5.5" fill="${PALETTE.slateDeep}" stroke="${PALETTE.panelBorder}" stroke-width="2.8" stroke-linejoin="round" />
  </svg>`;
}

/**
 * Compact raider icon with HP pips (or numeric HP badge when compact for 6+ raiders)
 * for the Shop next-shift preview.
 * Supports up to 5 HP (Overtime) and matches appendRaiderArt silhouettes:
 * 2-HP Scrapper, 3-HP Plated, 4-5 HP Brute.
 */
export function miniRaiderSvgMarkup(hp = 2, { compact = false } = {}) {
  const count = Math.max(1, Math.floor(hp));
  const isPlated = count === 3;
  const isBrute = count >= 4;
  const bodyFill = count >= 5 ? '#B52D1A' : isBrute ? '#C93D26' : PALETTE.ember;
  const visorFill = isBrute ? PALETTE.brassHi : PALETTE.bone;

  if (compact || count > 5) {
    const extraHead = isBrute
      ? `<polygon points="-7.5,-0.5 -5,-4.5 -2.5,-1" fill="${PALETTE.brass}" stroke="${PALETTE.ink}" stroke-width="1.4" stroke-linejoin="round" />
         <polygon points="7.5,-0.5 5,-4.5 2.5,-1" fill="${PALETTE.brass}" stroke="${PALETTE.ink}" stroke-width="1.4" stroke-linejoin="round" />`
      : isPlated
        ? `<rect x="-9" y="-1.5" width="18" height="4" rx="2" fill="${PALETTE.panelMid}" stroke="${PALETTE.ink}" stroke-width="1.4" />`
        : '';

    const badgeStroke = count >= 5 ? PALETTE.brass : PALETTE.ink;
    const badgeFont = count >= 100 ? 9.5 : count >= 10 ? 11.4 : 13.6;
    const badgeY = count >= 10 ? -5.6 : -4.8;
    const widthAttr = compact ? 20 : 24;
    return `<svg class="preview-raider-svg is-compact" viewBox="-11 -17 22 31" width="${widthAttr}" height="27" role="img" aria-label="${count} HP raider" data-hp="${count}" data-hp-display="number">
      <rect x="-9.5" y="-16" width="19" height="13" rx="3.8" fill="${PALETTE.slateDeep}" stroke="${badgeStroke}" stroke-width="1.8" />
      <text x="0" y="${badgeY}" text-anchor="middle" fill="${PALETTE.bone}" font-size="${badgeFont}" font-weight="900">${count}</text>
      <rect x="-9" y="8" width="18" height="4.8" rx="2.4" fill="${PALETTE.slate}" stroke="${PALETTE.ink}" stroke-width="1.6" />
      <path d="M -9,8.5 L -9,2.5 C -9,-1 -5.8,-2.5 0,-2.5 C 5.8,-2.5 9,-1 9,2.5 L 9,8.5 Z" fill="${bodyFill}" stroke="${PALETTE.ink}" stroke-width="1.8" stroke-linejoin="round" />
      ${extraHead}
      <rect x="-3.5" y="1" width="10" height="4.8" rx="2" fill="${PALETTE.slate}" stroke="${PALETTE.ink}" stroke-width="1.3" />
      <rect x="1" y="2.2" width="4.2" height="2.4" rx="1" fill="${visorFill}" />
    </svg>`;
  }

  // Compact HP pip bar across the top (fits 1..5 pips cleanly in 34-unit viewBox)
  const pipW = count >= 5 ? 4.4 : count === 4 ? 5 : 6;
  const pipGap = count >= 5 ? 1.1 : 1.6;
  const totalPipW = count * pipW + (count - 1) * pipGap;
  const barW = Math.max(20, totalPipW + 4.6);
  const startX = -totalPipW / 2;
  let pipsHtml = `<rect x="${(-barW / 2).toFixed(1)}" y="-17.5" width="${barW.toFixed(1)}" height="8.5" rx="3.2" fill="${PALETTE.slateDeep}" stroke="${PALETTE.ink}" stroke-width="1.8" />`;
  for (let i = 0; i < count; i++) {
    const px = startX + i * (pipW + pipGap);
    pipsHtml += `<rect x="${px.toFixed(1)}" y="-15.4" width="${pipW}" height="4.4" rx="1.2" fill="${PALETTE.bone}" />`;
  }

  const extraHead = isBrute
    ? `<polygon points="-9,-5.5 -6,-10.5 -3,-6" fill="${PALETTE.brass}" stroke="${PALETTE.ink}" stroke-width="1.6" stroke-linejoin="round" />
       <polygon points="9,-5.5 6,-10.5 3,-6" fill="${PALETTE.brass}" stroke="${PALETTE.ink}" stroke-width="1.6" stroke-linejoin="round" />`
    : isPlated
      ? `<rect x="-11.5" y="-6.5" width="23" height="5.5" rx="2.6" fill="${PALETTE.panelMid}" stroke="${PALETTE.ink}" stroke-width="1.8" />`
      : '';

  return `<svg class="preview-raider-svg" viewBox="-17 -19 34 31" width="30" height="27" role="img" aria-label="${count} HP raider" data-hp="${count}">
    ${pipsHtml}
    <rect x="-11" y="5.5" width="22" height="5.5" rx="2.7" fill="${PALETTE.slate}" stroke="${PALETTE.ink}" stroke-width="1.8" />
    <path d="M -11,6 L -11,-1.5 C -11,-6 -7,-8 0,-8 C 7,-8 11,-6 11,-1.5 L 11,6 Z" fill="${bodyFill}" stroke="${PALETTE.ink}" stroke-width="2" stroke-linejoin="round" />
    ${extraHead}
    <rect x="-4" y="-3.2" width="12" height="5.8" rx="2.2" fill="${PALETTE.slate}" stroke="${PALETTE.ink}" stroke-width="1.5" />
    <rect x="2.2" y="-1.7" width="4.2" height="2.8" rx="1" fill="${visorFill}" />
  </svg>`;
}

/**
 * Draw a chunky Teal Hexagon Cargo Bolt into parent SVG group (centered at 0,0).
 */
export function appendBoltArt(parent, { radius = 19, showDanger = false, showShadow = true } = {}) {
  const s = radius / 19;
  const g = svgEl('g', s === 1 ? {} : { transform: `scale(${s.toFixed(3)})` }, parent);

  if (showShadow) {
    svgEl('ellipse', { cx: 0, cy: 18, rx: 18, ry: 5, fill: PALETTE.ink, opacity: 0.65 }, g);
  }
  if (showDanger) {
    svgEl(
      'polygon',
      {
        points: '0,-24 21,-12 21,12 0,24 -21,12 -21,-12',
        fill: 'none',
        stroke: PALETTE.ember,
        'stroke-width': 2.5,
        'stroke-dasharray': '5 3',
        opacity: 0.95,
      },
      g
    );
  }
  svgEl(
    'polygon',
    {
      points: '0,-19 17,-9.5 17,9.5 0,19 -17,9.5 -17,-9.5',
      fill: PALETTE.teal,
      stroke: PALETTE.ink,
      'stroke-width': 3.5,
      'stroke-linejoin': 'round',
    },
    g
  );
  svgEl(
    'polygon',
    {
      points: '0,-15.5 13.5,-7.5 13.5,-1 0,-5.5 -13.5,-1 -13.5,-7.5',
      fill: PALETTE.tealHi,
      opacity: 0.65,
    },
    g
  );
  svgEl(
    'polygon',
    {
      points: '-13.5,5 0,15.5 13.5,5 13.5,8.5 0,16.5 -13.5,8.5',
      fill: PALETTE.tealLo,
    },
    g
  );
  svgEl(
    'polygon',
    {
      points: '0,-7.5 6.5,-3.8 6.5,3.8 0,7.5 -6.5,3.8 -6.5,-3.8',
      fill: PALETTE.slate,
      stroke: PALETTE.ink,
      'stroke-width': 2,
    },
    g
  );
  svgEl('circle', { cx: 0, cy: 0, r: 2.2, fill: PALETTE.brass }, g);

  if (showDanger) {
    const badge = svgEl('g', { transform: 'translate(0, -35)', 'data-warning-mark': 'true' }, g);
    svgEl(
      'polygon',
      {
        points: '0,-10 10,0 0,10 -10,0',
        fill: PALETTE.ember,
        stroke: PALETTE.ink,
        'stroke-width': 2.5,
        'stroke-linejoin': 'round',
      },
      badge
    );
    const txt = svgEl(
      'text',
      {
        x: 0,
        y: 4,
        'text-anchor': 'middle',
        fill: PALETTE.bone,
        'font-size': 12,
        'font-weight': 900,
      },
      badge
    );
    txt.textContent = '!';
  }

  return g;
}

/**
 * Draw a Squat Red-Orange Crawler Raider into parent SVG group (centered at 0,0).
 * Supports Scrapper (2 HP), Plated (3 HP), and Brute (4 HP) silhouette escalation.
 * HP pip bar strictly <= 40 px wide so it fits cleanly inside one 41.1 px belt cell.
 */
export function appendRaiderArt(
  parent,
  { hp = 2, maxHp = 2, scale = 1, showPips = true, showShadow = true, hitFlash = false } = {}
) {
  const g = svgEl('g', scale === 1 ? {} : { transform: `scale(${scale.toFixed(3)})` }, parent);
  const totalMax = Math.max(1, Math.floor(maxHp));
  const currentHp = Math.max(0, Math.min(totalMax, Math.floor(hp)));
  const isPlated = totalMax === 3;
  const isBrute = totalMax >= 4;

  if (showShadow) {
    svgEl('ellipse', { cx: 0, cy: 24, rx: 24, ry: 6, fill: PALETTE.ink, opacity: 0.7 }, g);
  }

  // Armored Treads
  svgEl(
    'rect',
    {
      x: -22,
      y: 13,
      width: 44,
      height: 11,
      rx: 5.5,
      fill: PALETTE.slate,
      stroke: PALETTE.ink,
      'stroke-width': 3,
    },
    g
  );
  svgEl('circle', { cx: -14, cy: 18.5, r: 2.8, fill: PALETTE.boneMuted }, g);
  svgEl('circle', { cx: 0, cy: 18.5, r: 2.8, fill: PALETTE.boneMuted }, g);
  svgEl('circle', { cx: 14, cy: 18.5, r: 2.8, fill: PALETTE.boneMuted }, g);

  // Forward Ramming Spikes (pointing right toward Workshop Door)
  svgEl(
    'polygon',
    {
      points: '21,-4 31,3 21,10',
      fill: PALETTE.brass,
      stroke: PALETTE.ink,
      'stroke-width': 3,
      'stroke-linejoin': 'round',
    },
    g
  );
  svgEl(
    'polygon',
    {
      points: '21,-13 28,-8 21,-3',
      fill: PALETTE.bone,
      stroke: PALETTE.ink,
      'stroke-width': 2.5,
      'stroke-linejoin': 'round',
    },
    g
  );

  // Brute twin top horns (4-HP variant)
  if (isBrute) {
    svgEl(
      'polygon',
      {
        points: '-14,-19 -19,-31 -6,-23',
        fill: PALETTE.brass,
        stroke: PALETTE.ink,
        'stroke-width': 2.6,
        'stroke-linejoin': 'round',
      },
      g
    );
    svgEl(
      'polygon',
      {
        points: '14,-19 19,-31 6,-23',
        fill: PALETTE.brass,
        stroke: PALETTE.ink,
        'stroke-width': 2.6,
        'stroke-linejoin': 'round',
      },
      g
    );
  }

  // Squat Red-Orange Armored Chassis
  const domeTop = isBrute ? -26 : -23;
  svgEl(
    'path',
    {
      d: `M -22,14 L -22,-8 C -22,${domeTop + 5} -14,${domeTop} 0,${domeTop} C 14,${domeTop} 22,${domeTop + 5} 22,-8 L 22,14 Z`,
      fill: hitFlash ? PALETTE.bone : PALETTE.ember,
      stroke: PALETTE.ink,
      'stroke-width': 3.5,
      'stroke-linejoin': 'round',
    },
    g
  );

  if (!hitFlash) {
    // Top specular armor band
    svgEl(
      'path',
      {
        d: `M -16,-11 C -15,${domeTop + 7} -9,${domeTop + 4} 0,${domeTop + 4} C 9,${domeTop + 4} 15,${domeTop + 7} 16,-11 L 16,-7 L -16,-7 Z`,
        fill: PALETTE.emberHi,
        opacity: 0.55,
      },
      g
    );
    // Bottom dark armor lip
    svgEl('rect', { x: -19, y: 6, width: 38, height: 6, rx: 2, fill: PALETTE.emberLo }, g);
  }

  // Plated (3-HP) & Brute (4-HP) shoulder armor
  if (isPlated || isBrute) {
    svgEl(
      'rect',
      {
        x: -24,
        y: -7,
        width: 9,
        height: 16,
        rx: 3.5,
        fill: PALETTE.panel,
        stroke: PALETTE.ink,
        'stroke-width': 2.4,
      },
      g
    );
    svgEl('circle', { cx: -19.5, cy: -2, r: 1.5, fill: PALETTE.brass }, g);
    svgEl('circle', { cx: -19.5, cy: 4, r: 1.5, fill: PALETTE.brass }, g);
  }

  // Angry Visor Slit & Glowing Eye
  svgEl(
    'rect',
    {
      x: -8,
      y: -9,
      width: 24,
      height: 11,
      rx: 4,
      fill: PALETTE.slate,
      stroke: PALETTE.ink,
      'stroke-width': 2.4,
    },
    g
  );
  svgEl('rect', { x: 4, y: -6, width: 9, height: 5, rx: 2, fill: PALETTE.bone }, g);
  svgEl('rect', { x: -4, y: -5.5, width: 5, height: 4, rx: 1.5, fill: PALETTE.brass }, g);

  if (!isPlated && !isBrute) {
    svgEl('circle', { cx: -15, cy: 1, r: 2.2, fill: PALETTE.ink }, g);
  }

  // HP indicator mounted above chassis (strictly <= 40px wide so adjacent cell 3 press never overlaps).
  // Shows 1..5 pips normally, and a bold numeric HP badge when maxHp > 5 (Overtime lap 3+).
  if (showPips) {
    const pipY = isBrute ? -40 : -34;
    const barW = 40;
    if (totalMax > 5) {
      const pipGroup = svgEl(
        'g',
        {
          transform: `translate(0, ${pipY})`,
          'data-hp-badge': 'number',
          'data-hp': String(currentHp),
          'data-max-hp': String(totalMax),
        },
        g
      );
      svgEl(
        'rect',
        {
          x: -barW / 2,
          y: -11,
          width: barW,
          height: 21,
          rx: 6.5,
          fill: PALETTE.slateDeep,
          stroke: PALETTE.brass,
          'stroke-width': 2.6,
        },
        pipGroup
      );
      const frac = totalMax > 0 ? currentHp / totalMax : 0;
      const trackW = barW - 10;
      svgEl('rect', { x: -trackW / 2, y: 5, width: trackW, height: 3, rx: 1.5, fill: PALETTE.slate }, pipGroup);
      if (frac > 0) {
        svgEl(
          'rect',
          { x: -trackW / 2, y: 5, width: Math.max(3, trackW * frac).toFixed(1), height: 3, rx: 1.5, fill: PALETTE.brassHi },
          pipGroup
        );
      }
      const numText = svgEl(
        'text',
        {
          x: 0,
          y: 2.8,
          'text-anchor': 'middle',
          fill: PALETTE.bone,
          'font-size': currentHp >= 100 ? 11.5 : 14,
          'font-weight': 900,
        },
        pipGroup
      );
      numText.textContent = String(currentHp);
    } else {
      const pipGroup = svgEl(
        'g',
        { transform: `translate(0, ${pipY})`, 'data-hp-badge': 'pips', 'data-hp': String(currentHp), 'data-max-hp': String(totalMax) },
        g
      );
      svgEl(
        'rect',
        {
          x: -barW / 2,
          y: -8,
          width: barW,
          height: 16,
          rx: 6.5,
          fill: PALETTE.slateDeep,
          stroke: PALETTE.ink,
          'stroke-width': 2.6,
        },
        pipGroup
      );
      const innerW = barW - 8;
      const gap = totalMax >= 4 ? 2 : 3;
      const pipW = (innerW - gap * (totalMax - 1)) / totalMax;
      const startX = -innerW / 2;
      for (let i = 0; i < totalMax; i++) {
        const px = startX + i * (pipW + gap);
        const alive = i < currentHp;
        if (alive) {
          svgEl(
            'rect',
            {
              x: px,
              y: -4,
              width: pipW,
              height: 8,
              rx: 2,
              fill: PALETTE.bone,
              stroke: PALETTE.ink,
              'stroke-width': 1.6,
            },
            pipGroup
          );
          svgEl(
            'rect',
            {
              x: px + 1.2,
              y: -2.6,
              width: Math.max(2, pipW - 2.4),
              height: 2.6,
              rx: 1,
              fill: PALETTE.brass,
            },
            pipGroup
          );
        } else {
          svgEl(
            'rect',
            {
              x: px,
              y: -4,
              width: pipW,
              height: 8,
              rx: 2,
              fill: PALETTE.slate,
              stroke: PALETTE.ember,
              'stroke-width': 1.4,
            },
            pipGroup
          );
        }
      }
    }
  }

  return g;
}

export function shopIconMarkup(kind, { muted = false } = {}) {
  const op = muted ? ' opacity="0.72"' : '';
  if (kind === 'secondRiveter') {
    return `<svg viewBox="-40 -40 80 80" width="68" height="68" aria-hidden="true"${op}>
      <rect x="-18" y="-30" width="36" height="22" rx="6" fill="${PALETTE.panelMid}" stroke="${PALETTE.ink}" stroke-width="2.6" />
      <rect x="-14" y="-26" width="28" height="8" rx="3" fill="${PALETTE.brass}" />
      <rect x="-5" y="-8" width="10" height="22" fill="#9BA8BC" stroke="${PALETTE.ink}" stroke-width="2.4" />
      <rect x="-18" y="12" width="36" height="12" rx="4" fill="${PALETTE.brass}" stroke="${PALETTE.ink}" stroke-width="2.6" />
    </svg>`;
  }
  if (kind === 'chuteNet') {
    return `<svg viewBox="-40 -40 80 80" width="68" height="68" aria-hidden="true"${op}>
      <path d="M -26,-2 L 26,-2 L 18,26 L -18,26 Z" fill="${PALETTE.tealLo}" opacity="0.35" stroke="${PALETTE.teal}" stroke-width="3" stroke-linejoin="round" />
      <line x1="-12" y1="-2" x2="-8" y2="26" stroke="${PALETTE.teal}" stroke-width="2" />
      <line x1="0" y1="-2" x2="0" y2="26" stroke="${PALETTE.teal}" stroke-width="2" />
      <line x1="12" y1="-2" x2="8" y2="26" stroke="${PALETTE.teal}" stroke-width="2" />
      <line x1="-22" y1="12" x2="22" y2="12" stroke="${PALETTE.teal}" stroke-width="2" />
      <g transform="translate(0, -10)">
        <polygon points="0,-13 11.5,-6.5 11.5,6.5 0,13 -11.5,6.5 -11.5,-6.5" fill="${PALETTE.teal}" stroke="${PALETTE.ink}" stroke-width="2.8" />
        <polygon points="0,-5 4.3,-2.5 4.3,2.5 0,5 -4.3,2.5 -4.3,-2.5" fill="${PALETTE.slate}" />
      </g>
    </svg>`;
  }
  return `<svg viewBox="-40 -40 80 80" width="68" height="68" aria-hidden="true"${op}>
    <path d="M 0,-28 L 24,-18 L 22,6 C 20,18 10,25 0,29 C -10,25 -20,18 -22,6 L -24,-18 Z" fill="${muted ? '#B8832E' : PALETTE.brass}" stroke="${PALETTE.ink}" stroke-width="3" stroke-linejoin="round" />
    <path d="M 0,-23 L 18,-15 L 16,5 C 14,14 7,19 0,23 C -7,19 -14,14 -16,5 L -18,-15 Z" fill="${PALETTE.panel}" stroke="${PALETTE.ink}" stroke-width="2" />
    <path d="M 0,10 C -1,9 -10,3 -10,-3 C -10,-7 -7,-10 -3.5,-10 C -1.5,-10 0,-8.5 0,-7.5 C 0,-8.5 1.5,-10 3.5,-10 C 7,-10 10,-7 10,-3 C 10,3 1,9 0,10 Z" fill="${PALETTE.ember}" stroke="${PALETTE.ink}" stroke-width="2.2" />
  </svg>`;
}

export function badgeCornerMarkup(type) {
  if (type === 'check') {
    return `<svg class="card-corner-badge" viewBox="-16 -16 32 32" width="28" height="28" aria-hidden="true">
      <circle cx="0" cy="0" r="14" fill="${PALETTE.teal}" stroke="${PALETTE.ink}" stroke-width="2.6" />
      <path d="M -5,0 L -1,4 L 6,-4" fill="none" stroke="${PALETTE.ink}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>`;
  }
  if (type === 'lock') {
    return `<svg class="card-corner-badge" viewBox="-16 -16 32 32" width="28" height="28" aria-hidden="true">
      <circle cx="0" cy="0" r="14" fill="${PALETTE.ember}" stroke="${PALETTE.ink}" stroke-width="2.6" />
      <path d="M -4,-2 L -4,-6 C -4,-9 4,-9 4,-6 L 4,-2" fill="none" stroke="${PALETTE.bone}" stroke-width="2.4" stroke-linecap="round" />
      <rect x="-6" y="-2" width="12" height="9" rx="2.5" fill="${PALETTE.bone}" />
    </svg>`;
  }
  return '';
}
