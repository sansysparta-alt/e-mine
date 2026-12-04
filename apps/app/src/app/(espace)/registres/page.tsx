import { listerRegistres, lireRegistre } from "@emine/api-client";
import { EnTetePage, EtatVide, FiltresPastilles, tailleAutorisee } from "@emine/ui";
import { BookMarked, SearchX } from "@emine/ui/icones";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TraductionsClient } from "@/i18n/traductions-client";
import { BoutonsExport } from "@/composants/liste/boutons-export";
import { PaginationListe } from "@/composants/liste/pagination-liste";
import { RechercheListe } from "@/composants/liste/recherche-liste";
import { TableauRegistre } from "@/composants/registre/tableau-registre";
import { appelPage, chargerMoi, optionsApi } from "@/serveur/donnees";
import { exporterRegistre } from "@/serveur/exports";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("registres");
  return { title: t("titre") };
}

type Props = {
  searchParams: Promise<{
    registre?: string;
    annee?: string;
    q?: string;
    page?: string;
    taille?: string;
  }>;
};

/** Années proposées : l'année en cours et les deux précédentes (heure de Conakry, UTC+0). */
function annees(maintenant = new Date()): number[] {
  const an = maintenant.getUTCFullYear();
  return [an, an - 1, an - 2];
}

/**
 * Registres de la CPDM et de la DNM (US-02.16) : chaque service consulte le sien, le Ministre et
 * le Secrétaire général les deux. Lignes écrites par la base au dépôt et à la délivrance, jamais
 * modifiées ; recherche par numéro de demande ou de document ; export CSV et PDF.
 */
export default async function Registres(props: Props) {
  return (
    <TraductionsClient espaces={["commun", "exports", "pagination", "rechercheListe", "registres"]}>
      <ContenuRegistres {...props} />
    </TraductionsClient>
  );
}

async function ContenuRegistres({ searchParams }: Props) {
  const p = await searchParams;
  const moi = await chargerMoi();
  if (!moi.interne) notFound();
  const t = await getTranslations("registres");
  const options = await optionsApi();
  const visibles = (await appelPage("/registres", async () => listerRegistres(options))).data;

  if (visibles.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <EnTetePage titre={t("titre")} description={t("description")} />
        <EtatVide
          icone={BookMarked}
          titre={t("aucunRegistre.titre")}
          description={t("aucunRegistre.description")}
        />
      </div>
    );
  }

  const registre = visibles.find((r) => r === p.registre) ?? visibles[0]!;
  const choixAnnees = annees();
  const annee = choixAnnees.find((a) => String(a) === p.annee) ?? choixAnnees[0]!;
  const recherche = p.q?.trim().slice(0, 40) || undefined;
  const page = Math.max(1, Number.parseInt(p.page ?? "1", 10) || 1);
  const taille = tailleAutorisee(Number.parseInt(p.taille ?? "", 10));

  // Une page par registre visible : la page affichée et le nombre de lignes des autres pastilles.
  const pages = await Promise.all(
    visibles.map((r) =>
      appelPage("/registres", async () =>
        lireRegistre(
          r,
          r === registre
            ? { annee, recherche, page, taille }
            : { annee, recherche, page: 1, taille: 10 },
          options,
        ),
      ).then((reponse) => reponse.data),
    ),
  );
  const resultat = pages[visibles.indexOf(registre)]!;

  const adresse = (changements: { registre?: string; annee?: number }) => {
    const q = new URLSearchParams();
    q.set("registre", changements.registre ?? registre);
    q.set("annee", String(changements.annee ?? annee));
    if (recherche) q.set("q", recherche);
    return `/registres?${q.toString()}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <EnTetePage
        titre={t("titre")}
        description={t("description")}
        actions={
          resultat.total > 0 ? (
            <BoutonsExport
              titre={`${t("titre")} ${registre} ${annee}`}
              charger={exporterRegistre.bind(null, { registre, annee, recherche })}
            />
          ) : undefined
        }
      />
      <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-center">
        {visibles.length > 1 ? (
          <FiltresPastilles
            libelle={t("filtres.registre")}
            options={visibles.map((r, i) => ({
              valeur: r,
              libelle: t(`registres.${r}`),
              href: adresse({ registre: r }),
              actif: r === registre,
              nombre: pages[i]!.total,
            }))}
          />
        ) : null}
        <FiltresPastilles
          libelle={t("filtres.annee")}
          options={choixAnnees.map((a) => ({
            valeur: String(a),
            libelle: String(a),
            href: adresse({ annee: a }),
            actif: a === annee,
          }))}
        />
      </div>
      <RechercheListe
        libelle={t("recherche.libelle")}
        valeur={recherche}
        placeholder={t("recherche.exemple")}
        boutonLibelle={t("recherche.bouton")}
        conserver={{ registre, annee: String(annee) }}
      />
      {resultat.total === 0 ? (
        recherche ? (
          <EtatVide
            icone={SearchX}
            titre={t("videRecherche.titre", { recherche })}
            description={t("videRecherche.description")}
          />
        ) : (
          <EtatVide
            icone={BookMarked}
            titre={t("vide.titre", { annee })}
            description={t("vide.description")}
          />
        )
      ) : (
        <div className="flex flex-col gap-4">
          <TableauRegistre lignes={resultat.elements} />
          <PaginationListe
            chemin="/registres"
            parametres={{ registre, annee: String(annee), q: recherche }}
            page={resultat.page}
            taille={resultat.taille}
            total={resultat.total}
            elements={{ un: t("element"), plusieurs: t("elements") }}
          />
        </div>
      )}
      <p className="text-sm text-texte-doux">{t("note")}</p>
    </div>
  );
}
