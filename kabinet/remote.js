/* Връзка телефон ↔ екран. Ползва се и от екрана (index.html), и от телефона (telefon.html).
   Сървърът е в папка relay/ и само препраща съобщения. */
(function () {
  'use strict';
  var RELAY = window.KABINET_RELAY || 'wss://kabinet-relay.ioptics-bg.workers.dev';
  var RE = /^[A-Za-z0-9_-]{22,40}$/;
  window.KabinetLink = {
    valid: function (r) { return RE.test(r || ''); },
    newRoom: function () { // 132 случайни бита – кодът не може да се налучка
      var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', b = new Uint8Array(22), s = '';
      crypto.getRandomValues(b);
      for (var i = 0; i < 22; i++) s += A.charAt(b[i] & 63);
      return s;
    },
    // on.msg(обект), on.status('on' | 'off' | 'replaced'). Връща { send, close, wake }.
    connect: function (room, role, on) {
      var ws = null, dead = false, tries = 0, retryT = 0, seen = 0, beat = 0;
      function open() {
        clearTimeout(retryT);
        if (dead) return;
        var w;
        try { w = new WebSocket(RELAY + '/r/' + room + '?role=' + role); } catch (e) { return retry(); }
        ws = w; seen = Date.now();
        w.onopen = function () { if (w !== ws) return; tries = 0; seen = Date.now(); on.status('on'); };
        w.onmessage = function (e) {
          if (w !== ws) return;
          seen = Date.now();
          if (e.data === 'pong') return;
          var m; try { m = JSON.parse(e.data); } catch (x) { return; }
          if (m && typeof m === 'object') on.msg(m);
        };
        w.onclose = function (e) {
          if (w !== ws) return;
          ws = null;
          if (e.code === 4000) { dead = true; clearInterval(beat); on.status('replaced'); return; }
          on.status('off'); retry();
        };
      }
      function retry() { if (dead) return; clearTimeout(retryT); retryT = setTimeout(open, Math.min(30000, 1000 * Math.pow(2, tries++))); }
      function drop() { var w = ws; ws = null; if (w) { try { w.close(); } catch (e) {} } }
      beat = setInterval(function () {
        if (!ws) return;
        if (Date.now() - seen > 60000) { drop(); on.status('off'); retry(); return; }
        if (ws.readyState === 1) ws.send('ping');
      }, 25000);
      open();
      return {
        send: function (m) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; },
        close: function () { dead = true; clearTimeout(retryT); clearInterval(beat); drop(); },
        // Телефонът е бил заключен: връзката може да е прекъсната, без браузърът да е разбрал.
        wake: function () { if (dead) return; if (!ws || ws.readyState > 1 || Date.now() - seen > 30000) { drop(); tries = 0; open(); } }
      };
    }
  };
})();
