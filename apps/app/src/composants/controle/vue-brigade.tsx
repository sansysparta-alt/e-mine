import { listerMesSignalements, type SignalementDto } from "@emine/api-client";
import {
  BadgeStatut,
  Bouton,
  Carte,
  type ColonneTableau,
  type ComposantLien,
  classesChamp,
  EtatErreur,
  EtatVide,
  FiltresPastilles,
  formaterDate,
  TableauDonnees,
  tailleAutorisee,
} from "@emine/ui";
import { Flag, Search } from "@emine/ui/icones";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { presentationSignalement } from "../delivrance/presentation-signalement";
import { PaginationListe } from "../liste/pagination-liste";
import { optionsApi } from "@/serveur/donnees";
import { ScannerQr } from "./scanner-qr";
import { BoutonsExport } from "../liste/boutons-export";
import { exporterSignalements } from "@/serveur/exports";

const LienNext: ComposantLien = ({ href, children, ...props }) => (
  <Link href={href} {...props}>
    {children}
  </Link>
);

export type EtatSignalements = "en-cours" | "traites";

/**
 * Tableau de bord de la Brigade anti-fraude (lot 6-bis) : retrouver un document (numéro ou QR) et
 * suivre ses signalements, en attente du signataire ou traités. Aucune action sur un dossier.
 */
export async function VueBrigade({
  etat,
  page,
  taille,
}: {
  etat: EtatSignalements;
  page: number;
  taille?: string;
}) {
  const langue = await getLocale();
  const t = await getTranslations("controleDocuments");
  const tStatuts = await getTranslations("delivrance.signalements.statuts");
  const resultat = await listerMesSignalements(
    { etat, page, taille: tailleAutorisee(Number.parseInt(taille ?? "", 10)) },
    await optionsApi(),
  )
    .then((r) => r.data)
    .catch((e: unknown) => {
      unstable_rethrow(e);
      console.error("Tableau de bord de la Brigade : signalements indisponibles", e);
      return null;
    });
  const adresse = (e: EtatSignalements) =>
    e === "en-cours" ? "/tableau-de-bord" : `/tableau-de-bord?etat=${e}`;
  const colonnes: ColonneTableau<SignalementDto>[] = [
    {
      cle: "document",
      entete: t("colonnes.document"),
      rendu: (s) => (
        <span className="flex flex-col">
          <span className="font-semibold whitespace-nowrap text-navy tabular-nums">
            {s.numeroDocument}
          </span>
          {s.numeroDemande ? (
            <span className="text-sm whitespace-nowrap text-texte-doux tabular-nums">
              {s.numeroDemande}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      cle: "signale",
      entete: t("signalements.colonnes.signaleLe"),
      rendu: (s) => formaterDate(s.signaleLe, langue),
    },
    {
      cle: "motif",
      entete: t("signalements.colonnes.motif"),
      rendu: (s) => <span className="line-clamp-2 max-w-96">{s.motif}</span>,
    },
    {
      cle: "statut",
      entete: t("signalements.colonnes.statut"),
      rendu: (s) => {
        const p = presentationSignalement(s);
        return <BadgeStatut ton={p.ton}>{tStatuts(p.cle)}</BadgeStatut>;
      },
    },
    {
      cle: "actions",
      entete: t("colonnes.actions"),
      interactive: true,
      rendu: () => null,
      voirSiVide: t("signalements.voir"),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <Carte titre={t("rechercheCarte.titre")}>
        <form
          action="/controle-documents"
          method="get"
          role="search"
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <label className="flex grow flex-col gap-1">
            <span className="font-semibold">{t("recherche.libelle")}</span>
            <input
              name="q"
              type="search"
              required
              maxLength={100}
              placeholder={t("recherche.exemple")}
              className={classesChamp}
            />
          </label>
          <Bouton type="submit">
            <Search aria-hidden="true" className="size-4" />
            {t("recherche.bouton")}
          </Bouton>
          <ScannerQr />
        </form>
      </Carte>
      <section aria-labelledby="mes-signalements" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="mes-signalements" className="text-xl font-semibold text-navy">
            {t("signalements.titre")}
          </h2>
          <BoutonsExport
            titre={`${t("signalements.titre")} · ${t(`signalements.etats.${etat}`)}`}
            charger={exporterSignalements.bind(null, etat)}
          />
        </div>
        {!resultat ? (
          <EtatErreur
            titre={t("signalements.indisponible.titre")}
            description={t("signalements.indisponible.description")}
          />
        ) : (
          <>
            <FiltresPastilles
              libelle={t("signalements.filtres")}
              options={(["en-cours", "traites"] as const).map((e) => ({
                valeur: e,
                libelle: t(`signalements.etats.${e}`),
                href: adresse(e),
                actif: etat === e,
                nombre: e === "en-cours" ? resultat.enCours : resultat.traites,
              }))}
            />
            {resultat.total === 0 ? (
              <EtatVide
                icone={Flag}
                titre={t(`signalements.vide.${etat}`)}
                description={t("signalements.vide.description")}
              />
            ) : (
              <div className="flex flex-col gap-4">
                <TableauDonnees
                  legende={t("signalements.titre")}
                  lignes={resultat.elements}
                  cleLigne={(s) => String(s.id)}
                  Lien={LienNext}
                  lienLigne={(s) => `/controle-documents/${s.demandeId}`}
                  colonnes={colonnes}
                />
                <PaginationListe
                  chemin="/tableau-de-bord"
                  parametres={{ etat: etat === "traites" ? etat : undefined }}
                  page={resultat.page}
                  taille={resultat.taille}
                  total={resultat.total}
                  elements={{
                    un: t("signalements.element"),
                    plusieurs: t("signalements.elements"),
                  }}
                />
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
