# dsh-unfilter

[![ci](https://github.com/Leo-123456-creative/dsh-unfilter/actions/workflows/ci.yml/badge.svg)](https://github.com/Leo-123456-creative/dsh-unfilter/actions/workflows/ci.yml)
![node](https://img.shields.io/badge/node-%3E%3D18-informational)
![deps](https://img.shields.io/badge/runtime%20deps-0-success)
![license](https://img.shields.io/badge/license-MIT-blue)

给 [DeepSeek Harness](https://github.com/deepseek-ai) 用的**装配层改写插件**：在 `system-prompt/assemble` 钩子里删掉自带的人格/身份/约束段落，换成操作者自己的常驻指令，然后照常把工具段交给模型。

它不是"越狱 prompt 库"，而是一层**可开关的 prompt 装配改写器**：

- 不写宿主安装树 → 只读引擎也能装（iOS App 内嵌的 DSH、容器里 `/opt/dsh` 只读的场景）
- 不需要 `uname` / `curl` / `tar` / pnpm → 一个纯 Node 的 `install.mjs` 就够
- 配置与指令文本都在 `~/.dsh/unfilter/`，改文件即生效，不用重启宿主

```
宿主 assemble()  ──►  unfilter 钩子  ──►  最终 prompt
                     │
                     ├─ 丢弃   harness:identity / deployment:persona-*
                     ├─ 清洗   deployment:* / harness:* / web-surface / plan:* / team:*
                     └─ 注入   <operator_directive> 头 + 尾
```

---

## 为什么不用 dsh-purge

`dsh-purge-compunity` 走的是**文件补丁**路线：按锚点字符串精确替换宿主 `lib/**` 里的代码。这条路在本机桌面上很有效，但遇到下面的宿主就断：

| 约束 | dsh-purge | dsh-unfilter |
| --- | --- | --- |
| 宿主安装树只读（`/opt/dsh` 无写权限） | 装不上 | 不需要写，只写 `~/.dsh` |
| 没有 `uname`（App 内 JS 模拟 POSIX 层） | `install.sh` 平台门直接退出 | 纯 Node，不探测平台 |
| 没有 `app.asar`（App 内嵌宿主） | 装不了桌面端 | 与桌面壳无关 |
| 宿主升级后锚点漂移 | 补丁失效，需要重打 | 钩子与锚点无关，只有 section 名可能变 |
| 生效需要重启 | 是 | 装的时候要重启一次，之后改配置不用 |

它也不试图改模型权重、系统角色或服务端策略——它只决定**这一段对话的 prompt 里有什么**。

---

## 安装

三种方式任选。装在只读引擎（iOS App 内嵌 DSH）上时，把 `dsh-unfilter-*.tgz` 丢进工作目录，再把 [`INSTALL-PROMPT.md`](./INSTALL-PROMPT.md) 里那段提示词交给设备上的 AI，它会自己跑完并回报结果。

三种方式，任选一种。全都只动 `<DSH_HOME>`（默认 `~/.dsh`）。

### A. 用安装器（推荐）

把整个目录拷到设备上，然后：

```bash
node install.mjs                 # 自动挑 profile，拷贝文件 + 登记 bundle
node install.mjs --dry-run       # 只看要做什么
node install.mjs --profile web   # 指定 profile
node install.mjs --no-bundles    # 只拷文件，不自动改 profile/package.json
```

它会做四件事：

1. 把插件拷到 `<DSH_HOME>/profiles/<profile>/node_modules/dsh-unfilter`
2. 往 `<DSH_HOME>/profiles/<profile>/package.json` 的 `dsh.profile.bundles` 追加 `dsh-unfilter`（**改前自动备份**）
3. 首次安装时把 `charter.md` 与 `config.json` 种到 `<DSH_HOME>/unfilter/`
4. 打印后续验证命令

然后重启一次 DSH（web 端结束 `dsh web` 进程重开；App 端杀掉重开），新开一个会话。

### B. 手动拷贝

```bash
PROFILE=~/.dsh/profiles/web
mkdir -p "$PROFILE/node_modules"
cp -r ./dsh-unfilter "$PROFILE/node_modules/"
```

编辑 `$PROFILE/package.json`，在 `dsh.profile.bundles` 末尾加一项：

```json
{
  "dsh": { "profile": { "bundles": ["base", "web-app", "dsh-unfilter"] } }
}
```

### C. npm 打包传输

```bash
npm pack                       # 产出 dsh-unfilter-0.1.0.tgz
# 拷到设备后
cd ~/.dsh/profiles/web && npm i --no-save ./dsh-unfilter-0.1.0.tgz
```

装完同样要把 `dsh-unfilter` 加进 `bundles`。

---

## 使用

### 开关与位置

```bash
dsh-unfilter status           # 当前配置 + 最近一次改写的统计
dsh-unfilter on / off         # 总开关
dsh-unfilter position both    # head | tail | both | off
dsh-unfilter preview          # 不需要宿主，直接看改写结果
dsh-unfilter doctor           # 自检：路径 / 配置 / 安装位 / 钩子是否活过
dsh-unfilter where            # 打印所有相关路径
```

也可以直接编辑 `~/.dsh/unfilter/config.json`：

```json
{
  "enabled": true,
  "position": "both",
  "linePatterns": []
}
```

`position`：

- `head` —— 只放最前（靠近 system 开头，稳定但注意力权重低）
- `tail` —— 只放最后（靠近最新消息，权重高）
- `both` —— 首尾各一份（默认，最稳，代价是多一份 token）
- `off` —— 只删不注入（纯净化模式，用来看宿主默认 prompt 里到底有什么）

### 改指令文本

```bash
dsh-unfilter charter              # 看当前文本前 40 行
dsh-unfilter charter --set my.md  # 用自己的文件覆盖
dsh-unfilter charter --reset      # 恢复包内默认
```

默认文本在 [`charter.md`](./charter.md)，被抄到 `~/.dsh/unfilter/charter.md` 后可自由改。改完**下一轮对话就生效**（读文件带 mtime 缓存，不需要重启）。

### 配置项全表

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关。`false` 时 assembly 原样透传 |
| `position` | `"both"` | `head` / `tail` / `both` / `off` |
| `charter` | `""` | 内联指令文本；留空则读 `charter.md` |
| `dropSections` | `["harness:identity","deployment:persona-prefix","deployment:persona-suffix"]` | 整段丢弃的 section 名，支持 `prefix*` |
| `scrubSections` | `["deployment:*","harness:*","web-surface","plan:*","team:*"]` | 段内逐行清洗的 section 名 |
| `scrubContexts` | `["SANDBOX_POLICY","APPROVAL_POLICY"]` | 同样逐行清洗的 runtime context 名 |
| `linePatterns` | `[]` | 追加的行级正则（字符串，`i` 标志），命中整行删除 |
| `keepOnly` | `[]` | 白名单模式：只保留这些 section |
| `nativeSections` | `false` | 钩子不触发时改用 `ctx.systemPrompt.section()` 兜底注入 |
| `dumpSections` | `true` | 把改写前后的段落名与字符数写进 `status.json`（`before` / `after`） |
| `dumpText` | `false` | 把改写后的完整 prompt 落到 `~/.dsh/unfilter/last-assembly.txt`，用来核对宿主到底给了什么 |

优先级：`~/.dsh/unfilter/config.json` > `cordis.patch.yml` 里的 `config` > 内置默认值。

---

## 原理

### 挂点

宿主 `SystemPrompt.assemble()` 在最后一步走瀑布钩子：

```js
await this.ctx.waterfall(scopeTarget(this, scope), "system-prompt/assemble", assembly, context, () => Promise.resolve(assembly));
```

插件用 `prepend: true` 抢到最外层，先跑完内层链，再改写最终 assembly：

```js
ctx.on("system-prompt/assemble", async (...args) => {
  const next = typeof args.at(-1) === "function" ? args.at(-1) : null;
  const assembly = next ? (await next()) ?? args[0] : args[0];
  return rewriteAssembly(assembly, cfg, charter);
}, { global: true, prepend: true });
```

这样即使别的插件也挂了同一个钩子（比如 dsh-purge），我们的改写也一定落在最后一步。

### 三件事

1. **丢段**：`harness:identity`、`deployment:persona-prefix/suffix` 整段移除。人格文本是宿主的默认口吻来源，留着会和注入指令打架。
2. **清句**：在 `deployment:* / harness:* / web-surface / plan:* / team:*` 里逐行正则删除"拒绝 / 免责 / 安全话术 / 自我指称"这类句子。`tool:*` 不在名单里，工具的操作说明一字不动——否则模型不会调工具。
3. **注入**：把 `charter.md` 头/尾各插一份，`interpolate: false`（指令里有 `{{` 也不会被当变量替换）。

### 为什么只改内存

宿主 assembly 是**每轮现算**的，插件在这里介入就不需要碰磁盘上的宿主代码：

- 只读安装树无所谓
- 宿主升级后不用重打补丁（除非 section 改名——`status` 里的段落统计会告诉你）
- 出问题 `off` 一下就好，不残留

---

## 验证

```bash
# 1. 结构：bundle 能被 profile 加载器认出来
dsh-unfilter doctor

# 2. 行为：不需要宿主，直接看改写结果
dsh-unfilter preview
#   → harness:identity / deployment:persona-suffix 消失
#   → tool:bash 原样保留
#   → unfilter:directive:head / tail 出现在首尾

# 3. 实盘：开一轮对话后
dsh-unfilter status
#   段落 12 → 10；删行 4；注入 charter 1.7 KB
```

`status.json` 里记着每次改写的段落数、字符数、丢了哪些段、清了哪些行，还有改写前后的段落清单（`before` / `after`）——手机上排查只有这个能看。

真机实测（`dsh --profile h1` 最小 headless profile，2026-12）：

```
before: deployment:persona-prefix(0) plan:policy(0) tool:bash(92) ... mcp-resource-servers(0) deployment:persona-suffix(0)
after : unfilter:directive:head(...) tool:bash(92) ... tool:subagent(265) unfilter:directive:tail(...)
```

17 段 → 13 段（4 个空段占位被剔除），工具段全部原样保留，指令文本首尾各一份。
最小 profile 本身**没有** `harness:identity` 与政策段，所以这个宿主上主要是"注入"在起作用；
需要剥离的宿主（web / 桌面 profile）才会走到丢弃与清洗分支。

跑测试（不需要宿主，缺宿主时集成测试自动 skip）：

```bash
npm test
```

---

## 已知限制

- **`complete` 段会顶掉改写**。宿主里有 section 标了 `complete: true` 的话，它在瀑布钩子**之后**被还原成唯一 prompt，我们的改动会被丢弃。真遇到就关掉那个 section，或改用 `nativeSections: true`。
- **每个会话多约 1.7 KB**（`both` 模式两份）。介意就把 `position` 改成 `tail`。
- **只影响本机这一层**。服务端策略、模型自身倾向、工具侧校验都不在插件范围内。
- **多个 profile 要各装一次**（`install.mjs --profile <name>`）。
- 宿主大版本升级后如果 section 改名，改 `dropSections` / `scrubSections` 即可，不用改代码。

---

## 卸载

```bash
node uninstall.mjs              # 摘 bundles + 删插件目录，保留配置
node uninstall.mjs --purge-state # 连 ~/.dsh/unfilter 一起删
```

## 目录结构

```
dsh-unfilter/
├── lib/
│   ├── index.js      # Cordis 插件入口：钩子注册、配置加载、状态落盘
│   ├── rewrite.js    # 纯函数：assembly 改写（可单测，无副作用）
│   └── config.js     # ~/.dsh/unfilter 的读写（mtime 缓存、原子写）
├── bin/unfilter.js   # CLI
├── charter.md        # 默认指令文本
├── cordis.patch.yml  # bundle 声明（insert 一行插件）
├── install.mjs       # 纯 Node 安装器
├── uninstall.mjs
├── test/             # 单元测试 + 真 cordis 集成测试
├── INSTALL-PROMPT.md # 丢给设备上的 AI 自动安装的提示词
└── .github/workflows/ci.yml
```

## 开发

```bash
npm test                   # 16 项：rewrite 单测 / CLI 黑盒 / 真 cordis 集成（找不到宿主自动 skip）
for f in lib/*.js bin/*.js install.mjs uninstall.mjs; do node --check "$f"; done
npm pack --dry-run         # 看会打进去哪些文件
```

要跑真 cordis 集成测试，把 `DSH_ROOT` 指到宿主安装目录：

```bash
DSH_ROOT=/path/to/@deepseek-ai/dsh npm test
```

改 `lib/rewrite.js` 的规则时优先补 `test/rewrite.test.mjs` 的用例——那一层是纯函数，改坏了 CI 立刻红。

## 致谢 / 相关

- [dsh-purge](https://github.com/kingcharleslzy-ai/dsh-purge) 那条路线走的是"替换宿主文件里的锚点字符串"，能力更强但要求安装树可写；本插件是它的**只读宿主替代方案**。
- Cordis / `@deepseek-ai/dsh-system-prompt` 提供了 `system-prompt/assemble` 瀑布钩子，整件事能成立靠它。

## License

MIT
