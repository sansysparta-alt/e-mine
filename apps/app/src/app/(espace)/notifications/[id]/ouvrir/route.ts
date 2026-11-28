import { marquerNotificationLue } from "@emine/api-client";
import { NextResponse } from "next/server";
import { cheminInterne } from "@/composants/notification/cible";
import { cheminAutorise } from "@/navigation/acces";
import { chargerMoi, optionsApi } from "@/serveur/donnees";
import { identifiant } from "@/serveur/relais";

type Contexte = { params: Promise<{ id: string }> };

/**
 * Ouverture d'une notification (US-07.2, lot 6-bis P1.2) : la marque comme lue (sans effet si elle
 * l'est déjà) puis ouvre l'écran qui la concerne (`vers`, calculé par `cibleNotification`), s'il est
 * interne à l'application et ouvert au profil ; sinon le centre de notifications. Les anciens liens
 * (`?demande=`) ouvrent la demande. Un vrai lien : Ctrl+clic et clic du milieu fonctionnent.
 */
export async function GET(requete: Request, contexte: Contexte) {
  const { id } = await contexte.params;
  const notification = identifiant(id);
  const parametres = new URL(requete.url).searchParams;
  const demande = identifiant(parametres.get("demande") ?? "");
  if (notification) {
    // Une erreur (notification d'un autre compte, API indisponible) n'empêche pas d'ouvrir l'écran :
    // l'API et la RLS protègent déjà les données.
    await marquerNotificationLue(Number(notification), await optionsApi()).catch(() => undefined);
  }
  const vers = cheminInterne(parametres.get("vers")) ?? (demande ? `/demandes/${demande}` : null);
  const moi = await chargerMoi();
  const cible =
    vers && cheminAutorise(new URL(vers, requete.url).pathname, moi) ? vers : "/notifications";
  return NextResponse.redirect(new URL(cible, requete.url));
}
