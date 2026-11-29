<#-- e-mine · vérification de l'adresse e-mail (lot 6-ter) : prénom du destinataire ({4}). -->
<#import "template.ftl" as layout>
<@layout.emailLayout>
${kcSanitize(msg("emailVerificationBodyHtml", link, linkExpiration, realmName, linkExpirationFormatter(linkExpiration), (user.firstName)!""))?no_esc}
</@layout.emailLayout>
