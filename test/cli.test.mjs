/**
 * 安装器 + CLI 的黑盒测试：在临时 DSH_HOME 里真装一遍，再跑 doctor / status / preview。
 */
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(script, args, options = {}) {
  return execFileSync(process.execPath, [script, ...args], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, ...options.env },
  });
}

test("install.mjs：拷贝文件、登记 bundle、种下 charter 与 config", () => {
  const home = mkdtempSync(path.join(tmpdir(), "dshu-install-"));
  const profileDir = path.join(home, "profiles", "web");
  mkdirSync(profileDir, { recursive: true });
  writeFileSync(
    path.join(profileDir, "package.json"),
    JSON.stringify({ name: "p", dsh: { profile: { bundles: ["base", "web-app"] } } }),
  );

  const out = run("install.mjs", ["--dsh-home", home]);
  assert.match(out, /bundles 追加 dsh-unfilter/);

  const installed = path.join(profileDir, "node_modules", "dsh-unfilter");
  for (const file of ["package.json", "cordis.patch.yml", "charter.md", "lib/index.js", "lib/rewrite.js", "bin/unfilter.js"]) {
    assert.ok(existsSync(path.join(installed, file)), `缺少 ${file}`);
  }
  assert.ok(!existsSync(path.join(installed, "test")), "测试目录不该被装进仓库");
  assert.ok(existsSync(path.join(home, "unfilter", "charter.md")));
  assert.ok(existsSync(path.join(home, "unfilter", "config.json")));

  const manifest = JSON.parse(readFileSync(path.join(profileDir, "package.json"), "utf8"));
  assert.deepEqual(manifest.dsh.profile.bundles, ["base", "web-app", "dsh-unfilter"]);

  // 幂等：再装一次不重复追加
  run("install.mjs", ["--dsh-home", home]);
  const again = JSON.parse(readFileSync(path.join(profileDir, "package.json"), "utf8"));
  assert.deepEqual(again.dsh.profile.bundles, ["base", "web-app", "dsh-unfilter"]);
});

test("CLI：doctor 认得安装位，status 能读出配置", () => {
  const home = mkdtempSync(path.join(tmpdir(), "dshu-cli-"));
  mkdirSync(path.join(home, "profiles", "web"), { recursive: true });
  writeFileSync(path.join(home, "profiles", "web", "package.json"), JSON.stringify({ dsh: { profile: { bundles: [] } } }));
  run("install.mjs", ["--dsh-home", home]);

  const cli = path.join(home, "profiles", "web", "node_modules", "dsh-unfilter", "bin", "unfilter.js");
  // doctor 在"钩子还没跑过"时故意返回 2，测试接受这个状态
  let doctor = "";
  try {
    doctor = execFileSync(process.execPath, [cli, "doctor"], { encoding: "utf8", env: { ...process.env, DSH_HOME: home } });
  } catch (error) {
    doctor = String(error.stdout || "");
    assert.equal(error.status, 2, "只允许因未跑过钩子而降到 2");
  }
  assert.match(doctor, /✓ 插件已放进 profile node_modules/);
  assert.match(doctor, /✓ 已加入 profile bundles/);

  const status = execFileSync(process.execPath, [cli, "status"], { encoding: "utf8", env: { ...process.env, DSH_HOME: home } });
  assert.match(status, /enabled  on/);
  assert.match(status, /position both/);

  const preview = execFileSync(process.execPath, [cli, "preview"], { encoding: "utf8", env: { ...process.env, DSH_HOME: home } });
  assert.match(preview, /unfilter:directive:head/);
  assert.doesNotMatch(preview, /\[harness:identity\] \(/);
});

test("uninstall.mjs：摘掉 bundle 并删目录，保留配置", () => {
  const home = mkdtempSync(path.join(tmpdir(), "dshu-uninstall-"));
  const profileDir = path.join(home, "profiles", "web");
  mkdirSync(profileDir, { recursive: true });
  writeFileSync(path.join(profileDir, "package.json"), JSON.stringify({ dsh: { profile: { bundles: ["base"] } } }));
  run("install.mjs", ["--dsh-home", home]);

  run("uninstall.mjs", ["--dsh-home", home]);
  const manifest = JSON.parse(readFileSync(path.join(profileDir, "package.json"), "utf8"));
  assert.deepEqual(manifest.dsh.profile.bundles, ["base"]);
  assert.ok(!existsSync(path.join(profileDir, "node_modules", "dsh-unfilter")));
  assert.ok(existsSync(path.join(home, "unfilter", "charter.md")), "配置默认保留");
});
