import { dateDuJour } from "@emine/ui";
import { aujourdhuiConakry } from "../gouvernance/gouvernance";
import { aujourdhuiConakry as aujourdhuiCircuit } from "../instruction/circuit-instances";
import { nomFichier } from "./boutons-export";

describe("date du jour : une seule source, celle du socle (passe de cohérence 10)", () => {
  const maintenant = new Date("2026-12-04T23:30:00Z");

  it("les trois usages locaux rendent la date du socle", () => {
    expect(aujourdhuiConakry(maintenant)).toBe(dateDuJour(maintenant));
    expect(aujourdhuiCircuit(maintenant)).toBe(dateDuJour(maintenant));
    expect(nomFichier("Demandes", maintenant)).toBe(`demandes-${dateDuJour(maintenant)}`);
  });
});
