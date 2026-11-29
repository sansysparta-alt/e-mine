import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageTexte } from "@/composants/page-texte";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("conditions"))("titre") };
}

const RUBRIQUES = [
  "objet",
  "compte",
  "securite",
  "demarches",
  "paiements",
  "documents",
  "tracabilite",
  "disponibilite",
  "modification",
] as const;

/** Conditions d'utilisation (texte provisoire, à valider par le Service juridique du Ministère). */
export default function ConditionsUtilisation() {
  return <PageTexte espace="conditions" rubriques={RUBRIQUES} />;
}
