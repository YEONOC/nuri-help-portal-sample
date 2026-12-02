/* subcontract-calc.js — 임가공 관리: 업체별 받은 원재료(매입)와 보낸 제품(출고)을 각각 집계 (화면 코드와 분리) */
/* ERP에서는 일반 매입·매출로 처리되므로, 임가공 건만 모아 보는 총 현황. 둘을 빼서 잔량을 내지 않고,
   받은 원재료와 보낸 제품의 계열이 달라도 맞추지 않음 */
(function (root) {
  'use strict';

  var E = root.ErpData || (typeof require !== 'undefined' ? require('./erp-data.js') : null);
  var round2 = E.util.round2;

  /* 품목코드 하나는 한 업체에만. 원재료 코드와 제품 코드끼리도 겹치면 안 됨 */
  function codeOwner(settings, code, skip) {
    var found = null;
    ['rawCodes', 'prdCodes'].forEach(function (kind) {
      (settings[kind] || []).forEach(function (c, i) {
        if (found || (skip && skip.kind === kind && skip.index === i)) return;
        if ((c.code || '').trim() === code) found = { kind: kind, vendor: c.vendor };
      });
    });
    return found;
  }

  /* settings: { vendors[{name}], rawCodes[{code, name, vendor}], prdCodes[{code, name, vendor}] (끝자리 02) } */
  function compute(settings, store) {
    var raw = {}, prd = {}, names = {};
    (settings.rawCodes || []).forEach(function (c) { if (c.code && c.vendor) { raw[c.code] = c.vendor; names[c.code] = c.name || c.code; } });
    (settings.prdCodes || []).forEach(function (c) { if (c.code && c.vendor) { prd[c.code] = c.vendor; names[c.code] = c.name || c.code; } });

    var vendorMap = {}, vendors = [];
    (settings.vendors || []).forEach(function (v) {
      if (!v.name || vendorMap[v.name]) return;
      vendorMap[v.name] = { name: v.name, monthMap: {}, received: 0, shipped: 0 };
      vendors.push(vendorMap[v.name]);
    });
    function monthOf(v, m) {
      if (!v.monthMap[m]) v.monthMap[m] = { month: m, recv: {}, sent: {}, received: 0, shipped: 0, estimated: 0 };
      return v.monthMap[m];
    }

    var alerts = { unregistered: {}, estimated: [], info: [] };
    var counts = { inbound: 0, inboundUsed: 0, inboundSkip: 0, ships: 0, shipsUsed: 0 };

    /* 받은 원재료 = 등록된 원재료 코드의 입고(매입) */
    E.inboundList(store).forEach(function (x) {
      counts.inbound++;
      var v = vendorMap[raw[x.code]];
      if (!v) { counts.inboundSkip++; return; }
      counts.inboundUsed++;
      var m = monthOf(v, x.date.slice(0, 7));
      m.recv[x.code] = round2((m.recv[x.code] || 0) + x.qty);
      m.received = round2(m.received + x.qty);
    });

    /* 보낸 제품 = 임가공 전용 품목코드(끝자리 02)의 출고 */
    E.shipmentLines(store).forEach(function (s) {
      if (!E.isSubcontractCode(s.code)) return;
      counts.ships++;
      var v = vendorMap[prd[s.code]];
      if (!v) { alerts.unregistered[s.code] = round2((alerts.unregistered[s.code] || 0) + s.qty); return; }
      counts.shipsUsed++;
      var m = monthOf(v, s.date.slice(0, 7));
      m.sent[s.code] = round2((m.sent[s.code] || 0) + s.qty);
      m.shipped = round2(m.shipped + s.qty);
      if (s.estimated) {
        m.estimated++;
        alerts.estimated.push(v.name + ' — 수주 ' + s.order + '는 출고현황에 출고 줄이 없어 납기일 ' + s.date + '를 출고일로 추정했어요.');
      }
    });

    var totals = { received: 0, shipped: 0 };
    vendors.forEach(function (v) {
      v.months = Object.keys(v.monthMap).sort().map(function (k) {
        var m = v.monthMap[k];
        m.recvLines = Object.keys(m.recv).sort().map(function (c) { return { code: c, name: names[c], qty: m.recv[c] }; });
        m.sentLines = Object.keys(m.sent).sort().map(function (c) { return { code: c, name: names[c], qty: m.sent[c] }; });
        v.received += m.received; v.shipped += m.shipped;
        return m;
      });
      delete v.monthMap;
      v.received = round2(v.received); v.shipped = round2(v.shipped);
      totals.received += v.received; totals.shipped += v.shipped;
    });
    totals.received = round2(totals.received); totals.shipped = round2(totals.shipped);

    if (counts.inboundSkip) alerts.info.push('임가공 원재료로 등록되지 않은 품목코드의 입고 ' + counts.inboundSkip + '건은 뺐어요.');

    return { vendors: vendors, totals: totals, alerts: alerts, counts: counts };
  }

  var api = { compute: compute, codeOwner: codeOwner };
  root.SubcontractCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
