# Le Jardin de Brazzaville — Application Restaurant & Intégration OpenPay

Application web multipage de démonstration pour un restaurant fictif à Brazzaville (République du Congo), adaptée aux smartphones Android, avec séparation stricte entre le **Mode DEMO (statique, gratuit sur GitHub Pages)** et le **Mode PRODUCTION (serveur Node.js/Express + OpenPay vérifié)**.

## 1. Pages de l'application

1. **Accueil** (`#/`) : Présentation, plat du jour, plats populaires, horaires (`Africa/Brazzaville`), adresse fictive et WhatsApp de démonstration.
2. **Menu** (`#/menu`) : Carte complète uniquement, filtrable par recherche et 8 catégories modifiables en administration (*Petit déjeuner*, *Entrées*, *Riz et accompagnements*, *Plats principaux*, *Grillades*, *Boissons*, *Glaces*, *Desserts*).
3. **Réservation de table** (`#/reservation`) : Formulaire indépendant (date, heure, personnes, coordonnées) avec suivi réel du statut (`En attente`, `Confirmée`, `Refusée`).
4. **Commande et livraison** (`#/commander`) : Panier, choix retrait/livraison, frais configurables, récapitulatif, référence unique, lien de paiement OpenPay (manuel ou API en Production) et bloc isolé **SIMULATION — AUCUN ARGENT TRANSFÉRÉ**.
5. **Suivi de commande** (`#/suivi`) : Consultation par référence + code/téléphone, affichage du lien OpenPay transmis par le restaurant, vérification serveur OpenPay.
6. **Administration** (`#/admin`) : Gestion des catégories, plats, prix, disponibilités, horaires, frais de livraison, réservations et lien de paiement OpenPay manuel par commande.

---

## 2. Architecture et budget 0 FCFA : DEMO vs PRODUCTION

### Pourquoi GitHub Pages ne suffit pas pour la PRODUCTION ?
GitHub Pages ne sert que des fichiers statiques (HTML/CSS/JS). Il est impossible d'y héberger un serveur Node.js pour protéger `OPENPAY_API_KEY`, `OPENPAY_CALLBACK_SECRET` ou `ADMIN_PASSWORD`, ni de recevoir des webhooks OpenPay ou valider les prix côté serveur.

### Comment déployer gratuitement (0 FCFA) ?
- **Version DEMO (GitHub Pages gratuit)** :
  - Utilise `npm run build:demo` (`VITE_APP_MODE=demo`).
  - Aucune clé OpenPay ni backend requis. Les données fictives sont stockées dans le navigateur (`localStorage`).
  - Le paiement reste uniquement en simulation (**SIMULATION — AUCUN ARGENT TRANSFÉRÉ**) et l'administration est clairement identifiée comme **Administration de démonstration**.
- **Version PRODUCTION (hébergement Node gratuit + OpenPay)** :
  - Déployez l'application complète (`npm run build` + `npm start`) sur un hébergeur Node gratuit (ex. Render Free Web Service, Koyeb Free, ou un VPS) — ou hébergez uniquement le serveur Express sur Render/Koyeb et pointez `VITE_API_URL` vers son URL HTTPS.
  - Les secrets (`OPENPAY_API_KEY`, `OPENPAY_CALLBACK_SECRET`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`) sont renseignés uniquement dans les variables d'environnement de l'hébergeur.

---

## 3. Préparer le dépôt GitHub public sans fuite de secrets

```bash
git init
git status
# Vérifiez que .env et data/ ne sont PAS listés (ils sont ignorés par .gitignore)
git add .
git commit -m "Initial commit: Le Jardin de Brazzaville (demo + production)"
git branch -M main
git remote add origin https://github.com/<VOTRE_COMPTE>/<VOTRE_DEPOT>.git
git push -u origin main
```

1. Vérifiez avant chaque `git push` qu'aucun fichier `.env` réel n'est suivi (`git ls-files | grep env` ne doit afficher que `.env.example`).
2. Sur GitHub : **Settings → Pages → Source : GitHub Actions**. Le workflow `.github/workflows/deploy-demo.yml` publiera automatiquement la version **DEMO** gratuite.

---

## 4. Installation locale & Test sur Android

### Sur ordinateur (mode Production complet en local)
```bash
npm install
cp .env.example .env
# Laissez OPENPAY_API_KEY vide pour tester sans appel réel, ou renseignez-le côté serveur uniquement
npm run dev
```

### Sur téléphone Android (même réseau Wi-Fi)
1. Lancez `npm run dev` sur votre ordinateur (le serveur écoute sur `0.0.0.0:3000`).
2. Trouvez l'adresse IP locale de votre ordinateur (`ipconfig` sous Windows, `hostname -I` sous Linux).
3. Sur votre téléphone Android, ouvrez Chrome et accédez à `http://<IP_LOCALE>:3000` (ou ouvrez directement l'URL GitHub Pages pour tester la version DEMO).

---

## 5. Configurer OpenPay ultérieurement (sans exposer de secrets)

1. Dans votre hébergeur backend (Render, Koyeb, etc.), ajoutez les variables d'environnement :
   - `OPENPAY_API_KEY` : votre clé API OpenPay (jamais dans le code ni dans GitHub).
   - `OPENPAY_BASE_URL` : `https://api.openpay-cg.com/v1`
   - `OPENPAY_CALLBACK_SECRET` : secret HMAC-SHA256 généré dans l'espace partenaire OpenPay.
   - `ADMIN_PASSWORD` et `ADMIN_SESSION_SECRET`.
2. Pour la v1 avec lien créé manuellement depuis votre tableau de bord OpenPay :
   - Créez le lien sur `openpay.cg`, puis collez son URL HTTPS dans **Administration → Commandes → Lien de paiement OpenPay manuel**.
   - Le client retrouve ce lien dans **Commande et livraison** et **Suivi de commande**.
3. Configurez votre Callback URL OpenPay vers `https://<VOTRE_SERVEUR>/api/webhooks/openpay`.
