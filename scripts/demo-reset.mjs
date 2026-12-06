#!/usr/bin/env node
// Remise à l'état de départ de la BASE DE DÉMONSTRATION « emine_demo » (jamais la base « emine »).
//   pnpm db:demo:reset              recrée la base vide (DROP/CREATE de la seule base de démo)
//   pnpm db:demo:reset -- --oui     idem sans question (scripts, CI)
//   pnpm db:demo:reset -- --charger recharge db/seed puis db/demo (après la migration par l'API)
// Déroulé complet et variables : docs/11-parcours-demo.md, section « Remise à l'état de départ ».
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Base de démo par défaut ; DEMO_DB peut en désigner une autre, à condition de finir par « _demo ». */
export const BASE_DEMO = "emine_demo";

/** Le garde-fou : seul un nom se terminant par « _demo » (et jamais « emine ») est accepté. */
export function baseAutorisee(nom) {
  if (typeof nom !== "string" || !/^[a-z][a-z0-9_]*_demo$/.test(nom)) {
    throw new Error(
      `Refus : « ${nom ?? ""} » n'est pas une base de démonstration. ` +
        `Seule une base dont le nom finit par « _demo » (par défaut ${BASE_DEMO}) peut être remise à zéro ; ` +
        `la base « emine » n'est jamais touchée par ce script.`,
    );
  }
  return nom;
}

/** Base visée : DEMO_DB si définie, sinon emine_demo ; toujours contrôlée. */
export function baseVisee(env = process.env) {
  return baseAutorisee(env.DEMO_DB ?? BASE_DEMO);
}

/** Vrai seulement si l'agent a tapé exactement le nom de la base (ou passé --oui). */
export function confirmationValide(reponse, base, oui = false) {
  return oui === true || (typeof reponse === "string" && reponse.trim() === base);
}

/** Remplace le nom de la base dans l'amorçage db/bootstrap/02-base.sql (lu, jamais modifié). */
export function amorcagePour(base, sqlBootstrap) {
  const cible = "ALTER DATABASE emine OWNER";
  if (!sqlBootstrap.includes(cible)) {
    throw new Error(
      `Refus : « ${cible} » est introuvable dans db/bootstrap/02-base.sql, amorçage annulé.`,
    );
  }
  return sqlBootstrap.replace(cible, `ALTER DATABASE ${base} OWNER`);
}

function psql(base, sql) {
  const r = spawnSync(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "postgres",
      "psql",
      "-q",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "postgres",
      "-d",
      base,
    ],
    { cwd: racine, input: sql, stdio: ["pipe", "inherit", "inherit"] },
  );
  if (r.status !== 0) {
    console.error("Échec : la base PostgreSQL est-elle démarrée (pnpm infra:up) ?");
    process.exit(r.status ?? 1);
  }
}

async function principal() {
  const args = process.argv.slice(2);
  let base;
  try {
    base = baseVisee();
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }

  if (args.includes("--charger")) {
    for (const dossier of ["seed", "demo"]) {
      const r = spawnSync(process.execPath, [join(racine, "scripts", "db-seed.mjs"), dossier], {
        cwd: racine,
        env: { ...process.env, SEED_DB: base },
        stdio: "inherit",
      });
      if (r.status !== 0) process.exit(r.status ?? 1);
    }
    console.log(`Base ${base} chargée : personas, organisations et activité de démonstration.`);
    return;
  }

  const oui = args.includes("--oui");
  let reponse = "";
  if (!oui) {
    const lecteur = createInterface({ input: process.stdin, output: process.stdout });
    reponse = await lecteur.question(
      `La base « ${base} » va être SUPPRIMÉE puis recréée vide.\nPour confirmer, tapez son nom : `,
    );
    lecteur.close();
  }
  if (!confirmationValide(reponse, base, oui)) {
    console.error("Confirmation absente ou différente du nom de la base : rien n'a été fait.");
    process.exit(3);
  }

  psql(
    "postgres",
    `DROP DATABASE IF EXISTS ${base} WITH (FORCE);\nCREATE DATABASE ${base} OWNER emine_owner;\n`,
  );
  const bootstrap = readFileSync(join(racine, "db", "bootstrap", "02-base.sql"), "utf8");
  psql(base, amorcagePour(base, bootstrap));
  console.log(
    `Base ${base} recréée (rôles et extensions conservés, schéma vide).\n` +
      `Suite : démarrer l'API avec DB_URL=jdbc:postgresql://localhost:5432/${base} (Flyway applique les migrations),\n` +
      `l'arrêter, puis lancer : pnpm db:demo:reset -- --charger`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await principal();
}
