<#--
  e-mine · page d'erreur de Keycloak (US-01.8, relecture des écrans) : titre et phrase claire en
  français et en anglais au lieu de « Nous sommes désolés… Requête invalide » ; message de Keycloak
  reformulé dans messages_*.properties, avec la même icône d'alerte que la page du code ;
  « Retour à la connexion » en bouton principal vers l'application, qui rouvre une connexion propre
  (charte S4, B1).
-->
<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=false; section>
    <#if section = "header">
        ${msg("emineErreurTitre")}
    <#elseif section = "form">
        <div id="kc-error-message">
            <p class="emine-erreur-page" role="alert">
                <span class="fa fa-exclamation-circle" aria-hidden="true"></span>
                <span>${kcSanitize(message.summary)?no_esc}</span>
            </p>
            <p class="emine-consigne">${msg("emineErreurConseil")}</p>
            <#assign retour = (client?? && client.baseUrl?has_content)?then(client.baseUrl, properties.emineAppUrl!"http://localhost:3001")>
            <div id="kc-form-buttons" class="${properties.kcFormButtonsClass!}">
                <a id="backToApplication" href="${retour}" class="${properties.kcButtonClass!} ${properties.kcButtonPrimaryClass!} ${properties.kcButtonBlockClass!} ${properties.kcButtonLargeClass!}">${msg("backToLogin")}</a>
            </div>
        </div>
    </#if>
</@layout.registrationLayout>
