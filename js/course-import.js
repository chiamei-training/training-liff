// 匯入報名表：沒有 ?no= 時先選課程；有 ?no= 時選 Excel 檔 → 預覽比對結果 → 確認匯入。僅管理者可用。
(function () {
  const esc = App.esc;
  const app = document.getElementById('app');
  const courseNo = new URLSearchParams(location.search).get('no');
  let rows = null;      // 選定工作表的內容（二維文字陣列）
  let preview = null;

  App.init()
    .then(function () { return courseNo ? showUpload(courseNo) : showCoursePicker(''); })
    .catch(function (e) { App.showFatal(e.message); });

  // ---------- 選課程 ----------

  async function showCoursePicker(q) {
    document.getElementById('title').textContent = '匯入報名表';
    app.innerHTML =
      '<p class="hint" style="margin:0 0 10px">請選擇要匯入報名表的課程。</p>' +
      '<form class="search" id="searchForm"><input type="search" id="q" placeholder="搜尋課程代號或名稱" value="' + esc(q) + '">' +
      '<button class="btn small">搜尋</button></form><div id="list"><div class="loading">載入中…</div></div>';
    document.getElementById('searchForm').onsubmit = function (e) {
      e.preventDefault();
      showCoursePicker(document.getElementById('q').value.trim());
    };
    const listEl = document.getElementById('list');
    try {
      const r = await App.api('listCourses', { status: '待發佈', q: q });
      if (!r.courses.length) {
        listEl.innerHTML = '<p class="empty">' + (q ? '找不到符合「' + esc(q) + '」的課程。' : '沒有「待發佈」的課程，請先到「編輯課程」補齊上課資料，或用搜尋找課程。') + '</p>';
        return;
      }
      listEl.innerHTML = r.courses.map(function (c) {
        const when = c.classDate ? c.classDate + ' ' + c.startTime + (c.endTime ? '～' + c.endTime : '') : '尚未設定上課時間';
        return '<a class="item" href="course-import.html?no=' + encodeURIComponent(c.courseNo) + '">' +
          '<div class="item-top"><span class="code">' + esc(c.courseNo) + '</span><span class="badge info">' + esc(c.status) + '</span></div>' +
          '<div class="item-name">' + esc(c.name) + '</div><div class="item-sub">' + esc(when) + '</div></a>';
      }).join('');
    } catch (e) {
      listEl.innerHTML = '<p class="empty error-text">' + esc(e.message) + '</p>';
    }
  }

  // ---------- 選檔案 ----------

  async function showUpload(no) {
    const r = await App.api('getCourse', { courseNo: no });
    const c = r.course;
    document.getElementById('title').textContent = '匯入報名表';
    app.innerHTML =
      '<div class="card"><div class="item-top"><span class="code">' + esc(c.courseNo) + '</span><span class="badge info">' + esc(c.status) + '</span></div>' +
      '<h2>' + esc(c.name) + '</h2><div class="item-sub">' +
      esc(c.classDate ? c.classDate + ' ' + c.startTime + '～' + c.endTime : '尚未設定上課時間') + '</div></div>' +
      '<div class="card"><label>報名表 Excel 檔<input type="file" id="file" accept=".xlsx,.xls"></label>' +
      '<div id="sheetPick"></div><p class="hint">指定欄 O＝指定人員，通知欄 X＝不推播通知。</p></div>' +
      '<div id="result"></div>' +
      '<a class="btn secondary" href="course-import.html">選擇其他課程</a>';

    document.getElementById('file').onchange = function (ev) {
      const f = ev.target.files[0];
      if (f) readFile(f, c);
    };
  }

  function readFile(file, course) {
    const result = document.getElementById('result');
    result.innerHTML = '<div class="loading">讀取中…</div>';
    const reader = new FileReader();
    reader.onload = function () {
      let wb;
      try {
        wb = XLSX.read(new Uint8Array(reader.result), { type: 'array' });
      } catch (e) {
        result.innerHTML = '<p class="empty error-text">無法讀取這個檔案，請確認是 Excel 檔。</p>';
        return;
      }
      // 有「指定」「通知」欄位的工作表才是報名表
      const sheets = wb.SheetNames.map(function (name) {
        return { name: name, rows: sheetRows(wb.Sheets[name]) };
      }).filter(function (s) {
        return s.rows.some(function (r) { return r.indexOf('指定') >= 0 && r.indexOf('通知') >= 0; });
      });
      const pick = document.getElementById('sheetPick');
      if (!sheets.length) {
        pick.innerHTML = '';
        result.innerHTML = '<p class="empty error-text">檔案中找不到報名表（需要有「指定」「通知」欄位的工作表）。</p>';
        return;
      }
      if (sheets.length > 1) {
        pick.innerHTML = '<label>工作表<select id="sheet">' + sheets.map(function (s, i) {
          return '<option value="' + i + '">' + esc(s.name) + '</option>';
        }).join('') + '</select></label>';
        document.getElementById('sheet').onchange = function (e) { runPreview(sheets[Number(e.target.value)], course); };
      } else {
        pick.innerHTML = '<p class="hint">工作表：' + esc(sheets[0].name) + '</p>';
      }
      runPreview(sheets[0], course);
    };
    reader.readAsArrayBuffer(file);
  }

  // 轉成文字二維陣列，去掉尾端空白欄，減少傳送量
  function sheetRows(ws) {
    const data = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', blankrows: true });
    return data.slice(0, 400).map(function (r) {
      const row = r.slice(0, 80).map(function (v) { return String(v == null ? '' : v).trim(); });
      while (row.length && row[row.length - 1] === '') row.pop();
      return row;
    });
  }

  // ---------- 預覽 ----------

  async function runPreview(sheet, course) {
    rows = sheet.rows;
    const result = document.getElementById('result');
    result.innerHTML = '<div class="loading">比對人員中…</div>';
    try {
      preview = await App.api('previewImport', { courseNo: course.courseNo, rows: rows });
      renderPreview(course);
    } catch (e) {
      result.innerHTML = '<p class="empty error-text">' + esc(e.message) + '</p>';
    }
  }

  function renderPreview(course) {
    const p = preview, s = p.summary;
    const warn = [];
    if (p.title.date && course.classDate && normDate(p.title.date) !== course.classDate) {
      warn.push('報名表日期 ' + p.title.date + ' 與課程上課日期 ' + course.classDate + ' 不同');
    }
    if (p.title.courseName && course.name.indexOf(p.title.courseName) < 0 && p.title.courseName.indexOf(course.name) < 0) {
      warn.push('報名表課程「' + p.title.courseName + '」與所選課程名稱不同');
    }
    if (p.existing) warn.push('此課程已匯入過 ' + p.existing + ' 人，確認匯入後會整批取代');

    const ambiguous = p.issues.filter(function (i) { return i.status === '同名待確認'; });
    const others = p.issues.filter(function (i) { return i.status !== '同名待確認'; });

    document.getElementById('result').innerHTML =
      (warn.length ? '<div class="card warn-card">' + warn.map(function (w) { return '<p>⚠ ' + esc(w) + '</p>'; }).join('') + '</div>' : '') +
      '<div class="card"><h2>比對結果</h2><dl class="info">' +
      dd('比對成功', s.matched + ' 人') + dd('指定人員', s.designated + ' 人') + dd('不通知', s.noNotify + ' 人') +
      dd('已綁定 LINE', s.bound + ' 人') +
      (s.ambiguous ? dd('同名待確認', s.ambiguous + ' 人') : '') + (s.notFound ? dd('找不到', s.notFound + ' 人') : '') +
      (s.left ? dd('已離職', s.left + ' 人') : '') + (s.duplicate ? dd('重複列出', s.duplicate + ' 人') : '') +
      '</dl><p class="hint" style="margin-top:10px">部門：' + esc(p.blocks.join('、')) + '</p></div>' +

      (ambiguous.length ? '<div class="card"><h2>同名待確認</h2><p class="hint" style="margin:0 0 10px">請選擇是哪一位，或略過不匯入。</p>' +
        ambiguous.map(function (i) {
          return '<label>' + esc(i.name) + '（' + esc(i.label) + '，第 ' + i.row + ' 列' + (i.designated ? '，指定' : '') + '）' +
            '<select class="choice" data-key="' + esc(i.key) + '"><option value="">請選擇</option>' +
            i.candidates.map(function (c) {
              return '<option value="' + esc(c.empId) + '">' + esc(c.empId + ' ' + c.department) + '</option>';
            }).join('') + '<option value="skip">略過，不匯入</option></select></label>';
        }).join('') + '</div>' : '') +

      (others.length ? '<div class="card"><h2>不會匯入的人</h2><dl class="info">' +
        others.map(function (i) {
          const why = i.status === 'duplicate' ? '與第 ' + i.duplicateOf + ' 列重複' : i.status;
          return '<dt>' + esc(i.name) + '</dt><dd>' + esc(why + '（' + i.label + '，第 ' + i.row + ' 列）') + '</dd>';
        }).join('') + '</dl><p class="hint" style="margin-top:10px">找不到的人請確認報名表上的姓名與 MIS 是否一致，修正後重新匯入。</p></div>' : '') +

      '<button class="btn" id="commitBtn">確認匯入 ' + s.matched + ' 人</button>';

    document.getElementById('commitBtn').onclick = function () { commit(course); };
  }

  async function commit(course) {
    const choices = {};
    let missing = 0;
    document.querySelectorAll('.choice').forEach(function (sel) {
      if (sel.value) choices[sel.dataset.key] = sel.value; else missing++;
    });
    if (missing) { App.toast('還有 ' + missing + ' 位同名者尚未選擇', true); return; }
    const btn = document.getElementById('commitBtn');
    btn.disabled = true;
    btn.textContent = '匯入中…';
    try {
      const r = await App.api('commitImport', { courseNo: course.courseNo, rows: rows, choices: choices });
      document.getElementById('result').innerHTML =
        '<div class="card"><h2>匯入完成</h2><p>已匯入 ' + r.imported + ' 人（指定 ' + r.summary.designated + ' 人、不通知 ' + r.summary.noNotify + ' 人）。</p>' +
        '<p class="hint">下一步：發佈課程後，系統會依名單通知學員。</p></div>';
      document.getElementById('file').value = '';
    } catch (e) {
      App.toast(e.message, true);
      btn.disabled = false;
      btn.textContent = '確認匯入';
    }
  }

  function dd(label, value) {
    return '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>';
  }

  function normDate(d) {
    const m = String(d).match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
    return m ? m[1] + '/' + ('0' + m[2]).slice(-2) + '/' + ('0' + m[3]).slice(-2) : d;
  }
})();
