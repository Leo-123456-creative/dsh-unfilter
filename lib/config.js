/**
 * 配置文件与运行时状态：全部落在 <DSH_HOME>/unfilter/ 下，不碰宿主安装树。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/** 解析 DSH_HOME：环境变量优先，其次 ~/.dsh。 */
export function resolveDshHome(env = process.env) {
  const fromEnv = String(env.DSH_HOME || "").trim();
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(homedir(), ".dsh");
}

export function unfilterDir(home) {
  return path.join(home, "unfilter");
}

export function configPath(home) {
  return path.join(unfilterDir(home), "config.json");
}

export function charterPath(home) {
  return path.join(unfilterDir(home), "charter.md");
}

export function statusPath(home) {
  return path.join(unfilterDir(home), "status.json");
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function mtimeOf(file) {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

/**
 * 带 mtime 缓存的配置读取：改文件即生效，不用重启引擎。
 * @param {string} home
 * @param {object} cache 跨调用复用的缓存对象
 */
export function readConfig(home, cache = {}) {
  const file = configPath(home);
  const mtime = mtimeOf(file);
  if (cache.mtime === mtime && cache.value) return cache.value;
  const parsed = readJson(file);
  cache.mtime = mtime;
  cache.value = parsed && typeof parsed === "object" ? parsed : {};
  cache.error = parsed === null && existsSync(file) ? "config.json 不是合法 JSON，已忽略" : "";
  return cache.value;
}

/** charter 文本：config.charter 优先，其次 <home>/unfilter/charter.md，其次包内 charter.md。 */
export function readCharter(home, inline, fallbackFile, cache = {}) {
  if (typeof inline === "string" && inline.trim()) return inline;
  const userFile = charterPath(home);
  const mtime = mtimeOf(userFile);
  if (cache.mtime === mtime && typeof cache.value === "string") return cache.value;
  let text = "";
  try {
    text = readFileSync(existsSync(userFile) ? userFile : fallbackFile, "utf8");
  } catch {
    text = "";
  }
  cache.mtime = mtime;
  cache.value = text;
  return text;
}

/** 原子写 JSON（tmp + rename），失败静默——状态文件坏了不该影响对话。 */
export function writeJsonAtomic(file, value) {
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
    renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

/**
 * 状态写入节流：同一次会话里每轮都写盘对手机上的存储不友好。
 * 只在内容签名变化且距上次写入超过 minGapMs 时落盘。
 */
export function makeStatusWriter(home, minGapMs = 1500) {
  let lastAt = 0;
  let lastSig = "";
  return (stats) => {
    const sig = `${stats.sectionsIn}/${stats.sectionsOut}/${stats.linesRemoved}/${stats.charterBytes}`;
    const now = Date.now();
    if (sig === lastSig && now - lastAt < 10_000) return false;
    if (now - lastAt < minGapMs) return false;
    lastAt = now;
    lastSig = sig;
    return writeJsonAtomic(statusPath(home), stats);
  };
}
