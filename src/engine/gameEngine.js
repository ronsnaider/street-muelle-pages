/**
 * Motor principal de combate 2D determinista a 60 Hz de STREET MUELLE TURBO.
 */
import { drawStage, drawStageForeground } from './stageRenderer.js';
import { drawFighter, drawProjectile, drawParticle } from './fighterRenderer.js';
import { FighterAI } from '../ai/fighterAI.js';
import { soundEngine } from '../audio/soundEngine.js';

const W = 960;
const H = 540;
const GRAVITY = 0.72;
const JUMP_VEL_SCALE = 1.18;
const ARENA_LEFT = 84;
const ARENA_RIGHT = 876;

const HIT_WORDS = ['¡ZAS!', '¡CRACK!', '¡TOMA!', '¡PLAS!', '¡BOLLO!'];
const HIT_FX_KEYS = [
  'announcer:fx_zas',
  'announcer:fx_crack',
  'announcer:fx_toma',
  'announcer:fx_plas',
  'announcer:fx_bollo',
];

const NORMAL_ATTACK_SPECS = {
  punch: { range: 102, yOff: -152, h: 48, dmg: 6, heavy: false, knock: false, height: 'mid', dur: 0.23, activeStart: 0.22, activeEnd: 0.42, hitstun: 0.24, blockstun: 0.16, guardDmg: 7 },
  crouch_punch: { range: 100, yOff: -108, h: 42, dmg: 6, heavy: false, knock: false, height: 'mid', dur: 0.22, activeStart: 0.20, activeEnd: 0.40, hitstun: 0.24, blockstun: 0.16, guardDmg: 7 },
  fwd_punch: { range: 114, yOff: -142, h: 52, dmg: 11, heavy: true, knock: false, height: 'overhead', dur: 0.56, activeStart: 0.55, activeEnd: 0.70, hitstun: 0.34, blockstun: 0.15, guardDmg: 16 },
  jump_punch: { range: 98, yOff: -124, h: 50, dmg: 8, heavy: false, knock: false, height: 'overhead', dur: 0.32, activeStart: 0.18, activeEnd: 0.56, hitstun: 0.28, blockstun: 0.21, guardDmg: 10 },
  kick: { range: 128, yOff: -148, h: 52, dmg: 10, heavy: true, knock: false, height: 'mid', dur: 0.35, activeStart: 0.25, activeEnd: 0.45, hitstun: 0.32, blockstun: 0.20, guardDmg: 14 },
  fwd_kick: { range: 142, yOff: -136, h: 52, dmg: 11, heavy: true, knock: false, height: 'mid', dur: 0.40, activeStart: 0.26, activeEnd: 0.46, hitstun: 0.34, blockstun: 0.21, guardDmg: 20 },
  crouch_kick: { range: 124, yOff: -24, h: 36, dmg: 9, heavy: true, knock: true, height: 'low', dur: 0.44, activeStart: 0.23, activeEnd: 0.40, hitstun: 0.34, blockstun: 0.16, guardDmg: 16 },
  jump_kick: { range: 124, yOff: -72, h: 54, dmg: 11, heavy: true, knock: false, height: 'overhead', dur: 0.38, activeStart: 0.18, activeEnd: 0.58, hitstun: 0.34, blockstun: 0.24, guardDmg: 15 },
};

const SPECIAL_AUDIO_THEMES = {
  projectile_fire: 'fire',
  laser_beam: 'laser',
  pellet_shot: 'shotgun',
  cable_throw: 'electric',
  pallet_charge: 'electric',
  boomerang_wrench: 'metal',
  car_filter: 'metal',
  rollo_fleje: 'metal',
  sonic_boom: 'wind',
  tornado_spin: 'wind',
  euro_pallet: 'impact',
  floor_pallet: 'impact',
  boxing_glove: 'impact',
  shoryuken: 'impact',
};

function getNormalAttackSpec(f, moveName = f.state) {
  const base = NORMAL_ATTACK_SPECS[moveName];
  if (!base) return null;
  const spd = f?.config?.stats?.speed ?? 7;
  const wt = f?.config?.physics?.weight ?? 1.0;
  const arch = f?.config?.archetype || 'shoto';
  const speedScale = Math.max(0.86, Math.min(1.14, 1.0 - (spd - 7) * 0.028 + (wt - 1.0) * 0.22));
  let reachMult = (f?.config?.physics?.bodyScale || 1) * (wt >= 1.08 ? 1.06 : 1.0);
  let dmgMult = 1.0;
  let armor = 0;

  // Genuine Fighter Archetype Differentiation on Normals & Command Normals!
  if (arch === 'grappler') {
    dmgMult = 1.18;
    if (moveName === 'fwd_kick') {
      armor = 1; // Grappler Armored Shoulder/Boot Breaker!
      reachMult *= 1.08;
    }
  } else if (arch === 'zoner') {
    if (moveName === 'fwd_kick' || moveName === 'kick') {
      reachMult *= 1.12; // Zoner long-range footsie space-control poke!
    }
  } else if (arch === 'rushdown') {
    if (moveName === 'punch' || moveName === 'crouch_punch') {
      dmgMult = 0.95;
    } else if (moveName === 'fwd_kick') {
      reachMult *= 1.06; // Rushdown lunging pressure starter
    }
  }

  // Scale hitstun & blockstun coherently with speedScale so frame advantage stays competitively balanced across all weights!
  return {
    ...base,
    dmg: Math.max(1, Math.round(base.dmg * dmgMult)),
    dur: Math.round(base.dur * speedScale * 1000) / 1000,
    hitstun: Math.round(base.hitstun * speedScale * 1000) / 1000,
    blockstun: Math.round(base.blockstun * speedScale * 1000) / 1000,
    range: Math.round(base.range * reachMult),
    armor,
  };
}

function getFighterHurtbox(f) {
  // Tactical Slide goes genuinely low-profile so high projectiles sail harmlessly overhead!
  if (f.state === 'tactical_slide') {
    return {
      x1: f.x - 36,
      x2: f.x + 36,
      y1: f.y - 84,
      y2: f.y,
    };
  }
  const crouching = ['crouch', 'crouch_block', 'crouch_punch', 'crouch_kick'].includes(f.state);
  const oppHeight = crouching ? 146 : 210;
  return {
    x1: f.x - 32,
    x2: f.x + 32,
    y1: f.y - oppHeight,
    y2: f.y,
  };
}

function getNormalAttackHitbox(f) {
  const s = getNormalAttackSpec(f, f.state);
  if (!s) return null;
  return {
    spec: s,
    x1: f.facing === 1 ? f.x : f.x - s.range,
    x2: f.facing === 1 ? f.x + s.range : f.x,
    y1: f.y + s.yOff - s.h / 2,
    y2: f.y + s.yOff + s.h / 2,
  };
}

function getAntiAirHitbox(f) {
  if (f.state !== 'anti') return null;
  const aa = f.config.antiAir || { reachBack: 54, reachFront: 96, reachUp: 290, damage: 10, color: '#38bdf8' };
  const scale = f.config.physics.bodyScale || 1;
  const xBack = f.x - f.facing * aa.reachBack * scale;
  const xFront = f.x + f.facing * aa.reachFront * scale;
  return {
    spec: aa,
    x1: Math.min(xBack, xFront),
    x2: Math.max(xBack, xFront),
    y1: f.y - aa.reachUp * scale,
    y2: f.y - 104 * scale,
  };
}

function createFighterState(config, playerIndex, x, floorY) {
  return {
    playerIndex, // 1 or 2
    config,
    x,
    y: floorY,
    vx: 0,
    vy: 0,
    facing: playerIndex === 1 ? 1 : -1,
    hp: 100,
    displayHp: 100, // Delayed red damage bar
    greyHp: 0,      // Recoverable grey health
    greyRegenDelay: 0,
    maxHp: 100,
    guardMeter: 100, // 0..100 -> Guard Crush at 0
    superMeter: 0,   // 0..100 (50 = EX Overdrive, 100 = Super Art)
    superGlow: 0,
    wasSuperReady: false,
    bossRage: false,
    state: 'idle',
    stateTimer: 0,
    stateDuration: 0.3,
    stateProgress: 0,
    attackDidHit: false,
    attackWasBlocked: false,
    projectileSpawned: false,
    isSuperAttack: false,
    isExAttack: false,
    installTimer: 0,
    armorHits: 0,
    specialCooldown: 0,
    hitFlash: 0,
    barShake: 0,
    parryGlow: 0,
    parryCooldown: 0,
    invulnTimer: 0,
    airInvulnTimer: 0,
    throwInvulnTimer: 0,
    blockStunTimer: 0,
    guardStartAt: -10,
    justLanded: false,
    landingVx: 0,
    landingLag: 0,
    isFlipJump: false,
    jumpTimer: 0,
    flipDuration: 0.82,
    wakeupAt: -10,
    juggleState: false,
    juggleCount: 0,
    comboCount: 0,
    comboDamage: 0,
    comboScale: 1.0,
    comboHudCount: 0,
    comboHudDamage: 0,
    comboHudScale: 1.0,
    comboHudTimer: 0,
    comboPopTimer: 0,
    inputBuffer: { punch: 0, kick: 0, heavyPunch: 0, heavyKick: 0, diveKick: 0, special: 0, anti: 0, throwBtn: 0, jump: 0 },
    lastTapDir: 0,
    lastTapAt: -10,
    lastTapNeutral: false,
    stepSfxTimer: 0,
    afterimages: [],
    afterimageTick: 0,
    throwChecked: false,
    throwBack: false,
    throwTargetTechWindow: 0,
    lastFrameInfo: null,
    speechText: '',
    speechTimer: 0,
  };
}

export class GameEngine {
  constructor(canvas, headImages, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    // Crisp HiDPI backing-store scaling (up to 2x Retina sharpness for HUD/smears/vectors!)
    const rawDpr = typeof window !== 'undefined' && Number(window.devicePixelRatio) > 1 ? Math.min(2, window.devicePixelRatio) : 1;
    if (rawDpr > 1 && canvas && canvas.width === W && canvas.height === H) {
      this.dpr = rawDpr;
      canvas.width = Math.round(W * rawDpr);
      canvas.height = Math.round(H * rawDpr);
    }
    this.headImages = headImages;

    this.onMatchComplete = options.onMatchComplete || (() => {});
    this.onHUDUpdate = options.onHUDUpdate || (() => {});

    this.rafId = null;
    this.lastTime = 0;
    this.elapsed = 0;
    this.paused = false;
    this.remoteHostPaused = false;

    this.stage = null;
    this.mode = 'free'; // 'arcade' | 'free' | '2p' | 'dojo'
    this.difficulty = 'normal';
    this.ai = null;

    this.p1 = null;
    this.p2 = null;
    this.p1Rounds = 0;
    this.p2Rounds = 0;
    this.roundNum = 1;
    this.roundTimer = 99;
    this.score = 0;

    this.phase = 'idle'; // 'intro' | 'fight' | 'round_end' | 'match_end'
    this.phaseTimer = 0;
    this.bannerText = '';
    this.bannerSub = '';
    this.bannerColor = '#facc15';

    this.hitStopTimer = 0; // Hz-independent seconds!
    this.superFreezeTimer = 0;
    this.superCutIn = null; // { fighter, name, color, timer, maxTimer }
    this.slowMo = 1.0;
    this.dojoTimeScale = 1.0;
    this.showHitboxes = false;
    this.dojoHoldInput = null;
    this.dojoNoDamageResetTimer = 0;
    this.dojoP2Sparring = false;
    this.dojoDummyMode = 'idle'; // 'idle' | 'spar' | 'guard_all' | 'guard_after_first' | 'guard_low' | 'reversal'
    this.dojoAi = null;
    this.dojoRecording = false;
    this.dojoRecordedFrames = [];
    this.dojoPlayingBack = false;
    this.dojoPlaybackIdx = 0;
    this.p1InputHistory = []; // Live SF6-style scrolling Input History for Dojo!
    this.fixedAccumulator = 0;
    this.scheduledActions = []; // Deterministic dt-driven timer queue (replaces setTimeout!)
    this.shake = 0;
    this.superFlash = 0;
    this.impactPulse = 0;
    this.koPulse = 0;
    this.camZoom = 1.05;
    this.camFocusX = W * 0.5;
    this.camFocusY = H * 0.52;
    this.bannerTimer = 0;
    this.firstAttackAwarded = false;
    this.lastCountdownSec = 99;
    this.tacticalCallouts = []; // { side: 1|2, text, sub, color, life, maxLife }

    this.projectiles = [];
    this.particles = [];
    this.voiceTimeouts = [];
    this.voiceSeqToken = 0;
    this.introVoicesDone = true;
    this.introSafetyTimer = 0;
    this.roundEndVoicesDone = true;
    this.roundEndSafetyTimer = 0;
    this.isNetHost = false;
    this.isNetClient = false;
    this.netEvents = [];
    this.lastNetSentAt = 0;

    // Input providers set by main controller
    this.getInputs = options.getInputs || (() => ({ p1: {}, p2: {} }));
    this.onNetSnapshot = options.onNetSnapshot || (() => {});
    this.onClientLoopTick = options.onClientLoopTick || (() => {});
    this.prevInputs = { p1: {}, p2: {} };
  }

  _emitNetEvent(ev) {
    if (this.isNetHost) {
      this.netEvents.push(ev);
    }
  }

  _netSfx(method, ...args) {
    if (typeof soundEngine[method] === 'function') {
      soundEngine[method](...args);
    }
    this._emitNetEvent({ t: 'sfx', m: method, a: args });
  }

  _netVoiceSeq(keys, opts = {}) {
    soundEngine.playVoiceSequence(keys, opts);
    if (this.isNetHost) {
      const { onComplete, ...rest } = opts;
      this.netEvents.push({ t: 'vseq', keys, opts: rest });
    }
  }

  _netVoice(key, fallback, opts = {}) {
    soundEngine.playVoice(key, fallback, opts);
    if (this.isNetHost) {
      const { onComplete, ...rest } = opts;
      this.netEvents.push({ t: 'v', key, fallback, opts: rest });
    }
  }

  _netFighterVoice(fighterConfig, clipType, opts = {}) {
    soundEngine.playFighterVoice(fighterConfig, clipType, opts);
    if (this.isNetHost && fighterConfig) {
      const { onComplete, ...rest } = opts;
      this.netEvents.push({ t: 'fv', id: fighterConfig.id, clipType, opts: rest });
    }
  }

  startMatch({ p1Config, p2Config, stage, mode = 'free', difficulty = 'normal', initialScore = 0, isArcadeBoss = false, arcadeProgress = 1.0 }) {
    this.stop();
    this.stage = stage;
    this.mode = mode;
    this.isArcadeBoss = Boolean(isArcadeBoss);
    this.arcadeProgress = typeof arcadeProgress === 'number' ? Math.max(0, Math.min(1, arcadeProgress)) : 1.0;
    this.isNetHost = mode === 'net_host';
    this.isNetClient = false;
    this.netEvents = [];
    this.lastNetSentAt = 0;
    this.difficulty = difficulty;
    const aiStageProgress = mode === 'arcade' ? this.arcadeProgress : 1.0;
    this.ai = (mode === '2p' || mode === 'dojo' || mode === 'net_host') ? null : new FighterAI(difficulty, aiStageProgress);
    this.dojoAi = mode === 'dojo' ? new FighterAI('normal') : null;
    this.score = initialScore;
    this.dojoTimeScale = 1.0;
    this.showHitboxes = mode === 'dojo';
    this.dojoHoldInput = null;
    this.dojoP2Sparring = false;
    this.dojoP2SparTimer = 0;

    this.p1Config = p1Config;
    this.p2Config = p2Config;
    this.p1 = null;
    this.p2 = null;
    this.p1Rounds = 0;
    this.p2Rounds = 0;
    this.roundNum = 1;

    this._setupRound();
    this.paused = false;
    this.lastTime = performance.now();

    soundEngine.setTempoMultiplier(1.0);
    soundEngine.playMusic(this.stage?.musicKey);

    if (this.isNetHost) {
      this.onNetSnapshot(this.exportNetworkSnapshot());
    }

    if (!this.rafId) {
      const FIXED_DT = 1 / 60;
      this.fixedAccumulator = 0;
      const loop = (now) => {
        this.rafId = requestAnimationFrame(loop);
        const rawDt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
        this.lastTime = now;
        if (!this.paused) {
          // Fixed 60 Hz deterministic timestep accumulator (100% identical physics on 60/120/144 Hz!)
          this.fixedAccumulator += rawDt;
          let steps = 0;
          while (this.fixedAccumulator >= FIXED_DT && steps < 4) {
            this.update(FIXED_DT);
            this.fixedAccumulator -= FIXED_DT;
            steps += 1;
          }
        }
        this.render();
        if (this.isNetHost && (this.netEvents.length > 0 || now - this.lastNetSentAt >= 20)) {
          this.lastNetSentAt = now;
          this.onNetSnapshot(this.exportNetworkSnapshot());
        }
      };
      this.rafId = requestAnimationFrame(loop);
    }
  }

  startNetClientMatch({ p1Config, p2Config, stage, initialScore = 0 }) {
    this.stop();
    this.stage = stage;
    this.mode = 'net_client';
    this.isNetHost = false;
    this.isNetClient = true;
    this.netEvents = [];
    this.ai = null;
    this.score = initialScore;
    this.p1Config = p1Config;
    this.p2Config = p2Config;
    this.p1 = createFighterState(p1Config, 1, 270, stage.floorY);
    this.p2 = createFighterState(p2Config, 2, 690, stage.floorY);
    this.p2.altPalette = p1Config.id === p2Config.id;
    this.p1Rounds = 0;
    this.p2Rounds = 0;
    this.roundNum = 1;
    this.roundTimer = 99;
    this.phase = 'intro';
    this.phaseTimer = 2.0;
    this.bannerText = 'ROUND 1';
    this.bannerSub = stage.name;
    this.bannerColor = '#facc15';
    this.projectiles = [];
    this.particles = [];
    this.paused = false;
    this.lastTime = performance.now();

    soundEngine.preloadFighterVoices(p1Config.id);
    soundEngine.preloadFighterVoices(p2Config.id);
    soundEngine.setTempoMultiplier(1.0);
    soundEngine.playMusic(this.stage?.musicKey);

    if (!this.rafId) {
      const loop = (now) => {
        this.rafId = requestAnimationFrame(loop);
        const rawDt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
        this.lastTime = now;
        this.onClientLoopTick();
        // Smooth visual interpolation + local afterimages/camera/callouts on J2 online client!
        const lerp = Math.min(1, rawDt * 24);
        for (const f of [this.p1, this.p2]) {
          if (typeof f._netTargetX === 'number') {
            f.x += (f._netTargetX - f.x) * lerp;
            f.y += (f._netTargetY - f.y) * lerp;
          }
          if (['dash', 'backdash', 'spin_kick'].includes(f.state) || (f.state === 'special' && (f.isSuperAttack || f.isExAttack || f.installTimer > 0))) {
            f.afterimageTick = (f.afterimageTick || 0) + rawDt;
            if (f.afterimageTick >= 0.045) {
              f.afterimageTick = 0;
              this._spawnAfterimage(f);
            }
          }
          if (f.afterimages && f.afterimages.length > 0) {
            for (let i = f.afterimages.length - 1; i >= 0; i--) {
              f.afterimages[i].life -= rawDt;
              if (f.afterimages[i].life <= 0) f.afterimages.splice(i, 1);
            }
          }
        }
        if (this.superCutIn) {
          this.superCutIn.timer -= rawDt;
          if (this.superCutIn.timer <= 0) this.superCutIn = null;
        }
        for (let i = this.tacticalCallouts.length - 1; i >= 0; i--) {
          this.tacticalCallouts[i].life -= rawDt;
          if (this.tacticalCallouts[i].life <= 0) this.tacticalCallouts.splice(i, 1);
        }
        this._updateCamera(rawDt);
        this._updateParticles(rawDt);
        this._tickSpeech(rawDt);
        this.bannerTimer += rawDt;
        this.shake = Math.max(0, this.shake - rawDt * 28);
        this.superFlash = Math.max(0, this.superFlash - rawDt * 2.2);
        this.impactPulse = Math.max(0, this.impactPulse - rawDt * 2.4);
        this.koPulse = Math.max(0, this.koPulse - rawDt * 0.9);
        this.render();
      };
      this.rafId = requestAnimationFrame(loop);
    }
  }

  _packFighterSnap(f) {
    return {
      x: Math.round(f.x * 10) / 10,
      y: Math.round(f.y * 10) / 10,
      vx: Math.round(f.vx * 100) / 100,
      vy: Math.round(f.vy * 100) / 100,
      hp: f.hp,
      dhp: Math.round((f.displayHp ?? f.hp) * 10) / 10,
      ghp: Math.round((f.greyHp || 0) * 10) / 10,
      gm: Math.round((f.guardMeter ?? 100) * 10) / 10,
      sm: Math.round(f.superMeter * 10) / 10,
      st: f.state,
      sp: Math.round((f.stateProgress || 0) * 1000) / 1000,
      sd: f.stateDuration,
      stT: Math.round((f.stateTimer || 0) * 1000) / 1000,
      fa: f.facing,
      sa: f.isSuperAttack ? 1 : 0,
      ex: f.isExAttack ? 1 : 0,
      it: Math.round((f.installTimer || 0) * 10) / 10,
      pg: Math.round((f.parryGlow || 0) * 100) / 100,
      fj: f.isFlipJump ? 1 : 0,
      jt: Math.round((f.jumpTimer || 0) * 1000) / 1000,
      fd: f.flipDuration || 0.6,
      hf: Math.round((f.hitFlash || 0) * 100) / 100,
      sg: Math.round((f.superGlow || 0) * 100) / 100,
      br: f.bossRage ? 1 : 0,
      cc: f.comboHudCount || f.comboCount || 0,
      cd: f.comboHudDamage || f.comboDamage || 0,
      cs: Math.round((f.comboHudScale || f.comboScale || 1.0) * 100) / 100,
      tx: f.speechText || '',
      tt: Math.round((f.speechTimer || 0) * 10) / 10,
    };
  }

  _applyFighterSnap(f, s) {
    if (!f || !s) return;
    if (Math.abs((f.x || 0) - s.x) > 120 || typeof f._netTargetX !== 'number') {
      f.x = s.x;
      f.y = s.y;
    }
    f._netTargetX = s.x;
    f._netTargetY = s.y;
    f.vx = s.vx;
    f.vy = s.vy;
    f.hp = s.hp;
    f.displayHp = s.dhp ?? s.hp;
    f.greyHp = s.ghp || 0;
    f.guardMeter = s.gm ?? 100;
    f.superMeter = s.sm;
    f.state = s.st;
    f.stateProgress = s.sp;
    f.stateDuration = s.sd;
    f.stateTimer = s.stT;
    f.facing = s.fa;
    f.isSuperAttack = Boolean(s.sa);
    f.isExAttack = Boolean(s.ex);
    f.installTimer = s.it || 0;
    f.parryGlow = s.pg || 0;
    f.isFlipJump = Boolean(s.fj);
    f.jumpTimer = s.jt;
    f.flipDuration = s.fd;
    f.hitFlash = s.hf;
    f.superGlow = s.sg;
    f.bossRage = Boolean(s.br);
    f.comboCount = s.cc;
    f.comboHudCount = s.cc;
    f.comboHudDamage = s.cd || 0;
    f.comboHudScale = s.cs || 1.0;
    if (s.cc >= 2) f.comboHudTimer = 1.2;
    f.speechText = s.tx;
    f.speechTimer = s.tt;
  }

  exportNetworkSnapshot() {
    return {
      ph: this.phase,
      pa: this.paused ? 1 : 0,
      pt: Math.round(this.phaseTimer * 100) / 100,
      rt: Math.round(this.roundTimer * 100) / 100,
      rn: this.roundNum,
      r1: this.p1Rounds,
      r2: this.p2Rounds,
      sc: this.score,
      bt: this.bannerText,
      bs: this.bannerSub,
      bc: this.bannerColor,
      sh: Math.round(this.shake * 10) / 10,
      sf: Math.round(this.superFlash * 100) / 100,
      sft: Math.round((this.superFreezeTimer || 0) * 100) / 100,
      ip: Math.round((this.impactPulse || 0) * 100) / 100,
      kp: Math.round((this.koPulse || 0) * 100) / 100,
      sci: this.superCutIn
        ? {
            pi: this.superCutIn.fighter.playerIndex,
            name: this.superCutIn.name,
            color: this.superCutIn.color,
            timer: Math.round(this.superCutIn.timer * 100) / 100,
            maxTimer: this.superCutIn.maxTimer,
            isCritical: this.superCutIn.isCritical,
          }
        : null,
      el: Math.round(this.elapsed * 1000) / 1000,
      p1: this._packFighterSnap(this.p1),
      p2: this._packFighterSnap(this.p2),
      pj: this.projectiles.map((p) => ({
        kind: p.kind,
        owner: p.owner,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        vx: p.vx,
        vy: p.vy,
        beamLen: p.beamLen,
        isSuper: p.isSuper,
        isEx: p.isEx,
        trapArmed: p.trapArmed,
        telegraphTimer: p.telegraphTimer || 0,
        life: Math.round((p.life || 0) * 100) / 100,
        spin: p.spin,
        color: p.color,
        title: p.title,
        clashed: p.clashed,
        returning: p.returning,
      })),
      ev: this.netEvents.splice(0),
    };
  }

  applyNetworkSnapshot(snap) {
    if (!snap || !this.isNetClient || !this.p1 || !this.p2) return;
    this.remoteHostPaused = Boolean(snap.pa);
    if (snap.bt && snap.bt !== this.bannerText) this.bannerTimer = 0;
    this.phase = snap.ph;
    this.phaseTimer = snap.pt;
    this.roundTimer = snap.rt;
    this.roundNum = snap.rn;
    this.p1Rounds = snap.r1;
    this.p2Rounds = snap.r2;
    this.score = snap.sc;
    this.bannerText = snap.bt || '';
    this.bannerSub = snap.bs || '';
    this.bannerColor = snap.bc || '#facc15';
    this.shake = Math.max(this.shake, snap.sh || 0);
    this.superFlash = Math.max(this.superFlash, snap.sf || 0);
    this.superFreezeTimer = snap.sft || 0;
    this.impactPulse = Math.max(this.impactPulse, snap.ip || 0);
    this.koPulse = Math.max(this.koPulse, snap.kp || 0);
    if (snap.sci) {
      this.superCutIn = {
        fighter: snap.sci.pi === 1 ? this.p1 : this.p2,
        name: snap.sci.name,
        color: snap.sci.color,
        timer: snap.sci.timer,
        maxTimer: snap.sci.maxTimer,
        isCritical: snap.sci.isCritical,
      };
    }
    this.elapsed = snap.el;

    this._applyFighterSnap(this.p1, snap.p1);
    this._applyFighterSnap(this.p2, snap.p2);
    this.projectiles = snap.pj || [];

    const lowHp = this.p1.hp <= 28 || this.p2.hp <= 28;
    soundEngine.setRoundIntensity(this.roundNum, lowHp && this.phase === 'fight');

    for (const ev of snap.ev || []) {
      if (ev.t === 'sparks') {
        this._spawnSparks(ev.x, ev.y, ev.c, ev.n, ev.style || 'hit');
      } else if (ev.t === 'dust') {
        this._spawnDust(ev.x, ev.y, ev.n);
      } else if (ev.t === 'text') {
        this._spawnFloatingText(ev.x, ev.y, ev.txt, ev.c, ev.fs || 20);
      } else if (ev.t === 'callout') {
        this._pushTacticalCallout(ev.side, ev.txt, ev.sub, ev.c);
      } else if (ev.t === 'sfx') {
        if (typeof soundEngine[ev.m] === 'function') {
          soundEngine[ev.m](...(ev.a || []));
        }
      } else if (ev.t === 'vseq') {
        soundEngine.playVoiceSequence(ev.keys, ev.opts || {});
      } else if (ev.t === 'v') {
        soundEngine.playVoice(ev.key, ev.fallback, ev.opts || {});
      } else if (ev.t === 'fv') {
        const cfg = ev.id === this.p1Config.id ? this.p1Config : ev.id === this.p2Config.id ? this.p2Config : null;
        if (cfg) soundEngine.playFighterVoice(cfg, ev.clipType, ev.opts || {});
      } else if (ev.t === 'match_end') {
        this.onMatchComplete({
          winnerIndex: ev.winnerIndex,
          winner: ev.winnerIndex === 1 ? this.p1Config : this.p2Config,
          loser: ev.winnerIndex === 1 ? this.p2Config : this.p1Config,
          p1Rounds: ev.p1Rounds,
          p2Rounds: ev.p2Rounds,
          score: ev.score,
        });
      }
    }

    this.onHUDUpdate({
      p1SuperReady: this.p1.superMeter >= 100,
      p2SuperReady: this.p2.superMeter >= 100,
      p1ExReady: this.p1.superMeter >= 50,
      p2ExReady: this.p2.superMeter >= 50,
    });
  }

  setStage(stage) {
    if (!stage) return;
    this.stage = stage;
    for (const f of [this.p1, this.p2]) {
      if (f && f.y >= stage.floorY - 8) {
        f.y = stage.floorY;
      } else if (f) {
        f.y = Math.min(f.y, stage.floorY);
      }
    }
    soundEngine.playMusic(stage.musicKey);
  }

  setDojoTimeScale(scale) {
    this.dojoTimeScale = scale;
  }

  setShowHitboxes(enabled) {
    this.showHitboxes = !!enabled;
  }

  setDojoP2Sparring(enabled) {
    this.dojoP2Sparring = !!enabled;
    this.dojoDummyMode = enabled ? 'spar' : 'idle';
  }

  setDojoDummyMode(mode) {
    this.dojoDummyMode = mode || 'idle';
    this.dojoP2Sparring = this.dojoDummyMode === 'spar';
    if (this.dojoDummyMode !== 'playback') this.dojoPlayingBack = false;
  }

  toggleDojoRecord() {
    if (this.mode !== 'dojo') return false;
    if (this.dojoRecording) {
      this.dojoRecording = false;
      this._pushTacticalCallout(1, 'GRABACIÓN LISTA', `${this.dojoRecordedFrames.length} FRAMES · [4] REPRODUCIR`, '#22c55e');
    } else {
      this.dojoPlayingBack = false;
      this.dojoRecordedFrames = [];
      this.dojoRecording = true;
      this._pushTacticalCallout(2, '● GRABANDO RIVAL...', 'CONTROLA A J2 (MÁX 4s · [3] PARAR)', '#ef4444');
    }
    return this.dojoRecording;
  }

  toggleDojoPlayback() {
    if (this.mode !== 'dojo' || !this.dojoRecordedFrames.length) {
      this._pushTacticalCallout(1, 'SIN GRABACIÓN', 'PULSA [3] PARA GRABAR SECUENCIA', '#fb923c');
      return false;
    }
    this.dojoRecording = false;
    this.dojoPlayingBack = !this.dojoPlayingBack;
    this.dojoPlaybackIdx = 0;
    this._pushTacticalCallout(
      2,
      this.dojoPlayingBack ? '▶ REPRODUCIENDO RIVAL' : '⏹ REPRODUCCIÓN DETENIDA',
      this.dojoPlayingBack ? 'BUCLE ACTIVO ([4] PARAR)' : '',
      '#38bdf8'
    );
    return this.dojoPlayingBack;
  }

  _getDojoDummyInput(dt, rawP1In = {}) {
    if (this.dojoRecording) {
      // Mirror P1 input onto P2 dummy and record up to 240 frames (4s @ 60 Hz)
      const frame = {
        left: !!rawP1In.left,
        right: !!rawP1In.right,
        up: !!rawP1In.up,
        down: !!rawP1In.down,
        punch: !!rawP1In.punch,
        kick: !!rawP1In.kick,
        heavyPunch: !!rawP1In.heavyPunch,
        heavyKick: !!rawP1In.heavyKick,
        diveKick: !!rawP1In.diveKick,
        special: !!rawP1In.special,
        anti: !!rawP1In.anti,
        block: !!rawP1In.block,
        throwBtn: !!rawP1In.throwBtn,
      };
      this.dojoRecordedFrames.push(frame);
      if (this.dojoRecordedFrames.length >= 240) {
        this.toggleDojoRecord();
      }
      return frame;
    }
    if (this.dojoPlayingBack && this.dojoRecordedFrames.length > 0) {
      const frame = this.dojoRecordedFrames[this.dojoPlaybackIdx % this.dojoRecordedFrames.length];
      this.dojoPlaybackIdx = (this.dojoPlaybackIdx + 1) % this.dojoRecordedFrames.length;
      return frame;
    }
    if (this.dojoDummyMode === 'spar') {
      if (!this.dojoAi) this.dojoAi = new FighterAI('normal');
      return this.dojoAi.update(dt, this.p2, this.p1, this.projectiles);
    }
    if (this.dojoDummyMode === 'guard_all') {
      const isLow = ['crouch_kick', 'tactical_slide'].includes(this.p1.state);
      return { block: true, down: isLow };
    }
    if (this.dojoDummyMode === 'guard_low') {
      return { block: true, down: true };
    }
    if (this.dojoDummyMode === 'guard_after_first') {
      const shouldGuard = this.p1.comboCount >= 1 || this.p2.state === 'hit' || this.p2.blockStunTimer > 0;
      return shouldGuard ? { block: true, down: ['crouch_kick', 'tactical_slide'].includes(this.p1.state) } : {};
    }
    if (this.dojoDummyMode === 'reversal') {
      if (this.p2.blockStunTimer > 0) return { block: true, punch: true };
      if (this.elapsed - (this.p2.wakeupAt || -10) <= 0.14) return { anti: true };
      return { block: true, down: ['crouch_kick', 'tactical_slide'].includes(this.p1.state) };
    }
    return {};
  }

  triggerDojoAction(action) {
    if (!this.p1 || !this.p2 || !this.stage) return;
    this.phase = 'fight';
    this.bannerText = '';
    const heldHold = this.dojoHoldInput;
    this.dojoHoldInput = null;

    if (action === 'reset' || action === 'reset_left' || action === 'reset_right') {
      const p1X = action === 'reset_left' ? 190 : action === 'reset_right' ? 770 : 340;
      const p2X = action === 'reset_left' ? 105 : action === 'reset_right' ? 855 : 540;
      this.p1.x = p1X;
      this.p1.y = this.stage.floorY;
      this.p1.vx = 0;
      this.p1.vy = 0;
      this.p1.hp = 100;
      this.p1.displayHp = 100;
      this.p1.greyHp = 0;
      this.p1.guardMeter = 100;
      this.p1.state = 'idle';
      this.p1.facing = p2X >= p1X ? 1 : -1;
      this.p2.x = p2X;
      this.p2.y = this.stage.floorY;
      this.p2.vx = 0;
      this.p2.vy = 0;
      this.p2.hp = 100;
      this.p2.displayHp = 100;
      this.p2.greyHp = 0;
      this.p2.guardMeter = 100;
      this.p2.state = 'idle';
      this.p2.facing = p1X >= p2X ? 1 : -1;
      this.projectiles = [];
      return;
    }

    if (action === 'walk_fwd' || action === 'walk_back' || action === 'crouch' || action === 'block') {
      const map = {
        walk_fwd: this.p1.facing === 1 ? { right: true } : { left: true },
        walk_back: this.p1.facing === 1 ? { left: true } : { right: true },
        crouch: { down: true },
        block: { block: true },
      };
      this.dojoHoldInput = map[action];
      this.p1.state = 'idle';
      this.p1.y = this.stage.floorY;
      return;
    }

    if (action === 'idle') {
      this.p1.vx = 0;
      this.p1.vy = 0;
      this.p1.y = this.stage.floorY;
      this.p1.isFlipJump = false;
      this.p1.jumpTimer = 0;
      this.p1.state = 'idle';
      return;
    }

    if (action === 'jump') {
      const spd = this.p1.config.physics.walkSpeed;
      const vx = heldHold?.right
        ? spd * (this.p1.facing === 1 ? 1.42 : 1.18)
        : heldHold?.left
          ? -spd * (this.p1.facing === -1 ? 1.42 : 1.18)
          : 0;
      this._startJump(this.p1, vx, this.stage.floorY);
      return;
    }

    if (action === 'hit') {
      this._setState(this.p1, 'hit', 0.48);
      this.p1.hitFlash = 0.14;
      return;
    }

    if (action === 'ko') {
      this.p1.vx = -this.p1.facing * 4.5;
      this.p1.vy = -6.0;
      this._setState(this.p1, 'knockdown', 1.15);
      return;
    }

    if (action === 'victory') {
      this.p1.vx = 0;
      this.p1.vy = 0;
      this.p1.y = this.stage.floorY;
      this._setState(this.p1, 'victory', 2.2);
      this.p1.speechText = this.p1.config.quotes.win;
      this.p1.speechTimer = Math.max(2.2, soundEngine.clipDuration(`${this.p1.config.id}:win`, 2.2) + 0.4);
      soundEngine.playConfirm();
      if (this.p1.config.id === 'luise' && !soundEngine.hasVoiceClip('luise', 'win')) {
        soundEngine.playLaugh(1.14);
      }
      soundEngine.playFighterVoice(this.p1.config, 'win', {
        urgent: true,
        preferClipOnly: this.p1.config.id !== 'luise',
      });
      this._spawnSparks(this.p1.x, this.p1.y - 190, '#facc15', 10);
      return;
    }

    if (action === 'jump_kick') {
      this.p1.y = this.stage.floorY - 90;
      this.p1.vy = -5.5;
      this.p1.vx = this.p1.facing * 2.2;
      this._setState(this.p1, 'jump_kick', 0.48);
      return;
    }

    if (action === 'special') {
      this._startSpecial(this.p1, false, false);
      return;
    }

    if (action === 'ex') {
      this.p1.superMeter = Math.max(50, this.p1.superMeter);
      this.p1.specialCooldown = 0;
      this._startSpecial(this.p1, false, true);
      return;
    }

    if (action === 'dash') {
      this._startDash(this.p1, false, this.stage.floorY);
      return;
    }

    if (action === 'throw') {
      this._startThrow(this.p1, this.p2);
      return;
    }

    if (action === 'super') {
      this.p1.superMeter = 100;
      this.p1.specialCooldown = 0;
      this._startSuperSpecial(this.p1);
      return;
    }

    if (action === 'spin_kick') {
      this._startSpinKick(this.p1);
      return;
    }

    if (action === 'command_tech') {
      this._startArchetypeSpecial2(this.p1, false);
      return;
    }

    if (action === 'anti') {
      this._startAntiAir(this.p1);
      return;
    }

    const spec = getNormalAttackSpec(this.p1, action);
    if (spec) {
      this.p1.vx = action === 'fwd_kick' ? this.p1.facing * 4.4 : action === 'fwd_punch' ? this.p1.facing * 3.0 : 0;
      this.p1.vy = 0;
      this.p1.y = this.stage.floorY;
      this.p1.armorHits = spec.armor || 0;
      this._setState(this.p1, action, spec.dur);
    }
  }

  _clearVoiceTimeouts() {
    if (!this.voiceTimeouts.length) return;
    for (const id of this.voiceTimeouts) clearTimeout(id);
    this.voiceTimeouts = [];
  }

  _scheduleVoiceTimeout(fn, delayMs) {
    const id = setTimeout(fn, delayMs);
    this.voiceTimeouts.push(id);
    return id;
  }

  stop() {
    this._clearVoiceTimeouts();
    soundEngine.stopVoice();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setPaused(paused) {
    this.paused = paused;
    this.lastTime = performance.now();
    if (this.isNetHost && this.p1 && this.p2) {
      this.onNetSnapshot(this.exportNetworkSnapshot());
    }
  }

  _setupRound() {
    this._clearVoiceTimeouts();
    const floorY = this.stage.floorY;
    const prevP1Super = this.p1 ? this.p1.superMeter : 0;
    const prevP2Super = this.p2 ? this.p2.superMeter : 0;

    const isDojo = this.mode === 'dojo';
    this.p1 = createFighterState(this.p1Config, 1, isDojo ? 320 : 270, floorY);
    this.p2 = createFighterState(this.p2Config, 2, isDojo ? 520 : 690, floorY);
    this.p2.altPalette = this.p1Config.id === this.p2Config.id;
    this.p2.bossRage = Boolean(this.isArcadeBoss && this.p1Rounds >= 1);
    this.p1.superMeter = isDojo ? 100 : prevP1Super;
    this.p2.superMeter = prevP2Super;

    soundEngine.preloadFighterVoices(this.p1.config.id);
    soundEngine.preloadFighterVoices(this.p2.config.id);

    this.projectiles = [];
    this.particles = [];
    this.tacticalCallouts = [];
    this.scheduledActions = [];
    this.roundTimer = 99;
    this.lastCountdownSec = 99;
    this.firstAttackAwarded = false;
    this.hitStopTimer = 0;
    this.superFreezeTimer = 0;
    this.superCutIn = null;
    this.slowMo = 1.0;
    this.shake = 0;
    this.superFlash = 0;
    this.impactPulse = 0;
    this.koPulse = 0;
    this.camZoom = 1.05;
    this.camFocusX = W * 0.5;
    this.camFocusY = H * 0.52;
    this.bannerTimer = 0;
    soundEngine.setRoundIntensity(this.roundNum, false);

    if (isDojo) {
      this.phase = 'fight';
      this.phaseTimer = 0;
      this.bannerText = '';
      this.bannerSub = '';
      return;
    }

    const hasP1RealIntro = this.roundNum === 1 && soundEngine.hasVoiceClip(this.p1.config.id, 'intro');
    const hasP2RealIntro = this.roundNum === 1 && soundEngine.hasVoiceClip(this.p2.config.id, 'intro');
    const isRoundOne = this.roundNum === 1;
    this.voiceSeqToken = (this.voiceSeqToken || 0) + 1;
    const roundToken = this.voiceSeqToken;
    this.phase = 'intro';
    this.introVoicesDone = !soundEngine.voiceEnabled;
    this.introSafetyTimer = soundEngine.voiceEnabled ? (isRoundOne ? 25.0 : 8.0) : 0;
    this.phaseTimer = soundEngine.voiceEnabled ? (isRoundOne ? 4.2 : 2.8) : (isRoundOne ? 2.4 : 1.9);
    this.bannerText = `ROUND ${this.roundNum}`;
    this.bannerSub =
      this.p2.bossRage
        ? '🔥 ¡JEFE RON DESATA SU FURIA!'
        : this.roundNum === 3
          ? '¡ASALTO DECISIVO!'
          : this.roundNum === 2
            ? '¡A REPARTIR ALBARANES!'
            : this.stage.name;
    this.bannerColor = '#facc15';

    const playFighterIntro = (fighter, hasReal, onDone) => {
      if (roundToken !== this.voiceSeqToken || (this.phase !== 'intro' && this.phase !== 'fight')) return;
      fighter.speechText = fighter.config.quotes.intro;
      if (hasReal && soundEngine.voiceEnabled) {
        fighter.speechTimer = 10.0;
        this._netFighterVoice(fighter.config, 'intro', {
          urgent: false,
          preferClipOnly: true,
          onComplete: () => {
            fighter.speechTimer = Math.min(fighter.speechTimer || 0, 0.55);
            if (roundToken !== this.voiceSeqToken) return;
            onDone();
          },
        });
      } else {
        fighter.speechTimer = 1.9;
        if (fighter.config.id === 'luise' && !hasReal && soundEngine.voiceEnabled) {
          this._netSfx('playLaugh', 1.06);
        }
        this._scheduleVoiceTimeout(onDone, 850);
      }
    };

    if (!soundEngine.voiceEnabled) {
      if (isRoundOne) {
        this._scheduleVoiceTimeout(() => {
          playFighterIntro(this.p1, false, () => {
            playFighterIntro(this.p2, false, () => {});
          });
        }, 450);
      }
      return;
    }

    const hasStageClip = soundEngine.hasVoiceClip('announcer', `stage_${this.stage.id}`);
    const roundSeq =
      this.roundNum === 1
        ? (hasStageClip ? ['announcer:round_1', `announcer:stage_${this.stage.id}`] : ['announcer:round_1'])
        : this.roundNum === 2
          ? ['announcer:round_2', 'announcer:a_repartir_albaranes']
          : ['announcer:round_3', 'announcer:asalto_decisivo'];
    this._netVoiceSeq(roundSeq, {
      fallbackText: this.roundNum === 1 ? `Round 1. ${this.stage.name}` : `Round ${this.roundNum}`,
      pitch: 0.78,
      rate: 1.05,
      urgent: true,
      preferClipOnly: false,
      overlapTailMs: 0,
      onComplete: () => {
        if (roundToken !== this.voiceSeqToken) return;
        if (isRoundOne && !hasStageClip) {
          soundEngine.playStageAnnounce(this.stage.id);
        }
        if (!isRoundOne) {
          this.introVoicesDone = true;
          this.phaseTimer = Math.min(this.phaseTimer, 0.85);
          return;
        }
        this._scheduleVoiceTimeout(() => {
          playFighterIntro(this.p1, hasP1RealIntro, () => {
            this._scheduleVoiceTimeout(() => {
              playFighterIntro(this.p2, hasP2RealIntro, () => {
                if (roundToken !== this.voiceSeqToken) return;
                this.introVoicesDone = true;
                this.phaseTimer = Math.min(this.phaseTimer, 0.85);
              });
            }, 220);
          });
        }, 180);
      },
    });
  }

  _boxesOverlap(a, b) {
    if (!a || !b) return false;
    return a.x1 <= b.x2 && a.x2 >= b.x1 && a.y1 <= b.y2 && a.y2 >= b.y1;
  }

  _panForX(x) {
    return Math.max(-0.85, Math.min(0.85, ((x - W * 0.5) / (W * 0.5)) * 0.85));
  }

  _triggerHaptic(level = 'light') {
    const patterns = {
      block: 14,
      light: 18,
      heavy: 38,
      parry: [18, 25, 32],
      counter: [26, 20, 44],
      super: [40, 28, 65],
      ko: [70, 35, 110],
    };
    const pat = patterns[level] || 20;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pat);
      }
      const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
      const strong = level === 'ko' || level === 'super' ? 0.95 : level === 'counter' || level === 'heavy' ? 0.65 : 0.30;
      const weak = level === 'parry' ? 0.75 : strong * 0.6;
      const dur = level === 'ko' ? 240 : level === 'super' ? 180 : level === 'heavy' || level === 'counter' ? 110 : 55;
      for (const pad of pads) {
        if (pad?.vibrationActuator?.playEffect) {
          pad.vibrationActuator.playEffect('dual-rumble', {
            startDelay: 0,
            duration: dur,
            weakMagnitude: weak,
            strongMagnitude: strong,
          }).catch(() => {});
        }
      }
    } catch {
      // Ignore unsupported haptics
    }
  }

  _pushTacticalCallout(side, text, sub = '', color = '#facc15') {
    this._emitNetEvent({ t: 'callout', side, txt: text, sub, c: color });
    this.tacticalCallouts.push({ side, text, sub, color, life: 1.35, maxLife: 1.35 });
    if (this.tacticalCallouts.length > 6) {
      this.tacticalCallouts.shift();
    }
  }

  _setBanner(text, sub, color) {
    this.bannerText = text;
    this.bannerSub = sub;
    this.bannerColor = color;
    this.bannerTimer = 0;
  }

  _updateCamera(rawDt) {
    if (!this.p1 || !this.p2 || !this.stage) return;
    const dist = Math.abs(this.p2.x - this.p1.x);
    let targetZoom = 1.05 + Math.max(0, Math.min(1, (540 - dist) / 420)) * 0.08;
    let targetX = (this.p1.x + this.p2.x) * 0.5;
    let targetY = H * 0.52 + Math.min(0, (Math.min(this.p1.y, this.p2.y) - this.stage.floorY) * 0.14);

    if (this.superCutIn && this.superCutIn.timer > 0) {
      targetZoom = 1.18;
      targetX = this.superCutIn.fighter.x;
      targetY = Math.max(210, this.superCutIn.fighter.y - 115);
    } else if (this.phase === 'round_end' && this.koPulse > 0.15) {
      targetZoom = 1.20;
      const loser = this.p1.hp <= 0 ? this.p1 : this.p2;
      targetX = (this.p1.x + this.p2.x) * 0.5 * 0.4 + loser.x * 0.6;
      targetY = H * 0.50;
    }

    const lerp = Math.min(1, rawDt * 8.5);
    this.camZoom += (targetZoom - this.camZoom) * lerp;
    this.camFocusX += (targetX - this.camFocusX) * lerp;
    this.camFocusY += (targetY - this.camFocusY) * lerp;
  }

  _updateFighterMeters(f, opp, dt) {
    if (f.barShake > 0) f.barShake = Math.max(0, f.barShake - dt * 24);
    if (f.parryGlow > 0) f.parryGlow = Math.max(0, f.parryGlow - dt);
    if (f.installTimer > 0) f.installTimer = Math.max(0, f.installTimer - dt);
    if (f.airInvulnTimer > 0) f.airInvulnTimer = Math.max(0, f.airInvulnTimer - dt);
    if (f.throwInvulnTimer > 0) f.throwInvulnTimer = Math.max(0, f.throwInvulnTimer - dt);
    if (f.landingLag > 0) f.landingLag = Math.max(0, f.landingLag - dt);
    if (f.comboPopTimer > 0) f.comboPopTimer = Math.max(0, f.comboPopTimer - dt);

    // Delayed red HP bar drains smoothly after opponent stops comboing
    const beingHit = ['hit', 'knockdown', 'guard_crush'].includes(f.state);
    if (f.displayHp > f.hp) {
      if (!beingHit) {
        f.displayHp = Math.max(f.hp, f.displayHp - 38 * dt);
      }
    } else {
      f.displayHp = f.hp;
    }

    // Recoverable grey health regenerates gradually when not taking hits
    if (f.greyHp > 0 && f.hp > 0) {
      if (f.greyRegenDelay > 0) {
        f.greyRegenDelay = Math.max(0, f.greyRegenDelay - dt);
      } else if (!beingHit) {
        const heal = Math.min(f.greyHp, 9 * dt);
        f.hp = Math.min(f.maxHp, f.hp + heal);
        f.greyHp = Math.max(0, f.greyHp - heal);
        f.displayHp = Math.max(f.displayHp, f.hp);
      }
    }

    // Guard Gauge regeneration when not actively blocking
    if (f.guardMeter < 100 && !['block', 'crouch_block', 'guard_crush'].includes(f.state)) {
      f.guardMeter = Math.min(100, f.guardMeter + 16 * dt);
    }

    // True Combo Counter: resets the instant defender exits hitstun/knockdown/guard_crush!
    const oppStillStunned = ['hit', 'knockdown', 'guard_crush'].includes(opp.state) || opp.juggleState;
    if (f.comboCount > 0 && !oppStillStunned) {
      f.comboCount = 0;
      f.comboDamage = 0;
      f.comboScale = 1.0;
    }
    if (f.comboHudTimer > 0) {
      f.comboHudTimer = Math.max(0, f.comboHudTimer - dt);
      if (f.comboHudTimer <= 0 && f.comboCount === 0) {
        f.comboHudCount = 0;
        f.comboHudDamage = 0;
      }
    }

    // Super Ready audio chime on hitting 100% meter!
    const isSuperReady = f.superMeter >= 100;
    if (isSuperReady && !f.wasSuperReady && this.phase === 'fight') {
      this._netSfx('playSuperReady', this._panForX(f.x));
    }
    f.wasSuperReady = isSuperReady;

    // Fade motion afterimages
    if (f.afterimages && f.afterimages.length > 0) {
      for (let i = f.afterimages.length - 1; i >= 0; i--) {
        f.afterimages[i].life -= dt;
        if (f.afterimages[i].life <= 0) f.afterimages.splice(i, 1);
      }
    }
  }

  _spawnAfterimage(f, tintColor = null) {
    if (!f.afterimages) f.afterimages = [];
    f.afterimages.push({
      x: f.x,
      y: f.y,
      vx: f.vx,
      vy: f.vy,
      facing: f.facing,
      state: f.state,
      progress: f.stateProgress,
      life: 0.19,
      maxLife: 0.19,
      tintColor:
        tintColor ||
        (f.isSuperAttack
          ? 'rgba(239, 68, 68, 0.58)'
          : f.installTimer > 0
            ? 'rgba(34, 197, 94, 0.54)'
            : f.isExAttack
              ? 'rgba(250, 204, 21, 0.62)'
              : 'rgba(56, 189, 248, 0.52)'),
    });
    if (f.afterimages.length > 6) f.afterimages.shift();
  }

  _scheduleAction(delaySec, fn) {
    this.scheduledActions.push({ delay: delaySec, fn });
  }

  _tickScheduledActions(dt) {
    for (let i = this.scheduledActions.length - 1; i >= 0; i--) {
      this.scheduledActions[i].delay -= dt;
      if (this.scheduledActions[i].delay <= 0) {
        const act = this.scheduledActions[i];
        this.scheduledActions.splice(i, 1);
        act.fn();
      }
    }
  }

  _canHitTarget(defender, { allowJuggle = true } = {}) {
    if (!defender || defender.invulnTimer > 0 || defender.state === 'ko' || defender.state === 'grabbed' || defender.state === 'thrown') return false;
    // Global OTG immunity + Global deterministic juggle cap (max 3 hits per launch!)
    if (defender.state === 'knockdown') {
      if (!allowJuggle || !defender.juggleState || (defender.juggleCount || 0) >= 3) return false;
    }
    if (defender.juggleState && (defender.juggleCount || 0) >= 3) return false;
    return true;
  }

  _recordFrameData(attacker, { move, startupF, activeF, recoveryF, remRecF, oppStunSec, status, height = 'mid' }) {
    const adv =
      status === 'parried'
        ? -remRecF - 4
        : Math.round((oppStunSec * 60) - remRecF);
    attacker.lastFrameInfo = {
      move,
      startup: Math.max(1, startupF),
      active: Math.max(1, activeF),
      recovery: Math.max(1, recoveryF),
      adv,
      status,
      height,
    };
  }

  _recordDojoInputHistory(input) {
    const u = !!input.up;
    const d = !!input.down;
    const l = !!input.left;
    const r = !!input.right;
    let dir = '●';
    if (u && l) dir = '↖';
    else if (u && r) dir = '↗';
    else if (d && l) dir = '↙';
    else if (d && r) dir = '↘';
    else if (u) dir = '↑';
    else if (d) dir = '↓';
    else if (l) dir = '←';
    else if (r) dir = '→';

    let btns = '';
    if (input.punch) btns += '👊';
    if (input.heavyPunch) btns += '💥';
    if (input.kick) btns += '🦶';
    if (input.heavyKick) btns += '🦵';
    if (input.diveKick) btns += '🦅';
    if (input.special) btns += '🔥';
    if (input.anti) btns += '⬆️';
    if (input.block) btns += '🛡️';
    if (input.throwBtn) btns += '🤝';
    const sig = `${dir}|${btns}`;
    const last = this.p1InputHistory[0];
    if (last && last.sig === sig) {
      last.frames = Math.min(999, last.frames + 1);
    } else {
      this.p1InputHistory.unshift({ sig, dir, btns, frames: 1 });
      if (this.p1InputHistory.length > 11) this.p1InputHistory.pop();
    }
  }

  _latchInputsDuringFreeze() {
    if (this.phase !== 'fight' || !this.p1 || !this.p2) return;
    const inputs = this.getInputs();
    const isDojo = this.mode === 'dojo';
    const p1In = isDojo && this.dojoHoldInput ? { ...this.dojoHoldInput } : (inputs.p1 || {});
    const p2In = (this.mode === '2p' || this.mode === 'net_host') ? (inputs.p2 || {}) : (this.prevInputs.p2 || {});
    if (isDojo) this._recordDojoInputHistory(p1In);

    const BUF_WIN = 0.085;
    for (const [f, inp, prev] of [[this.p1, p1In, this.prevInputs.p1 || {}], [this.p2, p2In, this.prevInputs.p2 || {}]]) {
      if (inp.punch && !prev.punch) f.inputBuffer.punch = BUF_WIN;
      if (inp.kick && !prev.kick) f.inputBuffer.kick = BUF_WIN;
      if (inp.heavyPunch && !prev.heavyPunch) f.inputBuffer.heavyPunch = BUF_WIN;
      if (inp.heavyKick && !prev.heavyKick) f.inputBuffer.heavyKick = BUF_WIN;
      if (inp.diveKick && !prev.diveKick) f.inputBuffer.diveKick = BUF_WIN;
      if (inp.special && !prev.special) f.inputBuffer.special = BUF_WIN;
      if (inp.anti && !prev.anti) f.inputBuffer.anti = BUF_WIN;
      if (inp.throwBtn && !prev.throwBtn) f.inputBuffer.throwBtn = BUF_WIN;
      if (inp.up && !prev.up) f.inputBuffer.jump = BUF_WIN;
      if (inp.superJump && !prev.superJump) f.inputBuffer.superJump = BUF_WIN;
      this._recordMotionDir(f, inp);
    }
    this.prevInputs = { p1: { ...p1In }, p2: { ...p2In } };
  }

  update(rawDt) {
    const dt = rawDt * this.slowMo * (this.mode === 'dojo' ? this.dojoTimeScale : 1.0);
    const freezeDt = this.mode === 'dojo' ? dt : rawDt;
    this.elapsed += dt;
    this.bannerTimer += rawDt;

    if (this.shake > 0) this.shake = Math.max(0, this.shake - rawDt * 28);
    if (this.superFlash > 0) this.superFlash = Math.max(0, this.superFlash - rawDt * 2.2);
    if (this.impactPulse > 0) this.impactPulse = Math.max(0, this.impactPulse - rawDt * 2.4);
    if (this.koPulse > 0) this.koPulse = Math.max(0, this.koPulse - rawDt * 0.9);

    for (let i = this.tacticalCallouts.length - 1; i >= 0; i--) {
      this.tacticalCallouts[i].life -= rawDt;
      if (this.tacticalCallouts[i].life <= 0) this.tacticalCallouts.splice(i, 1);
    }

    if (this.superCutIn) {
      this.superCutIn.timer -= rawDt;
      if (this.superCutIn.timer <= 0) this.superCutIn = null;
    }

    this._updateCamera(rawDt);

    // Cinematic Super-Freeze (Hz-independent seconds — latches inputs so ZERO button taps are eaten!)
    if (this.superFreezeTimer > 0) {
      this._latchInputsDuringFreeze();
      this.superFreezeTimer = Math.max(0, this.superFreezeTimer - freezeDt);
      this._updateParticles(rawDt * 0.25);
      return;
    }

    // Impact HitStop (Hz-independent seconds — latches inputs so ZERO combo/reversal taps are eaten!)
    if (this.hitStopTimer > 0) {
      this._latchInputsDuringFreeze();
      this.hitStopTimer = Math.max(0, this.hitStopTimer - freezeDt);
      this._updateParticles(dt * 0.35);
      return;
    }

    // Dynamic round & low-HP music tempo intensity!
    const lowHp = this.p1.hp <= 28 || this.p2.hp <= 28;
    soundEngine.setRoundIntensity(this.roundNum, lowHp && this.phase === 'fight');

    if (this.phase === 'intro') {
      this.phaseTimer -= rawDt;
      this.introSafetyTimer = Math.max(0, this.introSafetyTimer - rawDt);
      if ((!this.introVoicesDone || soundEngine.isVoicePlaying()) && this.introSafetyTimer > 0 && this.bannerText !== '¡FIGHT!') {
        this.phaseTimer = Math.max(this.phaseTimer, 0.90);
      }
      if (this.phaseTimer <= 0.75 && this.bannerText !== '¡FIGHT!') {
        this._setBanner('¡FIGHT!', '¡A REPARTIR ALBARANES!', '#ef4444');
        this._netSfx('playConfirm');
        const fightKey = this.roundNum % 2 === 1 ? 'announcer:fight' : 'announcer:fight_2';
        this._netVoice(fightKey, '¡Fight!', {
          pitch: 0.72,
          rate: 1.15,
          urgent: true,
          preferClipOnly: false,
        });
      }
      if (this.phaseTimer <= 0) {
        this.phase = 'fight';
        this.bannerText = '';
      }
      this._tickSpeech(dt);
      return;
    }

    if (this.phase === 'round_end') {
      this.phaseTimer -= rawDt;
      this.roundEndSafetyTimer = Math.max(0, this.roundEndSafetyTimer - rawDt);
      if ((!this.roundEndVoicesDone || soundEngine.isVoicePlaying()) && this.roundEndSafetyTimer > 0) {
        this.phaseTimer = Math.max(this.phaseTimer, 0.45);
      }
      if (this.slowMo < 1.0) {
        this.slowMo = Math.min(1.0, this.slowMo + rawDt * 0.9);
      }
      this._updateFighterPhysicsOnly(this.p1, dt);
      this._updateFighterPhysicsOnly(this.p2, dt);
      this._updateFighterMeters(this.p1, this.p2, rawDt);
      this._updateFighterMeters(this.p2, this.p1, rawDt);
      this._updateParticles(dt);
      this._tickSpeech(dt);

      if (this.phaseTimer <= 0) {
        if (this.p1Rounds >= 2 || this.p2Rounds >= 2) {
          this.phase = 'match_end';
          const winnerIndex = this.p1Rounds >= 2 ? 1 : 2;
          this._emitNetEvent({
            t: 'match_end',
            winnerIndex,
            p1Rounds: this.p1Rounds,
            p2Rounds: this.p2Rounds,
            score: this.score,
          });
          this.onMatchComplete({
            winnerIndex,
            winner: winnerIndex === 1 ? this.p1.config : this.p2.config,
            loser: winnerIndex === 1 ? this.p2.config : this.p1.config,
            p1Rounds: this.p1Rounds,
            p2Rounds: this.p2Rounds,
            score: this.score,
          });
        } else {
          this.roundNum += 1;
          this._setupRound();
        }
      }
      return;
    }

    if (this.phase === 'match_end') {
      this._updateParticles(dt);
      return;
    }

    // --- FIGHT PHASE ---
    const isDojo = this.mode === 'dojo';
    if (!isDojo) {
      this.roundTimer = Math.max(0, this.roundTimer - dt);
      const secLeft = Math.ceil(this.roundTimer);
      if (secLeft <= 10 && secLeft > 0 && secLeft < this.lastCountdownSec) {
        this.lastCountdownSec = secLeft;
        this._netSfx('playCountdownTick', secLeft <= 5);
      }
      if (this.roundTimer <= 0) {
        this._finishRoundByTime();
        return;
      }
    }

    const inputs = this.getInputs();
    const rawP1In = inputs.p1 || {};
    if (
      rawP1In.left || rawP1In.right || rawP1In.up || rawP1In.down ||
      rawP1In.punch || rawP1In.kick || rawP1In.heavyPunch || rawP1In.heavyKick || rawP1In.diveKick ||
      rawP1In.block || rawP1In.special || rawP1In.throwBtn
    ) {
      this.dojoHoldInput = null;
    }
    const p1In = isDojo && this.dojoHoldInput ? { ...this.dojoHoldInput } : rawP1In;
    if (isDojo) {
      this._recordDojoInputHistory(p1In);
    }
    let p2In = {};
    if (isDojo) {
      p2In = this._getDojoDummyInput(dt, rawP1In);
      this._dojoLastDummyInput = p2In;
    } else if (this.mode === '2p' || this.mode === 'net_host') {
      p2In = inputs.p2 || {};
    } else if (this.ai) {
      p2In = this.ai.update(dt, this.p2, this.p1, this.projectiles);
    }

    this._tickScheduledActions(dt);
    this._updateFighter(this.p1, this.p2, p1In, this.prevInputs.p1, dt);
    this._updateFighter(this.p2, this.p1, p2In, this.prevInputs.p2, dt);

    this.prevInputs = {
      p1: { ...p1In },
      p2: { ...p2In },
    };

    this._resolvePushbox();
    this._updateProjectiles(dt);
    this._updateFighterMeters(this.p1, this.p2, dt);
    this._updateFighterMeters(this.p2, this.p1, dt);
    this._updateParticles(dt);
    this._tickSpeech(dt);

    if (isDojo) {
      this.dojoNoDamageResetTimer += dt;
      if (this.dojoNoDamageResetTimer >= 1.2) {
        if (this.p2.hp < this.p2.maxHp) {
          this.p2.hp = Math.min(this.p2.maxHp, this.p2.hp + 55 * dt);
          this.p2.displayHp = Math.max(this.p2.displayHp, this.p2.hp);
        }
        if (this.p1.hp < this.p1.maxHp) {
          this.p1.hp = Math.min(this.p1.maxHp, this.p1.hp + 55 * dt);
          this.p1.displayHp = Math.max(this.p1.displayHp, this.p1.hp);
        }
        if (this.p2.state === 'ko' && this.p2.hp > 10) {
          this.p2.state = 'idle';
          this.p2.stateTimer = 0;
          this.p2.stateProgress = 0;
          this.p2.invulnTimer = 0.25;
        }
      }
      if (this.p1.superMeter < 100 && this.p1.state !== 'special') {
        this.p1.superMeter = Math.min(100, this.p1.superMeter + 45 * dt);
      }
    } else if (this.p1.hp <= 0 || this.p2.hp <= 0) {
      this._finishRoundByKO();
    }

    this.onHUDUpdate({
      p1SuperReady: this.p1.superMeter >= 100,
      p2SuperReady: this.p2.superMeter >= 100,
      p1ExReady: this.p1.superMeter >= 50,
      p2ExReady: this.p2.superMeter >= 50,
    });
  }

  _tickSpeech(dt) {
    for (const f of [this.p1, this.p2]) {
      if (f.speechTimer > 0) {
        f.speechTimer -= dt;
        if (f.speechTimer <= 0) f.speechText = '';
      }
    }
  }

  _updateFighterPhysicsOnly(f, dt) {
    const floorY = this.stage.floorY;
    const step = dt * 60;
    f.x += f.vx * step;
    f.y += f.vy * step;
    if (f.y < floorY) {
      f.vy += GRAVITY * step;
    } else {
      f.y = floorY;
      f.vy = 0;
      f.vx *= Math.pow(0.82, step);
    }
    f.x = Math.max(ARENA_LEFT, Math.min(ARENA_RIGHT, f.x));
    if (f.hitFlash > 0) f.hitFlash -= dt;
    f.stateTimer += dt;
  }

  _canStartNormalSpecial(f) {
    if (f.specialCooldown > 0) return false;
    const spType = f.config.special.type;
    const isMulti = ['book_throw', 'rollo_fleje', 'pellet_shot'].includes(spType);
    const maxProj = isMulti ? 3 : 1;
    const activeOwned = this.projectiles.filter((p) => p.owner === f.playerIndex && !p.isSuper && !p.trapArmed).length;
    if (!this._isRushSpecial(f) && activeOwned >= maxProj) return false;
    return true;
  }

  _startDash(f, isBack, floorY) {
    const spd = f.config.physics.walkSpeed;
    f.state = isBack ? 'backdash' : 'dash';
    f.stateTimer = 0;
    f.stateDuration = isBack ? 0.25 : 0.21;
    f.stateProgress = 0;
    f.attackDidHit = false;
    f.vx = isBack ? -f.facing * spd * 2.25 : f.facing * spd * 2.55;
    if (isBack) {
      f.throwInvulnTimer = 0.24; // Frame 1 throw invulnerability!
      f.invulnTimer = 0.10;
    }
    this._spawnDust(f.x, floorY, 6);
    this._spawnAfterimage(f);
    this._netSfx('playDash', isBack, this._panForX(f.x));
  }

  /** Launch aerial divekick (from air directly, or short hop into diagonal divekick from ground). */
  _startDiveKickFromButton(f, opp, grounded) {
    if (Math.abs(opp.x - f.x) > 12) f.facing = opp.x >= f.x ? 1 : -1;
    f.attackDidHit = false;
    f.attackWasBlocked = false;
    f.isExAttack = false;
    if (grounded) {
      f.y = this.stage.floorY - 12;
      f.vy = -8.6;
      f.vx = f.facing * 8.4;
      this._spawnDust(f.x, this.stage.floorY, 5);
    } else {
      f.vx = f.facing * 9.0;
      f.vy = Math.max(f.vy, 7.6);
    }
    soundEngine.playAccessibilityCue('overhead', this._panForX(f.x));
    this._netSfx('playWhoosh', true, this._panForX(f.x));
    this._spawnFloatingText(f.x, f.y - 190, '🦅 ¡PICADO AÉREO!', '#38bdf8', 17);
    this._setState(f, 'air_divekick', grounded ? 0.56 : 0.42);
  }

  /** Launch a normal or command-normal attack with unified SFX, armor, cue, and ground velocity. */
  _startNormalAttack(f, opp, move, grounded, durScale, chainFwdPunch = false) {
    if (!grounded && Math.abs(opp.x - f.x) > 12) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }
    const cue =
      move === 'jump_punch' || move === 'jump_kick' || move === 'fwd_punch'
        ? 'overhead'
        : move === 'crouch_kick'
          ? 'low'
          : null;
    if (cue) soundEngine.playAccessibilityCue(cue, this._panForX(f.x));
    const spec = getNormalAttackSpec(f, move);
    this._netSfx('playWhoosh', spec.heavy, this._panForX(f.x));
    this._setState(f, move, spec.dur * durScale);
    f.armorHits = spec.armor || 0;
    if (grounded) {
      if (move === 'fwd_kick') f.vx = f.facing * 4.4;
      else if (move === 'fwd_punch') f.vx = f.facing * (chainFwdPunch ? 3.0 : 2.6);
      else if (move === 'kick') f.vx = f.facing * 1.6;
      else if (move === 'punch') f.vx = f.facing * 1.4;
      else f.vx = 0;
    }
  }

  _tryExecuteSpecialOrCancel(f, opp, input, { allowChain = false, allowSpecial = false, allowSuper = false, isCancel = false }) {
    const floorY = this.stage.floorY;
    const grounded = f.y >= floorY - 1;
    const buf = f.inputBuffer;
    const hasPunch = buf.punch > 0;
    const hasKick = buf.kick > 0;
    const hasHeavyPunch = buf.heavyPunch > 0;
    const hasHeavyKick = buf.heavyKick > 0;
    const hasSpecial = buf.special > 0;
    const hasAnti = buf.anti > 0;
    const chordEx = hasPunch && hasKick;
    const canEx = f.superMeter >= 50;
    const isReversal = !isCancel && this.elapsed - (f.wakeupAt || -10) <= 0.14;

    // 0. Airborne Specials (🔥 or ↓↘→ + 👊 in mid-air: Air Divekick / Air Projectile!)
    if (!grounded) {
      if (allowSpecial && f.state === 'jump' && f.y < floorY - 42 && (input.normalSpecial || hasSpecial || (hasPunch && this._matchMotion(f, 'qcf')))) {
        const useEx = hasSpecial ? canEx : (chordEx && canEx);
        buf.special = 0;
        buf.punch = 0;
        if (useEx) buf.kick = 0;
        f.motionBuf = [];
        this._startAirSpecial(f, useEx);
        return true;
      }
      return false;
    }

    // 1. Super Art (100% meter) — always highest priority on cancel or 🔥 press
    if (allowSuper && hasSpecial && f.superMeter >= 100 && (isCancel || f.specialCooldown <= 0)) {
      buf.special = 0;
      buf.punch = 0;
      buf.kick = 0;
      if (isCancel && ['special', 'anti', 'spin_kick', 'tactical_slide', 'command_grab'].includes(f.state)) {
        this._pushTacticalCallout(f.playerIndex, 'SUPER CANCEL!', '', '#facc15');
      } else if (isReversal) {
        this._pushTacticalCallout(f.playerIndex, 'REVERSAL!', 'SÚPER', '#38bdf8');
      }
      this._startSuperSpecial(f);
      return true;
    }

    // 2. EX Overdrive (50-99%) or 1-tap Normal Magia (0-49%) via 🔥 button (neutral or special-cancel)
    if (allowSpecial && ((input.exSpecial && canEx) || (hasSpecial && f.superMeter < 100))) {
      if (isCancel || this._canStartNormalSpecial(f)) {
        const useEx = canEx;
        buf.special = 0;
        f.motionBuf = [];
        if (isReversal) this._pushTacticalCallout(f.playerIndex, 'REVERSAL!', useEx ? 'EX OVERDRIVE' : 'MAGIA', useEx ? '#facc15' : '#fb923c');
        this._startSpecial(f, false, useEx);
        return true;
      }
    }

    // 3. Motion Specials / EX Specials (QCF clean roll beats accidental DP when walking forward!)
    if (allowSpecial) {
      if (hasAnti || (hasPunch && this._matchMotion(f, 'dp'))) {
        buf.anti = 0;
        buf.punch = 0;
        const useEx = chordEx && canEx;
        if (useEx) buf.kick = 0;
        f.motionBuf = [];
        if (isReversal) this._pushTacticalCallout(f.playerIndex, 'REVERSAL!', useEx ? 'EX ANTIAÉREO' : 'ANTIAÉREO', '#38bdf8');
        this._startAntiAir(f, useEx);
        return true;
      }
      if (input.normalSpecial || (hasPunch && this._matchMotion(f, 'qcf'))) {
        if (isCancel || this._canStartNormalSpecial(f)) {
          const useEx = chordEx && canEx;
          buf.punch = 0;
          if (useEx) buf.kick = 0;
          f.motionBuf = [];
          if (isReversal) this._pushTacticalCallout(f.playerIndex, 'REVERSAL!', useEx ? 'EX' : '', '#facc15');
          this._startSpecial(f, false, useEx);
          return true;
        }
      }
      if (input.spinKick || (hasKick && this._matchMotion(f, 'spin'))) {
        const useEx = chordEx && canEx;
        buf.kick = 0;
        if (useEx) buf.punch = 0;
        f.motionBuf = [];
        this._startSpinKick(f, useEx);
        return true;
      }
      if (input.commandTech || (hasPunch && this._matchMotion(f, 'qcb'))) {
        const useEx = chordEx && canEx;
        buf.punch = 0;
        if (useEx) buf.kick = 0;
        f.motionBuf = [];
        this._startArchetypeSpecial2(f, useEx);
        return true;
      }
    }

    // 4. Chain Cancel: Light normal -> Heavy normal / Command Normal
    if (allowChain) {
      const holdingToward = (f.facing === 1 && input.right) || (f.facing === -1 && input.left);
      const installSpeed = f.installTimer > 0 ? 0.85 : 1.0;
      if (hasHeavyKick) {
        buf.heavyKick = 0;
        this._startNormalAttack(f, opp, 'fwd_kick', true, installSpeed);
        return true;
      }
      if (buf.diveKick > 0) {
        buf.diveKick = 0;
        this._startDiveKickFromButton(f, opp, true);
        return true;
      }
      if (hasHeavyPunch) {
        buf.heavyPunch = 0;
        this._startNormalAttack(f, opp, 'fwd_punch', true, installSpeed, true);
        return true;
      }
      if (hasKick) {
        buf.kick = 0;
        const move = input.down ? 'crouch_kick' : holdingToward ? 'fwd_kick' : 'kick';
        this._startNormalAttack(f, opp, move, true, installSpeed);
        return true;
      }
      if (hasPunch && holdingToward && !input.down) {
        buf.punch = 0;
        this._startNormalAttack(f, opp, 'fwd_punch', true, installSpeed, true);
        return true;
      }
    }

    return false;
  }

  _performGuardReversal(f, opp) {
    f.superMeter = Math.max(0, f.superMeter - 25);
    f.blockStunTimer = 0;
    f.invulnTimer = 0.24;
    f.parryGlow = 0.35;
    const pushDir = opp.x >= f.x ? 1 : -1;
    const oppInvuln = opp.invulnTimer > 0;
    const oppBlocking = ['block', 'crouch_block'].includes(opp.state) || (['idle', 'walk', 'crouch'].includes(opp.state) && this._isHoldingAway(opp));

    this._netSfx('playGuardReversal', this._panForX(f.x));
    this._triggerHaptic('heavy');

    if (oppInvuln || oppBlocking) {
      // Baitable Guard Reversal! If opponent baited & blocked/invulned, 0 damage and -8f punishable recovery!
      this._setState(f, 'anti', 0.42);
      f.attackWasBlocked = true;
      if (!oppInvuln) {
        opp.vx = pushDir * 4.6;
        opp.state = 'block';
        opp.blockStunTimer = 0.28;
        this._spawnSparks((f.x + opp.x) * 0.5, f.y - 125, '#38bdf8', 12, 'shield');
      }
      this.hitStopTimer = 0.08;
      this.shake = 6;
      this._pushTacticalCallout(f.playerIndex, 'REVERSAL BLOQUEADO!', '-8F CASTIGABLE', '#fb923c');
      this._recordFrameData(f, { move: 'guard_reversal', startupF: 6, activeF: 4, recoveryF: 15, remRecF: 22, oppStunSec: 0.28, status: 'blocked', height: 'mid' });
      return;
    }

    this._setState(f, 'anti', 0.30);
    f.attackDidHit = true;
    opp.vx = pushDir * 10.2;
    opp.vy = -4.2;
    this._setState(opp, 'hit', 0.28);
    opp.greyHp = Math.min(opp.maxHp - opp.hp, (opp.greyHp || 0) + 4);
    opp.hp = Math.max(1, opp.hp - 4);
    opp.greyRegenDelay = 1.4;
    this.hitStopTimer = 0.11;
    this.shake = 10;
    this.impactPulse = 0.85;
    this._spawnSparks((f.x + opp.x) * 0.5, f.y - 125, '#38bdf8', 18, 'shockwave');
    this._pushTacticalCallout(f.playerIndex, 'GUARD REVERSAL!', '-25% BARRA · LIBERADO', '#38bdf8');
    this._recordFrameData(f, { move: 'guard_reversal', startupF: 6, activeF: 4, recoveryF: 8, remRecF: 8, oppStunSec: 0.28, status: 'hit', height: 'mid' });
  }

  _updateFighter(f, opp, input, prevInput, dt) {
    const floorY = this.stage.floorY;
    const step = dt * 60;
    const grounded = f.y >= floorY - 1;
    const installSpeedMult = f.installTimer > 0 ? 1.18 : 1.0;
    f.justLanded = false;
    f.landingVx = 0;

    if (f.specialCooldown > 0) f.specialCooldown -= step;
    if (f.hitFlash > 0) f.hitFlash -= dt;
    if (f.invulnTimer > 0) f.invulnTimer -= dt;
    if (f.blockStunTimer > 0) f.blockStunTimer -= dt;
    if (f.superGlow > 0) f.superGlow -= dt;
    if (f.parryCooldown > 0) f.parryCooldown = Math.max(0, f.parryCooldown - dt);
    if (f.throwTargetTechWindow > 0) f.throwTargetTechWindow = Math.max(0, f.throwTargetTechWindow - dt);

    // 5-frame Input Buffer (~0.085 s) so inputs pressed just before recovery ends are NEVER eaten!
    const justPunch = !!input.punch && !prevInput.punch;
    const justKick = !!input.kick && !prevInput.kick;
    const justHeavyPunch = !!input.heavyPunch && !prevInput.heavyPunch;
    const justHeavyKick = !!input.heavyKick && !prevInput.heavyKick;
    const justDiveKick = !!input.diveKick && !prevInput.diveKick;
    const justSpecial = !!input.special && !prevInput.special;
    const justAnti = !!input.anti && !prevInput.anti;
    const justThrowBtn = !!input.throwBtn && !prevInput.throwBtn;
    const justJump = !!input.up && !prevInput.up;
    const justSuperJump = !!input.superJump && !prevInput.superJump;

    const buf = f.inputBuffer;
    for (const k of Object.keys(buf)) {
      if (buf[k] > 0) buf[k] = Math.max(0, buf[k] - dt);
    }
    const BUF_WIN = 0.085;
    if (justPunch) buf.punch = BUF_WIN;
    if (justKick) buf.kick = BUF_WIN;
    if (justHeavyPunch) buf.heavyPunch = BUF_WIN;
    if (justHeavyKick) buf.heavyKick = BUF_WIN;
    if (justDiveKick) buf.diveKick = BUF_WIN;
    if (justSpecial) buf.special = BUF_WIN;
    if (justAnti) buf.anti = BUF_WIN;
    if (justThrowBtn) buf.throwBtn = BUF_WIN;
    if (justJump) buf.jump = BUF_WIN;
    if (justSuperJump) buf.superJump = BUF_WIN;

    // Track when defender starts holding guard/back for Perfect Parry (with anti-mash cooldown!)
    const holdingAwayNow = (f.facing === 1 && input.left) || (f.facing === -1 && input.right);
    const holdingAwayPrev = (f.facing === 1 && prevInput.left) || (f.facing === -1 && prevInput.right);
    const holdingTowardNow = (f.facing === 1 && input.right) || (f.facing === -1 && input.left);
    const guardNow = Boolean(input.block || holdingAwayNow);
    const guardPrev = Boolean(prevInput.block || holdingAwayPrev);
    if (guardNow && !guardPrev) {
      if (this.elapsed - (f.guardStartAt || -10) < 0.24) {
        // Anti-mash penalty: rapid repeated block taps lock out Perfect Parry for 0.26s!
        f.parryCooldown = 0.26;
      } else if (f.parryCooldown <= 0) {
        f.guardStartAt = this.elapsed;
      }
    }

    // Track double-tap forward/backward for Dash / Backdash (reset on down so ↓↘→ / ←↓← never trigger dash!)
    const dirX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const prevDirX = (prevInput.right ? 1 : 0) - (prevInput.left ? 1 : 0);
    let triggeredDashDir = input.dashDir || 0;
    if (input.down) {
      f.lastTapDir = 0;
      f.lastTapNeutral = false;
    } else if (dirX === 0 && prevDirX !== 0) {
      f.lastTapNeutral = true;
    } else if (dirX !== 0 && dirX !== prevDirX) {
      if (f.lastTapNeutral && f.lastTapDir === dirX && this.elapsed - f.lastTapAt <= 0.26) {
        triggeredDashDir = dirX;
        f.lastTapDir = 0;
        f.lastTapNeutral = false;
      } else {
        f.lastTapDir = dirX;
        f.lastTapAt = this.elapsed;
        f.lastTapNeutral = false;
      }
    }

    // Record directional motion buffer relative to facing (arcade stick history)
    this._recordMotionDir(f, input);

    // Auto-face opponent when in neutral states on the ground
    if (grounded && ['idle', 'walk', 'crouch', 'block', 'crouch_block'].includes(f.state)) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    // Spawn motion afterimages during explosive states & Install Mode!
    if (
      ['dash', 'backdash', 'spin_kick', 'tactical_slide', 'air_divekick'].includes(f.state) ||
      f.installTimer > 0 ||
      (f.state === 'special' && (f.isSuperAttack || f.isExAttack || this._isRushSpecial(f)))
    ) {
      f.afterimageTick = (f.afterimageTick || 0) + dt;
      if (f.afterimageTick >= (f.installTimer > 0 && f.state === 'walk' ? 0.08 : 0.042)) {
        f.afterimageTick = 0;
        this._spawnAfterimage(f);
      }
    }

    let actionHandled = false;

    // 1. REAL 9-Frame Post-Contact Throw Tech Window (0.15 s) while grabbed OR pre-contact startup!
    const wantsTech = buf.throwBtn > 0 || (buf.punch > 0 && buf.kick > 0) || (input.block && buf.punch > 0);
    if (wantsTech && ((f.state === 'grabbed' && f.throwTargetTechWindow > 0 && opp.state === 'throw_lock') || (opp.state === 'throw' && !opp.throwChecked && Math.abs(opp.x - f.x) < 124 && grounded))) {
      buf.throwBtn = 0;
      buf.punch = 0;
      buf.kick = 0;
      this._resolveThrowTech(opp, f);
      actionHandled = true;
    }

    // 2. Guard Reversal (→ + 🛡️ or 🔥 during blockstun, costs 25% meter, breaks corner pressure!)
    if (!actionHandled && grounded && f.blockStunTimer > 0 && f.superMeter >= 25 && Math.abs(opp.x - f.x) < 165) {
      if ((holdingTowardNow && (buf.punch > 0 || justSpecial || (input.block && !prevInput.block))) || (input.block && justPunch)) {
        buf.punch = 0;
        buf.special = 0;
        this._performGuardReversal(f, opp);
        actionHandled = true;
      }
    }

    // 3. Advance timed states
    const timedStates = [
      'punch', 'kick', 'crouch_punch', 'crouch_kick', 'fwd_punch', 'fwd_kick',
      'jump_punch', 'jump_kick', 'special', 'anti', 'spin_kick', 'tactical_slide', 'command_grab', 'air_divekick',
      'throw', 'throw_lock', 'throw_slam', 'throw_recovery', 'grabbed', 'thrown', 'throw_whiff', 'dash', 'backdash',
      'hit', 'knockdown', 'wakeup', 'guard_crush', 'victory',
    ];
    if (!actionHandled && timedStates.includes(f.state)) {
      f.stateTimer += dt;
      f.stateProgress = Math.min(1, f.stateTimer / Math.max(0.05, f.stateDuration));

      if (['punch', 'kick', 'crouch_punch', 'crouch_kick', 'fwd_punch', 'fwd_kick', 'jump_punch', 'jump_kick'].includes(f.state)) {
        this._checkNormalAttackHit(f, opp);
      } else if (f.state === 'special') {
        this._updateSpecialBehavior(f, opp, dt);
      } else if (f.state === 'anti') {
        this._updateAntiAirBehavior(f, opp);
      } else if (f.state === 'spin_kick') {
        this._updateSpinKickBehavior(f, opp);
      } else if (f.state === 'tactical_slide') {
        this._updateTacticalSlideBehavior(f, opp);
      } else if (f.state === 'command_grab') {
        this._updateCommandGrabBehavior(f, opp);
      } else if (f.state === 'air_divekick') {
        this._updateAirDivekickBehavior(f, opp);
      } else if (f.state === 'throw') {
        this._updateThrowBehavior(f, opp);
      } else if (f.state === 'throw_slam') {
        this._updateThrowSlamBehavior(f, opp);
      } else if (f.state === 'throw_lock') {
        // Hold opponent in place during the 9-frame Throw Tech reaction window!
        f.vx = 0;
        if (opp.state === 'grabbed') {
          opp.x = Math.max(ARENA_LEFT, Math.min(ARENA_RIGHT, f.x + f.facing * 64));
          opp.vx = 0;
        }
      }

      // Cancel Windows (crouch_kick & fwd_punch are NOT special-cancelable on block for true competitive risk/reward!)
      if (grounded) {
        if (f.state === 'dash' && f.stateProgress >= 0.65) {
          actionHandled = this._tryExecuteSpecialOrCancel(f, opp, input, { allowChain: true, allowSpecial: true, allowSuper: true, isCancel: false });
        } else if ((f.attackDidHit || f.attackWasBlocked) && ['punch', 'crouch_punch'].includes(f.state) && f.stateProgress <= 0.85) {
          actionHandled = this._tryExecuteSpecialOrCancel(f, opp, input, { allowChain: true, allowSpecial: true, allowSuper: true, isCancel: true });
        } else if ((f.attackDidHit || f.attackWasBlocked) && ['kick', 'fwd_kick'].includes(f.state) && f.stateProgress <= 0.85) {
          actionHandled = this._tryExecuteSpecialOrCancel(f, opp, input, { allowChain: false, allowSpecial: true, allowSuper: true, isCancel: true });
        } else if (f.attackDidHit && f.state === 'fwd_punch' && f.stateProgress <= 0.85) {
          actionHandled = this._tryExecuteSpecialOrCancel(f, opp, input, { allowChain: false, allowSpecial: true, allowSuper: true, isCancel: true });
        } else if (f.attackDidHit && f.state === 'crouch_kick' && f.stateProgress <= 0.85) {
          actionHandled = this._tryExecuteSpecialOrCancel(f, opp, input, { allowChain: false, allowSpecial: false, allowSuper: true, isCancel: true });
        } else if (f.attackDidHit && ['special', 'anti', 'spin_kick', 'tactical_slide'].includes(f.state) && !f.isSuperAttack && f.stateProgress <= 0.85) {
          actionHandled = this._tryExecuteSpecialOrCancel(f, opp, input, { allowChain: false, allowSpecial: false, allowSuper: true, isCancel: true });
        }
      }

      if (!actionHandled && f.stateTimer >= f.stateDuration) {
        if (f.state === 'throw_lock') {
          // 9-frame tech window expired without escape -> execute full Throw Slam!
          this._executeThrowSlam(f, opp, false);
          actionHandled = true;
        } else if (f.state === 'knockdown') {
          f.juggleState = false;
          f.juggleCount = 0;
          const backRoll = holdingAwayNow;
          this._setState(f, 'wakeup', backRoll ? 0.22 : 0.12);
          f.invulnTimer = backRoll ? 0.20 : 0.12;
          f.throwInvulnTimer = backRoll ? 0.24 : 0.15;
          if (backRoll) {
            f.vx = -f.facing * 7.4;
            this._spawnDust(f.x, floorY, 6);
            this._spawnAfterimage(f, 'rgba(56, 189, 248, 0.58)');
            this._spawnFloatingText(f.x, f.y - 170, '🔄 ¡RODAR ATRÁS!', '#38bdf8', 15);
          }
        } else {
          if (f.state === 'wakeup') {
            f.wakeupAt = this.elapsed;
            f.invulnTimer = 0;
          } else if (f.state === 'guard_crush') {
            f.guardMeter = 100;
          }
          f.state = grounded ? 'idle' : 'jump';
          f.stateTimer = 0;
          f.stateProgress = 0;
          f.isSuperAttack = false;
          f.isExAttack = false;
          f.armorHits = 0;
        }
      }
    }

    // Hold active blockstun pose briefly on blocked impact
    if (!actionHandled && grounded && f.blockStunTimer > 0) {
      f.state = input.down ? 'crouch_block' : 'block';
      f.vx *= Math.pow(0.82, step);
    }

    // 4. Neutral movement / attack transitions (NO early returns — physics ALWAYS integrates below!)
    const canAct = !actionHandled && ['idle', 'walk', 'crouch', 'jump', 'block', 'crouch_block'].includes(f.state) && f.blockStunTimer <= 0 && f.landingLag <= 0;
    if (canAct) {
      const holdingAway = holdingAwayNow;
      const holdingToward = holdingTowardNow;
      const oppAttacking = ['punch', 'kick', 'crouch_punch', 'crouch_kick', 'fwd_punch', 'fwd_kick', 'jump_punch', 'jump_kick', 'special', 'anti', 'spin_kick', 'tactical_slide', 'air_divekick'].includes(opp.state);
      const oppProjThreat = this.projectiles.some((p) => p.owner !== f.playerIndex && Math.abs(p.x - f.x) < 185);
      const anyAtkBuf =
        buf.punch > 0 ||
        buf.kick > 0 ||
        buf.heavyPunch > 0 ||
        buf.heavyKick > 0 ||
        buf.diveKick > 0 ||
        buf.special > 0 ||
        buf.anti > 0 ||
        buf.throwBtn > 0;
      const wantsThrow =
        buf.throwBtn > 0 ||
        (buf.punch > 0 && buf.kick > 0 && !this._matchMotion(f, 'qcf') && !this._matchMotion(f, 'dp') && !this._matchMotion(f, 'spin')) ||
        (input.block && buf.punch > 0);
      const installDurScale = f.installTimer > 0 ? 0.85 : 1.0;

      if (grounded && triggeredDashDir !== 0 && !input.down && !anyAtkBuf) {
        this._startDash(f, triggeredDashDir !== f.facing, floorY);
      } else if (grounded && wantsThrow && !input.down) {
        buf.throwBtn = 0;
        buf.punch = 0;
        buf.kick = 0;
        this._startThrow(f, opp, !holdingToward);
      } else if (this._tryExecuteSpecialOrCancel(f, opp, input, { allowChain: false, allowSpecial: true, allowSuper: true, isCancel: false })) {
        // Executed special / EX / anti / spin / command_grab / slide / air_special / super
      } else if (buf.special > 0 && grounded) {
        buf.special = 0;
      } else if (buf.heavyPunch > 0) {
        buf.heavyPunch = 0;
        this._startNormalAttack(f, opp, grounded ? 'fwd_punch' : 'jump_punch', grounded, installDurScale);
      } else if (buf.heavyKick > 0) {
        buf.heavyKick = 0;
        this._startNormalAttack(f, opp, grounded ? 'fwd_kick' : 'jump_kick', grounded, installDurScale);
      } else if (buf.diveKick > 0) {
        buf.diveKick = 0;
        this._startDiveKickFromButton(f, opp, grounded);
      } else if (buf.punch > 0) {
        buf.punch = 0;
        const move = !grounded ? 'jump_punch' : input.down ? 'crouch_punch' : holdingToward ? 'fwd_punch' : 'punch';
        this._startNormalAttack(f, opp, move, grounded, installDurScale);
      } else if (buf.kick > 0) {
        buf.kick = 0;
        const move = !grounded ? 'jump_kick' : input.down ? 'crouch_kick' : holdingToward ? 'fwd_kick' : 'kick';
        this._startNormalAttack(f, opp, move, grounded, installDurScale);
      } else {
        const oppNearAttack = oppAttacking && Math.abs(opp.x - f.x) < 195 && opp.invulnTimer <= 0;
        const activelyGuarding = input.block || (holdingAway && (oppNearAttack || oppProjThreat));
        if (grounded && input.down && activelyGuarding) {
          f.state = 'crouch_block';
          f.vx = 0;
        } else if (grounded && !input.down && activelyGuarding) {
          f.state = 'block';
          f.vx = 0;
        } else if (grounded && input.down) {
          f.state = 'crouch';
          f.vx = 0;
        } else if (grounded && buf.superJump > 0) {
          buf.superJump = 0;
          const speed = f.config.physics.walkSpeed * installSpeedMult;
          const dir = input.left ? -1 : input.right ? 1 : f.facing;
          const vx = dir * speed * 1.62;
          this._startJump(f, vx, floorY, 1.24);
          f.throwInvulnTimer = 0.22;
          this._spawnDust(f.x, floorY, 9);
          this._spawnAfterimage(f, 'rgba(250, 204, 21, 0.65)');
          this._spawnFloatingText(f.x, f.y - 195, '🚀 ¡SUPERSALTO!', '#38bdf8', 17);
        } else if (grounded && buf.jump > 0) {
          buf.jump = 0;
          const speed = f.config.physics.walkSpeed * installSpeedMult;
          const vx = input.left
            ? -speed * (f.facing === -1 ? 1.42 : 1.18)
            : input.right
              ? speed * (f.facing === 1 ? 1.42 : 1.18)
              : 0;
          this._startJump(f, vx, floorY);
        } else if (!grounded && f.state === 'jump') {
          const maxAirVx = f.config.physics.walkSpeed * installSpeedMult * 1.42;
          //Committed jump arc with subtle micro-adjustment (0.18 rising / 0.08 falling)
          const steerAccel = f.vy < -4.0 ? 0.18 * step : 0.08 * step;
          if (input.left) {
            f.vx = Math.max(-maxAirVx, f.vx - steerAccel);
          } else if (input.right) {
            f.vx = Math.min(maxAirVx, f.vx + steerAccel);
          }
          if (!f.isFlipJump && Math.abs(f.vx) > f.config.physics.walkSpeed * 0.5 && f.vy < 4.0) {
            f.isFlipJump = true;
            f.flipDir = (f.vx * f.facing) >= 0 ? 1 : -1;
            f.jumpTimer = 0;
            f.flipDuration = Math.max(
              0.45,
              (Math.abs(f.vy) + Math.abs(f.config.physics.jumpVel * JUMP_VEL_SCALE)) / GRAVITY / 60
            );
          }
        } else if (grounded) {
          if (input.left) {
            f.vx = -f.config.physics.walkSpeed * installSpeedMult * (holdingToward ? 1.0 : 0.86);
            f.state = 'walk';
          } else if (input.right) {
            f.vx = f.config.physics.walkSpeed * installSpeedMult * (holdingToward ? 1.0 : 0.86);
            f.state = 'walk';
          } else {
            f.vx = 0;
            f.state = 'idle';
          }
          if (f.state === 'walk') {
            f.stepSfxTimer -= dt;
            if (f.stepSfxTimer <= 0) {
              f.stepSfxTimer = f.installTimer > 0 ? 0.19 : 0.24;
              this._netSfx('playFootstep', f.config.physics.weight || 1.0, this._panForX(f.x));
            }
          } else {
            f.stepSfxTimer = 0.08;
          }
        }
      }
    }

    // 5. ALWAYS integrate velocity, weight-scaled gravity & Hz-independent exponential friction!
    const wt = f.config.physics.weight || 1.0;
    const effGravity = f.juggleState ? GRAVITY * (0.88 + wt * 0.16 + f.juggleCount * 0.08) : GRAVITY * (0.94 + wt * 0.06);
    f.x += f.vx * step;
    f.y += f.vy * step;
    if (f.y < floorY && f.state !== 'thrown') {
      f.vy += effGravity * step;
      if (f.state === 'jump') {
        f.jumpTimer += dt;
      }
    } else if (f.state !== 'thrown') {
      const wasAirborne = f.y - f.vy * step < floorY - 3;
      if (f.state === 'jump' || f.state === 'jump_punch' || f.state === 'jump_kick' || f.state === 'air_divekick') {
        const whiffedAirAtk = ['jump_punch', 'jump_kick', 'air_divekick'].includes(f.state) && !f.attackDidHit && !f.attackWasBlocked;
        this._spawnDust(f.x, floorY, 5);
        this._netSfx('playLand', wt, this._panForX(f.x));
        f.justLanded = true;
        f.landingVx = f.vx;
        f.landingLag = whiffedAirAtk ? 0.075 : 0.03;
        f.state = 'idle';
      } else if (f.state === 'knockdown' || f.state === 'ko') {
        // Immediately end juggle state the instant knocked-down fighter hits the floor (ZERO pseudo-OTG!)
        f.juggleState = false;
        f.juggleCount = 0;
        if (wasAirborne && f.vy > 3.5) {
          this._spawnDust(f.x, floorY, 8);
          this._netSfx('playKnockdown', wt, this._panForX(f.x));
          this.shake = Math.max(this.shake, 5 * wt);
        }
      }
      f.isFlipJump = false;
      f.jumpTimer = 0;
      f.y = floorY;
      f.vy = 0;
      if (!['walk', 'special', 'spin_kick', 'tactical_slide', 'dash', 'backdash', 'wakeup'].includes(f.state)) {
        f.vx *= Math.pow(0.82, step);
      }
    }
    f.x = Math.max(ARENA_LEFT, Math.min(ARENA_RIGHT, f.x));
  }

  _startJump(f, vx, floorY, heightMult = 1.0) {
    f.y = floorY;
    f.vy = f.config.physics.jumpVel * JUMP_VEL_SCALE * heightMult;
    f.vx = vx;
    f.state = 'jump';
    f.jumpTimer = 0;
    f.throwInvulnTimer = 0.14; // Jump startup throw invulnerability!
    f.flipDuration = (2 * Math.abs(f.vy) / GRAVITY) / 60;
    f.isFlipJump = Math.abs(f.vx) > 0.8;
    f.flipDir = (f.vx * f.facing) >= 0 ? 1 : -1;
    this._spawnDust(f.x, floorY, 5);
    this._netSfx('playJump', this._panForX(f.x));
  }

  _setState(f, state, duration) {
    f.state = state;
    f.stateTimer = 0;
    f.stateDuration = duration;
    f.stateProgress = 0;
    f.attackDidHit = false;
    f.attackWasBlocked = false;
    f.projectileSpawned = false;
    f.isFlipJump = false;
    f.throwChecked = false;
    f.projectileInvuln = state === 'tactical_slide';
  }

  _clearAttackBuffers(f) {
    if (!f || !f.inputBuffer) return;
    for (const k of Object.keys(f.inputBuffer)) {
      f.inputBuffer[k] = 0;
    }
  }

  _startThrow(f, opp, isBack = false) {
    // Realistic 5-frame startup (0.083 s), whiff recovery (0.36 s), 9f post-contact Tech window & Back Throw (←+🤝)!
    this._clearAttackBuffers(f);
    f.vx = f.facing * 2.2;
    this._setState(f, 'throw', 0.44);
    f.throwChecked = false;
    f.throwBack = Boolean(isBack);
    this._netSfx('playWhoosh', false, this._panForX(f.x));
  }

  _resolveThrowTech(attacker, defender) {
    this._clearAttackBuffers(attacker);
    this._clearAttackBuffers(defender);
    const midX = (attacker.x + defender.x) * 0.5;
    const midY = defender.y - 120;
    attacker.vx = -attacker.facing * 6.8;
    defender.vx = -defender.facing * 6.8;
    attacker.throwTargetTechWindow = 0;
    defender.throwTargetTechWindow = 0;
    // Use throw_recovery with 0 blockStunTimer so teching with block+punch NEVER triggers accidental Guard Reversal!
    this._setState(attacker, 'throw_recovery', 0.20);
    this._setState(defender, 'throw_recovery', 0.20);
    attacker.blockStunTimer = 0;
    defender.blockStunTimer = 0;
    attacker.invulnTimer = 0.22;
    defender.invulnTimer = 0.22;
    this.hitStopTimer = 0.10;
    this.shake = 7;
    this._netSfx('playThrow', true, this._panForX(midX));
    this._triggerHaptic('parry');
    this._spawnSparks(midX, midY, '#38bdf8', 14, 'shield');
    this._spawnFloatingText(midX, midY - 30, '🤝 ¡ESCAPE DE AGARRE!', '#38bdf8', 19);
    this._pushTacticalCallout(defender.playerIndex, 'THROW TECH!', 'AGARRE ANULADO', '#38bdf8');
    this._recordFrameData(attacker, {
      move: 'throw',
      startupF: 5,
      activeF: 3,
      recoveryF: 12,
      remRecF: 12,
      oppStunSec: 0.20,
      status: 'tech',
      height: 'agarre',
    });
  }

  _executeThrowSlam(f, opp, oppPunish = false) {
    const isBack = Boolean(f.throwBack);
    const origFacing = f.facing;
    const throwDir = isBack ? -origFacing : origFacing;
    this._clearAttackBuffers(f);
    this._clearAttackBuffers(opp);
    f.vx = 0;
    f.vy = 0;
    f.y = this.stage.floorY;
    f.throwBack = isBack;
    f._throwPunish = Boolean(oppPunish);
    f._throwReleased = false;
    f._throwOrigFacing = origFacing;
    f._throwDir = throwDir;
    opp.throwTargetTechWindow = 0;
    opp.vx = 0;
    opp.vy = 0;
    opp.invulnTimer = 0.65;
    this._setState(f, 'throw_slam', 0.56);
    this._setState(opp, 'thrown', 0.44);
    this._netSfx('playWhoosh', true, this._panForX(f.x));
  }

  _updateThrowSlamBehavior(f, opp) {
    const floorY = this.stage.floorY;
    const p = f.stateProgress;
    const isBack = Boolean(f.throwBack);
    const origFacing = f._throwOrigFacing || f.facing;
    const throwDir = f._throwDir || (isBack ? -origFacing : origFacing);

    // Prevent any buffered button press during throw_slam from firing a punch afterward
    this._clearAttackBuffers(f);
    f.vx = 0;
    f.vy = 0;
    f.y = floorY;

    if (!f._throwReleased) {
      // Street Fighter classic shoulder throw:
      // 1) Pull opponent in tight to shoulder (0..0.24)
      // 2) Attacker pivots on ground toward throwDir while arcing opponent overhead directly to the floor (0.24..0.68)
      // 3) At p >= 0.68 opponent slams straight onto floorY in flat knockdown (NO second mid-air jump!)
      if (p < 0.24) {
        const t = p / 0.24;
        const startX = f.x + origFacing * 56;
        const grabX = f.x + origFacing * 26;
        opp.x = Math.max(ARENA_LEFT, Math.min(ARENA_RIGHT, startX + (grabX - startX) * t));
        opp.y = floorY - 24 * t;
      } else {
        if (isBack && f.facing !== throwDir) {
          f.facing = throwDir;
        }
        const t = Math.min(1, (p - 0.24) / 0.44);
        const fromX = f.x + origFacing * 26;
        const toX = f.x + throwDir * 110;
        opp.x = Math.max(ARENA_LEFT, Math.min(ARENA_RIGHT, fromX + (toX - fromX) * t));
        // Arc overhead (-126px) releasing at shoulder height (-96px) so opponent flies several meters through the air
        opp.y = floorY - 24 - Math.sin(t * Math.PI * 0.72) * 102;
      }
      opp.vx = 0;
      opp.vy = 0;

      if (p >= 0.68) {
        f._throwReleased = true;
        const oppPunish = Boolean(f._throwPunish);
        const dmg = oppPunish ? 18 : 13;
        f.facing = throwDir;
        opp.facing = -throwDir;
        opp.x = Math.max(ARENA_LEFT, Math.min(ARENA_RIGHT, f.x + throwDir * 110));
        opp.y = floorY - 96;
        opp.vy = -4.6;
        opp.vx = throwDir * 12.6;
        this._setState(opp, 'knockdown', 0.86);
        opp.hp = Math.max(0, opp.hp - dmg);
        opp.greyHp = 0;
        opp.hitFlash = 0.16;
        opp.barShake = 7;
        f.superMeter = Math.min(100, f.superMeter + 10);
        opp.superMeter = Math.min(100, opp.superMeter + 5);
        if (f.playerIndex === 1) this.score += oppPunish ? 320 : 180;
        if (this.mode === 'dojo') this.dojoNoDamageResetTimer = 0;
        this.shake = oppPunish ? 13 : 10;
        this.impactPulse = Math.max(this.impactPulse, oppPunish ? 0.9 : 0.7);
        this.hitStopTimer = oppPunish ? 0.12 : 0.09;
        this._netSfx('playThrow', false, this._panForX(opp.x));
        this._triggerHaptic(oppPunish ? 'counter' : 'heavy');
        this._spawnDust(opp.x, floorY, 9);
        this._spawnSparks(opp.x, floorY - 28, oppPunish ? '#ef4444' : '#facc15', 16, 'starburst');
        const throwLabel = oppPunish
          ? `🔥 ¡AGARRE CASTIGO! -${dmg}`
          : isBack
            ? `🔄 ¡AGARRE! -${dmg}`
            : `🤝 ¡AGARRE! -${dmg}`;
        this._spawnFloatingText(opp.x, floorY - 125, throwLabel, oppPunish ? '#ef4444' : '#facc15', 21);
        if (oppPunish) {
          this._pushTacticalCallout(f.playerIndex, 'PUNISH THROW!', 'INDEFENDIBLE +38%', '#ef4444');
        }
        this._recordFrameData(f, {
          move: oppPunish ? 'punish_throw' : isBack ? 'back_throw' : 'throw',
          startupF: 5,
          activeF: 3,
          recoveryF: 18,
          remRecF: 10,
          oppStunSec: 0.76,
          status: oppPunish ? 'punish' : 'hit',
          height: 'agarre',
        });
      }
    }
  }

  _updateThrowBehavior(f, opp) {
    if (f.throwChecked || f.stateTimer < 0.083) return; // 5-frame startup!
    f.throwChecked = true;
    const floorY = this.stage.floorY;
    const inRange =
      Math.abs(opp.x - f.x) < 122 &&
      opp.y >= floorY - 22 &&
      opp.invulnTimer <= 0 &&
      opp.throwInvulnTimer <= 0 &&
      !['knockdown', 'ko', 'backdash', 'wakeup', 'grabbed', 'thrown'].includes(opp.state);

    if (!inRange) {
      // Punishable throw whiff (22f recovery)!
      this._setState(f, 'throw_whiff', 0.36);
      f.vx = 0;
      this._spawnFloatingText(f.x, f.y - 165, '💨 ¡FALLÓ AGARRE!', '#94a3b8', 15);
      this._recordFrameData(f, {
        move: 'throw_whiff',
        startupF: 5,
        activeF: 3,
        recoveryF: 22,
        remRecF: 22,
        oppStunSec: 0,
        status: 'whiff',
        height: 'agarre',
      });
      return;
    }

    // Check if Punish Counter Throw (unbreakable against recovering whiff / guard crush!)
    const oppPunish =
      ['throw_whiff', 'guard_crush', 'anti'].includes(opp.state) ||
      (['kick', 'crouch_kick', 'fwd_punch', 'fwd_kick', 'special'].includes(opp.state) &&
        opp.stateProgress > 0.50 &&
        !opp.attackDidHit &&
        !opp.attackWasBlocked);

    if (oppPunish) {
      this._executeThrowSlam(f, opp, true);
      return;
    }

    // Enter genuine 9-frame (0.15 s) Post-Contact Throw Tech Window!
    const wasBack = f.throwBack;
    this._setState(f, 'throw_lock', 0.15);
    f.throwBack = wasBack;
    f.vx = 0;
    this._setState(opp, 'grabbed', 0.15);
    opp.throwTargetTechWindow = 0.15;
    opp.vx = 0;
    opp.x = Math.max(ARENA_LEFT, Math.min(ARENA_RIGHT, f.x + f.facing * 64));
  }

  _checkNormalAttackHit(f, opp) {
    if (f.attackDidHit || f.attackWasBlocked || !this._canHitTarget(opp)) return;

    const hb = getNormalAttackHitbox(f);
    if (!hb) return;
    const { spec: s } = hb;
    if (f.stateProgress < s.activeStart || f.stateProgress > s.activeEnd) return;

    // Air attacks are beaten cleanly by opponent's air-invulnerable Anti-Air!
    const isAirAttack = f.state === 'jump_punch' || f.state === 'jump_kick';
    if (isAirAttack && opp.airInvulnTimer > 0) return;

    const oppBox = getFighterHurtbox(opp);
    if (this._boxesOverlap(hb, oppBox)) {
      const powerMult = 0.85 + f.config.stats.power * 0.03;
      const defMult = 1.0 - (opp.config.stats.defense - 5) * 0.025;
      const dmg = Math.round(s.dmg * powerMult * defMult);
      const hitX = (Math.max(hb.x1, oppBox.x1) + Math.min(hb.x2, oppBox.x2)) * 0.5;
      const hitY = (Math.max(hb.y1, oppBox.y1) + Math.min(hb.y2, oppBox.y2)) * 0.5;

      // Record live Frame Data for Dojo training bar!
      const totalF = Math.round(f.stateDuration * 60);
      const startupF = Math.max(1, Math.round(f.stateDuration * s.activeStart * 60));
      const activeF = Math.max(1, Math.round(f.stateDuration * (s.activeEnd - s.activeStart) * 60));
      const recF = Math.max(1, totalF - startupF - activeF);
      const remRecF = Math.max(0, Math.round((f.stateDuration - f.stateTimer) * 60));

      const result = this._applyDamage(f, opp, dmg, s.heavy, s.knock, hitX, hitY, {
        height: s.height,
        hitstun: s.hitstun,
        blockstun: s.blockstun,
        guardDmg: s.guardDmg,
        moveName: f.state,
        isNormal: true,
      });

      if (result === 'blocked' || result === 'parried') {
        f.attackWasBlocked = true;
        this._recordFrameData(f, {
          move: f.state,
          startupF,
          activeF,
          recoveryF: recF,
          remRecF,
          oppStunSec: s.blockstun,
          status: result,
          height: s.height,
        });
      } else if (result === 'hit') {
        f.attackDidHit = true;
        this._recordFrameData(f, {
          move: f.state,
          startupF,
          activeF,
          recoveryF: recF,
          remRecF,
          oppStunSec: opp.stateDuration,
          status: 'hit',
          height: s.height,
        });
      }
    }
  }

  _startAntiAir(f, isEx = false) {
    const aa = f.config.antiAir || { name: 'ANTIAÉREO', color: '#38bdf8' };
    if (isEx) {
      f.superMeter = Math.max(0, f.superMeter - 50);
      f.superGlow = 0.85;
      this._netSfx('playExSurge', this._panForX(f.x));
      this._pushTacticalCallout(f.playerIndex, 'EX OVERDRIVE!', aa.name, '#facc15');
    }
    f.attackDidHit = false;
    f.attackWasBlocked = false;
    f.isSuperAttack = false;
    f.isExAttack = isEx;
    f.airInvulnTimer = isEx ? 0.34 : 0.24; // True anti-air invulnerability vs jumps!
    if (isEx) f.invulnTimer = 0.14;
    f.vx = 0;
    this._netSfx('playWhoosh', true, this._panForX(f.x));
    this._netFighterVoice(f.config, 'anti', {
      pitch: (f.config.voice?.pitch ?? 1.0) + 0.08,
      rate: (f.config.voice?.rate ?? 1.05) + 0.08,
      urgent: true,
    });
    this._spawnFloatingText(f.x, f.y - 232, isEx ? `⚡ EX ${aa.name}` : `🛡️ ${aa.name}`, isEx ? '#facc15' : (aa.color || '#38bdf8'), 18);
    this._setState(f, 'anti', 0.42);
  }

  _updateAntiAirBehavior(f, opp) {
    if (f.attackDidHit || f.attackWasBlocked || !this._canHitTarget(opp)) return;
    if (f.stateProgress < 0.12 || f.stateProgress > 0.72) return;

    const oppAirborne =
      opp.y < this.stage.floorY - 8 ||
      ['jump', 'jump_punch', 'jump_kick', 'air_divekick'].includes(opp.state) ||
      opp.juggleState ||
      (opp.state === 'special' && Math.abs(opp.vy || 0) > 0.5);
    const closeStanding = Math.abs(opp.x - f.x) < 78 && !['crouch', 'crouch_block', 'tactical_slide'].includes(opp.state);
    if (!oppAirborne && !f.isExAttack && !closeStanding) return;

    const hb = getAntiAirHitbox(f);
    if (!hb) return;
    const oppBox = getFighterHurtbox(opp);
    if (this._boxesOverlap(hb, oppBox)) {
      const powerMult = 0.85 + f.config.stats.power * 0.03;
      const defMult = 1.0 - (opp.config.stats.defense - 5) * 0.025;
      const dmg = Math.round(hb.spec.damage * (f.isExAttack ? 1.4 : 1.0) * powerMult * defMult);
      const hitX = (Math.max(hb.x1, oppBox.x1) + Math.min(hb.x2, oppBox.x2)) * 0.5;
      const hitY = Math.max(hb.y1, opp.y - 120);
      const remRecF = Math.max(0, Math.round((f.stateDuration - f.stateTimer) * 60));
      const res = this._applyDamage(f, opp, dmg, true, true, hitX, hitY, {
        height: 'mid',
        isEx: f.isExAttack,
        launchJuggle: true,
        guardDmg: f.isExAttack ? 22 : 14,
      });
      if (res === 'hit') {
        f.attackDidHit = true;
        const pushDir = Math.abs(opp.x - f.x) > 6 ? Math.sign(opp.x - f.x) : f.facing;
        opp.vx = pushDir * (f.isExAttack ? 4.2 : 6.0);
        opp.vy = f.isExAttack ? -11.4 : -9.4;
        opp.isFlipJump = false;
        opp.isSuperAttack = false;
        this._spawnSparks(hitX, hitY, f.isExAttack ? '#facc15' : (hb.spec.color || '#38bdf8'), 16, 'starburst');
        this._spawnFloatingText(opp.x, opp.y - 170, '🛡️ ¡ANTIAÉREO!', hb.spec.color || '#38bdf8', 20);
      } else {
        f.attackWasBlocked = true;
      }
      this._recordFrameData(f, {
        move: f.isExAttack ? 'ex_anti' : 'anti',
        startupF: 4,
        activeF: 15,
        recoveryF: 7,
        remRecF,
        oppStunSec: res === 'hit' ? opp.stateDuration : 0.24,
        status: res,
        height: 'mid',
      });
    }
  }

  _recordMotionDir(f, input) {
    if (!f.motionBuf) f.motionBuf = [];
    const fwd = (f.facing === 1 && input.right) || (f.facing === -1 && input.left);
    const back = (f.facing === 1 && input.left) || (f.facing === -1 && input.right);
    const down = !!input.down;
    let dir = 5;
    if (down && fwd && !back) dir = 3;
    else if (down && back && !fwd) dir = 1;
    else if (down && !fwd && !back) dir = 2;
    else if (!down && fwd && !back) dir = 6;
    else if (!down && back && !fwd) dir = 4;

    const now = this.elapsed;
    const last = f.motionBuf[f.motionBuf.length - 1];
    if (!last || last.dir !== dir) {
      f.motionBuf.push({ dir, t: now });
    } else {
      last.t = now;
    }
    const cutoff = now - 0.42;
    while (f.motionBuf.length > 0 && f.motionBuf[0].t < cutoff) {
      f.motionBuf.shift();
    }
  }

  _matchMotion(f, kind) {
    const buf = (f.motionBuf || []).filter((e) => e.dir !== 5 && this.elapsed - e.t <= 0.34);
    const dirs = buf.map((e) => e.dir);
    if (!dirs.length) return false;
    const lastDir = dirs[dirs.length - 1];
    const hasSubseq = (seq) => {
      let si = 0;
      for (let i = 0; i < dirs.length && si < seq.length; i++) {
        if (dirs[i] === seq[si]) si++;
      }
      return si === seq.length;
    };
    if (kind === 'dp') {
      // Strict Z-motion ending on diagonal 3 (6->2->3 / 6->1->3) so walk-forward + QCF (6->2->3->6) NEVER misfires DP!
      return lastDir === 3 && (hasSubseq([6, 2, 3]) || hasSubseq([6, 1, 3]));
    }
    if (kind === 'qcf') {
      return lastDir === 6 && (hasSubseq([2, 3, 6]) || hasSubseq([2, 6]));
    }
    if (kind === 'qcb') {
      return lastDir === 4 && (hasSubseq([2, 1, 4]) || hasSubseq([2, 4]));
    }
    if (kind === 'spin') {
      // Excludes [4, 1, 4] so alternating stand/crouch fuzzy guard NEVER misfires Spin Kick!
      return lastDir === 4 && (hasSubseq([4, 2, 4]) || hasSubseq([2, 1, 4]));
    }
    return false;
  }

  _startArchetypeSpecial2(f, isEx = false) {
    const arch = f.config.archetype || 'shoto';
    if (arch === 'grappler') {
      this._startCommandGrab(f, isEx);
    } else {
      this._startTacticalSlide(f, isEx);
    }
  }

  _startCommandGrab(f, isEx = false) {
    if (isEx) {
      f.superMeter = Math.max(0, f.superMeter - 50);
      f.superGlow = 0.85;
      this._netSfx('playExSurge', this._panForX(f.x));
      this._pushTacticalCallout(f.playerIndex, 'EX COMMAND GRAB!', 'ARMADURA · INDEFENDIBLE', '#facc15');
    }
    f.attackDidHit = false;
    f.attackWasBlocked = false;
    f.isExAttack = isEx;
    f.armorHits = isEx ? 1 : 0;
    f.vx = f.facing * (isEx ? 7.4 : 5.8);
    this._netSfx('playWhoosh', true, this._panForX(f.x));
    this._spawnFloatingText(f.x, f.y - 220, isEx ? '⚡ ¡EX PRESA DE COMANDO!' : '💪 ¡PRESA DE COMANDO!', isEx ? '#facc15' : '#ef4444', 19);
    this._setState(f, 'command_grab', 0.46);
  }

  _updateCommandGrabBehavior(f, opp) {
    if (f.attackDidHit || f.stateProgress < 0.22 || f.stateProgress > 0.52) return;
    const floorY = this.stage.floorY;
    const inRange =
      Math.abs(opp.x - f.x) < 110 &&
      opp.y >= floorY - 24 &&
      opp.invulnTimer <= 0 &&
      opp.throwInvulnTimer <= 0 &&
      !['knockdown', 'ko', 'backdash', 'wakeup', 'grabbed', 'thrown'].includes(opp.state);
    if (!inRange) return;

    f.attackDidHit = true;
    f.vx = 0;
    const powerMult = 0.85 + f.config.stats.power * 0.03;
    const dmg = Math.round((f.isExAttack ? 21 : 16) * powerMult);
    opp.x = Math.max(ARENA_LEFT, Math.min(ARENA_RIGHT, f.x + f.facing * 72));
    opp.vy = -11.4;
    opp.vx = f.facing * 7.8;
    this._setState(opp, 'knockdown', 0.70);
    opp.hp = Math.max(0, opp.hp - dmg);
    opp.greyHp = 0;
    opp.hitFlash = 0.18;
    opp.barShake = 10;
    f.superMeter = Math.min(100, f.superMeter + (f.isExAttack ? 0 : 12));
    opp.superMeter = Math.min(100, opp.superMeter + 6);
    if (f.playerIndex === 1) this.score += 360;
    if (this.mode === 'dojo') this.dojoNoDamageResetTimer = 0;
    this.shake = 13;
    this.impactPulse = 0.92;
    this.hitStopTimer = 0.13;
    this._netSfx('playThrow', false, this._panForX(opp.x));
    this._triggerHaptic('super');
    this._spawnSparks(opp.x, opp.y - 105, '#ef4444', 20, 'shockwave');
    this._spawnFloatingText(opp.x, opp.y - 150, `💥 ¡PRESA DEMOLEDORA! -${dmg}`, '#ef4444', 22);
    this._pushTacticalCallout(f.playerIndex, 'COMMAND GRAB!', `INDEFENDIBLE -${dmg}`, '#ef4444');
    this._recordFrameData(f, {
      move: f.isExAttack ? 'ex_cmd_grab' : 'command_grab',
      startupF: 6,
      activeF: 6,
      recoveryF: 16,
      remRecF: 12,
      oppStunSec: 0.70,
      status: 'hit',
      height: 'agarre',
    });
  }

  _startTacticalSlide(f, isEx = false) {
    if (isEx) {
      f.superMeter = Math.max(0, f.superMeter - 50);
      f.superGlow = 0.85;
      this._netSfx('playExSurge', this._panForX(f.x));
      this._pushTacticalCallout(f.playerIndex, 'EX SLIDE TÁCTICO!', 'ESQUIVA PROYECTILES', '#facc15');
    }
    f.attackDidHit = false;
    f.attackWasBlocked = false;
    f.isExAttack = isEx;
    f.projectileInvuln = true;
    f.vx = f.facing * (isEx ? 11.4 : 9.4);
    soundEngine.playAccessibilityCue('low', this._panForX(f.x));
    this._netSfx('playDash', false, this._panForX(f.x));
    this._spawnDust(f.x, this.stage.floorY, 7);
    this._spawnFloatingText(f.x, f.y - 170, isEx ? '⚡ ¡EX SLIDE TÁCTICO!' : '⬇️ ¡SLIDE TÁCTICO!', '#38bdf8', 18);
    this._setState(f, 'tactical_slide', 0.44);
  }

  _updateTacticalSlideBehavior(f, opp) {
    f.vx = f.facing * (f.isExAttack ? 11.0 : 9.0) * (1 - f.stateProgress * 0.45);
    if (f.attackDidHit || f.attackWasBlocked || f.stateProgress < 0.16 || f.stateProgress > 0.68 || !this._canHitTarget(opp)) return;
    const hb = {
      x1: f.facing === 1 ? f.x - 10 : f.x - 116,
      x2: f.facing === 1 ? f.x + 116 : f.x + 10,
      y1: f.y - 64,
      y2: f.y,
    };
    const oppBox = getFighterHurtbox(opp);
    if (this._boxesOverlap(hb, oppBox)) {
      const powerMult = 0.85 + f.config.stats.power * 0.03;
      const dmg = Math.round((f.isExAttack ? 13 : 10) * powerMult);
      const hitX = (Math.max(hb.x1, oppBox.x1) + Math.min(hb.x2, oppBox.x2)) * 0.5;
      const hitY = f.y - 32;
      const remRecF = Math.max(0, Math.round((f.stateDuration - f.stateTimer) * 60));
      const res = this._applyDamage(f, opp, dmg, true, true, hitX, hitY, {
        height: 'low',
        isEx: f.isExAttack,
        launchJuggle: f.isExAttack,
        blockstun: 0.16,
        guardDmg: 14,
      });
      if (res === 'hit') {
        f.attackDidHit = true;
        if (f.isExAttack) opp.vy = -10.2;
      } else {
        f.attackWasBlocked = true;
      }
      this._recordFrameData(f, {
        move: f.isExAttack ? 'ex_slide' : 'tactical_slide',
        startupF: 5,
        activeF: 12,
        recoveryF: 10,
        remRecF,
        oppStunSec: res === 'hit' ? opp.stateDuration : 0.16,
        status: res,
        height: 'low',
      });
    }
  }

  _startAirSpecial(f, isEx = false) {
    const arch = f.config.archetype || 'shoto';
    if (isEx) {
      f.superMeter = Math.max(0, f.superMeter - 50);
      f.superGlow = 0.85;
      this._netSfx('playExSurge', this._panForX(f.x));
    }
    if (arch === 'rushdown' || arch === 'grappler') {
      // Descending diagonal Air Divekick!
      f.attackDidHit = false;
      f.attackWasBlocked = false;
      f.isExAttack = isEx;
      f.vx = f.facing * (isEx ? 10.6 : 8.8);
      f.vy = isEx ? 9.8 : 8.4;
      soundEngine.playAccessibilityCue('overhead', this._panForX(f.x));
      this._netSfx('playWhoosh', true, this._panForX(f.x));
      this._spawnFloatingText(f.x, f.y - 190, isEx ? '⚡ ¡EX PICADO AÉREO!' : '🦅 ¡PICADO AÉREO!', '#38bdf8', 18);
      this._setState(f, 'air_divekick', 0.42);
    } else {
      // Angled Air Projectile for Zoner/Shoto!
      f.isExAttack = isEx;
      f.vy = -3.8; // Brief air hangtime recoil
      f.vx = -f.facing * 2.4;
      const sp = f.config.special;
      const dmg = Math.round((sp.damage || 14) * (isEx ? 1.25 : 0.92));
      this.projectiles.push({
        kind: sp.type === 'laser_beam' ? 'sonic_boom' : sp.type,
        owner: f.playerIndex,
        x: f.x + f.facing * 52,
        y: f.y - 110,
        vx: f.facing * (isEx ? 11.2 : 9.4),
        vy: isEx ? 4.8 : 4.0,
        startX: f.x,
        height: 'mid',
        damage: dmg,
        durability: isEx ? 2 : 1,
        isEx,
        life: 1.9,
        color: isEx ? '#facc15' : (f.config.colors.aura || '#38bdf8'),
      });
      this._netSfx('playSpecial', isEx, SPECIAL_AUDIO_THEMES[sp.type] || 'magic', this._panForX(f.x));
      this._spawnFloatingText(f.x, f.y - 195, isEx ? `⚡ EX AÉREO ${sp.name}` : `✈️ ${sp.name} AÉREO`, '#38bdf8', 18);
    }
  }

  _updateAirDivekickBehavior(f, opp) {
    if (f.attackDidHit || f.attackWasBlocked || !this._canHitTarget(opp)) return;
    if (opp.airInvulnTimer > 0) return;
    const hb = {
      x1: f.facing === 1 ? f.x - 12 : f.x - 102,
      x2: f.facing === 1 ? f.x + 102 : f.x + 12,
      y1: f.y - 118,
      y2: f.y + 8,
    };
    const oppBox = getFighterHurtbox(opp);
    if (this._boxesOverlap(hb, oppBox)) {
      const powerMult = 0.85 + f.config.stats.power * 0.03;
      const dmg = Math.round((f.isExAttack ? 14 : 11) * powerMult);
      const hitX = (Math.max(hb.x1, oppBox.x1) + Math.min(hb.x2, oppBox.x2)) * 0.5;
      const hitY = f.y - 48;
      const res = this._applyDamage(f, opp, dmg, true, f.isExAttack, hitX, hitY, {
        height: 'overhead',
        isEx: f.isExAttack,
        launchJuggle: f.isExAttack,
        hitstun: 0.34,
        blockstun: 0.20,
        guardDmg: 15,
      });
      if (res === 'hit') {
        f.attackDidHit = true;
        f.vy = -5.6; // Bounce on hit for follow-up pressure!
      } else {
        f.attackWasBlocked = true;
        f.vy = -6.2;
        f.vx = -f.facing * 3.8;
      }
      this._recordFrameData(f, {
        move: f.isExAttack ? 'ex_divekick' : 'air_divekick',
        startupF: 5,
        activeF: 14,
        recoveryF: 8,
        remRecF: 8,
        oppStunSec: res === 'hit' ? 0.34 : 0.20,
        status: res,
        height: 'overhead',
      });
    }
  }

  _startSpinKick(f, isEx = false) {
    if (isEx) {
      f.superMeter = Math.max(0, f.superMeter - 50);
      f.superGlow = 0.85;
      this._netSfx('playExSurge', this._panForX(f.x));
      this._pushTacticalCallout(f.playerIndex, 'EX OVERDRIVE!', 'PATADA REMOLINO', '#facc15');
    }
    f.attackDidHit = false;
    f.attackWasBlocked = false;
    f.isExAttack = isEx;
    f.armorHits = isEx ? 1 : 0;
    f.spinHits = 0;
    f.vy = isEx ? -6.2 : -5.4;
    f.vx = f.facing * (isEx ? 9.8 : 8.4);
    const spinText = f.config.quotes?.spin || '¡PATADA REMOLINO!';
    f.speechText = spinText;
    f.speechTimer = Math.max(1.25, soundEngine.clipDuration(`${f.config.id}:spin`, 1.25) + 0.2);
    this._netSfx('playSpinKick', this._panForX(f.x));
    this._netFighterVoice(f.config, 'spin', {
      pitch: f.config.voice.pitch + 0.1,
      rate: f.config.voice.rate + 0.1,
      urgent: true,
    });
    this._spawnFloatingText(f.x, f.y - 220, isEx ? '⚡ EX REMOLINO!' : '🌀 ¡PATADA REMOLINO!', isEx ? '#facc15' : (f.config.colors.aura || '#38bdf8'), 19);
    this._setState(f, 'spin_kick', 0.56);
  }

  _updateSpinKickBehavior(f, opp) {
    f.vx = f.facing * (f.isExAttack ? 9.6 : 8.2);
    const ticks = f.isExAttack ? [0.15, 0.38, 0.60, 0.80] : [0.18, 0.46, 0.74];
    const hitIndex = f.spinHits || 0;
    if (hitIndex < ticks.length && f.stateProgress >= ticks[hitIndex]) {
      f.spinHits = hitIndex + 1;
      this._spawnSparks(f.x + f.facing * 32, f.y - 110, f.isExAttack ? '#facc15' : (f.config.colors.aura || '#38bdf8'), 6, 'slash');
      const reach = 108 * (f.config.physics.bodyScale || 1);
      const hb = {
        x1: f.facing === 1 ? f.x - 16 : f.x - reach,
        x2: f.facing === 1 ? f.x + reach : f.x + 16,
        y1: f.y - 168,
        y2: f.y - 24,
      };
      const oppBox = getFighterHurtbox(opp);
      if (this._canHitTarget(opp) && this._boxesOverlap(hb, oppBox)) {
        const isLast = f.spinHits >= ticks.length;
        const powerMult = 0.85 + f.config.stats.power * 0.03;
        const dmg = Math.max(3, Math.round((isLast ? 6 : 4) * (f.isExAttack ? 1.25 : 1.0) * powerMult));
        const hitX = (Math.max(hb.x1, oppBox.x1) + Math.min(hb.x2, oppBox.x2)) * 0.5;
        const hitY = f.y - 108;
        const remRecF = Math.max(0, Math.round((f.stateDuration - f.stateTimer) * 60));
        const res = this._applyDamage(f, opp, dmg, true, isLast, hitX, hitY, {
          height: 'mid',
          isEx: f.isExAttack,
          launchJuggle: isLast,
          guardDmg: 8,
        });
        if (res === 'hit') {
          f.attackDidHit = true;
          if (isLast) {
            opp.vx = f.facing * (f.isExAttack ? 4.8 : 6.2);
            opp.vy = f.isExAttack ? -9.5 : -6.8;
          }
          this._spawnSparks(hitX, hitY, '#fde047', 10, 'starburst');
        } else {
          f.attackWasBlocked = true;
        }
        this._recordFrameData(f, {
          move: f.isExAttack ? 'ex_spin' : 'spin_kick',
          startupF: 6,
          activeF: 20,
          recoveryF: 8,
          remRecF,
          oppStunSec: res === 'hit' ? opp.stateDuration : 0.22,
          status: res,
          height: 'mid',
        });
      }
    }
  }

  _startSuperSpecial(f) {
    const ss = f.config.superSpecial || {
      name: f.config.special.name,
      type: f.config.special.type,
      damage: f.config.special.superDamage || 28,
    };
    const isCritical = f.hp <= 25; // Critical Art boost at <= 25% HP!
    f.superMeter = 0;
    f.wasSuperReady = false;
    f.superGlow = 1.6;
    this.superFlash = 1.2;
    this.superFreezeTimer = 0.36; // Real cinematic Super-Freeze (Hz-independent)!
    this.superCutIn = {
      fighter: f,
      name: isCritical ? `★ CRITICAL ART: ${ss.name}` : `⚡ SÚPER: ${ss.name}`,
      color: isCritical ? '#ef4444' : (f.config.colors.aura || '#facc15'),
      timer: 0.72,
      maxTimer: 0.72,
      isCritical,
    };
    this.shake = 12;
    this.impactPulse = 1.0;
    f.isSuperAttack = true;
    f.isExAttack = false;
    f.specialCooldown = 25;
    f.attackDidHit = false;
    f.attackWasBlocked = false;
    f.invulnTimer = 0.24; // Reversal startup invulnerability on Supers!
    f.vx = 0;

    f.speechText = f.config.quotes.special;
    f.speechTimer = Math.max(1.8, soundEngine.clipDuration(`${f.config.id}:special`, 1.8) + 0.3);
    this._netSfx('playSuperFreeze', this._panForX(f.x));
    this._netSfx('playSpecial', true, SPECIAL_AUDIO_THEMES[f.config.special.type] || 'magic', this._panForX(f.x));
    this._triggerHaptic('super');
    if (f.config.id === 'luise' && !soundEngine.hasVoiceClip('luise', 'special')) {
      this._netSfx('playLaugh', 1.2);
    }
    this._netFighterVoice(f.config, 'special', {
      pitch: f.config.voice.pitch + 0.12,
      rate: f.config.voice.rate + 0.08,
      urgent: true,
    });
    this._spawnSparks(f.x, f.y - 135, isCritical ? '#ef4444' : (f.config.colors.aura || '#facc15'), 22, 'shockwave');
    this._pushTacticalCallout(f.playerIndex, isCritical ? 'CRITICAL ART!' : 'SUPER ART!', ss.name, isCritical ? '#ef4444' : '#facc15');

    const opp = f.playerIndex === 1 ? this.p2 : this.p1;
    const critMult = isCritical ? 1.18 : 1.0;
    const rawSuperDmg = Math.round((ss.damage || 28) * critMult);
    const singleHitTypes = ['super_hyper_laser', 'super_orbital', 'super_wrench'];
    const dmg = Math.round(rawSuperDmg * (singleHitTypes.includes(ss.type) ? 0.92 : 0.78));
    const bScale = f.config.physics.bodyScale || 1;
    const aura = f.config.colors.aura || '#facc15';

    // Rush / melee / command-grab supers reuse special state with boosted physics & proper superSpecial.damage!
    f._superGrabMode = false;
    if (ss.type === 'super_turbo') {
      f._superDamageOverride = rawSuperDmg;
      this._setState(f, 'special', 0.68);
      f.vx = f.facing * 14.5;
      f.invulnTimer = 0.42;
      return;
    }
    if (ss.type === 'super_film_dash') {
      f._superDamageOverride = rawSuperDmg;
      this._setState(f, 'special', 0.72);
      f.vy = -5.5;
      f.vx = f.facing * 11.2;
      f.invulnTimer = 0.38;
      return;
    }
    if (ss.type === 'super_veteran') {
      f._superDamageOverride = rawSuperDmg;
      this._setState(f, 'special', 0.64);
      f.vy = -17.5;
      f.vx = f.facing * 6.2;
      f.invulnTimer = 0.42;
      return;
    }
    if (ss.type === 'super_russian_ko') {
      // Víctor: Armored Cinematic Command Grab Super (Dempsey rush into 3-slam Siberian Suplex!)
      f._superDamageOverride = rawSuperDmg;
      f._superGrabMode = true;
      this._setState(f, 'special', 0.64);
      f.vx = f.facing * 13.0;
      f.armorHits = 2;
      f.invulnTimer = 0.28;
      return;
    }

    this._setState(f, 'special', 0.52);
    f.projectileSpawned = true;
    this._recordFrameData(f, {
      move: isCritical ? 'critical_art' : 'super_art',
      startupF: 7,
      activeF: 14,
      recoveryF: 18,
      remRecF: 18,
      oppStunSec: 0.45,
      status: 'super',
      height: 'mid',
    });

    if (ss.type === 'super_audit') {
      for (const vy of [-3.2, -1.6, 0, 1.6, 3.2]) {
        this.projectiles.push({
          kind: 'projectile_doc',
          owner: f.playerIndex,
          x: f.x + f.facing * 60,
          y: f.y - 142,
          vx: f.facing * 10.6,
          vy,
          damage: Math.round(dmg * 0.28),
          isSuper: true,
          life: 2.3,
          color: '#facc15',
        });
      }
      this.projectiles.push({
        kind: 'stamp_seal',
        owner: f.playerIndex,
        x: f.x + f.facing * 72,
        y: f.y - 140,
        vx: f.facing * 11.4,
        vy: 0,
        damage: Math.round(dmg * 0.45),
        isSuper: true,
        life: 2.0,
        color: '#dc2626',
      });
    } else if (ss.type === 'super_firestorm') {
      [-28, 0, 28].forEach((dy, idx) => {
        this.projectiles.push({
          kind: 'projectile_fire',
          owner: f.playerIndex,
          x: f.x + f.facing * (56 + idx * 18),
          y: f.y - 135 + dy,
          vx: f.facing * (9.2 + idx * 1.1),
          vy: 0,
          damage: Math.round(dmg * 0.42),
          isSuper: true,
          life: 2.2,
          color: '#f97316',
        });
      });
    } else if (ss.type === 'super_keg') {
      [7.8, 10.2, 12.6].forEach((spd, idx) => {
        this.projectiles.push({
          kind: 'ground_wave',
          owner: f.playerIndex,
          x: f.x + f.facing * (52 + idx * 36),
          y: this.stage.floorY - 22,
          vx: f.facing * spd,
          vy: 0,
          damage: Math.round(dmg * 0.4),
          isSuper: true,
          life: 2.2,
          color: '#f59e0b',
        });
      });
    } else if (ss.type === 'super_hyper_laser') {
      const beamLen = 920;
      this.projectiles.push({
        kind: 'laser_beam',
        owner: f.playerIndex,
        x: f.x + f.facing * 52,
        y: f.y - 144,
        vx: f.facing * 0.01,
        beamLen: f.facing === 1 ? beamLen : -beamLen,
        damage: dmg,
        isSuper: true,
        life: 0.42,
        activeWindow: 0.14,
        didHit: false,
        color: aura,
      });
      this.shake = 12;
    } else if (ss.type === 'super_convoy') {
      [-36, 0, 36].forEach((dy, idx) => {
        this.projectiles.push({
          kind: 'sonic_boom',
          owner: f.playerIndex,
          x: f.x + f.facing * (56 + idx * 24),
          y: f.y - 142 + dy,
          vx: f.facing * (11.5 + idx * 1.1),
          vy: 0,
          damage: Math.round(dmg * 0.4),
          isSuper: true,
          life: 2.2,
          color: '#22d3ee',
        });
      });
    } else if (ss.type === 'super_fleje_storm') {
      [-4.8, -3.4, -2.0, -0.8, 0.2, 1.0].forEach((vyInit, idx) => {
        this.projectiles.push({
          kind: 'rollo_fleje',
          owner: f.playerIndex,
          x: f.x + f.facing * (52 + idx * 10),
          y: f.y - Math.round(142 * bScale) - (idx % 3) * 10,
          vx: f.facing * (8.4 + idx * 0.75),
          vy: vyInit,
          startX: f.x,
          damage: Math.round(dmg * 0.28),
          isSuper: true,
          life: 2.6,
          color: aura,
        });
      });
    } else if (ss.type === 'super_exam_rain') {
      const palette = ['#2563eb', '#16a34a', '#facc15', '#dc2626', '#7c3aed', '#0284c7'];
      for (let idx = 0; idx < 6; idx++) {
        this.projectiles.push({
          kind: 'book_throw',
          owner: f.playerIndex,
          x: Math.max(ARENA_LEFT + 20, Math.min(ARENA_RIGHT - 20, opp.x - f.facing * 120 + (idx - 2.5) * 48)),
          y: this.stage.floorY - 460 - idx * 35,
          vx: f.facing * 3.8,
          vy: 5.5 + idx * 0.4,
          startX: f.x,
          damage: Math.round(dmg * 0.28),
          isSuper: true,
          life: 2.2,
          spin: (idx % 2 ? -1 : 1) * 20,
          color: palette[idx % palette.length],
          title: ['MATES', 'LENGUA', 'FÍSICA', 'INGLÉS', 'QUÍMICA', 'HISTORIA'][idx],
        });
      }
    } else if (ss.type === 'super_vortex') {
      // Valeria: Vórtice + Install Mode (6s high-speed agile pressure!)
      f.installTimer = 6.0;
      this._netSfx('playInstallActivate', this._panForX(f.x));
      this._pushTacticalCallout(f.playerIndex, '⚡ MODO INSTALL!', '+18% VEL · 6 SEG', '#22c55e');
      this.projectiles.push({
        kind: 'tornado_vortex',
        owner: f.playerIndex,
        x: f.x + f.facing * 110,
        y: this.stage.floorY - 24,
        vx: f.facing * 8.4,
        vy: 0,
        damage: Math.round(dmg * 0.65),
        isSuper: true,
        life: 1.5,
        color: '#22d3ee',
      });
      this.projectiles.push({
        kind: 'sonic_boom',
        owner: f.playerIndex,
        x: f.x + f.facing * 58,
        y: f.y - 148,
        vx: f.facing * 12.6,
        vy: 0,
        damage: Math.round(dmg * 0.45),
        isSuper: true,
        life: 2.0,
        color: '#22d3ee',
      });
    } else if (ss.type === 'super_wrench') {
      this.projectiles.push({
        kind: 'wrench_super',
        owner: f.playerIndex,
        x: f.x + f.facing * 64,
        y: f.y - 138,
        vx: f.facing * 11.4,
        vy: 0,
        startX: f.x,
        returning: false,
        damage: dmg,
        isSuper: true,
        life: 2.6,
        color: '#fb923c',
      });
    } else if (ss.type === 'super_orbital') {
      // Elena: Telegraphed Orbital Laser (0.42 s targeting reticle before beam fires!)
      this._netSfx('playOrbitalCharge', this._panForX(opp.x));
      this.projectiles.push({
        kind: 'orbital_laser',
        owner: f.playerIndex,
        x: opp.x,
        y: this.stage.floorY - 12,
        vx: f.facing * 0.01,
        vy: 0,
        damage: dmg,
        isSuper: true,
        telegraphTimer: 0.42,
        life: 0.90,
        didHit: false,
        color: '#e879f9',
      });
      this.shake = 6;
    } else if (ss.type === 'super_cardboard_rain') {
      // Perilla: lluvia masiva de cajas de carton vacias sobre el enemigo!
      for (let idx = 0; idx < 8; idx++) {
        const dropX = Math.max(ARENA_LEFT + 20, Math.min(ARENA_RIGHT - 20, opp.x + (idx - 3.5) * 46));
        this.projectiles.push({
          kind: 'cardboard_box',
          owner: f.playerIndex,
          x: dropX,
          y: this.stage.floorY - 460 - (idx % 4) * 55,
          vx: f.facing * (1.2 + (idx % 3) * 0.6),
          vy: 5.2 + (idx % 3) * 0.8,
          damage: Math.round(dmg * 0.24),
          isSuper: true,
          life: 2.6,
          spin: (idx % 2 ? -1 : 1) * (8 + idx * 2),
          color: '#d97706',
        });
      }
      this.shake = 9;
    } else if (ss.type === 'super_love_storm') {
      // Rafa: rafaga irresistible de 5 corazones gigantes en abanico
      for (const vy of [-2.8, -1.4, 0, 1.4, 2.8]) {
        this.projectiles.push({
          kind: 'kiss_heart',
          owner: f.playerIndex,
          x: f.x + f.facing * 58,
          y: f.y - 142,
          vx: f.facing * 10.8,
          vy,
          damage: Math.round(dmg * 0.3),
          isSuper: true,
          life: 2.3,
          color: '#f43f5e',
        });
      }
      this.shake = 8;
    } else if (ss.type === 'super_samba_barrage') {
      // Douglas: Samba Install Mode (6s high-speed capoeira rush!) + burst of bouncing samba balls!
      f.installTimer = 6.0;
      this._netSfx('playInstallActivate', this._panForX(f.x));
      this._pushTacticalCallout(f.playerIndex, '⚡ SAMBA INSTALL!', '+18% VEL · 6 SEG', '#22c55e');
      for (const vy of [-2.0, 0, 2.0]) {
        this.projectiles.push({
          kind: 'samba_ball',
          owner: f.playerIndex,
          x: f.x + f.facing * 58,
          y: f.y - 138,
          vx: f.facing * 11.2,
          vy,
          bounces: true,
          damage: Math.round(dmg * 0.34),
          isSuper: true,
          life: 2.3,
          color: '#22c55e',
        });
      }
      this.shake = 9;
    } else if (ss.type === 'super_pallet_barrage') {
      // Lolo: lanza 6 tarimas de suelo de golpe barriendo todo el escenario!
      for (let idx = 0; idx < 6; idx++) {
        this.projectiles.push({
          kind: 'floor_pallet',
          owner: f.playerIndex,
          x: f.x + f.facing * (54 + idx * 24),
          y: this.stage.floorY - 18 - (idx % 3) * 34,
          vx: f.facing * (9.2 + idx * 0.9),
          vy: (idx % 2 === 0 ? 0 : -1.2),
          damage: Math.round(dmg * 0.28),
          isSuper: true,
          life: 2.4,
          color: '#facc15',
        });
      }
      this.shake = 10;
    } else if (ss.type === 'super_rabbit_stampede') {
      // El Agus: estampida de 7 conejos saltarines!
      for (let idx = 0; idx < 7; idx++) {
        this.projectiles.push({
          kind: 'rabbit',
          owner: f.playerIndex,
          x: f.x + f.facing * (48 + idx * 18),
          y: this.stage.floorY - 20 - (idx % 3) * 14,
          vx: f.facing * (8.8 + (idx % 4) * 1.1),
          vy: -4.2 - (idx % 3) * 1.4,
          damage: Math.round(dmg * 0.24),
          isSuper: true,
          life: 2.6,
          color: '#d6d3d1',
        });
      }
      this.shake = 9;
    } else if (ss.type === 'super_filter_storm') {
      // Loren: rafaga masiva de 6 filtros de coche!
      for (let idx = 0; idx < 6; idx++) {
        this.projectiles.push({
          kind: 'car_filter',
          owner: f.playerIndex,
          x: f.x + f.facing * (54 + (idx % 2) * 20),
          y: f.y - 150 + (idx - 2.5) * 22,
          vx: f.facing * (10.2 + idx * 0.7),
          vy: (idx - 2.5) * 0.65,
          damage: Math.round(dmg * 0.28),
          isSuper: true,
          life: 2.3,
          color: '#38bdf8',
        });
      }
      this.shake = 9;
    } else if (ss.type === 'super_pallets') {
      // Ron: Lluvia aplastante de 7 euro-palés cayendo del cielo sobre el rival!
      const centerX = opp ? opp.x : f.x + f.facing * 260;
      for (let idx = 0; idx < 7; idx++) {
        const dropX = Math.max(ARENA_LEFT + 20, Math.min(ARENA_RIGHT - 20, centerX + (idx - 3) * 56));
        this.projectiles.push({
          kind: 'euro_pallet',
          owner: f.playerIndex,
          x: dropX,
          y: this.stage.floorY - 450 - (idx % 3) * 65,
          vx: f.facing * (1.4 + (idx % 3) * 0.6),
          vy: 5.8 + (idx % 3) * 0.85,
          damage: Math.round(dmg * 0.26),
          isSuper: true,
          life: 2.6,
          spin: (idx % 2 ? -1 : 1) * (8 + idx * 1.5),
          color: '#dc2626',
        });
      }
      this.shake = 13;
    }
  }

  _startSpecial(f, isSuper = false, isEx = false) {
    const sp = f.config.special;
    if (isSuper) {
      f.superMeter = 0;
      f.superGlow = 1.2;
      this.superFlash = 1.0;
      this.hitStopTimer = 0.13;
    } else if (isEx) {
      f.superMeter = Math.max(0, f.superMeter - 50);
      f.superGlow = 0.95;
      this.hitStopTimer = 0.065;
      this.impactPulse = Math.max(this.impactPulse, 0.55);
      this._netSfx('playExSurge', this._panForX(f.x));
      this._triggerHaptic('heavy');
      this._pushTacticalCallout(f.playerIndex, 'EX OVERDRIVE!', sp.name, '#facc15');
    }

    f.isSuperAttack = isSuper;
    f.isExAttack = isEx && !isSuper;
    f.specialCooldown = isEx ? Math.round((sp.cooldown || 45) * 0.72) : (sp.cooldown || 45);
    f.attackDidHit = false;
    f.attackWasBlocked = false;
    f._slamDust = false;
    f._superDamageOverride = null;
    f._superGrabMode = false;
    f.armorHits = isEx && ['euro_pallet', 'pallet_charge', 'boxing_glove', 'tornado_spin', 'floor_pallet', 'projectile_fire'].includes(sp.type) ? 1 : 0;
    f.vx = 0;

    // Show special quote bubble + themed special SFX!
    f.speechText = f.config.quotes.special;
    f.speechTimer = Math.max(1.65, soundEngine.clipDuration(`${f.config.id}:special`, 1.65) + 0.3);
    const theme = SPECIAL_AUDIO_THEMES[sp.type] || 'magic';
    this._netSfx('playSpecial', isSuper || isEx, theme, this._panForX(f.x));
    if (f.config.id === 'luise' && !soundEngine.hasVoiceClip('luise', 'special')) {
      this._netSfx('playLaugh', isSuper ? 1.18 : 1.08);
    }
    this._netFighterVoice(f.config, 'special', {
      pitch: f.config.voice.pitch + (isEx ? 0.12 : 0.08),
      rate: f.config.voice.rate + 0.08,
      urgent: true,
    });
    this._spawnFloatingText(
      f.x,
      f.y - 242,
      isSuper ? `⚡ HYPER ${sp.name}!` : isEx ? `⚡ EX ${sp.name}!` : sp.name,
      isEx ? '#facc15' : f.config.colors.aura,
      isEx ? 21 : 19
    );

    const durMap = {
      shoryuken: 0.58,
      tornado_spin: 0.64,
      pallet_charge: 0.58,
      boxing_glove: 0.52,
      ground_wave: 0.48,
      laser_beam: 0.44,
      rollo_fleje: 0.46,
      book_throw: 0.44,
      sonic_boom: 0.38,
    };
    this._setState(f, 'special', (durMap[sp.type] || 0.44) * (isEx ? 0.90 : 1.0));

    if (sp.type === 'shoryuken') {
      f.vy = isSuper ? -17.5 : isEx ? -16.8 : -15.2;
      f.vx = f.facing * (isEx ? 5.6 : 4.5);
      f.invulnTimer = isEx ? 0.32 : 0.22;
      f.airInvulnTimer = 0.32;
    } else if (sp.type === 'tornado_spin') {
      f.vy = -6.0;
      f.vx = f.facing * (isSuper ? 9.8 : isEx ? 9.2 : 7.6);
    } else if (sp.type === 'pallet_charge') {
      f.vx = f.facing * (isSuper ? 12.6 : isEx ? 11.8 : 9.8);
    } else if (sp.type === 'boxing_glove') {
      // Víctor: Explosive Dempsey Rush Boxing Lunge + shockwave punch!
      f.vx = f.facing * (isEx ? 12.5 : 10.2);
      if (isEx) f.armorHits = 2;
    } else if (f.config.id === 'valeria' && sp.type === 'sonic_boom') {
      // Valeria: Agile backstep feint while firing precision traffic wave!
      f.vx = -f.facing * (isEx ? 5.6 : 4.2);
      this._spawnAfterimage(f, 'rgba(34, 211, 238, 0.58)');
    } else if (f.config.id === 'elena' && sp.type === 'laser_beam') {
      // Elena: Tactical blink shift backwards before firing precision beam!
      const blinkDist = isEx ? 78 : 54;
      this._spawnAfterimage(f, 'rgba(232, 121, 249, 0.62)');
      f.x = Math.max(ARENA_LEFT + 10, Math.min(ARENA_RIGHT - 10, f.x - f.facing * blinkDist));
      this._spawnSparks(f.x, f.y - 120, '#e879f9', 10, 'slash');
    }
  }

  _updateSpecialBehavior(f, opp, dt) {
    const sp = f.config.special;
    const isSuper = f.isSuperAttack;
    const isEx = f.isExAttack;
    const dmg = isSuper
      ? (f._superDamageOverride || Math.round((sp.superDamage || 26) * 0.85))
      : Math.round(sp.damage * (isEx ? 1.35 : 1.0));
    const durability = isSuper ? 4 : isEx ? 2 : 1;

    // Cinematic Command Grab Super (Víctor: Llave de K.O. Siberiano — unblockable lunging 3-slam grab!)
    if (isSuper && f._superGrabMode) {
      if (!f.attackDidHit && f.stateProgress >= 0.12 && Math.abs(f.x - opp.x) < 114 && Math.abs(f.y - opp.y) < 115 && this._canHitTarget(opp)) {
        f.attackDidHit = true;
        f.vx = 0;
        f.stateDuration = Math.max(f.stateDuration, f.stateTimer + 0.54);
        opp.x = Math.max(ARENA_LEFT, Math.min(ARENA_RIGHT, f.x + f.facing * 64));
        opp.vx = 0;
        opp.vy = 0;
        opp.greyHp = 0;
        this._setState(opp, 'grabbed', 0.44);
        opp.throwTargetTechWindow = 0; // Unbreakable Super Command Grab!
        const hit1 = Math.round(dmg * 0.28);
        const hit2 = Math.round(dmg * 0.28);
        const hit3 = Math.max(1, dmg - hit1 - hit2);
        const applySlamTick = (tickDmg, label, isFinal) => {
          if (this.phase !== 'fight') return;
          opp.hp = Math.max(0, opp.hp - tickDmg);
          opp.hitFlash = 0.14;
          opp.barShake = isFinal ? 12 : 7;
          f.comboCount = (f.comboCount || 0) + 1;
          f.comboDamage = (f.comboDamage || 0) + tickDmg;
          f.comboHudCount = f.comboCount;
          f.comboHudDamage = f.comboDamage;
          f.comboHudScale = 1.0;
          f.comboHudTimer = 1.6;
          f.comboPopTimer = 0.22;
          if (f.playerIndex === 1) this.score += tickDmg * 30;
          if (this.mode === 'dojo') this.dojoNoDamageResetTimer = 0;
          this.shake = isFinal ? 16 : 9;
          this.impactPulse = isFinal ? 1.0 : 0.72;
          this.hitStopTimer = isFinal ? 0.15 : 0.08;
          this._netSfx(isFinal ? 'playThrow' : 'playHit', isFinal ? false : 'punish', this._panForX(opp.x));
          this._triggerHaptic(isFinal ? 'super' : 'heavy');
          this._spawnSparks(opp.x, opp.y - 115, isFinal ? '#ef4444' : '#facc15', isFinal ? 24 : 14, isFinal ? 'shockwave' : 'starburst');
          this._spawnFloatingText(opp.x, opp.y - 155, `${label} -${tickDmg}`, isFinal ? '#ef4444' : '#fde047', isFinal ? 24 : 19);
          if (isFinal) {
            opp.vx = f.facing * 8.6;
            opp.vy = -12.4;
            this._setState(opp, opp.hp <= 0 ? 'ko' : 'knockdown', opp.hp <= 0 ? 3.0 : 0.78);
            this._spawnDust(opp.x, this.stage.floorY, 12);
          }
        };
        applySlamTick(hit1, '🥊 ¡GANCHO!', false);
        this._scheduleAction(0.16, () => applySlamTick(hit2, '🥊 ¡UPPERCUT!', false));
        this._scheduleAction(0.34, () => applySlamTick(hit3, '💥 ¡LLAVE SIBERIANA!', true));
        this._pushTacticalCallout(f.playerIndex, 'SUPER GRAB!', 'INDEFENDIBLE · 3 GOLPES', '#ef4444');
        this._recordFrameData(f, {
          move: 'super_grab',
          startupF: 6,
          activeF: 18,
          recoveryF: 16,
          remRecF: 12,
          oppStunSec: 0.78,
          status: 'hit',
          height: 'agarre',
        });
      }
      return;
    }

    // Projectile / Trap / Beam spawners trigger once at progress >= 0.30 (tracked via projectileSpawned so whiffs allow real Punish Counter!)
    const projTypes = [
      'projectile_doc', 'projectile_fire', 'ground_wave', 'boomerang_wrench',
      'sonic_boom', 'laser_beam', 'rollo_fleje', 'book_throw', 'cable_throw', 'kiss_heart',
      'samba_ball', 'floor_pallet', 'pellet_shot', 'car_filter', 'euro_pallet',
    ];
    if (projTypes.includes(sp.type)) {
      if (!f.projectileSpawned && f.stateProgress >= (isEx ? 0.24 : 0.30)) {
        f.projectileSpawned = true;
        if (['ground_wave', 'floor_pallet', 'cable_throw'].includes(sp.type)) {
          soundEngine.playAccessibilityCue('low', this._panForX(f.x));
        }

        if (sp.type === 'book_throw') {
          const bScale = f.config.physics.bodyScale || 1;
          const throws = isSuper || isEx ? [-3.4, -1.4, 0.2, 1.4] : [-2.2, -0.2, 1.2];
          const dmgEach = Math.round(dmg * (isSuper || isEx ? 0.34 : 0.42));
          const palette = ['#2563eb', '#16a34a', '#facc15', '#dc2626'];
          throws.forEach((vyInit, idx) => {
            this.projectiles.push({
              kind: 'book_throw',
              owner: f.playerIndex,
              x: f.x + f.facing * (50 + idx * 10),
              y: f.y - Math.round(146 * bScale) + idx * 6,
              vx: f.facing * ((isSuper || isEx ? 10.6 : 9.2) + idx * 0.45),
              vy: vyInit,
              startX: f.x,
              damage: dmgEach,
              durability,
              isSuper,
              isEx,
              life: 2.3,
              spin: (idx % 2 ? -1 : 1) * (16 + idx * 3),
              color: palette[idx % palette.length],
              title: ['MATES', 'LENGUA', 'HISTORIA', 'INGLÉS'][idx % 4],
            });
          });
          this._spawnSparks(f.x + f.facing * 56, f.y - Math.round(142 * bScale), '#f8fafc', 8, 'slash');
        } else if (sp.type === 'rollo_fleje') {
          const bScale = f.config.physics.bodyScale || 1;
          const throws = isSuper || isEx ? [-4.4, -2.1, -0.4] : [-3.1, -0.8];
          const dmgEach = Math.round(dmg * (isSuper || isEx ? 0.42 : 0.56));
          throws.forEach((vyInit, idx) => {
            this.projectiles.push({
              kind: 'rollo_fleje',
              owner: f.playerIndex,
              x: f.x + f.facing * (54 + idx * 14),
              y: f.y - Math.round(142 * bScale) - idx * 8,
              vx: f.facing * ((isSuper || isEx ? 9.8 : 8.2) + idx * 0.7),
              vy: vyInit,
              startX: f.x,
              damage: dmgEach,
              durability,
              isSuper,
              isEx,
              life: 2.5,
              color: f.config.colors.aura,
            });
          });
          this._spawnSparks(f.x + f.facing * 58, f.y - Math.round(138 * bScale), '#2dd4bf', 10, 'slash');
        } else if (sp.type === 'laser_beam') {
          const beamLen = isEx || isSuper ? 860 : 580;
          this.projectiles.push({
            kind: 'laser_beam',
            owner: f.playerIndex,
            x: f.x + f.facing * 52,
            y: f.y - 144,
            vx: f.facing * 0.01,
            beamLen: f.facing === 1 ? beamLen : -beamLen,
            damage: dmg,
            durability: isSuper ? 5 : isEx ? 3 : 2,
            isSuper,
            isEx,
            life: isEx ? 0.30 : 0.24,
            activeWindow: 0.14,
            didHit: false,
            color: isEx ? '#facc15' : (f.config.colors.aura || '#ef4444'),
          });
          this.shake = isEx ? 9 : 6;
        } else if (sp.type === 'projectile_doc' && (isSuper || isEx)) {
          for (const vy of [-1.8, 0, 1.8]) {
            this.projectiles.push({
              kind: 'projectile_doc',
              owner: f.playerIndex,
              x: f.x + f.facing * 60,
              y: f.y - 142,
              vx: f.facing * 10.2,
              vy,
              damage: Math.round(dmg * 0.45),
              durability,
              isSuper,
              isEx,
              life: 2.2,
              color: '#facc15',
            });
          }
        } else if (sp.type === 'pellet_shot') {
          const spread = isEx ? [-2.1, -0.7, 0.7, 2.1] : [-1.4, 0, 1.4];
          for (const vy of spread) {
            this.projectiles.push({
              kind: 'pellet_shot',
              owner: f.playerIndex,
              x: f.x + f.facing * 60,
              y: f.y - 138,
              vx: f.facing * (isEx ? 13.4 : 12.2),
              vy,
              damage: Math.round(dmg * (isEx ? 0.38 : 0.42)),
              durability,
              isSuper,
              isEx,
              life: 1.8,
              color: '#facc15',
            });
          }
          this._spawnSparks(f.x + f.facing * 62, f.y - 138, '#f97316', 12, 'starburst');
        } else if (sp.type === 'cable_throw') {
          // Perilla: Electric Floor Trap Mine! Arcs forward, plants on floor & zaps approaching foes!
          this.projectiles.push({
            kind: 'cable_throw',
            owner: f.playerIndex,
            x: f.x + f.facing * 52,
            y: f.y - 125,
            vx: f.facing * (isEx ? 8.2 : 6.4),
            vy: -3.6,
            startX: f.x,
            damage: dmg,
            durability: isEx ? 3 : 2,
            isTrap: true,
            trapArmed: false,
            isSuper,
            isEx,
            height: 'low',
            life: isEx ? 3.4 : 2.6,
            color: '#38bdf8',
          });
        } else if (sp.type === 'samba_ball') {
          // Douglas: Capoeira high-bouncing samba shot (overhead bounce arc!)
          this.projectiles.push({
            kind: 'samba_ball',
            owner: f.playerIndex,
            x: f.x + f.facing * 56,
            y: f.y - 136,
            vx: f.facing * (isEx ? 11.4 : 9.6),
            vy: 3.2,
            startX: f.x,
            damage: dmg,
            durability,
            bounces: true,
            isSuper,
            isEx,
            life: 2.3,
            color: '#22c55e',
          });
        } else if (sp.type === 'kiss_heart') {
          // Rafa: Homing pressure heart that subtly tracks opponent height!
          this.projectiles.push({
            kind: 'kiss_heart',
            owner: f.playerIndex,
            x: f.x + f.facing * 54,
            y: f.y - 142,
            vx: f.facing * (isEx ? 7.6 : 6.4),
            vy: 0,
            homing: true,
            damage: dmg,
            durability,
            isSuper,
            isEx,
            life: 2.8,
            color: '#f472b6',
          });
        } else {
          const speedMap = {
            projectile_doc: 8.6,
            projectile_fire: 7.4,
            ground_wave: 8.0,
            boomerang_wrench: 9.6,
            sonic_boom: 10.6,
            floor_pallet: 9.6,
            car_filter: 9.4,
            euro_pallet: 8.8,
          };
          const isLowProj = sp.type === 'ground_wave' || sp.type === 'floor_pallet';
          const isBounceProj = sp.type === 'car_filter' || sp.type === 'euro_pallet';
          const speed = (speedMap[sp.type] || 8.4) * (isSuper ? 1.22 : isEx ? 1.15 : 1.0);
          this.projectiles.push({
            kind: sp.type,
            owner: f.playerIndex,
            x: f.x + f.facing * 58,
            y: isLowProj ? this.stage.floorY - 18 : f.y - 142,
            vx: f.facing * speed,
            vy: isBounceProj ? -2.8 : 0,
            startX: f.x,
            returning: false,
            height: isLowProj ? 'low' : 'mid',
            bounces: isBounceProj,
            damage: dmg,
            durability,
            isSuper,
            isEx,
            life: sp.type === 'boomerang_wrench' ? 2.6 : 2.2,
            color: isEx ? '#facc15' : f.config.colors.aura,
          });

          if (sp.type === 'projectile_fire') {
            this._spawnSparks(f.x + f.facing * 64, f.y - 142, '#f97316', 10, 'paint');
          }
          if ((sp.type === 'sonic_boom' || sp.type === 'ground_wave') && (isSuper || isEx)) {
            const ownerIdx = f.playerIndex;
            const shotFacing = f.facing;
            const shotType = sp.type;
            this._scheduleAction(0.13, () => {
              if (this.phase === 'fight' && f.state === 'special') {
                this.projectiles.push({
                  kind: shotType,
                  owner: ownerIdx,
                  x: f.x + shotFacing * 58,
                  y: isLowProj ? this.stage.floorY - 18 : f.y - 142,
                  vx: shotFacing * 11.8,
                  vy: 0,
                  height: isLowProj ? 'low' : 'mid',
                  damage: Math.round(dmg * 0.52),
                  durability: 2,
                  isSuper,
                  isEx,
                  life: 2.0,
                  color: '#facc15',
                });
              }
            });
          }
        }
      }
      return;
    }

    // Melee / Rush Specials (Shoryuken, Tornado, Pallet Charge, Boxing Lunge!)
    if (f.attackDidHit || f.attackWasBlocked) return;

    const hitDistX = sp.type === 'boxing_glove' ? 116 : 104;
    const hitDistY = sp.type === 'shoryuken' ? 175 : 138;
    const activeStart = 0.14;

    if (
      f.stateProgress >= activeStart &&
      Math.abs(f.x - opp.x) < hitDistX &&
      Math.abs(f.y - opp.y) < hitDistY
    ) {
      if (opp.state === 'special' && !opp.attackDidHit && !opp.attackWasBlocked) {
        this._triggerSpecialClash(f, opp, (f.x + opp.x) * 0.5, Math.min(f.y, opp.y) - 105);
        return;
      }
      if (!this._canHitTarget(opp)) return;
      const remRecF = Math.max(0, Math.round((f.stateDuration - f.stateTimer) * 60));
      const res = this._applyDamage(f, opp, dmg, true, true, (f.x + opp.x) / 2, opp.y - 130, {
        height: 'mid',
        isSuper,
        isEx,
        launchJuggle: sp.type === 'shoryuken' || sp.type === 'pallet_charge' || isEx,
        guardDmg: isSuper ? 30 : isEx ? 24 : 16,
      });
      if (res === 'hit') {
        f.attackDidHit = true;
        if (sp.type === 'boxing_glove') {
          this._spawnSparks(opp.x, opp.y - 135, '#ef4444', 18, 'starburst');
        }
      } else {
        f.attackWasBlocked = true;
      }
      this._recordFrameData(f, {
        move: isSuper ? 'super_rush' : isEx ? 'ex_special' : 'special',
        startupF: Math.max(4, Math.round(f.stateDuration * activeStart * 60)),
        activeF: 12,
        recoveryF: Math.max(6, remRecF),
        remRecF,
        oppStunSec: res === 'hit' ? opp.stateDuration : 0.24,
        status: res,
        height: 'mid',
      });
    }
  }

  _isRushSpecial(f) {
    return ['shoryuken', 'tornado_spin', 'pallet_charge', 'boxing_glove'].includes(f?.config?.special?.type);
  }

  _getProjectileBounds(p) {
    if (p.kind === 'laser_beam') {
      const len = p.beamLen || 560;
      return {
        minX: Math.min(p.x, p.x + len),
        maxX: Math.max(p.x, p.x + len),
        minY: p.y - 26,
        maxY: p.y + 26,
      };
    }
    const r = p.isSuper ? 38 : 26;
    return { minX: p.x - r, maxX: p.x + r, minY: p.y - r, maxY: p.y + r };
  }

  _truncateLaserAt(laser, clashX) {
    const dx = clashX - laser.x;
    laser.beamLen = Math.abs(dx) < 12 ? (laser.beamLen >= 0 ? 12 : -12) : dx;
    laser.didHit = true;
    laser.clashed = true;
    laser.life = Math.min(laser.life, 0.14);
  }

  _spawnClashVfx(cx, cy, isSuper = false) {
    const safeX = Math.max(48, Math.min(W - 48, cx));
    const safeY = Math.max(90, Math.min(this.stage.floorY - 24, cy));
    this.hitStopTimer = Math.max(this.hitStopTimer, isSuper ? 0.15 : 0.10);
    this.shake = Math.max(this.shake, isSuper ? 14 : 9);
    this.impactPulse = Math.max(this.impactPulse, isSuper ? 0.95 : 0.65);
    this._netSfx('playClash', isSuper, this._panForX(safeX));
    this._triggerHaptic(isSuper ? 'super' : 'heavy');
    this._spawnSparks(safeX, safeY, '#fde047', isSuper ? 22 : 14, 'shockwave');
    this._spawnSparks(safeX, safeY, '#38bdf8', isSuper ? 16 : 10, 'starburst');
    this._spawnFloatingText(
      safeX,
      safeY - 34,
      isSuper ? '⚡ ¡CHOQUE ESPECIAL! ⚡' : '¡CHOQUE!',
      '#fde047',
      isSuper ? 23 : 20
    );
    for (const fighter of [this.p1, this.p2]) {
      fighter.superMeter = Math.min(100, fighter.superMeter + 3);
    }
  }

  _triggerSpecialClash(f1, f2, cx, cy) {
    const isSuper = Boolean(f1.isSuperAttack || f2.isSuperAttack);
    for (const f of [f1, f2]) {
      f.vx = -f.facing * 7.2;
      if (f.y < this.stage.floorY - 4) {
        f.vy = Math.min(f.vy, -3.5);
      }
      this._setState(f, 'block', 0.24);
      f.blockStunTimer = 0.24;
      f.attackDidHit = true;
      f.invulnTimer = Math.max(f.invulnTimer || 0, 0.24);
    }
    this._spawnClashVfx(cx, cy, isSuper);
  }

  _getProjDurability(p) {
    if (typeof p.durability === 'number') return p.durability;
    if (p.kind === 'orbital_laser') return 5;
    if (p.isSuper) return 4;
    if (p.isEx) return 2;
    return 1;
  }

  _resolveProjectileClashes() {
    // Coherent Priority Hierarchy: Normal (1) < EX (2) < Super (4) < Orbital/Hyper (5)!
    const count = this.projectiles.length;
    for (let i = 0; i < count; i++) {
      const pA = this.projectiles[i];
      if (pA._remove || pA.clashed || pA.kind === 'orbital_laser') continue;
      for (let j = i + 1; j < count; j++) {
        const pB = this.projectiles[j];
        if (pB._remove || pB.clashed || pB.kind === 'orbital_laser' || pA.owner === pB.owner) continue;

        const bA = this._getProjectileBounds(pA);
        const bB = this._getProjectileBounds(pB);
        const yPad = pA.kind === 'ground_wave' || pB.kind === 'ground_wave' ? 165 : 90;
        if (
          bA.minX <= bB.maxX + 12 &&
          bA.maxX >= bB.minX - 12 &&
          bA.minY - yPad <= bB.maxY &&
          bA.maxY + yPad >= bB.minY
        ) {
          const dA = this._getProjDurability(pA);
          const dB = this._getProjDurability(pB);
          const dmgDur = Math.min(dA, dB);
          pA.durability = dA - dmgDur;
          pB.durability = dB - dmgDur;

          let cx;
          let cy;
          if (pA.kind === 'laser_beam' && pB.kind === 'laser_beam') {
            cx = (this.p1.x + this.p2.x) * 0.5;
            cy = pA.y;
            if (pA.durability <= 0) this._truncateLaserAt(pA, cx);
            if (pB.durability <= 0) this._truncateLaserAt(pB, cx);
          } else if (pA.kind === 'laser_beam' || pB.kind === 'laser_beam') {
            const laser = pA.kind === 'laser_beam' ? pA : pB;
            const orb = pA.kind === 'laser_beam' ? pB : pA;
            cx = orb.x;
            cy = orb.y;
            if (laser.durability <= 0) this._truncateLaserAt(laser, cx);
            if (orb.durability <= 0) orb._remove = true;
          } else {
            cx = (pA.x + pB.x) * 0.5;
            cy = (pA.y + pB.y) * 0.5;
            if (pA.durability <= 0) pA._remove = true;
            if (pB.durability <= 0) pB._remove = true;
          }
          this._spawnClashVfx(cx, cy, Boolean(pA.isSuper || pB.isSuper || pA.isEx || pB.isEx));
        }
      }
    }
  }

  _updateProjectiles(dt) {
    const step = dt * 60;

    // 1. Advance active non-laser projectiles first
    for (const p of this.projectiles) {
      p.life -= dt;
      if (p.clashed || p.kind === 'laser_beam' || p.kind === 'orbital_laser') continue;

      // Perilla's Electric Floor Trap Mine: arcs forward and plants on floor!
      if (p.isTrap) {
        if (!p.trapArmed) {
          p.x += p.vx * step;
          p.vy = (p.vy || 0) + 0.34 * step;
          p.y += p.vy * step;
          if (p.y >= this.stage.floorY - 12) {
            p.y = this.stage.floorY - 12;
            p.vx = 0;
            p.vy = 0;
            p.trapArmed = true;
            this._netSfx('playBounce', this._panForX(p.x));
            this._spawnSparks(p.x, p.y, '#38bdf8', 8, 'slash');
          }
        }
        continue;
      }

      // Rafa's Homing Charm Heart subtly steers vertically toward opponent
      if (p.homing) {
        const target = p.owner === 1 ? this.p2 : this.p1;
        const aimY = target.y - 120;
        const diffY = aimY - p.y;
        p.vy = Math.max(-2.6, Math.min(2.6, (p.vy || 0) + Math.sign(diffY) * 0.16 * step));
      }

      p.x += p.vx * step;
      if (p.kind === 'rollo_fleje' || p.kind === 'rabbit' || p.kind === 'samba_ball' || p.bounces) {
        p.vy = (p.vy || 0) + (p.kind === 'samba_ball' ? 0.36 : 0.28) * step;
      } else if (p.kind === 'book_throw' || p.kind === 'cardboard_box' || (p.kind === 'euro_pallet' && p.isSuper)) {
        p.vy = (p.vy || 0) + 0.08 * step;
      }
      p.y += (p.vy || 0) * step;

      if (
        (p.kind === 'rollo_fleje' || p.kind === 'cardboard_box' || p.kind === 'rabbit' || p.kind === 'samba_ball' || p.bounces || (p.kind === 'euro_pallet' && p.vy > 0)) &&
        p.y >= this.stage.floorY - 22
      ) {
        p.y = this.stage.floorY - 22;
        const minBounce = p.kind === 'samba_ball' ? 9.6 : p.kind === 'rabbit' ? 5.2 : 3.8;
        p.vy = -Math.max(minBounce, Math.abs(p.vy) * 0.74);
        if (p.kind === 'samba_ball') p.height = 'overhead'; // High-bouncing Capoeira shot!
        this._netSfx('playBounce', this._panForX(p.x));
        this._spawnSparks(p.x, this.stage.floorY - 4, p.kind === 'cardboard_box' || p.kind === 'euro_pallet' ? '#d97706' : '#2dd4bf', 5, 'hit');
      }

      // Carmen's Llave del 24 / Super wrench reverses after ~340-380px!
      if (
        (p.kind === 'boomerang_wrench' || p.kind === 'wrench_super') &&
        !p.returning &&
        Math.abs(p.x - p.startX) > (p.kind === 'wrench_super' ? 380 : 340)
      ) {
        p.returning = true;
        p.vx = -p.vx * 1.06;
        p.didHitOut = false;
      }
    }

    // 2. Special vs Special Projectile Clash!
    this._resolveProjectileClashes();

    // 3. Evaluate fighter counter-specials, direct hits, and lifetime expiration
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p._remove) {
        this.projectiles.splice(i, 1);
        continue;
      }
      if (p.clashed) {
        if (p.life <= 0) this.projectiles.splice(i, 1);
        continue;
      }

      const target = p.owner === 1 ? this.p2 : this.p1;
      const attacker = p.owner === 1 ? this.p1 : this.p2;
      const targetCountering =
        target.state === 'special' && (this._isRushSpecial(target) || !target.projectileSpawned);

      if (p.kind === 'orbital_laser') {
        if ((p.telegraphTimer || 0) > 0) {
          p.telegraphTimer = Math.max(0, p.telegraphTimer - dt);
          if (p.telegraphTimer === 0) {
            this.shake = Math.max(this.shake, 12);
            this._netSfx('playSpecial', true, 'orbital', this._panForX(p.x));
          }
          if (p.life <= 0) this.projectiles.splice(i, 1);
          continue;
        }
        if (!p.didHit && Math.abs(target.x - p.x) < 58 && this._canHitTarget(target)) {
          p.didHit = true;
          const res = this._applyDamage(attacker, target, p.damage, true, true, target.x, target.y - 120, { isSuper: true, isProjectile: true, launchJuggle: true, guardDmg: 32 });
          if (res === 'hit') {
            attacker.attackDidHit = true;
            target.vy = -8.6;
            this._spawnSparks(target.x, target.y - 120, '#e879f9', 20, 'shockwave');
            this._spawnFloatingText(target.x, target.y - 210, '🛰️ ¡IMPACTO ORBITAL!', '#e879f9', 22);
          } else {
            attacker.attackWasBlocked = true;
          }
        }
        if (p.life <= 0) this.projectiles.splice(i, 1);
        continue;
      }

      if (p.kind === 'tornado_vortex') {
        if (Math.abs(p.x - target.x) < 54 && target.y >= p.y - 210 && this._canHitTarget(target)) {
          p._remove = true;
          const res = this._applyDamage(attacker, target, p.damage, true, true, target.x, target.y - 110, { isSuper: true, isProjectile: true, launchJuggle: true, guardDmg: 26 });
          if (res === 'hit') {
            attacker.attackDidHit = true;
            target.vy = -10.5;
            this._spawnSparks(target.x, target.y - 110, '#22d3ee', 18, 'starburst');
          } else {
            attacker.attackWasBlocked = true;
          }
        }
        if (p.life <= 0) this.projectiles.splice(i, 1);
        continue;
      }

      if (p.kind === 'laser_beam') {
        if (typeof p.activeWindow === 'number') {
          p.activeWindow = Math.max(0, p.activeWindow - dt);
        }
        const beamActive = typeof p.activeWindow === 'number' ? p.activeWindow > 0 : true;
        if (!p.didHit && beamActive) {
          const b = this._getProjectileBounds(p);
          const lowSlide = target.state === 'tactical_slide';
          if (
            !lowSlide &&
            target.x + 28 >= b.minX &&
            target.x - 28 <= b.maxX &&
            target.y - 205 <= p.y + 18 &&
            target.y >= p.y - 18
          ) {
            if (targetCountering && !p.isSuper) {
              const cx = target.x + target.facing * 24;
              this._truncateLaserAt(p, cx);
              if (!this._isRushSpecial(target)) {
                this._setState(target, 'block', 0.22);
                target.blockStunTimer = 0.22;
                target.attackDidHit = true;
              }
              target.invulnTimer = Math.max(target.invulnTimer || 0, 0.20);
              this._spawnClashVfx(cx, p.y, Boolean(p.isSuper || target.isSuperAttack));
            } else if (this._canHitTarget(target)) {
              p.didHit = true;
              const res = this._applyDamage(attacker, target, p.damage, true, p.isSuper || p.isEx, target.x, p.y, {
                isSuper: p.isSuper,
                isEx: p.isEx,
                isProjectile: true,
                guardDmg: p.isSuper ? 28 : p.isEx ? 22 : 14,
              });
              if (res === 'hit') {
                attacker.attackDidHit = true;
                const beamLabel = attacker.config.id === 'elena' ? '¡ESPACIO CERRADO!' : '¡DEVOLUCIÓN!';
                this._spawnFloatingText(target.x, target.y - 210, beamLabel, attacker.config.id === 'elena' ? '#e879f9' : '#ef4444', 20);
              } else {
                attacker.attackWasBlocked = true;
              }
            }
          }
        }
        if (p.life <= 0) this.projectiles.splice(i, 1);
        continue;
      }

      const radius = p.isSuper ? 38 : p.isEx ? 32 : 26;
      const targetScale = target.config.physics.bodyScale || 1;
      const targetHeight = Math.round(
        (target.state === 'tactical_slide' ? 80 : ['crouch', 'crouch_block'].includes(target.state) ? 142 : 206) * targetScale
      );

      if (
        Math.abs(p.x - target.x) < radius + 24 &&
        p.y >= target.y - targetHeight &&
        p.y <= target.y + 14
      ) {
        if (targetCountering && !p.isSuper && !p.trapArmed) {
          p._remove = true;
          if (!this._isRushSpecial(target)) {
            this._setState(target, 'block', 0.22);
            target.blockStunTimer = 0.22;
            target.attackDidHit = true;
          }
          target.invulnTimer = Math.max(target.invulnTimer || 0, 0.20);
          this._spawnClashVfx(p.x, p.y, Boolean(p.isSuper || target.isSuperAttack));
          this.projectiles.splice(i, 1);
          continue;
        }
        if (this._canHitTarget(target)) {
          const res = this._applyDamage(attacker, target, p.damage, true, Boolean(p.isSuper || p.isEx || p.trapArmed), p.x, p.y, {
            height: p.height || 'mid',
            isSuper: p.isSuper,
            isEx: p.isEx,
            isProjectile: true,
            launchJuggle: Boolean(p.isEx || p.trapArmed),
            guardDmg: p.isSuper ? 22 : p.isEx ? 18 : 12,
          });
          if (res === 'hit') attacker.attackDidHit = true;
          else attacker.attackWasBlocked = true;
          if (!['boomerang_wrench', 'wrench_super'].includes(p.kind) || p.returning) {
            this.projectiles.splice(i, 1);
            continue;
          } else {
            p.returning = true;
            p.vx = -p.vx;
          }
        }
      }

      if (p.life <= 0 || p.x < -60 || p.x > W + 60) {
        this.projectiles.splice(i, 1);
      }
    }
    if (this.projectiles.some((pr) => pr._remove)) {
      this.projectiles = this.projectiles.filter((pr) => !pr._remove);
    }
  }

  _applyDamage(attacker, defender, baseDmg, heavy, knockdown, hitX, hitY, opts = {}) {
    const height = opts.height || 'mid'; // 'mid' | 'low' | 'overhead'
    const isSuper = Boolean(opts.isSuper);
    const isEx = Boolean(opts.isEx);
    const guardDmg = opts.guardDmg ?? (heavy ? 14 : 7);

    if (this.isArcadeBoss && attacker?.bossRage) {
      baseDmg = Math.round(baseDmg * 1.22);
    }

    // 1. Armor absorption (e.g. EX Rush / Armored Special / Ron EX Pallet)
    if (defender.armorHits > 0 && !isSuper) {
      defender.armorHits -= 1;
      const armorDmg = Math.max(1, Math.round(baseDmg * 0.45));
      defender.hp = Math.max(1, defender.hp - armorDmg);
      defender.greyHp = Math.min(defender.maxHp - defender.hp, (defender.greyHp || 0) + armorDmg);
      defender.greyRegenDelay = 1.4;
      defender.hitFlash = 0.12;
      this.hitStopTimer = 0.085;
      this._netSfx('playBlock', true, this._panForX(hitX));
      this._triggerHaptic('heavy');
      this._spawnSparks(hitX, hitY, '#facc15', 14, 'shield');
      this._spawnFloatingText(hitX, hitY - 26, '🛡️ ¡ARMADURA!', '#facc15', 18);
      this._pushTacticalCallout(defender.playerIndex, 'ARMOR!', 'GOLPE ABSORBIDO', '#facc15');
      return 'blocked';
    }

    // 2. Real High / Low / Overhead + Directional Cross-Up Guard validation!
    const awayHeld = this._isHoldingAway(defender);
    const downHeld = !!this._getFighterInput(defender)?.down;
    const isCrossUp =
      !opts.isProjectile &&
      attacker.y < this.stage.floorY - 12 &&
      ((defender.facing === 1 && attacker.x < defender.x - 4) || (defender.facing === -1 && attacker.x > defender.x + 4));
    if (isCrossUp) {
      soundEngine.playAccessibilityCue('crossup', this._panForX(defender.x));
    }
    const standingGuard = defender.state === 'block' || (['idle', 'walk'].includes(defender.state) && awayHeld && !downHeld);
    const crouchGuard = defender.state === 'crouch_block' || (['crouch', 'idle', 'walk'].includes(defender.state) && awayHeld && downHeld);

    let isBlocking = false;
    let guardBypassReason = '';
    if (isCrossUp && !awayHeld) {
      // Cross-up from behind bypasses guard unless defender reverses guard direction toward the crossed side!
      isBlocking = false;
      guardBypassReason = 'CROSS-UP!';
    } else if (height === 'low') {
      isBlocking = crouchGuard;
      if (!isBlocking && standingGuard) guardBypassReason = 'LOW!';
    } else if (height === 'overhead') {
      isBlocking = standingGuard;
      if (!isBlocking && crouchGuard) guardBypassReason = 'OVERHEAD!';
    } else {
      isBlocking = standingGuard || crouchGuard;
    }

    const wt = Math.max(0.85, defender.config.physics.weight || 1.0);
    const applyPushback = (rawPush) => {
      const push = rawPush / wt;
      const atLeftWall = defender.x <= ARENA_LEFT + 8 && attacker.facing === -1;
      const atRightWall = defender.x >= ARENA_RIGHT - 8 && attacker.facing === 1;
      // Only transfer corner pushback onto attacker on melee strikes (NEVER push a zoner back from across the screen on projectile hit!)
      if ((atLeftWall || atRightWall) && !opts.isProjectile) {
        attacker.vx = -attacker.facing * Math.max(4.4, push * 1.25);
      } else {
        defender.vx = attacker.facing * push;
      }
    };

    if (isBlocking) {
      // Check JUST GUARD / PERFECT PARRY (timed within 7 frames / 0.116 s of guard start, locked out if mashing during parryCooldown!)
      const isPerfectParry =
        this.elapsed - (defender.guardStartAt || -10) <= 0.116 &&
        defender.blockStunTimer <= 0 &&
        (defender.parryCooldown || 0) <= 0;
      if (isPerfectParry) {
        defender.parryGlow = 0.42;
        defender.blockStunTimer = 0; // Immediate frame advantage to punish!
        defender.superMeter = Math.min(100, defender.superMeter + 12);
        defender.guardMeter = Math.min(100, defender.guardMeter + 20);
        defender.state = crouchGuard ? 'crouch_block' : 'block';
        this.hitStopTimer = 0.125;
        this.shake = 7;
        this.impactPulse = Math.max(this.impactPulse, 0.75);
        this._netSfx('playParry', this._panForX(hitX));
        this._triggerHaptic('parry');
        this._spawnSparks(hitX, hitY, '#38bdf8', 18, 'shield');
        this._spawnFloatingText(hitX, hitY - 28, '✨ ¡PARRY PERFECTO!', '#38bdf8', 21);
        this._pushTacticalCallout(defender.playerIndex, 'PERFECT PARRY!', '0 DAÑO · +VENTAJA', '#38bdf8');
        if (this.mode === 'dojo') this.dojoNoDamageResetTimer = 0;
        return 'parried';
      }

      // Normal Block: chip on specials/EX/Supers + Recoverable Grey HP + Guard Gauge drain!
      const chip = (isSuper || isEx || !opts.isNormal) ? Math.max(1, Math.round(baseDmg * (isSuper ? 0.20 : 0.14))) : 0;
      if (chip > 0) {
        defender.hp = Math.max(1, defender.hp - chip);
        defender.greyHp = Math.min(defender.maxHp - defender.hp, (defender.greyHp || 0) + chip);
        defender.greyRegenDelay = 1.3;
      }
      defender.guardMeter = Math.max(0, (defender.guardMeter ?? 100) - guardDmg);

      if (defender.guardMeter <= 0) {
        // 💥 GUARD CRUSH! Defender staggers dizzy & wide open for full combo!
        this._setState(defender, 'guard_crush', 0.78);
        defender.blockStunTimer = 0;
        defender.vx = -defender.facing * 4.5;
        this.hitStopTimer = 0.16;
        this.shake = 13;
        this.impactPulse = 1.0;
        this._netSfx('playGuardCrush', this._panForX(hitX));
        this._triggerHaptic('super');
        this._spawnSparks(hitX, hitY, '#ef4444', 22, 'shockwave');
        this._spawnFloatingText(hitX, hitY - 34, '💥 ¡GUARDIA ROTA!', '#ef4444', 23);
        this._pushTacticalCallout(attacker.playerIndex, 'GUARD CRUSH!', '¡CASTIGO LIBRE!', '#ef4444');
        if (this.mode === 'dojo') this.dojoNoDamageResetTimer = 0;
        return 'hit';
      }

      defender.state = crouchGuard ? 'crouch_block' : 'block';
      defender.blockStunTimer = opts.blockstun ?? (heavy ? 0.26 : 0.20);
      applyPushback(heavy ? 5.2 : 3.2);
      defender.superMeter = Math.min(100, defender.superMeter + 4);
      attacker.superMeter = Math.min(100, attacker.superMeter + 3);
      if (this.mode === 'dojo') this.dojoNoDamageResetTimer = 0;
      this.hitStopTimer = heavy ? 0.06 : 0.045;
      this._netSfx('playBlock', heavy, this._panForX(hitX));
      this._triggerHaptic('block');
      this._netSfx('playCallout', 'announcer:fx_bloqueo', { volume: 0.65, cooldownMs: 700, group: 'combatFx' });
      this._spawnSparks(hitX, hitY, '#38bdf8', 10, 'shield');
      this._spawnFloatingText(hitX, hitY - 22, 'BLOQUEO', '#38bdf8', 16);
      return 'blocked';
    }

    // --- CLEAN HIT! Detect Counter Hit / Punish Counter / First Attack ---
    const defAttacking = ['punch', 'kick', 'crouch_punch', 'crouch_kick', 'fwd_punch', 'fwd_kick', 'jump_punch', 'jump_kick', 'special', 'anti', 'spin_kick', 'tactical_slide', 'command_grab', 'air_divekick'].includes(defender.state);
    const defSpec = getNormalAttackSpec(defender, defender.state);
    const defActiveEnd = defSpec ? defSpec.activeEnd : 0.55;
    const isPunishCounter =
      defender.state === 'throw_whiff' ||
      defender.state === 'guard_crush' ||
      (defAttacking && defender.stateProgress > defActiveEnd && !defender.attackDidHit && !defender.attackWasBlocked);
    const isCounterHit = !isPunishCounter && defAttacking && defender.stateProgress <= defActiveEnd;

    if (!this.firstAttackAwarded && this.phase === 'fight') {
      this.firstAttackAwarded = true;
      attacker.superMeter = Math.min(100, attacker.superMeter + 6);
      if (attacker.playerIndex === 1) this.score += 500;
      this._pushTacticalCallout(attacker.playerIndex, 'FIRST ATTACK!', '+500 PTS', '#22c55e');
    }

    if (guardBypassReason) {
      this._pushTacticalCallout(attacker.playerIndex, guardBypassReason, 'ROMPE GUARDIA', '#fb923c');
    }

    // True Combo Counter + Progressive Combo Damage Scaling (with 50% Super floor!)
    const prevCombo = attacker.comboCount || 0;
    attacker.comboCount = prevCombo + 1;
    const rawScale = 1.0 - (attacker.comboCount - 1) * 0.10;
    const scaleFloor = isSuper ? 0.50 : 0.35;
    const comboScale = Math.max(scaleFloor, rawScale);
    attacker.comboScale = comboScale;

    let finalDmg = baseDmg * comboScale;
    if (isPunishCounter) finalDmg *= 1.22;
    else if (isCounterHit) finalDmg *= 1.15;
    finalDmg = Math.max(1, Math.round(finalDmg));

    attacker.comboDamage = (attacker.comboDamage || 0) + finalDmg;
    attacker.comboHudCount = attacker.comboCount;
    attacker.comboHudDamage = attacker.comboDamage;
    attacker.comboHudScale = comboScale;
    attacker.comboHudTimer = 1.5;
    attacker.comboPopTimer = 0.22;

    if (this.mode === 'dojo') this.dojoNoDamageResetTimer = 0;

    // Clean hit shatters recoverable grey health!
    defender.greyHp = 0;
    defender.hp = Math.max(0, defender.hp - finalDmg);
    defender.hitFlash = 0.15;
    defender.barShake = heavy || isPunishCounter ? 9 : 5;
    applyPushback(isPunishCounter ? 7.4 : heavy ? 6.4 : 4.0);

    attacker.superMeter = Math.min(100, attacker.superMeter + (isSuper ? 0 : heavy ? 10 : 7));
    defender.superMeter = Math.min(100, defender.superMeter + 6);

    if (attacker.playerIndex === 1) {
      this.score += finalDmg * 25 * attacker.comboCount;
    }

    // Juggle & Knockdown State Resolution
    const prevState = defender.state;
    const isJuggleLaunch = Boolean(opts.launchJuggle || (isPunishCounter && heavy));
    const alreadyAirborne = defender.y < this.stage.floorY - 10 || defender.juggleState;

    if (defender.hp <= 0) {
      defender.vy = -9.2 / wt;
      this._setState(defender, 'ko', 3.0);
      if (this.mode === 'dojo' && prevState !== 'ko') {
        this._netSfx('playKO');
      }
    } else if (knockdown || isJuggleLaunch || alreadyAirborne) {
      if (alreadyAirborne) {
        defender.juggleState = true;
        defender.juggleCount = (defender.juggleCount || 0) + 1;
        defender.vy = Math.min(-5.8, -8.2 / wt + defender.juggleCount * 1.1);
      } else {
        defender.juggleState = isJuggleLaunch;
        defender.juggleCount = 0;
        defender.vy = (isJuggleLaunch ? -10.8 : -8.2) / wt;
      }
      this._setState(defender, 'knockdown', 0.64);
    } else {
      const baseStun = opts.hitstun ?? (heavy ? 0.34 : 0.25);
      const bonusStun = isPunishCounter ? 0.085 : isCounterHit ? 0.05 : 0;
      this._setState(defender, 'hit', baseStun + bonusStun);
    }

    // Audio, HitStop (Hz-independent), Camera Shake, Haptics & Differentiated Hitsparks!
    this.hitStopTimer = isPunishCounter ? 0.13 : isCounterHit ? 0.11 : heavy ? 0.095 : 0.062;
    this.shake = isPunishCounter ? 13 : isCounterHit ? 11 : heavy ? 9.5 : 4.5;
    this.impactPulse = Math.max(this.impactPulse, isPunishCounter ? 1.0 : heavy ? 0.72 : 0.35);

    const hitTier = isPunishCounter ? 'punish' : isCounterHit ? 'counter' : heavy ? 'heavy' : 'light';
    this._netSfx('playHit', hitTier, this._panForX(hitX));
    this._triggerHaptic(isPunishCounter || isCounterHit ? 'counter' : heavy ? 'heavy' : 'light');

    const sparkStyle = isPunishCounter ? 'punish' : isCounterHit ? 'counter' : isEx || isSuper ? 'ex' : heavy ? 'heavy' : 'hit';
    const sparkColor = isPunishCounter ? '#ef4444' : isCounterHit ? '#facc15' : heavy ? '#fde047' : '#fb923c';
    this._spawnSparks(hitX, hitY, sparkColor, isPunishCounter ? 20 : heavy ? 14 : 9, sparkStyle);

    if (isPunishCounter) {
      this._pushTacticalCallout(attacker.playerIndex, 'PUNISH COUNTER!', `+22% DAÑO · +5F`, '#ef4444');
    } else if (isCounterHit) {
      this._pushTacticalCallout(attacker.playerIndex, 'COUNTER HIT!', `+15% DAÑO · +3F`, '#facc15');
    }

    const wordIdx = Math.floor(Math.random() * HIT_WORDS.length);
    const word = HIT_WORDS[wordIdx];
    this._spawnFloatingText(
      hitX,
      hitY - 24,
      isPunishCounter ? `💥 ¡CASTIGO! -${finalDmg}` : isCounterHit ? `⚡ COUNTER -${finalDmg}` : heavy ? `${word} -${finalDmg}` : `-${finalDmg}`,
      isPunishCounter ? '#ef4444' : heavy || isCounterHit ? '#fde047' : '#ffffff',
      isPunishCounter ? 23 : heavy ? 21 : 17
    );
    if (heavy || isPunishCounter) {
      this._netSfx('playCallout', HIT_FX_KEYS[wordIdx], { volume: 0.72, cooldownMs: 520, group: 'combatFx' });
    }
    return 'hit';
  }

  _getFighterInput(f) {
    if (f.playerIndex === 1) {
      if (this.mode === 'dojo' && this.dojoHoldInput) return this.dojoHoldInput;
      return this.getInputs().p1;
    }
    if (this.mode === 'dojo') return this._dojoLastDummyInput || (this.dojoP2Sparring ? this.dojoAi?.currentIntent : null);
    if (this.mode === '2p' || this.mode === 'net_host') return this.getInputs().p2;
    return this.ai?.currentIntent;
  }

  _isHoldingAway(f) {
    const inp = this._getFighterInput(f);
    return f.facing === 1 ? !!inp?.left : !!inp?.right;
  }

  _isHoldingLeft(f) {
    return !!this._getFighterInput(f)?.left;
  }

  _isHoldingRight(f) {
    return !!this._getFighterInput(f)?.right;
  }

  _resolvePushbox() {
    if (
      this.p1.state === 'thrown' ||
      this.p2.state === 'thrown' ||
      this.p1.state === 'throw_slam' ||
      this.p2.state === 'throw_slam'
    ) {
      return;
    }
    const minDist = 56;
    const floorY = this.stage.floorY;
    const p1Grounded = this.p1.y >= floorY - 8;
    const p2Grounded = this.p2.y >= floorY - 8;

    // Fighters leaping cleanly above head/torso pass freely over the rival with zero horizontal pushback
    const p1Rising = !p1Grounded && this.p1.vy < -1.0;
    const p2Rising = !p2Grounded && this.p2.vy < -1.0;
    if (p1Rising || p2Rising || Math.abs(this.p2.y - this.p1.y) >= 42) {
      this._updateFacing();
      return;
    }

    const dx = this.p2.x - this.p1.x;
    const absDx = Math.abs(dx);
    if (absDx < minDist) {
      let dir = 0;
      const p1Landing = (!p1Grounded || this.p1.justLanded);
      const p2Landing = (!p2Grounded || this.p2.justLanded);
      const p1AirVx = this.p1.justLanded ? this.p1.landingVx : this.p1.vx;
      const p2AirVx = this.p2.justLanded ? this.p2.landingVx : this.p2.vx;

      // Preserve forward cross-up side selection when descending/landing past or near opponent's center
      if (p1Landing && !p2Landing && Math.abs(p1AirVx) > 0.9) {
        if (p1AirVx > 0 && this.p1.x >= this.p2.x - 28) dir = -1;
        else if (p1AirVx < 0 && this.p1.x <= this.p2.x + 28) dir = 1;
      } else if (p2Landing && !p1Landing && Math.abs(p2AirVx) > 0.9) {
        if (p2AirVx > 0 && this.p2.x >= this.p1.x - 28) dir = 1;
        else if (p2AirVx < 0 && this.p2.x <= this.p1.x + 28) dir = -1;
      }

      if (!dir) {
        dir = Math.abs(dx) > 1 ? (dx > 0 ? 1 : -1) : (this.p1.facing || 1);
      }

      const mid = 0.5 * (this.p1.x + this.p2.x);
      let target1 = mid - dir * (minDist * 0.5);
      let target2 = mid + dir * (minDist * 0.5);

      // Push opposing fighter inward cleanly if jumper lands at arena corner
      if (target1 < ARENA_LEFT) {
        target2 += ARENA_LEFT - target1;
        target1 = ARENA_LEFT;
      } else if (target1 > ARENA_RIGHT) {
        target2 -= target1 - ARENA_RIGHT;
        target1 = ARENA_RIGHT;
      }
      if (target2 < ARENA_LEFT) {
        target1 += ARENA_LEFT - target2;
        target2 = ARENA_LEFT;
      } else if (target2 > ARENA_RIGHT) {
        target1 -= target2 - ARENA_RIGHT;
        target2 = ARENA_RIGHT;
      }

      target1 = Math.max(ARENA_LEFT, Math.min(ARENA_RIGHT, target1));
      target2 = Math.max(ARENA_LEFT, Math.min(ARENA_RIGHT, target2));

      const reversal = (dx * dir < 0) || absDx < 16;
      const blend = (!p1Grounded || !p2Grounded) && reversal ? 0.58 : 1.0;
      this.p1.x += (target1 - this.p1.x) * blend;
      this.p2.x += (target2 - this.p2.x) * blend;
    }

    this._updateFacing();
  }

  _updateFacing() {
    const floorY = this.stage.floorY;
    for (const [f, opp] of [[this.p1, this.p2], [this.p2, this.p1]]) {
      const onGround = f.y >= floorY - 2;
      if (onGround && ['idle', 'walk', 'crouch', 'block', 'crouch_block'].includes(f.state) && Math.abs(opp.x - f.x) > 4) {
        f.facing = opp.x >= f.x ? 1 : -1;
      }
    }
  }

  _finishRoundByKO() {
    this.phase = 'round_end';
    this.phaseTimer = soundEngine.voiceEnabled ? 3.2 : 2.2;
    this.roundEndVoicesDone = !soundEngine.voiceEnabled;
    this.roundEndSafetyTimer = soundEngine.voiceEnabled ? 15.0 : 0;
    this.slowMo = 0.25;
    this.shake = 16;
    this.koPulse = 1.0;
    this.impactPulse = 1.0;
    this.bannerTimer = 0;
    this._netSfx('playKO');
    this._triggerHaptic('ko');

    let winner = this.p1;
    let loser = this.p2;
    if (this.p1.hp <= 0 && this.p2.hp <= 0) {
      this.p1Rounds += 1;
      this.p2Rounds += 1;
      this.bannerText = 'DOBLE K.O.!';
      this.bannerSub = '¡EMPATE BRUTAL!';
      this.phaseTimer = Math.max(this.phaseTimer, 2.8);
      this._netVoiceSeq(['announcer:double_ko', 'announcer:empate_brutal'], {
        fallbackText: '¡Doble K.O.! ¡Empate brutal!',
        pitch: 0.75,
        rate: 1.05,
        urgent: true,
        preferClipOnly: false,
        overlapTailMs: 0,
        onComplete: () => {
          this.roundEndVoicesDone = true;
          if (this.phase === 'round_end') {
            this.phaseTimer = Math.min(this.phaseTimer, 0.55);
          }
        },
      });
      return;
    }

    if (this.p1.hp <= 0) {
      winner = this.p2;
      loser = this.p1;
      this.p2Rounds += 1;
    } else {
      this.p1Rounds += 1;
    }

    const isPerfect = winner.hp >= winner.maxHp;
    if (winner.playerIndex === 1) {
      this.score += 1000 + Math.round(winner.hp * 20) + (isPerfect ? 2000 : 0);
    }

    this._setState(loser, 'ko', 3.0);
    winner.state = 'victory';
    winner.vx = 0;
    winner.speechText = winner.config.quotes.win;
    winner.speechTimer = 3.0;

    this.bannerText = isPerfect ? '¡PERFECT!' : '¡K.O.!';
    this.bannerSub = `${winner.config.name} GANA EL ROUND`;
    this.bannerColor = isPerfect ? '#38bdf8' : '#ef4444';

    this._announceWinnerWithVoice(
      winner,
      isPerfect ? 'announcer:perfect' : 'announcer:ko',
      `${isPerfect ? 'Perfect! ' : 'K.O.! '} ${winner.config.name}. ${winner.config.quotes.win}`
    );
    if (winner.config.id === 'luise' && !soundEngine.hasVoiceClip('luise', 'win')) {
      this._netSfx('playLaugh', 1.15);
    }
  }

  _announceWinnerWithVoice(winner, leadClipKey, fallbackFull) {
    const seq = [leadClipKey, `announcer:name_${winner.config.id}`, 'announcer:gana'];
    const hasWinClip = soundEngine.hasVoiceClip(winner.config.id, 'win');
    if (hasWinClip) {
      seq.push(`${winner.config.id}:win`);
    }
    if (hasWinClip && soundEngine.voiceEnabled) {
      winner.speechTimer = 10.0;
    }
    this._netVoiceSeq(seq, {
      fallbackText: fallbackFull,
      pitch: winner.config.voice.pitch || 0.85,
      rate: winner.config.voice.rate || 1.05,
      urgent: true,
      preferClipOnly: false,
      overlapTailMs: 0,
      onComplete: () => {
        this.roundEndVoicesDone = true;
        if (this.phase === 'round_end') {
          winner.speechTimer = Math.min(winner.speechTimer || 0, 0.50);
          this.phaseTimer = Math.min(this.phaseTimer, 0.55);
        }
      },
    });
  }

  _finishRoundByTime() {
    this.phase = 'round_end';
    this.phaseTimer = soundEngine.voiceEnabled ? 2.8 : 2.0;
    this.roundEndVoicesDone = !soundEngine.voiceEnabled;
    this.roundEndSafetyTimer = soundEngine.voiceEnabled ? 15.0 : 0;
    const winner = this.p1.hp >= this.p2.hp ? this.p1 : this.p2;
    if (this.p1.hp === this.p2.hp) {
      this.bannerText = '¡EMPATE!';
      this.bannerSub = 'FIN DEL TIEMPO';
      this._netVoiceSeq(['announcer:empate', 'announcer:fin_del_tiempo'], {
        fallbackText: '¡Empate! Fin del tiempo.',
        pitch: 0.78,
        rate: 1.05,
        urgent: true,
        preferClipOnly: false,
        overlapTailMs: 0,
        onComplete: () => {
          this.roundEndVoicesDone = true;
          if (this.phase === 'round_end') {
            this.phaseTimer = Math.min(this.phaseTimer, 0.55);
          }
        },
      });
    } else {
      if (winner === this.p1) this.p1Rounds += 1;
      else this.p2Rounds += 1;
      winner.state = 'victory';
      winner.speechText = winner.config.quotes.win;
      winner.speechTimer = 2.6;
      this.bannerText = '¡TIEMPO!';
      this.bannerSub = `${winner.config.name} GANA POR VIDA`;
      this._announceWinnerWithVoice(
        winner,
        'announcer:tiempo',
        `¡Tiempo! ${winner.config.name} gana.`
      );
      if (winner.config.id === 'luise' && !soundEngine.hasVoiceClip('luise', 'win')) {
        this._netSfx('playLaugh', 1.15);
      }
    }
  }

  _spawnSparks(x, y, color, count = 10, style = 'hit') {
    this._emitNetEvent({ t: 'sparks', x: Math.round(x), y: Math.round(y), c: color, n: count, style });
    if (style === 'shield') {
      this.particles.push({ type: 'shield', x, y, size: 32, color, fillColor: 'rgba(56, 189, 248, 0.22)', lineWidth: 4, life: 0.24, maxLife: 0.24 });
    } else if (style === 'shockwave' || style === 'punish') {
      this.particles.push({ type: 'shockwave', x, y, size: 38, color, life: 0.30, maxLife: 0.30 });
      this.particles.push({ type: 'starburst', x, y, size: 42, spikes: 10, angle: Math.random() * Math.PI, color, life: 0.24, maxLife: 0.24 });
    } else if (style === 'starburst' || style === 'counter' || style === 'heavy' || style === 'ex') {
      this.particles.push({ type: 'starburst', x, y, size: style === 'heavy' ? 30 : 36, spikes: style === 'counter' ? 10 : 8, angle: Math.random() * Math.PI, color, life: 0.22, maxLife: 0.22 });
      this.particles.push({ type: 'ring', x, y, size: 30, color, life: 0.24, maxLife: 0.24 });
    } else {
      this.particles.push({ type: 'ring', x, y, size: 22, color, life: 0.20, maxLife: 0.20 });
    }

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * (style === 'punish' || style === 'shockwave' ? 9.0 : 6.8);
      const pType =
        style === 'paint' || ((style === 'ex' || style === 'punish' || style === 'counter') && i % 3 === 0)
          ? 'paint'
          : style === 'slash' || i % 2 === 0
            ? 'slash'
            : 'spark';
      this.particles.push({
        type: pType,
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        angle: ang,
        size: (pType === 'paint' ? 5 : 7) + Math.random() * 9,
        color: pType === 'paint' && i % 2 === 0 ? '#ffffff' : color,
        life: 0.20 + Math.random() * 0.18,
        maxLife: 0.36,
      });
    }
  }

  _spawnDust(x, y, count = 6) {
    this._emitNetEvent({ t: 'dust', x: Math.round(x), y: Math.round(y), n: count });
    for (let i = 0; i < count; i++) {
      this.particles.push({
        type: 'circle',
        x: x + (Math.random() - 0.5) * 32,
        y: y - 4,
        vx: (Math.random() - 0.5) * 3,
        vy: -0.6 - Math.random() * 1.8,
        size: 5 + Math.random() * 7,
        color: 'rgba(226, 232, 240, 0.55)',
        life: 0.28 + Math.random() * 0.16,
        maxLife: 0.44,
      });
    }
  }

  _spawnFloatingText(x, y, text, color, fontSize = 20) {
    this._emitNetEvent({ t: 'text', x: Math.round(x), y: Math.round(y), txt: text, c: color, fs: fontSize });
    this.particles.push({
      type: 'text',
      x: Math.max(96, Math.min(W - 96, x)),
      y,
      vx: 0,
      vy: -1.45,
      text,
      color,
      fontSize,
      life: 0.88,
      maxLife: 0.88,
    });
  }

  _updateParticles(dt) {
    const step = dt * 60;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.x += (pt.vx || 0) * step;
      pt.y += (pt.vy || 0) * step;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
  }

  // --- RENDERIZADO COMPLETO ---

  render() {
    if (!this.stage || !this.p1 || !this.p2) return;
    const ctx = this.ctx;
    if (this.dpr > 1 && typeof ctx.setTransform === 'function') {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
    ctx.clearRect(0, 0, W, H);

    // Dynamic Camera: smooth distance zoom + focus tracking + overscan anti-black-bar screen shake!
    const camX = (this.camFocusX - W * 0.5) * 0.30;
    const zoom = Math.max(1.05, this.camZoom || 1.05);
    const sx = (Math.random() - 0.5) * this.shake * 1.6;
    const sy = (Math.random() - 0.5) * this.shake * 1.6;

    // Clamp camera center so zoomed viewport NEVER shows black margins outside arena!
    const maxOffsetX = (W * (zoom - 1)) / (2 * zoom) + 28;
    const maxOffsetY = (H * (zoom - 1)) / (2 * zoom) + 16;
    const offsetX = Math.max(-maxOffsetX, Math.min(maxOffsetX, (this.camFocusX - W * 0.5) * 0.28));
    const offsetY = Math.max(-maxOffsetY, Math.min(maxOffsetY, (this.camFocusY - H * 0.52) * 0.25));

    ctx.save();
    ctx.translate(W * 0.5 + sx, H * 0.5 + sy);
    ctx.scale(zoom, zoom);
    ctx.translate(-W * 0.5 - offsetX, -H * 0.5 - offsetY);

    // 1. Multi-layer Parallax & Reactive Stage
    drawStage(ctx, this.stage.id, this.elapsed, camX, this.shake, {
      impactPulse: this.impactPulse,
      koPulse: this.koPulse,
      superActive: this.superFlash > 0.1,
      accentColor: this.superCutIn?.color || null,
      headImages: this.headImages,
      activeIds: [this.p1Config?.id, this.p2Config?.id],
    });

    // Super flash dramatic backdrop darken + radial manga speedlines!
    if (this.superFlash > 0) {
      ctx.fillStyle = `rgba(9, 13, 28, ${Math.min(0.72, this.superFlash * 0.62)})`;
      ctx.fillRect(-80, -60, W + 160, H + 120);
      if (this.superCutIn) {
        this._drawMangaSpeedlines(ctx, this.superCutIn.fighter.x, this.superCutIn.fighter.y - 120, this.superCutIn.color, this.superFlash);
      }
    }

    // 2. Fighters (draw airborne/higher or attacking fighter in front when crossing over)
    const p1Atk = ['special', 'punch', 'kick', 'fwd_punch', 'fwd_kick', 'jump_punch', 'jump_kick', 'throw'].includes(this.p1.state);
    const p2Atk = ['special', 'punch', 'kick', 'fwd_punch', 'fwd_kick', 'jump_punch', 'jump_kick', 'throw'].includes(this.p2.state);
    const p1OnTop = this.p1.y < this.p2.y - 12 || (this.p2.y >= this.p1.y - 12 && p1Atk && !p2Atk);
    if (p1OnTop) {
      drawFighter(ctx, this.p2, this.headImages, this.elapsed, this.stage.floorY);
      drawFighter(ctx, this.p1, this.headImages, this.elapsed, this.stage.floorY);
    } else {
      drawFighter(ctx, this.p1, this.headImages, this.elapsed, this.stage.floorY);
      drawFighter(ctx, this.p2, this.headImages, this.elapsed, this.stage.floorY);
    }

    // 3. Projectiles & Differentiated Particles
    for (const proj of this.projectiles) drawProjectile(ctx, proj, this.elapsed);
    for (const pt of this.particles) drawParticle(ctx, pt);

    // 3b. True Foreground Stage Z-Layer (drawn IN FRONT of fighters for 3D depth parallax!)
    drawStageForeground(ctx, this.stage.id, this.elapsed, camX, {
      impactPulse: this.impactPulse,
      koPulse: this.koPulse,
      accentColor: this.superCutIn?.color || null,
    });

    // 4. Comic Speech Bubbles
    this._drawSpeechBubble(ctx, this.p1);
    this._drawSpeechBubble(ctx, this.p2);

    // 4b. Dojo / Debug Hitbox Overlay
    if (this.showHitboxes) {
      this._drawDebugHitboxes(ctx);
    }

    ctx.restore();

    // 4c. Cinematic Super Cut-In Portrait Banner!
    if (this.superCutIn && this.superCutIn.timer > 0) {
      this._drawSuperCutIn(ctx, this.superCutIn);
    }

    // 5. Arcade HUD (Delayed Red & Grey Health Bars, Guard Gauge, Super/EX Meter, Combos, Tactical Callouts)
    this._drawHUD(ctx);

    // 5b. Live SF6-style Frame Data Bar in Dojo mode!
    if (this.mode === 'dojo' && this.showHitboxes) {
      this._drawDojoFrameDataBar(ctx);
    }

    // 6. Round / KO Elastic Center Banner
    if (this.bannerText) {
      this._drawBanner(ctx);
    }

    // 7. Online Guest Pause Notification Overlay when Host (J1) pauses match!
    if (this.isNetClient && this.remoteHostPaused) {
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(W * 0.5 - 210, H * 0.5 - 48, 420, 96, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.font = '900 22px "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⏸ COMBATE EN PAUSA', W * 0.5, H * 0.5 - 8);
      ctx.fillStyle = '#bae6fd';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('Esperando a que el Anfitrión (J1) reanude la partida...', W * 0.5, H * 0.5 + 22);
      ctx.restore();
    }
  }

  _drawMangaSpeedlines(ctx, cx, cy, color, intensity) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.65, intensity * 0.55);
    ctx.strokeStyle = color || '#facc15';
    ctx.lineWidth = 3;
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + this.elapsed * 3.5;
      const r1 = 110 + (i % 3) * 45;
      const r2 = 620;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawSuperCutIn(ctx, cut) {
    const p = 1 - cut.timer / Math.max(0.01, cut.maxTimer);
    const slide = p < 0.18 ? p / 0.18 : p > 0.82 ? (1 - p) / 0.18 : 1;
    const isLeft = cut.fighter.playerIndex === 1;
    const bandY = 178;
    const bandH = 104;

    ctx.save();
    ctx.globalAlpha = Math.min(1, slide * 1.15);
    const shiftX = (1 - slide) * (isLeft ? -340 : 340);
    ctx.translate(shiftX, 0);

    // Dramatic diagonal slashed banner
    const grad = ctx.createLinearGradient(0, bandY, W, bandY + bandH);
    grad.addColorStop(0, cut.isCritical ? 'rgba(153, 27, 27, 0.94)' : 'rgba(15, 23, 42, 0.94)');
    grad.addColorStop(0.5, cut.color || '#facc15');
    grad.addColorStop(1, 'rgba(2, 6, 23, 0.92)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, bandY, W, bandH);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, bandY);
    ctx.lineTo(W, bandY);
    ctx.moveTo(0, bandY + bandH);
    ctx.lineTo(W, bandY + bandH);
    ctx.stroke();

    // Fighter Portrait inside Cut-In
    const head = this.headImages[cut.fighter.config.id];
    const portX = isLeft ? 64 : W - 160;
    ctx.fillStyle = '#09090b';
    ctx.fillRect(portX - 4, bandY + 6, 96, 92);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3;
    ctx.strokeRect(portX - 4, bandY + 6, 96, 92);
    if (head && head.complete && head.naturalWidth > 0) {
      ctx.drawImage(head, portX, bandY + 10, 88, 84);
    }

    // Super Name Typography
    ctx.textAlign = isLeft ? 'left' : 'right';
    const textX = isLeft ? 182 : W - 182;
    ctx.font = '900 16px "Arial Black", sans-serif';
    ctx.fillStyle = '#fef08a';
    ctx.fillText(cut.fighter.config.name, textX, bandY + 38);

    ctx.font = 'italic 900 32px "Arial Black", Impact, sans-serif';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 7;
    ctx.strokeText(cut.name, textX, bandY + 78);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(cut.name, textX, bandY + 78);
    ctx.restore();
  }

  _drawDojoFrameDataBar(ctx) {
    // 1. Live SF6-Style Scrolling Input History Column (left edge)
    if (this.p1InputHistory && this.p1InputHistory.length > 0) {
      ctx.save();
      const ix = 14;
      const iy = 186;
      const iw = 114;
      const rows = Math.min(10, this.p1InputHistory.length);
      const ih = rows * 19 + 24;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.84)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(ix, iy, iw, ih, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 9.5px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('INPUT HISTORY', ix + 8, iy + 14);

      for (let i = 0; i < rows; i++) {
        const entry = this.p1InputHistory[i];
        const ry = iy + 30 + i * 18;
        ctx.fillStyle = i === 0 ? '#fef08a' : '#cbd5e1';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`${entry.dir} ${entry.btns || ''}`, ix + 8, ry);
        ctx.fillStyle = '#64748b';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${entry.frames}f`, ix + iw - 7, ry);
      }
      ctx.restore();
    }

    // 2. Bottom Timeline Frame Data Bar
    const info = this.p1.lastFrameInfo;
    const barW = 468;
    const bx = W * 0.5 - barW * 0.5;
    const by = H - 56;
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, 44, 8);
    ctx.fill();
    ctx.stroke();

    if (!info) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('FRAME DATA EN VIVO: golpea al rival para ver Startup / Activos / Recovery / Ventaja', W * 0.5, by + 26);
      ctx.restore();
      return;
    }

    const total = Math.max(1, info.startup + info.active + info.recovery);
    const cellW = Math.min(11, (barW - 24) / total);
    const cx = bx + 12;
    const segY = by + 24;
    for (let i = 0; i < total; i++) {
      ctx.fillStyle = i < info.startup ? '#22d3ee' : i < info.startup + info.active ? '#ef4444' : '#3b82f6';
      ctx.fillRect(cx + i * cellW, segY, Math.max(2, cellW - 1.5), 11);
    }

    const heightMap = { mid: 'MEDIO', low: 'BAJO', overhead: 'OVERHEAD', agarre: 'AGARRE' };
    const hTag = heightMap[info.height] || 'MEDIO';

    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`${info.move.toUpperCase()} [${hTag}] S:${info.startup}f A:${info.active}f R:${info.recovery}f`, bx + 12, by + 16);

    ctx.textAlign = 'right';
    const advStr = info.adv >= 0 ? `+${info.adv}f` : `${info.adv}f`;
    ctx.fillStyle = info.adv >= 0 ? '#4ade80' : '#f87171';
    ctx.fillText(`VENTAJA: ${advStr} (${info.status.toUpperCase()})`, bx + barW - 12, by + 16);
    ctx.restore();
  }

  /**
   * Renders hurtboxes (green), normal/special/throw/projectile hitboxes (red/cyan/purple),
   * floor line (yellow), and foot anchors (cyan) while Dojo hitbox debug mode is enabled.
   */
  _drawDebugHitboxes(ctx) {
    ctx.save();
    const floorY = this.stage.floorY;

    // Stage floor line
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.88)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(0, floorY);
    ctx.lineTo(W, floorY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = '#facc15';
    ctx.textAlign = 'left';
    ctx.fillText(`SUELO Y=${floorY} (${this.stage.name}) · x${this.dojoTimeScale.toFixed(1)}`, 14, floorY - 6);

    // Projectile hitboxes (orange/magenta)
    for (const p of this.projectiles) {
      const b = this._getProjectileBounds(p);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.24)';
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2;
      ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      ctx.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
    }

    for (const f of [this.p1, this.p2]) {
      const hurt = getFighterHurtbox(f);
      ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 2;
      ctx.fillRect(hurt.x1, hurt.y1, hurt.x2 - hurt.x1, hurt.y2 - hurt.y1);
      ctx.strokeRect(hurt.x1, hurt.y1, hurt.x2 - hurt.x1, hurt.y2 - hurt.y1);

      let atk = getNormalAttackHitbox(f) || getAntiAirHitbox(f);
      let boxColor = '#ef4444';
      let fillColor = 'rgba(239, 68, 68, 0.32)';
      if (!atk) {
        const reach = 108 * (f.config.physics.bodyScale || 1);
        if (f.state === 'spin_kick') {
          atk = { x1: f.facing === 1 ? f.x - 16 : f.x - reach, x2: f.facing === 1 ? f.x + reach : f.x + 16, y1: f.y - 168, y2: f.y - 24, spec: { activeStart: 0.15, activeEnd: 0.85 } };
        } else if (f.state === 'tactical_slide') {
          atk = { x1: f.facing === 1 ? f.x - 10 : f.x - 116, x2: f.facing === 1 ? f.x + 116 : f.x + 10, y1: f.y - 64, y2: f.y, spec: { activeStart: 0.16, activeEnd: 0.68 } };
        } else if (f.state === 'air_divekick') {
          atk = { x1: f.facing === 1 ? f.x - 12 : f.x - 102, x2: f.facing === 1 ? f.x + 102 : f.x + 12, y1: f.y - 118, y2: f.y + 8, spec: { activeStart: 0.05, activeEnd: 0.90 } };
        } else if (f.state === 'throw' || f.state === 'command_grab') {
          const gr = f.state === 'command_grab' ? 110 : 96;
          atk = { x1: f.facing === 1 ? f.x : f.x - gr, x2: f.facing === 1 ? f.x + gr : f.x, y1: f.y - 170, y2: f.y - 20, spec: { activeStart: 0.18, activeEnd: 0.55 } };
          boxColor = '#c084fc';
          fillColor = 'rgba(192, 132, 252, 0.30)';
        } else if (f.state === 'special' && (this._isRushSpecial(f) || f._superGrabMode)) {
          atk = { x1: f.facing === 1 ? f.x - 10 : f.x - 112, x2: f.facing === 1 ? f.x + 112 : f.x + 10, y1: f.y - 170, y2: f.y - 20, spec: { activeStart: 0.14, activeEnd: 0.85 } };
        }
      }
      if (atk) {
        const active = f.state === 'anti'
          ? (f.stateProgress >= 0.12 && f.stateProgress <= 0.72)
          : (f.stateProgress >= (atk.spec?.activeStart ?? 0.18) && f.stateProgress <= (atk.spec?.activeEnd ?? 0.60));
        ctx.fillStyle = f.state === 'anti'
          ? (active ? 'rgba(56, 189, 248, 0.34)' : 'rgba(56, 189, 248, 0.16)')
          : (active ? fillColor : 'rgba(245, 158, 11, 0.20)');
        ctx.strokeStyle = f.state === 'anti' ? '#38bdf8' : (active ? boxColor : '#f59e0b');
        ctx.lineWidth = active ? 2.5 : 1.5;
        ctx.fillRect(atk.x1, atk.y1, atk.x2 - atk.x1, atk.y2 - atk.y1);
        ctx.strokeRect(atk.x1, atk.y1, atk.x2 - atk.x1, atk.y2 - atk.y1);
      }

      // Foot anchor crosshair
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(f.x - 10, f.y);
      ctx.lineTo(f.x + 10, f.y);
      ctx.moveTo(f.x, f.y - 10);
      ctx.lineTo(f.x, f.y + 10);
      ctx.stroke();

      // State badge above hurtbox
      const tag = `${f.config.name}: ${f.state} (${Math.round(f.x)},${Math.round(f.y)})`;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      const tw = ctx.measureText(tag).width + 10;
      ctx.fillRect(f.x - tw / 2, hurt.y1 - 20, tw, 16);
      ctx.fillStyle = '#e2e8f0';
      ctx.textAlign = 'center';
      ctx.fillText(tag, f.x, hurt.y1 - 8);
    }
    ctx.restore();
  }

  _drawSpeechBubble(ctx, f) {
    if (!f.speechText || f.speechTimer <= 0) return;
    const text = f.speechText;
    ctx.save();
    ctx.font = 'bold 13px sans-serif';
    const maxW = 240;
    const words = text.split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxW - 22) {
        lines.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);

    const bw = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 24);
    const bh = lines.length * 17 + 16;
    const shift = f.state === 'victory' ? -f.facing * 88 : (f.playerIndex === 1 ? -18 : 18);
    const bx = Math.max(16, Math.min(W - bw - 16, f.x - bw / 2 + shift));
    const minTop = this.mode === 'dojo' ? 166 : 112;
    const by = Math.max(minTop, f.y - (f.state === 'victory' ? 258 : 245) - bh);

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 10);
    ctx.fill();
    ctx.stroke();

    // Tail triangle pointing to speaker
    const tx = Math.max(bx + 16, Math.min(bx + bw - 16, f.x));
    ctx.beginPath();
    ctx.moveTo(tx - 8, by + bh - 1);
    ctx.lineTo(tx + 8, by + bh - 1);
    ctx.lineTo(tx, by + bh + 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    lines.forEach((line, idx) => {
      ctx.fillText(line, bx + bw / 2, by + 20 + idx * 17);
    });
    ctx.restore();
  }

  _drawHUD(ctx) {
    // Health Bars (Street Fighter II Style: Yellow fill over Red damage bar)
    const barW = 360;
    const barH = 22;
    const topY = 22;

    // P1 Bar (drains from left toward center, or right-aligned fill!)
    this._drawHealthBar(ctx, 72, topY, barW, barH, this.p1, true);
    // P2 Bar
    this._drawHealthBar(ctx, W - 72 - barW, topY, barW, barH, this.p2, false);

    // Center Timer Box
    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(W / 2 - 34, 14, 68, 44, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = this.roundTimer <= 15 ? '#ef4444' : '#facc15';
    ctx.font = 'bold 26px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.ceil(this.roundTimer)).padStart(2, '0'), W / 2, 45);

    // Fighter Names & Round Win Stars
    ctx.font = 'bold 15px "Arial Black", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3;

    ctx.textAlign = 'left';
    ctx.strokeText(this.p1.config.name, 74, 64);
    ctx.fillText(this.p1.config.name, 74, 64);

    ctx.textAlign = 'right';
    ctx.strokeText(this.p2.config.name, W - 74, 64);
    ctx.fillText(this.p2.config.name, W - 74, 64);

    // Round Win Dots
    for (let r = 0; r < 2; r++) {
      this._drawWinStar(ctx, W / 2 - 58 - r * 22, 58, r < this.p1Rounds);
      this._drawWinStar(ctx, W / 2 + 58 + r * 22, 58, r < this.p2Rounds);
    }

    // Super / EX Bars + Guard Gauge right beneath names
    this._drawSuperBar(ctx, 74, 72, 195, 10, this.p1, true);
    this._drawSuperBar(ctx, W - 74 - 195, 72, 195, 10, this.p2, false);

    // Guard / Drive Gauge (segmented teal bar, turns red warning < 25%)
    this._drawGuardBar(ctx, 276, 73, 96, 7, this.p1, true);
    this._drawGuardBar(ctx, W - 276 - 96, 73, 96, 7, this.p2, false);

    // Dynamic Elastic Combo Counter (Hits + Total Damage + Scaling %)
    for (const [f, isLeft] of [[this.p1, true], [this.p2, false]]) {
      const hits = f.comboCount >= 2 ? f.comboCount : (f.comboHudTimer > 0 && f.comboHudCount >= 2 ? f.comboHudCount : 0);
      if (hits >= 2) {
        const dmg = f.comboCount >= 2 ? f.comboDamage : f.comboHudDamage;
        const scPct = Math.round((f.comboCount >= 2 ? f.comboScale : f.comboHudScale) * 100);
        const pop = f.comboPopTimer > 0 ? 1 + (f.comboPopTimer / 0.22) * 0.28 : 1;
        const cx = isLeft ? 40 : W - 40;
        ctx.save();
        ctx.translate(cx, 128);
        ctx.scale(pop, pop);
        ctx.textAlign = isLeft ? 'left' : 'right';
        ctx.font = 'italic 900 28px "Arial Black", Impact, sans-serif';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 6;
        const title = `${hits} HITS!`;
        ctx.strokeText(title, 0, 0);
        ctx.fillStyle = isLeft ? '#38bdf8' : '#fb923c';
        ctx.fillText(title, 0, 0);

        ctx.font = 'bold 12px "Courier New", monospace';
        ctx.lineWidth = 3.5;
        const sub = `${dmg} DMG · ESCALA ${scPct}%`;
        ctx.strokeText(sub, 0, 17);
        ctx.fillStyle = '#fef08a';
        ctx.fillText(sub, 0, 17);
        ctx.restore();
      }
    }

    // Side Tactical Callout Stack (COUNTER, PUNISH COUNTER, PERFECT PARRY, THROW TECH, FIRST ATTACK, REVERSAL, EX, GUARD CRUSH!)
    let leftY = 168;
    let rightY = 168;
    for (const c of this.tacticalCallouts) {
      const p = 1 - c.life / Math.max(0.01, c.maxLife);
      const slideIn = Math.min(1, p / 0.14);
      const fadeOut = c.life < 0.28 ? c.life / 0.28 : 1;
      const isLeft = c.side === 1;
      const xBase = isLeft ? 22 - (1 - slideIn) * 80 : W - 22 + (1 - slideIn) * 80;
      const yPos = isLeft ? leftY : rightY;
      if (isLeft) leftY += 34;
      else rightY += 34;

      ctx.save();
      ctx.globalAlpha = Math.max(0, fadeOut);
      ctx.textAlign = isLeft ? 'left' : 'right';
      ctx.font = 'italic 900 17px "Arial Black", sans-serif';
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 5;
      ctx.strokeText(c.text, xBase, yPos);
      ctx.fillStyle = c.color || '#facc15';
      ctx.fillText(c.text, xBase, yPos);
      if (c.sub) {
        ctx.font = 'bold 10px sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeText(c.sub, xBase, yPos + 13);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(c.sub, xBase, yPos + 13);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  _drawHealthBar(ctx, x, y, w, h, fighter, isLeft) {
    const pct = Math.max(0, fighter.hp / fighter.maxHp);
    const dispPct = Math.max(pct, Math.min(1, (fighter.displayHp ?? fighter.hp) / fighter.maxHp));
    const greyPct = Math.min(1 - pct, Math.max(0, (fighter.greyHp || 0) / fighter.maxHp));
    const head = this.headImages[fighter.config.id];
    const danger = pct <= 0.25 && pct > 0;
    const jx = fighter.barShake > 0 ? (Math.random() - 0.5) * fighter.barShake : 0;
    const jy = fighter.barShake > 0 ? (Math.random() - 0.5) * fighter.barShake * 0.6 : 0;

    ctx.save();
    ctx.translate(jx, jy);

    // Mini portrait icon beside bar (pulses red in Critical Art Danger zone <= 25%!)
    const iconX = isLeft ? 18 : W - 64;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(iconX, y - 4, 46, 46);
    const dangerPulse = danger ? 0.55 + 0.45 * Math.sin(this.elapsed * 16) : 1;
    ctx.strokeStyle = danger ? `rgba(239, 68, 68, ${dangerPulse})` : (isLeft ? '#38bdf8' : '#ef4444');
    ctx.lineWidth = danger ? 3.5 : 2.5;
    ctx.strokeRect(iconX, y - 4, 46, 46);
    if (head && head.complete && head.naturalWidth > 0) {
      ctx.drawImage(head, iconX + 3, y - 1, 40, 40);
    }

    // Dark depleted background
    ctx.fillStyle = '#450a0a';
    ctx.fillRect(x, y, w, h);

    // Delayed Red Damage Trail (drains smoothly after combo!)
    if (dispPct > pct) {
      const dispW = w * dispPct;
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(isLeft ? x + (w - dispW) : x, y, dispW, h);
    }

    // Recoverable Grey Health segment
    if (greyPct > 0.005) {
      const totalWithGrey = Math.min(1, pct + greyPct);
      const greyW = w * totalWithGrey;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(isLeft ? x + (w - greyW) : x, y, greyW, h);
    }

    // Active Yellow / Critical Orange-Red Health fill
    const fillW = w * pct;
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    if (pct > 0.25) {
      grad.addColorStop(0, '#fef08a');
      grad.addColorStop(1, '#eab308');
    } else {
      grad.addColorStop(0, '#fb923c');
      grad.addColorStop(1, '#dc2626');
    }
    ctx.fillStyle = grad;
    if (isLeft) {
      ctx.fillRect(x + (w - fillW), y, fillW, h);
    } else {
      ctx.fillRect(x, y, fillW, h);
    }

    // Gloss highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(x, y, w, h * 0.35);

    ctx.strokeStyle = danger ? (Math.sin(this.elapsed * 18) > 0 ? '#ef4444' : '#fef08a') : '#ffffff';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  _drawGuardBar(ctx, x, y, w, h, fighter, isLeft) {
    const pct = Math.max(0, Math.min(1, (fighter.guardMeter ?? 100) / 100));
    const lowGuard = pct < 0.28;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(x, y, w, h);
    const fw = w * pct;
    ctx.fillStyle = lowGuard ? (Math.sin(this.elapsed * 20) > 0 ? '#ef4444' : '#f97316') : '#2dd4bf';
    ctx.fillRect(isLeft ? x : x + w - fw, y, fw, h);
    ctx.strokeStyle = lowGuard ? '#ef4444' : '#475569';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, w, h);
  }

  _drawSuperBar(ctx, x, y, w, h, fighter, isLeft) {
    const pct = Math.max(0, Math.min(1, fighter.superMeter / 100));
    const ready = pct >= 1;
    const exReady = pct >= 0.5 && !ready;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(x, y, w, h);

    const pulse = ready ? 0.72 + 0.28 * Math.sin(this.elapsed * 18) : 1;
    ctx.fillStyle = ready ? `rgba(251, 146, 60, ${pulse})` : exReady ? '#facc15' : '#f97316';
    const fw = w * pct;
    ctx.fillRect(isLeft ? x : x + w - fw, y, fw, h);

    // 50% EX notch divider
    ctx.fillStyle = '#09090b';
    ctx.fillRect(x + w * 0.5 - 1, y, 2, h);

    ctx.strokeStyle = ready ? '#facc15' : exReady ? '#fde047' : '#64748b';
    ctx.lineWidth = ready ? 2 : 1.5;
    ctx.strokeRect(x, y, w, h);

    if (ready) {
      ctx.font = 'bold 10px sans-serif';
      ctx.fillStyle = fighter.hp <= 25 ? '#ef4444' : '#facc15';
      ctx.textAlign = isLeft ? 'left' : 'right';
      ctx.fillText(fighter.hp <= 25 ? '🔥 ¡CRITICAL ART LISTO!' : '🔥 ¡SÚPER LISTO!', isLeft ? x : x + w, y + 22);
    } else if (exReady) {
      ctx.font = 'bold 9.5px sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.textAlign = isLeft ? 'left' : 'right';
      ctx.fillText('⚡ EX LISTO (50%)', isLeft ? x : x + w, y + 21);
    }
  }

  _drawWinStar(ctx, x, y, won) {
    ctx.fillStyle = won ? '#facc15' : '#1e293b';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  _drawBanner(ctx) {
    ctx.save();
    // Elastic arcade slam-in animation!
    const t = Math.min(1, (this.bannerTimer || 0) / 0.22);
    const scale = t < 1 ? 1.55 - 0.55 * (1 - Math.pow(1 - t, 3)) : 1.0 + Math.sin(this.elapsed * 8) * 0.02;
    const isKO = this.bannerText.includes('K.O') || this.bannerText.includes('PERFECT');

    if (isKO) {
      // Dramatic radial KO starburst behind banner
      ctx.save();
      ctx.translate(W / 2, 134);
      ctx.globalAlpha = 0.25 + 0.1 * Math.sin(this.elapsed * 14);
      ctx.fillStyle = this.bannerColor;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + this.elapsed * 0.8;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 320, Math.sin(a) * 110);
        ctx.lineTo(Math.cos(a + 0.14) * 320, Math.sin(a + 0.14) * 110);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.translate(W / 2, 140);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.font = 'italic 900 58px "Arial Black", Impact, sans-serif';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 10;
    ctx.strokeText(this.bannerText, 0, 0);
    ctx.fillStyle = this.bannerColor;
    ctx.fillText(this.bannerText, 0, 0);

    if (this.bannerSub) {
      ctx.font = 'bold 20px "Arial Black", sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeText(this.bannerSub, 0, 34);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(this.bannerSub, 0, 34);
    }
    ctx.restore();
  }
}
