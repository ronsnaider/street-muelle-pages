/**
 * Renderizador de Sprites Manga / Capcom Street Fighter Alpha (Spritesheets 6 poses 1920x320),
 * con efectos de aura, golpes anime, props especiales por personaje y proyectiles.
 */

const CELL_W = 320;
const CELL_H = 320;
const ANCHOR_X = 140;
const ANCHOR_Y = 305;
const BASE_DRAW_SCALE = 0.80;

const POSE = {
  IDLE: 0,
  PUNCH: 1,
  KICK: 2,
  GUARD: 3,
  SPECIAL: 4,
  HIT: 5,
  WALK_BASE: 6,     // 6 articulated Manga walk frames (cells 6..11)
  CROUCH: 12,       // Deep un-squashed crouch guard
  CROUCH_PUNCH: 13, // Low straight punch on bent legs
  CROUCH_KICK: 14,  // Low ground sweep kick
  JUMP: 15,         // Tucked aerial knees jump
  JUMP_KICK: 16,    // Diagonal Capcom flying kick
  KO_FLAT: 17,      // Supine flat KO resting on floorY
  VICTORY: 18,      // Raised champion fist victory pose
};

function resolveSpriteTransform(fighter, time, state, p, has18Poses, has19Poses, floorY = null) {
  const breath = Math.sin(time * 5.2);
  let pose = POSE.IDLE;
  let ox = 0;
  let oy = 0;
  let sx = 1;
  let sy = 1;
  let rot = 0;
  let pivotY = 0;

  if (state === 'idle') {
    sx = 1 - breath * 0.01;
    sy = 1 + breath * 0.015;
  } else if (state === 'walk') {
    const spd = fighter.config.physics.walkSpeed || 3.4;
    const rawStep = Math.floor(time * (7.5 + spd * 0.9)) % 6;
    const movingFwd = (fighter.vx * fighter.facing) >= 0;
    const walkStep = movingFwd ? rawStep : (5 - rawStep);
    pose = POSE.WALK_BASE + walkStep;
    oy = 0; // Ground-locked: planted foot stays flush with floorY
  } else if (state === 'crouch') {
    if (has18Poses) {
      pose = POSE.CROUCH;
    } else {
      pose = POSE.GUARD;
      sx = 1.1;
      sy = 0.72;
    }
  } else if (state === 'block') {
    pose = POSE.GUARD;
    sx = 1.03;
    sy = 0.96;
  } else if (state === 'crouch_block') {
    pose = has18Poses ? POSE.CROUCH : POSE.GUARD;
    sx = 1.06;
    sy = has18Poses ? 0.94 : 0.72;
    ox = -4;
  } else if (state === 'dash') {
    const rawStep = Math.floor(time * 24) % 6;
    pose = POSE.WALK_BASE + rawStep;
    sx = 1.10;
    sy = 0.92;
    rot = 0.14;
    ox = 8;
  } else if (state === 'backdash') {
    pose = has18Poses ? POSE.JUMP : POSE.GUARD;
    sx = 0.94;
    sy = 0.96;
    oy = -Math.sin(p * Math.PI) * 14;
    rot = -0.18 * Math.sin(p * Math.PI);
  } else if (state === 'fwd_punch') {
    // 3-Phase Keyframed Overhead (19f wind-up anticipation -> downward chop -> recovery settle!)
    if (p < 0.50) {
      // Phase 1: Anticipation leap/wind-up (clear visual tell for human reaction!)
      const w = p / 0.50;
      pose = has18Poses ? POSE.JUMP : POSE.GUARD;
      oy = -Math.sin(w * Math.PI * 0.7) * 32;
      ox = -6 + w * 10;
      rot = -0.22 * w;
      sx = 0.94;
      sy = 1.07;
    } else if (p <= 0.72) {
      // Phase 2: Active downward overhead smash
      pose = POSE.PUNCH;
      oy = -6 * (1 - (p - 0.50) / 0.22);
      ox = 16;
      rot = 0.22;
      sx = 1.12;
      sy = 0.93;
    } else {
      // Phase 3: Recovery settle
      const r = (p - 0.72) / 0.28;
      pose = POSE.GUARD;
      ox = 10 * (1 - r);
      rot = 0.08 * (1 - r);
      sx = 1.0 + 0.04 * (1 - r);
      sy = 0.98 + 0.02 * r;
    }
  } else if (state === 'fwd_kick') {
    // 3-Phase Advancing Crush Kick
    if (p < 0.24) {
      pose = POSE.GUARD;
      ox = -5;
      rot = -0.10;
      sx = 0.95;
      sy = 1.04;
    } else if (p <= 0.50) {
      pose = POSE.KICK;
      ox = 18;
      sx = 1.10;
      sy = 0.96;
      rot = -0.09;
    } else {
      const r = (p - 0.50) / 0.50;
      pose = POSE.WALK_BASE;
      ox = 8 * (1 - r);
      rot = -0.03 * (1 - r);
    }
  } else if (state === 'throw') {
    // 5-frame forward clinch reach (never POSE.SPECIAL so it never looks like a magic cast)
    pose = POSE.GUARD;
    ox = 12 * Math.sin(p * Math.PI);
    rot = 0.14 * p;
  } else if (state === 'throw_lock') {
    pose = POSE.GUARD;
    ox = 14 + Math.sin(time * 40) * 2;
    sy = 0.94;
    rot = 0.16;
  } else if (state === 'throw_slam') {
    // Classic Street Fighter grounded shoulder throw: pull in -> pivot & bend forward tossing opponent over shoulder -> stand idle (NO punch, NO mid-air spin)
    if (p < 0.24) {
      const r = p / 0.24;
      pose = has18Poses ? POSE.CROUCH : POSE.GUARD;
      ox = 8 * (1 - r);
      oy = 6 * r;
      rot = -0.18 * r;
    } else if (p < 0.68) {
      const r = (p - 0.24) / 0.44;
      pose = has18Poses ? POSE.CROUCH : POSE.GUARD;
      ox = 14 * Math.sin(r * Math.PI);
      oy = 8 * Math.sin(r * Math.PI);
      rot = 0.28 * Math.sin(r * Math.PI);
      sx = 1.05;
    } else {
      pose = POSE.IDLE;
      ox = 0;
      oy = 0;
      rot = 0;
    }
  } else if (state === 'grabbed') {
    pose = POSE.HIT;
    ox = -6 + Math.sin(time * 36) * 2;
    rot = -0.10;
  } else if (state === 'thrown') {
    // Opponent flipped head-over-heels over attacker's shoulder and slammed flat onto the floor
    const arcT = Math.min(1, Math.max(0, (p - 0.18) / 0.60));
    pose = has18Poses && arcT > 0.72 ? POSE.KO_FLAT : POSE.HIT;
    pivotY = has18Poses ? -104 : -90;
    rot = pose === POSE.KO_FLAT ? 0 : arcT * Math.PI;
    sx = 0.96;
  } else if (state === 'throw_whiff') {
    // Forward whiffed grab reach & retract (POSE.GUARD only, never POSE.PUNCH)
    pose = POSE.GUARD;
    const reach = p < 0.35 ? p / 0.35 : Math.max(0, (1 - p) / 0.65);
    ox = 16 * reach;
    sx = 1 + 0.05 * reach;
    rot = 0.14 * reach;
  } else if (state === 'guard_crush') {
    pose = POSE.HIT;
    ox = Math.sin(time * 32) * 5 - 10;
    rot = -0.22 + Math.sin(time * 18) * 0.06;
  } else if (state === 'wakeup') {
    pose = has18Poses ? POSE.CROUCH : POSE.GUARD;
    sy = 0.72 + p * 0.28;
    sx = 1.08 - p * 0.08;
  } else if (state === 'jump') {
    if (fighter.isFlipJump) {
      const flipDur = Math.max(0.42, (fighter.flipDuration || 0.82) * 0.88);
      const flipP = Math.min(1, (fighter.jumpTimer || 0) / flipDur);
      pose = has18Poses ? POSE.JUMP : POSE.GUARD;
      sx = 0.90;
      sy = 0.82;
      oy = -18 * Math.sin(flipP * Math.PI);
      pivotY = has18Poses ? -104 : -90;
      const flipDir = fighter.flipDir || ((fighter.vx * fighter.facing) >= 0 ? 1 : -1);
      rot = flipDir * flipP * Math.PI * 2;
    } else if (has18Poses) {
      pose = POSE.JUMP;
      rot = (fighter.vx || 0) * 0.014;
    } else {
      pose = fighter.vy < 0 ? POSE.GUARD : POSE.IDLE;
      oy = -10;
      sy = 0.92;
      rot = (fighter.vx || 0) * 0.008;
    }
  } else if (state === 'punch' || state === 'jump_punch') {
    // 3-Phase Keyframed Punch: Anticipation -> Active Snap -> Recovery
    if (p < 0.20) {
      pose = state === 'jump_punch' && has18Poses ? POSE.JUMP : POSE.GUARD;
      ox = -4;
      sx = 0.95;
      sy = 1.03;
    } else if (p <= 0.50) {
      pose = POSE.PUNCH;
      ox = 11;
      sx = 1.08;
      sy = 0.96;
    } else {
      const r = (p - 0.50) / 0.50;
      pose = POSE.PUNCH;
      ox = 6 * (1 - r);
      sx = 1.0 + 0.03 * (1 - r);
    }
  } else if (state === 'crouch_punch') {
    if (p < 0.18) {
      pose = has18Poses ? POSE.CROUCH : POSE.GUARD;
      ox = -3;
    } else if (p <= 0.48) {
      pose = has18Poses ? POSE.CROUCH_PUNCH : POSE.PUNCH;
      ox = 10;
      sx = has18Poses ? 1.06 : 1.08;
      sy = has18Poses ? 0.98 : 0.72;
    } else {
      pose = has18Poses ? POSE.CROUCH : POSE.GUARD;
      ox = 4 * (1 - (p - 0.48) / 0.52);
    }
  } else if (state === 'kick') {
    // 3-Phase Keyframed Standing Kick
    if (p < 0.22) {
      pose = POSE.GUARD;
      ox = -5;
      rot = -0.08;
    } else if (p <= 0.48) {
      pose = POSE.KICK;
      ox = 14;
      sx = 1.08;
      rot = -0.05;
    } else {
      const r = (p - 0.48) / 0.52;
      pose = POSE.WALK_BASE;
      ox = 6 * (1 - r);
      rot = -0.02 * (1 - r);
    }
  } else if (state === 'jump_kick') {
    if (p < 0.16 && has18Poses) {
      pose = POSE.JUMP;
      rot = -0.10;
    } else if (has18Poses) {
      pose = POSE.JUMP_KICK;
      ox = p <= 0.62 ? 9 : 2;
    } else {
      pose = POSE.KICK;
      ox = p >= 0.2 && p <= 0.62 ? 10 : 0;
      rot = 0.08;
    }
  } else if (state === 'crouch_kick') {
    // 3-Phase Keyframed Low Sweep (clear startup coil -> active sweep -> punishable recovery!)
    if (p < 0.21) {
      pose = has18Poses ? POSE.CROUCH : POSE.GUARD;
      ox = -6;
      sx = 0.96;
    } else if (p <= 0.44) {
      pose = has18Poses ? POSE.CROUCH_KICK : POSE.KICK;
      ox = 12;
      sx = 1.10;
      sy = has18Poses ? 0.98 : 0.68;
      rot = has18Poses ? 0 : 0.16;
    } else {
      const r = (p - 0.44) / 0.56;
      pose = has18Poses ? POSE.CROUCH : POSE.GUARD;
      ox = 6 * (1 - r);
      rot = 0.08 * (1 - r);
    }
  } else if (state === 'spin_kick') {
    pose = has18Poses ? POSE.JUMP_KICK : POSE.KICK;
    sx = Math.cos(time * 28) >= 0 ? 1 : -1;
    sy = 0.98;
    oy = -10;
    rot = Math.sin(time * 28) * 0.08;
  } else if (state === 'tactical_slide') {
    // Low-profile anti-fireball slide!
    pose = has18Poses ? POSE.CROUCH_KICK : POSE.KICK;
    ox = 14;
    oy = 12;
    sx = 1.14;
    sy = 0.80;
    rot = -0.14;
  } else if (state === 'command_grab') {
    // Grappler heavy lunging command grab!
    pose = p < 0.3 ? POSE.GUARD : POSE.SPECIAL;
    ox = p < 0.3 ? -6 : 16;
    sx = p < 0.3 ? 0.95 : 1.12;
    sy = 1.04;
    rot = p < 0.3 ? -0.06 : 0.10;
  } else if (state === 'air_divekick') {
    // Rushdown descending diagonal divekick!
    pose = has18Poses ? POSE.JUMP_KICK : POSE.KICK;
    ox = 10;
    sx = 1.10;
    rot = 0.34;
  } else if (state === 'throw_recovery') {
    // Clean post-throw recovery pose (never POSE.PUNCH)
    pose = POSE.GUARD;
    ox = 6 * (1 - p);
    rot = 0.06 * (1 - p);
  } else if (state === 'special') {
    pose = POSE.SPECIAL;
    const surge = Math.sin(p * Math.PI) * 0.06;
    sx = 1 + surge;
    sy = 1 + surge * 0.5;
    if (fighter.config.special?.type === 'tornado_spin') {
      rot = Math.sin(time * 38) * 0.14;
    } else if (fighter.config.id === 'abuelo') {
      rot = -0.15 * Math.sin(p * Math.PI);
    } else if (fighter.config.id === 'ron') {
      oy = -Math.sin(p * Math.PI) * 14;
    }
  } else if (state === 'anti') {
    const id = fighter.config.id;
    const arc = Math.sin(p * Math.PI);
    sx = 1 + arc * 0.05;
    sy = 1 + arc * 0.08;
    oy = -arc * 6;
    if (id === 'palmero') {
      pose = POSE.HIT;
      rot = -0.22 * arc;
    } else if (id === 'ron') {
      pose = POSE.SPECIAL;
      rot = -0.18 * arc;
    } else if (['abuelo', 'castro', 'davide', 'alvaro', 'mario'].includes(id)) {
      pose = has19Poses ? POSE.VICTORY : POSE.PUNCH;
      rot = id === 'mario' ? Math.sin(time * 32) * 0.12 : -0.12 * arc;
    } else {
      pose = POSE.GUARD;
      rot = -0.16 * arc;
    }
  } else if (state === 'hit') {
    pose = POSE.HIT;
    ox = -8;
    rot = -0.14;
  } else if (state === 'knockdown' || state === 'ko') {
    const isAirborne = floorY != null && fighter.y < floorY - 12;
    if (has18Poses) {
      pose = POSE.KO_FLAT;
      ox = 0;
      oy = 0;
      rot = isAirborne ? -0.18 * (1 - p) : 0;
    } else {
      pose = POSE.HIT;
      const fallT = state === 'ko' ? 0.55 : Math.min(1, p / 0.22);
      ox = -12 * fallT;
      oy = -16 * Math.sin(fallT * Math.PI * 0.5);
      rot = -0.25 - 0.95 * fallT;
    }
  } else if (state === 'victory') {
    const fid = fighter.config.id;
    const chestBreathe = Math.sin(time * 4.2) * 0.012;
    if (has19Poses) {
      pose = POSE.VICTORY;
      sx = 1 + chestBreathe;
      sy = 1 + chestBreathe;
    } else {
      pose = Math.sin(time * 4.5) > 0 ? POSE.PUNCH : POSE.IDLE;
    }
    oy = 0; // Keep boots planted cleanly inside ground shadow during celebration!
    if (fid === 'luise') {
      rot = -0.04 + Math.sin(time * 18) * 0.032;
      oy = -Math.abs(Math.sin(time * 9)) * 4;
    } else if (fid === 'alvaro') {
      oy = -Math.abs(Math.sin(time * 8.5)) * 10;
      sx = 1 + Math.sin(time * 8.5) * 0.025;
    } else if (fid === 'palmero') {
      rot = -0.03;
      sx = 1 + chestBreathe * 0.5;
    } else if (fid === 'mario') {
      rot = Math.sin(time * 2.6) * 0.03;
      oy = -3 + Math.sin(time * 4.2) * 2.5;
    } else if (fid === 'castro') {
      sx = 1 + Math.sin(time * 7.5) * 0.022;
      oy = -Math.abs(Math.sin(time * 6.5)) * 3.5;
    } else if (fid === 'belinchon') {
      oy = -Math.abs(Math.sin(time * 9.5)) * 3.5;
    } else if (fid === 'abuelo') {
      sy = 1 - Math.abs(Math.sin(time * 1.9)) * 0.02;
    } else if (fid === 'davide') {
      rot = -0.02 + Math.sin(time * 14) * 0.014;
    }
  }

  return { pose, ox, oy, sx, sy, rot, pivotY };
}

function drawPalletJack(ctx, time) {
  ctx.save();
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 2.4;
  ctx.fillRect(-44, -14, 96, 11);
  ctx.strokeRect(-44, -14, 96, 11);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-44, -84, 13, 74);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(-44, -84, 24, 8);
  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  ctx.arc(-32, -2, 8, 0, Math.PI * 2);
  ctx.arc(42, -2, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-48, -16);
  ctx.lineTo(-62 + Math.sin(time * 40) * 6, -24);
  ctx.lineTo(-52, -8);
  ctx.stroke();
  ctx.restore();
}

function drawSpecialOverlays(ctx, cfg, time, p) {
  if (cfg.special?.type === 'tornado_spin') {
    ctx.save();
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.82)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 5; i++) {
      const yy = -182 + i * 34;
      const rx = 58 + Math.sin(time * 26 + i) * 14;
      ctx.beginPath();
      ctx.ellipse(0, yy, rx, 13, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  } else if (cfg.id === 'abuelo') {
    ctx.save();
    const g = ctx.createRadialGradient(34, -175, 6, 34, -140, 74);
    g.addColorStop(0, 'rgba(254, 240, 138, 0.92)');
    g.addColorStop(0.55, 'rgba(249, 115, 22, 0.55)');
    g.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(30, -145 - p * 26, 42, 86, 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (cfg.id === 'palmero') {
    ctx.save();
    ctx.fillStyle = 'rgba(251, 146, 60, 0.85)';
    ctx.beginPath();
    ctx.arc(38, -172, 6 + Math.sin(time * 30) * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(46 + i * 14, -182 - ((time * 40 + i * 11) % 24), 5 + i * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawVictoryOverlays(ctx, cfg, time) {
  const id = cfg.id;
  ctx.save();
  if (id === 'ron') {
    for (let i = 0; i < 3; i++) {
      const yy = -212 - ((time * 55 + i * 18) % 36);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.beginPath();
      ctx.arc(28 + Math.sin(time * 6 + i * 2) * 10, yy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'zurita') {
    const sc = 0.9 + Math.sin(time * 7) * 0.12;
    ctx.translate(64, -162);
    ctx.scale(sc, sc);
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(-2, 7);
    ctx.lineTo(10, -8);
    ctx.stroke();
  } else if (id === 'palmero') {
    const glint = (time * 1.4) % 2.2;
    if (glint < 0.7) {
      const gx = -8 + glint * 34;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(gx, -184);
      ctx.lineTo(gx + 3, -174);
      ctx.lineTo(gx + 12, -171);
      ctx.lineTo(gx + 3, -168);
      ctx.lineTo(gx, -158);
      ctx.lineTo(gx - 3, -168);
      ctx.lineTo(gx - 12, -171);
      ctx.lineTo(gx - 3, -174);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(226, 232, 240, 0.5)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(16 + Math.sin(time * 4 + i) * 5, -176 - ((time * 28 + i * 12) % 30), 3 + i, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'castro') {
    ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(38 + Math.sin(time * 5 + i * 1.7) * 9, -184 - ((time * 42 + i * 11) % 34), 2.5 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'cuerpo') {
    const sw = Math.sin(time * 5.2) * 14;
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(46, -158);
    ctx.lineTo(106, -158 + sw);
    ctx.stroke();
    ctx.fillStyle = 'rgba(254, 202, 202, 0.85)';
    ctx.beginPath();
    ctx.arc(46, -158, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'mario') {
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, -108 + Math.sin(time * 3) * 6, 46, 10, Math.sin(time * 2) * 0.25, 0, Math.PI * 1.6);
    ctx.stroke();
  } else if (id === 'loren') {
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.68)';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 2; i++) {
      const ph = time * 4 + i * 1.8;
      ctx.beginPath();
      ctx.moveTo(44 + i * 7, -154);
      ctx.bezierCurveTo(38 + Math.sin(ph) * 6, -172, 52 - Math.sin(ph) * 6, -186, 44 + i * 6, -202);
      ctx.stroke();
    }
  } else if (id === 'abuelo') {
    ctx.strokeStyle = `rgba(250, 204, 21, ${0.42 + 0.22 * Math.sin(time * 3.5)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -125, 62, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
  } else if (id === 'belinchon') {
    const rp = (time * 1.5) % 1;
    ctx.strokeStyle = `rgba(74, 222, 128, ${0.75 * (1 - rp)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, -4, 34 + rp * 38, 9 + rp * 8, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (id === 'davide') {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.4;
    const jx = 58 + Math.sin(time * 24) * 4;
    const jy = -196 + Math.cos(time * 22) * 4;
    ctx.beginPath();
    ctx.moveTo(jx - 8, jy - 10);
    ctx.lineTo(jx + 2, jy);
    ctx.lineTo(jx - 4, jy + 2);
    ctx.lineTo(jx + 8, jy + 14);
    ctx.stroke();
  } else if (id === 'luise') {
    ctx.font = 'bold 13px "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    for (let i = 0; i < 2; i++) {
      const yy = -196 - ((time * 34 + i * 18) % 34);
      const xx = (i === 0 ? -38 : 34) + Math.sin(time * 9 + i) * 5;
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 3;
      ctx.strokeText(i === 0 ? '¡JA!' : 'JAJA', xx, yy);
      ctx.fillText(i === 0 ? '¡JA!' : 'JAJA', xx, yy);
    }
  } else if (id === 'alvaro') {
    // Fluttering white dove / paper silhouettes around joyful double-Y pose
    for (let i = 0; i < 3; i++) {
      const bx = -44 + i * 44 + Math.sin(time * 5 + i) * 10;
      const by = -205 - Math.abs(Math.sin(time * 4.5 + i * 1.4)) * 18;
      const flap = Math.sin(time * 16 + i * 2) * 5;
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(bx - 8, by + flap);
      ctx.quadraticCurveTo(bx - 3, by - 6, bx, by);
      ctx.quadraticCurveTo(bx + 3, by - 6, bx + 8, by + flap);
      ctx.stroke();
    }
  } else if (id === 'valeria') {
    // Traffic control neon halo & crisp clipboard checkmarks
    const pulse = 0.65 + 0.35 * Math.sin(time * 8);
    ctx.strokeStyle = `rgba(34, 211, 238, ${pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -172, 42 + Math.sin(time * 6) * 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    for (let i = 0; i < 3; i++) {
      const yy = -195 - ((time * 38 + i * 16) % 36);
      ctx.fillRect(-38 + i * 36, yy, 6, 6);
    }
  } else if (id === 'carmen') {
    // Gleaming spinning wrench glint & orange workshop sparks
    for (let i = 0; i < 5; i++) {
      const ang = time * 5 + i * 1.25;
      const sx = Math.cos(ang) * 44;
      const sy = -188 + Math.sin(ang * 1.4) * 16;
      ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#fb923c';
      ctx.fillRect(sx - 3, sy - 3, 6, 6);
    }
  } else if (id === 'elena') {
    // Precision holographic orbital reticle pulsing overhead
    ctx.strokeStyle = 'rgba(232, 121, 249, 0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, -214, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-32, -214);
    ctx.lineTo(32, -214);
    ctx.moveTo(0, -246);
    ctx.lineTo(0, -182);
    ctx.stroke();
  } else if (id === 'perilla') {
    // Crackling blue-yellow battery arcs around raised victory hand
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 2; i++) {
      const bx = (i === 0 ? -36 : 38) + Math.sin(time * 24 + i) * 4;
      const by = -186 + Math.cos(time * 20 + i) * 6;
      ctx.beginPath();
      ctx.moveTo(bx - 10, by - 10);
      ctx.lineTo(bx + 2, by);
      ctx.lineTo(bx - 4, by + 4);
      ctx.lineTo(bx + 10, by + 14);
      ctx.stroke();
    }
  } else if (id === 'rafa') {
    // Floating pink charm hearts rising around Rafa
    for (let i = 0; i < 4; i++) {
      const hx = -36 + i * 24 + Math.sin(time * 5 + i) * 8;
      const hy = -184 - ((time * 36 + i * 16) % 44);
      ctx.fillStyle = i % 2 === 0 ? '#f472b6' : '#fb7185';
      ctx.beginPath();
      ctx.arc(hx - 4, hy, 4.5, 0, Math.PI * 2);
      ctx.arc(hx + 4, hy, 4.5, 0, Math.PI * 2);
      ctx.moveTo(hx - 8.5, hy + 1);
      ctx.lineTo(hx, hy + 11);
      ctx.lineTo(hx + 8.5, hy + 1);
      ctx.fill();
    }
  } else if (id === 'douglas') {
    // Brazilian green-yellow-blue carnival confetti burst
    const cols = ['#22c55e', '#facc15', '#3b82f6'];
    for (let i = 0; i < 6; i++) {
      const cx = Math.cos(time * 4 + i * 1.05) * 46;
      const cy = -194 - ((time * 34 + i * 14) % 40);
      ctx.fillStyle = cols[i % 3];
      ctx.fillRect(cx - 4, cy - 2, 8, 5);
    }
  } else if (id === 'victor') {
    // Frosty Siberian boxing ring snow aura & crimson power flash
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.78)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, -148, 58 + Math.sin(time * 9) * 6, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(-40 + i * 26, -172 - ((time * 28 + i * 15) % 38), 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'lolo') {
    // Golden rising wood-pallet sparks & victorious dust ring
    const rp = (time * 1.4) % 1;
    ctx.strokeStyle = `rgba(251, 146, 60, ${0.8 * (1 - rp)})`;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(0, -6, 36 + rp * 42, 9 + rp * 8, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (id === 'agus') {
    // Rising shotgun-smoke wisps & golden countryside star glints
    ctx.fillStyle = 'rgba(226, 232, 240, 0.52)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(28 + Math.sin(time * 5 + i) * 7, -188 - ((time * 32 + i * 14) % 38), 5 + i * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(-28, -210 + Math.sin(time * 10) * 6, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawAntiAirOverlays(ctx, cfg, time, p) {
  const id = cfg.id;
  const arc = Math.sin(p * Math.PI);
  const fade = Math.min(1, p * 5) * Math.min(1, (1 - p) * 4);
  ctx.save();
  ctx.globalAlpha = Math.max(0.15, fade);

  if (id === 'ron') {
    // Techo de Euro-Palé macizo sobre la cabeza
    ctx.translate(10, -214 - arc * 22);
    ctx.rotate(-0.14 * (1 - arc));
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 3;
    ctx.fillRect(-58, -14, 116, 26);
    ctx.strokeRect(-58, -14, 116, 26);
    ctx.fillStyle = '#d97706';
    for (let x = -46; x <= 38; x += 28) {
      ctx.fillRect(x, -11, 14, 20);
      ctx.strokeRect(x, -11, 14, 20);
    }
  } else if (id === 'zurita') {
    // Albarán gigante rojo con sello DENEGADO por encima
    ctx.translate(14, -228 - arc * 18);
    ctx.rotate(0.12 - arc * 0.16);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 3;
    ctx.fillRect(-48, -26, 96, 52);
    ctx.strokeRect(-48, -26, 96, 52);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 4;
    ctx.strokeRect(-40, -16, 80, 32);
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 12px "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DENEGADO', 0, 5);
  } else if (id === 'palmero') {
    // Cortina densa de humo ardiente con chispas hacia arriba
    for (let i = 0; i < 6; i++) {
      const yy = -175 - arc * 95 - i * 16;
      const xx = 16 + Math.sin(time * 14 + i * 1.4) * 18;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(148, 163, 184, 0.72)' : 'rgba(226, 232, 240, 0.62)';
      ctx.beginPath();
      ctx.arc(xx, yy, 14 + i * 3, 0, Math.PI * 2);
      ctx.fill();
      if (i % 2 === 1) {
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(xx + 10, yy - 6, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (id === 'castro') {
    // Géiser vertical espumoso de cerveza y burbujas
    const gH = 125 * arc + 25;
    const g = ctx.createLinearGradient(0, -160, 0, -160 - gH);
    g.addColorStop(0, '#d97706');
    g.addColorStop(0.65, '#facc15');
    g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-10, -155);
    ctx.lineTo(-42, -165 - gH);
    ctx.lineTo(58, -165 - gH);
    ctx.lineTo(30, -155);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(-24 + i * 14, -172 - gH + (i % 2) * 8, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'cuerpo') {
    // Escáner láser rojo vertical en abanico
    for (const dx of [-32, 0, 32]) {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(14, -165);
      ctx.lineTo(14 + dx * 1.4, -295);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-26, -285, 84, 30);
  } else if (id === 'mario') {
    // Red / embudo ascendente de film retráctil sobre la cabeza
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.88)';
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 5; i++) {
      const yy = -170 - i * 24 - arc * 16;
      const rx = 28 + i * 10 + Math.sin(time * 28 + i) * 6;
      ctx.beginPath();
      ctx.ellipse(8, yy, rx, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (id === 'loren') {
    // Explosión vertical de vapor hirviendo del termo + granos
    const sH = 118 * arc + 24;
    ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
    for (let i = 0; i < 6; i++) {
      const yy = -165 - (sH * i) / 5;
      ctx.beginPath();
      ctx.arc(14 + Math.sin(time * 16 + i) * 14, yy, 13 + i * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#78350f';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(-18 + i * 20, -210 - arc * 55 + (i % 2) * 14, 5, 3, i, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'abuelo') {
    // Palma marcial ascendente con doble arco dorado
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(8, -155, 92, -Math.PI * 0.92, -Math.PI * 0.08);
    ctx.stroke();
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(8, -155, 76, -Math.PI * 0.86, -Math.PI * 0.14);
    ctx.stroke();
  } else if (id === 'belinchon') {
    // Media luna cortante metálica de fleje verde-cyan arriba
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(10, -162, 88, -Math.PI * 0.95, -Math.PI * 0.05);
    ctx.stroke();
    ctx.strokeStyle = '#ecfeff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(10, -162, 92, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
  } else if (id === 'davide') {
    // Horquillas de transpaleta eléctrica alzadas al cielo con chispas
    const lift = -170 - arc * 85;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(10, lift - 25, 14, -lift - 135);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.6;
    ctx.fillRect(-34, lift - 20, 44, 12);
    ctx.strokeRect(-34, lift - 20, 44, 12);
    ctx.fillRect(24, lift - 20, 48, 12);
    ctx.strokeRect(24, lift - 20, 48, 12);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-26, lift - 30);
    ctx.lineTo(14, lift - 54);
    ctx.lineTo(54, lift - 28);
    ctx.stroke();
  } else if (id === 'luise') {
    // Cúpula protectora turquesa/naranja y bobina de capataz
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(6, -152, 94, -Math.PI * 0.94, -Math.PI * 0.06);
    ctx.stroke();
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(6, -152, 82, -Math.PI * 0.9, -Math.PI * 0.1);
    ctx.stroke();
    ctx.save();
    ctx.translate(44, -228 - arc * 16);
    ctx.rotate(time * 18);
    ctx.fillStyle = '#0f766e';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (id === 'alvaro') {
    // Remolino de apuntes de colores y palomas blancas arriba
    const cols = ['#2563eb', '#16a34a', '#facc15', '#dc2626'];
    for (let i = 0; i < 4; i++) {
      const ang = time * 8 + i * 1.55;
      const ax = Math.cos(ang) * 48;
      const ay = -225 - arc * 32 + Math.sin(ang * 1.3) * 18;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = cols[i];
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 2;
      ctx.fillRect(-10, -7, 20, 14);
      ctx.strokeRect(-10, -7, 20, 14);
      ctx.restore();
    }
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3;
    for (let i = -1; i <= 1; i += 2) {
      const bx = i * 36;
      const by = -255 - arc * 20;
      ctx.beginPath();
      ctx.moveTo(bx - 12, by + 4);
      ctx.quadraticCurveTo(bx - 4, by - 10, bx, by);
      ctx.quadraticCurveTo(bx + 4, by - 10, bx + 12, by + 4);
      ctx.stroke();
    }
  } else if (id === 'valeria') {
    // Barrera láser cyan "TRÁFICO DENEGADO" en arco ascendente
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(8, -162, 92, -Math.PI * 0.94, -Math.PI * 0.06);
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(10, -242 - arc * 20, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-4, -246 - arc * 20, 28, 8);
  } else if (id === 'carmen') {
    // Gato hidráulico ascendente + arco de chispas de acero
    const liftY = -175 - arc * 88;
    ctx.fillStyle = '#ea580c';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 3;
    ctx.fillRect(-10, liftY, 24, -liftY - 130);
    ctx.strokeRect(-10, liftY, 24, -liftY - 130);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-38, liftY - 14, 80, 16);
    ctx.strokeRect(-38, liftY - 14, 80, 16);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 18, liftY - 16);
      ctx.lineTo(i * 26, liftY - 38);
      ctx.stroke();
    }
  } else if (id === 'elena') {
    // Haz vertical magenta "ESPACIO CERRADO" con retícula táctica
    const g = ctx.createLinearGradient(0, -155, 0, -305);
    g.addColorStop(0, 'rgba(232, 121, 249, 0.85)');
    g.addColorStop(1, 'rgba(56, 189, 248, 0.25)');
    ctx.fillStyle = g;
    ctx.fillRect(-36, -305, 92, 150 * arc + 25);
    ctx.strokeStyle = '#f0abfc';
    ctx.lineWidth = 3;
    ctx.strokeRect(-36, -285 - arc * 15, 92, 34);
  } else if (id === 'perilla') {
    // Descarga eléctrica vertical de batería en zigzag doble
    for (const dx of [-24, 24]) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(dx, -155);
      ctx.lineTo(dx + 14, -205);
      ctx.lineTo(dx - 12, -248);
      ctx.lineTo(dx + 16, -296 - arc * 16);
      ctx.stroke();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
  } else if (id === 'rafa') {
    // Torbellino ascendente de corazones brillantes "ENCANTO ARROLLADOR"
    for (let i = 0; i < 6; i++) {
      const ang = time * 10 + i * 1.05;
      const hx = 10 + Math.cos(ang) * (34 + i * 5);
      const hy = -175 - arc * 105 - i * 14;
      ctx.fillStyle = i % 2 === 0 ? '#f472b6' : '#fb7185';
      ctx.beginPath();
      ctx.arc(hx - 5, hy, 6, 0, Math.PI * 2);
      ctx.arc(hx + 5, hy, 6, 0, Math.PI * 2);
      ctx.moveTo(hx - 11, hy + 2);
      ctx.lineTo(hx, hy + 14);
      ctx.lineTo(hx + 11, hy + 2);
      ctx.fill();
    }
  } else if (id === 'douglas') {
    // Media luna de capoeira verde y oro ("MEIA-LUA DE BRASIL")
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(10, -158, 94, -Math.PI * 0.96, -Math.PI * 0.04);
    ctx.stroke();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(10, -158, 80, -Math.PI * 0.90, -Math.PI * 0.10);
    ctx.stroke();
  } else if (id === 'victor') {
    // Uppercut titánico rojo y escarcha ("UPPERCUT DEL KREMLIN")
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(12, -155, 96, -Math.PI * 0.92, -Math.PI * 0.08);
    ctx.stroke();
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(12, -155, 78, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
  } else if (id === 'lolo') {
    // Tarima industrial catapultada al cielo con astillas doradas
    ctx.translate(10, -210 - arc * 42);
    ctx.rotate(-0.18 + arc * 0.28);
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 3;
    ctx.fillRect(-56, -14, 112, 24);
    ctx.strokeRect(-56, -14, 112, 24);
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(-44, -8, 88, 12);
  } else if (id === 'agus') {
    // Abanico vertical de perdigones y fogonazo ("TIRO AL VUELO")
    for (const ang of [-0.42, -0.2, 0, 0.2, 0.42]) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(14, -172);
      ctx.lineTo(14 + Math.sin(ang) * 145, -172 - Math.cos(ang) * 145);
      ctx.stroke();
    }
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(14, -178, 18 * arc + 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Offscreen scratch canvas for fast, zero-ctx.filter afterimage tinting on mobile WebViews & iOS Safari!
let _ghostCanvas = null;
let _ghostCtx = null;

function drawTintedAfterimage(ctx, sheet, col, dx, dy, dw, dh, tintColor) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    if (!_ghostCanvas) {
      _ghostCanvas = document.createElement('canvas');
      _ghostCanvas.width = CELL_W;
      _ghostCanvas.height = CELL_H;
      _ghostCtx = _ghostCanvas.getContext('2d');
    }
    if (_ghostCtx) {
      _ghostCtx.clearRect(0, 0, CELL_W, CELL_H);
      _ghostCtx.globalCompositeOperation = 'source-over';
      _ghostCtx.drawImage(sheet, col * CELL_W, 0, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
      _ghostCtx.globalCompositeOperation = 'source-atop';
      _ghostCtx.fillStyle = tintColor || 'rgba(56, 189, 248, 0.58)';
      _ghostCtx.fillRect(0, 0, CELL_W, CELL_H);
      _ghostCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(_ghostCanvas, 0, 0, CELL_W, CELL_H, dx, dy, dw, dh);
      return;
    }
  }
  ctx.drawImage(sheet, col * CELL_W, 0, CELL_W, CELL_H, dx, dy, dw, dh);
}

function drawAttackSmear(ctx, st, p, color) {
  // Capcom/Street Fighter Alpha style directional motion smear crescent during active frames!
  ctx.save();
  if (st === 'punch' && p >= 0.20 && p <= 0.44) {
    ctx.globalAlpha = 0.62;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(24, -152);
    ctx.lineTo(98, -152);
    ctx.stroke();
    ctx.strokeStyle = color || '#38bdf8';
    ctx.lineWidth = 11;
    ctx.globalAlpha = 0.35;
    ctx.stroke();
  } else if (st === 'fwd_punch' && p >= 0.48 && p <= 0.72) {
    // Dramatic downward overhead golden crescent smear!
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.arc(28, -142, 76, -Math.PI * 0.68, Math.PI * 0.14);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.stroke();
  } else if ((st === 'kick' || st === 'fwd_kick') && p >= 0.24 && p <= 0.48) {
    ctx.strokeStyle = color || '#fb923c';
    ctx.lineWidth = st === 'fwd_kick' ? 14 : 10;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.arc(18, -124, st === 'fwd_kick' ? 108 : 92, -Math.PI * 0.34, Math.PI * 0.18);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  } else if (st === 'crouch_kick' && p >= 0.22 && p <= 0.44) {
    // Low sweeping dust/arc smear along floor!
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.68;
    ctx.beginPath();
    ctx.arc(22, -26, 88, -Math.PI * 0.12, Math.PI * 0.14);
    ctx.stroke();
  } else if ((st === 'jump_kick' || st === 'jump_punch') && p >= 0.18 && p <= 0.56) {
    ctx.strokeStyle = color || '#38bdf8';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.58;
    ctx.beginPath();
    ctx.moveTo(12, -118);
    ctx.lineTo(106, -68);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawFighter(ctx, fighter, headImages, time, floorY) {
  const cfg = fighter.config;
  const c = cfg.colors;
  const scale = cfg.physics.bodyScale || 1;
  const st = fighter.state;
  const p = fighter.stateProgress;
  const sheet = headImages?._sprites?.[cfg.id];
  const has18Poses = !!(sheet && sheet.complete && sheet.naturalWidth >= CELL_W * 18);
  const has19Poses = !!(sheet && sheet.complete && sheet.naturalWidth >= CELL_W * 19);

  // Motion Afterimages (Zero ctx.filter — fast offscreen canvas tinting!)
  if (fighter.afterimages && fighter.afterimages.length > 0 && sheet && sheet.complete && sheet.naturalWidth > 0) {
    const dw = CELL_W * BASE_DRAW_SCALE;
    const dh = CELL_H * BASE_DRAW_SCALE;
    const dx = -ANCHOR_X * BASE_DRAW_SCALE;
    const dy = -ANCHOR_Y * BASE_DRAW_SCALE;
    for (const ghost of fighter.afterimages) {
      const alpha = Math.max(0, (ghost.life / ghost.maxLife) * 0.42);
      if (alpha <= 0.02) continue;
      const gTr = resolveSpriteTransform(
        { ...fighter, state: ghost.state, stateProgress: ghost.progress, vx: ghost.vx || 0, vy: ghost.vy || 0, facing: ghost.facing },
        time,
        ghost.state,
        ghost.progress,
        has18Poses,
        has19Poses,
        floorY
      );
      const col = gTr.pose * CELL_W < sheet.naturalWidth ? gTr.pose : POSE.IDLE;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(ghost.x, ghost.y);
      ctx.scale(ghost.facing * scale, scale);
      ctx.translate(gTr.ox, gTr.oy);
      if (gTr.rot) ctx.rotate(gTr.rot);
      ctx.scale(gTr.sx, gTr.sy);
      drawTintedAfterimage(ctx, sheet, col, dx, dy, dw, dh, ghost.tintColor || 'rgba(56, 189, 248, 0.55)');
      ctx.restore();
    }
  }

  // Dynamic Floor Shadow (centered cleanly around grounded boots)
  const distFromFloor = Math.max(0, floorY - fighter.y);
  const shadowScale = Math.max(0.38, 1 - distFromFloor / 280);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.beginPath();
  ctx.ellipse(fighter.x, floorY - 3, 54 * scale * shadowScale, 10 * scale * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(fighter.x, fighter.y);
  ctx.scale(fighter.facing * scale, scale);

  // Manga Battle Aura (Boss Rage, Install Mode, EX Overdrive, Parry, Super Ready, or Special Active)
  if (fighter.bossRage || fighter.installTimer > 0 || fighter.superGlow > 0 || fighter.parryGlow > 0 || fighter.isExAttack || st === 'special') {
    const isRage = !!fighter.bossRage;
    const isInstall = (fighter.installTimer || 0) > 0;
    const isParry = fighter.parryGlow > 0;
    const isEx = !!fighter.isExAttack;
    const pulse = 0.68 + 0.32 * Math.sin(time * (isRage || isInstall ? 20 : 26));
    const auraColor = isParry ? '#38bdf8' : isInstall ? '#22c55e' : isEx ? '#facc15' : isRage ? '#ef4444' : c.aura;
    ctx.save();
    ctx.globalAlpha = isParry ? 0.65 : isEx || isInstall ? 0.60 : st === 'special' ? 0.58 : isRage ? 0.48 * pulse : 0.34 * pulse;
    const aura = ctx.createRadialGradient(0, -112, 16, 0, -112, isRage || isEx || isInstall ? 142 : 120);
    aura.addColorStop(0, isParry ? '#e0f2fe' : isInstall ? '#86efac' : isRage || isEx ? '#fef08a' : auraColor);
    aura.addColorStop(0.5, auraColor);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -112, isRage || isEx || isInstall ? 142 : 120, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isParry ? '#bae6fd' : isInstall ? '#4ade80' : isRage || isEx ? '#fde047' : auraColor;
    ctx.lineWidth = isRage || isEx || isInstall ? 3.8 : 3;
    const streaks = isRage || isEx || isInstall ? 3 : 2;
    for (let i = -streaks; i <= streaks; i++) {
      const lx = i * 20;
      const ly = -24 - ((time * (isRage || isEx || isInstall ? 320 : 240) + Math.abs(i) * 45) % 165);
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx, ly - 44);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Guard Crush orbiting dizzy stars
  if (st === 'guard_crush') {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const ang = time * 9 + i * (Math.PI / 2);
      const sx = Math.cos(ang) * 34;
      const sy = -212 + Math.sin(ang) * 9;
      ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#ef4444';
      ctx.beginPath();
      ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Davide's Electric Pallet Jack under boots during special
  if (cfg.id === 'davide' && st === 'special') {
    drawPalletJack(ctx, time);
  }

  // Resolve Manga sprite pose and dynamic squash/tilt
  const tr = resolveSpriteTransform(fighter, time, st, p, has18Poses, has19Poses, floorY);

  ctx.save();
  ctx.translate(tr.ox, tr.oy);
  if (tr.rot !== 0) {
    if (tr.pivotY) {
      ctx.translate(0, tr.pivotY);
      ctx.rotate(tr.rot);
      ctx.translate(0, -tr.pivotY);
    } else {
      ctx.rotate(tr.rot);
    }
  }
  ctx.scale(tr.sx, tr.sy);

  if (sheet && sheet.complete && sheet.naturalWidth > 0) {
    const col = tr.pose * CELL_W < sheet.naturalWidth ? tr.pose : POSE.IDLE;
    const dw = CELL_W * BASE_DRAW_SCALE;
    const dh = CELL_H * BASE_DRAW_SCALE;
    const dx = -ANCHOR_X * BASE_DRAW_SCALE;
    const dy = -ANCHOR_Y * BASE_DRAW_SCALE;
    ctx.drawImage(sheet, col * CELL_W, 0, CELL_W, CELL_H, dx, dy, dw, dh);
    if (fighter.altPalette) {
      // Fast mirror-match 2P palette shift via offscreen tinting (ZERO ctx.filter stall!)
      ctx.globalAlpha = 0.36;
      drawTintedAfterimage(ctx, sheet, col, dx, dy, dw, dh, '#22d3ee');
      ctx.globalAlpha = 1;
    }
    if (fighter.hitFlash > 0) {
      // Fast additive white impact flash overlay without expensive ctx.filter!
      ctx.globalAlpha = Math.min(0.75, fighter.hitFlash * 5);
      drawTintedAfterimage(ctx, sheet, col, dx, dy, dw, dh, '#ffffff');
      ctx.globalAlpha = 1;
    }
  } else {
    // Graceful fallback while sprite sheet image finishes decoding
    const headImg = headImages?.[cfg.id];
    if (headImg && headImg.complete && headImg.naturalWidth > 0) {
      ctx.drawImage(headImg, -36, -210, 72, 72);
    }
  }
  ctx.restore();

  // Motion smear crescent on active strike frames!
  drawAttackSmear(ctx, st, p, c.aura);

  // Character-specific special / anti-air / victory FX
  if (st === 'special') {
    drawSpecialOverlays(ctx, cfg, time, p);
  } else if (st === 'anti') {
    drawAntiAirOverlays(ctx, cfg, time, p);
  } else if (st === 'victory') {
    drawVictoryOverlays(ctx, cfg, time);
  }

  ctx.restore();
}

// --- Proyectiles y Efectos Especiales ---

export function drawProjectile(ctx, proj, time) {
  ctx.save();
  ctx.translate(proj.x, proj.y);
  const s = proj.isSuper ? 1.45 : proj.isEx ? 1.22 : 1.0;

  // Golden Overdrive halo behind EX projectiles
  if (proj.isEx && proj.kind !== 'laser_beam' && proj.kind !== 'orbital_laser') {
    const exG = ctx.createRadialGradient(0, 0, 4, 0, 0, 34 * s);
    exG.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
    exG.addColorStop(0.55, 'rgba(250, 204, 21, 0.35)');
    exG.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = exG;
    ctx.beginPath();
    ctx.arc(0, 0, 34 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.scale(proj.vx >= 0 ? s : -s, s);

  if (proj.kind === 'projectile_doc') {
    ctx.rotate(time * 14);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-16, -12, 32, 24);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.strokeRect(-16, -12, 32, 24);
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ALBARÁN', 0, 3);
  } else if (proj.kind === 'projectile_fire') {
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 28);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(0.5, '#f97316');
    g.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(-18, -6 + Math.sin(time * 22) * 5, 6, 0, Math.PI * 2);
    ctx.arc(-26, 5, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (proj.kind === 'ground_wave') {
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(-28, 18);
    ctx.quadraticCurveTo(0, -38 - Math.sin(time * 24) * 6, 30, 18);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(4, -6, 9, 0, Math.PI * 2);
    ctx.fill();
  } else if (proj.kind === 'boomerang_cup') {
    ctx.rotate(time * 20);
    ctx.fillStyle = '#9a3412';
    ctx.fillRect(-11, -13, 22, 26);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.strokeRect(-11, -13, 22, 26);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(0, -14, 7, 0, Math.PI * 2);
    ctx.fill();
  } else if (proj.kind === 'sonic_boom') {
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 24, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(4, 0, 18, -Math.PI * 0.4, Math.PI * 0.4);
    ctx.stroke();
  } else if (proj.kind === 'book_throw') {
    // Spinning hardcover textbook with page block + title label
    ctx.rotate(time * (proj.spin || 18));
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-17, -11, 36, 26);
    ctx.fillStyle = proj.color || '#2563eb';
    ctx.fillRect(-19, -13, 36, 26);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(13, -11, 5, 22);
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(-19, -13, 36, 26);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(-19, -13, 5, 26);
    ctx.fillStyle = '#fef9c3';
    ctx.font = 'bold 7px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(proj.title || 'LIBRO', 0, 3);
  } else if (proj.kind === 'rollo_fleje') {
    // Uncoiling trailing industrial strapping ribbon behind the spinning roll
    ctx.strokeStyle = '#14b8a6';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-4, -10);
    ctx.quadraticCurveTo(-24, -16 + Math.sin(time * 28) * 7, -54, -4 + Math.cos(time * 24) * 9);
    ctx.stroke();
    ctx.strokeStyle = '#99f6e4';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-4, -10);
    ctx.quadraticCurveTo(-24, -16 + Math.sin(time * 28) * 7, -54, -4 + Math.cos(time * 24) * 9);
    ctx.stroke();

    // Spinning strapping coil bobbin (Rollos de Fleje)
    ctx.rotate(time * 24);
    ctx.fillStyle = '#0f766e';
    ctx.beginPath();
    ctx.arc(0, 0, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Coiled metallic PET strap rings + hi-vis orange foreman rim highlight
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(0, 0, 14, -Math.PI * 0.65, Math.PI * 0.35);
    ctx.stroke();

    // Rotating cardboard/steel inner core spokes so spin is unmistakable
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 11, Math.sin(a) * 11);
      ctx.lineTo(Math.cos(a) * 18, Math.sin(a) * 18);
      ctx.stroke();
    }
  } else if (proj.kind === 'laser_beam') {
    const len = Math.abs(proj.beamLen || 560);
    const beamColor = proj.color || '#ef4444';
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = beamColor;
    ctx.fillRect(0, -14, len, 28);
    ctx.globalAlpha = 1;
    ctx.fillStyle = beamColor;
    ctx.fillRect(0, -6, len, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, -2, len, 4);
    ctx.restore();
  } else if (proj.kind === 'orbital_laser') {
    const beamColor = proj.color || '#e879f9';
    ctx.save();
    if ((proj.telegraphTimer || 0) > 0) {
      // Fair visual targeting telegraph reticle BEFORE orbital strike!
      const pulse = 0.55 + 0.45 * Math.sin(time * 28);
      ctx.strokeStyle = `rgba(232, 121, 249, ${pulse})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(0, -500);
      ctx.lineTo(0, 12);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = `rgba(232, 121, 249, ${pulse * 0.25})`;
      ctx.beginPath();
      ctx.ellipse(0, 10, 56, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f0abfc';
      ctx.font = 'bold 12px "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🎯 ¡FIJADO!', 0, -24);
    } else {
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = beamColor;
      ctx.fillRect(-42, -520, 84, 540);
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = beamColor;
      ctx.fillRect(-20, -520, 40, 540);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-7, -520, 14, 540);
      ctx.fillStyle = beamColor;
      ctx.beginPath();
      ctx.ellipse(0, 12, 56, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (proj.kind === 'tornado_vortex') {
    ctx.save();
    ctx.strokeStyle = proj.color || '#22d3ee';
    ctx.lineWidth = 5;
    for (let k = 0; k < 5; k++) {
      const yy = -k * 42 + ((time * 180) % 24);
      const rx = 26 + k * 11;
      ctx.beginPath();
      ctx.ellipse(Math.sin(time * 22 + k) * 8, yy, rx, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  } else if (proj.kind === 'wrench_super' || proj.kind === 'boomerang_wrench') {
    ctx.rotate(time * (proj.kind === 'wrench_super' ? 24 : 20));
    const isBig = proj.kind === 'wrench_super';
    ctx.fillStyle = isBig ? '#fb923c' : '#cbd5e1';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 3;
    ctx.fillRect(isBig ? -30 : -22, isBig ? -8 : -5.5, isBig ? 60 : 44, isBig ? 16 : 11);
    ctx.strokeRect(isBig ? -30 : -22, isBig ? -8 : -5.5, isBig ? 60 : 44, isBig ? 16 : 11);
    ctx.fillStyle = isBig ? '#facc15' : '#94a3b8';
    ctx.beginPath();
    ctx.arc(isBig ? 28 : 21, 0, isBig ? 16 : 11.5, 0.55, Math.PI * 2 - 0.55);
    ctx.lineTo(isBig ? 28 : 21, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(isBig ? -28 : -21, 0, isBig ? 12 : 9, Math.PI + 0.55, Math.PI - 0.55);
    ctx.lineTo(isBig ? -28 : -21, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (proj.kind === 'stamp_seal') {
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 5;
    ctx.fillRect(-52, -26, 104, 52);
    ctx.strokeRect(-52, -26, 104, 52);
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 16px "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CONFORME', 0, 6);
  } else if (proj.kind === 'cable_throw') {
    // Mazos de cables de automocion (si está plantado en el suelo, trampa eléctrica chispeante!)
    if (proj.trapArmed) {
      const pulse = 0.65 + 0.35 * Math.sin(time * 26);
      ctx.strokeStyle = `rgba(56, 189, 248, ${pulse})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(0, 4, 28, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.4;
      for (let k = -1; k <= 1; k++) {
        const jx = k * 14 + Math.sin(time * 32 + k) * 4;
        ctx.beginPath();
        ctx.moveTo(jx, 6);
        ctx.lineTo(jx + 5, -10);
        ctx.lineTo(jx - 4, -22 - Math.abs(Math.sin(time * 28 + k)) * 12);
        ctx.stroke();
      }
    } else {
      ctx.rotate(time * 16);
    }
    const wireColors = ['#ef4444', '#facc15', '#38bdf8', '#22c55e'];
    wireColors.forEach((wc, idx) => {
      const yOff = (idx - 1.5) * 5;
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-24, yOff);
      ctx.quadraticCurveTo(0, yOff + Math.sin(time * 24 + idx) * 6, 22, yOff * 0.7);
      ctx.stroke();
      ctx.strokeStyle = wc;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    });
    // Conector blanco de automocion
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.4;
    ctx.fillRect(14, -10, 14, 20);
    ctx.strokeRect(14, -10, 14, 20);
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(24, -6, 6, 4);
    ctx.fillRect(24, 2, 6, 4);
  } else if (proj.kind === 'cardboard_box') {
    // Caja de carton vacia con solapas abiertas y cinta de embalaje
    ctx.rotate(time * (proj.spin || 8));
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.6;
    ctx.fillRect(-20, -16, 40, 32);
    ctx.strokeRect(-20, -16, 40, 32);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(-20, -16, 40, 10);
    ctx.strokeRect(-20, -16, 40, 10);
    // Solapa abierta superior
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.moveTo(-20, -16);
    ctx.lineTo(-28, -25);
    ctx.lineTo(-4, -22);
    ctx.lineTo(0, -16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Cinta de precinto
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(-4, -16, 8, 22);
  } else if (proj.kind === 'kiss_heart') {
    // Corazon/beso brillante picaresco con destellos
    const pulse = 1 + Math.sin(time * 22) * 0.1;
    ctx.scale(pulse, pulse);
    ctx.fillStyle = proj.color || '#f43f5e';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.bezierCurveTo(-22, -2, -18, -20, 0, -8);
    ctx.bezierCurveTo(18, -20, 22, -2, 0, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fbcfe8';
    ctx.beginPath();
    ctx.arc(-6, -6, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (proj.kind === 'samba_ball') {
    // Balon verdeamarillo ardiente estilo Brasil/Capoeira
    ctx.rotate(time * 20);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 22, -0.8, 0.8);
    ctx.stroke();
  } else if (proj.kind === 'boxing_glove') {
    // Guante de boxeo rojo ruso con onda de choque dorada
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.roundRect(-18, -14, 34, 28, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-20, -10, 8, 20);
    ctx.strokeRect(-20, -10, 8, 20);
    ctx.fillStyle = '#fca5a5';
    ctx.beginPath();
    ctx.arc(6, -5, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (proj.kind === 'euro_pallet') {
    // Euro-palé macizo giratorio lanzado por Ron
    ctx.rotate((proj.spin || 9) * time);
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.8;
    ctx.fillRect(-30, -18, 60, 36);
    ctx.strokeRect(-30, -18, 60, 36);
    ctx.fillStyle = '#d97706';
    for (const ry of [-14, -3, 8]) {
      ctx.fillRect(-27, ry, 54, 6);
    }
    ctx.fillStyle = '#78350f';
    for (const rx of [-24, -4, 16]) {
      ctx.fillRect(rx, -14, 8, 28);
      ctx.strokeRect(rx, -14, 8, 28);
    }
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 2;
    ctx.strokeRect(-33, -21, 66, 42);
  } else if (proj.kind === 'floor_pallet') {
    // Tarima de madera de suelo deslizándose/girando
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.6;
    ctx.fillRect(-32, -8, 64, 16);
    ctx.strokeRect(-32, -8, 64, 16);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(-30, -6, 60, 5);
    // Tacos inferiores de la tarima
    ctx.fillStyle = '#78350f';
    for (const bx of [-26, -4, 18]) {
      ctx.fillRect(bx, 4, 8, 8);
      ctx.strokeRect(bx, 4, 8, 8);
    }
  } else if (proj.kind === 'pellet_shot') {
    // Perdigon de escopeta con estela dorada/fuego
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.ellipse(-10, 0, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(4, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (proj.kind === 'rabbit') {
    // Conejo saltarin!
    const hop = Math.abs(Math.sin(time * 16)) * -4;
    ctx.translate(0, hop);
    ctx.fillStyle = '#d6d3d1';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.4;
    // Cuerpo
    ctx.beginPath();
    ctx.ellipse(-2, 4, 15, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Cabeza
    ctx.beginPath();
    ctx.arc(11, -3, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Orejas largas
    ctx.beginPath();
    ctx.ellipse(8, -16, 3.2, 9, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(13, -15, 3.0, 8.5, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Rabito blanco y ojo
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-17, 2, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(14, -4, 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (proj.kind === 'car_filter') {
    // Filtro de aceite/aire de coche girando
    ctx.rotate(time * 18);
    ctx.fillStyle = '#0284c7';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-16, -13, 32, 26, 4);
    ctx.fill();
    ctx.stroke();
    // Placa metalica frontal y junta negra
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(10, -11, 6, 22);
    ctx.strokeRect(10, -11, 6, 22);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-10, -7, 14, 14);
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 7px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('OIL', -3, 3);
  }
  ctx.restore();
}

export function drawParticle(ctx, pt) {
  ctx.save();
  const ratio = Math.max(0, pt.life / Math.max(0.01, pt.maxLife));
  ctx.globalAlpha = ratio;
  ctx.fillStyle = pt.color;
  if (pt.type === 'spark') {
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.angle || 0);
    ctx.fillRect(-pt.size, -2, pt.size * 2, 4);
  } else if (pt.type === 'slash') {
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.angle || 0);
    const len = pt.size * (1.4 - ratio * 0.4);
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.lineTo(0, -3.5 * ratio);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, 3.5 * ratio);
    ctx.closePath();
    ctx.fill();
  } else if (pt.type === 'starburst') {
    // Anime / SF multi-pointed hitspark star
    const spikes = pt.spikes || 8;
    const outerR = pt.size * (1.45 - ratio * 0.55);
    const innerR = outerR * 0.34;
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.angle || 0);
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / spikes;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, innerR * 0.65, 0, Math.PI * 2);
    ctx.fill();
  } else if (pt.type === 'shield') {
    // Hexagonal geometric guard / Perfect Parry barrier
    const rad = pt.size * (1.35 - ratio * 0.45);
    ctx.translate(pt.x, pt.y);
    ctx.strokeStyle = pt.color;
    ctx.lineWidth = pt.lineWidth || 4;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = pt.fillColor || 'rgba(56, 189, 248, 0.18)';
    ctx.fill();
    ctx.stroke();
  } else if (pt.type === 'paint') {
    // Stylized arcade ink/paint droplet burst on EX / Counter / Super
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.angle || 0);
    ctx.beginPath();
    ctx.ellipse(0, 0, pt.size * 1.4, pt.size * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (pt.type === 'shockwave') {
    const rad = pt.size * (2.1 - ratio * 1.2);
    ctx.strokeStyle = pt.color;
    ctx.lineWidth = Math.max(1.5, 6 * ratio);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, 2.5 * ratio);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, rad * 0.72, 0, Math.PI * 2);
    ctx.stroke();
  } else if (pt.type === 'ring') {
    ctx.strokeStyle = pt.color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size * (1.8 - ratio), 0, Math.PI * 2);
    ctx.stroke();
  } else if (pt.type === 'text') {
    const pop = ratio > 0.82 ? 1 + (ratio - 0.82) * 2.2 : 1;
    ctx.translate(pt.x, pt.y);
    ctx.scale(pop, pop);
    ctx.font = `900 ${pt.fontSize || 20}px "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 4.5;
    ctx.strokeText(pt.text, 0, 0);
    ctx.fillText(pt.text, 0, 0);
  } else {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
