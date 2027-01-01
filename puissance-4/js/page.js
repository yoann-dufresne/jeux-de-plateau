// L'interface du Puissance 4 : contre l'ordinateur, a deux sur l'appareil, ou a distance.

import { $ } from '../../commun/salon.js';
import { ouvrirTable } from '../../commun/table.js';
import { COLS, ROWS, index } from './game.js';
import { regles } from './regles.js';

const COULEURS = ['Rouge', 'Jaune'];
const ORDINATEUR = 1; // contre l'ordinateur, l'humain est rouge
const DELAI_ORDINATEUR = 500; // ms, pour laisser voir le coup precedent

const grille = $('board');
let ouvrier = null; // calcul de l'ordinateur en cours
let attente = null;
let montre = null; // dernier jeton deja dessine, pour n'animer que le nouveau

const table = ouvrirTable({
  jeu: 'puissance-4',
  titre: 'Puissance 4',
  regles,
  options: () => ({ niveau: $('niveau').value }),
  modes: [
    { id: 'ordinateur', texte: 'Contre l\'ordinateur' },
    { id: 'duo', texte: 'À deux sur cet appareil' },
  ],
  actualiser,
});

const nom = (camp) => {
  if (table.mode === 'duo') return COULEURS[camp];
  if (camp === table.camp) return 'Vous';
  return table.mode === 'ordinateur' ? 'Ordinateur' : 'Adversaire';
};

// ---------- Grille ----------

const colonnes = Array.from({ length: COLS }, (_, col) => {
  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.className = 'column';
  for (let row = ROWS - 1; row >= 0; row--) {
    const cell = document.createElement('span');
    cell.className = 'cell';
    cell.dataset.row = row;
    bouton.append(cell);
  }
  bouton.addEventListener('click', () => {
    // Sur cet appareil, toucher la grille d'une partie finie en relance une.
    if (table.vue.fin && table.mode !== 'distance') table.rejouer();
    else if (table.aMoi) table.jouer({ col });
  });
  grille.append(bouton);
  return bouton;
});

function dessinerGrille(vue) {
  for (let col = 0; col < COLS; col++) {
    const jetons = [];
    for (let row = 0; row < ROWS; row++) {
      const i = index(col, row);
      const cell = colonnes[col].querySelector(`[data-row="${row}"]`);
      const joueur = vue.grille[i];
      const classes = ['cell'];
      if (joueur) {
        classes.push(`p${joueur}`);
        jetons.push(COULEURS[joueur - 1].toLowerCase());
      }
      if (vue.ligne.includes(i)) classes.push('win');
      if (i === vue.dernier) {
        classes.push('last');
        cell.style.setProperty('--fall', ROWS - row);
      }
      const voulu = classes.join(' ');
      if (cell.className !== voulu) cell.className = voulu;
    }
    const contenu = jetons.length ? `de bas en haut : ${jetons.join(', ')}` : 'vide';
    colonnes[col].setAttribute('aria-label', `Colonne ${col + 1}, ${contenu}`);
  }
}

// ---------- Ordinateur ----------

function arreterOrdinateur() {
  clearTimeout(attente);
  attente = null;
  ouvrier?.terminate();
  ouvrier = null;
}

function demanderOrdinateur(vue) {
  const debut = performance.now();
  ouvrier = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  ouvrier.onmessage = ({ data: col }) => {
    attente = setTimeout(() => {
      arreterOrdinateur();
      table.jouer({ col }, ORDINATEUR);
    }, Math.max(0, DELAI_ORDINATEUR - (performance.now() - debut)));
  };
  ouvrier.onerror = () => { $('message').textContent = 'L\'ordinateur n\'a pas pu démarrer : rechargez la page.'; };
  ouvrier.postMessage({ board: vue.grille, player: ORDINATEUR + 1, level: table.options.niveau });
}

// ---------- Affichage ----------

function texte(vue) {
  const local = table.mode !== 'distance';
  if (vue.fin) {
    const { gagnant } = vue.fin;
    let fin = 'Match nul.';
    if (gagnant !== null) {
      if (table.mode === 'duo') fin = `${COULEURS[gagnant]} gagne !`;
      else if (gagnant === table.camp) fin = 'Vous avez gagné !';
      else fin = local ? 'L\'ordinateur gagne.' : 'Votre adversaire gagne.';
    }
    if (local) return `${fin} Touchez la grille pour rejouer.`;
    if (table.revanche.moi) return `${fin} En attente de l'adversaire pour la revanche.`;
    return table.revanche.autre ? `${fin} Votre adversaire propose une revanche.` : fin;
  }
  if (table.mode === 'duo') return `Au tour de ${COULEURS[vue.actif]}`;
  if (vue.actif === table.camp) return 'À vous de jouer';
  return local ? 'L\'ordinateur réfléchit...' : 'Au tour de l\'adversaire...';
}

function actualiser() {
  arreterOrdinateur();
  if (!table.ouverte) {
    table.afficher();
    return;
  }
  const { vue } = table;
  table.afficher({
    texte: vue ? texte(vue) : 'Connexion à la partie...',
    detail: table.avis,
    aMoi: table.mode === 'distance' && table.aMoi,
  });
  const local = table.mode !== 'distance';
  $('rejouer').hidden = !vue?.fin || Boolean(table.arret);
  $('rejouer').disabled = !table.peutRejouer;
  $('recommencer').hidden = !local || !vue || Boolean(vue.fin);
  grille.hidden = !vue;
  if (!vue) return;

  dessinerGrille(vue);
  grille.classList.toggle('anime', vue.dernier !== montre);
  montre = vue.dernier;
  grille.classList.toggle('over', Boolean(vue.fin));
  const ordinateur = table.mode === 'ordinateur' && !vue.fin && vue.actif === ORDINATEUR;
  grille.dataset.turn = table.aMoi && !ordinateur ? vue.actif + 1 : '';
  for (const camp of [0, 1]) {
    $(`name-${camp + 1}`).textContent = nom(camp);
    $(`score-${camp + 1}`).textContent = table.scores[camp];
    $(`card-${camp + 1}`).classList.toggle('active', !vue.fin && vue.actif === camp);
  }
  if (ordinateur) demanderOrdinateur(vue);
}

// ---------- Branchements ----------

$('rejouer').addEventListener('click', () => table.rejouer());
$('recommencer').addEventListener('click', () => table.recommencer());

document.addEventListener('keydown', (e) => {
  if ($('partie').hidden || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('select, input')) return;
  const col = Number(e.key) - 1;
  if (Number.isInteger(col) && col >= 0 && col < COLS) {
    colonnes[col].focus();
    colonnes[col].click();
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    const actuelle = colonnes.indexOf(document.activeElement);
    const pas = e.key === 'ArrowLeft' ? -1 : 1;
    colonnes[actuelle < 0 ? 3 : (actuelle + pas + COLS) % COLS].focus();
  }
});

table.lancer();
