# Feuille de route : AM Operations

## État actuel (v1.0)
- ✅ **Phase 1** complète : tableau de bord, tâches, saisie rapide, appels, clés, routines quotidiennes, équipement, modes urgence et conduite.
- ✅ **Phase 2** en version de base : incidents (5 Pourquoi), personnel, délégation RACI, flotte légère.
- 🟡 **Phase 3** partielle : rapports et exports livrés ; tableau KPI graphique et registre d’amélioration continue à faire.
- ✅ Caisse & dépenses (v1.1) et synchronisation Supabase (v1.2) livrées.
- ⬜ **Phase 4** et le reste de la phase 5 (notifications push, connecteur flotte) à faire.

## Phase 3 : KPI et amélioration continue
- **Tableau KPI** (calculé uniquement à partir des données réelles) : taux de réalisation, réalisation à temps, temps de réponse moyen aux appels (création → résolution), délai moyen de résolution des incidents, taux de clôture des délégations, conformité des retours de clés, charge hebdomadaire, tendances mensuelles. Graphiques légers (SVG maison, sans bibliothèque lourde).
- **Registre d’amélioration** : problème, fréquence, cause racine, processus actuel, amélioration proposée, bénéfice attendu, coût, temps gagné, responsable, statut, résultat réel. Cycles **PDCA**, cartographie de processus simple, 7 gaspillages (Lean), comparaison avant/après.
- **Détection des problèmes récurrents** : regrouper automatiquement les incidents par catégorie et véhicule sur 30 jours et proposer d’ouvrir une fiche d’amélioration à partir de 3 occurrences.
- **Problème → procédure (SOP)** : transformer une fiche d’amélioration en check-list réutilisable.
- Journal des interruptions, minuteur Pomodoro, blocs de temps, temps passé par activité (appels, terrain, administratif).

## Phase 4 : développement professionnel
- **Académie** : 26 modules (gestion des opérations, flotte, logistique, Lean, Kaizen, 5S, PDCA, causes racines, KPI, risques, crises, coûts, SOP, communication, négociation, reporting, stratégie). Chaque module : explication, exemples tirés d’une base pétrolière, exercices, quiz, mise en pratique, suivi de progression. Les ressources recommandées seront **vérifiées une par une** avant d’être citées ; aucun lien inventé.
- **Simulateur de décision** : scénarios minutés (« 09 h 00 : panne, rapport demandé, carburant, clé attendue, vidange, deux absents »), classement par glisser-déposer, notation (sécurité d’abord, délégation, risques), correction commentée, difficulté croissante, historique des scores.
- **Portfolio de réalisations** : problèmes résolus, systèmes créés, coûts réduits, temps gagné, compétences ; rapports mensuels prêts pour un entretien ou une négociation salariale. Pré-rempli à partir des incidents résolus et des améliorations.

## Phase 5 : automatisation et cloud (optionnel)
- **Synchronisation Supabase** chiffrée en transit, désactivée par défaut, activée seulement avec votre accord explicite. Authentification, Row Level Security par utilisateur, journal des modifications (`updatedAt` et `deletedAt` sur chaque table) pour fusionner hors ligne et en ligne.
- **Notifications push programmées** (Web Push via une fonction serveur) pour les rappels application fermée.
- **Connecteur flotte** : import/export des véhicules, kilométrages et pleins depuis le futur logiciel de gestion de parc (CSV d’abord, API ensuite).
- **APK Android** via Capacitor ou TWA (Bubblewrap) ; widgets d’écran d’accueil « Saisie rapide » et « Clés avec moi ».
- **Assistance IA optionnelle** (jamais nécessaire au fonctionnement) : résumé de la journée, brouillon de rapport, suggestion de cause racine.

---

## Remarques sur le cahier des charges

1. **Le risque n°1 est la perte de données, pas une fonction manquante.** Un téléphone perdu ou un cache vidé peut tout effacer. La sauvegarde JSON hebdomadaire est un minimum ; la Phase 5 (synchro) doit venir **avant** l’Académie si l’application devient votre registre officiel des clés.
2. **Registre des clés = document de responsabilité.** S’il sert en cas de litige (clé perdue, véhicule endommagé), il faudra la **signature du bénéficiaire** à la remise (signature au doigt sur l’écran), ce qui rendrait le registre opposable. Proposé en Phase 3.
3. **Saisie vocale.** Au volant ou les mains prises, dicter une demande serait plus sûr que la taper. La reconnaissance vocale du navigateur peut nécessiter Internet ; à tester sur votre téléphone.
4. **Données personnelles des employés.** Absences, conflits, numéros : gardez le minimum nécessaire. Si la synchro cloud arrive, il faudra l’accord de l’entreprise.
5. **Ne pas tout construire d’un coup.** Utilisez la v1 deux à trois semaines. Les vrais besoins (quels rapports la direction lit vraiment, quelles alertes sont du bruit) décideront de l’ordre des phases suivantes.
6. **Le score de priorité est un outil, pas un juge.** Ajustez les poids après un mois d’usage réel : la sécurité doit toujours dominer, mais l’impact « opérationnel » varie selon vos chantiers.
