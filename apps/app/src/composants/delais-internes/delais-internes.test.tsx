import type { AgentDelaisInternesDto, DelaiInterneFicheDto } from "@emine/api-client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import fr from "../../../messages/fr.json";
import { DelaisInternes } from "./delais-internes";
import { DroitDelaisCpdm } from "./droit-delais-cpdm";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));

function afficher(enfant: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      {enfant}
    </NextIntlClientProvider>,
  );
}

const fiche: DelaiInterneFicheDto = {
  code: "PRE",
  libelleFr: "Permis de recherche",
  libelleEn: "Exploration permit",
  delaiLegalJours: 30,
  dnmJours: 20,
  cpdmJours: null,
};

const MOTIF = "Réglage décidé avec le service";

describe("délais internes (V60, L7-Q7)", () => {
  it("n'offre « Régler » qu'au service dont l'utilisateur a le droit", () => {
    afficher(
      <DelaisInternes fiches={[fiche]} peutReglerDnm={false} peutReglerCpdm regler={vi.fn()} />,
    );
    expect(screen.getByText("Délai légal : 30 jours", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("20 jours")).toBeInTheDocument();
    expect(screen.getByText("Non réglé")).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Guichet unique/ })).toBeInTheDocument();
  });

  it("refuse une somme au-dessus du délai légal avant tout envoi", () => {
    const regler = vi.fn();
    afficher(
      <DelaisInternes fiches={[fiche]} peutReglerDnm={false} peutReglerCpdm regler={regler} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Guichet unique/ }));
    // Il reste 10 jours (30 - 20 de la DNM).
    fireEvent.change(screen.getByLabelText("Délai interne (jours)"), { target: { value: "11" } });
    fireEvent.change(screen.getByLabelText(/Motif du réglage/), { target: { value: MOTIF } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le délai" }));
    expect(screen.getByText("Saisissez un nombre de jours entre 1 et 10.")).toBeInTheDocument();
    expect(regler).not.toHaveBeenCalled();
  });

  it("envoie le réglage de la CPDM avec son motif", async () => {
    const regler = vi.fn().mockResolvedValue({ ok: true, valeur: null });
    afficher(
      <DelaisInternes fiches={[fiche]} peutReglerDnm={false} peutReglerCpdm regler={regler} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Guichet unique/ }));
    fireEvent.change(screen.getByLabelText("Délai interne (jours)"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText(/Motif du réglage/), { target: { value: MOTIF } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le délai" }));
    await waitFor(() =>
      expect(regler).toHaveBeenCalledWith({
        codeFiche: "PRE",
        service: "CPDM",
        jours: 10,
        motif: MOTIF,
      }),
    );
    expect(await screen.findByText(/Délai enregistré/)).toBeInTheDocument();
  });
});

const agent: AgentDelaisInternesDto = {
  id: 7,
  nom: "Camara",
  prenom: "Aïcha",
  peutRegler: false,
  attribueLe: null,
  motif: null,
};

describe("droit de régler les délais de la CPDM", () => {
  it("donne l'habilitation à l'agent désigné, avec un motif", async () => {
    const changer = vi.fn().mockResolvedValue({ ok: true, valeur: null });
    afficher(<DroitDelaisCpdm agents={[agent]} changer={changer} />);
    expect(screen.getByText("Aucune habilitation")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Donner l’habilitation à Aïcha Camara/ }));
    fireEvent.click(screen.getByRole("button", { name: "Donner" }));
    expect(changer).not.toHaveBeenCalled(); // motif obligatoire
    fireEvent.change(screen.getByLabelText(/Motif/), { target: { value: MOTIF } });
    fireEvent.click(screen.getByRole("button", { name: "Donner" }));
    await waitFor(() => expect(changer).toHaveBeenCalledWith(7, true, MOTIF));
  });

  it("retire l'habilitation d'un agent qui l'a", async () => {
    const changer = vi.fn().mockResolvedValue({ ok: true, valeur: null });
    afficher(
      <DroitDelaisCpdm
        agents={[{ ...agent, peutRegler: true, attribueLe: "2026-12-01T09:00:00Z" }]}
        changer={changer}
      />,
    );
    expect(screen.getByText(/Habilitation donnée le/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retirer l’habilitation à Aïcha Camara/ }));
    fireEvent.change(screen.getByLabelText(/Motif/), { target: { value: MOTIF } });
    fireEvent.click(screen.getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(changer).toHaveBeenCalledWith(7, false, MOTIF));
  });
});
