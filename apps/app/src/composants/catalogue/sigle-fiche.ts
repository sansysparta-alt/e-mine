import { lireFicheDocument } from "@emine/api-client";
import { optionsApi } from "@/serveur/donnees";

/**
 * Sigle officiel d'une fiche du catalogue pour le titre d'onglet (charte I4, T6 : jamais le code
 * technique seul) ; repli sur le code si la fiche ne se lit pas (la page affiche alors l'erreur).
 */
export async function sigleFiche(code: string): Promise<string> {
  try {
    return (await lireFicheDocument(code, await optionsApi())).data.sigle;
  } catch {
    return code;
  }
}
