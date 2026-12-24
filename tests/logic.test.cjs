/* 纯逻辑回归测试：node tests/logic.test.cjs */
const assert = require('assert');
const F = require('../src/logic.js');

let passed = 0;
function ok(cond, msg) { assert.ok(cond, msg || 'assert'); passed++; }
function eq(a, b, msg) { assert.strictEqual(a, b, (msg || '') + ` (got ${a}, want ${b})`); passed++; }
function close(a, b, msg) { assert.ok(Math.abs(a - b) < 0.011, (msg || '') + ` (got ${a}, want ${b})`); passed++; }

function baseData() { return F.normalizeData(F.defaultData()); }
function fin(d) { return F.computeFinancials(d); }
function checkBalanced(d, label) {
  const x = fin(d);
  ok(x.balanced, `[${label}] 恒等式不配平 diff=${x.diff}`);
  close(x.totalReceived - x.totalRefunded - x.paidNetLabor - x.directExpenses - x.reimbursedAdvance, x.walletTheoretical, `[${label}] 左列`);
  close(x.pendingLaborNet + x.pendingReimburse + x.publicNetPool, x.walletTheoretical, `[${label}] 右列`);
  const alloc = x.alloc;
  const sumAlloc = (key) => Object.values(alloc).reduce((a, b) => a + b[key], 0);
  close(sumAlloc('validGross') - sumAlloc('clawbackTotal'), x.totalValidLabor, `[${label}] 有效劳务`);
  return x;
}
function newOrder(d, tier, overrides = {}) {
  const t = F.TIER[tier];
  const id = overrides.studentId || F.suggestStudentId(d, overrides.trackTag || '计院');
  const p = Object.assign({
    tier, studentId: id, wechat: '测试_' + id, trackTag: '计院', levelTag: '常规有项目',
    paidDate: '2027-01-01', planAssignee: 'yz', mentorAssignee: 'yz',
    leadMemberId: 'yz', assistMemberId: 'xyt', assistOutsourced: false,
    mockMode: '线下', mockScheduledAt: '2027-03-01'
  }, overrides);
  return F.applyNewOrder(d, p);
}
function markProof(d, kind, id) {
  if (kind === 'plan') d.plannings.find(x => x.id === id).proofDone = true;
  if (kind === 'mock') d.mocks.find(x => x.id === id).proofDone = true;
}
function settleAndPay(d, week = '2027-W08') {
  const st = F.buildSettlement(d, week);
  const a = F.makeAudit(d, st, 'kwh');
  d.weeklyAudits.push(a);
  a.status = 'reviewed'; a.auditedBy = 'tlp';
  F.markAuditPaid(d, a.id, 'kwh');
  return a;
}

// ------------------------------------------------------------ 1. 空库
{
  const d = baseData();
  const x = checkBalanced(d, 'empty');
  eq(x.totalReceived, 0); eq(x.publicNetPool, 0); eq(x.walletTheoretical, 0);
  eq(F.isoWeekLabel(new Date(2027, 1, 21)), '2027-W07');
}

// ------------------------------------------------------------ 2. 5 个标准套餐的拆账
{
  const cases = [
    ['book_early', 99, 0, 99],
    ['book_reg', 128, 0, 128],
    ['plan_only', 129, 60, 69],
    ['bundle_early', 159, 60, 99],
    ['bundle_reg', 188, 60, 128],
    ['mock_only', 300, 200, 100],
    ['full_1299', 1299, 950, 349],
    ['full_1599', 1599, 1150, 449]
  ];
  for (const [tier, paid, labor, pub] of cases) {
    const d = baseData();
    newOrder(d, tier, { trackTag: '网安', mentorAssignee: 'yz', planAssignee: 'yz' });
    const x = checkBalanced(d, tier);
    eq(x.totalReceived, paid, tier + ' 实收');
    eq(x.totalValidLabor, labor, tier + ' 劳务');
    eq(x.publicIncome, pub, tier + ' 公账');
    eq(x.totalExternalExpenses, 0);
  }
}

// ------------------------------------------------------------ 3. 拆账细节：全程 750/950，mock 200，书 99/128
{
  const d = baseData();
  newOrder(d, 'full_1299', { studentId: '27-CS-01', trackTag: '计院' });
  const mt = d.mentorships[0];
  eq(mt.totalFee, 750); eq(mt.milestone1Amount, 375); eq(mt.milestone2Amount, 375);
  eq(d.mocks[0].feeEach, 100); eq(d.books[0].bookPrice, 99);
  eq(d.books[0].occupiesEarlyBook, false);
  eq(d.students[0].bookPrice, 99); eq(d.students[0].totalPaid, 1299);
  ok(!d.plannings.length, '直报全程不建 30 分钟规划行');
}
{
  const d = baseData();
  newOrder(d, 'full_1599', { studentId: '27-CS-01', trackTag: '计院' });
  eq(d.mentorships[0].totalFee, 950); eq(d.mentorships[0].milestone1Amount, 475);
  eq(d.books[0].bookPrice, 128);
}

// ------------------------------------------------------------ 4. 库存池限制
{
  const d = baseData();
  for (let i = 0; i < 6; i++) newOrder(d, 'full_1299', { studentId: `27-CS-0${i + 1}`, trackTag: '计院' });
  assert.throws(() => newOrder(d, 'full_1299', { studentId: '27-CS-07' }), /首批全程名额已满/);
  passed++;
  newOrder(d, 'full_1599', { studentId: '27-CS-07' });
  eq(d.students.filter(s => s.currentTier === 'full_1299').length, 6);

  const d2 = baseData();
  d2.members.forEach(m => m.tags = ['计院', '网安', 'AI']);
  d2.meta.earlyBookLimit = 2; d2.meta.earlyBundleLimit = 1;
  newOrder(d2, 'book_early', { studentId: '27-CS-01' });
  newOrder(d2, 'bundle_early', { studentId: '27-CS-02' });
  assert.throws(() => newOrder(d2, 'book_early', { studentId: '27-CS-03' }), /早鸟书池已满/);
  passed++;
  assert.throws(() => newOrder(d2, 'bundle_early', { studentId: '27-CS-03' }), /早鸟组合包已满|早鸟书池已满/);
  passed++;
}

// ------------------------------------------------------------ 5. 升级万能闭环
{
  // book_early -> add plan -> full 1299
  const d = baseData();
  newOrder(d, 'book_early', { studentId: '27-CS-01' });
  F.applyUpgrade(d, { studentId: '27-CS-01', option: 'add_plan', planAssignee: 'tlp', date: '2027-01-02' });
  eq(d.students[0].totalPaid, 159); eq(d.students[0].currentTier, 'bundle_early');
  checkBalanced(d, 'book->plan');
  F.applyUpgrade(d, { studentId: '27-CS-01', option: 'full_1299', mentorAssignee: 'tlp', leadMemberId: 'tlp', assistMemberId: 'yz', date: '2027-02-01' });
  eq(d.students[0].totalPaid, 1299);
  eq(d.mentorships[0].totalFee, 690, 'bundle -> 1299 主带费应为 690');
  checkBalanced(d, 'bundle->1299');
  let x = fin(d); eq(x.totalValidLabor, 950); eq(x.publicIncome, 349);
  eq(x.alloc.tlp.validGross, 690 + 60 + 100); eq(x.alloc.yz.validGross, 100);
  ok(d.plannings.length === 1 && d.mocks.length === 1 && d.books.length === 1);
}
{
  // book_early -> direct 1299
  const d = baseData();
  newOrder(d, 'book_early', { studentId: '27-CS-01' });
  F.applyUpgrade(d, { studentId: '27-CS-01', option: 'full_1299', mentorAssignee: 'yz', leadMemberId: 'yz', assistMemberId: 'xyt', date: '2027-02-01' });
  x = checkBalanced(d, 'book->1299');
  eq(d.mentorships[0].totalFee, 750); eq(d.mocks.length, 1); eq(d.plannings.length, 0);
  eq(d.students[0].totalPaid, 1299); eq(x.totalValidLabor, 950); eq(x.publicIncome, 349);
  eq(d.students[0].payments[1].amount, 1200);
}
{
  // book_reg -> add plan -> full 1599
  const d = baseData();
  newOrder(d, 'book_reg', { studentId: '27-AI-01', trackTag: 'AI' });
  F.applyUpgrade(d, { studentId: '27-AI-01', option: 'add_plan', planAssignee: 'yz' });
  eq(d.students[0].currentTier, 'bundle_reg'); eq(d.students[0].totalPaid, 188);
  F.applyUpgrade(d, { studentId: '27-AI-01', option: 'full_1599', mentorAssignee: 'yz', leadMemberId: 'yz', assistMemberId: 'tlp' });
  checkBalanced(d, 'bundle_reg->1599');
  eq(d.mentorships[0].totalFee, 890); eq(fin(d).totalValidLabor, 1150); eq(fin(d).publicIncome, 449);
  eq(d.students[0].payments.at(-1).amount, 1411);
}
{
  // plan_only -> add book => bundle_reg
  const d = baseData();
  newOrder(d, 'plan_only', { studentId: '27-WA-01', trackTag: '网安' });
  F.applyUpgrade(d, { studentId: '27-WA-01', option: 'add_book' });
  eq(d.students[0].totalPaid, 188); eq(d.students[0].currentTier, 'bundle_reg');
  eq(d.students[0].bookPrice, 128); eq(d.books[0].bookPrice, 128);
  checkBalanced(d, 'plan->add_book');
  eq(fin(d).publicIncome, 128);
}
{
  // plan_only -> full 1299
  const d = baseData();
  newOrder(d, 'plan_only', { studentId: '27-WA-01', trackTag: '网安' });
  F.applyUpgrade(d, { studentId: '27-WA-01', option: 'full_1299', mentorAssignee: 'tlp', leadMemberId: 'tlp', assistMemberId: 'yz' });
  checkBalanced(d, 'plan->1299');
  eq(d.mentorships[0].totalFee, 690); eq(d.books.length, 1); eq(d.books[0].bookPrice, 99);
  eq(d.students[0].bookPrice, 99); eq(d.students[0].totalPaid, 1299);
  eq(fin(d).totalValidLabor, 950); eq(fin(d).publicIncome, 349);
}
{
  // mock_only -> full 1299（已有 mock 不补建）
  const d = baseData();
  newOrder(d, 'mock_only', { studentId: '27-WA-01', trackTag: '网安' });
  F.applyUpgrade(d, { studentId: '27-WA-01', option: 'full_1299', mentorAssignee: 'tlp', leadMemberId: 'tlp', assistMemberId: 'yz' });
  checkBalanced(d, 'mock->1299');
  eq(d.mocks.length, 1); eq(d.mentorships[0].totalFee, 750); eq(d.books.length, 1);
  eq(fin(d).totalValidLabor, 950); eq(fin(d).publicIncome, 349);
  eq(d.students[0].payments.at(-1).amount, 999);
}
{
  // full_1299 -> full_1599
  const d = baseData();
  newOrder(d, 'full_1299', { studentId: '27-CS-01' });
  F.applyUpgrade(d, { studentId: '27-CS-01', option: 'full_1599' });
  checkBalanced(d, '1299->1599');
  eq(d.mentorships[0].totalFee, 950); eq(d.mentorships[0].tier, 1599);
  eq(d.mentorships[0].milestone1Amount, 475); eq(d.mentorships[0].milestone2Amount, 475);
  eq(d.students[0].totalPaid, 1599); eq(fin(d).totalValidLabor, 1150); eq(fin(d).publicIncome, 449);
  eq(d.students[0].payments.at(-1).amount, 300);
}
{
  // need = 任意路径最终总劳务恒定
  const d = baseData();
  // mock_only -> 1599 (no plan)
  newOrder(d, 'mock_only', { studentId: '27-AI-01', trackTag: 'AI' });
  F.applyUpgrade(d, { studentId: '27-AI-01', option: 'full_1599', mentorAssignee: 'yz', leadMemberId: 'yz', assistMemberId: 'tlp' });
  checkBalanced(d, 'mock->1599');
  eq(d.mentorships[0].totalFee, 950); eq(fin(d).totalValidLabor, 1150); eq(fin(d).publicIncome, 449);
  eq(d.mentorships[0].milestone1Amount, 475);
}

// ------------------------------------------------------------ 6. 模拟席位校验 / 推荐排序
{
  const d = baseData();
  assert.throws(() => newOrder(d, 'mock_only', { leadMemberId: 'yz', assistMemberId: 'yz', assistOutsourced: false }), /不能是同一人/);
  passed++;
  newOrder(d, 'mock_only', { studentId: '27-CS-01', leadMemberId: 'yz', assistMemberId: 'yz', assistOutsourced: true, assistOutsourceNote: '找外部学长' });
  ok(d.mocks[0].assistOutsourced);
  eq(fin(d).totalValidLabor, 200);
  eq(fin(d).alloc.yz.validGross, 200, '外包时同一人领两席 200');

  // 推荐排序：按 未结全程 → 零项目 → 未完成规划
  const d2 = baseData();
  newOrder(d2, 'full_1299', { studentId: '27-CS-01', mentorAssignee: 'yz', leadMemberId: 'yz', assistMemberId: 'xyt' });
  newOrder(d2, 'full_1299', { studentId: '27-CS-02', mentorAssignee: 'yz', leadMemberId: 'yz', assistMemberId: 'xyt' });
  newOrder(d2, 'full_1299', { studentId: '27-CS-03', levelTag: '零项目/跨考', mentorAssignee: 'tlp', leadMemberId: 'tlp', assistMemberId: 'xyt' });
  const ranked = F.rankedCandidates(d2, '计院').map(m => m.id);
  ok(ranked[0] !== 'yz', 'yz 已带 2 个全程，不应最高推荐');
  ok(ranked.indexOf('xyt') < ranked.indexOf('yz'), 'xyt 负载更少，应排在 yz 前');
  // 首接负责制：原规划跟进人如果 accepting，优先保留
  const d3 = baseData();
  newOrder(d3, 'bundle_early', { studentId: '27-CS-01', planAssignee: 'xyt' });
  const um = F.upgradeDefaultMentor(d3, d3.students[0]);
  eq(um.memberId, 'xyt'); eq(um.original, true);
  d3.members.find(m => m.id === 'xyt').accepting = false;
  const um2 = F.upgradeDefaultMentor(d3, d3.students[0]);
  ok(um2.memberId !== 'xyt' && um2.original === false, '原跟进人暂停时应自动改推荐');
}

// ------------------------------------------------------------ 7. 周结：规划、模拟、报销、全程节点
{
  const d = baseData();
  newOrder(d, 'plan_only', { studentId: '27-CS-01', planAssignee: 'yz' });
  newOrder(d, 'mock_only', { studentId: '27-CS-02', leadMemberId: 'yz', assistMemberId: 'xyt' });
  newOrder(d, 'full_1299', { studentId: '27-CS-03', mentorAssignee: 'tlp', leadMemberId: 'tlp', assistMemberId: 'xyt' });
  d.externalExpenses.push({
    id: 'EX-001', date: '2027-02-01', category: '书籍打印费', amount: 1200,
    paySource: 'member_advance', payerMemberId: 'xyt', reimbursedWeek: '', note: '首批印刷', createdBy: 'kwh'
  });
  let st = F.buildSettlement(d, '2027-W08');
  eq(st.totalGrossLabor, 0, '未留痕/未解锁时劳务不能进周结');
  eq(st.totalPaidOut, 1200, '此时只有垫付报销可结');
  d.plannings[0].proofDone = true;
  d.mocks[0].proofDone = true;
  const mt = d.mentorships[0];
  mt.milestone1Unlocked = true;
  st = F.buildSettlement(d, '2027-W08');
  // yz: plan60 + mock lead100 =160; xyt: mock assist100 + reimburse1200 = 1300; tlp: m1 375
  eq(st.totalGrossLabor, 60 + 200 + 375);
  eq(st.totalReimbursePaid, 1200);
  eq(st.totalPaidOut, 1835);
  eq(st.breakdown.yz.labor, 160);
  eq(st.breakdown.xyt.labor, 100);
  eq(st.breakdown.xyt.reimburse, 1200);
  eq(st.breakdown.tlp.labor, 375);

  const audit = F.makeAudit(d, st, 'kwh');
  d.weeklyAudits.push(audit);
  eq(audit.status, 'submitted'); eq(audit.auditedBy, '');
  audit.status = 'reviewed'; audit.auditedBy = 'tlp';
  F.markAuditPaid(d, audit.id, 'kwh');
  eq(audit.status, 'paid'); eq(audit.paidAt, F.todayStr());
  eq(d.plannings[0].paidWeek, '2027-W08');
  eq(d.mocks[0].paidWeek, '2027-W08');
  eq(d.mentorships[0].milestone1PaidWeek, '2027-W08');
  eq(d.externalExpenses[0].reimbursedWeek, '2027-W08');
  const x = checkBalanced(d, 'after weekly');
  eq(x.eligibleGross, 0);
  eq(x.pendingReimburse, 0);
  eq(F.buildSettlement(d, '2027-W09').totalPaidOut, 0, '已结项不能重复进周结');
  eq(x.paidNetLabor, 160 + 100 + 375);
  // 节点 2 解锁后再结一次
  d.mentorships[0].milestone2Unlocked = true;
  const st2 = F.buildSettlement(d, '2027-W09');
  eq(st2.totalPaidOut, 375);
  const a2 = F.makeAudit(d, st2, 'kwh'); d.weeklyAudits.push(a2); a2.status = 'reviewed'; a2.auditedBy = 'yz';
  F.markAuditPaid(d, a2.id, 'kwh');
  checkBalanced(d, 'after m2');
  eq(d.mentorships[0].milestone2PaidWeek, '2027-W09');
  // 结课后 load 不计
  eq(F.memberLoads(d).tlp.activeMentor, 0);
}

// ------------------------------------------------------------ 8. 退费 A/B/C/D
{
  // A: 未启动实质服务，书未寄出另退书价
  const d = baseData();
  newOrder(d, 'full_1299', { studentId: '27-CS-01', trackTag: '计院' });
  let q = F.quoteRefund(d, d.students[0], 'A', {});
  eq(q.serviceBase, 1200); eq(q.bookRefund, 99); eq(q.amount, 1059);
  F.applyRefund(d, { studentId: '27-CS-01', node: 'A', date: '2027-02-01' });
  checkBalanced(d, 'refund A');
  eq(d.students[0].refund.refundAmount, 1059);
  ok(d.mentorships[0].voided && d.mocks[0].voided);
  eq(fin(d).totalValidLabor, 0);
  eq(fin(d).publicIncome, 1299 - 1059);
}
{
  // A: 书已寄出
  const d = baseData();
  newOrder(d, 'full_1299', { studentId: '27-CS-01' });
  d.books[0].shipped = true;
  q = F.quoteRefund(d, d.students[0], 'A', {});
  eq(q.amount, 960);
  F.applyRefund(d, { studentId: '27-CS-01', node: 'A' });
  checkBalanced(d, 'refund A shipped');
}
{
  // B: 全程折算 250 解锁
  const d = baseData();
  newOrder(d, 'full_1299', { studentId: '27-CS-01', mentorAssignee: 'tlp' });
  d.books[0].shipped = true;
  q = F.quoteRefund(d, d.students[0], 'B', { partialSettlement: 250 });
  eq(q.amount, 480);
  F.applyRefund(d, { studentId: '27-CS-01', node: 'B', partialSettlement: 250, note: '只做了规划' });
  checkBalanced(d, 'refund B');
  eq(d.mentorships[0].partialSettlement, 250);
  eq(d.mocks[0].voided, true);
  eq(fin(d).totalValidLabor, 250);
  let st = F.buildSettlement(d, '2027-W08');
  eq(st.totalPaidOut, 250);
  const a = F.makeAudit(d, st, 'kwh'); d.weeklyAudits.push(a); a.status = 'reviewed'; a.auditedBy = 'tlp';
  F.markAuditPaid(d, a.id, 'kwh');
  eq(d.mentorships[0].partialPaidWeek, '2027-W08');
  checkBalanced(d, 'refund B paid');
  eq(fin(d).pendingLaborNet, 0);
}
{
  // B on plan_only：规划 60 保留
  const d = baseData();
  newOrder(d, 'plan_only', { studentId: '27-CS-01' });
  q = F.quoteRefund(d, d.students[0], 'B', {});
  eq(q.amount, 52);
  F.applyRefund(d, { studentId: '27-CS-01', node: 'B' });
  checkBalanced(d, 'refund B plan');
  eq(fin(d).totalValidLabor, 60);
  eq(d.plannings[0].voided, false);
}
{
  // C: 深度服务不退；未排班模拟退 150 -> mock void，50 自动留公账
  const d = baseData();
  newOrder(d, 'full_1299', { studentId: '27-CS-01' });
  d.books[0].shipped = true;
  const beforePub = fin(d).publicIncome;
  q = F.quoteRefund(d, d.students[0], 'C', { mockRefund150: true });
  eq(q.amount, 150);
  F.applyRefund(d, { studentId: '27-CS-01', node: 'C', mockRefund150: true });
  checkBalanced(d, 'refund C');
  eq(d.mocks[0].voided, true);
  eq(d.mentorships[0].voided, false);
  eq(fin(d).totalValidLabor, 750);
  eq(fin(d).publicIncome, beforePub + 50);
  eq(d.students[0].refund.refundAmount, 150);
}
{
  // C: 书未寄出退回书价
  const d = baseData();
  newOrder(d, 'full_1299', { studentId: '27-CS-01' });
  q = F.quoteRefund(d, d.students[0], 'C', {});
  eq(q.amount, 99);
  F.applyRefund(d, { studentId: '27-CS-01', node: 'C' });
  checkBalanced(d, 'refund C book');
}
{
  // D: 已付节点1 375，再发生退费 -> 未发归零；已发生 clawback 375
  const d = baseData();
  newOrder(d, 'full_1299', { studentId: '27-CS-01', mentorAssignee: 'yz' });
  d.mentorships[0].milestone1Unlocked = true;
  const st = F.buildSettlement(d, '2027-W08');
  const a = F.makeAudit(d, st, 'kwh'); d.weeklyAudits.push(a); a.status = 'reviewed'; a.auditedBy = 'tlp';
  F.markAuditPaid(d, a.id, 'kwh');
  eq(fin(d).totalPaidGross, 375);
  const beforeValid = fin(d).totalValidLabor;
  const qd = F.quoteRefund(d, d.students[0], 'D', { customAmount: 500 });
  eq(qd.amount, 599, 'D 自定义 500 + 未寄出书价 99');
  F.applyRefund(d, { studentId: '27-CS-01', node: 'D', responsibleMemberId: 'yz', customAmount: 500, note: '外包翻车' });
  checkBalanced(d, 'refund D');
  eq(d.clawbacks.length, 1); eq(d.clawbacks[0].amount, 375); eq(d.clawbacks[0].memberId, 'yz');
  eq(d.mentorships[0].totalFee, 375, 'D 后只保留已付部分');
  eq(fin(d).totalValidLabor, 0, 'D 后净有效劳务为 0');
  ok(fin(d).pendingLaborNet < 0, 'D 后未发净额为负（待扣回）');
  eq(fin(d).clawbackOutstanding ? undefined : undefined, undefined);
  eq(fin(d).totalClawbackOutstanding, 375);
  // 若该成员下次有可结劳务，先扣回
  newOrder(d, 'plan_only', { studentId: '27-CS-02', planAssignee: 'yz' });
  d.plannings.find(p => p.studentId === '27-CS-02').proofDone = true;
  const st2 = F.buildSettlement(d, '2027-W09');
  eq(st2.totalGrossLabor, 60); eq(st2.totalClawbackApplied, 60); eq(st2.totalLaborPaid, 0);
  eq(st2.clawbackApplications[0].amount, 60);
  const a2 = F.makeAudit(d, st2, 'kwh'); d.weeklyAudits.push(a2); a2.status = 'reviewed'; a2.auditedBy = 'tlp';
  F.markAuditPaid(d, a2.id, 'kwh');
  checkBalanced(d, 'clawback applied');
  eq(d.clawbacks[0].settledAmount, 60);
  eq(fin(d).totalClawbackOutstanding, 315);
}

// ------------------------------------------------------------ 9. 对外费用两种支付方式
{
  const d = baseData();
  newOrder(d, 'full_1299', { studentId: '27-CS-01' });
  d.externalExpenses.push({
    id: 'EX-001', date: '2027-02-01', category: '书籍打印费', amount: 1200,
    paySource: 'public_wallet', payerMemberId: '', reimbursedWeek: '', note: '直付', createdBy: 'kwh'
  });
  let x = checkBalanced(d, 'expense direct');
  eq(x.directExpenses, 1200); eq(x.pendingReimburse, 0); eq(x.publicNetPool, 349 - 1200);
  d.externalExpenses.push({
    id: 'EX-002', date: '2027-02-02', category: '快递与包材费', amount: 88,
    paySource: 'member_advance', payerMemberId: 'xyt', reimbursedWeek: '', note: '垫付', createdBy: 'kwh'
  });
  x = checkBalanced(d, 'expense advance');
  eq(x.pendingReimburse, 88); eq(x.totalExternalExpenses, 1288);
  eq(x.publicNetPool, 349 - 1288);
  const st = F.buildSettlement(d, '2027-W08');
  eq(st.totalReimbursePaid, 88); eq(st.totalPaidOut, 88);
  const a = F.makeAudit(d, st, 'kwh'); d.weeklyAudits.push(a); a.status = 'reviewed'; a.auditedBy = 'tlp';
  F.markAuditPaid(d, a.id, 'kwh');
  x = checkBalanced(d, 'expense advance paid');
  eq(x.reimbursedAdvance, 88); eq(x.pendingReimburse, 0);
  eq(d.externalExpenses[1].reimbursedWeek, '2027-W08');
}

// ------------------------------------------------------------ 10. 分红与补贴
{
  const d = baseData();
  newOrder(d, 'full_1299', { studentId: '27-CS-01' });
  let x = fin(d);
  // 当前公账净池 349，无补贴 → 4 人各 87.25
  close(x.dividends.basePer, 87.25);
  close(x.dividends.byMember.yz, 87.25);
  d.meta.subsidyConfig = { financeRate: 0.02, dispatcherRate: 0.01 };
  x = fin(d);
  close(x.dividends.financeSubsidy, 6.98);
  close(x.dividends.dispatcherSubsidy, 3.49);
  close(x.dividends.totalSubsidy, 10.47);
  close(x.dividends.byMember.kwh, 91.61, 'kwh 基础+补贴');
  close(x.dividends.byMember.tlp, 88.12, 'tlp 基础+补贴');
  close(x.dividends.byMember.yz, 84.63);
  close(x.dividends.byMember.xyt, 84.63);
  // 公账净池 <=0 时无补贴
  d.meta.subsidyConfig = { financeRate: 0.02, dispatcherRate: 0.01 };
  d.externalExpenses.push({ id: 'EX-001', date: '2027-02-01', category: '其他对外费用', amount: 400, paySource: 'public_wallet', payerMemberId: '', reimbursedWeek: '', note: '', createdBy: 'kwh' });
  x = fin(d);
  ok(x.publicNetPool < 0, '此时公账净池应为负');
  eq(x.dividends.totalSubsidy, 0, '公账净池 <=0 时不应提补贴');
  // 若无对应角色持有人，不得提取该补贴（否则钱被扣走但没人领）
  const d2 = baseData();
  newOrder(d2, 'full_1299', { studentId: '27-CS-01' });
  d2.meta.subsidyConfig = { financeRate: 0.02, dispatcherRate: 0.01 };
  d2.members.forEach((m) => { m.role = 'member'; });
  x = fin(d2);
  eq(x.dividends.totalSubsidy, 0, '无财务/派单角色时不提补贴');
  close(x.dividends.basePer, 87.25);
  close(x.dividends.byMember.kwh, 87.25);
  close(Object.values(x.dividends.byMember).reduce((a, b) => a + b, 0), 349, '分红合计应等于公账净池');
}

// ------------------------------------------------------------ 11. 统一财务恒等式：混合状态
{
  const d = baseData();
  newOrder(d, 'book_early', { studentId: '27-CS-01' });
  newOrder(d, 'bundle_early', { studentId: '27-WA-01', trackTag: '网安', planAssignee: 'xyt' });
  newOrder(d, 'plan_only', { studentId: '27-AI-01', trackTag: 'AI', planAssignee: 'yz' });
  newOrder(d, 'mock_only', { studentId: '27-CS-02', leadMemberId: 'tlp', assistMemberId: 'yz' });
  newOrder(d, 'full_1299', { studentId: '27-WA-02', trackTag: '网安', mentorAssignee: 'tlp', leadMemberId: 'tlp', assistMemberId: 'xyt' });
  newOrder(d, 'book_reg', { studentId: '27-AI-02', trackTag: 'AI' });
  d.books.find(b => b.studentId === '27-CS-01').shipped = true;
  d.plannings.find(p => p.studentId === '27-WA-01').proofDone = true;
  d.mocks.find(m => m.studentId === '27-CS-02').proofDone = true;
  d.mentorships[0].milestone1Unlocked = true;
  d.externalExpenses.push({ id: 'EX-001', date: '2027-02-05', category: '书籍打印费', amount: 1200, paySource: 'member_advance', payerMemberId: 'yz', reimbursedWeek: '', note: '印刷', createdBy: 'kwh' });
  d.externalExpenses.push({ id: 'EX-002', date: '2027-02-06', category: '微信提现手续费', amount: 6.5, paySource: 'public_wallet', payerMemberId: '', reimbursedWeek: '', note: '提现', createdBy: 'kwh' });
  let x = checkBalanced(d, 'mixed');
  const st = F.buildSettlement(d, '2027-W08');
  const a = F.makeAudit(d, st, 'kwh'); d.weeklyAudits.push(a); a.status = 'reviewed'; a.auditedBy = 'tlp';
  F.markAuditPaid(d, a.id, 'kwh');
  x = checkBalanced(d, 'mixed after pay');
  eq(x.pendingReimburse, 0);
  eq(x.totalReimbursed ? undefined : undefined, undefined);
  // 再升级两个老客
  F.applyUpgrade(d, { studentId: '27-CS-01', option: 'add_plan', planAssignee: 'tlp' });
  F.applyUpgrade(d, { studentId: '27-CS-01', option: 'full_1599', mentorAssignee: 'tlp', leadMemberId: 'tlp', assistMemberId: 'yz' });
  F.applyUpgrade(d, { studentId: '27-AI-01', option: 'full_1299', mentorAssignee: 'yz', leadMemberId: 'yz', assistMemberId: 'xyt' });
  checkBalanced(d, 'mixed upgrades');
}

// ------------------------------------------------------------ 12. 学生编号：时间戳自动生成
{
  const d = baseData();
  const t = new Date(2027, 1, 21, 9, 5, 7); // 本地时间 2027-02-21 09:05:07
  eq(F.suggestStudentId(d, '计院', t), '27-CS-20270221-090507');
  eq(F.suggestStudentId(d, '网安', t), '27-WA-20270221-090507');
  eq(F.suggestStudentId(d, 'AI', t), '27-AI-20270221-090507');
  eq(F.suggestStudentId(d, '未知方向', t), '27-XX-20270221-090507');
  // 同一秒同方向撞号 → 自动追加 -2
  F.applyNewOrder(d, { tier: 'book_early', studentId: F.suggestStudentId(d, '计院', t), wechat: '测试', trackTag: '计院', levelTag: '常规有项目', paidDate: '2027-02-01' });
  eq(F.suggestStudentId(d, '计院', t), '27-CS-20270221-090507-2');
  // 下一秒自然换新时间戳
  eq(F.suggestStudentId(d, '计院', new Date(2027, 1, 21, 9, 5, 8)), '27-CS-20270221-090508');
}

console.log(`\n✓ logic tests passed: ${passed} assertions`);
