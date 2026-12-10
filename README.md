# ECLIPSE — AFTER THE FALL (Prototype jouable)

Jeu de survie / aventure / exploration en monde ouvert 3D, en vue première personne,
jouable directement dans le navigateur. Univers original inspiré de Sons of the Forest,
Days Gone, Dying Light 2 et Metro Exodus.

## Comment jouer

1. Ouvrir `index.html` dans Chrome / Edge / Firefox (connexion internet requise : Three.js est chargé via CDN).
2. Cliquer sur **NOUVELLE PARTIE**.
3. Survivre, explorer, retrouver les 7 documents du protocole ÉCLIPSE, puis activer le terminal HELIX dans le bunker (au nord).

## Commandes

| Touche | Action |
|---|---|
| ZQSD / WASD / Flèches | Se déplacer |
| Souris | Regarder |
| Maj | Courir (consomme l'endurance) |
| Espace | Sauter |
| Clic gauche | Attaquer / couper du bois |
| E | Interagir (lire, ramasser, cueillir, boire, dormir, terminal) |
| F | Poser un feu de camp |
| TAB | Sac à dos |
| C | Fabrication (craft) |
| J | Journal et documents |
| M | Couper / remettre le son |
| ÉCHAP | Pause / fermer |

## Systèmes implémentés

- **Survie complète** : vie, faim, soif, température corporelle, endurance, fatigue.
- **Monde ouvert 3D** : forêt, montagnes enneigées, lacs, ville en ruine, bunker militaire, plages.
- **Cycle jour/nuit** (8 min) et **météo dynamique** : dégagé, pluie, neige — avec impact sur le froid.
- **IA** : Écorchés (mutants) qui chassent la nuit et réagissent au bruit ; cerfs qui fuient.
- **Récolte & artisanat** : bois, pierres, baies, plantes, chasse, cuisson au feu de camp.
- **Fabrication** : hache, lance, bandages, feux de camp.
- **Histoire** : 7 documents (HELIX, la Grande Rupture, l'Hôte) + fin de proto au terminal.
- **Sauvegarde/chargement** : manuelle (pause) + autosave toutes les 60 s (localStorage).

## Limites du prototype (prévues pour les versions suivantes)

- Multijoueur coopératif et serveurs privés (nécessite une architecture serveur dédiée).
- Construction de base (murs, cabanes, pièges), armes à feu, arcs.
- Grottes, bases souterraines, boss de région.
- Textures photoréalistes et moteurs type Unreal Engine 5 (hors périmètre navigateur).

## Technique

- Three.js r128 (CDN), JavaScript vanilla, HTML/CSS.
- Aucune installation, aucun build : ouvrez `index.html`.
- Compatible Windows, macOS, Linux, ChromeOS ; fonctionne aussi dans le navigateur de la PS5 (lenteur possible).
