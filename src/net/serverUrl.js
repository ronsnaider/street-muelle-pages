export const PUBLIC_GAME_ORIGIN = 'https://juego.vigiatracker.com/';

/**
 * Returns true when running inside the Capacitor native shell (Android / iOS APK/IPA).
 * Note: http://localhost:4173/ during local desktop dev returns false because
 * Capacitor's WebView uses https://localhost (no port) with window.Capacitor injected.
 */
export function isNativeApp() {
  try {
    const cap = window.Capacitor;
    if (cap) {
      if (typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
        return true;
      }
      if (typeof cap.getPlatform === 'function') {
        const p = cap.getPlatform();
        if (p === 'android' || p === 'ios') return true;
      }
    }
  } catch {
    // Ignore global lookup failures in restricted contexts
  }
  const proto = window.location?.protocol || '';
  if (proto === 'capacitor:' || proto === 'ionic:' || proto === 'file:') {
    return true;
  }
  const host = window.location?.hostname || '';
  const port = window.location?.port || '';
  return proto === 'https:' && host === 'localhost' && !port;
}

export function isStandaloneApp() {
  return (
    isNativeApp() ||
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    window.navigator?.standalone === true
  );
}

export function getServerBaseUrl() {
  if (isNativeApp()) return PUBLIC_GAME_ORIGIN;
  if (window.location?.protocol?.startsWith('http')) {
    return new URL('./', window.location.href).href;
  }
  return PUBLIC_GAME_ORIGIN;
}

export function apiUrl(path) {
  const rel = String(path || '').replace(/^\/+/, '');
  return new URL(rel, getServerBaseUrl()).href;
}

export function wsUrl(path = 'ws') {
  const rel = String(path || 'ws').replace(/^\/+/, '');
  const u = new URL(rel, getServerBaseUrl());
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  return u.href;
}

export function apkDownloadUrl() {
  return new URL('downloads/StreetMuelle.apk', getServerBaseUrl()).href;
}
