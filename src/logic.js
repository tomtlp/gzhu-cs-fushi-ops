/* =========================================================================
 * 2027 广州大学计算机复试 · 团队项目与分账系统 —— 纯逻辑层
 * 这个文件不碰 DOM / Vue，可以直接在 Node 里 require 做财务回归测试。
 * 浏览器里挂在 window.FUSHI_LOGIC 上，供 app.js 使用。
 * ========================================================================= */
(function (global) {
  'use strict';

  // ---------------------------------------------------------------- 基础常量
  const ROLE_LABELS = { finance: '财务', dispatcher: '派单', member: '成员' };
  const TRACK_TAGS = ['计院', '网安', 'AI'];
  const TRACK_PREFIX = { 计院: 'CS', 网安: 'WA', AI: 'AI' };
  const LEVEL_TAGS = ['常规有项目', '零项目/跨考', '边缘分'];
  // 可自定义的学生标签选项（存于 data.meta.tagConfig）。默认值与 PRD 一致：
  // tracks = 报考方向（同时用于匹配成员「可带方向」）；levels = 难度 / 风险。
  const DEFAULT_TAG_CONFIG = {
    tracks: TRACK_TAGS.map((name) => ({ name, prefix: TRACK_PREFIX[name] || 'XX' })),
    levels: LEVEL_TAGS.slice()
  };
  const EXPENSE_CATEGORIES = [
    '书籍打印费',
    '快递与包材费',
    '推广宣发费',
    '微信提现手续费',
    '直播或打包补贴',
    '其他团队支出'
  ];

  const DEFAULT_MEMBERS = [
    { id: 'kwh', name: '孔文辉', role: 'finance', tags: ['计院', '网安', 'AI'], accepting: true },
    { id: 'tlp', name: '汤磊平', role: 'dispatcher', tags: ['计院', '网安', 'AI'], accepting: true },
    { id: 'yz', name: '叶哲', role: 'member', tags: ['计院', '网安', 'AI'], accepting: true },
    { id: 'xyt', name: '许裕滔', role: 'member', tags: ['计院', '网安', 'AI'], accepting: true }
  ];

  // 5 类标准套餐（8 个 SKU）。price 为实收；bookPrice 为其中按书价切给「书」的金额。
  const TIER_LIST = [
    {
      code: 'book_early', name: '01 纯书 · 早鸟 99', bizLabel: '纯书 · 早鸟 99',
      price: 99, bookPrice: 99, kind: 'book', earlyBook: true, earlyBundle: false,
      shortName: '早鸟纯书', source: '早鸟纯书'
    },
    {
      code: 'book_reg', name: '01 纯书 · 原价 128', bizLabel: '纯书 · 原价 128',
      price: 128, bookPrice: 128, kind: 'book', earlyBook: false, earlyBundle: false,
      shortName: '原价纯书', source: '原价纯书'
    },
    {
      code: 'plan_only', name: '02 单买 30 分钟规划 129', bizLabel: '单买 30 分钟规划 129',
      price: 129, bookPrice: 0, kind: 'plan', earlyBook: false, earlyBundle: false,
      shortName: '单买30分钟规划', source: '单买30分钟规划'
    },
    {
      code: 'bundle_early', name: '01+02 书+规划 · 早鸟 159', bizLabel: '书+规划 · 早鸟 159',
      price: 159, bookPrice: 99, kind: 'bundle', earlyBook: true, earlyBundle: true,
      shortName: '早鸟组合包', source: '早鸟组合包'
    },
    {
      code: 'bundle_reg', name: '01+02 书+规划 · 原价 188', bizLabel: '书+规划 · 原价 188',
      price: 188, bookPrice: 128, kind: 'bundle', earlyBook: false, earlyBundle: false,
      shortName: '原价组合包', source: '原价组合包'
    },
    {
      code: 'mock_only', name: '04 单买模拟面试 300', bizLabel: '单买模拟面试 300',
      price: 300, bookPrice: 0, kind: 'mock', earlyBook: false, earlyBundle: false,
      shortName: '单买模拟面试', source: '单买多对一模拟'
    },
    {
      code: 'full_1299', name: '03 全程陪跑 · 首批 1299', bizLabel: '全程陪跑 · 首批 1299',
      price: 1299, bookPrice: 99, kind: 'full', earlyBook: false, earlyBundle: false,
      shortName: '首批全程1299', source: '首批全程1299'
    },
    {
      code: 'full_1599', name: '03 全程陪跑 · 后续 1599', bizLabel: '全程陪跑 · 后续 1599',
      price: 1599, bookPrice: 128, kind: 'full', earlyBook: false, earlyBundle: false,
      shortName: '后续全程1599', source: '后续全程1599'
    }
  ];
  const TIER = Object.fromEntries(TIER_LIST.map((t) => [t.code, t]));

  // 三种标准全程：目标总劳务（含 mock 200）与全程主带费。
  // 2026-12-24 调整：全程个人劳务统一为 800 / 1000（含模拟 200），主带费 600 / 800。
  const FULL_LABOR_TOTAL = { 1299: 800, 1599: 1000 };
  const FULL_MENTOR_FEE_DIRECT = { 1299: 600, 1599: 800 };

  // ---------------------------------------------------------------- 基础工具
  const n = (v) => (typeof v === 'number' ? (isFinite(v) ? v : 0) : (parseFloat(v) || 0));
  const round2 = (v) => Math.round((n(v) + Number.EPSILON) * 100) / 100;
  const roundYuan = (v) => Math.round(n(v));
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const sum = (arr, fn) => (arr || []).reduce((a, x) => a + n(fn ? fn(x) : x), 0);

  function fmtMaybe(v) {
    const x = round2(v);
    return Number.isInteger(x) ? String(x) : x.toFixed(2);
  }

  function pad2(v) { return String(v).padStart(2, '0'); }

  function dateStr(d) {
    const x = d instanceof Date ? d : new Date();
    return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`;
  }

  function todayStr() { return dateStr(new Date()); }

  function datePlusDays(days) {
    const d = new Date();
    d.setDate(d.getDate() + n(days));
    return dateStr(d);
  }

  /** ISO 周编号：2027-W08。用于周结单、paidWeek、reimbursedWeek。 */
  function isoWeekLabel(input) {
    const d = input instanceof Date ? input : new Date();
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((t - yearStart) / 86400000) + 1) / 7);
    return `${t.getUTCFullYear()}-W${pad2(week)}`;
  }

  function nextId(prefix, arr, width) {
    let max = 0;
    const w = width || 3;
    (arr || []).forEach((r) => {
      const id = r && r.id ? String(r.id) : '';
      if (id.indexOf(prefix + '-') === 0) {
        const m = id.slice(prefix.length + 1).match(/^(\d+)/);
        if (m) max = Math.max(max, parseInt(m[1], 10));
      }
    });
    return `${prefix}-${String(max + 1).padStart(w, '0')}`;
  }

  // ---------------------------------------------------------------- 学生标签配置
  /** 规整 / 补全可自定义标签；旧数据没有 tagConfig 时回退默认值。 */
  function normalizeTagConfig(raw) {
    const def = clone(DEFAULT_TAG_CONFIG);
    if (!raw || typeof raw !== 'object') return def;
    const tracks = [];
    const seenT = new Set();
    (Array.isArray(raw.tracks) ? raw.tracks : []).forEach((t, i) => {
      let name = '';
      let prefix = '';
      if (typeof t === 'string') {
        name = t.trim();
        prefix = TRACK_PREFIX[name] || '';
      } else if (t && typeof t === 'object') {
        name = String(t.name || '').trim();
        prefix = String(t.prefix || TRACK_PREFIX[name] || '').trim();
      }
      if (!name || seenT.has(name)) return;
      seenT.add(name);
      const p = prefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || ('D' + (i + 1));
      tracks.push({ name, prefix: p });
    });
    if (!tracks.length) def.tracks.forEach((t) => tracks.push(t));
    const levels = [];
    const seenL = new Set();
    (Array.isArray(raw.levels) ? raw.levels : []).forEach((l) => {
      const name = (typeof l === 'string' ? l : String((l && l.name) || '')).trim();
      if (!name || seenL.has(name)) return;
      seenL.add(name);
      levels.push(name);
    });
    if (!levels.length) def.levels.forEach((l) => levels.push(l));
    return { tracks, levels };
  }

  function getTagConfig(data) {
    return normalizeTagConfig(data && data.meta ? data.meta.tagConfig : null);
  }

  /** 「零项目/跨考」类难度标签（名称里带这些字眼）参与零项目专项负载排序。 */
  function isZeroProjectLevelTag(tag) {
    return /零项目|跨考|零基础|无项目/.test(String(tag || ''));
  }

  // ---------------------------------------------------------------- 默认/规整数据
  function defaultData() {
    return {
      meta: {
        earlyBookLimit: 50,
        earlyBundleLimit: 30,
        firstFullLimit: 6,
        subsidyConfig: { financeRate: 0, dispatcherRate: 0 },
        tagConfig: clone(DEFAULT_TAG_CONFIG)
      },
      members: clone(DEFAULT_MEMBERS),
      students: [],
      books: [],
      plannings: [],
      mentorships: [],
      mocks: [],
      clawbacks: [],
      externalExpenses: [],
      weeklyAudits: []
    };
  }

  /**
   * 读回来的数据可能来自旧版本 / 手改。补齐字段，数字转 Number，
   * 不改业务 key 名（与 PRD 的 data.json Schema 对齐）。
   */
  function normalizeData(raw) {
    const d = raw && typeof raw === 'object' ? clone(raw) : {};
    const def = defaultData();
    d.meta = Object.assign({}, def.meta, d.meta || {});
    d.meta.subsidyConfig = Object.assign({}, def.meta.subsidyConfig, d.meta.subsidyConfig || {});
    d.meta.earlyBookLimit = n(d.meta.earlyBookLimit) || 50;
    d.meta.earlyBundleLimit = n(d.meta.earlyBundleLimit) || 30;
    d.meta.firstFullLimit = n(d.meta.firstFullLimit) || 6;
    d.meta.subsidyConfig.financeRate = n(d.meta.subsidyConfig.financeRate);
    d.meta.subsidyConfig.dispatcherRate = n(d.meta.subsidyConfig.dispatcherRate);
    d.meta.tagConfig = normalizeTagConfig(d.meta.tagConfig);
    if (!Array.isArray(d.members) || !d.members.length) d.members = def.members;
    d.members.forEach((m) => {
      if (!Array.isArray(m.tags)) m.tags = [];
      if (m.accepting === undefined) m.accepting = true;
    });

    ['students', 'books', 'plannings', 'mentorships', 'mocks', 'clawbacks', 'externalExpenses', 'weeklyAudits']
      .forEach((k) => { if (!Array.isArray(d[k])) d[k] = []; });

    d.students.forEach((s) => {
      s.totalPaid = n(s.totalPaid);
      s.bookPrice = n(s.bookPrice);
      s.payments = Array.isArray(s.payments) ? s.payments : [];
      s.payments.forEach((p) => { p.amount = n(p.amount); });
      s.refund = Object.assign({ status: 'none', node: '', refundAmount: 0, note: '' }, s.refund || {});
      s.refund.refundAmount = n(s.refund.refundAmount);
      s.lockInStatus = s.lockInStatus || 'none';
      s.lockInExpireAt = s.lockInExpireAt || '';
      s.lockRegisteredAt = s.lockRegisteredAt || '';
    });

    d.books.forEach((b) => {
      b.bookPrice = n(b.bookPrice);
      b.shipped = !!b.shipped;
      b.inGroup = !!b.inGroup;
      b.occupiesEarlyBook = !!b.occupiesEarlyBook;
      b.occupiesEarlyBundle = !!b.occupiesEarlyBundle;
      b.trackingNo = b.trackingNo || '';
    });

    d.plannings.forEach((p) => {
      p.fee = n(p.fee);
      p.proofDone = !!p.proofDone;
      p.voided = !!p.voided;
      p.isOutsourced = !!p.isOutsourced;
      p.outsourceNote = p.outsourceNote || '';
      p.paidWeek = p.paidWeek || '';
    });

    d.mentorships.forEach((m) => {
      m.tier = n(m.tier);
      m.totalFee = n(m.totalFee);
      m.hoursUsed = n(m.hoursUsed);
      m.resumeRounds = n(m.resumeRounds);
      m.projectsCount = n(m.projectsCount);
      m.milestone1Amount = n(m.milestone1Amount);
      m.milestone2Amount = n(m.milestone2Amount);
      m.partialSettlement = n(m.partialSettlement);
      m.milestone1Unlocked = !!m.milestone1Unlocked;
      m.milestone2Unlocked = !!m.milestone2Unlocked;
      m.milestone1PaidWeek = m.milestone1PaidWeek || '';
      m.milestone2PaidWeek = m.milestone2PaidWeek || '';
      m.partialPaidWeek = m.partialPaidWeek || '';
      m.voided = !!m.voided;
      m.isOutsourced = !!m.isOutsourced;
      m.outsourceNote = m.outsourceNote || '';
    });

    d.mocks.forEach((m) => {
      m.feeEach = n(m.feeEach) || 100;
      m.assistOutsourced = !!m.assistOutsourced;
      m.assistOutsourceNote = m.assistOutsourceNote || '';
      m.proofDone = !!m.proofDone;
      m.voided = !!m.voided;
      m.paidWeek = m.paidWeek || '';
      m.scheduledAt = m.scheduledAt || '';
      m.mode = m.mode || '线下';
    });

    d.clawbacks.forEach((c) => {
      c.amount = n(c.amount);
      if (c.settledAmount === undefined || c.settledAmount === null) {
        c.settledAmount = c.settledWeek ? c.amount : 0;
      }
      c.settledAmount = n(c.settledAmount);
      c.settledWeek = c.settledWeek || '';
      c.reason = c.reason || '';
    });

    d.externalExpenses.forEach((e) => {
      e.amount = n(e.amount);
      e.reimbursedWeek = e.reimbursedWeek || '';
      e.paySource = e.paySource || 'public_wallet';
      e.payerMemberId = e.payerMemberId || '';
      e.note = e.note || '';
      e.createdBy = e.createdBy || '';
    });

    d.weeklyAudits.forEach((a) => {
      a.itemSnapshot = Array.isArray(a.itemSnapshot) ? a.itemSnapshot : [];
      a.clawbackApplications = Array.isArray(a.clawbackApplications) ? a.clawbackApplications : [];
      a.totalLaborPaid = n(a.totalLaborPaid);
      a.totalReimbursePaid = n(a.totalReimbursePaid);
      a.totalPaidOut = n(a.totalPaidOut);
      a.status = a.status || 'paid';
      a.submittedBy = a.submittedBy || '';
      a.auditedBy = a.auditedBy || '';
    });

    return d;
  }

  // ---------------------------------------------------------------- 基础查询
  function isRefunded(s) {
    return !!(s && s.refund && s.refund.status === 'refunded');
  }

  function memberById(data, id) {
    return (data.members || []).find((m) => m.id === id) || null;
  }

  function studentById(data, id) {
    return (data.students || []).find((s) => s.id === id) || null;
  }

  function memberName(data, id) {
    const m = memberById(data, id);
    return m ? m.name : (id || '—');
  }

  // ---------------------------------------------------------------- 单条业务记录
  // 规划：60 元/单
  function planningValid(p) { return p && !p.voided ? n(p.fee) : 0; }
  function planningPaid(p) { return p && p.paidWeek ? n(p.fee) : 0; }
  function planningEligible(p) {
    return p && !p.voided && p.proofDone && !p.paidWeek ? n(p.fee) : 0;
  }

  // 全程：有效主带费（B 档看 partialSettlement）
  function mentorValidFee(m) {
    if (!m || m.voided) return 0;
    if (n(m.partialSettlement) > 0) return n(m.partialSettlement);
    return n(m.totalFee);
  }
  function mentorPaidAmount(m) {
    if (!m || m.voided) return 0;
    if (n(m.partialSettlement) > 0) return m.partialPaidWeek ? n(m.partialSettlement) : 0;
    let paid = 0;
    if (m.milestone1PaidWeek) paid += n(m.milestone1Amount);
    if (m.milestone2PaidWeek) paid += n(m.milestone2Amount);
    return round2(paid);
  }
  function mentorEligibleAmount(m) {
    if (!m || m.voided) return 0;
    if (n(m.partialSettlement) > 0) return m.partialPaidWeek ? 0 : n(m.partialSettlement);
    let a = 0;
    if (m.milestone1Unlocked && !m.milestone1PaidWeek) a += n(m.milestone1Amount);
    if (m.milestone2Unlocked && !m.milestone2PaidWeek) a += n(m.milestone2Amount);
    return round2(a);
  }
  function mentorFrozenAmount(m) {
    if (!m || m.voided) return 0;
    return Math.max(0, round2(mentorValidFee(m) - mentorPaidAmount(m) - mentorEligibleAmount(m)));
  }

  // 模拟：2 个席位 × feeEach（默认 100）
  function mockTotal(m) { return m ? n(m.feeEach) * 2 : 0; }
  function mockValid(m) { return m && !m.voided ? mockTotal(m) : 0; }
  function mockPaid(m) { return m && m.paidWeek ? mockTotal(m) : 0; }
  function mockEligible(m) {
    return m && !m.voided && m.proofDone && !m.paidWeek ? mockTotal(m) : 0;
  }

  // 过失扣回：settledAmount 记已冲抵金额；settledWeek 记结清周次
  function clawbackSettledAmount(cb) {
    if (!cb) return 0;
    if (cb.settledAmount !== undefined && cb.settledAmount !== null) return n(cb.settledAmount);
    return cb.settledWeek ? n(cb.amount) : 0;
  }
  function clawbackOutstanding(cb) {
    return Math.max(0, round2(n(cb.amount) - clawbackSettledAmount(cb)));
  }

  // ---------------------------------------------------------------- 学生层汇总
  function studentValidGross(data, s) {
    let v = 0;
    data.plannings.forEach((p) => { if (p.studentId === s.id) v += planningValid(p); });
    data.mentorships.forEach((m) => { if (m.studentId === s.id) v += mentorValidFee(m); });
    data.mocks.forEach((m) => { if (m.studentId === s.id) v += mockValid(m); });
    return round2(v);
  }

  function studentValidLabor(data, s) {
    const cbs = data.clawbacks.filter((c) => c.studentId === s.id);
    return round2(studentValidGross(data, s) - sum(cbs, (c) => c.amount));
  }

  /** 按成员汇总的有效劳务、已付、可结、扣回、待报销。 */
  function memberAllocations(data) {
    const out = {};
    (data.members || []).forEach((m) => {
      out[m.id] = {
        validGross: 0, paidGross: 0, eligibleGross: 0,
        clawbackTotal: 0, clawbackSettled: 0, outstanding: 0,
        pendingReimburse: 0
      };
    });
    const add = (id, key, amt) => { if (out[id] !== undefined) out[id][key] = round2(out[id][key] + n(amt)); };

    data.plannings.forEach((p) => {
      if (!p.voided) add(p.assignee, 'validGross', n(p.fee));
      if (p.paidWeek) add(p.assignee, 'paidGross', n(p.fee));
      if (!p.voided && p.proofDone && !p.paidWeek) add(p.assignee, 'eligibleGross', n(p.fee));
    });
    data.mentorships.forEach((m) => {
      add(m.assignee, 'validGross', mentorValidFee(m));
      add(m.assignee, 'paidGross', mentorPaidAmount(m));
      add(m.assignee, 'eligibleGross', mentorEligibleAmount(m));
    });
    data.mocks.forEach((m) => {
      if (!m.voided) {
        add(m.leadMemberId, 'validGross', n(m.feeEach));
        add(m.assistMemberId, 'validGross', n(m.feeEach));
      }
      if (m.paidWeek) {
        add(m.leadMemberId, 'paidGross', n(m.feeEach));
        add(m.assistMemberId, 'paidGross', n(m.feeEach));
      }
      if (!m.voided && m.proofDone && !m.paidWeek) {
        add(m.leadMemberId, 'eligibleGross', n(m.feeEach));
        add(m.assistMemberId, 'eligibleGross', n(m.feeEach));
      }
    });
    data.clawbacks.forEach((c) => {
      add(c.memberId, 'clawbackTotal', n(c.amount));
      add(c.memberId, 'clawbackSettled', clawbackSettledAmount(c));
    });
    data.externalExpenses.forEach((e) => {
      if (e.paySource === 'member_advance' && !e.reimbursedWeek) add(e.payerMemberId, 'pendingReimburse', n(e.amount));
    });
    Object.keys(out).forEach((id) => {
      const a = out[id];
      a.outstanding = round2(a.clawbackTotal - a.clawbackSettled);
    });
    return out;
  }

  // ---------------------------------------------------------------- 终局分红
  /** 按 subsidyConfig：公账净池 > 0 才提补贴；剩余 4 人平分。 */
  function calcDividends(members, pool, subsidyConfig) {
    const ms = members || [];
    const p = n(pool);
    const cfg = subsidyConfig || {};
    const rateF = Math.max(0, n(cfg.financeRate));
    const rateD = Math.max(0, n(cfg.dispatcherRate));
    const activePool = p > 0 ? p : 0;
    const financeMembers = ms.filter((m) => m.role === 'finance');
    const dispatcherMembers = ms.filter((m) => m.role === 'dispatcher');
    // 只有当前确有该角色成员时才提取补贴，避免钱被扣走却无人领取、分红合计 != 公账净池。
    const financeSubsidy = financeMembers.length ? round2(activePool * rateF) : 0;
    const dispatcherSubsidy = dispatcherMembers.length ? round2(activePool * rateD) : 0;
    const totalSubsidy = round2(financeSubsidy + dispatcherSubsidy);
    const basePool = round2(p - (p > 0 ? totalSubsidy : 0));
    const basePer = ms.length ? round2(basePool / ms.length) : 0;
    const byMember = {};
    ms.forEach((m) => {
      let subsidy = 0;
      if (m.role === 'finance' && financeMembers.length) subsidy += financeSubsidy / financeMembers.length;
      if (m.role === 'dispatcher' && dispatcherMembers.length) subsidy += dispatcherSubsidy / dispatcherMembers.length;
      byMember[m.id] = round2(basePer + subsidy);
    });
    return {
      pool: p, basePool, basePer,
      financeSubsidy, dispatcherSubsidy, totalSubsidy,
      byMember
    };
  }

  // ---------------------------------------------------------------- 财务总览
  function computeFinancials(data) {
    const alloc = memberAllocations(data);
    const ids = Object.keys(alloc);

    const totalReceived = round2(sum(data.students, (s) => s.totalPaid));
    const totalRefunded = round2(sum(data.students.filter(isRefunded), (s) => s.refund.refundAmount));

    const totalBaseValid = round2(sum(ids, (id) => alloc[id].validGross));
    const totalPaidGross = round2(sum(ids, (id) => alloc[id].paidGross));
    const totalClawback = round2(sum(ids, (id) => alloc[id].clawbackTotal));
    const totalClawbackSettled = round2(sum(ids, (id) => alloc[id].clawbackSettled));
    const totalClawbackOutstanding = round2(totalClawback - totalClawbackSettled);

    const totalValidLabor = round2(totalBaseValid - totalClawback);
    const paidNetLabor = round2(totalPaidGross - totalClawbackSettled);
    const eligibleGross = round2(sum(ids, (id) => alloc[id].eligibleGross));
    const pendingReimburse = round2(sum(ids, (id) => alloc[id].pendingReimburse));

    const totalExternalExpenses = round2(sum(data.externalExpenses, (e) => e.amount));
    const directExpenses = round2(sum(data.externalExpenses.filter((e) => e.paySource === 'public_wallet'), (e) => e.amount));
    const reimbursedAdvance = round2(sum(data.externalExpenses.filter((e) => e.paySource === 'member_advance' && e.reimbursedWeek), (e) => e.amount));

    const publicIncome = round2(totalReceived - totalRefunded - totalValidLabor);
    const publicNetPool = round2(publicIncome - totalExternalExpenses);

    const walletTheoretical = round2(
      totalReceived - totalRefunded - paidNetLabor - directExpenses - reimbursedAdvance
    );

    // 尚未发出的有效劳务（gross）：有效基数 - 已发
    const unpaidGross = round2(totalBaseValid - totalPaidGross);
    let frozenMentor = 0;
    data.mentorships.forEach((m) => { frozenMentor += mentorFrozenAmount(m); });
    frozenMentor = round2(frozenMentor);
    let pendingMock = 0;
    data.mocks.forEach((m) => {
      if (!m.voided && !m.proofDone && !m.paidWeek) pendingMock += mockTotal(m);
    });
    pendingMock = round2(pendingMock);
    let unproofPlanning = 0;
    data.plannings.forEach((p) => {
      if (!p.voided && !p.proofDone && !p.paidWeek) unproofPlanning += n(p.fee);
    });
    unproofPlanning = round2(unproofPlanning);
    const otherUnpaid = round2(unpaidGross - eligibleGross - frozenMentor - pendingMock - unproofPlanning);

    const pendingLaborNet = round2(unpaidGross - totalClawbackOutstanding);
    const rightTotal = round2(pendingLaborNet + pendingReimburse + publicNetPool);
    const diff = round2(walletTheoretical - rightTotal);
    const balanced = Math.abs(diff) < 0.01;

    const dividends = calcDividends(data.members, publicNetPool, data.meta.subsidyConfig);

    return {
      alloc,
      totalReceived, totalRefunded, totalBaseValid, totalPaidGross, totalClawback,
      totalClawbackSettled, totalClawbackOutstanding,
      totalValidLabor, paidNetLabor, eligibleGross, pendingReimburse,
      totalExternalExpenses, directExpenses, reimbursedAdvance,
      publicIncome, publicNetPool, walletTheoretical,
      unpaidGross, frozenMentor, pendingMock, unproofPlanning, otherUnpaid,
      pendingLaborNet, rightTotal, diff, balanced,
      dividends
    };
  }

  // ---------------------------------------------------------------- 库存
  function inventory(data) {
    const m = data.meta || {};
    const earlyBookUsed = data.books.filter((b) => b.occupiesEarlyBook).length;
    const earlyBundleUsed = data.books.filter((b) => b.occupiesEarlyBundle).length;
    const firstFullUsed = data.students.filter((s) => s.currentTier === 'full_1299').length;
    return {
      earlyBookUsed, earlyBookLimit: n(m.earlyBookLimit) || 50,
      earlyBundleUsed, earlyBundleLimit: n(m.earlyBundleLimit) || 30,
      firstFullUsed, firstFullLimit: n(m.firstFullLimit) || 6
    };
  }

  /**
   * 首批 1299 优先锁位队列（新商业模式：组合包自动获得，不需要手动标记）。
   * 候选 = 未退费、当前仍是 01+02 组合包（含买书补 60 / 规划补书）的学生；
   * 按「进入组合包的时间」先后排序，前「剩余首批名额」位为优先锁位，其余候补。
   * 升为全程 / 退费后自动移出队列。
   */
  function firstFullLockQueue(data) {
    const inv = inventory(data);
    const slots = Math.max(0, inv.firstFullLimit - inv.firstFullUsed);
    const rows = (data.students || []).map((s, idx) => ({ s, idx })).filter(({ s }) =>
      !isRefunded(s) && (s.currentTier === 'bundle_early' || s.currentTier === 'bundle_reg')
    );
    const ts = (s) => s.lockRegisteredAt || (s.payments && s.payments[0] && s.payments[0].date) || '';
    rows.sort((a, b) => String(ts(a.s)).localeCompare(String(ts(b.s))) || a.idx - b.idx);
    return rows.map(({ s }, i) => ({
      studentId: s.id, wechat: s.wechat, tier: s.currentTier,
      rank: i + 1, lockRegisteredAt: s.lockRegisteredAt || '',
      state: i < slots ? 'locked' : 'waitlist'
    }));
  }

  // ---------------------------------------------------------------- 推荐派单
  /** 当前负载：未结课全程 / 其中零项目跨考 / 未完成规划。 */
  function memberLoads(data) {
    const loads = {};
    (data.members || []).forEach((m) => {
      loads[m.id] = { activeMentor: 0, zeroProjectMentor: 0, pendingPlanning: 0 };
    });
    data.mentorships.forEach((m) => {
      if (m.voided) return;
      // 节点 2 已打款视作结课；否则是「当前未结课全程」
      if (m.milestone2PaidWeek) return;
      if (loads[m.assignee]) {
        loads[m.assignee].activeMentor += 1;
        const s = studentById(data, m.studentId);
        if (s && isZeroProjectLevelTag(s.levelTag)) loads[m.assignee].zeroProjectMentor += 1;
      }
    });
    data.plannings.forEach((p) => {
      if (!p.voided && !p.proofDone && loads[p.assignee]) loads[p.assignee].pendingPlanning += 1;
    });
    return loads;
  }

  /**
   * 推荐排序：接受单 & 方向匹配 → 未结课全程少 → 零项目全程少 → 未完成规划少。
   * 无匹配方向时降级到全部 accepting；全暂停才退回全员。
   */
  function rankedCandidates(data, trackTag) {
    const loads = memberLoads(data);
    const members = data.members || [];
    let pool = members.filter((m) => m.accepting && Array.isArray(m.tags) && m.tags.includes(trackTag));
    if (!pool.length) pool = members.filter((m) => m.accepting);
    if (!pool.length) pool = members.slice();
    const order = new Map(members.map((m, i) => [m.id, i]));
    return pool.slice().sort((a, b) => {
      const la = loads[a.id] || { activeMentor: 0, zeroProjectMentor: 0, pendingPlanning: 0 };
      const lb = loads[b.id] || { activeMentor: 0, zeroProjectMentor: 0, pendingPlanning: 0 };
      return (la.activeMentor - lb.activeMentor)
        || (la.zeroProjectMentor - lb.zeroProjectMentor)
        || (la.pendingPlanning - lb.pendingPlanning)
        || (order.get(a.id) - order.get(b.id));
    });
  }

  function recommendAssignee(data, trackTag, levelTag) {
    const ranked = rankedCandidates(data, trackTag);
    return ranked[0] || null;
  }

  function recommendationReason(data, member, trackTag) {
    if (!member) return '';
    const loads = memberLoads(data)[member.id] || { activeMentor: 0, zeroProjectMentor: 0, pendingPlanning: 0 };
    const match = Array.isArray(member.tags) && member.tags.includes(trackTag);
    const bits = [`未结课全程 ${loads.activeMentor}`, `零项目 ${loads.zeroProjectMentor}`, `未完成规划 ${loads.pendingPlanning}`];
    if (!match) bits.unshift('不匹配方向（降级推荐）');
    else bits.unshift('方向匹配');
    return bits.join(' · ');
  }

  /**
   * 老客升全程的默认跟进人：优先原规划跟进人（只要仍 accepting）；
   * 否则按推荐排序。返回 { memberId, original, reason }。
   */
  function upgradeDefaultMentor(data, student) {
    const plan = data.plannings.find((p) => p.studentId === student.id && !p.voided);
    if (plan) {
      const pm = memberById(data, plan.assignee);
      if (pm && pm.accepting) {
        return { memberId: pm.id, original: true, reason: '首接负责制：优先沿用原规划跟进人' };
      }
    }
    const rec = recommendAssignee(data, student.trackTag, student.levelTag);
    return {
      memberId: rec ? rec.id : '',
      original: false,
      reason: rec ? '原规划跟进人暂满或不存在，按方向与负载推荐' : '暂无可用成员'
    };
  }

  /**
   * 学生编号：按时间戳自动生成。
   * 格式：27-<方向>-<YYYYMMDD-HHmmss>（浏览器本地时间），如 27-CS-20261224-173045。
   * 同一秒同方向撞号时自动追加 -2、-3…；仍允许手动微调。
   * 可传入 now（Date / 时间戳）方便测试与复现。
   */
  function suggestStudentId(data, trackTag, now) {
    const cfg = getTagConfig(data);
    const track = cfg.tracks.find((t) => t.name === trackTag);
    const prefix = '27-' + (track ? track.prefix : 'XX') + '-';
    const t = now === undefined ? new Date() : (now instanceof Date ? now : new Date(now));
    const stamp = t.getFullYear() + pad2(t.getMonth() + 1) + pad2(t.getDate()) + '-' +
      pad2(t.getHours()) + pad2(t.getMinutes()) + pad2(t.getSeconds());
    let candidate = prefix + stamp;
    let seq = 2;
    while (data.students.some((s) => s.id === candidate)) {
      candidate = prefix + stamp + '-' + seq;
      seq += 1;
    }
    return candidate;
  }

  // ---------------------------------------------------------------- 周结计算器
  /**
   * 从当前数据推导「本周待打款结算单」。纯函数，不写回。
   * 返回的 itemSnapshot 和 clawbackApplications 在提交时锁进 weeklyAudits，
   * 复核通过后确认打款时再按 snapshot 回写 paidWeek / reimbursedWeek。
   */
  function buildSettlement(data, week) {
    const rows = [];
    data.plannings.forEach((p) => {
      if (!p.voided && p.proofDone && !p.paidWeek) {
        rows.push({
          kind: 'plan', ref: p.id, memberId: p.assignee, amount: n(p.fee),
          studentId: p.studentId, label: '30 分钟规划 · 已留痕'
        });
      }
    });
    data.mentorships.forEach((m) => {
      if (m.voided) return;
      if (n(m.partialSettlement) > 0) {
        if (!m.partialPaidWeek) {
          rows.push({
            kind: 'mentor-partial', ref: m.id, memberId: m.assignee, amount: n(m.partialSettlement),
            studentId: m.studentId, label: '全程陪跑 · B 档折算费（已解锁）'
          });
        }
        return;
      }
      if (m.milestone1Unlocked && !m.milestone1PaidWeek) {
        rows.push({
          kind: 'mentor-m1', ref: m.id, memberId: m.assignee, amount: n(m.milestone1Amount),
          studentId: m.studentId, label: '全程陪跑 · 节点 1（50%）已解锁'
        });
      }
      if (m.milestone2Unlocked && !m.milestone2PaidWeek) {
        rows.push({
          kind: 'mentor-m2', ref: m.id, memberId: m.assignee, amount: n(m.milestone2Amount),
          studentId: m.studentId, label: '全程陪跑 · 节点 2（50%）已解锁'
        });
      }
    });
    data.mocks.forEach((m) => {
      if (m.voided || !m.proofDone || m.paidWeek) return;
      rows.push({
        kind: 'mock', seat: 'lead', ref: m.id, memberId: m.leadMemberId, amount: n(m.feeEach),
        studentId: m.studentId, label: '模拟面试 · 主考官席位'
      });
      rows.push({
        kind: 'mock', seat: 'assist', ref: m.id, memberId: m.assistMemberId, amount: n(m.feeEach),
        studentId: m.studentId, label: '模拟面试 · 副考官席位'
      });
    });
    data.externalExpenses.forEach((e) => {
      if (e.paySource === 'member_advance' && !e.reimbursedWeek) {
        rows.push({
          kind: 'reimburse', ref: e.id, memberId: e.payerMemberId, amount: n(e.amount),
          studentId: '', label: '垫付报销 · ' + (e.category || '对外费用')
        });
      }
    });

    const laborRows = rows.filter((r) => r.kind !== 'reimburse');
    const reimburseRows = rows.filter((r) => r.kind === 'reimburse');

    const grossBy = {};
    (data.members || []).forEach((m) => { grossBy[m.id] = 0; });
    laborRows.forEach((r) => { if (grossBy[r.memberId] !== undefined) grossBy[r.memberId] += n(r.amount); });

    // 未结扣回按成员从本周劳动收入中抵扣（不动报销本金）。
    const outstandingCbs = data.clawbacks
      .map((cb) => ({ cb, outstanding: clawbackOutstanding(cb) }))
      .filter((x) => x.outstanding > 0.005);
    const appliedBy = {};
    const clawbackApplications = [];
    outstandingCbs.forEach(({ cb, outstanding }) => {
      const left = round2((grossBy[cb.memberId] || 0) - (appliedBy[cb.memberId] || 0));
      const take = Math.min(left, outstanding);
      if (take > 0.005) {
        const amt = round2(take);
        appliedBy[cb.memberId] = round2((appliedBy[cb.memberId] || 0) + amt);
        clawbackApplications.push({ id: cb.id, memberId: cb.memberId, amount: amt });
      }
    });

    const breakdown = {};
    (data.members || []).forEach((m) => {
      const gross = round2(grossBy[m.id] || 0);
      const applied = round2(appliedBy[m.id] || 0);
      breakdown[m.id] = {
        grossLabor: gross,
        clawback: applied,
        labor: round2(gross - applied),
        reimburse: 0
      };
    });
    reimburseRows.forEach((r) => {
      if (!breakdown[r.memberId]) breakdown[r.memberId] = { grossLabor: 0, clawback: 0, labor: 0, reimburse: 0 };
      breakdown[r.memberId].reimburse = round2(breakdown[r.memberId].reimburse + n(r.amount));
    });

    const totalGrossLabor = round2(sum(Object.keys(breakdown), (id) => breakdown[id].grossLabor));
    const totalClawbackApplied = round2(sum(Object.keys(breakdown), (id) => breakdown[id].clawback));
    const totalLaborPaid = round2(sum(Object.keys(breakdown), (id) => breakdown[id].labor));
    const totalReimbursePaid = round2(sum(Object.keys(breakdown), (id) => breakdown[id].reimburse));
    const totalPaidOut = round2(totalLaborPaid + totalReimbursePaid);

    return {
      week: week || isoWeekLabel(),
      rows, laborRows, reimburseRows, clawbackApplications, breakdown,
      totalGrossLabor, totalClawbackApplied, totalLaborPaid, totalReimbursePaid, totalPaidOut
    };
  }

  function makeAudit(data, settlement, operatorId) {
    return {
      id: nextId('WA', data.weeklyAudits || [], 3),
      week: settlement.week,
      submittedBy: operatorId,
      submittedAt: new Date().toISOString(),
      auditedBy: '',
      auditedAt: '',
      itemSnapshot: settlement.rows.map((r) => ({
        kind: r.kind, ref: r.ref, memberId: r.memberId, amount: r.amount,
        studentId: r.studentId || '', label: r.label || '', seat: r.seat || ''
      })),
      clawbackApplications: clone(settlement.clawbackApplications || []),
      breakdown: clone(settlement.breakdown),
      totalGrossLabor: settlement.totalGrossLabor,
      totalClawbackApplied: settlement.totalClawbackApplied,
      totalLaborPaid: settlement.totalLaborPaid,
      totalReimbursePaid: settlement.totalReimbursePaid,
      totalPaidOut: settlement.totalPaidOut,
      status: 'submitted',
      paidAt: ''
    };
  }

  /** 确认已打款：按 snapshot 回写 paidWeek/reimbursedWeek，并登记已冲抵扣回。 */
  function markAuditPaid(draft, auditId, operatorId) {
    const audit = (draft.weeklyAudits || []).find((a) => a.id === auditId);
    if (!audit) throw new Error('找不到这张周结单');
    if (audit.status !== 'reviewed') throw new Error('周结单还未复核通过，不能确认打款');
    const week = audit.week;
    audit.itemSnapshot.forEach((it) => {
      if (it.kind === 'plan') {
        const p = draft.plannings.find((x) => x.id === it.ref);
        if (p) p.paidWeek = week;
      } else if (it.kind === 'mock') {
        const m = draft.mocks.find((x) => x.id === it.ref);
        if (m) m.paidWeek = week;
      } else if (it.kind === 'mentor-m1') {
        const m = draft.mentorships.find((x) => x.id === it.ref);
        if (m) m.milestone1PaidWeek = week;
      } else if (it.kind === 'mentor-m2') {
        const m = draft.mentorships.find((x) => x.id === it.ref);
        if (m) m.milestone2PaidWeek = week;
      } else if (it.kind === 'mentor-partial') {
        const m = draft.mentorships.find((x) => x.id === it.ref);
        if (m) m.partialPaidWeek = week;
      } else if (it.kind === 'reimburse') {
        const e = draft.externalExpenses.find((x) => x.id === it.ref);
        if (e) e.reimbursedWeek = week;
      }
    });
    (audit.clawbackApplications || []).forEach((app) => {
      const cb = (draft.clawbacks || []).find((c) => c.id === app.id);
      if (!cb) return;
      const cur = clawbackSettledAmount(cb);
      cb.settledAmount = round2(cur + n(app.amount));
      if (cb.settledAmount >= n(cb.amount) - 0.005) cb.settledWeek = week;
    });
    audit.status = 'paid';
    audit.paidAt = todayStr();
    audit.paidBy = operatorId || '';
    return audit;
  }

  // ---------------------------------------------------------------- 退费辅助
  /**
   * 把一条全程记录裁到「已付金额」那么大：未付部分归零；已付部分保留。
   * 这样配合 clawback（按已付金额）后，该生有效劳务净额归 0，但不会变负数。
   */
  function capMentorToPaid(m) {
    const paid = mentorPaidAmount(m);
    const valid = mentorValidFee(m);
    if (paid >= valid - 0.005) return;
    if (paid <= 0.005) { m.voided = true; return; }
    if (n(m.partialSettlement) > 0) {
      m.partialSettlement = round2(paid);
      if (!m.partialPaidWeek) { m.voided = true; return; }
      return;
    }
    const p1 = m.milestone1PaidWeek ? n(m.milestone1Amount) : 0;
    const p2 = m.milestone2PaidWeek ? n(m.milestone2Amount) : 0;
    if (!m.milestone1PaidWeek) { m.milestone1Unlocked = false; m.milestone1Amount = 0; }
    if (!m.milestone2PaidWeek) { m.milestone2Unlocked = false; m.milestone2Amount = 0; }
    m.totalFee = round2(p1 + p2);
  }

  /** 把某生所有「尚未发出」的劳务归零（已付部分保留）。A 档 / D 档共用。 */
  function voidUnpaidLaborDraft(d, studentId) {
    d.plannings.forEach((p) => {
      if (p.studentId === studentId && !p.paidWeek) p.voided = true;
    });
    d.mentorships.forEach((m) => {
      if (m.studentId !== studentId) return;
      capMentorToPaid(m);
    });
    d.mocks.forEach((m) => {
      if (m.studentId === studentId && !m.paidWeek) m.voided = true;
    });
  }

  /** 学生当前已实发到人的劳务（含 mock 两席、已付款的节点等）。 */
  function studentPaidLabor(data, studentId) {
    let paid = 0;
    data.plannings.forEach((p) => { if (p.studentId === studentId && p.paidWeek) paid += n(p.fee); });
    data.mentorships.forEach((m) => { if (m.studentId === studentId) paid += mentorPaidAmount(m); });
    data.mocks.forEach((m) => { if (m.studentId === studentId && m.paidWeek) paid += mockTotal(m); });
    return round2(paid);
  }

  /** 退费估算（只算不写）。opts: partialSettlement, mockRefund150, customAmount */
  function singleRefundAmount(data, s) {
    if (s.currentTier === 'book_early' || s.currentTier === 'book_reg') {
      const b = data.books.find((x) => x.studentId === s.id);
      return b && !b.shipped ? n(s.bookPrice) : 0;
    }
    if (s.currentTier === 'plan_only') {
      const p = data.plannings.find((x) => x.studentId === s.id && !x.voided);
      return p && !p.proofDone && !p.paidWeek ? n(s.totalPaid) : 0;
    }
    if (s.currentTier === 'mock_only') {
      const m = data.mocks.find((x) => x.studentId === s.id && !x.voided);
      return m && !m.proofDone && !m.paidWeek ? n(s.totalPaid) : 0;
    }
    return 0;
  }

  function quoteRefund(data, s, node, opts) {
    const o = opts || {};
    const paid = n(s.totalPaid);
    const bookPrice = n(s.bookPrice);
    const base = Math.max(0, round2(paid - bookPrice));
    const book = data.books.find((b) => b.studentId === s.id);
    const bookPending = !!(book && !book.shipped);
    const bookRefund = bookPending ? bookPrice : 0;
    let amount = 0;
    if (node === 'A') amount = roundYuan(base * 0.8) + bookRefund;
    else if (node === 'B') amount = roundYuan(base * 0.4) + bookRefund;
    else if (node === 'C') amount = bookRefund + (o.mockRefund150 ? 150 : 0);
    else if (node === 'D') amount = roundYuan(o.customAmount || 0) + bookRefund;
    else if (node === 'S') amount = singleRefundAmount(data, s);
    return { serviceBase: base, bookPending, bookRefund, amount: round2(amount) };
  }

  // ---------------------------------------------------------------- 套餐/升级辅助
  function activeOf(arr, studentId) { return arr.filter((x) => x.studentId === studentId && !x.voided); }
  function activePlanningsOf(data, s) { return activeOf(data.plannings, s.id); }
  function activeMocksOf(data, s) { return activeOf(data.mocks, s.id); }
  function activeMentorshipsOf(data, s) { return activeOf(data.mentorships, s.id); }
  function hasBookOf(data, s) { return data.books.some((b) => b.studentId === s.id); }

  /**
   * 可用的老客升级项。返回 [{code, label, delta, ...}]；不可用的给 blocked 原因。
   * 不直接用于写入，写入在 applyUpgrade() 里再按最新数据校验一次。
   */
  function getUpgradeOptions(data, s) {
    const out = [];
    if (!s || isRefunded(s)) return out;
    const plans = activePlanningsOf(data, s);
    const mocks = activeMocksOf(data, s);
    const mentors = activeMentorshipsOf(data, s);
    const hasBook = hasBookOf(data, s);

    if ((s.currentTier === 'book_early' || s.currentTier === 'book_reg') && plans.length === 0) {
      out.push({ code: 'add_plan', label: '补 30 分钟规划', delta: 60, sub: '已购书 → 补规划，仅新增 30 分钟规划' });
    }
    if (s.currentTier === 'plan_only' && !hasBook) {
      out.push({ code: 'add_book', label: '补购实体书', delta: 59, sub: '对齐 188 原价组合包，不追溯早鸟' });
    }
    if (s.currentTier !== 'full_1299' && s.currentTier !== 'full_1599') {
      if (s.totalPaid < 1299) {
        const inv = inventory(data);
        const blocked = inv.firstFullUsed >= inv.firstFullLimit ? '首批 1299 名额已满，请选 1599' : '';
        out.push({
          code: 'full_1299', label: '升级全程 · 首批 1299',
          delta: round2(1299 - n(s.totalPaid)), blocked,
          sub: '补齐书 + 模拟 + 全程主带；最终总劳务 800（含模拟 200，已记规划不重复记）'
        });
      }
      if (s.totalPaid < 1599) {
        out.push({
          code: 'full_1599', label: '升级全程 · 后续 1599',
          delta: round2(1599 - n(s.totalPaid)),
          sub: '补齐书 + 模拟 + 全程主带；最终总劳务 1000（含模拟 200，已记规划不重复记）'
        });
      }
    } else if (s.currentTier === 'full_1299') {
      let blocked = '';
      if (mentors.length !== 1) blocked = '全程记录不是 1 条，请先核对数据';
      else if (mentors.some((m) => m.milestone1PaidWeek || m.milestone2PaidWeek || m.partialPaidWeek)) blocked = '已发生周结打款，不能自动升档';
      else if (mentors.some((m) => n(m.partialSettlement) > 0)) blocked = 'B 档折算后不能自动升档';
      out.push({
        code: 'full_1599', label: '全程升档 · 1599',
        delta: round2(1599 - n(s.totalPaid)), blocked,
        sub: '仅补差 300；主带费按 1599 档重算节点'
      });
    }
    return out;
  }

  // ---------------------------------------------------------------- 写操作（对 clone 后的 draft 生效）
  function assert(cond, msg) { if (!cond) throw new Error(msg); }

  function validateMockSeats(lead, assist, assistOutsourced) {
    assert(lead, '请选择模拟面试主考官');
    assert(assist, '请选择模拟面试副考官');
    if (!assistOutsourced) assert(lead !== assist, '副考官未勾选「自行外包」时，主考官与副考官不能是同一人');
  }

  /** 录新单。p 字段见 app.js 的 newOrder 对象。 */
  function applyNewOrder(draft, p) {
    const tier = TIER[p.tier];
    assert(tier, '请选择标准套餐');
    assert(p.studentId && String(p.studentId).trim(), '请填写学生编号');
    assert(p.wechat && String(p.wechat).trim(), '请填写微信简写备注');
    const tagCfg = getTagConfig(draft);
    assert(tagCfg.tracks.some((t) => t.name === p.trackTag), '请选择报考方向');
    assert(tagCfg.levels.includes(p.levelTag), '请选择难度 / 风险标签');
    assert(!studentById(draft, p.studentId), '学生编号已存在；老客请用「老客升级」');
    const inv = inventory(draft);
    if (tier.earlyBook) assert(inv.earlyBookUsed < inv.earlyBookLimit, `早鸟书池已满（${inv.earlyBookUsed}/${inv.earlyBookLimit}），请改原价套餐`);
    if (tier.earlyBundle) assert(inv.earlyBundleUsed < inv.earlyBundleLimit, `早鸟组合包已满（${inv.earlyBundleUsed}/${inv.earlyBundleLimit}），请改原价套餐`);
    if (tier.code === 'full_1299') assert(inv.firstFullUsed < inv.firstFullLimit, `首批全程名额已满（${inv.firstFullUsed}/${inv.firstFullLimit}），请改后续 1599`);

    const kind = tier.kind;
    const date = p.paidDate || todayStr();
    assert(kind !== 'full' || p.mentorAssignee, '请选择全程主带人');
    assert((kind !== 'plan' && kind !== 'bundle') || p.planAssignee, '请选择 30 分钟规划跟进人');
    if (kind === 'mock' || kind === 'full') validateMockSeats(p.leadMemberId, p.assistMemberId, !!p.assistOutsourced);

    const s = {
      id: String(p.studentId).trim(),
      wechat: String(p.wechat).trim(),
      trackTag: p.trackTag,
      levelTag: p.levelTag,
      currentTier: tier.code,
      lockRegisteredAt: kind === 'bundle' ? new Date().toISOString() : '',
      lockInStatus: 'none',
      lockInExpireAt: '',
      totalPaid: tier.price,
      bookPrice: tier.bookPrice || 0,
      payments: [{ date, action: '新购_' + tier.shortName, amount: tier.price }],
      refund: { status: 'none', node: '', refundAmount: 0, note: '' }
    };
    draft.students.push(s);

    if (tier.bookPrice > 0) {
      draft.books.push({
        id: nextId('BK', draft.books), studentId: s.id, source: tier.source,
        bookPrice: tier.bookPrice,
        occupiesEarlyBook: !!tier.earlyBook,
        occupiesEarlyBundle: !!tier.earlyBundle,
        shipped: false, trackingNo: '', inGroup: false
      });
    }

    if (kind === 'plan' || kind === 'bundle') {
      draft.plannings.push({
        id: nextId('PL', draft.plannings), studentId: s.id,
        source: tier.source, assignee: p.planAssignee, fee: 60,
        isOutsourced: false, outsourceNote: '', proofDone: false, paidWeek: '', voided: false
      });
    }

    if (kind === 'mock' || kind === 'full') {
      draft.mocks.push({
        id: nextId('MK', draft.mocks), studentId: s.id,
        source: kind === 'full' ? '全程自带' : '单买多对一模拟',
        leadMemberId: p.leadMemberId, assistMemberId: p.assistMemberId,
        assistOutsourced: !!p.assistOutsourced,
        assistOutsourceNote: p.assistOutsourceNote || '',
        feeEach: 100, mode: p.mockMode || '线下', scheduledAt: p.mockScheduledAt || '',
        proofDone: false, paidWeek: '', voided: false
      });
    }

    if (kind === 'full') {
      const totalFee = FULL_MENTOR_FEE_DIRECT[tier.price];
      const m1 = Math.floor(totalFee / 2);
      const m2 = totalFee - m1;
      draft.mentorships.push({
        id: nextId('MT', draft.mentorships), studentId: s.id, tier: tier.price,
        assignee: p.mentorAssignee, totalFee,
        isOutsourced: false, outsourceNote: '',
        hoursUsed: 0, resumeRounds: 0, projectsCount: 0,
        milestone1Unlocked: false, milestone1Amount: m1, milestone1PaidWeek: '',
        milestone2Unlocked: false, milestone2Amount: m2, milestone2PaidWeek: '',
        partialSettlement: 0, partialPaidWeek: '', voided: false
      });
    }
    return s;
  }

  /**
   * 老客升级。option: add_plan | add_book | full_1299 | full_1599（含 1299→1599 升档）
   */
  function applyUpgrade(draft, p) {
    const s = studentById(draft, p.studentId);
    assert(s, '找不到学生');
    assert(!isRefunded(s), '已退费学生不能升级');
    const date = p.date || todayStr();

    if (p.option === 'add_plan') {
      assert(s.currentTier === 'book_early' || s.currentTier === 'book_reg', '当前套餐不支持补规划');
      assert(activePlanningsOf(draft, s).length === 0, '该生已有 30 分钟规划记录');
      assert(p.planAssignee, '请选择 30 分钟规划跟进人');
      draft.plannings.push({
        id: nextId('PL', draft.plannings), studentId: s.id, source: '升级补规划',
        assignee: p.planAssignee, fee: 60, isOutsourced: false, outsourceNote: '',
        proofDone: false, paidWeek: '', voided: false
      });
      s.totalPaid = round2(n(s.totalPaid) + 60);
      s.payments.push({ date, action: '升级_补30分钟规划', amount: 60 });
      s.currentTier = s.totalPaid === 159 ? 'bundle_early' : 'bundle_reg';
      s.lockRegisteredAt = new Date().toISOString();
      return { delta: 60, targetTier: s.currentTier };
    }

    if (p.option === 'add_book') {
      assert(s.currentTier === 'plan_only', '只有单买规划可以补购实体书');
      assert(!hasBookOf(draft, s), '该生已有实体书记录');
      assert(n(s.totalPaid) === 129, '单买规划应为 129 元');
      draft.books.push({
        id: nextId('BK', draft.books), studentId: s.id, source: '升级补购实体书',
        bookPrice: 128, occupiesEarlyBook: false, occupiesEarlyBundle: false,
        shipped: false, trackingNo: '', inGroup: false
      });
      s.bookPrice = 128;
      s.totalPaid = round2(n(s.totalPaid) + 59);
      s.payments.push({ date, action: '升级_补购实体书（对齐188原价组合包）', amount: 59 });
      s.currentTier = 'bundle_reg';
      s.lockRegisteredAt = new Date().toISOString();
      return { delta: 59, targetTier: 'bundle_reg' };
    }

    if (p.option !== 'full_1299' && p.option !== 'full_1599') assert(false, '未知升级项');
    const targetPrice = p.option === 'full_1299' ? 1299 : 1599;

    // 1299 → 1599：仅调整已有全程主带费并重算两个节点。
    if (s.currentTier === 'full_1299' && targetPrice === 1599) {
      const mentors = activeMentorshipsOf(draft, s);
      assert(mentors.length === 1, '全程记录不是 1 条，无法自动升档');
      const mt = mentors[0];
      assert(!(mt.milestone1PaidWeek || mt.milestone2PaidWeek || mt.partialPaidWeek), '已发生周结打款，不能自动升档');
      assert(!(n(mt.partialSettlement) > 0), 'B 档折算后不能自动升档');
      const currentLabor = round2(
        sum(activePlanningsOf(draft, s), (x) => n(x.fee))
        + sum(activeMocksOf(draft, s), (x) => mockTotal(x))
        + mentorValidFee(mt)
      );
      const add = round2(FULL_LABOR_TOTAL[1599] - currentLabor);
      assert(add > 0, '当前劳务已超过 1599 档目标，无法升档');
      mt.tier = 1599;
      mt.totalFee = round2(n(mt.totalFee) + add);
      const m1 = Math.floor(mt.totalFee / 2);
      mt.milestone1Amount = m1;
      mt.milestone2Amount = mt.totalFee - m1;
      const delta = round2(1599 - n(s.totalPaid));
      s.totalPaid = 1599;
      s.payments.push({ date, action: '升级_全程后续1599', amount: delta });
      s.currentTier = 'full_1599';
      if (s.lockInStatus === 'locked') s.lockInStatus = 'converted';
      return { delta, targetTier: 'full_1599' };
    }

    assert(s.currentTier !== 'full_1299' && s.currentTier !== 'full_1599', '该生已经报名全程');
    const inv = inventory(draft);
    if (targetPrice === 1299) assert(inv.firstFullUsed < inv.firstFullLimit, `首批全程名额已满（${inv.firstFullUsed}/${inv.firstFullLimit}），请选后续 1599`);

    const delta = round2(targetPrice - n(s.totalPaid));
    assert(delta > 0, '当前已付金额已达到目标套餐价，无需补差');

    const plans = activePlanningsOf(draft, s);
    const mocks = activeMocksOf(draft, s);
    const existingLabor = round2(sum(plans, (x) => n(x.fee)) + sum(mocks, (x) => mockTotal(x)));
    const targetLabor = FULL_LABOR_TOTAL[targetPrice];
    const newLabor = round2(targetLabor - existingLabor);
    assert(newLabor > 0, '已有劳务已超过目标套餐，请核对数据');

    const needMock = mocks.length === 0;
    const needBook = !hasBookOf(draft, s);
    assert(p.mentorAssignee, '请选择全程主带人');
    if (needMock) validateMockSeats(p.leadMemberId, p.assistMemberId, !!p.assistOutsourced);

    const newMentorFee = round2(newLabor - (needMock ? 200 : 0));
    assert(newMentorFee > 0, '主带费计算异常');

    if (needBook) {
      const bp = targetPrice === 1299 ? 99 : 128;
      draft.books.push({
        id: nextId('BK', draft.books), studentId: s.id, source: '升级全程补书',
        bookPrice: bp, occupiesEarlyBook: false, occupiesEarlyBundle: false,
        shipped: false, trackingNo: '', inGroup: false
      });
      s.bookPrice = bp;
    }
    if (needMock) {
      draft.mocks.push({
        id: nextId('MK', draft.mocks), studentId: s.id, source: '全程自带（升级补建）',
        leadMemberId: p.leadMemberId, assistMemberId: p.assistMemberId,
        assistOutsourced: !!p.assistOutsourced,
        assistOutsourceNote: p.assistOutsourceNote || '',
        feeEach: 100, mode: p.mockMode || '线下', scheduledAt: p.mockScheduledAt || '',
        proofDone: false, paidWeek: '', voided: false
      });
    }
    const mm1 = Math.floor(newMentorFee / 2);
    draft.mentorships.push({
      id: nextId('MT', draft.mentorships), studentId: s.id, tier: targetPrice,
      assignee: p.mentorAssignee, totalFee: newMentorFee,
      isOutsourced: false, outsourceNote: '',
      hoursUsed: 0, resumeRounds: 0, projectsCount: 0,
      milestone1Unlocked: false, milestone1Amount: mm1, milestone1PaidWeek: '',
      milestone2Unlocked: false, milestone2Amount: newMentorFee - mm1, milestone2PaidWeek: '',
      partialSettlement: 0, partialPaidWeek: '', voided: false
    });
    s.totalPaid = targetPrice;
    s.payments.push({ date, action: '升级_' + (targetPrice === 1299 ? '首批全程1299' : '后续全程1599'), amount: delta });
    s.currentTier = p.option;
    if (s.lockInStatus === 'locked') s.lockInStatus = 'converted';
    return { delta, targetTier: p.option };
  }

  /** 退费。node: A/B/C/D（全程三档 + 特殊 D）/ S（单项未开展退费）；opts: partialSettlement, mockRefund150, responsibleMemberId, customAmount, note */
  function applyRefund(draft, p) {
    const s = studentById(draft, p.studentId);
    assert(s, '找不到学生');
    assert(!isRefunded(s), '该生已退费，不能重复操作');
    const node = p.node;
    assert(['A', 'B', 'C', 'D', 'S'].includes(node), '请选择退费档位');
    const date = p.date || todayStr();
    const quote = quoteRefund(draft, s, node, p);
    assert(quote.amount >= 0, '退款金额不能为负');

    if (node === 'S') {
      assert(['book_early', 'book_reg', 'plan_only', 'mock_only'].includes(s.currentTier), '单项退费仅适用于纯书 / 单买规划 / 单买模拟');
      assert(quote.amount > 0, '按单项规则当前没有可退金额（已寄出 / 已开展 / 已排班）');
      voidUnpaidLaborDraft(draft, s.id);
    } else if (node === 'A') {
      voidUnpaidLaborDraft(draft, s.id);
    } else if (node === 'B') {
      // 规划 60 保留；全程填折算费并直接解锁；未做模拟 voided。
      const mentors = activeMentorshipsOf(draft, s);
      assert(mentors.length <= 1, '该生有多条全程记录，B 档请先核对数据');
      let partial = roundYuan(p.partialSettlement === undefined || p.partialSettlement === null || p.partialSettlement === ''
        ? 250 : p.partialSettlement);
      assert(partial >= 0, 'B 档折算费不能为负');
      if (mentors.length === 1) {
        const mt = mentors[0];
        assert(mentorPaidAmount(mt) === 0, '该生已有已打款全程劳务，B 档不适用（请用 D 档并做扣回）');
        assert(partial <= mentorValidFee(mt) + 0.005, 'B 档折算费不能高于原主带费');
        mt.partialSettlement = partial;
        mt.partialPaidWeek = '';
        mt.milestone1Unlocked = false;
        mt.milestone2Unlocked = false;
      }
      draft.mocks.forEach((m) => {
        if (m.studentId === s.id && !m.voided && !m.proofDone) m.voided = true;
      });
    } else if (node === 'C') {
      if (p.mockRefund150) {
        const cand = draft.mocks.find((m) => m.studentId === s.id && !m.voided && !m.paidWeek && !m.proofDone);
        assert(cand, '没有可退 150 的未排班模拟记录');
        cand.voided = true;
      }
    } else if (node === 'D') {
      assert(p.responsibleMemberId && memberById(draft, p.responsibleMemberId), '请选择责任内部跟进人');
      const paid = studentPaidLabor(draft, s.id);
      voidUnpaidLaborDraft(draft, s.id);
      if (paid > 0) {
        draft.clawbacks.push({
          id: nextId('CB', draft.clawbacks), studentId: s.id, memberId: p.responsibleMemberId,
          amount: round2(paid), reason: 'D 档退费 · ' + (p.note || '跟进人过失 / 外包翻车'),
          settledWeek: '', settledAmount: 0
        });
      }
    }

    s.refund = {
      status: 'refunded', node,
      refundAmount: round2(quote.amount),
      note: p.note || '',
      refundedAt: date
    };
    return quote;
  }

  // ---------------------------------------------------------------- 导出
  const API = {
    ROLE_LABELS, TRACK_TAGS, TRACK_PREFIX, LEVEL_TAGS, DEFAULT_TAG_CONFIG, EXPENSE_CATEGORIES,
    DEFAULT_MEMBERS, TIER_LIST, TIER, FULL_LABOR_TOTAL, FULL_MENTOR_FEE_DIRECT,
    n, round2, roundYuan, clone, sum, fmtMaybe, dateStr, todayStr, datePlusDays,
    isoWeekLabel, nextId, normalizeTagConfig, getTagConfig, isZeroProjectLevelTag,
    defaultData, normalizeData, isRefunded,
    memberById, studentById, memberName,
    planningValid, planningPaid, planningEligible,
    mentorValidFee, mentorPaidAmount, mentorEligibleAmount, mentorFrozenAmount,
    mockTotal, mockValid, mockPaid, mockEligible,
    clawbackSettledAmount, clawbackOutstanding,
    studentValidGross, studentValidLabor, memberAllocations,
    calcDividends, computeFinancials, inventory, firstFullLockQueue, memberLoads, rankedCandidates,
    recommendAssignee, recommendationReason, upgradeDefaultMentor, suggestStudentId,
    buildSettlement, makeAudit, markAuditPaid, capMentorToPaid, voidUnpaidLaborDraft,
    studentPaidLabor, quoteRefund, activeOf, activePlanningsOf, activeMocksOf,
    activeMentorshipsOf, hasBookOf, getUpgradeOptions,
    validateMockSeats, applyNewOrder, applyUpgrade, applyRefund
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (global) global.FUSHI_LOGIC = API;
})(typeof window !== 'undefined' ? window : globalThis);
