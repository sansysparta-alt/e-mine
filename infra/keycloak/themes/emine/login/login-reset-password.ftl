<#--
  e-mine · mot de passe oublié (lot 6-ter) : consigne au-dessus du champ, bouton principal, puis
  « Retour à la connexion » dessous, sans guillemets (charte F2, B2). La réponse ne dit jamais si
  un compte existe.
-->
<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('username'); section>
    <#if section = "header">
        ${msg("emailForgotTitle")}
    <#elseif section = "form">
        <form id="kc-reset-password-form" class="${properties.kcFormClass!}" action="${url.loginAction}" method="post">
            <div class="${properties.kcFormGroupClass!} emine-champ">
                <label for="username" class="${properties.kcLabelClass!}">${msg("usernameOrEmail")}</label>
                <p id="aide-username" class="emine-aide-champ">${msg("emailInstruction")}</p>
                <input type="text" id="username" name="username" class="${properties.kcInputClass!}" autofocus
                       autocomplete="username" value="${(auth.attemptedUsername!'')}" dir="ltr"
                       aria-invalid="<#if messagesPerField.existsError('username')>true</#if>"
                       aria-describedby="aide-username<#if messagesPerField.existsError('username')> erreur-username</#if>"/>
                <#if messagesPerField.existsError('username')>
                    <span id="erreur-username" class="${properties.kcInputErrorMessageClass!}" aria-live="polite">
                        ${kcSanitize(messagesPerField.get('username'))?no_esc}
                    </span>
                </#if>
            </div>
            <div id="kc-form-buttons" class="${properties.kcFormButtonsClass!}">
                <input class="${properties.kcButtonClass!} ${properties.kcButtonPrimaryClass!} ${properties.kcButtonBlockClass!} ${properties.kcButtonLargeClass!}" type="submit" value="${msg("emineRecevoirLien")}"/>
            </div>
            <p class="emine-lien-secondaire"><a href="${url.loginUrl}">${msg("backToLogin")}</a></p>
        </form>
    </#if>
</@layout.registrationLayout>
