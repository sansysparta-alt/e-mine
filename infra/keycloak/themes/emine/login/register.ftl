<#--
  e-mine · création d'un compte investisseur (lot 6-ter, charte F1 à F5, B1, B2).
  L'adresse e-mail sert d'identifiant (registrationEmailAsUsername) ; ordre de saisie : Prénom et
  Nom sur une ligne, e-mail, téléphone, [mot de passe et confirmation, voir plus bas], conditions
  d'utilisation et confidentialité (case vérifiée par Keycloak : « Terms and conditions » du flux
  d'inscription), « Créer mon compte », puis « Déjà un compte ? Se connecter ».
  Astérisque collé au libellé ; erreur sous le champ, liée par aria-describedby.
-->
<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=messagesPerField.exists('global') displayRequiredFields=true; section>
    <#if section = "header">
        ${msg("registerTitle")}
    <#elseif section = "form">
        <#assign champs = profile.attributesByName>
        <#macro champ nom libelle manquant type="text" autocomplete="" aide="" placeholder="">
            <#assign attribut = champs[nom]!>
            <#assign enErreur = messagesPerField.existsError(nom)>
            <div class="${properties.kcFormGroupClass!} emine-champ">
                <label for="${nom}" class="${properties.kcLabelClass!}">${libelle}&nbsp;<span class="required" aria-hidden="true">*</span></label>
                <#if aide?has_content><p id="aide-${nom}" class="emine-aide-champ">${aide}</p></#if>
                <input type="${type}" id="${nom}" name="${nom}" class="${properties.kcInputClass!}"
                       value="${(attribut.value!'')}" required aria-required="true"
                       <#if autocomplete?has_content>autocomplete="${autocomplete}"</#if>
                       <#if placeholder?has_content>placeholder="${placeholder}"</#if>
                       aria-invalid="<#if enErreur>true</#if>"
                       aria-describedby="<#if aide?has_content>aide-${nom} </#if><#if enErreur>erreur-${nom}</#if>"/>
                <#if enErreur>
                    <span id="erreur-${nom}" class="${properties.kcInputErrorMessageClass!}" aria-live="polite">
                        <#-- Champ vide : message propre au champ (« Saisissez votre prénom. »), pas le message
                             générique de Keycloak. -->
                        <#if (attribut.value!'')?has_content>${kcSanitize(messagesPerField.get(nom))?no_esc}<#else>${msg(manquant)}</#if>
                    </span>
                </#if>
            </div>
        </#macro>
        <#macro motDePasse nom libelle aide="">
            <div class="${properties.kcFormGroupClass!} emine-champ">
                <label for="${nom}" class="${properties.kcLabelClass!}">${libelle}&nbsp;<span class="required" aria-hidden="true">*</span></label>
                <#if aide?has_content><p id="aide-${nom}" class="emine-aide-champ">${aide}</p></#if>
                <div class="${properties.kcInputGroup!}" dir="ltr">
                    <input type="password" id="${nom}" name="${nom}" class="${properties.kcInputClass!}"
                           autocomplete="new-password" required aria-required="true"
                           aria-invalid="<#if messagesPerField.existsError(nom)>true</#if>"
                           aria-describedby="<#if aide?has_content>aide-${nom} </#if><#if messagesPerField.existsError(nom)>erreur-${nom}</#if>"/>
                    <button class="${properties.kcFormPasswordVisibilityButtonClass!}" type="button" aria-label="${msg('showPassword')}"
                            aria-controls="${nom}" data-password-toggle
                            data-icon-show="${properties.kcFormPasswordVisibilityIconShow!}" data-icon-hide="${properties.kcFormPasswordVisibilityIconHide!}"
                            data-label-show="${msg('showPassword')}" data-label-hide="${msg('hidePassword')}">
                        <i class="${properties.kcFormPasswordVisibilityIconShow!}" aria-hidden="true"></i>
                    </button>
                </div>
                <#if messagesPerField.existsError(nom)>
                    <span id="erreur-${nom}" class="${properties.kcInputErrorMessageClass!}" aria-live="polite">
                        ${kcSanitize(messagesPerField.get(nom))?no_esc}
                    </span>
                </#if>
            </div>
        </#macro>

        <form id="kc-register-form" class="${properties.kcFormClass!}" action="${url.registrationAction}" method="post" novalidate>
            <div class="emine-ligne-champs">
                <@champ nom="firstName" libelle=msg("firstName") manquant="missingFirstNameMessage" autocomplete="given-name"/>
                <@champ nom="lastName" libelle=msg("lastName") manquant="missingLastNameMessage" autocomplete="family-name"/>
            </div>
            <@champ nom="email" libelle=msg("email") manquant="missingEmailMessage" type="email" autocomplete="email" aide=msg("emineEmailAide")/>
            <@champ nom="telephone" libelle=msg("emineTelephone") manquant="emineTelephoneManquant" type="tel" autocomplete="tel" aide=msg("emineTelephoneAide")/>
            <#-- Keycloak 26 : avec la vérification de l'e-mail, le mot de passe se choisit après la
                 confirmation de l'adresse (recommandé par Keycloak ; l'option contraire est dépréciée).
                 Les champs ne s'affichent que si le flux les demande. -->
            <#if passwordRequired??>
                <@motDePasse nom="password" libelle=msg("password") aide=msg("emineMotDePasseRegles")/>
                <@motDePasse nom="password-confirm" libelle=msg("passwordConfirm")/>
            </#if>

            <#if termsAcceptanceRequired??>
                <div class="${properties.kcFormGroupClass!} emine-conditions">
                    <input type="checkbox" id="termsAccepted" name="termsAccepted" required aria-required="true"
                           aria-invalid="<#if messagesPerField.existsError('termsAccepted')>true</#if>"
                           <#if messagesPerField.existsError('termsAccepted')>aria-describedby="erreur-termsAccepted"</#if>/>
                    <label for="termsAccepted">
                        ${msg("emineConditionsDebut")}
                        <a href="${properties.emineSiteUrl!}/conditions-utilisation" target="_blank" rel="noopener">${msg("emineConditionsLien")}</a>
                        ${msg("emineConditionsEt")}
                        <a href="${properties.emineSiteUrl!}/confidentialite" target="_blank" rel="noopener">${msg("emineConfidentialiteLien")}</a>&nbsp;<span class="required" aria-hidden="true">*</span>
                        <span class="emine-sr">${msg("emineNouvelOnglet")}</span>
                    </label>
                    <#if messagesPerField.existsError('termsAccepted')>
                        <span id="erreur-termsAccepted" class="${properties.kcInputErrorMessageClass!}" aria-live="polite">
                            ${kcSanitize(messagesPerField.get('termsAccepted'))?no_esc}
                        </span>
                    </#if>
                </div>
            </#if>

            <#if !passwordRequired??><p class="emine-aide-champ">${msg("emineMotDePasseEnsuite")}</p></#if>
            <div id="kc-form-buttons" class="${properties.kcFormButtonsClass!}">
                <input class="${properties.kcButtonClass!} ${properties.kcButtonPrimaryClass!} ${properties.kcButtonBlockClass!} ${properties.kcButtonLargeClass!}" type="submit" value="${msg("emineCreerMonCompte")}"/>
            </div>
            <p class="emine-lien-secondaire">${msg("emineDejaUnCompte")} <a href="${url.loginUrl}">${msg("emineSeConnecter")}</a></p>
        </form>
        <script type="module" src="${url.resourcesPath}/js/passwordVisibility.js"></script>
    </#if>
</@layout.registrationLayout>
