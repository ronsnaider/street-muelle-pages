/**
 * Gestor unificado de controles Tactiles Multi-Touch (D-pad 8 direcciones + deslizamiento),
 * Teclado personalizable (1P/2P) y Mandos Bluetooth / Gamepad.
 */

const DEFAULT_P1_BINDINGS = {
  punch: ['KeyF', 'KeyJ', 'KeyZ'],
  kick: ['KeyG', 'KeyK', 'KeyX'],
  heavyPunch: ['KeyQ', 'KeyY'],
  heavyKick: ['KeyE'],
  diveKick: ['KeyB'],
  special: ['KeyH', 'KeyC', 'Space'],
  anti: ['KeyL', 'KeyI'],
  block: ['KeyR', 'KeyU', 'ShiftLeft'],
  throwBtn: ['KeyT', 'KeyV'],
};

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.mode = 'free'; // 'arcade' | 'free' | '2p'
    this.touchState = {
      p1: { left: false, right: false, up: false, down: false, punch: false, kick: false, heavyPunch: false, heavyKick: false, diveKick: false, special: false, anti: false, block: false, throwBtn: false, superJump: false },
      p2: { left: false, right: false, up: false, down: false, punch: false, kick: false, heavyPunch: false, heavyKick: false, diveKick: false, special: false, anti: false, block: false, throwBtn: false, superJump: false },
    };
    this.customBindings = this._loadBindings();
    this._rebindingCallback = null;
    this._touchResetters = [];

    this._onKeyDown = (e) => {
      if (this._rebindingCallback) {
        e.preventDefault();
        e.stopPropagation();
        const cb = this._rebindingCallback;
        this._rebindingCallback = null;
        if (e.code !== 'Escape') cb(e.code);
        else cb(null);
        return;
      }
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.clearTouch();
    });
    // iOS Safari / WebKit failsafe: if zero fingers remain on the glass, no virtual stick or button can stay stuck
    const onZeroTouches = (e) => {
      if (e.touches && e.touches.length === 0) {
        this.clearTouch();
      }
    };
    window.addEventListener('touchend', onZeroTouches, { passive: true });
    window.addEventListener('touchcancel', onZeroTouches, { passive: true });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.keys.clear();
          this.clearTouch();
        }
      });
    }
  }

  _loadBindings() {
    const base = {};
    for (const [act, codes] of Object.entries(DEFAULT_P1_BINDINGS)) {
      base[act] = [...codes];
    }
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('sg_keybindings');
        if (raw) {
          const parsed = JSON.parse(raw);
          for (const act of Object.keys(base)) {
            if (Array.isArray(parsed[act]) && parsed[act].length > 0) {
              base[act] = parsed[act];
            }
          }
        }
      }
    } catch {
      // Ignore storage access errors
    }
    return base;
  }

  _saveBindings() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('sg_keybindings', JSON.stringify(this.customBindings));
      }
    } catch {
      // Ignore storage errors
    }
  }

  getBindings() {
    return this.customBindings;
  }

  setPrimaryBinding(actionOrPlayer, keyCodeOrAction, maybeKeyCode) {
    const action = maybeKeyCode ? keyCodeOrAction : actionOrPlayer;
    const keyCode = maybeKeyCode || keyCodeOrAction;
    if (!this.customBindings[action] || !keyCode) return;
    const rest = this.customBindings[action].filter((c) => c !== keyCode);
    this.customBindings[action] = [keyCode, ...rest.slice(0, 2)];
    this._saveBindings();
  }

  resetBindings() {
    for (const [act, codes] of Object.entries(DEFAULT_P1_BINDINGS)) {
      this.customBindings[act] = [...codes];
    }
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem('sg_keybindings');
    } catch {}
  }

  captureNextKey(cb) {
    this._rebindingCallback = cb;
  }

  setMode(mode) {
    this.mode = mode;
    this.clearTouch();
  }

  clearTouch() {
    for (const p of ['p1', 'p2']) {
      for (const k of Object.keys(this.touchState[p])) {
        this.touchState[p][k] = false;
      }
    }
    for (const fn of this._touchResetters) {
      try { fn(); } catch {}
    }
  }

  bindDpad(el, playerKey, knobEl = null) {
    if (!el) return;
    let originX = 0;
    let originY = 0;
    let maxR = 42;
    let dead = 12;

    const updateFromEvent = (clientX, clientY) => {
      const dx = clientX - originX;
      const dy = clientY - originY;
      const dist = Math.hypot(dx, dy);
      const s = this.touchState[playerKey];

      if (dist < dead) {
        s.left = false;
        s.right = false;
        s.up = false;
        s.down = false;
      } else {
        // True 8-way radial angular sectors (45 deg per direction) for silky QCF/DP/Spin rolls!
        const deg = (Math.atan2(dy, dx) * 180) / Math.PI; // -180..180 (0 = right, 90 = down, -90 = up)
        s.right = deg >= -67.5 && deg <= 67.5;
        s.left = deg <= -112.5 || deg >= 112.5;
        s.down = deg >= 22.5 && deg <= 157.5;
        s.up = deg <= -22.5 && deg >= -157.5;
      }

      if (knobEl) {
        const clamped = Math.min(dist, maxR);
        const ang = Math.atan2(dy, dx);
        const kx = dist > 2 ? Math.cos(ang) * clamped : 0;
        const ky = dist > 2 ? Math.sin(ang) * clamped : 0;
        knobEl.style.transform = `translate(${kx}px, ${ky}px)`;
      }
    };

    const reset = () => {
      const s = this.touchState[playerKey];
      s.left = false;
      s.right = false;
      s.up = false;
      s.down = false;
      if (knobEl) knobEl.style.transform = 'translate(0px, 0px)';
    };

    let activeId = null;

    const fullReset = () => {
      activeId = null;
      reset();
    };
    this._touchResetters.push(fullReset);

    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('selectstart', (e) => e.preventDefault());

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      // Always allow a fresh touch on the D-pad to take over (prevents permanent iOS lock if an old pointerup was dropped)
      if (activeId !== null && activeId !== e.pointerId) {
        try { el.releasePointerCapture(activeId); } catch {}
      }
      activeId = e.pointerId;
      const rect = el.getBoundingClientRect();
      // Gently bias origin toward touch point (floating recentering within 24% radius)
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const bias = rect.width * 0.16;
      originX = cx + Math.max(-bias, Math.min(bias, (e.clientX - cx) * 0.45));
      originY = cy + Math.max(-bias, Math.min(bias, (e.clientY - cy) * 0.45));
      maxR = rect.width * 0.36;
      dead = rect.width * 0.11;
      try { el.setPointerCapture(e.pointerId); } catch {}
      updateFromEvent(e.clientX, e.clientY);
    });

    const onMove = (e) => {
      if (e.pointerId !== activeId) return;
      if (e.cancelable) e.preventDefault();
      updateFromEvent(e.clientX, e.clientY);
    };
    el.addEventListener('pointermove', onMove);
    window.addEventListener('pointermove', onMove, { passive: false });

    const end = (e) => {
      if (activeId === null || e.pointerId !== activeId) return;
      try { el.releasePointerCapture(activeId); } catch {}
      fullReset();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  bindActionButton(el, playerKey, actionName) {
    if (!el) return;
    const heldIds = new Set();
    const sync = () => {
      const active = heldIds.size > 0;
      this.touchState[playerKey][actionName] = active;
      el.classList.toggle('pressed', active);
    };
    this._touchResetters.push(() => {
      if (heldIds.size > 0 || el.classList.contains('pressed')) {
        heldIds.clear();
        sync();
      }
    });
    const press = (e) => {
      e.preventDefault();
      heldIds.add(e.pointerId);
      sync();
    };
    const release = (e) => {
      if (heldIds.delete(e.pointerId)) {
        sync();
      }
    };
    // Supports quick thumb-sliding across adjacent arcade buttons without pointer-capture lock!
    el.addEventListener('pointerdown', press);
    el.addEventListener('pointerenter', (e) => {
      if (e.buttons > 0 || e.pressure > 0) press(e);
    });
    el.addEventListener('pointerleave', release);
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
  }

  _hasAny(codes) {
    for (const c of codes) {
      if (this.keys.has(c)) return true;
    }
    return false;
  }

  getInputs() {
    const k = this.keys;
    const b = this.customBindings;
    const is2p = this.mode === '2p';

    // P1 Keyboard (fully remappable action keys, 100% consistent with Controls Guide!)
    const p1Key = {
      left: k.has('KeyA') || (!is2p && k.has('ArrowLeft')),
      right: k.has('KeyD') || (!is2p && k.has('ArrowRight')),
      up: k.has('KeyW') || (!is2p && k.has('ArrowUp')),
      down: k.has('KeyS') || (!is2p && k.has('ArrowDown')),
      punch: this._hasAny(b.punch),
      kick: this._hasAny(b.kick),
      heavyPunch: this._hasAny(b.heavyPunch || DEFAULT_P1_BINDINGS.heavyPunch),
      heavyKick: this._hasAny(b.heavyKick || DEFAULT_P1_BINDINGS.heavyKick),
      diveKick: this._hasAny(b.diveKick || DEFAULT_P1_BINDINGS.diveKick),
      special: this._hasAny(b.special),
      anti: this._hasAny(b.anti),
      block: this._hasAny(b.block),
      throwBtn: this._hasAny(b.throwBtn),
    };

    // P2 Keyboard
    const p2Key = {
      left: is2p && k.has('ArrowLeft'),
      right: is2p && k.has('ArrowRight'),
      up: is2p && k.has('ArrowUp'),
      down: is2p && k.has('ArrowDown'),
      punch: is2p && (k.has('Numpad1') || k.has('KeyM')),
      kick: is2p && (k.has('Numpad2') || k.has('Comma')),
      heavyPunch: is2p && (k.has('Numpad6') || k.has('KeyP')),
      heavyKick: is2p && (k.has('Numpad7') || k.has('Semicolon')),
      diveKick: is2p && (k.has('Numpad8') || k.has('Quote')),
      special: is2p && (k.has('Numpad3') || k.has('Period')),
      anti: is2p && (k.has('Numpad4') || k.has('KeyO')),
      block: is2p && (k.has('Numpad0') || k.has('Slash')),
      throwBtn: is2p && (k.has('Numpad5') || k.has('KeyN')),
    };

    // Gamepad polling
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp1 = this._readGamepad(pads[0]);
    const gp2 = this._readGamepad(pads[1]);

    return {
      p1: this._merge(this.touchState.p1, p1Key, gp1),
      p2: this._merge(this.touchState.p2, p2Key, gp2),
    };
  }

  _readGamepad(pad) {
    if (!pad) return {};
    const axX = pad.axes[0] || 0;
    const axY = pad.axes[1] || 0;
    const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
    return {
      left: axX < -0.35 || b(14),
      right: axX > 0.35 || b(15),
      up: axY < -0.45 || b(12),
      down: axY > 0.45 || b(13),
      punch: b(2) || b(0), // X / A
      kick: b(3) || b(1),  // Y / B
      heavyPunch: false,
      heavyKick: false,
      diveKick: false,
      special: b(5) || b(7), // RB / RT
      anti: b(4),            // LB
      block: b(6),           // LT
      throwBtn: b(8) || b(10), // Dedicated Throw button (X+Y chord handled after motion check so QCF+X+Y triggers EX!)
    };
  }

  _merge(a, b, c) {
    return {
      left: !!(a.left || b.left || c.left),
      right: !!(a.right || b.right || c.right),
      up: !!(a.up || b.up || c.up),
      down: !!(a.down || b.down || c.down),
      punch: !!(a.punch || b.punch || c.punch),
      kick: !!(a.kick || b.kick || c.kick),
      heavyPunch: !!(a.heavyPunch || b.heavyPunch || c.heavyPunch),
      heavyKick: !!(a.heavyKick || b.heavyKick || c.heavyKick),
      diveKick: !!(a.diveKick || b.diveKick || c.diveKick),
      special: !!(a.special || b.special || c.special),
      anti: !!(a.anti || b.anti || c.anti),
      block: !!(a.block || b.block || c.block),
      throwBtn: !!(a.throwBtn || b.throwBtn || c.throwBtn),
      superJump: !!(a.superJump || b.superJump || c.superJump),
    };
  }
}
