# État courant du projet — Voix d'Alumni Studio

> **Observé localement le 5 décembre 2026.** Production, CI distante, sauvegardes et restauration non vérifiées.

## Git et porte de validation

- Branche : `feat/lot-6a-history-dashboard`, HEAD `c4b4c0c9fdad7c7208b43e27b6ffc3783dc5ba4b` (= `origin/main`, fusion PR #5). Le Lot 6A est **non commité** dans l'arbre de travail : migration additive `0017`, `apps/api/src/history.ts` et `dashboard.ts`, `HistoryImport.tsx`, `OperationalDashboard.tsx`, `e2e/lot6a.spec.ts`, documents et captures. Aucun push, PR, merge, déploiement, import réel ni Lot 6B.
- Migration `0017` appliquée uniquement à `voix_alumni_test`, `voix_alumni_e2e` et `voix_alumni_dev` ; production inchangée.
- **Lot 6A (vérifié localement le 5 décembre 2026)** : import CSV historique avec aperçu sans écriture, rapprochement explicite et idempotence (DEC-019), porte d'import réel fermée par défaut, épisodes repris en `historique_a_verifier`, tableau de bord filtré par rôle. Fixtures synthétiques uniquement ; aucun fichier historique réel n'a été fourni ni importé.
- Tests : `format:check`, `lint`, `typecheck` réussis ; API **21/21** ; Playwright complet desktop/mobile **21 réussis, 1 ignoré, 0 échec**. Exécution sous Node 20 de l'hôte (le projet exige Node 24) ; Playwright via image Docker officielle.
- Captures : anciennes captures Lots 1–5 restaurées à l'identique ; six captures Lot 6A ajoutées. Commit local du Lot 6A autorisé et créé ; SHA par `git rev-parse HEAD`.

## Limites et prochaine action

- Les limites du Lot 5 restent valables : notice et 180 jours non approuvés, purge sans ordonnanceur, recette R2 réelle du Lot 5, droits médias réels, CI distante, sauvegardes et déploiement non vérifiés.
- Lot 6A : import réel soumis à un export autorisé, à l'examen du rapport d'aperçu et à une autorisation dédiée ; la date de dépôt des réponses importées et l'heure de #10 (25/10/2026) restent à trancher.
- Prochaine action : validation humaine du Lot 6A ; ne pas poursuivre vers le Lot 6B ni publier sans autorisation distincte.

## Rappel Lot 5 — fonctionnalités (rapport antérieur)

- Réunion et jour J : lien Teams saisi et vérifié manuellement, conducteur versionné, validation Responsable, constat explicite de séance tenue, rappels internes recalculés selon fuseau IANA. Un report suspend les rappels pendants jusqu'à reconfirmation et conserve les rappels accomplis.
- Feedback : six questions standard dont seule la note obligatoire, variantes validées, formulaire public à jeton haché, réponses liées à leur version, résultats, CSV et import historique avec prévisualisation. La copie du lien n'est pas une publication. La durée initiale de l'interface et les fixtures sont alignées sur **180 jours proposés après dépôt**, sans approbation de notice réelle. Le logo horizontal officiel est visible sur le formulaire public ; l'original privé reste hors Git.
- Une ouverture réelle est refusée côté API tant que l'accord explicite, l'identité et le contact du responsable, la base juridique, l'hébergement et le lien de notice ne sont pas configurés. Les tests E2E utilisent une notice explicitement fictive ; le texte indique qu'un commentaire libre peut identifier son auteur.
- Une commande de purge régulière est prête, **sans ordonnanceur installé** : verrou PostgreSQL, lots transactionnels, effacement des réponses expirées et des empreintes, journal des exécutions et des échecs. La purge manuelle Responsable utilise le même moteur. Les imports historiques utilisent actuellement la date d'import comme date de dépôt, faute de date source.
- Post-production : replay YouTube référencé manuellement avec droits, transcription privée TXT/VTT/SRT et relecture, citations sourcées et approuvées, remerciement distinct de sa diffusion, clôture avec checklist et dérogations motivées. Une archive refuse les mutations ordinaires en API et dans PostgreSQL ; la clôture ferme le formulaire public et révoque son jeton dans la même transaction. Une révocation de droits médias reste possible pour la Responsable avec audit. Aucune réouverture n'est disponible en V1.
- Aucune création Teams, publication YouTube, diffusion email/WhatsApp ni contact direct de Production avec un intervenant.

## Rappel Lot 5 — recette locale (rapport antérieur)

- API complète Lots 1–5 : **19/19 réussis**, 0 échec. Les tests couvrent notamment l'archive, les refus de mutation API et SQL, la révocation de droits avec audit, la fermeture du formulaire, la purge d'une réponse importée expirée, le journal d'auteur et l'idempotence.
- Playwright complet Lots 1–5, desktop/mobile : **19 réussis, 1 ignoré intentionnellement, 0 échec**. Dernière passe après la correction des droits médias et du backend des réponses répétées. Dix captures Lot 5 actualisées dans `Docs/recette/lot-5/` ; les anciennes captures Lots 1–4 régénérées automatiquement ont été restaurées. Formulaire public et feedback privé mobiles inspectés visuellement : logo chargé, notice fictive et 180 jours visibles.
- `format:check`, `lint`, `typecheck`, `build` : réussis après les derniers changements de code. Commande de purge exécutée sur la base E2E isolée : statut `completed`, 0 réponse éligible. La recette R2 du Lot 4 est issue d'un rapport antérieur ; **aucune recette R2 réelle du Lot 5 n'est revendiquée**.

## Rappel Lot 5 — limites et état à la clôture (rapport antérieur, non revérifié le 5 décembre 2026)

- La notice de `Docs/PROPOSITION_NOTICE_FEEDBACK.md` est une **proposition non approuvée**. Les 180 jours sont une orientation soumise à validation humaine. Identité/contact du responsable, base juridique, hébergement, durée des sauvegardes, modalités d'import réel, ordonnanceur et alertes de purge doivent être finalisés avant collecte réelle.
- Les sauvegardes anciennes peuvent contenir des réponses jusqu'à leur expiration propre ; restauration et repurge, stockage R2 réel du Lot 5, droits réels des médias, sécurité de configuration de production, CI distante et déploiement restent non vérifiés. Les fixtures sont synthétiques, sans participant réel.
- Commit local de clôture créé sur la branche indiquée ; SHA définitif donné par `git rev-parse HEAD`. Arbre de travail propre après commit. Prochaine porte : autorisation distincte pour toute publication ou Lot 6.
