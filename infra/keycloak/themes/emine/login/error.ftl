<#--
  e-mine · page d'erreur de Keycloak (US-01.8, relecture des écrans) : titre et phrase claire en
  français et en anglais au lieu de « Nous sommes désolés… Requête invalide » ; message de Keycloak
  reformulé dans messages_*.properties ; « Retour à la connexion » vers l'application, qui rouvre
  une connexion propre (charte S4, B2).
-->
<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=false; section>
    <#if section = "header">
        ${msg("emineErreurTitre")}
    <#elseif section = "form">
        <div id="kc-error-message">
            <p class="emine-consigne">${kcSanitize(message.summary)?no_esc}</p>
            <p class="emine-consigne">${msg("emineErreurConseil")}</p>
            <#assign retour = (client?? && client.baseUrl?has_content)?then(client.baseUrl, properties.emineAppUrl!"http://localhost:3001")>
            <p class="emine-lien-secondaire"><a id="backToApplication" href="${retour}">${msg("backToLogin")}</a></p>
        </div>
    </#if>
</@layout.registrationLayout>
