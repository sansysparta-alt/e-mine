import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageTexte } from "@/composants/page-texte";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("declarationAccessibilite"))("titre") };
}

const RUBRIQUES = ["etat", "mesures", "limites", "signaler", "amelioration"] as const;

/**
 * Déclaration d'accessibilité (lot 7) : état « partiellement conforme » tant qu'aucun audit
 * complet n'a été mené ; ce qui est vérifié à chaque modification, les limites connues et le
 * moyen de signaler une difficulté. Texte provisoire, à valider par le Ministère.
 */
export default function Accessibilite() {
  return <PageTexte espace="declarationAccessibilite" rubriques={RUBRIQUES} />;
}
