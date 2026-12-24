"""End-to-end business flow via real GitHub data repo + local UI.

Covers: 6 new-order tiers, weekly settlement two-person review, upgrade chain,
refund B, conflict (409) handling, reload persistence, balances.
Run: $env:GH_TOKEN = (gh auth token); python tests/e2e_flows.py
"""
import base64
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "tests" / "shots"
SHOTS.mkdir(parents=True, exist_ok=True)
URL = os.environ.get("OPS_URL", "http://127.0.0.1:8765/")
OWNER = "tomtlp"
REPO = "gzhu-cs-fushi-ops-data"
API = f"https://api.github.com/repos/{OWNER}/{REPO}/contents/data.json"

step = 0


def log(msg):
    global step
    step += 1
    print(f"\n[{step:02d}] {msg}")


def gh(method, payload=None):
    token = os.environ["GH_TOKEN"].strip()
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    last = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(API, data=data, method=method, headers={
                "Accept": "application/vnd.github+json",
                "Authorization": "Bearer " + token,
                "X-GitHub-Api-Version": "2022-11-28",
                "Content-Type": "application/json",
            })
            with urllib.request.urlopen(req, timeout=40) as res:
                return json.loads(res.read().decode("utf-8"))
        except Exception as e:  # transient TLS/connect errors are common here
            last = e
            print("   GitHub API retry", attempt + 1, type(e).__name__)
            time.sleep(1.5 * (attempt + 1))
    raise last


def get_data():
    j = gh("GET")
    return json.loads(base64.b64decode(j["content"]).decode("utf-8")), j["sha"]


def put_data(data, message):
    j = gh("GET")
    out = gh("PUT", {"message": message, "content": base64.b64encode(json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")).decode("ascii"), "sha": j["sha"]})
    return out["content"]["sha"]


def reset_empty():
    raw = (ROOT / "tests" / "fixtures" / "empty_data.json").read_bytes()
    j = gh("GET")
    gh("PUT", {"message": "[测试] 重置为空台账", "content": base64.b64encode(raw).decode("ascii"), "sha": j["sha"]})


def wait_no_modal(page):
    page.wait_for_function("() => !document.querySelector('.modal-card')", timeout=30000)
    page.wait_for_timeout(250)


def wait_saved(page):
    """Wait until the app has finished the current GitHub write (saving back to false)."""
    page.wait_for_timeout(120)
    page.wait_for_function("() => document.querySelector('.app-root') && document.querySelector('.app-root').getAttribute('data-saving') === '0'", timeout=30000)
    page.wait_for_timeout(120)


def create_order(page, tier, sid, wechat, track=None, level=None):
    page.click('[data-testid="quick-new"]')
    page.wait_for_selector(".modal-card")
    page.click(f'[data-test="tier-choice-{tier}"]')
    if track:
        page.select_option('[data-testid="new-order-track"]', track)
    if level:
        page.select_option('[data-testid="new-order-level"]', level)
    page.fill('[data-testid="new-order-id"]', sid)
    page.fill('[data-testid="new-order-wechat"]', wechat)
    page.wait_for_timeout(150)
    page.click('[data-testid="new-order-submit"]')
    wait_no_modal(page)
    print("   created", tier, sid, "→ view:", page.locator(".page-head h1").inner_text())


def main():
    token = os.environ.get("GH_TOKEN", "").strip()
    if not token:
        print("GH_TOKEN missing", file=sys.stderr)
        return 2
    if os.environ.get("OPS_E2E_ALLOW_RESET") != "1":
        print("Refusing to run: e2e_flows.py resets tomtlp/gzhu-cs-fushi-ops-data to the EMPTY ledger at the start and end.", file=sys.stderr)
        print("Only run it before entering real data (or against a temporary test data repo).", file=sys.stderr)
        print("If you are sure, set OPS_E2E_ALLOW_RESET=1 and run again.", file=sys.stderr)
        return 2
    reset_empty()
    errors = []
    warnings = []

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="zh-CN")
        ctx.grant_permissions(["clipboard-read", "clipboard-write"])
        page = ctx.new_page()
        page.on("console", lambda m: (warnings if m.type == "warning" else errors).append(m.type + ": " + m.text) if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda e: errors.append("PAGEERROR: " + str(e)))
        page.on("dialog", lambda d: d.accept())

        # ---------------- login ----------------
        log("login with team key")
        page.goto(URL, wait_until="load")
        page.wait_for_selector(".login-screen", timeout=30000)
        page.fill('[data-testid="login-key"]', token)
        page.click('[data-testid="login-submit"]')
        page.wait_for_selector(".app-shell", timeout=30000)
        assert page.locator(".kpi-card").count() == 5
        assert page.locator(".tab-btn").count() == 6

        # redirect to tab preserve from login? default overview
        # ---------------- create 6 new orders across tier types ----------------
        log("create 6 new orders covering: book_early, plan_only, bundle_early, mock_only, full_1299, full_1599")
        create_order(page, "book_early", "27-CS-01", "册_计院")
        create_order(page, "plan_only", "27-AI-01", "规划_AI", track="AI")
        create_order(page, "bundle_early", "27-WA-01", "组合_网安", track="网安")
        create_order(page, "mock_only", "27-CS-02", "单模_计院")
        create_order(page, "full_1299", "27-CS-03", "全程_计院")
        create_order(page, "full_1599", "27-WA-02", "全程_网安", track="网安", level="零项目/跨考")

        d, sha = get_data()
        assert len(d["students"]) == 6, len(d["students"])
        tiers = {s["id"]: s["currentTier"] for s in d["students"]}
        assert tiers == {
            "27-CS-01": "book_early", "27-AI-01": "plan_only", "27-WA-01": "bundle_early",
            "27-CS-02": "mock_only", "27-CS-03": "full_1299", "27-WA-02": "full_1599"
        }, tiers
        assert len(d["plannings"]) == 2
        assert len(d["mentorships"]) == 2
        assert len(d["mocks"]) == 3
        assert len(d["books"]) == 4
        print("   tiers / tables OK; students", len(d["students"]))
        page.click('[data-testid="tab-overview"]')
        page.wait_for_timeout(300)
        assert "完全配平" in page.locator(".balance-chip").inner_text()
        page.screenshot(path=str(SHOTS / "30-overview-6-students.png"), full_page=True)

        # ---------------- proof / unlock / progress ----------------
        log("mark planning proof, mock proof, mentor node1, SOP progress via UI")
        page.click('[data-testid="tab-plannings"]')
        page.wait_for_timeout(200)
        plan_proof_ids = [p["id"] for p in d["plannings"] if p["studentId"] in ("27-AI-01", "27-WA-01")]
        for pid in plan_proof_ids:
            sel = f'[data-test="plan-proof-{pid}"]'
            page.click(sel); wait_saved(page)
            assert page.locator(sel).is_checked()
            print("   proof checked", pid)

        page.click('[data-testid="tab-mocks"]')
        page.wait_for_timeout(200)
        mock_ids = [m["id"] for m in d["mocks"] if m["studentId"] in ("27-CS-02", "27-CS-03")]
        for mid in mock_ids:
            sel = f'[data-test="mock-proof-{mid}"]'
            page.click(sel); wait_saved(page)
            assert page.locator(sel).is_checked()
            print("   mock proof checked", mid)

        page.click('[data-testid="tab-mentorships"]')
        page.wait_for_timeout(200)
        m1299 = next(m for m in d["mentorships"] if m["studentId"] == "27-CS-03")
        sel = f'[data-test="mentor-m1-{m1299["id"]}"]'
        page.click(sel); wait_saved(page)
        assert page.locator(sel).is_checked()
        # SOP progress on 27-CS-03: click 2 buttons (hours +0.5, resume +1, project +1)
        row = page.locator('[data-testid="mentor-table"] tbody tr').filter(has_text="27-CS-03")
        row.get_by_role("button", name="会议加 0.5 小时").click(); wait_saved(page)
        row = page.locator('[data-testid="mentor-table"] tbody tr').filter(has_text="27-CS-03")
        row.get_by_role("button", name="简历轮数加 1").click(); wait_saved(page)
        row = page.locator('[data-testid="mentor-table"] tbody tr').filter(has_text="27-CS-03")
        row.get_by_role("button", name="项目个数加 1").click(); wait_saved(page)
        d, _ = get_data()
        mm = next(m for m in d["mentorships"] if m["studentId"] == "27-CS-03")
        assert mm["hoursUsed"] == 0.5 and mm["resumeRounds"] == 1 and mm["projectsCount"] == 1, mm
        assert mm["milestone1Unlocked"] is True
        print("   SOP:", mm["hoursUsed"], mm["resumeRounds"], mm["projectsCount"], "m1 unlocked")

        # ---------------- expenses ----------------
        log("add member-advance 1200 (xyt) and direct 6.5 expenses via UI")
        page.click('[data-testid="quick-expense"]')
        page.wait_for_selector(".modal-card")
        page.fill('[data-testid="expense-amount"]', "1200")
        page.check('input[type=radio][value="member_advance"]')
        page.select_option('[data-testid="expense-payer"]', "xyt")
        page.fill('[data-testid="expense-note"]', "首批书籍印刷，许裕滔垫付")
        page.click('[data-testid="expense-submit"]')
        wait_no_modal(page)

        page.click('[data-testid="quick-expense"]')
        page.wait_for_selector(".modal-card")
        page.fill('[data-testid="expense-amount"]', "6.5")
        page.select_option('[data-testid="expense-category"]', "微信提现手续费")
        page.fill('[data-testid="expense-note"]', "微信提现手续费")
        page.click('[data-testid="expense-submit"]')
        wait_no_modal(page)

        d, _ = get_data()
        assert len(d["externalExpenses"]) == 2
        print("   expenses:", [(e["category"], e["amount"], e["paySource"], e["payerMemberId"]) for e in d["externalExpenses"]])

        # ---------------- weekly settlement ----------------
        log("settle view totals (expect 2,095 = labor 895 + reimburse 1200)")
        page.click('[data-testid="tab-settle"]')
        page.wait_for_timeout(600)
        settle_text = page.locator('[data-testid="settle-total"]').inner_text()
        print("   settle total text:", settle_text)
        assert settle_text.replace(",", "") == "¥2095", settle_text
        page.screenshot(path=str(SHOTS / "31-settle-draft.png"), full_page=True)

        log("submit weekly audit as kwh (lock)")
        page.click('[data-testid="submit-audit"]')
        page.wait_for_selector('[data-testid="review-audit"]', timeout=30000)
        page.wait_for_timeout(400)
        d, _ = get_data()
        assert len(d["weeklyAudits"]) == 1 and d["weeklyAudits"][0]["status"] == "submitted"
        assert page.locator('[data-testid="review-audit"]').is_disabled(), "same operator review should be disabled"
        page.screenshot(path=str(SHOTS / "32-audit-submitted.png"), full_page=True)

        log("switch operator to tlp (via settings), reload page to test persistence")
        page.click(".operator-chip")
        page.wait_for_selector('[data-test="settings-operator-tlp"]')
        page.click('[data-test="settings-operator-tlp"]')
        page.wait_for_timeout(700)
        page.reload(wait_until="load")
        page.wait_for_selector(".app-shell", timeout=30000)
        page.wait_for_timeout(300)
        meta_text = page.locator(".operator-meta").inner_text()
        print("   operator after reload:", meta_text.replace("\n", " / "))
        assert "汤磊平" in meta_text
        assert "完全配平" in page.locator(".balance-chip").inner_text()

        log("review audit as tlp, then confirm paid")
        page.click('[data-testid="tab-settle"]')
        page.wait_for_selector('[data-testid="review-audit"]', timeout=15000)
        page.click('[data-testid="review-audit"]')
        page.wait_for_selector('[data-testid="confirm-paid"]', timeout=30000)
        page.wait_for_timeout(400)
        d, _ = get_data()
        assert d["weeklyAudits"][0]["status"] == "reviewed" and d["weeklyAudits"][0]["auditedBy"] == "tlp"
        page.screenshot(path=str(SHOTS / "33-audit-reviewed.png"), full_page=True)

        page.click('[data-testid="confirm-paid"]')
        page.wait_for_function("() => document.querySelector('.page-head h1') && document.querySelector('.page-head h1').innerText === '财务总览'", timeout=30000)
        page.wait_for_timeout(500)

        d, _ = get_data()
        a = d["weeklyAudits"][0]
        assert a["status"] == "paid", a["status"]
        for p in d["plannings"]:
            if p["studentId"] in ("27-AI-01", "27-WA-01"):
                assert p["paidWeek"], p
        for m in d["mocks"]:
            if m["studentId"] in ("27-CS-02", "27-CS-03"):
                assert m["paidWeek"], m
        mm = next(x for x in d["mentorships"] if x["studentId"] == "27-CS-03")
        assert mm["milestone1PaidWeek"] and not mm["milestone2PaidWeek"]
        exp_by_cat = {e["category"]: e for e in d["externalExpenses"]}
        assert exp_by_cat["书籍打印费"]["reimbursedWeek"] == a["week"]
        assert exp_by_cat["微信提现手续费"]["reimbursedWeek"] == ""
        assert "完全配平" in page.locator(".balance-chip").inner_text()
        print("   paid: labor", a["totalLaborPaid"], "reimburse", a["totalReimbursePaid"], "total", a["totalPaidOut"])
        page.screenshot(path=str(SHOTS / "34-after-paid-overview.png"), full_page=True)

        # ---------------- upgrade chain ----------------
        log("upgrade 27-CS-01 book -> add_plan -> full_1299")
        page.click('[data-testid="quick-upgrade"]')
        page.wait_for_selector(".modal-card")
        page.select_option('[data-testid="upgrade-student"]', "27-CS-01")
        page.wait_for_timeout(400)
        page.screenshot(path=str(SHOTS / "35-upgrade-book-options.png"))
        page.click('[data-test="upgrade-option-add_plan"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="upgrade-submit"]')
        wait_no_modal(page)
        d, _ = get_data()
        s1 = next(s for s in d["students"] if s["id"] == "27-CS-01")
        assert s1["currentTier"] == "bundle_early" and s1["totalPaid"] == 159, s1
        print("   after add_plan:", s1["currentTier"], s1["totalPaid"])

        page.click('[data-testid="quick-upgrade"]')
        page.wait_for_selector(".modal-card")
        page.select_option('[data-testid="upgrade-student"]', "27-CS-01")
        page.wait_for_timeout(500)
        page.click('[data-test="upgrade-option-full_1299"]')
        page.wait_for_timeout(400)
        page.screenshot(path=str(SHOTS / "36-upgrade-bundle-to-full.png"))
        page.click('[data-testid="upgrade-submit"]')
        wait_no_modal(page)
        d, _ = get_data()
        s1 = next(s for s in d["students"] if s["id"] == "27-CS-01")
        m1 = next(m for m in d["mentorships"] if m["studentId"] == "27-CS-01")
        assert s1["currentTier"] == "full_1299" and s1["totalPaid"] == 1299
        assert m1["totalFee"] == 690, m1["totalFee"]
        assert m1["milestone1Amount"] == 345 and m1["milestone2Amount"] == 345
        print("   after full upgrade: tier", s1["currentTier"], "mentor totalFee", m1["totalFee"])
        page.click('[data-testid="tab-overview"]')
        page.wait_for_timeout(300)
        assert "完全配平" in page.locator(".balance-chip").inner_text()
        page.screenshot(path=str(SHOTS / "37-after-upgrades-overview.png"), full_page=True)

        # ---------------- refund B on untouched full_1599 ----------------
        log("refund B on 27-WA-02 (full1599, book unshipped) — expect ¥716")
        page.click('[data-testid="quick-refund"]')
        page.wait_for_selector(".modal-card")
        page.select_option('[data-testid="refund-student"]', "27-WA-02")
        page.wait_for_timeout(400)
        page.click('[data-testid="refund-node-B"]')
        page.wait_for_timeout(400)
        q = page.locator('[data-testid="refund-amount"]').inner_text()
        print("   refund amount:", q)
        assert q.replace(",", "") == "¥716", q
        page.screenshot(path=str(SHOTS / "38-refund-B-preview.png"))
        page.click('[data-testid="refund-submit"]')
        wait_no_modal(page)
        d, _ = get_data()
        s2 = next(s for s in d["students"] if s["id"] == "27-WA-02")
        mt2 = next(m for m in d["mentorships"] if m["studentId"] == "27-WA-02")
        mk2 = next(m for m in d["mocks"] if m["studentId"] == "27-WA-02")
        assert s2["refund"]["status"] == "refunded" and s2["refund"]["node"] == "B"
        assert s2["refund"]["refundAmount"] == 716
        assert mt2["partialSettlement"] == 250 and mt2["partialPaidWeek"] == ""
        assert mk2["voided"] is True
        print("   refund B applied; partial", mt2["partialSettlement"], "mock voided")
        page.wait_for_timeout(300)
        assert "完全配平" in page.locator(".balance-chip").inner_text()
        page.screenshot(path=str(SHOTS / "39-after-refund-overview.png"), full_page=True)

        # ---------------- conflict 409 ----------------
        log("simulate teammate edit → 409 conflict → sync → retry")
        d, _ = get_data()
        d["meta"]["subsidyConfig"]["financeRate"] = 0.01
        put_data(d, "[队友测试] 财务补贴调到 1%")
        # app still has stale sha. Toggle accepting as tlp -> 409.
        page.click(".accept-toggle")
        page.wait_for_selector(".conflict-overlay", timeout=30000)
        page.wait_for_timeout(300)
        assert "队友刚刚更新了数据" in page.locator(".conflict-overlay").inner_text()
        page.screenshot(path=str(SHOTS / "40-conflict-409.png"))
        page.click(".conflict-overlay .btn-primary")
        page.wait_for_function("() => !document.querySelector('.conflict-overlay')", timeout=30000)
        page.wait_for_function("() => { const t = document.querySelector('.toast'); return t && t.innerText.includes('已同步最新数据'); }", timeout=30000)
        page.wait_for_timeout(200)
        assert "已扣补贴" in page.locator(".kpi-brass .kpi-sub").inner_text(), page.locator(".kpi-brass .kpi-sub").inner_text()
        # now retry accepting; should save with fresh sha
        page.click(".accept-toggle")
        wait_saved(page)
        d, _ = get_data()
        assert next(m for m in d["members"] if m["id"] == "tlp")["accepting"] is False
        print("   conflict handled; data reloaded; retry saved; tlp accepting =", next(m for m in d["members"] if m["id"] == "tlp")["accepting"])

        print("\nconsole errors:", errors[-20:])
        print("console warnings:", warnings[-20:])
        ctx.close()
        browser.close()

    # ----------------- reset to clean empty ledger -----------------
    reset_empty()
    print("\nE2E FLOWS OK — data repo reset to empty ledger.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
