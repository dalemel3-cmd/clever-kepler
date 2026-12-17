// First code to run. A second lock behind the CSP: nothing may leave this site, whatever the app tries.
(function () {
  if (/^(clever-kepler\.|hpd-app-git-main-|hpd-app-dalemel3)/.test(location.hostname)) { document.documentElement.innerHTML = 'Demo build refused on this address.'; window.stop(); throw new Error('demo refused'); }
  var blocked = (window.__demoBlocked = []);
  var ok = function (u) { try { var x = new URL(String((u && u.url) || u), location.href); return x.origin === location.origin || x.protocol === 'data:' || x.protocol === 'blob:'; } catch (e) { return false; } };
  var no = function (u) { blocked.push(String((u && u.url) || u)); return new TypeError('Blocked: the demo never leaves this site'); };
  var f = window.fetch; window.fetch = function (u, i) { return ok(u) ? f.call(window, u, i) : Promise.reject(no(u)); };
  var o = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u) { if (!ok(u)) throw no(u); return o.apply(this, arguments); };
  window.WebSocket = function (u) { throw no(u); };
  window.EventSource = function (u) { throw no(u); };
  if (navigator.sendBeacon) navigator.sendBeacon = function (u) { no(u); return false; };
  // "Pretend no signal" (demo panel): the app sees the same thing as a dropped connection.
  var d = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
  var cut = false; try { cut = sessionStorage.getItem('hpd_demo_cut') === '1'; } catch (e) {}
  window.__demoSignal = {
    isCut: function () { return cut; },
    set: function (v) { cut = v; try { sessionStorage.setItem('hpd_demo_cut', v ? '1' : '0'); } catch (e) {} window.dispatchEvent(new Event(navigator.onLine ? 'online' : 'offline')); }
  };
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: function () { return !cut && d.get.call(navigator); } });
})();
