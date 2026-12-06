import type { OrganisationDto } from "@emine/api-client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import fr from "../../../messages/fr.json";
import { DecisionOrganisation } from "./decision-organisation";
import { FormulaireOrganisation, saisieInitiale } from "./formulaire-organisation";
import {
  controlerOrganisation,
  lirePart,
  partGuineenne,
  totalParts,
  versDeclaration,
} from "./schema";
import { PiecesOrganisation } from "./pieces-organisation";
import { presentationStatutOrganisation } from "./statut";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const enveloppe = (ui: React.ReactNode) => (
  <NextIntlClientProvider locale="fr" messages={fr}>
    {ui}
  </NextIntlClientProvider>
);

const valide = {
  raisonSociale: "Société Test SA",
  nif: "NIF-12345678",
  rccm: "GN.TST.2020.B.1",
  adresse: "Kaloum, Conakry",
  telephone: "+224 620 00 00 00",
  email: "contact@societe.test",
  capital: "100 000 000",
  dirigeants: [{ nom: "Awa Camara", fonction: "Directrice générale" }],
  actionnaires: [
    { nom: "Awa Camara", nationalite: "GN", part: "60" },
    { nom: "Fonds Test", nationalite: "FR", part: "40" },
  ],
};

describe("contrôle de la déclaration d'organisation (US-01.9)", () => {
  it("accepte une déclaration complète et la met en forme pour l'API", () => {
    expect(controlerOrganisation(valide)).toEqual({});
    const d = versDeclaration(valide);
    expect(d.capitalSocial).toBe(100_000_000);
    expect(d.telephone).toBe("+224620000000");
    expect(d.actionnaires[0]?.partPourcent).toBe(60);
  });

  it("refuse NIF et RCCM hors bornes, téléphone non guinéen, capital absent", () => {
    const e = controlerOrganisation({
      ...valide,
      nif: "123",
      rccm: "x",
      telephone: "0620000000",
      capital: "",
    });
    expect(Object.keys(e).sort()).toEqual(["capital", "nif", "rccm", "telephone"]);
  });

  it("calcule le total et la part guinéenne, refuse plus de 100 %", () => {
    expect(totalParts(valide.actionnaires)).toBe(100);
    expect(partGuineenne(valide.actionnaires)).toBe(60);
    expect(lirePart("12,5")).toBe(12.5);
    expect(lirePart("abc")).toBeNull();
    const e = controlerOrganisation({
      ...valide,
      actionnaires: [{ nom: "A B", nationalite: "GN", part: "70" }, ...valide.actionnaires],
    });
    expect(e["actionnaires"]).toBe("total");
  });
});

describe("statut d'une organisation", () => {
  it("orange pour la CPDM (à vérifier), bleu pour l'investisseur", () => {
    expect(presentationStatutOrganisation("a_verifier", true).ton).toBe("avertissement");
    expect(presentationStatutOrganisation("a_verifier", false).ton).toBe("info");
    expect(presentationStatutOrganisation("verifiee", false).ton).toBe("succes");
    expect(presentationStatutOrganisation("refusee", false).ton).toBe("avertissement");
  });
});

const organisation: OrganisationDto = {
  id: 7,
  raisonSociale: "Société Test SA",
  nif: "NIF-12345678",
  rccm: "GN.TST.2020.B.1",
  adresse: "Kaloum",
  telephone: null,
  email: null,
  capitalSocial: 5_000_000,
  statutVerification: "a_verifier",
  verifieeLe: null,
  motifRefus: null,
  dirigeants: [{ nom: "Awa Camara", fonction: "DG" }],
  actionnaires: [{ nom: "Awa Camara", nationalite: "GN", partPourcent: 100 }],
  totalPartsPourcent: 100,
  partGuineennePourcent: 100,
  pieces: [],
};

describe("FormulaireOrganisation", () => {
  it("signale les champs invalides sous le champ, sans appeler l'API", () => {
    const declarer = vi.fn();
    render(enveloppe(<FormulaireOrganisation organisation={null} declarer={declarer} />));
    fireEvent.click(screen.getByRole("button", { name: "Déclarer mon organisation" }));
    expect(screen.getByLabelText("NIF *")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/Le NIF compte 8 à 20 caractères/)).toBeInTheDocument();
    expect(declarer).not.toHaveBeenCalled();
  });

  it("envoie la saisie corrigée puis confirme l'enregistrement", async () => {
    const declarer = vi.fn().mockResolvedValue({ ok: true, valeur: organisation });
    render(enveloppe(<FormulaireOrganisation organisation={organisation} declarer={declarer} />));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer les modifications" }));
    await waitFor(() => expect(declarer).toHaveBeenCalledTimes(1));
    expect(declarer.mock.calls[0]?.[0].capitalSocial).toBe(5_000_000);
    expect(await screen.findByText("Organisation enregistrée")).toBeInTheDocument();
  });

  it("préremplit le capital avec des espaces", () => {
    expect(saisieInitiale(organisation).capital).toMatch(/^5\s000\s000$/);
  });
});

describe("DecisionOrganisation", () => {
  it("exige un motif d'au moins 10 caractères pour refuser", async () => {
    const decider = vi.fn().mockResolvedValue({ ok: true, valeur: null });
    render(
      enveloppe(<DecisionOrganisation id={7} raisonSociale="Société Test SA" decider={decider} />),
    );
    fireEvent.click(screen.getByRole("button", { name: "Refuser l’organisation" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmer le refus" }));
    expect(decider).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Motif du refus/), {
      target: { value: "Statuts illisibles, merci de les renvoyer." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmer le refus" }));
    await waitFor(() =>
      expect(decider).toHaveBeenCalledWith(7, false, expect.stringContaining("Statuts")),
    );
  });

  it("vérifie sans motif", async () => {
    const decider = vi.fn().mockResolvedValue({ ok: true, valeur: null });
    render(
      enveloppe(<DecisionOrganisation id={7} raisonSociale="Société Test SA" decider={decider} />),
    );
    fireEvent.click(screen.getByRole("button", { name: "Vérifier l’organisation" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmer la vérification" }));
    await waitFor(() => expect(decider).toHaveBeenCalledWith(7, true, ""));
  });
});

describe("PiecesOrganisation (composant de pièces des demandes)", () => {
  const avecPiece: OrganisationDto = {
    ...organisation,
    pieces: [
      {
        id: 3,
        typePiece: "statuts",
        nomFichier: "statuts.pdf",
        typeMime: "application/pdf",
        tailleOctets: 2048,
        deposeLe: "2026-12-01T10:00:00Z",
      },
    ],
  };
  const montrer = (modifiable: boolean) =>
    render(enveloppe(<PiecesOrganisation organisation={avecPiece} modifiable={modifiable} />));

  it("l'investisseur consulte, remplace et retire une pièce ; les autres types restent à joindre", () => {
    montrer(true);
    expect(screen.getAllByText("statuts.pdf").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Voir/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retirer/ })).toBeInTheDocument();
    expect(screen.getByText("Extrait du RCCM")).toBeInTheDocument();
    expect(screen.getByText("Obligatoire")).toBeInTheDocument(); // extrait RCCM à joindre
    expect(screen.getByText("Fournie")).toBeInTheDocument(); // statuts joints
    expect(screen.getByText("Obligatoire pour le PESI")).toBeInTheDocument();
    expect(screen.queryByText("Facultative")).not.toBeInTheDocument();
    expect(screen.queryByText("Autre pièce")).not.toBeInTheDocument();
  });

  it("la CPDM consulte seulement : ni ajout, ni retrait", () => {
    montrer(false);
    expect(screen.getByRole("button", { name: /Voir/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Retirer/ })).not.toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it("retirer une pièce déjà retirée (double envoi) n'affiche aucune erreur et n'envoie qu'une requête à la fois", async () => {
    const appels: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (adresse: string, options?: RequestInit) => {
        appels.push(`${options?.method ?? "GET"} ${adresse}`);
        return new Response(JSON.stringify({ code: "DOC-003" }), { status: 404 });
      }),
    );
    montrer(true);
    const bouton = screen.getByRole("button", { name: /Retirer/ });
    fireEvent.click(bouton);
    fireEvent.click(bouton);
    expect(await screen.findByText(/retirée/)).toBeInTheDocument();
    expect(screen.queryByText(/introuvable/)).not.toBeInTheDocument();
    expect(appels).toEqual(["DELETE /api/organisations/mon/pieces/3"]);
    vi.unstubAllGlobals();
  });
});
