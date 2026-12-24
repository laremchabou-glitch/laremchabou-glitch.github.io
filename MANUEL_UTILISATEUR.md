# Manuel d’utilisation : AM Operations

> Votre tête sert à décider, pas à stocker. Tout ce qui arrive est capturé en 10 secondes, puis traité au bon moment.

---

## 1. Premier lancement

1. Choisissez la langue et saisissez **votre nom**. Il sert de détenteur pour les clés « avec moi » et apparaît dans les rapports.
2. **Découvrir avec la démo** charge une base fictive réaliste (7 véhicules, 8 personnes, 10 clés, appels, incidents). **Commencer vide** démarre avec seulement votre équipement et vos check-lists.
3. Quand vous êtes prêt : **Plus → Paramètres → Supprimer les données de démonstration**. Vos propres saisies sont conservées.

## 2. L’écran

**Navigation du bas** : *Tableau de bord* · *Tâches* · **+** (saisie rapide) · *Opérations* (appels, clés, incidents, véhicules, personnel, urgence) · *Plus* (ma journée, équipement, notes, notifications, recherche, rapports, mode conduite, guide, paramètres).

En haut : 🔍 recherche globale · 🔔 notifications (le chiffre compte les alertes importantes, rouge s’il y a du critique) · 🚗 mode conduite.

Sur ordinateur, un menu latéral remplace la barre du bas. Raccourcis : **N** = saisie rapide, **/** = recherche.

## 3. La routine quotidienne (10 minutes au total)

### Le matin (5 min) : *Plus → Ma journée*
1. Cochez les 5 vérifications : tâches en cours, urgences, clés, disponibilité des véhicules, rendez-vous et rappels. Chaque ligne affiche les chiffres du moment ; touchez-la pour ouvrir le module.
2. Fixez **3 priorités**. *Suggérer* propose les 3 tâches au meilleur score ; modifiez-les librement.
3. Touchez **Journée lancée**.

### Pendant la journée : capturer, pas mémoriser
- **Bouton +** : choisissez le type, tapez une phrase, *Enregistrer*. Les détails se complètent plus tard.
- Après chaque **appel** : + → *Appel*, nom, demande, « Rappel nécessaire » avec une échéance (+15 min, +1 h, aujourd’hui…).
- Chaque **clé remise** : + → *Clé* → *Remise à…* → nom → retour prévu.
- Chaque **décision importante** : *Ma journée → Décisions importantes* ou + → *Note* → « C’est une décision importante ». Vous la retrouverez dans la recherche et les rapports.
- Un message « Enregistré · ANNULER » apparaît 6 secondes après chaque action : une erreur se corrige d’un geste.

### Le soir (5 min) : *Ma journée → Clôture*
1. Revoyez ce qui est terminé et ce qui ne l’est pas. **Tout reporter à demain 9 h** en un geste si nécessaire.
2. Contrôlez **les clés en votre possession** et les **rappels en attente**.
3. Fixez les **3 priorités de demain**, notez un court bilan.
4. **Revue en un clic** : la journée est clôturée et le **rapport journalier PDF** est généré.

### Chaque jeudi : revue hebdomadaire
*Ma journée → Revue hebdomadaire* : rapport de la semaine (PDF/Excel), délégations en retard, incidents récurrents, puis *Revue hebdo faite*. Faites aussi votre **sauvegarde JSON** à ce moment-là.

## 4. Les modules en détail

### Tâches
- **Vues** : *Jour* (en retard → aujourd’hui → en cours → nouvelles), *Liste* (filtres), *Kanban* (changez le statut avec le menu sous chaque carte), *Matrice* d’Eisenhower, *Semaine* (planifier les tâches sans date), *Calendrier* (points bleus = tâches, rouges = retard, orange = rappels).
- **Score de priorité** sur 100, calculé à partir de l’urgence (1–5), de l’impact opérationnel (1–5), de la case *Sécurité (HSE)* et de la proximité de l’échéance. Le système **suggère**, vous **décidez** (« Ma priorité »).
- **Fiche tâche** : tout est enregistré automatiquement. Boutons : Démarrer, Terminer, En attente, Déléguer, Bloquée, Annuler la tâche, Dupliquer, Supprimer.
- **Dépendances** : une tâche dépendante ne peut pas être terminée tant que les précédentes sont ouvertes.
- **Récurrence** : quotidienne, hebdomadaire ou mensuelle. La prochaine occurrence est créée quand vous terminez la tâche.
- **Historique** : chaque changement de statut est daté.

### Déléguer sans tout porter (RACI)
Fiche tâche → **Déléguer** : *Responsable (R)* qui exécute, *Approbateur (A)* qui valide, *À informer (I)*, échéance et **date de suivi**. La tâche passe en « Déléguée » et revient dans les notifications à la date de suivi. Rapport dédié : *Rapports → Rapport de délégation*.

### Appels & demandes
- Onglets : *À rappeler* (triés par échéance, retards en rouge), *En cours*, *Résolues*, *Toutes*.
- Fiche : Appeler, **Marquer résolu**, **Créer une tâche** (reprend demandeur, véhicule, urgence), **Planifier le rappel**, **Déléguer**, **Ajouter un suivi** (journal daté).
- Une demande sans suite depuis 24 h apparaît dans les notifications.

### Clés
- Onglets : *Avec moi*, *Remises*, *Société*, *Personnelles*, *Toutes*, *Mouvements*.
- **Mouvement** : Remise à… (chauffeur ou responsable, retour prévu), Reçue, Restituée, Déposée au bureau, Perdue, Archivée. Chaque mouvement est horodaté dans l’historique.
- Un retour en retard affiche une **bannière rouge** et une alerte critique.
- **Export** du registre et des mouvements en PDF / Excel / CSV.

### Incidents
1. Déclarez vite (+ → Incident), avec la gravité et la case HSE si nécessaire.
2. Notez l’**action immédiate** et le **responsable**.
3. Une fois le calme revenu, faites les **5 Pourquoi** jusqu’à une cause sur laquelle vous pouvez agir, puis remplissez la **cause racine**.
4. Créez une **tâche corrective** (le problème d’aujourd’hui) et une **tâche préventive** (pour qu’il ne revienne pas : procédure, check-list, formation).
5. *Marquer résolu* : le délai de résolution est calculé automatiquement.

### Caisse & dépenses (*Opérations → Caisse & dépenses*)
**L’argent remis par le responsable** : *Fonds reçus* → montant, remis par, mode, référence. Photographiez le bon d’entrée signé. Le solde de caisse augmente immédiatement.

**Chaque achat** (moins de 15 secondes) : **+ → Dépense**
1. Montant.
2. Ce que vous avez acheté (modèles : Carburant, Eau minérale, Fournitures…).
3. Catégorie, fournisseur (chez qui), N° du bon, type de pièce.
4. **Photo** du bon tout de suite : le papier se perd, la photo reste.
5. *Plus de détails* : pour qui, véhicule, « payé avec la caisse » (à décocher si payé autrement : la dépense est enregistrée mais ne diminue pas la caisse).

**Le solde** est en haut de l’écran Caisse. Rouge = négatif : vous avancez votre propre argent, demandez le remboursement.

**Trouver une dépense** : filtres par jour, semaine, mois ou dates libres, catégorie, véhicule, recherche (fournisseur, N° de bon, bénéficiaire), et « Seulement sans justificatif ». Chaque jour affiche son total.

**Arrêter la caisse** (chaque semaine ou fin de mois, et avant de remettre la caisse à quelqu’un) :
1. *Arrêter la caisse* → comptez l’argent (montant total, ou par billets et pièces).
2. L’application affiche l’écart avec le solde théorique (manquant ou excédent).
3. *Enregistrer l’arrêté* : les dépenses de la période sont verrouillées (montant et date).
4. Onglet *Arrêtés* → PDF : arrêté + **demande de réapprovisionnement** avec la liste des dépenses, les totaux par catégorie, les cases de signature et les **photos des bons en annexe**. À remettre au responsable.

**Rapports** : *État des dépenses* (avec ou sans photos), *Livre de caisse* (entrées, sorties, solde après chaque mouvement), en PDF, Excel ou CSV. Également dans *Plus → Rapports*.

**Paramètres → Caisse** : montant fixe de la caisse (facultatif), seuil d’alerte solde bas, plafond par dépense, devise.

Règles d’or :
- **Une dépense = une pièce justificative.** Entre entreprises, la loi algérienne impose la facture (décret exécutif 05-468) ; le bon de transaction commerciale peut en tenir lieu dans certains cas. Sans pièce : faites signer un bon de caisse.
- Notez le **NIF/RC** du fournisseur quand il figure sur la facture.
- Ne mélangez jamais l’argent de la caisse et votre argent personnel.
- Arrêtez la caisse **avant** de demander un réapprovisionnement.

### Véhicules
Statut, chauffeur, kilométrage, carburant, assurance, contrôle technique, vidange (date et/ou km), lieu, problèmes. Alertes : expiré = rouge, moins de 15 jours (vidange : 7 jours ou 500 km) = orange. La fiche affiche aussi le détenteur de la clé, les tâches, appels et incidents liés.

### Personnel
Disponibilité (disponible, occupé, en mission, absent jusqu’au…), poste, téléphone, responsabilités, tâches confiées. Renommer une personne met à jour son nom partout.

### Équipement & check-lists
- 6 check-lists prêtes : avant de quitter la chambre, avant de quitter le bureau, avant une mission terrain, avant de conduire, avant un voyage, fin de journée. Elles se remettent à zéro chaque jour.
- *Modifier* : ajouter, renommer, réordonner des éléments, ou en ajouter depuis votre équipement.
- **Charge** : pour chaque appareil rechargeable, touchez *Chargé* après la charge. Au-delà du délai choisi (20 h par défaut), un rappel apparaît.

### Mode urgence
Accessible depuis la bannière rouge du tableau de bord ou *Opérations*. Il n’affiche que : 1. incidents critiques, 2. sécurité, 3. tâches critiques, 4. échéances de moins de 2 h (rappels et clés en retard compris), 5. personnes responsables avec leur téléphone. En bas, une aide au tri : *je fais moi-même / je délègue / ça peut attendre / je refuse ou j’escalade*.

### Mode conduite
Touchez 🚗. L’écran n’affiche plus qu’un message de sécurité. Pour saisir, il faut confirmer que vous êtes **arrêté en sécurité**. Activez aussi le mode « Ne pas déranger au volant » d’Android.

### Notes & rappels
Trois onglets : *Rappels* (cocher, reporter +1 h ou à demain), *Notes*, *Décisions*.

### Recherche
🔍 : une immatriculation, un nom, un numéro de téléphone, une clé, un mot d’une décision. Les résultats sont groupés par module.

### Rapports & exports
*Plus → Rapports* : choisissez le type, la période (aujourd’hui, hier, semaine, mois, 30 jours ou dates libres) et les filtres (personne, véhicule, catégorie, statut). Aperçu à l’écran puis **PDF**, **Excel**, **CSV** ou **Imprimer**.
> En arabe, utilisez *Imprimer → Enregistrer en PDF* : le PDF direct ne contient que l’alphabet latin.

## 5. Synchronisation cloud
1. **Plus → Paramètres → Synchronisation cloud → Créer mon compte** (une seule fois) : e-mail + mot de passe d’au moins 8 caractères.
2. Ouvrez l’e-mail de confirmation et cliquez sur le lien, puis revenez dans l’application et **connectez-vous**.
3. C’est tout : l’icône ☁ verte en haut indique que tout est à jour. Hors réseau, l’icône devient orange et les modifications partent automatiquement au retour d’Internet.
4. **Nouveau téléphone / APK** : à l’écran d’accueil, choisissez **J’ai déjà un compte** → vos données et les photos des bons reviennent.
5. **Mot de passe oublié** : sur l’écran de connexion, saisissez l’e-mail puis *Mot de passe oublié ?*.
- Les données de démonstration ne sont jamais envoyées dans le cloud.
- Se déconnecter n’efface rien.

## 6. Paramètres
- Langue (FR / EN / العربية), thème, premier jour de la semaine (dimanche par défaut), horaires de travail (utilisés par l’indicateur de charge et les rappels de revue).
- Notifications : catégories, notifications système, heures calmes, délai de rappel de charge.
- Données : sauvegarde / restauration JSON, protection du stockage, données de démo, tout effacer (double confirmation).

## 7. Bonnes pratiques d’un futur Operations Manager
1. **Capturer tout, tout de suite.** Ce qui n’est pas noté sera oublié au troisième appel.
2. **Une seule liste de vérité.** Pas de papiers volants : le carnet sert seulement de secours.
3. **Déléguer avec une date de suivi**, sinon ce n’est pas déléguer, c’est espérer.
4. **Traiter la cause, pas seulement le symptôme** : un incident qui revient deux fois mérite ses 5 Pourquoi.
5. **Clôturer chaque journée.** Les rapports accumulés deviennent la preuve de vos résultats pour une promotion.
6. **Sauvegarder chaque jeudi.**

## Rappels push et montre connectée

Les rappels peuvent arriver **même quand l’application est fermée** : le cloud (Supabase) vérifie toutes les 5 minutes vos échéances de tâches, rappels d’appel, rappels et retours de clés, et envoie une notification au bon moment. Chaque jour à 7 h 30, un résumé indique les tâches en retard, les échéances du jour, les appels à rappeler et les documents de véhicule à renouveler.

**Activer :** Paramètres › Notifications › « Rappels même application fermée » › *Activer les rappels push*, puis autoriser. Le bouton *Envoyer une notification de test* vérifie que tout fonctionne. Il faut être connecté à la synchronisation cloud, car les rappels sont calculés à partir des données synchronisées.

Les heures calmes, la langue et les catégories de notifications choisies sont respectées.

**Montre connectée (Haino Teko, etc.) :** dans l’application compagnon de la montre, autorisez les notifications de *Chrome* et d’*AM Operations*. La montre vibre alors à chaque rappel. Le bouton *Appeler* d’un appel passe par la montre si elle gère les appels Bluetooth.

## Boutons dans Telegram

Sous chaque rappel Telegram : **✅ Fait**, **⏰ +1 h** (reporter d’une heure) et **Ouvrir**. Les check-lists ont **✅ Tout coché**, et le rappel de charge a **🔋 Tout chargé**. Le changement est enregistré dans le cloud, puis le téléphone le récupère à la prochaine synchronisation. Une modification faite entre-temps sur le téléphone reste prioritaire.

## Dictée vocale

Dans la saisie rapide (+), touchez **🎤 Dicter**, choisissez la langue (العربية / Français), puis parlez. Exemples :
- « اشتريت زيت محرك 4500 دينار من محطة نفطال » → dépense de 4 500 DA, fournisseur « محطة نفطال », catégorie lubrifiants ;
- « ذكرني غدا الساعة 10 نجيب الوثائق » → rappel demain à 10 h ;
- « appeler Farid à 16h30 pour le véhicule » → appel à rappeler à 16 h 30.

Vérifiez toujours les champs avant d’enregistrer. La dictée demande Internet.

## Verrouillage

Pour l’activer : Paramètres › Verrouillage de l’application. Choisissez un code de 4 à 6 chiffres, puis ajoutez l’empreinte si le téléphone le permet. Choisissez aussi le délai avant reverrouillage (immédiat, 1, 5 ou 15 min). Le code reste sur le téléphone et fonctionne hors ligne.

**Code oublié ?** Les données du téléphone sont effacées et vous êtes déconnecté. Reconnectez-vous ensuite : tout ce qui a été synchronisé revient du cloud.
