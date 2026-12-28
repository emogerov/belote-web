import * as THREE from 'three';
import {
  AVATAR_OPTIONS,
  DEFAULT_USER_AVATAR,
  FIFTH_GUY_AVATAR,
  SUIT_SYMBOLS,
  SUIT_COLORS,
  CONTRACT_LABELS_BG,
  CONTRACT_SHORT_BG,
} from './constants.js';
import { isTrumpSuit } from './rules.js';

function lookupColor(list, id, fallback) {
  return list.find((x) => x.id === id)?.color || fallback;
}

/* ==================== PROCEDURAL CANVAS TEXTURES ==================== */
function makeHerringboneParquetTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#8b5e34';
  ctx.fillRect(0, 0, 512, 512);

  const tones = ['#a47141', '#956336', '#b17f4d', '#86572f', '#9e6b3b', '#ad7947'];
  const step = 32;

  for (let row = -4; row < 20; row++) {
    for (let col = -4; col < 20; col++) {
      const idx = Math.abs(row * 7 + col * 13) % tones.length;
      ctx.fillStyle = tones[idx];
      ctx.strokeStyle = 'rgba(55, 32, 14, 0.42)';
      ctx.lineWidth = 1.5;

      const x = col * step;
      const y = row * step;
      ctx.save();
      ctx.translate(x, y);
      const isA = (row + col) % 2 === 0;
      ctx.rotate(isA ? Math.PI / 4 : -Math.PI / 4);
      ctx.fillRect(-step * 0.9, -step * 0.25, step * 1.8, step * 0.52);
      ctx.strokeRect(-step * 0.9, -step * 0.25, step * 1.8, step * 0.52);

      // Subtle wood grain line
      ctx.strokeStyle = 'rgba(70, 40, 15, 0.16)';
      ctx.beginPath();
      ctx.moveTo(-step * 0.7, 0);
      ctx.lineTo(step * 0.7, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHoneyOakTableTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 1024, 512);
  grad.addColorStop(0, '#b56e2d');
  grad.addColorStop(0.5, '#c47b37');
  grad.addColorStop(1, '#a96224');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Horizontal oak grain streaks
  for (let i = 0; i < 160; i++) {
    const y = (i / 160) * 512;
    ctx.strokeStyle =
      i % 3 === 0 ? 'rgba(92, 46, 12, 0.13)' : 'rgba(235, 180, 110, 0.08)';
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      340,
      y + Math.sin(i * 0.4) * 5,
      680,
      y - Math.cos(i * 0.3) * 5,
      1024,
      y
    );
    ctx.stroke();
  }

  // Subtle varnished highlight across center
  const sheen = ctx.createRadialGradient(512, 230, 30, 512, 230, 460);
  sheen.addColorStop(0, 'rgba(255, 238, 200, 0.16)');
  sheen.addColorStop(1, 'rgba(255, 238, 200, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 1024, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCardBackTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 360);

  // Classic light-blue Bulgarian Belote deck back (just like Photo 1!)
  ctx.fillStyle = '#3b82c4';
  ctx.fillRect(14, 14, 228, 332);

  ctx.strokeStyle = '#93c5fd';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 208, 312);

  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  for (let y = 38; y < 326; y += 24) {
    for (let x = 38; x < 222; x += 24) {
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 42px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('♠ ♥', 128, 152);
  ctx.fillText('♣ ♦', 128, 208);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const cardFaceCache = new Map();
function makeCardFaceTexture(card, contract) {
  const trump = contract ? isTrumpSuit(card.suit, contract) : false;
  const key = `${card.id}_${trump ? 'T' : 'N'}`;
  if (cardFaceCache.has(key)) return cardFaceCache.get(key);

  // High-res 512x720 Jumbo-Index card face for crystal-clear mobile readability on the 3D table
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');

  // Crisp bright card stock
  ctx.fillStyle = trump ? '#fffbeb' : '#ffffff';
  ctx.fillRect(0, 0, 512, 720);

  // High-contrast outer border so cards stand out clearly from the oak table and each other
  ctx.strokeStyle = trump ? '#d97706' : '#64748b';
  ctx.lineWidth = trump ? 22 : 12;
  ctx.strokeRect(11, 11, 490, 698);

  if (trump) {
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 6;
    ctx.strokeRect(26, 26, 460, 668);
  }

  const isRed = SUIT_COLORS[card.suit] === 'red';
  const color = isRed ? '#c81e1e' : '#111827';
  const sym = SUIT_SYMBOLS[card.suit];

  // Jumbo top-left rank + suit (immediately readable even at a quick glance on phone!)
  ctx.fillStyle = color;
  ctx.font = card.rank === '10' ? '900 142px "Segoe UI", Arial, sans-serif' : '900 156px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(card.rank, 34, 28);

  ctx.font = '126px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(sym, 476, 36);

  // Giant bold center suit emblem
  ctx.font = '276px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(sym, 256, 422);

  // Bottom-right upside-down corner
  ctx.save();
  ctx.translate(512, 720);
  ctx.rotate(Math.PI);
  ctx.font = card.rank === '10' ? '900 94px "Segoe UI", Arial, sans-serif' : '900 104px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(card.rank, 34, 28);
  ctx.font = '86px "Segoe UI", Arial, sans-serif';
  ctx.fillText(sym, 38, 128);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cardFaceCache.set(key, tex);
  return tex;
}

/* ==================== HANDWRITTEN NOTEBOOK CANVAS (HIGH-RES) ==================== */
class ScoreNotebookCanvas {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 640;
    this.canvas.height = 840;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.draw([], [0, 0], 0);
  }

  draw(roundHistory = [], scores = [0, 0], myTeam = 0, highlightLast = false, meta = null) {
    const ctx = this.ctx;
    const W = 640;
    const H = 840;

    // Warm cream cotton paper
    ctx.fillStyle = '#faf6ec';
    ctx.fillRect(0, 0, W, H);

    // Subtle paper ruled lines
    ctx.strokeStyle = 'rgba(130, 165, 210, 0.28)';
    ctx.lineWidth = 1.5;
    for (let y = 104; y < H - 40; y += 52) {
      ctx.beginPath();
      ctx.moveTo(32, y);
      ctx.lineTo(W - 32, y);
      ctx.stroke();
    }

    // Classic Belote T-cross drawn in royal blue ballpoint pen
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(42, 114);
    ctx.lineTo(W - 42, 110);
    ctx.moveTo(W / 2, 36);
    ctx.lineTo(W / 2 - 3, 560);
    ctx.stroke();

    // Column headers: "Ние" | "Вие"
    ctx.fillStyle = '#1e3a8a';
    ctx.font = 'italic 800 50px "Segoe Script", "Comic Sans MS", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('Ние', W * 0.25, 90);
    ctx.fillText('Вие', W * 0.75, 90);

    const oppTeam = 1 - myTeam;
    const visibleRounds = (roundHistory || []).slice(-7);
    let y = 166;

    for (let i = 0; i < visibleRounds.length; i++) {
      const r = visibleRounds[i];
      const isLatest = i === visibleRounds.length - 1;
      const usAdd = r.awarded?.[myTeam] || 0;
      const themAdd = r.awarded?.[oppTeam] || 0;
      const usTot = r.scoresAfter?.[myTeam] ?? scores[myTeam];
      const themTot = r.scoresAfter?.[oppTeam] ?? scores[oppTeam];

      if (highlightLast && isLatest) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
        ctx.fillRect(36, y - 34, W - 72, 46);
      }

      ctx.fillStyle = isLatest ? '#1d4ed8' : '#1e3a8a';
      ctx.font = `${isLatest ? '800' : '600'} 34px "Segoe Script", "Comic Sans MS", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText(usAdd > 0 ? `+${usAdd} (${usTot})` : `— (${usTot})`, W * 0.25, y);
      ctx.fillText(themAdd > 0 ? `+${themAdd} (${themTot})` : `— (${themTot})`, W * 0.75, y);

      ctx.fillStyle = '#64748b';
      ctx.font = '700 20px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(CONTRACT_SHORT_BG[r.contract] || '', 26, y - 4);

      y += 52;
    }

    // Bold underlined grand total
    const totalY = 548;
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(52, totalY - 50);
    ctx.lineTo(W - 52, totalY - 50);
    ctx.stroke();

    ctx.fillStyle = '#1e3a8a';
    ctx.font = '800 58px "Segoe Script", "Comic Sans MS", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${scores[myTeam]}`, W * 0.25, totalY + 6);
    ctx.fillText(`${scores[oppTeam]}`, W * 0.75, totalY + 6);

    // Rich bottom round details directly on the notebook sheet (so no modal is needed!)
    const lastRound = visibleRounds[visibleRounds.length - 1];
    if (lastRound) {
      ctx.strokeStyle = 'rgba(29, 78, 216, 0.35)';
      ctx.setLineDash([7, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(44, 588);
      ctx.lineTo(W - 44, 588);
      ctx.stroke();
      ctx.setLineDash([]);

      const bidderName = meta?.seats?.[lastRound.contractBidder]?.name || '';
      const bidderTeamTxt = lastRound.contractTeam === myTeam ? 'Ние' : 'Вие';
      const multTxt =
        lastRound.multiplier === 4 ? ' ×4' : lastRound.multiplier === 2 ? ' ×2' : '';

      ctx.fillStyle = '#1f2937';
      ctx.font = '700 25px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `Раздаване #${lastRound.roundNumber} · ${CONTRACT_LABELS_BG[lastRound.contract] || ''}${multTxt} (${bidderName} – ${bidderTeamTxt})`,
        W / 2,
        632
      );

      const usRaw = lastRound.rawTotal?.[myTeam] ?? 0;
      const themRaw = lastRound.rawTotal?.[oppTeam] ?? 0;
      ctx.fillStyle = '#475569';
      ctx.font = '600 23px "Segoe UI", sans-serif';
      ctx.fillText(
        `Ние: ${lastRound.tricksWon?.[myTeam] ?? 0} ръце (${usRaw} т.)   |   Вие: ${lastRound.tricksWon?.[oppTeam] ?? 0} ръце (${themRaw} т.)`,
        W / 2,
        672
      );

      // Extra line for Belote / Declarations if any
      const extras = [];
      const declSum = (lastRound.declPts?.[0] || 0) + (lastRound.declPts?.[1] || 0);
      const beloteSum = (lastRound.belotePts?.[0] || 0) + (lastRound.belotePts?.[1] || 0);
      if (declSum > 0) extras.push(`Премии: ${lastRound.declPts[myTeam]}/${lastRound.declPts[oppTeam]}`);
      if (beloteSum > 0) extras.push(`Белот: ${lastRound.belotePts[myTeam]}/${lastRound.belotePts[oppTeam]}`);
      if (extras.length > 0) {
        ctx.fillStyle = '#92400e';
        ctx.font = '700 22px "Segoe UI", sans-serif';
        ctx.fillText(extras.join('  ·  '), W / 2, 710);
      }

      // Handwritten outcome stamp!
      let stamp = '';
      let stampColor = '#1e5b3a';
      if (meta?.matchWinner !== null && meta?.matchWinner !== undefined) {
        stamp = meta.matchWinner === myTeam ? 'ПОБЕДА В МАЧА!' : 'КРАЙ НА МАЧА';
        stampColor = meta.matchWinner === myTeam ? '#15803d' : '#b91c1c';
      } else if (lastRound.isValat) {
        stamp = lastRound.valatTeam === myTeam ? 'ВАЛАТ ЗА НИЕ! (+90)' : 'ВАЛАТ ЗА ВИЕ! (+90)';
        stampColor = lastRound.valatTeam === myTeam ? '#b45309' : '#b91c1c';
      } else if (lastRound.outcome === 'vatre') {
        stamp = lastRound.contractTeam === myTeam ? 'ВЪТРЕ!' : 'ПРОТИВНИЦИТЕ СА ВЪТРЕ!';
        stampColor = lastRound.contractTeam === myTeam ? '#b91c1c' : '#15803d';
      } else if (lastRound.outcome === 'hanging') {
        stamp = `ВИСЯЩА (+${lastRound.newHangingPoints})`;
        stampColor = '#b45309';
      } else {
        stamp = 'ИЗКАРАНА ИГРА';
        stampColor = '#1e5b3a';
      }

      ctx.save();
      ctx.translate(W / 2, 768);
      ctx.rotate(-0.03);
      ctx.strokeStyle = stampColor;
      ctx.lineWidth = 3.5;
      ctx.strokeRect(-210, -28, 420, 48);
      ctx.fillStyle = stampColor;
      ctx.font = '900 27px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(stamp, 0, 6);
      ctx.restore();
    }

    // Metallic paperclip at bottom right
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(W - 116, H - 46, 72, 22, 11);
    ctx.stroke();

    this.texture.needsUpdate = true;
  }
}

/* ==================== 3D GLASSWARE BUILDER ==================== */
function build3DGlass(drinkId) {
  const group = new THREE.Group();
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.34,
    roughness: 0.08,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  let liquidMesh;
  let foamMesh = null;
  let maxLiqH = 0.14;
  let baseLiqY = 0.02;

  if (drinkId === 'wine') {
    // Stemmed red wine goblet
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.008, 18), glassMat);
    base.position.y = 0.004;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.095, 12), glassMat);
    stem.position.y = 0.052;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.036, 0.11, 20, 1, true), glassMat);
    bowl.position.y = 0.15;
    group.add(base, stem, bowl);

    maxLiqH = 0.082;
    baseLiqY = 0.104;
    const liqMat = new THREE.MeshStandardMaterial({ color: 0x881337, roughness: 0.18 });
    liquidMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.033, maxLiqH, 18), liqMat);
    liquidMesh.position.y = baseLiqY + maxLiqH / 2;
    group.add(liquidMesh);
  } else if (drinkId === 'whiskey') {
    // Heavy rocks tumbler with floating ice cubes
    const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.046, 0.026, 20), glassMat);
    bottom.position.y = 0.013;
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.11, 20, 1, true), glassMat);
    wall.position.y = 0.075;
    group.add(bottom, wall);

    maxLiqH = 0.082;
    baseLiqY = 0.028;
    const liqMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.15, transparent: true, opacity: 0.88 });
    liquidMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.044, maxLiqH, 18), liqMat);
    liquidMesh.position.y = baseLiqY + maxLiqH / 2;

    const iceMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.65, roughness: 0.1 });
    const ice1 = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.026, 0.026), iceMat);
    ice1.position.set(-0.012, 0.02, 0.008);
    ice1.rotation.set(0.3, 0.5, 0.2);
    const ice2 = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.023, 0.023), iceMat);
    ice2.position.set(0.015, 0.015, -0.01);
    ice2.rotation.set(-0.2, 0.8, -0.3);
    liquidMesh.add(ice1, ice2);
    group.add(liquidMesh);
  } else if (drinkId === 'cocktail') {
    // Sleek cocktail martini cone + lime + straw
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.008, 18), glassMat);
    base.position.y = 0.004;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.1, 12), glassMat);
    stem.position.y = 0.054;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.09, 20, 1, true), glassMat);
    cone.rotation.x = Math.PI;
    cone.position.y = 0.145;
    group.add(base, stem, cone);

    maxLiqH = 0.068;
    baseLiqY = 0.11;
    const liqMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.2 });
    liquidMesh = new THREE.Mesh(new THREE.ConeGeometry(0.056, maxLiqH, 18), liqMat);
    liquidMesh.rotation.x = Math.PI;
    liquidMesh.position.y = baseLiqY + maxLiqH / 2;
    group.add(liquidMesh);

    const lime = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.006, 14),
      new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.4 })
    );
    lime.position.set(0.06, 0.188, 0);
    lime.rotation.z = Math.PI / 2.4;
    const straw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, 0.13, 8),
      new THREE.MeshStandardMaterial({ color: 0xfef08a })
    );
    straw.position.set(-0.025, 0.18, 0);
    straw.rotation.z = 0.35;
    group.add(lime, straw);
  } else {
    // Beer pint mug with handle & creamy white foam
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.044, 0.18, 20, 1, true), glassMat);
    wall.position.y = 0.095;
    const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.015, 20), glassMat);
    bottom.position.y = 0.008;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 10, 18, Math.PI), glassMat);
    handle.rotation.z = -Math.PI / 2;
    handle.position.set(0.048, 0.095, 0);
    group.add(wall, bottom, handle);

    maxLiqH = 0.145;
    baseLiqY = 0.016;
    const liqMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.18, transparent: true, opacity: 0.92 });
    liquidMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, maxLiqH, 18), liqMat);
    liquidMesh.position.y = baseLiqY + maxLiqH / 2;

    foamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.047, 0.046, 0.022, 18),
      new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.75 })
    );
    foamMesh.position.y = baseLiqY + maxLiqH + 0.008;
    group.add(liquidMesh, foamMesh);
  }

  group.userData = { drinkId, liquidMesh, foamMesh, maxLiqH, baseLiqY, level: 100 };
  return group;
}

function update3DGlassLevel(glassGroup, level) {
  if (!glassGroup || !glassGroup.userData) return;
  const pct = Math.max(0, Math.min(100, level));
  glassGroup.userData.level = pct;
  const { liquidMesh, foamMesh, maxLiqH, baseLiqY } = glassGroup.userData;
  if (!liquidMesh) return;

  if (pct <= 0) {
    liquidMesh.visible = false;
    if (foamMesh) foamMesh.visible = false;
  } else {
    const scaleY = pct / 100;
    liquidMesh.visible = true;
    liquidMesh.scale.y = scaleY;
    liquidMesh.position.y = baseLiqY + (maxLiqH * scaleY) / 2;
    if (foamMesh) {
      foamMesh.visible = true;
      foamMesh.position.y = baseLiqY + maxLiqH * scaleY + 0.008;
    }
  }
}

/* ==================== 3D ARTICULATED CHARACTER BUILDER (STYLIZED & EXPRESSIVE) ==================== */
function buildCharacter3D(avatarCfg, cardBackTex, options = {}) {
  const av = { ...DEFAULT_USER_AVATAR, ...(avatarCfg || {}) };
  const isSpectator = Boolean(options.isSpectator);
  const skinColor = lookupColor(AVATAR_OPTIONS.skins, av.skin, '#f5d4b6');
  const hairColor = lookupColor(AVATAR_OPTIONS.hairColors, av.hairColor, '#5c3a21');
  const outfitColor = lookupColor(AVATAR_OPTIONS.outfits, av.outfit, '#3b4438');

  const root = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.78 });
  const outfitMat = new THREE.MeshStandardMaterial({ color: outfitColor, roughness: 0.82 });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: isSpectator ? 0xd6be9c : 0x1e222b, // Khaki shorts for 5th guy!
    roughness: 0.88,
  });

  // Seated lap / thighs
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.17, 0.36), pantsMat);
  hips.position.set(0, 0.42, 0.08);
  hips.castShadow = true;
  root.add(hips);

  if (isSpectator) {
    // Stylized legs, shorts, and blue/mint sneakers for the 5th guy on the armchair!
    const shoeBlue = new THREE.MeshStandardMaterial({ color: 0x3b5978, roughness: 0.7 });
    const soleMint = new THREE.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.55 });
    for (const sx of [-0.13, 0.13]) {
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.24, 6, 12), pantsMat);
      thigh.rotation.x = Math.PI / 2 - 0.12;
      thigh.position.set(sx, 0.43, 0.24);
      const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.3, 6, 12), skinMat);
      calf.position.set(sx, 0.22, 0.4);
      calf.rotation.x = 0.15;
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.24), shoeBlue);
      shoe.position.set(sx, 0.06, 0.47);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.116, 0.032, 0.25), soleMint);
      sole.position.set(sx, 0.02, 0.47);
      root.add(thigh, calf, shoe, sole);
    }
  }

  // Upper body pivot (leaning for high-five, writing, or flinching!)
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.49, 0);
  root.add(upperBody);

  // Sculpted Torso (capsule-style chest + shoulders so it looks clean & proportional)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.28, 8, 16), outfitMat);
  torso.position.set(0, 0.29, 0);
  torso.scale.set(1.16, 1, 0.72);
  torso.castShadow = true;
  upperBody.add(torso);

  // Rounded shoulder joints
  for (const sx of [-0.24, 0.24]) {
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 12), outfitMat);
    sh.position.set(sx, 0.46, 0.01);
    upperBody.add(sh);
  }

  // Top style details (hoodie / t-shirt / sweater)
  if (av.topStyle === 'hoodie') {
    const hood = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.044, 10, 18), outfitMat);
    hood.rotation.x = Math.PI / 2 + 0.18;
    hood.position.set(0, 0.54, -0.02);
    const stringMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.7 });
    const sL = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.17, 6), stringMat);
    sL.position.set(-0.045, 0.41, 0.16);
    const sR = sL.clone();
    sR.position.x = 0.045;
    upperBody.add(hood, sL, sR);
  } else {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.02, 8, 18), outfitMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.535, 0.01);
    upperBody.add(collar);
  }

  // Head group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.72, 0.02);
  upperBody.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.072, 0.12, 14), skinMat);
  neck.position.y = -0.12;
  headGroup.add(neck);

  // Stylized oval head with soft chin
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 24, 20), skinMat);
  head.scale.set(0.92, 1.07, 0.96);
  head.castShadow = true;
  headGroup.add(head);

  // Sculpted Ears
  for (const ex of [-0.15, 0.15]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), skinMat);
    ear.scale.set(0.55, 1.15, 0.85);
    ear.position.set(ex, -0.005, -0.01);
    headGroup.add(ear);
  }

  // Subtle stylized nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.055, 10), skinMat);
  nose.rotation.x = Math.PI / 2 - 0.15;
  nose.position.set(0, -0.01, 0.16);
  headGroup.add(nose);

  // Expressive Eyes (balanced natural proportions!)
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
  const irisMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15 });
  const eyesGroup = new THREE.Group();
  headGroup.add(eyesGroup);

  for (const ex of [-0.054, 0.054]) {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.021, 12, 12), whiteMat);
    sclera.scale.set(1.02, 0.84, 0.45);
    sclera.position.set(ex, 0.022, 0.148);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 10), irisMat);
    iris.scale.set(1, 1, 0.48);
    iris.position.set(ex, 0.022, 0.157);

    const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 6, 6), whiteMat);
    catchlight.position.set(ex + 0.004, 0.027, 0.163);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.011, 0.011), hairMat);
    brow.position.set(ex, 0.055, 0.152);
    brow.rotation.z = ex < 0 ? 0.06 : -0.06;

    eyesGroup.add(sclera, iris, catchlight, brow);
  }

  // Warm Smile
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.032, 0.007, 8, 14, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.5 })
  );
  mouth.rotation.z = Math.PI;
  mouth.position.set(0, -0.068, 0.146);
  headGroup.add(mouth);

  // Facial Hair (mustache / stubble / beard)
  if (av.facialHair === 'mustache' || av.facialHair === 'beard') {
    const stacheL = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.032, 6, 8), hairMat);
    stacheL.rotation.z = Math.PI / 2 - 0.22;
    stacheL.position.set(-0.022, -0.046, 0.154);
    const stacheR = stacheL.clone();
    stacheR.rotation.z = -Math.PI / 2 + 0.22;
    stacheR.position.x = 0.022;
    headGroup.add(stacheL, stacheR);
  }
  if (av.facialHair === 'stubble') {
    // Clean subtle jaw shadow without z-fighting on the face!
    const stubMat = new THREE.MeshStandardMaterial({
      color: hairColor,
      transparent: true,
      opacity: 0.22,
      roughness: 0.95,
    });
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), stubMat);
    chin.scale.set(1.1, 0.55, 0.72);
    chin.position.set(0, -0.105, 0.088);
    headGroup.add(chin);
  } else if (av.facialHair === 'beard') {
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.132, 16, 12), hairMat);
    beard.scale.set(1.04, 0.72, 0.8);
    beard.position.set(0, -0.105, 0.072);
    headGroup.add(beard);
  }

  // Sculpted Multi-Part Hairstyles (lifted cleanly above forehead & eyes!)
  if (av.hairStyle === 'short') {
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.172, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.43), hairMat);
    crown.scale.set(0.95, 1.04, 0.98);
    crown.position.set(0, 0.042, -0.02);
    const sweep = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.045, 0.13), hairMat);
    sweep.position.set(0.015, 0.16, 0.035);
    sweep.rotation.z = -0.09;
    headGroup.add(crown, sweep);
  } else if (av.hairStyle === 'tousled') {
    // Signature side-swept messy top with shorter tapered sides (like the 5th guy!)
    const baseCap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.43), hairMat);
    baseCap.scale.set(0.94, 1.04, 0.98);
    baseCap.position.set(0, 0.042, -0.02);
    headGroup.add(baseCap);
    const tufts = [
      [-0.04, 0.175, 0.045, 0.11, 0.052, 0.12, -0.15, 0.2, 0.25],
      [0.045, 0.18, 0.055, 0.12, 0.055, 0.11, 0.1, -0.25, -0.18],
      [0.0, 0.188, -0.02, 0.15, 0.05, 0.14, 0, 0, 0.08],
      [0.09, 0.155, 0.03, 0.08, 0.045, 0.1, 0.2, 0.1, -0.35],
    ];
    for (const [x, y, z, w, h, d, rx, ry, rz] of tufts) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), hairMat);
      tuft.scale.set(w / 0.1, h / 0.08, d / 0.1);
      tuft.position.set(x, y, z);
      tuft.rotation.set(rx, ry, rz);
      headGroup.add(tuft);
    }
  } else if (av.hairStyle === 'long') {
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.176, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.45), hairMat);
    crown.scale.set(0.97, 1.04, 1.0);
    crown.position.set(0, 0.04, -0.02);
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.2, 0.38, 16, 1, false, Math.PI * 0.55, Math.PI * 1.9), hairMat);
    back.position.set(0, -0.14, -0.03);
    const lockL = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.24, 6, 10), hairMat);
    lockL.position.set(-0.145, -0.08, 0.06);
    const lockR = lockL.clone();
    lockR.position.x = 0.145;
    headGroup.add(crown, back, lockL, lockR);
  } else if (av.hairStyle === 'ponytail') {
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.174, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.45), hairMat);
    crown.scale.set(0.95, 1.04, 0.99);
    crown.position.set(0, 0.04, -0.02);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 8, 12), new THREE.MeshStandardMaterial({ color: 0xe11d48 }));
    tie.position.set(0, 0.03, -0.165);
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.22, 6, 12), hairMat);
    tail.position.set(0, -0.08, -0.21);
    tail.rotation.x = -0.32;
    headGroup.add(crown, tie, tail);
  } else if (av.hairStyle === 'curly') {
    const offsets = [
      [0, 0.16, 0.02], [-0.11, 0.13, 0.03], [0.11, 0.13, 0.03],
      [-0.14, 0.05, -0.03], [0.14, 0.05, -0.03], [0, 0.13, -0.11],
      [-0.09, 0.06, -0.13], [0.09, 0.06, -0.13], [-0.05, 0.15, 0.09], [0.05, 0.15, 0.09],
    ];
    for (const [ox, oy, oz] of offsets) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 10), hairMat);
      puff.position.set(ox, oy, oz);
      headGroup.add(puff);
    }
  }

  // Accessories
  if (av.accessory === 'glasses' || av.accessory === 'shades' || av.accessory === 'headShades') {
    const isDark = av.accessory !== 'glasses';
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.25 });
    const lensMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x0b0f19 : 0xdbeafe,
      transparent: !isDark,
      opacity: isDark ? 0.94 : 0.35,
      roughness: 0.1,
      metalness: isDark ? 0.3 : 0.05,
    });
    const glassesGrp = new THREE.Group();
    const lLens = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.044, 0.012), lensMat);
    lLens.position.set(-0.054, 0, 0);
    const rLens = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.044, 0.012), lensMat);
    rLens.position.set(0.054, 0, 0);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.01, 0.012), frameMat);
    bridge.position.set(0, 0.008, 0);
    // Side temples
    const templeL = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.012, 0.15), frameMat);
    templeL.position.set(-0.088, 0.006, -0.075);
    const templeR = templeL.clone();
    templeR.position.x = 0.088;
    glassesGrp.add(lLens, rLens, bridge, templeL, templeR);

    if (av.accessory === 'headShades') {
      // Perched casually up on top of the hair (signature look from Photos 2 & 5!)
      glassesGrp.position.set(0, 0.165, 0.09);
      glassesGrp.rotation.x = -0.78;
    } else {
      glassesGrp.position.set(0, 0.02, 0.162);
    }
    headGroup.add(glassesGrp);
  } else if (av.accessory === 'cap') {
    const capMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.7 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.178, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), capMat);
    dome.position.y = 0.045;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 0.16), capMat);
    brim.position.set(0, 0.065, 0.175);
    brim.rotation.x = 0.14;
    headGroup.add(dome, brim);
  }

  // Two-segment sleeves/forearms (short sleeves for t-shirt -> shows skin forearms!)
  const forearmMat = av.topStyle === 'tshirt' ? skinMat : outfitMat;

  // Articulated Left Arm
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.26, 0.45, 0.03);
  upperBody.add(leftArm);

  const lUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.16, 6, 10), outfitMat);
  lUpper.position.set(0.01, -0.08, 0.06);
  lUpper.rotation.x = -0.6;
  const lFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.18, 6, 10), forearmMat);
  lFore.position.set(0.06, -0.18, 0.19);
  lFore.rotation.x = -1.2;
  lFore.rotation.z = 0.3;
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), skinMat);
  lHand.position.set(0.1, -0.22, 0.3);
  leftArm.add(lUpper, lFore, lHand);

  if (isSpectator) {
    // Black sport smartwatch on left wrist (from the photos!)
    const watch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.014, 12),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3 })
    );
    watch.position.set(0.085, -0.205, 0.25);
    watch.rotation.z = 0.4;
    leftArm.add(watch);
  }

  // Fan of cards held in left hand (only for table players, not 5th guy!)
  const fanCards = [];
  if (!isSpectator && cardBackTex) {
    const cardFan = new THREE.Group();
    cardFan.position.set(0.12, -0.16, 0.36);
    leftArm.add(cardFan);

    const fanCardGeo = new THREE.BoxGeometry(0.095, 0.135, 0.004);
    const fanCardMat = new THREE.MeshStandardMaterial({ map: cardBackTex, roughness: 0.4 });
    for (let i = 0; i < 8; i++) {
      const cm = new THREE.Mesh(fanCardGeo, fanCardMat);
      cardFan.add(cm);
      fanCards.push(cm);
    }
  }

  // Articulated Right Arm
  const rightArm = new THREE.Group();
  rightArm.position.set(0.26, 0.45, 0.03);
  upperBody.add(rightArm);

  const rUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.16, 6, 10), outfitMat);
  rUpper.position.set(-0.01, -0.08, 0.06);
  rUpper.rotation.x = -0.6;
  const rFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.18, 6, 10), forearmMat);
  rFore.position.set(-0.06, -0.18, 0.19);
  rFore.rotation.x = -1.2;
  rFore.rotation.z = -0.3;
  const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), skinMat);
  rHand.position.set(-0.1, -0.22, 0.3);
  rightArm.add(rUpper, rFore, rHand);

  root.userData = {
    upperBody,
    headGroup,
    eyesGroup,
    leftArm,
    rightArm,
    rHand,
    fanCards,
    blinkTimer: 1.5 + Math.random() * 3.5,
  };

  if (!isSpectator) {
    setCharacterCardCount(root, 5);
  }
  return root;
}

/* ==================== 3D SMOKE PROP (CIGARETTE / CIGAR / JOINT + ASHTRAY) ==================== */
function build3DSmokeProp(smokeId) {
  if (!smokeId || smokeId === 'none') return null;
  const grp = new THREE.Group();

  // Small dark ceramic ashtray
  const tray = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.048, 0.018, 18),
    new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.35, metalness: 0.15 })
  );
  tray.position.y = 0.009;
  grp.add(tray);

  const emberMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xff4500,
    emissiveIntensity: 1.1,
    roughness: 0.6,
  });
  const stick = new THREE.Group();
  let tip;
  if (smokeId === 'cigar') {
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, 0.13, 12),
      new THREE.MeshStandardMaterial({ color: 0x6b3416, roughness: 0.8 })
    );
    body.position.y = 0.065;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0116, 0.0116, 0.018, 12),
      new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.5, roughness: 0.3 })
    );
    band.position.y = 0.042;
    tip = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.011, 0.014, 10), emberMat);
    tip.position.y = 0.135;
    stick.add(body, band, tip);
  } else if (smokeId === 'joint') {
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0095, 0.0055, 0.115, 10),
      new THREE.MeshStandardMaterial({ color: 0xf4efe0, roughness: 0.85 })
    );
    body.position.y = 0.058;
    tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0095, 0.012, 10), emberMat);
    tip.position.y = 0.12;
    stick.add(body, tip);
  } else {
    // Cigarette
    const filter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0055, 0.0055, 0.032, 10),
      new THREE.MeshStandardMaterial({ color: 0xd98b3a, roughness: 0.75 })
    );
    filter.position.y = 0.016;
    const paper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0055, 0.0055, 0.076, 10),
      new THREE.MeshStandardMaterial({ color: 0xfafaf9, roughness: 0.85 })
    );
    paper.position.y = 0.07;
    tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0055, 0.009, 10), emberMat);
    tip.position.y = 0.111;
    stick.add(filter, paper, tip);
  }

  const stickRestPos = new THREE.Vector3(-0.045, 0.02, 0.018);
  const stickRestRot = new THREE.Euler(0, 0.4, -Math.PI / 2 + 0.18);
  stick.position.copy(stickRestPos);
  stick.rotation.copy(stickRestRot);
  grp.add(stick);
  grp.userData = {
    smokeId,
    level: 100,
    stick,
    tip,
    emberMat,
    stickRestPos,
    stickRestRot,
  };
  return grp;
}

function update3DSmokeLevel(prop, level) {
  if (!prop?.userData?.stick) return;
  const pct = Math.max(0, Math.min(100, Number(level) || 0));
  prop.userData.level = pct;
  const scaleY = 0.28 + 0.72 * (pct / 100);
  prop.userData.stick.scale.set(1, scaleY, 1);
  if (prop.userData.tip) {
    prop.userData.tip.visible = pct > 0;
  }
  if (prop.userData.emberMat) {
    prop.userData.emberMat.emissiveIntensity = pct > 0 ? 1.1 : 0;
  }
}

/* ==================== 3D SLIPPER (ЧЕХЪЛ) BUILDER ==================== */
function buildSlipper3D() {
  const grp = new THREE.Group();
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.7 });
  const topSoleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.75 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.65 });

  // Cushioned slipper sole
  const sole = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.27), soleMat);
  const footBed = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.008, 0.255), topSoleMat);
  footBed.position.y = 0.013;

  // Classic wide slide-slipper arch strap (джапанка / чехъл)
  const strap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.056, 0.085, 14, 1, true, 0, Math.PI),
    strapMat
  );
  strap.rotation.z = Math.PI / 2;
  strap.rotation.y = Math.PI / 2;
  strap.position.set(0, 0.014, 0.03);

  grp.add(sole, footBed, strap);
  return grp;
}

function setCharacterCardCount(charRoot, count) {
  if (!charRoot?.userData?.fanCards) return;
  const cards = charRoot.userData.fanCards;
  const n = Math.max(0, Math.min(cards.length, count));
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    if (i >= n) {
      c.visible = false;
    } else {
      c.visible = true;
      const spread = n > 1 ? (i / (n - 1) - 0.5) * 0.72 : 0;
      c.position.set(spread * 0.16, Math.abs(spread) * -0.02, i * 0.003);
      c.rotation.set(-0.2, 0, -spread * 0.65);
    }
  }
}

/* ==================== MAIN 3D APARTMENT SCENE CONTROLLER ==================== */
export class BeloteScene3D {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.onFifthGuyClicked = callbacks.onFifthGuyClicked || (() => {});
    this.onNotebookClicked = callbacks.onNotebookClicked || (() => {});
    this.destroyed = false;
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    // Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x201914);
    this.scene.fog = new THREE.Fog(0x2a211a, 7.5, 16);

    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 30);
    this.defaultCamPos = new THREE.Vector3(0, 1.84, 2.02);
    this.defaultCamLook = new THREE.Vector3(0, 0.78, -0.24);
    this.camTargetPos = this.defaultCamPos.clone();
    this.camTargetLook = this.defaultCamLook.clone();
    this.currentLook = this.defaultCamLook.clone();
    this.camera.position.copy(this.defaultCamPos);
    this.camera.lookAt(this.currentLook);

    this.pointerOffset = { x: 0, y: 0 };
    this.cameraMode = 'play'; // 'play' | 'notebook' | 'highfive'
    this.camYaw = 0; // Horizontal look-around angle in radians (-left / +right)
    this.camYawTarget = 0;
    this.isDraggingCam = false;
    this.dragPointerId = null;
    this.dragLastX = 0;
    this.dragDistance = 0;
    this.lastDragDistance = 0;
    this.lastTapTime = 0;

    this.cardBackTex = makeCardBackTexture();
    this.notebook = new ScoreNotebookCanvas();
    this.characters = [null, null, null, null]; // indexed by relative seat 0..3 (1,2,3 are visible seated)
    this.glasses = [null, null, null, null]; // 3D glasses on table for rel 0..3
    this.smokes = [null, null, null, null]; // 3D ashtray+smoke on table for rel 0..3
    this.glassHomePositions = [
      new THREE.Vector3(0.72, 0.562, 0.42), // rel 0 (You, front right)
      new THREE.Vector3(0.84, 0.562, -0.18), // rel 1 (Right)
      new THREE.Vector3(-0.34, 0.562, -0.44), // rel 2 (Top / Partner)
      new THREE.Vector3(-0.76, 0.562, -0.28), // rel 3 (Left / Scorekeeper)
    ];
    this.smokeHomePositions = [
      new THREE.Vector3(0.54, 0.562, 0.44),
      new THREE.Vector3(0.84, 0.562, -0.32),
      new THREE.Vector3(-0.18, 0.562, -0.46),
      new THREE.Vector3(-0.76, 0.562, -0.42),
    ];
    this.smokeWisps = [];

    this.trickCards3D = []; // { rel, absSeat, cardId, mesh, baseY }
    this.pilePosUs = new THREE.Vector3(-0.34, 0.566, 0.42);
    this.pilePosThem = new THREE.Vector3(0.6, 0.566, 0.08);
    this.trickPileUsGroup = new THREE.Group();
    this.trickPileThemGroup = new THREE.Group();
    this.trickPileUsCount = 0;
    this.trickPileThemCount = 0;
    this.scene.add(this.trickPileUsGroup, this.trickPileThemGroup);

    this.activeAnimations = [];
    this.particles = [];
    this.playerRightArmFP = null; // First-person right arm for high-five!
    this.penMesh = null;
    this.penHome = new THREE.Vector3(-0.52, 0.57, 0.14);
    this.scribbleUntil = 0;
    this.fifthGuy = null;
    this.fifthGuyHitTarget = new THREE.Vector3(1.2, 1.08, -2.22);
    this.fifthGuyFlinchUntil = 0;

    this.buildLights();
    this.buildApartment();
    this.buildFifthGuyOnChair();
    this.buildTableAndProps();
    this.buildFirstPersonArm();

    this.handleResize = this.resize.bind(this);
    this.handlePointerDown = (e) => {
      if (this.cameraMode !== 'play') return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.isDraggingCam = true;
      this.dragPointerId = e.pointerId;
      this.dragLastX = e.clientX;
      this.dragDistance = 0;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {}
    };
    this.handlePointerUp = (e) => {
      if (!this.isDraggingCam || (this.dragPointerId !== null && e.pointerId !== this.dragPointerId)) return;
      this.lastDragDistance = this.dragDistance;
      this.isDraggingCam = false;
      this.dragPointerId = null;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {}

      // Double-tap on canvas smoothly recenters camera if rotated
      if (this.lastDragDistance <= 8 && this.cameraMode === 'play') {
        const now = performance.now();
        if (now - this.lastTapTime < 340 && Math.abs(this.camYawTarget) > 0.05) {
          this.camYawTarget = 0;
          this.lastTapTime = 0;
        } else {
          this.lastTapTime = now;
        }
      }
    };
    this.handlePointerMove = (e) => {
      if (this.isDraggingCam && (this.dragPointerId === null || e.pointerId === this.dragPointerId)) {
        const dx = e.clientX - this.dragLastX;
        this.dragLastX = e.clientX;
        this.dragDistance += Math.abs(dx);
        const w = Math.max(320, this.canvas.clientWidth || window.innerWidth);
        const sensitivity = 1.4 / w;
        this.camYawTarget = Math.max(-0.46, Math.min(0.46, this.camYawTarget - dx * sensitivity));
        return;
      }

      if (e.pointerType !== 'mouse') return;
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      this.pointerOffset.x = nx;
      this.pointerOffset.y = ny;

      // Pointer cursor when hovering the 5th guy OR the 3D notebook on the table!
      if (this.cameraMode === 'play' || this.cameraMode === 'notebook') {
        const rect = this.canvas.getBoundingClientRect();
        this.ndc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        this.ndc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
        this.raycaster.setFromCamera(this.ndc, this.camera);
        const nbHits = this.notebookMesh ? this.raycaster.intersectObject(this.notebookMesh, false) : [];
        const fgHits = this.fifthGuy && this.cameraMode === 'play'
          ? this.raycaster.intersectObject(this.fifthGuy, true)
          : [];
        if (fgHits.length > 0) this.canvas.style.cursor = 'crosshair';
        else if (nbHits.length > 0) this.canvas.style.cursor = 'pointer';
        else this.canvas.style.cursor = 'grab';
      }
    };
    this.handleCanvasClick = (e) => {
      if (this.lastDragDistance > 8) {
        this.lastDragDistance = 0;
        return;
      }
      const rect = this.canvas.getBoundingClientRect();
      this.ndc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      this.ndc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      this.raycaster.setFromCamera(this.ndc, this.camera);

      // Clicking the 3D paper notebook opens the full Scorebook (Тефтер)!
      if (this.notebookMesh) {
        const nbHits = this.raycaster.intersectObject(this.notebookMesh, false);
        if (nbHits.length > 0) {
          this.onNotebookClicked();
          return;
        }
      }
      if (this.fifthGuy && this.cameraMode === 'play') {
        const hits = this.raycaster.intersectObject(this.fifthGuy, true);
        if (hits.length > 0) {
          this.onFifthGuyClicked();
        }
      }
    };
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('click', this.handleCanvasClick);

    this.resize();
    this.animate();
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight(0xfff1d6, 0x6b4c35, 0.92);
    this.scene.add(hemi);

    // Warm living-room ceiling fixture light
    const mainLight = new THREE.PointLight(0xffe7c2, 18, 12, 1.5);
    mainLight.position.set(0.2, 3.1, 0.2);
    mainLight.castShadow = true;
    mainLight.shadow.mapSize.set(1024, 1024);
    mainLight.shadow.bias = -0.001;
    this.scene.add(mainLight);

    // Soft warm fill from front so avatars and cards are bright & readable
    const fill = new THREE.DirectionalLight(0xfff5e4, 0.65);
    fill.position.set(-1.2, 2.5, 2.4);
    this.scene.add(fill);
  }

  buildApartment() {
    // 1) Herringbone Oak Parquet Floor (Photo 1 & 2)
    const floorTex = makeHerringboneParquetTexture();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 11),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42, metalness: 0.05 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Light grey woven rug in back-right corner (Photo 2)
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.015, 1.55),
      new THREE.MeshStandardMaterial({ color: 0xc9c6be, roughness: 0.95 })
    );
    rug.position.set(1.15, 0.008, -2.05);
    rug.receiveShadow = true;
    this.scene.add(rug);

    // 2) Warm Cream Apartment Walls + Baseboards
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf0e6d2, roughness: 0.92 });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(11, 4.4), wallMat);
    backWall.position.set(0, 2.2, -3.55);
    backWall.receiveShadow = true;
    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(11, 4.4), wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-4.6, 2.2, 0);
    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(11, 4.4), wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(4.6, 2.2, 0);
    this.scene.add(backWall, leftWall, rightWall);

    const trimMat = new THREE.MeshStandardMaterial({ color: 0x7a4e2a, roughness: 0.6 });
    const baseboard = new THREE.Mesh(new THREE.BoxGeometry(11, 0.12, 0.04), trimMat);
    baseboard.position.set(0, 0.06, -3.53);
    this.scene.add(baseboard);

    // 3) Wooden Interior Door with Frosted Glass Panes (Back-left, Photo 2!)
    const doorGroup = new THREE.Group();
    doorGroup.position.set(-1.55, 0, -3.48);
    const doorWood = new THREE.MeshStandardMaterial({ color: 0xc18a52, roughness: 0.6 });
    const frostedGlass = new THREE.MeshStandardMaterial({
      color: 0xf7f2e3,
      roughness: 0.3,
      emissive: 0xfff5db,
      emissiveIntensity: 0.25,
    });
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.5, 0.07), doorWood);
    doorFrame.position.y = 1.25;
    doorGroup.add(doorFrame);
    for (let i = 0; i < 3; i++) {
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.56, 0.085), frostedGlass);
      pane.position.y = 0.55 + i * 0.68;
      doorGroup.add(pane);
    }
    this.scene.add(doorGroup);

    // 4) Warm 4-Drawer Wooden Dresser + TV + Frame (Back-center, Photo 2!)
    const dresser = new THREE.Group();
    dresser.position.set(0.05, 0, -3.18);
    const dresserMat = new THREE.MeshStandardMaterial({ color: 0x9b5a2f, roughness: 0.55 });
    const knobMat = new THREE.MeshStandardMaterial({ color: 0xd6b07c, metalness: 0.4, roughness: 0.4 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.18, 0.55), dresserMat);
    body.position.y = 0.59;
    body.castShadow = true;
    dresser.add(body);
    for (let d = 0; d < 4; d++) {
      const drawer = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.23, 0.04), dresserMat);
      drawer.position.set(0, 0.18 + d * 0.27, 0.28);
      const knobL = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), knobMat);
      knobL.position.set(-0.24, 0.18 + d * 0.27, 0.31);
      const knobR = knobL.clone();
      knobR.position.x = 0.24;
      dresser.add(drawer, knobL, knobR);
    }
    // TV on top of dresser
    const tv = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.52, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.2 })
    );
    tv.position.set(-0.08, 1.48, 0);
    dresser.add(tv);
    this.scene.add(dresser);

    // 5) Iconic Bright Mustard-Yellow POÄNG Wooden Armchair (clearly visible to everyone!)
    const chair = new THREE.Group();
    chair.position.set(1.3, 0, -2.38);
    chair.rotation.y = -0.36;
    const birchMat = new THREE.MeshStandardMaterial({ color: 0xd9b382, roughness: 0.55 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.85 });

    // Wooden side legs/arms
    for (const side of [-0.38, 0.38]) {
      const baseRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.82), birchMat);
      baseRail.position.set(side, 0.04, 0);
      const frontLeg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.58, 0.05), birchMat);
      frontLeg.position.set(side, 0.32, 0.34);
      const armRest = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.72), birchMat);
      armRest.position.set(side, 0.62, 0.02);
      chair.add(baseRail, frontLeg, armRest);
    }
    const seatCush = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.64), yellowMat);
    seatCush.position.set(0, 0.4, 0.05);
    seatCush.rotation.x = -0.14;
    const backCush = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.78, 0.11), yellowMat);
    backCush.position.set(0, 0.82, -0.26);
    backCush.rotation.x = -0.24;
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.2, 0.12), yellowMat);
    headrest.position.set(0, 1.15, -0.34);
    headrest.rotation.x = -0.18;
    chair.add(seatCush, backCush, headrest);
    this.scene.add(chair);

    // 6) Taupe/Beige Cozy Sofa behind Top Player (Photo 1!)
    const sofa = new THREE.Group();
    sofa.position.set(0, 0, -1.35);
    const sofaMat = new THREE.MeshStandardMaterial({ color: 0x9b8c78, roughness: 0.92 });
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0xa69783, roughness: 0.94 });

    const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.44, 0.95), sofaMat);
    sofaBase.position.set(0, 0.22, 0);
    sofaBase.receiveShadow = true;
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.68, 0.24), sofaMat);
    sofaBack.position.set(0, 0.68, -0.36);
    sofa.add(sofaBase, sofaBack);

    // Big plush angled pillows like Photo 1
    for (const px of [-0.82, 0, 0.82]) {
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.62, 0.22), cushionMat);
      pillow.position.set(px, 0.72, -0.22);
      pillow.rotation.x = -0.18;
      sofa.add(pillow);
    }

    // White wine bottle tucked by the left sofa pillow (Photo 1!)
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.04, 0.32, 14),
      new THREE.MeshStandardMaterial({ color: 0xcfdca6, transparent: true, opacity: 0.78, roughness: 0.15 })
    );
    bottle.position.set(-1.18, 0.58, 0.14);
    bottle.rotation.z = 0.08;
    sofa.add(bottle);

    this.scene.add(sofa);
  }

  buildFifthGuyOnChair() {
    // 5th guy relaxing on the bright yellow POÄNG armchair scrolling his glowing phone!
    const guy = buildCharacter3D(FIFTH_GUY_AVATAR, null, { isSpectator: true });
    guy.position.set(1.24, 0.08, -2.28);
    guy.rotation.y = -0.38;
    guy.userData.upperBody.rotation.x = -0.18; // Relaxed recline on chair
    guy.userData.headGroup.rotation.x = 0.34; // Looking down at phone!

    // Glowing smartphone held in both hands
    const phoneGrp = new THREE.Group();
    const phoneBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.19, 0.014),
      new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.25 })
    );
    const phoneScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.095, 0.165),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
    );
    phoneScreen.position.z = -0.009;
    phoneScreen.rotation.y = Math.PI;
    const screenGlow = new THREE.PointLight(0x7dd3fc, 0.85, 1.2);
    screenGlow.position.set(0, 0.02, -0.08);

    phoneGrp.add(phoneBody, phoneScreen, screenGlow);
    phoneGrp.position.set(0, 0.27, 0.38);
    phoneGrp.rotation.x = -0.58;
    guy.userData.upperBody.add(phoneGrp);
    guy.userData.phoneGrp = phoneGrp;

    // Position both arms neatly toward the phone
    guy.userData.leftArm.rotation.set(0.15, 0.25, 0);
    guy.userData.rightArm.rotation.set(0.15, -0.25, 0);

    this.fifthGuy = guy;
    this.scene.add(guy);
  }

  getFifthGuyScreenPos() {
    if (!this.fifthGuy || !this.canvas) return null;
    const worldPos = new THREE.Vector3(1.22, 1.56, -2.22);
    worldPos.project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((worldPos.x + 1) / 2) * rect.width,
      y: ((-worldPos.y + 1) / 2) * rect.height,
    };
  }

  throwSlipperAtFifthGuy(fromRel = 0, onImpact = null) {
    const start = this.getSeatHandOrigin(fromRel).clone();
    if (fromRel === 0) start.set(0.25, 0.92, 1.35);
    const hitPoint = this.fifthGuyHitTarget.clone();
    const bounceEnd = new THREE.Vector3(0.86, 0.03, -1.85);

    const slipper = buildSlipper3D();
    slipper.position.copy(start);
    this.scene.add(slipper);

    // Quick throw motion if thrown by seat 1..3
    const thrower = this.characters[fromRel];
    if (thrower) {
      this.activeAnimations.push({
        elapsed: 0,
        duration: 0.36,
        update: (t) => {
          thrower.userData.rightArm.rotation.x = -Math.sin(t * Math.PI) * 1.1;
        },
        done: () => {
          thrower.userData.rightArm.rotation.x = 0;
        },
      });
    }

    let impacted = false;
    this.activeAnimations.push({
      elapsed: 0,
      duration: 1.45,
      update: (t) => {
        if (t < 0.48) {
          // Flying & spinning end-over-end straight toward the 5th guy!
          const p = t / 0.48;
          slipper.position.lerpVectors(start, hitPoint, p);
          slipper.position.y += Math.sin(p * Math.PI) * 0.72;
          slipper.rotation.x = p * Math.PI * 6;
          slipper.rotation.z = p * Math.PI * 2;
        } else {
          if (!impacted) {
            impacted = true;
            this.fifthGuyFlinchUntil = performance.now() + 1850;
            this.spawnSparkBurst(hitPoint);
            if (onImpact) onImpact();
          }
          // Bounce off his head/chest onto the grey rug!
          const p = (t - 0.48) / 0.52;
          slipper.position.lerpVectors(hitPoint, bounceEnd, p);
          slipper.position.y = Math.max(
            0.03,
            hitPoint.y * (1 - p) + Math.sin(p * Math.PI) * 0.35
          );
          slipper.rotation.x += 0.22;
          slipper.rotation.y += 0.14;
        }
      },
      done: () => {
        // Leave slipper on the rug briefly, then remove
        setTimeout(() => {
          this.scene.remove(slipper);
        }, 1200);
      },
    });
  }

  buildTableAndProps() {
    // Glossy Honey-Oak Coffee Table (Photo 1 & 2)
    const oakTex = makeHoneyOakTableTexture();
    const tableTop = new THREE.Mesh(
      new THREE.BoxGeometry(2.24, 0.065, 1.26),
      new THREE.MeshStandardMaterial({
        map: oakTex,
        roughness: 0.26,
        metalness: 0.06,
      })
    );
    tableTop.position.set(0, 0.53, 0);
    tableTop.receiveShadow = true;
    tableTop.castShadow = true;
    this.scene.add(tableTop);

    // Thick square oak legs
    const legMat = new THREE.MeshStandardMaterial({ color: 0x7f481b, roughness: 0.5 });
    for (const lx of [-0.96, 0.96]) {
      for (const lz of [-0.48, 0.48]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.5, 0.11), legMat);
        leg.position.set(lx, 0.25, lz);
        leg.castShadow = true;
        this.scene.add(leg);
      }
    }

    // Handwritten Score Notebook on left side of table (Photo 1 & 2!)
    const notebookMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.008, 0.44),
      [
        new THREE.MeshStandardMaterial({ color: 0xebe6da }),
        new THREE.MeshStandardMaterial({ color: 0xebe6da }),
        new THREE.MeshStandardMaterial({ map: this.notebook.texture, roughness: 0.85 }),
        new THREE.MeshStandardMaterial({ color: 0xebe6da }),
        new THREE.MeshStandardMaterial({ color: 0xebe6da }),
        new THREE.MeshStandardMaterial({ color: 0xebe6da }),
      ]
    );
    notebookMesh.position.set(-0.78, 0.567, 0.12);
    notebookMesh.rotation.y = 0.06;
    notebookMesh.receiveShadow = true;
    this.notebookMesh = notebookMesh;
    this.scene.add(notebookMesh);

    // Blue Ballpoint Pen beside notebook (Photo 1!)
    const pen = new THREE.Group();
    const penBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.007, 0.18, 10),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35 })
    );
    penBarrel.rotation.x = Math.PI / 2;
    const penTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.007, 0.025, 10),
      new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.6 })
    );
    penTip.rotation.x = Math.PI / 2;
    penTip.position.z = 0.1;
    pen.add(penBarrel, penTip);
    pen.position.copy(this.penHome);
    pen.rotation.y = -0.14;
    this.penMesh = pen;
    this.scene.add(pen);

    // Black Smartphone on back-right of table (Photo 1!)
    const phone = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.01, 0.19),
      new THREE.MeshStandardMaterial({ color: 0x0f1116, roughness: 0.15, metalness: 0.3 })
    );
    phone.position.set(0.68, 0.568, -0.44);
    phone.rotation.y = 0.22;
    this.scene.add(phone);

    // Dark beer can at top-right of table (Shumensko dark vibe from Photo 2!)
    const can = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.21, 18),
      new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.35, metalness: 0.55 })
    );
    can.position.set(0.32, 0.668, -0.46);
    const canRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.038, 0.015, 18),
      new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.7, roughness: 0.25 })
    );
    canRim.position.set(0.32, 0.775, -0.46);
    this.scene.add(can, canRim);
  }

  buildFirstPersonArm() {
    // Hidden until South (you) gives a High-Five across the table!
    const arm = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0c7a4, roughness: 0.65 });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x3b4238, roughness: 0.85 });
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.5, 12), sleeveMat);
    forearm.position.y = -0.25;
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.035), skinMat);
    palm.position.y = 0.05;
    arm.add(forearm, palm);
    arm.position.set(0.42, 0.6, 1.35);
    arm.visible = false;
    this.playerRightArmFP = arm;
    this.scene.add(arm);
  }

  /* ==================== SYNC PLAYERS, AVATARS & DRINKS ==================== */
  syncSeats(seatsByRel, viewerSeat) {
    // Seat positions for rel 1 (right), 2 (top on sofa), 3 (left)
    const transforms = {
      1: { pos: [1.38, 0.08, -0.05], rotY: -Math.PI / 2 },
      2: { pos: [0, 0.14, -1.04], rotY: 0 },
      3: { pos: [-1.38, 0.08, 0.02], rotY: Math.PI / 2 },
    };

    for (let rel = 1; rel <= 3; rel++) {
      const seatInfo = seatsByRel[rel];
      if (!seatInfo) continue;

      const avatarKey = JSON.stringify(seatInfo.avatar || {});
      const existing = this.characters[rel];
      if (!existing || existing.userData.avatarKey !== avatarKey) {
        if (existing) this.scene.remove(existing);
        const char3d = buildCharacter3D(seatInfo.avatar, this.cardBackTex);
        const t = transforms[rel];
        char3d.position.set(t.pos[0], t.pos[1], t.pos[2]);
        char3d.rotation.y = t.rotY;
        char3d.userData.avatarKey = avatarKey;
        this.characters[rel] = char3d;
        this.scene.add(char3d);
      }
      setCharacterCardCount(this.characters[rel], seatInfo.cardCount ?? 5);
    }

    // Update South FP arm outfit/skin color to match user avatar
    const myAv = seatsByRel[0]?.avatar || DEFAULT_USER_AVATAR;
    if (this.playerRightArmFP) {
      const skinC = lookupColor(AVATAR_OPTIONS.skins, myAv.skin, '#f6d5b8');
      const outfitC = lookupColor(AVATAR_OPTIONS.outfits, myAv.outfit, '#3b4238');
      this.playerRightArmFP.children[0].material.color.set(outfitC);
      this.playerRightArmFP.children[1].material.color.set(skinC);
    }
  }

  syncDrinks(drinksByRel) {
    for (let rel = 0; rel < 4; rel++) {
      const d = drinksByRel[rel];
      if (!d) continue;
      const existing = this.glasses[rel];
      if (!existing || existing.userData.drinkId !== d.drinkId) {
        if (existing) this.scene.remove(existing);
        const g = build3DGlass(d.drinkId);
        g.position.copy(this.glassHomePositions[rel]);
        this.glasses[rel] = g;
        this.scene.add(g);
      }
      update3DGlassLevel(this.glasses[rel], d.level);
    }
  }

  syncSmokes(smokesByRel) {
    for (let rel = 0; rel < 4; rel++) {
      const entry = smokesByRel[rel];
      const smokeId = typeof entry === 'string' ? entry : entry?.smokeId || 'none';
      const level = typeof entry === 'object' && typeof entry?.level === 'number' ? entry.level : 100;
      const existing = this.smokes[rel];
      if (!existing || existing.userData.smokeId !== smokeId) {
        if (existing) {
          this.scene.remove(existing);
          this.smokes[rel] = null;
        }
        if (smokeId !== 'none') {
          const prop = build3DSmokeProp(smokeId);
          if (prop) {
            prop.position.copy(this.smokeHomePositions[rel]);
            this.smokes[rel] = prop;
            this.scene.add(prop);
          }
        }
      }
      if (this.smokes[rel]) {
        update3DSmokeLevel(this.smokes[rel], level);
      }
    }
  }

  spawnSmokeCloud(origin, smokeId = 'cigarette') {
    const count = smokeId === 'cigar' ? 16 : smokeId === 'joint' ? 15 : 12;
    const tint = smokeId === 'joint' ? 0xdcfce7 : smokeId === 'cigar' ? 0xe7e5e4 : 0xe2e8f0;
    const geo = new THREE.SphereGeometry(smokeId === 'cigar' ? 0.058 : 0.048, 10, 10);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: tint,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
      });
      const puff = new THREE.Mesh(geo, mat);
      puff.position.copy(origin).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.1, i * 0.022, (Math.random() - 0.5) * 0.1)
      );
      this.scene.add(puff);
      this.smokeWisps.push({
        mesh: puff,
        vx: (Math.random() - 0.5) * 0.22,
        vy: 0.28 + Math.random() * 0.2,
        vz: (Math.random() - 0.5) * 0.18 - 0.08,
        life: -i * 0.045,
        maxLife: 1.75,
      });
    }
  }

  animatePuff(rel, newLevel = null) {
    const prop = this.smokes[rel];
    const smokeId = prop?.userData?.smokeId || 'cigarette';
    const homeWorld = this.smokeHomePositions[rel] || this.smokeHomePositions[0];

    const exhaleOrigin =
      rel === 0
        ? new THREE.Vector3(0.16, 1.48, 1.38)
        : {
            1: new THREE.Vector3(1.18, 1.18, -0.05),
            2: new THREE.Vector3(0, 1.18, -0.82),
            3: new THREE.Vector3(-1.18, 1.18, 0.02),
          }[rel] || homeWorld.clone().add(new THREE.Vector3(0, 0.42, 0));

    if (!prop?.userData?.stick) {
      this.spawnSmokeCloud(exhaleOrigin, smokeId);
      return;
    }

    const { stick, emberMat, stickRestPos, stickRestRot } = prop.userData;
    const localMouth = exhaleOrigin.clone().sub(prop.position);
    const char = this.characters[rel];
    let exhaled = false;

    this.activeAnimations.push({
      elapsed: 0,
      duration: 1.25,
      update: (t) => {
        if (t < 0.3) {
          // Lift cigarette/cigar/joint from ashtray to mouth
          const p = t / 0.3;
          const ease = 1 - Math.pow(1 - p, 2);
          stick.position.lerpVectors(stickRestPos, localMouth, ease);
          stick.rotation.z = stickRestRot.z + ease * 0.75;
          if (char) char.userData.rightArm.rotation.x = -ease * 0.92;
        } else if (t < 0.62) {
          // Take a glowing drag!
          const dragP = (t - 0.3) / 0.32;
          stick.position.copy(localMouth);
          if (emberMat) {
            emberMat.emissiveIntensity = 1.1 + Math.sin(dragP * Math.PI) * 3.4;
          }
          if (char) char.userData.headGroup.rotation.x = -Math.sin(dragP * Math.PI) * 0.14;
        } else {
          // Exhale smoke cloud & place shortened stick back in ashtray
          if (!exhaled) {
            exhaled = true;
            this.spawnSmokeCloud(exhaleOrigin, smokeId);
            if (typeof newLevel === 'number') {
              update3DSmokeLevel(prop, newLevel);
            }
          }
          const p = (t - 0.62) / 0.38;
          const ease = p * p;
          stick.position.lerpVectors(localMouth, stickRestPos, ease);
          stick.rotation.z = stickRestRot.z + (1 - ease) * 0.75;
          if (emberMat) emberMat.emissiveIntensity = newLevel === 0 ? 0 : 1.1;
          if (char) {
            char.userData.rightArm.rotation.x = -(1 - ease) * 0.92;
            char.userData.headGroup.rotation.x = 0;
          }
        }
      },
      done: () => {
        stick.position.copy(stickRestPos);
        stick.rotation.copy(stickRestRot);
        if (typeof newLevel === 'number') {
          update3DSmokeLevel(prop, newLevel);
        }
        if (char) {
          char.userData.rightArm.rotation.x = 0;
          char.userData.headGroup.rotation.x = 0;
        }
      },
    });
  }

  updateNotebook(roundHistory, scores, myTeam, highlightLast = false, meta = null) {
    this.notebook.draw(roundHistory, scores, myTeam, highlightLast, meta);
  }

  /* ==================== 3D ANIMATIONS ==================== */
  animateDeal(dealerRel = 0) {
    const origins = [
      new THREE.Vector3(0, 0.72, 0.72),
      new THREE.Vector3(0.95, 0.74, 0),
      new THREE.Vector3(0, 0.74, -0.72),
      new THREE.Vector3(-0.95, 0.74, 0),
    ];
    const startPos = origins[dealerRel] || origins[0];
    const cardGeo = new THREE.BoxGeometry(0.14, 0.004, 0.2);
    const cardMat = new THREE.MeshStandardMaterial({ map: this.cardBackTex, roughness: 0.4 });

    for (let i = 0; i < 12; i++) {
      const targetRel = (dealerRel + 1 + i) % 4;
      const endPos = origins[targetRel].clone();
      const mesh = new THREE.Mesh(cardGeo, cardMat);
      mesh.position.copy(startPos);
      mesh.visible = false;
      this.scene.add(mesh);

      const delay = i * 0.055;
      const duration = 0.28;
      this.activeAnimations.push({
        elapsed: -delay,
        duration,
        update: (t) => {
          mesh.visible = true;
          mesh.position.lerpVectors(startPos, endPos, t);
          mesh.position.y += Math.sin(t * Math.PI) * 0.22;
          mesh.rotation.y = t * Math.PI * 1.4;
        },
        done: () => {
          this.scene.remove(mesh);
          cardGeo.dispose();
        },
      });
    }
  }

  syncTrickPiles(usCount = 0, themCount = 0) {
    this.rebuildTrickPile(this.trickPileUsGroup, this.pilePosUs, usCount, 'us');
    this.rebuildTrickPile(this.trickPileThemGroup, this.pilePosThem, themCount, 'them');
  }

  rebuildTrickPile(group, basePos, targetTricks, key) {
    const countProp = key === 'us' ? 'trickPileUsCount' : 'trickPileThemCount';
    if (this[countProp] === targetTricks) return;
    this[countProp] = targetTricks;

    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    if (targetTricks <= 0) return;

    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.5 });
    const backMat = new THREE.MeshStandardMaterial({ map: this.cardBackTex, roughness: 0.42 });
    const mats = [edgeMat, edgeMat, backMat, backMat, edgeMat, edgeMat];

    // Each won trick is a visible 4-card bundle (slightly rotated for natural Belote stack look!)
    const bundleGeo = new THREE.BoxGeometry(0.19, 0.014, 0.27);
    for (let i = 0; i < targetTricks; i++) {
      const bundle = new THREE.Mesh(bundleGeo, mats);
      bundle.castShadow = true;
      bundle.receiveShadow = true;
      const jitterX = Math.sin(i * 2.1) * 0.012;
      const jitterZ = Math.cos(i * 1.7) * 0.012;
      bundle.position.set(
        basePos.x + jitterX,
        basePos.y + 0.007 + i * 0.0145,
        basePos.z + jitterZ
      );
      // Slight alternating rotation like real stacked Belote tricks
      bundle.rotation.y = (i % 2 === 0 ? 0.14 : -0.18) + (key === 'them' ? 0.35 : 0);
      group.add(bundle);
    }
  }

  syncTrickCards(
    currentTrick,
    viewerSeat,
    contract,
    winnerSeatPreview = null,
    lastTrickWinnerSeat = null,
    tricksWonUs = 0,
    tricksWonThem = 0
  ) {
    // Clear if trick was cleared -> swoop all 4 cards face-down onto the winning team's pile!
    if (!currentTrick || currentTrick.length === 0) {
      if (this.trickCards3D.length > 0) {
        const winSeat = lastTrickWinnerSeat ?? winnerSeatPreview;
        const myTeam = viewerSeat % 2;
        const wonByUs = winSeat !== null ? winSeat % 2 === myTeam : true;
        const targetBase = wonByUs ? this.pilePosUs : this.pilePosThem;
        const targetPileHeight = (wonByUs ? tricksWonUs : tricksWonThem) * 0.0145;
        const sweepTarget = new THREE.Vector3(
          targetBase.x,
          targetBase.y + 0.01 + targetPileHeight,
          targetBase.z
        );

        const cardsToSweep = this.trickCards3D;
        this.trickCards3D = [];

        cardsToSweep.forEach((item, idx) => {
          const startPos = item.mesh.position.clone();
          const startRotX = item.mesh.rotation.x;
          const mesh = item.mesh;
          const isLast = idx === cardsToSweep.length - 1;
          this.activeAnimations.push({
            elapsed: -idx * 0.035,
            duration: 0.42,
            update: (t) => {
              const ease = 1 - Math.pow(1 - t, 3);
              mesh.position.lerpVectors(startPos, sweepTarget, ease);
              mesh.position.y += Math.sin(t * Math.PI) * 0.22;
              // Flip card neatly face-down onto the team's trick pile!
              mesh.rotation.x = startRotX + ease * Math.PI;
              mesh.scale.setScalar(1 - ease * 0.18);
            },
            done: () => {
              this.scene.remove(mesh);
              if (isLast) {
                this.syncTrickPiles(tricksWonUs, tricksWonThem);
              }
            },
          });
        });
      } else {
        this.syncTrickPiles(tricksWonUs, tricksWonThem);
      }
      return;
    }

    this.syncTrickPiles(tricksWonUs, tricksWonThem);

    // Add any newly played card with a smooth throw arc onto the wooden table!
    const existingIds = new Set(this.trickCards3D.map((x) => x.cardId));
    for (const play of currentTrick) {
      if (existingIds.has(play.card.id)) continue;
      const rel = (play.seat - viewerSeat + 4) % 4;
      this.spawnPlayedCard3D(rel, play.seat, play.card, contract, this.trickCards3D.length);
    }

    // Highlight trick winner card gently during trickPause
    for (const item of this.trickCards3D) {
      const isWin = winnerSeatPreview !== null && item.absSeat === winnerSeatPreview;
      item.mesh.position.y = item.baseY + (isWin ? 0.032 : 0);
      item.mesh.scale.setScalar(isWin ? 1.09 : 1);
    }
  }

  getSeatHandOrigin(rel) {
    if (rel === 0) return new THREE.Vector3(0, 0.88, 0.92);
    if (rel === 1) return new THREE.Vector3(1.12, 0.82, -0.05);
    if (rel === 2) return new THREE.Vector3(0, 0.82, -0.78);
    return new THREE.Vector3(-1.12, 0.82, 0.02);
  }

  spawnPlayedCard3D(rel, absSeat, card, contract, stackIndex) {
    const faceTex = makeCardFaceTexture(card, contract);
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      emissive: 0xffffff,
      emissiveMap: faceTex,
      emissiveIntensity: 0.24,
      roughness: 0.65,
      metalness: 0.0,
    });
    const backMat = new THREE.MeshStandardMaterial({ map: this.cardBackTex, roughness: 0.45 });
    const geo = new THREE.BoxGeometry(0.32, 0.008, 0.44);
    const mesh = new THREE.Mesh(geo, [edgeMat, edgeMat, faceMat, backMat, edgeMat, edgeMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const landingOffsets = [
      new THREE.Vector3(0.0, 0.602 + stackIndex * 0.011, 0.24), // rel 0 (bottom)
      new THREE.Vector3(0.34, 0.602 + stackIndex * 0.011, 0.02), // rel 1 (right)
      new THREE.Vector3(0.0, 0.602 + stackIndex * 0.011, -0.2), // rel 2 (top)
      new THREE.Vector3(-0.34, 0.602 + stackIndex * 0.011, 0.02), // rel 3 (left)
    ];

    const start = this.getSeatHandOrigin(rel);
    const end = landingOffsets[rel].clone();
    const targetRotX = 0.16; // Subtle ~9° tilt toward player for effortless readability!
    const targetRotY = (Math.random() - 0.5) * 0.14;

    mesh.position.copy(start);
    this.scene.add(mesh);

    const entry = { rel, cardId: card.id, mesh, baseY: end.y, absSeat };
    this.trickCards3D.push(entry);

    // Subtle character arm toss motion
    const char = this.characters[rel];
    if (char) {
      this.activeAnimations.push({
        elapsed: 0,
        duration: 0.32,
        update: (t) => {
          char.userData.rightArm.rotation.x = -Math.sin(t * Math.PI) * 0.55;
        },
        done: () => {
          char.userData.rightArm.rotation.x = 0;
        },
      });
    }

    this.activeAnimations.push({
      elapsed: 0,
      duration: 0.28,
      update: (t) => {
        const ease = 1 - Math.pow(1 - t, 3);
        mesh.position.lerpVectors(start, end, ease);
        mesh.position.y += Math.sin(t * Math.PI) * 0.19;
        mesh.rotation.x = ease * targetRotX;
        mesh.rotation.y = targetRotY + (1 - ease) * 0.8;
      },
      done: () => {
        mesh.position.copy(end);
        mesh.rotation.set(targetRotX, targetRotY, 0);
      },
    });
  }

  animateSip(rel, newLevel) {
    const glass = this.glasses[rel];
    if (!glass) return;
    const home = this.glassHomePositions[rel].clone();

    if (rel === 0) {
      // Lift your own glass toward the POV camera and tilt!
      const mouthTarget = new THREE.Vector3(0.32, 1.48, 1.42);
      this.activeAnimations.push({
        elapsed: 0,
        duration: 0.95,
        update: (t) => {
          if (t < 0.35) {
            const p = t / 0.35;
            glass.position.lerpVectors(home, mouthTarget, p);
            glass.rotation.z = p * 0.65;
          } else if (t < 0.65) {
            glass.position.copy(mouthTarget);
            glass.rotation.z = 0.65 + Math.sin(((t - 0.35) / 0.3) * Math.PI) * 0.22;
            if (glass.userData.level !== newLevel) {
              update3DGlassLevel(glass, newLevel);
            }
          } else {
            const p = (t - 0.65) / 0.35;
            glass.position.lerpVectors(mouthTarget, home, p);
            glass.rotation.z = (1 - p) * 0.65;
          }
        },
        done: () => {
          glass.position.copy(home);
          glass.rotation.set(0, 0, 0);
          update3DGlassLevel(glass, newLevel);
        },
      });
      return;
    }

    // Character picks up their 3D glass & tilts it to their mouth!
    const char = this.characters[rel];
    const mouthPositions = {
      1: new THREE.Vector3(1.22, 1.15, -0.05),
      2: new THREE.Vector3(-0.04, 1.15, -0.85),
      3: new THREE.Vector3(-1.22, 1.15, 0.02),
    };
    const mouthPos = mouthPositions[rel] || home.clone().add(new THREE.Vector3(0, 0.45, 0));

    this.activeAnimations.push({
      elapsed: 0,
      duration: 1.05,
      update: (t) => {
        if (t < 0.35) {
          const p = t / 0.35;
          glass.position.lerpVectors(home, mouthPos, p);
          glass.rotation.z = p * 0.7;
          if (char) char.userData.rightArm.rotation.x = -p * 0.85;
        } else if (t < 0.68) {
          glass.position.copy(mouthPos);
          glass.rotation.z = 0.78;
          if (char) char.userData.headGroup.rotation.x = -0.18;
          if (glass.userData.level !== newLevel) {
            update3DGlassLevel(glass, newLevel);
          }
        } else {
          const p = (t - 0.68) / 0.32;
          glass.position.lerpVectors(mouthPos, home, p);
          glass.rotation.z = (1 - p) * 0.78;
          if (char) {
            char.userData.rightArm.rotation.x = -(1 - p) * 0.85;
            char.userData.headGroup.rotation.x = -(1 - p) * 0.18;
          }
        }
      },
      done: () => {
        glass.position.copy(home);
        glass.rotation.set(0, 0, 0);
        if (char) {
          char.userData.rightArm.rotation.x = 0;
          char.userData.headGroup.rotation.x = 0;
        }
        update3DGlassLevel(glass, newLevel);
      },
    });
  }

  animateHighFive(ourTeamWon = true) {
    this.cameraMode = 'highfive';
    this.camTargetPos.set(0, 1.66, 1.72);
    this.camTargetLook.set(0, 1.12, -0.15);

    const sparkPoint = new THREE.Vector3(0, 1.18, ourTeamWon ? -0.1 : -0.02);
    let sparked = false;

    if (ourTeamWon) {
      // You (rel 0) + Partner (rel 2) lean forward & slap High-Five over center table!
      const partner = this.characters[2];
      const fpArm = this.playerRightArmFP;
      if (fpArm) fpArm.visible = true;

      this.activeAnimations.push({
        elapsed: 0,
        duration: 1.7,
        update: (t) => {
          const wave = Math.sin(Math.min(1, t / 0.7) * Math.PI);
          if (partner) {
            partner.userData.upperBody.rotation.x = wave * 0.42;
            partner.userData.rightArm.rotation.x = -wave * 1.65;
            partner.userData.rightArm.rotation.z = wave * 0.35;
          }
          if (fpArm) {
            fpArm.position.set(0.36 - wave * 0.32, 0.55 + wave * 0.62, 1.25 - wave * 1.28);
            fpArm.rotation.x = -0.35 - wave * 0.45;
          }
          if (t >= 0.33 && !sparked) {
            sparked = true;
            this.spawnSparkBurst(sparkPoint);
          }
        },
        done: () => {
          if (partner) {
            partner.userData.upperBody.rotation.x = 0;
            partner.userData.rightArm.rotation.set(0, 0, 0);
          }
          if (fpArm) fpArm.visible = false;
        },
      });
    } else {
      // Opponents (rel 1 & rel 3) lean across & slap High-Five!
      const rightP = this.characters[1];
      const leftP = this.characters[3];

      this.activeAnimations.push({
        elapsed: 0,
        duration: 1.7,
        update: (t) => {
          const wave = Math.sin(Math.min(1, t / 0.7) * Math.PI);
          if (rightP) {
            rightP.userData.upperBody.rotation.x = wave * 0.45;
            rightP.userData.rightArm.rotation.x = -wave * 1.55;
          }
          if (leftP) {
            leftP.userData.upperBody.rotation.x = wave * 0.45;
            leftP.userData.rightArm.rotation.x = -wave * 1.55;
          }
          if (t >= 0.33 && !sparked) {
            sparked = true;
            this.spawnSparkBurst(sparkPoint);
          }
        },
        done: () => {
          if (rightP) {
            rightP.userData.upperBody.rotation.x = 0;
            rightP.userData.rightArm.rotation.set(0, 0, 0);
          }
          if (leftP) {
            leftP.userData.upperBody.rotation.x = 0;
            leftP.userData.rightArm.rotation.set(0, 0, 0);
          }
        },
      });
    }
  }

  spawnSparkBurst(origin) {
    const geo = new THREE.OctahedronGeometry(0.032, 0);
    for (let i = 0; i < 20; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfef08a : 0xf59e0b,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin);
      const angle = (i / 20) * Math.PI * 2;
      const speed = 0.7 + Math.random() * 0.9;
      const vel = new THREE.Vector3(
        Math.cos(angle) * speed,
        0.5 + Math.random() * 0.8,
        Math.sin(angle) * speed
      );
      this.scene.add(mesh);
      this.particles.push({ mesh, vel, life: 0, maxLife: 0.75 });
    }
  }

  zoomToNotebook(roundHistory, scores, myTeam, meta = null) {
    this.updateNotebook(roundHistory, scores, myTeam, true, meta);
    this.cameraMode = 'notebook';

    // Aim squarely & higher onto the 3D notebook so it fills the upper 72% of phone & desktop screens!
    const isPortrait = this.camera.aspect < 0.85;
    if (isPortrait) {
      this.camTargetPos.set(-0.79, 1.22, 0.37);
      this.camTargetLook.set(-0.79, 0.565, 0.18);
    } else {
      this.camTargetPos.set(-0.78, 1.08, 0.34);
      this.camTargetLook.set(-0.78, 0.565, 0.15);
    }
    this.scribbleUntil = performance.now() + 1350;

    // Scorekeeper leans slightly over the notebook
    const writer = this.characters[3];
    if (writer) {
      this.activeAnimations.push({
        elapsed: 0,
        duration: 1.4,
        update: (t) => {
          const w = Math.sin(t * Math.PI);
          writer.userData.upperBody.rotation.x = w * 0.28;
          writer.userData.rightArm.rotation.x = -w * 0.5;
        },
        done: () => {
          writer.userData.upperBody.rotation.x = 0;
          writer.userData.rightArm.rotation.x = 0;
        },
      });
    }
  }

  resetCamera() {
    this.cameraMode = 'play';
    this.camYawTarget = 0;
    this.camTargetPos.copy(this.defaultCamPos);
    this.camTargetLook.copy(this.defaultCamLook);
  }

  resize() {
    if (!this.canvas || this.destroyed) return;
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    if (w === 0 || h === 0) return;

    const aspect = w / h;
    this.camera.aspect = aspect;

    // Responsive camera framing so mobile portrait & desktop BOTH clearly show all 4 seats + the 5th guy on the yellow chair!
    if (aspect < 0.85) {
      // Portrait phone: wider FOV + pulled back slightly so horizontal span covers table + 5th guy
      this.camera.fov = aspect < 0.6 ? 63 : 56;
      this.defaultCamPos.set(0.08, 2.28, 2.92);
      this.defaultCamLook.set(0.06, 0.72, -0.36);
    } else if (aspect < 1.2) {
      // Square / tablet / narrow window
      this.camera.fov = 52;
      this.defaultCamPos.set(0.04, 2.04, 2.42);
      this.defaultCamLook.set(0.04, 0.76, -0.32);
    } else {
      // Desktop widescreen
      this.camera.fov = 48;
      this.defaultCamPos.set(0, 1.86, 2.08);
      this.defaultCamLook.set(0, 0.78, -0.28);
    }

    if (this.cameraMode === 'play') {
      this.camTargetPos.copy(this.defaultCamPos);
      this.camTargetLook.copy(this.defaultCamLook);
    }

    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  animate() {
    if (this.destroyed) return;
    requestAnimationFrame(() => this.animate());

    const dt = Math.min(0.05, this.clock.getDelta());
    const now = performance.now();
    const tSec = now * 0.001;

    // Gentle idle breathing + natural eye blinking for table characters
    for (let rel = 1; rel <= 3; rel++) {
      const ch = this.characters[rel];
      if (!ch) continue;
      ch.userData.headGroup.rotation.y = Math.sin(tSec * 0.9 + rel * 2.1) * 0.07;
      ch.userData.upperBody.position.y = 0.49 + Math.sin(tSec * 1.7 + rel) * 0.006;

      ch.userData.blinkTimer -= dt;
      if (ch.userData.blinkTimer <= 0) {
        ch.userData.blinkTimer = 2.8 + Math.random() * 3.5;
      }
      if (ch.userData.eyesGroup) {
        ch.userData.eyesGroup.scale.y = ch.userData.blinkTimer < 0.12 ? 0.12 : 1;
      }
    }

    // 5th Guy on the Yellow Armchair: phone scrolling + slipper bonk flinch!
    if (this.fifthGuy) {
      const fg = this.fifthGuy.userData;
      if (now < this.fifthGuyFlinchUntil) {
        const rem = (this.fifthGuyFlinchUntil - now) / 1850;
        fg.upperBody.rotation.x = -0.34 - Math.sin(rem * Math.PI) * 0.15;
        fg.headGroup.rotation.x = -0.15;
        fg.headGroup.rotation.y = Math.sin(tSec * 18) * 0.32;
        fg.leftArm.rotation.x = -0.55;
        fg.rightArm.rotation.x = -0.65;
        if (fg.phoneGrp) fg.phoneGrp.position.y = 0.38;
      } else {
        fg.upperBody.rotation.x += (-0.18 - fg.upperBody.rotation.x) * 0.08;
        fg.headGroup.rotation.x += (0.34 - fg.headGroup.rotation.x) * 0.08;
        fg.headGroup.rotation.y += (Math.sin(tSec * 0.6) * 0.05 - fg.headGroup.rotation.y) * 0.08;
        // Subtle thumb-scrolling motion on phone
        fg.rightArm.rotation.x = 0.15 + Math.sin(tSec * 4.5) * 0.05;
        fg.leftArm.rotation.x += (0.15 - fg.leftArm.rotation.x) * 0.1;
        if (fg.phoneGrp) {
          fg.phoneGrp.position.y += (0.27 - fg.phoneGrp.position.y) * 0.1;
        }
      }
    }

    // Pen scribble animation on notebook when writing scores!
    if (this.penMesh) {
      if (now < this.scribbleUntil) {
        const s = (now % 400) / 400;
        this.penMesh.position.set(
          -0.76 + Math.sin(tSec * 22) * 0.055,
          0.635,
          0.16 + Math.cos(tSec * 14) * 0.02
        );
        this.penMesh.rotation.set(0.95, 0.3, Math.sin(s * Math.PI * 2) * 0.15);
      } else {
        this.penMesh.position.lerp(this.penHome, 0.12);
        this.penMesh.rotation.x += (0 - this.penMesh.rotation.x) * 0.12;
        this.penMesh.rotation.y += (-0.14 - this.penMesh.rotation.y) * 0.12;
        this.penMesh.rotation.z += (0 - this.penMesh.rotation.z) * 0.12;
      }
    }

    // Advance active animations
    for (let i = this.activeAnimations.length - 1; i >= 0; i--) {
      const a = this.activeAnimations[i];
      a.elapsed += dt;
      if (a.elapsed < 0) continue;
      const p = Math.min(1, a.elapsed / a.duration);
      a.update(p);
      if (p >= 1) {
        if (a.done) a.done();
        this.activeAnimations.splice(i, 1);
      }
    }

    // Advance spark burst particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      pt.vel.y -= 2.2 * dt;
      pt.mesh.rotation.x += 6 * dt;
      pt.mesh.rotation.y += 5 * dt;
      pt.mesh.material.opacity = Math.max(0, 1 - pt.life / pt.maxLife);
      if (pt.life >= pt.maxLife) {
        this.scene.remove(pt.mesh);
        pt.mesh.material.dispose();
        this.particles.splice(i, 1);
      }
    }

    // Advance rising 3D smoke wisps
    for (let i = this.smokeWisps.length - 1; i >= 0; i--) {
      const w = this.smokeWisps[i];
      w.life += dt;
      if (w.life < 0) {
        w.mesh.visible = false;
        continue;
      }
      w.mesh.visible = true;
      w.mesh.position.x += w.vx * dt;
      w.mesh.position.y += w.vy * dt;
      w.mesh.position.z += w.vz * dt;
      const p = w.life / w.maxLife;
      w.mesh.scale.setScalar(1 + p * 2.4);
      w.mesh.material.opacity = Math.max(0, 0.42 * (1 - p));
      if (w.life >= w.maxLife) {
        this.scene.remove(w.mesh);
        w.mesh.material.dispose();
        this.smokeWisps.splice(i, 1);
      }
    }

    // Smooth camera glide + horizontal look-around pan (touch/mouse drag left & right)
    const desiredPos = this.camTargetPos.clone();
    const desiredLook = this.camTargetLook.clone();
    if (this.cameraMode === 'play') {
      this.camYaw += (this.camYawTarget - this.camYaw) * Math.min(1, dt * 9);
      const yaw = this.camYaw;
      if (Math.abs(yaw) > 0.0005) {
        // Pan smoothly between Elena (left seat), Pesho (center), and Mimi + 5th guy (right seat)
        const dx = desiredLook.x - desiredPos.x;
        const dz = desiredLook.z - desiredPos.z;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        desiredLook.x = desiredPos.x + dx * cosY - dz * sinY;
        desiredLook.z = desiredPos.z + dx * sinY + dz * cosY;
        desiredPos.x -= sinY * 0.25;
      }
      desiredPos.x += this.pointerOffset.x * 0.08;
      desiredPos.y -= this.pointerOffset.y * 0.04;
    } else {
      this.camYawTarget = 0;
      this.camYaw += (0 - this.camYaw) * Math.min(1, dt * 8);
    }
    this.camera.position.lerp(desiredPos, Math.min(1, dt * 6.5));
    this.currentLook.lerp(desiredLook, Math.min(1, dt * 7.5));
    this.camera.lookAt(this.currentLook);

    this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    this.destroyed = true;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('click', this.handleCanvasClick);
    this.renderer.dispose();
  }
}
