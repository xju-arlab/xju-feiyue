// ==UserScript==
// @name         飞跃 · 畅想谷教材同步助手
// @namespace    https://feiyue.icthub.top/
// @version      1.0.2
// @description  连接新疆大学「飞跃」班级空间与畅想谷教材征订平台：同步书单与封面到飞跃，拉取全班意愿并精准差异校验回填勾选（永不自动提交订单）。
// @author       xju-feiyue
// @match        https://www.changxianggu.com/squad_leader/*
// @match        https://feiyue.icthub.top/*
// @match        https://feiyue.selab.top/*
// @match        https://winbeau.top/*
// @match        http://localhost:*/*
// @match        http://127.0.0.1:*/*
// @downloadURL  https://feiyue.icthub.top/feiyue-changxianggu.user.js
// @updateURL    https://feiyue.icthub.top/feiyue-changxianggu.user.js
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @connect      feiyue.icthub.top
// @connect      feiyue.selab.top
// @connect      winbeau.top
// @connect      localhost
// @connect      127.0.0.1
// @run-at       document-idle
// ==/UserScript==

;(function () {
  'use strict'

  var VERSION = '1.0.2'
  var HOST = location.hostname
  var DEFAULT_FEIYUE_ORIGIN = 'https://feiyue.icthub.top'
  var TOKEN_STORAGE_KEY = 'labnotes.auth.token'
  var GM_KEY_TOKEN = 'feiyue_token'
  var GM_KEY_ORIGIN = 'feiyue_origin'
  var GM_KEY_UPDATED_AT = 'feiyue_token_updated_at'
  var GM_KEY_CAMPAIGN_MAP = 'feiyue_cxg_campaign_map'

  var FEIYUE_HOSTS = [
    'feiyue.icthub.top',
    'feiyue.selab.top',
    'winbeau.top',
    'localhost',
    '127.0.0.1',
  ]
  var IS_FEIYUE = FEIYUE_HOSTS.indexOf(HOST) >= 0
  var IS_PROBE_FRAME =
    IS_FEIYUE && window.top !== window.self && location.pathname.indexOf('/cxg-probe.html') === 0

  if (window.top !== window.self && !IS_PROBE_FRAME) return

  // =========================================================================
  // Part 1: 飞跃站点侧 —— 静默同步登录凭证 & 自报桥接版本号（不注入任何 UI）
  // =========================================================================
  if (IS_FEIYUE) {
    var pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
    try {
      window.__feiyueCxgBridgeReady = true
      window.__feiyueCxgBridgeVersion = VERSION
      if (pageWin && pageWin !== window) {
        pageWin.__feiyueCxgBridgeReady = true
        pageWin.__feiyueCxgBridgeVersion = VERSION
      }
      document.documentElement.setAttribute('data-feiyue-cxg-bridge', 'userscript')
      document.documentElement.setAttribute('data-feiyue-cxg-bridge-version', VERSION)
      window.dispatchEvent(new Event('feiyue:cxg-bridge-ready'))
      if (pageWin && pageWin !== window) {
        pageWin.dispatchEvent(new Event('feiyue:cxg-bridge-ready'))
      }
    } catch (_) {
      // ignore sandbox errors
    }

    var lastSyncedToken = null
    var lastSyncedOrigin = null

    function syncFeiyueToken(allowClear) {
      try {
        var token = (localStorage.getItem(TOKEN_STORAGE_KEY) || '').trim()
        var origin = location.origin
        if (token) {
          if (token !== lastSyncedToken || origin !== lastSyncedOrigin) {
            GM_setValue(GM_KEY_TOKEN, token)
            GM_setValue(GM_KEY_ORIGIN, origin)
            GM_setValue(GM_KEY_UPDATED_AT, Date.now())
            lastSyncedToken = token
            lastSyncedOrigin = origin
          }
        } else if (allowClear) {
          var savedOrigin = GM_getValue(GM_KEY_ORIGIN, '')
          if (savedOrigin === origin) {
            GM_setValue(GM_KEY_TOKEN, '')
            lastSyncedToken = ''
          }
        }
      } catch (_) {
        // ignore storage access errors
      }
    }

    function broadcastBridgeReady() {
      var payload = { type: 'feiyue:cxg-bridge-ready', version: VERSION }
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(payload, location.origin)
        }
      } catch (_) {
        // ignore cross-origin parent errors
      }
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          var bc = new BroadcastChannel('feiyue-cxg-bridge')
          bc.postMessage(payload)
          bc.close()
        }
      } catch (_) {
        // ignore BroadcastChannel errors
      }
    }

    syncFeiyueToken(false)
    broadcastBridgeReady()
    if (IS_PROBE_FRAME) return
    window.addEventListener('storage', function (e) {
      if (!e || e.key === null || e.key === TOKEN_STORAGE_KEY) {
        syncFeiyueToken(true)
      }
    })
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) syncFeiyueToken(false)
    })
    // 同一标签页内登录不会触发 storage 事件，定期轻检
    setInterval(function () {
      syncFeiyueToken(false)
    }, 2500)
    return
  }

  // =========================================================================
  // Part 2: 畅想谷班委端 —— 悬浮按钮 & Notion 风格同步抽屉
  // =========================================================================
  if (HOST !== 'www.changxianggu.com') return
  if (window.__feiyueCxgAssistantMounted) return
  window.__feiyueCxgAssistantMounted = true

  // —— 飞跃设计 Token（与站点 tokens.css / extension/content.js 对齐）——
  var C = {
    bg: '#ffffff',
    bgSubtle: '#f7f6f3',
    text: '#37352f',
    muted: '#787774',
    border: '#edece9',
    borderStrong: '#dcdad4',
    green: '#0f7b6c',
    greenBg: 'rgba(15, 123, 108, 0.08)',
    greenBorder: 'rgba(15, 123, 108, 0.35)',
    red: '#e03e3e',
    redBg: 'rgba(224, 62, 62, 0.08)',
    redBorder: 'rgba(224, 62, 62, 0.35)',
    amber: '#b45309',
    amberBg: 'rgba(217, 119, 6, 0.09)',
    amberBorder: 'rgba(217, 119, 6, 0.34)',
  }

  var STAGE_LABELS = {
    collecting: '征订中',
    locked: '已锁单',
    paying: '收款中',
    distributing: '发书中',
    archived: '已归档',
  }

  // —— 工具函数 ——
  function cleanText(s) {
    return String(s == null ? '' : s)
      .replace(/[\u00a0\u2002\u2003\s]+/g, ' ')
      .trim()
  }

  function truncate(s, maxLen) {
    var v = cleanText(s)
    return v.length > maxLen ? v.slice(0, maxLen) : v
  }

  function normalizeTitle(s) {
    return cleanText(s)
      .toLowerCase()
      .replace(/[《》<>「」『』【】\[\]()（）·・•\-—_:：,，.。!！?？\s]/g, '')
  }

  function parsePrice(val) {
    if (typeof val === 'number' && isFinite(val) && val >= 0) {
      return Math.round(val * 100) / 100
    }
    var m = String(val == null ? '' : val).match(/(\d+(?:\.\d+)?)/)
    if (!m) return 0
    var n = parseFloat(m[1])
    return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0
  }

  function normalizeUrl(val) {
    var s = cleanText(val)
    if (!s) return null
    if (s.indexOf('//') === 0) s = 'https:' + s
    if (!/^https?:\/\//i.test(s)) return null
    return s.length > 512 ? s.slice(0, 512) : s
  }

  function firstNonEmpty(obj, keys) {
    if (!obj || typeof obj !== 'object') return ''
    for (var i = 0; i < keys.length; i++) {
      var v = obj[keys[i]]
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        return String(v).trim()
      }
    }
    return ''
  }

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms)
    })
  }

  function asyncPool(items, concurrency, fn) {
    var results = new Array(items.length)
    var nextIndex = 0
    var limit = Math.max(1, Math.min(concurrency, items.length || 1))
    var workers = []
    for (var w = 0; w < limit; w++) {
      workers.push(
        (function runWorker() {
          if (nextIndex >= items.length) return Promise.resolve()
          var idx = nextIndex++
          return Promise.resolve()
            .then(function () {
              return fn(items[idx], idx)
            })
            .then(
              function (val) {
                results[idx] = val
              },
              function () {
                results[idx] = null
              }
            )
            .then(runWorker)
        })()
      )
    }
    return Promise.all(workers).then(function () {
      return results
    })
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag)
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue
        var v = attrs[k]
        if (v === undefined || v === null || v === false) continue
        if (k === 'className') node.className = v
        else if (k === 'text') node.textContent = String(v)
        else if (k === 'html') node.innerHTML = String(v)
        else if (k === 'style' && typeof v === 'object') {
          for (var sk in v) {
            if (Object.prototype.hasOwnProperty.call(v, sk)) node.style[sk] = v[sk]
          }
        } else if (k.indexOf('on') === 0 && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v)
        } else if (k === 'checked' || k === 'disabled' || k === 'value') {
          node[k] = v
        } else {
          node.setAttribute(k, String(v))
        }
      }
    }
    if (children !== undefined && children !== null) {
      var list = Array.isArray(children) ? children : [children]
      for (var i = 0; i < list.length; i++) {
        var child = list[i]
        if (child === undefined || child === null || child === false) continue
        if (typeof child === 'string' || typeof child === 'number') {
          node.appendChild(document.createTextNode(String(child)))
        } else {
          node.appendChild(child)
        }
      }
    }
    return node
  }

  // —— 飞跃认证与请求封装（经 GM_xmlhttpRequest 跨域） ——
  function getFeiyueAuth() {
    var token = ''
    var origin = ''
    try {
      token = String(GM_getValue(GM_KEY_TOKEN, '') || '').trim()
      origin = String(GM_getValue(GM_KEY_ORIGIN, '') || '').trim()
    } catch (_) {
      token = ''
      origin = ''
    }
    if (!origin) origin = DEFAULT_FEIYUE_ORIGIN
    origin = origin.replace(/\/+$/, '')
    return { token: token, origin: origin }
  }

  function gmJsonRequest(method, url, token, bodyObj) {
    return new Promise(function (resolve, reject) {
      var headers = {
        Accept: 'application/json',
        Authorization: 'Bearer ' + token,
      }
      var data
      if (bodyObj !== undefined && bodyObj !== null) {
        headers['Content-Type'] = 'application/json'
        data = JSON.stringify(bodyObj)
      }
      GM_xmlhttpRequest({
        method: method,
        url: url,
        headers: headers,
        data: data,
        timeout: 30000,
        onload: function (res) {
          var status = res.status || 0
          var text = res.responseText || ''
          var parsed = null
          var isJson = false
          if (text) {
            try {
              parsed = JSON.parse(text)
              isJson = true
            } catch (_) {
              isJson = false
            }
          }
          if (status >= 200 && status < 300) {
            if (status === 204) return resolve(null)
            if (isJson) return resolve(parsed)
            var errHtml = new Error('接口返回了非 JSON 响应（可能是本地开发端口未代理后端）')
            errHtml.isNonJson = true
            errHtml.status = status
            return reject(errHtml)
          }
          var detail =
            parsed && typeof parsed.detail === 'string' && parsed.detail
              ? parsed.detail
              : ''
          var msg = detail || 'HTTP ' + status
          if (status === 401) {
            msg = '飞跃登录已失效，请重新打开飞跃登录后再试'
          } else if (status === 403 && !detail) {
            msg = '当前飞跃账号无班委管理权限'
          }
          var err = new Error(msg)
          err.status = status
          err.isNonJson = !isJson
          reject(err)
        },
        onerror: function () {
          reject(new Error('无法连接飞跃服务，请检查网络或插件域名权限'))
        },
        ontimeout: function () {
          reject(new Error('请求飞跃超时，请稍后重试'))
        },
      })
    })
  }

  function feiyueApi(method, path, bodyObj) {
    var auth = getFeiyueAuth()
    if (!auth.token) {
      return Promise.reject(new Error('未检测到飞跃登录状态，请先打开飞跃并登录班委账号'))
    }
    var primaryUrl = auth.origin + path
    return gmJsonRequest(method, primaryUrl, auth.token, bodyObj).catch(function (err) {
      // 本地开发兜底：若 origin 是 localhost:5173 且 Vite 返回了 HTML/404，自动尝试 localhost:8000
      if (
        /^http:\/\/(localhost|127\.0\.0\.1):(517\d|300\d|417\d)$/.test(auth.origin) &&
        (err.isNonJson || err.status === 404 || err.status === 0)
      ) {
        var devBackend = auth.origin.replace(/:\d+$/, ':8000')
        return gmJsonRequest(method, devBackend + path, auth.token, bodyObj)
      }
      throw err
    })
  }

  // —— 畅想谷同源认证与 API ——
  function getCookie(name) {
    var pairs = (document.cookie || '').split(';')
    for (var i = 0; i < pairs.length; i++) {
      var p = pairs[i].trim()
      if (p.indexOf(name + '=') === 0) {
        var raw = p.slice(name.length + 1)
        try {
          return decodeURIComponent(raw)
        } catch (_) {
          return raw
        }
      }
    }
    return ''
  }

  function getCxgAuth() {
    var cookieToken = getCookie('TOKEN') || getCookie('token') || ''
    var userInfo = null
    try {
      var raw = localStorage.getItem('USER_INFO')
      if (raw) userInfo = JSON.parse(raw)
    } catch (_) {
      userInfo = null
    }
    var content = userInfo && userInfo.content ? userInfo.content : userInfo || {}
    var data = content && content.data ? content.data : {}
    var userToken = String(content.token || cookieToken || '').trim()
    var userId = data.id != null ? String(data.id) : content.user_id != null ? String(content.user_id) : ''
    var username = String(
      data.username ||
        data.account ||
        data.user_name ||
        data.login_name ||
        content.username ||
        content.account ||
        (userId ? 'cxg_' + userId : '')
    ).trim()
    var className = String(data.class_name || data.className || content.class_name || '').trim()
    return {
      bearerToken: cookieToken || userToken,
      token: userToken || cookieToken,
      userId: userId,
      username: username,
      className: className,
    }
  }

  function getCxgCampaignStoreKey(cxgAuth) {
    var origin = getFeiyueAuth().origin
    var acct = (cxgAuth && (cxgAuth.username || cxgAuth.userId || cxgAuth.className)) || 'default'
    return origin + '::' + acct
  }

  function loadSavedCampaignId(cxgAuth) {
    try {
      var raw = GM_getValue(GM_KEY_CAMPAIGN_MAP, '')
      var map = raw ? JSON.parse(raw) : {}
      var val = map && typeof map === 'object' ? map[getCxgCampaignStoreKey(cxgAuth)] : ''
      return typeof val === 'string' ? val.trim() : ''
    } catch (_) {
      return ''
    }
  }

  function saveCampaignId(cxgAuth, campaignId) {
    if (!campaignId) return
    try {
      var raw = GM_getValue(GM_KEY_CAMPAIGN_MAP, '')
      var map = raw ? JSON.parse(raw) : {}
      if (!map || typeof map !== 'object') map = {}
      map[getCxgCampaignStoreKey(cxgAuth)] = String(campaignId).trim()
      GM_setValue(GM_KEY_CAMPAIGN_MAP, JSON.stringify(map))
    } catch (_) {
      // ignore storage errors
    }
  }

  function extractCxgData(json) {
    if (!json || typeof json !== 'object') return null
    if (json.data !== undefined && json.data !== null) {
      if (Array.isArray(json.data)) {
        if (json.data.length > 0) return json.data
      } else if (typeof json.data === 'object' && Object.keys(json.data).length > 0) {
        return json.data
      }
    }
    if (
      json.orderInfo ||
      json.studentInfo ||
      json.book_name ||
      json.isbn ||
      json.cover ||
      json.author
    ) {
      return json
    }
    return null
  }

  function cxgPostRaw(path, payload, asForm) {
    var auth = getCxgAuth()
    var bodyObj = {}
    for (var k in payload) {
      if (Object.prototype.hasOwnProperty.call(payload, k) && payload[k] !== undefined && payload[k] !== null) {
        bodyObj[k] = payload[k]
      }
    }
    if (auth.token && !bodyObj.token) bodyObj.token = auth.token
    if (auth.userId && !bodyObj.user_id) bodyObj.user_id = auth.userId

    var headers = {
      Accept: 'application/json, text/plain, */*',
      'X-Requested-With': 'XMLHttpRequest',
    }
    if (auth.bearerToken) {
      headers.Authorization = 'Bearer ' + auth.bearerToken
    }

    var body
    if (asForm) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8'
      var sp = new URLSearchParams()
      for (var fk in bodyObj) {
        if (Object.prototype.hasOwnProperty.call(bodyObj, fk)) {
          sp.set(fk, String(bodyObj[fk]))
        }
      }
      body = sp.toString()
    } else {
      headers['Content-Type'] = 'application/json; charset=UTF-8'
      body = JSON.stringify(bodyObj)
    }

    return fetch(location.origin + path, {
      method: 'POST',
      credentials: 'include',
      headers: headers,
      body: body,
    }).then(function (r) {
      if (!r.ok) throw new Error('畅想谷接口 HTTP ' + r.status)
      return r.json()
    })
  }

  function cxgPost(path, payload) {
    return cxgPostRaw(path, payload || {}, false)
      .then(function (json) {
        var data = extractCxgData(json)
        if (data) return data
        return cxgPostRaw(path, payload || {}, true).then(function (json2) {
          return extractCxgData(json2)
        })
      })
      .catch(function () {
        return cxgPostRaw(path, payload || {}, true)
          .then(function (json2) {
            return extractCxgData(json2)
          })
          .catch(function () {
            return null
          })
      })
  }

  // —— 畅想谷实时 DOM 矩阵读取 ——
  function isDashboardPage() {
    var hash = location.hash || ''
    if (hash.indexOf('dashboard') >= 0) return true
    return Boolean(document.querySelector('table.index-body') && document.querySelector('table.checkbox-label'))
  }

  function extractBookIdFromAnchor(a) {
    if (!a) return ''
    var href = a.getAttribute('href') || ''
    var m = href.match(/[?&]id=(\d+)/) || href.match(/textbook[^0-9]*(\d+)/i)
    if (m) return m[1]
    var dataId = a.getAttribute('data-book-id') || a.getAttribute('data-id') || ''
    return /^\d+$/.test(dataId) ? dataId : ''
  }

  function parseDomMatrix() {
    var root = document.querySelector('.need-buy-stu') || document
    var leftTable =
      root.querySelector('div.sticky.l0.z10 > table.index-body') ||
      root.querySelector('table.index-body') ||
      document.querySelector('table.index-body')

    if (!leftTable) {
      throw new Error('未在当前页面找到学生名单表（table.index-body），请确认已打开畅想谷教材征订主页')
    }

    var leftRows = Array.from(leftTable.querySelectorAll('tr'))
    var students = []
    var footerRowIdx = -1
    var firstStudentRowIdx = -1

    for (var r = 0; r < leftRows.length; r++) {
      var tr = leftRows[r]
      var rowText = cleanText(tr.textContent)
      if (rowText.indexOf('预定统计') >= 0 || rowText.indexOf('预订统计') >= 0) {
        footerRowIdx = r
        continue
      }
      var cells = Array.from(tr.querySelectorAll('th, td'))
      var sid = ''
      var sidCellIdx = -1
      for (var c = 0; c < cells.length; c++) {
        var txt = cleanText(cells[c].textContent)
        if (/^\d{11}$/.test(txt)) {
          sid = txt
          sidCellIdx = c
          break
        }
      }
      if (!sid) {
        for (var c2 = 0; c2 < cells.length; c2++) {
          var txt2 = cleanText(cells[c2].textContent)
          if (/^\d{9,14}$/.test(txt2)) {
            sid = txt2
            sidCellIdx = c2
            break
          }
        }
      }
      if (sid) {
        if (firstStudentRowIdx < 0) firstStudentRowIdx = r
        var name = ''
        if (sidCellIdx > 0) {
          name = cleanText(cells[sidCellIdx - 1].textContent)
        }
        if (!name || /^\d+$/.test(name)) {
          for (var c3 = 0; c3 < cells.length; c3++) {
            if (c3 === sidCellIdx) continue
            var candidate = cleanText(cells[c3].textContent)
            if (candidate && !/^\d+$/.test(candidate)) {
              name = candidate
              break
            }
          }
        }
        students.push({
          rowIndex: r,
          sid: sid,
          name: name || sid,
        })
      }
    }

    if (firstStudentRowIdx < 0) {
      firstStudentRowIdx = Math.min(5, leftRows.length)
    }
    if (footerRowIdx < 0 && leftRows.length > firstStudentRowIdx + students.length) {
      footerRowIdx = leftRows.length - 1
    }

    var rightWrap = root.querySelector('div.flex.z1') || root
    var colTables = Array.from(rightWrap.querySelectorAll('table.checkbox-label'))
    if (!colTables.length) {
      colTables = Array.from(document.querySelectorAll('table.checkbox-label'))
    }
    if (!colTables.length) {
      throw new Error('未找到教材列（table.checkbox-label），请等待页面加载完成后重试')
    }

    var columns = colTables.map(function (tbl, colIdx) {
      var trs = Array.from(tbl.querySelectorAll('tr'))
      var headerTexts = []
      var anchor = null
      var headerEnd = Math.min(firstStudentRowIdx, trs.length)

      for (var hr = 0; hr < headerEnd; hr++) {
        var htr = trs[hr]
        headerTexts.push(cleanText(htr.textContent))
        if (!anchor) {
          anchor = htr.querySelector('a.el-link') || htr.querySelector('a[href*="textbook"]') || htr.querySelector('a')
        }
      }

      var courseName = headerTexts[0] || ''
      var teacher = headerTexts[1] || ''
      var title = anchor ? cleanText(anchor.textContent) : headerTexts[2] || ''
      var bookId = extractBookIdFromAnchor(anchor)
      var priceText = headerTexts[3] || ''
      var domPrice = parsePrice(priceText)

      var cellsBySid = {}
      var checkedCount = 0
      var enabledCount = 0
      var allCheckedAndDisabled = students.length > 0

      for (var si = 0; si < students.length; si++) {
        var st = students[si]
        var cellTr = trs[st.rowIndex]
        var input = cellTr
          ? cellTr.querySelector('input.el-checkbox__original[type="checkbox"]') ||
            cellTr.querySelector('input[type="checkbox"]')
          : null
        var label = input ? input.closest('label.el-checkbox') || input.closest('label') : null
        var checked = Boolean(input && input.checked)
        var disabled = Boolean(
          !input || input.disabled || (label && label.classList.contains('is-disabled'))
        )
        if (checked) checkedCount++
        if (!disabled) enabledCount++
        if (!(checked && disabled)) allCheckedAndDisabled = false
        cellsBySid[st.sid] = {
          rowIndex: st.rowIndex,
          input: input,
          label: label,
          checked: checked,
          disabled: disabled,
        }
      }

      var footerCount = null
      var footerTr = footerRowIdx >= 0 ? trs[footerRowIdx] : trs[trs.length - 1]
      if (footerTr) {
        var fm = cleanText(footerTr.textContent).match(/\d+/)
        if (fm) footerCount = parseInt(fm[0], 10)
      }

      return {
        colIndex: colIdx,
        tableEl: tbl,
        cxgColKey: '',
        cxgBookId: bookId,
        cxgCourseId: '',
        cxgCourseBookId: '',
        courseName: courseName,
        courseType: '必修',
        teacher: teacher,
        title: title,
        isbn: '',
        publisher: '',
        author: '',
        edition: '',
        officialCoverUrl: null,
        samplePdfUrl: null,
        estimatedPrice: domPrice,
        mandatory: false,
        domAllCheckedAndDisabled: allCheckedAndDisabled,
        checkedCount: checkedCount,
        enabledCount: enabledCount,
        footerCount: footerCount,
        cellsBySid: cellsBySid,
      }
    })

    return {
      students: students,
      columns: columns,
      firstStudentRowIdx: firstStudentRowIdx,
      footerRowIdx: footerRowIdx,
    }
  }

  function parseColKeyParts(colKey) {
    var parts = String(colKey || '').split('_')
    var out = { courseId: '', courseBookId: '', bookId: '', isbn: '' }
    if (parts.length >= 4) {
      out.courseId = parts[0] || ''
      out.courseBookId = parts[1] || ''
      out.bookId = parts[2] || ''
      out.isbn = parts[3] || ''
    }
    return out
  }

  function normalizeCourseType(raw) {
    var s = cleanText(raw)
    if (!s) return '必修'
    if (s.indexOf('选') >= 0) return s.length <= 32 ? s : '选修'
    if (s.indexOf('必') >= 0) return s.length <= 32 ? s : '必修'
    return truncate(s, 32)
  }

  function enrichColumnsWithOrderInfo(matrix, indexData) {
    var orderInfo = indexData && indexData.orderInfo && typeof indexData.orderInfo === 'object'
      ? indexData.orderInfo
      : null

    var entries = []
    if (orderInfo) {
      var keys = Object.keys(orderInfo)
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i]
        var raw = orderInfo[key]
        if (!raw || typeof raw !== 'object') continue
        var keyParts = parseColKeyParts(key)
        var bookId = firstNonEmpty(raw, ['book_id', 'bookId', 'textbook_id', 'id']) || keyParts.bookId
        var courseId = firstNonEmpty(raw, ['course_id', 'courseId']) || keyParts.courseId
        var courseBookId =
          firstNonEmpty(raw, ['course_book_id', 'courseBookId', 'course_textbook_id']) ||
          keyParts.courseBookId
        var courseName = firstNonEmpty(raw, ['course_name', 'courseName', 'kcmc', 'course'])
        var courseType = firstNonEmpty(raw, [
          'course_type',
          'courseType',
          'course_nature',
          'course_attr',
          'type_name',
          'kcxz',
        ])
        var teacher = firstNonEmpty(raw, ['teacher', 'teacher_name', 'teacherName', 'jsmc'])
        var title = firstNonEmpty(raw, ['book_name', 'bookName', 'title', 'textbook_name', 'name'])
        var isbn = firstNonEmpty(raw, ['isbn', 'ISBN', 'book_isbn']) || keyParts.isbn
        var publisher = firstNonEmpty(raw, ['press_name', 'press', 'publisher', 'publishing_house'])
        var author = firstNonEmpty(raw, ['author', 'book_author'])
        var edition = firstNonEmpty(raw, ['book_version', 'edition', 'version'])
        var priceRaw =
          raw.original_price !== undefined
            ? raw.original_price
            : raw.price !== undefined
              ? raw.price
              : raw.unit_price !== undefined
                ? raw.unit_price
                : raw.book_price
        var cover = normalizeUrl(firstNonEmpty(raw, ['cover', 'cover_url', 'book_cover', 'img']))
        var pdf = normalizeUrl(firstNonEmpty(raw, ['chapter', 'chapter_url', 'sample_pdf', 'pdf']))
        var explicitMandatory =
          raw.mandatory === true ||
          raw.is_mandatory === 1 ||
          raw.is_mandatory === true ||
          raw.is_must === 1 ||
          raw.is_must === true ||
          raw.must_buy === 1 ||
          raw.must_buy === true

        entries.push({
          idx: i,
          used: false,
          cxgColKey: key,
          cxgBookId: bookId,
          cxgCourseId: courseId,
          cxgCourseBookId: courseBookId,
          courseName: courseName,
          courseType: courseType,
          teacher: teacher,
          title: title,
          isbn: isbn,
          publisher: publisher,
          author: author,
          edition: edition,
          estimatedPrice: parsePrice(priceRaw),
          officialCoverUrl: cover,
          samplePdfUrl: pdf,
          explicitMandatory: explicitMandatory,
        })
      }
    }

    function pickEntry(col, colIdx) {
      if (!entries.length) return null
      var cNormTitle = normalizeTitle(col.title)
      var cNormCourse = normalizeTitle(col.courseName)
      var cTeacher = cleanText(col.teacher)
      var candidates = []

      // 1) 按 book_id 精准匹配
      if (col.cxgBookId) {
        candidates = entries.filter(function (e) {
          return !e.used && e.cxgBookId === col.cxgBookId
        })
        if (candidates.length === 1) return candidates[0]
        if (candidates.length > 1) {
          var byCourse = candidates.find(function (e) {
            return cNormCourse && normalizeTitle(e.courseName) === cNormCourse
          })
          if (byCourse) return byCourse
          var byTeacher = candidates.find(function (e) {
            return cTeacher && cleanText(e.teacher) === cTeacher
          })
          if (byTeacher) return byTeacher
          return candidates[0]
        }
      }

      // 2) 按规范化书名 + 课程名匹配
      if (cNormTitle) {
        candidates = entries.filter(function (e) {
          return !e.used && normalizeTitle(e.title) === cNormTitle
        })
        if (candidates.length === 1) return candidates[0]
        if (candidates.length > 1) {
          var byCourse2 = candidates.find(function (e) {
            return cNormCourse && normalizeTitle(e.courseName) === cNormCourse
          })
          return byCourse2 || candidates[0]
        }
      }

      // 3) 数量一致时按列序兜底
      if (entries.length === matrix.columns.length && !entries[colIdx].used) {
        return entries[colIdx]
      }
      return null
    }

    for (var i = 0; i < matrix.columns.length; i++) {
      var col = matrix.columns[i]
      var matched = pickEntry(col, i)
      if (matched) {
        matched.used = true
        col.cxgColKey = matched.cxgColKey
        col.cxgBookId = col.cxgBookId || matched.cxgBookId
        col.cxgCourseId = matched.cxgCourseId
        col.cxgCourseBookId = matched.cxgCourseBookId
        col.courseName = matched.courseName || col.courseName
        col.courseType = normalizeCourseType(matched.courseType || col.courseType)
        col.teacher = matched.teacher || col.teacher
        col.title = matched.title || col.title
        col.isbn = matched.isbn || col.isbn
        col.publisher = matched.publisher || col.publisher
        col.author = matched.author || col.author
        col.edition = matched.edition || col.edition
        if (matched.estimatedPrice > 0) col.estimatedPrice = matched.estimatedPrice
        if (matched.officialCoverUrl) col.officialCoverUrl = matched.officialCoverUrl
        if (matched.samplePdfUrl) col.samplePdfUrl = matched.samplePdfUrl
        col.mandatory = Boolean(matched.explicitMandatory || col.domAllCheckedAndDisabled)
      } else {
        col.cxgColKey =
          'dom_' +
          (col.cxgBookId || String(i)) +
          '_' +
          (normalizeTitle(col.title).slice(0, 24) || 'col' + i)
        col.mandatory = Boolean(col.domAllCheckedAndDisabled)
      }
    }

    // 合并名单学号（DOM 顺序优先 + studentInfo 兜底）
    var rosterSids = []
    var seen = {}
    for (var s = 0; s < matrix.students.length; s++) {
      var sid = matrix.students[s].sid
      if (sid && !seen[sid]) {
        seen[sid] = true
        rosterSids.push(sid)
      }
    }
    if (indexData && indexData.studentInfo && typeof indexData.studentInfo === 'object') {
      var stKeys = Object.keys(indexData.studentInfo)
      for (var sk = 0; sk < stKeys.length; sk++) {
        var stObj = indexData.studentInfo[stKeys[sk]]
        if (!stObj || typeof stObj !== 'object') continue
        var apiSid = firstNonEmpty(stObj, ['student_no', 'studentNo', 'code', 'sid', 'sno', 'xh'])
        if (/^\d{9,14}$/.test(apiSid) && !seen[apiSid]) {
          seen[apiSid] = true
          rosterSids.push(apiSid)
        }
      }
    }
    matrix.rosterSids = rosterSids
    return matrix
  }

  function fetchBookDetailsForColumns(columns, onProgress) {
    var done = 0
    var total = columns.length
    return asyncPool(columns, 3, function (col) {
      if (!col.cxgBookId) {
        done++
        if (onProgress) onProgress(done, total)
        return null
      }
      return cxgPost('/student_side/book_selection/getBookDetails', {
        book_id: col.cxgBookId,
      })
        .then(function (detail) {
          if (detail && typeof detail === 'object') {
            var author = firstNonEmpty(detail, ['author', 'book_author'])
            var isbn = firstNonEmpty(detail, ['isbn', 'ISBN', 'book_isbn'])
            var publisher = firstNonEmpty(detail, [
              'press_name',
              'press',
              'publisher',
              'publishing_house',
            ])
            var edition = firstNonEmpty(detail, ['book_version', 'edition', 'version'])
            var cover = normalizeUrl(
              firstNonEmpty(detail, ['cover', 'cover_url', 'book_cover', 'img'])
            )
            var chapter = normalizeUrl(
              firstNonEmpty(detail, ['chapter', 'chapter_url', 'sample_pdf', 'pdf'])
            )
            var origPrice = parsePrice(
              detail.original_price !== undefined
                ? detail.original_price
                : detail.price !== undefined
                  ? detail.price
                  : detail.unit_price
            )
            if (author) col.author = author
            if (isbn) col.isbn = isbn
            if (publisher) col.publisher = publisher
            if (edition) col.edition = edition
            if (cover) col.officialCoverUrl = cover
            if (chapter) col.samplePdfUrl = chapter
            if (origPrice > 0) col.estimatedPrice = origPrice
          }
        })
        .catch(function () {
          // 单本详情失败不阻塞整体同步
        })
        .then(function () {
          done++
          if (onProgress) onProgress(done, total)
        })
    })
  }

  // =========================================================================
  // Part 3: 差异计算 & 页面勾选回填 + 校验
  // =========================================================================
  function matchFeiyueBooksToDom(feiyueBooks, domColumns) {
    var usedColIndices = {}
    var pairs = []
    var unmatchedFeiyueBooks = []

    for (var i = 0; i < feiyueBooks.length; i++) {
      var fb = feiyueBooks[i]
      var matchedCol = null

      // 1) cxgColKey 精确匹配
      if (fb.cxgColKey) {
        for (var c1 = 0; c1 < domColumns.length; c1++) {
          if (!usedColIndices[c1] && domColumns[c1].cxgColKey === fb.cxgColKey) {
            matchedCol = domColumns[c1]
            break
          }
        }
      }

      // 1.5) cxgCourseBookId 精确匹配
      if (!matchedCol && fb.cxgCourseBookId) {
        for (var c1b = 0; c1b < domColumns.length; c1b++) {
          if (!usedColIndices[c1b] && domColumns[c1b].cxgCourseBookId === fb.cxgCourseBookId) {
            matchedCol = domColumns[c1b]
            break
          }
        }
      }

      // 1.8) ISBN 匹配
      if (!matchedCol && fb.isbn) {
        var normFbIsbn = String(fb.isbn).replace(/[^0-9A-Za-z]/g, '').toUpperCase()
        if (normFbIsbn) {
          var isbnCands = domColumns.filter(function (col, idx) {
            return (
              !usedColIndices[idx] &&
              col.isbn &&
              String(col.isbn).replace(/[^0-9A-Za-z]/g, '').toUpperCase() === normFbIsbn
            )
          })
          if (isbnCands.length === 1) {
            matchedCol = isbnCands[0]
          } else if (isbnCands.length > 1) {
            var normCourseIsbn = normalizeTitle(fb.courseName)
            matchedCol =
              isbnCands.find(function (col) {
                return normCourseIsbn && normalizeTitle(col.courseName) === normCourseIsbn
              }) || isbnCands[0]
          }
        }
      }

      // 2) cxgBookId 兜底匹配
      if (!matchedCol && fb.cxgBookId) {
        var idCands = domColumns.filter(function (col, idx) {
          return !usedColIndices[idx] && col.cxgBookId === fb.cxgBookId
        })
        if (idCands.length === 1) {
          matchedCol = idCands[0]
        } else if (idCands.length > 1) {
          var normCourse = normalizeTitle(fb.courseName)
          matchedCol =
            idCands.find(function (col) {
              return normCourse && normalizeTitle(col.courseName) === normCourse
            }) || idCands[0]
        }
      }

      // 3) 规范化书名兜底匹配
      if (!matchedCol && fb.title) {
        var normTitle = normalizeTitle(fb.title)
        var titleCands = domColumns.filter(function (col, idx) {
          return !usedColIndices[idx] && normalizeTitle(col.title) === normTitle
        })
        if (titleCands.length === 1) {
          matchedCol = titleCands[0]
        } else if (titleCands.length > 1) {
          var normCourse2 = normalizeTitle(fb.courseName)
          matchedCol =
            titleCands.find(function (col) {
              return normCourse2 && normalizeTitle(col.courseName) === normCourse2
            }) || titleCands[0]
        }
      }

      if (matchedCol) {
        usedColIndices[matchedCol.colIndex] = true
        pairs.push({ feiyueBook: fb, domCol: matchedCol })
      } else {
        unmatchedFeiyueBooks.push(fb)
      }
    }

    var unmatchedDomCols = domColumns.filter(function (col) {
      return !usedColIndices[col.colIndex]
    })

    return {
      pairs: pairs,
      unmatchedFeiyueBooks: unmatchedFeiyueBooks,
      unmatchedDomCols: unmatchedDomCols,
    }
  }

  function computeDiff(payload, matrix, treatUnrespondedAsNone) {
    var colMatch = matchFeiyueBooksToDom(payload.books || [], matrix.columns || [])
    var domStudentsBySid = {}
    for (var i = 0; i < matrix.students.length; i++) {
      domStudentsBySid[matrix.students[i].sid] = matrix.students[i]
    }
    var feiyueStudentsBySid = {}
    var feiyueStudents = payload.students || []
    for (var j = 0; j < feiyueStudents.length; j++) {
      feiyueStudentsBySid[feiyueStudents[j].sid] = feiyueStudents[j]
    }

    var unrespondedList = []
    var unrespondedSet = {}
    var rawUnresp = payload.unrespondedSids || []
    for (var u = 0; u < rawUnresp.length; u++) {
      unrespondedSet[rawUnresp[u]] = true
    }
    for (var s = 0; s < feiyueStudents.length; s++) {
      var fs = feiyueStudents[s]
      if (!fs.responded || unrespondedSet[fs.sid]) {
        unrespondedList.push({
          sid: fs.sid,
          name: fs.name,
          inCxg: Boolean(domStudentsBySid[fs.sid]),
        })
      }
    }

    // 名单差异
    var feiyueNotInCxgWithBooks = []
    var feiyueNotInCxgNoBooks = []
    for (var f = 0; f < feiyueStudents.length; f++) {
      var st = feiyueStudents[f]
      if (!domStudentsBySid[st.sid]) {
        var bookCount = (st.bookIds || []).length
        var item = { sid: st.sid, name: st.name, bookCount: bookCount, responded: st.responded }
        if (bookCount > 0) feiyueNotInCxgWithBooks.push(item)
        else feiyueNotInCxgNoBooks.push(item)
      }
    }

    var cxgNotInFeiyue = []
    for (var d = 0; d < matrix.students.length; d++) {
      var dst = matrix.students[d]
      if (!feiyueStudentsBySid[dst.sid]) {
        cxgNotInFeiyue.push({ sid: dst.sid, name: dst.name })
      }
    }

    var adds = 0
    var removes = 0
    var unchanged = 0
    var skippedDisabled = 0
    var skippedUnresponded = 0
    var operations = [] // { sid, studentName, colIndex, bookTitle, targetChecked }
    var expectedCells = [] // { sid, studentName, colIndex, bookTitle, targetChecked }
    var bookSummaries = []

    for (var p = 0; p < colMatch.pairs.length; p++) {
      var pair = colMatch.pairs[p]
      var fb = pair.feiyueBook
      var col = pair.domCol
      var colAdds = 0
      var colRemoves = 0
      var colCurrentTotal = 0

      // 统计该列当前实际勾选中人数（含未填报及不在飞跃名单的同学）
      for (var ms = 0; ms < matrix.students.length; ms++) {
        var cellAll = col.cellsBySid[matrix.students[ms].sid]
        if (cellAll && cellAll.checked) colCurrentTotal++
      }

      for (var k = 0; k < feiyueStudents.length; k++) {
        var fstu = feiyueStudents[k]
        if (!domStudentsBySid[fstu.sid]) continue
        var cell = col.cellsBySid[fstu.sid]
        if (!cell || !cell.input) continue
        if (cell.disabled) {
          skippedDisabled++
          continue
        }
        if (!fstu.responded && !treatUnrespondedAsNone) {
          skippedUnresponded++
          continue
        }

        var wantsBook = false
        if (fstu.responded) {
          var idHit = Array.isArray(fstu.bookIds) && fstu.bookIds.indexOf(fb.id) >= 0
          var keyHit =
            Boolean(fb.cxgColKey) &&
            Array.isArray(fstu.cxgColKeys) &&
            fstu.cxgColKeys.indexOf(fb.cxgColKey) >= 0
          wantsBook = idHit || keyHit
        } else {
          // 未填报按不订处理（已开启开关）
          wantsBook = false
        }

        expectedCells.push({
          sid: fstu.sid,
          studentName: fstu.name,
          colIndex: col.colIndex,
          bookTitle: fb.title || col.title,
          targetChecked: wantsBook,
        })

        if (cell.checked === wantsBook) {
          unchanged++
        } else if (!cell.checked && wantsBook) {
          adds++
          colAdds++
          operations.push({
            sid: fstu.sid,
            studentName: fstu.name,
            colIndex: col.colIndex,
            bookTitle: fb.title || col.title,
            targetChecked: true,
          })
        } else {
          removes++
          colRemoves++
          operations.push({
            sid: fstu.sid,
            studentName: fstu.name,
            colIndex: col.colIndex,
            bookTitle: fb.title || col.title,
            targetChecked: false,
          })
        }
      }

      bookSummaries.push({
        colIndex: col.colIndex,
        bookId: fb.id,
        title: fb.title || col.title,
        courseName: fb.courseName || col.courseName,
        currentCount: colCurrentTotal,
        footerCount: col.footerCount,
        targetCount: colCurrentTotal + colAdds - colRemoves,
        adds: colAdds,
        removes: colRemoves,
      })
    }

    return {
      computedAt: new Date(),
      campaignId: payload.campaignId,
      campaignTitle: payload.title,
      stage: payload.stage,
      treatUnrespondedAsNone: treatUnrespondedAsNone,
      adds: adds,
      removes: removes,
      unchanged: unchanged,
      skippedDisabled: skippedDisabled,
      skippedUnresponded: skippedUnresponded,
      operations: operations,
      expectedCells: expectedCells,
      bookSummaries: bookSummaries,
      unrespondedList: unrespondedList,
      feiyueNotInCxgWithBooks: feiyueNotInCxgWithBooks,
      feiyueNotInCxgNoBooks: feiyueNotInCxgNoBooks,
      cxgNotInFeiyue: cxgNotInFeiyue,
      unmatchedFeiyueBooks: colMatch.unmatchedFeiyueBooks,
      unmatchedDomCols: colMatch.unmatchedDomCols,
    }
  }

  function triggerCheckboxClick(cell, targetChecked) {
    if (!cell || !cell.input || cell.disabled) return false
    if (cell.input.checked === targetChecked) return true
    // 优先触发原生 input.click()，让 Vue 3 / Element Plus 完整走响应式更新
    cell.input.click()
    if (cell.input.checked === targetChecked) return true
    if (cell.label) {
      cell.label.click()
    }
    return cell.input.checked === targetChecked
  }

  function applyDiffAndVerify(diff, onProgress) {
    // 按列分组执行，每列让出渲染帧保持界面流畅
    var opsByCol = {}
    var colOrder = []
    for (var i = 0; i < diff.operations.length; i++) {
      var op = diff.operations[i]
      if (!opsByCol[op.colIndex]) {
        opsByCol[op.colIndex] = []
        colOrder.push(op.colIndex)
      }
      opsByCol[op.colIndex].push(op)
    }

    var appliedCount = 0
    var chain = Promise.resolve()

    colOrder.forEach(function (colIdx, idxPos) {
      chain = chain.then(function () {
        if (onProgress) onProgress(idxPos + 1, colOrder.length)
        var liveMatrix = parseDomMatrix()
        var liveCol = liveMatrix.columns[colIdx]
        if (!liveCol) return
        var colOps = opsByCol[colIdx]
        for (var j = 0; j < colOps.length; j++) {
          var op = colOps[j]
          var cell = liveCol.cellsBySid[op.sid]
          if (!cell || cell.disabled) continue
          if (cell.input && cell.input.checked !== op.targetChecked) {
            triggerCheckboxClick(cell, op.targetChecked)
            appliedCount++
          }
        }
        return sleep(35)
      })
    })

    function runVerifyPass() {
      var verifyMatrix = parseDomMatrix()
      var cellMismatches = []
      for (var e = 0; e < diff.expectedCells.length; e++) {
        var exp = diff.expectedCells[e]
        var vCol = verifyMatrix.columns[exp.colIndex]
        var vCell = vCol ? vCol.cellsBySid[exp.sid] : null
        if (!vCell || vCell.disabled) continue
        if (vCell.checked !== exp.targetChecked) {
          cellMismatches.push({
            sid: exp.sid,
            studentName: exp.studentName,
            colIndex: exp.colIndex,
            bookTitle: exp.bookTitle,
            expected: exp.targetChecked,
            actual: vCell.checked,
          })
        }
      }

      var footerMismatches = []
      for (var b = 0; b < diff.bookSummaries.length; b++) {
        var bs = diff.bookSummaries[b]
        var liveCol2 = verifyMatrix.columns[bs.colIndex]
        if (!liveCol2) continue
        var actualDomCount = liveCol2.checkedCount
        var liveFooter = liveCol2.footerCount
        if (
          actualDomCount !== bs.targetCount ||
          (liveFooter !== null && liveFooter !== actualDomCount)
        ) {
          footerMismatches.push({
            bookTitle: bs.title,
            expectedCount: bs.targetCount,
            actualDomCount: actualDomCount,
            footerCount: liveFooter,
          })
        }
      }

      return {
        appliedCount: appliedCount,
        cellMismatches: cellMismatches,
        footerMismatches: footerMismatches,
        ok: cellMismatches.length === 0 && footerMismatches.length === 0,
      }
    }

    return chain
      .then(function () {
        // 等待 Vue 3 刷新全部单元格状态与底部「预定统计（本）」
        return sleep(350)
      })
      .then(function () {
        var firstCheck = runVerifyPass()
        if (firstCheck.ok || firstCheck.cellMismatches.length === 0) {
          return firstCheck
        }
        // 幂等补偿：仅对首次漏触发的单元格做 1 次定向重试
        var retryMatrix = parseDomMatrix()
        for (var r = 0; r < firstCheck.cellMismatches.length; r++) {
          var mm = firstCheck.cellMismatches[r]
          var rCol = retryMatrix.columns[mm.colIndex]
          var rCell = rCol ? rCol.cellsBySid[mm.sid] : null
          if (rCell && !rCell.disabled && rCell.input && rCell.input.checked !== mm.expected) {
            triggerCheckboxClick(rCell, mm.expected)
            appliedCount++
          }
        }
        return sleep(350).then(runVerifyPass)
      })
  }

  // =========================================================================
  // Part 4: 样式与 Notion 风格悬浮抽屉 UI
  // =========================================================================
  function injectStyles() {
    if (document.getElementById('fy-cxg-styles')) return
    var css = [
      '@keyframes fy-cxg-spin{to{transform:rotate(360deg)}}',
      '.fy-cxg-root,.fy-cxg-root *{box-sizing:border-box;font-family:"Inter Tight","PingFang SC",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}',
      '.fy-cxg-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-variant-numeric:tabular-nums}',
      '#fy-cxg-fab{position:fixed;right:24px;bottom:76px;z-index:2147483640;display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border-radius:999px;background:' +
        C.bg +
        ';color:' +
        C.text +
        ';border:1px solid ' +
        C.borderStrong +
        ';font-size:14px;font-weight:600;line-height:1.2;cursor:pointer;box-shadow:0 6px 22px rgba(15,15,15,.12),0 1px 4px rgba(15,15,15,.08);transition:background .15s ease,transform .12s ease,border-color .15s ease}',
      '#fy-cxg-fab:hover{background:' + C.bgSubtle + ';transform:translateY(-1px)}',
      '#fy-cxg-fab:active{transform:translateY(0)}',
      '.fy-cxg-dot{width:8px;height:8px;border-radius:50%;flex:none}',
      '.fy-cxg-dot.ok{background:' + C.green + '}',
      '.fy-cxg-dot.warn{background:' + C.amber + '}',
      '#fy-cxg-drawer{position:fixed;right:24px;bottom:126px;z-index:2147483641;width:380px;max-width:calc(100vw - 32px);max-height:calc(100vh - 152px);display:none;flex-direction:column;background:' +
        C.bg +
        ';color:' +
        C.text +
        ';border:1px solid ' +
        C.borderStrong +
        ';border-radius:10px;box-shadow:0 16px 48px rgba(15,15,15,.16),0 2px 8px rgba(15,15,15,.08);overflow:hidden}',
      '#fy-cxg-drawer.open{display:flex}',
      '.fy-cxg-hd{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid ' +
        C.border +
        ';background:' +
        C.bg +
        ';flex:none}',
      '.fy-cxg-hd-title{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;color:' +
        C.text +
        '}',
      '.fy-cxg-ver{font-size:11px;font-weight:500;color:' +
        C.muted +
        ';background:' +
        C.bgSubtle +
        ';border:1px solid ' +
        C.border +
        ';border-radius:4px;padding:1px 6px}',
      '.fy-cxg-close{width:26px;height:26px;border-radius:6px;border:none;background:transparent;color:' +
        C.muted +
        ';font-size:18px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}',
      '.fy-cxg-close:hover{background:' + C.bgSubtle + ';color:' + C.text + '}',
      '.fy-cxg-body{padding:10px 14px 12px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:0;font-size:13px;line-height:1.5}',
      '.fy-cxg-card{border:1px solid ' +
        C.border +
        ';border-radius:8px;padding:8px 10px;background:' +
        C.bg +
        '}',
      '.fy-cxg-card.subtle{background:' + C.bgSubtle + ';margin-bottom:4px}',
      '.fy-cxg-step{padding:11px 0;border-bottom:1px solid ' + C.border + '}',
      '.fy-cxg-step:last-child{border-bottom:none;padding-bottom:2px}',
      '.fy-cxg-step-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}',
      '.fy-cxg-step-label{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;color:' +
        C.text +
        '}',
      '.fy-cxg-step-num{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:999px;background:' +
        C.bgSubtle +
        ';border:1px solid ' +
        C.borderStrong +
        ';font-size:11px;font-weight:600;color:' +
        C.muted +
        '}',
      '.fy-cxg-step-hint{font-size:11.5px;color:' + C.muted + ';white-space:nowrap}',
      '.fy-cxg-sync-box{margin-top:8px;padding:8px 10px;border-radius:6px;background:' +
        C.greenBg +
        ';border:1px solid ' +
        C.greenBorder +
        ';display:flex;flex-direction:column;gap:3px}',
      '.fy-cxg-sync-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px;font-weight:600;color:' +
        C.green +
        '}',
      '.fy-cxg-sync-sub{font-size:11.5px;color:' +
        C.muted +
        ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.fy-cxg-conn{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}',
      '.fy-cxg-conn-left{display:flex;align-items:center;gap:7px;min-width:0}',
      '.fy-cxg-conn-host{color:' +
        C.text +
        ';font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.fy-cxg-link{color:' +
        C.green +
        ';text-decoration:none;font-weight:500;font-size:12px;white-space:nowrap}',
      '.fy-cxg-link:hover{text-decoration:underline}',
      '.fy-cxg-sec-title{font-size:12px;font-weight:600;color:' +
        C.muted +
        ';margin-bottom:8px;display:flex;align-items:center;justify-content:space-between}',
      '.fy-cxg-btn{width:100%;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:8px 12px;border-radius:6px;border:1px solid ' +
        C.borderStrong +
        ';background:' +
        C.bg +
        ';color:' +
        C.text +
        ';font-size:13px;font-weight:600;cursor:pointer;transition:background .14s ease,border-color .14s ease,opacity .14s ease}',
      '.fy-cxg-btn:hover:not(:disabled){background:' + C.bgSubtle + '}',
      '.fy-cxg-btn:disabled{opacity:.55;cursor:not-allowed}',
      '.fy-cxg-btn.primary{background:' +
        C.green +
        ';border-color:' +
        C.green +
        ';color:#ffffff}',
      '.fy-cxg-btn.primary:hover:not(:disabled){background:#0c685b;border-color:#0c685b}',
      '.fy-cxg-btn.primary:disabled{background:' +
        C.bgSubtle +
        ';border-color:' +
        C.border +
        ';color:' +
        C.muted +
        ';opacity:1}',
      '.fy-cxg-btn.sm{width:auto;padding:4px 9px;font-size:12px;font-weight:500}',
      '.fy-cxg-select{width:100%;padding:6px 8px;border-radius:6px;border:1px solid ' +
        C.borderStrong +
        ';background:' +
        C.bg +
        ';color:' +
        C.text +
        ';font-size:12px;margin-bottom:8px;outline:none}',
      '.fy-cxg-select:focus{border-color:' + C.green + '}',
      '.fy-cxg-spin{display:inline-block;width:13px;height:13px;border:2px solid currentColor;border-top-color:transparent;border-radius:50%;animation:fy-cxg-spin .7s linear infinite}',
      '.fy-cxg-banner{padding:8px 10px;border-radius:6px;font-size:12px;line-height:1.5;border:1px solid ' +
        C.border +
        ';background:' +
        C.bgSubtle +
        ';color:' +
        C.text +
        '}',
      '.fy-cxg-banner.ok{background:' +
        C.greenBg +
        ';border-color:' +
        C.greenBorder +
        ';color:' +
        C.green +
        '}',
      '.fy-cxg-banner.err{background:' +
        C.redBg +
        ';border-color:' +
        C.redBorder +
        ';color:' +
        C.red +
        '}',
      '.fy-cxg-banner.warn{background:' +
        C.amberBg +
        ';border-color:' +
        C.amberBorder +
        ';color:' +
        C.amber +
        '}',
      '.fy-cxg-badges{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}',
      '.fy-cxg-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid transparent}',
      '.fy-cxg-badge.add{background:' +
        C.greenBg +
        ';border-color:' +
        C.greenBorder +
        ';color:' +
        C.green +
        '}',
      '.fy-cxg-badge.rem{background:' +
        C.redBg +
        ';border-color:' +
        C.redBorder +
        ';color:' +
        C.red +
        '}',
      '.fy-cxg-badge.eq{background:' +
        C.bgSubtle +
        ';border-color:' +
        C.border +
        ';color:' +
        C.muted +
        '}',
      '.fy-cxg-table-wrap{max-height:170px;overflow-y:auto;border:1px solid ' +
        C.border +
        ';border-radius:6px;margin-bottom:8px}',
      '.fy-cxg-table{width:100%;border-collapse:collapse;font-size:12px}',
      '.fy-cxg-table th,.fy-cxg-table td{padding:5px 8px;border-bottom:1px solid ' +
        C.border +
        ';text-align:left;vertical-align:middle}',
      '.fy-cxg-table tr:last-child td{border-bottom:none}',
      '.fy-cxg-table th{background:' +
        C.bgSubtle +
        ';color:' +
        C.muted +
        ';font-weight:600;position:sticky;top:0}',
      '.fy-cxg-table td.num,.fy-cxg-table th.num{text-align:right;white-space:nowrap}',
      '.fy-cxg-book-name{max-width:210px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.fy-cxg-changed{color:' + C.green + ';font-weight:600}',
      '.fy-cxg-warn-box{border:1px solid ' +
        C.amberBorder +
        ';background:' +
        C.amberBg +
        ';border-radius:6px;padding:8px 10px;margin-top:6px;font-size:12px;color:' +
        C.text +
        '}',
      '.fy-cxg-warn-box.danger{border-color:' + C.redBorder + ';background:' + C.redBg + '}',
      '.fy-cxg-warn-hd{font-weight:600;color:' + C.amber + ';margin-bottom:4px}',
      '.fy-cxg-warn-box.danger .fy-cxg-warn-hd{color:' + C.red + '}',
      '.fy-cxg-chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;max-height:92px;overflow-y:auto}',
      '.fy-cxg-chip{background:' +
        C.bg +
        ';border:1px solid ' +
        C.borderStrong +
        ';border-radius:4px;padding:1px 6px;font-size:11px;color:' +
        C.text +
        '}',
      '.fy-cxg-check-row{display:flex;align-items:center;gap:6px;margin-top:6px;font-size:12px;color:' +
        C.text +
        ';cursor:pointer;user-select:none}',
      '.fy-cxg-ft{padding:8px 14px;border-top:1px solid ' +
        C.border +
        ';background:' +
        C.bgSubtle +
        ';font-size:11.5px;color:' +
        C.muted +
        ';line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none}',
    ].join('\n')

    var style = document.createElement('style')
    style.id = 'fy-cxg-styles'
    style.textContent = css
    ;(document.head || document.documentElement).appendChild(style)
  }

  var SVG_BOOK =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>'

  // —— 状态 ——
  var state = {
    open: false,
    busy: '', // '' | 'sync' | 'diff' | 'apply'
    progressText: '',
    campaigns: [],
    selectedCampaignId: '',
    syncResult: null, // { ok, text, detailUrl }
    lastPayload: null,
    lastIndexData: null,
    treatUnrespondedAsNone: false,
    diff: null,
    diffError: '',
    applyResult: null, // { ok, text, details }
  }

  var rootEl = null
  var fabEl = null
  var fabDotEl = null
  var drawerEl = null
  var bodyEl = null

  function getTextbooksPageUrl() {
    var auth = getFeiyueAuth()
    return auth.origin + '/class?tab=textbooks'
  }

  function updateFabDot() {
    if (!fabDotEl) return
    var auth = getFeiyueAuth()
    fabDotEl.className = 'fy-cxg-dot ' + (auth.token ? 'ok' : 'warn')
  }

  function recomputeDiffFromCache() {
    if (!state.lastPayload) return
    try {
      var matrix = parseDomMatrix()
      if (state.lastIndexData) {
        enrichColumnsWithOrderInfo(matrix, state.lastIndexData)
      }
      state.diff = computeDiff(state.lastPayload, matrix, state.treatUnrespondedAsNone)
      state.diffError = ''
      state.applyResult = null
    } catch (e) {
      state.diffError = e && e.message ? e.message : String(e)
    }
    renderDrawerBody()
  }

  // —— Action 1: 同步书单到飞跃 ——
  function handleSyncCatalog() {
    if (state.busy) return
    state.busy = 'sync'
    state.progressText = '正在读取页面书单与名单…'
    state.syncResult = null
    renderDrawerBody()

    var cxgAuth = getCxgAuth()
    var matrix
    try {
      matrix = parseDomMatrix()
    } catch (e) {
      state.busy = ''
      state.progressText = ''
      state.syncResult = { ok: false, text: e && e.message ? e.message : String(e) }
      renderDrawerBody()
      return
    }

    cxgPost('/student_side/book_selection/index', {})
      .then(function (indexData) {
        if (indexData) state.lastIndexData = indexData
        enrichColumnsWithOrderInfo(matrix, indexData)
        state.progressText = '正在抓取教材封面与详单（0/' + matrix.columns.length + '）…'
        renderDrawerBody()
        return fetchBookDetailsForColumns(matrix.columns, function (done, total) {
          state.progressText = '正在抓取教材封面与详单（' + done + '/' + total + '）…'
          renderDrawerBody()
        })
      })
      .then(function () {
        var booksPayload = matrix.columns.map(function (col, idx) {
          return {
            cxgColKey: truncate(col.cxgColKey || 'col_' + idx, 128),
            cxgBookId: col.cxgBookId ? truncate(col.cxgBookId, 32) : null,
            cxgCourseId: col.cxgCourseId ? truncate(col.cxgCourseId, 32) : null,
            cxgCourseBookId: col.cxgCourseBookId ? truncate(col.cxgCourseBookId, 32) : null,
            courseName: truncate(col.courseName || '未命名课程', 160),
            courseType: normalizeCourseType(col.courseType),
            teacher: truncate(col.teacher || '', 80),
            title: truncate(col.title || col.courseName || '未命名教材', 200),
            isbn: truncate(col.isbn || '', 40),
            publisher: truncate(col.publisher || '', 120),
            author: truncate(col.author || '', 120),
            edition: truncate(col.edition || '', 64),
            officialCoverUrl: col.officialCoverUrl,
            samplePdfUrl: col.samplePdfUrl,
            estimatedPrice: parsePrice(col.estimatedPrice),
            mandatory: Boolean(col.mandatory),
          }
        })

        if (!booksPayload.length) {
          throw new Error('未读取到任何教材列，无法同步')
        }

        var body = {
          cxgAccount: cxgAuth.username ? truncate(cxgAuth.username, 64) : null,
          cxgRosterSids: matrix.rosterSids || [],
          books: booksPayload,
        }
        var targetCampaignId = state.selectedCampaignId || loadSavedCampaignId(cxgAuth)
        if (targetCampaignId) {
          body.campaignId = targetCampaignId
        }
        if (cxgAuth.className) {
          body.title = truncate(cxgAuth.className + ' 教材征订', 160)
        }

        state.progressText = '正在上传至飞跃…'
        renderDrawerBody()
        return feiyueApi('POST', '/classes/me/textbooks/sync-cxg', body).catch(function (err) {
          // 若本地缓存的 campaignId 已被删除，自动去掉 campaignId 交由后端幂等匹配
          if (body.campaignId && err && err.status === 404) {
            delete body.campaignId
            state.selectedCampaignId = ''
            return feiyueApi('POST', '/classes/me/textbooks/sync-cxg', body)
          }
          throw err
        })
      })
      .then(function (detail) {
        var bookCount = detail && Array.isArray(detail.books) ? detail.books.length : matrix.columns.length
        var rosterCount =
          detail && typeof detail.cxgRosterCount === 'number' && detail.cxgRosterCount > 0
            ? detail.cxgRosterCount
            : (matrix.rosterSids || []).length
        if (detail && detail.id) {
          state.selectedCampaignId = detail.id
          saveCampaignId(cxgAuth, detail.id)
        }
        state.syncResult = {
          ok: true,
          summary: '已同步 ' + bookCount + ' 本教材 · ' + rosterCount + ' 人',
          subtitle: detail && detail.title ? detail.title : '当前批次',
          text: '',
          detailUrl: getTextbooksPageUrl(),
        }
      })
      .catch(function (e) {
        state.syncResult = {
          ok: false,
          text: e && e.message ? e.message : String(e),
        }
      })
      .then(function () {
        state.busy = ''
        state.progressText = ''
        renderDrawerBody()
      })
  }

  // —— Action 2: 拉取意愿 & 差异校验 ——
  function fetchPayloadAndDiff(campaignIdOverride) {
    if (state.busy) return
    state.busy = 'diff'
    state.progressText = '正在从飞跃拉取征订批次…'
    state.diffError = ''
    state.applyResult = null
    renderDrawerBody()

    var matrix
    try {
      matrix = parseDomMatrix()
    } catch (e) {
      state.busy = ''
      state.progressText = ''
      state.diffError = e && e.message ? e.message : String(e)
      renderDrawerBody()
      return
    }

    var indexPromise = state.lastIndexData
      ? Promise.resolve(state.lastIndexData)
      : cxgPost('/student_side/book_selection/index', {}).then(function (d) {
          if (d) state.lastIndexData = d
          return d
        })

    var campaignsPromise = feiyueApi('GET', '/classes/me/textbooks')

    Promise.all([campaignsPromise, indexPromise])
      .then(function (arr) {
        var listRes = arr[0]
        var indexData = arr[1]
        if (indexData) enrichColumnsWithOrderInfo(matrix, indexData)

        if (!listRes || !listRes.canManage) {
          throw new Error('当前飞跃账号不是班委/管理员，无法拉取全班意愿数据')
        }
        var items = Array.isArray(listRes.items) ? listRes.items : []
        state.campaigns = items
        if (!items.length) {
          throw new Error('飞跃中还没有教材征订批次，请先点击「1. 同步书单到飞跃」')
        }

        var cxgAuthNow = getCxgAuth()
        var chosenId = campaignIdOverride || state.selectedCampaignId || loadSavedCampaignId(cxgAuthNow)
        var exists = items.some(function (it) {
          return it.id === chosenId
        })
        if (!exists) {
          var active = items.find(function (it) {
            return it.stage !== 'archived'
          })
          chosenId = (active || items[0]).id
        }
        state.selectedCampaignId = chosenId
        saveCampaignId(cxgAuthNow, chosenId)

        state.progressText = '正在拉取全班勾选矩阵…'
        renderDrawerBody()
        return feiyueApi('GET', '/classes/me/textbooks/' + encodeURIComponent(chosenId) + '/cxg-sync-payload')
      })
      .then(function (payload) {
        state.lastPayload = payload
        // 重新读取最新 DOM 状态计算差异
        var freshMatrix = parseDomMatrix()
        if (state.lastIndexData) {
          enrichColumnsWithOrderInfo(freshMatrix, state.lastIndexData)
        }
        state.diff = computeDiff(payload, freshMatrix, state.treatUnrespondedAsNone)
      })
      .catch(function (e) {
        state.diffError = e && e.message ? e.message : String(e)
      })
      .then(function () {
        state.busy = ''
        state.progressText = ''
        renderDrawerBody()
      })
  }

  // —— Action 3: 一键更新页面勾选（幂等：执行前实时重算 DOM 差异） ——
  function handleApplyDiff() {
    if (state.busy || !state.diff) return
    state.busy = 'apply'
    state.progressText = '正在比对当前页面勾选…'
    state.applyResult = null
    renderDrawerBody()

    var currentDiff = state.diff
    if (state.lastPayload) {
      try {
        var preMatrix = parseDomMatrix()
        if (state.lastIndexData) {
          enrichColumnsWithOrderInfo(preMatrix, state.lastIndexData)
        }
        currentDiff = computeDiff(state.lastPayload, preMatrix, state.treatUnrespondedAsNone)
        state.diff = currentDiff
      } catch (_) {
        // fall back to cached diff
      }
    }

    applyDiffAndVerify(currentDiff, function (doneCol, totalCols) {
      state.progressText = '正在更新页面勾选（第 ' + doneCol + '/' + totalCols + ' 列）…'
      renderDrawerBody()
    })
      .then(function (res) {
        // 用更新后的最新 DOM 重算 Diff 以刷新计数展示
        if (state.lastPayload) {
          try {
            var postMatrix = parseDomMatrix()
            if (state.lastIndexData) {
              enrichColumnsWithOrderInfo(postMatrix, state.lastIndexData)
            }
            state.diff = computeDiff(state.lastPayload, postMatrix, state.treatUnrespondedAsNone)
          } catch (_) {
            // keep existing diff
          }
        }

        if (res.ok) {
          state.applyResult = {
            ok: true,
            text:
              res.appliedCount > 0
                ? '已更新 ' +
                  res.appliedCount +
                  ' 处勾选并校验通过，与飞跃完全一致。请人工核对后点击页面右下角「订单提交」。'
                : '校验通过：页面勾选已与飞跃完全一致（0 处变更）。请人工核对后点击页面右下角「订单提交」。',
            details: [],
          }
        } else {
          var detailLines = []
          for (var i = 0; i < res.cellMismatches.length; i++) {
            var cm = res.cellMismatches[i]
            detailLines.push(
              cm.studentName +
                '(' +
                cm.sid +
                ')《' +
                cm.bookTitle +
                '》期望' +
                (cm.expected ? '勾选' : '取消') +
                '，实际' +
                (cm.actual ? '勾选' : '未勾')
            )
          }
          for (var j = 0; j < res.footerMismatches.length; j++) {
            var fm = res.footerMismatches[j]
            detailLines.push(
              '《' +
                fm.bookTitle +
                '》统计不一致：期望 ' +
                fm.expectedCount +
                '，DOM ' +
                fm.actualDomCount +
                '，页脚 ' +
                (fm.footerCount === null ? '无' : fm.footerCount)
            )
          }
          state.applyResult = {
            ok: false,
            text:
              '更新后复核发现 ' +
              (res.cellMismatches.length + res.footerMismatches.length) +
              ' 处不一致，请重新拉取差异校验或手动核对：',
            details: detailLines,
          }
        }
      })
      .catch(function (e) {
        state.applyResult = {
          ok: false,
          text: '更新勾选失败：' + (e && e.message ? e.message : String(e)),
          details: [],
        }
      })
      .then(function () {
        state.busy = ''
        state.progressText = ''
        renderDrawerBody()
      })
  }

  // —— 渲染抽屉内容 ——
  function renderDrawerBody() {
    if (!bodyEl) return
    updateFabDot()
    bodyEl.textContent = ''

    var auth = getFeiyueAuth()
    var onDashboard = isDashboardPage()

    // 1. 连接状态卡片
    if (auth.token) {
      var hostDisplay = auth.origin.replace(/^https?:\/\//, '')
      bodyEl.appendChild(
        el('div', { className: 'fy-cxg-card subtle' }, [
          el('div', { className: 'fy-cxg-conn' }, [
            el('div', { className: 'fy-cxg-conn-left' }, [
              el('span', { className: 'fy-cxg-dot ok' }),
              el('span', { className: 'fy-cxg-conn-host', text: '已连接 ' + hostDisplay }),
            ]),
            el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flex: 'none' } }, [
              el('a', {
                className: 'fy-cxg-link',
                href: getTextbooksPageUrl(),
                target: '_blank',
                rel: 'noopener noreferrer',
                text: '打开飞跃 ↗',
              }),
              el('button', {
                type: 'button',
                className: 'fy-cxg-btn sm',
                text: '刷新',
                onClick: function () {
                  renderDrawerBody()
                },
              }),
            ]),
          ]),
        ])
      )
    } else {
      bodyEl.appendChild(
        el('div', { className: 'fy-cxg-banner warn' }, [
          el('div', {
            style: { fontWeight: '600', marginBottom: '6px' },
            text: '请先打开飞跃并登录班委账号',
          }),
          el('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, [
            el('a', {
              className: 'fy-cxg-btn sm primary',
              href: DEFAULT_FEIYUE_ORIGIN + '/class?tab=textbooks',
              target: '_blank',
              rel: 'noopener noreferrer',
              style: { textDecoration: 'none' },
              text: '打开飞跃登录 ↗',
            }),
            el('button', {
              type: 'button',
              className: 'fy-cxg-btn sm',
              text: '我已登录，刷新',
              onClick: function () {
                renderDrawerBody()
              },
            }),
          ]),
        ])
      )
    }

    if (!onDashboard) {
      bodyEl.appendChild(
        el('div', {
          className: 'fy-cxg-banner warn',
          text: '当前页面不是畅想谷征订矩阵页（#/dashboard），请进入教材征订主页后再执行同步或校验。',
        })
      )
    }

    // 2. Action 1: 同步书单到飞跃
    var step1Children = [
      el('div', { className: 'fy-cxg-step-hd' }, [
        el('div', { className: 'fy-cxg-step-label' }, [
          el('span', { className: 'fy-cxg-step-num fy-cxg-mono', text: '1' }),
          el('span', { text: '同步书单' }),
        ]),
        el('span', { className: 'fy-cxg-step-hint', text: '书目 · 封面 · 名单' }),
      ]),
      el(
        'button',
        {
          type: 'button',
          className: 'fy-cxg-btn',
          disabled: Boolean(state.busy) || !auth.token || !onDashboard,
          onClick: handleSyncCatalog,
        },
        state.busy === 'sync'
          ? [el('span', { className: 'fy-cxg-spin' }), el('span', { text: state.progressText || '同步中…' })]
          : [el('span', { text: '同步书单到飞跃' })]
      ),
    ]

    if (state.syncResult) {
      if (state.syncResult.ok) {
        step1Children.push(
          el('div', { className: 'fy-cxg-sync-box' }, [
            el('div', { className: 'fy-cxg-sync-top' }, [
              el('span', { text: '✓ ' + (state.syncResult.summary || '同步成功') }),
              state.syncResult.detailUrl
                ? el('a', {
                    className: 'fy-cxg-link',
                    href: state.syncResult.detailUrl,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                    text: '前往飞跃 ↗',
                  })
                : null,
            ]),
            state.syncResult.subtitle
              ? el('div', { className: 'fy-cxg-sync-sub', text: state.syncResult.subtitle })
              : null,
          ])
        )
      } else {
        step1Children.push(
          el('div', {
            className: 'fy-cxg-banner err',
            style: { marginTop: '8px' },
            text: state.syncResult.text,
          })
        )
      }
    }
    bodyEl.appendChild(el('div', { className: 'fy-cxg-step' }, step1Children))

    // 3. Action 2: 拉取意愿 & 差异校验
    var step2Children = [
      el('div', { className: 'fy-cxg-step-hd' }, [
        el('div', { className: 'fy-cxg-step-label' }, [
          el('span', { className: 'fy-cxg-step-num fy-cxg-mono', text: '2' }),
          el('span', { text: '差异校验' }),
        ]),
        el('span', { className: 'fy-cxg-step-hint', text: '对比飞跃意愿' }),
      ]),
    ]

    if (state.campaigns.length > 1) {
      var selectEl = el(
        'select',
        {
          className: 'fy-cxg-select',
          disabled: Boolean(state.busy),
          onChange: function (e) {
            var nextId = e.target.value
            state.selectedCampaignId = nextId
            fetchPayloadAndDiff(nextId)
          },
        },
        state.campaigns.map(function (c) {
          var stageLabel = STAGE_LABELS[c.stage] || c.stage
          var opt = el('option', {
            value: c.id,
            text: c.title + '（' + stageLabel + ' · ' + c.respondedCount + '/' + c.memberCount + '人）',
          })
          if (c.id === state.selectedCampaignId) opt.selected = true
          return opt
        })
      )
      step2Children.push(selectEl)
    }

    step2Children.push(
      el(
        'button',
        {
          type: 'button',
          className: 'fy-cxg-btn',
          disabled: Boolean(state.busy) || !auth.token || !onDashboard,
          onClick: function () {
            fetchPayloadAndDiff()
          },
        },
        state.busy === 'diff'
          ? [el('span', { className: 'fy-cxg-spin' }), el('span', { text: state.progressText || '拉取中…' })]
          : [el('span', { text: '拉取意愿并校验' })]
      )
    )

    if (state.diffError) {
      step2Children.push(
        el('div', {
          className: 'fy-cxg-banner err',
          style: { marginTop: '8px' },
          text: state.diffError,
        })
      )
    }

    if (state.diff) {
      var d = state.diff
      var reportBox = el('div', { style: { marginTop: '10px' } })

      // 批次信息 + 汇总徽章
      reportBox.appendChild(
        el('div', {
          style: { fontSize: '12px', color: C.muted, marginBottom: '6px' },
          text:
            '当前批次：' +
            d.campaignTitle +
            '（' +
            (STAGE_LABELS[d.stage] || d.stage) +
            '）',
        })
      )

      reportBox.appendChild(
        el('div', { className: 'fy-cxg-badges fy-cxg-mono' }, [
          el('span', { className: 'fy-cxg-badge add', text: '待新增 +' + d.adds }),
          el('span', { className: 'fy-cxg-badge rem', text: '待取消 -' + d.removes }),
          el('span', { className: 'fy-cxg-badge eq', text: '已一致 ' + d.unchanged }),
        ])
      )

      // 逐书本数变化表
      if (d.bookSummaries.length > 0) {
        var tbody = el(
          'tbody',
          null,
          d.bookSummaries.map(function (bs) {
            var changed = bs.currentCount !== bs.targetCount
            return el('tr', null, [
              el('td', null, [
                el('div', {
                  className: 'fy-cxg-book-name',
                  title: bs.title + (bs.courseName ? ' · ' + bs.courseName : ''),
                  text: bs.title,
                }),
              ]),
              el('td', {
                className: 'num fy-cxg-mono' + (changed ? ' fy-cxg-changed' : ''),
                text: bs.currentCount + ' → ' + bs.targetCount,
              }),
            ])
          })
        )
        reportBox.appendChild(
          el('div', { className: 'fy-cxg-table-wrap' }, [
            el('table', { className: 'fy-cxg-table' }, [
              el('thead', null, [
                el('tr', null, [
                  el('th', { text: '书名' }),
                  el('th', { className: 'num', text: '当前 → 目标' }),
                ]),
              ]),
              tbody,
            ]),
          ])
        )
      }

      // 告警 1：飞跃未填报同学
      if (d.unrespondedList.length > 0) {
        var policyHint = d.treatUnrespondedAsNone
          ? '已开启「未填报按不订处理」：未填报同学将被取消勾选。'
          : '默认跳过未填报同学（保留畅想谷原有勾选，不会误清空）。'
        reportBox.appendChild(
          el('div', { className: 'fy-cxg-warn-box' }, [
            el('div', {
              className: 'fy-cxg-warn-hd',
              text: '飞跃未填报同学（' + d.unrespondedList.length + ' 人）',
            }),
            el('div', { style: { color: C.muted, fontSize: '11px' }, text: policyHint }),
            el(
              'div',
              { className: 'fy-cxg-chips' },
              d.unrespondedList.map(function (st) {
                return el('span', {
                  className: 'fy-cxg-chip',
                  title: st.sid,
                  text: st.name,
                })
              })
            ),
            el('label', { className: 'fy-cxg-check-row' }, [
              el('input', {
                type: 'checkbox',
                checked: state.treatUnrespondedAsNone,
                disabled: Boolean(state.busy),
                onChange: function (e) {
                  state.treatUnrespondedAsNone = Boolean(e.target.checked)
                  recomputeDiffFromCache()
                },
              }),
              el('span', { text: '未填报按不订处理' }),
            ]),
          ])
        )
      }

      // 告警 2：名单差异
      if (d.feiyueNotInCxgWithBooks.length > 0) {
        reportBox.appendChild(
          el('div', { className: 'fy-cxg-warn-box danger' }, [
            el('div', {
              className: 'fy-cxg-warn-hd',
              text:
                '名单差异 · 飞跃已订书但畅想谷表中无此人（' +
                d.feiyueNotInCxgWithBooks.length +
                ' 人）',
            }),
            el('div', {
              style: { color: C.muted, fontSize: '11px' },
              text: '多见于补选/转专业同学，请单独核实或在畅想谷联系教务补录名单：',
            }),
            el(
              'div',
              { className: 'fy-cxg-chips' },
              d.feiyueNotInCxgWithBooks.map(function (st) {
                return el('span', {
                  className: 'fy-cxg-chip',
                  text: st.name + ' (' + st.sid + ' · ' + st.bookCount + '本)',
                })
              })
            ),
          ])
        )
      }

      if (d.cxgNotInFeiyue.length > 0) {
        reportBox.appendChild(
          el('div', { className: 'fy-cxg-warn-box' }, [
            el('div', {
              className: 'fy-cxg-warn-hd',
              text:
                '名单差异 · 畅想谷表中有但飞跃班级名单中无此人（' +
                d.cxgNotInFeiyue.length +
                ' 人，已跳过）',
            }),
            el(
              'div',
              { className: 'fy-cxg-chips' },
              d.cxgNotInFeiyue.map(function (st) {
                return el('span', {
                  className: 'fy-cxg-chip',
                  text: st.name + ' (' + st.sid + ')',
                })
              })
            ),
          ])
        )
      }

      if (d.unmatchedFeiyueBooks.length > 0) {
        reportBox.appendChild(
          el('div', { className: 'fy-cxg-warn-box' }, [
            el('div', {
              className: 'fy-cxg-warn-hd',
              text: '未在页面匹配到的飞跃教材（' + d.unmatchedFeiyueBooks.length + ' 本）',
            }),
            el(
              'div',
              { className: 'fy-cxg-chips' },
              d.unmatchedFeiyueBooks.map(function (b) {
                return el('span', { className: 'fy-cxg-chip', text: b.title })
              })
            ),
          ])
        )
      }

      step2Children.push(reportBox)
    }

    bodyEl.appendChild(el('div', { className: 'fy-cxg-step' }, step2Children))

    // 4. Action 3: 一键更新页面勾选
    var totalOps = state.diff ? state.diff.operations.length : 0
    var applyBtnText = !state.diff
      ? '更新页面勾选'
      : totalOps > 0
        ? '更新页面勾选 · ' + totalOps + ' 处变更'
        : '复核页面勾选（已一致）'

    var step3Children = [
      el('div', { className: 'fy-cxg-step-hd' }, [
        el('div', { className: 'fy-cxg-step-label' }, [
          el('span', { className: 'fy-cxg-step-num fy-cxg-mono', text: '3' }),
          el('span', { text: '写入勾选' }),
        ]),
        el('span', {
          className: 'fy-cxg-step-hint',
          text: state.diff ? (totalOps > 0 ? totalOps + ' 处待更新' : '无需变更') : '请先完成校验',
        }),
      ]),
      el(
        'button',
        {
          type: 'button',
          className: 'fy-cxg-btn primary',
          disabled: Boolean(state.busy) || !state.diff || !onDashboard,
          onClick: handleApplyDiff,
        },
        state.busy === 'apply'
          ? [el('span', { className: 'fy-cxg-spin' }), el('span', { text: state.progressText || '更新中…' })]
          : [el('span', { text: applyBtnText })]
      ),
    ]

    if (state.applyResult) {
      var resChildren = [
        el('div', {
          style: { fontWeight: '600' },
          text: state.applyResult.text,
        }),
      ]
      if (state.applyResult.details && state.applyResult.details.length > 0) {
        resChildren.push(
          el(
            'div',
            { style: { marginTop: '6px', maxHeight: '110px', overflowY: 'auto', fontSize: '11px' } },
            state.applyResult.details.map(function (line) {
              return el('div', { text: '• ' + line })
            })
          )
        )
      }
      step3Children.push(
        el(
          'div',
          {
            className: 'fy-cxg-banner ' + (state.applyResult.ok ? 'ok' : 'err'),
            style: { marginTop: '8px' },
          },
          resChildren
        )
      )
    }

    bodyEl.appendChild(el('div', { className: 'fy-cxg-step' }, step3Children))
  }

  function toggleDrawer(forceOpen) {
    state.open = typeof forceOpen === 'boolean' ? forceOpen : !state.open
    if (drawerEl) {
      if (state.open) {
        drawerEl.classList.add('open')
        renderDrawerBody()
      } else {
        drawerEl.classList.remove('open')
      }
    }
  }

  function mountUi() {
    if (document.getElementById('fy-cxg-root')) return
    injectStyles()

    rootEl = el('div', { id: 'fy-cxg-root', className: 'fy-cxg-root' })

    fabDotEl = el('span', { className: 'fy-cxg-dot' })
    fabEl = el(
      'button',
      {
        id: 'fy-cxg-fab',
        type: 'button',
        title: '打开飞跃教材同步助手',
        onClick: function () {
          toggleDrawer()
        },
      },
      [
        el('span', {
          style: { display: 'inline-flex', alignItems: 'center', color: C.green },
          html: SVG_BOOK,
        }),
        el('span', { text: '飞跃教材同步' }),
        fabDotEl,
      ]
    )

    bodyEl = el('div', { className: 'fy-cxg-body' })
    drawerEl = el('div', { id: 'fy-cxg-drawer', role: 'dialog', 'aria-label': '飞跃教材同步助手' }, [
      el('div', { className: 'fy-cxg-hd' }, [
        el('div', { className: 'fy-cxg-hd-title' }, [
          el('span', {
            style: { display: 'inline-flex', alignItems: 'center', color: C.green },
            html: SVG_BOOK,
          }),
          el('span', { text: '飞跃教材同步' }),
          el('span', { className: 'fy-cxg-ver fy-cxg-mono', text: 'v' + VERSION }),
        ]),
        el('button', {
          type: 'button',
          className: 'fy-cxg-close',
          title: '收起面板',
          text: '×',
          onClick: function () {
            toggleDrawer(false)
          },
        }),
      ]),
      bodyEl,
      el('div', {
        className: 'fy-cxg-ft',
        text: '仅同步页面勾选，不自动提交订单',
      }),
    ])

    rootEl.appendChild(fabEl)
    rootEl.appendChild(drawerEl)
    ;(document.body || document.documentElement).appendChild(rootEl)
    updateFabDot()

    window.addEventListener('hashchange', function () {
      state.lastIndexData = null
      if (state.open) renderDrawerBody()
    })
  }

  if (document.body) mountUi()
  else document.addEventListener('DOMContentLoaded', mountUi)
})()
