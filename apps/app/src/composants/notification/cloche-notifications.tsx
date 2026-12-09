"use client";

import type { NotificationDto } from "@emine/api-client";
import { avecReferences, cn, formaterDateHeure } from "@emine/ui";
import { Bell } from "@emine/ui/icones";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations, useLocale } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { adresseOuverture, etatLigne, nonLueALire, titreAffiche } from "./liste-notifications";
import { useActualisation } from "../actualisation";

/** Nombre de notifications du panneau. */
const TAILLE_PANNEAU = 5;

/** Nombre affiché sur la pastille : au-delà de 9, « 9+ » (le nombre exact est lu en entier). */
export function pastille(nombre: number): string {
  return nombre > 9 ? "9+" : String(nombre);
}

type Panneau =
  { etat: "chargement" } | { etat: "erreur" } | { etat: "pret"; elements: NotificationDto[] };

/** Ce que la cloche annonce : les actions à faire, et les informations pas encore lues. */
export type CompteursCloche = { aFaire: number; informationsNonLues: number };

/** Compteurs d'une réponse de l'API, ou `null` si elle ne les donne pas. */
function compteursDe(corps: Partial<CompteursCloche>): CompteursCloche | null {
  return typeof corps.aFaire === "number" && typeof corps.informationsNonLues === "number"
    ? { aFaire: corps.aFaire, informationsNonLues: corps.informationsNonLues }
    : null;
}

/**
 * Cloche de la barre du haut (US-07.2), seul accès aux notifications. Sa pastille ne compte que
 * les **actions à faire** (US-07.8, décision du porteur) : une information non lue n'y met pas
 * d'alerte, elle est dite aux lecteurs d'écran et dans le panneau. Le panneau montre les dernières
 * notifications, un accès direct à ce qui est à faire et « Voir toutes les notifications ». Le nombre
 * est relu à chaque changement de page, au retour sur l'onglet et chaque minute ; une erreur réseau
 * laisse la cloche utilisable. Bouton de 44 px qui annonce son état (`aria-expanded`), libellé
 * complet pour les lecteurs d'écran (« Notifications, 3 actions à faire ») ; Échap ou un clic ailleurs
 * referme le panneau (Échap rend le focus à la cloche).
 */
export function ClocheNotifications({
  initial = { aFaire: 0, informationsNonLues: 0 },
}: {
  initial?: CompteursCloche;
}) {
  const langue = useLocale();
  const t = useTranslations("notifications");
  const chemin = usePathname();
  const [compteurs, setCompteurs] = useState<CompteursCloche>(initial);
  const [ouvert, setOuvert] = useState(false);
  const [panneau, setPanneau] = useState<Panneau>({ etat: "chargement" });
  const conteneur = useRef<HTMLDivElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const idPanneau = useId();

  // Pastille relue à chaque changement de page et à chaque actualisation (action faite, toutes les
  // 30 s, retour sur l'onglet : lot 6-bis R1).
  const [generation, setGeneration] = useState(0);
  useActualisation(() => setGeneration((g) => g + 1));
  useEffect(() => {
    // Une relecture remplace la précédente (annulée) : sur un serveur lent, rien ne s'empile.
    const annulation = new AbortController();
    void (async () => {
      try {
        const reponse = await fetch("/api/notifications/compteurs", {
          cache: "no-store",
          signal: annulation.signal,
        });
        if (!reponse.ok) return;
        const lus = compteursDe((await reponse.json()) as Partial<CompteursCloche>);
        if (lus) setCompteurs(lus);
      } catch {
        // Annulée, hors ligne ou API indisponible : la cloche reste utilisable.
      }
    })();
    return () => annulation.abort();
  }, [chemin, generation]);

  // Panneau : relu à chaque ouverture ; fermé par Échap (focus rendu à la cloche) ou un clic ailleurs.
  useEffect(() => {
    if (!ouvert) return;
    let actif = true;
    fetch("/api/notifications", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const corps = (await r.json()) as { elements: NotificationDto[] } & CompteursCloche;
        if (!actif) return;
        setPanneau({ etat: "pret", elements: corps.elements.slice(0, TAILLE_PANNEAU) });
        const lus = compteursDe(corps);
        if (lus) setCompteurs(lus);
      })
      .catch(() => {
        if (actif) setPanneau({ etat: "erreur" });
      });
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOuvert(false);
        bouton.current?.focus();
      }
    };
    const surClic = (e: MouseEvent) => {
      if (!conteneur.current?.contains(e.target as Node)) setOuvert(false);
    };
    document.addEventListener("keydown", surTouche);
    document.addEventListener("mousedown", surClic);
    return () => {
      actif = false;
      document.removeEventListener("keydown", surTouche);
      document.removeEventListener("mousedown", surClic);
    };
  }, [ouvert]);

  const { aFaire, informationsNonLues } = compteurs;
  const titrePanneau = (n: NotificationDto) =>
    titreAffiche(n, (numero) => (numero ? t("sansTitre", { numero }) : t("sansTitreSeul")));
  // « 2 actions à faire », « 1 information non lue » : lus par la cloche, affichés dans le panneau.
  const mentionsLues = [
    ...(aFaire > 0 ? [t("cloche.aFaire", { nombre: aFaire })] : []),
    ...(informationsNonLues > 0 ? [t("cloche.informations", { nombre: informationsNonLues })] : []),
  ];
  // Même phrase que l'en-tête de la page quand rien n'est attendu.
  const resumePanneau =
    aFaire > 0
      ? mentionsLues.join(" · ")
      : [
          t("resume", { aFaire: 0 }),
          ...(informationsNonLues > 0
            ? [t("informationsNonLues", { nombre: informationsNonLues })]
            : []),
        ].join(" ");

  return (
    <div ref={conteneur} className="sm:relative">
      <button
        ref={bouton}
        type="button"
        aria-expanded={ouvert}
        aria-controls={ouvert ? idPanneau : undefined}
        onClick={() => {
          // Chaque ouverture relit les dernières notifications (squelette pendant la lecture).
          if (!ouvert) setPanneau({ etat: "chargement" });
          setOuvert(!ouvert);
        }}
        className={cn(
          "relative flex size-11 shrink-0 items-center justify-center rounded-lg text-navy hover:bg-ice",
          (ouvert || chemin === "/notifications") && "bg-ice",
        )}
      >
        {/* Nom lu dans le texte (et non aria-label) : la pastille « 9+ » reste décorative (axe). */}
        <span className="sr-only">{[t("titre"), ...mentionsLues].join(", ")}</span>
        <Bell aria-hidden="true" className="size-6" />
        {aFaire > 0 ? (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 flex min-w-5 items-center justify-center rounded-full bg-royal px-1 text-xs leading-5 font-bold text-white"
          >
            {pastille(aFaire)}
          </span>
        ) : null}
      </button>
      {ouvert ? (
        <section
          id={idPanneau}
          aria-label={t("titre")}
          className="fixed inset-x-2 top-[4.25rem] z-40 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-carte border border-bordure bg-white shadow-lg sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:max-h-none sm:w-96 sm:overflow-hidden"
        >
          <div className="border-b border-bordure px-4 py-3">
            <h2 className="font-semibold text-navy">{t("titre")}</h2>
            {panneau.etat === "pret" && panneau.elements.length === 0 && aFaire === 0 ? null : (
              <p className="text-sm text-texte-doux">{resumePanneau}</p>
            )}
            {aFaire > 0 ? (
              <Link
                href="/notifications?filtre=a-faire"
                onClick={() => setOuvert(false)}
                className="flex min-h-11 items-center font-semibold text-royal underline underline-offset-4"
              >
                {t("cloche.voirAFaire")}
              </Link>
            ) : null}
          </div>
          <div aria-live="polite" aria-busy={panneau.etat === "chargement"}>
            {panneau.etat === "chargement" ? (
              <ul aria-hidden="true" className="divide-y divide-bordure">
                {[0, 1, 2].map((i) => (
                  <li key={i} className="flex flex-col gap-2 px-4 py-3">
                    <span className="h-4 w-3/4 animate-pulse rounded bg-ice" />
                    <span className="h-3 w-1/3 animate-pulse rounded bg-ice" />
                  </li>
                ))}
              </ul>
            ) : panneau.etat === "erreur" ? (
              <p className="px-4 py-4 text-sm text-texte-doux">{t("cloche.erreur")}</p>
            ) : panneau.elements.length === 0 ? (
              <p className="px-4 py-4 text-sm text-texte-doux">{t("vide.titre")}</p>
            ) : (
              <div className="relative">
                <ul className="max-h-80 divide-y divide-bordure overflow-y-auto pb-6">
                  {panneau.elements.map((n) => (
                    <li key={n.id}>
                      <Link
                        href={adresseOuverture(n)}
                        aria-label={
                          nonLueALire(n) ? `${t("nonLue")} : ${titrePanneau(n)}` : undefined
                        }
                        onClick={() => setOuvert(false)}
                        className="flex min-h-11 gap-3 px-4 py-3 hover:bg-fond focus-visible:bg-fond"
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "mt-1.5 size-2.5 shrink-0 rounded-full",
                            nonLueALire(n) ? "bg-royal" : "bg-transparent",
                          )}
                        />
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span
                            className={cn(
                              "text-navy",
                              nonLueALire(n) ? "font-semibold" : "font-normal",
                            )}
                          >
                            {avecReferences(titrePanneau(n))}
                          </span>
                          <span className="text-sm text-texte-doux">
                            {etatLigne(n) ? (
                              <span
                                className={cn(
                                  "font-semibold",
                                  etatLigne(n) === "a-faire" ? "text-navy" : "text-texte-doux",
                                )}
                              >
                                {t(etatLigne(n) === "a-faire" ? "etats.aFaire" : "etats.traite")}{" "}
                                ·{" "}
                              </span>
                            ) : null}
                            {formaterDateHeure(n.creeLe, langue)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {/* Fin de liste : un dégradé annonce qu'on peut faire défiler, la dernière ligne n'est jamais coupée net. */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-white to-transparent"
                />
              </div>
            )}
          </div>
          <Link
            href="/notifications"
            onClick={() => setOuvert(false)}
            className="flex min-h-11 items-center justify-center border-t border-bordure px-4 font-semibold text-royal underline-offset-4 hover:underline"
          >
            {t("cloche.voirToutes")}
          </Link>
        </section>
      ) : null}
    </div>
  );
}
