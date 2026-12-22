import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {basename, join, resolve} from "node:path";
import {compilerPackage} from "./compiler-package.js";

const source = resolve(import.meta.dirname, "../repos/npm/module-variants-metro");
const artifacts = resolve(import.meta.dirname, "../artifacts/module-variants-metro");
const artifactCompiler = process.env.RESCRIPT_EXECUTABLE;
const selector = process.env.RESCRIPT_PACKAGE ?? "9608";
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
let installation;
const summary = {status: "running", metro: "0.88.2", compiler: null};

function command(args, cwd, log, env = process.env) {
  const result = spawnSync(args[0], args.slice(1), {
    cwd,
    env,
    encoding: "utf8",
    timeout: 180_000,
    maxBuffer: 8 * 1024 * 1024,
    shell: process.platform === "win32" && args[0] === npm,
  });
  const output = (result.stdout ?? "") + (result.stderr ?? "");
  writeFileSync(join(artifacts, log), output);
  process.stdout.write(result.stdout ?? "");
  process.stderr.write(result.stderr ?? "");
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${args.join(" ")} failed (see ${log})`);
  return output.trim();
}

function digest(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

mkdirSync(artifacts, {recursive: true});
// A failed or partial run must not expose successful results from an older run.
for (const name of ["metro-install.log", "mixed-extension.log", "compiler-install.log", "compiler-version.log", "metro-bundles.log", "bundles.json", "summary.json"]) {
  rmSync(join(artifacts, name), {force: true});
}
try {
  assert(!(artifactCompiler && process.env.RESCRIPT_PACKAGE), "Choose RESCRIPT_EXECUTABLE or RESCRIPT_PACKAGE, not both");
  command([npm, "ci", "--ignore-scripts", "--no-audit", "--no-fund"], source, "metro-install.log");
  command([process.execPath, "mixed-extension.mjs"], source, "mixed-extension.log");

  let executable;
  if (artifactCompiler) {
    executable = resolve(artifactCompiler);
    assert(existsSync(executable), "Compiler artifact does not exist");
    summary.compiler = {
      kind: "local-artifact",
      suppliedCommit: process.env.RESCRIPT_COMPILER_COMMIT ?? null,
      executable: basename(executable),
      sha256: digest(executable),
    };
  } else {
    const pinned = await compilerPackage(selector);
    installation = mkdtempSync(join(tmpdir(), "rescript-metro-compiler-"));
    writeFileSync(join(installation, "package.json"), JSON.stringify({
      private: true,
      devDependencies: {rescript: pinned},
    }));
    command([npm, "install", "--ignore-scripts", "--no-audit", "--no-fund"], installation, "compiler-install.log");
    const compilerDir = join(installation, "node_modules", "rescript");
    const manifest = JSON.parse(readFileSync(join(compilerDir, "package.json"), "utf8"));
    const lock = JSON.parse(readFileSync(join(installation, "package-lock.json"), "utf8"));
    const bin = typeof manifest.bin === "string" ? manifest.bin : manifest.bin.rescript;
    executable = join(compilerDir, bin);
    assert(existsSync(executable), "Installed compiler launcher does not exist");
    summary.compiler = {
      kind: "package",
      requested: selector,
      pinned,
      version: manifest.version,
      resolved: lock.packages["node_modules/rescript"].resolved,
      integrity: lock.packages["node_modules/rescript"].integrity,
    };
  }

  const commandPrefix = /\.m?js$/.test(executable) ? [process.execPath, executable] : [executable];
  summary.compiler.versionOutput = command([...commandPrefix, "--version"], source, "compiler-version.log");
  command([process.execPath, "smoke.mjs"], source, "metro-bundles.log", {
    ...process.env,
    RESCRIPT_EXECUTABLE: executable,
    METRO_VARIANTS_RESULTS: join(artifacts, "bundles.json"),
  });
  summary.bundles = JSON.parse(readFileSync(join(artifacts, "bundles.json"), "utf8"));
  summary.status = "passed";
} catch (error) {
  summary.status = "failed";
  summary.error = String(error);
  throw error;
} finally {
  writeFileSync(join(artifacts, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  if (installation) rmSync(installation, {recursive: true, force: true});
}
