#!/usr/bin/env node
// Hook Claude Code (PreToolUse sur Bash|PowerShell) — contrôle avant `gh pr create`.
// Vérifie le format (Prettier) des fichiers modifiés par la branche, puis le lint et les types des
// paquets touchés et de ceux qui en dépendent (Turborepo). Sort avec le code 2 en cas d'échec :
// la PR n'est pas créée et Claude reçoit les erreurs utiles. Le Java est déjà formaté par Spotless
// à chaque modification (format-lint.mjs) ; la suite complète reste en CI.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const racine = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const windows = process.platform === "win32";

let commande = "";
try {
  commande = JSON.parse(readFileSync(0, "utf8"))?.tool_input?.command ?? "";
} catch {
  process.exit(0);
}
if (!/\bgh\s+pr\s+create\b/.test(commande)) process.exit(0);

const lancer = (cmd, args) =>
  spawnSync(cmd, args, { cwd: racine, encoding: "utf8", shell: windows, maxBuffer: 64 << 20 });
const git = (...args) => lancer("git", args).stdout?.trim() ?? "";

const base = git("merge-base", "HEAD", "origin/main") || git("merge-base", "HEAD", "main");
if (!base) process.exit(0);

const modifies = [
  ...new Set(
    [
      git("diff", "--name-only", "--diff-filter=d", base),
      git("ls-files", "--others", "--exclude-standard"),
    ]
      .join("\n")
      .split("\n")
      .filter(Boolean),
  ),
];
const formatables = modifies.filter(
  (f) =>
    /\.(ts|tsx|js|mjs|cjs|json|css|md|ya?ml)$/.test(f) &&
    !f.startsWith("_client/") &&
    existsSync(join(racine, f)),
);

const echecs = [];
/** Garde les lignes d'erreur parlantes, 40 au plus. */
const extrait = (texte) =>
  texte
    .replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g"), "")
    .split("\n")
    .filter((l) => /error|erreur|✖|\[warn\]|ERR_|FAIL|failed/i.test(l))
    .slice(0, 40)
    .join("\n");

const prettier = join(racine, "node_modules", "prettier", "bin", "prettier.cjs");
if (formatables.length && existsSync(prettier)) {
  const r = spawnSync(
    process.execPath,
    [prettier, "--check", "--ignore-unknown", "--log-level", "warn", ...formatables],
    { cwd: racine, encoding: "utf8" },
  );
  if (r.status !== 0)
    echecs.push(`Format (Prettier) — lancer « pnpm format » :\n${extrait(r.stdout + r.stderr)}`);
}

if (modifies.some((f) => /^(apps|packages|tests)\//.test(f))) {
  const r = lancer("pnpm", [
    "exec",
    "turbo",
    "run",
    "lint",
    "typecheck",
    `--filter=...[${base}]`,
    "--output-logs=errors-only",
  ]);
  if (r.status !== 0)
    echecs.push(`Lint ou types (Turborepo, paquets touchés) :\n${extrait(r.stdout + r.stderr)}`);
}

if (echecs.length) {
  process.stderr.write(
    `PR non créée : le contrôle avant PR a échoué. Corrige, commite, pousse, puis relance gh pr create.\n\n${echecs.join("\n\n")}\n`,
  );
  process.exit(2);
}
process.exit(0);
