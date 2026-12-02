#!/usr/bin/env node
// Affiche le texte d'un classeur .xlsx (une section par feuille, cellules séparées par « | »),
// sans dépendance : sert au sous-agent relecteur-conformite à lire l'extrait du décret dans
// _client/ (lecture seule). La sortie va sur la console uniquement : ne jamais la verser au dépôt.
// Usage : node scripts/outillage/lire-xlsx.mjs <fichier.xlsx> [nom de feuille]
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

/** Lit les entrées d'une archive ZIP (méthodes 0 et 8). */
export function lireZip(octets) {
  let fin = octets.length - 22;
  while (fin >= 0 && octets.readUInt32LE(fin) !== 0x06054b50) fin--;
  if (fin < 0) throw new Error("fichier non reconnu comme .xlsx (archive ZIP)");
  const nombre = octets.readUInt16LE(fin + 10);
  let pos = octets.readUInt32LE(fin + 16);
  const entrees = new Map();
  for (let i = 0; i < nombre; i++) {
    if (octets.readUInt32LE(pos) !== 0x02014b50) throw new Error("répertoire ZIP invalide");
    const methode = octets.readUInt16LE(pos + 10);
    const tailleCompressee = octets.readUInt32LE(pos + 20);
    const longueurNom = octets.readUInt16LE(pos + 28);
    const longueurExtra = octets.readUInt16LE(pos + 30);
    const longueurCommentaire = octets.readUInt16LE(pos + 32);
    const enTeteLocal = octets.readUInt32LE(pos + 42);
    const nom = octets.toString("utf8", pos + 46, pos + 46 + longueurNom);
    const debut =
      enTeteLocal +
      30 +
      octets.readUInt16LE(enTeteLocal + 26) +
      octets.readUInt16LE(enTeteLocal + 28);
    const brut = octets.subarray(debut, debut + tailleCompressee);
    entrees.set(nom, () => (methode === 8 ? inflateRawSync(brut) : brut).toString("utf8"));
    pos += 46 + longueurNom + longueurExtra + longueurCommentaire;
  }
  return entrees;
}

const decoder = (texte) =>
  texte
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");

const textes = (xml) =>
  [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decoder(m[1])).join("");

/** Renvoie [{ nom, lignes: string[][] }] pour chaque feuille du classeur. */
export function lireClasseur(octets) {
  const zip = lireZip(octets);
  const lire = (nom) => (zip.has(nom) ? zip.get(nom)() : "");
  const partages = [...lire("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    textes(m[1]),
  );
  const cibles = new Map(
    [...lire("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)].map((m) => [
      /Id="([^"]+)"/.exec(m[0])?.[1],
      /Target="([^"]+)"/.exec(m[0])?.[1]?.replace(/^\/?(xl\/)?/, "xl/"),
    ]),
  );
  return [...lire("xl/workbook.xml").matchAll(/<sheet\b[^>]*>/g)].map((m) => {
    const nom = decoder(/name="([^"]*)"/.exec(m[0])?.[1] ?? "");
    const xml = lire(cibles.get(/r:id="([^"]+)"/.exec(m[0])?.[1]) ?? "");
    const lignes = [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((ligne) =>
      [...ligne[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(
        ([, attributs, contenu = ""]) => {
          const type = /\bt="([^"]+)"/.exec(attributs)?.[1];
          const valeur = /<v>([\s\S]*?)<\/v>/.exec(contenu)?.[1];
          if (type === "s") return partages[Number(valeur)] ?? "";
          if (type === "inlineStr") return textes(contenu);
          return valeur === undefined ? "" : decoder(valeur);
        },
      ),
    );
    return { nom, lignes };
  });
}

if (
  import.meta.url ===
  `file://${process.argv[1]?.replace(/\\/g, "/").replace(/^(?=[A-Za-z]:)/, "/")}`
) {
  const [fichier, feuille] = process.argv.slice(2);
  if (!fichier) {
    console.error("Usage : node scripts/outillage/lire-xlsx.mjs <fichier.xlsx> [nom de feuille]");
    process.exit(2);
  }
  for (const { nom, lignes } of lireClasseur(readFileSync(fichier))) {
    if (feuille && nom !== feuille) continue;
    console.log(`## Feuille : ${nom}`);
    for (const ligne of lignes) if (ligne.some((c) => c.trim())) console.log(ligne.join(" | "));
    console.log("");
  }
}
