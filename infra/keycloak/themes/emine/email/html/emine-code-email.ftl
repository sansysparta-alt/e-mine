<#-- e-mine · code de connexion des agents (US-01.8) : code groupé par 4 chiffres ({0}), validité ({1}), prénom ({2}). -->
<#import "template.ftl" as layout>
<@layout.emailLayout>
${kcSanitize(msg("emineCodeEmailCorpsHtml", code, validiteMinutes, (user.firstName)!""))?no_esc}
</@layout.emailLayout>
