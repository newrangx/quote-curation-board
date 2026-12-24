/* ============================================================================
   dsync.js — 뉴랑 대시보드 폰·PC 상태 동기화 엔진
   Supabase(ecwrolumnuajrkqmzeds)의 dashboard_state 테이블 하나를 모든 대시보드가
   나눠 쓴다. (app, key) 한 쌍이 한 행. 값은 JSON.

   · 테이블이 아직 없거나 오프라인이면 조용히 로컬 전용으로 동작한다(JS 오류 없음).
   · 화면이 보이는 동안 8초마다, 다시 화면으로 돌아올 때 즉시 서버를 확인한다.
   · localStorage ↔ 서버는 페이지가 직접 합친다(합집합). 이 파일은 전송만 맡는다.

   쓰는 법:
     var s = DSync.open('insight');            // 대시보드 이름
     s.on(function (key, value) { ... });      // 서버 값이 새로 왔을 때
     s.start();                                // 최초 확인 + 주기 확인 시작
     s.put('flags', obj);                      // 이 기기의 변경을 서버로
   ========================================================================== */
(function (global) {
  'use strict';

  var SB_URL = 'https://ecwrolumnuajrkqmzeds.supabase.co';
  var SB_KEY = 'sb_publishable_GWhczqZ14Jir3UytthydNg_9BBUNhCD';
  var TABLE = 'dashboard_state';
  var POLL_MS = 8000;              // 열려 있는 동안 서버 확인 주기
  var RETRY_MS = 5 * 60 * 1000;    // 연결 실패(테이블 없음·오프라인) 뒤 다시 확인까지
  var enc = encodeURIComponent;

  function request(qs, opt) {
    opt = opt || {};
    var method = opt.method || 'GET';
    var headers = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Accept: 'application/json' };
    if (method !== 'GET') {
      headers['Content-Type'] = 'application/json';
      headers.Prefer = opt.prefer || 'return=representation';
    }
    return fetch(SB_URL + '/rest/v1/' + TABLE + qs, {
      method: method,
      headers: headers,
      body: opt.body === undefined ? undefined : JSON.stringify(opt.body),
      credentials: 'omit',
      cache: 'no-store',
      keepalive: !!opt.keepalive
    }).then(function (res) {
      if (!res.ok) {
        var err = new Error('HTTP ' + res.status);
        err.status = res.status;
        throw err;
      }
      if (res.status === 204) return null;
      return res.json().catch(function () { return null; });
    });
  }

  function open(app) {
    var h = {
      app: app,
      on: false,          // 서버 연결됨
      starting: false,
      lastSeen: '',       // 서버에서 받은 마지막 updated_at
      cache: {},          // key → { value, at }
      listeners: [],
      pending: {},        // key → 보내야 할 최신 값 (전송 중이면 여기 쌓임)
      timer: 0,
      failedAt: 0
    };

    function emit(key, value) {
      h.listeners.forEach(function (fn) {
        try { fn(key, value); } catch (e) { /* 페이지 쪽 오류가 동기화를 멈추지 않게 */ }
      });
    }

    function absorb(rows, notify) {
      var newest = h.lastSeen;
      rows.forEach(function (row) {
        if (!row || !row.key) return;
        var at = row.updated_at || '';
        var prev = h.cache[row.key];
        if (prev && prev.at && at && at <= prev.at) return;   // 이미 본 값
        h.cache[row.key] = { value: row.value, at: at };
        if (at && at > newest) newest = at;
        if (notify) emit(row.key, row.value);
      });
      h.lastSeen = newest;
    }

    function fetchRows(since) {
      var qs = '?app=eq.' + enc(app) + '&select=key,value,updated_at';
      if (since) qs += '&updated_at=gt.' + enc(since);
      return request(qs).then(function (rows) { return Array.isArray(rows) ? rows : []; });
    }

    function fail(err) {
      h.on = false;
      h.failedAt = Date.now();
      if (h.timer) { clearInterval(h.timer); h.timer = 0; }
      /* 404/400 은 테이블이 아직 없다는 뜻 — 조용히 로컬 전용으로 둔다. */
      if (err && err.status && err.status !== 404 && err.status !== 400) {
        try { console.debug('[dsync] ' + app + ' 대기: ' + err.message); } catch (e) {}
      }
    }

    function poll() {
      if (!h.on) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetchRows(h.lastSeen)
        .then(function (rows) { if (rows.length) absorb(rows, true); })
        .catch(fail);
    }

    function schedule() {
      if (h.timer) return;
      h.timer = setInterval(poll, POLL_MS);
    }

    function sync() {
      if (h.starting) return Promise.resolve(false);
      h.starting = true;
      return fetchRows('').then(function (rows) {
        h.starting = false;
        h.on = true;
        absorb(rows, true);
        schedule();
        return true;
      }).catch(function (err) {
        h.starting = false;
        fail(err);
        return false;
      });
    }

    function put(key, value) {
      if (!h.on) return Promise.resolve(null);
      if (h.pending[key] !== undefined) { h.pending[key] = { v: value }; return Promise.resolve(null); }
      h.pending[key] = { v: value };
      return flush(key);
    }

    function flush(key) {
      var slot = h.pending[key];
      if (!slot) return Promise.resolve(null);
      var body = [{ app: app, key: key, value: slot.v }];
      return request('?on_conflict=app,key', {
        method: 'POST',
        body: body,
        prefer: 'resolution=merge-duplicates,return=representation'
      }).then(function (rows) {
        var row = Array.isArray(rows) ? rows[0] : null;
        if (h.pending[key] === slot) delete h.pending[key];
        if (row) {
          var at = row.updated_at || '';
          var prev = h.cache[key];
          if (!prev || !prev.at || at >= prev.at) h.cache[key] = { value: row.value, at: at };
          if (at > h.lastSeen) h.lastSeen = at;
        }
        if (h.pending[key]) return flush(key);   // 그사이 또 바뀌었으면 이어서 전송
        return row || true;
      }).catch(function () {
        delete h.pending[key];
        return null;
      });
    }

    function refresh() {
      if (!h.on) {
        if (Date.now() - h.failedAt < RETRY_MS && h.failedAt) return Promise.resolve(false);
        return sync();
      }
      return fetchRows(h.lastSeen).then(function (rows) {
        if (rows.length) absorb(rows, true);
        return true;
      }).catch(function (err) { fail(err); return false; });
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') refresh();
      });
      global.addEventListener('online', function () { refresh(); });
    }

    return {
      app: app,
      start: sync,
      refresh: refresh,
      put: put,
      on: function (fn) { if (typeof fn === 'function') h.listeners.push(fn); return h; },
      status: function () { return h.on ? 'on' : (h.starting ? 'wait' : 'off'); },
      value: function (key) { return h.cache[key] ? h.cache[key].value : undefined; },
      at: function (key) { return h.cache[key] ? h.cache[key].at : ''; }
    };
  }

  /* ── 토글 목록(담기·체크·북마크) 병합 도우미 ──────────────────────────
     { id: { v: 1|0, t: 시각(ms) } } 형태로 다룬다. 항목마다 마지막 조작이 이긴다.
     그래서 폰에서 해제한 것이 PC에서 되살아나지 않고, 서버가 비어 있던 기존
     localStorage 기록도 잃지 않는다(t=0 으로 올려 보내 합집합이 된다). */
  function toFlags(ids, t) {
    var map = {};
    (ids || []).forEach(function (id) {
      if (id === null || id === undefined || id === '') return;
      map[String(id)] = { v: 1, t: t || 0 };
    });
    return map;
  }
  function isOn(map, id) {
    var e = map && map[String(id)];
    return !!(e && e.v);
  }
  function setFlag(map, id, on, t) {
    map = map || {};
    map[String(id)] = { v: on ? 1 : 0, t: t || Date.now() };
    return map;
  }
  function mergeFlags(a, b) {
    var out = {};
    var key;
    a = a || {}; b = b || {};
    for (key in a) if (Object.prototype.hasOwnProperty.call(a, key)) out[key] = a[key];
    for (key in b) {
      if (!Object.prototype.hasOwnProperty.call(b, key)) continue;
      var x = out[key], y = b[key];
      if (!x) { out[key] = y; continue; }
      var tx = Number(x.t) || 0, ty = Number(y.t) || 0;
      if (ty > tx) out[key] = y;
      else if (ty === tx && y.v && !x.v) out[key] = y;   // 같은 시각이면 남기는 쪽
    }
    return out;
  }
  function listFlags(map) {
    var out = [];
    for (var key in map) {
      if (Object.prototype.hasOwnProperty.call(map, key) && map[key] && map[key].v) out.push(key);
    }
    return out;
  }
  function sameJSON(a, b) {
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
  }

  global.DSync = {
    open: open, toFlags: toFlags, isOn: isOn, setFlag: setFlag,
    mergeFlags: mergeFlags, listFlags: listFlags, sameJSON: sameJSON,
    TABLE: TABLE, URL: SB_URL
  };
})(typeof window !== 'undefined' ? window : this);
