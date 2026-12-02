import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Dialogue } from "./composants/dialogue";
import { avecReferences } from "./references";

describe("références jamais coupées (lot 6-bis, R3)", () => {
  it("rend chaque référence insécable, sans changer le texte", () => {
    const { container } = render(
      <p>
        {avecReferences(
          "PAY-2026-000026 soldé par PAY-2026-000027 (RMB-2026-000002, OR-2026-0012)",
        )}
      </p>,
    );
    const insecables = [...container.querySelectorAll("span.whitespace-nowrap")].map(
      (s) => s.textContent,
    );
    expect(insecables).toEqual([
      "PAY-2026-000026",
      "PAY-2026-000027",
      "RMB-2026-000002",
      "OR-2026-0012",
    ]);
    expect(container.textContent).toBe(
      "PAY-2026-000026 soldé par PAY-2026-000027 (RMB-2026-000002, OR-2026-0012)",
    );
  });

  it("protège les numéros de documents à plusieurs segments et laisse le reste intact", () => {
    const { container } = render(<p>{avecReferences("Document AUT-CARR-2026-000003 délivré")}</p>);
    expect(container.querySelector("span.whitespace-nowrap")?.textContent).toBe(
      "AUT-CARR-2026-000003",
    );
    expect(avecReferences("Aucune référence ici")).toBe("Aucune référence ici");
  });

  it("protège un numéro de document dont le sigle finit par une seule lettre", () => {
    const { container } = render(<p>{avecReferences("Autorisation AEXP-A-2026-0001 délivrée")}</p>);
    expect(container.querySelector("span.whitespace-nowrap")?.textContent).toBe("AEXP-A-2026-0001");
  });

  it("s'applique au titre d'une fenêtre", () => {
    render(
      <Dialogue ouvert titre="Valider le remboursement RMB-2026-000002">
        contenu
      </Dialogue>,
    );
    expect(document.querySelector("dialog span.whitespace-nowrap")?.textContent).toBe(
      "RMB-2026-000002",
    );
  });
});
