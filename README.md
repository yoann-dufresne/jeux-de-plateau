# Jeux de plateau

Des jeux de plateau à deux dans le navigateur : <https://yoann-dufresne.github.io/jeux-de-plateau/>

| Jeu | Sur le même appareil | À distance | Contre l'ordinateur |
| --- | --- | --- | --- |
| Bataille navale | oui | oui | non |
| Puissance 4 | oui | oui | oui, trois niveaux |
| Toy Battle (8 terrains) | oui | oui | non |

À distance : ouvrir un jeu, cliquer sur « À distance : créer une partie », envoyer le lien (ou le code à
6 caractères) à l'autre joueur. En local : `python3 -m http.server`, puis <http://localhost:8000/>.

## Comment marche le jeu à distance

Le site est statique : aucun serveur à nous, aucun compte. Le courtier public et gratuit de
[PeerJS](https://peerjs.com) met les deux navigateurs en relation, puis les messages du jeu passent
directement de l'un à l'autre (WebRTC). Conséquences :

- si ce courtier est en panne, on ne peut pas créer ni rejoindre de partie ;
- chaque joueur peut connaître l'adresse IP de l'autre ;
- il n'y a pas de relais (TURN) : certains réseaux (entreprise, université, partage de connexion mobile)
  empêchent la liaison. La page le signale ;
- après une coupure ou un rechargement, la partie reprend toute seule. Si l'hôte ferme son onglet, elle est perdue.

Les pages se font confiance : un joueur qui modifie la sienne peut tricher. Au Toy Battle, c'est la page de
l'hôte qui tient la partie et connaît les deux supports ; l'invité ne reçoit que ce qu'il a le droit de voir.

## Code

Modules JavaScript servis tels quels, sans compilation ni dépendance à installer.

| Dossier | Rôle |
| --- | --- |
| `index.html` | liste des jeux |
| `commun/liaison.js` | liaison WebRTC, détection des coupures, reconnexion |
| `commun/salon.js` | accueil d'un jeu, invitation, messages, sauvegarde dans l'onglet |
| `commun/table.js` | même code de jeu sur place et à distance : l'hôte arbitre, l'invité reçoit sa vue |
| `commun/rideau.js` | écran de passage quand l'appareil change de mains |
| `commun/vendor/` | PeerJS 1.5.5 (MIT), avec les licences |
| `bataille-navale/`, `puissance-4/`, `toy-battle/` | un dossier par jeu : `js/regles.js` (règles seules), `js/page.js` (interface) |
| `toy-battle/js/` | aussi `plateau.js` et `decor.js` (dessin), `images.js` (photos du joueur, gardées dans son navigateur) |
| `toy-battle/dessins/` | nos figurines et objets de décor, un fichier SVG chacun |

### Ajouter un jeu

1. Créer `mon-jeu/js/regles.js` avec `creer`, `jouer`, `vue` et, au besoin, `campHote` (décrits en tête de `commun/table.js`).
2. Partir de `puissance-4/index.html` et `puissance-4/js/page.js` (sans secret) ou de ceux de `toy-battle/` (avec des secrets).
3. Ajouter le jeu à la liste de `index.html`, des essais dans `tests/`, et ses lignes dans `tests/lancer.sh`.

La bataille navale a son propre échange (`bataille-navale/js/partie.js`) : chaque page garde sa flotte pour elle.

## Toy Battle

Adaptation personnelle et non officielle du jeu de Paolo Mori et Alessandro Zucchini, édité par Repos Production.
Les noms des troupes sont ceux de l'édition française (vérifiés sur l'aide de jeu officielle, liée depuis la
[page du jeu](https://www.rprod.com/fr/games/toy-battle)). Aucun dessin ni texte de l'éditeur n'est repris : les noms des
terrains, les explications et les dessins sont les nôtres. Les forces, effets, liaisons entre bases et médailles sont ceux du jeu.

### Apparence

Les dessins du site sont les nôtres : figurines, forts et objets du décor en SVG dans `toy-battle/dessins/`,
assemblés par `toy-battle/js/plateau.js` et `decor.js`. Ils n'imitent pas ceux de l'éditeur. Pour jouer avec l'apparence de
son propre exemplaire, « Mes photos du jeu », sur l'accueil du jeu, accepte des photos des troupes et des
plateaux. Elles restent dans le navigateur (IndexedDB) : elles ne sont ni envoyées à l'adversaire ni ajoutées
au dépôt. Pour un plateau, on touche un à un les lieux demandés sur la photo, et le jeu s'y cale.

Les visuels officiels ne sont pas dans ce dépôt. Repos Production les propose sur sa
[page presse](https://www.rprod.com/en/press/toy-battle), sans licence de réutilisation, et ses
[conditions générales](https://www.rprod.com/en/general-conditions-of-use) (section III, consultées le
1er janvier 2027) interdisent de les reproduire ou de les diffuser sans son accord écrit (contact :
info@rprod.com). Posséder le jeu n'autorise pas à les publier sur un site ouvert à tous.

### Règles

Sources : le [livret officiel](https://cdn.svc.asmodee.net/production-rprod/storage/games/toy_battle/rules/toy-en01-rules-1744030094a4kQo.pdf)
pour les règles, l'[aide de Board Game Arena](https://en.boardgamearena.com/doc/Gamehelptoybattle) pour les effets. Les
terrains ont été comparés à deux transcriptions publiques indépendantes, qui concordent.

Points que le livret ne tranche pas, et ce qui est joué ici (`toy-battle/js/regles.js`) :

- tous les effets sont facultatifs ;
- si un même coup donne des régions aux deux camps, le camp dont c'est le tour est servi le premier ;
- au terrain du volcan, la troupe déplacée peut aller sur toute base voisine, jamais sur un QG ;
- à la station, Crochet ne peut sauter sur une base spéciale que si elle est reliée ;
- les joueurs échangent leurs couleurs à chaque manche.

## Essais

`tests/lancer.sh` (Docker, Internet) : règles, puis parties entières dans Chromium, Firefox et WebKit avec le vrai courtier.
`tests/lancer.sh toy_battle` ne lance que les essais de ce jeu ; `CAPTURES=/un/dossier` garde des copies d'écran.
