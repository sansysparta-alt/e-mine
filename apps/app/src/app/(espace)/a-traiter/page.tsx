import { compterATraiter, listerDemandes } from "@emine/api-client";
import { TraductionsClient } from "@/i18n/traductions-client";
import { Alerte, Bouton, EnTetePage, EtatVide, FiltresPastilles } from "@emine/ui";
import { ArrowRight, Inbox, Play } from "@emine/ui/icones";
import type { Metadata } from "next";
import { libelleDocument } from "@/composants/referentiels";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PaginationListe } from "@/composants/liste/pagination-liste";
import { RechercheListe } from "@/composants/liste/recherche-liste";
import {
  adresseFiche,
  cleLibelleFile,
  type Groupe,
  groupesDepuis,
  lireParametresTravail,
  type ParametresTravail,
  parametresListe,
  repartirFiltres,
} from "@/composants/travail/file-travail";
import { PlusDeFiltres } from "@/composants/liste/plus-de-filtres";
import { TableauTravail } from "@/composants/travail/tableau-travail";
import { appelPage, chargerMoi, chargerReferentiels, optionsApi } from "@/serveur/donnees";
import { BoutonsExport } from "@/composants/liste/boutons-export";
import { exporterDemandes } from "@/serveur/exports";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("travail");
  return { title: t("titre") };
}

type Props = { searchParams: Promise<ParametresTravail> };

/**
 * « À traiter » (correctifs J5, parcours fluides) : la file de travail de l'agent, en groupes
 * définis selon son profil (guichet : à examiner, frais attendus ; signataire : tout, à décider, à
 * signer), avec leur nombre, l'action attendue sur chaque dossier, les plus anciens d'abord, et le
 * traitement en série (« Commencer le traitement »).
 */
export default async function ATraiter(props: Props) {
  return (
    <TraductionsClient espaces={["exports", "pagination", "rechercheListe"]}>
      <ContenuATraiter {...props} />
    </TraductionsClient>
  );
}

async function ContenuATraiter({ searchParams }: Props) {
  const moi = await chargerMoi();
  if (!moi.interne) notFound();
  // Règle « À traiter » : calculée par l'API, la même que pour « Mes demandes » et le tableau de bord.
  const compteur = (await appelPage("/a-traiter", async () => compterATraiter(await optionsApi())))
    .data;
  const groupes = groupesDepuis(compteur, moi);
  if (groupes.length === 0) notFound();
  const p = lireParametresTravail(await searchParams, groupes);
  const t = await getTranslations("travail");
  const tListe = await getTranslations("mesDemandes");

  const liste = async (g: Groupe, page: number, taille: number, q?: string) =>
    listerDemandes({ ...parametresListe(g), q, page, taille }, await optionsApi());
  // Les nombres viennent du compteur de l'API ; seul le suivi « frais attendus » est compté à part.
  const sansNombre = groupes.filter((g) => g.nombre === undefined && g.cle !== p.groupe.cle);
  const [{ documents }, courant, ...autres] = await Promise.all([
    chargerReferentiels(),
    appelPage("/a-traiter", () => liste(p.groupe, p.page, p.taille, p.q)),
    ...sansNombre.map((g) => appelPage("/a-traiter", () => liste(g, 1, 10))),
  ]);
  const resultat = courant.data;
  const totaux: Record<string, number> = {};
  for (const g of groupes) totaux[g.cle] = g.nombre ?? 0;
  sansNombre.forEach((g, i) => {
    totaux[g.cle] = autres[i]?.data.total ?? 0;
  });
  if (p.groupe.nombre === undefined && !p.q) totaux[p.groupe.cle] = resultat.total;
  // Skill ecran : 4 ou 5 filtres ; au-delà, les files vides passent dans « Plus de filtres ».
  const filtres = repartirFiltres(groupes, p.groupe.cle, totaux);
  const option = (g: Groupe) => ({
    valeur: g.cle,
    libelle: t(`groupes.${g.cle}`),
    href: adresse(g.cle),
    actif: g.cle === p.groupe.cle,
    nombre: totaux[g.cle] ?? 0,
  });
  const langue = await getLocale();
  const libelles = Object.fromEntries(documents.map((d) => [d.code, libelleDocument(d, langue)]));
  const premier = resultat.elements[0];
  const adresse = (cle: string) =>
    cle === groupes[0]?.cle ? "/a-traiter" : `/a-traiter?groupe=${cle}`;
  const commencer =
    p.groupe.actionnable && premier && !p.q ? (
      <Bouton asChild taille="grande" className="whitespace-nowrap">
        <Link href={adresseFiche(premier.id, p.groupe.cle)}>
          <Play aria-hidden="true" className="size-5" />
          {cleLibelleFile(p.groupe.cle, groupes) === "signataire"
            ? t("commencerSignataire", { nombre: resultat.total })
            : t("commencer", { nombre: resultat.total })}
        </Link>
      </Bouton>
    ) : null;

  return (
    <div className="flex flex-col gap-6">
      {p.faite ? (
        <Alerte
          nature="succes"
          titre={t(`fait.${p.faite.resultat}`, {
            numero: p.faite.numero,
            document: p.faite.document ?? "",
          })}
        >
          {premier && p.groupe.actionnable ? (
            <div className="mt-2">
              <Bouton asChild>
                <Link href={adresseFiche(premier.id, p.groupe.cle)}>
                  {t("continuer", { nombre: resultat.total })}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </Bouton>
            </div>
          ) : (
            <p>{t("fileVide")}</p>
          )}
        </Alerte>
      ) : null}
      <EnTetePage
        titre={t("titre")}
        description={p.groupe.actionnable ? t("description") : t("descriptionInformation")}
        actions={
          <div className="flex flex-col items-end gap-3">
            {commencer}
            <BoutonsExport
              titre={t("titre")}
              charger={exporterDemandes.bind(null, { ...parametresListe(p.groupe), q: p.q })}
            />
          </div>
        }
      />
      <RechercheListe
        libelle={t("recherche.libelle")}
        valeur={p.q}
        placeholder={t("recherche.exemple")}
        boutonLibelle={t("recherche.bouton")}
        conserver={{
          groupe: p.groupe.cle === groupes[0]?.cle ? undefined : p.groupe.cle,
          taille: String(p.taille),
        }}
      />
      {/* Charte L1 : « Tout » est la somme des files d'action ; les files d'information (frais
          attendus) sont à part, pour ne pas laisser croire qu'elles en font partie. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-6">
        <FiltresPastilles
          libelle={t("filtre")}
          options={filtres.visibles.map(option)}
          fin={
            filtres.plus.length > 0 ? (
              <PlusDeFiltres
                libelle={t("plusDeFiltres")}
                titre={t("plusDeFiltresTitre")}
                options={filtres.plus.map(option)}
                actif={
                  filtres.plus.some((g) => g.cle === p.groupe.cle)
                    ? {
                        libelle: t(`groupes.${p.groupe.cle}`),
                        effacer: "/a-traiter",
                        libelleEffacer: t("effacerFiltre"),
                      }
                    : undefined
                }
              />
            ) : undefined
          }
        />
        {filtres.information.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-texte-doux">{t("pourInformation")}</span>
            <FiltresPastilles
              libelle={t("pourInformation")}
              options={filtres.information.map(option)}
            />
          </div>
        ) : null}
      </div>
      {resultat.total === 0 ? (
        <EtatVide
          icone={Inbox}
          titre={p.q ? t("vide.recherche") : t(`vide.${p.groupe.cle}`)}
          description={p.q ? tListe("aucunResultat.conseil") : t("vide.description")}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-texte-doux">{t(`aide.${p.groupe.cle}`)}</p>
          <TableauTravail
            demandes={resultat.elements}
            libelles={libelles}
            legende={t(`groupes.${p.groupe.cle}`)}
            groupe={p.groupe.cle}
            maintenant={new Date()}
            recherche={p.q}
          />
          <PaginationListe
            chemin="/a-traiter"
            parametres={{
              groupe: p.groupe.cle === groupes[0]?.cle ? undefined : p.groupe.cle,
              q: p.q,
            }}
            page={resultat.page}
            taille={resultat.taille}
            total={resultat.total}
            elements={{ un: t("element"), plusieurs: t("elements") }}
          />
        </div>
      )}
    </div>
  );
}
