const CACHE_NAME = 'street-muelle-v116';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css?v=116',
  './manifest.json',
  './src/main.js?v=116',
  './src/data/characters.js',
  './src/data/stages.js',
  './src/audio/soundEngine.js',
  './src/ai/fighterAI.js',
  './src/input/inputManager.js',
  './src/engine/stageRenderer.js',
  './src/engine/fighterRenderer.js',
  './src/engine/gameEngine.js',
  './src/engine/endingCutscene.js',
  './src/net/serverUrl.js',
  './src/net/netClient.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/audio/ko_scream.mp3',
];
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './src/main.js',
  './src/data/characters.js',
  './src/data/stages.js',
  './src/audio/soundEngine.js',
  './src/ai/fighterAI.js',
  './src/input/inputManager.js',
  './src/engine/stageRenderer.js',
  './src/engine/fighterRenderer.js',
  './src/engine/gameEngine.js',
  './src/engine/endingCutscene.js',
  './src/net/serverUrl.js',
  './src/net/netClient.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/ending/cena_final.jpg',
  './assets/audio/ko_scream.mp3',
  './assets/audio/intro.mp3',
  './assets/audio/ending_victory.mp3',
  './assets/audio/stage_azotea.mp3',
  './assets/audio/stage_carga_aerea.mp3',
  './assets/audio/stage_cintas.mp3',
  './assets/audio/stage_frigorifico.mp3',
  './assets/audio/stage_lounge.mp3',
  './assets/audio/stage_monte.mp3',
  './assets/audio/stage_muelle_lluvia.mp3',
  './assets/audio/stage_pasarela.mp3',
  './assets/audio/stage_pasillo_14.mp3',
  './assets/audio/stage_pasillo_16.mp3',
  './assets/audio/stage_plataforma.mp3',
  './assets/audio/stage_puerto.mp3',
  './assets/audio/stage_recepcion.mp3',
  './assets/audio/stage_ring_siberia.mp3',
  './assets/audio/stage_taller.mp3',
  './assets/audio/stage_tarimas.mp3',
  './assets/audio/stage_techo_camion.mp3',
  './assets/audio/theme_1.mp3',
  './assets/audio/theme_2.mp3',
  './assets/audio/theme_3.mp3',
  './assets/audio/theme_4.mp3',
  './assets/audio/voices/zurita_intro.mp3',
  './assets/audio/voices/zurita_special.mp3',
  './assets/audio/voices/zurita_anti.mp3',
  './assets/audio/voices/zurita_win.mp3',
  './assets/audio/voices/palmero_intro.mp3',
  './assets/audio/voices/palmero_special.mp3',
  './assets/audio/voices/palmero_anti.mp3',
  './assets/audio/voices/palmero_win.mp3',
  './assets/audio/voices/mario_intro.mp3',
  './assets/audio/voices/mario_special.mp3',
  './assets/audio/voices/mario_anti.mp3',
  './assets/audio/voices/mario_win.mp3',
  './assets/audio/voices/ron_intro.mp3?v=2',
  './assets/audio/voices/ron_special.mp3?v=2',
  './assets/audio/voices/ron_anti.mp3',
  './assets/audio/voices/ron_win.mp3?v=2',
  './assets/audio/voices/cuerpo_intro.mp3',
  './assets/audio/voices/cuerpo_special.mp3',
  './assets/audio/voices/cuerpo_anti.mp3',
  './assets/audio/voices/cuerpo_win.mp3',
  './assets/audio/voices/castro_intro.mp3',
  './assets/audio/voices/castro_special.mp3',
  './assets/audio/voices/castro_anti.mp3',
  './assets/audio/voices/castro_win.mp3',
  './assets/audio/voices/loren_intro.mp3?v=3',
  './assets/audio/voices/loren_special.mp3?v=3',
  './assets/audio/voices/loren_anti.mp3?v=3',
  './assets/audio/voices/loren_win.mp3?v=3',
  './assets/audio/voices/abuelo_intro.mp3',
  './assets/audio/voices/abuelo_special.mp3',
  './assets/audio/voices/abuelo_anti.mp3',
  './assets/audio/voices/abuelo_win.mp3',
  './assets/audio/voices/belinchon_intro.mp3',
  './assets/audio/voices/belinchon_special.mp3',
  './assets/audio/voices/belinchon_anti.mp3',
  './assets/audio/voices/belinchon_win.mp3',
  './assets/audio/voices/davide_intro.mp3',
  './assets/audio/voices/davide_special.mp3',
  './assets/audio/voices/davide_anti.mp3',
  './assets/audio/voices/davide_win.mp3',
  './assets/audio/voices/luise_intro.mp3',
  './assets/audio/voices/luise_special.mp3',
  './assets/audio/voices/luise_anti.mp3',
  './assets/audio/voices/luise_win.mp3',
  './assets/audio/voices/alvaro_intro.mp3',
  './assets/audio/voices/alvaro_special.mp3',
  './assets/audio/voices/alvaro_anti.mp3',
  './assets/audio/voices/alvaro_win.mp3',
  './assets/audio/voices/valeria_intro.mp3',
  './assets/audio/voices/valeria_special.mp3',
  './assets/audio/voices/valeria_anti.mp3',
  './assets/audio/voices/valeria_win.mp3',
  './assets/audio/voices/carmen_intro.mp3',
  './assets/audio/voices/carmen_special.mp3',
  './assets/audio/voices/carmen_anti.mp3',
  './assets/audio/voices/carmen_win.mp3',
  './assets/audio/voices/elena_intro.mp3',
  './assets/audio/voices/elena_special.mp3',
  './assets/audio/voices/elena_anti.mp3',
  './assets/audio/voices/elena_win.mp3',
  './assets/audio/voices/zurita_spin.mp3',
  './assets/audio/voices/palmero_spin.mp3',
  './assets/audio/voices/mario_spin.mp3',
  './assets/audio/voices/ron_spin.mp3',
  './assets/audio/voices/cuerpo_spin.mp3',
  './assets/audio/voices/castro_spin.mp3',
  './assets/audio/voices/loren_spin.mp3?v=3',
  './assets/audio/voices/abuelo_spin.mp3',
  './assets/audio/voices/belinchon_spin.mp3',
  './assets/audio/voices/davide_spin.mp3',
  './assets/audio/voices/luise_spin.mp3',
  './assets/audio/voices/alvaro_spin.mp3',
  './assets/audio/voices/valeria_spin.mp3',
  './assets/audio/voices/carmen_spin.mp3',
  './assets/audio/voices/elena_spin.mp3',
  './assets/audio/voices/perilla_intro.mp3',
  './assets/audio/voices/perilla_special.mp3',
  './assets/audio/voices/perilla_anti.mp3',
  './assets/audio/voices/perilla_win.mp3',
  './assets/audio/voices/perilla_spin.mp3',
  './assets/audio/voices/rafa_intro.mp3',
  './assets/audio/voices/rafa_special.mp3',
  './assets/audio/voices/rafa_anti.mp3',
  './assets/audio/voices/rafa_win.mp3',
  './assets/audio/voices/rafa_spin.mp3',
  './assets/audio/voices/douglas_intro.mp3',
  './assets/audio/voices/douglas_special.mp3',
  './assets/audio/voices/douglas_anti.mp3',
  './assets/audio/voices/douglas_win.mp3',
  './assets/audio/voices/douglas_spin.mp3',
  './assets/audio/voices/victor_intro.mp3',
  './assets/audio/voices/victor_special.mp3',
  './assets/audio/voices/victor_anti.mp3',
  './assets/audio/voices/victor_win.mp3',
  './assets/audio/voices/victor_spin.mp3',
  './assets/audio/voices/lolo_intro.mp3',
  './assets/audio/voices/lolo_special.mp3',
  './assets/audio/voices/lolo_anti.mp3',
  './assets/audio/voices/lolo_win.mp3',
  './assets/audio/voices/lolo_spin.mp3',
  './assets/audio/voices/agus_intro.mp3',
  './assets/audio/voices/agus_special.mp3',
  './assets/audio/voices/agus_anti.mp3',
  './assets/audio/voices/agus_win.mp3',
  './assets/audio/voices/agus_spin.mp3',
  './assets/audio/announcer/name_zurita.mp3',
  './assets/audio/announcer/name_palmero.mp3',
  './assets/audio/announcer/name_mario.mp3',
  './assets/audio/announcer/name_ron.mp3',
  './assets/audio/announcer/name_cuerpo.mp3',
  './assets/audio/announcer/name_castro.mp3',
  './assets/audio/announcer/name_loren.mp3',
  './assets/audio/announcer/name_abuelo.mp3',
  './assets/audio/announcer/name_belinchon.mp3',
  './assets/audio/announcer/name_davide.mp3',
  './assets/audio/announcer/name_luise.mp3',
  './assets/audio/announcer/name_alvaro.mp3',
  './assets/audio/announcer/name_valeria.mp3',
  './assets/audio/announcer/name_carmen.mp3',
  './assets/audio/announcer/name_elena.mp3',
  './assets/audio/announcer/name_perilla.mp3',
  './assets/audio/announcer/name_rafa.mp3',
  './assets/audio/announcer/name_douglas.mp3',
  './assets/audio/announcer/name_victor.mp3',
  './assets/audio/announcer/name_lolo.mp3',
  './assets/audio/announcer/name_agus.mp3',
  './assets/audio/announcer/versus.mp3',
  './assets/audio/announcer/round_1.mp3',
  './assets/audio/announcer/round_2.mp3',
  './assets/audio/announcer/round_3.mp3',
  './assets/audio/announcer/fight.mp3',
  './assets/audio/announcer/fight_2.mp3',
  './assets/audio/announcer/ko.mp3',
  './assets/audio/announcer/perfect.mp3',
  './assets/audio/announcer/double_ko.mp3',
  './assets/audio/announcer/tiempo.mp3',
  './assets/audio/announcer/gana.mp3',
  './assets/audio/announcer/asalto_decisivo.mp3',
  './assets/audio/announcer/a_repartir_albaranes.mp3',
  './assets/audio/announcer/empate_brutal.mp3',
  './assets/audio/announcer/empate.mp3',
  './assets/audio/announcer/fin_del_tiempo.mp3',
  './assets/audio/announcer/fx_zas.mp3',
  './assets/audio/announcer/fx_crack.mp3',
  './assets/audio/announcer/fx_toma.mp3',
  './assets/audio/announcer/fx_plas.mp3',
  './assets/audio/announcer/fx_bollo.mp3',
  './assets/audio/announcer/fx_bloqueo.mp3',
  './assets/audio/announcer/stage_oficina.mp3',
  './assets/audio/announcer/stage_almacen.mp3',
  './assets/audio/announcer/stage_recepcion.mp3',
  './assets/audio/announcer/stage_camion.mp3',
  './assets/audio/announcer/stage_campa.mp3',
  './assets/audio/announcer/stage_muelle_lluvia.mp3',
  './assets/audio/announcer/stage_techo_camion.mp3',
  './assets/audio/announcer/stage_plataforma.mp3',
  './assets/audio/announcer/stage_pasarela.mp3',
  './assets/audio/announcer/stage_carga_aerea.mp3',
  './assets/audio/announcer/stage_frigorifico.mp3',
  './assets/audio/announcer/stage_cintas.mp3',
  './assets/audio/announcer/stage_puerto.mp3',
  './assets/audio/announcer/stage_taller.mp3',
  './assets/audio/announcer/stage_azotea.mp3',
  './assets/heads/zurita.png?v=71',
  './assets/heads/palmero.png?v=71',
  './assets/heads/mario.png?v=71',
  './assets/heads/ron.png?v=71',
  './assets/heads/cuerpo.png?v=71',
  './assets/heads/castro.png?v=71',
  './assets/heads/loren.png?v=71',
  './assets/heads/abuelo.png?v=71',
  './assets/heads/belinchon.png?v=71',
  './assets/heads/davide.png?v=71',
  './assets/heads/luise.png?v=71',
  './assets/heads/alvaro.png?v=71',
  './assets/heads/valeria.png?v=71',
  './assets/heads/carmen.png?v=71',
  './assets/heads/elena.png?v=71',
  './assets/heads/perilla.png?v=71',
  './assets/heads/rafa.png?v=71',
  './assets/heads/douglas.png?v=71',
  './assets/heads/victor.png?v=71',
  './assets/heads/lolo.png?v=71',
  './assets/heads/agus.png?v=71',
  './assets/portraits/zurita_card.png?v=71',
  './assets/portraits/palmero_card.png?v=71',
  './assets/portraits/mario_card.png?v=71',
  './assets/portraits/ron_card.png?v=71',
  './assets/portraits/cuerpo_card.png?v=71',
  './assets/portraits/castro_card.png?v=71',
  './assets/portraits/loren_card.png?v=71',
  './assets/portraits/abuelo_card.png?v=71',
  './assets/portraits/belinchon_card.png?v=71',
  './assets/portraits/davide_card.png?v=71',
  './assets/portraits/luise_card.png?v=71',
  './assets/portraits/alvaro_card.png?v=71',
  './assets/portraits/valeria_card.png?v=71',
  './assets/portraits/carmen_card.png?v=71',
  './assets/portraits/elena_card.png?v=71',
  './assets/portraits/perilla_card.png?v=71',
  './assets/portraits/rafa_card.png?v=71',
  './assets/portraits/douglas_card.png?v=71',
  './assets/portraits/victor_card.png?v=71',
  './assets/portraits/lolo_card.png?v=71',
  './assets/portraits/agus_card.png?v=71',
  './assets/sprites/zurita.webp?v=111',
  './assets/sprites/palmero.webp?v=111',
  './assets/sprites/mario.webp?v=111',
  './assets/sprites/ron.webp?v=111',
  './assets/sprites/cuerpo.webp?v=111',
  './assets/sprites/castro.webp?v=111',
  './assets/sprites/loren.webp?v=111',
  './assets/sprites/abuelo.webp?v=111',
  './assets/sprites/belinchon.webp?v=111',
  './assets/sprites/davide.webp?v=111',
  './assets/sprites/luise.webp?v=111',
  './assets/sprites/alvaro.webp?v=111',
  './assets/sprites/valeria.webp?v=111',
  './assets/sprites/carmen.webp?v=111',
  './assets/sprites/elena.webp?v=111',
  './assets/sprites/perilla.webp?v=111',
  './assets/sprites/rafa.webp?v=111',
  './assets/sprites/douglas.webp?v=111',
  './assets/sprites/victor.webp?v=111',
  './assets/sprites/lolo.webp?v=111',
  './assets/sprites/agus.webp?v=111',
  './assets/stages/oficina.jpg?v=71',
  './assets/stages/almacen.jpg?v=71',
  './assets/stages/recepcion.jpg?v=71',
  './assets/stages/camion.jpg?v=71',
  './assets/stages/campa.jpg?v=71',
  './assets/stages/muelle_lluvia.jpg?v=71',
  './assets/stages/techo_camion.jpg?v=71',
  './assets/stages/plataforma.jpg?v=71',
  './assets/stages/pasarela.jpg?v=71',
  './assets/stages/carga_aerea.jpg?v=71',
  './assets/stages/frigorifico.jpg?v=71',
  './assets/stages/cintas.jpg?v=71',
  './assets/stages/puerto.jpg?v=71',
  './assets/stages/taller.jpg?v=71',
  './assets/stages/azotea.jpg?v=71',
  './assets/stages/pasillo_14.jpg?v=71',
  './assets/stages/lounge.jpg?v=71',
  './assets/stages/pasillo_16.jpg?v=71',
  './assets/stages/ring_siberia.jpg?v=71',
  './assets/stages/tarimas.jpg?v=71',
  './assets/stages/monte.jpg?v=71',
  './assets/stages/arcade_map_bg.jpg?v=72',
  './assets/video/reto_torneo.mp4?v=113'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

async function precacheFullAssetsInBackground() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const batchSize = 12;
    for (let i = 0; i < ASSETS.length; i += batchSize) {
      const batch = ASSETS.slice(i, i + batchSize);
      await Promise.allSettled(
        batch.map(async (url) => {
          const existing = await cache.match(url, { ignoreSearch: false });
          if (!existing) {
            const res = await fetch(url, { cache: 'no-cache' });
            if (res && res.status === 200) {
              await cache.put(url, res);
            }
          }
        })
      );
    }
  } catch {}
}

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('street-muelle-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => {
      precacheFullAssetsInBackground();
    })
  );
  self.clients.claim();
});

function fetchForHandler(request) {
  if (request.mode !== 'navigate') {
    return fetch(request);
  }
  return Promise.race([
    fetch(request),
    new Promise((_, reject) => setTimeout(() => reject(new Error('nav-timeout')), 3500)),
  ]);
}

// Network-first so updates always apply immediately, with offline cache fallback
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (e.request.cache === 'only-if-cached' && e.request.mode !== 'same-origin') return;
  const reqUrl = new URL(e.request.url);
  if (reqUrl.origin !== self.location.origin) return;
  // Never intercept APK downloads, API endpoints, or WebSocket upgrades
  if (
    reqUrl.pathname.startsWith('/api/') ||
    reqUrl.pathname.startsWith('/download') ||
    reqUrl.pathname.endsWith('.apk') ||
    reqUrl.pathname === '/ws'
  ) {
    return;
  }
  // For audio/video Range requests, stream from network when online and fall back to full cached asset offline
  if (e.request.headers.has('range')) {
    e.respondWith(
      fetch(e.request).catch(() =>
        caches.match(e.request, { ignoreSearch: true }).then((cached) =>
          cached || new Response('', { status: 504, statusText: 'Offline' })
        )
      )
    );
    return;
  }
  e.respondWith(
    fetchForHandler(e.request)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(e.request, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          if (e.request.mode === 'navigate') return caches.match('./index.html');
          return new Response('', { status: 504, statusText: 'Offline' });
        })
      )
  );
});
