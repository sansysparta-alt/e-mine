<#--
  e-mine · « Mes informations » (lot 7, recette du lot 6-ter, constat 3 ; charte F1 à F5, B1, B2).
  Page de mise à jour du profil demandée depuis « Mon profil » (kc_action=UPDATE_PROFILE) :
  l'investisseur modifie son prénom, son nom et son téléphone ; l'e-mail, identifiant, est affiché
  en lecture seule (realm : e-mail comme identifiant, identifiant non modifiable). L'API recopie
  ensuite ces valeurs dans sa fiche. Astérisque collé au libellé ; erreur sous le champ.
-->
<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=messagesPerField.exists('global') displayRequiredFields=true; section>
    <#if section = "header">
        ${msg("emineProfilTitre")}
    <#elseif section = "form">
        <#assign champs = profile.attributesByName>
        <#macro champ nom libelle manquant type="text" autocomplete="" aide="">
            <#assign attribut = champs[nom]!>
            <#assign enErreur = messagesPerField.existsError(nom)>
            <div class="${properties.kcFormGroupClass!} emine-champ">
                <label for="${nom}" class="${properties.kcLabelClass!}">${libelle}&nbsp;<span class="required" aria-hidden="true">*</span></label>
                <#if aide?has_content><p id="aide-${nom}" class="emine-aide-champ">${aide}</p></#if>
                <input type="${type}" id="${nom}" name="${nom}" class="${properties.kcInputClass!}"
                       value="${(attribut.value!'')}" required aria-required="true"
                       <#if autocomplete?has_content>autocomplete="${autocomplete}"</#if>
                       aria-invalid="<#if enErreur>true</#if>"
                       aria-describedby="<#if aide?has_content>aide-${nom} </#if><#if enErreur>erreur-${nom}</#if>"/>
                <#if enErreur>
                    <span id="erreur-${nom}" class="${properties.kcInputErrorMessageClass!}" aria-live="polite">
                        <#if (attribut.value!'')?has_content>${kcSanitize(messagesPerField.get(nom))?no_esc}<#else>${msg(manquant)}</#if>
                    </span>
                </#if>
            </div>
        </#macro>

        <form id="kc-update-profile-form" class="${properties.kcFormClass!}" action="${url.loginAction}" method="post" novalidate>
            <div class="emine-ligne-champs">
                <@champ nom="firstName" libelle=msg("firstName") manquant="missingFirstNameMessage" autocomplete="given-name"/>
                <@champ nom="lastName" libelle=msg("lastName") manquant="missingLastNameMessage" autocomplete="family-name"/>
            </div>
            <@champ nom="telephone" libelle=msg("emineTelephone") manquant="emineTelephoneManquant" type="tel" autocomplete="tel" aide=msg("emineTelephoneAide")/>
            <#-- E-mail : identifiant, en lecture seule (aucun champ envoyé). -->
            <#assign courriel = (champs["email"].value)!((user.email)!"")>
            <#if courriel?has_content>
                <div class="${properties.kcFormGroupClass!} emine-champ">
                    <p class="emine-libelle-lecture">${msg("emineProfilEmail")}</p>
                    <p class="emine-valeur-lecture">${courriel}</p>
                    <p class="emine-aide-champ">${msg("emineProfilEmailAide")}</p>
                </div>
            </#if>
            <div id="kc-form-buttons" class="${properties.kcFormButtonsClass!}">
                <input class="${properties.kcButtonClass!} ${properties.kcButtonPrimaryClass!} ${properties.kcButtonBlockClass!} ${properties.kcButtonLargeClass!}" type="submit" value="${msg("emineProfilEnregistrer")}"/>
            </div>
            <#if isAppInitiatedAction??>
                <p class="emine-lien-secondaire">
                    <button type="submit" name="cancel-aia" value="true" formnovalidate class="emine-bouton-lien">${msg("emineProfilRetour")}</button>
                </p>
            </#if>
        </form>
    </#if>
</@layout.registrationLayout>
