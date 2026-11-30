import { lireDocumentDelivre, lireSignalementsDocument } from "@emine/api-client";
import { TraductionsClient } from "@/i18n/traductions-client";
import { Carte, EnTetePage } from "@emine/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DocumentDelivre } from "@/composants/delivrance/document-delivre";
import { ListeSignalements, SignalerDocument } from "@/composants/delivrance/signalements";
import { FilArianeApp } from "@/composants/fil-ariane-app";
import { identifiant } from "@/serveur/relais";
import { appelPage, chargerMoi, optionsApi } from "@/serveur/donnees";
import { deciderUnSignalement, signaler } from "@/serveur/actions-instruction";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("controleDocuments");
  return { title: t("titreFiche") };
}

type Props = { params: Promise<{ id: string }> };

/**
 * Fiche de contrôle d'un document délivré (Brigade, lot 6-bis) : le document, sa validité, le
 * visualiseur, et le signalement à son signataire avec l'historique des signalements. Le dossier
 * lui-même (pièces, paiements, instruction) n'est pas montré : la Brigade n'agit pas sur lui.
 */
export default async function FicheControle(props: Props) {
  return (
    <TraductionsClient espaces={["delivrance", "instruction", "referentiels", "visualiseur"]}>
      <ContenuFicheControle {...props} />
    </TraductionsClient>
  );
}

async function ContenuFicheControle({ params }: Props) {
  const id = identifiant((await params).id);
  if (!id) notFound();
  const moi = await chargerMoi();
  if (!moi.interne || !moi.permissions.includes("SIGNALER")) notFound();
  const t = await getTranslations("controleDocuments");
  const chemin = `/controle-documents/${id}`;
  const options = await optionsApi();
  const [document, signalements] = await Promise.all([
    appelPage(chemin, () => lireDocumentDelivre(Number(id), options)).then((r) => r.data),
    appelPage(chemin, () => lireSignalementsDocument(Number(id), options)).then((r) => r.data),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <EnTetePage
        titre={t("titreDocument", { numero: document.numero })}
        description={t("descriptionFiche")}
        retour={<FilArianeApp rubrique="controleDocuments" courante={document.numero} />}
      />
      <Carte titre={t("document")}>
        <DocumentDelivre
          demandeId={Number(id)}
          document={document}
          actions={
            signalements.peutSignaler ? (
              <SignalerDocument
                demandeId={Number(id)}
                numero={document.numero}
                signaler={signaler}
              />
            ) : undefined
          }
        />
        {signalements.signalements.length > 0 ? (
          <div className="mt-6">
            <ListeSignalements
              signalements={signalements.signalements}
              decider={deciderUnSignalement}
            />
          </div>
        ) : null}
      </Carte>
    </div>
  );
}
