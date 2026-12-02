# 使用指南：在 DeepSeek Harness 里让 agent 直接用 MATLAB 做计量

本指南用 DeepSeek Harness 桌面版演示从安装插件到拿到结果的完整过程。示例是一个 AR(1) 状态空间模型：让 agent 把方程写成 Econometrics Toolbox 的 `ssm` 对象，模拟数据、极大似然估计参数，再用卡尔曼平滑还原状态。

所有截图都来自同一台 macOS 机器上的真实操作：DeepSeek Harness 0.2.1-rc.4、MATLAB R2021a（Econometrics Toolbox 5.6）、MATLAB MCP Core Server v0.10.1、模型 DeepSeek-V4.1-Flash。

## 准备

- DeepSeek Harness 0.2.1-rc.1 或更新版本，已登录。
- MATLAB R2021a 或更新版本，以及要用的工具箱。本示例需要 Econometrics Toolbox。不少 skill 要求更新的 MATLAB，见 [README](../README.md#包含的-skill) 里 skill 表的「最低版本」列。
- **MATLAB MCP server**。插件不附带它，需要用 MathWorks 的安装器装一次：
  1. 下载 [`agenticToolkitInstaller.mltbx`](https://github.com/matlab/simulink-agentic-toolkit/releases)，在 MATLAB 里双击安装；
  2. 在 MATLAB 命令行运行 `setupAgenticToolkit("install")`。

  装好后程序在 `~/.matlab/agentic-toolkits/bin/matlab-mcp-server`，插件会自动找到。
- 一个工作区文件夹，本示例用一个空文件夹 `matlab_dsh_test`。

## 一、安装插件

### 1. 打开「插件」页面，点击右上角「添加插件」

![插件页面](images/01-plugins-page.jpg)

### 2. 填写安装地址

对话框接受 npm 包名、GitHub 仓库地址或本地目录路径。本插件位于仓库的 `matlabagentic/` 子目录，地址里要写上提交号和子目录：

```text
github:wenddymacro/dsh_skills_metrics#83c463cb3187fa8ee69e14aa1a3c1587044486c2&path:/matlabagentic
```

上面是目前最新的版本 `83c463c`。要装别的版本，把 `#` 后面换成对应的提交号即可。截图时插件还没合并，所以下图里提交号的位置是占位符 `<提交号>`。

![填写安装地址](images/02-add-plugin.jpg)

### 3. 点击「安装」，完成后点击「立即启用」

回到插件列表，「已安装插件」里能看到「MATLAB Agentic Toolkit」，开关处于打开状态：

![插件列表](images/03-plugin-list.jpg)

点进去是插件详情页，下面会显示插件的 README。往下翻，「包含的组件」里 `matlabagentic-skill` 显示「运行中」，说明 55 个 skill 已经挂上，MATLAB MCP server 也已经接好：

![插件详情页](images/04-plugin-detail.jpg)

> 如果你把已安装的插件换成另一个来源或版本，请退出并重新打开 DeepSeek Harness，新代码才会生效。

### 4. 决定 agent 连哪个 MATLAB

插件默认用 `auto` 模式：

- 想让 agent 用你正开着的 MATLAB，在 MATLAB 命令行运行一次 `shareMATLABSession()`（也可以写进 `startup.m`）。agent 运行的代码、产生的变量和图窗都会出现在这个 MATLAB 里。
- 没有共享会话时，agent 第一次调用 MATLAB 工具会自动启动一个新的 MATLAB，大约需要半分钟。插件会选 `/Applications` 里版本最新的 MATLAB。本示例就是这种情况，用的是 R2021a。

要改成只连共享会话、指定 MATLAB 版本、不显示 MATLAB 桌面等，见 [README](../README.md#连接-matlab) 的配置说明。

## 二、提问

### 5. 在工作区里新建会话并提问

用自然语言把模型、参数和想要的结果说清楚，不需要点名 skill：

```text
用 MATLAB 做一个状态空间模型的小实验：观测方程 y_t = x_t + ε_t，ε_t ~ N(0, σ_ε²)；状态方程 x_t = φ x_{t-1} + η_t，η_t ~ N(0, σ_η²)。请把它设定成 Econometrics Toolbox 的 ssm 对象，用 φ=0.8、σ_η=1、σ_ε=0.5 模拟 200 期数据（种子固定），再用模拟数据估计这三个参数并和真值对比，最后画出卡尔曼平滑后的状态和真实状态。脚本和图保存到当前文件夹，所有结果都要在本机 MATLAB 里实际跑出来。
```

也可以在输入框里输入 `/matlab-specify-ssm`，直接调用这个 skill。

![提问](images/05-ask.jpg)

### 6. agent 加载 skill，查本机 MATLAB

切到会话顶部的「轨迹」页，可以看到每一步：agent 先**加载技能 `matlab-specify-ssm`**，再调用 `mcp__matlab__detect_matlab_toolboxes` 确认本机是 R2021a、装了 Econometrics Toolbox 5.6，然后用 `mcp__matlab__evaluate_matlab_code` 在 MATLAB 里查 `ssm/simulate`、`ssm/smooth`、`ssm/estimate` 的帮助，确认这个版本的语法：

![执行步骤](images/06-steps.jpg)

这一步正是插件的用处：skill 告诉 agent `ssm` 的参数怎么对应（`A`、`B`、`C`、`D` 和 `StateType`），MCP 工具让它在你的 MATLAB 版本上核对函数签名，而不是凭记忆写出新版本才有的语法。

> `matlab-specify-ssm` 原本只要求展示代码、不运行 MATLAB、不写文件。这次提问明确要求「在本机 MATLAB 里实际跑出来」并保存文件，agent 按你的要求执行了。如果你只想拿到代码，就别在提问里要求运行。

### 7. 写脚本、检查、运行

接下来 agent 写出 `ssm_ar1_experiment.m`，先用 `mcp__matlab__check_matlab_code`（MATLAB Code Analyzer）做静态检查，没有问题后用 `mcp__matlab__run_matlab_file` 实际运行，再读回生成的图核对：

![工具调用](images/07-trace.jpg)

整个任务用时 1 分 32 秒，共 10 步，其中约半分钟花在启动 MATLAB 上。

## 三、读懂结果

### 8. 模型设定与估计结果

回答先说明 `ssm` 里各矩阵的对应关系：状态方程 `A = φ`、`B = σ_η`，观测方程 `C = 1`、`D = σ_ε`，`StateType = 0` 表示 AR(1) 状态从平稳分布初始化；`A`、`B`、`D` 设为 `NaN` 交给 `estimate` 估计。然后给出真值、极大似然估计、标准误和偏差：

![估计结果](images/08-results.jpg)

### 9. 平滑状态与图

回答接着报告对数似然、平滑状态与真实状态的 RMSE 和相关系数，并附上图：

![回答中的图](images/09-answer-figure.jpg)

保存到工作区的图如下。上半部分是观测值、真实状态和卡尔曼平滑状态，下半部分是三个参数的真值和估计值：

![状态空间模型结果](images/ssm-figure.png)

### 10. 生成的文件

回答末尾列出脚本和图，可以直接点开：

![交付文件](images/10-files.jpg)

```text
matlab_dsh_test/
├── ssm_ar1_experiment.m    # 完整脚本：模拟 → 估计 → 平滑 → 打印结果表 → 出图，可直接重跑
└── ssm_ar1_results.png     # 结果图（200 dpi）
```

> 回答里的数字都来自 agent 在 MATLAB 里的实际运行。拿去用之前，最好自己在 MATLAB 里运行一遍脚本核对。本示例的脚本在新的 MATLAB 里重跑，得到的估计值和回答完全一致。

## 卸载

在插件详情页点击「卸载」，然后确认。MATLAB MCP server 和 MATLAB 本身不受影响。

## 常见问题

| 现象 | 原因与处理 |
|---|---|
| agent 说没有 `mcp__matlab__*` 工具 | 插件没找到 `matlab-mcp-server`。在 MATLAB 里运行 `setupAgenticToolkit("install")`，或在 profile 的 `cordis.patch.yml` 里用 `server` 指定程序路径（见 [README](../README.md#连接-matlab)），然后重启 DeepSeek Harness |
| 第一次调用 MATLAB 工具很慢 | 没有共享会话时要先启动 MATLAB，通常半分钟到一分钟。先在 MATLAB 里运行 `shareMATLABSession()` 可以省掉这一步 |
| 想让 agent 用正开着的那个 MATLAB | 在那个 MATLAB 里运行 `shareMATLABSession()`；只想连共享会话、不想自动新开，把 `sessionMode` 设为 `existing` |
| 启动的 MATLAB 版本不对 | 插件默认选版本最新的 MATLAB；用 `matlabRoot` 指定，例如 `/Applications/MATLAB_R2025b.app` |
| agent 用了本机 MATLAB 没有的函数 | 很多 skill 针对较新的 MATLAB 写成。在提问里说明 MATLAB 版本，或让 agent 先调用 `detect_matlab_toolboxes` 再写代码 |
| 长时间计算被中断 | 单次工具调用默认 10 分钟超时，用 `toolCallTimeoutMs` 调大 |
| 重装插件后行为仍是旧版本 | 退出并重新打开 DeepSeek Harness |
