"use client";

import { useEffect } from "react";

/**
 * Marque `<html data-hydrate="ok">` une fois l'application hydratée (React a branché ses
 * gestionnaires). Les tests de bout en bout l'attendent avant d'agir sur un composant client : un
 * clic donné avant l'hydratation, sur un poste chargé, était perdu (menu qui ne s'ouvre pas, lot 7).
 * Aucun effet pour l'utilisateur.
 */
export function MarqueHydratation() {
  useEffect(() => {
    document.documentElement.dataset.hydrate = "ok";
  }, []);
  return null;
}
