import type { DemandeDto, TypeDocumentDto } from "@emine/api-client";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import fr from "../../../messages/fr.json";
import { DELAI_ENREGISTREMENT_MS, FormulaireDemande } from "./formulaire-demande";

const remplacer = vi.fn();
const routeur = { push: vi.fn(), replace: remplacer };
vi.mock("next/navigation", () => ({ useRouter: () => routeur }));

// La saisie est gardée dans le sessionStorage : chaque test part d'un onglet vierge.
beforeEach(() => {
  sessionStorage.clear();
  remplacer.mockReset();
});
import { cleSaisie } from "./sauvegarde-locale";
import { depuisDemande, etapeDepuisParametre, schemaBrouillon, versBrouillonDto } from "./schema";

const pex: TypeDocumentDto = {
  code: "PEX",
  sigle: "PEX",
  categorie: "TITRES_CPDM",
  serviceRegistre: "CPDM",
  valeursProvisoires: false,
  dureeValiditeMois: 6,
  avisInstances: [],
  visaSecretaireGeneral: false,
  libelleFr: "Permis d'exploitation",
  libelleEn: null,
  famille: { code: "TITRES", libelle: "Titres miniers" },
  delaiJours: 60,
  renouvelable: true,
  piecesRequises: ["Étude de faisabilité", "EIES", "Plan de restauration"],
  piecesRequisesEn: [],
  instruitParEn: null,
  instruitPar: "DNM + Inspection",
  signataire: "Ministre",
  avisRequis: [],
  tarifs: {
    fraisDossierGnf: 5_000_000,
    droitsGnf: 15_000_000,
    attestationGnf: null,
    aPayerAuDepotGnf: 5_000_000,
  },
};

function demande(partiel: Partial<DemandeDto> = {}): DemandeDto {
  return {
    id: 41,
    numero: null,
    statut: "brouillon",
    typeDocumentCode: "PEX",
    demandeur: { prenom: "Fodé", nom: "Bangoura", email: "f@x.test", organisation: "Horizon" },
    prefectureId: null,
    prefectureNom: null,
    substanceCode: null,
    substanceLibelle: null,
    superficieHa: null,
    creeLe: "2026-11-20T10:00:00Z",
    deposeLe: null,
    fraisPayes: false,
    paiementEnVerification: false,
    motifRejet: null,
    etapeDepuis: "2026-11-15T10:00:00Z",
    aTraiterParMoi: false,
    passages: 0,
    bloque: false,
    enRetard: false,
    joursRestants: null,
    procheDepassement: false,
    delaiDroits: null,
    delaiSuspendu: false,
    motifSuspension: null,
    delaiDemarre: true,
    documentRevoque: false,
    etapeCircuit: null,
    avisConformeDefavorable: false,
    parDecret: false,
    avisARendreParMoi: false,
    sigle: "PEX",
    libelleDocument: "Permis d'exploitation",
    libelleDocumentEn: null,
    avancement: null,
    ...partiel,
  };
}

function afficher(props: Partial<Parameters<typeof FormulaireDemande>[0]> = {}) {
  const enregistrer = vi.fn(async () => ({ ok: true as const, valeur: demande() }));
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      <FormulaireDemande
        demande={null}
        demandeur={{ prenom: "Fodé", nom: "Bangoura", email: "f@x.test", organisation: "Horizon" }}
        documents={[pex]}
        prefectures={[{ id: 1, region: "Conakry", nom: "Conakry" }]}
        substances={[{ code: "OR", libelleFr: "Or", libelleEn: "Gold" }]}
        enregistrer={enregistrer}
        deposer={vi.fn()}
        {...props}
      />
    </NextIntlClientProvider>,
  );
  return { enregistrer: (props.enregistrer as typeof enregistrer | undefined) ?? enregistrer };
}

describe("schéma du brouillon", () => {
  it("convertit la saisie en DTO de l'API", () => {
    expect(
      versBrouillonDto({
        typeDocumentCode: "PEX",
        prefectureId: "3",
        substanceCode: "",
        superficieHa: "125,5",
      }),
    ).toEqual({
      typeDocumentCode: "PEX",
      prefectureId: 3,
      substanceCode: null,
      superficieHa: 125.5,
    });
  });

  it("refuse une superficie négative ou à trois décimales", () => {
    const base = { typeDocumentCode: "PEX", prefectureId: "", substanceCode: "" };
    expect(schemaBrouillon.safeParse({ ...base, superficieHa: "-1" }).success).toBe(false);
    expect(schemaBrouillon.safeParse({ ...base, superficieHa: "1,234" }).success).toBe(false);
    expect(schemaBrouillon.safeParse({ ...base, superficieHa: "" }).success).toBe(true);
  });

  it("reprend un brouillon existant", () => {
    expect(depuisDemande(demande({ prefectureId: 2, superficieHa: 12.5 }))).toEqual({
      typeDocumentCode: "PEX",
      prefectureId: "2",
      substanceCode: "",
      superficieHa: "12,5",
    });
  });
});

describe("formulaire guidé", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("ouvre directement sur le document, avec délai, frais et pièces", async () => {
    afficher();
    expect(screen.getByRole("heading", { level: 2, name: "Document" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Demandeur" })).toBeNull();
    fireEvent.change(await screen.findByLabelText(/^Document demandé/), {
      target: { value: "PEX" },
    });
    expect(screen.getByText(/Délai de traitement : 60 jours/)).toBeInTheDocument();
    expect(screen.getByText(/5\s000\s000\sGNF/)).toBeInTheDocument();
    expect(screen.getByText("EIES")).toBeInTheDocument();
  });

  it("garde l'ordre du DOM égal à l'ordre visuel : brouillon puis bouton principal (WCAG 2.4.3)", async () => {
    afficher();
    await screen.findByLabelText(/^Document demandé/);
    const brouillon = screen.getByRole("button", { name: "Enregistrer le brouillon" });
    const principal = screen.getByRole("button", { name: "Enregistrer et continuer" });
    expect(brouillon.compareDocumentPosition(principal) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(brouillon.parentElement?.className).not.toMatch(/reverse/);
    expect(brouillon.parentElement?.parentElement?.className).not.toMatch(/reverse/);
  });

  it("exige un document avant d'enregistrer", async () => {
    const { enregistrer } = afficher();
    await screen.findByLabelText(/^Document demandé/);
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer et continuer" }));
    expect(await screen.findByText("Choisissez le document demandé.")).toBeInTheDocument();
    expect(enregistrer).not.toHaveBeenCalled();
  });

  it("enregistre le brouillon en quittant la section Document", async () => {
    // La section Pièces charge la liste par le relais BFF.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("[]", { status: 200 })),
    );
    const { enregistrer } = afficher({ typeInitial: "PEX" });
    fireEvent.change(await screen.findByLabelText(/Superficie/), { target: { value: "125,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer et continuer" }));
    await waitFor(() =>
      expect(enregistrer).toHaveBeenCalledWith(null, {
        typeDocumentCode: "PEX",
        prefectureId: "",
        substanceCode: "",
        superficieHa: "125,5",
      }),
    );
    // Première sauvegarde : la page du brouillon s'ouvre (navigation) directement sur les pièces.
    await waitFor(() =>
      expect(remplacer).toHaveBeenCalledWith("/demandes/41/modifier?etape=pieces"),
    );
    expect(await screen.findByText(/Brouillon enregistré à/)).toBeInTheDocument();
  });

  it("enregistre un brouillon modifié et passe à l'étape suivante en un seul clic", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("[]", { status: 200 })),
    );
    const { enregistrer } = afficher({ demande: demande() });
    fireEvent.change(screen.getByLabelText(/Superficie/), { target: { value: "12,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer et continuer" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Pièces" })).toBeInTheDocument();
    expect(enregistrer).toHaveBeenCalledTimes(1);
    expect(enregistrer).toHaveBeenCalledWith(41, expect.objectContaining({ superficieHa: "12,5" }));
  });

  it("première sauvegarde : navigation voulue vers le brouillon avec l'étape cible, jamais un retour à « Document »", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("[]", { status: 200 })),
    );
    afficher();
    fireEvent.change(await screen.findByLabelText(/^Document demandé/), {
      target: { value: "PEX" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer et continuer" }));
    await waitFor(() =>
      expect(remplacer).toHaveBeenCalledWith("/demandes/41/modifier?etape=pieces"),
    );
    // L'étape s'ouvre après le remontage voulu (page serveur), pas avant : sinon la saisie des
    // pièces serait perdue au remontage (parcours E2E).
    expect(screen.queryByRole("heading", { level: 2, name: "Pièces" })).toBeNull();
    expect(remplacer).toHaveBeenCalledTimes(1);
  });

  it("rouvre sur l'étape de l'adresse après le remontage", () => {
    afficher({ demande: demande(), etapeInitiale: etapeDepuisParametre("pieces") });
    expect(screen.getByRole("heading", { level: 2, name: "Pièces" })).toBeInTheDocument();
    expect(etapeDepuisParametre("n'importe quoi")).toBeUndefined();
    expect(etapeDepuisParametre("document")).toBeUndefined();
  });

  it("affiche l'erreur de l'API sans changer de section", async () => {
    const enregistrer = vi.fn(async () => ({
      ok: false as const,
      erreur: { code: "DEM-003", message: "Cette demande a déjà été déposée.", champs: [] },
    }));
    afficher({ demande: demande(), enregistrer });
    fireEvent.change(screen.getByLabelText(/Superficie/), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer et continuer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Cette demande a déjà été déposée.");
    expect(screen.getByRole("heading", { level: 2, name: "Document" })).toBeInTheDocument();
  });

  it("enregistre automatiquement un brouillon modifié toutes les 30 secondes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { enregistrer } = afficher({ demande: demande() });
      fireEvent.change(screen.getByLabelText(/Superficie/), { target: { value: "42" } });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(DELAI_ENREGISTREMENT_MS + 100);
      });
      await waitFor(() =>
        expect(enregistrer).toHaveBeenCalledWith(
          41,
          expect.objectContaining({ superficieHa: "42" }),
        ),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("n'enregistre rien automatiquement si rien n'a changé", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { enregistrer } = afficher({ demande: demande() });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(DELAI_ENREGISTREMENT_MS * 2);
      });
      expect(enregistrer).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("formats français (correctif D11)", () => {
  it("affiche la superficie avec virgule et deux décimales dans le récapitulatif", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("[]", { status: 200 })),
    );
    afficher({ demande: demande({ superficieHa: 125.5 }) });
    fireEvent.click(screen.getByRole("button", { name: /Récapitulatif/ }));
    expect(await screen.findByText(/^125,50\sha$/)).toBeInTheDocument();
    expect(screen.getByText(/^5\s000\s000\sGNF$/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe("saisie jamais perdue (correctif A1)", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it("garde la saisie dans l'onglet et la restaure à la réouverture", async () => {
    const premier = afficher({ demande: demande() });
    fireEvent.change(screen.getByLabelText(/Superficie/), { target: { value: "77" } });
    expect(sessionStorage.getItem(cleSaisie("f@x.test", 41))).toContain('"superficieHa":"77"');
    premier.enregistrer.mockClear();
    document.body.innerHTML = "";
    afficher({ demande: demande() });
    expect(await screen.findByText("Saisie non enregistrée restaurée.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Superficie/)).toHaveValue("77");
  });

  it("efface la copie locale une fois le brouillon enregistré", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("[]", { status: 200 })),
    );
    afficher({ demande: demande() });
    fireEvent.change(screen.getByLabelText(/Superficie/), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer et continuer" }));
    await screen.findByRole("heading", { level: 2, name: "Pièces" });
    expect(sessionStorage.getItem(cleSaisie("f@x.test", 41))).toBeNull();
  });

  it("si la session a expiré, dit que la saisie est conservée et propose de se reconnecter", async () => {
    const enregistrer = vi.fn(async () => ({
      ok: false as const,
      erreur: { code: "AUTH-001", message: "", champs: [] },
    }));
    afficher({ demande: demande(), enregistrer });
    fireEvent.change(screen.getByLabelText(/Superficie/), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer et continuer" }));
    expect(await screen.findByText("Votre session a expiré.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Se reconnecter" })).toHaveAttribute(
      "href",
      expect.stringContaining("/api/auth/login?retour="),
    );
    expect(sessionStorage.getItem(cleSaisie("f@x.test", 41))).toContain('"superficieHa":"9"');
  });
});
