# matlabagentic · DSH 插件

把 MathWorks 的 [MATLAB Agentic Toolkit](https://github.com/matlab/matlab-agentic-toolkit) 做成 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件。安装后：

- 每个会话的 skill 目录里会多出 **55 个 MATLAB skill**：MATLAB 本体全部六组，加上计算金融、AI 与统计、数学与优化、并行计算、报告与数据库访问五组工具箱；
- 插件会自动连上本机的 **MATLAB MCP server**，agent 获得 `mcp__matlab__evaluate_matlab_code` 等工具，可以直接在你的 MATLAB 里运行代码、跑测试、做静态检查。

skill 负责告诉 agent 该怎么用 MATLAB 和各工具箱（正确的函数、推荐写法、常见陷阱），MCP server 负责真正执行。两者配合，agent 写出的 MATLAB 代码会先在本机跑通再交给你。

**图文使用指南：[docs/GUIDE.md](docs/GUIDE.md)**（从安装到读懂结果，附 DeepSeek Harness 桌面版实测截图；示例是用 `ssm` 设定、估计和平滑一个 AR(1) 状态空间模型）

![状态空间模型实测结果](docs/images/08-results.jpg)

## 依赖

- DeepSeek Harness ≥ 0.2.1-rc.1
- MATLAB R2021a 及以上。不少 skill 要求更新的版本，见下方表格的「最低版本」列；版本不够时 agent 会提示，或改用旧版本可用的写法
- 各组 skill 对应的工具箱（例如 `matlab-specify-ssm` 需要 Econometrics Toolbox）。让 agent 调一次 `detect_matlab_toolboxes` 就能看到本机装了哪些
- **MATLAB MCP server**（`matlab-mcp-server`）。插件不附带这个程序，需要用 MathWorks 的安装器装好：
  1. 下载 [`agenticToolkitInstaller.mltbx`](https://github.com/matlab/simulink-agentic-toolkit/releases)，在 MATLAB 里双击安装；
  2. 在 MATLAB 命令行运行 `setupAgenticToolkit("install")`。

  装好后程序在 `~/.matlab/agentic-toolkits/bin/matlab-mcp-server`，插件会自动找到它。找不到时 skill 照常可用，只是没有 `mcp__matlab__*` 工具，DSH 日志里会有一条提示

## 安装

**桌面版**：打开「插件 → 添加插件」，填入下面的地址，点击「安装」，再点击「立即启用」。`#` 后面是提交号，下面是目前最新的版本；要装别的版本，换成对应的提交号。

```text
github:wenddymacro/dsh_skills_metrics#83c463cb3187fa8ee69e14aa1a3c1587044486c2&path:/matlabagentic
```

**命令行**（CLI 管理的 profile）：

```bash
dsh plugin --profile <profile> add "github:wenddymacro/dsh_skills_metrics#83c463cb3187fa8ee69e14aa1a3c1587044486c2&path:/matlabagentic"
```

从本地 checkout 安装（便于开发）：

```bash
dsh plugin --profile <profile> add "link:/abs/path/to/dsh_skills_metrics/matlabagentic"
```

如果把已安装的插件换成另一个来源或版本，需要重启 DeepSeek Harness，新代码才会生效。

## 连接 MATLAB

插件默认用 `auto` 模式启动 MCP server：

- **用你正在用的 MATLAB**：在 MATLAB 命令行运行 `shareMATLABSession()`（或写进 `startup.m`），agent 就会连到这个 MATLAB，变量和图窗都在你眼前。有多个 MATLAB 时，连最近一次运行 `shareMATLABSession()` 的那个；
- **没有共享的会话时**：第一次调用工具会自动启动一个新的 MATLAB，大约需要半分钟到一分钟。插件会自动选用 `/Applications`（Windows 为 `C:\Program Files\MATLAB`，Linux 为 `/usr/local/MATLAB`）里版本最新的 MATLAB。

需要改设置时，在 profile 的 `cordis.patch.yml` 里加一段按 id 覆盖的配置（只写要改的项）：

```yaml
- id: matlabagentic-skill
  config:
    sessionMode: existing          # auto（默认）| existing：只连共享会话 | new：总是新开
    matlabRoot: /Applications/MATLAB_R2025b.app   # 指定新开会话用哪个 MATLAB
    displayMode: nodesktop         # 新开的 MATLAB 不显示桌面
    disableTelemetry: true         # 关闭 MCP server 的匿名使用数据收集（默认开启）
    toolCallTimeoutMs: 1200000     # 单次工具调用的超时，默认 600000（10 分钟）
    server: /path/to/matlab-mcp-server   # 程序不在默认位置时
    mcp: false                     # 只要 skill，不连 MATLAB
```

这些项也可以用环境变量设置：`MATLAB_MCP_SESSION_MODE`、`MATLAB_ROOT`、`MATLAB_MCP_DISPLAY_MODE`、`MATLAB_MCP_DISABLE_TELEMETRY`、`MATLAB_MCP_TIMEOUT_MS`、`MATLAB_MCP_SERVER`。配置优先于环境变量。注意从程序坞或开始菜单打开的桌面版通常读不到 shell 里设置的环境变量，桌面版请用上面的配置。

## 使用

直接用自然语言提问即可，例如：

> 用 MATLAB 读 data/macro.csv，把 GDP 和 CPI 做成 timetable，算同比增速，画两条线的图。

> 这是一个两因子状态空间模型的方程（附图），帮我写成 ssm 对象，用卡尔曼滤波估计参数。

> 这段 MATLAB 循环很慢，帮我找热点并优化，优化前后用 timeit 对比。

也可以输入 `/matlab-specify-ssm` 这样的 skill 名显式调用某个 skill。

## 包含的 skill

共 11 组 55 个，来自上游提交 `2e5675e`（2026-11-25）。「最低版本」取自各 skill 的 `manifest.yaml`。

**MATLAB Core**（`matlab-core`）

| Skill | 作用 | 最低版本 |
|---|---|---|
| `matlab-create-live-script` | 写纯文本 Live Script（富文本、LaTeX 公式、内嵌图） | R2025a |
| `matlab-debug-code` | 诊断 MATLAB 报错和异常结果 | R2021a |
| `matlab-install-products` | 用 MATLAB Package Manager（mpm）命令行安装产品 | R2023a |
| `matlab-list-products` | 列出某个 MATLAB 安装里的产品和支持包 | R2023a |
| `matlab-read-documentation` | 按本机 MATLAB 版本查官方文档，确认函数语法 | R2022a |
| `matlab-review-code` | 按 MathWorks 编码规范审查代码 | R2021a |

**MATLAB App Building**（`matlab-app-building`）

| Skill | 作用 | 最低版本 |
|---|---|---|
| `matlab-apply-theme` | 图表和 uifigure 应用的配色、主题、深色模式 | R2025a |
| `matlab-build-app` | 搭 UIFigure / UIHTML 应用，可导出 App Designer 格式 | R2025a |
| `matlab-build-chart` | 画图：坐标轴、布局、标注、交互、动画 | R2025a |

**MATLAB Data Import and Analysis**（`matlab-data-import-and-analysis`）

| Skill | 作用 | 最低版本 |
|---|---|---|
| `matlab-analyze-data` | table / timetable 数据的筛选、汇总、平滑、清洗、时间序列操作 | R2023a |
| `matlab-choose-big-data-solution` | 内存放不下的大表选用哪种工具 | R2021a |
| `matlab-import-export-data` | 表格、结构化和二进制数据的导入导出 | R2021a |
| `matlab-secure-credentials` | 用 MATLAB vault 安全保存和读取凭据 | R2024a |

**MATLAB External Language Interfaces**（`matlab-external-language-interfaces`）

| Skill | 作用 | 最低版本 |
|---|---|---|
| `matlab-call-python` | 用 `py.` 接口调用 Python 库 | R2024b |
| `matlab-configure-java` | 配置 JRE / OpenJDK | R2025a |
| `matlab-upgrade-mex-ic` | MEX 文件迁到 interleaved complex API | R2021a |

**MATLAB Programming**（`matlab-programming`）

| Skill | 作用 | 最低版本 |
|---|---|---|
| `matlab-validate-function-arguments` | 用 `arguments` 块校验函数输入 | R2021a |

**MATLAB Software Development**（`matlab-software-development`）

| Skill | 作用 | 最低版本 |
|---|---|---|
| `matlab-configure-toml-project` | 创建和编辑 `matlab.toml` 项目文件 | R2026b |
| `matlab-instrument-opentelemetry-tracing` | 给函数加 OpenTelemetry 追踪 | R2022b |
| `matlab-modernize-code` | 替换已移除或不推荐的函数和写法 | R2024b |
| `matlab-optimize-memory` | 查找并修复内存瓶颈 | R2021a |
| `matlab-optimize-performance` | 用 profiler 定位热点并优化速度 | R2021a |
| `matlab-package-toolbox` | 把代码打包成 `.mltbx` 工具箱 | R2026a |
| `matlab-run-tests` | 运行测试、收集覆盖率、配置 CI | R2021a |
| `matlab-use-package-manager` | 用 MATLAB Package Manager 管理包 | R2026b |
| `matlab-write-help` | 按 MathWorks 规范写函数帮助文本 | R2021a |
| `matlab-write-performance-tests` | 用 `matlab.perftest.TestCase` 写性能测试 | R2021a |
| `matlab-write-tests` | 写基于类的单元测试 | R2021a |

**Computational Finance**（`computational-finance`）

| Skill | 作用 | 最低版本 |
|---|---|---|
| `matlab-access-datafeed` | 从 FRED、Bloomberg、Haver、LSEG 等取金融和经济数据 | R2026a |
| `matlab-optimize-portfolio` | 用 Portfolio 对象或基于问题的框架做组合优化 | R2021a |
| `matlab-price-instrument` | 用 Monte Carlo、FFT、利率树给金融工具定价 | R2023b |
| `matlab-specify-ssm` | 把图片或文字里的状态空间方程写成 Econometrics Toolbox 的 `ssm` 对象 | R2021a |
| `matlab-use-spreadsheet-link` | 用 Spreadsheet Link 写 Excel VBA 宏和工作表函数 | R2021a |

**AI and Statistics**（`ai-and-statistics`）

| Skill | 作用 | 最低版本 |
|---|---|---|
| `matlab-analyze-reliability` | 寿命分布和加速寿命模型（可靠性分析） | R2026a |
| `matlab-classify-tabular-data` | 在表格数据上比较分类器，找出统计上并列最优的一组 | R2025a |
| `matlab-deploy-embedded-ai` | 把 AI 模型部署到嵌入式硬件 | R2026a |
| `matlab-engineer-tabular-features` | 表格数据的特征工程和特征选择 | R2022b |
| `matlab-fit-curve` | 用 Curve Fitter 拟合曲线和曲面 | R2021a |
| `matlab-import-external-ai-model` | 导入 PyTorch / ONNX / Keras 模型并核对数值 | R2024b |
| `matlab-interpret-machine-learning-model` | 解释已训练的分类或回归模型 | R2021a |
| `matlab-train-network` | 训练、评估神经网络，迁移旧的训练代码 | R2024a |
| `matlab-use-experiment-manager` | 在 Experiment Manager 里建、改、复制实验 | R2025b |
| `matlab-use-machine-learning-apps` | 用 Classification / Regression Learner 训练和比较模型 | R2023a |

**Math and Optimization**（`math-and-optimization`）

| Skill | 作用 | 最低版本 |
|---|---|---|
| `matlab-solve-optimization` | 优化问题的建模、求解和结果核对 | R2024a |
| `matlab-solve-pde` | 用 PDE Toolbox 做热、结构、电磁有限元 | R2025a |
| `matlab-use-symbolic-math` | 用 Symbolic Math Toolbox 求解析解、解方程、微积分、变换 | R2021a |

**Parallel Computing**（`parallel-computing`）

| Skill | 作用 | 最低版本 |
|---|---|---|
| `matlab-diagnose-parfor` | 诊断 `parfor` 变量分类错误 | R2021a |
| `matlab-discover-clusters` | 发现并行集群、管理集群配置 | R2022b |
| `matlab-set-up-worker-state` | 设置并行池 worker 的环境和状态 | R2021a |
| `matlab-setup-gpu` | 检测 GPU 是否可用 | R2024b |
| `matlab-use-thread-pool` | 用线程池加速本地并行 | R2021a |

**Reporting and Database Access**（`reporting-and-database-access`）

| Skill | 作用 | 最低版本 |
|---|---|---|
| `matlab-connect-databricks` | 通过 Spark 或 JDBC 连接 Databricks | R2024b |
| `matlab-generate-report` | 用 Report Generator 生成 PDF / Word / HTML 报告 | R2024a |
| `matlab-use-database` | 读写和管理关系数据库 | R2021a |
| `matlab-use-duckdb` | 用 DuckDB 处理大表文件 | R2026a |

## 结构

```
matlabagentic/
├── package.json            # dsh.bundle 声明，不打包任何依赖
├── cordis.patch.yml        # 挂载本包的插件
├── index.js                # 挂载 skills/，并查找 matlab-mcp-server、用 dsh-mcp-client 接上
├── locale/{en,zh}.json     # 插件管理器中显示的标题与描述
├── icon.svg
├── skills/<skill>/         # 55 个 skill，每个含 SKILL.md、manifest.yaml，部分含 references/、scripts/
├── skills.json             # 上游提交号和分组清单
├── LICENSE, NOTICE, UPSTREAM-LICENSE.md
├── tools/sync-upstream.mjs # 从上游 checkout 重新生成 skills/（不随插件安装）
└── test.mjs                # node --test test.mjs
```

## 同步上游

```bash
git clone https://github.com/matlab/matlab-agentic-toolkit.git /tmp/matlab-agentic-toolkit
```

```bash
node tools/sync-upstream.mjs /tmp/matlab-agentic-toolkit
```

脚本会清空并重建 `skills/` 和 `skills.json`。要增减 skill 组，改脚本里的 `GROUPS`。同步后跑一遍测试，并更新本 README 的 skill 表。

## 测试

```bash
node --test test.mjs
```

单元测试检查 manifest、patch、locale、许可文件、每个 skill 的 frontmatter（名字与目录一致、没有 Claude Code 专用字段）、skill 之间的依赖是否都在包内、同步脚本的改写规则，以及 `apply()` 在找到和找不到 MCP server 时的挂载方式。本机装了 `matlab-mcp-server` 时，还会实际启动它，确认它提供 skill 用到的五个工具。

## 作者、许可与致谢

作者：Wenli Xu。

`skills/` 下的内容来自 The MathWorks, Inc. 的 [MATLAB Agentic Toolkit](https://github.com/matlab/matlab-agentic-toolkit)（提交 `2e5675e`），版权归 The MathWorks, Inc. 所有，按 [UPSTREAM-LICENSE.md](UPSTREAM-LICENSE.md) 中的 MathWorks 许可再分发：保留版权声明，并且只能配合 MathWorks 产品和服务使用。其余文件（`index.js`、测试、文档等）采用 MIT 许可。详见 [LICENSE](LICENSE) 和 [NOTICE](NOTICE)。

相对上游做了这些改动：

- 只取 11 组：MATLAB 本体六组，加上计算金融、AI 与统计、数学与优化、并行计算、报告与数据库访问；
- 把 `skills-catalog/<组>/<skill>/` 两层结构拉平成 `skills/<skill>/`，因为 DSH 只发现一层目录下的 `SKILL.md`；
- 从 `SKILL.md` 的 frontmatter 删去只有 Claude Code 使用的 `allowed-tools`、`argument-hint`、`arguments`，删去正文里单独一行的 `$ARGUMENTS`（涉及 `matlab-build-app`、`matlab-apply-theme`、`matlab-write-help`、`matlab-list-products`、`matlab-install-products`）。其余文件逐字节保留，包括编译过的 `.p` 文件；
- 新增 `index.js`：在 DSH 里挂载 skill，并自动查找 MATLAB MCP server 和 MATLAB 安装目录，用 DSH 自带的 `dsh-mcp-client` 接入，工具名与上游 skill 中写的 `mcp__matlab__*` 一致；
- 新增同步脚本、测试和中文文档。

MATLAB 和 Simulink 是 The MathWorks, Inc. 的注册商标。
