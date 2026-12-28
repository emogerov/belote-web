import { AVATAR_OPTIONS, DEFAULT_USER_AVATAR } from './constants.js';

function findColor(list, id, fallback) {
  return list.find((x) => x.id === id)?.color || fallback;
}

/**
 * Renders a crisp stylized SVG portrait preview of a player's custom avatar
 * (used in the Character Creator in the Menu and in the Online Lobby).
 */
export function renderAvatarPortraitSVG(avatar = DEFAULT_USER_AVATAR) {
  const av = { ...DEFAULT_USER_AVATAR, ...(avatar || {}) };
  const skin = findColor(AVATAR_OPTIONS.skins, av.skin, '#f6d5b8');
  const hair = findColor(AVATAR_OPTIONS.hairColors, av.hairColor, '#5c3a21');
  const outfit = findColor(AVATAR_OPTIONS.outfits, av.outfit, '#3b4238');

  let hairBack = '';
  let hairFront = '';

  if (av.hairStyle === 'long') {
    hairBack = `<path d="M22 44 C19 64 20 84 26 92 L74 92 C80 84 81 64 78 44 C78 24 66 15 50 15 C34 15 22 24 22 44 Z" fill="${hair}" />`;
    hairFront = `<path d="M27 38 C32 23 44 20 50 20 C60 20 71 25 73 39 C68 30 58 27 50 28 C41 27 32 30 27 38 Z" fill="${hair}" />`;
  } else if (av.hairStyle === 'ponytail') {
    hairBack = `<ellipse cx="75" cy="48" rx="9" ry="18" transform="rotate(18 75 48)" fill="${hair}" /><circle cx="71" cy="36" r="3.5" fill="#e11d48" />`;
    hairFront = `<path d="M27 40 C27 22 37 16 50 16 C63 16 73 22 73 40 C68 29 59 26 50 26 C41 26 32 29 27 40 Z" fill="${hair}" />`;
  } else if (av.hairStyle === 'curly') {
    hairBack = `<g fill="${hair}"><circle cx="29" cy="30" r="10"/><circle cx="40" cy="22" r="11"/><circle cx="52" cy="20" r="11"/><circle cx="64" cy="24" r="10"/><circle cx="72" cy="34" r="9"/><circle cx="27" cy="40" r="8"/></g>`;
    hairFront = `<g fill="${hair}"><circle cx="36" cy="27" r="7"/><circle cx="50" cy="24" r="7.5"/><circle cx="63" cy="28" r="7"/></g>`;
  } else if (av.hairStyle === 'short') {
    hairFront = `<path d="M27 40 C27 23 36 16 50 16 C64 16 73 23 73 40 C70 30 62 27 50 27 C38 27 30 30 27 40 Z" fill="${hair}" />`;
  }

  let accSvg = '';
  if (av.accessory === 'glasses') {
    accSvg = `
      <g stroke="#1e293b" stroke-width="2.2" fill="rgba(255,255,255,0.22)">
        <rect x="31" y="42" width="16" height="11" rx="4" />
        <rect x="53" y="42" width="16" height="11" rx="4" />
        <line x1="47" y1="47" x2="53" y2="47" />
      </g>`;
  } else if (av.accessory === 'shades') {
    accSvg = `
      <g stroke="#0f172a" stroke-width="2" fill="#111827">
        <rect x="30" y="42" width="17" height="11" rx="3.5" />
        <rect x="53" y="42" width="17" height="11" rx="3.5" />
        <line x1="47" y1="46" x2="53" y2="46" />
        <line x1="33" y1="45" x2="39" y2="45" stroke="rgba(255,255,255,0.35)" stroke-width="1.3" />
        <line x1="56" y1="45" x2="62" y2="45" stroke="rgba(255,255,255,0.35)" stroke-width="1.3" />
      </g>`;
  } else if (av.accessory === 'cap') {
    accSvg = `
      <path d="M24 34 C25 18 36 13 50 13 C64 13 75 18 76 34 Z" fill="#1d4ed8" />
      <path d="M23 33 Q52 27 84 35 Q68 38 23 35 Z" fill="#1e3a8a" />
    `;
  }

  const hoodieStrings =
    av.outfit === 'black'
      ? '<line x1="44" y1="77" x2="43" y2="92" stroke="#d4d4d8" stroke-width="1.6" stroke-linecap="round"/><line x1="56" y1="77" x2="57" y2="92" stroke="#d4d4d8" stroke-width="1.6" stroke-linecap="round"/>'
      : '';

  return `
    <svg class="avatar-portrait-svg" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="av_bg" cx="50%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#335c46" />
          <stop offset="100%" stop-color="#132a1e" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="48" fill="url(#av_bg)" stroke="rgba(234,179,8,0.5)" stroke-width="2.5" />
      ${hairBack}
      <!-- Shoulders / Outfit -->
      <path d="M16 98 C18 78 30 71 50 71 C70 71 82 78 84 98 Z" fill="${outfit}" />
      ${hoodieStrings}
      <!-- Neck -->
      <rect x="43" y="61" width="14" height="14" rx="5" fill="${skin}" />
      <!-- Ears & Head -->
      <circle cx="28" cy="48" r="5" fill="${skin}" />
      <circle cx="72" cy="48" r="5" fill="${skin}" />
      <ellipse cx="50" cy="45" rx="22" ry="24" fill="${skin}" />
      <!-- Eyes & Smile -->
      <circle cx="40" cy="47" r="2.6" fill="#18181b" />
      <circle cx="60" cy="47" r="2.6" fill="#18181b" />
      <path d="M35 41 Q40 39 44 41" fill="none" stroke="${hair}" stroke-width="1.7" stroke-linecap="round" />
      <path d="M56 41 Q60 39 65 41" fill="none" stroke="${hair}" stroke-width="1.7" stroke-linecap="round" />
      <path d="M43 57 Q50 62 57 57" fill="none" stroke="#7c2d12" stroke-width="2" stroke-linecap="round" />
      ${hairFront}
      ${accSvg}
    </svg>
  `;
}
