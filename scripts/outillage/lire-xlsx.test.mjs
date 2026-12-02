import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { lireClasseur } from "./lire-xlsx.mjs";

/** Construit une archive ZIP minimale (entrées compressées, méthode 8). */
function zip(fichiers) {
  const locaux = [];
  const centraux = [];
  let decalage = 0;
  for (const [nom, contenu] of Object.entries(fichiers)) {
    const nomOctets = Buffer.from(nom, "utf8");
    const donnees = deflateRawSync(Buffer.from(contenu, "utf8"));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(donnees.length, 18);
    local.writeUInt16LE(nomOctets.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(donnees.length, 20);
    central.writeUInt16LE(nomOctets.length, 28);
    central.writeUInt32LE(decalage, 42);
    locaux.push(local, nomOctets, donnees);
    centraux.push(central, nomOctets);
    decalage += 30 + nomOctets.length + donnees.length;
  }
  const repertoire = Buffer.concat(centraux);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(Object.keys(fichiers).length, 10);
  fin.writeUInt32LE(repertoire.length, 12);
  fin.writeUInt32LE(decalage, 16);
  return Buffer.concat([...locaux, repertoire, fin]);
}

const classeur = zip({
  "xl/workbook.xml":
    '<workbook><sheets><sheet name="Acteurs &amp; Titres" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels":
    '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>',
  "xl/sharedStrings.xml":
    '<sst><si><t>Titre fictif</t></si><si><r><t>Permis </t></r><r><t xml:space="preserve">A</t></r></si></sst>',
  "xl/worksheets/sheet1.xml":
    '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>42</v></c></row>' +
    '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" t="inlineStr"><is><t>&lt;libre&gt;</t></is></c><c r="C2"/></row></sheetData></worksheet>',
});

test("lit les feuilles, textes partagés, textes en ligne et nombres", () => {
  assert.deepEqual(lireClasseur(classeur), [
    {
      nom: "Acteurs & Titres",
      lignes: [
        ["Titre fictif", "42"],
        ["Permis A", "<libre>", ""],
      ],
    },
  ]);
});

test("refuse un fichier qui n'est pas une archive ZIP", () => {
  assert.throws(() => lireClasseur(Buffer.from("pas un classeur")), /non reconnu/);
});
