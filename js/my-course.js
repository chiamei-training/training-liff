// 我的課程：沒有 ?no= 時列出近期課程；有 ?no= 時顯示課程內容與報名／請假。所有已綁定的員工可用。
(function () {
  const esc = App.esc;
  const app = document.getElementById('app');
  const courseNo = new URLSearchParams(location.search).get('no');
  const STATUS_CLASS = { '應出席': 'ok', '已報名': 'ok', '請假': 'warn', '已取消': 'muted', '未報名': 'info' };

  App.init()
    .then(function () { return courseNo ? showCourse(courseNo) : showList(); })
    .catch(function (e) { App.showFatal(e.message); });

  function badge(s) {
    return '<span class="badge ' + (STATUS_CLASS[s] || 'info') + '">' + esc(s) + '</span>';
  }

  function whenText(c) {
    return c.classDate + ' ' + c.startTime + (c.endTime ? '～' + c.endTime : '');
  }

  // ---------- 清單 ----------

  async function showList() {
    document.getElementById('title').textContent = '我的課程';
    const r = await App.api('myCourses');
    if (!r.courses.length) {
      app.innerHTML = '<p class="empty">目前沒有您需要參加或可報名的課程。</p>';
      return;
    }
    app.innerHTML = r.courses.map(function (c) {
      return '<a class="item" href="my-course.html?no=' + encodeURIComponent(c.courseNo) + '">' +
        '<div class="item-top"><span class="code">' + esc(whenText(c)) + '</span>' + badge(c.myStatus) + '</div>' +
        '<div class="item-name">' + esc(c.name) + '</div>' +
        '<div class="item-sub">' + esc(c.location) + (c.designated ? '　指定參加' : '') + '</div></a>';
    }).join('');
  }

  // ---------- 課程內容與報名 ----------

  async function showCourse(no) {
    const r = await App.api('myCourse', { courseNo: no });
    render(r.course, r.leaveTypes);
  }

  function render(c, leaveTypes) {
    document.getElementById('title').textContent = '我的課程';
    app.innerHTML =
      '<div class="card"><div class="item-top"><span class="code">' + esc(c.courseNo) + '</span><span id="status">' + badge(c.myStatus) + '</span></div>' +
      '<h2>' + esc(c.name) + '</h2><dl class="info">' +
      info('時間', whenText(c)) + info('地點', c.location) + info('講師', c.instructor) + info('時數', c.hours === '' ? '' : c.hours + ' 小時') +
      info('評量', c.evalNames) + info('截止', c.deadline) +
      info('簽到', c.checkinTime) + info('簽退', c.checkoutTime) + '</dl>' +
      (c.outline ? '<p class="outline">' + esc(c.outline).replace(/\n/g, '<br>') + '</p>' : '') + '</div>' +
      '<div class="card" id="action"></div>' +
      '<a class="btn secondary" href="my-course.html">全部課程</a>';
    renderAction(c, leaveTypes);
  }

  function renderAction(c, leaveTypes) {
    const el = document.getElementById('action');
    document.getElementById('status').innerHTML = badge(c.myStatus);
    let html = '<h2>' + (c.designated ? '您是指定參加人員' : '報名') + '</h2>';

    if (c.myStatus === '請假') {
      html += '<p>已請假：' + esc(c.leaveType) + (c.leaveReason ? '<br><span class="hint">' + esc(c.leaveReason) + '</span>' : '') + '</p>';
    } else if (c.myStatus === '應出席') {
      html += '<p>請準時出席；不能出席請在截止前請假。</p>';
    } else if (c.myStatus === '已報名') {
      html += '<p>您已報名，請準時出席。</p>';
    } else if (c.myStatus === '已取消') {
      html += '<p>您已取消報名。</p>';
    }

    if (!c.open) {
      el.innerHTML = html + '<p class="hint" style="margin:0">已超過截止時間（' + esc(c.deadline) + '），如需異動請洽人資。</p>';
      return;
    }

    if (c.designated) {
      if (c.myStatus === '請假') {
        html += '<button class="btn secondary" id="undoLeave">取消請假，我會出席</button>';
      }
      html += '<label>' + (c.myStatus === '請假' ? '修改請假' : '無法出席請假') + '<select id="leaveType"><option value="">請選擇假別</option>' +
        leaveTypes.map(function (t) {
          return '<option value="' + esc(t) + '"' + (t === c.leaveType ? ' selected' : '') + '>' + esc(t) + '</option>';
        }).join('') + '</select></label>' +
        '<label>說明<textarea id="leaveReason" rows="3" maxlength="200" placeholder="假別選「其他」時必填">' + esc(c.leaveReason) + '</textarea></label>' +
        '<button class="btn" id="leaveBtn">送出請假</button>';
    } else if (c.myStatus === '已報名') {
      html += '<button class="btn secondary" id="cancelBtn">取消報名</button>';
    } else {
      html += '<p class="hint" style="margin:0 0 8px">您在這門課的邀請名單中，歡迎報名參加。</p><button class="btn" id="signupBtn">我要報名</button>';
    }
    el.innerHTML = html;

    bind('signupBtn', 'signup');
    bind('undoLeave', 'signup');
    bind('cancelBtn', 'cancel', '確定要取消報名嗎？');
    bind('leaveBtn', 'leave');

    function bind(id, action, confirmText) {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.onclick = async function () {
        if (confirmText && !window.confirm(confirmText)) return;
        const data = { courseNo: c.courseNo, regAction: action };
        if (action === 'leave') {
          data.leaveType = document.getElementById('leaveType').value;
          data.leaveReason = document.getElementById('leaveReason').value;
          if (!data.leaveType) { App.toast('請選擇假別', true); return; }
          if (data.leaveType === '其他' && !data.leaveReason.trim()) { App.toast('假別為「其他」時請填寫說明', true); return; }
        }
        const label = btn.textContent;
        btn.disabled = true;
        btn.textContent = '處理中…';
        try {
          const r = await App.api('regAction', data);
          c.myStatus = r.myStatus;
          c.leaveType = r.leaveType;
          c.leaveReason = r.leaveReason;
          App.toast({ '應出席': '已取消請假', '已報名': '已報名', '請假': '已送出請假', '已取消': '已取消報名' }[r.myStatus] || '已更新');
          renderAction(c, leaveTypes);
        } catch (e) {
          App.toast(e.message, true);
          btn.disabled = false;
          btn.textContent = label;
        }
      };
    }
  }

  function info(label, value) {
    return value ? '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>' : '';
  }
})();
