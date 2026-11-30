import { relacherFocusApresClic } from "./navigation";

describe("focus des liens du menu (charte N3, recette du lot 6-ter)", () => {
  it("un clic à la souris rend le focus à la page", () => {
    const lien = document.createElement("a");
    lien.href = "/tableau-de-bord";
    document.body.append(lien);
    lien.focus();
    relacherFocusApresClic({ detail: 1, currentTarget: lien });
    expect(document.activeElement).not.toBe(lien);
  });

  it("au clavier (Entrée), le lien garde le focus", () => {
    const lien = document.createElement("a");
    lien.href = "/demandes";
    document.body.append(lien);
    lien.focus();
    relacherFocusApresClic({ detail: 0, currentTarget: lien });
    expect(document.activeElement).toBe(lien);
  });
});
