/**
 * 달러·엔화 투자 장부 — Google Apps Script 동기화 서버
 *
 * 사용 방법
 *  1. 구글 시트(달러·엔화 투자 장부)를 연다.
 *  2. 확장 프로그램 → Apps Script 를 열고 이 코드를 모두 붙여넣은 뒤 저장한다.
 *  3. 오른쪽 위 [배포] → [새 배포] → 유형 [웹 앱]
 *     - 실행 계정: 나
 *     - 액세스 권한: 모든 사용자
 *     → [배포] 후 웹 앱 URL(.../exec)을 복사한다.
 *  4. 장부 웹페이지의 ⚙ 설정 → 구글 시트 동기화에 그 URL을 붙여넣고 [연결 및 불러오기]를 누른다.
 *
 *  · state_json 시트의 A1 셀에 전체 장부 JSON이 저장됩니다.
 *  · USD_진행중 · USD_완료 · KRWUSD_진행중 · KRWUSD_완료 · JPY_진행중 · JPY_완료 탭은 사람이 보기 쉽게 매번 새로 그려집니다.
 */

var SPREADSHEET_ID = ''; // 비워 두면 이 스크립트가 붙어 있는 시트(확장 프로그램 → Apps Script)를 사용합니다.

var STATE_SHEET_NAME = 'state_json';
var BASE_FEE_PCT = 1.5;
var CURRENCIES = [
  { code: 'usd', fxUnit: 'USD', tab: 'USD', name: '달러', unit: 1, decimals: 2, basis: '1달러', rateDec: 2, fxDec: 2, defaultRate: 1333 },
  // 원화투자(USD) — 역방향: 달러를 팔아 원화를 확보(매도 진입)한 뒤 환율이 내려가면 재매수(청산)
  { code: 'krw_usd', fxUnit: 'USD', tab: 'KRWUSD', name: '원화투자(USD)', unit: 1, decimals: 2, basis: '1달러', rateDec: 2, fxDec: 2, defaultRate: 1333, inverse: true },
  { code: 'jpy', fxUnit: 'JPY', tab: 'JPY', name: '엔화', unit: 100, decimals: 0, basis: '100엔', rateDec: 2, fxDec: 0, defaultRate: 821 }
];

/* ---------- entry points ---------- */

function doGet(e) {
  try {
    var book = getBook_();
    var sheet = ensureSheet_(book, STATE_SHEET_NAME);
    var raw = String(sheet.getRange('A1').getValue() || '').trim();
    if (!raw) {
      return jsonOut_({ ok: true, state: null, updatedAt: null, empty: true });
    }
    var parsed = JSON.parse(raw);
    var keys = null;
    if (parsed && typeof parsed === 'object' && parsed.keys && typeof parsed.keys === 'object') keys = parsed.keys;
    else if (parsed && typeof parsed === 'object') keys = parsed;
    if (!keys) return jsonOut_({ ok: true, state: null, updatedAt: null, empty: true });
    return jsonOut_({
      ok: true,
      state: { keys: keys },
      updatedAt: parsed && parsed.updatedAt ? parsed.updatedAt : null
    });
  } catch (err) {
    return jsonOut_({ ok: false, error: errorText_(err) });
  }
}

function doPost(e) {
  var lock = null;
  try {
    var body = e && e.postData && e.postData.contents ? e.postData.contents : '';
    var payload = JSON.parse(body || '{}');
    var keys = payload && payload.keys && typeof payload.keys === 'object' ? payload.keys : null;
    if (!keys) throw new Error('동기화 데이터(keys)가 없습니다.');

    var clean = {};
    Object.keys(keys).forEach(function (k) {
      if (k.indexOf('fx7_') !== 0) return;
      if (k.indexOf('fx7_sync_') === 0) return;
      if (keys[k] == null) return;
      clean[k] = String(keys[k]);
    });

    lock = LockService.getScriptLock();
    try { lock.waitLock(20000); } catch (lockErr) { /* 잠금을 못 잡아도 저장은 시도합니다. */ }

    var updatedAt = new Date().toISOString();
    var book = getBook_();
    var stateSheet = ensureSheet_(book, STATE_SHEET_NAME);
    stateSheet.getRange('A1').setNumberFormat('@').setValue(JSON.stringify({ keys: clean, updatedAt: updatedAt }));
    stateSheet.getRange('A2').setValue('마지막 동기화: ' + formatKst_(new Date()) + ' · 저장된 항목 ' + Object.keys(clean).length + '개');

    try {
      renderAllTabs_(book, clean, updatedAt);
    } catch (renderErr) {
      // 사람이 보는 탭 갱신이 실패해도 A1의 원본 JSON은 이미 저장됐습니다.
      Logger.log('renderAllTabs_ error: ' + errorText_(renderErr));
    }
    return jsonOut_({ ok: true, updatedAt: updatedAt });
  } catch (err) {
    return jsonOut_({ ok: false, error: errorText_(err) });
  } finally {
    if (lock) { try { lock.releaseLock(); } catch (releaseErr) {} }
  }
}

/* ---------- helpers ---------- */

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function errorText_(err) {
  return String(err && err.message ? err.message : err);
}

function getBook_() {
  if (SPREADSHEET_ID) return SpreadsheetApp.openById(SPREADSHEET_ID);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  throw new Error('스프레드시트를 찾을 수 없습니다. 시트의 [확장 프로그램 → Apps Script]에서 이 스크립트를 붙여넣거나 SPREADSHEET_ID를 채워 주세요.');
}

function ensureSheet_(book, name) {
  var sh = book.getSheetByName(name);
  if (!sh) sh = book.insertSheet(name);
  return sh;
}

function parseJson_(text) {
  if (text == null) return null;
  try { return JSON.parse(String(text)); } catch (e) { return null; }
}

function num_(v, fallback) {
  var n = Number(v);
  return isFinite(n) ? n : fallback;
}

function clamp_(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

function rnd_(v, d) {
  var p = Math.pow(10, d);
  var r = Math.round((v + (v >= 0 ? 1 : -1) * Number.EPSILON) * p) / p;
  return r === 0 ? 0 : r;
}

function formatKst_(date) {
  try {
    return Utilities.formatDate(date, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  } catch (e) {
    return Utilities.formatDate(date, 'GMT+9', 'yyyy-MM-dd HH:mm:ss');
  }
}

function wonText_(v) {
  var n = Math.round(Number(v) || 0);
  var s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (n < 0 ? '-' : '') + s + '원';
}

function signedWonText_(v) {
  var n = Math.round(Number(v) || 0);
  var s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (n > 0 ? '+' : n < 0 ? '-' : '') + s + '원';
}

function pctText_(v) {
  var n = Number(v) || 0;
  var s = Math.abs(n).toFixed(2);
  return (n > 0 ? '+' : n < 0 ? '-' : '') + s + '%';
}

function fxText_(v, cur) {
  var n = Number(v) || 0;
  var neg = n < 0;
  var a = Math.abs(n).toFixed(cur.decimals);
  var parts = a.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-' : '') + parts.join('.');
}

function loadCfg_(keys, cur) {
  var cfg = { rate: cur.defaultRate, spread: 0, waiver: 100 };
  var parsed = parseJson_(keys['fx7_' + cur.code + '_cfg']);
  if (parsed && typeof parsed === 'object') {
    var r = Number(parsed.rate);
    if (isFinite(r) && r > 0) cfg.rate = r;
    if (parsed.spread !== undefined && isFinite(Number(parsed.spread))) cfg.spread = Number(parsed.spread);
    if (parsed.waiver !== undefined && isFinite(Number(parsed.waiver))) cfg.waiver = Number(parsed.waiver);
  }
  return cfg;
}

function evalSellRate_(cfg) {
  var spread = clamp_(num_(cfg.spread, 0), 0, 100);
  var waiver = clamp_(num_(cfg.waiver, 0), 0, 100);
  var feePct = BASE_FEE_PCT * (1 - waiver / 100);
  return num_(cfg.rate, 0) * (1 - spread / 100) * (1 - feePct / 100);
}

/**
 * 평가 환율. 일반 통화는 매도 시 적용되는 환율(현재 환율 × 계수),
 * 역방향(inverse: 원화투자)은 확보 원화로 달러를 되살 때의 평가 재매수 환율(현재 환율 ÷ 계수).
 * 스프레드 0% · 우대 100%이면 둘 다 현재 환율 그대로입니다.
 */
function evalRateFor_(cfg, inverse) {
  var spread = clamp_(num_(cfg.spread, 0), 0, 100);
  var waiver = clamp_(num_(cfg.waiver, 0), 0, 100);
  var feePct = BASE_FEE_PCT * (1 - waiver / 100);
  var f = (1 - spread / 100) * (1 - feePct / 100);
  var rate = num_(cfg.rate, 0);
  if (!(f > 0)) return rate;
  return inverse ? rate / f : rate * f;
}

function collectActives_(keys, code) {
  var prefix = 'fx7_' + code + '_active_';
  var out = [];
  Object.keys(keys).forEach(function (k) {
    if (k.indexOf(prefix) !== 0) return;
    var t = parseJson_(keys[k]);
    if (!t || typeof t !== 'object') return;
    var rate = Number(t.rate), fx = Number(t.fx);
    if (!(rate > 0) || !(fx > 0)) return;
    out.push({
      id: k.slice(prefix.length),
      date: typeof t.date === 'string' ? t.date : '',
      rate: rate,
      fx: fx,
      memo: typeof t.memo === 'string' ? t.memo : '',
      stockFx: isFinite(Number(t.stockFx)) ? Math.max(0, Number(t.stockFx)) : 0,
      shortTotal: isFinite(Number(t.shortTotal)) ? Number(t.shortTotal) : 0,
      createdAt: typeof t.createdAt === 'string' ? t.createdAt : ''
    });
  });
  out.sort(function (a, b) {
    return String(b.createdAt || '').localeCompare(String(a.createdAt || '')) || String(b.id).localeCompare(String(a.id));
  });
  return out;
}

function collectDones_(keys, code) {
  var prefix = 'fx7_' + code + '_done_';
  var out = [];
  Object.keys(keys).forEach(function (k) {
    if (k.indexOf(prefix) !== 0) return;
    var d = parseJson_(keys[k]);
    if (!d || typeof d !== 'object') return;
    var fx = Number(d.fx), sellRate = Number(d.sellRate), buyRate = Number(d.buyRate);
    if (!(fx > 0) || !(sellRate > 0) || !(buyRate > 0)) return;
    out.push({
      id: k.slice(prefix.length),
      partial: !!d.partial,
      date: typeof d.date === 'string' ? d.date : '',
      buyRate: buyRate,
      fx: fx,
      cost: Number(d.cost) || 0,
      sellRate: sellRate,
      sellDate: typeof d.sellDate === 'string' ? d.sellDate : '',
      proceeds: Number(d.proceeds) || 0,
      pnl: Number(d.pnl) || 0,
      pnlPct: Number(d.pnlPct) || 0,
      memo: typeof d.memo === 'string' ? d.memo : '',
      createdAt: typeof d.createdAt === 'string' ? d.createdAt : ''
    });
  });
  out.sort(function (a, b) {
    return String(b.sellDate || '').localeCompare(String(a.sellDate || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')) || String(b.id).localeCompare(String(a.id));
  });
  return out;
}

/* ---------- readable tabs ---------- */

function renderAllTabs_(book, keys, updatedAt) {
  var stamp = '마지막 동기화 ' + formatKst_(updatedAt ? new Date(updatedAt) : new Date()) + ' (KST)';
  CURRENCIES.forEach(function (cur) {
    var cfg = loadCfg_(keys, cur);
    var actives = collectActives_(keys, cur.code);
    var dones = collectDones_(keys, cur.code);
    renderActiveTab_(book, cur, cfg, actives, stamp);
    renderDoneTab_(book, cur, dones, stamp);
  });
}

function styleHeader_(sheet, row, cols) {
  sheet.getRange(row, 1, 1, cols)
    .setFontWeight('bold')
    .setBackground('#E8EEF7')
    .setFontColor('#1F2937')
    .setVerticalAlignment('middle');
  sheet.setFrozenRows(row);
}

function renderActiveTab_(book, cur, cfg, actives, stamp) {
  var sheet = ensureSheet_(book, cur.tab + '_진행중');
  sheet.clear();
  sheet.setFrozenRows(0);

  var inv = !!cur.inverse;
  var fxUnit = cur.fxUnit || cur.tab;
  var evalRate = evalRateFor_(cfg, inv);
  var totalFx = 0, totalCost = 0, totalValue = 0, stockFx = 0;
  actives.forEach(function (t) {
    totalFx += t.fx;
    totalCost += t.fx / cur.unit * t.rate;
    totalValue += t.fx / cur.unit * evalRate;
    stockFx += t.stockFx;
  });
  // 일반: 평가 손익 = 평가 가치 − 매입 원화 / 역방향: 확보 원화 − 재매수 환산 원화
  var pnl = totalFx > 0 ? (inv ? totalCost - totalValue : totalValue - totalCost) : 0;
  var pnlPct = totalCost > 0 ? pnl / totalCost * 100 : 0;

  sheet.getRange('A1').setValue(cur.tab + ' ' + cur.name + ' 진행 중 거래').setFontWeight('bold').setFontSize(14);
  sheet.getRange('A2').setValue(
    stamp + ' · 현재 환율 ' + cfg.rate + '원/' + cur.basis + ' · ' + (inv ? '평가 재매수 환율 ' : '평가 환율 ') + rnd_(evalRate, 2) + '원/' + cur.basis +
    ' · 진행 중 ' + actives.length + '건 · ' + (inv ? '매도 ' : '보유 ') + fxUnit + ' ' + fxText_(totalFx, cur) +
    ' · ' + (inv ? '확보 ' : '매입 ') + wonText_(totalCost) + ' · 평가 손익 ' + signedWonText_(pnl) + ' (' + pctText_(pnlPct) + ')' +
    (stockFx > 0 ? ' · 주식 보유 ' + fxUnit + ' ' + fxText_(stockFx, cur) : '')
  ).setFontColor('#6B7280');

  var header = inv
    ? ['매도일', '매도 환율(원/' + cur.basis + ')', '매도 외화(' + fxUnit + ')', '확보 원화(원)', '평가 손익(원)', '수익률(%)', '주식 보유(' + fxUnit + ')', '선매수 조정(원)', '메모']
    : ['매수일', '매수 환율(원/' + cur.basis + ')', '보유 외화(' + fxUnit + ')', '매입 원화(원)', '평가 손익(원)', '수익률(%)', '주식 보유(' + fxUnit + ')', '공매도 조정(원)', '메모'];
  sheet.getRange(3, 1, 1, header.length).setValues([header]);
  styleHeader_(sheet, 3, header.length);

  if (!actives.length) {
    sheet.getRange('A4').setValue('진행 중인 거래가 없습니다.').setFontColor('#9CA3AF');
  } else {
    var rows = actives.map(function (t) {
      var cost = t.fx / cur.unit * t.rate;
      var value = t.fx / cur.unit * evalRate;
      var p = inv ? cost - value : value - cost;
      var pct = cost > 0 ? p / cost * 100 : 0;
      return [
        t.date,
        rnd_(t.rate, 2),
        rnd_(t.fx, cur.decimals),
        Math.round(cost),
        Math.round(p),
        rnd_(pct, 2),
        rnd_(t.stockFx, cur.decimals),
        rnd_(t.shortTotal, 2),
        t.memo
      ];
    });
    sheet.getRange(4, 1, rows.length, header.length).setValues(rows);
    var last = 3 + rows.length;
    sheet.getRange(4, 2, rows.length, 1).setNumberFormat('0.00');
    sheet.getRange(4, 3, rows.length, 1).setNumberFormat(cur.decimals ? '#,##0.00' : '#,##0');
    sheet.getRange(4, 4, rows.length, 2).setNumberFormat('#,##0');
    sheet.getRange(4, 6, rows.length, 1).setNumberFormat('0.00');
    sheet.getRange(4, 7, rows.length, 1).setNumberFormat(cur.decimals ? '#,##0.00' : '#,##0');
    sheet.getRange(4, 8, rows.length, 1).setNumberFormat('0.00');
    sheet.getRange(4, 5, rows.length, 1).setFontColor('#111827');
    if (last > 1000) { /* 시트 행이 부족하면 자동으로 늘립니다. */ }
  }

  var widths = [96, 128, 120, 120, 120, 84, 120, 112, 240];
  widths.forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });
}

function renderDoneTab_(book, cur, dones, stamp) {
  var sheet = ensureSheet_(book, cur.tab + '_완료');
  sheet.clear();
  sheet.setFrozenRows(0);

  var inv = !!cur.inverse;
  var fxUnit = cur.fxUnit || cur.tab;
  var totalCost = 0, totalPnl = 0;
  dones.forEach(function (d) { totalCost += d.cost; totalPnl += d.pnl; });
  var totalPct = totalCost > 0 ? totalPnl / totalCost * 100 : 0;

  sheet.getRange('A1').setValue(cur.tab + ' ' + cur.name + ' 완료 거래').setFontWeight('bold').setFontSize(14);
  sheet.getRange('A2').setValue(
    stamp + ' · 완료 ' + dones.length + '건 · 확정 손익 ' + signedWonText_(totalPnl) + ' (' + pctText_(totalPct) + ')'
  ).setFontColor('#6B7280');

  var header = inv
    ? ['완료일', '구분', '매도일', '매도가(원)', '재매수가(원)', '수량(' + fxUnit + ')', '확보 원화(원)', '재매수 원화(원)', '확정 손익(원)', '수익률(%)', '메모']
    : ['완료일', '구분', '매수일', '매수가(원)', '매도가(원)', '수량(' + fxUnit + ')', '매입 원화(원)', '매도 금액(원)', '확정 손익(원)', '수익률(%)', '메모'];
  sheet.getRange(3, 1, 1, header.length).setValues([header]);
  styleHeader_(sheet, 3, header.length);

  if (!dones.length) {
    sheet.getRange('A4').setValue('완료된 거래가 없습니다.').setFontColor('#9CA3AF');
  } else {
    var rows = dones.map(function (d) {
      return [
        d.sellDate,
        inv ? (d.partial ? '분할 재매수' : '전액 재매수') : (d.partial ? '분할 매도' : '전액 매도'),
        d.date,
        rnd_(d.buyRate, 2),
        rnd_(d.sellRate, 2),
        rnd_(d.fx, cur.decimals),
        Math.round(d.cost),
        Math.round(d.proceeds),
        Math.round(d.pnl),
        rnd_(d.pnlPct, 2),
        d.memo
      ];
    });
    sheet.getRange(4, 1, rows.length, header.length).setValues(rows);
    sheet.getRange(4, 4, rows.length, 2).setNumberFormat('0.00');
    sheet.getRange(4, 6, rows.length, 1).setNumberFormat(cur.decimals ? '#,##0.00' : '#,##0');
    sheet.getRange(4, 7, rows.length, 3).setNumberFormat('#,##0');
    sheet.getRange(4, 10, rows.length, 1).setNumberFormat('0.00');
  }

  var widths = [96, 84, 96, 108, 108, 108, 120, 120, 120, 84, 240];
  widths.forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });
}
