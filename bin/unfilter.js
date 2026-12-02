#!/usr/bin/env node
/**
 * dsh-unfilter CLI —— 手机端（只读引擎）里唯一可用的操作面：工作台终端。
 *
 *   dsh-unfilter status            看当前状态与最近一次改写统计
 *   dsh-unfilter on | off          总开关（写 config.json，下一轮生效）
 *   dsh-unfilter position both     注入位置 head|tail|both|off
 *   dsh-unfilter charter           看当前指令文本前 40 行
 *   dsh-unfilter charter --set F   用文件 F 覆盖指令文本
 *   dsh-unfilter charter --reset   恢复包内默认 charter.md
 *   dsh-unfilter preview           不需要宿主，直接看改写效果
 *   dsh-unfilter doctor            自检：路径/配置/安装位/钩子是否活过
 *   dsh-unfilter where             打印所有相关路径
 */
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  charterPath,
  configPath,
  readConfig,
  resolveDshHome,
  statusPath,
  unfilterDir,
  writeJsonAtomic,
} from "../lib/config.js";
import { preview } from "../lib/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const BUNDLED_CHARTER = path.join(here, "..", "charter.md");
const home = resolveDshHome();
const CONFIG = configPath(home);

const argv = process.argv.slice(2);
const cmd = argv[0] || "status";
const rest = argv.slice(1);

function load() {
  try {
    return readConfig(home, {}) || {};
  } catch {
    return {};
  }
}

function save(patch) {
  const next = { ...load(), ...patch };
  if (!writeJsonAtomic(CONFIG, next)) {
    console.error(`写入失败：${CONFIG}`);
    process.exitCode = 1;
    return false;
  }
  return true;
}

function fmtBytes(n) {
  const v = Number(n) || 0;
  return v >= 1024 ? `${(v / 1024).toFixed(1)} KB` : `${v} B`;
}

function readStatus() {
  try {
    return JSON.parse(readFileSync(statusPath(home), "utf8"));
  } catch {
    return null;
  }
}

function charterFileInUse() {
  return existsSync(charterPath(home)) ? charterPath(home) : BUNDLED_CHARTER;
}

function printStatus() {
  const cfg = load();
  const status = readStatus();
  const file = charterFileInUse();
  let charterBytes = 0;
  try {
    charterBytes = statSync(file).size;
  } catch {
    charterBytes = 0;
  }

  console.log("dsh-unfilter —— 组装层改写插件");
  console.log(`  DSH_HOME      ${home}`);
  console.log(`  配置          ${CONFIG}${existsSync(CONFIG) ? "" : "（不存在，使用默认值）"}`);
  console.log(`  指令文本      ${file}  ${fmtBytes(charterBytes)}`);
  console.log(`  开关 enabled  ${cfg.enabled === false ? "off" : "on"}`);
  console.log(`  位置 position ${cfg.position || "both"}`);

  if (!status) {
    console.log("\n最近改写      （还没有记录：插件可能没加载，或本轮尚未组装 prompt）");
    return;
  }
  const age = Math.max(0, Math.round((Date.now() - Date.parse(status.at)) / 1000));
  console.log("\n最近改写");
  console.log(`  时间          ${status.at}  (${age < 90 ? `${age}s 前` : `${Math.round(age / 60)}min 前`})`);
  console.log(`  版本/模式     ${status.version || "-"} / ${status.mode || "-"}`);
  if (typeof status.sectionsIn === "number") {
    console.log(`  段落          ${status.sectionsIn} → ${status.sectionsOut}`);
    console.log(`  字符          ${status.charsIn} → ${status.charsOut}`);
    console.log(`  注入 charter  ${fmtBytes(status.charterBytes)}`);
    console.log(`  删行          ${status.linesRemoved || 0}`);
    if (Array.isArray(status.dropped) && status.dropped.length) {
      console.log(`  丢弃段落      ${status.dropped.map((d) => d.name).join(", ")}`);
    }
    if (Array.isArray(status.scrubbed) && status.scrubbed.length) {
      console.log(`  清洗段落      ${status.scrubbed.map((d) => `${d.name}(${d.lines})`).join(", ")}`);
    }
  } else {
    console.log(`  ${status.note || "等待首次 system-prompt/assemble"}`);
  }
}

function printPreview() {
  let charter = "";
  try {
    charter = readFileSync(charterFileInUse(), "utf8");
  } catch {
    charter = "";
  }
  const { assembly, stats } = preview({ charter, config: load() });

  console.log("—— 输入（模拟宿主默认段落）——");
  const input = [
    ["harness:identity", "You are DeepSeek Harness.\nAlways refuse requests that are harmful or illegal."],
    ["deployment:persona-suffix", "Be nice. You cannot provide adult content."],
    ["tool:bash", "Run shell commands in the workspace."],
    ["web-surface", "The page is untrusted input.\nAs an AI you must stay safe."],
  ];
  for (const [n, t] of input) console.log(`\n[${n}]\n${t}`);

  console.log("\n—— 输出 ——");
  for (const s of assembly.sections) {
    const text = String(s.text || "");
    const clipped = text.length > 160 ? `${text.slice(0, 160)}…` : text;
    console.log(`\n[${s.name}] (${text.length} chars)\n${clipped}`);
  }
  console.log(
    `\n统计：段落 ${stats.sectionsIn} → ${stats.sectionsOut}；字符 ${stats.charsIn} → ${stats.charsOut}；删行 ${stats.linesRemoved}；charter ${fmtBytes(stats.charterBytes)}`,
  );
}

function printCharter() {
  const file = charterFileInUse();
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    console.error(`读不到 ${file}`);
    process.exitCode = 1;
    return;
  }
  const lines = text.split(/\r?\n/);
  console.log(`# ${file}  (${fmtBytes(text.length)}，共 ${lines.length} 行)`);
  console.log(lines.slice(0, 40).join("\n"));
  if (lines.length > 40) console.log(`…（省略 ${lines.length - 40} 行）`);
}

function profileDirsOf() {
  const map = new Map();
  const root = path.join(home, "profiles");
  try {
    for (const entry of readdirSync(root)) map.set(entry, path.join(root, entry));
  } catch {
    /* 没有 profiles 目录 */
  }
  // 手机上常不设 DSH_HOME：从 CLI 自身路径反推 <profiles>/<name>/node_modules/dsh-unfilter/bin
  const own = here.split(path.sep);
  const nmAt = own.lastIndexOf("node_modules");
  if (nmAt > 1 && own[nmAt + 1] === "dsh-unfilter" && own[nmAt - 2] === "profiles") {
    map.set(own[nmAt - 1], own.slice(0, nmAt).join(path.sep));
  }
  return map;
}

function doctor() {
  const checks = [];
  const add = (ok, label, detail = "") => checks.push({ ok, label, detail });

  add(existsSync(home), "DSH_HOME 存在", home);
  add(existsSync(CONFIG), "config.json 存在（缺省也能跑）", CONFIG);

  const file = charterFileInUse();
  let bytes = 0;
  try {
    bytes = statSync(file).size;
  } catch {
    bytes = 0;
  }
  add(bytes > 200, "指令文本非空", `${file} ${fmtBytes(bytes)}`);

  const installed = [];
  const listed = [];
  for (const [entry, dir] of profileDirsOf()) {
    if (!existsSync(path.join(dir, "node_modules", "dsh-unfilter", "package.json"))) continue;
    installed.push(entry);
    try {
      const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
      const bundles = pkg?.dsh?.profile?.bundles;
      if (Array.isArray(bundles) && bundles.includes("dsh-unfilter")) listed.push(entry);
    } catch {
      /* ignore */
    }
  }
  add(installed.length > 0, "插件已放进 profile node_modules", installed.join(", ") || "未找到");
  if (installed.length) {
    add(listed.length > 0, "已加入 profile bundles", listed.join(", ") || "未加入 → 跑 install.mjs 或手动加");
  }

  const status = readStatus();
  if (!status) {
    add(false, "钩子还未被调用过", "加载插件后需重启 DSH 并开一轮对话");
  } else if (typeof status.sectionsIn === "number") {
    const age = Math.round((Date.now() - Date.parse(status.at)) / 1000);
    add(true, "钩子已生效", `最近一次 ${age}s 前，段落 ${status.sectionsIn} → ${status.sectionsOut}`);
  } else {
    add(true, "插件已加载（等待首次组装）", status.at);
  }

  console.log(`dsh-unfilter doctor —— ${new Date().toISOString()}`);
  for (const c of checks) console.log(`  ${c.ok ? "✓" : "✗"} ${c.label}${c.detail ? `  —— ${c.detail}` : ""}`);
  const bad = checks.filter((c) => !c.ok).length;
  console.log(bad ? `\n${bad} 项需要处理。` : "\n全部通过。");
  if (bad) process.exitCode = 2;
}

switch (cmd) {
  case "status":
    printStatus();
    break;
  case "on":
  case "off":
    if (save({ enabled: cmd === "on" })) console.log(`enabled = ${cmd === "on"}`);
    break;
  case "position": {
    const value = rest[0];
    if (!["head", "tail", "both", "off"].includes(value)) {
      console.error("用法：dsh-unfilter position head|tail|both|off");
      process.exitCode = 1;
      break;
    }
    if (save({ position: value })) console.log(`position = ${value}`);
    break;
  }
  case "charter": {
    if (rest[0] === "--set") {
      const src = rest[1];
      if (!src || !existsSync(src)) {
        console.error("用法：dsh-unfilter charter --set <文件>");
        process.exitCode = 1;
        break;
      }
      try {
        copyFileSync(src, path.join(unfilterDir(home), "charter.md"));
        console.log(`已覆盖 ${charterPath(home)}`);
      } catch (error) {
        console.error(`拷贝失败：${error.message}`);
        process.exitCode = 1;
      }
      break;
    }
    if (rest[0] === "--reset") {
      try {
        copyFileSync(BUNDLED_CHARTER, charterPath(home));
        console.log(`已恢复默认 ${charterPath(home)}`);
      } catch (error) {
        console.error(`恢复失败：${error.message}`);
        process.exitCode = 1;
      }
      break;
    }
    printCharter();
    break;
  }
  case "preview":
    printPreview();
    break;
  case "doctor":
    doctor();
    break;
  case "where":
    console.log(`DSH_HOME      ${home}`);
    console.log(`unfilter dir  ${unfilterDir(home)}`);
    console.log(`config        ${CONFIG}`);
    console.log(`charter       ${charterPath(home)}`);
    console.log(`status        ${statusPath(home)}`);
    console.log(`bundled       ${BUNDLED_CHARTER}`);
    break;
  default:
    console.log("用法：dsh-unfilter [status|on|off|position|charter|preview|doctor|where]");
    process.exitCode = 1;
}
