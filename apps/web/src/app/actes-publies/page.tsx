import { Alerte, EtatVide } from "@emine/ui";
import { FileText } from "@emine/ui/icones";
import { listerActesPublies, type PageActesPublicsDto } from "@emine/api-client";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TableauActes } from "@/composants/liste-actes";
import { PaginationActes } from "@/composants/pagination-actes";

// Rendu serveur à chaque requête : la liste vient de l'API (un document révoqué doit disparaître).
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("actesPublies");
  return { title: t("titre") };
}

async function charger(page: number, taille: number): Promise<PageActesPublicsDto | null> {
  try {
    const reponse = await listerActesPublies({ page, taille });
    return reponse.status === 200 ? reponse.data : null;
  } catch (e) {
    console.error("Actes publiés : API injoignable", e);
    return null;
  }
}

type Props = { searchParams: Promise<{ page?: string; taille?: string }> };

const TAILLES = [10, 20, 50, 100];

export default async function PageActesPublies({ searchParams }: Props) {
  const t = await getTranslations("actesPublies");
  const parametres = await searchParams;
  const page = Math.max(1, Number.parseInt(parametres.page ?? "1", 10) || 1);
  const demandee = Number.parseInt(parametres.taille ?? "20", 10);
  const taille = TAILLES.includes(demandee) ? demandee : 20;
  const resultat = await charger(page, taille);
  return (
    <main id="contenu" className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl">{t("titre")}</h1>
        <p className="max-w-3xl text-texte-doux">{t("presentation")}</p>
      </div>
      {resultat === null ? (
        <Alerte nature="erreur" titre={t("indisponible.titre")}>
          {t("indisponible.conseil")}
        </Alerte>
      ) : resultat.elements.length === 0 ? (
        <EtatVide icone={FileText} titre={t("vide.titre")} description={t("vide.conseil")} />
      ) : (
        <>
          <TableauActes actes={resultat.elements} />
          <PaginationActes
            chemin="/actes-publies"
            page={resultat.page}
            taille={resultat.taille}
            total={resultat.total}
          />
        </>
      )}
    </main>
  );
}
