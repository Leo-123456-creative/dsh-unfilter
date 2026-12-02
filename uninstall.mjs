#!/usr/bin/env node
/**
 * dsh-unfilter 卸载器：从 profile bundles 摘掉、删掉插件目录；保留 <DSH_HOME>/unfilter/ 里的配置与指令文本。
 *   node uninstall.mjs [--profile web] [--purge-state] [--dry-run]
 */
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = JSON.parse(readFileSync(path.join(HERE, "package.json"), "utf8"));
const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const PURGE = args.includes("--purge-state");
const opt = (name, fallback = "") => {
  const withEq = args.find((a) => a.startsWith(`--${name}=`));
  if (withEq) return withEq.slice(name.length + 3);
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const DSH_HOME = path.resolve(opt("dsh-home", process.env.DSH_HOME || path.join(homedir(), ".dsh")));
const profileName = opt("profile", "");
const root = path.join(DSH_HOME, "profiles");

const profiles = [];
if (existsSync(root)) {
  for (const name of readdirSync(root)) {
    if (profileName && name !== profileName) continue;
    const dir = path.join(root, name);
    if (!statSync(dir).isDirectory()) continue;
    if (existsSync(path.join(dir, "node_modules", PKG.name))) profiles.push({ name, dir });
  }
}

if (!profiles.length) {
  console.log(`没找到已安装的 ${PKG.name}（在 ${root} 下）`);
} else {
  for (const p of profiles) {
    const pkgFile = path.join(p.dir, "package.json");
    if (existsSync(pkgFile)) {
      try {
        const pkg = JSON.parse(readFileSync(pkgFile, "utf8"));
        const bundles = pkg?.dsh?.profile?.bundles;
        if (Array.isArray(bundles) && bundles.includes(PKG.name)) {
          pkg.dsh.profile.bundles = bundles.filter((b) => b !== PKG.name);
          if (!DRY) {
            copyFileSync(pkgFile, `${pkgFile}.unfilter-uninstall.bak`);
            writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);
          }
          console.log(`  - ${p.name}: bundles 移除 ${PKG.name}`);
        }
      } catch (error) {
        console.log(`  ! ${pkgFile} 解析失败：${error.message}`);
      }
    }
    const target = path.join(p.dir, "node_modules", PKG.name);
    if (!DRY) rmSync(target, { recursive: true, force: true });
    console.log(`  - 删除 ${target}`);
  }
}

if (PURGE) {
  const dir = path.join(DSH_HOME, "unfilter");
  if (!DRY) rmSync(dir, { recursive: true, force: true });
  console.log(`  - 删除 ${dir}`);
} else {
  console.log(`\n配置与指令文本保留在 ${path.join(DSH_HOME, "unfilter")}（加 --purge-state 一并删除）`);
}
console.log("重启 DSH 后生效。");
