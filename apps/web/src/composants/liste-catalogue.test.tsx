import type { TypeDocumentDto } from "@emine/api-client";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { FicheDocument } from "./fiche-document";
import {
  filtrerCatalogue,
  filtrerParCriteres,
  parCategorie,
  TableauCatalogue,
} from "./liste-catalogue";

function document(partiel: Partial<TypeDocumentDto>): TypeDocumentDto {
  return {
    code: "PEX",
    sigle: "PEX",
    categorie: "TITRES_CPDM",
    serviceRegistre: "CPDM",
    valeursProvisoires: false,
    dureeValiditeMois: 6,
    libelleFr: "Permis d’exploitation",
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
    avisInstances: [],
    visaSecretaireGeneral: false,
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
  sigle: "EXC",
  categorie: "AUTRES",
  serviceRegistre: "DNM",
  libelleFr: "Extrait de cadastre",
  famille: { code: "ATTESTATIONS", libelle: "Attestations et copies" },
  delaiJours: 2,
  signataire: "Directeur national des Mines",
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
  it("regroupe les documents par catégorie du décret dans l'ordre reçu", () => {
    const categories = parCategorie([document({}), exc, document({ code: "PRE", sigle: "PR" })]);
    expect(categories.map((c) => c.code)).toEqual(["TITRES_CPDM", "AUTRES"]);
    expect(categories[0]?.documents.map((d) => d.code)).toEqual(["PEX", "PRE"]);
  });

  it("filtre par catégorie et par signataire ; critère absent : tous", () => {
    const docs = [document({}), exc, document({ code: "PRE", sigle: "PR" })];
    expect(filtrerParCriteres(docs, {}).map((d) => d.code)).toEqual(["PEX", "EXC", "PRE"]);
    expect(filtrerParCriteres(docs, { categorie: "AUTRES" }).map((d) => d.code)).toEqual(["EXC"]);
    expect(filtrerParCriteres(docs, { signataire: "Ministre" }).map((d) => d.code)).toEqual([
      "PEX",
      "PRE",
    ]);
    expect(filtrerParCriteres(docs, { categorie: "AUTRES", signataire: "Ministre" })).toEqual([]);
  });

  it("la liste est compacte : une ligne par document, qui ouvre sa fiche", () => {
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
        <TableauCatalogue documents={[document({}), exc]} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("table", { name: "Documents du catalogue" })).toBeInTheDocument();
    const fiches = screen.getAllByRole("link", { name: /Permis d’exploitation|Voir le détail/ });
    expect(fiches.some((l) => l.getAttribute("href") === "/catalogue/PEX")).toBe(true);
    expect(
      screen.getAllByRole("link").filter((l) => l.getAttribute("href") === "/catalogue/EXC").length,
    ).toBeGreaterThan(0);
    // Le détail (pièces, frais) est sur la fiche, pas dans la liste.
    expect(screen.queryByText("EIES")).toBeNull();
    expect(screen.getAllByText("Ministre").length).toBeGreaterThan(0);
    expect(screen.getByText("60 jours")).toBeInTheDocument();
  });
});

const ADRESSE_DEMANDE = "http://localhost:3001/api/auth/login?retour=%2Fdemandes%2Fnouvelle";

describe("fiche d'un document du catalogue", () => {
  it("affiche délai, signataire, tarifs en GNF, pièces, validité et le bouton de demande", () => {
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
        <FicheDocument document={document({})} adresseDemande={ADRESSE_DEMANDE} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("link", { name: "Demander ce document" })).toHaveAttribute(
      "href",
      ADRESSE_DEMANDE,
    );
    expect(screen.getByText("60 jours")).toBeInTheDocument();
    expect(screen.getByText("Ministre")).toBeInTheDocument();
    expect(screen.getByText("Titres miniers (CPDM)")).toBeInTheDocument();
    expect(screen.getByText("6 mois")).toBeInTheDocument();
    expect(screen.getByText(/^5\s000\s000\sGNF$/)).toBeInTheDocument();
    expect(screen.getByText("EIES")).toBeInTheDocument();
    expect(screen.queryByText("Paiement unique")).toBeNull();
    expect(screen.queryByText(/à confirmer par le Ministère/)).toBeNull();
  });

  it("signale les valeurs provisoires et la durée de validité à confirmer", () => {
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
        <FicheDocument
          document={document({ valeursProvisoires: true, dureeValiditeMois: null })}
          adresseDemande={ADRESSE_DEMANDE}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(/Pièces, délai et frais provisoires/)).toBeInTheDocument();
    expect(screen.getByText("À confirmer par le Ministère")).toBeInTheDocument();
  });

  it("une attestation affiche son paiement unique, sans frais de dossier", () => {
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
        <FicheDocument document={exc} adresseDemande={ADRESSE_DEMANDE} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Paiement unique")).toBeInTheDocument();
    expect(screen.queryByText("Frais de dossier")).toBeNull();
  });

  it("liste les avis consultés avant la décision", () => {
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
        <FicheDocument
          document={document({
            avisRequis: [{ profil: "DNM", libelle: "Direction nationale des Mines" }],
            avisInstances: [
              {
                code: "CTT",
                libelleFr: "Comité technique des titres",
                libelleEn: "",
                conforme: true,
              },
            ],
          })}
          adresseDemande={ADRESSE_DEMANDE}
        />
      </NextIntlClientProvider>,
    );
    expect(
      screen.getByRole("heading", { name: "Avis consultés avant la décision" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Direction nationale des Mines")).toBeInTheDocument();
    expect(screen.getByText("Comité technique des titres")).toBeInTheDocument();
  });
});

describe("catalogue en anglais (US-02.9)", () => {
  it("la fiche affiche les pièces traduites par l'administrateur, sinon le français", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Africa/Conakry">
        <FicheDocument
          document={document({ piecesRequisesEn: ["Feasibility study", "ESIA"] })}
          adresseDemande={ADRESSE_DEMANDE}
        />
        <FicheDocument
          document={document({ code: "CAR", piecesRequises: ["Plan de carrière"] })}
          adresseDemande={ADRESSE_DEMANDE}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Feasibility study")).toBeInTheDocument();
    expect(screen.queryByText("Étude de faisabilité")).toBeNull();
    expect(screen.getByText("Plan de carrière")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Request this document" })).toHaveLength(2);
  });
});

describe("recherche dans le catalogue (lot 7)", () => {
  const catalogue = [
    document({}),
    document({
      code: "PRE",
      sigle: "PR",
      libelleFr: "Permis de recherche",
      libelleEn: "Exploration permit",
    }),
    document({
      code: "PSI",
      sigle: "PESI",
      libelleFr: "Permis d’exploitation semi-industrielle",
    }),
  ];

  it("chaque mot, sans accents ni majuscules, dans le code, le sigle ou les noms", () => {
    expect(filtrerCatalogue(catalogue, "permis").map((d) => d.code)).toEqual(["PEX", "PRE", "PSI"]);
    expect(filtrerCatalogue(catalogue, "RECHERCHE permis").map((d) => d.code)).toEqual(["PRE"]);
    expect(filtrerCatalogue(catalogue, "exploration").map((d) => d.code)).toEqual(["PRE"]);
    expect(filtrerCatalogue(catalogue, "pesi").map((d) => d.code)).toEqual(["PSI"]);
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
