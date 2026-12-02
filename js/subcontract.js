/* subcontract.js — 임가공 관리 화면: 업체별 받은 원재료(매입)·보낸 제품(출고) 현황 (계산은 subcontract-calc.js) */
(function () {
  'use strict';

  var E = window.ErpData, SC = window.SubcontractCalc, S = window.SampleData;
  if (!E || !SC || !S) return;
  var K = S.KEYS;

  var state = { vendors: [], rawCodes: [], prdCodes: [] };
  var store = E.emptyStore();
  var selectedVendor = '';

  /* ── 공통 ────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmt(n) { return Number(n || 0).toLocaleString('ko-KR', { maximumFractionDigits: 2 }); }
  function monthLabel(m) { return m ? m.slice(0, 4) + '년 ' + Number(m.slice(5, 7)) + '월' : ''; }
  function getJson(key) {
    try { var v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function setJson(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 무시 */ } }

  /* 브라우저 저장은 편의 기능. 실패해도 화면은 그대로 동작 */
  function load() {
    state.vendors = getJson(K.skVendors); state.rawCodes = getJson(K.skRaw); state.prdCodes = getJson(K.skPrd);
    store = E.load();
  }
  function save() { setJson(K.skVendors, state.vendors); setJson(K.skRaw, state.rawCodes); setJson(K.skPrd, state.prdCodes); }
  function runCompute() { return SC.compute(state, store); }

  function readFile(file, onText, msgEl) {
    var reader = new FileReader();
    reader.onload = function (e) {
      try { onText(String(e.target.result)); }
      catch (err) { msgEl.textContent = 'CSV를 읽지 못했어요. 첫 행의 열 이름과 UTF-8 인코딩을 확인해 주세요.'; }
    };
    reader.onerror = function () { msgEl.textContent = '파일을 열지 못했어요. 다시 선택해 주세요.'; };
    reader.readAsText(file, 'UTF-8');
  }
  function statCard(label, value) {
    return '<div class="stat-card"><div class="stat-card__label">' + esc(label) + '</div><div class="stat-card__value">' + esc(value) + '</div></div>';
  }
  function callout(kind, icon, title, items) {
    if (!items.length) return '';
    return '<div class="callout callout--' + kind + '"><span class="callout__icon" aria-hidden="true">' + icon + '</span>' +
      '<div class="callout__body"><strong class="callout__title">' + esc(title) + ' (' + items.length + '건)</strong>' +
      '<ul class="alert-list">' + items.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div></div>';
  }
  function vendorOptions(selected) {
    return state.vendors.map(function (v) {
      return '<option value="' + esc(v.name) + '"' + (v.name === selected ? ' selected' : '') + '>' + esc(v.name) + '</option>';
    }).join('');
  }

  /* ── 탭 ──────────────────────────────────────────────── */
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tool-tab'));
  function selectTab(tab, focus) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) tab.focus();
    renderAll();
  }
  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () { selectTab(tab, false); });
    tab.addEventListener('keydown', function (e) {
      var next = null;
      if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
      if (e.key === 'ArrowLeft') next = tabs[(i + tabs.length - 1) % tabs.length];
      if (e.key === 'Home') next = tabs[0];
      if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) { e.preventDefault(); selectTab(next, true); }
    });
  });

  /* ── 설정 ────────────────────────────────────────────── */
  function msg(text) { $('settings-msg').textContent = text; }

  /* 품목 코드 하나는 한 업체에만 · 임가공 전용 제품 코드는 끝자리 02 */
  function codeProblem(kind, code, skip) {
    if (kind === 'prd' && !E.isSubcontractCode(code)) {
      return code + '는 끝자리가 02가 아니에요. 임가공 전용 제품 코드는 끝자리 02로 만들어 주세요.';
    }
    var owner = SC.codeOwner(state, code, skip);
    if (!owner) return '';
    return code + '는 이미 ' + owner.vendor + '의 ' + (owner.kind === 'rawCodes' ? '원재료' : '제품') + ' 코드로 등록돼 있어요. 품목 코드 하나는 한 업체에만 둘 수 있어요.';
  }

  function renderSettings() {
    $('vendor-body').innerHTML = state.vendors.length ? state.vendors.map(function (v, i) {
      var nRaw = state.rawCodes.filter(function (c) { return c.vendor === v.name; }).length;
      var nPrd = state.prdCodes.filter(function (c) { return c.vendor === v.name; }).length;
      return '<tr><td>' + esc(v.name) + '</td><td class="num">' + nRaw + '</td><td class="num">' + nPrd + '</td>' +
        '<td><button type="button" class="btn btn--secondary btn--small" data-del-vendor="' + i + '" aria-label="' + esc(v.name) + ' 지우기">지우기</button></td></tr>';
    }).join('') : '<tr><td colspan="4" class="empty-cell">등록된 업체가 없어요.</td></tr>';

    function codeRows(list, kind) {
      return list.length ? list.map(function (c, i) {
        var n = i + 1, label = kind === 'raw' ? '원재료' : '제품';
        return '<tr><td><input class="field" data-kind="' + kind + '" data-i="' + i + '" data-f="code" value="' + esc(c.code) + '" aria-label="' + label + ' 품목 코드 ' + n + '" autocomplete="off"></td>' +
          '<td><input class="field" data-kind="' + kind + '" data-i="' + i + '" data-f="name" value="' + esc(c.name) + '" aria-label="' + label + ' 품목명 ' + n + '" autocomplete="off"></td>' +
          '<td><select class="field" data-kind="' + kind + '" data-i="' + i + '" data-f="vendor" aria-label="' + label + ' 업체 ' + n + '">' + vendorOptions(c.vendor) + '</select></td>' +
          '<td><button type="button" class="btn btn--secondary btn--small" data-del-code="' + kind + '" data-i="' + i + '" aria-label="' + label + ' 코드 ' + esc(c.code) + ' 지우기">지우기</button></td></tr>';
      }).join('') : '<tr><td colspan="4" class="empty-cell">등록된 코드가 없어요.</td></tr>';
    }
    $('raw-body').innerHTML = codeRows(state.rawCodes, 'raw');
    $('prd-body').innerHTML = codeRows(state.prdCodes, 'prd');
    $('raw-vendor').innerHTML = vendorOptions($('raw-vendor').value);
    $('prd-vendor').innerHTML = vendorOptions($('prd-vendor').value);
  }

  $('form-vendor').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('vendor-name').value.trim();
    if (!name) { msg('업체 이름을 적어 주세요.'); return; }
    if (state.vendors.some(function (v) { return v.name === name; })) { msg(name + '는 이미 있어요.'); return; }
    state.vendors.push({ name: name }); $('vendor-name').value = '';
    msg(name + '를 추가했어요.'); save(); renderSettings();
  });

  function addCode(kind, codeId, nameId, vendorId) {
    var code = $(codeId).value.trim(), name = $(nameId).value.trim(), vendor = $(vendorId).value;
    if (!code || !vendor) { msg('품목 코드와 업체를 적어 주세요. 업체가 없으면 먼저 추가해 주세요.'); return; }
    var problem = codeProblem(kind, code);
    if (problem) { msg(problem); return; }
    (kind === 'raw' ? state.rawCodes : state.prdCodes).push({ code: code, name: name, vendor: vendor });
    $(codeId).value = ''; $(nameId).value = '';
    msg(code + '를 ' + vendor + '에 추가했어요.'); save(); renderSettings();
  }
  $('form-raw').addEventListener('submit', function (e) { e.preventDefault(); addCode('raw', 'raw-code', 'raw-name', 'raw-vendor'); });
  $('form-prd').addEventListener('submit', function (e) { e.preventDefault(); addCode('prd', 'prd-code', 'prd-name', 'prd-vendor'); });

  $('panel-settings').addEventListener('change', function (e) {
    var el = e.target, kind = el.getAttribute('data-kind'), f = el.getAttribute('data-f'), i = Number(el.getAttribute('data-i'));
    if (!kind || !f) return;
    var list = kind === 'raw' ? state.rawCodes : state.prdCodes, item = list[i];
    if (!item) return;
    var value = el.value.trim();
    if (f === 'code') {
      var problem = value ? codeProblem(kind, value, { kind: kind === 'raw' ? 'rawCodes' : 'prdCodes', index: i }) : '품목 코드를 비울 수 없어요.';
      if (problem) { el.value = item.code; msg(problem); return; }
    }
    item[f] = value;
    save(); renderSettings();
  });

  $('panel-settings').addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    if (!btn) return;
    if (btn.hasAttribute('data-del-vendor')) {
      var v = state.vendors[Number(btn.getAttribute('data-del-vendor'))];
      if (!v) return;
      var used = state.rawCodes.concat(state.prdCodes).some(function (c) { return c.vendor === v.name; });
      if (used) { msg(v.name + '의 원재료·제품 코드를 먼저 지워 주세요.'); return; }
      if (!window.confirm(v.name + '를 지울까요?')) return;
      state.vendors = state.vendors.filter(function (x) { return x !== v; });
      msg(v.name + '를 지웠어요.');
    } else if (btn.hasAttribute('data-del-code')) {
      var kind = btn.getAttribute('data-del-code'), list = kind === 'raw' ? state.rawCodes : state.prdCodes;
      var c = list[Number(btn.getAttribute('data-i'))];
      if (!c || !window.confirm(c.code + '를 지울까요? 이 코드의 입출고는 집계에서 빠져요.')) return;
      list.splice(list.indexOf(c), 1);
      msg(c.code + '를 지웠어요.');
    } else return;
    save(); renderSettings();
  });

  /* ── ERP 자료 ────────────────────────────────────────── */
  function uploadErp(inputId, parse, merge, label) {
    $(inputId).addEventListener('change', function () {
      var file = this.files[0], m = $('erp-msg');
      if (!file) return;
      readFile(file, function (text) {
        store = E.load();
        var res = merge(store, parse(text));
        E.save(store);
        m.textContent = file.name + ' — ' + label + ' 새로 ' + res.added + '건, 바꿈 ' + res.updated + '건' +
          (res.bad ? ', 읽지 못한 ' + res.bad + '행(CSV ' + res.badLines.slice(0, 10).join(', ') + '행)' : '') + '.';
        renderErp();
      }, m);
      this.value = '';
    });
  }
  uploadErp('inbound-file', E.parseInboundCsv, E.mergeInbound, '입고');
  uploadErp('orders-file', E.parseOrdersCsv, E.mergeOrders, '수주');
  uploadErp('ships-file', E.parseShipmentsCsv, E.mergeShipments, '출고');

  function renderErp() {
    var res = runCompute(), c = res.counts;
    $('erp-summary').innerHTML = '<h2>쌓인 자료</h2><div class="stat-grid">' +
      statCard('입고', fmt(Object.keys(store.inbound).length) + '건') + statCard('임가공 원재료 입고', fmt(c.inboundUsed) + '건') +
      statCard('출고', fmt(Object.keys(store.ships).length) + '건') + statCard('임가공 출고(끝자리 02)', fmt(c.ships) + '건') + '</div>';
  }

  /* ── 현황 ────────────────────────────────────────────── */
  function renderStatus() {
    var res = runCompute(), a = res.alerts;
    var unregistered = Object.keys(a.unregistered).map(function (code) {
      return code + ' — 출고 ' + fmt(a.unregistered[code]) + ' kg. 끝자리 02인 임가공 전용 코드인데 업체가 등록되지 않았어요. 설정 탭에서 업체와 함께 등록해 주세요.';
    });
    $('status-alerts').innerHTML =
      callout('warn', '⚠', '확인할 것 — 업체가 없는 임가공 전용 코드', unregistered) +
      callout('info', 'ℹ', '참고 — 출고일 추정', a.estimated) +
      callout('info', 'ℹ', '참고 — 집계에서 뺀 자료', a.info);
    if (!res.vendors.length) {
      $('status-stats').innerHTML = ''; $('vendor-cards').innerHTML = ''; $('vendor-detail').innerHTML =
        '<p class="empty-cell">등록된 업체가 없어요. "견본 데이터 채우기"를 누르거나 설정 탭에서 업체와 품목 코드를 등록해 주세요.</p>';
      return;
    }
    $('status-stats').innerHTML = '<div class="stat-grid">' + statCard('업체', fmt(res.vendors.length) + '곳') +
      statCard('받은 원재료(kg)', fmt(res.totals.received)) + statCard('보낸 제품(kg)', fmt(res.totals.shipped)) + '</div>';
    if (!res.vendors.some(function (v) { return v.name === selectedVendor; })) selectedVendor = res.vendors[0].name;
    $('vendor-cards').innerHTML = '<h3>업체를 누르면 월별로 볼 수 있어요</h3><div class="stat-grid">' + res.vendors.map(function (v) {
      return '<button type="button" class="stat-card stat-card--button" data-vendor="' + esc(v.name) + '" aria-pressed="' + (v.name === selectedVendor) + '" aria-controls="vendor-detail">' +
        '<div class="stat-card__label">' + esc(v.name) + '</div>' +
        '<div class="stat-card__sub">받은 원재료</div><div class="stat-card__value">' + fmt(v.received) + ' kg</div>' +
        '<div class="stat-card__sub">보낸 제품</div><div class="stat-card__value">' + fmt(v.shipped) + ' kg</div></button>';
    }).join('') + '</div>';
    renderDetail(res.vendors.filter(function (v) { return v.name === selectedVendor; })[0]);
  }

  function linesText(lines) {
    if (!lines.length) return '—';
    return lines.map(function (l) { return esc(l.name) + ' ' + fmt(l.qty) + ' kg'; }).join('<br>');
  }

  function renderDetail(v) {
    var box = $('vendor-detail');
    if (!v) { box.innerHTML = ''; return; }
    if (!v.months.length) { box.innerHTML = '<p class="empty-cell">' + esc(v.name) + '의 입고·출고가 없어요.</p>'; return; }
    var rows = v.months.map(function (m) {
      return '<tr><td>' + esc(monthLabel(m.month)) + '</td><td class="wrap">' + linesText(m.recvLines) + '</td><td class="num">' + fmt(m.received) + '</td>' +
        '<td class="wrap">' + linesText(m.sentLines) + (m.estimated ? '<br><span class="hint">출고일 추정 ' + m.estimated + '건</span>' : '') + '</td>' +
        '<td class="num">' + fmt(m.shipped) + '</td></tr>';
    }).join('');
    box.innerHTML = '<div class="group-card"><div class="group-card__head"><h3>' + esc(v.name) + ' — 월별</h3></div>' +
      '<div class="table-wrap"><table><thead><tr><th>월</th><th>받은 원재료</th><th class="num">받은 합계(kg)</th>' +
      '<th>보낸 제품</th><th class="num">보낸 합계(kg)</th></tr></thead><tbody>' + rows +
      '</tbody><tfoot><tr><td>합계</td><td></td><td class="num">' + fmt(v.received) + '</td><td></td><td class="num">' + fmt(v.shipped) +
      '</td></tr></tfoot></table></div>' +
      '<p class="hint" style="padding: var(--s2) var(--s3); margin: 0;">보낸 제품은 임가공 전용 품목이라 출고 때 마이너스 재고가 생겨요. 매월 마감 때 그달 보낸 합계만큼 재고 이동으로 0을 맞춰요.</p></div>';
  }

  $('vendor-cards').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-vendor]');
    if (!btn) return;
    selectedVendor = btn.getAttribute('data-vendor');
    renderStatus();
    var again = document.querySelector('[data-vendor="' + CSS.escape(selectedVendor) + '"]');
    if (again) again.focus();
  });

  /* ── 견본 · 모두 지우기 ──────────────────────────────── */
  $('btn-sample').addEventListener('click', function () {
    var m = $('top-msg');
    if (!window.confirm('총량계약 현황과 임가공 관리의 내용을 모두 지우고 견본 데이터로 바꿀까요? 두 도구는 ERP 자료를 함께 써요.')) return;
    S.clearAll();
    S.fill('../data/samples/').then(function () {
      load(); selectedVendor = '';
      m.textContent = '견본 데이터를 채웠어요. 총량계약 현황에도 같은 견본이 들어갔어요.';
      selectTab($('tab-status'), false);
    }).catch(function () {
      m.textContent = '견본 파일을 읽지 못했어요. 견본 CSV를 내려받아 직접 올려 주세요.';
    });
  });
  $('btn-reset').addEventListener('click', function () {
    if (!window.confirm('총량계약 현황과 임가공 관리의 설정·계약·ERP 자료를 이 브라우저에서 모두 지울까요? 되돌릴 수 없어요.')) return;
    S.clearAll(); load(); renderAll();
    $('top-msg').textContent = '모두 지웠어요.';
  });

  /* ── 시작 ────────────────────────────────────────────── */
  function renderAll() { renderSettings(); renderErp(); renderStatus(); }
  load();
  renderAll();
})();
