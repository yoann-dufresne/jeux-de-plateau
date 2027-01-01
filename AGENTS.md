# Projet jeux-de-plateau

Site de jeux de plateau jouables dans le navigateur, sur place ou à distance en WebRTC : bataille navale, puissance 4, Toy Battle.

Les regles communes a tous les projets sont dans `/etc/agents/REGLES.md` ; chaque agent
les lit deja. Ce fichier ne contient que ce qui est propre a ce projet.

## Organisation

- Code : un dossier par jeu, et `commun/` (liaison WebRTC, salon, table, habillage). Voir le tableau du
  `README.md`, qui dit aussi comment ajouter un jeu. `commun/vendor/` : PeerJS, ne pas modifier.
- Donnees : aucune.
- Tests : `tests/lancer.sh` (Docker, Internet, environ 2 minutes ; sort en erreur si un essai echoue).
  Un seul jeu : `tests/lancer.sh toy_battle`. Regles seules : `tests/lancer.sh regles`.
  `CAPTURES=/un/dossier tests/lancer.sh` garde des copies d'ecran.

## Regles propres a ce projet

- Le site est publie tel quel par GitHub Pages depuis `main` : pas de compilation, liens relatifs seulement.
- Aucun serveur a nous et aucun secret : tout ce qui est dans le depot est public.
- La politique de securite des pages (CSP) interdit les scripts et styles en ligne : la garder.
- `regles.js` d'un jeu n'accede pas a la page et refuse toute action non permise : l'hote s'en sert pour
  controler ce qui arrive du reseau. `vue()` ne doit contenir aucun secret de l'autre joueur.
- Toy Battle : les troupes portent les noms de l'edition francaise (demande de Yoann). Ne jamais reprendre les
  illustrations, les repliques ni les textes de l'editeur.
  L'apparence du vrai jeu passe par les photos que le joueur ajoute dans son navigateur (`js/images.js`) ;
  aucune photo ni aucun visuel officiel dans le depot (voir « Apparence » dans le `README.md`).
- La bataille navale et le puissance 4 viennent des depots `bataille-navale` et `puissance-4` de Yoann, qui
  restent en place et ne sont pas synchronises avec celui-ci.
