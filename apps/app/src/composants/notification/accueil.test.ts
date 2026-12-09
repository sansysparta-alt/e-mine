import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import { accueilNotifications } from "./accueil";

describe("centre de notifications selon le profil (lot N1)", () => {
  it("le Responsable fiscal est conduit aux paiements à vérifier, avec des textes de paiements", () => {
    const fiscal = { interne: true, permissions: ["ENCAISSER", "VERIFIER"] };
    expect(accueilNotifications(fiscal)).toEqual({
      textes: "fiscal",
      action: { href: "/a-verifier", cle: "actionFiscal" },
    });
    expect(fr.notifications.vide.actionFiscal).toBe("Voir les paiements à vérifier");
    expect(fr.notifications.descriptionFiscal).toContain("l’écran concerné");
    expect(fr.notifications.descriptionFiscal).not.toContain("dossier");
    expect(fr.notifications.vide.descriptionFiscal).toContain("paiement");
    expect(fr.notifications.vide.descriptionFiscal).toContain("virement déclaré");
    expect(fr.notifications.resume).toContain("à faire");
    expect(en.notifications.vide.actionFiscal).toBe("View the payments to check");
  });

  it("un agent qui a une file « À traiter » y est conduit ; le demandeur n'a pas de bouton", () => {
    expect(accueilNotifications({ interne: true, permissions: ["INSTRUIRE"] }).action).toEqual({
      href: "/a-traiter",
      cle: "actionAgent",
    });
    expect(accueilNotifications({ interne: true, permissions: ["SIGNER"] }).textes).toBe("agent");
    expect(accueilNotifications({ interne: false, permissions: ["DEPOSER"] })).toEqual({
      textes: "demandeur",
      action: null,
    });
  });
});
