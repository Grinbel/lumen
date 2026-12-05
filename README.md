# Lumen

Prototype web : apprendre les sciences en manipulant. Chaque exercice est court ; l'élève déplace,
déforme ou règle un visuel 3D en direct et voit tout de suite le résultat. Le prototype sert à
prouver les outils (repères, courbes, surfaces, vecteurs, poignées, éditeur de code) : la page
reste plate et sobre, seul le visuel de chaque exercice est en 3D.

Node.js tourne uniquement dans un conteneur Docker (rien à installer sur la machine).

## Commandes

```
docker compose up -d                          # démarre le serveur : http://localhost:5173
docker compose exec web npx tsc --noEmit      # vérifie les types
docker compose exec web npm run build         # construit la version de production (dossier dist/)
```

`up -d` lance le conteneur en arrière-plan (`-d` : détaché) ; la première fois, il installe les
dépendances. `docker compose down` l'arrête.

## Publication

Le site est construit et publié sur GitHub Pages par le workflow `.github/workflows/deploy.yml`, à
chaque push sur `main` (ou à la main depuis l'onglet Actions). Dans les réglages du dépôt
(Settings > Pages), la source doit être « GitHub Actions ». Le chemin de base du site est fourni
par GitHub au moment de la construction : rien n'est écrit en dur.

L'exercice Python télécharge Pyodide depuis le CDN jsDelivr au premier lancement.

## Avertissement

Prototype. Inspiré de la pédagogie de Brilliant ; projet indépendant, sans lien avec Brilliant.
Aucune donnée n'est collectée.

## Où regarder

- La boîte à outils et sa documentation : `src/kit/README.md`.
- La scène de référence : `src/scenes/surface/index.tsx`.
- Les autres scènes : `src/scenes/<nom>/index.tsx` (des ébauches « à venir » pour l'instant).

## Provisoire

À changer quand tu veux :

- le nom « Lumen » ;
- les textes : titre « Apprendre en manipulant », la phrase d'accroche, les titres et consignes
  des scènes, les messages de retour ;
- les couleurs (`src/theme.ts` et le début de `src/styles.css`) ;
- la police Inter.

Coût connu : la page redessine la 3D à chaque image (`frameloop="always"`), pour que les vues
suivent le défilement.
