// 列印簽到、簽退 QR Code：沒有 ?no= 時先選課程；有 ?no= 時顯示兩張 A4（簽到、簽退各一張）。僅管理者可用。
(function () {
  const esc = App.esc;
  const app = document.getElementById('app');
  const courseNo = new URLSearchParams(location.search).get('no');

  App.init()
    .then(function () { return courseNo ? showSheets(courseNo) : showPicker(''); })
    .catch(function (e) { App.showFatal(e.message); });

  async function showPicker(q) {
    app.innerHTML =
      '<p class="hint" style="margin:0 0 10px">請選擇要列印 QR Code 的課程（已發佈）。</p>' +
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
        return '<a class="item" href="qr-print.html?no=' + encodeURIComponent(c.courseNo) + '">' +
          '<div class="item-top"><span class="code">' + esc(c.courseNo) + '</span><span class="badge info">' + esc(c.status) + '</span></div>' +
          '<div class="item-name">' + esc(c.name) + '</div>' +
          '<div class="item-sub">' + esc(c.classDate ? c.classDate + ' ' + c.startTime + '～' + c.endTime : '尚未設定上課時間') + '</div></a>';
      }).join('') || '<p class="empty">' + (q ? '找不到符合「' + esc(q) + '」的課程。' : '沒有已發佈的課程。') + '</p>';
    } catch (e) {
      listEl.innerHTML = '<p class="empty error-text">' + esc(e.message) + '</p>';
    }
  }

  async function showSheets(no) {
    const r = await App.api('getQrInfo', { courseNo: no });
    const c = r.course;
    document.title = 'QR_' + c.courseNo;
    app.className = 'print-app';
    app.innerHTML =
      '<div class="card no-print">' +
      (c.status === '已發佈' ? '' : '<p class="error-text">這門課程的狀態是「' + esc(c.status) + '」，發佈後才能簽到退。</p>') +
      '<p class="hint" style="margin:0 0 8px">共 2 張 A4：簽到、簽退各一張。之後若修改上課時間，QR Code 仍可使用，但紙上印的時間會是舊的，建議重印。</p>' +
      (liff.isInClient() ? '<p class="error-text">手機 LINE 無法列印，請改用電腦版 LINE 開啟。</p>'
        : '<button class="btn" id="printBtn">列印</button>') +
      '<a class="btn secondary" href="qr-print.html">選擇其他課程</a></div>' +
      r.codes.map(function (q) {
        const name = q.mode === 'in' ? '簽到' : '簽退';
        return '<section class="sheet sheet-' + q.mode + '"><div class="sheet-mode">' + name + '</div>' +
          '<h1>' + esc(c.name) + '</h1><p class="sheet-info">' + esc(c.classDate + '　' + c.startTime + '～' + c.endTime) + '<br>' + esc(c.location) +
          (c.instructor ? '　講師：' + esc(c.instructor) : '') + '</p>' +
          '<div class="qr">' + qrSvg(q.url) + '</div>' +
          '<p class="sheet-how">請用手機 LINE 掃描 QR Code ' + name + '</p>' +
          '<p class="sheet-info">' + name + '時間：' + esc(q.window) + '</p><p class="sheet-no">' + esc(c.courseNo) + '</p></section>';
      }).join('');
    const btn = document.getElementById('printBtn');
    if (btn) btn.onclick = function () { window.print(); };
  }

  function qrSvg(text) {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
  }
})();
