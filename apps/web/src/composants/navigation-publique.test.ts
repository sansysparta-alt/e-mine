import { estActif } from "./navigation-publique";

describe("rubrique active du site public", () => {
  it("l'accueil n'est actif que sur la page d'accueil", () => {
    expect(estActif("/", "/")).toBe(true);
    expect(estActif("/catalogue", "/")).toBe(false);
  });

  it("une page de vérification reste dans « Vérifier un document »", () => {
    expect(estActif("/verifier/0123abcd", "/verifier")).toBe(true);
    expect(estActif("/verifier/recu/0123abcd", "/verifier")).toBe(true);
    expect(estActif("/verifiera", "/verifier")).toBe(false);
  });
});
