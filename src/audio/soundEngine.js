/**
 * Motor de Audio Arcade (Web Audio API SFX + MP3 BSO con rotacion aleatoria + Voces reales / TTS fallback).
 * Reproduce y rota aleatoriamente los 4 temas MP3 principales en cada combate,
 * acelera levemente el ritmo cuando queda poca vida, reproduce clips de voz reales
 * y utiliza Web Speech como respaldo para voces aun sin grabacion.
 */

const MENU_MUSIC = 'assets/audio/intro.mp3';
const VICTORY_MUSIC = 'assets/audio/ending_victory.mp3';
const MUSIC_TRACKS = [
  'assets/audio/theme_1.mp3',
  'assets/audio/theme_2.mp3',
  'assets/audio/theme_3.mp3',
  'assets/audio/theme_4.mp3',
];
const STAGE_MUSIC = {
  oficina: 'assets/audio/theme_1.mp3',
  almacen: 'assets/audio/theme_2.mp3',
  recepcion: 'assets/audio/stage_recepcion.mp3',
  camion: 'assets/audio/theme_3.mp3',
  campa: 'assets/audio/theme_4.mp3',
  muelle_lluvia: 'assets/audio/stage_muelle_lluvia.mp3',
  techo_camion: 'assets/audio/stage_techo_camion.mp3',
  plataforma: 'assets/audio/stage_plataforma.mp3',
  pasarela: 'assets/audio/stage_pasarela.mp3',
  carga_aerea: 'assets/audio/stage_carga_aerea.mp3',
  frigorifico: 'assets/audio/stage_frigorifico.mp3',
  cintas: 'assets/audio/stage_cintas.mp3',
  puerto: 'assets/audio/stage_puerto.mp3',
  taller: 'assets/audio/stage_taller.mp3',
  azotea: 'assets/audio/stage_azotea.mp3',
  ring_siberia: 'assets/audio/stage_ring_siberia.mp3',
  pasillo_14: 'assets/audio/stage_pasillo_14.mp3',
  lounge: 'assets/audio/stage_lounge.mp3',
  pasillo_16: 'assets/audio/stage_pasillo_16.mp3',
  tarimas: 'assets/audio/stage_tarimas.mp3',
  monte: 'assets/audio/stage_monte.mp3',
  victory: 'assets/audio/stage_lounge.mp3',
};
const MUSIC_VOLUME = 0.42;

const VOICE_CLIPS = {
  'zurita:intro': 'assets/audio/voices/zurita_intro.mp3',
  'zurita:special': 'assets/audio/voices/zurita_special.mp3',
  'zurita:anti': 'assets/audio/voices/zurita_anti.mp3',
  'zurita:win': 'assets/audio/voices/zurita_win.mp3',
  'palmero:intro': 'assets/audio/voices/palmero_intro.mp3',
  'palmero:special': 'assets/audio/voices/palmero_special.mp3',
  'palmero:anti': 'assets/audio/voices/palmero_anti.mp3',
  'palmero:win': 'assets/audio/voices/palmero_win.mp3',
  'mario:intro': 'assets/audio/voices/castro_intro.mp3',
  'mario:special': 'assets/audio/voices/castro_special.mp3',
  'mario:anti': 'assets/audio/voices/castro_anti.mp3',
  'mario:win': 'assets/audio/voices/castro_win.mp3',
  'ron:intro': 'assets/audio/voices/ron_intro.mp3?v=2',
  'ron:special': 'assets/audio/voices/ron_special.mp3?v=2',
  'ron:anti': 'assets/audio/voices/ron_anti.mp3',
  'ron:win': 'assets/audio/voices/ron_win.mp3?v=2',
  'cuerpo:intro': 'assets/audio/voices/cuerpo_intro.mp3',
  'cuerpo:special': 'assets/audio/voices/cuerpo_special.mp3',
  'cuerpo:anti': 'assets/audio/voices/cuerpo_anti.mp3',
  'cuerpo:win': 'assets/audio/voices/cuerpo_win.mp3',
  'castro:intro': 'assets/audio/voices/mario_intro.mp3',
  'castro:special': 'assets/audio/voices/mario_special.mp3',
  'castro:anti': 'assets/audio/voices/mario_anti.mp3',
  'castro:win': 'assets/audio/voices/mario_win.mp3',
  'loren:intro': 'assets/audio/voices/loren_intro.mp3?v=3',
  'loren:special': 'assets/audio/voices/loren_special.mp3?v=3',
  'loren:anti': 'assets/audio/voices/loren_anti.mp3?v=3',
  'loren:win': 'assets/audio/voices/loren_win.mp3?v=3',
  'abuelo:intro': 'assets/audio/voices/abuelo_intro.mp3',
  'abuelo:special': 'assets/audio/voices/abuelo_special.mp3',
  'abuelo:anti': 'assets/audio/voices/abuelo_anti.mp3',
  'abuelo:win': 'assets/audio/voices/abuelo_win.mp3',
  'belinchon:intro': 'assets/audio/voices/belinchon_intro.mp3',
  'belinchon:special': 'assets/audio/voices/belinchon_special.mp3',
  'belinchon:anti': 'assets/audio/voices/belinchon_anti.mp3',
  'belinchon:win': 'assets/audio/voices/belinchon_win.mp3',
  'davide:intro': 'assets/audio/voices/davide_intro.mp3',
  'davide:special': 'assets/audio/voices/davide_special.mp3',
  'davide:anti': 'assets/audio/voices/davide_anti.mp3',
  'davide:win': 'assets/audio/voices/davide_win.mp3',
  'luise:intro': 'assets/audio/voices/luise_intro.mp3',
  'luise:special': 'assets/audio/voices/luise_special.mp3',
  'luise:anti': 'assets/audio/voices/luise_anti.mp3',
  'luise:win': 'assets/audio/voices/luise_win.mp3',
  'alvaro:intro': 'assets/audio/voices/alvaro_intro.mp3?v=2',
  'alvaro:special': 'assets/audio/voices/alvaro_special.mp3?v=2',
  'alvaro:anti': 'assets/audio/voices/alvaro_anti.mp3?v=2',
  'alvaro:win': 'assets/audio/voices/alvaro_win.mp3?v=2',
  'valeria:intro': 'assets/audio/voices/valeria_intro.mp3',
  'valeria:special': 'assets/audio/voices/valeria_special.mp3',
  'valeria:anti': 'assets/audio/voices/valeria_anti.mp3',
  'valeria:win': 'assets/audio/voices/valeria_win.mp3',
  'carmen:intro': 'assets/audio/voices/carmen_intro.mp3',
  'carmen:special': 'assets/audio/voices/carmen_special.mp3',
  'carmen:anti': 'assets/audio/voices/carmen_anti.mp3',
  'carmen:win': 'assets/audio/voices/carmen_win.mp3',
  'elena:intro': 'assets/audio/voices/elena_intro.mp3',
  'elena:special': 'assets/audio/voices/elena_special.mp3',
  'elena:anti': 'assets/audio/voices/elena_anti.mp3',
  'elena:win': 'assets/audio/voices/elena_win.mp3',
  'zurita:spin': 'assets/audio/voices/zurita_spin.mp3',
  'palmero:spin': 'assets/audio/voices/palmero_spin.mp3',
  'mario:spin': 'assets/audio/voices/castro_spin.mp3',
  'ron:spin': 'assets/audio/voices/ron_spin.mp3',
  'cuerpo:spin': 'assets/audio/voices/cuerpo_spin.mp3',
  'castro:spin': 'assets/audio/voices/mario_spin.mp3',
  'loren:spin': 'assets/audio/voices/loren_spin.mp3?v=3',
  'abuelo:spin': 'assets/audio/voices/abuelo_spin.mp3',
  'belinchon:spin': 'assets/audio/voices/belinchon_spin.mp3',
  'davide:spin': 'assets/audio/voices/davide_spin.mp3',
  'luise:spin': 'assets/audio/voices/luise_spin.mp3',
  'alvaro:spin': 'assets/audio/voices/alvaro_spin.mp3?v=2',
  'valeria:spin': 'assets/audio/voices/valeria_spin.mp3',
  'carmen:spin': 'assets/audio/voices/carmen_spin.mp3',
  'elena:spin': 'assets/audio/voices/elena_spin.mp3',
  'perilla:intro': 'assets/audio/voices/perilla_intro.mp3',
  'perilla:special': 'assets/audio/voices/perilla_special.mp3',
  'perilla:anti': 'assets/audio/voices/perilla_anti.mp3',
  'perilla:spin': 'assets/audio/voices/perilla_spin.mp3',
  'perilla:win': 'assets/audio/voices/perilla_win.mp3',
  'rafa:intro': 'assets/audio/voices/rafa_intro.mp3',
  'rafa:special': 'assets/audio/voices/rafa_special.mp3',
  'rafa:anti': 'assets/audio/voices/rafa_anti.mp3',
  'rafa:spin': 'assets/audio/voices/rafa_spin.mp3',
  'rafa:win': 'assets/audio/voices/rafa_win.mp3',
  'douglas:intro': 'assets/audio/voices/douglas_intro.mp3',
  'douglas:special': 'assets/audio/voices/douglas_special.mp3',
  'douglas:anti': 'assets/audio/voices/douglas_anti.mp3',
  'douglas:spin': 'assets/audio/voices/douglas_spin.mp3',
  'douglas:win': 'assets/audio/voices/douglas_win.mp3',
  'victor:intro': 'assets/audio/voices/victor_intro.mp3?v=2',
  'victor:special': 'assets/audio/voices/victor_special.mp3',
  'victor:anti': 'assets/audio/voices/victor_anti.mp3',
  'victor:spin': 'assets/audio/voices/victor_spin.mp3',
  'victor:win': 'assets/audio/voices/victor_win.mp3',
  'lolo:intro': 'assets/audio/voices/lolo_intro.mp3?v=2',
  'lolo:special': 'assets/audio/voices/lolo_special.mp3?v=2',
  'lolo:anti': 'assets/audio/voices/lolo_anti.mp3?v=2',
  'lolo:spin': 'assets/audio/voices/lolo_spin.mp3?v=2',
  'lolo:win': 'assets/audio/voices/lolo_win.mp3?v=2',
  'agus:intro': 'assets/audio/voices/agus_intro.mp3',
  'agus:special': 'assets/audio/voices/agus_special.mp3',
  'agus:anti': 'assets/audio/voices/agus_anti.mp3',
  'agus:spin': 'assets/audio/voices/agus_spin.mp3',
  'agus:win': 'assets/audio/voices/agus_win.mp3?v=2',
  // Narrador / Comentarista / Callouts reales
  'announcer:name_zurita': 'assets/audio/announcer/name_zurita.mp3',
  'announcer:name_palmero': 'assets/audio/announcer/name_palmero.mp3',
  'announcer:name_mario': 'assets/audio/announcer/name_mario.mp3',
  'announcer:name_ron': 'assets/audio/announcer/name_ron.mp3',
  'announcer:name_cuerpo': 'assets/audio/announcer/name_cuerpo.mp3',
  'announcer:name_castro': 'assets/audio/announcer/name_castro.mp3',
  'announcer:name_loren': 'assets/audio/announcer/name_loren.mp3',
  'announcer:name_abuelo': 'assets/audio/announcer/name_abuelo.mp3',
  'announcer:name_belinchon': 'assets/audio/announcer/name_belinchon.mp3',
  'announcer:name_davide': 'assets/audio/announcer/name_davide.mp3',
  'announcer:name_luise': 'assets/audio/announcer/name_luise.mp3',
  'announcer:name_alvaro': 'assets/audio/announcer/name_alvaro.mp3?v=2',
  'announcer:name_valeria': 'assets/audio/announcer/name_valeria.mp3',
  'announcer:name_carmen': 'assets/audio/announcer/name_carmen.mp3',
  'announcer:name_elena': 'assets/audio/announcer/name_elena.mp3',
  'announcer:name_perilla': 'assets/audio/announcer/name_perilla.mp3',
  'announcer:name_rafa': 'assets/audio/announcer/name_rafa.mp3',
  'announcer:name_douglas': 'assets/audio/announcer/name_douglas.mp3',
  'announcer:name_victor': 'assets/audio/announcer/name_victor.mp3?v=2',
  'announcer:name_lolo': 'assets/audio/announcer/name_lolo.mp3?v=2',
  'announcer:name_agus': 'assets/audio/announcer/name_agus.mp3',
  'announcer:versus': 'assets/audio/announcer/versus.mp3',
  'announcer:round_1': 'assets/audio/announcer/round_1.mp3',
  'announcer:round_2': 'assets/audio/announcer/round_2.mp3',
  'announcer:round_3': 'assets/audio/announcer/round_3.mp3',
  'announcer:fight': 'assets/audio/announcer/fight.mp3',
  'announcer:fight_2': 'assets/audio/announcer/fight_2.mp3',
  'announcer:ko': 'assets/audio/announcer/ko.mp3',
  'announcer:perfect': 'assets/audio/announcer/perfect.mp3',
  'announcer:double_ko': 'assets/audio/announcer/double_ko.mp3',
  'announcer:tiempo': 'assets/audio/announcer/tiempo.mp3',
  'announcer:gana': 'assets/audio/announcer/gana.mp3',
  'announcer:asalto_decisivo': 'assets/audio/announcer/asalto_decisivo.mp3',
  'announcer:a_repartir_albaranes': 'assets/audio/announcer/a_repartir_albaranes.mp3',
  'announcer:empate_brutal': 'assets/audio/announcer/empate_brutal.mp3',
  'announcer:empate': 'assets/audio/announcer/empate.mp3',
  'announcer:fin_del_tiempo': 'assets/audio/announcer/fin_del_tiempo.mp3',
  'announcer:fx_zas': 'assets/audio/announcer/fx_zas.mp3',
  'announcer:fx_crack': 'assets/audio/announcer/fx_crack.mp3',
  'announcer:fx_toma': 'assets/audio/announcer/fx_toma.mp3',
  'announcer:fx_plas': 'assets/audio/announcer/fx_plas.mp3',
  'announcer:fx_bollo': 'assets/audio/announcer/fx_bollo.mp3',
  'announcer:fx_bloqueo': 'assets/audio/announcer/fx_bloqueo.mp3',
  'announcer:stage_oficina': 'assets/audio/announcer/stage_oficina.mp3',
  'announcer:stage_almacen': 'assets/audio/announcer/stage_almacen.mp3',
  'announcer:stage_recepcion': 'assets/audio/announcer/stage_recepcion.mp3',
  'announcer:stage_camion': 'assets/audio/announcer/stage_camion.mp3',
  'announcer:stage_campa': 'assets/audio/announcer/stage_campa.mp3',
  'announcer:stage_muelle_lluvia': 'assets/audio/announcer/stage_muelle_lluvia.mp3',
  'announcer:stage_techo_camion': 'assets/audio/announcer/stage_techo_camion.mp3',
  'announcer:stage_plataforma': 'assets/audio/announcer/stage_plataforma.mp3',
  'announcer:stage_pasarela': 'assets/audio/announcer/stage_pasarela.mp3',
  'announcer:stage_carga_aerea': 'assets/audio/announcer/stage_carga_aerea.mp3',
  'announcer:stage_frigorifico': 'assets/audio/announcer/stage_frigorifico.mp3',
  'announcer:stage_cintas': 'assets/audio/announcer/stage_cintas.mp3',
  'announcer:stage_puerto': 'assets/audio/announcer/stage_puerto.mp3',
  'announcer:stage_taller': 'assets/audio/announcer/stage_taller.mp3',
  'announcer:stage_azotea': 'assets/audio/announcer/stage_azotea.mp3',
};

const STAGE_TTS_NAMES = {
  pasillo_14: 'Pasillo catorce',
  lounge: 'El Salón Lounge',
  pasillo_16: 'Pasillo dieciséis',
  ring_siberia: 'El Ring de Siberia',
  tarimas: 'Zona de Tarimas',
  monte: 'El Monte',
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this._noiseBuffer = null;

    this.musicEnabled = true;
    this.sfxEnabled = true;
    this.voiceEnabled = true;
    this.accessibilityCues = this._loadSavedBool('sc_a11y_cues', false);
    this.musicVol = this._loadSavedVol('sc_vol_music', 1.0);
    this.sfxVol = this._loadSavedVol('sc_vol_sfx', 1.0);
    this.voiceVol = this._loadSavedVol('sc_vol_voice', 1.0);
    this.deckGains = [];
    this._deckWebAudioConnected = false;
    this.reverbConvolver = null;
    this.reverbWetGain = null;
    this.musicDucked = false;
    this.voiceAudioCache = {};
    this.calloutAudioCache = {};
    this.activeVoiceAudio = null;
    this.activeVoiceTimer = null;
    this.voiceSeqId = 0;
    this.activeCalloutAudio = null;
    this.lastCalloutAt = {};
    this.koAudio = null;
    this.koBuffer = null;
    this.koBufferLoading = false;
    this.lastKoAt = 0;

    this.currentTrackKey = null;
    this.lastBattleTrack = null;
    this.trackQueue = [];
    this.trackHistory = [];
    this.menuTrackActive = false;
    this.pendingMusicResume = false;
    this.backgroundPaused = false;
    this.musicWasPlayingBeforeBackground = false;
    this.tempoMultiplier = 1.0;

    // Dual-deck HTMLAudioElement setup for true smooth track crossfades!
    this.musicDecks = typeof Audio !== 'undefined' ? [new Audio(), new Audio()] : [];
    this.activeDeckIdx = 0;
    for (const deck of this.musicDecks) {
      deck.loop = true;
      deck.preload = 'auto';
      deck.volume = MUSIC_VOLUME * this.musicVol;
      deck.preservesPitch = true;
      deck.playsInline = true;
    }
    this.musicAudio = this.musicDecks[0] || null;
    this._crossfadeTimer = null;

    this.voices = [];
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const loadVoices = () => {
        this.voices = window.speechSynthesis.getVoices() || [];
      };
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }

  _loadSavedVol(key, fallback = 1.0) {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(key);
        if (raw !== null) {
          const v = Number(raw);
          if (Number.isFinite(v)) return Math.max(0, Math.min(1, v));
        }
      }
    } catch {
      // Ignore storage access restrictions
    }
    return fallback;
  }

  _loadSavedBool(key, fallback = false) {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(key);
        if (raw === '1' || raw === 'true') return true;
        if (raw === '0' || raw === 'false') return false;
      }
    } catch {
      // Ignore storage access restrictions
    }
    return fallback;
  }

  setChannelVolume(channel, value) {
    const v = Math.max(0, Math.min(1, Number(value)));
    if (!Number.isFinite(v)) return;
    if (channel === 'music') {
      this.musicVol = v;
      try { localStorage.setItem('sc_vol_music', String(v)); } catch {}
      this._syncMusicVolume();
    } else if (channel === 'sfx') {
      this.sfxVol = v;
      try { localStorage.setItem('sc_vol_sfx', String(v)); } catch {}
      if (this.sfxGain && this.ctx) {
        this.sfxGain.gain.setTargetAtTime(this.sfxEnabled ? 0.65 * this.sfxVol : 0, this.ctx.currentTime, 0.03);
      }
    } else if (channel === 'voice') {
      this.voiceVol = v;
      try { localStorage.setItem('sc_vol_voice', String(v)); } catch {}
      if (this.activeVoiceAudio) this.activeVoiceAudio.volume = this.voiceVol;
      if (this.activeCalloutAudio) this.activeCalloutAudio.volume = Math.min(1, 0.85 * this.voiceVol);
    }
  }

  setAccessibilityCues(enabled) {
    this.accessibilityCues = Boolean(enabled);
    try { localStorage.setItem('sc_a11y_cues', this.accessibilityCues ? '1' : '0'); } catch {}
  }

  _setDeckLevel(deck, level) {
    if (!deck) return;
    const clamped = Math.max(0, Math.min(1, Number(level) || 0));
    const idx = this.musicDecks.indexOf(deck);
    if (this._deckWebAudioConnected && idx >= 0 && this.deckGains[idx] && this.ctx) {
      this.deckGains[idx].gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.015);
      try { deck.volume = 1.0; } catch {}
    } else {
      try { deck.volume = clamped; } catch {}
    }
  }

  _initMusicWebAudioRouting() {
    if (this._deckWebAudioConnected || !this.ctx || !this.masterGain || !this.musicDecks.length) return;
    if (typeof this.ctx.createMediaElementSource !== 'function') return;
    try {
      const gains = [];
      for (const deck of this.musicDecks) {
        const src = this.ctx.createMediaElementSource(deck);
        const gain = this.ctx.createGain();
        gain.gain.value = this.musicEnabled ? MUSIC_VOLUME * this.musicVol : 0;
        src.connect(gain);
        gain.connect(this.masterGain);
        gains.push(gain);
      }
      this.deckGains = gains;
      this._deckWebAudioConnected = true;
      for (const deck of this.musicDecks) {
        try { deck.volume = 1.0; } catch {}
      }
    } catch {
      // Fallback to native HTMLAudioElement.volume when MediaElementSource is unavailable
      this._deckWebAudioConnected = false;
    }
  }

  _initRoomReverb() {
    if (this.reverbConvolver || !this.ctx || !this.sfxGain || !this.masterGain) return;
    if (typeof this.ctx.createConvolver !== 'function') return;
    try {
      const sr = this.ctx.sampleRate;
      const dur = 0.28;
      const len = Math.floor(sr * dur);
      const ir = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          const decay = Math.pow(1 - i / len, 2.8);
          data[i] = (Math.random() * 2 - 1) * decay * 0.45;
        }
      }
      const conv = this.ctx.createConvolver();
      conv.buffer = ir;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.14;
      this.sfxGain.connect(conv);
      conv.connect(wet);
      wet.connect(this.masterGain);
      this.reverbConvolver = conv;
      this.reverbWetGain = wet;
    } catch {
      // Optional spatial room reverb
    }
  }

  _ensureNoiseBuffer() {
    if (this._noiseBuffer || !this.ctx) return this._noiseBuffer;
    const len = Math.floor(this.ctx.sampleRate * 1.0); // Single static 1-second reusable white-noise pool!
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buf;
    return buf;
  }

  unlock() {
    if (this.backgroundPaused) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.85;
        this.masterGain.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxEnabled ? 0.65 * this.sfxVol : 0;
        this.sfxGain.connect(this.masterGain);
        this._ensureNoiseBuffer();
        this._initRoomReverb();
        this._initMusicWebAudioRouting();
      }
    }
    if (this.ctx && this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    this._preloadKoAudio();
    if (
      this.musicAudio &&
      this.musicEnabled &&
      (this.pendingMusicResume || (this.currentTrackKey && this.musicAudio.paused))
    ) {
      this._safePlayMusic();
    }
  }

  _safePlayMusic() {
    if (!this.musicAudio || !this.musicEnabled) return;
    if (this.backgroundPaused) {
      this.musicWasPlayingBeforeBackground = Boolean(this.currentTrackKey);
      this.musicAudio.muted = true;
      try {
        this.musicAudio.pause();
      } catch {
        // Ignorar errores de pausa multimedia
      }
      return;
    }
    this.musicAudio.muted = false;
    this._syncMusicVolume();
    const playPromise = this.musicAudio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          if (this.backgroundPaused || !this.musicEnabled) {
            this.musicAudio.muted = true;
            this.musicAudio.pause();
            return;
          }
          this.pendingMusicResume = false;
        })
        .catch(() => {
          this.pendingMusicResume = true;
        });
    }
  }

  _syncMusicVolume() {
    if (!this.musicAudio) return;
    if (!this.musicEnabled) {
      this._setDeckLevel(this.musicAudio, 0);
      return;
    }
    const base = MUSIC_VOLUME * this.musicVol;
    this._setDeckLevel(this.musicAudio, this.musicDucked ? base * 0.45 : base);
  }

  _duckMusic(ducked) {
    this.musicDucked = Boolean(ducked);
    this._syncMusicVolume();
  }

  setBackgroundPaused(paused) {
    const next = Boolean(paused);
    if (next === this.backgroundPaused) return;
    this.backgroundPaused = next;

    if (next) {
      this.musicWasPlayingBeforeBackground = Boolean(
        this.musicEnabled &&
        this.currentTrackKey &&
        this.musicAudio &&
        (!this.musicAudio.paused || this.pendingMusicResume)
      );
      for (const deck of this.musicDecks) {
        try {
          deck.muted = true;
          deck.pause();
        } catch {
          // Ignorar errores de pausa multimedia
        }
      }
      if (this.activeVoiceAudio) {
        try {
          this.activeVoiceAudio.muted = true;
          this.activeVoiceAudio.pause();
        } catch {
          // Ignorar errores de pausa multimedia
        }
      }
      if (this.activeCalloutAudio) {
        try {
          this.activeCalloutAudio.muted = true;
          this.activeCalloutAudio.pause();
        } catch {
          // Ignorar errores de pausa multimedia
        }
      }
      if (this.koAudio) {
        try {
          this.koAudio.muted = true;
          this.koAudio.pause();
        } catch {
          // Ignorar errores de pausa multimedia
        }
      }
      for (const cache of [this.voiceAudioCache, this.calloutAudioCache]) {
        for (const clip of Object.values(cache)) {
          if (!clip) continue;
          try {
            clip.muted = true;
            if (!clip.paused) clip.pause();
          } catch {
            // Ignorar errores de pausa multimedia
          }
        }
      }
      if (typeof navigator !== 'undefined' && navigator.mediaSession) {
        try {
          navigator.mediaSession.playbackState = 'paused';
        } catch {
          // Ignorar si el navegador no soporta MediaSession
        }
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignorar errores de TTS
        }
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.value = 0;
      }
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
      return;
    }

    for (const deck of this.musicDecks) deck.muted = false;
    if (this.activeVoiceAudio) this.activeVoiceAudio.muted = false;
    if (this.activeCalloutAudio) this.activeCalloutAudio.muted = false;
    if (this.koAudio) this.koAudio.muted = false;
    for (const cache of [this.voiceAudioCache, this.calloutAudioCache]) {
      for (const clip of Object.values(cache)) {
        if (clip) clip.muted = false;
      }
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.value = 0.85;
    }
    if (this.ctx && this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    const shouldResumeMusic =
      this.musicEnabled &&
      this.currentTrackKey &&
      this.musicAudio &&
      (this.musicWasPlayingBeforeBackground || this.pendingMusicResume);
    this.musicWasPlayingBeforeBackground = false;
    if (shouldResumeMusic) {
      this._safePlayMusic();
    }
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = enabled;
    if (!this.musicAudio) return;
    this._syncMusicVolume();
    if (!enabled) {
      this.pendingMusicResume = false;
      this.musicWasPlayingBeforeBackground = false;
      this.musicAudio.pause();
    } else if (this.backgroundPaused) {
      this.musicWasPlayingBeforeBackground = Boolean(this.currentTrackKey);
    } else if (this.currentTrackKey) {
      this._safePlayMusic();
    } else {
      this.playMusic('menu');
    }
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = enabled;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(enabled ? 0.65 * this.sfxVol : 0, this.ctx.currentTime, 0.04);
    }
  }

  _stopCallout() {
    if (this.activeCalloutAudio) {
      try {
        this.activeCalloutAudio.onended = null;
        this.activeCalloutAudio.onerror = null;
        this.activeCalloutAudio.pause();
        this.activeCalloutAudio.currentTime = 0;
      } catch {
        // Ignorar errores de reinicio multimedia
      }
      this.activeCalloutAudio = null;
    }
  }

  setVoiceEnabled(enabled) {
    this.voiceEnabled = enabled;
    if (!enabled) {
      this.stopVoice();
    }
  }

  _effectivePlaybackRate() {
    return Math.max(0.95, Math.min(1.16, 1 + (this.tempoMultiplier - 1) * 0.52));
  }

  setRoundIntensity(roundNum = 1, lowHp = false) {
    const roundBoost = roundNum >= 3 ? 1.08 : roundNum === 2 ? 1.03 : 1.0;
    const mult = lowHp ? Math.max(1.22, roundBoost + 0.16) : roundBoost;
    this.setTempoMultiplier(mult);
  }

  setTempoMultiplier(mult) {
    if (Math.abs(this.tempoMultiplier - mult) < 0.001) return;
    this.tempoMultiplier = mult;
    if (this.musicAudio) {
      const rate = this._effectivePlaybackRate();
      if (Math.abs(this.musicAudio.playbackRate - rate) > 0.001) {
        this.musicAudio.playbackRate = rate;
      }
    }
  }

  _fadeInMusic(durationMs = 320) {
    if (!this.musicAudio || !this.musicEnabled || this.backgroundPaused) return;
    if (this._fadeTimer) {
      clearInterval(this._fadeTimer);
      this._fadeTimer = null;
    }
    const target = (this.musicDucked ? MUSIC_VOLUME * 0.45 : MUSIC_VOLUME) * this.musicVol;
    const steps = 8;
    let step = 0;
    this._setDeckLevel(this.musicAudio, Math.min(target, 0.04));
    this._fadeTimer = setInterval(() => {
      step += 1;
      if (!this.musicAudio || !this.musicEnabled || this.backgroundPaused || step >= steps) {
        clearInterval(this._fadeTimer);
        this._fadeTimer = null;
        this._syncMusicVolume();
        return;
      }
      const curTarget = (this.musicDucked ? MUSIC_VOLUME * 0.45 : MUSIC_VOLUME) * this.musicVol;
      this._setDeckLevel(this.musicAudio, Math.min(curTarget, curTarget * (step / steps)));
    }, Math.max(16, Math.round(durationMs / steps)));
  }

  _nextRandomTrack(excludeTrack) {
    if (!this.trackQueue.length) {
      this.trackQueue = [...MUSIC_TRACKS];
      for (let i = this.trackQueue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.trackQueue[i], this.trackQueue[j]] = [this.trackQueue[j], this.trackQueue[i]];
      }
      if (excludeTrack && this.trackQueue.length > 1 && this.trackQueue[0] === excludeTrack) {
        const swapIdx = 1 + Math.floor(Math.random() * (this.trackQueue.length - 1));
        [this.trackQueue[0], this.trackQueue[swapIdx]] = [this.trackQueue[swapIdx], this.trackQueue[0]];
      }
    }
    let next = this.trackQueue.shift();
    if (next === excludeTrack && this.trackQueue.length > 0) {
      this.trackQueue.push(next);
      next = this.trackQueue.shift();
    }
    return next;
  }

  _startAudioTrack(trackPath) {
    const prevDeck = this.musicAudio;
    const prevPlaying = prevDeck && !prevDeck.paused && this.currentTrackKey && this.currentTrackKey !== trackPath;
    this.currentTrackKey = trackPath;
    this.trackHistory.push(trackPath);
    if (!this.musicDecks.length) return;

    if (this._crossfadeTimer) {
      clearInterval(this._crossfadeTimer);
      this._crossfadeTimer = null;
    }

    // Dual-deck true crossfade when switching tracks!
    const nextIdx = prevPlaying ? (this.activeDeckIdx + 1) % this.musicDecks.length : this.activeDeckIdx;
    const nextDeck = this.musicDecks[nextIdx];
    this.activeDeckIdx = nextIdx;
    this.musicAudio = nextDeck;

    try {
      nextDeck.pause();
      nextDeck.src = trackPath;
      nextDeck.currentTime = 0;
      nextDeck.loop = true;
      nextDeck.playbackRate = this._effectivePlaybackRate();
      nextDeck.preservesPitch = true;
      this._setDeckLevel(nextDeck, prevPlaying ? 0.02 : (this.musicEnabled ? MUSIC_VOLUME * this.musicVol : 0));
    } catch {
      // Ignore media assignment error in headless/stubbed environments
    }
    if (!this.musicEnabled) {
      if (prevDeck && prevDeck !== nextDeck) prevDeck.pause();
      return;
    }
    if (this.backgroundPaused) {
      if (prevDeck && prevDeck !== nextDeck) prevDeck.pause();
      this.musicWasPlayingBeforeBackground = true;
      return;
    }
    this._safePlayMusic();

    if (prevPlaying && prevDeck && prevDeck !== nextDeck) {
      const startVol = (this.musicDucked ? MUSIC_VOLUME * 0.45 : MUSIC_VOLUME) * this.musicVol;
      const steps = 12;
      let step = 0;
      this._crossfadeTimer = setInterval(() => {
        step += 1;
        const t = Math.min(1, step / steps);
        const target = (this.musicDucked ? MUSIC_VOLUME * 0.45 : MUSIC_VOLUME) * this.musicVol;
        this._setDeckLevel(prevDeck, Math.max(0, startVol * (1 - t)));
        if (!this.backgroundPaused && this.musicEnabled) {
          this._setDeckLevel(nextDeck, Math.min(target, target * t));
        }
        if (step >= steps) {
          clearInterval(this._crossfadeTimer);
          this._crossfadeTimer = null;
          try {
            prevDeck.pause();
            prevDeck.currentTime = 0;
          } catch {}
          this._syncMusicVolume();
        }
      }, 36);
    } else {
      this._fadeInMusic(280);
    }
  }

  playRandomBattleMusic() {
    this.menuTrackActive = false;
    const exclude = this.lastBattleTrack || this.currentTrackKey;
    const nextTrack = this._nextRandomTrack(exclude);
    this.lastBattleTrack = nextTrack;
    this._startAudioTrack(nextTrack);
    return nextTrack;
  }

  playMusic(trackKey) {
    if (trackKey === 'victory') {
      if (this.currentTrackKey === VICTORY_MUSIC && this.musicAudio && !this.musicAudio.paused) {
        return VICTORY_MUSIC;
      }
      this.menuTrackActive = false;
      this._startAudioTrack(VICTORY_MUSIC);
      return VICTORY_MUSIC;
    }
    if (trackKey === 'menu') {
      if (this.menuTrackActive && this.currentTrackKey === MENU_MUSIC) {
        if (this.backgroundPaused) {
          if (this.musicEnabled) this.musicWasPlayingBeforeBackground = true;
          return this.currentTrackKey;
        }
        if (this.musicEnabled && this.musicAudio && this.musicAudio.paused) {
          this._safePlayMusic();
        }
        return this.currentTrackKey;
      }
      this.menuTrackActive = true;
      this._startAudioTrack(MENU_MUSIC);
      return MENU_MUSIC;
    }
    const stageTrack = STAGE_MUSIC[trackKey];
    if (stageTrack) {
      this.menuTrackActive = false;
      this.lastBattleTrack = stageTrack;
      this._startAudioTrack(stageTrack);
      return stageTrack;
    }
    if (MUSIC_TRACKS.includes(trackKey)) {
      this.menuTrackActive = false;
      this.lastBattleTrack = trackKey;
      this._startAudioTrack(trackKey);
      return trackKey;
    }
    return this.playRandomBattleMusic();
  }

  stopMusic() {
    this.currentTrackKey = null;
    this.menuTrackActive = false;
    this.pendingMusicResume = false;
    this.musicWasPlayingBeforeBackground = false;
    if (this._crossfadeTimer) {
      clearInterval(this._crossfadeTimer);
      this._crossfadeTimer = null;
    }
    for (const deck of this.musicDecks) {
      deck.pause();
      try {
        deck.currentTime = 0;
      } catch {
        // Ignore seek reset error if metadata is not yet loaded
      }
    }
  }

  _synthNote(freq, type, startTime, duration, volume, dest, cutoff = 3000) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, startTime);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  _panDest(pan = 0) {
    if (!this.ctx || !this.sfxGain) return this.sfxGain;
    const clamped = Math.max(-0.85, Math.min(0.85, Number(pan) || 0));
    if (Math.abs(clamped) < 0.03 || typeof this.ctx.createStereoPanner !== 'function') {
      return this.sfxGain;
    }
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = clamped;
    panner.connect(this.sfxGain);
    return panner;
  }

  _jitter(val, pct = 0.06) {
    return val * (1 + (Math.random() * 2 - 1) * pct);
  }

  _noiseBurst(startTime, duration, volume, dest, filterType = 'bandpass', freqStart = 900, freqEnd = 300, power = 1.4) {
    // Zero-GC reusable static white noise buffer pool!
    const buf = this._ensureNoiseBuffer();
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, volume), startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + Math.max(0.02, duration));
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    const offset = Math.random() * Math.max(0.05, buf.duration - duration);
    src.start(startTime, offset, duration + 0.02);
  }

  playGuardReversal(pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    this._synthNote(330, 'sawtooth', t, 0.14, 0.34, dest, 3600);
    this._synthNote(660, 'square', t + 0.02, 0.18, 0.28, dest, 4800);
    this._noiseBurst(t, 0.16, 0.34, dest, 'bandpass', 1900, 520, 1.3);
  }

  playOrbitalCharge(pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, t);
    osc.frequency.exponentialRampToValueAtTime(1680, t + 0.38);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + 0.43);
  }

  playInstallActivate(pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      this._synthNote(freq, 'triangle', t + i * 0.045, 0.22, 0.26, dest, 6800);
    });
  }

  playAccessibilityCue(kind, pan = 0) {
    if (!this.accessibilityCues) return;
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    if (kind === 'overhead') this._synthNote(1240, 'sine', t, 0.06, 0.18, dest, 5000);
    else if (kind === 'low') this._synthNote(240, 'triangle', t, 0.065, 0.20, dest, 1400);
    else if (kind === 'crossup') {
      this._synthNote(980, 'sine', t, 0.05, 0.18, dest, 5000);
      this._synthNote(1480, 'sine', t + 0.04, 0.06, 0.18, dest, 5500);
    }
  }

  playStageAnnounce(stageId) {
    const key = `announcer:stage_${stageId}`;
    if (VOICE_CLIPS[key]) {
      return this.playCallout(key, { volume: 0.9, cooldownMs: 120, group: 'ui' });
    }
    const ttsName = STAGE_TTS_NAMES[stageId];
    if (ttsName && this.voiceEnabled) {
      this.speak(ttsName, { pitch: 0.82, rate: 1.06, urgent: false });
      return true;
    }
    return false;
  }

  // --- Efectos de sonido Arcade (con paneo estereo y variacion dinamica) ---

  playSelect() {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    this._synthNote(this._jitter(580, 0.03), 'square', t, 0.055, 0.22, this.sfxGain, 4000);
  }

  playConfirm() {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    this._synthNote(523.25, 'square', t, 0.08, 0.25, this.sfxGain, 4500);
    this._synthNote(659.25, 'square', t + 0.06, 0.08, 0.25, this.sfxGain, 4500);
    this._synthNote(783.99, 'square', t + 0.12, 0.18, 0.28, this.sfxGain, 4500);
  }

  playWhoosh(heavy = false, pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    const dur = heavy ? 0.145 : 0.085;
    this._noiseBurst(
      t,
      dur,
      heavy ? 0.30 : 0.22,
      dest,
      'bandpass',
      this._jitter(heavy ? 640 : 1280, 0.08),
      this._jitter(heavy ? 180 : 420, 0.08),
      heavy ? 1.2 : 1.6
    );
  }

  playHit(tier = false, pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    const isPunish = tier === 'punish';
    const isCounter = tier === 'counter' || isPunish;
    const heavy = tier === true || tier === 'heavy' || isCounter;
    const dur = isPunish ? 0.30 : isCounter ? 0.26 : heavy ? 0.21 : 0.12;

    // Punchy low impact body
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isCounter ? 'sawtooth' : heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(this._jitter(isPunish ? 210 : heavy ? 178 : 245, 0.07), t);
    osc.frequency.exponentialRampToValueAtTime(isPunish ? 28 : 38, t + dur);
    gain.gain.setValueAtTime(isPunish ? 0.64 : heavy ? 0.52 : 0.36, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);

    // Crisp impact transient slap
    this._noiseBurst(
      t,
      heavy ? 0.15 : 0.075,
      isPunish ? 0.56 : heavy ? 0.44 : 0.27,
      dest,
      'highpass',
      this._jitter(heavy ? 700 : 1200, 0.08),
      this._jitter(heavy ? 240 : 500, 0.08),
      1.6
    );

    // Counter / Punish Counter unmistakable crunch harmonic!
    if (isCounter) {
      this._synthNote(this._jitter(isPunish ? 1046 : 880, 0.04), 'square', t, 0.09, 0.28, dest, 5200);
      this._synthNote(this._jitter(isPunish ? 523 : 440, 0.04), 'sawtooth', t + 0.02, 0.14, 0.24, dest, 3200);
    }
  }

  playBlock(heavy = false, pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    this._synthNote(this._jitter(heavy ? 360 : 450, 0.06), 'square', t, heavy ? 0.09 : 0.06, heavy ? 0.27 : 0.21, dest, 2200);
    this._synthNote(this._jitter(heavy ? 230 : 320, 0.06), 'triangle', t + 0.015, 0.08, 0.22, dest, 1600);
    this._noiseBurst(t, 0.055, 0.16, dest, 'bandpass', 1800, 700, 1.8);
  }

  playParry(pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    // Shimmering metallic crystal Just-Guard / Perfect Parry chime + deep sub drop
    this._synthNote(1318.5, 'triangle', t, 0.24, 0.34, dest, 6800);
    this._synthNote(1975.5, 'sine', t + 0.015, 0.28, 0.30, dest, 7500);
    this._synthNote(2637.0, 'sine', t + 0.03, 0.22, 0.22, dest, 8000);
    const sub = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160, t);
    sub.frequency.exponentialRampToValueAtTime(42, t + 0.22);
    g.gain.setValueAtTime(0.45, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    sub.connect(g);
    g.connect(dest);
    sub.start(t);
    sub.stop(t + 0.25);
  }

  playGuardCrush(pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    // Glass shield shatter + heavy descending alarm
    this._noiseBurst(t, 0.32, 0.52, dest, 'highpass', 2400, 650, 1.1);
    this._synthNote(840, 'sawtooth', t, 0.12, 0.30, dest, 4800);
    this._synthNote(560, 'sawtooth', t + 0.07, 0.16, 0.30, dest, 3400);
    this._synthNote(260, 'sawtooth', t + 0.14, 0.26, 0.34, dest, 1800);
  }

  playThrow(isTech = false, pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    if (isTech) {
      this._synthNote(980, 'square', t, 0.07, 0.28, dest, 4800);
      this._synthNote(1480, 'triangle', t + 0.03, 0.12, 0.28, dest, 5800);
      this._noiseBurst(t, 0.09, 0.28, dest, 'bandpass', 2200, 900, 1.5);
      return;
    }
    this._noiseBurst(t, 0.08, 0.30, dest, 'bandpass', 1400, 480, 1.4);
    this.playHit('heavy', pan);
  }

  playExSurge(pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    this._synthNote(587.33, 'triangle', t, 0.14, 0.30, dest, 5200);
    this._synthNote(880.0, 'square', t + 0.035, 0.18, 0.24, dest, 5600);
    this._synthNote(1174.66, 'sine', t + 0.07, 0.22, 0.26, dest, 6800);
  }

  playSuperFreeze(pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    // Iconic arcade Super-Freeze bass drop + crystalline shimmer
    const bass = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    bass.type = 'sawtooth';
    bass.frequency.setValueAtTime(140, t);
    bass.frequency.exponentialRampToValueAtTime(32, t + 0.36);
    bg.gain.setValueAtTime(0.55, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    bass.connect(bg);
    bg.connect(dest);
    bass.start(t);
    bass.stop(t + 0.40);

    const sweep = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sweep.type = 'sine';
    sweep.frequency.setValueAtTime(420, t);
    sweep.frequency.exponentialRampToValueAtTime(2200, t + 0.28);
    sg.gain.setValueAtTime(0.28, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    sweep.connect(sg);
    sg.connect(dest);
    sweep.start(t);
    sweep.stop(t + 0.34);

    this._synthNote(1318.5, 'triangle', t + 0.08, 0.28, 0.28, dest, 7000);
    this._synthNote(1760.0, 'triangle', t + 0.14, 0.30, 0.24, dest, 7500);
  }

  playClash(isSuper = false, pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    const dur = isSuper ? 0.34 : 0.24;

    // Shimmering metallic clash harmonics
    this._synthNote(this._jitter(isSuper ? 1320 : 1120, 0.04), 'triangle', t, dur * 0.85, 0.34, dest, 5500);
    this._synthNote(this._jitter(isSuper ? 1980 : 1680, 0.04), 'square', t + 0.015, dur * 0.7, 0.22, dest, 5500);
    this._synthNote(this._jitter(isSuper ? 990 : 840, 0.04), 'sawtooth', t + 0.04, dur * 0.65, 0.2, dest, 4200);

    // Shockwave low punch
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(isSuper ? 150 : 125, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + dur);
    gain.gain.setValueAtTime(isSuper ? 0.5 : 0.38, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playSpecial(isSuper = false, theme = 'magic', pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);

    if (theme === 'fire') {
      this._noiseBurst(t, isSuper ? 0.42 : 0.28, 0.42, dest, 'bandpass', 520, 1450, 0.9);
      this._synthNote(this._jitter(140, 0.06), 'sawtooth', t, 0.25, 0.28, dest, 1200);
    } else if (theme === 'laser') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(this._jitter(1650, 0.05), t);
      osc.frequency.exponentialRampToValueAtTime(240, t + (isSuper ? 0.34 : 0.22));
      gain.gain.setValueAtTime(0.32, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (isSuper ? 0.36 : 0.24));
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.38);
    } else if (theme === 'shotgun') {
      this._noiseBurst(t, 0.22, 0.58, dest, 'lowpass', 3200, 320, 1.3);
      this._synthNote(120, 'triangle', t, 0.14, 0.44, dest, 900);
    } else if (theme === 'electric') {
      for (let i = 0; i < 4; i++) {
        this._synthNote(this._jitter(720 + i * 260, 0.12), 'sawtooth', t + i * 0.04, 0.06, 0.24, dest, 5500);
      }
      this._noiseBurst(t, 0.18, 0.26, dest, 'highpass', 2400, 1200, 1.3);
    } else if (theme === 'metal') {
      this._synthNote(this._jitter(920, 0.05), 'triangle', t, 0.22, 0.30, dest, 5200);
      this._synthNote(this._jitter(1380, 0.05), 'square', t + 0.02, 0.16, 0.20, dest, 4800);
      this._noiseBurst(t, 0.14, 0.24, dest, 'bandpass', 1800, 620, 1.4);
    } else if (theme === 'wind') {
      this._noiseBurst(t, 0.28, 0.36, dest, 'bandpass', 1500, 380, 1.0);
      this._synthNote(this._jitter(340, 0.06), 'sine', t, 0.22, 0.24, dest, 2000);
    } else if (theme === 'orbital') {
      // Satellite orbital plasma cannon strike: deep sub-drop + resonant plasma sweep
      const sub = this.ctx.createOscillator();
      const sg = this.ctx.createGain();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(1420, t);
      sub.frequency.exponentialRampToValueAtTime(52, t + 0.36);
      sg.gain.setValueAtTime(0.46, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.40);
      sub.connect(sg);
      sg.connect(dest);
      sub.start(t);
      sub.stop(t + 0.42);
      this._noiseBurst(t, 0.34, 0.44, dest, 'bandpass', 2600, 340, 1.1);
      this._synthNote(1046.5, 'triangle', t, 0.24, 0.28, dest, 6800);
    } else if (theme === 'impact') {
      this._synthNote(this._jitter(165, 0.05), 'sawtooth', t, 0.22, 0.38, dest, 1400);
      this._noiseBurst(t, 0.18, 0.34, dest, 'bandpass', 720, 220, 1.2);
    } else {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(this._jitter(isSuper ? 220 : 185, 0.06), t);
      osc.frequency.exponentialRampToValueAtTime(this._jitter(isSuper ? 880 : 620, 0.06), t + 0.24);
      gain.gain.setValueAtTime(0.30, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.30);
    }

    if (isSuper) {
      this._synthNote(880, 'square', t + 0.06, 0.22, 0.26, dest, 5000);
      this._synthNote(1174, 'square', t + 0.12, 0.25, 0.26, dest, 5000);
    }
  }

  playSpinKick(pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    for (let i = 0; i < 3; i++) {
      const start = t + i * 0.13;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(this._jitter(240 + i * 50, 0.05), start);
      osc.frequency.exponentialRampToValueAtTime(90, start + 0.11);
      gain.gain.setValueAtTime(0.24, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(start);
      osc.stop(start + 0.13);
      this._noiseBurst(start, 0.09, 0.18, dest, 'bandpass', 1100 + i * 200, 360, 1.4);
    }
  }

  // --- Capa Foley y avisos tácticos ---

  playDash(isBack = false, pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    this._noiseBurst(t, 0.11, 0.22, dest, 'bandpass', isBack ? 1350 : 780, isBack ? 480 : 1450, 1.3);
  }

  playJump(pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this._jitter(185, 0.06), t);
    osc.frequency.exponentialRampToValueAtTime(this._jitter(440, 0.06), t + 0.10);
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  playLand(weight = 1.0, pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    const w = Math.max(0.85, Math.min(1.3, weight || 1.0));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this._jitter(120 / w, 0.06), t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.09);
    gain.gain.setValueAtTime(0.22 * w, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.10);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.11);
    this._noiseBurst(t, 0.06, 0.12 * w, dest, 'lowpass', 420, 120, 1.8);
  }

  playFootstep(weight = 1.0, pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    const w = Math.max(0.85, Math.min(1.3, weight || 1.0));
    this._noiseBurst(t, 0.038, 0.075 * w, dest, 'lowpass', this._jitter(380 / w, 0.1), 110, 2.0);
  }

  playKnockdown(weight = 1.0, pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    const w = Math.max(0.85, Math.min(1.35, weight || 1.0));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(this._jitter(115 / w, 0.06), t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.19);
    gain.gain.setValueAtTime(0.38 * w, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.22);
    this._noiseBurst(t, 0.14, 0.28 * w, dest, 'lowpass', 520, 110, 1.5);
  }

  playBounce(pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    this._synthNote(this._jitter(260, 0.08), 'triangle', t, 0.07, 0.18, dest, 1800);
  }

  playSuperReady(pan = 0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const dest = this._panDest(pan);
    this._synthNote(587.33, 'triangle', t, 0.08, 0.22, dest, 5500);
    this._synthNote(880.0, 'triangle', t + 0.055, 0.09, 0.24, dest, 6000);
    this._synthNote(1174.66, 'sine', t + 0.11, 0.20, 0.28, dest, 7000);
  }

  playCountdownTick(urgent = false) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    this._synthNote(urgent ? 1046.5 : 784.0, 'square', t, 0.065, urgent ? 0.22 : 0.15, this.sfxGain, 4500);
  }

  _ensureKoAudio() {
    if (!this.koAudio && typeof Audio !== 'undefined') {
      const a = new Audio('assets/audio/ko_scream.mp3');
      a.preload = 'auto';
      a.volume = 0.92;
      this.koAudio = a;
    }
    return this.koAudio;
  }

  _preloadKoAudio() {
    this._ensureKoAudio();
    if (this.koBuffer || this.koBufferLoading || !this.ctx || typeof fetch !== 'function') return;
    this.koBufferLoading = true;
    fetch('assets/audio/ko_scream.mp3')
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => (buf && this.ctx ? this.ctx.decodeAudioData(buf) : null))
      .then((decoded) => {
        if (decoded) this.koBuffer = decoded;
      })
      .catch(() => {})
      .finally(() => {
        this.koBufferLoading = false;
      });
  }

  _playKoSynthFallback() {
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const start = t + i * 0.14;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160 - i * 35, start);
      osc.frequency.exponentialRampToValueAtTime(28, start + 0.28);
      gain.gain.setValueAtTime(0.45 * Math.pow(0.7, i), start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.32);
    }
  }

  playKO() {
    this.unlock();
    if (!this.sfxEnabled || this.backgroundPaused) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - (this.lastKoAt || 0) < 300) return;
    this.lastKoAt = now;

    if (this.ctx && this.sfxGain && this.koBuffer) {
      try {
        const src = this.ctx.createBufferSource();
        const gain = this.ctx.createGain();
        src.buffer = this.koBuffer;
        gain.gain.value = 1.25;
        src.connect(gain);
        gain.connect(this.sfxGain);
        src.start(0);
        return;
      } catch {
        // Fall through to HTMLAudioElement fallback
      }
    }

    const audio = this._ensureKoAudio();
    if (audio) {
      try {
        audio.currentTime = 0;
        audio.volume = Math.max(0, Math.min(1, 0.92 * this.sfxVol));
        const p = audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => this._playKoSynthFallback());
        }
        return;
      } catch {
        // Fall through to synth fallback
      }
    }

    this._playKoSynthFallback();
  }

  /**
   * Bright, cheerful, elevated chuckle SFX ("risa risueña y elevada" for Luise).
   */
  playLaugh(pitchScale = 1.0) {
    this.unlock();
    if (!this.ctx || !this.sfxEnabled) return;
    const t = this.ctx.currentTime;
    const notes = [587.33, 739.99, 659.25, 830.61, 932.33, 1046.5];
    notes.forEach((baseFreq, i) => {
      const start = t + i * 0.088;
      const freq = baseFreq * pitchScale;
      const osc = this.ctx.createOscillator();
      const harmonic = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 0.9, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.14, start + 0.04);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.96, start + 0.08);

      harmonic.type = 'sine';
      harmonic.frequency.setValueAtTime(freq * 2.0, start);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450 * pitchScale, start);
      filter.Q.value = 1.8;

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.32, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.085);

      osc.connect(filter);
      harmonic.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(start);
      harmonic.start(start);
      osc.stop(start + 0.092);
      harmonic.stop(start + 0.092);
    });
  }

  // --- Voces Reales (MP3) y Respaldo TTS ---

  hasVoiceClip(fighterId, clipType) {
    return Boolean(VOICE_CLIPS[`${fighterId}:${clipType}`]);
  }

  /** Duracion real (seg) de un clip de voz si ya cargo sus metadatos; si no, un valor de respaldo. */
  clipDuration(clipKey, fallback = 3.6) {
    if (!VOICE_CLIPS[clipKey]) return 0;
    const audio = this._getVoiceAudio(clipKey);
    const d = audio ? audio.duration : NaN;
    return Number.isFinite(d) && d > 0 ? d : fallback;
  }

  sequenceDuration(clipKeys, fallbackEach = 1.2) {
    return (clipKeys || []).reduce((sum, k) => sum + this.clipDuration(k, fallbackEach), 0);
  }

  _getVoiceAudio(clipKey, cache = this.voiceAudioCache) {
    const src = VOICE_CLIPS[clipKey];
    if (!src || typeof Audio === 'undefined') return null;
    if (!cache[clipKey]) {
      const audio = new Audio(src);
      audio.preload = 'auto';
      audio.volume = 1.0;
      cache[clipKey] = audio;
    }
    return cache[clipKey];
  }

  preloadFighterVoices(fighterId) {
    for (const key of Object.keys(VOICE_CLIPS)) {
      if (key.startsWith(`${fighterId}:`)) {
        this._getVoiceAudio(key);
      }
    }
  }

  preloadAnnouncerVoices() {
    for (const key of Object.keys(VOICE_CLIPS)) {
      if (key.startsWith('announcer:')) {
        const targetCache =
          key.startsWith('announcer:fx_') ? this.calloutAudioCache : this.voiceAudioCache;
        this._getVoiceAudio(key, targetCache);
      }
    }
  }

  _waitVoiceBuffered(clipKey, timeoutMs = 3500) {
    const audio = this._getVoiceAudio(clipKey);
    if (!audio) return Promise.resolve();
    if (audio.readyState >= 3) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        audio.removeEventListener('canplaythrough', done);
        audio.removeEventListener('loadeddata', done);
        audio.removeEventListener('error', done);
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      audio.addEventListener('canplaythrough', done, { once: true });
      audio.addEventListener('loadeddata', done, { once: true });
      audio.addEventListener('error', done, { once: true });
      try {
        if (audio.readyState === 0) audio.load();
      } catch {
        done();
      }
    });
  }

  preloadMatchVoices(p1Id, p2Id, stageId, timeoutMs = 4000) {
    this._preloadKoAudio();
    this.preloadAnnouncerVoices();
    if (p1Id) this.preloadFighterVoices(p1Id);
    if (p2Id) this.preloadFighterVoices(p2Id);
    const criticalKeys = [
      'announcer:round_1',
      stageId ? `announcer:stage_${stageId}` : null,
      p1Id ? `${p1Id}:intro` : null,
      p2Id ? `${p2Id}:intro` : null,
      'announcer:fight',
    ].filter(Boolean);
    if (criticalKeys.length === 0) return Promise.resolve();
    return Promise.race([
      Promise.all(criticalKeys.map((k) => this._waitVoiceBuffered(k, timeoutMs))),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  stopVoice() {
    this.voiceSeqId += 1;
    if (this.activeVoiceTimer) {
      clearTimeout(this.activeVoiceTimer);
      this.activeVoiceTimer = null;
    }
    if (this.activeVoiceAudio) {
      try {
        this.activeVoiceAudio.onended = null;
        this.activeVoiceAudio.onerror = null;
        this.activeVoiceAudio.pause();
        this.activeVoiceAudio.currentTime = 0;
      } catch {
        // Ignorar errores de reinicio multimedia
      }
      this.activeVoiceAudio = null;
    }
    this._stopCallout();
    this._duckMusic(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  _playVoiceClip(clipKey, { overlapTailMs = 0, onNext, onFail } = {}) {
    if (this.backgroundPaused) {
      if (onFail) onFail();
      return false;
    }
    const audio = this._getVoiceAudio(clipKey);
    if (!audio) {
      if (onFail) onFail();
      return false;
    }
    try {
      if (this.activeVoiceTimer) {
        clearTimeout(this.activeVoiceTimer);
        this.activeVoiceTimer = null;
      }
      if (this.activeVoiceAudio && this.activeVoiceAudio !== audio) {
        try {
          this.activeVoiceAudio.onended = null;
          this.activeVoiceAudio.onerror = null;
          this.activeVoiceAudio.pause();
          this.activeVoiceAudio.currentTime = 0;
        } catch {
          // Ignorar errores de reinicio multimedia
        }
      }
      audio.currentTime = 0;
      audio.volume = this.voiceVol;
      this.activeVoiceAudio = audio;
      this._duckMusic(true);

      let finished = false;
      const finish = (failed = false) => {
        if (finished) return;
        finished = true;
        audio.onended = null;
        audio.onerror = null;
        if (this.activeVoiceTimer) {
          clearTimeout(this.activeVoiceTimer);
          this.activeVoiceTimer = null;
        }
        if (failed) {
          if (onFail) onFail();
        } else if (onNext) {
          onNext();
        }
      };

      const scheduleOverlap = () => {
        if (finished || overlapTailMs <= 0 || !onNext) return;
        if (Number.isFinite(audio.duration) && audio.duration > 0.35) {
          const delayMs = Math.max(180, audio.duration * 1000 - overlapTailMs);
          if (this.activeVoiceTimer) clearTimeout(this.activeVoiceTimer);
          this.activeVoiceTimer = setTimeout(() => finish(false), delayMs);
        }
      };

      audio.onended = () => finish(false);
      audio.onerror = () => finish(true);
      if (overlapTailMs > 0 && onNext) {
        audio.addEventListener('loadedmetadata', scheduleOverlap, { once: true });
      }
      scheduleOverlap();

      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => finish(true));
      }
      return true;
    } catch {
      if (onFail) onFail();
      return false;
    }
  }

  isVoicePlaying() {
    if (this.activeVoiceTimer) return true;
    if (this.activeVoiceAudio && !this.activeVoiceAudio.paused && !this.activeVoiceAudio.ended) {
      return true;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
      return true;
    }
    return false;
  }

  playVoiceSequence(
    clipKeys,
    {
      pitch = 0.85,
      rate = 1.05,
      urgent = false,
      preferClipOnly = true,
      fallbackText = '',
      overlapTailMs = 0,
      onComplete = null,
    } = {}
  ) {
    let completed = false;
    const finishSeq = () => {
      if (completed) return;
      completed = true;
      if (onComplete) onComplete();
    };
    if (!this.voiceEnabled) {
      finishSeq();
      return false;
    }
    const keys = (clipKeys || []).filter((k) => Boolean(VOICE_CLIPS[k]));
    if (!keys.length) {
      if (!preferClipOnly && fallbackText) {
        this.speak(fallbackText, { pitch, rate, urgent, onComplete: finishSeq });
      } else {
        finishSeq();
      }
      return false;
    }

    if (urgent || (this.activeVoiceAudio && !this.activeVoiceAudio.paused) || this.activeVoiceTimer) {
      this.stopVoice();
    } else {
      this.voiceSeqId += 1;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    }

    const seqId = this.voiceSeqId;
    const playStep = (idx) => {
      if (!this.voiceEnabled || seqId !== this.voiceSeqId) return;
      if (idx >= keys.length) {
        this.activeVoiceAudio = null;
        this._duckMusic(false);
        finishSeq();
        return;
      }
      const hasMore = idx < keys.length - 1;
      this._playVoiceClip(keys[idx], {
        overlapTailMs: hasMore ? overlapTailMs : 0,
        onNext: () => playStep(idx + 1),
        onFail: () => {
          if (!this.voiceEnabled || seqId !== this.voiceSeqId) return;
          if (idx === 0 && !preferClipOnly && fallbackText) {
            this.activeVoiceAudio = null;
            this._duckMusic(false);
            this.speak(fallbackText, { pitch, rate, urgent: false, onComplete: finishSeq });
          } else {
            playStep(idx + 1);
          }
        },
      });
    };

    playStep(0);
    return true;
  }

  playCallout(clipKey, { volume = 0.78, cooldownMs = 350, group = '' } = {}) {
    if (!this.voiceEnabled || this.backgroundPaused) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (cooldownMs > 0) {
      if (now - (this.lastCalloutAt[clipKey] || 0) < cooldownMs) return false;
      if (group && now - (this.lastCalloutAt[`_g:${group}`] || 0) < cooldownMs) return false;
    }
    const audio = this._getVoiceAudio(clipKey, this.calloutAudioCache);
    if (!audio) return false;

    this.lastCalloutAt[clipKey] = now;
    if (group) this.lastCalloutAt[`_g:${group}`] = now;

    try {
      if (this.activeCalloutAudio && this.activeCalloutAudio !== audio) {
        this.activeCalloutAudio.pause();
        this.activeCalloutAudio.currentTime = 0;
      }
      audio.currentTime = 0;
      audio.volume = Math.max(0, Math.min(1, volume * this.voiceVol));
      this.activeCalloutAudio = audio;
      audio.onended = () => {
        if (this.activeCalloutAudio === audio) {
          this.activeCalloutAudio = null;
        }
      };
      audio.onerror = () => {
        if (this.activeCalloutAudio === audio) {
          this.activeCalloutAudio = null;
        }
      };
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (this.activeCalloutAudio === audio) {
            this.activeCalloutAudio = null;
          }
        });
      }
      return true;
    } catch {
      return false;
    }
  }

  playVoice(
    clipKey,
    fallbackText = '',
    { pitch = 1.0, rate = 1.06, urgent = false, preferClipOnly = false, onComplete = null } = {}
  ) {
    let completed = false;
    const done = () => {
      if (completed) return;
      completed = true;
      if (onComplete) onComplete();
    };
    if (!this.voiceEnabled || this.backgroundPaused) {
      done();
      return false;
    }
    const cachedAudio = this._getVoiceAudio(clipKey);
    const audio =
      cachedAudio && !cachedAudio.paused && !cachedAudio.ended && typeof cachedAudio.cloneNode === 'function'
        ? cachedAudio.cloneNode()
        : cachedAudio;
    if (audio) {
      try {
        if (urgent || (this.activeVoiceAudio && !this.activeVoiceAudio.paused) || this.activeVoiceTimer) {
          this.stopVoice();
        } else {
          this.voiceSeqId += 1;
          if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
          }
        }
        const seqId = this.voiceSeqId;
        audio.currentTime = 0;
        audio.volume = this.voiceVol;
        this.activeVoiceAudio = audio;
        this._duckMusic(true);
        let settled = false;
        let safetyId = null;
        const clearDuck = (shouldFinish = true) => {
          if (settled) return;
          settled = true;
          if (safetyId) {
            clearTimeout(safetyId);
            safetyId = null;
          }
          audio.onended = null;
          audio.onerror = null;
          if (seqId !== this.voiceSeqId) return;
          if (this.activeVoiceAudio === audio) {
            this.activeVoiceAudio = null;
            this._duckMusic(false);
          }
          if (shouldFinish) done();
        };
        const armSafety = () => {
          if (settled) return;
          if (safetyId) clearTimeout(safetyId);
          const durMs = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : 4500;
          safetyId = setTimeout(() => clearDuck(true), durMs + 1800);
        };
        audio.onended = () => clearDuck(true);
        audio.onerror = () => clearDuck(true);
        audio.addEventListener('loadedmetadata', armSafety, { once: true });
        armSafety();
        const p = audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            clearDuck(false);
            if (!preferClipOnly && fallbackText) {
              this.speak(fallbackText, { pitch, rate, urgent: false, onComplete: done });
            } else {
              done();
            }
          });
        }
        return true;
      } catch {
        if (this.activeVoiceAudio === audio) {
          this.activeVoiceAudio = null;
        }
        this._duckMusic(false);
      }
    }
    if (!preferClipOnly && fallbackText) {
      this.speak(fallbackText, { pitch, rate, urgent, onComplete: done });
    } else {
      done();
    }
    return false;
  }

  playFighterVoice(fighter, clipType, opts = {}) {
    if (!fighter) {
      if (opts.onComplete) opts.onComplete();
      return false;
    }
    const key = `${fighter.id}:${clipType}`;
    const fallbackText = fighter.quotes?.[clipType] || '';
    const v = fighter.voice || {};
    return this.playVoice(key, fallbackText, {
      pitch: opts.pitch ?? v.pitch ?? 1.0,
      rate: opts.rate ?? v.rate ?? 1.05,
      urgent: opts.urgent ?? false,
      preferClipOnly: opts.preferClipOnly ?? false,
      onComplete: opts.onComplete ?? null,
    });
  }

  speak(text, { pitch = 1.0, rate = 1.06, urgent = false, onComplete = null } = {}) {
    let spokenDone = false;
    const finishSpeak = () => {
      if (spokenDone) return;
      spokenDone = true;
      if (onComplete) onComplete();
    };
    if (!this.voiceEnabled || this.backgroundPaused || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      finishSpeak();
      return;
    }
    try {
      if (urgent) {
        this.stopVoice();
      }
      const utter = new SpeechSynthesisUtterance(text);
      const esVoice =
        this.voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('es-es')) ||
        this.voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('es'));
      if (esVoice) utter.voice = esVoice;
      utter.lang = 'es-ES';
      utter.pitch = Math.max(0.5, Math.min(1.6, pitch));
      utter.rate = Math.max(0.7, Math.min(1.5, rate));
      utter.volume = Math.max(0, Math.min(1, 0.95 * this.voiceVol));
      utter.onend = finishSpeak;
      utter.onerror = finishSpeak;
      window.speechSynthesis.speak(utter);
    } catch {
      finishSpeak();
    }
  }
}

export const soundEngine = new SoundEngine();
