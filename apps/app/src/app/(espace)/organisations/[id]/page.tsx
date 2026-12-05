import { ErreurApi, lireOrganisation } from "@emine/api-client";
import { Alerte, BadgeStatut, Carte, EnTetePage, formaterDate } from "@emine/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { FilArianeApp } from "@/composants/fil-ariane-app";
import { DecisionOrganisation } from "@/composants/organisation/decision-organisation";
import { FicheOrganisation } from "@/composants/organisation/fiche-organisation";
import { PiecesOrganisation } from "@/composants/organisation/pieces-organisation";
import { presentationStatutOrganisation } from "@/composants/organisation/statut";
import { TraductionsClient } from "@/i18n/traductions-client";
import { deciderOrganisation } from "@/serveur/actions-organisation";
import { appelPage, chargerMoi, optionsApi } from "@/serveur/donnees";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("organisation.liste");
  return { title: t("titreDossier") };
}

/**
 * Dossier d'une organisation (US-01.9) : ce que l'investisseur a déclaré et ses pièces ; la CPDM la
 * vérifie, ou la refuse avec un motif. Les pièces se consultent avant de décider.
 */
export default async function DossierOrganisation(props: Props) {
  return (
    <TraductionsClient espaces={["demande", "instruction", "organisation", "visualiseur"]}>
      <ContenuDossier {...props} />
    </TraductionsClient>
  );
}

async function ContenuDossier({ params }: Props) {
  const langue = await getLocale();
  const { id: brut } = await params;
  if (!/^\d{1,18}$/.test(brut)) notFound();
  const id = Number(brut);
  const moi = await chargerMoi();
  if (!moi.interne || moi.profil.code !== "GUICHET") notFound();
  const t = await getTranslations("organisation");
  let o;
  try {
    o = (
      await appelPage(`/organisations/${id}`, async () => lireOrganisation(id, await optionsApi()))
    ).data;
  } catch (e) {
    if (e instanceof ErreurApi && e.code === "SYS-002") notFound();
    throw e;
  }
  const p = presentationStatutOrganisation(o.statutVerification, true);

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <EnTetePage
        retour={<FilArianeApp rubrique="organisationsAVerifier" courante={o.raisonSociale} />}
        titre={o.raisonSociale}
        description={
          o.statutVerification === "verifiee" && o.verifieeLe
            ? t("etat.verifiee", { date: formaterDate(o.verifieeLe, langue) })
            : t("dossier.description")
        }
        actions={<BadgeStatut ton={p.ton}>{t(`statuts.${p.cle}`)}</BadgeStatut>}
      />

      {o.statutVerification === "a_verifier" ? (
        <Carte titre={t("dossier.decisionTitre")}>
          <div className="flex flex-col gap-3">
            <p>{t("dossier.decisionTexte")}</p>
            <DecisionOrganisation
              id={o.id}
              raisonSociale={o.raisonSociale}
              decider={deciderOrganisation}
            />
          </div>
        </Carte>
      ) : o.statutVerification === "refusee" ? (
        <Alerte nature="avertissement" titre={t("dossier.refuseeTitre")}>
          {o.motifRefus ? <p className="whitespace-pre-line">{o.motifRefus}</p> : null}
        </Alerte>
      ) : null}

      <Carte titre={t("dossier.declaration")}>
        <FicheOrganisation organisation={o} />
      </Carte>
      <Carte titre={t("pieces.titre")}>
        <PiecesOrganisation organisation={o} modifiable={false} />
      </Carte>
    </div>
  );
}
