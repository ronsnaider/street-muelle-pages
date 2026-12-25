/**
 * Cliente WebSocket para Duelo LAN 2 Moviles en Red (Sala + Inputs + Snapshots).
 */

import { wsUrl } from './serverUrl.js';

export class NetClient {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.role = 0; // 0 = none, 1 = host (J1), 2 = guest (J2)
    this.room = null;
    this.handlers = {};
    this._lastSentInputJson = '';
    this._lastSentAt = 0;
    this.pingMs = 0;
    this._lastRemoteTs = 0;
  }

  on(event, fn) {
    this.handlers[event] = fn;
  }

  _emit(event, payload) {
    const fn = this.handlers[event];
    if (fn) fn(payload);
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      if (!location.host) {
        reject(new Error('No HTTP host available'));
        return;
      }
      const targetWsUrl = wsUrl('ws');
      const ws = new WebSocket(targetWsUrl);
      this.ws = ws;
      let settled = false;

      ws.onopen = () => {
        this.connected = true;
        settled = true;
        this._emit('connect');
        resolve();
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error('No se pudo conectar al servidor de red local.'));
        }
      };

      ws.onclose = () => {
        const wasConnected = this.connected;
        this.connected = false;
        this.ws = null;
        this.role = 0;
        this.room = null;
        if (wasConnected) this._emit('disconnect');
      };

      ws.onmessage = (e) => {
        let data;
        try {
          data = JSON.parse(e.data);
        } catch {
          return;
        }
        const t = data.type;
        if (t === 'st') {
          if (data.s) {
            if (data.s.ht) this._lastRemoteTs = data.s.ht;
            if (data.s.gt) {
              const rtt = Math.max(1, Math.round(performance.now() - data.s.gt));
              this.pingMs = this.pingMs ? Math.round(this.pingMs * 0.7 + rtt * 0.3) : rtt;
              this._emit('ping', this.pingMs);
            }
          }
          this._emit('state', data.s);
        } else if (t === 'in') {
          if (data.i) {
            if (data.i.gt) this._lastRemoteTs = data.i.gt;
            if (data.i.ht) {
              const rtt = Math.max(1, Math.round(performance.now() - data.i.ht));
              this.pingMs = this.pingMs ? Math.round(this.pingMs * 0.7 + rtt * 0.3) : rtt;
              this._emit('ping', this.pingMs);
            }
          }
          this._emit('input', data.i);
        } else if (t === 'rooms_list') {
          this._emit('rooms_list', data.rooms || []);
        } else if (t === 'room_joined') {
          this.role = data.role;
          this.room = data.room;
          this._emit('room_joined', data);
        } else if (t === 'room_update') {
          this.room = data.room;
          this._emit('room_update', data.room);
        } else if (t === 'peer_joined') {
          this.room = data.room;
          this._emit('peer_joined', data.room);
        } else if (t === 'peer_left') {
          if (data.role === 1) {
            this.role = 0;
            this.room = null;
          } else if (data.room) {
            this.room = data.room;
          }
          this._emit('peer_left', data);
        } else if (t === 'room_error') {
          this._emit('room_error', data.message || 'Error de sala');
        } else if (t === 'match_start') {
          this._emit('match_start', data);
        } else if (t === 'begin_fight') {
          this._emit('begin_fight');
        } else if (t === 'rematch') {
          this._emit('rematch');
        } else if (t === 'guest_rematch_request') {
          this._emit('guest_rematch_request');
        } else if (t === 'back_to_select') {
          this.room = data.room;
          this._emit('back_to_select', data.room);
        }
      };
    });
  }

  disconnect() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
    }
    this.ws = null;
    this.connected = false;
    this.role = 0;
    this.room = null;
  }

  _send(obj) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(obj));
    return true;
  }

  requestRooms() {
    return this._send({ type: 'list_rooms' });
  }

  createRoom(p1Id, stageId) {
    return this._send({ type: 'create_room', p1Id, stageId });
  }

  joinRoom(code, p2Id) {
    return this._send({ type: 'join_room', code, p2Id });
  }

  leaveRoom() {
    this.role = 0;
    this.room = null;
    return this._send({ type: 'leave_room' });
  }

  sendPick(patch) {
    return this._send({ type: 'pick', ...patch });
  }

  sendStartMatch() {
    return this._send({ type: 'start_match' });
  }

  sendVsReady() {
    return this._send({ type: 'vs_ready' });
  }

  sendBeginFight() {
    return this._send({ type: 'begin_fight' });
  }

  sendRematch() {
    return this._send({ type: 'rematch' });
  }

  sendBackToSelect() {
    return this._send({ type: 'back_to_select' });
  }

  sendInput(input) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const compact = {
      l: input.left ? 1 : 0,
      r: input.right ? 1 : 0,
      u: input.up ? 1 : 0,
      d: input.down ? 1 : 0,
      p: input.punch ? 1 : 0,
      k: input.kick ? 1 : 0,
      hp: input.heavyPunch ? 1 : 0,
      hk: input.heavyKick ? 1 : 0,
      dk: input.diveKick ? 1 : 0,
      s: input.special ? 1 : 0,
      a: input.anti ? 1 : 0,
      b: input.block ? 1 : 0,
      th: input.throwBtn ? 1 : 0,
      sj: input.superJump ? 1 : 0,
    };
    const json = JSON.stringify(compact);
    const now = performance.now();
    if (json !== this._lastSentInputJson || now - this._lastSentAt > 65) {
      this._lastSentInputJson = json;
      this._lastSentAt = now;
      const payload = { ...compact, gt: Math.round(now), ht: this._lastRemoteTs || 0 };
      this.ws.send(JSON.stringify({ type: 'in', i: payload }));
    }
  }

  sendState(snapshot) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (snapshot && typeof snapshot === 'object') {
      snapshot.ht = Math.round(performance.now());
      snapshot.gt = this._lastRemoteTs || 0;
    }
    this.ws.send(JSON.stringify({ type: 'st', s: snapshot }));
  }
}

export function unpackRemoteInput(i) {
  if (!i) return {};
  return {
    left: Boolean(i.l),
    right: Boolean(i.r),
    up: Boolean(i.u),
    down: Boolean(i.d),
    punch: Boolean(i.p),
    kick: Boolean(i.k),
    heavyPunch: Boolean(i.hp),
    heavyKick: Boolean(i.hk),
    diveKick: Boolean(i.dk),
    special: Boolean(i.s),
    anti: Boolean(i.a),
    block: Boolean(i.b),
    throwBtn: Boolean(i.th),
    superJump: Boolean(i.sj),
  };
}
