// L'interface : ecrans, grilles, et branchement de la partie sur le salon.
//
// A distance, session.partie est la partie vue par ce joueur (partie.js). Sur un seul
// appareil, session.partie contient les parties des deux joueurs, qui echangent leurs etats
// comme le feraient deux pages : { duo: { h, g }, vu } ou "vu" est celui qui regarde.

import { $, ouvrirSalon } from '../../commun/salon.js';
import { baisserRideau } from '../../commun/rideau.js';
import { NAVIRES, TAILLE, cases, flotteAleatoire, flotteComplete, navire, navireEn, nomCase, peutPlacer } from './regles.js';
import {
  auTourDe, autre, creerPartie, declarerPret, demanderRevanche, enBataille, etatPublic, gagnant, recevoir, tirer,
} from './partie.js';

const NOMS = { h: 'Joueur 1', g: 'Joueur 2' };

let avis = ''; // message ponctuel
let choisi = NAVIRES[0].id; // navire en cours de placement
let horizontal = true;
let survol = null;

// ---------- Partie ----------

const salon = ouvrirSalon({
  jeu: 'bataille-navale',
  titre: 'Bataille navale',
  modes: [{ id: 'duo', texte: 'À deux sur cet appareil', action: jouerSurPlace }],
  neuve(role, code) {
    avis = '';
    choisi = NAVIRES[0].id;
    return creerPartie(role, code);
  },
  enCours: () => !gagnant(maPartie()) && maPartie().journal.length > 0,
  surRelie({ nouveau }) {
    avis = '';
    // Un autre joueur prend la place en cours de partie : on repart de zero.
    if (nouveau && maPartie().journal.length) {
      repartir();
      avis = 'Un nouvel adversaire a rejoint : nouvelle partie.';
    }
    envoyerEtat();
  },
  surDepart() {
    repartir();
    avis = 'Votre adversaire a quitté la partie. Le même lien permet d\'en inviter un autre.';
  },
  surMessage(message) {
    if (message.type !== 'etat') return;
    const { manche } = maPartie();
    if (recevoir(maPartie(), message)) envoyerEtat();
    if (maPartie().manche !== manche) avis = '';
  },
  actualiser,
});

const surPlace = () => salon.local;

function maPartie() {
  const { partie } = salon.session;
  return surPlace() ? partie.duo[partie.vu] : partie;
}

function repartir() {
  const { session } = salon;
  session.partie = creerPartie('h', session.code, session.partie.manche + 1);
}

function jouerSurPlace() {
  const code = Math.random() < 0.5 ? 'A' : 'B'; // decide qui commence
  avis = '';
  choisi = NAVIRES[0].id;
  salon.demarrerLocal({ duo: { h: creerPartie('h', code), g: creerPartie('g', code) }, vu: 'h' });
}

// Transmet mon etat a l'adversaire : par la liaison, ou directement s'il est sur cet appareil.
function envoyerEtat() {
  if (surPlace()) {
    const { h, g } = salon.session.partie.duo;
    let change = true;
    while (change) {
      const chezG = recevoir(g, etatPublic(h));
      const chezH = recevoir(h, etatPublic(g));
      change = chezG || chezH;
    }
  } else {
    salon.envoyer(etatPublic(maPartie()));
  }
  salon.sauver();
}

// Sur un seul appareil : celui qui regarde n'a plus rien a faire, a l'autre.
function aPasser() {
  if (!surPlace()) return false;
  const partie = maPartie();
  if (!partie.pret || gagnant(partie)) return false;
  return !partie.adversairePret || auTourDe(partie) !== partie.role;
}

function passerAppareil() {
  const { partie } = salon.session;
  const suivant = autre(partie.vu);
  baisserRideau(NOMS[suivant], () => {
    partie.vu = suivant;
    choisi = NAVIRES[0].id;
    avis = '';
    salon.sauver();
    actualiser();
  });
}

// ---------- Grilles ----------

function creerGrille(element, surClic) {
  const boutons = [];
  element.append(document.createElement('span'));
  for (let x = 0; x < TAILLE; x += 1) element.append(entete(nomCase(x, 0)[0]));
  for (let y = 0; y < TAILLE; y += 1) {
    element.append(entete(String(y + 1)));
    boutons.push([]);
    for (let x = 0; x < TAILLE; x += 1) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.case = nomCase(x, y);
      b.addEventListener('click', () => surClic(x, y));
      boutons[y].push(b);
      element.append(b);
    }
  }
  return boutons;
}

function entete(texte) {
  const e = document.createElement('span');
  e.textContent = texte;
  e.setAttribute('aria-hidden', 'true');
  return e;
}

const DESCRIPTIONS = {
  navire: 'navire', eau: 'à l\'eau', touche: 'touché', coule: 'coulé', attente: 'tir en cours', revele: 'navire non trouvé',
};

function peindre(boutons, etats, actif) {
  for (let y = 0; y < TAILLE; y += 1) {
    for (let x = 0; x < TAILLE; x += 1) {
      const etat = etats.get(`${x},${y}`) ?? '';
      const b = boutons[y][x];
      b.className = etat;
      b.disabled = !actif(x, y, etat);
      const description = DESCRIPTIONS[etat.split(' ')[0]];
      b.setAttribute('aria-label', description ? `${nomCase(x, y)}, ${description}` : nomCase(x, y));
    }
  }
}

function marquerTirs(etats, tirs) {
  for (const t of tirs) etats.set(`${t.x},${t.y}`, t.res === 'eau' ? 'eau' : 'touche');
  for (const t of tirs.filter((u) => u.res === 'coule')) {
    for (const [x, y] of t.cases) etats.set(`${x},${y}`, 'coule');
  }
}

function etatsDeMaGrille() {
  const partie = maPartie();
  const etats = new Map();
  for (const [id, position] of Object.entries(partie.flotte)) {
    for (const [x, y] of cases(id, position)) etats.set(`${x},${y}`, 'navire');
  }
  marquerTirs(etats, partie.journal.filter((t) => t.de !== partie.role));
  if (!partie.pret && survol && !partie.flotte[choisi] && choisi && !navireEn(partie.flotte, ...survol)) {
    const position = ajuster(choisi, ...survol);
    const bon = peutPlacer(partie.flotte, choisi, position);
    for (const [x, y] of cases(choisi, position)) {
      etats.set(`${x},${y}`, `${etats.get(`${x},${y}`) ?? ''} ${bon ? 'apercu' : 'impossible'}`.trim());
    }
  }
  return etats;
}

function etatsAdverses() {
  const partie = maPartie();
  const etats = new Map();
  if (partie.flotteAdverse) {
    for (const [id, position] of Object.entries(partie.flotteAdverse)) {
      for (const [x, y] of cases(id, position)) etats.set(`${x},${y}`, 'revele');
    }
  }
  marquerTirs(etats, partie.journal.filter((t) => t.de === partie.role));
  if (partie.enAttente) etats.set(`${partie.enAttente.x},${partie.enAttente.y}`, 'attente');
  return etats;
}

// ---------- Placement ----------

// Ramene le navire dans la grille quand on vise trop pres du bord.
function ajuster(id, x, y) {
  const max = TAILLE - navire(id).taille;
  return { x: horizontal ? Math.min(x, max) : x, y: horizontal ? y : Math.min(y, max), horizontal };
}

const prochainLibre = () => NAVIRES.find((n) => !maPartie().flotte[n.id])?.id ?? null;

function cliquerMaGrille(x, y) {
  const partie = maPartie();
  if (partie.pret) return;
  const occupant = navireEn(partie.flotte, x, y);
  avis = '';
  if (occupant) { // reprendre un navire deja pose
    horizontal = partie.flotte[occupant].horizontal;
    delete partie.flotte[occupant];
    choisi = occupant;
  } else if (choisi && !partie.flotte[choisi]) {
    const position = ajuster(choisi, x, y);
    if (peutPlacer(partie.flotte, choisi, position)) {
      partie.flotte[choisi] = position;
      choisi = prochainLibre();
    } else {
      avis = 'Pas assez de place ici.';
    }
  }
  salon.sauver();
  actualiser();
}

function tourner() {
  horizontal = !horizontal;
  actualiser();
}

// ---------- Tirs ----------

function cliquerAdversaire(x, y) {
  if (!salon.peutJouer || !tirer(maPartie(), x, y)) return;
  avis = '';
  envoyerEtat();
  actualiser();
}

// ---------- Affichage ----------

function texte() {
  const partie = maPartie();
  const { role } = partie;
  const vainqueur = gagnant(partie);
  if (vainqueur && surPlace()) return `${NOMS[vainqueur]} gagne : toute la flotte adverse est coulée.`;
  if (vainqueur) {
    const fin = vainqueur === role ? 'Victoire ! Toute la flotte adverse est coulée.' : 'Défaite : votre flotte est coulée.';
    if (partie.revanche) return `${fin} En attente de l'adversaire pour la revanche.`;
    return partie.adversaireRevanche ? `${fin} Votre adversaire propose une revanche.` : fin;
  }
  if (surPlace()) {
    if (!partie.pret) return `${NOMS[role]}, placez vos navires.`;
    return aPasser() ? `${NOMS[role]}, votre tour est fini.` : `${NOMS[role]}, à vous de tirer !`;
  }
  if (!partie.pret) {
    return partie.adversairePret ? 'Votre adversaire est prêt. Placez vos navires.' : 'Placez vos navires.';
  }
  if (!partie.adversairePret) return 'Vous êtes prêt. Votre adversaire place ses navires...';
  return auTourDe(partie) === role ? 'À vous de tirer !' : 'Au tour de l\'adversaire...';
}

function dernierTir() {
  const partie = maPartie();
  const { role } = partie;
  const t = partie.journal.at(-1);
  if (!t) return '';
  const moi = t.de === role;
  const debut = `${moi ? 'Vous tirez' : 'L\'adversaire tire'} en ${nomCase(t.x, t.y)} : `;
  if (t.res === 'eau') return `${debut}à l'eau.`;
  if (t.res === 'touche') return `${debut}touché !`;
  return `${debut}coulé ! (${navire(t.navire).nom.toLowerCase()} ${moi ? 'adverse' : 'à vous'})`;
}

function listeNavires(element, coules) {
  element.replaceChildren(...NAVIRES.map((n) => {
    const li = document.createElement('li');
    li.textContent = `${n.nom} (${n.taille})`;
    li.className = coules.has(n.id) ? 'perdu' : '';
    return li;
  }));
}

function boutonsDeFlotte(partie) {
  $('navires').replaceChildren(...NAVIRES.map((n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `${n.nom} (${n.taille})`;
    b.className = `${n.id === choisi ? 'choisi' : ''} ${partie.flotte[n.id] ? 'pose' : ''}`.trim();
    b.setAttribute('aria-pressed', String(n.id === choisi));
    b.addEventListener('click', () => {
      delete partie.flotte[n.id];
      choisi = n.id;
      salon.sauver();
      actualiser();
    });
    return b;
  }));
}

function actualiser() {
  if (!salon.session) {
    salon.afficher();
    return;
  }
  const partie = maPartie();
  const { role } = partie;
  const vainqueur = gagnant(partie);
  const placement = !partie.pret;
  const { arret, peutJouer } = salon;

  salon.afficher({
    texte: texte(),
    detail: avis || dernierTir(),
    aMoi: enBataille(partie) && auTourDe(partie) === role,
  });
  $('passer').hidden = !aPasser();
  $('passer').textContent = `Passer l'appareil à ${NOMS[autre(role)]}`;

  $('placement').hidden = !placement || Boolean(arret);
  if (placement) {
    if (choisi && partie.flotte[choisi]) choisi = prochainLibre();
    else choisi ??= prochainLibre();
    boutonsDeFlotte(partie);
    $('tourner').textContent = `Sens : ${horizontal ? 'horizontal' : 'vertical'}`;
    $('pret').disabled = !flotteComplete(partie.flotte);
  }

  peindre(maGrille, etatsDeMaGrille(), () => placement && !arret);
  peindre(grilleAdverse, etatsAdverses(), (x, y, etat) =>
    peutJouer && enBataille(partie) && auTourDe(partie) === role && !partie.enAttente && (etat === ''));
  $('zone-adverse').hidden = placement;

  const coulesPar = (de) => new Set(partie.journal.filter((t) => t.de === de && t.res === 'coule').map((t) => t.navire));
  $('mes-navires').hidden = placement;
  listeNavires($('mes-navires'), coulesPar(autre(role)));
  listeNavires($('navires-adverses'), coulesPar(role));

  $('revanche').hidden = !vainqueur || Boolean(arret);
  $('revanche').disabled = !peutJouer || partie.revanche;
}

// ---------- Branchements ----------

const maGrille = creerGrille($('ma-grille'), cliquerMaGrille);
const grilleAdverse = creerGrille($('grille-adverse'), cliquerAdversaire);

maGrille.forEach((ligne, y) => ligne.forEach((b, x) => {
  b.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse' || !salon.session || maPartie().pret) return;
    survol = [x, y];
    peindre(maGrille, etatsDeMaGrille(), () => true);
  });
}));
$('ma-grille').addEventListener('pointerleave', () => {
  if (!survol) return;
  survol = null;
  actualiser();
});

$('tourner').addEventListener('click', tourner);
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && salon.session && !maPartie().pret && !$('rideau')) tourner();
});
$('aleatoire').addEventListener('click', () => {
  maPartie().flotte = flotteAleatoire();
  choisi = null;
  avis = '';
  salon.sauver();
  actualiser();
});
$('effacer').addEventListener('click', () => {
  maPartie().flotte = {};
  choisi = NAVIRES[0].id;
  salon.sauver();
  actualiser();
});
$('pret').addEventListener('click', () => {
  if (!declarerPret(maPartie())) return;
  avis = '';
  survol = null;
  envoyerEtat();
  actualiser();
});
$('revanche').addEventListener('click', () => {
  if (surPlace()) {
    Object.values(salon.session.partie.duo).forEach(demanderRevanche);
    salon.session.partie.vu = 'h';
  } else {
    demanderRevanche(maPartie());
  }
  choisi = NAVIRES[0].id;
  avis = '';
  envoyerEtat();
  actualiser();
});
$('passer').addEventListener('click', passerAppareil);

salon.lancer();
