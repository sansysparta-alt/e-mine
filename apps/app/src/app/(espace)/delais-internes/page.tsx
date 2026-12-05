import { lireDelaisInternes, listerAgentsDelaisInternes } from "@emine/api-client";
import { EnTetePage, EtatVide } from "@emine/ui";
import { Hourglass } from "@emine/ui/icones";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DelaisInternes } from "@/composants/delais-internes/delais-internes";
import { DroitDelaisCpdm } from "@/composants/delais-internes/droit-delais-cpdm";
import { TraductionsClient } from "@/i18n/traductions-client";
import { appelPage, chargerMoi, optionsApi } from "@/serveur/donnees";
import { changerDroitDelaisCpdm, reglerDelaiInterneAction } from "@/serveur/actions-parametres";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("delaisInternes");
  return { title: t("titre") };
}

/**
 * Délais internes de la CPDM et de la DNM (V60, décision L7-Q7) : le Directeur règle ceux de la
 * DNM, l'agent du guichet désigné ceux de la CPDM ; l'administrateur désigne cet agent.
 */
export default async function PageDelaisInternes() {
  return (
    <TraductionsClient espaces={["delaisInternes", "instruction"]}>
      <ContenuDelaisInternes />
    </TraductionsClient>
  );
}

async function ContenuDelaisInternes() {
  const moi = await chargerMoi();
  const droits = ["REGLER_DELAIS_DNM", "REGLER_DELAIS_CPDM", "PARAMETRER"];
  if (!moi.interne || !droits.some((d) => moi.permissions.includes(d))) notFound();
  const t = await getTranslations("delaisInternes");
  const options = await optionsApi();
  const delais = await appelPage("/delais-internes", async () =>
    lireDelaisInternes(options).then((r) => r.data),
  );
  const administrateur = moi.permissions.includes("PARAMETRER");
  const agents = administrateur
    ? await appelPage("/delais-internes", async () =>
        listerAgentsDelaisInternes(options).then((r) => r.data),
      )
    : null;

  return (
    <div className="flex flex-col gap-6">
      <EnTetePage titre={t("titre")} description={t("description")} />
      {/* L'administrateur ne règle aucun délai : son action (l'habilitation) passe avant la liste. */}
      {agents ? <DroitDelaisCpdm agents={agents} changer={changerDroitDelaisCpdm} /> : null}
      {delais.fiches.length === 0 ? (
        <EtatVide
          icone={Hourglass}
          titre={t("aucuneFiche.titre")}
          description={t("aucuneFiche.description")}
        />
      ) : (
        <DelaisInternes
          fiches={delais.fiches}
          peutReglerDnm={delais.peutReglerDnm}
          peutReglerCpdm={delais.peutReglerCpdm}
          regler={reglerDelaiInterneAction}
        />
      )}
    </div>
  );
}
