"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";

/**
 * Mise à jour sans recharger (socle, lot 6-bis R1). Une seule mécanique pour tous les écrans :
 * - après chaque action, `actualiser(router)` relit la page (listes, statuts, fiches) et prévient
 *   les éléments du gabarit (pastilles du menu, cloche, compteurs) ;
 * - toutes les 30 s, et au retour sur l'onglet, `ActualisationPeriodique` fait de même pour voir
 *   les actions des autres profils, sauf pendant une saisie ou une boîte de dialogue.
 */
export const EVENEMENT_ACTUALISATION = "emine:actualiser";
export const INTERVALLE_ACTUALISATION_MS = 30_000;

type Rafraichissable = Pick<ReturnType<typeof useRouter>, "refresh">;

/** Relit la page et prévient le gabarit (à appeler après toute action réussie). */
export function actualiser(router: Rafraichissable): void {
  router.refresh();
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENEMENT_ACTUALISATION));
}

/**
 * Relit la page seule, sans prévenir le gabarit : réservé à une attente qui interroge un statut à
 * intervalle court (confirmation d'un paiement). Relire aussi la cloche et les compteurs à chaque
 * tour triplerait les requêtes ; le gabarit est actualisé par l'action suivante ou toutes les 30 s.
 */
export function relirePage(router: Rafraichissable): void {
  router.refresh();
}

/** Rappelle `relire` à chaque actualisation (action, intervalle, retour sur l'onglet). */
export function useActualisation(relire: () => void): void {
  const rappel = useRef(relire);
  useEffect(() => {
    rappel.current = relire;
  });
  useEffect(() => {
    const surActualisation = () => rappel.current();
    window.addEventListener(EVENEMENT_ACTUALISATION, surActualisation);
    return () => window.removeEventListener(EVENEMENT_ACTUALISATION, surActualisation);
  }, []);
}

/** Une saisie ou une boîte de dialogue est en cours : on ne relit pas la page sous l'utilisateur. */
export function saisieEnCours(doc: Document = document): boolean {
  if (doc.querySelector("dialog[open]")) return true;
  const actif = doc.activeElement;
  if (!actif) return false;
  return (
    actif instanceof HTMLTextAreaElement ||
    actif instanceof HTMLSelectElement ||
    (actif instanceof HTMLInputElement &&
      !["checkbox", "radio", "button", "submit"].includes(actif.type)) ||
    (actif instanceof HTMLElement && actif.isContentEditable)
  );
}

/** Actualisation périodique de l'espace connecté (montée une fois dans le gabarit). */
export function ActualisationPeriodique({
  intervalle = INTERVALLE_ACTUALISATION_MS,
}: {
  intervalle?: number;
}) {
  const router = useRouter();
  // Pas de nouvelle relecture tant que la précédente n'est pas terminée : sur un serveur ou un
  // réseau lent, les relectures ne s'empilent pas (lot 7, E2E fiables).
  const [relecture, demarrer] = useTransition();
  const enCours = useRef(false);
  useEffect(() => {
    enCours.current = relecture;
  }, [relecture]);
  useEffect(() => {
    const tic = () => {
      if (document.visibilityState === "visible" && !saisieEnCours() && !enCours.current) {
        demarrer(() => actualiser(router));
      }
    };
    const minuterie = window.setInterval(tic, intervalle);
    const auRetour = () => {
      if (document.visibilityState === "visible") tic();
    };
    document.addEventListener("visibilitychange", auRetour);
    return () => {
      window.clearInterval(minuterie);
      document.removeEventListener("visibilitychange", auRetour);
    };
  }, [router, intervalle]);
  return null;
}
