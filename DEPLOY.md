# 五步部署与首次初始化指南

> 2027 广州大学计算机复试 · 4 人团队项目与分账系统  
> 前端「零后端」单文件页面 + 私有数据仓库 `data.json`。本指南按**第一次部署**的顺序写，每一步都能单独检查。

**当前线上入口**：<https://tomtlp.github.io/gzhu-cs-fushi-ops/>

| 仓库 | 可见性 | 放什么 |
|---|---|---|
| `tomtlp/gzhu-cs-fushi-ops` | Public | `index.html`（单文件前端）、README、部署指南、可选源码 |
| `tomtlp/gzhu-cs-fushi-ops-data` | **Private** | 只有 `data.json`（全部学生、收入、退费、周结数据） |

> **不要把真实数据放进公开仓库。** 公开页面里没有数据，也不保存团队密钥；浏览器带着密钥直接去 GitHub API 读写私有数据仓库。

---

## 第 1 步：确认两个仓库

**已按下面建好，可直接跳到第 2 步。** 换账号 / 重建时照做：

1. 登录 GitHub 账号 **`tomtlp`**。
2. 新建公开仓库 `gzhu-cs-fushi-ops`（Public，可勾 Add a README）。
3. 新建私有仓库 `gzhu-cs-fushi-ops-data`（**Private**，不要勾 Add a README 也可以，留空即可）。
4. 把本项目推送到公开仓库的 `main` 分支。至少需要这 4 个文件在仓库根目录：
   - `index.html`（唯一必需页面）
   - `favicon.svg`
   - `.nojekyll`（空文件，告诉 GitHub Pages 不要跑 Jekyll）
   - `README.md` / `DEPLOY.md`

本仓库还有 `src/`（未压缩的源码）、`build.py`（重新合成单文件）、`tests/`（回归与端到端测试），一并推送不影响线上。

**核对**：`gzhu-cs-fushi-ops-data` 右上角应显示 `Private`；公开仓库里搜不到 `data.json`、学生名单、任何 key。

> 如果 GitHub 用户名或仓库名不是这两个：登录页 → 「高级设置：数据仓库位置」里改 owner / repo；或者改 `src/app.js` 顶部的 `DEFAULT_OWNER`、`DEFAULT_REPO` 后执行 `python build.py`。默认就是本项目的两个仓库。

---

## 第 2 步：生成「团队密钥」——Fine-grained PAT

这个 PAT（Personal Access Token）就是登录页要填的**团队密钥**。它只给一个私有数据仓库的 Contents 读写权限，权限尽量小。

1. 打开 GitHub，登录 **tomtlp** 账号。
2. 点右上角头像 → **Settings** → 左侧最下面 **Developer settings**。
3. 左侧 **Personal access tokens** → **Fine-grained tokens** → **Generate new token**。
4. **Token name**：例如 `gzhu-fushi-ops-team-key`。
5. **Expiration**：建议 90 days；到期前换新。若选 No expiration，丢失风险更大。
6. **Resource owner**：选 `tomtlp`（若在组织下，选对应组织；组织的 token 可能还需要 owner 批准）。
7. **Repository access**：选 **Only select repositories** → 只勾选 **`tomtlp/gzhu-cs-fushi-ops-data`**。不要选 All repositories。
8. **Permissions → Repository permissions**：
   - **Contents → Access: Read and write** ✅（必须）
   - **Metadata → Access: Read-only** ✅（GitHub 会自动带出）
   - 其他全部保持 **No access**（不需要 Actions、Administration、Workflows、Pages）。
9. 点 **Generate token**，立刻复制 `github_pat_...` 开头的字符串（只显示这一次）。

**这条路径可以简化记为**：`头像 → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token → Only select repositories: gzhu-cs-fushi-ops-data → Contents: Read and write → Generate`。

> **安全提醒**：团队密钥 = 这个 PAT。只在 4 人内私下转发；不要写进公开仓库、群公告、聊天截图、README、作业或代码。拿到密钥的人可以读写整个 `data.json`。如果泄露：GitHub → 该 token → **Revoke / Regenerate**，再在浏览器里退出后用新密钥重新登录。  
> 之前书籍项目的 PAT、书籍试读站密钥都跟本系统无关，**不要复用旧密钥**。

**核对**：拿同一把密钥，用 GitHub 网页登录 `tomtlp/gzhu-cs-fushi-ops-data` 应该能看到 `data.json`；而其他账号访问该仓库应看到 404。若访问不了，检查 token 所在的账号、`Resource owner` 和 Only select repositories。

---

## 第 3 步：开启 GitHub Pages（公开前端仓库）

1. 打开公开仓库：<https://github.com/tomtlp/gzhu-cs-fushi-ops>。
2. 顶部 **Settings** → 左侧 **Pages**。
3. **Build and deployment → Source** 选 **Deploy from a branch**。
4. **Branch** 选 **`main`**，文件夹选 **`/ (root)`** → **Save**。
5. 等 1–2 分钟，刷新本页。顶部会显示：
   **Your site is live at `https://tomtlp.github.io/gzhu-cs-fushi-ops/`**。
6. 打开 <https://tomtlp.github.io/gzhu-cs-fushi-ops/>，应看到深绿色双栏登录页（「项目协作台 / 四个人，一条账。」）。

**核对 / 排错**：

- 仓库里有 `index.html` 和空的 `.nojekyll`；`Settings → Pages` 的 Source 应为 `main / (root)`。
- 首次发布可能延迟；看 **Actions → pages build and deployment** 是否变绿。
- 以后更新页面：把新的 `index.html` 推到 `main`，Pages 会自动重新发布；不用动数据仓库。
- 如果换账号：Pages 地址会变成 `https://<owner>.github.io/gzhu-cs-fushi-ops/`，登录页高级设置里的 owner 也一起改。
- 页面从 CDN 加载 Vue 3、Lucide、Tailwind（`cdn.jsdelivr.net`）。打不开时先检查网络和浏览器控制台；在手机微信里如果直连慢，用 Safari / Chrome 打开。

**核对页面无数据泄露**：用浏览器「查看源代码」搜 `data.json`，只应有 `gzhu-cs-fushi-ops-data` 这个路径字符串，没有学生、金额、密钥；仓库里也不要出现 `data.json`。

---

## 第 4 步：首次登录并「一键初始化 data.json」

1. 打开 <https://tomtlp.github.io/gzhu-cs-fushi-ops/>。
2. **团队密钥**：粘贴第 2 步生成的 `github_pat_...`（不是 GitHub 账号密码，也不是旧书站密钥）。
3. **本次操作人**：第一次选 **孔文辉（财务）**。
4. 点 **进入项目台**。
5. 如果 `gzhu-cs-fushi-ops-data` 里还没有 `data.json`，页面会提示「数据仓库里还没有 data.json」，并出现按钮：
   **「一键初始化空白 data.json（预置 4 位成员）」** → 点它。
6. 成功后自动进入「财务总览」：5 张核心卡全部为 ¥0、「微信公款应该还剩」旁是 **账对得上** 绿色徽章，顶部 6 个 Tab 都在。
7. 刷新一次页面：应自动恢复登录（密钥保存在浏览器 localStorage），无需重新输入。换浏览器 / 换手机需要重新粘贴一次密钥并点选自己。

**说明**：

- 一键初始化只在「`data.json` 不存在」时出现，**不会覆盖已有数据**。
- 初始化会写入 4 位成员：孔文辉（财务）、汤磊平（派单）、叶哲（成员）、许裕滔（成员）；初始三位库存池为 早鸟书 50 / 早鸟组合包 30 / 首批全程 1299 档 6。
- 初始化后 `gzhu-cs-fushi-ops-data` 里会出现 `data.json`，GitHub 会留下第一次 commit。可以到仓库确认 Private、文件内容为空台账。
- 如果报 401/403：密钥复制不全、不是这个数据仓库、Contents 权限没勾 Read and write；如果报 404 且「一键初始化」也失败：看「高级设置」里的 owner/repo 是否 `tomtlp` / `gzhu-cs-fushi-ops-data`。
- 要重置成空台账（只建议在还没有真实数据时）：到私有仓库打开 `data.json` → 右上角 `...` → Delete file → Commit；回到页面刷新，重新点「一键初始化空白 data.json」。**有真实数据后不要这样操作**，先用「下载 data.json 备份」。

---

## 第 5 步：发给 4 位成员 + 跑一条端到端验收

### 5.1 发入口

在微信里私下发两样东西给 4 个人（不要让群里其他人看到）：

1. 入口：<https://tomtlp.github.io/gzhu-cs-fushi-ops/>
2. 团队密钥：第 2 步的 `github_pat_...`（建议撤回/离线口头补发一半，或使用密码管理器的限时分享）。

每个人第一次打开：粘贴团队密钥 → 点选自己 → 进入项目台。之后右上角「当前操作人」可以随时切换（「设置」里也有）。

- **孔文辉**：财务；**汤磊平**：派单；**叶哲 / 许裕滔**：成员。角色只影响最后分账辛苦费归属与推荐，不阻拦录单。
- 默认所有人三个可带方向都勾着；「正常接单 / 暂满暂停」在上方，点一下即可切换。
- 操作人只是**本次操作署名**，不是账号权限：所有人都能使用全部 6 个 Tab 和 4 个业务弹窗；唯一硬校验是**周结复核人 ≠ 提交人**。

### 5.2 端到端验收（在正式录真实数据之前做，只做这一条）

> 只用测试学生编号 `27-TEST-01`、微信 `e2e验收_勿用`。录新单时学生编号会按时间戳自动生成（如 `27-CS-20261224-173409`）；下面为了好找测试单，把它**手改为** `27-TEST-01`（输入框可改；不改也可以，下文把 `27-TEST-01` 换成自动生成的那个编号即可）。完成后按第 4 步的「重置成空台账」清空，或直接从初始化那一次 commit 恢复 `data.json`。**不要在已有真实账目后照做。**

1. 以 **孔文辉** 登录 → 点 **录新单** → 选 **「01+02 书+规划 · 早鸟 159」** → 学生编号填 **`27-TEST-01`**、微信填 `e2e验收_勿用`、方向 `计院`、难度 `常规有项目` → 其余保留默认 → **确认建单**。
   - 应看到 toast「已建单：27-TEST-01」；自动跳到「卖书发货」，学生出现 1 条待发货记录；「30 分钟规划」出现 1 条待留痕规划，并在「首批 1299 · 优先锁位」里自动排第 1 位。
2. 进 **30 分钟规划** → 勾选 `27-TEST-01` 的 **「已发下一步清单」**；再点 **周结与支出** → 「本周要发（劳务+还垫款）」应为 **¥60**，这周总共要发应为 **¥60**。
3. 点 **「提交本周账单，让队友核对」** → 状态变「待复核」，页面锁单。点右上角当前操作人 → 切成 **汤磊平**。
4. 在 **周结与支出** 点 **「复核通过」** → 点 **「确认已转账」**（浏览器会再弹一次确认）→ 自动回到财务总览。
5. 刷新页面核对：**总览「微信公款应该还剩」应为 ¥99**，「钱数对账」显示「账对得上」；**每周结算记录新增 1 条「已转账」记录（发的劳务 ¥60、合计 ¥60、提交人孔文辉、复核人汤磊平）**；**30 分钟规划行显示「已结 2026-Wxx」**。历史记录可在「周结与支出」下面展开逐项明细。
6. （可选再验一条只读）再切回孔文辉 → 总览仍显示「账对得上」→ 说明写读、权限、复核、转账回写这条链是通的。若任一步提示 409 冲突：点「同步刷新最新数据」→ 重新操作一次即可。

验收通过 = 团队密钥可用、页面能读私有仓库、能写入 `data.json`、周结双人复核生效、确认转账能回写、刷新后数据还在。

### 5.3 验收后清空（仅测试账）

用测试数据做完第 5.2 条后，按第 4 步重置：私有仓库删除 `data.json` → Commit → 页面刷新 → 「一键初始化空白 data.json」。此时所有金额回到 ¥0。**有真实账目后只用「下载 data.json 本地备份」，不要清空。**

---

## 附：日常操作顺序（首次录入真实数据时）

1. **录新单**（4 个入口任选）→ 选 8 个标准 SKU 之一 → 系统自动拆「个人劳务 / 公账」并推荐方向合适的跟进人 → 确认。
2. **卖书发货**：勾「已发货」、填快递单号、勾「已进群」。
3. **30 分钟规划 / 全程陪跑 / 模拟面试**：按实际进度更新责任人、外包说明、SOP、节点解锁、4 栏反馈留痕等。只有「已留痕 / 已解锁 / 已交反馈单」的项目才进本周周结。
4. **记团队支出**：公款直付 → 立即可扣微信公款余额；成员先垫 → 记待还，周结随工资一起还垫款。
5. **周结与支出**：核对金额 → 锁定并提交 → 换另一位成员复核 → 确认已转账 → 回写所有 `paidWeek` / `reimbursedWeek`。提交后到转账前业务数据只读。
6. 平时随时 **同步刷新**；409 冲突时先同步队友的最新版本，再重做刚才那一步。
7. 结束记得右上角「退出」清掉该公共电脑上的团队密钥。

更详细的财务口径、功能说明、开发与测试说明见 [README.md](./README.md)。
