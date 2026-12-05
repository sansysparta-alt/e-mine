// Migrations périmées dans `api/target` (leçon L-32, docs/09) : Maven ne nettoie pas `target`. Après
// un changement de branche, des migrations d'une autre branche y restent, sont jouées par les tests
// du back (base Testcontainers) et les font échouer (ou, pire, passer) sans rapport avec le code.
//
// Ce contrôle précède le back dans `pnpm verifier:complet` : il échoue, en nommant les fichiers,
// quand `target/classes/db/migration` contient une migration absente des sources. Il ne supprime
// rien : `./mvnw -pl api clean` (infra et `pnpm dev` arrêtés) règle le cas.
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ici = dirname(fileURLToPath(import.meta.url));
export const DOSSIER_SOURCES = join(ici, "..", "..", "api/src/main/resources/db/migration");
export const DOSSIER_COMPILE = join(ici, "..", "..", "api/target/classes/db/migration");

/** Migrations compilées qui n'existent plus dans les sources, triées par nom. */
export function perimees(compilees, sources) {
  const connues = new Set(sources);
  return compilees.filter((f) => !connues.has(f)).sort();
}

function lister(dossier) {
  return existsSync(dossier) ? readdirSync(dossier).filter((f) => f.endsWith(".sql")) : [];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const trouvees = perimees(lister(DOSSIER_COMPILE), lister(DOSSIER_SOURCES));
  if (trouvees.length > 0) {
    console.error(
      `Migrations périmées dans api/target (restes d'une autre branche) :\n  ${trouvees.join("\n  ")}\n` +
        "Les tests du back les joueraient. Les retirer : ./mvnw -pl api clean (infra et pnpm dev arrêtés).",
    );
    process.exit(1);
  }
  console.log("api/target : aucune migration périmée.");
}
