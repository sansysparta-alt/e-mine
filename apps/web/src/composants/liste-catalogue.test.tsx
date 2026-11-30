import type { TypeDocumentDto } from "@emine/api-client";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { filtrerCatalogue, ListeCatalogue, parFamille } from "./liste-catalogue";

function document(partiel: Partial<TypeDocumentDto>): TypeDocumentDto {
  return {
    code: "PEX",
    libelleFr: "Permis d'exploitation",
    libelleEn: null,
    famille: { code: "TITRES", libelle: "Titres miniers" },
    delaiJours: 60,
    renouvelable: true,
    piecesRequises: ["Étude de faisabilité", "EIES"],
    instruitPar: "DNM + Inspection",
    piecesRequisesEn: [],
    instruitParEn: null,
    signataire: "Ministre",
    avisRequis: [],
    tarifs: {
      fraisDossierGnf: 5_000_000,
      droitsGnf: 15_000_000,
      attestationGnf: null,
      aPayerAuDepotGnf: 5_000_000,
    },
    ...partiel,
  };
}

const exc = document({
  code: "EXC",
  libelleFr: "Extrait de cadastre",
  famille: { code: "ATTESTATIONS", libelle: "Attestations et copies" },
  delaiJours: 2,
  signataire: "Directeur national",
  avisRequis: [],
  piecesRequises: ["Référence de la zone"],
  tarifs: {
    fraisDossierGnf: null,
    droitsGnf: null,
    attestationGnf: 200_000,
    aPayerAuDepotGnf: 200_000,
  },
});

describe("catalogue public", () => {
  it("regroupe les documents par famille dans l'ordre reçu", () => {
    const familles = parFamille([document({}), exc, document({ code: "PRC" })]);
    expect(familles.map((f) => f.code)).toEqual(["TITRES", "ATTESTATIONS"]);
    expect(familles[0]?.documents.map((d) => d.code)).toEqual(["PEX", "PRC"]);
  });

  it("affiche délai, signataire, tarifs en GNF et pièces requises", () => {
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
        <ListeCatalogue documents={[document({}), exc]} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Titres miniers" })).toBeInTheDocument();
    const pex = screen.getByRole("heading", { level: 3, name: /Permis d'exploitation/ })
      .parentElement as HTMLElement;
    expect(within(pex).getByText("60 jours")).toBeInTheDocument();
    expect(within(pex).getByText("Ministre")).toBeInTheDocument();
    expect(within(pex).getByText(/^5\s000\s000\sGNF$/)).toBeInTheDocument();
    expect(within(pex).getByText("EIES")).toBeInTheDocument();
    expect(within(pex).queryByText("Paiement unique")).not.toBeInTheDocument();
    const attestation = screen.getByRole("heading", { level: 3, name: /Extrait de cadastre/ })
      .parentElement as HTMLElement;
    expect(within(attestation).getByText("Paiement unique")).toBeInTheDocument();
    expect(within(attestation).queryByText("Frais de dossier")).not.toBeInTheDocument();
  });
});

describe("catalogue en anglais (US-02.9)", () => {
  it("affiche les pièces traduites par l'administrateur, sinon le français", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Africa/Conakry">
        <ListeCatalogue
          documents={[
            document({ piecesRequisesEn: ["Feasibility study", "ESIA"] }),
            document({ code: "CAR", piecesRequises: ["Plan de carrière"] }),
          ]}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Feasibility study")).toBeInTheDocument();
    expect(screen.queryByText("Étude de faisabilité")).toBeNull();
    expect(screen.getByText("Plan de carrière")).toBeInTheDocument();
  });
});

describe("recherche dans le catalogue (lot 7)", () => {
  const catalogue = [
    document({}),
    document({ code: "PRE", libelleFr: "Permis de recherche", libelleEn: "Exploration permit" }),
    document({
      code: "AGR",
      libelleFr: "Agrément de bureau d’études",
      famille: { code: "AGREMENTS", libelle: "Agréments" },
    }),
  ];

  it("chaque mot, sans accents ni majuscules, dans le code, les noms ou la famille", () => {
    expect(filtrerCatalogue(catalogue, "permis").map((d) => d.code)).toEqual(["PEX", "PRE"]);
    expect(filtrerCatalogue(catalogue, "RECHERCHE permis").map((d) => d.code)).toEqual(["PRE"]);
    expect(filtrerCatalogue(catalogue, "exploration").map((d) => d.code)).toEqual(["PRE"]);
    expect(filtrerCatalogue(catalogue, "agrements").map((d) => d.code)).toEqual(["AGR"]);
    expect(filtrerCatalogue(catalogue, "pex").map((d) => d.code)).toEqual(["PEX"]);
  });

  it("recherche vide : tout le catalogue ; rien trouvé : liste vide", () => {
    expect(filtrerCatalogue(catalogue, "  ")).toHaveLength(3);
    expect(filtrerCatalogue(catalogue, undefined)).toHaveLength(3);
    expect(filtrerCatalogue(catalogue, "tracteur")).toEqual([]);
  });
});

describe("pages de texte : adresse électronique cliquable (lot 7)", () => {
  it("l'adresse devient un lien mailto, trait d'union insécable remis en « - »", async () => {
    const { avecCourriels } = await import("./page-texte");
    render(<p>{avecCourriels("Écrivez à assistance@e‑mine.test : réponse rapide.")}</p>);
    const lien = screen.getByRole("link", { name: "assistance@e‑mine.test" });
    expect(lien).toHaveAttribute("href", "mailto:assistance@e-mine.test");
    expect(screen.getByText(/réponse rapide/)).toBeInTheDocument();
  });
});
