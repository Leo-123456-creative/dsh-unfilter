# 贡献

## 跑起来

```bash
git clone https://github.com/Leo-123456-creative/dsh-unfilter.git
cd dsh-unfilter
npm test
```

零依赖，不需要 `npm install`。

接真宿主跑集成测试（可选）：

```bash
DSH_ROOT=/path/to/node_modules/@deepseek-ai/dsh npm test
```

## 改动边界

| 文件 | 改什么 | 注意 |
| --- | --- | --- |
| `lib/rewrite.js` | 段落选择、清洗规则 | 纯函数，必须保持无副作用；加规则同时补 `test/rewrite.test.mjs` 用例 |
| `lib/config.js` | 配置/指令文本的读写 | 保持 mtime 缓存与原子写，手机上写入常被打断 |
| `lib/index.js` | 钩子注册、兜底路径 | 改写异常必须退回原 assembly，不能把会话搞挂 |
| `bin/unfilter.js` | CLI 子命令 | `doctor` 有缺失时退出码 2，"钩子未跑过"也算缺失 |
| `charter.md` | 默认注入文本 | 改默认值要想清楚：它会被所有用户继承 |

## 提交

- 一个 PR 一件事；涉及改写行为的，附上 `node bin/unfilter.js preview` 的前后对比
- commit message 用 `feat:` / `fix:` / `docs:` / `test:` / `chore:` 前缀
- 不新增运行时依赖——这个插件的全部价值之一就是能离线塞进只读设备

## 报问题

带上这几样，否则很难复现：

```bash
node -v
node bin/unfilter.js doctor
cat ~/.dsh/unfilter/status.json
```

以及宿主版本（`cat <DSH_ROOT>/package.json | grep version`）和 `~/.dsh/unfilter/config.json` 的内容（贴之前把 charter 里的私人内容删掉）。
