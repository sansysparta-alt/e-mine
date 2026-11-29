"use server";

import { COOKIE_LANGUE, langueValide, OPTIONS_COOKIE_LANGUE } from "@emine/ui/langues";
import { cookies } from "next/headers";

/** Change la langue du site (cookie commun avec l'application). Une valeur inconnue : français. */
export async function changerLangue(langue: string): Promise<void> {
  (await cookies()).set(COOKIE_LANGUE, langueValide(langue), OPTIONS_COOKIE_LANGUE);
}
