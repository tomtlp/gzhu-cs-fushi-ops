/* =========================================================================
 * 2027 广州大学计算机复试 · 团队项目与分账系统 —— Vue 3 应用层
 * 依赖：window.FUSHI_LOGIC（src/logic.js）、Vue 3 CDN、Tailwind CDN、Lucide。
 * 数据：另一个私有 GitHub 仓库的 data.json（GitHub Contents API，SHA 并发校验）。
 * ========================================================================= */
(function () {
  'use strict';

  const F = window.FUSHI_LOGIC;
  const { createApp } = Vue;

  const LS_KEY = 'gzhu-cs-fushi-ops-auth-v1';
  const DEFAULT_OWNER = 'tomtlp';
  const DEFAULT_REPO = 'gzhu-cs-fushi-ops-data';
  const DATA_FILE = 'data.json';
  const ICON_CACHE = {};

  // 录新单时展示的「套餐详情」：只讲服务内容，不参与任何财务计算。
  const TIER_DETAILS = {
    book_early: [
      '实体书 1 本（计院 / 网安 / AI 三院合订）',
      'QQ 群答疑，服务到 2027 年复试结束',
      '赠 1 场直播：去年笔试题目讲解（回忆版）',
      '早鸟价，占 50 本早鸟书总池；不含 1v1 与模拟'
    ],
    book_reg: [
      '实体书 1 本（计院 / 网安 / AI 三院合订）',
      'QQ 群答疑，服务到 2027 年复试结束',
      '赠 1 场直播：去年笔试题目讲解（回忆版）',
      '原价，不占早鸟书池；不含 1v1 与模拟'
    ],
    plan_only: [
      '会前问卷 + 30 分钟 1v1 视频规划 + 会后「下一步清单」',
      '按学院、专业、估分讲复试重点与复习顺序',
      '不含改简历、项目深讲和模拟面试'
    ],
    bundle_early: [
      '实体书 1 本 + QQ 群答疑 + 去年笔试题目直播讲解',
      '30 分钟 1v1 复试规划（会前问卷 + 视频 + 下一步清单）',
      '早鸟价，占早鸟书池 + 30 份早鸟组合包；比单买省 69'
    ],
    bundle_reg: [
      '实体书 1 本 + QQ 群答疑 + 去年笔试题目直播讲解',
      '30 分钟 1v1 复试规划（会前问卷 + 视频 + 下一步清单）',
      '原价组合；已购书同学补 60 元即可升级'
    ],
    mock_only: [
      '到校 1 次，总时长约 1 小时（最多 1 小时）',
      '至少 2 位学长，一般可模拟 2–3 次（面 → 点评 → 调整 → 再面）',
      '按学院和专业提问：中英文自我介绍 / 英语 / 专业 / 综合',
      '含口头复盘与书面反馈；全程学员已含 1 次'
    ],
    full_1299: [
      '实体书 1 本 + 30 分钟 1v1 复试规划',
      '腾讯会议 1v1 3 小时（含规划，5 次阶段辅导）',
      '简历精修 3 轮 + 最多 2 个项目辅导 + 微信答疑督促',
      '含 1 次校内线下模拟面试；首批 1299 限 6 个名额'
    ],
    full_1599: [
      '实体书 1 本 + 30 分钟 1v1 复试规划',
      '腾讯会议 1v1 3 小时（含规划，5 次阶段辅导）',
      '简历精修 3 轮 + 最多 2 个项目辅导 + 微信答疑督促',
      '含 1 次校内线下模拟面试；首批之后的常规价'
    ]
  };

  // Lucide UMD → 可放进 v-html 的小 SVG（兼容 Vue 频繁重渲染，不走 createIcons 替换节点）。
  function iconHtml(name, size) {
    const px = size || 18;
    const key = name + ':' + px;
    if (ICON_CACHE[key] !== undefined) return ICON_CACHE[key];
    let html = '';
    try {
      const L = window.lucide;
      const node = L && L.icons ? L.icons[name] : null;
      if (node) {
        const el = L.createElement(node, { width: px, height: px, 'stroke-width': 1.8 });
        el.setAttribute('class', 'lc-icon');
        el.setAttribute('aria-hidden', 'true');
        el.setAttribute('focusable', 'false');
        html = el.outerHTML;
      }
    } catch (e) { html = ''; }
    ICON_CACHE[key] = html;
    return html;
  }

  // ---------------------------------------------------------------- GitHub 读写
  function utf8ToBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToUtf8(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function contentsUrl(owner, repo) {
    return 'https://api.github.com/repos/' + encodeURIComponent(owner) + '/' +
      encodeURIComponent(repo) + '/contents/' + DATA_FILE;
  }

  function apiHeaders(token) {
    return {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + token,
      'X-GitHub-Api-Version': '2022-11-28'
    };
  }

  async function ghRead(auth) {
    let res;
    try {
      res = await fetch(contentsUrl(auth.owner, auth.repo), {
        headers: apiHeaders(auth.token),
        cache: 'no-store'
      });
    } catch (e) {
      throw Object.assign(new Error('网络连接失败：连不上 GitHub API。请检查网络后重试。'), { code: 'NETWORK' });
    }
    if (res.status === 404) {
      throw Object.assign(new Error('数据仓库里还没有 data.json（或仓库地址/权限不对）。'), { code: 'NOT_FOUND' });
    }
    if (res.status === 401) {
      throw Object.assign(new Error('密钥无效（401）。请检查团队密钥是否复制完整。'), { code: 'AUTH' });
    }
    if (res.status === 403) {
      throw Object.assign(new Error('密钥没有权限（403）。需要给数据仓库 Contents: Read and write。'), { code: 'AUTH' });
    }
    if (!res.ok) {
      throw Object.assign(new Error('读取数据失败（HTTP ' + res.status + '）'), { code: 'HTTP', status: res.status });
    }
    const j = await res.json();
    const raw = base64ToUtf8(j.content || '');
    let data;
    try { data = JSON.parse(raw); } catch (e) { throw new Error('data.json 不是合法 JSON，请打开数据仓库检查。'); }
    return { data: F.normalizeData(data), sha: j.sha };
  }

  async function ghWrite(auth, data, message, sha) {
    const body = {
      message: message,
      content: utf8ToBase64(JSON.stringify(data, null, 2) + '\n')
    };
    if (sha) body.sha = sha;
    let res;
    try {
      res = await fetch(contentsUrl(auth.owner, auth.repo), {
        method: 'PUT',
        headers: Object.assign({ 'Content-Type': 'application/json' }, apiHeaders(auth.token)),
        body: JSON.stringify(body)
      });
    } catch (e) {
      throw Object.assign(new Error('网络连接失败，数据尚未保存。请重试。'), { code: 'NETWORK' });
    }
    if (res.status === 409) {
      throw Object.assign(new Error('队友刚刚更新了数据，请先点「同步刷新」再提交。'), { code: 'CONFLICT' });
    }
    if (res.status === 401) {
      throw Object.assign(new Error('密钥无效（401），无法保存。'), { code: 'AUTH' });
    }
    if (res.status === 403) {
      throw Object.assign(new Error('密钥没有写入权限（403）。'), { code: 'AUTH' });
    }
    if (!res.ok) {
      let extra = '';
      try { const j = await res.json(); extra = j.message || ''; } catch (e) {}
      throw Object.assign(new Error('保存失败（HTTP ' + res.status + '）' + (extra ? '：' + extra : '')), { code: 'HTTP' });
    }
    const j = await res.json();
    return j.content && j.content.sha ? j.content.sha : '';
  }

  // ---------------------------------------------------------------- 临时确认/提示
  function systemConfirm(message) {
    return window.confirm(message);
  }

  // ---------------------------------------------------------------- Vue 应用
  const app = createApp({
    template: '#app-template',

    data() {
      return {
        booting: true,
        connected: false,
        connecting: false,
        loginError: '',
        initNeeded: false,
        login: {
          key: '',
          operatorId: 'kwh',
          owner: DEFAULT_OWNER,
          repo: DEFAULT_REPO,
          showAdvanced: false
        },
        auth: { owner: '', repo: '', token: '' },
        data: null,
        sha: '',
        currentOperatorId: 'kwh',
        view: 'overview',
        search: '',
        filters: { pendingShip: false, minePlan: false, mineMentor: false, mineMock: false },
        tagDrafts: { trackName: '', trackPrefix: '', levelName: '' },
        saving: false,
        toast: { show: false, msg: '', type: 'ok' },
        _toastTimer: null,
        conflict: { open: false, message: '' },
        modal: { newOrder: false, upgrade: false, refund: false, expense: false, settings: false },
        newOrder: null,
        upgrade: null,
        refund: null,
        expense: null,
        expandedAuditId: ''
      };
    },

    computed: {
      members() { return this.data ? this.data.members : []; },
      loginMembers() { return this.members.length ? this.members : F.DEFAULT_MEMBERS; },
      operator() {
        const list = this.members;
        return list.find((m) => m.id === this.currentOperatorId) || list[0] ||
          { id: '', name: '未连接', role: 'member', tags: [], accepting: false };
      },
      weekLabel() { return F.isoWeekLabel(); },
      today() { return F.todayStr(); },
      searchLower() { return String(this.search || '').trim().toLowerCase(); },
      tierList() { return F.TIER_LIST; },
      fullLaborTotals() { return F.FULL_LABOR_TOTAL; },
      tierLaborPercents() {
        const out = {};
        F.TIER_LIST.forEach((t) => {
          if (t.kind === 'full') out[t.code] = Math.round((F.FULL_LABOR_TOTAL[t.price] / t.price) * 1000) / 10;
        });
        return out;
      },
      trackOptions() { return this.data ? F.getTagConfig(this.data).tracks : []; },
      levelOptions() { return this.data ? F.getTagConfig(this.data).levels : []; },
      trackTags() { return this.trackOptions.map((t) => t.name); },
      levelTags() { return this.levelOptions; },
      expenseCategories() { return F.EXPENSE_CATEGORIES; },
      refundNodes() {
        const s = this.refundStudent;
        if (s && ['book_early', 'book_reg', 'plan_only', 'mock_only'].includes(s.currentTier)) {
          let desc = '';
          if (s.currentTier === 'book_early' || s.currentTier === 'book_reg') desc = '实体书：未寄出可退书价；已寄出不退。';
          else if (s.currentTier === 'plan_only') desc = '30 分钟规划：未开展且提前 24 小时取消可退；已开展不退。';
          else desc = '单独模拟面试：未进复试且尚未排班启动可退；已进入开场前 24 小时锁定期不退。';
          return [{ code: 'S', title: 'S · 单项未开展退费', desc: desc + ' 系统按是否留痕 / 已结算自动判断可退金额，24h 锁定期请人工核对。' }];
        }
        return [
          { code: 'A', title: 'A · 未启动实质服务（仅寄书）', desc: '退服务费基数 × 80% + 未寄书价；该生所有未发劳务作废。' },
          { code: 'B', title: 'B · 轻中度启动（已规划 / 第 1 轮简历批注）', desc: '退服务费基数 × 40% + 未寄书价；规划 60 保留；全程可填折算费并解锁进下周周结；未做模拟作废。' },
          { code: 'C', title: 'C · 深度服务 / 已排班模拟（不退费）', desc: '退 0%；主带劳务保留；未排班模拟可酌情退 150（对应模拟作废）；书未寄出另退书价。' },
          { code: 'D', title: 'D · 特殊协商：跟进人过失 / 外包翻车', desc: '自定义实退 + 未寄书价；该生所有未发劳务归 0；已发劳务变成一笔要扣回的钱，由责任跟进人承担。' }
        ];
      },
      viewMeta() {
        const m = {
          overview: { no: '01', title: '财务总览', description: '钱在谁手里、该给谁多少、公账还剩多少，一眼看清。' },
          books: { no: '02', title: '卖书发货', description: '书账金额、早鸟池占用、发货和进群，都在这张表。' },
          plannings: { no: '03', title: '30 分钟规划', description: '每单 60 元；勾上「已发下一步清单」才算完成，进入这周结算。' },
          mentorships: { no: '04', title: '全程陪跑', description: '分两次解锁；进度到上限会变黄、超过变红。' },
          mocks: { no: '05', title: '模拟面试', description: '2 位考官各 100 元；同一人兼任主副时，要勾「副考官自行外包」。' },
          settle: { no: '06', title: '周结与团队支出', description: '一个人提交 → 另一人复核 → 确认转账；团队支出可以公款直接付，也可以成员先垫再还。' }
        };
        return m[this.view] || m.overview;
      },
      tabs() {
        const d = this.data || {};
        return [
          { id: 'overview', label: '财务总览', icon: 'LayoutDashboard', count: null },
          { id: 'books', label: '卖书发货', icon: 'BookOpen', count: (d.books || []).length },
          { id: 'plannings', label: '30 分钟规划', icon: 'Clock', count: (d.plannings || []).length },
          { id: 'mentorships', label: '全程陪跑', icon: 'GraduationCap', count: (d.mentorships || []).length },
          { id: 'mocks', label: '模拟面试', icon: 'MessagesSquare', count: (d.mocks || []).length },
          { id: 'settle', label: '周结与支出', icon: 'Wallet', count: this.auditLocked ? '!' : null }
        ];
      },

      financial() { return this.data ? F.computeFinancials(this.data) : null; },
      inventory() { return this.data ? F.inventory(this.data) : null; },
      lockQueue() { return this.data ? F.firstFullLockQueue(this.data) : []; },
      settlement() { return this.data ? F.buildSettlement(this.data, this.weekLabel) : null; },

      activeAudit() {
        const list = this.data ? this.data.weeklyAudits : [];
        return list.find((a) => a.status === 'submitted' || a.status === 'reviewed') || null;
      },
      auditLocked() { return !!this.activeAudit; },
      payableNow() {
        if (!this.data) return 0;
        return this.activeAudit ? F.n(this.activeAudit.totalPaidOut) : F.n(this.settlement.totalPaidOut);
      },
      paidThisWeekAudit() {
        if (!this.data) return null;
        const list = this.data.weeklyAudits.filter((a) => a.week === this.weekLabel && a.status === 'paid');
        return list.length ? list[list.length - 1] : null;
      },
      reportAudit() {
        if (!this.data) return null;
        if (this.activeAudit && (this.activeAudit.status === 'reviewed' || this.activeAudit.status === 'paid')) return this.activeAudit;
        const paid = this.data.weeklyAudits.filter((a) => a.status === 'paid');
        return paid.length ? paid[paid.length - 1] : null;
      },
      settleView() {
        if (this.activeAudit) {
          return Object.assign({}, this.activeAudit, { rows: this.activeAudit.itemSnapshot, isAudit: true });
        }
        const st = this.settlement;
        if (!st) return null;
        return Object.assign({}, st, { isAudit: false, status: 'draft', rows: st.rows });
      },

      memberRows() {
        if (!this.data) return [];
        const fin = this.financial;
        const div = fin.dividends.byMember;
        return this.members.map((m) => {
          const a = fin.alloc[m.id] || { validGross: 0, paidGross: 0, eligibleGross: 0, clawbackTotal: 0, clawbackSettled: 0, outstanding: 0, pendingReimburse: 0 };
          const received = F.round2(a.paidGross - a.clawbackSettled);
          const frozen = F.round2(a.validGross - a.paidGross - a.eligibleGross);
          return {
            id: m.id, name: m.name, role: m.role, roleLabel: F.ROLE_LABELS[m.role] || m.role,
            received, eligible: a.eligibleGross, frozen,
            outstanding: a.outstanding, reimburse: a.pendingReimburse,
            dividend: F.n(div[m.id]),
            total: F.round2(a.validGross - a.clawbackTotal + F.n(div[m.id]))
          };
        });
      },
      memberTotals() {
        const rows = this.memberRows;
        const one = { received: 0, eligible: 0, frozen: 0, outstanding: 0, reimburse: 0, dividend: 0, total: 0 };
        rows.forEach((r) => { Object.keys(one).forEach((k) => { one[k] = F.round2(one[k] + F.n(r[k])); }); });
        return one;
      },

      tierRows() {
        if (!this.data) return [];
        const groups = F.TIER_LIST.map((t) => ({ key: t.code, label: t.bizLabel }));
        groups.push({ key: 'refunded', label: '已退费单' });
        return groups.map((g) => {
          let list;
          if (g.key === 'refunded') list = this.data.students.filter(F.isRefunded);
          else list = this.data.students.filter((s) => s.currentTier === g.key && !F.isRefunded(s));
          const revenue = F.round2(F.sum(list, (s) => s.totalPaid));
          const refunded = F.round2(F.sum(list, (s) => F.n(s.refund && s.refund.refundAmount)));
          const net = F.round2(revenue - refunded);
          let valid = 0;
          list.forEach((s) => { valid += F.studentValidLabor(this.data, s); });
          valid = F.round2(valid);
          return { key: g.key, label: g.label, count: list.length, revenue, refunded, net, valid, pub: F.round2(net - valid) };
        });
      },
      tierTotals() {
        const one = { count: 0, revenue: 0, refunded: 0, net: 0, valid: 0, pub: 0 };
        this.tierRows.forEach((r) => {
          one.count += r.count;
          ['revenue', 'refunded', 'net', 'valid', 'pub'].forEach((k) => { one[k] = F.round2(one[k] + F.n(r[k])); });
        });
        return one;
      },

      expenseStats() {
        if (!this.data) return [];
        const all = this.data.externalExpenses;
        const total = F.round2(F.sum(all, (e) => e.amount));
        return F.EXPENSE_CATEGORIES.map((cat) => {
          const rows = all.filter((e) => e.category === cat);
          const amount = F.round2(F.sum(rows, (e) => e.amount));
          return {
            category: cat, count: rows.length, amount,
            pct: total > 0 ? F.round2(amount / total * 100) : 0,
            direct: F.round2(F.sum(rows.filter((e) => e.paySource === 'public_wallet'), (e) => e.amount)),
            pendingAdvance: F.round2(F.sum(rows.filter((e) => e.paySource === 'member_advance' && !e.reimbursedWeek), (e) => e.amount))
          };
        });
      },

      bookRows() {
        if (!this.data) return [];
        return this.data.books.map((b) => {
          const s = F.studentById(this.data, b.studentId) || {};
          return Object.assign({}, b, {
            wechat: s.wechat || '—', trackTag: s.trackTag || '—', levelTag: s.levelTag || '',
            isRefunded: F.isRefunded(s),
            hay: [b.studentId, s.wechat, s.trackTag, b.source].join(' ').toLowerCase()
          });
        });
      },
      visibleBooks() {
        const q = this.searchLower;
        return this.bookRows.filter((b) => {
          if (this.filters.pendingShip && (b.shipped || b.isRefunded)) return false;
          return !q || b.hay.includes(q);
        });
      },
      planningRows() {
        if (!this.data) return [];
        return this.data.plannings.map((p) => {
          const s = F.studentById(this.data, p.studentId) || {};
          return Object.assign({}, p, {
            wechat: s.wechat || '—', trackTag: s.trackTag || '—', levelTag: s.levelTag || '',
            isRefunded: F.isRefunded(s),
            hay: [p.studentId, s.wechat, s.trackTag, p.source, p.assignee].join(' ').toLowerCase()
          });
        });
      },
      visiblePlannings() {
        const q = this.searchLower;
        const mine = this.currentOperatorId;
        return this.planningRows.filter((p) => {
          if (this.filters.minePlan && p.assignee !== mine) return false;
          return !q || p.hay.includes(q);
        });
      },
      mentorRows() {
        if (!this.data) return [];
        return this.data.mentorships.map((m) => {
          const s = F.studentById(this.data, m.studentId) || {};
          return Object.assign({}, m, {
            wechat: s.wechat || '—', trackTag: s.trackTag || '—', levelTag: s.levelTag || '',
            isRefunded: F.isRefunded(s),
            paidAny: !!(m.milestone1PaidWeek || m.milestone2PaidWeek || m.partialPaidWeek),
            f1: m.milestone1Amount, f2: m.milestone2Amount,
            hay: [m.studentId, s.wechat, s.trackTag, s.levelTag, m.assignee].join(' ').toLowerCase()
          });
        });
      },
      visibleMentorships() {
        const q = this.searchLower;
        const mine = this.currentOperatorId;
        return this.mentorRows.filter((m) => {
          if (this.filters.mineMentor && m.assignee !== mine) return false;
          return !q || m.hay.includes(q);
        });
      },
      mockRows() {
        if (!this.data) return [];
        return this.data.mocks.map((m) => {
          const s = F.studentById(this.data, m.studentId) || {};
          const lead = F.memberById(this.data, m.leadMemberId) || {};
          const assist = F.memberById(this.data, m.assistMemberId) || {};
          return Object.assign({}, m, {
            wechat: s.wechat || '—', trackTag: s.trackTag || '—',
            leadName: lead.name || '—', assistName: assist.name || '—',
            isRefunded: F.isRefunded(s),
            hay: [m.studentId, s.wechat, s.trackTag, lead.name, assist.name, m.source].join(' ').toLowerCase()
          });
        });
      },
      visibleMocks() {
        const q = this.searchLower;
        const me = this.currentOperatorId;
        return this.mockRows.filter((m) => {
          if (this.filters.mineMock && m.leadMemberId !== me && m.assistMemberId !== me) return false;
          return !q || m.hay.includes(q);
        });
      },

      auditsDesc() { return this.data ? this.data.weeklyAudits.slice().reverse() : []; },

      newOrderTier() { return this.newOrder ? F.TIER[this.newOrder.tier] : null; },
      tierDetails() { return this.newOrder ? (TIER_DETAILS[this.newOrder.tier] || []) : []; },
      newOrderKind() { return this.newOrderTier ? this.newOrderTier.kind : 'book'; },
      newOrderSplit() {
        const t = this.newOrderTier;
        if (!t) return { labor: 0, pub: 0, laborPct: 0, pubPct: 0, partsText: '' };
        let labor = 0;
        let partsText = '';
        if (t.kind === 'plan' || t.kind === 'bundle') {
          labor = 60;
          partsText = '30 分钟规划 60';
        } else if (t.kind === 'mock') {
          labor = 200;
          partsText = '模拟面试 200（主副各 100）';
        } else if (t.kind === 'full') {
          labor = F.FULL_LABOR_TOTAL[t.price] || 0;
          partsText = '全程主带 ' + (F.FULL_MENTOR_FEE_DIRECT[t.price] || 0) + ' + 模拟面试 200（主副各 100）';
        }
        const pub = F.round2(t.price - labor);
        const pct = (x) => Math.round((x / t.price) * 1000) / 10;
        return { labor, pub, laborPct: pct(labor), pubPct: pct(pub), partsText };
      },
      newOrderRec() {
        if (!this.data || !this.newOrder) return null;
        return F.recommendAssignee(this.data, this.newOrder.trackTag, this.newOrder.levelTag);
      },

      upgradeStudent() {
        if (!this.data || !this.upgrade || !this.upgrade.studentId) return null;
        return F.studentById(this.data, this.upgrade.studentId);
      },
      upgradeOptions() {
        if (!this.upgradeStudent) return [];
        return F.getUpgradeOptions(this.data, this.upgradeStudent);
      },
      upgradePreview() {
        if (!this.upgradeStudent || !this.upgrade || !this.upgrade.option) return null;
        return this.calcUpgradePreview(this.upgradeStudent, this.upgrade.option);
      },

      refundStudent() {
        if (!this.data || !this.refund || !this.refund.studentId) return null;
        return F.studentById(this.data, this.refund.studentId);
      },
      refundQuote() {
        if (!this.refundStudent || !this.refund) return null;
        return F.quoteRefund(this.data, this.refundStudent, this.refund.node, {
          partialSettlement: this.refund.partialSettlement,
          mockRefund150: this.refund.mockRefund150,
          customAmount: this.refund.customAmount
        });
      },
      refundMockCandidate() {
        if (!this.data || !this.refundStudent) return null;
        return this.data.mocks.find((m) => m.studentId === this.refundStudent.id && !m.voided && !m.paidWeek && !m.proofDone) || null;
      },
      refundHasMentor() {
        if (!this.data || !this.refundStudent) return false;
        return F.activeMentorshipsOf(this.data, this.refundStudent).length > 0;
      },
      refundPaidLabor() {
        if (!this.data || !this.refundStudent) return 0;
        return F.studentPaidLabor(this.data, this.refundStudent.id);
      },
      refundUnpaidLabor() {
        if (!this.data || !this.refundStudent) return 0;
        return F.round2(F.studentValidGross(this.data, this.refundStudent) - F.studentPaidLabor(this.data, this.refundStudent.id));
      },
      refundableStudents() {
        return this.data ? this.data.students.filter((s) => !F.isRefunded(s)) : [];
      }
    },

    created() {
      this.restoreSession();
    },

    mounted() {
      window.addEventListener('keydown', this.onWindowKeydown);
      window.addEventListener('beforeunload', this.onBeforeUnload);
    },

    beforeUnmount() {
      window.removeEventListener('keydown', this.onWindowKeydown);
      window.removeEventListener('beforeunload', this.onBeforeUnload);
      if (this._toastTimer) clearTimeout(this._toastTimer);
    },

    methods: {
      // ------------------------------------------------------ 认证 / 启动
      restoreSession() {
        try {
          const raw = localStorage.getItem(LS_KEY);
          if (raw) {
            const saved = JSON.parse(raw);
            this.login.owner = saved.owner || DEFAULT_OWNER;
            this.login.repo = saved.repo || DEFAULT_REPO;
            this.login.operatorId = saved.operatorId || 'kwh';
            this.login.key = saved.token || '';
            if (saved.token) {
              this.connect(true);
              return;
            }
          }
        } catch (e) { /* ignore bad saved config */ }
        this.booting = false;
      },

      async connect(auto) {
        const key = String(this.login.key || '').trim();
        const owner = String(this.login.owner || '').trim() || DEFAULT_OWNER;
        const repo = String(this.login.repo || '').trim() || DEFAULT_REPO;
        this.loginError = '';
        this.initNeeded = false;
        if (!key) { this.loginError = '请先粘贴团队密钥。'; this.booting = false; return; }
        this.connecting = true;
        try {
          const res = await ghRead({ owner, repo, token: key });
          this.auth = { owner, repo, token: key };
          this.data = res.data;
          this.sha = res.sha;
          const ids = this.members.map((m) => m.id);
          this.currentOperatorId = ids.includes(this.login.operatorId) ? this.login.operatorId : (ids[0] || '');
          this.connected = true;
          this.booting = false;
          this.persistAuth();
          this.view = 'overview';
          this.$nextTick(() => window.scrollTo(0, 0));
          this.showToast(auto ? '已恢复连接并同步最新数据' : '已连接，数据已载入', 'ok');
        } catch (err) {
          this.booting = false;
          if (err.code === 'NOT_FOUND') {
            this.initNeeded = true;
            this.loginError = '这个数据仓库里还没有 data.json。若仓库已创建，可以一键初始化空白台账；若仓库名不对，请展开「高级设置」修改。';
          } else {
            this.loginError = err.message || '连接失败';
          }
        } finally {
          this.connecting = false;
        }
      },

      persistAuth() {
        try {
          localStorage.setItem(LS_KEY, JSON.stringify({
            owner: this.auth.owner, repo: this.auth.repo,
            token: this.auth.token, operatorId: this.currentOperatorId
          }));
        } catch (e) { /* localStorage unavailable: app still works this session */ }
      },

      async initializeData() {
        const key = String(this.login.key || '').trim();
        const owner = String(this.login.owner || '').trim() || DEFAULT_OWNER;
        const repo = String(this.login.repo || '').trim() || DEFAULT_REPO;
        if (!key) { this.loginError = '请先粘贴团队密钥。'; return; }
        this.connecting = true;
        this.loginError = '';
        try {
          const fresh = F.defaultData();
          const newSha = await ghWrite({ owner, repo, token: key }, fresh, '[系统] 初始化空白台账 data.json', null);
          this.auth = { owner, repo, token: key };
          this.data = F.normalizeData(fresh);
          this.sha = newSha;
          this.currentOperatorId = this.members.some((m) => m.id === this.login.operatorId) ? this.login.operatorId : (this.members[0] || {}).id;
          this.connected = true;
          this.initNeeded = false;
          this.persistAuth();
          this.$nextTick(() => window.scrollTo(0, 0));
          this.showToast('已初始化 data.json（4 位成员已预置）', 'ok');
        } catch (err) {
          this.loginError = err.message || '初始化失败';
        } finally {
          this.connecting = false;
          this.booting = false;
        }
      },

      async syncRefresh() {
        if (this.saving || this.connecting) return;
        this.connecting = true;
        try {
          const res = await ghRead(this.auth);
          this.data = res.data;
          this.sha = res.sha;
          if (!this.members.some((m) => m.id === this.currentOperatorId)) this.currentOperatorId = (this.members[0] || {}).id;
          this.showToast('已同步最新数据', 'ok');
        } catch (err) {
          this.showToast(err.message || '同步失败', 'error');
        } finally { this.connecting = false; }
      },

      logout() {
        if (!systemConfirm('退出后会清除本机保存的团队密钥，下次需要重新输入。确定退出？')) return;
        try { localStorage.removeItem(LS_KEY); } catch (e) {}
        window.location.reload();
      },

      setOperator(id) {
        if (!this.members.some((m) => m.id === id)) return;
        this.currentOperatorId = id;
        this.login.operatorId = id;
        this.persistAuth();
        if (this.modal.settings) this.modal.settings = false;
        this.showToast('当前操作人：' + this.operator.name + '（' + this.roleLabel(this.operator.role) + '）', 'ok');
      },

      roleLabel(role) { return F.ROLE_LABELS[role] || role || '成员'; },

      async toggleAccepting() {
        const me = this.operator;
        if (!me || !me.id) return;
        const target = !me.accepting;
        const ok = await this.commitData((d) => {
          const m = d.members.find((x) => x.id === me.id);
          if (m) m.accepting = target;
        }, '切换接单状态：' + (target ? '正常接单' : '暂满暂停'), {
          allowLocked: true, successMsg: '接单状态已更新：' + (target ? '正常接单' : '暂满暂停')
        });
        return ok;
      },

      // ------------------------------------------------------ 通用 UI
      showToast(msg, type) {
        if (this._toastTimer) clearTimeout(this._toastTimer);
        this.toast = { show: true, msg: msg, type: type || 'ok' };
        this._toastTimer = setTimeout(() => { this.toast.show = false; }, 3600);
      },

      onWindowKeydown(ev) {
        if (ev.key !== 'Escape') return;
        if (this.conflict.open) { this.conflict.open = false; return; }
        const names = ['newOrder', 'upgrade', 'refund', 'expense', 'settings'];
        for (let i = names.length - 1; i >= 0; i--) {
          if (this.modal[names[i]]) { this.modal[names[i]] = false; return; }
        }
      },

      onBeforeUnload(ev) {
        if (this.saving) { ev.preventDefault(); ev.returnValue = ''; }
      },

      closeModal(name) { this.modal[name] = false; },

      setView(v) {
        this.view = v;
        this.$nextTick(() => { window.scrollTo({ top: 0, behavior: 'instant' }); });
      },

      money(v) {
        const x = F.round2(v);
        const a = Math.abs(x);
        const s = a.toLocaleString('zh-CN', { minimumFractionDigits: Number.isInteger(a) ? 0 : 2, maximumFractionDigits: 2 });
        return (x < 0 ? '−¥' : '¥') + s;
      },
      plain(v) {
        const x = F.round2(v);
        return x.toLocaleString('zh-CN', { minimumFractionDigits: Number.isInteger(x) ? 0 : 2, maximumFractionDigits: 2 });
      },
      pct(v) { return F.round2(v) + '%'; },
      ratePct(rate) { return F.round2(F.n(rate) * 100); },
      icon(name) { return iconHtml(name, 18); },
      barWidth(used, limit) {
        if (!limit) return '0%';
        return Math.min(100, Math.round(F.n(used) / F.n(limit) * 100)) + '%';
      },
      memberLabel(id) { return F.memberName(this.data, id); },
      recReason(member) {
        if (!member || !this.data || !this.newOrder) return '';
        return F.recommendationReason(this.data, member, this.newOrder.trackTag);
      },
      recReasonFor(member) {
        if (!member || !this.data || !this.upgradeStudent) return '';
        return F.recommendationReason(this.data, member, this.upgradeStudent.trackTag);
      },
      mentorStatus(m) {
        if (m.voided) return { label: '已作废', cls: 'st-void' };
        if (F.n(m.partialSettlement) > 0) return m.partialPaidWeek ? { label: 'B 档已结 ' + m.partialPaidWeek, cls: 'st-paid' } : { label: 'B 档这周能结', cls: 'st-ready' };
        if (m.milestone2PaidWeek) return { label: '已结清', cls: 'st-paid' };
        if (m.milestone1PaidWeek) return { label: '节点 1 已结', cls: 'st-paid' };
        if (m.milestone1Unlocked) return { label: '节点 1 这周能结', cls: 'st-ready' };
        return { label: '进行中', cls: 'st-wait' };
      },
      auditSummaryStudents(a) {
        const map = {};
        (a.itemSnapshot || []).forEach((it) => {
          if (it.kind === 'reimburse') return;
          map[it.studentId] = true;
        });
        return Object.keys(map).join('、');
      },

      // ------------------------------------------------------ 数据提交（SHA 并发校验）
      async commitData(mutator, message, options) {
        const opts = options || {};
        if (this.saving) { this.showToast('正在保存，请稍候…', 'warn'); return false; }
        if (this.activeAudit && !opts.allowLocked) {
          this.showToast('周结单在等复核；完成复核转账或撤回后，才能继续改业务数据。', 'warn');
          return false;
        }
        const draft = F.clone(this.data);
        try {
          mutator(draft);
        } catch (err) {
          this.showToast(err.message || '操作校验失败', 'error');
          return false;
        }
        draft.meta = draft.meta || {};
        draft.meta.updatedAt = new Date().toISOString();
        draft.meta.updatedBy = this.currentOperatorId;
        this.saving = true;
        try {
          const newSha = await ghWrite(this.auth, draft, '[' + this.operator.name + '] ' + message, this.sha);
          this.data = F.normalizeData(draft);
          if (newSha) this.sha = newSha;
          this.showToast(opts.successMsg || '已保存到数据仓库', 'ok');
          return true;
        } catch (err) {
          if (err.code === 'CONFLICT') {
            this.conflict.open = true;
            this.conflict.message = err.message;
          } else {
            this.showToast(err.message || '保存失败，请重试', 'error');
          }
          return false;
        } finally { this.saving = false; }
      },

      async syncFromConflict() {
        this.conflict.open = false;
        await this.syncRefresh();
      },

      // ------------------------------------------------------ 卖书发货
      async toggleBookShipped(b, ev) {
        const ok = await this.commitData((d) => {
          const x = d.books.find((v) => v.id === b.id); if (x) x.shipped = !x.shipped;
        }, '更新发货状态 ' + b.studentId + ' ' + (b.shipped ? '→ 待发货' : '→ 已发货'), { successMsg: '发货状态已更新' });
        if (!ok && ev) ev.target.checked = b.shipped;
      },
      async setTrackingNo(b, value) {
        const v = String(value || '').trim();
        const ok = await this.commitData((d) => {
          const x = d.books.find((z) => z.id === b.id); if (x) x.trackingNo = v;
        }, '填写快递单号 ' + b.studentId);
        if (!ok) { /* 让用户看到 toast 即可 */ }
      },
      async toggleBookInGroup(b, ev) {
        const ok = await this.commitData((d) => {
          const x = d.books.find((z) => z.id === b.id); if (x) x.inGroup = !x.inGroup;
        }, '更新进群状态 ' + b.studentId + ' ' + (b.inGroup ? '→ 未进群' : '→ 已进群'), { successMsg: '进群状态已更新' });
        if (!ok && ev) ev.target.checked = b.inGroup;
      },

      // ------------------------------------------------------ 30 分钟规划
      async togglePlanProof(p, ev) {
        const ok = await this.commitData((d) => {
          const x = d.plannings.find((z) => z.id === p.id);
          if (x) { if (x.paidWeek) throw new Error('已结款的规划不能再改留痕'); x.proofDone = !x.proofDone; }
        }, '更新 30 分钟规划留痕 ' + p.studentId, { successMsg: '已发清单留痕已更新' });
        if (!ok && ev) ev.target.checked = p.proofDone;
      },
      async setPlanAssignee(p, value) {
        const ok = await this.commitData((d) => {
          const x = d.plannings.find((z) => z.id === p.id);
          if (x) { if (x.paidWeek) throw new Error('已结款的规划不能再改派'); x.assignee = value; }
        }, '改派 30 分钟规划 ' + p.studentId + ' → ' + F.memberName(this.data, value), { successMsg: '规划跟进人已改派' });
        return ok;
      },
      async togglePlanOutsource(p, ev) {
        const ok = await this.commitData((d) => {
          const x = d.plannings.find((z) => z.id === p.id); if (x) x.isOutsourced = !x.isOutsourced;
        }, '更新规划外包标记 ' + p.studentId);
        if (!ok && ev) ev.target.checked = p.isOutsourced;
      },
      async setPlanOutsourceNote(p, value) {
        const v = String(value || '').trim();
        await this.commitData((d) => {
          const x = d.plannings.find((z) => z.id === p.id); if (x) x.outsourceNote = v;
        }, '填写规划外包说明 ' + p.studentId);
      },
      // ------------------------------------------------------ 全程陪跑
      async setMentorAssignee(m, value) {
        const ok = await this.commitData((d) => {
          const x = d.mentorships.find((z) => z.id === m.id);
          if (x) {
            if (x.milestone1PaidWeek || x.milestone2PaidWeek || x.partialPaidWeek) throw new Error('已经周结转账的全程不能再改派');
            x.assignee = value;
          }
        }, '改派全程主带人 ' + m.studentId + ' → ' + F.memberName(this.data, value), { successMsg: '全程主带人已改派' });
        return ok;
      },
      async toggleMentorOutsource(m, ev) {
        const ok = await this.commitData((d) => {
          const x = d.mentorships.find((z) => z.id === m.id); if (x) x.isOutsourced = !x.isOutsourced;
        }, '更新全程外包标记 ' + m.studentId);
        if (!ok && ev) ev.target.checked = m.isOutsourced;
      },
      async setMentorOutsourceNote(m, value) {
        const v = String(value || '').trim();
        await this.commitData((d) => {
          const x = d.mentorships.find((z) => z.id === m.id); if (x) x.outsourceNote = v;
        }, '填写全程外包说明 ' + m.studentId);
      },
      async adjustMentor(m, field, delta) {
        const labels = { hoursUsed: '腾讯会议时长', resumeRounds: '简历精修轮数', projectsCount: '项目辅导个数' };
        const ok = await this.commitData((d) => {
          const x = d.mentorships.find((z) => z.id === m.id);
          if (!x) throw new Error('找不到全程记录');
          const cur = F.n(x[field]);
          let next = cur + delta;
          if (field === 'hoursUsed') next = F.round2(next);
          next = Math.max(0, next);
          x[field] = next;
        }, '更新全程进度 ' + m.studentId + ' · ' + labels[field] + ' → ' + (F.n(m[field]) + delta), { successMsg: '进度已更新' });
        return ok;
      },
      async toggleMentorUnlock(m, which, ev) {
        const field = which === 'm1' ? 'milestone1Unlocked' : 'milestone2Unlocked';
        const paidField = which === 'm1' ? 'milestone1PaidWeek' : 'milestone2PaidWeek';
        const ok = await this.commitData((d) => {
          const x = d.mentorships.find((z) => z.id === m.id);
          if (!x) return;
          if (x[paidField]) throw new Error('该节点已经转过账，不能改解锁状态');
          if (F.n(x.partialSettlement) > 0) throw new Error('B 档折算后不再使用节点解锁');
          x[field] = !x[field];
        }, '更新全程节点解锁 ' + m.studentId + ' · ' + (which === 'm1' ? '节点1' : '节点2') + (m[field] ? ' → 未解锁' : ' → 已解锁'), { successMsg: '节点解锁状态已更新' });
        if (!ok && ev) ev.target.checked = !!m[field];
      },
      mentorLimitClass(value, limit) {
        const v = F.n(value);
        if (v > limit + 0.0001) return 'limit-over';
        if (Math.abs(v - limit) < 0.0001) return 'limit-at';
        return '';
      },

      // ------------------------------------------------------ 模拟面试
      async setMockMember(m, which, value) {
        const field = which === 'lead' ? 'leadMemberId' : 'assistMemberId';
        const other = which === 'lead' ? m.assistMemberId : m.leadMemberId;
        const ok = await this.commitData((d) => {
          const x = d.mocks.find((z) => z.id === m.id);
          if (!x) return;
          if (x.paidWeek) throw new Error('已结款的模拟面试不能再改派');
          if (!x.assistOutsourced && value === other) throw new Error('副考官未勾选「自行外包」时，主考官与副考官不能是同一人');
          x[field] = value;
        }, '改派模拟面试 ' + m.studentId + ' · ' + (which === 'lead' ? '主考官' : '副考官') + ' → ' + F.memberName(this.data, value), { successMsg: '模拟面试责任人已改派' });
        return ok;
      },
      async onMockMemberChange(m, which, ev) {
        const old = which === 'lead' ? m.leadMemberId : m.assistMemberId;
        const ok = await this.setMockMember(m, which, ev.target.value);
        if (!ok) ev.target.value = old;
      },
      async toggleMockOutsourced(m, ev) {
        const next = !m.assistOutsourced;
        if (!next && m.leadMemberId === m.assistMemberId) {
          if (ev) ev.target.checked = m.assistOutsourced;
          this.showToast('主考官与副考官当前是同一人；请先把副考官改成另一位，再取消自行外包。', 'warn');
          return;
        }
        const ok = await this.commitData((d) => {
          const x = d.mocks.find((z) => z.id === m.id); if (x) x.assistOutsourced = next;
        }, '更新模拟面试副考官外包标记 ' + m.studentId + ' → ' + (next ? '自行外包' : '非外包'), { successMsg: '外包标记已更新' });
        if (!ok && ev) ev.target.checked = m.assistOutsourced;
      },
      async setMockNote(m, value) {
        const v = String(value || '').trim();
        await this.commitData((d) => {
          const x = d.mocks.find((z) => z.id === m.id); if (x) x.assistOutsourceNote = v;
        }, '填写模拟面试外包说明 ' + m.studentId);
      },
      async setMockMode(m, value) { await this.commitData((d) => { const x = d.mocks.find((z) => z.id === m.id); if (x) x.mode = value; }, '更新模拟面试形式 ' + m.studentId); },
      async setMockDate(m, value) { await this.commitData((d) => { const x = d.mocks.find((z) => z.id === m.id); if (x) x.scheduledAt = String(value || ''); }, '更新模拟面试排期 ' + m.studentId); },
      async toggleMockProof(m, ev) {
        const ok = await this.commitData((d) => {
          const x = d.mocks.find((z) => z.id === m.id);
          if (x) { if (x.paidWeek) throw new Error('已结款的模拟面试不能再改反馈留痕'); x.proofDone = !x.proofDone; }
        }, '更新模拟面试 4 栏反馈留痕 ' + m.studentId, { successMsg: '4 栏反馈单留痕已更新' });
        if (!ok && ev) ev.target.checked = m.proofDone;
      },

      // ------------------------------------------------------ 状态文字
      planStatus(p) {
        if (p.voided) return { label: '已作废', cls: 'st-void' };
        if (p.paidWeek) return { label: '已结 ' + p.paidWeek, cls: 'st-paid' };
        if (p.proofDone) return { label: '这周能结', cls: 'st-ready' };
        return { label: '未完成', cls: 'st-wait' };
      },
      mockStatus(m) {
        if (m.voided) return { label: '已作废', cls: 'st-void' };
        if (m.paidWeek) return { label: '已结 ' + m.paidWeek, cls: 'st-paid' };
        if (m.proofDone) return { label: '这周能结', cls: 'st-ready' };
        return { label: '未完成', cls: 'st-wait' };
      },
      bookTag(b) {
        if (b.occupiesEarlyBundle) return '早鸟组合包';
        if (b.occupiesEarlyBook) return '早鸟书';
        if (b.source && b.source.indexOf('全程') >= 0) return '全程自带';
        return '原价';
      },
      auditStatusLabel(a) {
        return ({ submitted: '待复核', reviewed: '已复核待转账', paid: '已转账' })[a.status] || a.status;
      },
      auditStatusClass(a) {
        return ({ submitted: 'st-wait', reviewed: 'st-ready', paid: 'st-paid' })[a.status] || '';
      },
      // ------------------------------------------------------ 新单
      blankNewOrder() {
        const tracks = this.trackTags || [];
        const levels = this.levelTags || [];
        return {
          tier: 'book_early', trackTag: tracks[0] || '计院', levelTag: levels[0] || '常规有项目',
          studentId: '', studentIdTouched: false, wechat: '',
          paidDate: F.todayStr(), planAssignee: '', mentorAssignee: '',
          leadMemberId: '', assistMemberId: '', assistOutsourced: false, assistOutsourceNote: '',
          mockMode: '线下', mockScheduledAt: '', error: ''
        };
      },

      openNewOrder(prefillTier) {
        if (this.auditLocked) { this.showToast('周结单待复核中，业务数据暂时锁定。', 'warn'); return; }
        this.newOrder = this.blankNewOrder();
        this.newOrder.studentId = F.suggestStudentId(this.data, this.newOrder.trackTag);
        this.modal.newOrder = true;
        this.chooseNewTier(prefillTier || 'book_early');
      },

      newOrderTierBlocked(code) {
        if (!this.data) return '';
        const t = F.TIER[code];
        if (!t) return '无效套餐';
        const inv = F.inventory(this.data);
        if (t.earlyBook && inv.earlyBookUsed >= inv.earlyBookLimit) return '早鸟书池已满';
        if (t.earlyBundle && inv.earlyBundleUsed >= inv.earlyBundleLimit) return '早鸟组合包已满';
        if (code === 'full_1299' && inv.firstFullUsed >= inv.firstFullLimit) return '首批 1299 名额已满';
        return '';
      },

      chooseNewTier(code) {
        const blocked = this.newOrderTierBlocked(code);
        if (blocked) { this.showToast(blocked + '，请改选其他套餐', 'warn'); return; }
        if (!this.newOrder) return;
        this.newOrder.tier = code;
        this.newOrder.error = '';
        if (!this.newOrder.studentIdTouched) this.newOrder.studentId = F.suggestStudentId(this.data, this.newOrder.trackTag);
        this.resetNewOrderAssignments();
      },

      resetNewOrderAssignments() {
        if (!this.data || !this.newOrder) return;
        const rec = F.recommendAssignee(this.data, this.newOrder.trackTag, this.newOrder.levelTag);
        const recId = rec ? rec.id : '';
        const rank = F.rankedCandidates(this.data, this.newOrder.trackTag).map((m) => m.id);
        const allIds = this.members.map((m) => m.id);
        const order = rank.concat(allIds.filter((id) => !rank.includes(id)));
        const lead = recId || order[0] || '';
        const assist = order.find((id) => id !== lead) || '';
        this.newOrder.planAssignee = recId;
        this.newOrder.mentorAssignee = recId;
        this.newOrder.leadMemberId = lead;
        this.newOrder.assistMemberId = assist;
      },

      onNewOrderTrackChange(value) {
        this.newOrder.trackTag = value;
        if (!this.newOrder.studentIdTouched) this.newOrder.studentId = F.suggestStudentId(this.data, value);
        this.resetNewOrderAssignments();
      },

      onNewOrderIdInput(ev) {
        this.newOrder.studentId = ev.target.value;
        this.newOrder.studentIdTouched = true;
      },

      async submitNewOrder() {
        if (!this.newOrder) return;
        const p = F.clone(this.newOrder);
        p.mentorAssignee = p.mentorAssignee || '';
        p.planAssignee = p.planAssignee || '';
        let success = false;
        let targetTier = p.tier;
        success = await this.commitData((d) => {
          F.applyNewOrder(d, p);
        }, '录新单 ' + (p.studentId || '') + ' · ' + (F.TIER[p.tier] ? F.TIER[p.tier].shortName : ''), {
          successMsg: '已建单：' + p.studentId
        });
        if (!success) return;
        this.modal.newOrder = false;
        const kind = F.TIER[targetTier].kind;
        this.setView(kind === 'book' || kind === 'bundle' ? 'books' : (kind === 'plan' ? 'plannings' : (kind === 'mock' ? 'mocks' : 'mentorships')));
      },

      // ------------------------------------------------------ 老客升级
      blankUpgrade() {
        return {
          studentId: '', option: '', planAssignee: '', mentorAssignee: '',
          leadMemberId: '', assistMemberId: '', assistOutsourced: false,
          assistOutsourceNote: '', mockMode: '线下', mockScheduledAt: '', error: ''
        };
      },

      openUpgrade(studentId) {
        if (this.auditLocked) { this.showToast('周结单待复核中，业务数据暂时锁定。', 'warn'); return; }
        this.upgrade = this.blankUpgrade();
        if (studentId) this.upgrade.studentId = studentId;
        this.modal.upgrade = true;
        if (studentId) this.onUpgradeStudentChange(studentId);
      },

      onUpgradeStudentChange(studentId) {
        this.upgrade.studentId = studentId || '';
        this.upgrade.option = '';
        if (!this.upgrade.studentId) return;
        const opts = this.upgradeOptions.filter((o) => !o.blocked);
        if (opts.length) this.chooseUpgrade(opts[0].code);
      },

      chooseUpgrade(code) {
        const opt = this.upgradeOptions.find((o) => o.code === code);
        if (!opt) return;
        if (opt.blocked) { this.showToast(opt.blocked, 'warn'); return; }
        this.upgrade.option = code;
        this.upgrade.error = '';
        const s = this.upgradeStudent;
        if (!s) return;
        const rec = F.recommendAssignee(this.data, s.trackTag, s.levelTag);
        const def = F.upgradeDefaultMentor(this.data, s);
        const rank = F.rankedCandidates(this.data, s.trackTag).map((m) => m.id);
        const order = rank.concat(this.members.map((m) => m.id).filter((id) => !rank.includes(id)));
        const lead = def.memberId || (rec ? rec.id : order[0]) || '';
        this.upgrade.planAssignee = (rec ? rec.id : '') || order[0] || '';
        this.upgrade.mentorAssignee = lead;
        this.upgrade.leadMemberId = lead;
        this.upgrade.assistMemberId = order.find((id) => id !== lead) || '';
        this.upgrade.assistOutsourced = false;
        this.upgrade.assistOutsourceNote = '';
      },

      calcUpgradePreview(s, option) {
        if (!s || !option) return null;
        const d = this.data;
        if (option === 'add_plan') {
          return { kind: 'add_plan', delta: 60, newLabor: 60, needBook: false, needMock: false, newMentorFee: 0, targetTier: null };
        }
        if (option === 'add_book') {
          return { kind: 'add_book', delta: 59, newLabor: 0, needBook: true, needMock: false, newMentorFee: 0, targetTier: 'bundle_reg' };
        }
        const targetPrice = option === 'full_1299' ? 1299 : 1599;
        const delta = F.round2(targetPrice - F.n(s.totalPaid));
        if (s.currentTier === 'full_1299' && targetPrice === 1599) {
          const mts = F.activeMentorshipsOf(d, s);
          const mt = mts[0];
          const currentLabor = F.round2(
            F.sum(F.activePlanningsOf(d, s), (x) => F.n(x.fee)) +
            F.sum(F.activeMocksOf(d, s), (x) => F.mockTotal(x)) +
            (mt ? F.mentorValidFee(mt) : 0)
          );
          return {
            kind: 'upgrade_full', fromFull: true, targetPrice, targetLabor: F.FULL_LABOR_TOTAL[targetPrice],
            currentLabor, newLabor: F.round2(F.FULL_LABOR_TOTAL[targetPrice] - currentLabor),
            newMentorFee: 0, needBook: false, needMock: false, delta
          };
        }
        const plans = F.activePlanningsOf(d, s);
        const mocks = F.activeMocksOf(d, s);
        const existingLabor = F.round2(F.sum(plans, (x) => F.n(x.fee)) + F.sum(mocks, (x) => F.mockTotal(x)));
        const targetLabor = F.FULL_LABOR_TOTAL[targetPrice];
        const newLabor = F.round2(targetLabor - existingLabor);
        const needMock = mocks.length === 0;
        const needBook = !F.hasBookOf(d, s);
        return {
          kind: 'upgrade_full', fromFull: false, targetPrice, targetLabor, existingLabor, newLabor,
          needMock, needBook,
          newMentorFee: F.round2(newLabor - (needMock ? 200 : 0)),
          delta
        };
      },

      async submitUpgrade() {
        if (!this.upgrade || !this.upgrade.option) { this.showToast('请先选择一位学生和升级项', 'warn'); return; }
        const p = F.clone(this.upgrade);
        const option = p.option;
        const success = await this.commitData((d) => {
          F.applyUpgrade(d, p);
        }, '老客升级 ' + p.studentId + ' · ' + option, { successMsg: '升级已完成：' + p.studentId });
        if (!success) return;
        this.modal.upgrade = false;
        this.setView(option === 'add_plan' ? 'plannings' : 'mentorships');
      },

      // ------------------------------------------------------ 退费
      blankRefund() {
        return {
          studentId: '', node: 'A', partialSettlement: 250, mockRefund150: false,
          customAmount: '', responsibleMemberId: '', note: '', error: ''
        };
      },

      openRefund(studentId) {
        if (this.auditLocked) { this.showToast('周结单待复核中，业务数据暂时锁定。', 'warn'); return; }
        this.refund = this.blankRefund();
        this.modal.refund = true;
        if (studentId) this.onRefundStudentChange(studentId);
      },

      onRefundStudentChange(studentId) {
        this.refund.studentId = studentId || '';
        const s = studentId ? F.studentById(this.data, studentId) : null;
        this.refund.node = s && ['book_early', 'book_reg', 'plan_only', 'mock_only'].includes(s.currentTier) ? 'S' : 'A';
        this.refund.partialSettlement = 250;
        this.refund.mockRefund150 = false;
        this.refund.customAmount = '';
        this.refund.responsibleMemberId = this.currentOperatorId;
        this.refund.note = '';
      },

      refundNodeTitle(node) {
        return ({ A: 'A · 未启动实质服务（仅寄书）', B: 'B · 轻中度启动（已规划或第 1 轮简历/方案）', C: 'C · 深度服务不退费', D: 'D · 跟进人过失 / 外包翻车致退费', S: 'S · 单项未开展退费' })[node] || '';
      },

      async submitRefund() {
        if (!this.refund || !this.refund.studentId) { this.showToast('请选择要退费的学生', 'warn'); return; }
        const s = this.refundStudent;
        if (!s) return;
        if (this.refundQuote && this.refundQuote.amount > F.n(s.totalPaid) + 0.01) {
          this.showToast('退款金额不能超过该生已付总额 ' + this.money(s.totalPaid), 'error');
          return;
        }
        const payload = F.clone(this.refund);
        payload.partialSettlement = payload.partialSettlement === '' ? 250 : F.n(payload.partialSettlement);
        payload.customAmount = F.n(payload.customAmount);
        const success = await this.commitData((d) => { F.applyRefund(d, payload); },
          '登记退费 ' + payload.studentId + ' · ' + payload.node + ' 档',
          { successMsg: '退费已登记：' + payload.studentId });
        if (!success) return;
        this.modal.refund = false;
        this.setView('overview');
      },

      // ------------------------------------------------------ 团队支出
      blankExpense() {
        return { date: F.todayStr(), category: F.EXPENSE_CATEGORIES[0], amount: '', paySource: 'public_wallet', payerMemberId: this.currentOperatorId, note: '' };
      },
      openExpense() {
        if (this.auditLocked) { this.showToast('周结单待复核中，业务数据暂时锁定。', 'warn'); return; }
        this.expense = this.blankExpense();
        this.modal.expense = true;
      },
      async submitExpense() {
        if (!this.expense) return;
        const p = this.expense;
        if (!(F.n(p.amount) > 0)) { this.showToast('请输入大于 0 的金额', 'warn'); return; }
        if (!p.category) { this.showToast('请选择费用分类', 'warn'); return; }
        if (p.paySource === 'member_advance' && !p.payerMemberId) { this.showToast('成员先垫时，必须选是谁垫的', 'warn'); return; }
        const payload = F.clone(p);
        payload.amount = F.round2(F.n(payload.amount));
        const success = await this.commitData((d) => {
          d.externalExpenses.push({
            id: F.nextId('EX', d.externalExpenses), date: payload.date || F.todayStr(),
            category: payload.category, amount: payload.amount, paySource: payload.paySource,
            payerMemberId: payload.paySource === 'member_advance' ? payload.payerMemberId : '',
            reimbursedWeek: '', note: payload.note || '', createdBy: this.currentOperatorId
          });
        }, '录入团队支出 ' + payload.category + ' ' + payload.amount + '元', { successMsg: '已记入团队支出' });
        if (success) this.modal.expense = false;
      },
      async deleteExpense(e) {
        if (e.reimbursedWeek) { this.showToast('这笔垫款已经还了，不能删除。', 'warn'); return; }
        if (!systemConfirm('删除这笔团队支出？\n' + e.date + ' · ' + e.category + ' · ' + this.money(e.amount))) return;
        await this.commitData((d) => {
          const x = d.externalExpenses.find((z) => z.id === e.id);
          if (x && x.reimbursedWeek) throw new Error('这笔垫款已经还了，不能删除');
          d.externalExpenses = d.externalExpenses.filter((z) => z.id !== e.id);
        }, '删除误录的团队支出 ' + e.id + ' ' + e.category + ' ' + e.amount + '元', { successMsg: '已删除这笔支出' });
      },

      // ------------------------------------------------------ 周结流程
      async submitAudit() {
        if (this.activeAudit) { this.showToast('已有待复核的周结单，请先完成复核或撤回。', 'warn'); return; }
        const st = F.buildSettlement(this.data, this.weekLabel);
        if (!st.rows.length) { this.showToast('这周没有可结的劳务，也没有要还的垫款。', 'warn'); return; }
        const audit = F.makeAudit(this.data, st, this.currentOperatorId);
        const success = await this.commitData((d) => { d.weeklyAudits.push(F.clone(audit)); },
          '提交周结复核 ' + audit.week + '（劳务 ' + st.totalLaborPaid + ' + 还垫款 ' + st.totalReimbursePaid + '）',
          { allowLocked: true, successMsg: '已锁定本周账单，等待其他成员复核' });
        if (success) this.view = 'settle';
      },

      async withdrawAudit() {
        const a = this.activeAudit;
        if (!a) return;
        if (a.submittedBy !== this.currentOperatorId) { this.showToast('只有提交人本人可以撤回这张周结单。', 'warn'); return; }
        if (a.status === 'paid') return;
        if (!systemConfirm('撤回本周账单？已锁定的 itemSnapshot 会被删除，数据恢复可编辑。')) return;
        await this.commitData((d) => { d.weeklyAudits = d.weeklyAudits.filter((x) => x.id !== a.id); },
          '撤回周结提交 ' + a.week, { allowLocked: true, successMsg: '已撤回周结单' });
      },

      async reviewAudit() {
        const a = this.activeAudit;
        if (!a) return;
        if (a.status !== 'submitted') { this.showToast('当前状态无需复核。', 'warn'); return; }
        if (a.submittedBy === this.currentOperatorId) { this.showToast('复核人必须不同于提交人。请点右上角「设置」切换操作人（如汤磊平）再复核。', 'warn'); return; }
        const ok = await this.commitData((d) => {
          const x = d.weeklyAudits.find((z) => z.id === a.id);
          if (!x) throw new Error('找不到这张周结单');
          if (x.submittedBy === this.currentOperatorId) throw new Error('复核人必须不同于提交人');
          x.auditedBy = this.currentOperatorId;
          x.auditedAt = new Date().toISOString();
          x.status = 'reviewed';
        }, '复核通过周结 ' + a.week, { allowLocked: true, successMsg: '复核通过：' + this.operator.name });
        if (ok) this.showToast('复核通过，可以复制微信周报、确认已转账了', 'ok');
      },

      async confirmPaidAudit() {
        const a = this.activeAudit;
        if (!a) return;
        if (a.status !== 'reviewed') { this.showToast('需要先由另一名成员复核通过。', 'warn'); return; }
        if (!systemConfirm('确认已经按这张账单把钱转给成员了吗？\n\n这周总共要发：' + this.money(a.totalPaidOut) + '\n（劳务 ' + this.money(a.totalLaborPaid) + ' + 还垫款 ' + this.money(a.totalReimbursePaid) + '）\n\n确认后会把这周的劳务和垫款都记为已结。')) return;
        const ok = await this.commitData((d) => { F.markAuditPaid(d, a.id, this.currentOperatorId); },
          '确认周结转账 ' + a.week + ' 合计 ' + a.totalPaidOut + '元',
          { allowLocked: true, successMsg: '已确认转账，这周劳务和垫款都记为已结' });
        if (ok) this.setView('overview');
      },

      breakdownFor(memberId) {
        const v = this.settleView;
        const b = v && v.breakdown ? v.breakdown[memberId] : null;
        if (!b) return { grossLabor: 0, clawback: 0, labor: 0, reimburse: 0 };
        return {
          grossLabor: b.grossLabor !== undefined ? F.n(b.grossLabor) : F.round2(F.n(b.labor) + F.n(b.clawback)),
          clawback: F.n(b.clawback),
          labor: F.n(b.labor),
          reimburse: F.n(b.reimburse)
        };
      },
      settleTotalFor(memberId) {
        const b = this.breakdownFor(memberId);
        return F.round2(b.labor + b.reimburse);
      },

      buildWeeklyReport(audit) {
        if (!audit) return '';
        const f = this.financial;
        const lines = [];
        lines.push('【' + audit.week + ' 本周结算】');
        lines.push('累计收到：' + this.plain(f.totalReceived) + ' 元｜已退给学生：' + this.plain(f.totalRefunded) +
          ' 元｜团队支出：' + this.plain(f.totalExternalExpenses) + ' 元（还没还的成员垫款：' + this.plain(f.pendingReimburse) + ' 元）');
        lines.push('这周总共要发：' + this.plain(audit.totalPaidOut) + ' 元');
        this.members.forEach((m) => {
          const b = (audit.breakdown && audit.breakdown[m.id]) || { labor: 0, reimburse: 0 };
          lines.push('- ' + m.name + '：劳务 ' + this.plain(b.labor) + ' + 还垫款 ' + this.plain(b.reimburse) + ' = ' + this.plain(F.n(b.labor) + F.n(b.reimburse)) + ' 元');
        });
        lines.push('还没结算的劳务：' + this.plain(f.frozenMentor + f.pendingMock) + ' 元｜公账结余：' + this.plain(f.publicNetPool) +
          ' 元（预计每人分红：' + this.plain(f.dividends.basePer) + ' 元）');
        const financeName = (this.members.find((m) => m.role === 'finance') || {}).name || '—';
        const reviewer = F.memberName(this.data, audit.auditedBy || '');
        lines.push('微信公款应该还剩：' + this.plain(f.walletTheoretical) + ' 元（对账：' +
          (f.balanced ? '账对得上' : '还差 ' + this.plain(f.diff)) + '｜财务：' + financeName + '｜复核：' + (audit.auditedBy ? reviewer : '待复核') + '）');
        return lines.join('\n');
      },

      buildOverviewText() {
        const f = this.financial;
        const lines = [];
        lines.push('【2027 复试项目 · 全期账目】');
        lines.push('生成时间：' + new Date().toLocaleString('zh-CN') + '｜当前操作人：' + this.operator.name);
        lines.push('');
        lines.push('累计收到：' + this.plain(f.totalReceived) + ' 元｜已退给学生：' + this.plain(f.totalRefunded) +
          ' 元｜实际留下：' + this.plain(f.totalReceived - f.totalRefunded) + ' 元');
        lines.push('个人应得劳务合计：' + this.plain(f.totalValidLabor) + ' 元｜公账收入：' + this.plain(f.publicIncome) +
          ' 元｜团队支出：' + this.plain(f.totalExternalExpenses) + ' 元｜公账结余：' + this.plain(f.publicNetPool) + ' 元');
        lines.push('微信公款应该还剩：' + this.plain(f.walletTheoretical) + ' 元｜对账：' + (f.balanced ? '账对得上' : '还差 ' + this.money(f.diff)));
        lines.push('');
        lines.push('四个人能拿多少：');
        this.memberRows.forEach((r) => {
          lines.push('· ' + r.name + '（' + r.roleLabel + '）：已拿到 ' + this.plain(r.received) + '｜这周能结 ' + this.plain(r.eligible) +
            '｜还没结算 ' + this.plain(r.frozen) + '｜还要扣款 ' + this.plain(r.outstanding) + '｜垫款还没还 ' + this.plain(r.reimburse) +
            '｜预计分红 ' + this.plain(r.dividend) + '｜预计总共到手 ' + this.plain(r.total) + ' 元');
        });
        lines.push('');
        lines.push('库存：早鸟书 ' + this.inventory.earlyBookUsed + '/' + this.inventory.earlyBookLimit + '｜早鸟组合包 ' +
          this.inventory.earlyBundleUsed + '/' + this.inventory.earlyBundleLimit + '｜首批全程 ' + this.inventory.firstFullUsed + '/' + this.inventory.firstFullLimit);
        lines.push('对账：微信公款应该还剩 = 还没发的劳务 + 还没还的垫款 + 公账结余');
        return lines.join('\n');
      },

      async copyText(text, okMsg) {
        if (!text) { this.showToast('没有可复制的文本', 'warn'); return; }
        try {
          await navigator.clipboard.writeText(text);
          this.showToast(okMsg || '已复制到剪贴板', 'ok');
        } catch (e) {
          // 旧浏览器 / 拒绝剪贴板时的兜底
          const ta = document.createElement('textarea');
          ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px';
          document.body.appendChild(ta); ta.select();
          try { document.execCommand('copy'); this.showToast(okMsg || '已复制到剪贴板', 'ok'); }
          catch (err) { this.showToast('复制失败，请手动选择文本', 'error'); }
          document.body.removeChild(ta);
        }
      },

      async copyOverviewText() { await this.copyText(this.buildOverviewText(), '全期账目已复制'); },

      copyWeeklyReport() {
        const a = this.reportAudit;
        if (!a) { this.showToast('还没有复核过的周结单可复制', 'warn'); return; }
        this.copyText(this.buildWeeklyReport(a), '微信周报已复制');
      },

      downloadBackup() {
        try {
          const blob = new Blob([JSON.stringify(this.data, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'data-backup-' + F.todayStr() + '.json';
          document.body.appendChild(a); a.click(); document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 2000);
          this.showToast('已开始下载 data.json 备份', 'ok');
        } catch (e) { this.showToast('下载失败：' + e.message, 'error'); }
      },

      // ------------------------------------------------------ 团队配置
      async saveSubsidy(field, ev) {
        const pct = Number(ev.target.value);
        if (!isFinite(pct) || pct < 0) { this.showToast('辛苦费比例不能为负数', 'warn'); ev.target.value = this.ratePct(this.data.meta.subsidyConfig[field]); return; }
        const rate = pct / 100;
        const other = field === 'financeRate' ? F.n(this.data.meta.subsidyConfig.dispatcherRate) : F.n(this.data.meta.subsidyConfig.financeRate);
        if (rate + other > 1.00001) { this.showToast('财务 + 派单辛苦费合计不能超过 100%', 'warn'); ev.target.value = this.ratePct(this.data.meta.subsidyConfig[field]); return; }
        const ok = await this.commitData((d) => { d.meta.subsidyConfig[field] = rate; },
          '调整最后分账辛苦费 ' + field + ' → ' + pct + '%', { allowLocked: true, successMsg: '最后分账辛苦费已更新' });
        if (!ok) ev.target.value = this.ratePct(this.data.meta.subsidyConfig[field]);
      },
      async saveMemberRole(m, value) {
        const ok = await this.commitData((d) => {
          const x = d.members.find((z) => z.id === m.id); if (x) x.role = value;
        }, '调整成员角色 ' + m.name + ' → ' + this.roleLabel(value), { allowLocked: true, successMsg: m.name + ' 的角色已更新为「' + this.roleLabel(value) + '」' });
        return ok;
      },
      async toggleMemberTag(m, tag, ev) {
        const has = (m.tags || []).includes(tag);
        const ok = await this.commitData((d) => {
          const x = d.members.find((z) => z.id === m.id);
          if (!x) return;
          if (!Array.isArray(x.tags)) x.tags = [];
          if (has) x.tags = x.tags.filter((t) => t !== tag);
          else x.tags.push(tag);
        }, '调整成员方向标签 ' + m.name + ' ' + (has ? '移除 ' : '加入 ') + tag, { allowLocked: true });
        if (!ok && ev) ev.target.checked = has;
      },

      // ------------------------------------------------------ 学生标签选项（可自定义）
      trackTagUsedCount(name) {
        return (this.data.students || []).filter((s) => s.trackTag === name).length;
      },
      levelTagUsedCount(name) {
        return (this.data.students || []).filter((s) => s.levelTag === name).length;
      },
      async addTrackTag() {
        const name = String(this.tagDrafts.trackName || '').trim();
        const prefix = String(this.tagDrafts.trackPrefix || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
        if (!name) { this.showToast('请先填写新方向名称', 'warn'); return false; }
        if (name.length > 12) { this.showToast('方向名称请控制在 12 个字以内', 'warn'); return false; }
        if (this.trackTags.includes(name)) { this.showToast('报考方向「' + name + '」已经存在', 'warn'); return false; }
        if (!prefix) { this.showToast('请填编号前缀（1–4 位大写字母 / 数字，如 SE）', 'warn'); return false; }
        const dup = this.trackOptions.find((t) => t.prefix === prefix);
        if (dup) { this.showToast('编号前缀 ' + prefix + ' 已被方向「' + dup.name + '」使用', 'warn'); return false; }
        const ok = await this.commitData((d) => {
          d.meta.tagConfig.tracks.push({ name, prefix });
          // 新方向默认 4 位成员都能带，避免新增后无人可推荐；不需要可立即取消勾选。
          d.members.forEach((m) => {
            if (!Array.isArray(m.tags)) m.tags = [];
            if (!m.tags.includes(name)) m.tags.push(name);
          });
        }, '新增学生报考方向 ' + name + '（编号前缀 ' + prefix + '）', {
          allowLocked: true,
          successMsg: '已新增报考方向「' + name + '」；4 位成员的「可带方向」已同步勾选，可按需取消。'
        });
        if (ok) { this.tagDrafts.trackName = ''; this.tagDrafts.trackPrefix = ''; }
        return ok;
      },
      async removeTrackTag(name) {
        if (this.trackOptions.length <= 1) { this.showToast('至少保留一个报考方向；可以先新增再删旧的。', 'warn'); return false; }
        const used = this.trackTagUsedCount(name);
        if (used) { this.showToast('还有 ' + used + ' 位学生的报考方向是「' + name + '」，不能删除。', 'warn'); return false; }
        if (!systemConfirm('删除学生报考方向「' + name + '」？\n\n4 位成员的「可带方向」里也会同步移除它；已有历史记录不受影响。')) return false;
        const ok = await this.commitData((d) => {
          d.meta.tagConfig.tracks = d.meta.tagConfig.tracks.filter((t) => t.name !== name);
          d.members.forEach((m) => { m.tags = (m.tags || []).filter((t) => t !== name); });
        }, '删除学生报考方向 ' + name, { allowLocked: true, successMsg: '已删除报考方向「' + name + '」' });
        return ok;
      },
      async addLevelTag() {
        const name = String(this.tagDrafts.levelName || '').trim();
        if (!name) { this.showToast('请先填写新的难度 / 风险标签', 'warn'); return false; }
        if (name.length > 16) { this.showToast('标签请控制在 16 个字以内', 'warn'); return false; }
        if (this.levelTags.includes(name)) { this.showToast('难度 / 风险标签「' + name + '」已经存在', 'warn'); return false; }
        const ok = await this.commitData((d) => {
          d.meta.tagConfig.levels.push(name);
        }, '新增学生难度/风险标签 ' + name, { allowLocked: true, successMsg: '已新增学生标签「' + name + '」' });
        if (ok) this.tagDrafts.levelName = '';
        return ok;
      },
      async removeLevelTag(name) {
        if (this.levelOptions.length <= 1) { this.showToast('至少保留一个难度 / 风险标签；可以先新增再删旧的。', 'warn'); return false; }
        const used = this.levelTagUsedCount(name);
        if (used) { this.showToast('还有 ' + used + ' 位学生的标签是「' + name + '」，不能删除。', 'warn'); return false; }
        if (!systemConfirm('删除学生难度 / 风险标签「' + name + '」？\n\n已有历史记录不受影响。')) return false;
        const ok = await this.commitData((d) => {
          d.meta.tagConfig.levels = d.meta.tagConfig.levels.filter((x) => x !== name);
        }, '删除学生难度/风险标签 ' + name, { allowLocked: true, successMsg: '已删除学生标签「' + name + '」' });
        return ok;
      },

      // ------------------------------------------------------ 设置
      openSettings() { this.modal.settings = true; },

      viewTab(n) { return this.view === n; }
    }
  });

  app.mount('#app');
})();
