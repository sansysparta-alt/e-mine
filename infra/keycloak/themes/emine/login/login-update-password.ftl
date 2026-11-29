<#--
  e-mine · choix du mot de passe (lot 6-ter) : « Choisissez votre mot de passe », règles affichées
  avant la saisie (charte F5), erreur sous le champ. Pas de case « Se déconnecter des autres
  appareils » : les autres sessions sont toujours fermées au changement de mot de passe (sécurité
  par défaut, aucune question inutile pour un nouveau compte).
-->
<#import "template.ftl" as layout>
<#-- L'avertissement « vous devez changer votre mot de passe » de Keycloak n'est pas affiché : le titre suffit. -->
<@layout.registrationLayout displayMessage=(!messagesPerField.existsError('password','password-confirm') && !(message?has_content && message.type == 'warning')); section>
    <#if section = "header">
        ${msg("updatePasswordTitle")}
    <#elseif section = "form">
        <form id="kc-passwd-update-form" class="${properties.kcFormClass!}" onsubmit="login.disabled = true; return true;" action="${url.loginAction}" method="post">
            <#list [["password-new", "passwordNew", "password"], ["password-confirm", "passwordConfirm", "password-confirm"]] as c>
                <#assign nom = c[0] erreur = c[2]>
                <div class="${properties.kcFormGroupClass!} emine-champ">
                    <label for="${nom}" class="${properties.kcLabelClass!}">${msg(c[1])}</label>
                    <#if nom == "password-new"><p id="aide-${nom}" class="emine-aide-champ">${msg("emineMotDePasseRegles")}</p></#if>
                    <div class="${properties.kcInputGroup!}" dir="ltr">
                        <input type="password" id="${nom}" name="${nom}" class="${properties.kcInputClass!}"
                               <#if nom == "password-new">autofocus</#if> autocomplete="new-password"
                               aria-invalid="<#if messagesPerField.existsError(erreur)>true</#if>"
                               aria-describedby="<#if nom == "password-new">aide-${nom} </#if><#if messagesPerField.existsError(erreur)>erreur-${nom}</#if>"/>
                        <button class="${properties.kcFormPasswordVisibilityButtonClass!}" type="button" aria-label="${msg('showPassword')}"
                                aria-controls="${nom}" data-password-toggle
                                data-icon-show="${properties.kcFormPasswordVisibilityIconShow!}" data-icon-hide="${properties.kcFormPasswordVisibilityIconHide!}"
                                data-label-show="${msg('showPassword')}" data-label-hide="${msg('hidePassword')}">
                            <i class="${properties.kcFormPasswordVisibilityIconShow!}" aria-hidden="true"></i>
                        </button>
                    </div>
                    <#if messagesPerField.existsError(erreur)>
                        <span id="erreur-${nom}" class="${properties.kcInputErrorMessageClass!}" aria-live="polite">
                            ${kcSanitize(messagesPerField.get(erreur))?no_esc}
                        </span>
                    </#if>
                </div>
            </#list>

            <input type="hidden" name="logout-sessions" value="on"/>
            <div id="kc-form-buttons" class="${properties.kcFormButtonsClass!}">
                <input name="login" class="${properties.kcButtonClass!} ${properties.kcButtonPrimaryClass!} ${properties.kcButtonBlockClass!} ${properties.kcButtonLargeClass!}" type="submit" value="${msg("emineEnregistrer")}"/>
                <#if isAppInitiatedAction??>
                    <button class="${properties.kcButtonClass!} ${properties.kcButtonDefaultClass!} ${properties.kcButtonBlockClass!} ${properties.kcButtonLargeClass!}" type="submit" name="cancel-aia" value="true">${msg("doCancel")}</button>
                </#if>
            </div>
        </form>
        <script type="module" src="${url.resourcesPath}/js/passwordVisibility.js"></script>
    </#if>
</@layout.registrationLayout>
