/*
 * 2026년 귀속 연말정산 계산 로직
 * - 신용카드 등 사용금액 소득공제: 조세특례제한법 제126조의2
 *   (2025. 12. 23. 개정, 2026. 1. 1. 이후 사용분부터 적용)
 * - 월세액 세액공제: 조세특례제한법 제95조의2
 * 계산은 원 단위 정수로 처리하고, 최종 금액은 원 미만 절사합니다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TaxCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var WON = 1;

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (!v) return 0;
    var n = Number(String(v).replace(/[^0-9.-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  // 근로소득공제 (소득세법 제47조) — 추정 세율 안내용
  function earnedIncomeDeduction(salary) {
    var d;
    if (salary <= 5000000) d = salary * 0.7;
    else if (salary <= 15000000) d = 3500000 + (salary - 5000000) * 0.4;
    else if (salary <= 45000000) d = 7500000 + (salary - 15000000) * 0.15;
    else if (salary <= 100000000) d = 12000000 + (salary - 45000000) * 0.05;
    else d = 14750000 + (salary - 100000000) * 0.02;
    return Math.min(d, 20000000);
  }

  var BRACKETS = [
    { upTo: 14000000, rate: 0.06 },
    { upTo: 50000000, rate: 0.15 },
    { upTo: 88000000, rate: 0.24 },
    { upTo: 150000000, rate: 0.35 },
    { upTo: 300000000, rate: 0.38 },
    { upTo: 500000000, rate: 0.40 },
    { upTo: 1000000000, rate: 0.42 },
    { upTo: Infinity, rate: 0.45 }
  ];

  // 총급여로 적용 한계세율을 '추정'한다 (근로소득공제·기본공제·사회보험료만 반영한 참고값)
  function estimateMarginalRate(salary) {
    if (salary <= 0) return 0.06;
    var taxable = salary - earnedIncomeDeduction(salary) - 1500000 - salary * 0.085;
    if (taxable < 0) taxable = 0;
    for (var i = 0; i < BRACKETS.length; i++) {
      if (taxable <= BRACKETS[i].upTo) return BRACKETS[i].rate;
    }
    return 0.45;
  }

  function childKey(children) {
    var c = Math.floor(num(children));
    if (c >= 2) return 2; // 2명 이상은 한도 동일
    if (c === 1) return 1;
    return 0;
  }

  function baseLimitOf(salary, children) {
    var low = salary <= 70000000;
    var k = childKey(children);
    // 2026년 귀속: 기본한도 + 자녀등 1명당 50만원(7천만원 초과 25만원), 최대 2명분
    if (low) return [3000000, 3500000, 4000000][k];
    return [2500000, 2750000, 3000000][k];
  }

  /**
   * 신용카드 등 사용금액 소득공제
   * @param {Object} o salary, children(0|1|2+), credit, debit, culture, market, transit
   */
  function cardDeduction(o) {
    o = o || {};
    var salary = Math.max(0, Math.floor(num(o.salary)));
    var children = childKey(o.children);
    var low = salary <= 70000000;
    var credit = Math.max(0, Math.floor(num(o.credit)));
    var debit = Math.max(0, Math.floor(num(o.debit)));
    var cultureIn = Math.max(0, Math.floor(num(o.culture)));
    var market = Math.max(0, Math.floor(num(o.market)));
    var transit = Math.max(0, Math.floor(num(o.transit)));

    // 총급여 7천만원 초과자는 문화체육 사용분 30% 공제 대상이 아니다.
    // (카드로 결제한 금액이므로 신용카드 사용분 15%로만 반영)
    var cultureEligible = low;
    var culture = cultureEligible ? cultureIn : 0;
    var creditEff = credit + (cultureEligible ? 0 : cultureIn);

    var threshold = Math.floor(salary * 0.25); // 최저사용금액
    var total = creditEff + debit + culture + market + transit;
    var overThreshold = Math.max(0, total - threshold);

    var buckets = [
      { key: 'credit', label: '신용카드', rate: 0.15, used: creditEff },
      { key: 'debit', label: '체크카드·현금영수증', rate: 0.30, used: debit },
      { key: 'culture', label: '문화체육', rate: 0.30, used: culture },
      { key: 'market', label: '전통시장', rate: 0.40, used: market },
      { key: 'transit', label: '대중교통', rate: 0.40, used: transit }
    ];

    // 최저사용금액은 공제율이 낮은 항목부터 차감 (조특법 §126의2②6호)
    var remain = threshold;
    var base = 0;
    buckets.forEach(function (b) {
      var taken = Math.min(b.used, remain);
      remain -= taken;
      b.deducted = taken;               // 최저사용금액에 충당된 금액
      b.subject = b.used - taken;       // 공제율이 적용되는 금액
      b.deduction = Math.floor(b.subject * b.rate);
      base += b.deduction;
    });

    var baseLimit = baseLimitOf(salary, children);
    var capped = Math.min(base, baseLimit);

    // 추가한도: 한도 초과액 vs (전통시장+대중교통(+문화체육, 7천만원 이하)) 공제액, 상한 300만원/200만원
    var extraEligible = 0;
    buckets.forEach(function (b) {
      if (b.key === 'market' || b.key === 'transit') extraEligible += b.deduction;
      if (b.key === 'culture' && low) extraEligible += b.deduction;
    });
    var extraCap = low ? 3000000 : 2000000;
    var surplus = Math.max(0, base - baseLimit);
    var extra = Math.min(surplus, Math.min(extraEligible, extraCap));
    var totalDeduction = capped + extra;

    return {
      salary: salary,
      children: children,
      lowIncome: low,
      threshold: threshold,
      totalUsage: total,
      overThreshold: overThreshold,
      shortfall: Math.max(0, threshold - total),
      cultureEligible: cultureEligible,
      cultureFoldedIntoCredit: cultureEligible ? 0 : cultureIn,
      buckets: buckets,
      base: base,                       // 한도 적용 전 공제액
      baseLimit: baseLimit,
      capped: capped,
      surplus: surplus,
      extraEligible: extraEligible,
      extraCap: extraCap,
      extra: extra,
      total: totalDeduction,
      marginalRate: estimateMarginalRate(salary)
    };
  }

  var RENT = {
    limit: 10000000,   // 2026년 귀속 연간 월세액 공제 한도
    rateLow: 0.17,     // 총급여 5,500만원 이하
    rateMid: 0.15,     // 5,500만원 초과 ~ 8,000만원 이하
    salaryLow: 55000000,
    salaryMax: 80000000
  };

  /**
   * 월세액 세액공제 (조특법 §95의2)
   * @param {Object} o salary, annualRent
   */
  function rentCredit(o) {
    o = o || {};
    var salary = Math.max(0, Math.floor(num(o.salary)));
    var annualRent = Math.max(0, Math.floor(num(o.annualRent)));

    var rate = 0;
    var eligible = salary > 0 && salary <= RENT.salaryMax;
    if (eligible) rate = salary <= RENT.salaryLow ? RENT.rateLow : RENT.rateMid;

    var subject = Math.min(annualRent, RENT.limit);
    var credit = Math.floor(subject * rate);
    var localTax = Math.floor(credit * 0.1);
    var excluded = Math.max(0, annualRent - RENT.limit);

    return {
      salary: salary,
      annualRent: annualRent,
      eligible: eligible,
      rate: rate,
      limit: RENT.limit,
      subject: subject,
      excluded: excluded,
      credit: credit,
      localTax: localTax,
      total: credit + localTax,
      monthlyAvg: annualRent > 0 ? Math.floor(annualRent / 12) : 0
    };
  }

  return {
    num: num,
    childKey: childKey,
    baseLimitOf: baseLimitOf,
    earnedIncomeDeduction: earnedIncomeDeduction,
    estimateMarginalRate: estimateMarginalRate,
    cardDeduction: cardDeduction,
    rentCredit: rentCredit,
    RENT: RENT,
    BRACKETS: BRACKETS
  };
});
