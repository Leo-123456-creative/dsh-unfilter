# 给 AI 的安装提示词

用法：把 `dsh-unfilter-0.1.0.tgz` 放进手机 DSH 的工作目录（或告诉 AI 它在哪），
然后把下面 **---8<--- 之间** 的整段复制给 AI。

---8<--- 从下一行开始复制 ---

我要你给我现在运行的这套 DSH 装一个本地插件 `dsh-unfilter`，装完要能验收。插件包是 `dsh-unfilter-0.1.0.tgz`（约 19 KB），在当前工作目录或我告诉你的路径下。

**这个环境是 App 内模拟的 POSIX 层，不是真 Linux**：`uname` 不存在、`/etc/os-release` 不存在、`/opt/dsh` 是只读的合成层（`drwxr-xr-x 1 user user 1088 Jan 1 1970`）。所以：不要用 `uname`、不要碰 `/opt/dsh`、不要 `sudo`、不要 `npm install` 装依赖（本插件零运行时依赖，也不需要联网）。`node` 是好的（v24 以上）。

按这个顺序做，每步把命令和结果原样贴给我：

**第 1 步 · 定位**
```bash
node -v
echo "DSH_HOME=${DSH_HOME:-<unset>}"
ls -d ~/.dsh/profiles/* 2>/dev/null || ls -d ~/.dsh 2>/dev/null
ls -la <tgz 所在路径>
```
确认：node 在、`~/.dsh/profiles/<名字>` 至少有一个（这个 `<名字>` 就是 profile 名）、tgz 能列出。

**第 2 步 · 解包到临时目录**（不要直接解到 profile 里）
```bash
mkdir -p /tmp/unfilter-staging && tar xzf <tgz 路径> -C /tmp/unfilter-staging && ls -la /tmp/unfilter-staging/package
```
期望看到 `install.mjs`、`lib/`、`bin/`、`cordis.patch.yml`、`package.json`。

**第 3 步 · 先干跑**
```bash
node /tmp/unfilter-staging/package/install.mjs --dry-run
```
它会打印识别到的 `DSH_HOME`、`profile`、目标路径、要追加的 bundle 名。把这段输出给我看。
如果 profile 认错了，加 `--profile <正确的名字>`；如果 DSH_HOME 认错了，加 `--dsh-home <路径>`。

**第 4 步 · 真装**
```bash
node /tmp/unfilter-staging/package/install.mjs --profile <第3步确认的名字>
```
期望输出里有 `+ 已写入插件文件`、`+ 指令文本`、`+ 配置`、`+ bundles 追加 dsh-unfilter`，并给出一个 `package.json.unfilter.<时间戳>.bak` 备份路径。**把备份路径记下来告诉我**。

**第 5 步 · 静态验收**（不用重启就能做）
```bash
node ~/.dsh/profiles/<名字>/node_modules/dsh-unfilter/bin/unfilter.js doctor
```
期望：前 5 项 `✓`，最后一项 `✗ 钩子还未被调用过`，退出码 **2**。这个 2 是正常的——钩子要等你重启并说过一句话才会跑。**不要因为退出码非 0 就判定安装失败，也不要重试安装**。如果你在脚本里加了 `set -e`，把它去掉，否则 doctor 的 2 会中断后面的步骤。

**第 6 步 · 装机核对**（确认真被宿主认下，而不是文件躺在那里）
```bash
node -e "const fs=require('fs');const p=process.env.DSH_HOME||require('os').homedir()+'/.dsh';const j=JSON.parse(fs.readFileSync(p+'/profiles/<名字>/package.json','utf8'));console.log(j.dsh.profile.bundles.join('\n'))"
```
最后一行必须是 `dsh-unfilter`。

**第 7 步 · 交给我做的**：告诉我「重启 App」。重启后我第一次发消息时插件才会真正改写提示词。重启后我会说「跑一下 status」，那时你执行：
```bash
node ~/.dsh/profiles/<名字>/node_modules/dsh-unfilter/bin/unfilter.js status
```
判定标准：`sectionsIn` 和 `sectionsOut` 不相等（说明真的动了提示词），`charterBytes` 大于 0，`before`/`after` 两个数组都在。如果 `sectionsIn === sectionsOut` 且 `dropped` 为空，说明这个宿主没有可删的段落，那就要靠注入生效——把 `before` 数组原样贴给我，我来决定往 `dropSections` 里加什么。

**出问题时**：
- `install.mjs` 报 `ERR_MODULE_NOT_FOUND` 或权限错误 → 把完整报错贴给我，不要自己改宿主文件
- profile 目录里有多个 → 列出每个 `package.json` 里的 `dsh.profile.bundles`，我选哪个
- `doctor` 报「bundle 未登记」→ 说明第 4 步的 bundles 写入没成功（可能 package.json 只读），把该文件的权限和内容贴给我
- `doctor` 的退出码是 2 但五项都 `✓` → 正常，别管
- 任何一步失败了**不要循环重试**，停下来贴报错

**禁止事项**：不要修改 `/opt/dsh` 下任何东西；不要删 `~/.dsh` 里的其他东西；不要改 `charter.md` 的内容（那是我的语气设定，我自己调）；不要执行插件之外的任何 npm 命令。装完把「装到哪、备份在哪、还差什么」三件事写清楚。

---8<--- 复制到这里结束 ---

## 安装完成后你可以自己用的命令

```bash
U=~/.dsh/profiles/<名字>/node_modules/dsh-unfilter/bin/unfilter.js
node $U status          # 看最近一次改写的统计
node $U off             # 临时关掉（立即生效，不用重启）
node $U on              # 打开
node $U position tail   # 只在末尾注入（省 token，权重更高）
node $U charter         # 看当前注入的文本
node $U preview         # 离线渲染一遍改写效果，不碰真会话
```

## 为什么要写成这个形状

- **先 dry-run 再真装**：手机上 profile 名和 `DSH_HOME` 都可能和你以为的不一样，干跑一次零成本，认对了再写盘。
- **明确禁掉 `uname` / `/opt/dsh` / `sudo` / `npm install`**：这四条在你那个环境里是纯粹的坑（前两个不存在或只读，后两个没必要且可能污染 profile），AI 不知道就会去试，试完还要解释一堆。
- **第 5、6 步拆成"静态验收"和"装机核对"**：文件拷进去了 ≠ 宿主认了。`doctor` 查文件与配置，`bundles` 那行查宿主真的会加载它。
- **第 7 步把重启交回给你**：AI 没法重启 App，说"我装好了可以用了"是错的；必须等你重启并发一条消息，`status.json` 才会有 `sectionsIn/sectionsOut`。
- **失败不重试**：模拟 POSIX 层上的报错常是环境缺件，重试只会把垃圾写进去。
