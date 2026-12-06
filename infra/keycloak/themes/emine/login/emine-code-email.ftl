<#--
  e-mine · code de connexion reçu par e-mail (US-01.8, décision V1-10) : profils internes concernés
  seulement, après le mot de passe. Consigne (adresse masquée, validité), champ du code avec saisie
  assistée (« one-time-code », clavier numérique), un bouton principal, puis « Recevoir un nouveau
  code » et « Retour à la connexion » en liens secondaires (charte F2, F3, F5, B1, B2).
  Code bloqué ou expiré : plus de champ ; le bouton principal devient « Recevoir un nouveau code ».
-->
<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('code'); section>
    <#if section = "header">
        ${msg("emineCodeTitre")}
    <#elseif section = "form">
        <form id="kc-code-email-form" class="${properties.kcFormClass!}" action="${url.loginAction}" method="post">
            <#if saisiePossible!false>
                <p id="consigne-code" class="emine-consigne">${msg("emineCodeConsigne", emailMasque!"", validiteMinutes!"5")}</p>
                <div class="${properties.kcFormGroupClass!} emine-champ">
                    <label for="code" class="${properties.kcLabelClass!}">${msg("emineCodeLibelle")}</label>
                    <input type="text" id="code" name="code" class="${properties.kcInputClass!} emine-code"
                           autofocus autocomplete="one-time-code" inputmode="numeric" spellcheck="false" dir="ltr"
                           aria-invalid="<#if messagesPerField.existsError('code')>true</#if>"
                           aria-describedby="consigne-code<#if messagesPerField.existsError('code')> erreur-code</#if>"/>
                    <#if messagesPerField.existsError('code')>
                        <span id="erreur-code" class="${properties.kcInputErrorMessageClass!} emine-erreur-champ" aria-live="polite">
                            <span class="fa fa-exclamation-circle" aria-hidden="true"></span>
                            <span>${kcSanitize(messagesPerField.get('code'))?no_esc}</span>
                        </span>
                    </#if>
                </div>
                <div id="kc-form-buttons" class="${properties.kcFormButtonsClass!}">
                    <input class="${properties.kcButtonClass!} ${properties.kcButtonPrimaryClass!} ${properties.kcButtonBlockClass!} ${properties.kcButtonLargeClass!}"
                           name="login" id="kc-login" type="submit" value="${msg("emineCodeValider")}"/>
                </div>
                <#if renvoiPossible!false>
                    <p class="emine-lien-secondaire">
                        <button type="submit" name="renvoyer" value="true" formnovalidate class="emine-bouton-lien">${msg("emineCodeRenvoyer")}</button>
                    </p>
                </#if>
            <#elseif renvoiPossible!false>
                <div id="kc-form-buttons" class="${properties.kcFormButtonsClass!}">
                    <button class="${properties.kcButtonClass!} ${properties.kcButtonPrimaryClass!} ${properties.kcButtonBlockClass!} ${properties.kcButtonLargeClass!}"
                            type="submit" name="renvoyer" value="true" id="kc-renvoyer">${msg("emineCodeRenvoyer")}</button>
                </div>
            </#if>
            <p class="emine-lien-secondaire"><a href="${url.loginRestartFlowUrl}">${msg("backToLogin")}</a></p>
        </form>
    </#if>
</@layout.registrationLayout>
