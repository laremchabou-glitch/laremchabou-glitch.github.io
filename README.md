# AM Operations

**Système personnel d’opérations et de productivité**, un poste de commandement mobile pour un gestionnaire de parc dans une société de services pétroliers.

Application React + TypeScript, installable (PWA), **100 % hors ligne**, données stockées localement dans IndexedDB. Aucune API payante, aucune dépendance à une IA, aucune donnée envoyée sur Internet.

---

## 1. Ce qui est livré (v1.0)

### Phase 1 : complète
| Module | Fonctions |
|---|---|
| **Tableau de bord** | Date/heure, 3 priorités du jour, rendez-vous, urgentes, en retard, demandes en attente, appels à rappeler, déléguées, incidents ouverts, clés avec moi, véhicules à surveiller, taux de réalisation, indicateur de charge, bannière d’urgence |
| **Saisie rapide (+)** | Tâche, appel, demande, incident, mouvement de clé, note/décision, rappel, en moins de 10 s. Modèles intégrés + modèles personnels (★). Annulation immédiate |
| **Tâches** | Tous les champs demandés (N° unique, demandeur, R/A/I, véhicule, employé, document, durée, suivi, prochaine action…), 8 statuts, **score de priorité** (urgence, impact, sécurité, échéance) avec priorité modifiable, vues Jour / Liste / Kanban / **Eisenhower** / Semaine / Calendrier, récurrence, dépendances, historique, détection automatique des retards, filtres, recherche, tri, enregistrement automatique |
| **Appels & demandes** | Registre complet, « À rappeler » (avec retards), créer une tâche depuis un appel, résoudre, planifier le rappel, déléguer, ajouter un suivi, bouton Appeler (lien `tel:`, sans accès au journal d’appels) |
| **Clés** | Clés société / personnelles, 7 statuts, détenteur, retour prévu, registres de remise et de retour, historique des mouvements, alertes de retour en retard, recherche par véhicule/détenteur, export PDF/Excel |
| **Ma journée** | Démarrage (5 vérifications + 3 priorités, bouton Suggérer), pendant la journée (journal des décisions), clôture (revue, report en un clic, priorités de demain), **revue en un clic** avec génération du rapport PDF, revue hebdomadaire |
| **Équipement & check-lists** | Équipement personnalisable, 6 check-lists (chambre, bureau, terrain, conduite, voyage, fin de journée) remises à zéro chaque jour, rappels de charge |
| **Mode conduite** | Écran plein, message de sécurité, saisie autorisée seulement après confirmation d’arrêt |
| **Mode urgence** | Incidents critiques → sécurité → tâches critiques → échéances < 2 h → responsables (avec téléphone), aide au tri faire / déléguer / attendre / escalader |

### Caisse & dépenses (v1.1)
| Fonction | Détail |
|---|---|
| **Fonds reçus** | Chaque somme remise par le responsable (avance, réapprovisionnement) : montant, remis par, date, mode (espèces, chèque, virement), référence, photo du bon d’entrée signé |
| **Dépenses** | N° de pièce automatique (E-0001…), montant, désignation, quantité/unité, catégorie (16), pour qui, véhicule, fournisseur (chez qui) + NIF/RC, type de pièce (facture, bon de transaction commerciale, bon de livraison, ticket, sans pièce), N° du bon, « payé avec la caisse » ou non |
| **Photos des bons** | Appareil photo ou galerie, plusieurs photos par dépense, compression automatique (~150–400 Ko), visionneuse, stockage local, incluses dans la sauvegarde JSON |
| **Solde en temps réel** | Fonds reçus − dépenses payées par la caisse ± écarts d’arrêté. Solde négatif = argent avancé de votre poche |
| **Contrôles** | Alerte solde bas, dépenses sans justificatif (> 24 h), doublon de N° de bon, plafond par dépense, rappel d’arrêté après 30 jours |
| **Filtres** | Aujourd’hui, hier, 7 jours, ce mois, mois dernier, tout, dates libres + catégorie, véhicule, recherche, « sans justificatif ». Totaux par jour |
| **Arrêté de caisse** | Comptage (montant ou billets/pièces), comparaison au solde théorique, écart (manquant/excédent), verrouillage de la période, annulation possible du dernier arrêté |
| **Rapports** | État des dépenses, livre de caisse (solde après chaque mouvement), arrêté + demande de réapprovisionnement : PDF avec **photos des bons en annexe** et **cases de signature**, Excel, CSV |
| **Analyse** | Par catégorie, fournisseur, véhicule, bénéficiaire ; moyenne par jour ; taux de justification |

Méthode retenue : système de **caisse à montant fixe (imprest)** facultatif. Si un montant fixe est défini dans Paramètres, l’application calcule le montant à demander pour reconstituer la caisse.

### Synchronisation cloud (v1.2, Supabase)
- **Hors ligne d’abord** : le téléphone reste la copie principale ; la synchronisation tourne en arrière-plan (au démarrage, toutes les 90 s, au retour du réseau, quand l’application passe en arrière-plan, et 6 s après une modification).
- **Compte unique** (e-mail + mot de passe, Supabase Auth). Un déclencheur côté serveur refuse toute création d’un second compte.
- **Sécurité** : table `records` protégée par Row Level Security (chaque compte ne voit que ses lignes) ; photos des bons dans le bucket privé `receipts/<id utilisateur>/…`. La clé publique intégrée à l’application est faite pour être publique.
- **Fonctionnement** : chaque enregistrement local est envoyé sous forme JSON ; une empreinte par enregistrement détecte les changements ; les suppressions sont propagées ; en cas de modification simultanée du même élément, la modification locale l’emporte.
- **Non synchronisé** : données de démonstration, réglages propres à l’appareil (thème, langue, notifications).
- **Nouvel appareil** : écran d’accueil → « J’ai déjà un compte » → toutes les données et photos sont rechargées.
- **Restaurer une sauvegarde JSON** remplace ensuite la copie cloud. **Tout effacer** n’efface que l’appareil.
- Projet Supabase : `my-operations-os` (Francfort). Pour changer de projet, définissez `VITE_SUPABASE_URL` et `VITE_SUPABASE_KEY` au moment du build (voir `src/config.ts`).
- Réglage à faire une fois dans Supabase : *Authentication → URL Configuration → Site URL* = l’adresse Netlify, pour que le lien de confirmation d’e-mail ramène vers l’application.

### Phases 2 et 3 : déjà incluses en version de base
- **Incidents** : fiche complète, gravité, HSE, **5 Pourquoi**, cause racine, actions corrective/préventive (→ tâches liées), délai de résolution.
- **Personnel** : disponibilité, absences, tâches confiées, délégation **RACI**, renommage propagé partout.
- **Véhicules** : statut, kilométrage, carburant, assurance, contrôle technique, vidange (date et km), détenteur de clé, alertes d’expiration.
- **Centre de notifications** : 9 catégories activables, heures calmes, notifications système optionnelles.
- **Recherche globale** sur tous les modules (immatriculation, téléphone, nom, décision…).
- **Rapports** : journalier, activité sur période (hebdo/mensuel), tâches en attente, délégation, clés, appels, incidents, flotte, avec filtres date / personne / véhicule / catégorie / statut et export **PDF, Excel (.xlsx), CSV, impression**.
- **Sauvegarde / restauration JSON**, données de démonstration supprimables en un clic.
- **FR / EN / AR** avec mise en page RTL, thème clair/sombre/système.

Pas encore construit : centre de formation, simulateur de décision, registre d’amélioration continue (Kaizen), portfolio de réalisations, tableau KPI graphique. Voir `ROADMAP.md`.

---

## 2. Installation (développement)

Prérequis : **Node.js 20+**.

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # PWA de production → dist/
npm run preview      # tester le build
npm run build:single # un seul fichier HTML autonome → dist-single/index.html
npm run typecheck
```

---

## 3. Déploiement sur Netlify

**Option A : glisser-déposer (le plus simple, sans Node.js)**
1. Décompresser `my-operations-os-netlify.zip` (application déjà compilée), ou lancer `npm install && npm run build` pour produire `dist/`.
2. Ouvrir https://app.netlify.com/drop et déposer le dossier obtenu.
3. Netlify fournit une adresse `https://xxxx.netlify.app`.

**Option B : depuis Git**
1. Pousser ce dossier sur GitHub/GitLab.
2. Netlify → *Add new site → Import an existing project*.
3. Les réglages sont lus depuis `netlify.toml` (commande `npm run build`, dossier `dist`).

HTTPS est obligatoire pour l’installation PWA et le hors-ligne ; Netlify le fournit automatiquement.

---

## 4. Installer sur Android (PWA)

1. Ouvrir l’adresse Netlify dans **Chrome** sur le téléphone.
2. Menu ⋮ → **Installer l’application** (ou « Ajouter à l’écran d’accueil »).
3. L’icône **AM Operations** apparaît : l’application s’ouvre en plein écran et fonctionne **sans réseau** après le premier chargement.
4. Dans l’application : **Plus → Paramètres → Protéger le stockage** (demande au navigateur de ne pas effacer les données).
5. Optionnel : activer les notifications système dans Paramètres.

Mise à jour : l’application se met à jour automatiquement au prochain lancement avec réseau.

Pour un APK plus tard, la PWA peut être empaquetée telle quelle avec **Capacitor** ou **Bubblewrap (TWA)**, sans réécriture.

---

## 5. Sauvegarde et restauration

- **Sauvegarder** : Plus → Paramètres → *Sauvegarder (JSON)*. Le fichier contient **toutes** les données (tâches, appels, clés, mouvements, personnel, véhicules, incidents, notes, check-lists, caisse, **photos des bons**, réglages). Avec beaucoup de photos, le fichier peut peser plusieurs Mo.
- **Restaurer** : Paramètres → *Restaurer* → choisir le fichier. ⚠️ Remplace toutes les données actuelles (confirmation demandée).
- **Changer de téléphone** : sauvegarder sur l’ancien, copier le fichier, restaurer sur le nouveau.
- Recommandation : une sauvegarde par semaine (jeudi, pendant la revue hebdomadaire), conservée sur un support sûr.

---

## 6. Limites (assumées et visibles dans l’application)

| Sujet | Situation |
|---|---|
| Notifications | Les rappels **internes** (centre de notifications, badges, alertes) fonctionnent toujours, hors ligne. Les notifications **système** s’affichent quand l’application est ouverte ou récemment en arrière-plan. De vraies notifications programmées application fermée nécessitent un serveur push (Phase 5). |
| PDF | Le PDF direct utilise les polices standard (alphabet latin). Pour un rapport **en arabe** : *Imprimer → Enregistrer en PDF*. Excel et CSV gèrent l’arabe. |
| Appels | Pas d’accès au journal d’appels du téléphone (choix de confidentialité) : saisie manuelle rapide. |
| Stockage | Local à l’appareil ; copie cloud si vous êtes connecté (Paramètres → Synchronisation cloud). Sans connexion : faites des sauvegardes JSON. |
| Synchronisation | Fonctionne dans l’application installée (Netlify / APK), pas dans l’aperçu Claude. Plan Supabase gratuit : projet mis en pause après 7 jours sans activité (réactivable depuis le tableau de bord Supabase). |
| Version artifact Claude | La version ouverte dans Claude sert d’essai : ses données restent dans ce navigateur. Pour l’usage quotidien, installez la PWA (Netlify). L’impression y est désactivée (cadre restreint) ; les exports passent par la fenêtre de téléchargement de Claude. |

---

## 7. Architecture

```
src/
  db.ts          Modèle de données + schéma IndexedDB (Dexie). Enregistrements JSON simples, prêts pour une synchro.
  data.ts        Accès aux données et règles métier (création, statuts, récurrence, clés, incidents, renommage…)
  utils.ts       Dates, score de priorité, Eisenhower, alertes véhicules, recherche sans accents, téléchargements
  metrics.ts     Indicateurs du jour (réalisation, charge, listes du tableau de bord)
  alerts.ts      Centre de notifications calculé en direct (rien n’est inventé)
  reports.ts     Rapports (structure neutre) ; export.ts → PDF / XLSX / CSV / impression
  i18n.ts, strings.ts   FR / EN / AR (≈ 700 libellés)
  store.tsx      Réglages, navigation (hash), toasts avec annulation, confirmations, saisie rapide
  autosave.ts    Brouillons enregistrés automatiquement
  ui.tsx, items.tsx     Composants (feuilles, champs, listes déroulantes avec recherche, puces…)
  screens/       Un fichier par module
  cashReports.ts États de dépenses, livre de caisse, arrêté (+ annexe photos)
  sync.ts        Synchronisation Supabase (connexion, envoi/réception, photos)
  config.ts      Adresse et clé publique du projet Supabase
  attachments.ts Photos : compression, stockage, conversion pour PDF et sauvegarde
  demo.ts        Données de base (équipement, check-lists) et démo réaliste (base de Hassi Messaoud)
```

**Score de priorité** (0–100) = (urgence×8 + impact×8 + sécurité 25 + échéance [retard 25, < 4 h 20, < 24 h 15, < 48 h 10, < 72 h 5]) / 130. ≥70 Critique, ≥50 Haute, ≥30 Moyenne, sinon Basse. La priorité manuelle l’emporte toujours.

**Intégration future** : chaque entité a un `id` stable et des champs plats ; les véhicules sont liés par `vehicleId`. Un connecteur vers un logiciel de flotte ou une synchro Supabase peut lire/écrire ces tables sans changer l’interface (voir `ROADMAP.md`, phase 5).

**Sécurité** : aucune requête réseau sortante, en-têtes de sécurité dans `netlify.toml`, aucune donnée de démonstration ne contient de vraies personnes (numéros fictifs `0550 00 00 0x`).

Documentation utilisateur : **`MANUEL_UTILISATEUR.md`**. Feuille de route : **`ROADMAP.md`**.
