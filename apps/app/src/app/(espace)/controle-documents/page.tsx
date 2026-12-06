import { type LigneDocumentDto, listerMesDocuments, verifierDocument } from "@emine/api-client";
import { TraductionsClient } from "@/i18n/traductions-client";
import {
  BadgeStatut,
  type ColonneTableau,
  type ComposantLien,
  EnTetePage,
  EtatVide,
  formaterDate,
  TableauDonnees,
  TexteSurligne,
  tailleAutorisee,
} from "@emine/ui";
import { ScanSearch } from "@emine/ui/icones";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { codeDuQr } from "@/composants/controle/code-qr";
import { ScannerQr } from "@/composants/controle/scanner-qr";
import { PaginationListe } from "@/composants/liste/pagination-liste";
import { RechercheListe } from "@/composants/liste/recherche-liste";
import { libelleDocument } from "@/composants/referentiels";
import { appelPage, chargerMoi, chargerReferentiels, optionsApi } from "@/serveur/donnees";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("controleDocuments");
  return { title: t("titre") };
}

const LienNext: ComposantLien = ({ href, children, ...props }) => (
  <Link href={href} {...props}>
    {children}
  </Link>
);

type Props = { searchParams: Promise<{ page?: string; taille?: string; q?: string }> };

/**
 * « Contrôle des documents » (Brigade anti-fraude, lot 6-bis) : retrouver un document délivré par
 * son numéro, celui de la demande, ou le lien de son QR (collé ou scanné), puis l'ouvrir pour le
 * vérifier et, au besoin, le signaler à son signataire. Aucun accès au dossier lui-même.
 */
export default async function ControleDocuments(props: Props) {
  return (
    <TraductionsClient espaces={["controleDocuments", "pagination", "rechercheListe"]}>
      <ContenuControleDocuments {...props} />
    </TraductionsClient>
  );
}

async function ContenuControleDocuments({ searchParams }: Props) {
  const p = await searchParams;
  const moi = await chargerMoi();
  if (!moi.interne || !moi.permissions.includes("SIGNALER")) notFound();
  const t = await getTranslations("controleDocuments");
  const page = Math.max(1, Number.parseInt(p.page ?? "1", 10) || 1);
  const taille = tailleAutorisee(Number.parseInt(p.taille ?? "", 10));
  const q = p.q?.trim() || undefined;
  const options = await optionsApi();
  // Un lien de QR (ou son code) est traduit en numéro de document par la vérification publique.
  const code = q ? codeDuQr(q) : null;
  const numeroDuQr = code
    ? await verifierDocument(code, options)
        .then((r) => r.data.numero)
        .catch(() => null)
    : null;
  const recherche = numeroDuQr ?? q;
  const [resultat, { documents }, langue] = await Promise.all([
    recherche
      ? appelPage("/controle-documents", async () =>
          listerMesDocuments({ page, taille, recherche }, options),
        ).then((r) => r.data)
      : null,
    chargerReferentiels(),
    getLocale(),
  ]);
  const surligne = numeroDuQr ?? q ?? "";
  const colonnes: ColonneTableau<LigneDocumentDto>[] = [
    {
      cle: "document",
      entete: t("colonnes.document"),
      rendu: (d) => (
        <span className="flex flex-col">
          <span className="font-semibold whitespace-nowrap text-navy tabular-nums">
            <TexteSurligne texte={d.numero} recherche={surligne} />
          </span>
          <span className="text-sm text-texte-doux">
            {libelleDocument(
              documents.find((x) => x.code === d.codeType),
              langue,
              d.codeType,
            )}
          </span>
        </span>
      ),
    },
    {
      cle: "validite",
      entete: t("colonnes.validite"),
      rendu: (d) =>
        d.valide ? (
          <BadgeStatut ton="succes">{t("valide")}</BadgeStatut>
        ) : (
          <BadgeStatut ton="danger">{t("revoque")}</BadgeStatut>
        ),
    },
    {
      cle: "demande",
      entete: t("colonnes.demande"),
      rendu: (d) => (
        <span className="whitespace-nowrap tabular-nums">
          <TexteSurligne texte={d.numeroDemande ?? ""} recherche={surligne} />
        </span>
      ),
    },
    { cle: "date", entete: t("colonnes.date"), rendu: (d) => formaterDate(d.delivreLe, langue) },
    {
      cle: "actions",
      entete: t("colonnes.actions"),
      interactive: true,
      rendu: () => null,
      voirSiVide: t("controler"),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <EnTetePage titre={t("titre")} description={t("description")} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="grow">
          <RechercheListe
            libelle={t("recherche.libelle")}
            valeur={q}
            placeholder={t("recherche.exemple")}
            boutonLibelle={t("recherche.bouton")}
          />
        </div>
        <ScannerQr />
      </div>
      {!resultat ? (
        <EtatVide
          icone={ScanSearch}
          titre={t("invite.titre")}
          description={t("invite.description")}
        />
      ) : resultat.total === 0 ? (
        <EtatVide
          titre={t("aucunResultat.titre", { texte: q ?? "" })}
          description={t(code ? "aucunResultat.qr" : "aucunResultat.conseil")}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <TableauDonnees
            legende={t("titre")}
            lignes={resultat.elements}
            cleLigne={(d) => d.numero}
            Lien={LienNext}
            lienLigne={(d) => `/controle-documents/${d.demandeId}`}
            colonnes={colonnes}
          />
          <PaginationListe
            chemin="/controle-documents"
            parametres={{ q }}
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
