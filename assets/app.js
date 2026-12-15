/* UI 글루 코드 — 계산은 assets/calc.js */
(function () {
  'use strict';

  var TC = window.TaxCalc;
  var $ = function (id) { return document.getElementById(id); };

  function won(n) {
    if (!isFinite(n)) n = 0;
    return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function wonUnit(n) { return won(n) + '원'; }
  function manwon(n) {
    var m = n / 10000;
    var s = (Math.round(m * 10) / 10).toString();
    return s.replace(/\.0$/, '') + '만원';
  }
  function digits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }

  // 숫자 입력: 콤마 자동 표시
  function bindNumberInput(el) {
    if (!el) return;
    el.addEventListener('input', function () {
      var d = digits(el.value).replace(/^0+(?=\d)/, '');
      el.value = d ? won(Number(d)) : '';
      // 커서를 끝으로
      try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {}
    });
  }

  /* ---------------- 탭 ---------------- */
  var tabs = {
    card: { btn: $('tab-card'), panel: $('card-calc') },
    rent: { btn: $('tab-rent'), panel: $('rent-calc') }
  };

  function activateTab(name, focus) {
    Object.keys(tabs).forEach(function (k) {
      var t = tabs[k];
      var on = k === name;
      t.btn.setAttribute('aria-selected', on ? 'true' : 'false');
      t.btn.tabIndex = on ? 0 : -1;
      t.panel.hidden = !on;
    });
    if (focus) tabs[name].btn.focus();
  }

  Object.keys(tabs).forEach(function (k, i) {
    var btn = tabs[k].btn;
    btn.addEventListener('click', function () { activateTab(k); });
    btn.addEventListener('keydown', function (e) {
      var keys = Object.keys(tabs);
      var idx = keys.indexOf(k);
      var next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = keys[(idx + 1) % keys.length];
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = keys[(idx - 1 + keys.length) % keys.length];
      if (e.key === 'Home') next = keys[0];
      if (e.key === 'End') next = keys[keys.length - 1];
      if (next) { e.preventDefault(); activateTab(next, true); }
    });
  });

  document.querySelectorAll('[data-tab-link]').forEach(function (a) {
    a.addEventListener('click', function () {
      activateTab(a.getAttribute('data-tab-link'));
    });
  });

  function hashTab() {
    var h = (location.hash || '').replace('#', '');
    if (h === 'rent-calc') activateTab('rent');
    else if (h === 'card-calc') activateTab('card');
  }

  /* ---------------- 신용카드 계산기 ---------------- */
  var cc = {
    salary: $('ccSalary'), credit: $('ccCredit'), debit: $('ccDebit'),
    culture: $('ccCulture'), market: $('ccMarket'), transit: $('ccTransit')
  };
  Object.keys(cc).forEach(function (k) { bindNumberInput(cc[k]); });

  var savingsBody = $('ccSavingTable').querySelector('tbody');
  var SAVING_RATES = [0.06, 0.15, 0.24, 0.35, 0.38];
  var lastCard = null;
  var lastRent = null;
  var SITE_URL = 'https://eilseok.github.io/tax-calc-kr/';
  var SITE_NAME = '2026년 귀속 연말정산 계산기';

  function childChecked() {
    var el = document.querySelector('input[name="ccChildren"]:checked');
    return el ? Number(el.value) : 0;
  }

  function renderCard() {
    var salary = Number(digits(cc.salary.value)) || 0;
    var over70 = salary > 70000000;

    // 문화체육 필드 상태
    cc.culture.disabled = over70;
    var cultNote = $('ccCultureNote');
    cultNote.classList.toggle('warn', over70);
    cultNote.textContent = over70
      ? '총급여 7,000만원 초과 — 문화체육 사용액은 30% 공제 대상이 아니어서 신용카드 사용분으로 합산해 15%만 적용됩니다.'
      : '총급여 7,000만원 이하만 30% 공제 대상입니다(수영장·헬스장 포함).';

    $('ccSalaryNote').textContent = over70
      ? '총급여 7,000만원 초과 — 기본한도 250만원(자녀 1명 275만원·2명 이상 300만원), 추가한도 200만원이 적용됩니다.'
      : '총급여 7,000만원 이하 — 기본한도 300만원(자녀 1명 350만원·2명 이상 400만원), 추가한도 300만원이 적용됩니다.';

    var r = TC.cardDeduction({
      salary: salary,
      children: childChecked(),
      credit: Number(digits(cc.credit.value)) || 0,
      debit: Number(digits(cc.debit.value)) || 0,
      culture: Number(digits(cc.culture.value)) || 0,
      market: Number(digits(cc.market.value)) || 0,
      transit: Number(digits(cc.transit.value)) || 0
    });

    $('ccTotal').textContent = won(r.total);
    lastCard = r;
    $('ccThreshold').textContent = wonUnit(r.threshold);
    $('ccOver').textContent = wonUnit(r.overThreshold);
    $('ccBase').textContent = wonUnit(r.base);
    $('ccLimit').textContent = wonUnit(r.baseLimit + r.extra);

    var sub = $('ccSub');
    if (r.totalUsage === 0) {
      sub.textContent = '금액을 입력하면 바로 계산됩니다.';
    } else if (r.base === 0) {
      sub.textContent = '아직 공제가 발생하지 않습니다.';
    } else if (r.extra > 0) {
      sub.textContent = '기본한도 ' + manwon(r.capped) + ' + 추가한도 ' + manwon(r.extra) + '이 적용되었습니다.';
    } else if (r.surplus > 0) {
      sub.textContent = '공제액이 기본한도(' + manwon(r.baseLimit) + ')를 넘어 한도까지만 인정됩니다.';
    } else {
      sub.textContent = '한도 안에서 전액 공제됩니다.';
    }

    // 진행 바: 사용액 / 최저사용금액
    var pct = r.threshold > 0 ? Math.min(100, (r.totalUsage / r.threshold) * 100) : 0;
    $('ccBar').style.width = pct.toFixed(1) + '%';
    $('ccBarText').textContent = wonUnit(r.totalUsage) + ' / ' + wonUnit(r.threshold);
    $('ccBar').style.background = pct >= 100
      ? 'linear-gradient(90deg,#0fbf8f,#5b7cff)'
      : 'linear-gradient(90deg,#f0a020,#ffcf7a)';

    // 세율별 절세액
    var active = SAVING_RATES.filter(function (x) { return x <= r.marginalRate + 1e-9; }).pop();
    var rows = '';
    SAVING_RATES.forEach(function (rate) {
      var s = Math.round(r.total * rate);
      var withLocal = Math.round(s * 1.1);
      rows += '<tr' + (rate === active ? ' data-active="true"' : '') + '>'
        + '<td>' + Math.round(rate * 100) + '%</td>'
        + '<td>' + wonUnit(s) + '</td>'
        + '<td>' + wonUnit(withLocal) + '</td></tr>';
    });
    savingsBody.innerHTML = rows;

    // 안내 문구
    var callout = $('ccCallout');
    if (r.totalUsage === 0) {
      callout.innerHTML = '총급여와 결제 금액을 입력하면 <strong>공제액과 예상 절세액</strong>이 표시됩니다.';
    } else if (r.shortfall > 0) {
      callout.innerHTML = '최저사용금액까지 <strong>' + wonUnit(r.shortfall) + '</strong> 부족해 공제액이 0원입니다. '
        + '연말에 남은 금액을 채우려고 필요 없는 소비를 하는 것은 절세 효과보다 손해입니다.';
    } else if (r.total === 0) {
      callout.innerHTML = '공제 대상 금액이 없습니다. 결제수단 구성을 확인해 보세요.';
    } else {
      var msg = '한계세율 <strong>' + Math.round(r.marginalRate * 100) + '%</strong>로 추정하면 소득세가 약 <strong>'
        + wonUnit(Math.round(r.total * r.marginalRate)) + '</strong> 줄어듭니다.';
      if (r.extra > 0) msg += ' 전통시장·대중교통 추가한도 <strong>' + wonUnit(r.extra) + '</strong>이 반영됐습니다.';
      msg += ' 추정 세율은 근로소득공제·기본공제만 반영한 참고값입니다.';
      callout.innerHTML = msg;
    }

    // 결제수단별 내역
    var body = '';
    var sum = { used: 0, deducted: 0, subject: 0, deduction: 0 };
    r.buckets.forEach(function (b) {
      sum.used += b.used; sum.deducted += b.deducted; sum.subject += b.subject; sum.deduction += b.deduction;
      body += '<tr>'
        + '<td>' + b.label + (b.key === 'credit' && r.cultureFoldedIntoCredit > 0 ? ' (문화체육 포함)' : '') + '</td>'
        + '<td class="rate">' + Math.round(b.rate * 100) + '%</td>'
        + '<td>' + wonUnit(b.used) + '</td>'
        + '<td>' + wonUnit(b.deducted) + '</td>'
        + '<td>' + wonUnit(b.subject) + '</td>'
        + '<td><b>' + wonUnit(b.deduction) + '</b></td>'
        + '</tr>';
    });
    $('ccBreakdown').innerHTML = body;
    $('ccSumUsed').textContent = wonUnit(sum.used);
    $('ccSumDeducted').textContent = wonUnit(sum.deducted);
    $('ccSumSubject').textContent = wonUnit(sum.subject);
    $('ccSumDeduction').textContent = wonUnit(sum.deduction);
  }

  ['input', 'change'].forEach(function (ev) {
    document.getElementById('card-form').addEventListener(ev, renderCard);
  });

  /* ---------------- 월세 계산기 ---------------- */
  var rt = { salary: $('rtSalary'), rent: $('rtRent'), month: $('rtMonth'), months: $('rtMonths') };
  [rt.salary, rt.rent].forEach(bindNumberInput);
  [rt.month, rt.months].forEach(function (el) {
    el.addEventListener('input', function () {
      var d = digits(el.value).replace(/^0+(?=\d)/, '');
      el.value = d;
    });
  });

  function renderRent() {
    var salary = Number(digits(rt.salary.value)) || 0;
    var rent = Number(digits(rt.rent.value)) || 0;
    var r = TC.rentCredit({ salary: salary, annualRent: rent });

    $('rtTotal').textContent = won(r.credit);
    lastRent = r;
    $('rtRate').textContent = r.eligible ? Math.round(r.rate * 100) + '%' : '-';
    $('rtSubject').textContent = wonUnit(r.subject);
    $('rtExcluded').textContent = wonUnit(r.excluded);
    $('rtWithLocal').textContent = wonUnit(r.total);

    var sub = $('rtSub');
    if (!r.eligible) {
      sub.textContent = '총급여 8,000만원을 넘어 공제 대상이 아닙니다.';
    } else if (rent === 0) {
      sub.textContent = '연간 월세액을 입력하면 바로 계산됩니다.';
    } else if (r.excluded > 0) {
      sub.textContent = '연 1,000만원 한도를 넘는 ' + wonUnit(r.excluded) + '은 공제에서 제외됩니다.';
    } else {
      sub.textContent = '산출세액에서 직접 차감되는 금액입니다.';
    }

    var callout = $('rtCallout');
    if (!r.eligible) {
      callout.innerHTML = '월세 세액공제는 <strong>총급여 8,000만원(종합소득금액 7,000만원) 이하</strong> 근로자가 대상입니다. '
        + '대상이 아니면 월세를 카드·현금영수증으로 결제해 신용카드 소득공제로 반영하는 방법을 검토하세요.';
    } else if (rent === 0) {
      callout.innerHTML = '위에 <strong>월세와 개월 수</strong>를 넣고 적용을 누르면 연간 월세액이 자동으로 채워집니다.';
    } else {
      var monthly = Math.floor(r.credit / 12);
      callout.innerHTML = '월 평균 <strong>' + wonUnit(monthly) + '</strong>씩 돌려받는 셈입니다. '
        + '지방소득세(소득세의 10%)까지 줄어든 금액은 <strong>' + wonUnit(r.total) + '</strong>입니다. '
        + '산출세액이 공제액보다 적으면 그만큼만 공제됩니다.';
    }
  }

  document.getElementById('rent-form').addEventListener('input', renderRent);

  $('rtApplyBtn').addEventListener('click', function () {
    var m = Number(digits(rt.month.value)) || 0;      // 만원
    var n = Number(digits(rt.months.value)) || 0;     // 개월
    if (n > 12) { n = 12; rt.months.value = '12'; }
    var annual = m * 10000 * n;
    rt.rent.value = won(annual);
    renderRent();
    rt.rent.focus();
  });

  /* ---------------- 퀵 프리셋 ---------------- */
  document.querySelectorAll('.quick').forEach(function (box) {
    var targetId = box.getAttribute('data-target');
    if (!targetId) return;
    box.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-value]');
      if (!btn) return;
      var el = $(targetId);
      el.value = won(Number(btn.getAttribute('data-value')));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });

  /* ---------------- 결과 공유·복사 ---------------- */
  function childLabel(r) {
    if (r.children >= 2) return '자녀 2명 이상';
    if (r.children === 1) return '자녀 1명';
    return '자녀 없음';
  }

  function cardSummary() {
    var r = lastCard;
    if (!r) return '';
    var lines = ['[' + SITE_NAME + '] 신용카드 등 소득공제'];
    lines.push('· 총급여 ' + wonUnit(r.salary) + ' · ' + childLabel(r));
    lines.push('· 연간 카드·현금영수증 사용액 ' + wonUnit(r.totalUsage) + ' (최저사용금액 ' + wonUnit(r.threshold) + ')');
    if (r.total === 0) {
      lines.push('· 예상 소득공제 0원 — 사용액이 총급여의 25%를 넘지 않아 공제가 없습니다.');
    } else {
      lines.push('· 예상 소득공제 ' + wonUnit(r.total) + (r.extra > 0 ? ' (기본한도 + 추가한도 ' + wonUnit(r.extra) + ' 포함)' : ''));
      var tax = Math.round(r.total * r.marginalRate);
      lines.push('· 한계세율 ' + Math.round(r.marginalRate * 100) + '% 추정 → 소득세 약 ' + wonUnit(tax)
        + ' 절세 (지방소득세 포함 ' + wonUnit(Math.round(tax * 1.1)) + ')');
    }
    lines.push('👉 내 공제액 1분 계산: ' + SITE_URL);
    return lines.join('\n');
  }

  function rentSummary() {
    var r = lastRent;
    if (!r) return '';
    var lines = ['[' + SITE_NAME + '] 월세 세액공제'];
    lines.push('· 총급여 ' + wonUnit(r.salary) + ' · 연간 월세 ' + wonUnit(r.annualRent));
    if (!r.eligible) {
      lines.push('· 총급여 8,000만원 초과 → 월세 세액공제 대상 아님');
    } else if (r.credit === 0) {
      lines.push('· 연간 월세액을 입력하면 세액공제액이 계산됩니다.');
    } else {
      lines.push('· 공제율 ' + Math.round(r.rate * 100) + '% → 세액공제 ' + wonUnit(r.credit)
        + ' (지방소득세 포함 ' + wonUnit(r.total) + ')'
        + (r.excluded > 0 ? ' · 한도 초과 ' + wonUnit(r.excluded) + ' 제외' : ''));
      lines.push('· 월 평균 약 ' + wonUnit(Math.floor(r.credit / 12)) + ' 환급');
    }
    lines.push('👉 내 월세 공제액 1분 계산: ' + SITE_URL);
    return lines.join('\n');
  }

  function summaryOf(kind) {
    return kind === 'rent' ? rentSummary() : cardSummary();
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) resolve(); else reject(new Error('copy-failed'));
    });
  }

  var statusTimers = {};
  function showStatus(kind, msg) {
    var el = $(kind === 'rent' ? 'rtShareStatus' : 'ccShareStatus');
    if (!el) return;
    el.textContent = msg;
    clearTimeout(statusTimers[kind]);
    statusTimers[kind] = setTimeout(function () { el.textContent = ''; }, 6000);
  }

  function doCopy(kind) {
    var text = summaryOf(kind);
    if (!text) return;
    copyText(text).then(function () {
      showStatus(kind, '결과 요약을 복사했어요. 카카오톡·블로그·카페에 붙여넣기 하세요.');
    }, function () {
      showStatus(kind, '복사가 막혔어요. 화면의 금액을 직접 선택해 복사해 주세요.');
    });
  }

  function doShare(kind) {
    var text = summaryOf(kind);
    if (!text) return;
    var title = kind === 'rent' ? '월세 세액공제 계산 결과' : '신용카드 소득공제 계산 결과';
    if (navigator.share) {
      navigator.share({ title: title, text: text, url: SITE_URL }).then(function () {
        showStatus(kind, '공유 창을 열었어요.');
      }, function (err) {
        if (err && err.name === 'AbortError') return; // 사용자가 취소
        copyText(text).then(function () {
          showStatus(kind, '공유 기능을 쓸 수 없어 결과 요약을 복사했어요.');
        }, function () {
          showStatus(kind, '공유가 막혔어요. 결과 요약 복사하기를 눌러 보세요.');
        });
      });
      return;
    }
    copyText(text).then(function () {
      showStatus(kind, '이 브라우저는 공유 창이 없어 결과 요약을 복사했어요.');
    }, function () {
      showStatus(kind, '공유가 막혔어요. 결과 요약 복사하기를 눌러 보세요.');
    });
  }

  [['ccShareBtn', 'card'], ['rtShareBtn', 'rent']].forEach(function (p) {
    var el = $(p[0]);
    if (el) el.addEventListener('click', function () { doShare(p[1]); });
  });
  [['ccCopyBtn', 'card'], ['rtCopyBtn', 'rent']].forEach(function (p) {
    var el = $(p[0]);
    if (el) el.addEventListener('click', function () { doCopy(p[1]); });
  });

  /* ---------------- 시작 ---------------- */
  hashTab();
  window.addEventListener('hashchange', hashTab);
  renderCard();
  renderRent();
})();
