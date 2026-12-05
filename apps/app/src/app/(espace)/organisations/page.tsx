import { listerOrganisationsAVerifier } from "@emine/api-client";
import { EnTetePage, EtatVide } from "@emine/ui";
import { CircleCheck } from "@emine/ui/icones";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TableauOrganisations } from "@/composants/organisation/tableau-organisations";
import { TraductionsClient } from "@/i18n/traductions-client";
import { appelPage, chargerMoi, optionsApi } from "@/serveur/donnees";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("organisation.liste");
  return { title: t("titre") };
}

/**
 * Organisations à vérifier par la CPDM (US-01.9), les plus anciennes d'abord : aucune
 * vérification automatique, la CPDM ouvre chaque dossier et décide.
 */
export default async function OrganisationsAVerifier() {
  return (
    <TraductionsClient espaces={["dates", "organisation"]}>
      <ContenuListe />
    </TraductionsClient>
  );
}

async function ContenuListe() {
  const moi = await chargerMoi();
  if (!moi.interne || moi.profil.code !== "GUICHET") notFound();
  const t = await getTranslations("organisation.liste");
  const lignes = (
    await appelPage("/organisations", async () => listerOrganisationsAVerifier(await optionsApi()))
  ).data;
  return (
    <div className="flex flex-col gap-6">
      <EnTetePage titre={t("titre")} description={t("description", { nombre: lignes.length })} />
      {lignes.length === 0 ? (
        <EtatVide icone={CircleCheck} titre={t("vide.titre")} description={t("vide.description")} />
      ) : (
        <TableauOrganisations lignes={lignes} />
      )}
    </div>
  );
}
