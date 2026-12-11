// 掃 QR Code 開啟：?m=in（簽到）或 ?m=out（簽退）&no=課程代號。開啟後自動送出，不需再按按鈕。
(function () {
  const esc = App.esc;
  const app = document.getElementById('app');
  const params = new URLSearchParams(location.search);
  const mode = params.get('m');
  const courseNo = params.get('no');
  const label = mode === 'out' ? '簽退' : '簽到';

  App.init().then(function () {
    document.getElementById('title').textContent = '課程' + label;
    return submit();
  }).catch(function (e) { App.showFatal(e.message); });

  async function submit() {
    app.innerHTML = '<div class="loading">' + label + '中，請稍候…</div>';
    try {
      showDone(await sendWithRetry());
    } catch (e) {
      showError(e);
    }
  }

  // 上課前同時掃碼的人多，忙碌或連線失敗時自動重試；重複送出不會改變第一次的時間
  async function sendWithRetry() {
    for (let i = 0; ; i++) {
      try {
        return await App.api('checkin', { mode: mode, courseNo: courseNo });
      } catch (e) {
        const retryable = !e.code || e.code === 'BUSY';
        if (!retryable || i >= 2) throw e;
        await new Promise(function (ok) { setTimeout(ok, 1000 + Math.random() * 2000); });
      }
    }
  }

  function showDone(r) {
    const c = r.course;
    const notes = [];
    if (r.autoSignup) notes.push('您原本未報名這門課，已自動補報名。');
    if (r.leaveCancelled) notes.push('您原本已請假，簽到後已自動取消請假。');
    if (r.noCheckin) notes.push('您沒有簽到紀錄，請洽管理者確認。');
    app.innerHTML =
      '<div class="card result-card"><div class="result-icon ok">✓</div>' +
      '<h2>' + (r.already ? '您已經' + label + '過了' : label + '完成') + '</h2>' +
      '<p class="result-time">' + esc(r.time) + '</p><p>' + esc(r.name) + '</p></div>' +
      (notes.length ? '<div class="card warn-card">' + notes.map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + '</div>' : '') +
      '<div class="card"><span class="code">' + esc(c.courseNo) + '</span><h2>' + esc(c.name) + '</h2><dl class="info">' +
      '<dt>時間</dt><dd>' + esc(c.classDate + ' ' + c.startTime + '～' + c.endTime) + '</dd>' +
      '<dt>地點</dt><dd>' + esc(c.location) + '</dd>' +
      (mode === 'in' ? '<dt>簽退</dt><dd>' + esc(r.checkoutWindow) + '，請掃簽退 QR Code</dd>' : '') + '</dl></div>' +
      closeButton();
  }

  function showError(e) {
    const notBound = e.code === 'NOT_BOUND';
    const retryable = !e.code || e.code === 'BUSY';
    app.innerHTML =
      '<div class="card result-card"><div class="result-icon error">!</div><h2 class="error-text">' + label + '未完成</h2>' +
      '<p>' + (notBound ? '您尚未綁定身分。請到「佳美教育訓練小幫手」輸入工號完成綁定，再重新掃描 QR Code。'
        : esc(e.message).replace(/\n/g, '<br>')) + '</p></div>' +
      (notBound && window.LIFF_CONFIG.lineBasicId
        ? '<a class="btn" href="https://line.me/R/ti/p/' + encodeURIComponent(window.LIFF_CONFIG.lineBasicId) + '">前往綁定</a>' : '') +
      (retryable ? '<button class="btn" id="retryBtn">再試一次</button>' : '') + closeButton();
    const btn = document.getElementById('retryBtn');
    if (btn) btn.onclick = submit;
  }

  function closeButton() {
    return liff.isInClient() ? '<button class="btn secondary" onclick="liff.closeWindow()">關閉</button>' : '';
  }
})();
