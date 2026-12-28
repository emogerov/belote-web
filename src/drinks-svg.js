let svgUid = 0;
function nextUid(prefix) {
  svgUid += 1;
  return `${prefix}_${svgUid}`;
}

/**
 * Renders a realistic, detailed SVG glass for each drink with dynamic liquid fill (0..100).
 * Works cleanly at both large table size (54x64) and mini opponent/picker size (24x28).
 */
export function renderDrinkGlassSVG(drinkId, level = 100, sizeClass = 'lg') {
  const pct = Math.max(0, Math.min(100, Number(level) || 0));
  const id = nextUid(drinkId);

  if (drinkId === 'wine') {
    // Stemmed crystal red wine goblet (bowl inner y: 12..39 -> height 27)
    const maxH = 26;
    const h = (maxH * pct) / 100;
    const y = 39 - h;
    const liquidGroup =
      pct > 0
        ? `
        <g clip-path="url(#${id}_clip)">
          <rect x="13" y="${y.toFixed(1)}" width="34" height="${(h + 2).toFixed(1)}" fill="url(#${id}_liq)" />
          <ellipse cx="30" cy="${y.toFixed(1)}" rx="15" ry="2.6" fill="#be123c" opacity="0.88" />
          <ellipse cx="27" cy="${y.toFixed(1)}" rx="7" ry="1.1" fill="#fda4af" opacity="0.45" />
        </g>`
        : '';

    return `
      <svg class="drink-svg drink-svg-${sizeClass}" viewBox="0 0 60 72" aria-hidden="true">
        <defs>
          <clipPath id="${id}_clip">
            <path d="M17 11 C15 26 19 39 30 39 C41 39 45 26 43 11 Z" />
          </clipPath>
          <linearGradient id="${id}_liq" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#9f1239" />
            <stop offset="55%" stop-color="#7f1d1d" />
            <stop offset="100%" stop-color="#450a0a" />
          </linearGradient>
          <linearGradient id="${id}_glass" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.34" />
            <stop offset="30%" stop-color="#ffffff" stop-opacity="0.06" />
            <stop offset="85%" stop-color="#ffffff" stop-opacity="0.05" />
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0.24" />
          </linearGradient>
        </defs>
        <!-- Bowl glass backdrop -->
        <path d="M16 10 C14 27 18.5 40.5 30 40.5 C41.5 40.5 46 27 44 10 Z" fill="url(#${id}_glass)" />
        ${liquidGroup}
        <!-- Stem & crystal base -->
        <path d="M28.4 40 L28.4 61 C28.4 63 23 64 19 65.5 L41 65.5 C37 64 31.6 63 31.6 61 L31.6 40 Z" fill="rgba(235,245,255,0.52)" />
        <ellipse cx="30" cy="65.8" rx="12" ry="2.6" fill="rgba(255,255,255,0.42)" stroke="rgba(255,255,255,0.65)" stroke-width="1" />
        <!-- Bowl rim & outline -->
        <path d="M16 10 C14 27 18.5 40.5 30 40.5 C41.5 40.5 46 27 44 10" fill="none" stroke="rgba(255,255,255,0.78)" stroke-width="1.6" />
        <ellipse cx="30" cy="10" rx="14" ry="2.4" fill="none" stroke="rgba(255,255,255,0.78)" stroke-width="1.4" />
        <!-- Specular glass shine -->
        <path d="M20.5 15 C19.5 24 21 31 24.5 35" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="2" stroke-linecap="round" />
      </svg>
    `;
  }

  if (drinkId === 'whiskey') {
    // Heavy-bottomed crystal rocks tumbler with floating ice cubes (inner y: 20..54 -> height 34)
    const maxH = 33;
    const h = (maxH * pct) / 100;
    const y = 54 - h;
    const iceY1 = Math.min(44, Math.max(23, y + 2));
    const iceY2 = Math.min(46, Math.max(27, y + 6));

    const liquidGroup =
      pct > 0
        ? `
        <g clip-path="url(#${id}_clip)">
          <rect x="12" y="${y.toFixed(1)}" width="36" height="${(h + 2).toFixed(1)}" fill="url(#${id}_liq)" />
          <ellipse cx="30" cy="${y.toFixed(1)}" rx="16.5" ry="2.3" fill="#f59e0b" opacity="0.55" />
          <!-- Floating translucent ice cubes -->
          <g transform="translate(19, ${iceY1.toFixed(1)}) rotate(-12)">
            <rect width="10.5" height="10.5" rx="2.2" fill="rgba(255,255,255,0.44)" stroke="rgba(255,255,255,0.75)" stroke-width="1" />
            <path d="M2 3 L8 2" stroke="rgba(255,255,255,0.7)" stroke-width="1.2" stroke-linecap="round" />
          </g>
          <g transform="translate(31, ${iceY2.toFixed(1)}) rotate(16)">
            <rect width="9.5" height="9.5" rx="2" fill="rgba(255,255,255,0.38)" stroke="rgba(255,255,255,0.68)" stroke-width="1" />
            <path d="M2 2.5 L7 2" stroke="rgba(255,255,255,0.65)" stroke-width="1" stroke-linecap="round" />
          </g>
        </g>`
        : '';

    return `
      <svg class="drink-svg drink-svg-${sizeClass}" viewBox="0 0 60 72" aria-hidden="true">
        <defs>
          <clipPath id="${id}_clip">
            <path d="M13.5 18 L16 54.5 L44 54.5 L46.5 18 Z" />
          </clipPath>
          <linearGradient id="${id}_liq" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#d97706" />
            <stop offset="50%" stop-color="#b45309" />
            <stop offset="100%" stop-color="#78350f" />
          </linearGradient>
          <linearGradient id="${id}_glass" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.3" />
            <stop offset="28%" stop-color="#ffffff" stop-opacity="0.06" />
            <stop offset="80%" stop-color="#ffffff" stop-opacity="0.06" />
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0.22" />
          </linearGradient>
        </defs>
        <!-- Tumbler glass -->
        <path d="M12.5 17 L15.5 63.5 Q30 66 44.5 63.5 L47.5 17 Z" fill="url(#${id}_glass)" />
        ${liquidGroup}
        <!-- Thick heavy crystal base -->
        <path d="M15.4 55 L15.8 63.2 Q30 65.8 44.2 63.2 L44.6 55 Q30 57 15.4 55 Z" fill="rgba(235,245,255,0.36)" stroke="rgba(255,255,255,0.45)" stroke-width="0.8" />
        <!-- Outer contour & rim -->
        <path d="M12.5 17 L15.5 63.5 Q30 66 44.5 63.5 L47.5 17" fill="none" stroke="rgba(255,255,255,0.78)" stroke-width="1.7" />
        <ellipse cx="30" cy="17" rx="17.5" ry="2.6" fill="none" stroke="rgba(255,255,255,0.8)" stroke-width="1.5" />
        <!-- Specular facet reflections -->
        <line x1="17" y1="22" x2="18.6" y2="52" stroke="rgba(255,255,255,0.52)" stroke-width="2.2" stroke-linecap="round" />
        <line x1="42.5" y1="23" x2="41.2" y2="47" stroke="rgba(255,255,255,0.28)" stroke-width="1.3" stroke-linecap="round" />
      </svg>
    `;
  }

  if (drinkId === 'cocktail') {
    // Sleek martini / cocktail glass with citrus wheel garnish & straw (cone inner y: 17..41 -> height 24)
    const maxH = 22;
    const h = (maxH * pct) / 100;
    const y = 41 - h;
    const topHalfW = Math.max(2, (h / maxH) * 19);

    const liquidGroup =
      pct > 0
        ? `
        <g clip-path="url(#${id}_clip)">
          <rect x="8" y="${y.toFixed(1)}" width="44" height="${(h + 2).toFixed(1)}" fill="url(#${id}_liq)" />
          <ellipse cx="30" cy="${y.toFixed(1)}" rx="${topHalfW.toFixed(1)}" ry="2.1" fill="#fda4af" opacity="0.7" />
        </g>`
        : '';

    return `
      <svg class="drink-svg drink-svg-${sizeClass}" viewBox="0 0 60 72" aria-hidden="true">
        <defs>
          <clipPath id="${id}_clip">
            <polygon points="10,16 50,16 30,41" />
          </clipPath>
          <linearGradient id="${id}_liq" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#fb7185" />
            <stop offset="50%" stop-color="#f43f5e" />
            <stop offset="100%" stop-color="#f97316" />
          </linearGradient>
        </defs>
        <!-- Citrus lime/orange wheel on rim -->
        <g transform="translate(46, 15)">
          <circle r="7.5" fill="#84cc16" stroke="#ecfccb" stroke-width="1.2" />
          <circle r="5.5" fill="#bef264" />
          <path d="M-5 0 L5 0 M0 -5 L0 5 M-3.5 -3.5 L3.5 3.5 M-3.5 3.5 L3.5 -3.5" stroke="#ecfccb" stroke-width="0.9" />
        </g>
        <!-- Cocktail straw -->
        <line x1="20" y1="5" x2="31" y2="38" stroke="#fef08a" stroke-width="2.4" stroke-linecap="round" />
        <line x1="20" y1="5" x2="31" y2="38" stroke="#f97316" stroke-width="2.4" stroke-dasharray="3 3" stroke-linecap="round" opacity="0.65" />
        <!-- Glass V-cone backdrop -->
        <polygon points="9,15 51,15 30,42" fill="rgba(255,255,255,0.12)" />
        ${liquidGroup}
        <!-- Stem & base -->
        <path d="M28.6 41.5 L28.6 62 C28.6 63.5 23 64.5 18.5 66 L41.5 66 C37 64.5 31.4 63.5 31.4 62 L31.4 41.5 Z" fill="rgba(235,245,255,0.55)" />
        <ellipse cx="30" cy="66" rx="12.5" ry="2.5" fill="rgba(255,255,255,0.44)" stroke="rgba(255,255,255,0.68)" stroke-width="1" />
        <!-- Cone outline & rim -->
        <polyline points="9,15 30,42 51,15" fill="none" stroke="rgba(255,255,255,0.82)" stroke-width="1.6" />
        <ellipse cx="30" cy="15" rx="21" ry="2.5" fill="none" stroke="rgba(255,255,255,0.82)" stroke-width="1.4" />
        <!-- Specular shine -->
        <line x1="15.5" y1="19" x2="26.5" y2="34" stroke="rgba(255,255,255,0.52)" stroke-width="2" stroke-linecap="round" />
      </svg>
    `;
  }

  // Default: BEER (Classic pint mug with handle, creamy foam head, rising bubbles!)
  // Inner mug y: 15..61 -> height 46
  const maxH = 44;
  const h = (maxH * pct) / 100;
  const y = 61 - h;
  const foamY = Math.max(11, y - 4);

  const liquidGroup =
    pct > 0
      ? `
      <g clip-path="url(#${id}_clip)">
        <rect x="11" y="${y.toFixed(1)}" width="32" height="${(h + 2).toFixed(1)}" fill="url(#${id}_liq)" />
        <!-- Rising carbonation bubbles -->
        <circle cx="20" cy="${Math.min(57, y + h * 0.72).toFixed(1)}" r="1.4" fill="#fef3c7" opacity="0.65" />
        <circle cx="28" cy="${Math.min(55, y + h * 0.48).toFixed(1)}" r="1.8" fill="#fef3c7" opacity="0.55" />
        <circle cx="34" cy="${Math.min(58, y + h * 0.8).toFixed(1)}" r="1.2" fill="#fef3c7" opacity="0.6" />
        <circle cx="23" cy="${Math.min(52, y + h * 0.28).toFixed(1)}" r="1.3" fill="#fef3c7" opacity="0.55" />
        <!-- Creamy beer foam head -->
        <path d="M10 ${(foamY + 6).toFixed(1)} Q15 ${foamY.toFixed(1)} 21 ${(foamY + 3).toFixed(1)} Q27 ${(foamY - 2).toFixed(1)} 33 ${(foamY + 3).toFixed(1)} Q39 ${foamY.toFixed(1)} 44 ${(foamY + 5).toFixed(1)} L44 ${(y + 4).toFixed(1)} L10 ${(y + 4).toFixed(1)} Z" fill="#fffbeb" />
        <ellipse cx="27" cy="${(foamY + 4).toFixed(1)}" rx="15" ry="2.2" fill="#fef3c7" opacity="0.7" />
      </g>`
      : '';

  return `
    <svg class="drink-svg drink-svg-${sizeClass}" viewBox="0 0 60 72" aria-hidden="true">
      <defs>
        <clipPath id="${id}_clip">
          <path d="M13 13 L15 60.5 Q27 63 39 60.5 L41 13 Z" />
        </clipPath>
        <linearGradient id="${id}_liq" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fbbf24" />
          <stop offset="55%" stop-color="#f59e0b" />
          <stop offset="100%" stop-color="#b45309" />
        </linearGradient>
        <linearGradient id="${id}_glass" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.32" />
          <stop offset="30%" stop-color="#ffffff" stop-opacity="0.06" />
          <stop offset="85%" stop-color="#ffffff" stop-opacity="0.05" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0.24" />
        </linearGradient>
      </defs>
      <!-- Glass mug handle -->
      <path d="M41 22 L47.5 22 C52 22 53.5 25.5 53.5 31 L53.5 42 C53.5 47.5 52 50 47.5 50 L39.8 50" fill="none" stroke="rgba(255,255,255,0.75)" stroke-width="4.2" stroke-linecap="round" />
      <path d="M41 22 L47.5 22 C52 22 53.5 25.5 53.5 31 L53.5 42 C53.5 47.5 52 50 47.5 50 L39.8 50" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.6" stroke-linecap="round" />
      <!-- Mug body -->
      <path d="M12 12 L14.5 62.5 Q27 66 39.5 62.5 L42 12 Z" fill="url(#${id}_glass)" />
      ${liquidGroup}
      <!-- Thick glass bottom -->
      <path d="M14.3 59.5 L14.6 63 Q27 66.2 39.4 63 L39.7 59.5 Q27 62 14.3 59.5 Z" fill="rgba(235,245,255,0.36)" />
      <!-- Rim & outline -->
      <path d="M12 12 L14.5 62.5 Q27 66 39.5 62.5 L42 12" fill="none" stroke="rgba(255,255,255,0.8)" stroke-width="1.7" />
      <ellipse cx="27" cy="12" rx="15" ry="2.4" fill="none" stroke="rgba(255,255,255,0.8)" stroke-width="1.5" />
      <!-- Vertical pint highlights -->
      <line x1="17.5" y1="20" x2="18.8" y2="55" stroke="rgba(255,255,255,0.48)" stroke-width="2.2" stroke-linecap="round" />
      <line x1="23.5" y1="22" x2="24.1" y2="55" stroke="rgba(255,255,255,0.22)" stroke-width="1.4" stroke-linecap="round" />
    </svg>
  `;
}

/**
 * Realistic golden crispy potato chips bowl SVG for the sober-up button.
 */
export function renderChipsSVG() {
  return `
    <svg class="chips-svg" viewBox="0 0 56 44" aria-hidden="true">
      <defs>
        <linearGradient id="chip_gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fef08a" />
          <stop offset="55%" stop-color="#facc15" />
          <stop offset="100%" stop-color="#ca8a04" />
        </linearGradient>
        <linearGradient id="chip_bowl" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#dc2626" />
          <stop offset="100%" stop-color="#7f1d1d" />
        </linearGradient>
      </defs>
      <!-- Piled crispy wavy potato chips -->
      <ellipse cx="18" cy="17" rx="9" ry="5.5" transform="rotate(-24 18 17)" fill="url(#chip_gold)" stroke="#a16207" stroke-width="1" />
      <ellipse cx="37" cy="16" rx="9" ry="5.5" transform="rotate(22 37 16)" fill="url(#chip_gold)" stroke="#a16207" stroke-width="1" />
      <ellipse cx="28" cy="12" rx="10" ry="6" transform="rotate(-6 28 12)" fill="#fde047" stroke="#a16207" stroke-width="1" />
      <ellipse cx="22" cy="21" rx="9.5" ry="5.5" transform="rotate(14 22 21)" fill="url(#chip_gold)" stroke="#a16207" stroke-width="1" />
      <ellipse cx="35" cy="21" rx="9" ry="5.5" transform="rotate(-15 35 21)" fill="#fef08a" stroke="#a16207" stroke-width="1" />
      <!-- Subtle seasoning specks -->
      <circle cx="27" cy="11" r="0.9" fill="#92400e" />
      <circle cx="31" cy="13" r="0.8" fill="#92400e" />
      <circle cx="20" cy="19" r="0.9" fill="#92400e" />
      <circle cx="35" cy="19" r="0.8" fill="#92400e" />
      <!-- Bowl -->
      <path d="M6 21 C7 35 15 41 28 41 C41 41 49 35 50 21 Z" fill="url(#chip_bowl)" stroke="#fca5a5" stroke-width="1.2" />
      <ellipse cx="28" cy="21" rx="22" ry="3.6" fill="none" stroke="#fecaca" stroke-width="1.3" />
      <path d="M13 28 Q28 32 43 28" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.6" stroke-linecap="round" />
    </svg>
  `;
}

/**
 * Clean realistic SVG icons for cigarette, cigar, joint, or none.
 * Dynamically shortens as `level` (0..100) burns down, showing a stub/butt at 0.
 */
export function renderSmokeSVG(smokeId, sizeClass = 'icon', level = 100) {
  const pct = Math.max(0, Math.min(100, Number(level) || 0));
  const frac = pct / 100;

  if (smokeId === 'cigar') {
    const bodyW = 7 + 24 * frac;
    const tipX = 4 + bodyW;
    const smokeWisp =
      pct > 0
        ? `<path d="M${(tipX - 2).toFixed(1)} 10 Q${(tipX + 1).toFixed(1)} 5 ${(tipX - 2).toFixed(1)} 2 M${(tipX + 2).toFixed(1)} 9 Q${(tipX + 5).toFixed(1)} 5 ${(tipX + 3).toFixed(1)} 2" fill="none" stroke="#9ca3af" stroke-width="1.4" stroke-linecap="round" opacity="0.72" />`
        : '';
    const ember =
      pct > 0
        ? `<rect x="${(tipX - 1).toFixed(1)}" y="13.5" width="4" height="7" rx="1.4" fill="#a8a29e" />
           <rect x="${(tipX + 2.2).toFixed(1)}" y="14" width="2.2" height="6" rx="1" fill="#f97316" class="smoke-ember" />`
        : `<rect x="${(tipX - 1).toFixed(1)}" y="13.5" width="3.5" height="7" rx="1.4" fill="#78716c" />`;
    const band = pct >= 30 ? `<rect x="12" y="13" width="4.5" height="8" fill="#d97706" />` : '';
    return `
      <svg class="smoke-svg smoke-svg-${sizeClass}" viewBox="0 0 44 28" aria-hidden="true">
        ${smokeWisp}
        <rect x="4" y="13" width="${bodyW.toFixed(1)}" height="8" rx="3.2" fill="#7c3f1d" stroke="#451a03" stroke-width="1.2" />
        ${band}
        ${ember}
      </svg>
    `;
  }
  if (smokeId === 'joint') {
    const endX = 11 + 24 * frac;
    const topY = 15.2 - 2.7 * frac;
    const botY = 18.8 + 0.7 * frac;
    const smokeWisp =
      pct > 0
        ? `<path d="M${(endX - 1).toFixed(1)} 9 Q${(endX + 2).toFixed(1)} 5 ${(endX - 1).toFixed(1)} 2 M${(endX + 3).toFixed(1)} 10 Q${(endX + 6).toFixed(1)} 6 ${(endX + 4).toFixed(1)} 3" fill="none" stroke="#86efac" stroke-width="1.5" stroke-linecap="round" opacity="0.82" />`
        : '';
    const ember =
      pct > 0
        ? `<rect x="${(endX - 0.5).toFixed(1)}" y="${(topY + 0.6).toFixed(1)}" width="3" height="${(botY - topY - 1.2).toFixed(1)}" rx="1" fill="#78716c" />
           <rect x="${(endX + 1.8).toFixed(1)}" y="${(topY + 1).toFixed(1)}" width="2" height="${(botY - topY - 2).toFixed(1)}" rx="0.8" fill="#ea580c" class="smoke-ember" />`
        : `<rect x="${(endX - 0.5).toFixed(1)}" y="15" width="2.5" height="4" rx="0.8" fill="#78716c" />`;
    return `
      <svg class="smoke-svg smoke-svg-${sizeClass}" viewBox="0 0 44 28" aria-hidden="true">
        ${smokeWisp}
        <polygon points="4,16 11,${15.2} ${endX.toFixed(1)},${topY.toFixed(1)} ${(endX + 0.5).toFixed(1)},${botY.toFixed(1)} 11,18.8 4,18" fill="#f5f0e1" stroke="#b5aa93" stroke-width="1.1" />
        <polygon points="4,16 11,15.3 11,18.7 4,18" fill="#d6c5a3" />
        ${ember}
      </svg>
    `;
  }
  if (smokeId === 'cigarette') {
    const paperW = Math.max(2, 20 * frac);
    const tipX = 15 + paperW;
    const smokeWisp =
      pct > 0
        ? `<path d="M${(tipX).toFixed(1)} 10 Q${(tipX + 2.5).toFixed(1)} 6 ${(tipX - 0.5).toFixed(1)} 3" fill="none" stroke="#9ca3af" stroke-width="1.4" stroke-linecap="round" opacity="0.72" />`
        : '';
    const ember =
      pct > 0
        ? `<rect x="${tipX.toFixed(1)}" y="14.7" width="3" height="5.1" rx="0.8" fill="#94a3b8" />
           <rect x="${(tipX + 2).toFixed(1)}" y="15" width="1.9" height="4.5" rx="0.6" fill="#ef4444" class="smoke-ember" />`
        : `<rect x="${tipX.toFixed(1)}" y="14.7" width="2.4" height="5.1" rx="0.8" fill="#64748b" />`;
    return `
      <svg class="smoke-svg smoke-svg-${sizeClass}" viewBox="0 0 44 28" aria-hidden="true">
        ${smokeWisp}
        <rect x="4" y="14.5" width="11" height="5.5" rx="1.2" fill="#d98b3a" stroke="#9a5c1d" stroke-width="0.9" />
        <rect x="15" y="14.5" width="${paperW.toFixed(1)}" height="5.5" fill="#fafaf9" stroke="#cbd5e1" stroke-width="0.9" />
        ${ember}
      </svg>
    `;
  }
  return `
    <svg class="smoke-svg smoke-svg-${sizeClass}" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="9" fill="none" stroke="currentColor" stroke-width="1.8" opacity="0.55" />
      <line x1="8" y1="8" x2="20" y2="20" stroke="currentColor" stroke-width="1.8" opacity="0.55" />
    </svg>
  `;
}
