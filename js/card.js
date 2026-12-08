/* card.js — 명함·메일 서명 만들기 (CLAUDE.md 3장 6번, design.md 5-13)
 * 입력값으로 canvas에 그리고 PNG로 저장한다. 입력값은 브라우저에 저장하지 않는다.
 * 색은 tokens.css의 인쇄물 고정 색(--paper-*)을 읽어 쓴다 (다크 모드와 관계없음). */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  /* ── 양식에 고정된 값 (가상 회사, CLAUDE.md 1장 연락처) ───────── */
  var FIXED = {
    koCompany: '누리금속(가상)',
    enCompany: 'NURI METAL (SAMPLE)',
    tel: '000-0000-0000',
    fax: '000-0000-0001',
    koAddr: '주소(가상)',
    enAddr: 'Address (virtual)'
  };

  /* ── 견본 값 (사람 이름 대신 역할) ──────────────────────────── */
  var DEFAULTS = {
    'in-ko-title': 'ERP팀',
    'in-ko-name': '시스템 담당자',
    'in-en-title': 'ERP Team',
    'in-en-name': 'System Admin',
    'in-mobile': '010-0000-0000',
    'in-email': 'system@nuri.example',
    'in-sig-email': 'contact@nuri.example'
  };

  /* ── 명함 크기: 90×50mm @300dpi ─────────────────────────────── */
  var CARD_W = 1063, CARD_H = 591, MX = 70, GAP = 40;
  var SIG_W = 1200, SIG_H = 300;

  function token(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }
  function colors() {
    return {
      paper: token('--paper'), ink: token('--paper-ink'), muted: token('--paper-muted'),
      accent: token('--paper-accent'), line: token('--paper-line')
    };
  }
  function family() { return token('--font-body') || 'sans-serif'; }

  /* ── 전화번호: 숫자만 넣어도 국내형·국제형으로 ──────────────── */
  function toIntl(domestic) {
    // 010-1234-5678 → +82-10-1234-5678 (앞자리 0을 빼고 +82)
    return '+82-' + domestic.replace(/^0/, '');
  }
  function formatMobile(value) {
    var raw = String(value || '').trim();
    var d = raw.replace(/\D/g, '');
    if (!d) return { front: '', back: '', unknown: false };
    if (/^82/.test(d)) d = '0' + d.slice(2);
    var m = d.match(/^(01\d)(\d{3,4})(\d{4})$/);
    if (!m) return { front: raw, back: raw, unknown: true };
    var domestic = m[1] + '-' + m[2] + '-' + m[3];
    return { front: domestic, back: toIntl(domestic), unknown: false };
  }

  /* ── 이름 글자 띄우기: 첫 단어만 (직함이 함께 있을 때) ─────── */
  function spaceName(name, on) {
    var parts = String(name || '').trim().split(/\s+/);
    if (!on || !parts[0]) return parts.join(' ');
    parts[0] = Array.from(parts[0]).join(' ');
    return parts.join('  ');
  }

  /* ── 칸에 맞추기: 넘치면 그 항목만 글자를 줄임 ─────────────── */
  function fit(ctx, text, base, min, weight, maxW) {
    for (var size = base; size >= min; size--) {
      ctx.font = weight + ' ' + size + 'px ' + family();
      if (ctx.measureText(text).width <= maxW) return { size: size, shrunk: size < base };
    }
    ctx.font = weight + ' ' + min + 'px ' + family();
    return { size: min, shrunk: true };
  }
  function drawText(ctx, text, x, y, opt, shrunkList) {
    if (!text) return 0;
    var r = fit(ctx, text, opt.size, opt.min || opt.size, opt.weight || 400, opt.maxW);
    if (r.shrunk && opt.name) shrunkList.push(opt.name);
    ctx.fillStyle = opt.color;
    ctx.fillText(text, x, y, opt.maxW); // 최소 크기에서도 넘치면 폭을 좁혀서라도 칸 안에
    return Math.min(ctx.measureText(text).width, opt.maxW);
  }

  /* 라벨(M·E·T·F) + 값 한 줄 */
  function drawContact(ctx, label, value, x, y, maxW, c, size, name, shrunkList) {
    if (!value) return x;
    ctx.font = '700 ' + size + 'px ' + family();
    ctx.fillStyle = c.accent;
    ctx.fillText(label, x, y);
    var lx = x + size * 1.6;
    var w = drawText(ctx, value, lx, y, { size: size, min: Math.round(size * 0.7), color: c.ink, maxW: maxW - (lx - x), name: name }, shrunkList);
    return lx + w;
  }

  /* ── 명함 한 면 그리기 ─────────────────────────────────────── */
  function drawCard(cv, side, v, shrunk) {
    var ctx = cv.getContext('2d');
    var c = colors();
    var maxW = CARD_W - MX * 2;
    var ko = side === 'front';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = c.paper;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // 회사 이름 글자 로고 (이미지 파일 없이)
    ctx.fillStyle = c.accent;
    ctx.fillRect(MX, 60, 34, 34);
    ctx.font = '700 40px ' + family();
    ctx.fillText(ko ? FIXED.koCompany : FIXED.enCompany, MX + 50, 92);

    var title = ko ? v.koTitle : v.enTitle;
    var name = ko ? spaceName(v.koName, v.spacing) : v.enName;
    var label = ko ? '앞면 ' : '뒷면 ';
    drawText(ctx, title, MX, 238, { size: 30, min: 20, color: c.muted, maxW: maxW, name: label + (ko ? '국문 소속·직함' : '영문 직함') }, shrunk);
    drawText(ctx, name, MX, 310, { size: 56, min: 34, weight: 700, color: c.ink, maxW: maxW, name: label + (ko ? '국문 이름' : '영문 이름') }, shrunk);

    ctx.fillStyle = c.line;
    ctx.fillRect(MX, 350, maxW, 2);

    var mobile = ko ? v.mobile.front : v.mobile.back;
    drawContact(ctx, 'M', mobile, MX, 405, maxW, c, 26, label + '휴대폰', shrunk);
    drawContact(ctx, 'E', v.email, MX, 445, maxW, c, 26, label + '이메일', shrunk);
    var tel = ko ? FIXED.tel : toIntl(FIXED.tel);
    var fax = ko ? FIXED.fax : toIntl(FIXED.fax);
    var end = drawContact(ctx, 'T', tel, MX, 485, maxW, c, 26, '', []);
    drawContact(ctx, 'F', fax, end + 40, 485, maxW - (end + 40 - MX), c, 26, '', []);
    ctx.font = '400 24px ' + family();
    ctx.fillStyle = c.muted;
    ctx.fillText(ko ? FIXED.koAddr : FIXED.enAddr, MX, 527, maxW);

    // 아래 띠
    ctx.fillStyle = c.accent;
    ctx.fillRect(0, CARD_H - 20, CARD_W, 20);

    cv.setAttribute('aria-label', (ko ? '명함 앞면: ' : '명함 뒷면: ') + [
      ko ? FIXED.koCompany : FIXED.enCompany, title, ko ? v.koName : v.enName,
      mobile ? (ko ? '휴대폰 ' : 'Mobile ') + mobile : '', v.email ? (ko ? '이메일 ' : 'E-mail ') + v.email : '',
      (ko ? '대표전화 ' : 'Tel ') + tel, (ko ? '팩스 ' : 'Fax ') + fax, ko ? FIXED.koAddr : FIXED.enAddr
    ].filter(Boolean).join(', '));
  }

  /* ── 대표메일 서명 (흰 바탕: 다크 모드 메일에서도 글자가 보이게) ── */
  function drawSignature(cv, email, shrunk) {
    var ctx = cv.getContext('2d');
    var c = colors();
    var x = 40, maxW = SIG_W - x - 40;
    ctx.fillStyle = c.paper;
    ctx.fillRect(0, 0, SIG_W, SIG_H);
    ctx.fillStyle = c.accent;
    ctx.fillRect(0, 40, 8, 220);
    ctx.font = '700 44px ' + family();
    ctx.fillText(FIXED.koCompany, x, 95);
    ctx.font = '400 26px ' + family();
    ctx.fillStyle = c.muted;
    ctx.fillText(FIXED.enCompany + '  ·  ' + FIXED.koAddr, x, 142, maxW);
    var end = drawContact(ctx, 'T', FIXED.tel, x, 200, maxW, c, 28, '', []);
    drawContact(ctx, 'F', FIXED.fax, end + 48, 200, maxW - (end + 48 - x), c, 28, '', []);
    drawContact(ctx, 'E', email, x, 248, maxW, c, 28, '이메일', shrunk);
    cv.setAttribute('aria-label', '대표메일 서명: ' + [FIXED.koCompany, FIXED.enCompany, FIXED.koAddr,
      '대표전화 ' + FIXED.tel, '팩스 ' + FIXED.fax, email ? '이메일 ' + email : ''].filter(Boolean).join(', '));
  }

  /* ── 입력값 읽기 ───────────────────────────────────────────── */
  function values() {
    return {
      koTitle: $('in-ko-title').value.trim(),
      koName: $('in-ko-name').value.trim(),
      enTitle: $('in-en-title').value.trim(),
      enName: $('in-en-name').value.trim(),
      mobile: formatMobile($('in-mobile').value),
      email: $('in-email').value.trim(),
      spacing: $('in-spacing').checked
    };
  }

  function fitMessage(list, extra) {
    var msg = list.length ? '칸을 넘어서 글자를 줄인 항목: ' + list.join(', ') + '.' : '';
    return [msg, extra].filter(Boolean).join(' ');
  }

  function renderCard() {
    var v = values();
    var shrunk = [];
    drawCard($('cv-front'), 'front', v, shrunk);
    drawCard($('cv-back'), 'back', v, shrunk);
    var empty = [];
    if (!v.koName) empty.push('국문 이름');
    if (!v.enName) empty.push('영문 이름');
    $('card-fit').textContent = fitMessage(shrunk, [
      v.mobile.unknown ? '휴대폰 번호 모양을 알아보지 못해 입력한 그대로 넣었어요. 010으로 시작하는 숫자 10~11자리인지 확인해 주세요.' : '',
      empty.length ? empty.join('·') + '이 비어 있어요. 이름 없이 그려져요.' : ''
    ].filter(Boolean).join(' '));
  }
  function updateSignature() {
    var shrunk = [];
    drawSignature($('cv-signature'), $('in-sig-email').value.trim(), shrunk);
    $('sig-fit').textContent = fitMessage(shrunk, '');
  }

  /* ── PNG 저장 ──────────────────────────────────────────────── */
  function safeName(s) {
    return String(s || '').replace(/[\\/:*?"<>|\s]+/g, '') || '이름없음';
  }
  function download(canvas, filename) {
    canvas.toBlob(function (blob) {
      if (!blob) return;
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }, 'image/png');
  }
  function saveCard(which) {
    renderCard();
    var base = '명함_' + safeName($('in-ko-name').value);
    if (which === 'front') return download($('cv-front'), base + '_앞면.png');
    if (which === 'back') return download($('cv-back'), base + '_뒷면.png');
    var both = document.createElement('canvas');
    both.width = CARD_W;
    both.height = CARD_H * 2 + GAP;
    var ctx = both.getContext('2d');
    ctx.fillStyle = colors().line; // 두 면 사이 틈을 투명으로 두지 않음 (뷰어에 따라 검은 띠로 보임)
    ctx.fillRect(0, 0, both.width, both.height);
    ctx.drawImage($('cv-front'), 0, 0);
    ctx.drawImage($('cv-back'), 0, CARD_H + GAP);
    download(both, base + '_앞뒷면.png');
  }

  /* ── 견본 값 채우기 ────────────────────────────────────────── */
  function fill(ids) {
    ids.forEach(function (id) { $(id).value = DEFAULTS[id]; });
  }
  function resetCard() {
    fill(['in-ko-title', 'in-ko-name', 'in-en-title', 'in-en-name', 'in-mobile', 'in-email']);
    $('in-spacing').checked = false;
    renderCard();
  }
  function resetSignature() {
    fill(['in-sig-email']);
    updateSignature();
  }

  /* ── 탭 (주소 끝 #signature로 서명 탭 바로 열기) ─────────── */
  var tabs = [$('tab-card'), $('tab-signature')];
  function selectTab(tab, focus, keepHash) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) tab.focus();
    if (keepHash) return;
    try {
      history.replaceState(null, '', tab.id === 'tab-signature' ? '#signature' : location.pathname + location.search);
    } catch (e) { /* 주소를 못 바꿔도 탭은 동작 */ }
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
  function tabFromHash() {
    selectTab(location.hash === '#signature' ? $('tab-signature') : $('tab-card'), false, true);
  }
  window.addEventListener('hashchange', tabFromHash);

  /* ── 연결 ──────────────────────────────────────────────────── */
  $('form-card').addEventListener('input', renderCard);
  $('form-card').addEventListener('submit', function (e) { e.preventDefault(); });
  $('form-signature').addEventListener('input', updateSignature);
  $('form-signature').addEventListener('submit', function (e) { e.preventDefault(); });
  $('btn-card-reset').addEventListener('click', resetCard);
  $('btn-sig-reset').addEventListener('click', resetSignature);
  $('btn-save-both').addEventListener('click', function () { saveCard('both'); });
  $('btn-save-front').addEventListener('click', function () { saveCard('front'); });
  $('btn-save-back').addEventListener('click', function () { saveCard('back'); });
  $('btn-save-signature').addEventListener('click', function () {
    updateSignature();
    download($('cv-signature'), '대표메일서명.png');
  });

  tabFromHash();
  resetCard();
  resetSignature();
  // 글꼴이 늦게 준비되면 한 번 더 그림
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { renderCard(); updateSignature(); });
  }
})();
