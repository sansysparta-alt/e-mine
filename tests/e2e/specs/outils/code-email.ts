import { expect, type APIRequestContext, type Page } from "@playwright/test";

/** Mailpit : e-mails simulés de la démonstration, dont les codes de connexion (US-01.8). */
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";

type ResumeMailpit = { ID: string; Created: string; Subject: string };

/**
 * Dernier code de connexion envoyé à cette adresse après `depuis` (objet « code de connexion »,
 * code sur une ligne seule, « 1234 5678 »), sans espace.
 */
export async function dernierCodeRecu(
  request: APIRequestContext,
  email: string,
  depuis: Date,
): Promise<string> {
  let code = "";
  await expect
    .poll(
      async () => {
        const liste = await request.get(`${MAILPIT}/api/v1/search`, {
          params: { query: `to:${email}`, limit: 5 },
        });
        if (!liste.ok()) return false;
        const messages = ((await liste.json()) as { messages: ResumeMailpit[] }).messages;
        // Marge de 2 secondes : horloges du navigateur de test et de Mailpit.
        const recent = messages.find(
          (m) =>
            /code de connexion|sign-in code/i.test(m.Subject) &&
            new Date(m.Created).getTime() >= depuis.getTime() - 2_000,
        );
        if (!recent) return false;
        const detail = (await (
          await request.get(`${MAILPIT}/api/v1/message/${recent.ID}`)
        ).json()) as { Text: string };
        const trouve = /^\s*(\d{4}) (\d{4})\s*$/m.exec(detail.Text);
        if (!trouve) return false;
        code = `${trouve[1]}${trouve[2]}`;
        return true;
      },
      { timeout: 30_000, message: `code de connexion reçu par ${email}` },
    )
    .toBe(true);
  return code;
}

/**
 * Après le mot de passe : si la page du code s'affiche (profil interne, double authentification en
 * service sur ce poste), lit le code dans Mailpit et le saisit. Sinon (usager du site, ou repli
 * global DOUBLE_AUTH_ACTIVE=false comme en CI), ne fait rien. Renvoie vrai si un code a été saisi.
 */
export async function saisirCodeSiDemande(
  page: Page,
  email: string,
  depuis: Date,
): Promise<boolean> {
  const champ = page.locator("#code");
  await expect
    .poll(async () => (await champ.count()) > 0 || !page.url().includes("/realms/emine/"), {
      timeout: 30_000,
      message: "page du code ou retour dans l'application",
    })
    .toBe(true);
  if ((await champ.count()) === 0) return false;
  await champ.fill(await dernierCodeRecu(page.request, email, depuis));
  await page.locator("#kc-login").click();
  return true;
}
