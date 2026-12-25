/**
 * IA Táctica Adaptativa para el rival CPU (sin trampas de input-reading en frame 1).
 * Utiliza especiales normales, versiones EX, Patada Remolino, Antiaéreos, Agarres/Tech,
 * Dash/Backdash, mezcla Alto/Bajo/Overhead, bloqueo correcto y encadenamiento de combos.
 */

const RUSH_SPECIALS = new Set(['shoryuken', 'tornado_spin', 'pallet_charge', 'boxing_glove']);
const LOW_ATTACK_STATES = new Set(['crouch_kick', 'tactical_slide']);
const OVERHEAD_STATES = new Set(['jump_punch', 'jump_kick', 'fwd_punch', 'air_divekick']);

export class FighterAI {
  constructor(difficulty = 'normal', stageProgress = 1.0) {
    this.difficulty = difficulty; // 'easy' | 'normal' | 'hard'
    this.stageProgress = typeof stageProgress === 'number' ? Math.max(0, Math.min(1, stageProgress)) : 1.0;
    this.thinkTimer = 0;
    this.comboStep = 0;
    this.comboTimer = 0;
    this.currentIntent = this._emptyIntent();
  }

  getEffectiveDifficultyMultiplier() {
    const p = this.stageProgress;
    // Progressive scaling from fight 1 (p = 0) up to Final Boss (p = 1) in Easy, Normal, and Hard
    if (this.difficulty === 'easy') {
      return 0.14 + 0.30 * p; // Fight 1: 0.14 -> Boss: 0.44
    }
    if (this.difficulty === 'hard') {
      return 0.36 + 0.64 * p; // Fight 1: 0.36 -> Boss: 1.00
    }
    // normal
    return 0.22 + 0.52 * p; // Fight 1: 0.22 -> Boss: 0.74
  }

  _emptyIntent() {
    return {
      left: false,
      right: false,
      up: false,
      down: false,
      punch: false,
      kick: false,
      special: false,
      anti: false,
      block: false,
      throwBtn: false,
      normalSpecial: false,
      exSpecial: false,
      spinKick: false,
      dashDir: 0,
    };
  }

  update(dt, aiFighter, playerFighter, projectiles) {
    this.thinkTimer -= dt;
    if (this.comboTimer > 0) this.comboTimer -= dt;

    // Clear one-shot edge triggers between decision ticks
    const out = {
      ...this.currentIntent,
      punch: false,
      kick: false,
      special: false,
      anti: false,
      up: false,
      throwBtn: false,
      normalSpecial: false,
      exSpecial: false,
      spinKick: false,
      dashDir: 0,
    };

    const dx = playerFighter.x - aiFighter.x;
    const dist = Math.abs(dx);
    const towardLeft = dx < 0;
    const diffMult = this.getEffectiveDifficultyMultiplier();
    // Human-like visual reaction threshold (seconds the opponent's attack has been visible)
    const reactionThreshold = 0.28 - 0.19 * diffMult;

    // 1. Combo follow-up cancel window: if AI just connected a normal close up, chain/cancel cleanly!
    if (
      aiFighter.attackDidHit &&
      ['punch', 'crouch_punch', 'kick', 'fwd_punch'].includes(aiFighter.state) &&
      dist < 138 &&
      this.comboTimer <= 0
    ) {
      const cancelChance = 0.58 * diffMult * diffMult;
      if (Math.random() < cancelChance) {
        this.comboTimer = 0.28;
        const follow = this._emptyIntent();
        if (aiFighter.superMeter >= 100 && Math.random() < 0.55 * diffMult) {
          follow.special = true;
          return follow;
        }
        if (aiFighter.superMeter >= 50 && aiFighter.specialCooldown <= 0 && Math.random() < 0.45 * diffMult) {
          follow.exSpecial = true;
          return follow;
        }
        if (['punch', 'crouch_punch'].includes(aiFighter.state) && Math.random() < 0.55) {
          follow.kick = true;
          if (Math.random() < 0.45) follow.down = true;
          return follow;
        }
        if (aiFighter.specialCooldown <= 0) {
          follow.normalSpecial = true;
          return follow;
        }
      }
    }

    // 2. Wakeup back-roll escape when knocked down near corner
    if (aiFighter.state === 'knockdown') {
      const nearCorner = aiFighter.x < 170 || aiFighter.x > 790;
      if (nearCorner && Math.random() < 0.5 * diffMult) {
        out.left = !towardLeft;
        out.right = towardLeft;
      }
      return out;
    }

    // 3. Throw tech attempt: strictly rolls ONCE per grab entry during the 9f post-contact window!
    if (aiFighter.state === 'grabbed' && aiFighter.throwTargetTechWindow > 0) {
      if (!this._inGrabHandled) {
        this._inGrabHandled = true;
        this._willTechGrab = Math.random() < 0.08 * diffMult;
      }
      if (this._willTechGrab && aiFighter.throwTargetTechWindow <= 0.11) {
        this._willTechGrab = false;
        const tech = this._emptyIntent();
        tech.throwBtn = true;
        return tech;
      }
      return out;
    } else {
      this._inGrabHandled = false;
      this._willTechGrab = false;
    }

    // 4. Corner Guard Reversal escape when pressured in blockstun with low guard meter!
    if (aiFighter.blockStunTimer > 0 && aiFighter.superMeter >= 25 && dist < 145) {
      if (!this._blockStunChecked) {
        this._blockStunChecked = true;
        const cornered = aiFighter.x < 175 || aiFighter.x > 785;
        const lowGuard = (aiFighter.guardMeter ?? 100) < 42;
        if ((cornered || lowGuard) && Math.random() < 0.34 * diffMult) {
          const rev = this._emptyIntent();
          rev.block = true;
          rev.punch = true;
          return rev;
        }
      }
    } else {
      this._blockStunChecked = false;
    }

    if (this.thinkTimer <= 0) {
      this.thinkTimer = 0.44 - 0.33 * diffMult;
      this.currentIntent = this._emptyIntent();

      const canNormalSpecial = aiFighter.specialCooldown <= 0;
      const canEx = aiFighter.specialCooldown <= 0 && aiFighter.superMeter >= 50;
      const canSuper = aiFighter.specialCooldown <= 0 && aiFighter.superMeter >= 100;
      const spType = aiFighter.config.special.type;
      const isRush = RUSH_SPECIALS.has(spType);
      const oppAirborne =
        playerFighter.y < aiFighter.y - 26 || ['jump', 'jump_punch', 'jump_kick'].includes(playerFighter.state);

      // Punish whiffed/recovering opponent!
      const oppRecovering =
        ['throw_whiff', 'guard_crush', 'anti'].includes(playerFighter.state) ||
        (['kick', 'crouch_kick', 'fwd_punch', 'fwd_kick', 'special'].includes(playerFighter.state) &&
          playerFighter.stateProgress > 0.55 &&
          !playerFighter.attackDidHit);
      if (oppRecovering && dist < 155 && Math.random() < 0.65 * diffMult) {
        if (canSuper && dist < 145 && Math.random() < 0.45 * diffMult) {
          this.currentIntent.special = true;
        } else if (dist < 105) {
          this.currentIntent.punch = true;
        } else {
          this.currentIntent.kick = true;
        }
        return this.currentIntent;
      }

      // Anti-air against visible jump-in
      if (oppAirborne && dist < 142 && Math.random() < 0.48 * diffMult) {
        if (canEx && Math.random() < 0.30 * diffMult) {
          this.currentIntent.exSpecial = spType === 'shoryuken';
          this.currentIntent.anti = spType !== 'shoryuken';
        } else {
          this.currentIntent.anti = true;
        }
        return this.currentIntent;
      }

      // Armed floor trap awareness (Perilla's electric cable mine -> jump over or crouch-block!)
      const nearbyTrap = projectiles.find(
        (p) => p.owner !== aiFighter.playerIndex && p.trapArmed && Math.abs(p.x - aiFighter.x) < 115
      );
      if (nearbyTrap && Math.random() < 0.72 * diffMult) {
        if (Math.random() < 0.58) {
          this.currentIntent.up = true;
          this.currentIntent.left = towardLeft;
          this.currentIntent.right = !towardLeft;
        } else {
          this.currentIntent.block = true;
          this.currentIntent.down = true;
        }
        return this.currentIntent;
      }

      // Incoming projectile defense / jump / clash
      const incomingProj = projectiles.find(
        (p) =>
          p.owner !== aiFighter.playerIndex &&
          !p.trapArmed &&
          Math.abs(p.x - aiFighter.x) < 205 &&
          Math.sign(p.vx || (aiFighter.x - p.x)) === Math.sign(aiFighter.x - p.x)
      );
      if (incomingProj && Math.random() < 0.72 * diffMult) {
        const isLowProj = incomingProj.kind === 'ground_wave' || incomingProj.kind === 'floor_pallet';
        if (canEx && !isRush && Math.random() < 0.28 * diffMult) {
          this.currentIntent.exSpecial = true;
        } else if (canNormalSpecial && !isRush && Math.random() < 0.25 * diffMult) {
          this.currentIntent.normalSpecial = true;
        } else if (Math.random() < 0.45 && dist > 165) {
          this.currentIntent.up = true;
          this.currentIntent.left = towardLeft;
          this.currentIntent.right = !towardLeft;
        } else {
          this.currentIntent.block = true;
          this.currentIntent.down = isLowProj;
        }
        return this.currentIntent;
      }

      // Guarding against visible nearby attacks (respects High/Low/Overhead & human reaction delay)
      const playerAttacking = [
        'punch', 'kick', 'crouch_punch', 'crouch_kick', 'fwd_punch', 'fwd_kick',
        'jump_punch', 'jump_kick', 'special', 'spin_kick',
      ].includes(playerFighter.state);
      if (
        playerAttacking &&
        playerFighter.stateTimer >= reactionThreshold &&
        dist < 150 &&
        Math.random() < 0.68 * diffMult
      ) {
        if (playerFighter.state === 'special' && canSuper && Math.random() < 0.22 * diffMult) {
          this.currentIntent.special = true;
          return this.currentIntent;
        }
        this.currentIntent.block = true;
        // Stand block overheads, crouch block sweeps, slight human imperfection on Easy/Normal
        if (LOW_ATTACK_STATES.has(playerFighter.state)) {
          this.currentIntent.down = Math.random() < (0.48 + 0.42 * diffMult);
        } else if (OVERHEAD_STATES.has(playerFighter.state)) {
          this.currentIntent.down = Math.random() > (0.55 + 0.35 * diffMult);
        } else {
          this.currentIntent.down = Math.random() < 0.35;
        }
        return this.currentIntent;
      }

      // --- Offense & Neutral by distance (scaled progressively by diffMult) ---
      const aggression = 0.22 + 0.78 * diffMult;
      if (dist < 98) {
        if (Math.random() > aggression) {
          // Early-stage breather: hold neutral, slight step back, or light guard
          if (Math.random() < 0.38) {
            this.currentIntent.left = !towardLeft;
            this.currentIntent.right = towardLeft;
          } else if (Math.random() < 0.32 * diffMult) {
            this.currentIntent.block = true;
          }
          return this.currentIntent;
        }
        const roll = Math.random();
        if (roll < 0.22 * diffMult && ['block', 'crouch_block'].includes(playerFighter.state)) {
          // Beat turtle guard with Throw or Overhead!
          if (Math.random() < 0.58) {
            this.currentIntent.throwBtn = true;
          } else {
            this.currentIntent.left = towardLeft;
            this.currentIntent.right = !towardLeft;
            this.currentIntent.punch = true; // Command Overhead!
          }
        } else if (roll < 0.36) {
          this.currentIntent.punch = true;
          if (Math.random() < 0.4 * diffMult) this.currentIntent.down = true;
        } else if (roll < 0.58) {
          this.currentIntent.kick = true;
          if (Math.random() < 0.42 * diffMult) this.currentIntent.down = true;
        } else if (roll < 0.58 + 0.12 * diffMult && canSuper) {
          this.currentIntent.special = true;
        } else if (roll < 0.58 + 0.22 * diffMult && canNormalSpecial) {
          this.currentIntent.normalSpecial = true;
        } else if (roll < 0.87) {
          // Backdash or guard reset
          if (Math.random() < 0.42 * diffMult) {
            this.currentIntent.dashDir = -aiFighter.facing;
          } else if (Math.random() < 0.65 * diffMult) {
            this.currentIntent.block = true;
          }
        } else {
          this.currentIntent.left = !towardLeft;
          this.currentIntent.right = towardLeft;
        }
      } else if (dist < 255) {
        if (Math.random() > aggression) {
          // Early-stage neutral spacing instead of non-stop attacks
          if (Math.random() < 0.48) {
            this.currentIntent.left = towardLeft;
            this.currentIntent.right = !towardLeft;
          } else if (Math.random() < 0.25) {
            this.currentIntent.left = !towardLeft;
            this.currentIntent.right = towardLeft;
          }
          return this.currentIntent;
        }
        const roll = Math.random();
        if (roll < 0.14 * diffMult && canSuper && (isRush || dist < 210)) {
          this.currentIntent.special = true;
        } else if (roll < 0.26 * diffMult && canEx && Math.random() < 0.5 * diffMult) {
          this.currentIntent.exSpecial = true;
        } else if (roll < (isRush ? 0.44 : 0.36) * diffMult && canNormalSpecial) {
          this.currentIntent.normalSpecial = true;
        } else if (roll < 0.48 * diffMult && Math.random() < 0.35 * diffMult) {
          this.currentIntent.spinKick = true;
        } else if (roll < 0.62 && dist < 148) {
          // Advancing kick or footsie poke
          this.currentIntent.left = towardLeft;
          this.currentIntent.right = !towardLeft;
          this.currentIntent.kick = true;
        } else if (roll < 0.78) {
          // Forward dash burst or walk in
          if (Math.random() < 0.32 * diffMult) {
            this.currentIntent.dashDir = aiFighter.facing;
          } else {
            this.currentIntent.left = towardLeft;
            this.currentIntent.right = !towardLeft;
            if (Math.random() < 0.16 * diffMult) {
              this.currentIntent.up = true;
              this.currentIntent.kick = Math.random() < 0.65 * diffMult;
            }
          }
        } else {
          // Footsies micro-spacing
          this.currentIntent.left = !towardLeft && Math.random() < 0.55;
          this.currentIntent.right = towardLeft && Math.random() < 0.55;
        }
      } else {
        // Far range (> 255 px)
        if (!isRush && canNormalSpecial && Math.random() < 0.52 * diffMult) {
          if (canEx && Math.random() < 0.28 * diffMult) {
            this.currentIntent.exSpecial = true;
          } else {
            this.currentIntent.normalSpecial = true;
          }
        } else if (isRush && canNormalSpecial && Math.random() < 0.30 * diffMult) {
          this.currentIntent.normalSpecial = true;
        } else if (Math.random() < 0.32 * diffMult) {
          this.currentIntent.dashDir = aiFighter.facing;
        } else if (Math.random() < 0.55 + 0.45 * diffMult) {
          this.currentIntent.left = towardLeft;
          this.currentIntent.right = !towardLeft;
          if (Math.random() < 0.12 * diffMult) this.currentIntent.up = true;
        }
      }

      return this.currentIntent;
    }

    // Hold movement/block posture smoothly between decision ticks
    out.left = this.currentIntent.left;
    out.right = this.currentIntent.right;
    out.down = this.currentIntent.down;
    out.block = this.currentIntent.block;
    return out;
  }
}
