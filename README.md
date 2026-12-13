# Le Jardin de Brazzaville — Système de Réservation, Commandes & Paiement par Lien (FCFA)

Application web multipage réutilisable pour **restaurants et hôtels** au Congo-Brazzaville, optimisée pour smartphones Android, sans intégration automatique de paiement par API dans cette version.

---

## 1. Fonctionnalités principales

- **Restaurant** :
  - Page d'accueil, carte complète (`#/menu`) avec catégories modifiables et recherche, fiche plat (prix FCFA, disponibilité, stock).
  - Panier, commandes à emporter ou en livraison avec frais configurables, validation des prix et stocks côté serveur.
  - Réservations de tables indépendantes (`#/reservation`) avec statuts réels (`En attente`, `Confirmée`, `Refusée`).
- **Hôtel (module activable)** (`#/hotel`) :
  - Catalogue des chambres avec photos, équipements, capacité et tarif par nuit en FCFA.
  - Sélection des dates d'arrivée et de départ, calcul automatique du nombre de nuits et du montant total.
  - **Protection anti-double-réservation** côté serveur sur les périodes qui se chevauchent.
  - Statuts de séjour réels : `En attente`, `Confirmée`, `Refusée`, `Annulée`.
- **Paiement par lien & vérification manuelle** :
  - Aucune intégration API automatique ni fausse confirmation : revenir sur le site après un paiement ne confirme jamais la transaction.
  - Moyens de paiement configurables en administration (**MTN Mobile Money**, **Airtel Money**, **Lien marchand**, **Paiement sur place**) — aucun lien générique inventé.
  - Association d'un lien HTTPS valide à chaque commande ou réservation, bouton **« Ouvrir le lien de paiement »**, et procédure de **vérification manuelle** enregistrant le nom du vérificateur (`verifiedBy`) et l'horodatage (`verifiedAt`).
- **Reçu PDF & Vérification QR Code** :
  - Génération de reçus PDF téléchargeables (`jspdf` + `qrcode`) distinguant clairement **Reçu de demande / réservation (Paiement en attente)** et **Reçu de paiement confirmé**.
  - Chaque reçu embarque un QR code unique à jeton non prévisible ouvrant `#/verifier/<token>` (sans aucune donnée personnelle sensible du client : ni nom, ni téléphone, ni adresse).

---

## 2. Publier en dépôt GitHub public & tester avec un autre compte

Ce dépôt est conçu pour être publié directement en **dépôt GitHub public** sans fuite de secrets :

```bash
git init
git status
# Vérifiez que .env et data/ ne sont PAS listés (.gitignore les exclut)
git add .
git commit -m "Initial commit: Restaurant & Hotel link-based booking system"
git branch -M main
git remote add origin https://github.com/<VOTRE_COMPTE>/<VOTRE_DEPOT>.git
git push -u origin main
```

1. Vérifiez avant chaque `git push` que `git ls-files | grep env` n'affiche que `.env.example`.
2. Sur GitHub : ouvrez **Settings → Pages → Source : GitHub Actions**.
3. Le workflow `.github/workflows/deploy-demo.yml` publiera automatiquement la version **DEMO statique** sur `https://<VOTRE_COMPTE>.github.io/<VOTRE_DEPOT>/`.
4. **Test depuis un autre compte ou navigateur** :
   - N'importe quel navigateur ou compte mail peut ouvrir l'URL publique GitHub Pages ou cloner le dépôt public.
   - **Important** : en mode DEMO statique (GitHub Pages seul), les commandes, chambres modifiées et vérifications sont stockées localement dans le navigateur (`localStorage`) de chaque appareil/profil. Pour que deux comptes ou deux téléphones partagent exactement les mêmes réservations et scannent des QR codes vérifiables à distance, hébergez le serveur Node.js (`server.ts`).

---

## 3. Solutions d'hébergement backend (Production partagée)

| Option | Coût mensuel | Usage recommandé |
| :--- | :--- | :--- |
| **GitHub Pages seul (DEMO)** | **0 FCFA** | Démonstration publique statique, tests UI, zéro serveur. Données locales par navigateur. |
| **Render / Koyeb (Offre gratuite)** | **0 FCFA** | Tests multi-appareils et QR codes distants (attention : mise en veille après inactivité et disque éphémère sur offre gratuite). |
| **VPS Node.js (Hetzner / Contabo / DigitalOcean)** | **~3 000 à 5 000 FCFA / mois** (4–7 €) | Production réelle pour un restaurant/hôtel : persistance disque fiable (`data/store.json` ou base de données), disponibilité 24h/24, HTTPS inclus. |

---

## 4. Installation locale & Test sur Android

```bash
npm install
cp .env.example .env
# Renseignez ADMIN_PASSWORD et ADMIN_SESSION_SECRET dans .env (jamais commité)
npm run dev
```

Sur un téléphone Android connecté au même réseau Wi-Fi, ouvrez Chrome sur `http://<IP_LOCALE>:3000`.
