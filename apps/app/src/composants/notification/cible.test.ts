import { describe, expect, it } from "vitest";
import { ECRANS } from "@/navigation/config";
import { cheminAutorise } from "@/navigation/acces";
import { cheminInterne, cibleNotification } from "./cible";

describe("écran ouvert par une notification (lot 6-bis, P1.2)", () => {
  it("le Responsable fiscal ouvre les remboursements du statut annoncé, qu'il peut consulter", () => {
    const fiscal = { interne: true, permissions: ["ENCAISSER", "VERIFIER"] };
    const valide = cibleNotification({ modele: "REMBOURSEMENT_VALIDE", demandeId: 19 });
    expect(valide).toBe("/remboursements?statut=valide");
    expect(cibleNotification({ modele: "REMBOURSEMENT_REFUSE", demandeId: 19 })).toBe(
      "/remboursements?statut=refuse",
    );
    expect(cheminAutorise("/remboursements", fiscal, ECRANS)).toBe(true);
    // Lot N1 (V66) : un paiement passé « à vérifier » ouvre l'écran où se prend la décision.
    expect(cibleNotification({ modele: "PAIEMENT_A_CONTROLER", demandeId: 19 })).toBe(
      "/a-verifier",
    );
    expect(cheminAutorise("/a-verifier", fiscal, ECRANS)).toBe(true);
    // Lot N1 (V67) : récapitulatif d'un relevé (sans dossier) et complément échu, même écran.
    expect(cibleNotification({ modele: "RELEVE_A_DECIDER", demandeId: null })).toBe("/a-verifier");
    expect(cibleNotification({ modele: "COMPLEMENT_ECHU", demandeId: 19 })).toBe("/a-verifier");
    // US-07.9 (V71) : virements déclarés à rapprocher, l'import du relevé.
    expect(cibleNotification({ modele: "VIREMENTS_A_RAPPROCHER", demandeId: null })).toBe(
      "/releves",
    );
    expect(cheminAutorise("/releves", fiscal, ECRANS)).toBe(true);
    // Le Ministre, informé d'un dépôt, ouvre le dossier.
    expect(cibleNotification({ modele: "NOUVELLE_DEMANDE", demandeId: 9 })).toBe("/demandes/9");
    const ministre = { interne: true, permissions: ["SIGNER", "VALIDER_CATALOGUE"] };
    expect(cheminAutorise("/demandes/9", ministre, ECRANS)).toBe(true);
    // Le centre de notifications et l'ouverture sont ouverts aux agents (cause de la recette).
    expect(cheminAutorise("/notifications/104/ouvrir", fiscal, ECRANS)).toBe(true);
  });

  it("un événement de dossier ouvre la demande ; sans dossier, le centre de notifications", () => {
    expect(cibleNotification({ modele: "DEMANDE_DEPOSEE", demandeId: 9 })).toBe("/demandes/9");
    expect(cibleNotification({ modele: "PAIEMENT_CONFIRME", demandeId: null })).toBe(
      "/notifications",
    );
  });

  it("un agent prévenu d'un passage de main ouvre le dossier (US-07.8)", () => {
    for (const modele of ["DOSSIER_AU_PARAPHEUR", "DOSSIER_TRANSMIS", "DOSSIER_RENVOYE"]) {
      expect(cibleNotification({ modele, demandeId: 31 })).toBe("/demandes/31");
    }
    const sg = { interne: true, permissions: ["VISER"] };
    expect(cheminAutorise("/notifications/7/ouvrir", sg, ECRANS)).toBe(true);
  });

  it("l'investisseur ouvre « Mon organisation », la CPDM la fiche à vérifier (US-01.10)", () => {
    for (const modele of ["ORGANISATION_VERIFIEE", "ORGANISATION_REFUSEE"]) {
      expect(cibleNotification({ modele, demandeId: null, organisationId: 7 })).toBe(
        "/organisation",
      );
    }
    expect(
      cibleNotification({ modele: "ORGANISATION_A_VERIFIER", demandeId: null, organisationId: 7 }),
    ).toBe("/organisations/7");
    // Sans organisation connue, le centre de notifications plutôt qu'une adresse cassée.
    expect(cibleNotification({ modele: "ORGANISATION_A_VERIFIER", demandeId: null })).toBe(
      "/notifications",
    );
    const guichet = { interne: true, permissions: ["INSTRUIRE"], code: "GUICHET" };
    expect(cheminAutorise("/organisations/7", guichet, ECRANS)).toBe(true);
    expect(
      cheminAutorise("/organisation", { interne: false, permissions: ["DEPOSER"] }, ECRANS),
    ).toBe(true);
  });

  it("n'accepte qu'un chemin de l'application pour la redirection", () => {
    expect(cheminInterne("/remboursements?statut=valide")).toBe("/remboursements?statut=valide");
    expect(cheminInterne("//pirate.test")).toBeNull();
    expect(cheminInterne("/\\pirate.test")).toBeNull();
    expect(cheminInterne("/demandes/9\n")).toBeNull();
    expect(cheminInterne("https://pirate.test")).toBeNull();
    expect(cheminInterne(null)).toBeNull();
  });
});
