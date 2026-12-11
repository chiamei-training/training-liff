// 所有 LIFF 頁面共用：LIFF 初始化、呼叫 GAS API、畫面訊息。
(function () {
  const cfg = window.LIFF_CONFIG;

  async function init() {
    if (!cfg || !cfg.liffId || /請填入/.test(cfg.liffId)) throw new Error('js/config.js 尚未填入 LIFF ID');
    await liff.init({ liffId: cfg.liffId });
    // 在電腦或外部瀏覽器開啟時需要先登入 LINE；
    // 外部瀏覽器會沿用上次存下的 ID token（有效 1 小時），過期也要重新登入
    if (!liff.isLoggedIn() || tokenExpired()) {
      if (liff.isInClient()) throw new Error('登入已逾時，請關閉頁面後重新開啟。');
      relogin();
      return new Promise(function () { });
    }
  }

  function tokenExpired() {
    const t = liff.getDecodedIDToken();
    return !t || !t.exp || t.exp * 1000 < Date.now() + 60000;
  }

  // 1 分鐘內又要重新登入，代表登入一直沒成功（例如電腦時鐘不準、瀏覽器擋 Cookie），停下來說明原因，避免無限循環
  function relogin() {
    let last = 0;
    try { last = Number(sessionStorage.getItem('relogin_at')) || 0; } catch (e) { }
    if (Date.now() - last < 60000) {
      try { sessionStorage.removeItem('relogin_at'); } catch (e) { }
      throw new Error('LINE 登入沒有成功。請確認：\n1. 電腦的日期時間正確（Windows 設定 → 時間與語言 → 自動設定時間）\n2. 瀏覽器沒有封鎖 Cookie\n然後重新開啟此頁。');
    }
    try { sessionStorage.setItem('relogin_at', String(Date.now())); } catch (e) { }
    if (liff.isLoggedIn()) liff.logout();
    liff.login({ redirectUri: location.href });
  }

  // 以 text/plain 送出 JSON：屬於「簡單請求」，GAS 不需處理 CORS 預檢
  async function api(action, data) {
    const body = Object.assign({ source: 'liff', idToken: liff.getIDToken(), action: action }, data || {});
    let res;
    try {
      res = await fetch(cfg.gasUrl, { method: 'POST', body: JSON.stringify(body) });
    } catch (e) {
      throw new Error('無法連線到伺服器，請確認網路後再試一次。');
    }
    let json;
    try {
      json = await res.json();
    } catch (e) {
      throw new Error('伺服器回應異常，請稍後再試。');
    }
    if (!json.ok) {
      // 頁面開著超過 1 小時後才操作：外部瀏覽器自動重新登入
      if (json.code === 'TOKEN_EXPIRED' && !liff.isInClient()) {
        relogin();
        return new Promise(function () { });
      }
      const err = new Error(json.error || '發生錯誤');
      err.code = json.code;
      throw err;
    }
    return json;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function showFatal(message) {
    document.getElementById('app').innerHTML =
      '<div class="card error-card"><h2>無法開啟</h2><p>' + esc(message).replace(/\n/g, '<br>') + '</p>' +
      (window.liff && liff.isInClient && liff.isInClient() ? '<button class="btn" onclick="liff.closeWindow()">關閉</button>' : '') +
      '</div>';
  }

  let toastTimer;
  function toast(message, isError) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.className = 'show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = ''; }, isError ? 5000 : 2500);
  }

  window.App = { init: init, api: api, esc: esc, showFatal: showFatal, toast: toast };
})();
