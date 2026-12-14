/*
 * 飞跃 · 成绩单一键导入 —— content script（manifest 声明 world:MAIN，运行在页面上下文，
 * 行为等同书签/用户脚本）。点按钮 → 同源抓选课结果(wsxk.zxjg + wsxk.zxjg_all) +
 * 同源 topdf/下载成绩单 PDF → no-cors POST 一并回传飞跃中转端点 → 切回飞跃学分统计页自动解析。
 * 全程用你已登录的教务会话，不碰密码。
 *
 * v1.7.3：在飞跃站点自报版本号(__feiyueImporterVersion / data-feiyue-importer-version)，供前端向导自动检测旧版并引导更新。
 * v1.7.2：强化教务 HTML 编码检测（不盲信响应头 charset，直接对比 UTF-8 与 GB18030/GBK 内容特征），
 *         彻底杜绝响应头写错 charset 导致的中文乱码与学期识别失败。
 * v1.7.1：教务选课结果 HTML 改用 ArrayBuffer + GBK/GB18030 自动解码，彻底修复中文乱码与当前学期识别；
 *         悬浮按钮文案精简为「导入飞跃」。
 * v1.7.0：融合用户脚本 v1.6.2 的 PDF 下载重试校验(fetchPdfRetry，防 topdf 异步未落盘)；
 *         兼容 webvpn1 新域名与 feiyue.icthub.top；同源抓取选课结果(含当前学期在修/往期已选)
 *         并随成绩单 PDF 一并回传，支撑专业选修自查与科目-学分状态判定；render 文本改用 textContent。
 * v1.5：悬浮按钮再放大一倍、改 Notion 小圆角方矩形。
 * v1.3：悬浮按钮改用飞跃站点的 Notion 风格(白底/细边/深色字/飞跃绿 accent)并加大；
 *       状态 default→loading(转圈)→success(绿勾)→error(红叉)，CSS spinner。
 * v1.1：只在顶层框架注入(教务是 frameset)；不再用 cookie 读学号(可能 HttpOnly)，
 *       改从 topdf 返回的 `<学号>_时间.pdf` 取真实学号，kingo.guest 才算真未登录。
 */
;(function () {
  if (window.top !== window.self) return

  // 在飞跃站点：只「自报已安装与版本号」，供学分统计页的导入向导检测安装与更新；不注入按钮。
  var VERSION = '1.7.3'
  var HOST = location.hostname
  var FEIYUE_HOSTS = ['feiyue.selab.top', 'feiyue.icthub.top', 'winbeau.top']
  if (FEIYUE_HOSTS.indexOf(HOST) >= 0) {
    try {
      window.__feiyueImporterReady = true
      window.__feiyueImporterVersion = VERSION
      document.documentElement.setAttribute('data-feiyue-importer', 'extension')
      document.documentElement.setAttribute('data-feiyue-importer-version', VERSION)
      window.dispatchEvent(new Event('feiyue:importer-ready'))
    } catch (e) {}
    return
  }

  if (window.__feiyueImporter) return
  window.__feiyueImporter = true

  var ORIGIN = location.origin
  var PDF_API = ORIGIN + '/xjdxjw/frame/pdf'
  var ZXJG_URL = ORIGIN + '/xjdxjw/student/wsxk.zxjg.jsp?menucode=S2020302'
  var ZXJG_ALL_URL = ORIGIN + '/xjdxjw/student/wsxk.zxjg_all.jsp'
  var STASH_URLS = [
    'https://feiyue.selab.top/notes/transcript-stash',
    'https://feiyue.icthub.top/notes/transcript-stash',
  ]
  var TITLE = '%25E6%259F%25A5%25E7%259C%258B%25E6%2588%2590%25E7%25BB%25A9'

  // —— 飞跃设计 token(与站点 tokens.css 对齐)——
  var C = {
    bg: '#ffffff', bgHover: '#f7f6f3', text: '#37352f', muted: '#787774', line: '#dcdad4',
    green: '#0f7b6c', greenBg: 'rgba(15,123,108,.08)', greenLine: 'rgba(15,123,108,.4)',
    red: '#e03e3e', redBg: 'rgba(224,62,62,.08)', redLine: 'rgba(224,62,62,.4)',
  }
  var FONT =
    "600 20px/1.2 'Inter Tight','PingFang SC',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"

  var SVG_OPEN = '<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
  var IC_DOWNLOAD = SVG_OPEN + '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>'
  var IC_CHECK = SVG_OPEN + '<polyline points="20 6 9 17 4 12"/></svg>'
  var IC_CROSS = SVG_OPEN + '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
  var IC_SPIN = '<span class="fy-spin"></span>'

  var style = document.createElement('style')
  style.textContent =
    '@keyframes fy-spin{to{transform:rotate(360deg)}}' +
    '.fy-spin{display:inline-block;width:20px;height:20px;border:2.5px solid currentColor;border-top-color:transparent;border-radius:50%;animation:fy-spin .7s linear infinite}' +
    '#feiyue-import-btn:hover{background:' + C.bgHover + ';transform:translateY(-1px)}' +
    '#feiyue-import-btn:active{transform:translateY(0)}' +
    '#feiyue-import-btn .fy-ic{display:inline-flex;align-items:center}'
  ;(document.head || document.documentElement).appendChild(style)

  var btn = document.createElement('button')
  btn.id = 'feiyue-import-btn'
  btn.type = 'button'
  btn.style.cssText = [
    'position:fixed', 'right:24px', 'bottom:24px', 'z-index:2147483647',
    'display:inline-flex', 'align-items:center', 'gap:14px',
    'padding:18px 34px', 'border-radius:6px',
    'font:' + FONT, 'cursor:pointer',
    'box-shadow:0 8px 28px rgba(15,15,15,.16),0 2px 6px rgba(15,15,15,.10)',
    'transition:background .15s ease,border-color .15s ease,color .15s ease,transform .1s ease',
    '-webkit-font-smoothing:antialiased',
  ].join(';')

  var busy = false
  function render(variant, iconHtml, text) {
    var border = C.line, bg = C.bg, color = C.text, icColor = ''
    if (variant === 'loading') { color = C.muted }
    else if (variant === 'success') { border = C.greenLine; bg = C.greenBg; color = C.green }
    else if (variant === 'error') { border = C.redLine; bg = C.redBg; color = C.red }
    else { icColor = C.green }
    btn.style.border = '1px solid ' + border
    btn.style.background = bg
    btn.style.color = color
    btn.textContent = ''
    var icSpan = document.createElement('span')
    icSpan.className = 'fy-ic'
    if (icColor) icSpan.style.color = icColor
    icSpan.innerHTML = iconHtml
    var txtSpan = document.createElement('span')
    txtSpan.textContent = text
    btn.appendChild(icSpan)
    btn.appendChild(txtSpan)
  }
  function idle() { busy = false; render('default', IC_DOWNLOAD, '导入飞跃') }
  function reset(ms) { setTimeout(idle, ms) }
  idle()

  function cleanText(s) {
    return (s || '').replace(/[\u00a0\u2002\u2003\s]+/g, ' ').trim()
  }

  function extractSemester(s) {
    var m = cleanText(s).match(/学年学期[:：]\s*([^\s]+)/)
    return m ? m[1] : ''
  }

  function parseSelectionTable(table, semester) {
    var rows = []
    if (!table) return rows
    var trs = table.querySelectorAll('tbody tr')
    for (var i = 0; i < trs.length; i++) {
      var tr = trs[i]
      if (tr.classList && tr.classList.contains('H')) continue
      var tds = tr.querySelectorAll('td')
      if (tds.length < 9) continue
      var courseRaw = cleanText(tds[0].textContent)
      if (!courseRaw || courseRaw === '课程') continue
      var codeMatch = courseRaw.match(/^\[([^\]]+)\]/)
      var code = codeMatch ? codeMatch[1].trim() : ''
      var name = courseRaw.replace(/^\[[^\]]+\]\s*/, '').trim()
      var credit = parseFloat(cleanText(tds[1].textContent))
      if (isNaN(credit)) credit = 0
      var category = cleanText(tds[2].textContent)
      var crossDept = cleanText(tds[7].textContent) === '是'
      var status = cleanText(tds[8].textContent)
      if (status && /退选|未选中|取消/.test(status)) continue
      rows.push({
        code: code,
        course: courseRaw,
        name: name,
        credit: credit,
        category: category,
        status: status || '选中',
        semester: semester,
        crossDept: crossDept,
      })
    }
    return rows
  }

  function parseAllSelectionDoc(doc, fallbackSemester) {
    var courses = []
    var tables = doc.querySelectorAll('table#reportArea')
    for (var i = 0; i < tables.length; i++) {
      var tbl = tables[i]
      var sem = fallbackSemester || ''
      var prev = tbl.previousElementSibling
      while (prev) {
        var found = extractSemester(prev.textContent)
        if (found) { sem = found; break }
        if (prev.tagName === 'TABLE') break
        prev = prev.previousElementSibling
      }
      var part = parseSelectionTable(tbl, sem)
      for (var j = 0; j < part.length; j++) courses.push(part[j])
    }
    return courses
  }

  function decodeHtmlResponse(r) {
    return r.arrayBuffer().then(function (buf) {
      var utf8 = new TextDecoder('utf-8').decode(buf)
      var gbk = ''
      try { gbk = new TextDecoder('gb18030').decode(buf) } catch (e) {
        try { gbk = new TextDecoder('gbk').decode(buf) } catch (e2) {}
      }
      if (gbk) {
        var utfHas = /学年学期|选课|课程/.test(utf8)
        var gbkHas = /学年学期|选课|课程/.test(gbk)
        if ((!utfHas && gbkHas) || (utf8.indexOf('\ufffd') >= 0 && gbk.indexOf('\ufffd') < 0)) {
          return gbk
        }
      }
      return utf8
    })
  }

  function fetchSelectionSnapshot() {
    var parser = new DOMParser()
    return fetch(ZXJG_URL, { credentials: 'include' })
      .then(function (r) { if (!r.ok) throw new Error('zxjg ' + r.status); return decodeHtmlResponse(r) })
      .then(function (html) {
        var doc = parser.parseFromString(html, 'text/html')
        var val = function (id) {
          var el = doc.getElementById(id)
          return el && el.value ? String(el.value).trim() : ''
        }
        var xh = val('xh')
        var nj = val('nj')
        var zydm = val('zydm')
        var zymc = val('zymc')
        var tipEl = doc.getElementById('divTip')
        var currentSemester = extractSemester(tipEl ? tipEl.textContent : '')
        var currentCourses = parseSelectionTable(doc.getElementById('reportArea'), currentSemester)

        var base = {
          currentSemester: currentSemester,
          nj: nj,
          zydm: zydm,
          zymc: zymc,
          courses: currentCourses,
        }
        if (!xh || !nj || !zydm) return base

        var allUrl =
          ZXJG_ALL_URL +
          '?xh=' + encodeURIComponent(xh) +
          '&nj=' + encodeURIComponent(nj) +
          '&zydm=' + encodeURIComponent(zydm)

        return fetch(allUrl, { credentials: 'include' })
          .then(function (r) { if (!r.ok) return base; return decodeHtmlResponse(r).then(function (allHtml) {
            if (!allHtml || /受限制或者无效的页面/.test(allHtml)) return base
            var allDoc = parser.parseFromString(allHtml, 'text/html')
            var allCourses = parseAllSelectionDoc(allDoc, currentSemester)
            if (allCourses.length > 0) base.courses = allCourses
            return base
          }) })
          .catch(function () { return base })
      })
      .catch(function () { return null })
  }

  function guessRxnj() {
    try {
      var m = (document.documentElement.innerText || '').match(/\b(20\d{9})\b/)
      if (m) return m[1].slice(0, 4)
    } catch (e) {}
    return '2024'
  }

  function fetchPdfRetry(url, tries, delay) {
    return fetch(url, { credentials: 'include', cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob() })
      .then(function (blob) {
        if (!blob || blob.size < 1024) throw new Error('empty')
        return blob.slice(0, 5).arrayBuffer().then(function (head) {
          var s = new Uint8Array(head)
          if (s[0] === 0x25 && s[1] === 0x50 && s[2] === 0x44 && s[3] === 0x46 && s[4] === 0x2d) return blob
          throw new Error('notpdf')
        })
      })
      .catch(function (e) {
        var retryable = e.message === 'empty' || e.message === 'notpdf' || /^HTTP/.test(e.message)
        if (tries > 1 && retryable) {
          return new Promise(function (res) { setTimeout(res, delay) }).then(function () {
            return fetchPdfRetry(url, tries - 1, delay)
          })
        }
        if (e.message === 'empty') throw new Error('成绩单 PDF 还没生成好，请稍候几秒再点一次（无需重新登录）')
        if (e.message === 'notpdf') throw new Error('下载到的不是有效 PDF，已重试仍失败，请稍候再试')
        throw new Error('下载成绩单失败（' + e.message + '）')
      })
  }

  function postToStash(sid, blob, selectionJson) {
    var tasks = STASH_URLS.map(function (url) {
      var fd = new FormData()
      fd.append('sid', sid)
      fd.append('file', blob, '查看成绩.pdf')
      if (selectionJson) fd.append('selection', selectionJson)
      return fetch(url, { method: 'POST', mode: 'no-cors', body: fd })
    })
    return Promise.allSettled(tasks).then(function (results) {
      var ok = results.some(function (r) { return r.status === 'fulfilled' })
      if (!ok) throw new Error('回传飞跃失败，请检查网络连接')
    })
  }

  btn.addEventListener('click', function () {
    if (busy) return
    busy = true
    var sid = ''
    var selectionSnapshot = null
    render('loading', IC_SPIN, '正在读取选课与成绩单…')

    fetchSelectionSnapshot()
      .then(function (snap) {
        selectionSnapshot = snap
        var ry = (snap && snap.nj && /^\d{4}$/.test(snap.nj)) ? snap.nj : guessRxnj()
        var body =
          'pageurl=student%252Fxscj.stuckcj_data.jsp%253Fsjxz%253Dsjxz1%2526ysyx%253Dyxcj%2526zx%253D1%2526fx%253D1%2526wz%253D0%2526rxnj%253D' +
          ry + '%2526nj%253D' + ry +
          '%2526btnExport%253D%2525E5%2525AF%2525BC%2525E5%252587%2525BA%2526xn%253D2025%2526xn1%253D2026%2526xq%253D1%2526ysyxS%253Don%2526sjxzS%253Don%2526zxC%253Don%2526fxC%253Don%2526xsjd%253D1%2526menucode_current%253DS40303' +
          '&pageSize=A4&orientation=L&top=0&bottom=10&left=20&right=20&title=' + TITLE
        render('loading', IC_SPIN, '正在导出成绩单…')
        return fetch(PDF_API + '?method=topdf', {
          method: 'POST', credentials: 'include',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
          body: body,
        })
      })
      .then(function (r) { return r.json() })
      .then(function (j) {
        var path = (j.result || '').split(';;')[1] || ''
        var m = path.match(/output\/([^/_]+)_\d+\.pdf/)
        sid = m ? m[1] : ''
        if (!sid || /guest/i.test(sid)) throw new Error('未登录教务系统或会话已过期，请先登录后再点')
        render('loading', IC_SPIN, '正在生成并回传飞跃…')
        return fetchPdfRetry(PDF_API + '?method=download&title=' + TITLE + '.pdf&fileSavePath=' + path, 8, 700)
      })
      .then(function (blob) {
        var selectionJson = selectionSnapshot ? JSON.stringify(selectionSnapshot) : ''
        return postToStash(sid, blob, selectionJson)
      })
      .then(function () {
        var extra = selectionSnapshot && selectionSnapshot.courses && selectionSnapshot.courses.length
          ? '（含 ' + selectionSnapshot.courses.length + ' 门选课）'
          : ''
        render('success', IC_CHECK, '已回传' + extra + ' · 切回飞跃标签页查看')
        reset(6000)
      })
      .catch(function (e) { render('error', IC_CROSS, (e && e.message ? e.message : String(e))); reset(6000) })
  })

  function mount() {
    if (!document.getElementById('feiyue-import-btn')) {
      ;(document.body || document.documentElement).appendChild(btn)
    }
  }
  if (document.body) mount()
  else document.addEventListener('DOMContentLoaded', mount)
})()
