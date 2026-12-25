import { FIGHTERS, FIGHTER_MAP } from './data/characters.js';
import { STAGES, STAGE_MAP } from './data/stages.js';
import { soundEngine } from './audio/soundEngine.js';
import { InputManager } from './input/inputManager.js';
import { GameEngine } from './engine/gameEngine.js';
import { ensureStageImageReady } from './engine/stageRenderer.js';
import { EndingCutscenePlayer } from './engine/endingCutscene.js';
import { NetClient, unpackRemoteInput } from './net/netClient.js';
import {
  PUBLIC_GAME_ORIGIN,
  apiUrl,
  apkDownloadUrl,
  isNativeApp,
  isStandaloneApp,
} from './net/serverUrl.js';

// --- Preload fighter head cutouts; Manga sprite sheets load with strict readiness gate ---
const headImages = {};
const spriteImages = {};
const spriteLoadPromises = {};
for (const f of FIGHTERS) {
  const img = new Image();
  img.src = `assets/heads/${f.id}.png?v=71`;
  headImages[f.id] = img;
}
headImages._sprites = spriteImages;

function areBodySpritesReady(ids) {
  const uniqueIds = [...new Set((ids || []).filter(Boolean))];
  if (uniqueIds.length === 0) return true;
  return uniqueIds.every((id) => {
    const spr = spriteImages[id];
    return !!(spr && spr.complete && spr.naturalWidth > 0);
  });
}

function loadSpriteAttempt(id, url, attemptTimeoutMs = 12000) {
  return new Promise((resolve) => {
    const prev = spriteImages[id];
    const reusePrev = prev && prev.src && prev.src.includes(url) && !prev.complete;
    const img = reusePrev ? prev : new Image();
    if (!reusePrev) {
      spriteImages[id] = img;
    }

    if (img.complete && img.naturalWidth > 0) {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(() => resolve(true));
      } else {
        resolve(true);
      }
      return;
    }

    let settled = false;
    let stallTimer = null;
    const cleanup = () => {
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
      img.removeEventListener('load', onLoad);
      img.removeEventListener('error', onErr);
    };
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(ok);
    };
    const onLoad = () => {
      if (img.naturalWidth <= 0) {
        finish(false);
        return;
      }
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(() => finish(img.naturalWidth > 0));
      } else {
        finish(true);
      }
    };
    const onErr = () => finish(false);

    img.addEventListener('load', onLoad);
    img.addEventListener('error', onErr);
    stallTimer = setTimeout(() => {
      if (img.complete && img.naturalWidth > 0) {
        onLoad();
      } else {
        finish(false);
      }
    }, attemptTimeoutMs);

    if (!reusePrev) {
      img.src = url;
    }
    if (img.complete && img.naturalWidth > 0) {
      onLoad();
    }
  });
}

async function ensureSingleSpriteReady(id, baseUrl, maxAttempts = 5) {
  if (areBodySpritesReady([id])) {
    const existing = spriteImages[id];
    if (typeof existing?.decode === 'function') {
      await existing.decode().catch(() => {});
    }
    return true;
  }
  if (spriteLoadPromises[id]) {
    return spriteLoadPromises[id];
  }
  const job = (async () => {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const fetchUrl = attempt === 1 && !(spriteImages[id]?.complete && spriteImages[id]?.naturalWidth === 0)
        ? baseUrl
        : `${baseUrl}&retry=${Date.now()}_${attempt}`;
      const ok = await loadSpriteAttempt(id, fetchUrl, 12000);
      if (ok && areBodySpritesReady([id])) {
        return true;
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
    return areBodySpritesReady([id]);
  })().finally(() => {
    delete spriteLoadPromises[id];
  });
  spriteLoadPromises[id] = job;
  return job;
}

async function ensureSpritesReady(ids, timeoutMs = 45000) {
  const uniqueIds = [...new Set((ids || []).filter(Boolean))];
  if (uniqueIds.length === 0) return true;
  if (areBodySpritesReady(uniqueIds)) return true;
  const jobs = uniqueIds.map((id) =>
    ensureSingleSpriteReady(id, `assets/sprites/${id}.webp?v=111`)
  );
  await Promise.race([
    Promise.all(jobs),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
  return areBodySpritesReady(uniqueIds);
}

function prefetchFightAssets(p1Id, p2Id, stageId) {
  for (const id of [p1Id, p2Id]) {
    if (id && FIGHTER_MAP[id]) {
      ensureSingleSpriteReady(id, `assets/sprites/${id}.webp?v=111`).catch(() => {});
    }
  }
  if (stageId && STAGE_MAP[stageId]) {
    ensureStageImageReady(stageId).catch(() => {});
  }
}

const inputMgr = new InputManager();
const canvas = document.getElementById('game-canvas');

const appState = {
  mode: 'arcade', // 'arcade' | 'free' | '2p' | 'net'
  p1Id: 'palmero',
  p2Id: 'zurita',
  stageId: 'almacen',
  difficulty: 'normal',
  selectingFor: 1, // 1 or 2
  arcadeLadder: [],
  arcadeIndex: 0,
  arcadeScore: 0,
  touchMode: 'auto', // 'auto' | 'on' | 'off'
};

const EMPTY_NET_INPUT = {
  left: false,
  right: false,
  up: false,
  down: false,
  punch: false,
  kick: false,
  heavyPunch: false,
  heavyKick: false,
  diveKick: false,
  special: false,
  anti: false,
  block: false,
  throwBtn: false,
  superJump: false,
};

const net = new NetClient();
const netState = {
  rooms: [],
  latestP2: { ...EMPTY_NET_INPUT },
  latchP2: {
    left: false,
    right: false,
    up: false,
    down: false,
    block: false,
    punch: false,
    kick: false,
    heavyPunch: false,
    heavyKick: false,
    diveKick: false,
    special: false,
    anti: false,
    throwBtn: false,
    superJump: false,
  },
  guestRematchRequested: false,
  fightStarted: false,
  guestStarting: false,
  localBodiesReady: false,
  bothVsReady: false,
  pendingSnap: null,
  vsSession: 0,
  hostStartHandler: null,
  lanUrl: '',
};

function resetNetInputs() {
  netState.latestP2 = { ...EMPTY_NET_INPUT };
  netState.latchP2 = { ...EMPTY_NET_INPUT };
}

const engine = new GameEngine(canvas, headImages, {
  getInputs: () => {
    const inputs = inputMgr.getInputs();
    if (appState.mode === 'net' && net.role === 1) {
      const p2 = {
        ...netState.latestP2,
        left: netState.latestP2.left || netState.latchP2.left,
        right: netState.latestP2.right || netState.latchP2.right,
        up: netState.latestP2.up || netState.latchP2.up,
        down: netState.latestP2.down || netState.latchP2.down,
        block: netState.latestP2.block || netState.latchP2.block,
        punch: netState.latestP2.punch || netState.latchP2.punch,
        kick: netState.latestP2.kick || netState.latchP2.kick,
        heavyPunch: netState.latestP2.heavyPunch || netState.latchP2.heavyPunch,
        heavyKick: netState.latestP2.heavyKick || netState.latchP2.heavyKick,
        diveKick: netState.latestP2.diveKick || netState.latchP2.diveKick,
        special: netState.latestP2.special || netState.latchP2.special,
        anti: netState.latestP2.anti || netState.latchP2.anti,
        throwBtn: netState.latestP2.throwBtn || netState.latchP2.throwBtn,
        superJump: netState.latestP2.superJump || netState.latchP2.superJump,
      };
      netState.latchP2.left = false;
      netState.latchP2.right = false;
      netState.latchP2.up = false;
      netState.latchP2.down = false;
      netState.latchP2.block = false;
      netState.latchP2.punch = false;
      netState.latchP2.kick = false;
      netState.latchP2.heavyPunch = false;
      netState.latchP2.heavyKick = false;
      netState.latchP2.diveKick = false;
      netState.latchP2.special = false;
      netState.latchP2.anti = false;
      netState.latchP2.throwBtn = false;
      netState.latchP2.superJump = false;
      return { p1: inputs.p1, p2 };
    }
    return inputs;
  },
  onHUDUpdate: ({ p1SuperReady, p2SuperReady, p1ExReady, p2ExReady }) => {
    const spBtn = document.getElementById('btn-p1-special');
    const ready = appState.mode === 'net' && net.role === 2 ? p2SuperReady : p1SuperReady;
    const exReady = appState.mode === 'net' && net.role === 2 ? p2ExReady : p1ExReady;
    if (spBtn) {
      spBtn.classList.toggle('super-ready', !!ready);
      spBtn.classList.toggle('ex-ready', !!exReady && !ready);
    }
    const sp2pP1 = document.getElementById('btn-2p-p1-special');
    const sp2pP2 = document.getElementById('btn-2p-p2-special');
    if (sp2pP1) {
      sp2pP1.classList.toggle('super-ready', !!p1SuperReady);
      sp2pP1.classList.toggle('ex-ready', !!p1ExReady && !p1SuperReady);
    }
    if (sp2pP2) {
      sp2pP2.classList.toggle('super-ready', !!p2SuperReady);
      sp2pP2.classList.toggle('ex-ready', !!p2ExReady && !p2SuperReady);
    }
  },
  onMatchComplete: handleMatchComplete,
  onNetSnapshot: (snap) => {
    if (appState.mode === 'net' && net.role === 1) {
      net.sendState(snap);
    }
  },
  onClientLoopTick: () => {
    if (appState.mode === 'net' && net.role === 2) {
      net.sendInput(inputMgr.getInputs().p1);
    }
  },
});

// --- Screen navigation ---
const screens = {
  title: document.getElementById('screen-title'),
  arcadeIntro: document.getElementById('screen-arcade-intro'),
  select: document.getElementById('screen-select'),
  arcadeMap: document.getElementById('screen-arcade-map'),
  vs: document.getElementById('screen-vs'),
  ending: document.getElementById('screen-ending'),
  fight: document.getElementById('screen-fight'),
};

function showScreen(name) {
  inputMgr.clearTouch();
  Object.values(screens).forEach((s) => {
    if (s) s.classList.remove('active');
  });
  if (screens[name]) screens[name].classList.add('active');
  if (name === 'title' && typeof schedulePendingOtaApply === 'function') {
    schedulePendingOtaApply(650);
  }
}

// --- Unlock audio + fullscreen helper ---
function unlockExperience() {
  if (!isDocumentHidden() && soundEngine.backgroundPaused) {
    soundEngine.setBackgroundPaused(false);
  }
  soundEngine.unlock();
  if (!soundEngine.currentTrackKey && screens.title.classList.contains('active')) {
    soundEngine.playMusic('menu');
  }
}
window.addEventListener('pointerdown', unlockExperience, { once: false });
window.addEventListener('touchend', unlockExperience, { once: false, passive: true });
window.addEventListener('click', unlockExperience, { once: false });
window.addEventListener('keydown', unlockExperience, { once: false });
if (isNativeApp()) {
  setTimeout(unlockExperience, 150);
}

async function tryLandscapeFullscreen() {
  try {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    }
    if (screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock('landscape');
    }
  } catch {
    // Some browsers disallow orientation lock without full PWA install
  }
}

document.getElementById('btn-force-landscape').addEventListener('click', tryLandscapeFullscreen);

// --- Title screen population ---
const titleStrip = document.getElementById('title-roster-strip');
for (const f of FIGHTERS) {
  const img = document.createElement('img');
  img.src = `assets/heads/${f.id}.png?v=71`;
  img.alt = f.name;
  img.title = `${f.name} — ${f.title}`;
  titleStrip.appendChild(img);
}

// Audio Toggles synced across screens
function syncAudioButtons() {
  const m = soundEngine.musicEnabled;
  const s = soundEngine.sfxEnabled;
  const v = soundEngine.voiceEnabled;

  const tm = document.getElementById('toggle-music');
  const ts = document.getElementById('toggle-sfx');
  const tv = document.getElementById('toggle-voice');
  tm.textContent = `🎵 Música: ${m ? 'ON' : 'OFF'}`;
  tm.classList.toggle('active', m);
  ts.textContent = `🔊 SFX: ${s ? 'ON' : 'OFF'}`;
  ts.classList.toggle('active', s);
  tv.textContent = `🗣️ Voces: ${v ? 'ON' : 'OFF'}`;
  tv.classList.toggle('active', v);

  document.getElementById('btn-fight-music').textContent = m ? '🎵' : '🔇';
  document.getElementById('btn-fight-voice').textContent = v ? '🗣️' : '🤐';
  document.getElementById('btn-pause-music').textContent = `🎵 Música: ${m ? 'ON' : 'OFF'}`;
  document.getElementById('btn-pause-voice').textContent = `🗣️ Voces: ${v ? 'ON' : 'OFF'}`;
}

function toggleMusic() {
  soundEngine.unlock();
  soundEngine.setMusicEnabled(!soundEngine.musicEnabled);
  syncAudioButtons();
}
function toggleSfx() {
  soundEngine.unlock();
  soundEngine.setSfxEnabled(!soundEngine.sfxEnabled);
  syncAudioButtons();
}
function toggleVoice() {
  soundEngine.unlock();
  soundEngine.setVoiceEnabled(!soundEngine.voiceEnabled);
  syncAudioButtons();
}

document.getElementById('toggle-music').addEventListener('click', toggleMusic);
document.getElementById('toggle-sfx').addEventListener('click', toggleSfx);
document.getElementById('toggle-voice').addEventListener('click', toggleVoice);
document.getElementById('btn-fight-music').addEventListener('click', toggleMusic);
document.getElementById('btn-fight-voice').addEventListener('click', toggleVoice);
document.getElementById('btn-pause-music').addEventListener('click', toggleMusic);
document.getElementById('btn-pause-voice').addEventListener('click', toggleVoice);

// --- Arcade Tournament Intro Short Film ---
const arcadeIntroVideo = document.getElementById('arcade-intro-video');
const arcadeIntroSkipBtn = document.getElementById('btn-arcade-intro-skip');
const arcadeIntroProgressFill = document.getElementById('arcade-intro-progress-fill');
let arcadeIntroActive = false;
let arcadeIntroFadeTimer = null;

function stopArcadeIntroVideo() {
  if (arcadeIntroFadeTimer) {
    clearTimeout(arcadeIntroFadeTimer);
    arcadeIntroFadeTimer = null;
  }
  if (arcadeIntroVideo) {
    try {
      arcadeIntroVideo.pause();
      arcadeIntroVideo.currentTime = 0;
    } catch {}
  }
  if (arcadeIntroProgressFill) {
    arcadeIntroProgressFill.style.width = '0%';
  }
  if (screens.arcadeIntro) {
    screens.arcadeIntro.classList.remove('fading-out');
  }
}

function finishArcadeIntro(skipped = false) {
  if (!arcadeIntroActive) return;
  arcadeIntroActive = false;
  if (skipped) {
    soundEngine.playSelect();
  }
  if (screens.arcadeIntro) {
    screens.arcadeIntro.classList.add('fading-out');
  }
  if (arcadeIntroVideo) {
    try {
      arcadeIntroVideo.pause();
    } catch {}
  }
  arcadeIntroFadeTimer = setTimeout(() => {
    stopArcadeIntroVideo();
    openSelect('arcade');
  }, 240);
}

function openArcadeIntro() {
  soundEngine.unlock();
  soundEngine.playConfirm();
  if (window.innerWidth < 950) tryLandscapeFullscreen();

  if (!arcadeIntroVideo || !screens.arcadeIntro) {
    openSelect('arcade');
    return;
  }

  stopArcadeIntroVideo();
  soundEngine.stopMusic();
  arcadeIntroActive = true;
  if (arcadeIntroProgressFill) arcadeIntroProgressFill.style.width = '0%';
  showScreen('arcadeIntro');

  const allAudioMuted = !soundEngine.musicEnabled && !soundEngine.sfxEnabled && !soundEngine.voiceEnabled;
  arcadeIntroVideo.muted = allAudioMuted;
  arcadeIntroVideo.volume = 1.0;

  try {
    arcadeIntroVideo.currentTime = 0;
  } catch {}

  const playPromise = arcadeIntroVideo.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(() => {
      if (!arcadeIntroActive) return;
      // Fallback: retry muted if browser blocked unmuted playback
      arcadeIntroVideo.muted = true;
      arcadeIntroVideo.play().catch(() => {
        finishArcadeIntro(false);
      });
    });
  }
}

arcadeIntroSkipBtn?.addEventListener('click', () => finishArcadeIntro(true));

arcadeIntroVideo?.addEventListener('ended', () => finishArcadeIntro(false));

arcadeIntroVideo?.addEventListener('error', () => {
  if (arcadeIntroActive) finishArcadeIntro(false);
});

arcadeIntroVideo?.addEventListener('timeupdate', () => {
  if (!arcadeIntroActive || !arcadeIntroProgressFill) return;
  const dur = arcadeIntroVideo.duration;
  if (dur > 0 && Number.isFinite(dur)) {
    const pct = Math.min(100, Math.max(0, (arcadeIntroVideo.currentTime / dur) * 100));
    arcadeIntroProgressFill.style.width = `${pct.toFixed(1)}%`;
  }
});

window.addEventListener('keydown', (e) => {
  if (!arcadeIntroActive) return;
  if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    finishArcadeIntro(true);
  }
});

document.addEventListener('visibilitychange', () => {
  if (!arcadeIntroActive || !arcadeIntroVideo) return;
  if (document.hidden) {
    try { arcadeIntroVideo.pause(); } catch {}
  } else {
    arcadeIntroVideo.play().catch(() => {});
  }
});

// Mode Buttons
document.getElementById('btn-mode-arcade').addEventListener('click', openArcadeIntro);
document.getElementById('btn-mode-free').addEventListener('click', () => openSelect('free'));
document.getElementById('btn-mode-2p').addEventListener('click', () => openSelect('2p'));
document.getElementById('btn-mode-net').addEventListener('click', openNetLobby);
document.getElementById('btn-mode-dojo').addEventListener('click', () => openSelect('dojo'));

document.getElementById('btn-open-guide').addEventListener('click', () => {
  soundEngine.playSelect();
  document.getElementById('modal-guide').classList.add('open');
});

document.getElementById('btn-exit-game')?.addEventListener('click', async () => {
  soundEngine.playSelect();
  if (window.StreetMuelleNative && typeof window.StreetMuelleNative.exitApp === 'function') {
    window.StreetMuelleNative.exitApp();
    return;
  }
  const capApp = window.Capacitor?.Plugins?.App;
  if (capApp && typeof capApp.exitApp === 'function') {
    try {
      await capApp.exitApp();
    } catch {
      // Ignore if native plugin bridge is unavailable
    }
    return;
  }
  if (navigator.app && typeof navigator.app.exitApp === 'function') {
    navigator.app.exitApp();
    return;
  }
  window.open('', '_self');
  window.close();
  setTimeout(() => {
    if (!window.closed && !isNativeApp()) {
      alert(
        isStandaloneApp()
          ? 'Para cerrar la app, desliza hacia arriba o usa el botón Inicio de tu móvil.'
          : 'Para cerrar el juego en navegador, cierra esta pestaña o ventana.'
      );
    }
  }, 180);
});
document.getElementById('btn-close-guide').addEventListener('click', () => {
  soundEngine.playConfirm();
  document.getElementById('modal-guide').classList.remove('open');
});

const legalModal = document.getElementById('modal-legal');
document.getElementById('btn-open-legal')?.addEventListener('click', () => {
  soundEngine.unlock();
  soundEngine.playSelect();
  legalModal?.classList.add('open');
});
document.getElementById('btn-close-legal')?.addEventListener('click', () => {
  soundEngine.playConfirm();
  legalModal?.classList.remove('open');
});
legalModal?.addEventListener('click', (e) => {
  if (e.target === legalModal) {
    soundEngine.playSelect();
    legalModal.classList.remove('open');
  }
});

// --- Character & Stage Select Screen ---
const rosterGrid = document.getElementById('roster-grid');
const stagePills = document.getElementById('stage-pills');
const selectStage = document.getElementById('select-stage');
const btnRandomStage = document.getElementById('btn-random-stage');
const stageArcadeHint = document.getElementById('stage-arcade-hint');
const btnSwapPick = document.getElementById('btn-swap-pick');
const diffSelect = document.getElementById('select-difficulty');
const btnStartFight = document.getElementById('btn-start-fight');

// --- LAN 2-Mobile Multiplayer Lobby & Sync ---
const netLobbyModal = document.getElementById('modal-net-lobby');
const netLanUrlEl = document.getElementById('net-lan-url');
const netLobbyStatusEl = document.getElementById('net-lobby-status');
const netRoomsListEl = document.getElementById('net-rooms-list');
const netCodeInputEl = document.getElementById('net-code-input');
const netRoomBarEl = document.getElementById('net-room-bar');
const netRoomBadgeEl = document.getElementById('net-room-badge');
const netRoomStatusEl = document.getElementById('net-room-status');
const netRolePillEl = document.getElementById('net-role-pill');

let vsTimeout = null;
let activeVsClickHandler = null;

function clearPendingVs() {
  if (vsTimeout) {
    clearTimeout(vsTimeout);
    vsTimeout = null;
  }
  if (activeVsClickHandler) {
    screens.vs.removeEventListener('click', activeVsClickHandler);
    activeVsClickHandler = null;
  }
}

function setNetLobbyStatus(msg, isError = false) {
  netLobbyStatusEl.textContent = msg || '';
  netLobbyStatusEl.style.color = isError ? '#f87171' : '#facc15';
}

async function resolveLanInviteUrl() {
  const native = isNativeApp();
  const host = location.hostname;
  const pageDirUrl = native
    ? PUBLIC_GAME_ORIGIN
    : (location.protocol.startsWith('http')
        ? new URL('./', window.location.href).href
        : PUBLIC_GAME_ORIGIN);
  netState.lanUrl = pageDirUrl;
  netLanUrlEl.textContent = pageDirUrl;
  try {
    const res = await fetch(apiUrl('api/info'), { cache: 'no-store' });
    if (!res.ok) return;
    const info = await res.json();
    if (info.publicUrl) {
      netState.lanUrl = info.publicUrl;
    } else if (!native) {
      const isLocalhost = !host || host === 'localhost' || host === '127.0.0.1';
      if (isLocalhost && Array.isArray(info.lanIps) && info.lanIps.length > 0) {
        netState.lanUrl = `http://${info.lanIps[0]}:${info.port || 4173}/`;
      } else {
        netState.lanUrl = pageDirUrl;
      }
    }
    netLanUrlEl.textContent = netState.lanUrl;
  } catch {
    // Keep fallback URL if api/info is unreachable
  }
}

function sanitizeFighterId(id, fallback) {
  return typeof id === 'string' && FIGHTER_MAP[id] ? id : fallback;
}

function sanitizeStageId(id, fallback) {
  return typeof id === 'string' && STAGE_MAP[id] ? id : fallback;
}

function renderNetRoomsList(rooms) {
  netState.rooms = Array.isArray(rooms) ? rooms : [];
  if (netState.rooms.length === 0) {
    netRoomsListEl.innerHTML = '<div class="net-empty">No hay salas abiertas. Pulsa ➕ CREAR SALA en un móvil.</div>';
    return;
  }
  netRoomsListEl.innerHTML = '';
  for (const r of netState.rooms) {
    const code = String(r.code || '').replace(/[^0-9A-Za-z_-]/g, '').slice(0, 8);
    if (!code) continue;
    const row = document.createElement('div');
    row.className = 'net-room-row';
    const p1 = FIGHTER_MAP[r.p1Id]?.name || 'Luchador';
    const st = STAGE_MAP[r.stageId]?.name || 'Escenario';
    const info = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = `Sala #${code}`;
    info.append(strong, ` · J1: ${p1} · ${st}`);
    const btn = document.createElement('button');
    btn.className = 'pill-btn net-mini-btn net-join-btn';
    btn.textContent = '⚡ UNIRSE';
    btn.addEventListener('click', () => {
      soundEngine.playConfirm();
      net.joinRoom(code, appState.p2Id);
    });
    row.appendChild(info);
    row.appendChild(btn);
    netRoomsListEl.appendChild(row);
  }
}

function updateNetSelectControls() {
  if (appState.mode !== 'net') {
    netRoomBarEl.style.display = 'none';
    btnStartFight.textContent = '¡A LUCHAR! 🥊';
    btnStartFight.disabled = false;
    btnStartFight.style.opacity = '';
    return;
  }
  const room = net.room;
  netRoomBarEl.style.display = 'flex';
  netRoomBadgeEl.textContent = `SALA #${room?.code || '----'} · ${net.role === 1 ? 'TÚ: J1' : 'TÚ: J2'}`;

  if (!room?.hasGuest) {
    netRoomStatusEl.textContent = `⏳ Abre el enlace en el 2.º móvil y únete a la Sala #${room?.code || ''}`;
  } else if (net.role === 1) {
    netRoomStatusEl.textContent = room.p2Ready
      ? '✅ ¡Jugador 2 LISTO! Pulsa ¡A LUCHAR!'
      : '🟢 Jugador 2 conectado · Elige J1/escenario y pulsa ¡A LUCHAR!';
  } else {
    netRoomStatusEl.textContent = room.p2Ready
      ? '✅ ¡LISTO! Esperando a que J1 lance el combate...'
      : '🟢 Conectado con J1 · Elige tu luchador y pulsa LISTO';
  }

  if (net.role === 1) {
    btnStartFight.textContent = room?.hasGuest ? '¡A LUCHAR! 🥊' : '⏳ ESPERANDO J2';
    btnStartFight.disabled = false;
    btnStartFight.style.opacity = room?.hasGuest ? '' : '0.68';
  } else {
    btnStartFight.textContent = room?.p2Ready ? '⏳ LISTO (CANCELAR)' : '✅ ESTOY LISTO';
    btnStartFight.disabled = false;
    btnStartFight.style.opacity = '';
  }
}

async function openNetLobby() {
  soundEngine.unlock();
  soundEngine.playConfirm();
  soundEngine.playMusic('menu');
  if (window.innerWidth < 950) tryLandscapeFullscreen();
  netLobbyModal.classList.add('open');
  netRoomsListEl.innerHTML = '<div class="net-empty">Conectando al servidor de red...</div>';
  setNetLobbyStatus('');
  resolveLanInviteUrl();

  try {
    await net.connect();
    net.requestRooms();
    setNetLobbyStatus('Conectado. En un móvil pulsa CREAR SALA (J1) y en el otro UNIRSE (J2).');
  } catch (err) {
    setNetLobbyStatus(
      'No se pudo abrir WebSocket (/ws). Asegúrate de abrir http://<IP>:4173 en el mismo Wi-Fi.',
      true
    );
  }
}

function exitNetToMenu(notice = '') {
  netState.vsSession++;
  netState.guestStarting = false;
  netState.pendingSnap = null;
  clearPendingVs();
  document.getElementById('modal-result').classList.remove('open');
  document.getElementById('modal-pause').classList.remove('open');
  engine.stop();
  netRolePillEl.style.display = 'none';
  if (net.room) net.leaveRoom();
  appState.mode = 'free';
  soundEngine.playMusic('menu');
  showScreen('title');
  if (notice) {
    openNetLobby();
    setNetLobbyStatus(notice, true);
  }
}

document.getElementById('btn-copy-lan-url').addEventListener('click', async () => {
  const url = netState.lanUrl || netLanUrlEl.textContent;
  const btn = document.getElementById('btn-copy-lan-url');
  try {
    await navigator.clipboard.writeText(url);
    btn.textContent = '✅ ¡Copiado!';
  } catch {
    setNetLobbyStatus(`Copia este enlace en el otro móvil: ${url}`);
    btn.textContent = '📋 Copiar';
  }
  setTimeout(() => {
    btn.textContent = '📋 Copiar';
  }, 1800);
});

document.getElementById('btn-net-create').addEventListener('click', async () => {
  soundEngine.playConfirm();
  try {
    await net.connect();
    net.createRoom(appState.p1Id, appState.stageId);
  } catch {
    setNetLobbyStatus('Sin conexión al servidor de red.', true);
  }
});

document.getElementById('btn-net-join').addEventListener('click', async () => {
  soundEngine.playConfirm();
  const code = netCodeInputEl.value.trim();
  if (!code) {
    setNetLobbyStatus('Introduce el código de 4 cifras o pulsa UNIRSE en la lista.', true);
    return;
  }
  try {
    await net.connect();
    net.joinRoom(code, appState.p2Id);
  } catch {
    setNetLobbyStatus('Sin conexión al servidor de red.', true);
  }
});

netCodeInputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('btn-net-join').click();
});

document.getElementById('btn-net-refresh').addEventListener('click', () => {
  soundEngine.playSelect();
  net.requestRooms();
});

document.getElementById('btn-close-net-lobby').addEventListener('click', () => {
  soundEngine.playSelect();
  netLobbyModal.classList.remove('open');
  if (net.room) net.leaveRoom();
});

document.getElementById('btn-net-leave-room').addEventListener('click', () => {
  soundEngine.playSelect();
  exitNetToMenu();
});

net.on('rooms_list', (rooms) => {
  renderNetRoomsList(rooms);
});

net.on('room_error', (msg) => {
  setNetLobbyStatus(msg, true);
  if (appState.mode === 'net' && net.room) {
    netRoomStatusEl.textContent = `⚠️ ${msg}`;
  }
});

net.on('room_joined', ({ role, room }) => {
  netLobbyModal.classList.remove('open');
  appState.p1Id = sanitizeFighterId(room.p1Id, appState.p1Id);
  appState.p2Id = sanitizeFighterId(room.p2Id, appState.p2Id);
  appState.stageId = sanitizeStageId(room.stageId, appState.stageId);
  prefetchFightAssets(appState.p1Id, appState.p2Id, appState.stageId);
  openSelect('net');
  if (role === 2) {
    soundEngine.playConfirm();
  }
});

net.on('peer_joined', (room) => {
  soundEngine.playConfirm();
  appState.p1Id = sanitizeFighterId(room.p1Id, appState.p1Id);
  appState.p2Id = sanitizeFighterId(room.p2Id, appState.p2Id);
  appState.stageId = sanitizeStageId(room.stageId, appState.stageId);
  prefetchFightAssets(appState.p1Id, appState.p2Id, appState.stageId);
  if (appState.mode === 'net') {
    renderSelectUI();
    updateNetSelectControls();
  }
});

net.on('room_update', (room) => {
  if (appState.mode !== 'net') return;
  appState.p1Id = sanitizeFighterId(room.p1Id, appState.p1Id);
  appState.p2Id = sanitizeFighterId(room.p2Id, appState.p2Id);
  appState.stageId = sanitizeStageId(room.stageId, appState.stageId);
  prefetchFightAssets(appState.p1Id, appState.p2Id, appState.stageId);
  renderSelectUI();
  updateNetSelectControls();
});

net.on('peer_left', (data) => {
  if (appState.mode !== 'net') return;
  netState.vsSession++;
  netState.guestStarting = false;
  netState.pendingSnap = null;
  clearPendingVs();
  document.getElementById('modal-result').classList.remove('open');
  document.getElementById('modal-pause').classList.remove('open');
  engine.stop();
  netRolePillEl.style.display = 'none';
  if (data.role === 1) {
    appState.mode = 'free';
    soundEngine.playMusic('menu');
    showScreen('title');
    openNetLobby();
    setNetLobbyStatus('El Anfitrión (J1) cerró la sala.', true);
  } else {
    openSelect('net');
    netRoomStatusEl.textContent = '⚠️ El Jugador 2 abandonó la sala. Esperando nuevo rival...';
  }
});

net.on('disconnect', () => {
  if (appState.mode === 'net') {
    exitNetToMenu('Se perdió la conexión con el servidor LAN.');
  } else if (netLobbyModal.classList.contains('open')) {
    setNetLobbyStatus('Desconectado del servidor LAN.', true);
  }
});

net.on('input', (raw) => {
  if (appState.mode !== 'net' || net.role !== 1) return;
  const decoded = unpackRemoteInput(raw);
  netState.latestP2 = decoded;
  if (decoded.left) netState.latchP2.left = true;
  if (decoded.right) netState.latchP2.right = true;
  if (decoded.up) netState.latchP2.up = true;
  if (decoded.down) netState.latchP2.down = true;
  if (decoded.block) netState.latchP2.block = true;
  if (decoded.punch) netState.latchP2.punch = true;
  if (decoded.kick) netState.latchP2.kick = true;
  if (decoded.heavyPunch) netState.latchP2.heavyPunch = true;
  if (decoded.heavyKick) netState.latchP2.heavyKick = true;
  if (decoded.diveKick) netState.latchP2.diveKick = true;
  if (decoded.special) netState.latchP2.special = true;
  if (decoded.anti) netState.latchP2.anti = true;
  if (decoded.throwBtn) netState.latchP2.throwBtn = true;
  if (decoded.superJump) netState.latchP2.superJump = true;
});

net.on('ping', (ms) => {
  if (appState.mode === 'net' && netRolePillEl && netRolePillEl.style.display !== 'none') {
    const roleTxt = net.role === 1 ? 'TÚ: J1 (AZUL)' : 'TÚ: J2 (ROJO)';
    const dot = ms < 60 ? '🟢' : ms < 130 ? '🟡' : '🟠';
    netRolePillEl.textContent = `📡 ${roleTxt} · SALA #${net.room?.code || ''} · ${dot} ${ms}ms`;
  }
});

async function ensureBothBodiesForNetMatch(p1, p2, stage, session, labelPrefix) {
  const ids = [p1.id, p2.id];
  const vsLbl = document.getElementById('vs-stage-label');
  while (!areBodySpritesReady(ids)) {
    if (appState.mode !== 'net' || netState.vsSession !== session) return false;
    if (vsLbl) {
      vsLbl.textContent = `${labelPrefix} · ⏳ Cargando cuerpos (${p1.name} y ${p2.name})...`;
    }
    await Promise.all([
      ensureSpritesReady(ids, 20000),
      ensureStageImageReady(stage.id),
    ]);
    if (appState.mode !== 'net' || netState.vsSession !== session) return false;
    if (!areBodySpritesReady(ids) && vsLbl) {
      vsLbl.textContent = `${labelPrefix} · 🔄 Reintentando cargar cuerpos...`;
      await new Promise((r) => setTimeout(r, 450));
    }
  }
  return appState.mode === 'net' && netState.vsSession === session;
}

async function guestEnsureNetFightStarted() {
  if (netState.fightStarted || netState.guestStarting) return;
  netState.guestStarting = true;
  const session = netState.vsSession;
  clearPendingVs();
  const p1 = FIGHTER_MAP[appState.p1Id];
  const p2 = FIGHTER_MAP[appState.p2Id];
  const stage = STAGE_MAP[appState.stageId];
  const defaultVsLabel = `${stage.name} · SALA #${net.room?.code || ''}`;
  const ready = await ensureBothBodiesForNetMatch(p1, p2, stage, session, defaultVsLabel);
  if (!ready || net.role !== 2) {
    netState.guestStarting = false;
    return;
  }
  netState.guestStarting = false;
  netState.fightStarted = true;
  netRolePillEl.textContent = `📡 TÚ: J2 (ROJO) · SALA #${net.room?.code || ''}`;
  netRolePillEl.style.display = 'block';
  showScreen('fight');
  updateTouchControlsVisibility();
  engine.startNetClientMatch({ p1Config: p1, p2Config: p2, stage, initialScore: 0 });
  if (netState.pendingSnap) {
    engine.applyNetworkSnapshot(netState.pendingSnap);
    netState.pendingSnap = null;
  }
}

net.on('match_start', ({ p1Id, p2Id, stageId }) => {
  if (appState.mode !== 'net') return;
  appState.p1Id = sanitizeFighterId(p1Id, appState.p1Id);
  appState.p2Id = sanitizeFighterId(p2Id, appState.p2Id);
  appState.stageId = sanitizeStageId(stageId, appState.stageId);
  prefetchFightAssets(appState.p1Id, appState.p2Id, appState.stageId);
  launchNetMatch();
});

net.on('begin_fight', () => {
  if (appState.mode !== 'net') return;
  netState.bothVsReady = true;
  if (net.role === 1 && typeof netState.hostStartHandler === 'function') {
    netState.hostStartHandler();
  } else if (net.role === 2) {
    guestEnsureNetFightStarted();
  }
});

net.on('state', (snap) => {
  if (appState.mode !== 'net' || net.role !== 2) return;
  if (!netState.fightStarted) {
    netState.pendingSnap = snap;
    guestEnsureNetFightStarted();
    return;
  }
  engine.applyNetworkSnapshot(snap);
});

net.on('rematch', async () => {
  if (appState.mode !== 'net') return;
  const session = ++netState.vsSession;
  document.getElementById('modal-result').classList.remove('open');
  document.getElementById('modal-pause').classList.remove('open');
  netState.guestRematchRequested = false;
  netState.fightStarted = false;
  netState.guestStarting = false;
  netState.pendingSnap = null;
  resetNetInputs();
  const p1 = FIGHTER_MAP[appState.p1Id];
  const p2 = FIGHTER_MAP[appState.p2Id];
  const stage = STAGE_MAP[appState.stageId];
  if (!areBodySpritesReady([p1.id, p2.id])) {
    showScreen('vs');
    const ready = await ensureBothBodiesForNetMatch(
      p1,
      p2,
      stage,
      session,
      `${stage.name} · SALA #${net.room?.code || ''}`
    );
    if (!ready) return;
  }
  netRolePillEl.textContent = `📡 TÚ: ${net.role === 1 ? 'J1 (AZUL)' : 'J2 (ROJO)'} · SALA #${net.room?.code || ''}`;
  netRolePillEl.style.display = 'block';
  showScreen('fight');
  updateTouchControlsVisibility();
  if (net.role === 1) {
    engine.startMatch({ p1Config: p1, p2Config: p2, stage, mode: 'net_host', difficulty: 'normal', initialScore: 0 });
  } else {
    netState.fightStarted = true;
    engine.startNetClientMatch({ p1Config: p1, p2Config: p2, stage, initialScore: 0 });
  }
});

net.on('guest_rematch_request', () => {
  netState.guestRematchRequested = true;
  const subEl = document.getElementById('result-sub');
  if (subEl && document.getElementById('modal-result').classList.contains('open')) {
    subEl.textContent = '🔔 ¡El Jugador 2 pide REVANCHA! Pulsa 🔄 REVANCHA.';
  }
});

net.on('back_to_select', (room) => {
  if (appState.mode !== 'net') return;
  netState.vsSession++;
  netState.guestStarting = false;
  netState.pendingSnap = null;
  clearPendingVs();
  document.getElementById('modal-result').classList.remove('open');
  document.getElementById('modal-pause').classList.remove('open');
  engine.stop();
  netRolePillEl.style.display = 'none';
  if (room) {
    net.room = room;
    appState.p1Id = room.p1Id || appState.p1Id;
    appState.p2Id = room.p2Id || appState.p2Id;
    appState.stageId = room.stageId || appState.stageId;
  }
  openSelect('net');
});

function openSelect(mode) {
  soundEngine.unlock();
  soundEngine.playConfirm();
  soundEngine.playMusic('menu');
  if (window.innerWidth < 950) tryLandscapeFullscreen();

  if (mode !== 'net' && net.room) {
    net.leaveRoom();
  }

  appState.mode = mode;
  appState.selectingFor = mode === 'net' ? (net.role || 1) : 1;
  inputMgr.setMode(mode === 'net' ? 'free' : mode);
  engine.setShowHitboxes(false);
  engine.setDojoTimeScale(1.0);
  syncDojoControls();
  netRolePillEl.style.display = 'none';

  const titleEl = document.getElementById('select-title');
  if (mode === 'arcade') {
    titleEl.textContent = 'TORNEO ARCADE · ELIGE TU LUCHADOR';
    btnSwapPick.style.display = 'none';
    stagePills.style.display = 'none';
    if (stageArcadeHint) stageArcadeHint.style.display = 'block';
    diffSelect.style.display = 'inline-flex';
  } else if (mode === 'free') {
    titleEl.textContent = 'COMBATE LIBRE · ELIGE LUCHADORES Y ESCENARIO';
    btnSwapPick.style.display = 'inline-flex';
    stagePills.style.display = 'flex';
    if (stageArcadeHint) stageArcadeHint.style.display = 'none';
    diffSelect.style.display = 'inline-flex';
  } else if (mode === 'net') {
    titleEl.textContent =
      net.role === 1
        ? '2 MÓVILES EN RED · ELIGE J1 Y ESCENARIO'
        : '2 MÓVILES EN RED · ELIGE TU LUCHADOR (J2)';
    btnSwapPick.style.display = 'none';
    stagePills.style.display = 'flex';
    if (stageArcadeHint) stageArcadeHint.style.display = 'none';
    diffSelect.style.display = 'none';
  } else if (mode === 'dojo') {
    titleEl.textContent = 'MODO PRÁCTICAS · ELIGE TU LUCHADOR Y RIVAL';
    btnSwapPick.style.display = 'inline-flex';
    stagePills.style.display = 'flex';
    if (stageArcadeHint) stageArcadeHint.style.display = 'none';
    diffSelect.style.display = 'none';
  } else {
    titleEl.textContent = 'DUELO 2 JUGADORES (1P vs 2P)';
    btnSwapPick.style.display = 'inline-flex';
    stagePills.style.display = 'flex';
    if (stageArcadeHint) stageArcadeHint.style.display = 'none';
    diffSelect.style.display = 'none';
  }

  if (mode === 'free' || mode === '2p' || mode === 'dojo') {
    const oppCfg = FIGHTER_MAP[appState.p2Id];
    if (oppCfg?.homeStage && STAGE_MAP[oppCfg.homeStage]) {
      appState.stageId = oppCfg.homeStage;
    }
  }

  renderSelectUI();
  updateNetSelectControls();
  showScreen('select');
}

btnSwapPick.addEventListener('click', () => {
  soundEngine.playSelect();
  appState.selectingFor = appState.selectingFor === 1 ? 2 : 1;
  renderSelectUI();
});

diffSelect.addEventListener('change', (e) => {
  appState.difficulty = e.target.value;
});

document.getElementById('btn-select-back').addEventListener('click', () => {
  soundEngine.playSelect();
  if (appState.mode === 'net' && net.room) {
    net.leaveRoom();
  }
  showScreen('title');
});

function renderSelectUI() {
  btnSwapPick.textContent = `🔄 Eligiendo: ${appState.selectingFor === 1 ? 'JUGADOR 1 (Azul)' : appState.mode === '2p' ? 'JUGADOR 2 (Rojo)' : 'RIVAL CPU (Rojo)'}`;

  // Roster 7x3 Grid
  rosterGrid.innerHTML = '';
  for (const f of FIGHTERS) {
    const card = document.createElement('div');
    const isP1 = appState.p1Id === f.id;
    const isP2 = appState.mode !== 'arcade' && appState.p2Id === f.id;
    card.className = 'char-card';
    if (isP1 && isP2) card.classList.add('sel-both');
    else if (isP1) card.classList.add('sel-p1');
    else if (isP2) card.classList.add('sel-p2');

    const img = document.createElement('img');
    img.src = `assets/portraits/${f.id}_card.png?v=71`;
    img.alt = f.name;
    card.appendChild(img);

    if (isP1) {
      const b = document.createElement('span');
      b.className = 'char-badge b1';
      b.textContent = '1P';
      card.appendChild(b);
    }
    if (isP2) {
      const b = document.createElement('span');
      b.className = 'char-badge b2';
      b.textContent = appState.mode === '2p' || appState.mode === 'net' ? '2P' : 'CPU';
      card.appendChild(b);
    }

    card.addEventListener('click', () => {
      soundEngine.playSelect();
      soundEngine.playCallout(`announcer:name_${f.id}`, { volume: 0.9, cooldownMs: 120, group: 'ui' });
      if (appState.mode === 'net') {
        if (net.role === 1) {
          appState.p1Id = f.id;
          net.sendPick({ p1Id: f.id, ready: false });
        } else {
          appState.p2Id = f.id;
          net.sendPick({ p2Id: f.id, ready: false });
        }
      } else if (appState.mode === 'arcade') {
        appState.p1Id = f.id;
      } else {
        if (appState.selectingFor === 1) {
          appState.p1Id = f.id;
          appState.selectingFor = 2; // Auto-advance to P2 pick!
        } else {
          appState.p2Id = f.id;
          if (f.homeStage && STAGE_MAP[f.homeStage]) {
            appState.stageId = f.homeStage;
          }
        }
      }
      renderSelectUI();
    });

    rosterGrid.appendChild(card);
  }

  // Stage Dropdown
  renderStageDropdown();

  // Fighter Previews
  const p1Label = appState.mode === 'net' && net.role === 1 ? 'JUGADOR 1 (TÚ)' : 'JUGADOR 1';
  renderPreview('preview-p1', FIGHTER_MAP[appState.p1Id], p1Label);
  if (appState.mode === 'arcade') {
    const el = document.getElementById('preview-p2');
    const isMirrorBoss = appState.p1Id === 'ron';
    el.innerHTML = `
      <div style="text-align:center;margin:auto 0;">
        <div style="font-size:32px;">🏆</div>
        <h3 style="margin:4px 0;color:#facc15;">TORNEO MUELLE</h3>
        <p style="font-size:11.5px;color:#cbd5e1;margin:4px 0;line-height:1.45;">
          <strong>10 rondas</strong> por toda la empresa:<br>
          · 9 rivales en sus propios escenarios<br>
          · Mapa de ruta entre combates<br>
          · <strong>10.º Jefe Final:</strong> ${isMirrorBoss ? 'RON TURBO (Otro color)' : 'RON · Campa'}
        </p>
      </div>
    `;
  } else {
    const p2Label =
      appState.mode === 'net'
        ? net.role === 2
          ? 'JUGADOR 2 (TÚ)'
          : 'JUGADOR 2'
        : appState.mode === '2p'
          ? 'JUGADOR 2'
          : 'RIVAL CPU';
    renderPreview('preview-p2', FIGHTER_MAP[appState.p2Id], p2Label);
  }

  prefetchFightAssets(appState.p1Id, appState.p2Id, appState.stageId);
}

function applySelectedStage(stageId, { playAudio = true } = {}) {
  if (!STAGE_MAP[stageId]) return;
  if (appState.mode === 'net' && net.role !== 1) {
    netRoomStatusEl.textContent = 'ℹ️ Solo el Anfitrión (J1) puede cambiar el escenario';
    if (selectStage) selectStage.value = appState.stageId;
    return;
  }
  appState.stageId = stageId;
  if (playAudio) {
    soundEngine.playSelect();
    soundEngine.playStageAnnounce(stageId);
  }
  if (appState.mode === 'net' && net.role === 1) {
    net.sendPick({ stageId });
  }
  renderSelectUI();
}

selectStage?.addEventListener('change', (e) => {
  applySelectedStage(e.target.value);
});

btnRandomStage?.addEventListener('click', () => {
  const pool = STAGES.filter((s) => s.id !== appState.stageId);
  const picked = pool[Math.floor(Math.random() * pool.length)] || STAGES[0];
  applySelectedStage(picked.id);
});

function renderStageDropdown() {
  if (!selectStage) return;
  const p1Home = FIGHTER_MAP[appState.p1Id]?.homeStage;
  const p2Home = FIGHTER_MAP[appState.p2Id]?.homeStage;
  selectStage.innerHTML = '';
  for (const st of STAGES) {
    const opt = document.createElement('option');
    opt.value = st.id;
    let ownerTag = '';
    if (st.id === p1Home && appState.mode !== 'arcade' && st.id === p2Home) {
      ownerTag = ' ★ (J1 y Rival)';
    } else if (st.id === p1Home) {
      ownerTag = ' ★ (J1)';
    } else if (appState.mode !== 'arcade' && st.id === p2Home) {
      ownerTag = appState.mode === '2p' || appState.mode === 'net' ? ' ★ (J2)' : ' ★ (Rival)';
    }
    opt.textContent = `${st.name}${ownerTag}`;
    opt.title = st.subtitle || st.description || st.name;
    selectStage.appendChild(opt);
  }
  selectStage.value = STAGE_MAP[appState.stageId] ? appState.stageId : STAGES[0].id;
  const isLockedGuest = appState.mode === 'net' && net.role !== 1;
  selectStage.disabled = isLockedGuest;
  if (btnRandomStage) btnRandomStage.disabled = isLockedGuest;
}

function renderPreview(elId, f, label) {
  const el = document.getElementById(elId);
  const homeName = STAGE_MAP[f.homeStage]?.name || '';
  const canPickHome = appState.mode !== 'arcade' && !(appState.mode === 'net' && net.role !== 1);
  const isHomeActive = appState.mode !== 'arcade' && appState.stageId === f.homeStage;
  const stageBadgeLabel = isHomeActive
    ? `📍 ${homeName} ✓`
    : canPickHome
      ? `📍 ${homeName} · Usar`
      : `📍 ${homeName}`;
  el.innerHTML = `
    <div class="preview-top">
      <img src="assets/portraits/${f.id}_card.png?v=71" alt="${f.name}" />
      <div class="preview-meta">
        <div style="font-size:10px;font-weight:900;color:#38bdf8;">${label}</div>
        <h3>${f.name}</h3>
        <div class="role">${f.title}</div>
        <button type="button" class="preview-stage-btn${isHomeActive ? ' active' : ''}" ${canPickHome ? '' : 'disabled'} title="${canPickHome ? 'Elegir escenario propio de ' + f.name : 'Escenario asignado'}">${stageBadgeLabel}</button>
      </div>
    </div>
    <div>
      <div class="stat-row"><span>VEL</span><div class="stat-bar"><i style="width:${f.stats.speed * 10}%"></i></div></div>
      <div class="stat-row"><span>FUE</span><div class="stat-bar"><i style="width:${f.stats.power * 10}%"></i></div></div>
      <div class="stat-row"><span>DEF</span><div class="stat-bar"><i style="width:${f.stats.defense * 10}%"></i></div></div>
    </div>
    <div class="special-box">
      <strong>✨ ↓↘→+👊 ${f.special.name}</strong>
      ${f.special.desc}
      ${f.antiAir ? `<div style="margin-top:4px;color:#7dd3fc;"><strong>🛡️ →↓↘+👊 ANTI: ${f.antiAir.name}</strong></div>` : ''}
      ${f.superSpecial ? `<div style="margin-top:4px;color:#fb923c;"><strong>🔥 SÚPER (100%): ${f.superSpecial.name}</strong> — ${f.superSpecial.desc}</div>` : ''}
      <div style="margin-top:4px;color:#67e8f9;"><strong>🌀 ←↓←+🦶 PATADA REMOLINO</strong></div>
    </div>
    <div class="quote-line">"${f.quotes.intro}"</div>
  `;
  const stageBtn = el.querySelector('.preview-stage-btn');
  if (stageBtn && canPickHome && f.homeStage) {
    stageBtn.addEventListener('click', () => applySelectedStage(f.homeStage));
  }
}

// --- Start Match / Arcade Ladder ---
document.getElementById('btn-start-fight').addEventListener('click', () => {
  soundEngine.playConfirm();
  if (appState.mode === 'net') {
    if (net.role === 1) {
      if (!net.room?.hasGuest) {
        netRoomStatusEl.textContent = `⏳ Falta el Jugador 2 (pásale el código #${net.room?.code || ''})`;
        return;
      }
      net.sendStartMatch();
    } else if (net.role === 2) {
      net.sendPick({ p2Id: appState.p2Id, ready: !net.room?.p2Ready });
    }
    return;
  }
  if (appState.mode === 'arcade') {
    // Build 10-stage company conquest ladder: 9 distinct rivals in their own homeStage + Final Boss RON
    const pool = FIGHTERS.filter((f) => f.id !== 'ron' && f.id !== appState.p1Id);
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 9);
    const boss = FIGHTER_MAP.ron;
    const isMirrorBoss = appState.p1Id === 'ron';
    const ladder = shuffled.map((opp, idx) => ({
      opponent: opp,
      stage: STAGE_MAP[opp.homeStage] || STAGE_MAP.almacen,
      difficulty: appState.difficulty,
      arcadeProgress: idx / 9,
      label: `COMBATE ${idx + 1} / 10`,
      isBoss: false,
    }));
    ladder.push({
      opponent: boss,
      stage: STAGE_MAP[boss.homeStage] || STAGE_MAP.campa,
      difficulty: appState.difficulty,
      arcadeProgress: 1.0,
      label: isMirrorBoss ? 'GRAN FINAL · RON VS RON TURBO' : 'GRAN FINAL · JEFE RON',
      isBoss: true,
    });
    appState.arcadeLadder = ladder;
    appState.arcadeIndex = 0;
    appState.arcadeScore = 0;
    appState.arcadeRunSaved = false;
    appState.arcadeRunToken = '';
    fetch(apiUrl('api/arcade/start'), { method: 'POST' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && d.token) appState.arcadeRunToken = d.token;
      })
      .catch(() => {});
    showArcadeRouteMap();
  } else if (appState.mode === 'dojo') {
    openDojoMode(appState.p1Id, appState.p2Id);
  } else {
    launchMatch({
      p1: FIGHTER_MAP[appState.p1Id],
      p2: FIGHTER_MAP[appState.p2Id],
      stage: STAGE_MAP[appState.stageId],
      difficulty: appState.difficulty,
      label: STAGE_MAP[appState.stageId].name,
    });
  }
});

const ARCADE_MAP_SLOTS = [
  { defaultFighter: 'rafa', dept: 'RECEPCIÓN', x: 12, y: 82 },
  { defaultFighter: 'alvaro', dept: 'CUBÍCULOS', x: 13, y: 59 },
  { defaultFighter: 'zurita', dept: 'OFICINAS', x: 28, y: 63 },
  { defaultFighter: 'abuelo', dept: 'DESPACHO', x: 11, y: 33 },
  { defaultFighter: 'cuerpo', dept: 'SERVIDORES IT', x: 24, y: 21 },
  { defaultFighter: 'mario', dept: 'CAFETERÍA', x: 39, y: 14 },
  { defaultFighter: 'perilla', dept: 'PASILLO 14', x: 37, y: 46 },
  { defaultFighter: 'lolo', dept: 'TARIMAS', x: 46, y: 36 },
  { defaultFighter: 'castro', dept: 'RETRÁCTIL', x: 55, y: 26 },
  { defaultFighter: 'carmen', dept: 'TALLER', x: 47, y: 84 },
  { defaultFighter: 'davide', dept: 'CINTAS', x: 56, y: 59 },
  { defaultFighter: 'victor', dept: 'FRIGORÍFICO', x: 69, y: 46 },
  { defaultFighter: 'luise', dept: 'MUELLE 1', x: 64, y: 76 },
  { defaultFighter: 'belinchon', dept: 'MUELLE 2', x: 73, y: 67 },
  { defaultFighter: 'douglas', dept: 'PASILLO 16', x: 81, y: 59 },
  { defaultFighter: 'valeria', dept: 'CARGA AÉREA', x: 63, y: 16 },
  { defaultFighter: 'loren', dept: 'RECAMBIOS', x: 76, y: 31 },
  { defaultFighter: 'elena', dept: 'HELIPUERTO', x: 86, y: 15 },
  { defaultFighter: 'agus', dept: 'VIAL CAZA', x: 91, y: 49 },
];
const ARCADE_BOSS_SLOT = { defaultFighter: 'ron', dept: 'CAMPA', x: 88, y: 82 };

let arcadeMapTimers = [];

function clearArcadeMapTimers() {
  for (const t of arcadeMapTimers) {
    clearTimeout(t);
  }
  arcadeMapTimers = [];
}

function buildArcadeMapSlotsForRun(p1Id, ladder) {
  const ladderIds = new Set(ladder.filter((s) => !s.isBoss).map((s) => s.opponent.id));
  const slots = ARCADE_MAP_SLOTS.map((s) => ({ ...s, fighterId: s.defaultFighter }));

  if (p1Id !== 'palmero' && p1Id !== 'ron') {
    const idx = slots.findIndex((s) => s.fighterId === p1Id);
    if (idx !== -1) {
      slots[idx].fighterId = 'palmero';
    }
  } else if (p1Id === 'ron' && ladderIds.has('palmero')) {
    const replaceIdx = slots.findIndex((s) => !ladderIds.has(s.fighterId));
    if (replaceIdx !== -1) {
      slots[replaceIdx].fighterId = 'palmero';
    }
  }

  return slots.map((s) => ({
    key: s.fighterId,
    fighter: FIGHTER_MAP[s.fighterId] || FIGHTER_MAP.palmero,
    dept: s.dept,
    x: s.x,
    y: s.y,
    isBoss: false,
  }));
}

function showArcadeRouteMap() {
  clearArcadeMapTimers();
  appState.arcadeCheckpointScore = appState.arcadeScore || 0;
  document.getElementById('modal-result').classList.remove('open');
  document.getElementById('modal-pause').classList.remove('open');

  const ladder = appState.arcadeLadder;
  const curIdx = appState.arcadeIndex;
  const step = ladder[curIdx];
  const p1 = FIGHTER_MAP[appState.p1Id] || FIGHTER_MAP.palmero;
  const isMirrorBoss = step.isBoss && appState.p1Id === 'ron';

  // Top-left P1 HUD box
  const p1HudEl = document.getElementById('arcade-map-p1');
  if (p1HudEl) {
    const progressPct = Math.max(12, Math.round(((10 - curIdx) / 10) * 100));
    p1HudEl.innerHTML = `
      <img src="assets/heads/${p1.id}.png?v=72" alt="${p1.name}" />
      <div class="map-p1-info">
        <div class="map-p1-name">JUGADOR: ${p1.name.toUpperCase()}</div>
        <div class="map-p1-bar"><i style="width:${progressPct}%"></i></div>
      </div>
    `;
  }

  // Top-right Score HUD box
  const scoreEl = document.getElementById('arcade-map-score');
  if (scoreEl) {
    scoreEl.textContent = `PUNTOS: ${(appState.arcadeScore || 0).toLocaleString('es-ES')}`;
  }
  const progressEl = document.getElementById('arcade-map-progress');
  if (progressEl) {
    progressEl.textContent = `COMBATE ${curIdx + 1} / ${ladder.length}`;
  }

  // Build 19 companion department nodes + 1 Final Boss Ron node (20 total)
  const regularSlots = buildArcadeMapSlotsForRun(appState.p1Id, ladder);
  const bossSlot = {
    key: '__boss__',
    fighter: FIGHTER_MAP.ron,
    dept: ARCADE_BOSS_SLOT.dept,
    x: ARCADE_BOSS_SLOT.x,
    y: ARCADE_BOSS_SLOT.y,
    isBoss: true,
  };
  const allSlots = [...regularSlots, bossSlot];
  const slotByKey = {};
  for (const s of allSlots) {
    slotByKey[s.key] = s;
  }

  const getStepSlot = (idx) => {
    const item = ladder[idx];
    if (!item) return regularSlots[0];
    if (item.isBoss) return bossSlot;
    return slotByKey[item.opponent.id] || regularSlots[idx % regularSlots.length];
  };

  const defeatedKeys = new Set();
  for (let i = 0; i < curIdx; i++) {
    const s = getStepSlot(i);
    if (s) defeatedKeys.add(s.key);
  }

  const targetSlot = getStepSlot(curIdx);
  const prevCoords = curIdx === 0 ? { x: 6, y: 90 } : getStepSlot(curIdx - 1);

  // Render completed route segments (0 .. curIdx - 1)
  const svg = document.getElementById('arcade-map-svg');
  svg.innerHTML = '';
  const drawRouteLine = (x1, y1, x2, y2, isActiveTarget) => {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', `${x1 * 10}`);
    line.setAttribute('y1', `${y1 * 5.625}`);
    line.setAttribute('x2', `${x2 * 10}`);
    line.setAttribute('y2', `${y2 * 5.625}`);
    line.setAttribute('stroke', isActiveTarget ? '#fb923c' : '#f97316');
    line.setAttribute('stroke-width', isActiveTarget ? '4.5' : '3.5');
    line.setAttribute('stroke-dasharray', '10 7');
    line.setAttribute('stroke-linecap', 'round');
    if (!isActiveTarget) line.setAttribute('opacity', '0.78');
    svg.appendChild(line);
  };

  for (let i = 0; i < curIdx; i++) {
    const fromPt = i === 0 ? { x: 6, y: 90 } : getStepSlot(i - 1);
    const toPt = getStepSlot(i);
    drawRouteLine(fromPt.x, fromPt.y, toPt.x, toPt.y, false);
  }

  // Render all 20 department nodes
  const nodesWrap = document.getElementById('arcade-map-nodes');
  nodesWrap.innerHTML = '';
  const nodeEls = {};

  for (const s of allSlots) {
    const isDefeated = defeatedKeys.has(s.key);
    const node = document.createElement('div');
    const cls = ['map-node'];
    if (isDefeated) cls.push('done');
    if (s.isBoss) cls.push('boss');
    node.className = cls.join(' ');
    node.style.left = `${s.x}%`;
    node.style.top = `${s.y}%`;

    const medallion = document.createElement('div');
    medallion.className = 'map-node-medallion';

    const img = document.createElement('img');
    img.src = `assets/heads/${s.fighter.id}.png?v=72`;
    img.alt = s.fighter.name;
    if (s.isBoss && appState.p1Id === 'ron') {
      img.style.filter = 'hue-rotate(155deg) saturate(1.25)';
    }
    medallion.appendChild(img);

    if (isDefeated) {
      const ko = document.createElement('div');
      ko.className = 'map-node-ko';
      ko.textContent = 'K.O.';
      medallion.appendChild(ko);
    }

    const stLabel = document.createElement('div');
    stLabel.className = 'node-stage';
    if (s.isBoss) {
      stLabel.textContent = appState.p1Id === 'ron' ? 'JEFE FINAL: RON TURBO' : 'JEFE FINAL: RON';
    } else {
      stLabel.textContent = `${s.fighter.name.toUpperCase()} · ${s.dept}`;
    }

    node.append(medallion, stLabel);
    nodesWrap.appendChild(node);
    nodeEls[s.key] = node;
  }

  // Place truck at previous department
  const truck = document.getElementById('arcade-map-truck');
  truck.style.transition = 'none';
  truck.style.left = `${prevCoords.x}%`;
  truck.style.top = `${prevCoords.y}%`;
  truck.classList.toggle('flip-left', targetSlot.x < prevCoords.x);
  void truck.offsetWidth;

  const destEl = document.getElementById('arcade-map-dest');
  let launched = false;
  const go = () => {
    if (launched) return;
    launched = true;
    clearArcadeMapTimers();
    launchCurrentMatch();
  };

  document.getElementById('btn-arcade-map-go').onclick = () => {
    soundEngine.playConfirm();
    go();
  };

  // Lock onto the selected rival & drive the truck along the dashed path
  const lockTargetAndDriveTruck = () => {
    for (const el of Object.values(nodeEls)) {
      el.classList.remove('roulette-active');
    }
    const winNode = nodeEls[targetSlot.key];
    if (winNode) {
      winNode.classList.add('current');
      const nextBanner = document.createElement('div');
      nextBanner.className = 'map-node-next-banner';
      nextBanner.textContent = '★ NEXT FIGHT ★';
      const vsTag = document.createElement('div');
      vsTag.className = 'map-node-vs-tag';
      vsTag.textContent = 'VS';
      winNode.append(nextBanner, vsTag);
    }

    soundEngine.playConfirm();
    const targetName = isMirrorBoss ? 'RON TURBO' : targetSlot.fighter.name.toUpperCase();
    destEl.textContent = `SIGUIENTE DESTINO: ${targetName} (${targetSlot.dept}) · COMBATE ${curIdx + 1} / ${ladder.length}`;

    drawRouteLine(prevCoords.x, prevCoords.y, targetSlot.x, targetSlot.y, true);
    truck.style.transition = '';
    truck.classList.toggle('flip-left', targetSlot.x < prevCoords.x);
    requestAnimationFrame(() => {
      truck.style.left = `${targetSlot.x}%`;
      truck.style.top = `${targetSlot.y}%`;
    });

    arcadeMapTimers.push(setTimeout(go, 1750));
  };

  // Phase 1: Street Fighter Roulette across remaining undefeated rivals
  const candidates = regularSlots.filter((s) => !defeatedKeys.has(s.key));
  if (!step.isBoss && candidates.length > 1) {
    destEl.textContent = `🎲 SORTEANDO RIVAL... · COMBATE ${curIdx + 1} / ${ladder.length}`;
    const hopDelays = [0, 80, 160, 245, 335, 430, 535, 650, 780, 925, 1090];
    let lastPickedKey = null;

    hopDelays.forEach((delay, idx) => {
      const t = setTimeout(() => {
        for (const el of Object.values(nodeEls)) {
          el.classList.remove('roulette-active');
        }
        let pool = candidates.filter((c) => c.key !== lastPickedKey);
        if (idx === hopDelays.length - 1) {
          pool = candidates.filter((c) => c.key !== targetSlot.key);
        }
        const pick = pool[Math.floor(Math.random() * pool.length)] || candidates[0];
        lastPickedKey = pick.key;
        const el = nodeEls[pick.key];
        if (el) el.classList.add('roulette-active');
        soundEngine.playSelect();
      }, delay);
      arcadeMapTimers.push(t);
    });

    arcadeMapTimers.push(setTimeout(lockTargetAndDriveTruck, 1280));
  } else {
    destEl.textContent = `⚠️ ¡JEFE FINAL EN LA CAMPA! · COMBATE ${curIdx + 1} / ${ladder.length}`;
    [0, 200, 400].forEach((delay) => {
      arcadeMapTimers.push(
        setTimeout(() => {
          const bossEl = nodeEls[bossSlot.key];
          if (bossEl) bossEl.classList.toggle('roulette-active');
          soundEngine.playSelect();
        }, delay)
      );
    });
    arcadeMapTimers.push(setTimeout(lockTargetAndDriveTruck, 620));
  }

  showScreen('arcadeMap');
}

function launchCurrentMatch() {
  // Retrying a lost fight restarts from the score you had when that fight began
  if (typeof appState.arcadeCheckpointScore === 'number') {
    appState.arcadeScore = appState.arcadeCheckpointScore;
  }
  const step = appState.arcadeLadder[appState.arcadeIndex];
  const ladderLen = Math.max(2, appState.arcadeLadder.length);
  const arcadeProgress = typeof step.arcadeProgress === 'number'
    ? step.arcadeProgress
    : appState.arcadeIndex / (ladderLen - 1);
  launchMatch({
    p1: FIGHTER_MAP[appState.p1Id],
    p2: step.opponent,
    stage: step.stage,
    difficulty: appState.difficulty || step.difficulty,
    label: `${step.label} · ${step.stage.name}`,
    isArcadeBoss: Boolean(step.isBoss),
    arcadeProgress,
  });
}

function launchMatch({ p1, p2, stage, difficulty, label, isArcadeBoss = false, arcadeProgress = 1.0 }) {
  clearPendingVs();
  document.getElementById('modal-result').classList.remove('open');
  document.getElementById('modal-pause').classList.remove('open');

  // Show dramatic VS Splash Screen first
  document.getElementById('vs-stage-label').textContent = label;
  document.getElementById('vs-p1').innerHTML = `
    <img src="assets/portraits/${p1.id}_card.png?v=71" alt="${p1.name}" />
    <h3>${p1.name}</h3>
    <p>"${p1.quotes.intro}"</p>
  `;
  const isMirror = p1.id === p2.id;
  document.getElementById('vs-p2').innerHTML = `
    <img src="assets/portraits/${p2.id}_card.png?v=71" alt="${p2.name}" ${isMirror ? 'style="filter:hue-rotate(155deg) saturate(1.25);"' : ''} />
    <h3>${isMirror ? `${p2.name} (TURBO)` : p2.name}</h3>
    <p>"${p2.quotes.intro}"</p>
  `;

  showScreen('vs');
  let fightStarted = false;
  const spritesPromise = Promise.all([
    ensureSpritesReady([p1.id, p2.id], 25000),
    ensureStageImageReady(stage.id),
    Promise.race([
      soundEngine.preloadMatchVoices(p1.id, p2.id, stage.id),
      new Promise((r) => setTimeout(r, 2200)),
    ]),
  ]);
  const startAt = performance.now();
  const beginFight = async () => {
    if (fightStarted) return;
    fightStarted = true;
    clearPendingVs();
    while (!areBodySpritesReady([p1.id, p2.id])) {
      if (!screens.vs.classList.contains('active')) return;
      const lbl = document.getElementById('vs-stage-label');
      if (lbl) lbl.textContent = `⏳ Cargando cuerpos (${p1.name} y ${p2.name})...`;
      await Promise.all([
        ensureSpritesReady([p1.id, p2.id], 15000),
        ensureStageImageReady(stage.id),
      ]);
      if (!areBodySpritesReady([p1.id, p2.id])) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
    await spritesPromise.catch(() => {});
    if (!screens.vs.classList.contains('active')) return;
    showScreen('fight');
    updateTouchControlsVisibility();
    engine.startMatch({
      p1Config: p1,
      p2Config: p2,
      stage,
      mode: appState.mode,
      difficulty,
      initialScore: appState.arcadeScore,
      isArcadeBoss,
      arcadeProgress,
    });
  };

  activeVsClickHandler = beginFight;
  screens.vs.addEventListener('click', beginFight);
  vsTimeout = setTimeout(beginFight, 6500);
  soundEngine.playVoiceSequence(
    [`announcer:name_${p1.id}`, 'announcer:versus', `announcer:name_${p2.id}`],
    {
      fallbackText: `${p1.name} versus ${p2.name}`,
      pitch: 0.8,
      rate: 1.05,
      urgent: true,
      preferClipOnly: false,
      overlapTailMs: 0,
      onComplete: () => {
        if (fightStarted) return;
        if (vsTimeout) {
          clearTimeout(vsTimeout);
          vsTimeout = null;
        }
        const elapsed = performance.now() - startAt;
        const waitMore = Math.max(260, 2100 - elapsed);
        vsTimeout = setTimeout(beginFight, waitMore);
      },
    }
  );
}

function launchNetMatch() {
  clearPendingVs();
  const session = ++netState.vsSession;
  netState.fightStarted = false;
  netState.guestStarting = false;
  netState.localBodiesReady = false;
  netState.bothVsReady = false;
  netState.pendingSnap = null;
  netState.guestRematchRequested = false;
  resetNetInputs();
  document.getElementById('modal-result').classList.remove('open');
  document.getElementById('modal-pause').classList.remove('open');

  const p1 = FIGHTER_MAP[appState.p1Id];
  const p2 = FIGHTER_MAP[appState.p2Id];
  const stage = STAGE_MAP[appState.stageId];

  document.getElementById('vs-stage-label').textContent = `${stage.name} · SALA #${net.room?.code || ''}`;
  document.getElementById('vs-p1').innerHTML = `
    <img src="assets/portraits/${p1.id}_card.png?v=71" alt="${p1.name}" />
    <h3>${p1.name} ${net.role === 1 ? '(TÚ)' : ''}</h3>
    <p>"${p1.quotes.intro}"</p>
  `;
  document.getElementById('vs-p2').innerHTML = `
    <img src="assets/portraits/${p2.id}_card.png?v=71" alt="${p2.name}" />
    <h3>${p2.name} ${net.role === 2 ? '(TÚ)' : ''}</h3>
    <p>"${p2.quotes.intro}"</p>
  `;

  showScreen('vs');
  netState.hostStartHandler = null;

  const vsLbl = document.getElementById('vs-stage-label');
  const defaultVsLabel = `${stage.name} · SALA #${net.room?.code || ''}`;
  soundEngine.preloadMatchVoices(p1.id, p2.id, stage.id).catch(() => {});

  const markLocalVsReady = async () => {
    const ok = await ensureBothBodiesForNetMatch(p1, p2, stage, session, defaultVsLabel);
    if (!ok || netState.fightStarted) return false;
    netState.localBodiesReady = true;
    if (vsLbl) {
      vsLbl.textContent = netState.bothVsReady
        ? `${defaultVsLabel} · ✅ ¡Cuerpos listos! Iniciando combate...`
        : `${defaultVsLabel} · ✅ Tus cuerpos listos · ⏳ Esperando al otro móvil...`;
    }
    net.sendVsReady();
    return true;
  };

  if (net.role === 1) {
    let hostStarted = false;
    let hostVoiceDone = false;
    const startAt = performance.now();
    const hostBeginFight = async () => {
      if (hostStarted || appState.mode !== 'net' || netState.vsSession !== session) return;
      hostStarted = true;
      if (!areBodySpritesReady([p1.id, p2.id])) {
        const ok = await ensureBothBodiesForNetMatch(p1, p2, stage, session, defaultVsLabel);
        if (!ok) {
          hostStarted = false;
          return;
        }
      }
      netState.localBodiesReady = true;
      netState.fightStarted = true;
      netState.hostStartHandler = null;
      clearPendingVs();
      net.sendBeginFight();
      netRolePillEl.textContent = `📡 TÚ: J1 (AZUL) · SALA #${net.room?.code || ''}`;
      netRolePillEl.style.display = 'block';
      showScreen('fight');
      updateTouchControlsVisibility();
      engine.startMatch({
        p1Config: p1,
        p2Config: p2,
        stage,
        mode: 'net_host',
        difficulty: 'normal',
        initialScore: 0,
      });
    };

    netState.hostStartHandler = () => {
      if (hostStarted || appState.mode !== 'net' || netState.vsSession !== session) return;
      if (!netState.localBodiesReady) return;
      if (hostVoiceDone) {
        hostBeginFight();
      } else {
        const elapsed = performance.now() - startAt;
        const waitMore = Math.max(150, 1800 - elapsed);
        if (vsTimeout) clearTimeout(vsTimeout);
        vsTimeout = setTimeout(hostBeginFight, waitMore);
      }
    };

    activeVsClickHandler = () => {
      if (!netState.localBodiesReady || !netState.bothVsReady) {
        if (vsLbl) {
          vsLbl.textContent = !netState.localBodiesReady
            ? `${defaultVsLabel} · ⏳ Espera, cargando cuerpos de luchadores...`
            : `${defaultVsLabel} · ⏳ Esperando a que el otro móvil cargue los cuerpos...`;
        }
        return;
      }
      hostBeginFight();
    };
    screens.vs.addEventListener('click', activeVsClickHandler);
    // Generous safety fallback only for genuine stalled peer, never skips body loading
    vsTimeout = setTimeout(hostBeginFight, 30000);
    markLocalVsReady().then((ready) => {
      if (ready && netState.bothVsReady && typeof netState.hostStartHandler === 'function') {
        netState.hostStartHandler();
      }
    });

    soundEngine.playVoiceSequence(
      [`announcer:name_${p1.id}`, 'announcer:versus', `announcer:name_${p2.id}`],
      {
        fallbackText: `${p1.name} versus ${p2.name}`,
        pitch: 0.8,
        rate: 1.05,
        urgent: true,
        preferClipOnly: false,
        overlapTailMs: 0,
        onComplete: () => {
          hostVoiceDone = true;
          if (netState.localBodiesReady && netState.bothVsReady && !hostStarted) {
            hostBeginFight();
          }
        },
      }
    );
  } else {
    activeVsClickHandler = () => {
      if (vsLbl && !netState.localBodiesReady) {
        vsLbl.textContent = `${defaultVsLabel} · ⏳ Descargando cuerpos antes de empezar...`;
      }
    };
    screens.vs.addEventListener('click', activeVsClickHandler);
    markLocalVsReady();
    soundEngine.playVoiceSequence(
      [`announcer:name_${p1.id}`, 'announcer:versus', `announcer:name_${p2.id}`],
      {
        fallbackText: `${p1.name} versus ${p2.name}`,
        pitch: 0.8,
        rate: 1.05,
        urgent: true,
        preferClipOnly: false,
        overlapTailMs: 0,
      }
    );
  }
}

function sanitizeRankingName(raw) {
  return String(raw || '')
    .replace(/[^0-9A-Za-zÁÉÍÓÚÜÑáéíóúüñ .\-_]/g, '')
    .trim()
    .slice(0, 14);
}

async function postScoreToRanking({ name, score, fighterId, fightsWon, completed }) {
  const cleanName = sanitizeRankingName(name);
  if (cleanName.length < 2) {
    const err = new Error('Pon un nombre de al menos 2 letras.');
    err.isValidation = true;
    throw err;
  }
  const res = await fetch(apiUrl('api/scores'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: cleanName,
      score: Math.max(0, Math.round(score || 0)),
      fighterId,
      fightsWon,
      completed: Boolean(completed),
      runToken: appState.arcadeRunToken || '',
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    const err = new Error(data.error || 'No se pudo guardar.');
    err.status = res.status;
    throw err;
  }
  localStorage.setItem(RANKING_NAME_KEY, cleanName);
  return { cleanName, data };
}

function setupArcadeDefeatNameGate({ score, fighterId, fightsWon, retryBtn, onSaved }) {
  const gate = document.getElementById('result-name-gate');
  const nameInput = document.getElementById('result-player-name');
  const saveBtn = document.getElementById('btn-result-save-name');
  const statusEl = document.getElementById('result-name-status');
  if (!gate || !nameInput || !saveBtn || !statusEl) {
    retryBtn.disabled = false;
    retryBtn.textContent = '🔄 REPETIR PARTIDA';
    return;
  }

  gate.style.display = 'block';
  nameInput.value = localStorage.getItem(RANKING_NAME_KEY) || '';
  nameInput.disabled = false;
  saveBtn.disabled = false;
  saveBtn.textContent = '💾 GUARDAR';
  statusEl.style.color = '#fca5a5';
  statusEl.textContent = '';

  let submitting = false;
  let completedSave = false;

  const unlockRetry = () => {
    completedSave = true;
    nameInput.disabled = true;
    saveBtn.disabled = true;
    saveBtn.textContent = '✅ LISTO';
    retryBtn.disabled = false;
    retryBtn.textContent = '🔄 REPETIR PARTIDA';
  };

  const handleSave = async () => {
    if (submitting || completedSave) return;
    const cleanName = sanitizeRankingName(nameInput.value);
    if (cleanName.length < 2) {
      statusEl.style.color = '#fca5a5';
      statusEl.textContent = 'Pon un nombre de al menos 2 letras.';
      nameInput.focus();
      return;
    }
    submitting = true;
    saveBtn.disabled = true;
    statusEl.style.color = '#bae6fd';
    statusEl.textContent = '⏳ Guardando en el ranking...';

    try {
      const { data } = await postScoreToRanking({
        name: cleanName,
        score,
        fighterId,
        fightsWon,
        completed: false,
      });
      soundEngine.playConfirm();
      statusEl.style.color = '#86efac';
      statusEl.textContent = data.rank
        ? `✅ ¡${cleanName.toUpperCase()} guardado en el puesto #${data.rank}!`
        : `✅ ¡Puntuación de ${cleanName.toUpperCase()} guardada!`;
      unlockRetry();
      onSaved?.(data);
    } catch (err) {
      if (err.isValidation || err.status === 400 || err.status === 429) {
        statusEl.style.color = '#fca5a5';
        statusEl.textContent = `⚠️ ${err.message || 'No se pudo guardar.'}`;
        saveBtn.disabled = false;
      } else {
        // Offline / server unreachable: remember name locally so player is never trapped
        localStorage.setItem(RANKING_NAME_KEY, cleanName);
        soundEngine.playConfirm();
        statusEl.style.color = '#fde047';
        statusEl.textContent = '⚠️ Sin conexión al servidor ahora (nombre registrado localmente).';
        unlockRetry();
      }
    } finally {
      submitting = false;
    }
  };

  saveBtn.onclick = handleSave;
  nameInput.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSave();
    }
  };
  setTimeout(() => {
    if (document.getElementById('modal-result')?.classList.contains('open')) {
      nameInput.focus();
      nameInput.select?.();
    }
  }, 120);
}

// --- Post-Match Handler ---
function handleMatchComplete({ winnerIndex, winner, p1Rounds, p2Rounds, score }) {
  appState.arcadeScore = score;
  const modal = document.getElementById('modal-result');
  const heading = document.getElementById('result-heading');
  const portrait = document.getElementById('result-portrait');
  const sub = document.getElementById('result-sub');
  const quote = document.getElementById('result-quote');
  const scoreEl = document.getElementById('result-score');
  const nameGate = document.getElementById('result-name-gate');
  const actions = document.getElementById('result-actions');

  if (nameGate) nameGate.style.display = 'none';
  portrait.src = `assets/portraits/${winner.id}_card.png?v=71`;
  quote.textContent = `"${winner.quotes.win}"`;
  scoreEl.textContent = `Rounds: ${p1Rounds} - ${p2Rounds} · Puntuación: ${score.toLocaleString('es-ES')}`;
  actions.innerHTML = '';

  const p1Won = winnerIndex === 1;

  if (appState.mode === 'net') {
    const iAmWinner = net.role === winnerIndex;
    heading.textContent = iAmWinner ? `🏆 ¡VICTORIA! (${winner.name})` : `🏆 ¡${winner.name} GANA!`;
    sub.textContent = netState.guestRematchRequested
      ? '🔔 ¡El Jugador 2 pide REVANCHA!'
      : `Sala #${net.room?.code || ''} · Victoria del Jugador ${winnerIndex}`;

    if (net.role === 1) {
      actions.appendChild(
        makeResultBtn('🔄 REVANCHA', 'start-fight-btn', () => {
          soundEngine.playConfirm();
          net.sendRematch();
        })
      );
      actions.appendChild(
        makeResultBtn('👥 CAMBIAR LUCHADORES', 'pill-btn', () => {
          soundEngine.playSelect();
          net.sendBackToSelect();
        })
      );
    } else {
      const reqBtn = makeResultBtn('🙋 PEDIR REVANCHA', 'start-fight-btn', () => {
        soundEngine.playConfirm();
        net.sendRematch();
        reqBtn.textContent = '⏳ Petición enviada a J1...';
        reqBtn.disabled = true;
      });
      actions.appendChild(reqBtn);
    }

    actions.appendChild(
      makeResultBtn('🚪 SALIR DE SALA', 'pill-btn', () => {
        soundEngine.playSelect();
        exitNetToMenu();
      })
    );
  } else if (appState.mode === 'arcade') {
    if (p1Won) {
      const hasNext = appState.arcadeIndex + 1 < appState.arcadeLadder.length;
      if (hasNext) {
        heading.textContent = `🏆 ¡${winner.name} GANA EL COMBATE!`;
        sub.textContent = `Superado ${appState.arcadeIndex + 1} de ${appState.arcadeLadder.length}`;
        const nextBtn = makeResultBtn('SIGUIENTE PARADA →', 'start-fight-btn', () => {
          soundEngine.playConfirm();
          appState.arcadeIndex += 1;
          showArcadeRouteMap();
        });
        actions.appendChild(nextBtn);
      } else {
        // Victoria final sobre el Jefe Ron: sin sub-pantallas intermedias, arranca directo el final fluido con música y foto!
        modal.classList.remove('open');
        engine.stop();
        soundEngine.stopVoice();
        showArcadeEnding(winner, {
          previewMode: false,
          arcadeRun: {
            score: appState.arcadeScore,
            fighterId: winner.id,
            fightsWon: appState.arcadeLadder.length,
          },
        });
        return;
      }
    } else {
      heading.textContent = '💥 DERROTA EN EL TORNEO';
      sub.textContent = `${winner.name} te ha mandado a incidencias`;
      scoreEl.textContent = `Combate ${appState.arcadeIndex + 1}/${appState.arcadeLadder.length} · Rounds: ${p1Rounds} - ${p2Rounds} · Puntuación: ${score.toLocaleString('es-ES')}`;

      let savedRankPayload = null;
      const retryBtn = makeResultBtn('🔄 REPETIR PARTIDA', 'start-fight-btn', () => {
        soundEngine.playConfirm();
        launchCurrentMatch();
      });
      retryBtn.disabled = false;
      actions.appendChild(retryBtn);

      const rankBtn = makeResultBtn('🏆 VER RANKING', 'pill-btn', () => {
        soundEngine.playSelect();
        rankingAfterClose = null;
        openRanking(savedRankPayload?.rank || null, savedRankPayload?.scores || null);
      });
      rankBtn.style.borderColor = '#facc15';
      rankBtn.style.color = '#fde047';
      actions.appendChild(rankBtn);

      const lblEl = document.getElementById('result-name-label');
      if (lblEl) lblEl.textContent = '🏆 Guarda tu puntuación en el Ranking (opcional):';

      setupArcadeDefeatNameGate({
        score: appState.arcadeScore,
        fighterId: appState.p1Id,
        fightsWon: appState.arcadeIndex,
        retryBtn,
        onSaved: (data) => {
          savedRankPayload = data;
        },
      });
    }
  } else {
    heading.textContent = `🏆 ¡${winner.name} GANA!`;
    sub.textContent =
      appState.mode === '2p'
        ? `Victoria del Jugador ${winnerIndex}`
        : p1Won
          ? '¡Victoria contra la CPU!'
          : 'La CPU se lleva este combate';

    actions.appendChild(
      makeResultBtn('🔄 REVANCHA', 'start-fight-btn', () => {
        soundEngine.playConfirm();
        modal.classList.remove('open');
        engine.startMatch({
          p1Config: FIGHTER_MAP[appState.p1Id],
          p2Config: FIGHTER_MAP[appState.p2Id],
          stage: STAGE_MAP[appState.stageId],
          mode: appState.mode,
          difficulty: appState.difficulty,
          initialScore: 0,
        });
      })
    );
    actions.appendChild(
      makeResultBtn('👥 CAMBIAR LUCHADORES', 'pill-btn', () => {
        soundEngine.playSelect();
        modal.classList.remove('open');
        engine.stop();
        openSelect(appState.mode);
      })
    );
  }

  if (appState.mode !== 'net') {
    actions.appendChild(
      makeResultBtn('🏠 MENÚ PRINCIPAL', 'pill-btn', () => {
        soundEngine.playSelect();
        modal.classList.remove('open');
        engine.stop();
        soundEngine.playMusic('menu');
        showScreen('title');
      })
    );
  }

  modal.classList.add('open');
}

let endingCutscene = null;

function showArcadeEnding(winner, { previewMode = false, arcadeRun = null } = {}) {
  const bgEl = document.getElementById('ending-bg');
  const topMenuBtn = document.getElementById('btn-ending-top-menu');
  const headlineEl = document.getElementById('ending-headline');
  const textEl = document.getElementById('ending-text');
  const saveScoreBtn = document.getElementById('btn-ending-save-score');
  const nextBtn = document.getElementById('btn-ending-next');
  const replayMainBtn = document.getElementById('btn-ending-replay-main');
  const replayTopBtn = document.getElementById('btn-ending-replay');
  const menuBtn = document.getElementById('btn-ending-menu');
  const galleryBar = document.getElementById('ending-gallery-bar');
  const charSelect = document.getElementById('ending-char-select');
  const headsWrap = document.getElementById('ending-gallery-heads');
  const prevCharBtn = document.getElementById('btn-ending-prev-char');
  const nextCharBtn = document.getElementById('btn-ending-next-char');
  const togglePosterBtn = document.getElementById('btn-ending-toggle-poster');
  const endingCanvas = document.getElementById('ending-canvas');

  if (!endingCutscene && endingCanvas) {
    endingCutscene = new EndingCutscenePlayer(endingCanvas, headImages, ensureSpritesReady);
  }

  if (galleryBar) {
    galleryBar.style.display = previewMode ? 'flex' : 'none';
  }

  let currentIdx = Math.max(
    0,
    FIGHTERS.findIndex((f) => f.id === (winner?.id || 'zurita'))
  );
  let activeMode = 'character'; // 'character' | 'apoteosico'

  if (previewMode && charSelect && headsWrap) {
    charSelect.innerHTML = '';
    headsWrap.innerHTML = '';
    FIGHTERS.forEach((f, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${idx + 1}/${FIGHTERS.length} · ${f.name} (${f.title})`;
      charSelect.appendChild(opt);

      const hBtn = document.createElement('button');
      hBtn.type = 'button';
      hBtn.className = 'ending-head-btn';
      hBtn.title = `${idx + 1}. ${f.name}`;
      const img = document.createElement('img');
      img.src = `assets/heads/${f.id}.png?v=74`;
      img.alt = f.name;
      hBtn.appendChild(img);
      hBtn.onclick = () => {
        soundEngine.playSelect();
        loadFighterEnding(idx, 'character');
      };
      headsWrap.appendChild(hBtn);
    });

    charSelect.onchange = (e) => {
      soundEngine.playSelect();
      loadFighterEnding(Number(e.target.value) || 0, 'character');
    };
    if (prevCharBtn) {
      prevCharBtn.onclick = () => {
        soundEngine.playSelect();
        loadFighterEnding((currentIdx - 1 + FIGHTERS.length) % FIGHTERS.length, 'character');
      };
    }
    if (nextCharBtn) {
      nextCharBtn.onclick = () => {
        soundEngine.playSelect();
        loadFighterEnding((currentIdx + 1) % FIGHTERS.length, 'character');
      };
    }
  }

  const getActiveFighter = () => FIGHTERS[currentIdx] || winner || FIGHTERS[0];

  const syncModeButtons = () => {
    if (activeMode === 'apoteosico') {
      if (nextBtn) nextBtn.textContent = '🎬 VER ESCENA DEL CAMPEÓN';
      if (togglePosterBtn) togglePosterBtn.textContent = '🎬 Escena Campeón';
      if (saveScoreBtn) {
        saveScoreBtn.style.display = arcadeRun && !appState.arcadeRunSaved ? 'inline-flex' : 'none';
      }
    } else {
      if (nextBtn) nextBtn.textContent = '🥂 FINAL APOTEÓSICO →';
      if (togglePosterBtn) togglePosterBtn.textContent = '🥂 Final Apoteósico';
      if (saveScoreBtn) saveScoreBtn.style.display = 'none';
    }
  };

  const loadFighterEnding = (idx, mode = 'character', { keepMusic = false } = {}) => {
    currentIdx = idx;
    activeMode = mode;
    const f = getActiveFighter();
    const stageId = f.homeStage || 'campa';
    if (bgEl) bgEl.style.backgroundImage = `url('assets/stages/${stageId}.jpg?v=74')`;
    if (charSelect) charSelect.value = String(currentIdx);
    if (headsWrap) {
      Array.from(headsWrap.children).forEach((el, i) => {
        el.classList.toggle('active', i === currentIdx);
      });
    }
    syncModeButtons();
    if (endingCutscene) {
      endingCutscene.start(f, {
        mode: activeMode,
        autoAdvance: activeMode === 'character',
        keepMusic,
        onPhaseText: (headTxt, bodyTxt) => {
          if (headlineEl && headlineEl.textContent !== headTxt) headlineEl.textContent = headTxt;
          if (textEl && textEl.textContent !== bodyTxt) textEl.textContent = bodyTxt;
        },
        onModeChange: (newMode) => {
          activeMode = newMode;
          if (bgEl && newMode === 'apoteosico') {
            bgEl.style.backgroundImage = `url('assets/stages/campa.jpg?v=74')`;
          }
          syncModeButtons();
        },
      });
    }
  };

  if (saveScoreBtn) {
    saveScoreBtn.onclick = () => {
      if (!arcadeRun) return;
      soundEngine.playConfirm();
      openSaveScoreModal({
        score: arcadeRun.score,
        fighterId: arcadeRun.fighterId,
        fightsWon: arcadeRun.fightsWon,
        completed: true,
        onDone: () => syncModeButtons(),
      });
    };
  }

  const toggleGrandFinale = () => {
    soundEngine.playConfirm();
    const nextMode = activeMode === 'character' ? 'apoteosico' : 'character';
    loadFighterEnding(currentIdx, nextMode, { keepMusic: true });
  };

  if (nextBtn) nextBtn.onclick = toggleGrandFinale;
  if (togglePosterBtn) togglePosterBtn.onclick = toggleGrandFinale;

  const doReplay = () => {
    soundEngine.playSelect();
    if (!previewMode && activeMode === 'apoteosico') {
      loadFighterEnding(currentIdx, 'character');
    } else if (endingCutscene) {
      endingCutscene.replay();
    }
  };
  if (replayMainBtn) replayMainBtn.onclick = doReplay;
  if (replayTopBtn) replayTopBtn.onclick = doReplay;

  const exitToMenu = () => {
    if (endingCutscene) endingCutscene.stop();
    soundEngine.playSelect();
    soundEngine.playMusic('menu');
    showScreen('title');
  };
  if (menuBtn) menuBtn.onclick = exitToMenu;
  if (topMenuBtn) topMenuBtn.onclick = exitToMenu;

  showScreen('ending');
  loadFighterEnding(currentIdx, 'character');
}

function makeResultBtn(label, cls, onClick) {
  const b = document.createElement('button');
  b.className = cls;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

// --- Arcade Ranking (Top 20 global, stored on server) ---
const RANKING_NAME_KEY = 'streetMuelle.playerName';
const rankingModal = document.getElementById('modal-ranking');
const rankingList = document.getElementById('ranking-list');
const rankingSub = document.getElementById('ranking-sub');
const saveScoreModal = document.getElementById('modal-save-score');
const saveScoreNameInput = document.getElementById('save-score-name');
const saveScoreStatus = document.getElementById('save-score-status');
const saveScoreConfirmBtn = document.getElementById('btn-save-score-confirm');
const saveScoreSkipBtn = document.getElementById('btn-save-score-skip');
let pendingSaveScore = null;

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function renderRanking(scores, highlightRank = null) {
  if (!rankingList) return;
  if (!scores || scores.length === 0) {
    rankingList.innerHTML = '<div class="ranking-empty">Todavía no hay puntuaciones. ¡Sé el primero en el Modo Arcade!</div>';
    return;
  }
  const medals = ['🥇', '🥈', '🥉'];
  rankingList.innerHTML = scores
    .map((s, i) => {
      const f = FIGHTER_MAP[s.fighterId] || FIGHTER_MAP.palmero;
      const cls = ['ranking-row'];
      if (i < 3) cls.push(`top${i + 1}`);
      if (highlightRank === i + 1) cls.push('mine');
      const progress = s.completed ? '👑 Torneo completado' : `${s.fightsWon}/10 combates`;
      const date = s.ts ? new Date(s.ts * 1000).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }) : '';
      return `
        <div class="${cls.join(' ')}">
          <span class="ranking-pos">${medals[i] || i + 1}</span>
          <img src="assets/heads/${f.id}.png?v=76" alt="${escapeHtml(f.name)}" />
          <div class="ranking-name">${escapeHtml(s.name)}
            <small>${escapeHtml(f.name)} · ${progress}${date ? ` · ${date}` : ''}</small>
          </div>
          <span class="ranking-score">${Number(s.score).toLocaleString('es-ES')}</span>
        </div>`;
    })
    .join('');
}

async function openRanking(highlightRank = null, preloaded = null) {
  if (!rankingModal) return;
  rankingModal.classList.add('open');
  if (rankingSub) {
    rankingSub.textContent = highlightRank
      ? `¡Has quedado en el puesto ${highlightRank}!`
      : 'Mejores puntuaciones del Modo Arcade';
  }
  if (preloaded) {
    renderRanking(preloaded, highlightRank);
    return;
  }
  rankingList.innerHTML = '<div class="ranking-empty">Cargando ranking...</div>';
  try {
    const res = await fetch(apiUrl('api/scores'), { cache: 'no-store' });
    const data = await res.json();
    renderRanking(data.scores || [], highlightRank);
  } catch {
    rankingList.innerHTML = '<div class="ranking-empty">⚠️ No se pudo cargar el ranking (¿sin conexión?).</div>';
  }
}

function openSaveScoreModal({ score, fighterId, fightsWon, completed, onDone }) {
  if (!saveScoreModal || appState.arcadeRunSaved) {
    onDone?.();
    return;
  }
  pendingSaveScore = { score: Math.max(0, Math.round(score || 0)), fighterId, fightsWon, completed, onDone };
  const f = FIGHTER_MAP[fighterId] || FIGHTER_MAP.palmero;
  document.getElementById('save-score-title').textContent = completed ? '👑 ¡CAMPEÓN! GUARDA TU RÉCORD' : '💾 GUARDAR PUNTUACIÓN';
  document.getElementById('save-score-points').textContent = `${pendingSaveScore.score.toLocaleString('es-ES')} PTS`;
  document.getElementById('save-score-meta').textContent = completed
    ? `Con ${f.name} · ¡Torneo completado venciendo a RON!`
    : `Con ${f.name} · ${fightsWon} de 10 combates superados`;
  saveScoreNameInput.value = localStorage.getItem(RANKING_NAME_KEY) || '';
  saveScoreStatus.textContent = '';
  saveScoreConfirmBtn.disabled = false;
  saveScoreModal.classList.add('open');
  setTimeout(() => saveScoreNameInput.focus(), 120);
}

function finishSaveScoreFlow() {
  saveScoreModal.classList.remove('open');
  const done = pendingSaveScore?.onDone;
  pendingSaveScore = null;
  done?.();
}

async function submitScore() {
  if (!pendingSaveScore) return;
  const cleanName = sanitizeRankingName(saveScoreNameInput.value);
  if (cleanName.length < 2) {
    saveScoreStatus.textContent = 'Pon un nombre de al menos 2 letras.';
    saveScoreNameInput.focus();
    return;
  }
  saveScoreConfirmBtn.disabled = true;
  saveScoreStatus.style.color = '#bae6fd';
  saveScoreStatus.textContent = '⏳ Guardando...';
  try {
    const { data } = await postScoreToRanking({
      name: cleanName,
      score: pendingSaveScore.score,
      fighterId: pendingSaveScore.fighterId,
      fightsWon: pendingSaveScore.fightsWon,
      completed: pendingSaveScore.completed,
    });
    if (pendingSaveScore.completed) {
      appState.arcadeRunSaved = true;
    }
    soundEngine.playConfirm();
    saveScoreModal.classList.remove('open');
    const done = pendingSaveScore.onDone;
    pendingSaveScore = null;
    await openRanking(data.rank, data.scores);
    // Continue the flow (ending / menu) once the player closes the ranking
    rankingAfterClose = done || null;
  } catch (err) {
    saveScoreStatus.style.color = '#fca5a5';
    saveScoreStatus.textContent = `⚠️ ${err.message || 'Error de conexión.'}`;
    saveScoreConfirmBtn.disabled = false;
  }
}

let rankingAfterClose = null;

saveScoreConfirmBtn?.addEventListener('click', submitScore);
saveScoreNameInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') submitScore();
});
saveScoreSkipBtn?.addEventListener('click', () => {
  soundEngine.playSelect();
  finishSaveScoreFlow();
});
document.getElementById('btn-open-ranking')?.addEventListener('click', () => {
  soundEngine.unlock();
  soundEngine.playSelect();
  rankingAfterClose = null;
  openRanking();
});
document.getElementById('btn-close-ranking')?.addEventListener('click', () => {
  soundEngine.playSelect();
  rankingModal.classList.remove('open');
  const next = rankingAfterClose;
  rankingAfterClose = null;
  next?.();
});

// --- iOS Safari Anti-Zoom & Multi-Touch Guards ---
['gesturestart', 'gesturechange', 'gestureend'].forEach((evt) => {
  document.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
});
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
document.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length > 1) {
      const fightActive = document.getElementById('screen-fight')?.classList.contains('active');
      // On fight screen, allow multi-touch on separate controls without browser pinch-zoom
      if (!fightActive || e.target === document.getElementById('game-canvas')) {
        e.preventDefault();
      }
    }
  },
  { passive: false }
);
document.addEventListener(
  'touchmove',
  (e) => {
    if (
      e.touches.length === 1 &&
      e.target?.closest?.('.dojo-row, .modal-card, .net-rooms-list, .ranking-list')
    ) {
      return;
    }
    if (e.touches.length > 1 || document.getElementById('screen-fight')?.classList.contains('active')) {
      if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)) {
        e.preventDefault();
      }
    }
  },
  { passive: false }
);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => window.scrollTo(0, 0));
}

// --- Touch Controls Binding & Visibility ---
const touch1p = document.getElementById('touch-layer-1p');
const touch2p = document.getElementById('touch-layer-2p');

inputMgr.bindDpad(document.getElementById('p1-dpad'), 'p1', document.getElementById('p1-knob'));
inputMgr.bindDpad(document.getElementById('p1-2p-dpad'), 'p1', document.getElementById('p1-2p-knob'));
inputMgr.bindDpad(document.getElementById('p2-2p-dpad'), 'p2', document.getElementById('p2-2p-knob'));

const bindPadActions = (prefix, player) => {
  const map = [
    ['hpunch', 'heavyPunch'],
    ['punch', 'punch'],
    ['divekick', 'diveKick'],
    ['kick', 'kick'],
    ['special', 'special'],
    ['throw', 'throwBtn'],
  ];
  for (const [suffix, action] of map) {
    const el = document.getElementById(`${prefix}-${suffix}`);
    if (el) inputMgr.bindActionButton(el, player, action);
  }
};
bindPadActions('btn-p1', 'p1');
bindPadActions('btn-2p-p1', 'p1');
bindPadActions('btn-2p-p2', 'p2');

function isTouchDevice() {
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

const dojoPanel = document.getElementById('dojo-panel');
const btnDojoHitboxes = document.getElementById('btn-dojo-hitboxes');
const btnDojoSlow = document.getElementById('btn-dojo-slow');
const btnDojoRecord = document.getElementById('btn-dojo-record');
const btnDojoPlay = document.getElementById('btn-dojo-play');
const dojoDummySelect = document.getElementById('dojo-dummy-mode');
const dojoP1Select = document.getElementById('dojo-p1-select');
const dojoP2Select = document.getElementById('dojo-p2-select');
if (dojoP1Select && dojoP2Select) {
  dojoP1Select.innerHTML = '';
  dojoP2Select.innerHTML = '';
  for (const f of FIGHTERS) {
    const o1 = document.createElement('option');
    o1.value = f.id;
    o1.textContent = `J1: ${f.name}`;
    dojoP1Select.appendChild(o1);
    const o2 = document.createElement('option');
    o2.value = f.id;
    o2.textContent = `Rival: ${f.name}`;
    dojoP2Select.appendChild(o2);
  }
}
const dojoStageSelect = document.getElementById('dojo-stage-select');
if (dojoStageSelect) {
  dojoStageSelect.innerHTML = '';
  for (const st of STAGES) {
    const opt = document.createElement('option');
    opt.value = st.id;
    opt.textContent = st.name;
    dojoStageSelect.appendChild(opt);
  }
}
const btnDojoTouch = document.getElementById('btn-dojo-touch');
const btnDojoCollapse = document.getElementById('btn-dojo-collapse');
const btnDojoHide = document.getElementById('btn-dojo-hide');
const btnDojoMinimized = document.getElementById('btn-dojo-minimized');

function syncDojoControls() {
  if (!dojoPanel) return;
  const isDojo = appState.mode === 'dojo';
  dojoPanel.classList.toggle('visible', isDojo);
  if (!isDojo) {
    dojoPanel.classList.remove('minimized');
    if (btnDojoMinimized) btnDojoMinimized.style.display = 'none';
  } else if (btnDojoMinimized) {
    btnDojoMinimized.style.display = dojoPanel.classList.contains('minimized') ? 'inline-flex' : 'none';
  }
  btnDojoHitboxes.classList.toggle('active', engine.showHitboxes);
  btnDojoSlow.classList.toggle('active', engine.dojoTimeScale < 0.99);
  btnDojoSlow.textContent = engine.dojoTimeScale < 0.99 ? '🐢 0.3x ON' : '🐢 0.3x';
  if (btnDojoRecord) {
    btnDojoRecord.classList.toggle('active', !!engine.dojoRecording);
    btnDojoRecord.textContent = engine.dojoRecording ? '● Rec...' : '● Rec';
  }
  if (btnDojoPlay) {
    btnDojoPlay.classList.toggle('active', !!engine.dojoPlayingBack);
    btnDojoPlay.textContent = engine.dojoPlayingBack ? '■ Stop' : '▶ Play';
  }
  if (dojoDummySelect) dojoDummySelect.value = engine.dojoDummyMode || 'idle';
  if (dojoP1Select) dojoP1Select.value = appState.p1Id;
  if (dojoP2Select) dojoP2Select.value = appState.p2Id;
  dojoStageSelect.value = appState.stageId;
  const touchLabels = { auto: 'Auto', on: 'SI', off: 'NO' };
  btnDojoTouch.textContent = `📱 ${touchLabels[appState.touchMode] || 'Auto'}`;
  if (btnDojoCollapse) {
    const isCollapsed = dojoPanel.classList.contains('collapsed');
    btnDojoCollapse.classList.toggle('active', !isCollapsed);
    btnDojoCollapse.textContent = isCollapsed ? '🎮 Movs ▾' : '🎮 Movs ▴';
  }
}

function clearDojoMoveHighlights() {
  document.querySelectorAll('#dojo-moves-row .dojo-btn').forEach((b) => b.classList.remove('active'));
}

async function openDojoMode(p1Id = appState.p1Id, p2Id = appState.p2Id, preserveSparring = false) {
  soundEngine.unlock();
  soundEngine.playConfirm();
  if (window.innerWidth < 950) tryLandscapeFullscreen();

  const prevDummyMode = preserveSparring ? (engine.dojoDummyMode || 'idle') : 'idle';
  appState.mode = 'dojo';
  appState.p1Id = FIGHTER_MAP[p1Id] ? p1Id : 'palmero';
  appState.p2Id = FIGHTER_MAP[p2Id] ? p2Id : 'zurita';
  if (!STAGE_MAP[appState.stageId]) {
    appState.stageId = FIGHTER_MAP[appState.p2Id]?.homeStage || 'almacen';
  }
  inputMgr.setMode('free');

  document.getElementById('modal-result').classList.remove('open');
  document.getElementById('modal-pause').classList.remove('open');

  await Promise.all([
    ensureSpritesReady([appState.p1Id, appState.p2Id]),
    ensureStageImageReady(appState.stageId),
  ]);

  engine.setShowHitboxes(false);
  engine.setDojoTimeScale(1.0);
  if (!preserveSparring && dojoPanel) {
    dojoPanel.classList.add('collapsed');
    dojoPanel.classList.remove('minimized');
  }
  clearDojoMoveHighlights();

  showScreen('fight');
  updateTouchControlsVisibility();

  engine.startMatch({
    p1Config: FIGHTER_MAP[appState.p1Id],
    p2Config: FIGHTER_MAP[appState.p2Id],
    stage: STAGE_MAP[appState.stageId],
    mode: 'dojo',
    difficulty: 'normal',
    initialScore: 0,
  });
  engine.setDojoDummyMode(prevDummyMode);
  syncDojoControls();
}

if (dojoP1Select) {
  dojoP1Select.addEventListener('change', (e) => {
    openDojoMode(e.target.value, appState.p2Id, true);
  });
}
if (dojoP2Select) {
  dojoP2Select.addEventListener('change', (e) => {
    const newP2 = e.target.value;
    if (FIGHTER_MAP[newP2]?.homeStage && STAGE_MAP[FIGHTER_MAP[newP2].homeStage]) {
      appState.stageId = FIGHTER_MAP[newP2].homeStage;
    }
    openDojoMode(appState.p1Id, newP2, true);
  });
}

btnDojoHitboxes.addEventListener('click', () => {
  engine.setShowHitboxes(!engine.showHitboxes);
  syncDojoControls();
});

btnDojoSlow.addEventListener('click', () => {
  engine.setDojoTimeScale(engine.dojoTimeScale < 0.99 ? 1.0 : 0.3);
  syncDojoControls();
});

btnDojoRecord?.addEventListener('click', () => {
  engine.toggleDojoRecord();
  soundEngine.playSelect();
  syncDojoControls();
});

btnDojoPlay?.addEventListener('click', () => {
  engine.toggleDojoPlayback();
  soundEngine.playSelect();
  syncDojoControls();
});

if (dojoDummySelect) {
  dojoDummySelect.addEventListener('change', (e) => {
    engine.setDojoDummyMode(e.target.value);
    soundEngine.playSelect();
    syncDojoControls();
  });
}

dojoStageSelect.addEventListener('change', (e) => {
  const stage = STAGE_MAP[e.target.value];
  if (!stage) return;
  appState.stageId = stage.id;
  engine.setStage(stage);
  soundEngine.playSelect();
});

btnDojoTouch.addEventListener('click', () => {
  const order = ['auto', 'on', 'off'];
  appState.touchMode = order[(order.indexOf(appState.touchMode) + 1) % order.length];
  updateTouchControlsVisibility();
  syncDojoControls();
});

document.getElementById('btn-dojo-reset').addEventListener('click', () => {
  clearDojoMoveHighlights();
  engine.triggerDojoAction('reset');
});

document.querySelectorAll('#dojo-panel [data-dojo-action="reset_left"], #dojo-panel [data-dojo-action="reset_right"]').forEach((btn) => {
  btn.addEventListener('click', () => {
    clearDojoMoveHighlights();
    engine.triggerDojoAction(btn.dataset.dojoAction);
  });
});

btnDojoCollapse.addEventListener('click', () => {
  dojoPanel.classList.toggle('collapsed');
  soundEngine.playSelect();
  syncDojoControls();
});

btnDojoHide?.addEventListener('click', () => {
  dojoPanel.classList.add('minimized');
  soundEngine.playSelect();
  syncDojoControls();
});

btnDojoMinimized?.addEventListener('click', () => {
  dojoPanel.classList.remove('minimized');
  soundEngine.playSelect();
  syncDojoControls();
});

document.getElementById('btn-dojo-exit').addEventListener('click', () => {
  engine.stop();
  engine.setShowHitboxes(false);
  engine.setDojoTimeScale(1.0);
  dojoPanel.classList.remove('visible');
  soundEngine.playMusic('menu');
  showScreen('title');
});

document.querySelectorAll('#dojo-moves-row [data-dojo-action]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const action = btn.dataset.dojoAction;
    clearDojoMoveHighlights();
    if (['walk_fwd', 'walk_back', 'crouch', 'block'].includes(action)) {
      btn.classList.add('active');
    }
    engine.triggerDojoAction(action);
  });
});

window.addEventListener('keydown', (e) => {
  if (appState.mode !== 'dojo' || !screens.fight.classList.contains('active')) return;
  if (e.code === 'Digit1') {
    engine.setShowHitboxes(!engine.showHitboxes);
    syncDojoControls();
  } else if (e.code === 'Digit2') {
    engine.setDojoTimeScale(engine.dojoTimeScale < 0.99 ? 1.0 : 0.3);
    syncDojoControls();
  } else if (e.code === 'Digit3') {
    engine.toggleDojoRecord();
    syncDojoControls();
  } else if (e.code === 'Digit4') {
    engine.toggleDojoPlayback();
    syncDojoControls();
  } else if (e.code === 'Digit0') {
    clearDojoMoveHighlights();
    engine.triggerDojoAction('reset');
  }
});

function updateTouchControlsVisibility() {
  const show =
    appState.touchMode === 'on' || (appState.touchMode === 'auto' && isTouchDevice());
  touch1p.classList.toggle('visible', show && appState.mode !== '2p');
  touch2p.classList.toggle('visible', show && appState.mode === '2p');
  document.getElementById('btn-toggle-touch').textContent =
    `📱 Controles Táctiles: ${appState.touchMode === 'auto' ? 'Auto' : appState.touchMode === 'on' ? 'SI' : 'NO'}`;
  syncDojoControls();
}

document.getElementById('btn-toggle-touch').addEventListener('click', () => {
  const order = ['auto', 'on', 'off'];
  appState.touchMode = order[(order.indexOf(appState.touchMode) + 1) % order.length];
  updateTouchControlsVisibility();
});

// --- Pause Modal & 3-Channel Audio Mixer ---
const pauseModal = document.getElementById('modal-pause');
const volMusicInput = document.getElementById('vol-music');
const volSfxInput = document.getElementById('vol-sfx');
const volVoiceInput = document.getElementById('vol-voice');
const volMusicVal = document.getElementById('vol-music-val');
const volSfxVal = document.getElementById('vol-sfx-val');
const volVoiceVal = document.getElementById('vol-voice-val');
const btnPauseA11y = document.getElementById('btn-pause-a11y');

function syncAudioMixerUI() {
  const mPct = Math.round((soundEngine.musicVol ?? 1) * 100);
  const sPct = Math.round((soundEngine.sfxVol ?? 1) * 100);
  const vPct = Math.round((soundEngine.voiceVol ?? 1) * 100);
  if (volMusicInput) volMusicInput.value = String(mPct);
  if (volSfxInput) volSfxInput.value = String(sPct);
  if (volVoiceInput) volVoiceInput.value = String(vPct);
  if (volMusicVal) volMusicVal.textContent = `${mPct}%`;
  if (volSfxVal) volSfxVal.textContent = `${sPct}%`;
  if (volVoiceVal) volVoiceVal.textContent = `${vPct}%`;
  if (btnPauseA11y) {
    btnPauseA11y.classList.toggle('active', !!soundEngine.accessibilityCues);
    btnPauseA11y.textContent = `🔔 Avisos Audio: ${soundEngine.accessibilityCues ? 'ON' : 'OFF'}`;
  }
}

volMusicInput?.addEventListener('input', (e) => {
  const val = Number(e.target.value) / 100;
  soundEngine.setChannelVolume('music', val);
  if (volMusicVal) volMusicVal.textContent = `${Math.round(val * 100)}%`;
});
volSfxInput?.addEventListener('input', (e) => {
  const val = Number(e.target.value) / 100;
  soundEngine.setChannelVolume('sfx', val);
  if (volSfxVal) volSfxVal.textContent = `${Math.round(val * 100)}%`;
});
volVoiceInput?.addEventListener('input', (e) => {
  const val = Number(e.target.value) / 100;
  soundEngine.setChannelVolume('voice', val);
  if (volVoiceVal) volVoiceVal.textContent = `${Math.round(val * 100)}%`;
});
btnPauseA11y?.addEventListener('click', () => {
  soundEngine.setAccessibilityCues(!soundEngine.accessibilityCues);
  soundEngine.playSelect();
  syncAudioMixerUI();
});
syncAudioMixerUI();

function closePauseModal() {
  pauseModal.classList.remove('open');
  if (!isDocumentHidden() && soundEngine.backgroundPaused) {
    soundEngine.setBackgroundPaused(false);
  }
  soundEngine.unlock();
  if (!(appState.mode === 'net' && net.role === 2)) {
    engine.setPaused(false);
  }
}

function formatKeyCodeLabel(code) {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num${code.slice(6)}`;
  if (code === 'Space') return 'Esp';
  return code;
}

function syncKeybindLabels() {
  const bindings = inputMgr.getBindings('p1');
  document.querySelectorAll('#pause-keybind-box [data-key-label]').forEach((el) => {
    const action = el.dataset.keyLabel;
    const arr = bindings[action] || [];
    el.textContent = formatKeyCodeLabel(arr[0]);
  });
}

document.querySelectorAll('#pause-keybind-box [data-rebind-action]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const action = btn.dataset.rebindAction;
    document.querySelectorAll('#pause-keybind-box .keybind-btn').forEach((b) => b.classList.remove('listening'));
    btn.classList.add('listening');
    const lbl = btn.querySelector('[data-key-label]');
    if (lbl) lbl.textContent = '...';
    inputMgr.captureNextKey((code) => {
      btn.classList.remove('listening');
      if (code) {
        inputMgr.setPrimaryBinding(action, code);
        soundEngine.playConfirm();
      }
      syncKeybindLabels();
    });
  });
});

document.getElementById('btn-reset-keys')?.addEventListener('click', () => {
  inputMgr.resetBindings();
  soundEngine.playSelect();
  syncKeybindLabels();
});
syncKeybindLabels();

function openPauseModal() {
  if (!screens.fight.classList.contains('active') || !engine.rafId) return;
  if (
    engine.phase === 'match_end' ||
    (engine.phase === 'round_end' && (engine.p1Rounds >= 2 || engine.p2Rounds >= 2))
  ) {
    return;
  }
  if (!(appState.mode === 'net' && net.role === 2)) {
    engine.setPaused(true);
  }
  const activeId = appState.mode === 'net' && net.role === 2 ? appState.p2Id : appState.p1Id;
  const f = FIGHTER_MAP[activeId];
  if (f) {
    const archLabels = {
      grappler: '💪 Grappler (Agarre Comando + Patada Blindada)',
      zoner: '🎯 Zoner (Alcance Largo + Deslizamiento Bajo)',
      rushdown: '⚡ Rushdown (Velocidad + Divekick Aéreo)',
      shoto: '⚖️ Equilibrado (Proyectil Aéreo + Deslizamiento Bajo)',
    };
    const archTech2 = f.archetype === 'grappler'
      ? 'Agarre de Comando Imbloqueable'
      : 'Deslizamiento Táctico Bajo (esquiva proyectiles)';
    const airSpec = f.archetype === 'rushdown' || f.archetype === 'grappler'
      ? 'Patada en Picado (Divekick)'
      : `Disparo Aéreo Diagonal (${f.special.name})`;
    const superTxt = f.superSpecial
      ? `${f.superSpecial.name}${f.superSpecial.type === 'install' ? ' (Modo Install)' : f.superSpecial.type === 'command_grab' ? ' (Agarre Imbloqueable)' : ''} · ≤25% HP: Critical Art`
      : 'Súper Especial';
    document.getElementById('pause-special-hint').innerHTML =
      `<div style="color:#facc15;font-weight:900;margin-bottom:2px;">${escapeHtml(f.name)} — ${escapeHtml(archLabels[f.archetype] || 'Equilibrado')}</div>` +
      `<div>• <strong>Normales:</strong> <kbd>💥 S.PUÑO</kbd> / <code>→+👊</code> Overhead (19f) · <kbd>🦅 P.AÉREA</kbd> Patada en picado · <kbd>🤝 AGARRE</kbd> (<code>←+🤝</code> cambia lado)</div>` +
      `<div>• <strong>Magia / EX / Súper:</strong> <kbd>🔥 MAGIA</kbd> (Normal 0%, EX 50%, Súper 100%) o <code>↓↘→+👊</code> (${escapeHtml(f.special.name)})</div>` +
      `<div>• <strong>Técnica 2:</strong> <code>↓↙←+👊</code> ${archTech2} · <strong>Remolino:</strong> <code>←↓←+🦶</code></div>` +
      `<div>• <strong>Aéreo:</strong> <kbd>🔥 MAGIA</kbd> / <code>↓↘→+👊 (aire)</code> ${escapeHtml(airSpec)}${f.antiAir ? ` · <strong>Anti:</strong> <code>→↓↘+👊</code> (tecla <code>L</code>) ${escapeHtml(f.antiAir.name)}` : ''}</div>` +
      `<div>• <strong>Defensa:</strong> <kbd>🛡️</kbd> Parry Perfecto (7f) · <code>→+🛡️</code> Guard Reversal (25%)</div>` +
      `<div style="color:#fb923c;">• <strong>🔥 SÚPER (100%):</strong> ${escapeHtml(superTxt)}</div>`;
  }
  document.getElementById('btn-restart-match').style.display =
    appState.mode === 'net' && net.role === 2 ? 'none' : '';
  syncKeybindLabels();
  syncAudioMixerUI();
  pauseModal.classList.add('open');
}

document.getElementById('btn-pause').addEventListener('click', openPauseModal);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && screens.fight.classList.contains('active')) {
    if (pauseModal.classList.contains('open')) {
      closePauseModal();
    } else {
      openPauseModal();
    }
  }
});

// --- App Lifecycle (screen off / background pause for audio & active fight) ---
function isDocumentHidden() {
  return Boolean(document.hidden || document.webkitHidden || document.visibilityState === 'hidden');
}

function handleAppBackground() {
  soundEngine.setBackgroundPaused(true);
  openPauseModal();
}

function handleAppForeground() {
  if (isDocumentHidden()) return;
  soundEngine.setBackgroundPaused(false);
}

window.__streetMuelleOnAppPause = handleAppBackground;
window.__streetMuelleOnAppResume = handleAppForeground;

const handleVisibilityChange = () => {
  if (isDocumentHidden()) {
    handleAppBackground();
  } else {
    handleAppForeground();
  }
};

document.addEventListener('visibilitychange', handleVisibilityChange);
document.addEventListener('webkitvisibilitychange', handleVisibilityChange);
document.addEventListener('freeze', handleAppBackground);
document.addEventListener('resume', handleAppForeground);
window.addEventListener('pagehide', handleAppBackground);
window.addEventListener('pageshow', handleAppForeground);
window.addEventListener('blur', () => {
  if (isDocumentHidden() || isNativeApp() || window.matchMedia?.('(pointer: coarse)')?.matches) {
    handleAppBackground();
  }
});
window.addEventListener('focus', handleAppForeground);

document.getElementById('btn-resume').addEventListener('click', closePauseModal);

document.getElementById('btn-restart-match').addEventListener('click', () => {
  pauseModal.classList.remove('open');
  if (appState.mode === 'net') {
    if (net.role === 1) net.sendRematch();
    return;
  }
  if (appState.mode === 'arcade') {
    launchCurrentMatch();
  } else {
    engine.startMatch({
      p1Config: FIGHTER_MAP[appState.p1Id],
      p2Config: FIGHTER_MAP[appState.p2Id],
      stage: STAGE_MAP[appState.stageId],
      mode: appState.mode,
      difficulty: appState.difficulty,
    });
  }
});

document.getElementById('btn-quit-menu').addEventListener('click', () => {
  pauseModal.classList.remove('open');
  engine.stop();
  engine.setShowHitboxes(false);
  engine.setDojoTimeScale(1.0);
  dojoPanel.classList.remove('visible');
  netRolePillEl.style.display = 'none';
  if (appState.mode === 'net' || net.room) {
    net.leaveRoom();
    appState.mode = 'free';
  }
  soundEngine.playMusic('menu');
  showScreen('title');
});

// --- PWA Registration & Native OTA + APK Auto-Updater ---

let deferredPrompt = null;
const installBtn = document.getElementById('btn-install-pwa');
const installModal = document.getElementById('modal-ios-install');
const installModalTitle = document.getElementById('install-modal-title');
const installAndroidSection = document.getElementById('install-android-section');
const installIosSection = document.getElementById('install-ios-section');
const installInAppWarning = document.getElementById('install-inapp-warning');
const downloadApkBtn = document.getElementById('btn-download-apk');
const apkDownloadStatus = document.getElementById('apk-download-status');
const triggerPwaPromptBtn = document.getElementById('btn-trigger-pwa-prompt');
const copyApkLinkBtn = document.getElementById('btn-copy-apk-link');
const closeIosInstallBtn = document.getElementById('btn-close-ios-install');

const ua = navigator.userAgent || '';
const isRunningStandalone = isStandaloneApp();
const isIosDevice =
  /iPad|iPhone|iPod/.test(ua) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isXiaomiOrMiui = /XiaoMi|MiuiBrowser|Redmi|POCO/i.test(ua);
const isInAppBrowser = /WhatsApp|FBAN|FBAV|Instagram|Line|wv\)|; wv\b|GSA\//i.test(ua);

function refreshInstallModalState() {
  if (isIosDevice) {
    if (installModalTitle) installModalTitle.textContent = '📲 INSTALAR EN IPHONE / IPAD';
    if (installAndroidSection) installAndroidSection.style.display = 'none';
    if (installIosSection) installIosSection.style.display = 'block';
    return;
  }
  if (installModalTitle) installModalTitle.textContent = '📲 DESCARGAR APP MÓVIL';
  if (installAndroidSection) installAndroidSection.style.display = 'block';
  if (installIosSection) installIosSection.style.display = 'none';
  if (downloadApkBtn) {
    downloadApkBtn.href = apkDownloadUrl();
  }
  if (installInAppWarning) {
    installInAppWarning.style.display = (isXiaomiOrMiui || isInAppBrowser) ? 'block' : 'none';
  }
  if (triggerPwaPromptBtn) {
    triggerPwaPromptBtn.style.display = deferredPrompt ? 'inline-flex' : 'none';
  }
}

if (!isRunningStandalone && installBtn) {
  installBtn.textContent = isIosDevice ? '📲 Instalar App (iPhone)' : '📲 Descargar App (.APK)';
  installBtn.style.display = 'inline-flex';
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  if (!isRunningStandalone && installBtn) {
    installBtn.style.display = 'inline-flex';
  }
  refreshInstallModalState();
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  if (triggerPwaPromptBtn) triggerPwaPromptBtn.style.display = 'none';
});

if (installBtn) {
  installBtn.addEventListener('click', () => {
    soundEngine.playSelect();
    refreshInstallModalState();
    if (apkDownloadStatus) apkDownloadStatus.textContent = '';
    if (installModal) {
      installModal.classList.add('open');
    }
  });
}

downloadApkBtn?.addEventListener('click', () => {
  soundEngine.playSelect();
  if (apkDownloadStatus) {
    apkDownloadStatus.textContent =
      '⬇️ Descargando StreetMuelle.apk... Cuando termine, abre la notificación o la carpeta Descargas y pulsa Instalar.';
  }
});

triggerPwaPromptBtn?.addEventListener('click', async () => {
  soundEngine.playSelect();
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const choice = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
  if (choice?.outcome === 'accepted') {
    deferredPrompt = null;
    triggerPwaPromptBtn.style.display = 'none';
  }
});

copyApkLinkBtn?.addEventListener('click', async () => {
  soundEngine.playSelect();
  const urlToCopy = apkDownloadUrl();
  try {
    await navigator.clipboard.writeText(urlToCopy);
    if (apkDownloadStatus) {
      apkDownloadStatus.textContent = '📋 Enlace de descarga copiado. Pégalo en Chrome si WhatsApp o Xiaomi no lo abren.';
    }
  } catch {
    if (apkDownloadStatus) {
      apkDownloadStatus.textContent = `Copia este enlace en Chrome: ${urlToCopy}`;
    }
  }
});

if (closeIosInstallBtn && installModal) {
  closeIosInstallBtn.addEventListener('click', () => {
    soundEngine.playSelect();
    installModal.classList.remove('open');
  });
}

syncAudioButtons();
updateTouchControlsVisibility();

// --- Secret Endings Gallery (?finales=1 or 5 quick taps on the main title logo) ---
function openSecretEndingsGallery() {
  soundEngine.unlock();
  soundEngine.playConfirm();
  showArcadeEnding(FIGHTERS[0], { previewMode: true });
}

const titleLogoEl = document.querySelector('#screen-title .arcade-logo');
if (titleLogoEl) {
  let logoTapCount = 0;
  let logoTapTimer = null;
  titleLogoEl.addEventListener('click', () => {
    logoTapCount += 1;
    if (logoTapTimer) clearTimeout(logoTapTimer);
    if (logoTapCount >= 5) {
      logoTapCount = 0;
      openSecretEndingsGallery();
    } else {
      logoTapTimer = setTimeout(() => {
        logoTapCount = 0;
      }, 1600);
    }
  });
}

const urlParams = new URLSearchParams(window.location.search);
if (urlParams.has('finales') || window.location.hash.toLowerCase().includes('finales')) {
  setTimeout(() => {
    openSecretEndingsGallery();
  }, 120);
}

// --- Native OTA Auto-Updater + PWA Service Worker Auto-Refresh ---
const WEB_BUILD_VERSION = 'v116';
const otaBannerEl = document.getElementById('ota-update-banner');
const versionBadgeEl = document.getElementById('btn-version-badge');
let otaPendingState = null;
let otaApplyTimer = null;
let otaApplyingNow = false;
let otaManualCheckActive = false;

function updateVersionBadge(apkVer = '', bundleId = '') {
  if (!versionBadgeEl) return;
  const shortId = bundleId ? ` · #${bundleId.slice(0, 6)}` : '';
  const suffix = apkVer ? ` · APK ${apkVer}` : (isNativeApp() ? ' · APP' : ' · WEB');
  versionBadgeEl.textContent = `${WEB_BUILD_VERSION}${suffix}${shortId}`;
}
updateVersionBadge();

function isSafeToAutoApplyOta() {
  return Boolean(
    screens.title?.classList.contains('active') &&
      !document.querySelector('.modal-backdrop.open')
  );
}

function setOtaBanner(text, { apk = false, onClick = null } = {}) {
  if (!otaBannerEl) return;
  if (!text) {
    otaBannerEl.style.display = 'none';
    otaBannerEl.onclick = null;
    otaBannerEl.classList.remove('apk');
    return;
  }
  otaBannerEl.textContent = text;
  otaBannerEl.classList.toggle('apk', apk);
  otaBannerEl.onclick = onClick;
  otaBannerEl.style.display = 'inline-flex';
}

async function applyPendingNativeOta() {
  const ota = window.Capacitor?.Plugins?.OtaUpdate;
  if (!ota || otaApplyingNow) return;
  otaApplyingNow = true;
  if (otaApplyTimer) {
    clearTimeout(otaApplyTimer);
    otaApplyTimer = null;
  }
  setOtaBanner('✨ Aplicando actualización...');
  try {
    await ota.applyPendingUpdate();
  } catch {
    otaApplyingNow = false;
    setOtaBanner('');
  }
}

function schedulePendingOtaApply(delayMs = 900) {
  if (!otaPendingState || otaApplyingNow) return;
  if (!isSafeToAutoApplyOta()) return;
  if (otaApplyTimer) clearTimeout(otaApplyTimer);
  setOtaBanner('✨ Actualizando juego a la última versión...');
  otaApplyTimer = setTimeout(() => {
    otaApplyTimer = null;
    if (isSafeToAutoApplyOta()) {
      applyPendingNativeOta();
    }
  }, delayMs);
}

(function initAutoUpdater() {
  const ota = isNativeApp() ? window.Capacitor?.Plugins?.OtaUpdate : null;
  if (ota) {
    let apkDownloading = false;

    const handleState = (state) => {
      if (!state || typeof state !== 'object') return;
      updateVersionBadge(state.installedVersionName || '', state.runningBundleId || state.bundleId || '');

      if (state.status === 'ready' && (!state.runningBundleId || state.runningBundleId !== state.bundleId)) {
        otaManualCheckActive = false;
        otaPendingState = state;
        if (isSafeToAutoApplyOta()) {
          schedulePendingOtaApply(900);
        } else {
          setOtaBanner('✨ Mejora lista · Toca aquí para actualizar', {
            onClick: () => applyPendingNativeOta(),
          });
        }
        return;
      }

      if (state.status === 'up_to_date') {
        otaPendingState = null;
      }

      if (state.status === 'downloading') {
        const msg = (state.downloadedFiles || 0) > 0
          ? '⬇️ Descargando actualización...'
          : '⚙️ Preparando actualización...';
        setOtaBanner(msg);
        return;
      }

      if (state.apkUpdateAvailable && !apkDownloading) {
        otaManualCheckActive = false;
        const verLabel = state.remoteApkVersionName ? ` v${state.remoteApkVersionName}` : '';
        setOtaBanner(`📲 Nueva app${verLabel} · Toca para actualizar`, {
          apk: true,
          onClick: async () => {
            if (apkDownloading) return;
            apkDownloading = true;
            setOtaBanner('⬇️ Descargando actualización (0%)...', { apk: true });
            try {
              const res = await ota.installApkUpdate({
                url: apkDownloadUrl(),
                sha256: state.remoteApkSha256 || '',
              });
              if (res?.status === 'permission_needed') {
                setOtaBanner('🔓 Permite "Instalar apps desconocidas" y toca de nuevo', {
                  apk: true,
                  onClick: () => handleState({ ...state, apkUpdateAvailable: true }),
                });
              } else {
                setOtaBanner('📦 Instalador abierto · Pulsa Actualizar', { apk: true });
              }
            } catch {
              setOtaBanner('⚠️ Error al descargar APK · Toca para reintentar', {
                apk: true,
                onClick: () => handleState(state),
              });
            } finally {
              apkDownloading = false;
            }
          },
        });
        return;
      }

      if (state.status === 'error' && isSafeToAutoApplyOta()) {
        otaManualCheckActive = false;
        const reason = state.error ? ` (${String(state.error).slice(0, 36)})` : '';
        setOtaBanner(`⚠️ Error OTA${reason} · Toca para reintentar`, {
          onClick: () => {
            otaManualCheckActive = true;
            setOtaBanner('🔄 Comprobando actualización...');
            ota.checkAndSync?.({ force: true }).catch(() => {});
          },
        });
        return;
      }

      if (state.status === 'up_to_date' && !otaPendingState) {
        if (otaManualCheckActive) {
          otaManualCheckActive = false;
          setOtaBanner(`✅ Estás en la última versión (${WEB_BUILD_VERSION})`);
          setTimeout(() => {
            if (!otaPendingState && !otaApplyingNow) setOtaBanner('');
          }, 2600);
        } else {
          setOtaBanner('');
        }
      }
    };

    try {
      ota.addListener?.('otaState', handleState);
      ota.addListener?.('otaProgress', (p) => {
        if (p && p.totalFiles > 0) {
          const pct = Math.min(100, Math.round(((p.doneFiles || 0) / p.totalFiles) * 100));
          const label = p.stage === 'downloading' || (p.downloadedFiles || 0) > 0
            ? `⬇️ Descargando mejoras (${pct}%)...`
            : `⚙️ Preparando actualización (${pct}%)...`;
          setOtaBanner(label);
        }
      });
      ota.addListener?.('otaApkProgress', (p) => {
        if (p && typeof p.percent === 'number') {
          setOtaBanner(`⬇️ Descargando app (${p.percent}%)...`, { apk: true });
        }
      });
      versionBadgeEl?.addEventListener('click', () => {
        if (otaApplyingNow) return;
        otaManualCheckActive = true;
        setOtaBanner('🔄 Comprobando actualización...');
        ota.checkAndSync?.({ force: true }).catch(() => {
          otaManualCheckActive = false;
          setOtaBanner('⚠️ No se pudo comprobar · Toca para reintentar');
        });
      });
      ota.getState?.().then(handleState).catch(() => {});
      ota.checkAndSync?.({ force: false }).catch(() => {});
      setInterval(() => {
        if (!document.hidden && !otaApplyingNow && isSafeToAutoApplyOta()) {
          ota.checkAndSync?.({ force: false }).catch(() => {});
        }
      }, 45_000);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && !otaApplyingNow) {
          ota.checkAndSync?.({ force: false }).catch(() => {});
        }
      });
    } catch {
      // Ignore if plugin listener registration fails
    }
    return;
  }

  // Fallback for older APKs (<=3.3) that do not expose native OtaUpdatePlugin
  if (isNativeApp()) {
    fetch(`${getServerBaseUrl().replace(/\/$/, '')}/api/ota-manifest`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.apk?.versionName) return;
        setOtaBanner(`📲 Nueva app v${data.apk.versionName} · Toca para actualizar`, {
          apk: true,
          onClick: () => window.open(apkDownloadUrl(), '_blank'),
        });
      })
      .catch(() => {});
    return;
  }

  // Web / PWA: silently check Service Worker updates and reload cleanly when idle
  if ('serviceWorker' in navigator && !isNativeApp()) {
    let reloadingSw = false;
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloadingSw) return;
      if (isSafeToAutoApplyOta()) {
        reloadingSw = true;
        window.location.reload();
      } else {
        setOtaBanner('✨ Nueva actualización lista · Toca para recargar', {
          onClick: () => {
            reloadingSw = true;
            window.location.reload();
          },
        });
      }
    });
    navigator.serviceWorker
      .register('sw.js')
      .then((reg) => {
        reg.update().catch(() => {});
        setInterval(() => reg.update().catch(() => {}), 60_000);
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) reg.update().catch(() => {});
        });
      })
      .catch(() => {});
  }
})();
