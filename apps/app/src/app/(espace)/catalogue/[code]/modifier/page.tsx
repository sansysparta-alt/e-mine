import { ErreurApi, lireFicheDocument, referencesFichesDocuments } from "@emine/api-client";
import { TraductionsClient } from "@/i18n/traductions-client";
import { dateDuJour, EnTetePage } from "@emine/ui";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { FormulaireFiche } from "@/composants/catalogue/formulaire-fiche";
import { proposerFiche } from "@/serveur/actions-catalogue";
import { FilArianeApp } from "@/composants/fil-ariane-app";
import { sigleFiche } from "@/composants/catalogue/sigle-fiche";
import { appelPage, chargerMoi, optionsApi } from "@/serveur/donnees";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const t = await getTranslations("catalogue.formulaire");
  return { title: `${await sigleFiche(code)} · ${t("titre")}` };
}

/**
 * Proposer une modification de la fiche d'un document (US-02.2) : réservé à l'administrateur ;
 * une seule proposition à la fois (sinon retour à la fiche, qui montre celle en attente).
 */
export default async function ModifierFiche(props: Props) {
  return (
    <TraductionsClient espaces={["catalogue", "gouvernance", "referentiels"]}>
      <ContenuModifierFiche {...props} />
    </TraductionsClient>
  );
}

async function ContenuModifierFiche({ params }: Props) {
  const { code } = await params;
  if (!/^[A-Z]{3}$/.test(code)) notFound();
  const moi = await chargerMoi();
  if (!moi.interne || !moi.permissions.includes("PARAMETRER")) notFound();
  const t = await getTranslations("catalogue.formulaire");
  const langue = await getLocale();

  const adresse = `/catalogue/${code}/modifier`;
  let fiche;
  try {
    fiche = (await appelPage(adresse, async () => lireFicheDocument(code, await optionsApi())))
      .data;
  } catch (e) {
    if (e instanceof ErreurApi && e.code === "SYS-002") notFound();
    throw e;
  }
  if (!fiche.peutProposer) redirect(`/catalogue/${code}`);
  const references = (
    await appelPage(adresse, async () => referencesFichesDocuments(await optionsApi()))
  ).data;

  return (
    <div className="flex flex-col gap-6">
      <EnTetePage
        retour={
          <FilArianeApp
            rubrique="catalogue"
            parents={[{ libelle: fiche.sigle, href: `/catalogue/${code}` }]}
            courante={t("titre")}
          />
        }
        titre={t("titre")}
        description={`${fiche.sigle} · ${langue === "en" && fiche.enVigueur.libelleEn ? fiche.enVigueur.libelleEn : fiche.enVigueur.libelleFr} — ${t(
          "versionActuelle",
          {
            numero: fiche.enVigueur.numero,
          },
        )}`}
      />
      <FormulaireFiche
        code={fiche.code}
        enVigueur={fiche.enVigueur}
        tarifsAVenir={fiche.tarifsAVenir}
        aujourdhui={dateDuJour()}
        signataires={references.signataires}
        profilsAvis={references.profilsAvis}
        instances={references.instances}
        signatairesAvecVisa={references.signatairesAvecVisa}
        proposer={proposerFiche}
      />
    </div>
  );
}
