import { AVATAR_OPTIONS, DEFAULT_USER_AVATAR } from './constants.js';

function findColor(list, id, fallback) {
  return list.find((x) => x.id === id)?.color || fallback;
}

/**
 * Renders a crisp, expressive stylized SVG portrait preview of a player's custom avatar.
 */
export function renderAvatarPortraitSVG(avatar = DEFAULT_USER_AVATAR) {
  const av = { ...DEFAULT_USER_AVATAR, ...(avatar || {}) };
  const skin = findColor(AVATAR_OPTIONS.skins, av.skin, '#f5d4b6');
  const hair = findColor(AVATAR_OPTIONS.hairColors, av.hairColor, '#5c3a21');
  const outfit = findColor(AVATAR_OPTIONS.outfits, av.outfit, '#3b4438');

  let hairBack = '';
  let hairFront = '';

  if (av.hairStyle === 'long') {
    hairBack = `<path d="M21 44 C18 65 19 85 26 93 L74 93 C81 85 82 65 79 44 C79 23 67 14 50 14 C33 14 21 23 21 44 Z" fill="${hair}" />`;
    hairFront = `<path d="M26 39 C31 22 44 19 50 19 C60 19 72 24 74 39 C68 29 58 26 50 28 C41 26 32 29 26 39 Z" fill="${hair}" />`;
  } else if (av.hairStyle === 'ponytail') {
    hairBack = `<ellipse cx="76" cy="49" rx="9" ry="18" transform="rotate(18 76 49)" fill="${hair}" /><circle cx="72" cy="36" r="3.5" fill="#e11d48" />`;
    hairFront = `<path d="M26 40 C26 21 37 15 50 15 C63 15 74 21 74 40 C69 29 59 25 50 26 C41 25 31 29 26 40 Z" fill="${hair}" />`;
  } else if (av.hairStyle === 'curly') {
    hairBack = `<g fill="${hair}"><circle cx="28" cy="30" r="10"/><circle cx="39" cy="21" r="11"/><circle cx="52" cy="19" r="11"/><circle cx="64" cy="23" r="10"/><circle cx="73" cy="34" r="9"/><circle cx="27" cy="40" r="8"/></g>`;
    hairFront = `<g fill="${hair}"><circle cx="36" cy="26" r="7"/><circle cx="50" cy="23" r="7.5"/><circle cx="63" cy="27" r="7"/></g>`;
  } else if (av.hairStyle === 'tousled') {
    hairFront = `
      <path d="M27 40 C26 24 35 16 50 16 C64 16 74 23 73 39 C69 31 61 28 54 27 C46 25 36 28 27 40 Z" fill="${hair}" />
      <path d="M31 26 Q45 11 66 20 Q56 26 45 27 Q35 28 31 26 Z" fill="${hair}" />
      <path d="M46 22 Q58 14 70 25 Q60 28 46 22 Z" fill="${hair}" />
    `;
  } else if (av.hairStyle === 'short') {
    hairFront = `<path d="M27 39 C27 22 36 15 50 15 C64 15 73 22 73 39 C70 29 62 26 50 26 C38 26 30 29 27 39 Z" fill="${hair}" />`;
  }

  let facialSvg = '';
  if (av.facialHair === 'mustache') {
    facialSvg = `<path d="M40 56 Q45 52.5 50 55 Q55 52.5 60 56 Q55 58 50 56.5 Q45 58 40 56 Z" fill="${hair}" />`;
  } else if (av.facialHair === 'stubble') {
    facialSvg = `<path d="M31 52 C33 65 42 69 50 69 C58 69 67 65 69 52 C65 60 58 63 50 63 C42 63 35 60 31 52 Z" fill="${hair}" opacity="0.24" />`;
  } else if (av.facialHair === 'beard') {
    facialSvg = `
      <path d="M30 49 C31 65 40 71 50 71 C60 71 69 65 70 49 C66 57 60 60 50 60 C40 60 34 57 30 49 Z" fill="${hair}" />
      <path d="M41 55 Q45 52 50 54.5 Q55 52 59 55 Q55 57.5 50 56 Q45 57.5 41 55 Z" fill="${hair}" />
    `;
  }

  let accSvg = '';
  if (av.accessory === 'glasses') {
    accSvg = `
      <g stroke="#1e293b" stroke-width="2.1" fill="rgba(255,255,255,0.2)">
        <rect x="31" y="41" width="16" height="11" rx="4" />
        <rect x="53" y="41" width="16" height="11" rx="4" />
        <line x1="47" y1="46" x2="53" y2="46" />
      </g>`;
  } else if (av.accessory === 'shades') {
    accSvg = `
      <g stroke="#0f172a" stroke-width="2" fill="#111827">
        <rect x="30" y="41" width="17" height="11" rx="3.5" />
        <rect x="53" y="41" width="17" height="11" rx="3.5" />
        <line x1="47" y1="45" x2="53" y2="45" />
        <line x1="33" y1="44" x2="39" y2="44" stroke="rgba(255,255,255,0.35)" stroke-width="1.3" />
        <line x1="56" y1="44" x2="62" y2="44" stroke="rgba(255,255,255,0.35)" stroke-width="1.3" />
      </g>`;
  } else if (av.accessory === 'headShades') {
    accSvg = `
      <g transform="translate(0, -17)" stroke="#0f172a" stroke-width="1.8" fill="#111827">
        <rect x="33" y="39" width="14" height="8" rx="3" />
        <rect x="53" y="39" width="14" height="8" rx="3" />
        <line x1="47" y1="42" x2="53" y2="42" />
      </g>`;
  } else if (av.accessory === 'cap') {
    accSvg = `
      <path d="M24 34 C25 18 36 12 50 12 C64 12 75 18 76 34 Z" fill="#1d4ed8" />
      <path d="M23 33 Q52 27 84 35 Q68 38 23 35 Z" fill="#1e3a8a" />
    `;
  }

  let topDetail = '';
  if (av.topStyle === 'hoodie') {
    topDetail = `
      <path d="M36 72 Q50 82 64 72" fill="none" stroke="rgba(0,0,0,0.35)" stroke-width="4" stroke-linecap="round"/>
      <line x1="44" y1="78" x2="43" y2="93" stroke="#e4e4e7" stroke-width="1.6" stroke-linecap="round"/>
      <line x1="56" y1="78" x2="57" y2="93" stroke="#e4e4e7" stroke-width="1.6" stroke-linecap="round"/>
    `;
  } else if (av.topStyle === 'tshirt') {
    topDetail = `<path d="M40 71 Q50 79 60 71" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2.2" />`;
  }

  return `
    <svg class="avatar-portrait-svg" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="av_bg" cx="50%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#335c46" />
          <stop offset="100%" stop-color="#132a1e" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="48" fill="url(#av_bg)" stroke="rgba(234,179,8,0.55)" stroke-width="2.5" />
      ${hairBack}
      <!-- Shoulders / Top -->
      <path d="M16 98 C18 78 30 71 50 71 C70 71 82 78 84 98 Z" fill="${outfit}" />
      ${topDetail}
      <!-- Neck -->
      <rect x="43" y="60" width="14" height="14" rx="5" fill="${skin}" />
      <!-- Ears & Head -->
      <circle cx="28" cy="48" r="5" fill="${skin}" />
      <circle cx="72" cy="48" r="5" fill="${skin}" />
      <ellipse cx="50" cy="45" rx="22" ry="24" fill="${skin}" />
      <!-- Expressive Eyes with catchlights -->
      <ellipse cx="40" cy="46.5" rx="4.2" ry="3.4" fill="#ffffff" />
      <ellipse cx="60" cy="46.5" rx="4.2" ry="3.4" fill="#ffffff" />
      <circle cx="40.2" cy="46.5" r="2.2" fill="#1e293b" />
      <circle cx="60.2" cy="46.5" r="2.2" fill="#1e293b" />
      <circle cx="41" cy="45.6" r="0.8" fill="#ffffff" />
      <circle cx="61" cy="45.6" r="0.8" fill="#ffffff" />
      <!-- Brows & Nose -->
      <path d="M35 40.5 Q40 38.5 44.5 40.5" fill="none" stroke="${hair}" stroke-width="1.8" stroke-linecap="round" />
      <path d="M55.5 40.5 Q60 38.5 65 40.5" fill="none" stroke="${hair}" stroke-width="1.8" stroke-linecap="round" />
      <path d="M50 47 L49 52 L51.5 52.5" fill="none" stroke="rgba(120,60,30,0.35)" stroke-width="1.4" stroke-linecap="round" />
      <!-- Mouth & Facial Hair -->
      <path d="M43 58 Q50 62.5 57 58" fill="none" stroke="#8a3b24" stroke-width="2" stroke-linecap="round" />
      ${facialSvg}
      ${hairFront}
      ${accSvg}
    </svg>
  `;
}
