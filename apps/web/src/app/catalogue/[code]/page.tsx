import { ErreurApi, lireTypeDocument, type TypeDocumentDto } from "@emine/api-client";
import { Alerte, FilAriane } from "@emine/ui";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { FicheDocument } from "@/composants/fiche-document";
import { adresseConnexion } from "@/composants/gabarit-public";

// Rendu serveur à chaque requête : la fiche vient de l'API (version du catalogue en vigueur).
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

/** La fiche, `null` si l'API est injoignable ; un document inconnu ou désactivé est une 404. */
async function charger(code: string): Promise<TypeDocumentDto | null> {
  let introuvable = false;
  try {
    return (await lireTypeDocument(code)).data;
  } catch (e) {
    if (e instanceof ErreurApi && e.status === 404) {
      introuvable = true;
    } else {
      console.error("Fiche du catalogue : API injoignable", e);
    }
  }
  if (introuvable) notFound();
  return null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const document = await charger((await params).code);
  const anglais = (await getLocale()) === "en";
  return document
    ? { title: anglais ? (document.libelleEn ?? document.libelleFr) : document.libelleFr }
    : {};
}

export default async function PageFicheDocument({ params }: Props) {
  const { code } = await params;
  const t = await getTranslations("catalogue");
  const document = await charger(code);
  const anglais = (await getLocale()) === "en";
  if (!document) {
    return (
      <main id="contenu" className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6">
        <Alerte nature="erreur" titre={t("indisponible.titre")}>
          {t("indisponible.conseil")}
        </Alerte>
      </main>
    );
  }
  const libelle = anglais ? (document.libelleEn ?? document.libelleFr) : document.libelleFr;
  // Connexion, puis retour à la nouvelle demande de ce document (même parcours que l'application).
  const adresseDemande = `${adresseConnexion()}?retour=${encodeURIComponent(
    `/demandes/nouvelle?type=${document.code}`,
  )}`;
  return (
    <main id="contenu" className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6">
      <FilAriane
        libelle={t("fiche.filAriane")}
        etapes={[{ libelle: t("titre"), href: "/catalogue" }, { libelle }]}
        Lien={({ href, children, ...props }) => (
          <Link href={href} {...props}>
            {children}
          </Link>
        )}
      />
      <h1 className="text-3xl sm:text-4xl">
        {libelle} <span className="text-texte-doux">({document.sigle})</span>
      </h1>
      <FicheDocument document={document} adresseDemande={adresseDemande} />
    </main>
  );
}
