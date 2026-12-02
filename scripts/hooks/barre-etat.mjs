#!/usr/bin/env node
// Barre d'état Claude Code : modèle actif · remplissage du contexte · branche Git.
// Reçoit sur l'entrée standard le JSON de session de Claude Code.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

let s = {};
try {
  s = JSON.parse(readFileSync(0, "utf8"));
} catch {
  /* entrée vide : barre minimale */
}

const modele = s.model?.display_name ?? s.model?.id ?? "?";

/** Pourcentage du contexte utilisé : champ direct, sinon calculé, sinon lu dans la transcription. */
function contexte() {
  const cw = s.context_window ?? {};
  if (typeof cw.used_percentage === "number") return Math.round(cw.used_percentage);
  const taille = cw.context_window_size ?? 200_000;
  const total = (u) =>
    (u?.input_tokens ?? 0) +
    (u?.cache_creation_input_tokens ?? 0) +
    (u?.cache_read_input_tokens ?? 0);
  if (cw.current_usage) return Math.round((100 * total(cw.current_usage)) / taille);
  const fichier = s.transcript_path;
  if (!fichier || !existsSync(fichier)) return null;
  const lignes = readFileSync(fichier, "utf8").trimEnd().split("\n");
  for (let i = lignes.length - 1; i >= 0 && i >= lignes.length - 200; i--) {
    try {
      const u = JSON.parse(lignes[i])?.message?.usage;
      if (u && !JSON.parse(lignes[i]).isSidechain) return Math.round((100 * total(u)) / taille);
    } catch {
      /* ligne illisible */
    }
  }
  return null;
}

const pct = contexte();
const couleur = pct == null ? 0 : pct >= 80 ? 31 : pct >= 60 ? 33 : 32; // rouge, orange, vert
const ctx = pct == null ? "contexte ?" : `\x1b[${couleur}mcontexte ${pct} %\x1b[0m`;
const dossier = s.workspace?.current_dir ?? s.cwd ?? process.cwd();
const branche =
  spawnSync("git", ["branch", "--show-current"], {
    cwd: dossier,
    encoding: "utf8",
  }).stdout?.trim() ?? "";

process.stdout.write(`${modele} · ${ctx}${branche ? ` · ${branche}` : ""}`);
