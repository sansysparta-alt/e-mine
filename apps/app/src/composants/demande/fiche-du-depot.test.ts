import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * US-02.2 : la fiche d'une demande déposée (pièces, délai, signataire, avis) est celle de son
 * dépôt. La page lit `lireFicheDemande`, jamais le catalogue du jour, qui ferait afficher « pièce
 * fournie » pour une pièce ajoutée au catalogue après le dépôt.
 */
describe("fiche d'une demande déposée", () => {
  const page = readFileSync(join(process.cwd(), "src/app/(espace)/demandes/[id]/page.tsx"), "utf8");

  it("est lue sur la demande, jamais dans le catalogue du jour", () => {
    expect(page).toContain("lireFicheDemande(Number(id)");
    expect(page).not.toMatch(/chargerReferentiels|listerTypesDocuments|lireTypeDocument/);
  });
});
