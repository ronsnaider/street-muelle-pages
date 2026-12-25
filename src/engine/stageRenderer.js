/**
 * Renderizador de los 15 escenarios logisticos a 60 FPS en Canvas 960x540.
 * Usa los fondos ilustrados Manga (with parallax pan & atmosfera viva) + Camion dinamico.
 */
import { STAGES } from '../data/stages.js';
import { FIGHTERS } from '../data/characters.js';

const CROWD_SPRITE_LOADING = new Set();
function getCheerSprite(headImages, fighterId) {
  const sprites = headImages?._sprites;
  if (!sprites || !fighterId) return null;
  const existing = sprites[fighterId];
  if (existing) {
    return existing.complete && existing.naturalWidth >= 320 * 6 ? existing : null;
  }
  if (!CROWD_SPRITE_LOADING.has(fighterId) && typeof Image !== 'undefined') {
    CROWD_SPRITE_LOADING.add(fighterId);
    const img = new Image();
    img.src = `assets/sprites/${fighterId}.webp?v=111`;
    sprites[fighterId] = img;
  }
  return null;
}

const STAGE_IMAGES = {};
for (const { id } of STAGES) {
  const img = new Image();
  img.src = `assets/stages/${id}.jpg?v=71`;
  STAGE_IMAGES[id] = img;
}

export function ensureStageImageReady(stageId, timeoutMs = 10000) {
  const img = STAGE_IMAGES[stageId];
  if (!img) return Promise.resolve();
  if (img.complete && img.naturalWidth > 0) {
    return typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
  }
  return Promise.race([
    new Promise((resolve) => {
      let done = false;
      const fin = () => {
        if (done) return;
        done = true;
        img.removeEventListener('load', onLoad);
        img.removeEventListener('error', fin);
        resolve();
      };
      const onLoad = () => (typeof img.decode === 'function' ? img.decode().catch(() => {}).finally(fin) : fin());
      img.addEventListener('load', onLoad);
      img.addEventListener('error', fin);
      if (img.complete && img.naturalWidth === 0) {
        img.src = `assets/stages/${stageId}.jpg?v=71&retry=${Date.now()}`;
      }
    }),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

function drawAnimatedCrowdAndLife(ctx, stageId, W, H, t, px, impactPulse, koPulse, stageFx = null) {
  ctx.save();
  const excite = Math.min(1.8, 0.25 + impactPulse * 1.4 + koPulse * 1.6);
  const crowdShift = -px * 0.85;

  // Stage-specific animated mid-ground crowd (6 large real roster fighters: 2 left, 2 center, 2 right)
  const hasCrowd = stageId !== 'camion' && FIGHTERS.length >= 8;

  if (hasCrowd) {
    // 6 real roster fighters cheering in the background (excluding active P1/P2 combatants!)
    const seed = stageId.split('').reduce((a, ch) => a + ch.charCodeAt(0), 0);
    const activeSet = new Set(stageFx?.activeIds || []);
    const pool = FIGHTERS.filter((f) => !activeSet.has(f.id));
    const headImages = stageFx?.headImages || null;
    const xPositions = [
      78 + (seed % 14),
      184 + ((seed * 3) % 14),
      392 + (seed % 12),
      568 - (seed % 12),
      776 - ((seed * 2) % 14),
      882 - (seed % 14),
    ];
    const phases = [0.2, 1.3, 2.1, 2.9, 3.7, 4.5];

    for (let i = 0; i < 6; i++) {
      const fighter = pool[(seed + i * 3) % pool.length];
      if (!fighter) continue;
      const facing = i < 3 ? 1 : -1;
      const ph = phases[i];
      const bob = Math.abs(Math.sin(t * (3.6 + excite * 5.2) + ph)) * (4 + excite * 13);
      const sx = xPositions[i] + crowdShift;
      const sy = 476 - bob;
      const cheerScale = 0.78 * (fighter.physics?.bodyScale || 1);

      ctx.save();
      ctx.translate(sx, sy);

      // Ground contact shadow
      ctx.fillStyle = 'rgba(2, 6, 23, 0.50)';
      ctx.beginPath();
      ctx.ellipse(0, bob + 2, 34, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.scale(facing * cheerScale, cheerScale);
      ctx.globalAlpha = 0.92;

      const sheet = getCheerSprite(headImages, fighter.id);
      if (sheet) {
        const hasVictory = sheet.naturalWidth >= 320 * 19;
        const hasJump = sheet.naturalWidth >= 320 * 16;
        const cheerPulse = Math.sin(t * (5.2 + excite * 6.5) + ph);
        let col = 0; // POSE.IDLE
        if (excite > 0.65) {
          col = hasVictory ? 18 : hasJump ? 15 : 3; // POSE.VICTORY or POSE.JUMP/GUARD cheering (never punch!)
        } else if (cheerPulse > 0.45) {
          col = hasVictory && cheerPulse > 0.78 ? 18 : 3;
        }
        const dw = 320 * 0.80;
        const dh = 320 * 0.80;
        const dx = -140 * 0.80;
        const dy = -305 * 0.80;
        ctx.drawImage(sheet, col * 320, 0, 320, 320, dx, dy, dw, dh);
      } else {
        // Lightweight fallback with real character head & colors while sheet loads
        const colVest = fighter.colors?.vest || '#f97316';
        const colShirt = fighter.colors?.shirt || '#1e293b';
        ctx.fillStyle = fighter.colors?.pants || '#0f172a';
        ctx.fillRect(-16, -68, 12, 68);
        ctx.fillRect(4, -68, 12, 68);
        ctx.fillStyle = colShirt;
        ctx.beginPath();
        ctx.roundRect(-24, -140, 48, 76, 10);
        ctx.fill();
        ctx.fillStyle = colVest;
        ctx.beginPath();
        ctx.roundRect(-21, -134, 42, 54, 7);
        ctx.fill();
        const headImg = headImages?.[fighter.id];
        if (headImg && headImg.complete && headImg.naturalWidth > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(0, -166, 24, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(headImg, -26, -192, 52, 52);
          ctx.restore();
        }
      }
      ctx.restore();
    }
  } else if (stageId === 'camion') {
    // Passing highway road markers & rear-door wind ribbons
    ctx.fillStyle = 'rgba(254, 240, 138, 0.32)';
    for (let i = 0; i < 5; i++) {
      const mx = W - ((t * 620 + i * 210) % (W + 120));
      ctx.fillRect(mx, 392, 46, 5);
    }
  } else if (stageId === 'frigorifico') {
    // Swaying cold-storage PVC strip curtains & blinking -22°C digital thermometer!
    ctx.fillStyle = 'rgba(186, 230, 253, 0.14)';
    for (let i = 0; i < 6; i++) {
      const swayX = Math.sin(t * 2.4 + i * 0.7) * 8;
      ctx.fillRect(110 + i * 26 + crowdShift * 0.5 + swayX, 120, 18, 220);
    }
    ctx.fillStyle = Math.sin(t * 5) > 0 ? 'rgba(56, 189, 248, 0.65)' : 'rgba(56, 189, 248, 0.28)';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('-22°C', 760 + crowdShift * 0.5, 136);
  } else if (stageId === 'campa' || stageId === 'puerto' || stageId === 'carga_aerea' || stageId === 'muelle_lluvia') {
    // Distant passing cargo vehicle headlights / aviation beacon sweeping across horizon
    const sweepX = ((t * 115) % (W + 320)) - 160 + crowdShift * 0.5;
    const beam = ctx.createLinearGradient(sweepX, 240, sweepX + 180, 410);
    beam.addColorStop(0, 'rgba(254, 240, 138, 0.18)');
    beam.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(sweepX, 315);
    ctx.lineTo(sweepX + 190, 265);
    ctx.lineTo(sweepX + 190, 415);
    ctx.closePath();
    ctx.fill();
  } else if (stageId === 'monte') {
    // Soaring distant mountain birds silhouette
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const bx = ((t * (28 + i * 7) + i * 240) % (W + 140)) - 70 + crowdShift * 0.4;
      const by = 88 + i * 24 + Math.sin(t * 2.5 + i) * 10;
      const flap = Math.sin(t * 9 + i * 1.7) * 5;
      ctx.beginPath();
      ctx.moveTo(bx - 10, by + flap);
      ctx.quadraticCurveTo(bx - 4, by - 6, bx, by);
      ctx.quadraticCurveTo(bx + 4, by - 6, bx + 10, by + flap);
      ctx.stroke();
    }
  } else if (stageId === 'azotea' || stageId === 'pasarela' || stageId === 'techo_camion') {
    // Passing city helicopter / highway light trails in distant sky
    const hx = W - ((t * 95) % (W + 260)) + crowdShift * 0.4;
    const blink = Math.sin(t * 10) > 0.3 ? 0.75 : 0.15;
    ctx.fillStyle = `rgba(239, 68, 68, ${blink})`;
    ctx.beginPath();
    ctx.arc(hx, 92, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(56, 189, 248, ${blink * 0.6})`;
    ctx.beginPath();
    ctx.arc(hx + 16, 94, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dynamic swaying overhead spotlights reacting to heavy hits & Supers
  const sway = Math.sin(t * 1.7) * 26 + Math.sin(t * 22) * impactPulse * 18;
  for (const lx of [220, 740]) {
    const spotX = lx + crowdShift * 0.65;
    const grad = ctx.createLinearGradient(spotX, 0, spotX + sway, 460);
    const alpha = 0.055 + impactPulse * 0.08 + koPulse * 0.11;
    grad.addColorStop(0, `rgba(254, 249, 195, ${alpha})`);
    grad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(spotX - 16, 0);
    ctx.lineTo(spotX + 16, 0);
    ctx.lineTo(spotX + 135 + sway, 480);
    ctx.lineTo(spotX - 135 + sway, 480);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawStageForegroundParallax(ctx, stageId, W, H, t, px, impactPulse, koPulse, accentColor) {
  ctx.save();
  // Foreground Layer (Parallax 1.25x): subtle depth pillars/corner silhouettes + reactive floor sheen
  const fgShift = -px * 1.25;

  // Floor reactive bounce sheen on impact / Super / KO
  if (impactPulse > 0.04 || koPulse > 0.04) {
    const floorGlow = ctx.createLinearGradient(0, 445, 0, H);
    floorGlow.addColorStop(0, 'rgba(255, 255, 255, 0)');
    floorGlow.addColorStop(
      0.5,
      koPulse > 0.1
        ? `rgba(239, 68, 68, ${Math.min(0.32, koPulse * 0.34)})`
        : `rgba(250, 204, 21, ${Math.min(0.24, impactPulse * 0.25)})`
    );
    floorGlow.addColorStop(1, 'rgba(2, 6, 23, 0.22)');
    ctx.fillStyle = floorGlow;
    ctx.fillRect(-60, 445, W + 120, H - 415);
  }

  // Themed foreground depth-of-field architectural framing moving at 1.28x parallax (kept to frame edges for 100% arena readability!)
  const sway = Math.sin(t * 2.2) * (3 + impactPulse * 8);
  const industrial = ['almacen', 'pasillo_14', 'pasillo_16', 'tarimas', 'cintas', 'taller', 'plataforma'].includes(stageId);
  const cold = ['frigorifico', 'ring_siberia'].includes(stageId);
  const outdoorCargo = ['camion', 'techo_camion', 'campa', 'puerto', 'muelle_lluvia', 'carga_aerea'].includes(stageId);

  if (industrial) {
    // Foreground steel warehouse stanchions with yellow/black hazard stripes + overhead swaying cable
    ctx.globalAlpha = 0.56;
    for (const bx of [-42 + fgShift, W + 10 + fgShift]) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx, H - 108, 34, 140);
      ctx.fillStyle = '#facc15';
      for (let s = 0; s < 4; s++) {
        ctx.fillRect(bx + 3, H - 98 + s * 22, 28, 9);
      }
    }
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.52)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-60 + fgShift, -6);
    ctx.quadraticCurveTo(W * 0.5 + fgShift * 0.6, 26 + sway, W + 60 + fgShift, -6);
    ctx.stroke();
  } else if (cold) {
    // Frosted industrial pipe corners + drifting cold floor mist
    ctx.fillStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.fillRect(-52 + fgShift, H - 82, 42, 110);
    ctx.fillRect(W + 10 + fgShift, H - 82, 42, 110);
    const mist = ctx.createLinearGradient(0, H - 64, 0, H);
    mist.addColorStop(0, 'rgba(224, 242, 254, 0)');
    mist.addColorStop(1, 'rgba(224, 242, 254, 0.22)');
    ctx.fillStyle = mist;
    ctx.fillRect(-60, H - 64, W + 120, 84);
  } else if (outdoorCargo) {
    // Steel guard bollards & side rail silhouette
    ctx.fillStyle = 'rgba(15, 23, 42, 0.46)';
    for (const bx of [-24 + fgShift, W - 16 + fgShift]) {
      ctx.beginPath();
      ctx.roundRect(bx, H - 76, 40, 108, 12);
      ctx.fill();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.55)';
      ctx.fillRect(bx + 4, H - 60, 32, 8);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.46)';
    }
  } else if (stageId === 'monte') {
    // Soft foreground pine branch & foliage silhouette framing
    ctx.fillStyle = 'rgba(6, 78, 59, 0.44)';
    ctx.beginPath();
    ctx.ellipse(-18 + fgShift + sway * 0.5, H - 14, 78, 42, -0.25, 0, Math.PI * 2);
    ctx.ellipse(W + 18 + fgShift - sway * 0.5, H - 14, 78, 42, 0.25, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Office / Lounge / Reception / Rooftop glass balustrade edge framing
    ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
    ctx.fillRect(-48 + fgShift, H - 66, 76, 98);
    ctx.fillRect(W - 28 + fgShift, H - 66, 76, 98);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.26)';
    ctx.fillRect(-48 + fgShift, H - 66, 76, 4);
    ctx.fillRect(W - 28 + fgShift, H - 66, 76, 4);
  }

  // Ambient floor dust motes scrolling faster in foreground (Layer 3)
  ctx.fillStyle = accentColor || 'rgba(226, 232, 240, 0.14)';
  ctx.globalAlpha = 0.22;
  for (let i = 0; i < 6; i++) {
    const mx = ((i * 190 + t * (24 + i * 4) + fgShift * 1.4) % (W + 120) + (W + 120)) % (W + 120) - 60;
    const my = 472 + (i % 3) * 18 + Math.sin(t * 2 + i) * 4;
    ctx.beginPath();
    ctx.arc(mx, my, 2.2 + (i % 2) * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawIllustratedStage(ctx, stageId, img, W, H, t, px, shake, stageFx = null) {
  const impactPulse = Math.max(0, Math.min(1, stageFx?.impactPulse || (shake > 2 ? shake / 14 : 0)));
  const koPulse = Math.max(0, Math.min(1, stageFx?.koPulse || 0));

  // Layer 0 (Far backdrop with generous overscan so camera shake/zoom NEVER exposes black bars!)
  const padX = 56;
  const padY = 34;
  const drawW = 1040 + padX * 2;
  const drawH = 540 + padY * 2;
  const drawX = Math.max(-80 - padX, Math.min(-padX, -40 - padX - px * 0.55));
  ctx.drawImage(img, drawX, -padY, drawW, drawH);

  // Layer 1: Living mid-ground crowd, vehicles & reactive spotlights
  drawAnimatedCrowdAndLife(ctx, stageId, W, H, t, px, impactPulse, koPulse, stageFx);

  // Layer 2: Bespoke weather & atmosphere overlays for ALL 21 stages (0 empty stages!)
  ctx.save();
  if (stageId === 'oficina') {
    if (shake > 2 && Math.sin(t * 58) > 0.25) {
      ctx.fillStyle = 'rgba(2, 6, 23, 0.22)';
      ctx.fillRect(-60, -40, W + 120, H + 80);
    }
    // Floating office paper dust & monitor glow pulse
    ctx.fillStyle = 'rgba(186, 230, 253, 0.20)';
    for (let i = 0; i < 8; i++) {
      const mx = (120 + i * 105 + Math.sin(t * 0.7 + i) * 28 - px * 0.7 + W) % W;
      const my = 150 + ((t * 11 + i * 43) % 290);
      ctx.fillRect(mx, my, 3, 2);
    }
  } else if (stageId === 'almacen' || stageId === 'tarimas') {
    ctx.fillStyle = 'rgba(254, 240, 138, 0.26)';
    for (let i = 0; i < 12; i++) {
      const mx = (90 + i * 82 + Math.sin(t * 0.65 + i) * 35 - px * 0.8 + W) % W;
      const my = 160 + ((t * 14 + i * 47) % 300);
      ctx.beginPath();
      ctx.arc(mx, my, 1.8 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (stageId === 'recepcion') {
    const sheenX = ((t * 55) % (W + 300)) - 150;
    const grad = ctx.createLinearGradient(sheenX, 390, sheenX + 180, H);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-60, 390, W + 120, H - 350);
  } else if (stageId === 'camion') {
    const pulse = 0.05 + 0.045 * Math.sin(t * 22) * Math.sin(t * 7.3);
    ctx.fillStyle = `rgba(254, 240, 138, ${Math.max(0, pulse)})`;
    ctx.fillRect(-60, -40, W + 120, H * 0.45);
  } else if (stageId === 'campa' || stageId === 'carga_aerea' || stageId === 'puerto') {
    const pulse = 0.06 + 0.04 * Math.sin(t * 3.5);
    ctx.fillStyle = `rgba(251, 146, 60, ${pulse})`;
    ctx.fillRect(-60, -40, W + 120, H * 0.58);
  } else if (stageId === 'muelle_lluvia') {
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 32; i++) {
      const rx = ((i * 41 + t * 310 - px * 1.1) % (W + 120) + (W + 120)) % (W + 120) - 60;
      const ry = ((i * 67 + t * 620) % (H + 80)) - 40;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 14, ry + 34);
      ctx.stroke();
    }
    if (impactPulse > 0.65) {
      ctx.fillStyle = `rgba(224, 242, 254, ${(impactPulse - 0.65) * 0.35})`;
      ctx.fillRect(-60, -40, W + 120, H + 80);
    }
  } else if (stageId === 'techo_camion') {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 10; i++) {
      const sx = W - ((t * (540 + i * 70) + i * 190) % (W + 280));
      const sy = 80 + i * 38;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 120 + (i % 3) * 45, sy);
      ctx.stroke();
    }
  } else if (stageId === 'frigorifico' || stageId === 'ring_siberia') {
    // Blowing snow flurries & icy cold mist
    ctx.fillStyle = 'rgba(224, 242, 254, 0.34)';
    const flakes = stageId === 'ring_siberia' ? 24 : 16;
    for (let i = 0; i < flakes; i++) {
      const fx = ((65 * i + t * (stageId === 'ring_siberia' ? 75 : 22) + Math.sin(t * 1.1 + i * 1.7) * 28 - px * 0.9) % (W + 80) + (W + 80)) % (W + 80) - 40;
      const fy = 60 + ((t * (26 + (i % 3) * 10) + i * 51) % 420);
      ctx.beginPath();
      ctx.arc(fx, fy, 1.8 + (i % 3) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (stageId === 'cintas' || stageId === 'pasillo_14') {
    // Sweeping barcode scanner laser & ambient industrial glow
    const scanY = 170 + Math.sin(t * 2.2) * 75;
    ctx.strokeStyle = stageId === 'cintas' ? 'rgba(34, 197, 94, 0.24)' : 'rgba(239, 68, 68, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-40, scanY);
    ctx.lineTo(W + 40, scanY);
    ctx.stroke();
    ctx.fillStyle = stageId === 'cintas' ? 'rgba(34, 197, 94, 0.05)' : 'rgba(56, 189, 248, 0.06)';
    ctx.fillRect(-60, 140, W + 120, 220);
  } else if (stageId === 'azotea') {
    const beacon = Math.max(0, Math.sin(t * 4.2));
    if (beacon > 0.65) {
      ctx.fillStyle = `rgba(239, 68, 68, ${(beacon - 0.65) * 0.35})`;
      ctx.fillRect(-60, -40, W + 120, H * 0.52);
    }
  } else if (stageId === 'plataforma' || stageId === 'pasillo_16') {
    // Rising hydraulic steam puffs & amber forklift warning strobe
    const strobe = Math.max(0, Math.sin(t * 5.6));
    ctx.fillStyle = `rgba(250, 204, 21, ${strobe * 0.09})`;
    ctx.fillRect(-60, -40, W + 120, H * 0.45);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.16)';
    for (let i = 0; i < 8; i++) {
      const sx = (140 + i * 115 - px * 0.8 + W) % W;
      const sy = 440 - ((t * 36 + i * 55) % 190);
      ctx.beginPath();
      ctx.arc(sx + Math.sin(t * 2 + i) * 14, sy, 10 + (i % 3) * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (stageId === 'pasarela' || stageId === 'taller') {
    // Drifting welding sparks & amber industrial particles
    for (let i = 0; i < 14; i++) {
      const sx = ((95 * i + t * (45 + (i % 4) * 18) - px * 0.9) % (W + 60) + (W + 60)) % (W + 60) - 30;
      const sy = 140 + ((t * 48 + i * 63) % 330);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(251, 146, 60, 0.45)' : 'rgba(254, 240, 138, 0.38)';
      ctx.fillRect(sx, sy, 4, 2);
    }
    if (stageId === 'taller' && Math.sin(t * 19) > 0.92) {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.18)';
      ctx.fillRect(-60, -40, W + 120, H + 80);
    }
  } else if (stageId === 'lounge') {
    // Warm golden bokeh shimmer & celebratory floating champagne lights
    for (let i = 0; i < 12; i++) {
      const bx = (80 + i * 80 + Math.sin(t * 0.9 + i) * 24 - px * 0.75 + W) % W;
      const by = 460 - ((t * 18 + i * 44) % 360);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(250, 204, 21, 0.22)' : 'rgba(244, 114, 182, 0.18)';
      ctx.beginPath();
      ctx.arc(bx, by, 4 + (i % 3) * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (stageId === 'monte') {
    // Drifting golden autumn leaves & mountain breeze sunbeams
    for (let i = 0; i < 14; i++) {
      const lx = ((i * 88 + t * (62 + (i % 3) * 16) - px * 1.0) % (W + 80) + (W + 80)) % (W + 80) - 40;
      const ly = 70 + ((t * 32 + i * 53) % 390) + Math.sin(t * 4 + i) * 12;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(t * 3 + i);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(234, 179, 8, 0.48)' : 'rgba(234, 88, 12, 0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.5, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Subtle top HUD readability vignette
  const hudVig = ctx.createLinearGradient(0, -40, 0, 92);
  hudVig.addColorStop(0, 'rgba(2, 6, 23, 0.50)');
  hudVig.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = hudVig;
  ctx.fillRect(-60, -40, W + 120, 132);
  ctx.restore();
}

/**
 * True Foreground Z-Layer (Parallax 1.25x) drawn IN FRONT of fighters for authentic depth occlusion!
 */
export function drawStageForeground(ctx, stageId, time, cameraX, stageFx = null) {
  const W = 960;
  const H = 540;
  const px = cameraX * 0.55;
  const impactPulse = Math.max(0, Math.min(1, stageFx?.impactPulse || 0));
  const koPulse = Math.max(0, Math.min(1, stageFx?.koPulse || 0));
  drawStageForegroundParallax(ctx, stageId, W, H, time, px, impactPulse, koPulse, stageFx?.accentColor);

  // Foreground weather pass (in front of fighters!) for rainy/snowy/windy/autumn stages
  ctx.save();
  if (stageId === 'muelle_lluvia') {
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.24)';
    ctx.lineWidth = 2.0;
    for (let i = 0; i < 10; i++) {
      const rx = ((i * 107 + time * 440 - px * 1.35) % (W + 120) + (W + 120)) % (W + 120) - 60;
      const ry = ((i * 89 + time * 760) % (H + 80)) - 40;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 18, ry + 44);
      ctx.stroke();
    }
  } else if (stageId === 'ring_siberia' || stageId === 'frigorifico') {
    ctx.fillStyle = 'rgba(240, 249, 255, 0.32)';
    for (let i = 0; i < 8; i++) {
      const fx = ((i * 135 + time * 95 - px * 1.3) % (W + 80) + (W + 80)) % (W + 80) - 40;
      const fy = ((i * 77 + time * 55) % H);
      ctx.beginPath();
      ctx.arc(fx, fy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (stageId === 'monte') {
    ctx.fillStyle = 'rgba(234, 179, 8, 0.36)';
    for (let i = 0; i < 5; i++) {
      const lx = ((i * 210 + time * 95 - px * 1.3) % (W + 80) + (W + 80)) % (W + 80) - 40;
      const ly = 360 + ((i * 41 + time * 42) % 180);
      ctx.beginPath();
      ctx.ellipse(lx, ly, 7, 3, time * 4 + i, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawStage(ctx, stageId, time, cameraX, shakeAmt, stageFx = null) {
  const W = 960;
  const H = 540;
  // cameraX ranges roughly -60..+60 for multi-plane parallax
  const px = cameraX * 0.55;

  const img = STAGE_IMAGES[stageId];
  if (img && img.complete && img.naturalWidth > 0) {
    drawIllustratedStage(ctx, stageId, img, W, H, time, px, shakeAmt, stageFx);
    return;
  }

  switch (stageId) {
    case 'oficina':
    case 'recepcion':
    case 'frigorifico':
      drawOficina(ctx, W, H, time, px, shakeAmt);
      break;
    case 'almacen':
    case 'plataforma':
    case 'pasarela':
    case 'cintas':
    case 'taller':
      drawAlmacen(ctx, W, H, time, px, shakeAmt);
      break;
    case 'camion':
      drawCamion(ctx, W, H, time, px, shakeAmt);
      break;
    case 'campa':
    case 'muelle_lluvia':
    case 'techo_camion':
    case 'carga_aerea':
    case 'puerto':
    case 'azotea':
    default:
      drawCampa(ctx, W, H, time, px, shakeAmt);
      break;
  }
}

function drawOficina(ctx, W, H, t, px, shake) {
  const floorY = 458;

  // Wall background
  const wallGrad = ctx.createLinearGradient(0, 0, 0, floorY);
  wallGrad.addColorStop(0, '#1e293b');
  wallGrad.addColorStop(0.6, '#334155');
  wallGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, W, floorY);

  // Subtle wall paneling
  ctx.fillStyle = '#273549';
  for (let x = -40; x < W + 40; x += 120) {
    ctx.fillRect(x - px * 0.2, 60, 114, floorY - 60);
  }

  // Ceiling & flickering fluorescent lights
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, W, 52);
  const flicker = shake > 2 && Math.sin(t * 60) > 0.3 ? 0.35 : 1;
  for (const lx of [160, 480, 800]) {
    const x = lx - px * 0.15;
    ctx.fillStyle = `rgba(224, 242, 254, ${0.9 * flicker})`;
    ctx.fillRect(x - 75, 18, 150, 14);
    const beam = ctx.createLinearGradient(0, 32, 0, 290);
    beam.addColorStop(0, `rgba(186, 230, 253, ${0.18 * flicker})`);
    beam.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x - 75, 32);
    ctx.lineTo(x + 75, 32);
    ctx.lineTo(x + 145, 290);
    ctx.lineTo(x - 145, 290);
    ctx.closePath();
    ctx.fill();
  }

  // Panoramic Window in center
  const winX = 290 - px * 0.35;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(winX - 8, 72, 396, 206);
  const sky = ctx.createLinearGradient(0, 80, 0, 270);
  sky.addColorStop(0, '#020617');
  sky.addColorStop(0.55, '#1e3a8a');
  sky.addColorStop(1, '#fb923c');
  ctx.fillStyle = sky;
  ctx.fillRect(winX, 80, 380, 190);
  // Distant buildings silhouette outside window
  ctx.fillStyle = '#0f172a';
  const bHeights = [75, 110, 65, 130, 85, 95, 60, 115, 70];
  bHeights.forEach((bh, i) => {
    const bx = winX + i * 42;
    ctx.fillRect(bx, 270 - bh, 38, bh);
    ctx.fillStyle = '#fde047';
    for (let wy = 270 - bh + 10; wy < 258; wy += 16) {
      if ((i + wy) % 3 !== 0) ctx.fillRect(bx + 8, wy, 6, 6);
      if ((i + wy) % 2 === 0) ctx.fillRect(bx + 22, wy, 6, 6);
    }
    ctx.fillStyle = '#0f172a';
  });
  // Window mullions
  ctx.fillStyle = '#334155';
  ctx.fillRect(winX + 125, 80, 6, 190);
  ctx.fillRect(winX + 250, 80, 6, 190);
  ctx.fillRect(winX, 175, 380, 5);

  // Whiteboard (Left)
  const wbX = 36 - px * 0.4;
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(wbX - 5, 88, 224, 152);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(wbX, 93, 214, 142);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('MUELLE · RUTAS HOY', wbX + 12, 114);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(wbX + 16, 195);
  ctx.lineTo(wbX + 60, 165);
  ctx.lineTo(wbX + 110, 178);
  ctx.lineTo(wbX + 185, 128);
  ctx.stroke();
  // Sticky notes
  ctx.fillStyle = '#fde047';
  ctx.fillRect(wbX + 16, 126, 26, 24);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(wbX + 48, 128, 26, 24);
  ctx.fillStyle = '#fb7185';
  ctx.fillRect(wbX + 165, 190, 30, 26);

  // Logo Plaque above window
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(410 - px * 0.3, 46, 140, 24);
  ctx.fillStyle = '#ef4444';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('STREET MUELLE', 480 - px * 0.3, 63);
  ctx.textAlign = 'left';

  // Coffee corner & Printer (Right)
  const rX = 710 - px * 0.4;
  // Water cooler
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(rX + 150, 275, 42, 175);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(rX + 155, 215, 32, 58);
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.fillRect(rX + 160, 222, 8, 42);

  // Midground Desks with Monitors & Stacks of Papers
  for (const dx of [60, 360, 650]) {
    const x = dx - px * 0.65;
    // Desk body
    ctx.fillStyle = '#78350f';
    ctx.fillRect(x, 345, 210, 14);
    ctx.fillStyle = '#475569';
    ctx.fillRect(x + 12, 359, 14, 98);
    ctx.fillRect(x + 184, 359, 14, 98);
    ctx.fillStyle = '#334155';
    ctx.fillRect(x + 30, 359, 150, 62);

    // PC Monitor
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x + 65, 286, 76, 48);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(x + 69, 290, 68, 38);
    // Screen bar graph
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(x + 76, 310, 10, 14);
    ctx.fillRect(x + 92, 300, 10, 24);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(x + 108, 296, 10, 28);
    // Monitor stand
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x + 97, 334, 12, 11);

    // Paper stack / Albaranes
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x + 18, 322, 32, 23);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x + 18, 330, 32, 2);
    ctx.fillRect(x + 18, 337, 32, 2);
  }

  // Smoking Printer on right desk + rising steam on coffee
  const prX = 650 - px * 0.65 + 150;
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(prX, 315, 50, 30);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(prX + 6, 322, 6, 6);
  for (let s = 0; s < 3; s++) {
    const sy = 308 - ((t * 28 + s * 16) % 45);
    const sx = prX + 24 + Math.sin(t * 4 + s) * 8;
    ctx.fillStyle = `rgba(226, 232, 240, ${0.45 - (308 - sy) / 100})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 6 + s * 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tiled Office Floor with perspective lines
  const floorGrad = ctx.createLinearGradient(0, floorY, 0, H);
  floorGrad.addColorStop(0, '#334155');
  floorGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY, W, H - floorY);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 2;
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + i * 75 - px * 0.8, floorY);
    ctx.lineTo(W / 2 + i * 145 - px * 1.1, H);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, floorY + 26);
  ctx.lineTo(W, floorY + 26);
  ctx.moveTo(0, floorY + 56);
  ctx.lineTo(W, floorY + 56);
  ctx.stroke();
}

function drawAlmacen(ctx, W, H, t, px, shake) {
  const floorY = 458;

  // Warehouse deep background
  const bg = ctx.createLinearGradient(0, 0, 0, floorY);
  bg.addColorStop(0, '#09090b');
  bg.addColorStop(0.5, '#18181b');
  bg.addColorStop(1, '#27272a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, floorY);

  // Steel roof trusses
  ctx.strokeStyle = '#3f3f46';
  ctx.lineWidth = 4;
  for (let x = -60; x < W + 60; x += 120) {
    const rx = x - px * 0.25;
    ctx.beginPath();
    ctx.moveTo(rx, 0);
    ctx.lineTo(rx + 60, 48);
    ctx.lineTo(rx + 120, 0);
    ctx.stroke();
  }
  ctx.fillStyle = '#27272a';
  ctx.fillRect(0, 44, W, 12);

  // Hanging high-bay lamps + amber rotating beacons
  for (const lx of [190, 480, 770]) {
    const x = lx - px * 0.3;
    ctx.fillStyle = '#52525b';
    ctx.fillRect(x - 2, 0, 4, 56);
    ctx.fillStyle = '#71717a';
    ctx.beginPath();
    ctx.moveTo(x - 22, 56);
    ctx.lineTo(x + 22, 56);
    ctx.lineTo(x + 32, 74);
    ctx.lineTo(x - 32, 74);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(x - 18, 72, 36, 6);

    const cone = ctx.createLinearGradient(0, 76, 0, floorY);
    cone.addColorStop(0, 'rgba(254, 240, 138, 0.16)');
    cone.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(x - 30, 76);
    ctx.lineTo(x + 30, 76);
    ctx.lineTo(x + 150, floorY);
    ctx.lineTo(x - 150, floorY);
    ctx.closePath();
    ctx.fill();
  }

  // Towering Pallet Racks (Left & Right)
  const drawRack = (startX, levels) => {
    const x = startX - px * 0.55;
    const rackW = 240;
    // Orange vertical uprights
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(x, 80, 10, floorY - 80);
    ctx.fillRect(x + rackW - 10, 80, 10, floorY - 80);
    ctx.fillRect(x + rackW / 2 - 5, 80, 10, floorY - 80);

    for (let lvl = 0; lvl < levels; lvl++) {
      const beamY = 175 + lvl * 96;
      // Orange horizontal beam
      ctx.fillStyle = '#f97316';
      ctx.fillRect(x, beamY, rackW, 12);

      // Pallets & shrink-wrapped boxes on each bay
      for (const bx of [x + 16, x + rackW / 2 + 10]) {
        // Wooden pallet
        ctx.fillStyle = '#92400e';
        ctx.fillRect(bx, beamY - 12, 92, 12);
        // Boxes
        ctx.fillStyle = (lvl + bx) % 2 === 0 ? '#a16207' : '#b45309';
        ctx.fillRect(bx + 4, beamY - 68, 84, 56);
        // Shrink-wrap shine
        ctx.fillStyle = 'rgba(224, 242, 254, 0.22)';
        ctx.fillRect(bx + 4, beamY - 68, 84, 56);
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx + 4, beamY - 68, 84, 56);
        // Shipping label
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx + 12, beamY - 52, 20, 14);
      }
    }
  };
  drawRack(18, 3);
  drawRack(698, 3);

  // Center Back Wall Banner + Aisle Signs
  const cx = 480 - px * 0.4;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(cx - 120, 130, 240, 90);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 4;
  ctx.strokeRect(cx - 120, 130, 240, 90);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NAVE CENTRAL', cx, 174);
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('ZONA DE PICKING · PASILLO 4', cx, 202);
  ctx.textAlign = 'left';

  // Animated Background Forklift ("Torito") driving in back aisle
  const cycle = (t * 0.16) % 2;
  const dir = cycle < 1 ? 1 : -1;
  const fkX = (dir === 1 ? -110 + cycle * 1180 : 1070 - (cycle - 1) * 1180) - px * 0.45;
  const fkY = 398;
  ctx.save();
  ctx.translate(fkX, fkY);
  ctx.scale(dir, 1);
  // Forklift body
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(-38, -26, 62, 38);
  ctx.fillStyle = '#18181b';
  ctx.fillRect(-26, -64, 40, 38); // roll cage
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(-22, -60, 28, 22); // cab
  // Mast & pallet
  ctx.fillStyle = '#3f3f46';
  ctx.fillRect(22, -74, 8, 86);
  ctx.fillRect(30, 0, 34, 6);
  ctx.fillStyle = '#a16207';
  ctx.fillRect(32, -32, 32, 32);
  // Wheels
  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  ctx.arc(-22, 14, 12, 0, Math.PI * 2);
  ctx.arc(14, 14, 10, 0, Math.PI * 2);
  ctx.fill();
  // Flashing amber beacon
  const pulse = 0.5 + 0.5 * Math.sin(t * 14);
  ctx.fillStyle = `rgba(251, 146, 60, ${0.4 + pulse * 0.6})`;
  ctx.beginPath();
  ctx.arc(-6, -70, 7 + pulse * 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Concrete floor + Yellow safety line
  const fGrad = ctx.createLinearGradient(0, floorY, 0, H);
  fGrad.addColorStop(0, '#3f3f46');
  fGrad.addColorStop(1, '#18181b');
  ctx.fillStyle = fGrad;
  ctx.fillRect(0, floorY, W, H - floorY);

  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, floorY + 8, W, 6);
  ctx.fillStyle = '#18181b';
  for (let x = -40; x < W + 40; x += 36) {
    ctx.fillRect(x - px * 0.8, floorY + 8, 16, 6);
  }
}

function drawCamion(ctx, W, H, t, px, shake) {
  const floorY = 456;
  // Subtle road bounce inside speeding trailer
  const bounce = Math.sin(t * 24) * 1.4 + (shake > 1 ? Math.sin(t * 50) * 2 : 0);
  ctx.save();
  ctx.translate(0, bounce);

  // Trailer interior metal frame
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, -10, W, floorY + 12);

  // Corrugated steel ceiling ribs
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, W, 72);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  for (let y = 14; y < 72; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  // Trailer interior dome lights
  for (const lx of [240, 720]) {
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(lx - 28 - px * 0.2, 26, 56, 12);
    const glow = ctx.createRadialGradient(lx - px * 0.2, 32, 6, lx - px * 0.2, 32, 210);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.22)');
    glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, floorY);
  }

  // Ribbed left & right corrugated side walls (perspective)
  const drawWall = (isLeft) => {
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    if (isLeft) {
      ctx.moveTo(0, 0);
      ctx.lineTo(255 - px * 0.4, 88);
      ctx.lineTo(255 - px * 0.4, 385);
      ctx.lineTo(0, floorY);
    } else {
      ctx.moveTo(W, 0);
      ctx.lineTo(705 - px * 0.4, 88);
      ctx.lineTo(705 - px * 0.4, 385);
      ctx.lineTo(W, floorY);
    }
    ctx.closePath();
    ctx.fill();

    // Vertical ribs
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 5;
    for (let i = 1; i <= 5; i++) {
      const rx = isLeft ? i * 44 : W - i * 44;
      ctx.beginPath();
      ctx.moveTo(rx, i * 16);
      ctx.lineTo(rx, floorY - i * 13);
      ctx.stroke();
    }
  };
  drawWall(true);
  drawWall(false);

  // Center rear roll-up door opening showing speeding highway!
  const dLeft = 255 - px * 0.4;
  const dRight = 705 - px * 0.4;
  const dW = dRight - dLeft;
  const dTop = 88;
  const dBot = 385;

  // Highway night sky + horizon
  const sky = ctx.createLinearGradient(0, dTop, 0, dBot);
  sky.addColorStop(0, '#020617');
  sky.addColorStop(0.55, '#1e1b4b');
  sky.addColorStop(0.65, '#f97316');
  sky.addColorStop(0.67, '#18181b');
  sky.addColorStop(1, '#27272a');
  ctx.fillStyle = sky;
  ctx.fillRect(dLeft, dTop, dW, dBot - dTop);

  // Speeding asphalt road lines out the back door!
  ctx.save();
  ctx.beginPath();
  ctx.rect(dLeft, dTop, dW, dBot - dTop);
  ctx.clip();
  const roadHorizon = dTop + 175;
  ctx.fillStyle = '#09090b';
  ctx.fillRect(dLeft, roadHorizon, dW, dBot - roadHorizon);

  // Animated passing street lights & dashed center lines
  const speed = t * 8;
  for (let i = 0; i < 6; i++) {
    const p = (i / 6 + (speed % 1) / 6) % 1;
    const z = Math.pow(p, 2.2);
    const ly = roadHorizon + z * (dBot - roadHorizon);
    const lw = 4 + z * 10;
    const lh = 4 + z * 20;
    ctx.fillStyle = '#facc15';
    ctx.fillRect((dLeft + dRight) / 2 - lw / 2, ly, lw, lh);

    // Passing guardrail posts / streetlights
    const postXLeft = (dLeft + dRight) / 2 - 40 - z * 190;
    const postXRight = (dLeft + dRight) / 2 + 40 + z * 190;
    const lampY = roadHorizon - 15 - z * 75;
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(postXLeft, lampY, 2 + z * 5, 0, Math.PI * 2);
    ctx.arc(postXRight, lampY, 2 + z * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Half-rolled metal shutter door at top of opening
  ctx.fillStyle = '#64748b';
  ctx.fillRect(dLeft, dTop, dW, 56);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  for (let sy = dTop + 10; sy < dTop + 56; sy += 12) {
    ctx.beginPath();
    ctx.moveTo(dLeft, sy);
    ctx.lineTo(dRight, sy);
    ctx.stroke();
  }
  ctx.restore();

  // Door frame & swaying ratchet straps
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 8;
  ctx.strokeRect(dLeft, dTop, dW, dBot - dTop);

  // Cargo boxes & strapped pallets on left & right trailer corners
  const drawCargo = (cx, isRight) => {
    ctx.fillStyle = '#92400e';
    ctx.fillRect(cx, 355, 118, 95);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(cx + 8, 285, 86, 70);
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx, 355, 118, 95);
    ctx.strokeRect(cx + 8, 285, 86, 70);
    // Blue cargo strap swaying slightly
    const sway = Math.sin(t * 5 + (isRight ? 2 : 0)) * 4;
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx + 50, 72);
    ctx.quadraticCurveTo(cx + 50 + sway, 200, cx + 50, 355);
    ctx.stroke();
  };
  drawCargo(22 - px * 0.7, false);
  drawCargo(820 - px * 0.7, true);

  // Wooden slatted trailer floor
  const flGrad = ctx.createLinearGradient(0, floorY, 0, H);
  flGrad.addColorStop(0, '#573b26');
  flGrad.addColorStop(1, '#291c12');
  ctx.fillStyle = flGrad;
  ctx.fillRect(0, floorY, W, H - floorY + 12);

  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2;
  for (let i = -7; i <= 7; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + i * 62 - px * 0.5, floorY);
    ctx.lineTo(W / 2 + i * 118 - px * 0.9, H + 10);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCampa(ctx, W, H, t, px, shake) {
  const floorY = 460;

  // Dramatic Sunset Sky
  const sky = ctx.createLinearGradient(0, 0, 0, 350);
  sky.addColorStop(0, '#1e1b4b');
  sky.addColorStop(0.45, '#581c87');
  sky.addColorStop(0.82, '#ea580c');
  sky.addColorStop(1, '#facc15');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, floorY);

  // Glowing sunset sun
  ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
  ctx.beginPath();
  ctx.arc(480 - px * 0.2, 235, 86, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(480 - px * 0.2, 235, 58, 0, Math.PI * 2);
  ctx.fill();

  // Floodlight towers
  for (const fx of [130, 830]) {
    const x = fx - px * 0.3;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x - 5, 45, 10, 290);
    ctx.fillRect(x - 30, 38, 60, 16);
    for (let lx = -20; lx <= 20; lx += 20) {
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(x + lx, 46, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    const beam = ctx.createLinearGradient(0, 50, 0, floorY);
    beam.addColorStop(0, 'rgba(254, 249, 195, 0.16)');
    beam.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x - 28, 54);
    ctx.lineTo(x + 28, 54);
    ctx.lineTo(x + 170, floorY);
    ctx.lineTo(x - 170, floorY);
    ctx.closePath();
    ctx.fill();
  }

  // Warehouse Exterior Dock Wall & Numbered Bays
  const dockX = -40 - px * 0.45;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(dockX, 210, W + 80, floorY - 210);
  // Roof stripe
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(dockX, 210, W + 80, 14);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('STREET MUELLE · MUELLES DE CARGA', 330 - px * 0.45, 244);

  for (let i = 0; i < 6; i++) {
    const bx = 55 + i * 150 - px * 0.45;
    // Bay door
    ctx.fillStyle = '#334155';
    ctx.fillRect(bx, 278, 96, 142);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    for (let y = 292; y < 420; y += 16) {
      ctx.beginPath();
      ctx.moveTo(bx, y);
      ctx.lineTo(bx + 96, y);
      ctx.stroke();
    }
    // Dock number
    ctx.fillStyle = '#facc15';
    ctx.fillRect(bx + 32, 254, 32, 20);
    ctx.fillStyle = '#09090b';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`0${i + 1}`, bx + 48, 269);
    ctx.textAlign = 'left';
    // Dock rubber bumpers
    ctx.fillStyle = '#09090b';
    ctx.fillRect(bx - 6, 405, 10, 26);
    ctx.fillRect(bx + 92, 405, 10, 26);
  }

  // Two Parked Trailers at dock bays with blinking hazard lights
  const blink = Math.sin(t * 7) > 0;
  for (const [tx, col] of [[32, '#e2e8f0'], [735, '#cbd5e1']]) {
    const x = tx - px * 0.6;
    ctx.fillStyle = col;
    ctx.fillRect(x, 290, 195, 118);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(x, 330, 195, 20);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('MUELLE', x + 68, 318);
    // Undercarriage & wheels
    ctx.fillStyle = '#09090b';
    ctx.fillRect(x + 15, 408, 165, 16);
    ctx.beginPath();
    ctx.arc(x + 42, 434, 16, 0, Math.PI * 2);
    ctx.arc(x + 82, 434, 16, 0, Math.PI * 2);
    ctx.arc(x + 158, 434, 16, 0, Math.PI * 2);
    ctx.fill();
    if (blink) {
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(x + 12, 396, 6, 0, Math.PI * 2);
      ctx.arc(x + 183, 396, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Asphalt Yard Floor + Parking Bay Lines
  const aGrad = ctx.createLinearGradient(0, floorY, 0, H);
  aGrad.addColorStop(0, '#27272a');
  aGrad.addColorStop(1, '#09090b');
  ctx.fillStyle = aGrad;
  ctx.fillRect(0, floorY, W, H - floorY);

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
  ctx.lineWidth = 4;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + i * 110 - px * 0.7, floorY);
    ctx.lineTo(W / 2 + i * 195 - px * 1.0, H);
    ctx.stroke();
  }

  // Orange reflective traffic cones
  for (const cx of [52, 908]) {
    const x = cx - px * 0.9;
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(x - 14, floorY + 28);
    ctx.lineTo(x + 14, floorY + 28);
    ctx.lineTo(x + 5, floorY - 14);
    ctx.lineTo(x - 5, floorY - 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x - 8, floorY + 2, 16, 8);
  }
}
