#!/usr/bin/env node
/**
 * dsh-unfilter 安装器 —— 纯 Node，零依赖，不需要 uname / curl / tar / 包管理器。
 * 适配只读引擎（iOS App 内嵌 DSH）：只往 <DSH_HOME> 写，不碰 /opt/dsh。
 *
 *   node install.mjs                       # 装到 ~/.dsh/profiles/web
 *   node install.mjs --profile auto        # 自动挑第一个带 dsh.profile 的 profile
 *   node install.mjs --dry-run             # 只打印要做什么
 *   node install.mjs --no-bundles          # 只拷文件，不改 profile package.json
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = JSON.parse(readFileSync(path.join(HERE, "package.json"), "utf8"));

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback = "") => {
  const withEq = args.find((a) => a.startsWith(`--${name}=`));
  if (withEq) return withEq.slice(name.length + 3);
  const index = args.indexOf(`--${name}`);
  if (index >= 0 && args[index + 1] && !args[index + 1].startsWith("--")) return args[index + 1];
  return fallback;
};

const DRY = flag("dry-run");
const NO_BUNDLES = flag("no-bundles");
const DSH_HOME = path.resolve(opt("dsh-home", process.env.DSH_HOME || path.join(homedir(), ".dsh")));

const SKIP_DIRS = new Set(["node_modules", ".git", "test", ".github"]);
const SKIP_FILES = new Set([".DS_Store", "package-lock.json"]);

const log = (...parts) => console.log(...parts);

function copyTree(from, to, rel = "") {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from)) {
    const srcPath = path.join(from, entry);
    const dstPath = path.join(to, entry);
    const info = statSync(srcPath);
    if (info.isDirectory()) {
      if (SKIP_DIRS.has(entry)) continue;
      copyTree(srcPath, dstPath, rel ? `${rel}/${entry}` : entry);
      continue;
    }
    if (SKIP_FILES.has(entry)) continue;
    if (!DRY) copyFileSync(srcPath, dstPath);
  }
}

function resolveProfile(home, wanted) {
  const root = path.join(home, "profiles");
  if (wanted && wanted !== "auto") return { name: wanted, dir: path.join(root, wanted) };
  const names = existsSync(root) ? readdirSync(root) : [];
  const candidates = [];
  for (const name of names) {
    const dir = path.join(root, name);
    const pkgFile = path.join(dir, "package.json");
    try {
      if (!statSync(dir).isDirectory()) continue;
      const pkg = existsSync(pkgFile) ? JSON.parse(readFileSync(pkgFile, "utf8")) : null;
      candidates.push({ name, dir, bundles: Array.isArray(pkg?.dsh?.profile?.bundles) ? pkg.dsh.profile.bundles.length : -1 });
    } catch {
      /* ignore */
    }
  }
  if (!candidates.length) return { name: wanted || "web", dir: path.join(root, wanted || "web") };
  candidates.sort((a, b) => b.bundles - a.bundles || a.name.localeCompare(b.name));
  return { name: candidates[0].name, dir: candidates[0].dir };
}

function patchBundles(profileDir, profileName) {
  const pkgFile = path.join(profileDir, "package.json");
  if (!existsSync(pkgFile)) {
    log(`  ! ${pkgFile} 不存在，跳过 bundles 登记（需手动在 cordis 配置里 insert 插件）`);
    return false;
  }
  const raw = readFileSync(pkgFile, "utf8");
  let pkg;
  try {
    pkg = JSON.parse(raw);
  } catch (error) {
    log(`  ! profile package.json 不是合法 JSON：${error.message}`);
    return false;
  }
  pkg.dsh = pkg.dsh && typeof pkg.dsh === "object" ? pkg.dsh : {};
  pkg.dsh.profile = pkg.dsh.profile && typeof pkg.dsh.profile === "object" ? pkg.dsh.profile : {};
  const bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles.slice() : [];
  if (bundles.includes(PKG.name)) {
    log(`  = bundles 已含 ${PKG.name}`);
    return true;
  }
  bundles.push(PKG.name);
  pkg.dsh.profile.bundles = bundles;
  const backup = `${pkgFile}.unfilter.${Date.now()}.bak`;
  if (!DRY) {
    copyFileSync(pkgFile, backup);
    writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);
  }
  log(`  ${DRY ? "+ 将追加" : "+ bundles 追加"} ${PKG.name}（共 ${bundles.length} 层）`);
  log(`    ${DRY ? "真装时会备份到：" : "备份："}${backup}`);
  return true;
}

function seedUserState(home) {
  const dir = path.join(home, "unfilter");
  if (!DRY) mkdirSync(dir, { recursive: true });
  const charter = path.join(dir, "charter.md");
  if (!existsSync(charter)) {
    if (!DRY) copyFileSync(path.join(HERE, "charter.md"), charter);
    log(`  ${DRY ? "+ 将写入" : "+ 指令文本"} ${charter}`);
  } else {
    log(`  = 保留已有 ${charter}`);
  }
  const config = path.join(dir, "config.json");
  if (!existsSync(config)) {
    const defaults = {
      _comment: "改完保存即生效（下一轮对话），无需重启。position: head|tail|both|off",
      enabled: true,
      position: "both",
      linePatterns: [],
    };
    if (!DRY) writeFileSync(config, `${JSON.stringify(defaults, null, 2)}\n`);
    log(`  ${DRY ? "+ 将写入" : "+ 配置"} ${config}`);
  } else {
    log(`  = 保留已有 ${config}`);
  }
}

log(`dsh-unfilter ${PKG.version} 安装${DRY ? "（dry-run，不写任何文件）" : ""}`);
log(`  DSH_HOME  ${DSH_HOME}`);

if (!existsSync(DSH_HOME)) {
  log(`  ! DSH_HOME 不存在。先启动一次 DSH，或用 --dsh-home 指到真实目录。`);
}

const profile = resolveProfile(DSH_HOME, opt("profile", "auto"));
log(`  profile   ${profile.name}  ${profile.dir}`);

const target = path.join(profile.dir, "node_modules", PKG.name);
log(`  目标      ${target}`);
if (!DRY) mkdirSync(target, { recursive: true });
copyTree(HERE, target);
log(`  ${DRY ? "+ 将写入插件文件" : "+ 已写入插件文件"}`);

seedUserState(DSH_HOME);

if (!NO_BUNDLES) {
  log(`  bundles:`);
  patchBundles(profile.dir, profile.name);
}

log(`
下一步：
  1) 重启 DSH（web 端：结束当前 dsh web 进程后重新起；App 端：杀掉 App 重开）
  2) 新开一个会话，让插件跑首次组装
  3) 在工作台终端验证：
       node ${path.join(target, "bin", "unfilter.js")} doctor
       node ${path.join(target, "bin", "unfilter.js")} status
  4) 想改尺度/开关：
       echo '{"enabled":true,"position":"both"}' > ~/.dsh/unfilter/config.json
       # 或直接编辑 ~/.dsh/unfilter/charter.md
`);
