// 出勤管理：沒有 ?no= 時先選課程；有 ?no= 時列出名單與簽到退，勾選後補登。僅管理者可用。
(function () {
  const esc = App.esc;
  const app = document.getElementById('app');
  const courseNo = new URLSearchParams(location.search).get('no');
  const STATUS_CLASS = { '應出席': 'ok', '已報名': 'ok', '請假': 'warn', '已取消': 'muted', '未報名': 'muted' };
  const FILTERS = [
    ['absent', '未簽到', function (p) { return !p.checkin && (p.status === '應出席' || p.status === '已報名'); }],
    ['in', '已簽到', function (p) { return !!p.checkin || !!p.checkout; }],
    ['leave', '請假', function (p) { return p.status === '請假'; }],
    ['all', '全部', function () { return true; }]
  ];
  const OPS = [['full', '補登完成訓練'], ['in', '補簽到'], ['out', '補簽退'], ['clear', '清除簽到退']];
  let course = null, people = [], filter = 'absent', keyword = '';
  const checked = {};

  App.init()
    .then(function () { return courseNo ? load(courseNo) : showPicker(''); })
    .catch(function (e) { App.showFatal(e.message); });

  // ---------- 選課程 ----------

  async function showPicker(q) {
    app.innerHTML =
      '<p class="hint" style="margin:0 0 10px">請選擇課程（已發佈）。</p>' +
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
        return '<a class="item" href="attendance.html?no=' + encodeURIComponent(c.courseNo) + '">' +
          '<div class="item-top"><span class="code">' + esc(c.courseNo) + '</span><span class="badge info">' + esc(c.status) + '</span></div>' +
          '<div class="item-name">' + esc(c.name) + '</div>' +
          '<div class="item-sub">' + esc(c.classDate ? c.classDate + ' ' + c.startTime + '～' + c.endTime : '尚未設定上課時間') + '</div></a>';
      }).join('') || '<p class="empty">' + (q ? '找不到符合「' + esc(q) + '」的課程。' : '沒有已發佈的課程。') + '</p>';
    } catch (e) {
      listEl.innerHTML = '<p class="empty error-text">' + esc(e.message) + '</p>';
    }
  }

  // ---------- 名單 ----------

  async function load(no) {
    const r = await App.api('getAttendance', { courseNo: no });
    course = r.course;
    people = r.people;
    render();
  }

  function render() {
    const c = course;
    const counts = FILTERS.map(function (f) { return people.filter(f[2]).length; });
    app.innerHTML =
      '<div class="card"><span class="code">' + esc(c.courseNo) + '</span><h2>' + esc(c.name) + '</h2>' +
      '<div class="item-sub">' + esc(c.classDate + ' ' + c.startTime + '～' + c.endTime + '　' + c.location) + '</div>' +
      '<p class="hint" style="margin:10px 0 0">補登的時間以上課、下課時間記錄；已掃碼的時間不會被覆蓋。</p></div>' +
      '<div class="tabs">' + FILTERS.map(function (f, i) {
        return '<button class="tab' + (f[0] === filter ? ' active' : '') + '" data-f="' + f[0] + '">' + f[1] + ' ' + counts[i] + '</button>';
      }).join('') + '</div>' +
      '<div class="search"><input type="search" id="kw" placeholder="搜尋姓名、工號或部門" value="' + esc(keyword) + '"></div>' +
      '<div id="rows"></div>' +
      '<div class="card"><h2>名單外人員</h2><p class="hint" style="margin:0 0 8px">沒有在報名表上、但有到場上課的人，輸入工號補登完成訓練。</p>' +
      '<div class="search"><input id="extraId" inputmode="numeric" placeholder="工號"><button class="btn small" id="extraBtn">補登</button></div></div>' +
      '<a class="btn" href="writeback.html?no=' + encodeURIComponent(c.courseNo) + '">出勤確認完成，回寫 MIS</a>' +
      '<a class="btn secondary" href="attendance.html">選擇其他課程</a>' +
      '<div class="bulk-bar" id="bulkBar"></div>';

    app.querySelectorAll('.tab').forEach(function (b) {
      b.onclick = function () { filter = b.dataset.f; render(); };
    });
    document.getElementById('kw').oninput = function (e) { keyword = e.target.value.trim(); renderRows(); };
    document.getElementById('extraBtn').onclick = function () {
      const id = document.getElementById('extraId').value.trim();
      if (!id) { App.toast('請輸入工號', true); return; }
      fix('full', [id]);
    };
    renderRows();
  }

  function visible() {
    const f = FILTERS.filter(function (x) { return x[0] === filter; })[0][2];
    const k = keyword.toLowerCase();
    return people.filter(function (p) {
      return f(p) && (!k || (p.name + ' ' + p.empId + ' ' + p.dept).toLowerCase().indexOf(k) >= 0);
    });
  }

  function renderRows() {
    const list = visible();
    const el = document.getElementById('rows');
    el.innerHTML = list.length
      ? '<label class="check-all"><input type="checkbox" id="checkAll"> 全選這 ' + list.length + ' 人</label>' +
        list.map(function (p) {
          const times = (p.checkin ? '簽到 ' + p.checkin : '') + (p.checkout ? (p.checkin ? '　' : '') + '簽退 ' + p.checkout : '');
          return '<label class="att-row"><input type="checkbox" class="pick" value="' + esc(p.empId) + '"' + (checked[p.empId] ? ' checked' : '') + '>' +
            '<div class="att-main"><div class="item-top"><span class="item-name">' + esc(p.name || p.empId) + '</span>' +
            '<span class="badge ' + (STATUS_CLASS[p.status] || 'info') + '">' + esc(p.status) + '</span></div>' +
            '<div class="item-sub">' + esc(p.empId + '　' + p.dept + (p.inList ? (p.designated ? '　指定' : '') : '　名單外')) + '</div>' +
            (p.leaveType ? '<div class="item-sub">請假：' + esc(p.leaveType + (p.leaveReason ? '－' + p.leaveReason : '')) + '</div>' : '') +
            (times || p.attendance ? '<div class="item-sub att-time">' + esc(times + (p.attendance ? '　' + p.attendance : '')) + '</div>' : '') +
            '</div></label>';
        }).join('')
      : '<p class="empty">沒有符合的人員。</p>';

    const all = document.getElementById('checkAll');
    if (all) {
      all.checked = list.every(function (p) { return checked[p.empId]; });
      all.onchange = function () {
        list.forEach(function (p) { if (all.checked) checked[p.empId] = true; else delete checked[p.empId]; });
        renderRows();
      };
    }
    el.querySelectorAll('.pick').forEach(function (cb) {
      cb.onchange = function () {
        if (cb.checked) checked[cb.value] = true; else delete checked[cb.value];
        renderBulk();
      };
    });
    renderBulk();
  }

  function renderBulk() {
    const ids = Object.keys(checked);
    const bar = document.getElementById('bulkBar');
    if (!ids.length) { bar.innerHTML = ''; bar.classList.remove('show'); return; }
    bar.classList.add('show');
    bar.innerHTML = '<div class="bulk-count">已勾選 ' + ids.length + ' 人</div><div class="bulk-ops">' +
      OPS.map(function (o) { return '<button class="btn' + (o[0] === 'full' ? '' : ' secondary') + '" data-op="' + o[0] + '">' + o[1] + '</button>'; }).join('') +
      '</div>';
    bar.querySelectorAll('[data-op]').forEach(function (b) {
      b.onclick = function () {
        const name = OPS.filter(function (o) { return o[0] === b.dataset.op; })[0][1];
        if (!window.confirm('確定要為 ' + ids.length + ' 人' + name + '嗎？')) return;
        fix(b.dataset.op, ids);
      };
    });
  }

  async function fix(op, ids) {
    const bar = document.getElementById('bulkBar');
    bar.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    try {
      const r = await App.api('fixAttendance', { courseNo: course.courseNo, op: op, empIds: ids });
      people = r.people;
      ids.forEach(function (id) { delete checked[id]; });
      App.toast('已更新 ' + r.done + ' 人' + (r.fails.length ? '\n未更新：' + r.fails.slice(0, 3).join('、') : ''), r.fails.length > 0);
      render();
    } catch (e) {
      App.toast(e.message, true);
      bar.querySelectorAll('button').forEach(function (b) { b.disabled = false; });
    }
  }
})();
