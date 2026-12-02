#!/usr/bin/env node
// Hook Claude Code (SessionStart, au démarrage et après /clear).
// Injecte le fichier de passation .passation.md (local, exclu de Git) dans le contexte de la
// nouvelle session : elle reprend le sprint là où la précédente s'est arrêtée.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const racine = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const fichier = join(racine, ".passation.md");

const git = (...args) =>
  spawnSync("git", args, { cwd: racine, encoding: "utf8" }).stdout?.trim() ?? "";
const etatGit = [
  "# État Git au démarrage",
  "",
  `Branche : ${git("branch", "--show-current") || "(détachée)"}`,
  `Dernier commit : ${git("log", "-1", "--format=%h %s")}`,
  `Fichiers modifiés : ${git("status", "--porcelain").split("\n").filter(Boolean).length}`,
  "",
].join("\n");

const contenu = existsSync(fichier) ? readFileSync(fichier, "utf8").trim() : "";
if (!contenu) {
  process.stdout.write(etatGit);
  process.exit(0);
}

process.stdout.write(
  [
    etatGit,
    "# Passation de la session précédente (.passation.md)",
    "",
    "Lis cette passation avant toute chose. Si elle indique un sprint en cours, au premier message du",
    "porteur (« continue » suffit) : charge la skill `sprint` (§ 3, une PR par sous-agent) sans refaire la",
    "préparation ni l'interruption du § 2, vérifie l'état Git en une commande, puis reprends à",
    "« Prochaine étape ». Ne relis que les fichiers qu'elle cite.",
    "",
    contenu,
    "",
  ].join("\n"),
);
