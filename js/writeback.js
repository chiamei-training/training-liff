// 回寫 MIS：選課程 → 預覽要寫入的名單 → 輸入訓練單號送出。地端同步程式約 5 分鐘內寫入 dbo.edudetl。僅管理者可用。
(function () {
  const esc = App.esc;
  const app = document.getElementById('app');
  const courseNo = new URLSearchParams(location.search).get('no');
  const JOB_CLASS = { '待寫入': 'info', '寫入中': 'info', '完成': 'ok', '失敗': 'warn', '已取消': 'muted' };

  App.init()
    .then(function () { return courseNo ? load() : showPicker(''); })
    .catch(function (e) { App.showFatal(e.message); });

  // ---------- 選課程 ----------

  async function showPicker(q) {
    app.innerHTML =
      '<p class="hint" style="margin:0 0 10px">請選擇已結束的課程（已發佈）。</p>' +
      '<form class="search" id="searchForm"><input type="search" id="q" placeholder="搜尋課程代號或名稱" value="' + esc(q) + '">' +
      '<button class="btn small">搜尋</button></form><div id="list"><div class="loading">載入中…</div></div>';
    document.getElementById('searchForm').onsubmit = function (e) {
      e.preventDefault();
      showPicker(document.getElementById('q').value.trim());
    };
    const listEl = document.getElementById('list');
    try {
      const r = await App.api('listCourses', { status: '已發佈', q: q });
      listEl.innerHTML = r.courses.map(function (c) {
        return '<a class="item" href="writeback.html?no=' + encodeURIComponent(c.courseNo) + '">' +
          '<div class="item-top"><span class="code">' + esc(c.courseNo) + '</span><span class="badge info">' + esc(c.status) + '</span></div>' +
          '<div class="item-name">' + esc(c.name) + '</div>' +
          '<div class="item-sub">' + esc(c.classDate ? c.classDate + ' ' + c.startTime + '～' + c.endTime : '尚未設定上課時間') + '</div></a>';
      }).join('') || '<p class="empty">' + (q ? '找不到符合「' + esc(q) + '」的課程。' : '沒有已發佈的課程。') + '</p>';
    } catch (e) {
      listEl.innerHTML = '<p class="empty error-text">' + esc(e.message) + '</p>';
    }
  }

  // ---------- 預覽與送出 ----------

  async function load(eduNo) {
    const r = await App.api('previewWriteback', { courseNo: courseNo });
    render(r, eduNo);
  }

  function info(label, value) { return '<dt>' + esc(label) + '</dt><dd>' + value + '</dd>'; }

  function render(r, typed) {
    const c = r.course, s = r.stats;
    const lt = Object.keys(s.leaveTypes).map(function (k) { return k + ' ' + s.leaveTypes[k]; }).join('、');
    const blocked = r.errors.length > 0;
    const busy = r.history.some(function (h) { return h.status === '待寫入' || h.status === '寫入中'; });
    app.innerHTML =
      '<div class="card"><span class="code">' + esc(c.courseNo) + '</span><h2>' + esc(c.name) + '</h2>' +
      '<div class="item-sub">' + esc(c.classDate + ' ' + c.startTime + '～' + c.endTime + '　' + c.location) + '</div></div>' +

      (blocked ? '<div class="card warn-card">' + r.errors.map(function (e) { return '<p>' + esc(e) + '</p>'; }).join('') + '</div>' : '') +

      '<div class="card"><h2>將寫入 MIS 的資料</h2><dl class="info">' +
      info('寫入人數', s.total + ' 人') +
      info('出席（sign=Y）', s.signY + ' 人') +
      info('未出席（sign=N）', s.signN + ' 人') +
      info('請假', s.leave + ' 人' + (lt ? '（' + esc(lt) + '）' : '')) +
      '</dl><p class="hint">出席＝簽到、簽退都有。請假者的假別寫入「請假原因」欄（最多 3 個字）。</p>' +
      (r.people.length ? '<details><summary>查看名單</summary>' + r.people.map(function (p) {
        return '<div class="wb-row"><span>' + esc(p.name) + '<small>' + esc(p.empId + '　' + p.dept) + '</small></span>' +
          '<span class="badge ' + (p.sign === 'Y' ? 'ok' : (p.absence ? 'warn' : 'muted')) + '">' +
          esc(p.sign === 'Y' ? '出席' : (p.absence ? '請假：' + p.absence : '未出席')) + '</span></div>';
      }).join('') + '</details>' : '') + '</div>' +

      (r.warnings.length ? '<div class="card warn-card"><h2>請確認</h2>' + r.warnings.map(function (w) { return '<p>' + esc(w) + '</p>'; }).join('') +
        '<a class="btn secondary" href="attendance.html?no=' + encodeURIComponent(c.courseNo) + '">到出勤管理補登</a></div>' : '') +

      '<div class="card"><h2>送出</h2>' +
      '<label class="field"><span>MIS 訓練單號</span><input id="eduNo" inputmode="numeric" maxlength="8" placeholder="例如 26110009" value="' +
      esc(typed || r.lastEduNo) + '"></label>' +
      '<p class="hint">請先在 MIS「教育訓練資料建立作業」新增訓練單取得單號。同一張訓練單可以重複回寫：已有的人更新出席與請假，沒有的人新增；不會刪除 MIS 上原有的人。</p>' +
      '<button class="btn" id="submitBtn"' + (blocked || busy ? ' disabled' : '') + '>寫入 MIS</button>' +
      (busy ? '<p class="hint">已有一筆回寫等待處理，完成後才能再送出。</p>' : '') + '</div>' +

      (r.history.length ? '<div class="card"><h2>回寫紀錄</h2>' + r.history.map(function (h) {
        return '<div class="wb-job"><div class="item-top"><span>訓練單號 ' + esc(h.eduNo) + '</span>' +
          '<span class="badge ' + (JOB_CLASS[h.status] || 'info') + '">' + esc(h.status) + '</span></div>' +
          '<div class="item-sub">' + esc(h.at + '　' + h.by + '　' + h.total + ' 人（出席 ' + h.signY + '）') + '</div>' +
          (h.result ? '<div class="item-sub">' + esc((h.doneAt ? h.doneAt + '　' : '') + h.result) + '</div>' : '') + '</div>';
      }).join('') +
      (busy ? '<p class="hint">地端同步程式約每 5 分鐘處理一次，完成後會以 LINE 通知您。</p><button class="btn secondary" id="refreshBtn">重新整理</button>' : '') +
      '</div>' : '') +

      '<a class="btn secondary" href="writeback.html">選擇其他課程</a>';

    const btn = document.getElementById('submitBtn');
    btn.onclick = function () { submit(btn, r); };
    const refresh = document.getElementById('refreshBtn');
    if (refresh) refresh.onclick = function () { app.innerHTML = '<div class="loading">載入中…</div>'; load().catch(function (e) { App.showFatal(e.message); }); };
  }

  async function submit(btn, r) {
    const eduNo = document.getElementById('eduNo').value.trim();
    if (!/^\d{8}$/.test(eduNo)) { App.toast('訓練單號應為 8 位數字', true); return; }
    if (!window.confirm('將 ' + r.stats.total + ' 人（出席 ' + r.stats.signY + ' 人）寫入 MIS 訓練單號 ' + eduNo + '？')) return;
    btn.disabled = true;
    try {
      await App.api('submitWriteback', { courseNo: courseNo, eduNo: eduNo });
      App.toast('已送出，約 5 分鐘內寫入 MIS');
      await load(eduNo);
    } catch (e) {
      App.toast(e.message, true);
      btn.disabled = false;
    }
  }
})();
