// Empreintes des migrations Flyway (leçon L-22, docs/09) : une migration déjà appliquée ne se
// modifie plus, même non fusionnée ; Flyway refuserait de démarrer sur la base qui l'a jouée, et
// ses données ne seraient pas reprises. Toute correction passe par une nouvelle migration.
//
// Le registre `empreintes-migrations.json` fige l'empreinte de chaque migration. Ajouter la ligne
// d'une nouvelle migration : node scripts/outillage/empreintes-migrations.mjs --ajouter
// (--ajouter n'écrase jamais une empreinte existante).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { crc32 } from "node:zlib";

const ici = dirname(fileURLToPath(import.meta.url));
export const DOSSIER_MIGRATIONS = join(ici, "..", "..", "api/src/main/resources/db/migration");
export const REGISTRE = join(ici, "empreintes-migrations.json");

/** Empreinte de Flyway : CRC32 des lignes sans leurs fins de ligne (identique sous Windows). */
export function empreinte(contenu) {
  const lignes = contenu.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  return lignes.reduce((c, ligne) => crc32(Buffer.from(ligne, "utf8"), c), 0) | 0;
}

export function empreintesDuDossier(dossier) {
  return Object.fromEntries(
    readdirSync(dossier)
      .filter((f) => /^V\d+__.*\.sql$/.test(f))
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
      .map((f) => [f, empreinte(readFileSync(join(dossier, f), "utf8"))]),
  );
}

/** Écarts entre les migrations présentes et le registre, une phrase par écart. */
export function ecarts(presentes, registre) {
  const messages = [];
  for (const [fichier, valeur] of Object.entries(registre)) {
    if (!(fichier in presentes)) {
      messages.push(`${fichier} : migration supprimée ou renommée.`);
    } else if (presentes[fichier] !== valeur) {
      messages.push(
        `${fichier} : migration modifiée. Une migration déjà appliquée ne se modifie pas : ` +
          "écrire une nouvelle migration.",
      );
    }
  }
  for (const fichier of Object.keys(presentes)) {
    if (!(fichier in registre)) {
      messages.push(
        `${fichier} : empreinte absente. Une fois la migration écrite : ` +
          "node scripts/outillage/empreintes-migrations.mjs --ajouter",
      );
    }
  }
  return messages;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes("--ajouter")) {
    const registre = JSON.parse(readFileSync(REGISTRE, "utf8"));
    const complet = { ...empreintesDuDossier(DOSSIER_MIGRATIONS), ...registre };
    const trie = Object.fromEntries(
      Object.entries(complet).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })),
    );
    writeFileSync(REGISTRE, `${JSON.stringify(trie, null, 2)}\n`);
  }
  const messages = ecarts(
    empreintesDuDossier(DOSSIER_MIGRATIONS),
    JSON.parse(readFileSync(REGISTRE, "utf8")),
  );
  for (const message of messages) console.error(message);
  process.exit(messages.length > 0 ? 1 : 0);
}
