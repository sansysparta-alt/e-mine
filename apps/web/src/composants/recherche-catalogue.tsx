"use client";

import { ChampRecherche, type ChampRechercheProps } from "@emine/ui";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

/**
 * Recherche du catalogue public : les résultats se mettent à jour pendant la saisie (court délai),
 * le bouton « Rechercher » reste affiché et la validation fonctionne aussi. Les filtres choisis
 * (catégorie, signataire) sont conservés ; sans JavaScript, le formulaire GET du composant prend
 * le relais.
 */
export function RechercheCatalogue(
  props: Omit<ChampRechercheProps, "surRecherche" | "enCours" | "boutonVisible">,
) {
  const router = useRouter();
  const chemin = usePathname();
  const parametres = useSearchParams();
  const [enCours, demarrer] = useTransition();

  function rechercher(texte: string) {
    const q = new URLSearchParams(parametres.toString());
    if ((q.get("q") ?? "") === texte) return;
    if (texte) q.set("q", texte.slice(0, 100));
    else q.delete("q");
    const chaine = q.toString();
    demarrer(() => router.replace(chaine ? `${chemin}?${chaine}` : chemin, { scroll: false }));
  }

  return <ChampRecherche {...props} surRecherche={rechercher} enCours={enCours} boutonVisible />;
}
