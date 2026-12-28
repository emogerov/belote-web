import * as THREE from 'three';
import {
  AVATAR_OPTIONS,
  DEFAULT_USER_AVATAR,
  SUIT_SYMBOLS,
  SUIT_COLORS,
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

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = trump ? '#fffdf0' : '#fdfcf7';
  ctx.fillRect(0, 0, 256, 360);

  ctx.strokeStyle = trump ? '#eab308' : '#d6d1c4';
  ctx.lineWidth = trump ? 10 : 6;
  ctx.strokeRect(5, 5, 246, 350);

  const isRed = SUIT_COLORS[card.suit] === 'red';
  const color = isRed ? '#c92a2a' : '#181c24';
  const sym = SUIT_SYMBOLS[card.suit];

  ctx.fillStyle = color;
  ctx.font = '900 54px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(card.rank, 20, 18);
  ctx.font = '48px "Segoe UI", Arial, sans-serif';
  ctx.fillText(sym, 22, 74);

  // Center giant suit pip
  ctx.font = '132px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(sym, 128, 186);

  // Bottom-right upside-down corner
  ctx.save();
  ctx.translate(256, 360);
  ctx.rotate(Math.PI);
  ctx.font = '900 54px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(card.rank, 20, 18);
  ctx.font = '48px "Segoe UI", Arial, sans-serif';
  ctx.fillText(sym, 22, 74);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cardFaceCache.set(key, tex);
  return tex;
}

/* ==================== HANDWRITTEN NOTEBOOK CANVAS ==================== */
class ScoreNotebookCanvas {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 640;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.draw([], [0, 0], 0);
  }

  draw(roundHistory = [], scores = [0, 0], myTeam = 0, highlightLast = false) {
    const ctx = this.ctx;
    const W = 512;
    const H = 640;

    // Warm white paper sheet
    ctx.fillStyle = '#faf8f2';
    ctx.fillRect(0, 0, W, H);

    // Subtle paper lined grid
    ctx.strokeStyle = 'rgba(148, 178, 214, 0.32)';
    ctx.lineWidth = 1.5;
    for (let y = 80; y < H - 30; y += 44) {
      ctx.beginPath();
      ctx.moveTo(26, y);
      ctx.lineTo(W - 26, y);
      ctx.stroke();
    }

    // Classic Belote T-cross drawn in blue ballpoint pen!
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(40, 108);
    ctx.lineTo(W - 40, 104);
    ctx.moveTo(W / 2, 42);
    ctx.lineTo(W / 2 - 4, H - 56);
    ctx.stroke();

    // Column headers: "Ние" | "Вие"
    ctx.fillStyle = '#1e40af';
    ctx.font = 'italic 700 44px "Segoe Script", "Comic Sans MS", cursive, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Ние', W * 0.25, 86);
    ctx.fillText('Вие', W * 0.75, 86);

    const oppTeam = 1 - myTeam;
    const visibleRounds = (roundHistory || []).slice(-10);
    let y = 152;

    for (let i = 0; i < visibleRounds.length; i++) {
      const r = visibleRounds[i];
      const isLatest = i === visibleRounds.length - 1;
      const usAdd = r.awarded?.[myTeam] || 0;
      const themAdd = r.awarded?.[oppTeam] || 0;
      const usTot = r.scoresAfter?.[myTeam] ?? scores[myTeam];
      const themTot = r.scoresAfter?.[oppTeam] ?? scores[oppTeam];

      if (highlightLast && isLatest) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
        ctx.fillRect(34, y - 30, W - 68, 40);
      }

      ctx.fillStyle = isLatest ? '#1d4ed8' : '#1e3a8a';
      ctx.font = `${isLatest ? '700' : '600'} 30px "Segoe Script", "Comic Sans MS", cursive, sans-serif`;

      ctx.textAlign = 'center';
      ctx.fillText(usAdd > 0 ? `+${usAdd} → ${usTot}` : `— (${usTot})`, W * 0.25, y);
      ctx.fillText(themAdd > 0 ? `+${themAdd} → ${themTot}` : `— (${themTot})`, W * 0.75, y);

      // Tiny contract margin note
      ctx.fillStyle = '#475569';
      ctx.font = '600 18px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(CONTRACT_SHORT_BG[r.contract] || '', 26, y - 4);

      y += 44;
    }

    // Current bold total underlined at bottom
    const totalY = Math.min(H - 68, Math.max(y + 18, 220));
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(54, totalY - 34);
    ctx.lineTo(W - 54, totalY - 34);
    ctx.stroke();

    ctx.fillStyle = '#1e3a8a';
    ctx.font = '800 42px "Segoe Script", "Comic Sans MS", cursive, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${scores[myTeam]}`, W * 0.25, totalY + 6);
    ctx.fillText(`${scores[oppTeam]}`, W * 0.75, totalY + 6);

    // Metallic paperclip at bottom right (like Photo 2!)
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(W - 110, H - 52, 66, 22, 11);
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

/* ==================== 3D ARTICULATED CHARACTER BUILDER ==================== */
function buildCharacter3D(avatarCfg, cardBackTex) {
  const av = { ...DEFAULT_USER_AVATAR, ...(avatarCfg || {}) };
  const skinColor = lookupColor(AVATAR_OPTIONS.skins, av.skin, '#f6d5b8');
  const hairColor = lookupColor(AVATAR_OPTIONS.hairColors, av.hairColor, '#5c3a21');
  const outfitColor = lookupColor(AVATAR_OPTIONS.outfits, av.outfit, '#3b4238');

  const root = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.75 });
  const outfitMat = new THREE.MeshStandardMaterial({ color: outfitColor, roughness: 0.85 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e2026, roughness: 0.9 });

  // Seated lap/legs
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.34), pantsMat);
  hips.position.set(0, 0.44, 0.08);
  root.add(hips);

  // Upper body group (allows leaning forward for high-five or writing!)
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.52, 0);
  root.add(upperBody);

  // Torso (sweater/hoodie)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.56, 16), outfitMat);
  torso.position.set(0, 0.28, 0);
  torso.scale.set(1.15, 1, 0.78);
  torso.castShadow = true;
  upperBody.add(torso);

  // Hoodie collar/strings if black outfit
  if (av.outfit === 'black') {
    const hood = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.042, 8, 16), outfitMat);
    hood.rotation.x = Math.PI / 2;
    hood.position.set(0, 0.54, -0.02);
    upperBody.add(hood);
  }

  // Head group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.69, 0.02);
  upperBody.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.1, 12), skinMat);
  neck.position.y = -0.1;
  headGroup.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 20, 18), skinMat);
  head.scale.set(0.95, 1.06, 0.96);
  head.castShadow = true;
  headGroup.add(head);

  // Eyes & smile (facing +Z locally)
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2 });
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 10), eyeMat);
  leftEye.position.set(-0.056, 0.015, 0.148);
  const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 10), eyeMat);
  rightEye.position.set(0.056, 0.015, 0.148);
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.034, 0.007, 8, 12, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x9a3412 })
  );
  mouth.rotation.z = Math.PI;
  mouth.position.set(0, -0.052, 0.145);
  headGroup.add(leftEye, rightEye, mouth);

  // Hair styles
  if (av.hairStyle === 'short') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.172, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
    cap.position.y = 0.02;
    headGroup.add(cap);
  } else if (av.hairStyle === 'long') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    cap.position.y = 0.02;
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.36, 14, 1, false, Math.PI * 0.6, Math.PI * 1.8), hairMat);
    back.position.set(0, -0.13, -0.03);
    headGroup.add(cap, back);
  } else if (av.hairStyle === 'ponytail') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.174, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
    cap.position.y = 0.02;
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.28, 12), hairMat);
    tail.position.set(0, -0.06, -0.19);
    tail.rotation.x = -0.35;
    headGroup.add(cap, tail);
  } else if (av.hairStyle === 'curly') {
    const offsets = [
      [0, 0.15, 0], [-0.11, 0.12, 0.02], [0.11, 0.12, 0.02],
      [-0.14, 0.04, -0.04], [0.14, 0.04, -0.04], [0, 0.12, -0.11],
      [-0.08, 0.06, -0.13], [0.08, 0.06, -0.13],
    ];
    for (const [ox, oy, oz] of offsets) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 10), hairMat);
      puff.position.set(ox, oy, oz);
      headGroup.add(puff);
    }
  }

  // Accessories
  if (av.accessory === 'glasses' || av.accessory === 'shades') {
    const isShades = av.accessory === 'shades';
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3 });
    const lensMat = new THREE.MeshStandardMaterial({
      color: isShades ? 0x090d16 : 0xdbeafe,
      transparent: !isShades,
      opacity: isShades ? 0.95 : 0.35,
      roughness: 0.1,
    });
    const lLens = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.044, 0.012), lensMat);
    lLens.position.set(-0.056, 0.015, 0.165);
    const rLens = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.044, 0.012), lensMat);
    rLens.position.set(0.056, 0.015, 0.165);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, 0.01), frameMat);
    bridge.position.set(0, 0.02, 0.165);
    headGroup.add(lLens, rLens, bridge);
  } else if (av.accessory === 'cap') {
    const capMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.7 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.178, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), capMat);
    dome.position.y = 0.04;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 0.16), capMat);
    brim.position.set(0, 0.06, 0.17);
    brim.rotation.x = 0.15;
    headGroup.add(dome, brim);
  }

  // Articulated Left Arm (holds card fan)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.26, 0.46, 0.04);
  upperBody.add(leftArm);

  const lSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.38, 10), outfitMat);
  lSleeve.position.set(0.03, -0.14, 0.12);
  lSleeve.rotation.x = -0.95;
  lSleeve.rotation.z = 0.25;
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), skinMat);
  lHand.position.set(0.09, -0.24, 0.27);
  leftArm.add(lSleeve, lHand);

  // Fan of cards held in left hand
  const cardFan = new THREE.Group();
  cardFan.position.set(0.11, -0.18, 0.33);
  leftArm.add(cardFan);

  const fanCardGeo = new THREE.BoxGeometry(0.095, 0.135, 0.004);
  const fanCardMat = new THREE.MeshStandardMaterial({ map: cardBackTex, roughness: 0.4 });
  const fanCards = [];
  for (let i = 0; i < 8; i++) {
    const cm = new THREE.Mesh(fanCardGeo, fanCardMat);
    cardFan.add(cm);
    fanCards.push(cm);
  }

  // Articulated Right Arm (plays cards, lifts glass to drink, slaps high-five!)
  const rightArm = new THREE.Group();
  rightArm.position.set(0.26, 0.46, 0.04);
  upperBody.add(rightArm);

  const rSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.38, 10), outfitMat);
  rSleeve.position.set(-0.02, -0.14, 0.12);
  rSleeve.rotation.x = -0.95;
  rSleeve.rotation.z = -0.22;
  const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.054, 10, 10), skinMat);
  rHand.position.set(-0.07, -0.24, 0.28);
  rightArm.add(rSleeve, rHand);

  root.userData = {
    upperBody,
    headGroup,
    leftArm,
    rightArm,
    rHand,
    fanCards,
    baseRightRot: { x: 0, y: 0, z: 0 },
  };

  setCharacterCardCount(root, 5);
  return root;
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
  constructor(canvas) {
    this.canvas = canvas;
    this.destroyed = false;
    this.clock = new THREE.Clock();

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

    this.cardBackTex = makeCardBackTexture();
    this.notebook = new ScoreNotebookCanvas();
    this.characters = [null, null, null, null]; // indexed by relative seat 0..3 (1,2,3 are visible seated)
    this.glasses = [null, null, null, null]; // 3D glasses on table for rel 0..3
    this.glassHomePositions = [
      new THREE.Vector3(0.72, 0.562, 0.42), // rel 0 (You, front right like Photo 1/2!)
      new THREE.Vector3(0.84, 0.562, -0.18), // rel 1 (Right)
      new THREE.Vector3(-0.34, 0.562, -0.44), // rel 2 (Top / Partner)
      new THREE.Vector3(-0.76, 0.562, -0.28), // rel 3 (Left / Scorekeeper)
    ];

    this.trickCards3D = []; // { rel, cardId, mesh }
    this.activeAnimations = [];
    this.particles = [];
    this.playerRightArmFP = null; // First-person right arm for high-five!
    this.penMesh = null;
    this.penHome = new THREE.Vector3(-0.56, 0.57, 0.08);
    this.scribbleUntil = 0;

    this.buildLights();
    this.buildApartment();
    this.buildTableAndProps();
    this.buildFirstPersonArm();

    this.handleResize = this.resize.bind(this);
    this.handlePointerMove = (e) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      this.pointerOffset.x = nx;
      this.pointerOffset.y = ny;
    };
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });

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
      new THREE.BoxGeometry(2.3, 0.015, 1.7),
      new THREE.MeshStandardMaterial({ color: 0xc9c6be, roughness: 0.95 })
    );
    rug.position.set(1.85, 0.008, -2.25);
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
    doorGroup.position.set(-1.95, 0, -3.48);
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

    // 4) Warm 4-Drawer Wooden Dresser + TV + Frame (Back-center-right, Photo 2!)
    const dresser = new THREE.Group();
    dresser.position.set(0.75, 0, -3.15);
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

    // 5) Iconic Bright Mustard-Yellow POÄNG Wooden Armchair (Back-right, Photo 2!)
    const chair = new THREE.Group();
    chair.position.set(2.25, 0, -2.65);
    chair.rotation.y = -0.38;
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
    // Seat positions for rel 1 (right), 2 (top), 3 (left)
    const transforms = {
      1: { pos: [1.46, 0, -0.05], rotY: -Math.PI / 2 },
      2: { pos: [0, 0, -1.04], rotY: 0 },
      3: { pos: [-1.46, 0, 0.02], rotY: Math.PI / 2 },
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

  updateNotebook(roundHistory, scores, myTeam, highlightLast = false) {
    this.notebook.draw(roundHistory, scores, myTeam, highlightLast);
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

  syncTrickCards(currentTrick, viewerSeat, contract, winnerSeatPreview = null) {
    // Clear if trick was cleared
    if (!currentTrick || currentTrick.length === 0) {
      if (this.trickCards3D.length > 0) {
        const sweepTarget =
          winnerSeatPreview !== null
            ? this.getSeatHandOrigin((winnerSeatPreview - viewerSeat + 4) % 4)
            : new THREE.Vector3(0, 0.7, -0.8);
        for (const item of this.trickCards3D) {
          const startPos = item.mesh.position.clone();
          const mesh = item.mesh;
          this.activeAnimations.push({
            elapsed: 0,
            duration: 0.34,
            update: (t) => {
              mesh.position.lerpVectors(startPos, sweepTarget, t * t);
              mesh.position.y += Math.sin(t * Math.PI) * 0.14;
              mesh.scale.setScalar(1 - t * 0.5);
            },
            done: () => {
              this.scene.remove(mesh);
            },
          });
        }
        this.trickCards3D = [];
      }
      return;
    }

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
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf5f3ec });
    const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.35 });
    const backMat = new THREE.MeshStandardMaterial({ map: this.cardBackTex, roughness: 0.4 });
    const geo = new THREE.BoxGeometry(0.24, 0.006, 0.33);
    const mesh = new THREE.Mesh(geo, [edgeMat, edgeMat, faceMat, backMat, edgeMat, edgeMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const landingOffsets = [
      new THREE.Vector3(0.02, 0.568 + stackIndex * 0.008, 0.17), // rel 0 (bottom)
      new THREE.Vector3(0.26, 0.568 + stackIndex * 0.008, -0.02), // rel 1 (right)
      new THREE.Vector3(-0.02, 0.568 + stackIndex * 0.008, -0.17), // rel 2 (top)
      new THREE.Vector3(-0.24, 0.568 + stackIndex * 0.008, 0.03), // rel 3 (left)
    ];

    const start = this.getSeatHandOrigin(rel);
    const end = landingOffsets[rel].clone();
    const targetRotY = (Math.random() - 0.5) * 0.24;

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
        mesh.rotation.y = targetRotY + (1 - ease) * 0.8;
      },
      done: () => {
        mesh.position.copy(end);
        mesh.rotation.set(0, targetRotY, 0);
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

  zoomToNotebook(roundHistory, scores, myTeam) {
    this.updateNotebook(roundHistory, scores, myTeam, true);
    this.cameraMode = 'notebook';
    // Zoom right in toward the scorekeeper (rel 3) and the handwritten notebook on the left!
    this.camTargetPos.set(-0.62, 1.18, 0.74);
    this.camTargetLook.set(-0.78, 0.56, 0.1);
    this.scribbleUntil = performance.now() + 1400;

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
    this.camTargetPos.copy(this.defaultCamPos);
    this.camTargetLook.copy(this.defaultCamLook);
  }

  resize() {
    if (!this.canvas || this.destroyed) return;
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  animate() {
    if (this.destroyed) return;
    requestAnimationFrame(() => this.animate());

    const dt = Math.min(0.05, this.clock.getDelta());
    const now = performance.now();
    const tSec = now * 0.001;

    // Gentle idle breathing for characters
    for (let rel = 1; rel <= 3; rel++) {
      const ch = this.characters[rel];
      if (!ch) continue;
      ch.userData.headGroup.rotation.y = Math.sin(tSec * 0.9 + rel * 2.1) * 0.07;
      ch.userData.upperBody.position.y = 0.52 + Math.sin(tSec * 1.7 + rel) * 0.006;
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

    // Smooth camera glide + subtle parallax during normal play
    const desiredPos = this.camTargetPos.clone();
    if (this.cameraMode === 'play') {
      desiredPos.x += this.pointerOffset.x * 0.09;
      desiredPos.y -= this.pointerOffset.y * 0.04;
    }
    this.camera.position.lerp(desiredPos, Math.min(1, dt * 4.5));
    this.currentLook.lerp(this.camTargetLook, Math.min(1, dt * 5.2));
    this.camera.lookAt(this.currentLook);

    this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    this.destroyed = true;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.dispose();
  }
}
