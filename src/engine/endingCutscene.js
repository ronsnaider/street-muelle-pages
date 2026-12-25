/**
 * Motor de Cinemáticas Finales Animadas (60 FPS en Canvas 960x540).
 * Reproduce en vivo con los muñecos reales:
 *  - Fase 1 (0.0s - 2.3s): Ron recibe el golpe final y va cayendo poco a poco en cámara lenta.
 *  - Fase 2 (2.3s - 5.4s): El campeón camina hacia Ron y ejecuta en vivo su gag / acción final.
 *  - Fase 3 (5.4s+): Pose de victoria, fuegos artificiales y efectos continuos sobre Ron derrotado.
 */
import { FIGHTER_MAP } from '../data/characters.js';
import { drawStage, ensureStageImageReady } from './stageRenderer.js';
import { drawFighter } from './fighterRenderer.js';
import { soundEngine } from '../audio/soundEngine.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutBack(x) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export class EndingCutscenePlayer {
  constructor(canvas, headImages, ensureSpritesReadyFn) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.headImages = headImages;
    this.ensureSpritesReadyFn = ensureSpritesReadyFn;
    this.rafId = null;
    this.running = false;
    this.mode = 'character'; // 'character' | 'apoteosico'
    this.winner = null;
    this.stageId = 'campa';
    this.elapsed = 0;
    this.lastTs = 0;
    this.phaseTriggered = { koSfx: false, actionSfx: false, winVoice: false };
    this.onPhaseText = null;
    this.onModeChange = null;
    this.autoAdvance = true;
    this.transitioningToPoster = false;
    this.transitionStart = 0;
    this._finaleIntroFade = 0;
    this.posterImg = new Image();
    this.posterImg.src = 'assets/ending/cena_final.jpg';
  }

  _ensurePosterReady(timeoutMs = 2500) {
    const img = this.posterImg;
    if (!img) return Promise.resolve();
    if (img.complete && img.naturalWidth > 0) {
      return typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
    }
    return Promise.race([
      new Promise((resolve) => {
        const done = () => {
          img.removeEventListener('load', onLoad);
          img.removeEventListener('error', onErr);
          resolve();
        };
        const onLoad = () => {
          if (typeof img.decode === 'function') {
            img.decode().catch(() => {}).finally(done);
          } else {
            done();
          }
        };
        const onErr = () => done();
        img.addEventListener('load', onLoad);
        img.addEventListener('error', onErr);
      }),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  async start(
    winnerConfig,
    { onPhaseText, onModeChange, mode = 'character', autoAdvance = true, keepMusic = false } = {}
  ) {
    this.stop();
    this.mode = mode;
    this.autoAdvance = Boolean(autoAdvance);
    this.winner = winnerConfig || FIGHTER_MAP.zurita;
    this.stageId = this.winner.homeStage || 'campa';
    this.onPhaseText = onPhaseText || null;
    this.onModeChange = onModeChange || null;
    this.elapsed = 0;
    this.transitioningToPoster = false;
    this.transitionStart = 0;
    this._finaleIntroFade = 0;
    this.phaseTriggered = { koSfx: false, actionSfx: false, winVoice: false };

    const needPosterGroup = this.autoAdvance || mode === 'apoteosico';
    const jobs = [
      ensureStageImageReady(this.stageId),
    ];
    if (needPosterGroup) {
      jobs.push(ensureStageImageReady('campa'), this._ensurePosterReady());
    }
    if (this.ensureSpritesReadyFn) {
      const neededIds = needPosterGroup
        ? [this.winner.id, 'zurita', 'palmero', 'mario', 'carmen', 'ron']
        : [this.winner.id, 'ron'];
      jobs.push(this.ensureSpritesReadyFn(neededIds));
    }
    await Promise.all(jobs);

    this.running = true;
    this.lastTs = performance.now();
    soundEngine.setTempoMultiplier(1.0);
    soundEngine._duckMusic(false);
    if (!keepMusic) {
      soundEngine.playMusic('victory');
    }

    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.lastTs) / 1000);
      this.lastTs = now;
      this.elapsed += dt;
      if (this.mode === 'apoteosico') {
        this.renderGrandFinaleFrame(this.elapsed);
      } else {
        if (this.autoAdvance && !this.transitioningToPoster) {
          const voiceBusy = typeof soundEngine.isVoicePlaying === 'function' && soundEngine.isVoicePlaying();
          if ((this.elapsed >= 8.8 && !voiceBusy) || this.elapsed >= 12.2) {
            this.transitioningToPoster = true;
            this.transitionStart = this.elapsed;
          }
        }
        if (this.transitioningToPoster && this.elapsed - this.transitionStart >= 0.85) {
          this.transitioningToPoster = false;
          this.mode = 'apoteosico';
          this.elapsed = 0;
          this._finaleIntroFade = 0.65;
          if (this.onModeChange) this.onModeChange('apoteosico');
          this.renderGrandFinaleFrame(0);
        } else {
          this.renderFrame(this.elapsed);
        }
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  replay({ forceFromStart = false } = {}) {
    if (!this.winner) return;
    const nextMode = forceFromStart ? 'character' : this.mode;
    this.start(this.winner, {
      onPhaseText: this.onPhaseText,
      onModeChange: this.onModeChange,
      mode: nextMode,
      autoAdvance: this.autoAdvance,
      keepMusic: false,
    });
  }

  stop() {
    this.running = false;
    this.transitioningToPoster = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  renderFrame(t) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const floorY = 468;
    const wCfg = this.winner;
    const ronCfg = FIGHTER_MAP.ron;
    const slides = wCfg.ending?.slides || [];

    // Update subtitle phase callback
    if (this.onPhaseText) {
      if (t < 2.2) {
        this.onPhaseText(
          `💥 ¡RON CAE DERROTADO EN CÁMARA LENTA!`,
          slides[0] || `${wCfg.name} derrota finalmente a Ron.`
        );
      } else if (t < 5.4) {
        this.onPhaseText(
          `🎬 ${wCfg.ending?.headline || wCfg.name}`,
          slides[0] || ''
        );
      } else {
        this.onPhaseText(
          `👑 ${wCfg.ending?.headline || '¡CAMPEÓN SUPREMO!'}`,
          slides[1] || slides[0] || ''
        );
      }
    }

    // Camera shake during Ron's heavy fall and during the signature gag impact
    let shake = 0;
    if (t >= 1.55 && t <= 2.05) {
      shake = (1 - (t - 1.55) / 0.5) * 14;
    } else if (t >= 3.55 && t <= 4.1) {
      shake = (1 - (t - 3.55) / 0.55) * 12;
    }

    ctx.save();
    if (shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }

    // 1. Stage Backdrop (correct 5-argument drawStage signature!)
    drawStage(ctx, this.stageId, t, 0, shake);

    // Dramatic slow-mo vignette during Phase 1 (Ron falling)
    if (t < 2.2) {
      const slowPulse = 0.22 + 0.12 * Math.sin(t * 14);
      ctx.fillStyle = `rgba(127, 29, 29, ${slowPulse})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Compute Ron's state & position (slow-motion stagger -> fall -> flat KO on ground)
    const ronX = 610;
    let ronY = floorY;
    let ronState = 'hit';
    let ronProgress = 0.5;

    if (t < 1.55) {
      // Slow-motion stagger backwards with sparks
      const p = t / 1.55;
      ronState = 'hit';
      ronProgress = (t * 2.2) % 1;
      ronY = floorY - Math.sin(p * Math.PI) * 28;
    } else if (t < 2.15) {
      if (!this.phaseTriggered.koSfx) {
        this.phaseTriggered.koSfx = true;
        soundEngine.playHit('heavy');
      }
      ronState = 'knockdown';
      ronProgress = clamp((t - 1.55) / 0.6, 0, 1);
      ronY = floorY;
    } else {
      ronState = 'ko';
      ronProgress = 1;
      ronY = floorY;
    }

    // 3. Compute Champion's state & position
    let champX = 250;
    let champY = floorY;
    let champState = 'idle';
    let champProgress = 0;
    let champFacing = 1;

    if (t < 2.1) {
      champX = 240;
      champState = t < 0.7 ? 'punch' : 'idle';
      champProgress = clamp(t / 0.7, 0, 1);
    } else if (t < 3.25) {
      // Walk up to fallen Ron
      const walkP = clamp((t - 2.1) / 1.15, 0, 1);
      champX = 240 + walkP * 205; // Walks from 240 to 445 (right next to Ron at 610)
      champState = 'walk';
      champProgress = walkP;
    } else if (t < 4.55) {
      // Execute signature action / special right next to Ron
      if (!this.phaseTriggered.actionSfx) {
        this.phaseTriggered.actionSfx = true;
        const themeMap = {
          projectile_fire: 'fire', laser_beam: 'laser', pellet_shot: 'shotgun',
          cable_throw: 'electric', pallet_charge: 'electric', boomerang_wrench: 'metal',
          car_filter: 'metal', rollo_fleje: 'metal', sonic_boom: 'wind', tornado_spin: 'wind',
          euro_pallet: 'impact', floor_pallet: 'impact', boxing_glove: 'impact', shoryuken: 'impact',
        };
        soundEngine.playSpecial(false, themeMap[wCfg.special?.type] || 'magic');
        soundEngine.playFighterVoice(wCfg, 'special');
      }
      champX = 445;
      champState = 'special';
      champProgress = clamp((t - 3.25) / 1.3, 0, 1);
    } else {
      // Victory celebration pose!
      if (!this.phaseTriggered.winVoice) {
        this.phaseTriggered.winVoice = true;
        soundEngine.playFighterVoice(wCfg, 'win');
      }
      champX = 445;
      champState = 'victory';
      champProgress = (t - 4.55) % 1;
    }

    // Draw Ron first so champion and props layer cleanly over fallen Ron
    const ronDummy = {
      config: ronCfg,
      x: t < 1.55 ? 545 + (t / 1.55) * 65 : ronX,
      y: ronY,
      vx: 0,
      vy: 0,
      facing: -1,
      state: ronState,
      stateProgress: ronProgress,
      altPalette: wCfg.id === 'ron',
      superFlash: 0,
    };
    drawFighter(ctx, ronDummy, this.headImages, t, floorY);

    // Slow-motion impact rings & dust cloud when Ron hits the floor
    if (t < 2.2) {
      this.drawRonSlowMoFallEffects(ctx, ronDummy.x, floorY, t);
    }

    // Draw Champion Fighter
    const champDummy = {
      config: wCfg,
      x: champX,
      y: champY,
      vx: champState === 'walk' ? 3.5 : 0,
      vy: 0,
      facing: champFacing,
      state: champState,
      stateProgress: champProgress,
      isMirrorTint: false,
      superFlash: champState === 'special' ? 0.3 : 0,
    };
    drawFighter(ctx, champDummy, this.headImages, t, floorY);

    // 4. Draw Character-Specific Animated Gag over Ron (t >= 3.25s)
    if (t >= 3.25) {
      const gagTime = t - 3.25;
      this.drawCharacterGag(ctx, wCfg.id, champX, ronX, floorY, gagTime, t);
    }

    // 5. Phase 3 Victory Confetti & Fireworks (t >= 4.6s)
    if (t >= 4.6) {
      this.drawVictoryCelebration(ctx, W, H, t - 4.6);
    }

    // Top-left Cinematic Banner inside Canvas
    this.drawCinematicBanner(ctx, wCfg, t);

    // Smooth golden crossfade into Group Dinner Photo (Grand Finale)
    if (this.transitioningToPoster) {
      const trP = clamp((t - this.transitionStart) / 0.85, 0, 1);
      const glow = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * 0.72);
      glow.addColorStop(0, `rgba(254, 240, 138, ${Math.min(0.95, trP * 1.1)})`);
      glow.addColorStop(1, `rgba(9, 13, 22, ${trP * 0.88})`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();
  }

  drawRonSlowMoFallEffects(ctx, rx, floorY, t) {
    ctx.save();
    if (t < 1.55) {
      // Dramatic hit sparks flying off Ron in slow motion
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + t * 5;
        const rad = 28 + ((t * 90 + i * 19) % 65);
        const sx = rx + Math.cos(ang) * rad;
        const sy = floorY - 120 + Math.sin(ang) * (rad * 0.6);
        ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#ef4444';
        ctx.beginPath();
        ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // "K.O.!" slow-motion banner flash
      ctx.font = 'italic 900 44px "Arial Black", Impact, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#991b1b';
      ctx.lineWidth = 6;
      ctx.strokeText('¡K.O. DEFINITIVO!', 480, 108);
      ctx.fillText('¡K.O. DEFINITIVO!', 480, 108);
    } else {
      // Dust puffs as Ron slams onto the ground
      const p = clamp((t - 1.55) / 0.65, 0, 1);
      for (let i = -3; i <= 3; i++) {
        const dx = rx + i * 28 * (0.4 + p);
        const dy = floorY - 8 - Math.abs(i) * 4 - p * 18;
        ctx.fillStyle = `rgba(203, 213, 225, ${0.75 * (1 - p)})`;
        ctx.beginPath();
        ctx.arc(dx, dy, 16 + (1 - p) * 12, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawCharacterGag(ctx, id, champX, ronX, floorY, gt, t) {
    const slamP = clamp(gt / 0.45, 0, 1);
    const scaleIn = easeOutBack(slamP);
    const ronHeadX = ronX - 38;
    const ronHeadY = floorY - 36;
    const ronBodyX = ronX + 10;
    const ronBodyY = floorY - 32;

    ctx.save();

    switch (id) {
      case 'zurita': {
        // 1. Zurita holds up his giant clipboard (tabla de albaranes)
        ctx.save();
        ctx.translate(champX + 54, floorY - 155 + Math.sin(t * 6) * 4);
        ctx.rotate(-0.15);
        ctx.fillStyle = '#92400e';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 3;
        ctx.fillRect(-26, -36, 52, 68);
        ctx.strokeRect(-26, -36, 52, 68);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-20, -26, 40, 52);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-12, -40, 24, 9);
        ctx.fillStyle = '#16a34a';
        ctx.font = 'bold 10px "Arial Black", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ALBARÁN', 0, -8);
        ctx.fillText('OK ✓', 0, 10);
        ctx.restore();

        // 2. Giant stamp slams down onto Ron's forehead, leaving a huge red "FIRMADO Y CONFORME" stamp!
        if (gt < 0.55) {
          const handleY = ronHeadY - 140 * (1 - slamP);
          ctx.fillStyle = '#7f1d1d';
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 3;
          ctx.fillRect(ronHeadX - 24, handleY - 50, 48, 30);
          ctx.strokeRect(ronHeadX - 24, handleY - 50, 48, 30);
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(ronHeadX - 12, handleY - 82, 24, 34);
        }
        if (gt >= 0.35) {
          ctx.save();
          ctx.translate(ronHeadX, ronHeadY - 12);
          ctx.rotate(-0.14);
          ctx.scale(scaleIn, scaleIn);
          ctx.fillStyle = 'rgba(254, 242, 242, 0.95)';
          ctx.strokeStyle = '#dc2626';
          ctx.lineWidth = 4;
          ctx.fillRect(-74, -26, 148, 52);
          ctx.strokeRect(-74, -26, 148, 52);
          ctx.strokeRect(-68, -20, 136, 40);
          ctx.fillStyle = '#dc2626';
          ctx.font = '900 13px "Arial Black", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('FIRMADO Y', 0, -3);
          ctx.fillText('CONFORME ✓', 0, 14);
          ctx.restore();
        }
        break;
      }

      case 'palmero': {
        // Cigar ember toss + rising smoke clouds over Ron + sunglasses shine
        for (let i = 0; i < 7; i++) {
          const sx = ronBodyX - 45 + i * 18 + Math.sin(t * 3 + i) * 10;
          const sy = floorY - 25 - ((gt * 55 + i * 22) % 130);
          const r = 16 + (i % 3) * 8;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(148, 163, 184, 0.65)' : 'rgba(226, 232, 240, 0.5)';
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 18, 'MUELLE DOMINADO', '#fb923c', '#09090b', scaleIn);
        break;
      }

      case 'mario': {
        // Ron completely mummified in layers of translucent stretch film + FRÁGIL sticker
        const wraps = Math.min(8, Math.floor(gt * 7) + 1);
        ctx.save();
        for (let i = 0; i < wraps; i++) {
          const wx = ronX - 55 + i * 16;
          ctx.fillStyle = 'rgba(186, 230, 253, 0.42)';
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(wx, floorY - 26, 14, 28, 0.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
        if (gt >= 0.45) {
          this.drawStampBadge(ctx, ronBodyX, ronHeadY - 16, 'FRÁGIL · RETRACTILADO', '#0284c7', '#fff', scaleIn);
        }
        break;
      }

      case 'ron': {
        // Original Ron holds a massive golden Euro-Palé trophy above his head while lightning strikes
        ctx.save();
        ctx.translate(champX + 10, floorY - 235 + Math.sin(t * 5) * 5);
        ctx.scale(scaleIn, scaleIn);
        ctx.fillStyle = '#d97706';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 3.5;
        ctx.fillRect(-68, -22, 136, 38);
        ctx.strokeRect(-68, -22, 136, 38);
        ctx.fillStyle = '#fef08a';
        ctx.font = '900 13px "Arial Black", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('👑 EURO-PALÉ SUPREMO', 0, 2);
        ctx.restore();
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 14, 'CLON DESGUAZADO', '#ef4444', '#fff', scaleIn);
        break;
      }

      case 'cuerpo': {
        // Red laser beam from Cuerpo's scanner sweeping Ron + giant barcode label on Ron
        const sweepX = ronX - 55 + Math.sin(t * 9) * 55;
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(champX + 48, floorY - 142);
        ctx.lineTo(sweepX, floorY - 24);
        ctx.stroke();

        ctx.save();
        ctx.translate(ronBodyX, ronHeadY - 16);
        ctx.scale(scaleIn, scaleIn);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 3;
        ctx.fillRect(-72, -32, 144, 60);
        ctx.strokeRect(-72, -32, 144, 60);
        // Barcode stripes
        ctx.fillStyle = '#09090b';
        for (let x = -58; x <= 54; x += 7) {
          ctx.fillRect(x, -24, (x % 2 === 0) ? 4 : 2, 24);
        }
        ctx.fillStyle = '#dc2626';
        ctx.font = '900 12px "Arial Black", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('DEVOLUCIÓN · BAJA', 0, 18);
        ctx.restore();
        break;
      }

      case 'castro': {
        // Giant official beer barrel slammed next to Ron + overflowing foam fountain
        const bx = ronBodyX + 10;
        const by = floorY - 58 * scaleIn;
        ctx.save();
        ctx.translate(bx, by);
        ctx.scale(scaleIn, scaleIn);
        ctx.fillStyle = '#78350f';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.roundRect(-42, -55, 84, 98, 16);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-42, -32, 84, 10);
        ctx.fillRect(-42, 8, 84, 10);
        ctx.fillStyle = '#fef08a';
        ctx.font = '900 12px "Arial Black", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('BARRIL', 0, -10);
        ctx.fillText('OFICIAL', 0, 5);
        // Foam bubbles erupting from top
        ctx.fillStyle = '#ffffff';
        for (let i = -3; i <= 3; i++) {
          ctx.beginPath();
          ctx.arc(i * 11, -60 - Math.abs(Math.sin(t * 6 + i)) * 14, 12, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        break;
      }

      case 'loren': {
        // Car filters stacked on Ron + steaming espresso cup & sandwich timer in Loren's hand
        for (let i = 0; i < 3; i++) {
          const fx = ronX - 35 + i * 34;
          ctx.fillStyle = '#f97316';
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 2.5;
          ctx.fillRect(fx - 12, floorY - 52, 24, 30);
          ctx.strokeRect(fx - 12, floorY - 52, 24, 30);
        }
        this.drawStampBadge(ctx, champX + 10, floorY - 220, '☕ QUEDAN 3 MIN DE BOCADILLO', '#facc15', '#09090b', scaleIn);
        break;
      }

      case 'abuelo': {
        // Golden Championship Belt shining + "RESPETA LA ANTIGÜEDAD" golden seal over Ron
        ctx.save();
        const glow = ctx.createRadialGradient(champX, floorY - 120, 10, champX, floorY - 120, 110);
        glow.addColorStop(0, 'rgba(250, 204, 21, 0.55)');
        glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(champX, floorY - 120, 110, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 16, '🏆 30 AÑOS DE ANTIGÜEDAD', '#eab308', '#09090b', scaleIn);
        break;
      }

      case 'belinchon': {
        // Sonic straps locking Ron + Muelle dispatch clock "SALIDA EN PUNTO"
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 5;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.arc(ronBodyX + i * 22, floorY - 24, 26, Math.PI, 0);
          ctx.stroke();
        }
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 20, '⏱️ MUELLE DESPEJADO · EN HORA', '#15803d', '#fff', scaleIn);
        break;
      }

      case 'davide': {
        // Electric pallet jack parked next to Ron + warehouse broom dropped on Ron
        ctx.save();
        ctx.translate(ronBodyX, floorY - 44);
        ctx.rotate(-0.28 + Math.sin(t * 8) * 0.05);
        ctx.fillStyle = '#ca8a04';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 3;
        ctx.fillRect(-65, -4, 110, 8);
        ctx.strokeRect(-65, -4, 110, 8);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(42, -18, 28, 36);
        ctx.strokeRect(42, -18, 28, 36);
        ctx.restore();
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 22, '🧹 ¡TE TOCA BARRER EL PASILLO!', '#0284c7', '#fff', scaleIn);
        break;
      }

      case 'luise': {
        // Heavy steel strapping bands clamping Ron to the floor + giant "¡JAJAJAJA!"
        ctx.strokeStyle = '#2dd4bf';
        ctx.lineWidth = 6;
        for (let i = -2; i <= 2; i++) {
          const sx = ronX - 10 + i * 24;
          ctx.beginPath();
          ctx.moveTo(sx, floorY - 50);
          ctx.lineTo(sx, floorY - 2);
          ctx.stroke();
        }
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 20, '¡JAJAJAJA! ¡JEFE FLEJADO!', '#ea580c', '#fff', scaleIn);
        break;
      }

      case 'alvaro': {
        // Mountain of textbooks & notes burying Ron + white doves flying up
        const cols = ['#2563eb', '#dc2626', '#16a34a', '#eab308', '#9333ea'];
        for (let i = 0; i < 7; i++) {
          const bx = ronX - 50 + i * 18;
          const by = floorY - 18 - (i % 3) * 12;
          ctx.fillStyle = cols[i % cols.length];
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 2;
          ctx.fillRect(bx - 14, by - 10, 28, 16);
          ctx.strokeRect(bx - 14, by - 10, 28, 16);
        }
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 22, '📚 APROBADO CON MATRÍCULA', '#2563eb', '#fff', scaleIn);
        break;
      }

      case 'valeria': {
        // Glowing turquoise marshalling wands + runway landing lights over Ron
        for (let i = -3; i <= 3; i++) {
          const lx = ronX + i * 26;
          const on = Math.floor(t * 10 + i) % 2 === 0;
          ctx.fillStyle = on ? '#22d3ee' : '#facc15';
          ctx.beginPath();
          ctx.arc(lx, floorY - 6, 6, 0, Math.PI * 2);
          ctx.fill();
        }
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 18, '✈️ ATERRIZAJE FORZOSO · PISTA OK', '#0891b2', '#fff', scaleIn);
        break;
      }

      case 'carmen': {
        // Giant steel wrench + hydraulic workshop clamp on Ron
        ctx.save();
        ctx.translate(ronBodyX, floorY - 56);
        ctx.rotate(0.25);
        ctx.fillStyle = '#94a3b8';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 3;
        ctx.fillRect(-55, -8, 110, 16);
        ctx.strokeRect(-55, -8, 110, 16);
        ctx.beginPath();
        ctx.arc(58, 0, 20, 0.6, Math.PI * 2 - 0.6);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 22, '🔧 CHASIS ENDEREZADO · A BOXES', '#ea580c', '#fff', scaleIn);
        break;
      }

      case 'elena': {
        // Vertical purple orbital satellite laser beam locking onto Ron
        const beamGrad = ctx.createLinearGradient(ronBodyX - 45, 0, ronBodyX + 45, 0);
        beamGrad.addColorStop(0, 'rgba(232, 121, 249, 0)');
        beamGrad.addColorStop(0.5, 'rgba(232, 121, 249, 0.55)');
        beamGrad.addColorStop(1, 'rgba(232, 121, 249, 0)');
        ctx.fillStyle = beamGrad;
        ctx.fillRect(ronBodyX - 45, 0, 90, floorY);
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 18, '🛰️ IMPACTO ORBITAL CONFIRMADO', '#7e22ce', '#fff', scaleIn);
        break;
      }

      case 'perilla': {
        // Avalanche of cardboard boxes burying Ron in Aisle 14
        for (let i = 0; i < 6; i++) {
          const cx = ronX - 48 + (i % 3) * 42;
          const cy = floorY - 26 - Math.floor(i / 3) * 32 * scaleIn;
          ctx.fillStyle = '#d97706';
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 2.5;
          ctx.fillRect(cx - 20, cy - 16, 40, 32);
          ctx.strokeRect(cx - 20, cy - 16, 40, 32);
        }
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 38, '📦 SEPULTADO EN CARTÓN · PASILLO 14', '#ea580c', '#fff', scaleIn);
        break;
      }

      case 'rafa': {
        // Floating pink hearts & roses swirling over lovestruck/dazed Ron
        for (let i = 0; i < 6; i++) {
          const hx = ronX - 45 + i * 20 + Math.sin(t * 5 + i) * 10;
          const hy = floorY - 40 - ((gt * 60 + i * 24) % 95);
          ctx.fillStyle = i % 2 === 0 ? '#f43f5e' : '#fb7185';
          ctx.font = 'bold 24px sans-serif';
          ctx.fillText('❤', hx, hy);
        }
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 18, '💘 RENDIDO ANTE EL GALÁN', '#e11d48', '#fff', scaleIn);
        break;
      }

      case 'douglas': {
        // Bouncing yellow/green Brazil samba soccer balls juggling over Ron
        for (let i = 0; i < 3; i++) {
          const bx = ronX - 38 + i * 38;
          const by = floorY - 32 - Math.abs(Math.sin(t * 7 + i * 1.1)) * 65;
          ctx.fillStyle = '#facc15';
          ctx.strokeStyle = '#15803d';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(bx, by, 16, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 22, '⚽ ¡SAMBA Y CAPOEIRA EN PASILLO 16!', '#15803d', '#fde047', scaleIn);
        break;
      }

      case 'victor': {
        // Colossal red boxing glove & knockout ring bell over Ron
        ctx.save();
        ctx.translate(ronBodyX, floorY - 52);
        ctx.scale(scaleIn, scaleIn);
        ctx.fillStyle = '#dc2626';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 32, '🥊 ¡K.O. SIBERIANO EN EL 1.er ASALTO!', '#b91c1c', '#fef08a', scaleIn);
        break;
      }

      case 'lolo': {
        // Stack of wooden pallets (tarimas) piled right on top of Ron
        const count = Math.min(4, Math.floor(gt * 4) + 1);
        for (let i = 0; i < count; i++) {
          const py = floorY - 22 - i * 18;
          ctx.fillStyle = '#b45309';
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 2.5;
          ctx.fillRect(ronX - 52, py - 12, 114, 14);
          ctx.strokeRect(ronX - 52, py - 12, 114, 14);
        }
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 46, '🪵 APILADO BAJO 10 TARIMAS', '#eab308', '#09090b', scaleIn);
        break;
      }

      case 'agus':
      default: {
        // Stampede of white rabbits hopping across Ron
        for (let i = 0; i < 4; i++) {
          const rx = ronX - 65 + ((gt * 140 + i * 45) % 150);
          const ry = floorY - 18 - Math.abs(Math.sin(t * 10 + i)) * 28;
          ctx.fillStyle = '#f8fafc';
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(rx, ry, 14, 10, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Rabbit ears
          ctx.fillRect(rx + 4, ry - 20, 4, 12);
          ctx.fillRect(rx + 9, ry - 18, 4, 10);
        }
        this.drawStampBadge(ctx, ronBodyX, ronHeadY - 22, '🐇 ¡PIEZA COBRADA Y AL ZURRÓN!', '#ca8a04', '#09090b', scaleIn);
        break;
      }
    }

    ctx.restore();
  }

  drawStampBadge(ctx, x, y, text, bg, fg, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.08);
    ctx.scale(scale, scale);
    ctx.font = '900 13px "Arial Black", sans-serif';
    const w = Math.max(150, ctx.measureText(text).width + 26);
    ctx.fillStyle = bg;
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3.5;
    ctx.fillRect(-w / 2, -20, w, 36);
    ctx.strokeRect(-w / 2, -20, w, 36);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.fillText(text, 0, 3);
    ctx.restore();
  }

  drawVictoryCelebration(ctx, W, H, vt) {
    ctx.save();
    const colors = ['#facc15', '#38bdf8', '#f43f5e', '#22c55e', '#a855f7', '#fb923c'];
    for (let i = 0; i < 36; i++) {
      const cx = ((i * 73 + Math.sin(vt * 2 + i) * 38) % W);
      const cy = ((vt * (75 + (i % 5) * 18) + i * 41) % H);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(vt * 4 + i);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(-5, -3, 10, 6);
      ctx.restore();
    }
    ctx.restore();
  }

  drawCinematicBanner(ctx, wCfg, t) {
    ctx.save();
    ctx.fillStyle = 'rgba(9, 13, 22, 0.84)';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.fillRect(18, 14, 420, 44);
    ctx.strokeRect(18, 14, 420, 44);

    ctx.fillStyle = '#facc15';
    ctx.font = '900 15px "Arial Black", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`👑 FINAL DE ${wCfg.name} · ${wCfg.title.toUpperCase()}`, 30, 34);

    ctx.fillStyle = '#bae6fd';
    ctx.font = 'bold 11.5px sans-serif';
    const statusTxt =
      t < 2.2
        ? '▶ Escena 1/2: Ron cae derrotado en cámara lenta...'
        : `▶ Escena 2/2: ${wCfg.ending?.headline || 'Celebración del Campeón'}`;
    ctx.fillText(statusTxt, 30, 50);
    ctx.restore();
  }

  renderGrandFinaleFrame(t) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const floorY = 486;
    const wCfg = this.winner || FIGHTER_MAP.zurita;

    if (this.onPhaseText) {
      this.onPhaseText(
        `🥂 ¡GRAN FINAL APOTEÓSICO DE FIN DE AÑO!`,
        `${wCfg.name} y toda la plantilla del muelle brindan juntos: «¡El año que viene mejor!»`
      );
    }

    ctx.save();
    // 1. Stage backdrop with warm party glow (correct 5-argument drawStage signature!)
    drawStage(ctx, 'campa', t, 0, 0);
    ctx.fillStyle = 'rgba(9, 13, 22, 0.55)';
    ctx.fillRect(0, 0, W, H);

    // 2. Live Fireworks bursting in the sky
    const fwCenters = [
      [170, 120, '#facc15'],
      [480, 85, '#38bdf8'],
      [790, 115, '#f43f5e'],
      [310, 145, '#22c55e'],
      [650, 140, '#a855f7'],
    ];
    fwCenters.forEach(([fx, fy, col], idx) => {
      const cycle = (t * 0.9 + idx * 0.37) % 1;
      const rad = 12 + cycle * 85;
      const alpha = Math.max(0, 1 - cycle);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = col;
      for (let r = 0; r < 12; r++) {
        const ang = (r / 12) * Math.PI * 2 + idx;
        const px = fx + Math.cos(ang) * rad;
        const py = fy + Math.sin(ang) * rad;
        ctx.beginPath();
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    // 3. Center Golden Framed Group Dinner Photo (cena_final.jpg)
    const pop = easeOutBack(clamp(t / 0.65, 0, 1));
    ctx.save();
    ctx.translate(W / 2, 224);
    ctx.scale(pop, pop);
    const pw = 560;
    const ph = 335;
    ctx.fillStyle = '#09090b';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 6;
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
    if (this.posterImg && this.posterImg.complete && this.posterImg.naturalWidth > 0) {
      ctx.drawImage(this.posterImg, -pw / 2 + 4, -ph / 2 + 4, pw - 8, ph - 8);
    }
    ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);

    // Banner inside the photo bottom
    ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
    ctx.fillRect(-pw / 2 + 4, ph / 2 - 58, pw - 8, 54);
    ctx.fillStyle = '#facc15';
    ctx.font = '900 22px "Arial Black", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🥂 ¡EL AÑO QUE VIENE MEJOR!', 0, ph / 2 - 30);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`STREET MUELLE TURBO · ${wCfg.name} CAMPEÓN SUPREMO`, 0, ph / 2 - 11);
    ctx.restore();

    // 4. Cheering Fighters on Left and Right sides of the stage
    const companions = ['zurita', 'palmero', 'mario', 'carmen'].filter((id) => id !== wCfg.id);
    const leftFighter = FIGHTER_MAP[companions[0]] || FIGHTER_MAP.palmero;
    const rightFighter = FIGHTER_MAP[companions[1]] || FIGHTER_MAP.mario;

    drawFighter(
      ctx,
      {
        config: leftFighter,
        x: 92,
        y: floorY,
        vx: 0,
        vy: 0,
        facing: 1,
        state: 'victory',
        stateProgress: (t * 0.9) % 1,
      },
      this.headImages,
      t + 0.4,
      floorY
    );

    drawFighter(
      ctx,
      {
        config: rightFighter,
        x: 868,
        y: floorY,
        vx: 0,
        vy: 0,
        facing: -1,
        state: 'victory',
        stateProgress: (t * 0.95) % 1,
      },
      this.headImages,
      t + 1.1,
      floorY
    );

    // Champion in front-left cheering!
    drawFighter(
      ctx,
      {
        config: wCfg,
        x: 195,
        y: floorY + 8,
        vx: 0,
        vy: 0,
        facing: 1,
        state: 'victory',
        stateProgress: t % 1,
      },
      this.headImages,
      t,
      floorY + 8
    );

    // Even Ron wakes up on the right side cheering with the team!
    drawFighter(
      ctx,
      {
        config: FIGHTER_MAP.ron,
        x: 765,
        y: floorY + 8,
        vx: 0,
        vy: 0,
        facing: -1,
        state: 'victory',
        stateProgress: (t * 0.8) % 1,
      },
      this.headImages,
      t + 0.7,
      floorY + 8
    );

    // 5. Confetti rain across the whole screen
    this.drawVictoryCelebration(ctx, W, H, t);

    if (this._finaleIntroFade > 0 && t < this._finaleIntroFade) {
      const fAlpha = 1 - clamp(t / this._finaleIntroFade, 0, 1);
      ctx.fillStyle = `rgba(254, 240, 138, ${fAlpha * 0.72})`;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }
}
