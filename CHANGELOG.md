# Changelog

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)。

## [0.1.0] - 2026-12-02

首个可用版本。

### 新增

- `system-prompt/assemble` 瀑布钩子改写：删段（`harness:identity`、`deployment:persona-prefix|suffix`）、逐行清洗（可配正则）、首尾注入操作者指令。
- 三种注入位置：`head` / `tail` / `both` / `off`。
- `lib/rewrite.js` 纯函数层：`rewriteAssembly()` 返回完整统计（段落数、字符数、删了谁、清了哪几行、改写前后段落清单）。
- `bin/unfilter.js` CLI：`status` / `on` / `off` / `position` / `charter` / `preview` / `doctor` / `where`。
- `install.mjs` 零依赖安装器：`--dry-run` / `--profile` / `--dsh-home` / `--no-bundles`，幂等，改 `bundles` 前自动备份 `package.json`。
- `uninstall.mjs`：摘 `bundles` + 删插件目录，`--purge-state` 才删配置。
- 配置与指令文本放在 `<DSH_HOME>/unfilter/`，改文件即生效（mtime 缓存），不需要重启。
- `nativeSections: true` 兜底路径：钩子不触发时改用 `ctx.systemPrompt.section()` 注入。
- `dumpSections` / `dumpText`：把改写前后的段落清单与完整 prompt 落盘，供在手机上排查。
- 16 项测试：纯函数单测、CLI 黑盒（装/卸/doctor）、真 cordis 集成（找不到宿主自动 skip）。
- CI：Node 18/20/22/24 × Linux/macOS，外加一个从 tgz 离线安装的端到端 job。

### 已知限制

- 宿主里标了 `complete: true` 的 section 会在钩子之后被还原，改写被丢弃。
- `both` 模式每个会话多约 1.7 KB。
- 只影响本机装配层，服务端策略与模型自身倾向不在范围内。
