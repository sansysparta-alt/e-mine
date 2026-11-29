import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageTexte } from "@/composants/page-texte";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("confidentialite"))("titre") };
}

const RUBRIQUES = [
  "responsable",
  "donnees",
  "finalites",
  "destinataires",
  "conservation",
  "securite",
  "droits",
  "cookies",
] as const;

/** Politique de confidentialité (texte provisoire, à valider par le Service juridique du Ministère). */
export default function Confidentialite() {
  return <PageTexte espace="confidentialite" rubriques={RUBRIQUES} />;
}
