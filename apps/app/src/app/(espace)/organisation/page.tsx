import { lireMonOrganisation } from "@emine/api-client";
import { Alerte, BadgeStatut, Carte, EnTetePage, formaterDate } from "@emine/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { FormulaireOrganisation } from "@/composants/organisation/formulaire-organisation";
import { PiecesOrganisation } from "@/composants/organisation/pieces-organisation";
import { presentationStatutOrganisation } from "@/composants/organisation/statut";
import { TraductionsClient } from "@/i18n/traductions-client";
import { declarerOrganisation } from "@/serveur/actions-organisation";
import { appelPage, chargerMoi, optionsApi } from "@/serveur/donnees";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("organisation");
  return { title: t("titre") };
}

/**
 * « Mon organisation » de l'investisseur (US-01.9, décret D/2014/012) : il déclare sa personne
 * morale (identité, capital, dirigeants, actionnaires, pièces) ; la CPDM la vérifie avant tout
 * dépôt à son nom. Une organisation modifiée est remise à vérifier.
 */
export default async function MonOrganisation() {
  return (
    <TraductionsClient espaces={["demande", "organisation", "visualiseur"]}>
      <ContenuOrganisation />
    </TraductionsClient>
  );
}

async function ContenuOrganisation() {
  const langue = await getLocale();
  const moi = await chargerMoi();
  if (moi.interne || !moi.permissions.includes("DEPOSER")) notFound();
  const t = await getTranslations("organisation");
  const o = (await appelPage("/organisation", async () => lireMonOrganisation(await optionsApi())))
    .data.organisation;
  const p = o ? presentationStatutOrganisation(o.statutVerification, false) : null;

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <EnTetePage
        titre={t("titre")}
        description={o ? t("description.declaree") : t("description.vide")}
      />

      {o && p ? (
        <Carte titre={t("etat.titre")}>
          <div className="flex flex-col gap-3">
            <div>
              <BadgeStatut ton={p.ton}>{t(`statuts.${p.cle}`)}</BadgeStatut>
            </div>
            {o.statutVerification === "verifiee" && o.verifieeLe ? (
              <p>{t("etat.verifiee", { date: formaterDate(o.verifieeLe, langue) })}</p>
            ) : o.statutVerification === "refusee" ? (
              <Alerte nature="avertissement" titre={t("etat.refuseeTitre")}>
                {o.motifRefus ? <p className="whitespace-pre-line">{o.motifRefus}</p> : null}
                <p className="mt-2">{t("etat.refuseeAction")}</p>
              </Alerte>
            ) : (
              <p>{t("etat.aVerifier")}</p>
            )}
          </div>
        </Carte>
      ) : null}

      <Carte titre={t("formulaire.titre")}>
        <FormulaireOrganisation organisation={o} declarer={declarerOrganisation} />
      </Carte>

      {o ? (
        <Carte titre={t("pieces.titre")}>
          <PiecesOrganisation organisation={o} modifiable />
        </Carte>
      ) : (
        <Alerte nature="info" titre={t("pieces.titre")}>
          {t("pieces.apresDeclaration")}
        </Alerte>
      )}
    </div>
  );
}
