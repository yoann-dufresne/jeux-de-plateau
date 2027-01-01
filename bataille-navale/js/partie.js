// Etat d'une partie, vu par un joueur, et fusion avec l'etat envoye par l'autre.
//
// Les deux pages ne s'envoient pas des "evenements" mais leur etat complet, a chaque
// changement et a chaque reconnexion : un message perdu pendant une coupure est donc
// rattrape tout seul.
//
// Chacun garde sa flotte pour lui. Le journal des tirs est commun ; c'est celui qui
// recoit un tir qui en calcule le resultat et l'ajoute au journal.

import { cases, dansGrille, flotteComplete, navire, resoudreTir } from './regles.js';

export const autre = (role) => (role === 'h' ? 'g' : 'h');

export function creerPartie(role, code, manche = 1) {
  return {
    role, // 'h' : hote (a cree la partie), 'g' : invite
    code,
    manche,
    flotte: {},
    pret: false,
    revanche: false,
    journal: [], // { de, x, y, res, navire?, cases?, fin? }
    enAttente: null, // mon tir dont je n'ai pas encore le resultat : { k, x, y }
    adversairePret: false,
    adversaireRevanche: false,
    flotteAdverse: null, // revelee a la fin
  };
}

function nouvelleManche(partie, manche) {
  Object.assign(partie, creerPartie(partie.role, partie.code, manche));
}

// Qui commence : tire du code de la partie, puis on alterne a chaque manche.
export function premier(partie) {
  const somme = [...partie.code].reduce((s, c) => s + c.charCodeAt(0), 0);
  return (somme + partie.manche) % 2 === 0 ? 'h' : 'g';
}

export function auTourDe(partie) {
  return partie.journal.length % 2 === 0 ? premier(partie) : autre(premier(partie));
}

export function gagnant(partie) {
  return partie.journal.find((t) => t.fin)?.de ?? null;
}

export const enBataille = (partie) => partie.pret && partie.adversairePret && !gagnant(partie);

export const dejaTire = (partie, de, x, y) => partie.journal.some((t) => t.de === de && t.x === x && t.y === y);

export function declarerPret(partie) {
  if (!flotteComplete(partie.flotte)) return false;
  partie.pret = true;
  return true;
}

export function tirer(partie, x, y) {
  if (!enBataille(partie) || auTourDe(partie) !== partie.role || partie.enAttente) return false;
  if (!dansGrille(x, y) || dejaTire(partie, partie.role, x, y)) return false;
  partie.enAttente = { k: partie.journal.length, x, y };
  return true;
}

export function demanderRevanche(partie) {
  if (!gagnant(partie)) return;
  partie.revanche = true;
  if (partie.adversaireRevanche) nouvelleManche(partie, partie.manche + 1);
}

export function etatPublic(partie) {
  return {
    type: 'etat',
    manche: partie.manche,
    pret: partie.pret,
    revanche: partie.revanche,
    journal: partie.journal,
    enAttente: partie.enAttente,
    flotte: gagnant(partie) ? partie.flotte : null,
  };
}

// Ce qui arrive de l'autre page n'est pas sur : on ne garde que ce qui a la bonne forme.
function lireTir(t) {
  if (!t || !dansGrille(t.x, t.y) || !['eau', 'touche', 'coule'].includes(t.res)) return null;
  const tir = { de: t.de, x: t.x, y: t.y, res: t.res };
  if (t.res === 'coule') {
    if (!navire(t.navire) || !Array.isArray(t.cases) || t.cases.length !== navire(t.navire).taille) return null;
    if (!t.cases.every((c) => Array.isArray(c) && dansGrille(c[0], c[1]))) return null;
    Object.assign(tir, { navire: t.navire, cases: t.cases, fin: t.fin === true });
  }
  return tir;
}

function lireFlotte(flotte) {
  if (!flotte || !flotteComplete(flotte)) return null;
  const propre = {};
  for (const [id, p] of Object.entries(flotte)) {
    if (!navire(id) || !p || !dansGrille(p.x, p.y)) return null;
    propre[id] = { x: p.x, y: p.y, horizontal: p.horizontal === true };
    if (!cases(id, propre[id]).every(([x, y]) => dansGrille(x, y))) return null;
  }
  return propre;
}

// Integre l'etat de l'adversaire. Renvoie true si mon etat a change : il faut alors le renvoyer.
export function recevoir(partie, etat) {
  if (!Number.isInteger(etat.manche) || etat.manche < partie.manche || !Array.isArray(etat.journal)) return false;
  let change = false;
  if (etat.manche > partie.manche) {
    const { flotte, pret, journal } = partie;
    nouvelleManche(partie, etat.manche);
    // Rien n'etait joue : le placement en cours reste bon.
    if (!journal.length) Object.assign(partie, { flotte, pret });
    change = true;
  }
  partie.adversairePret = etat.pret === true;
  partie.adversaireRevanche = etat.revanche === true;

  // Resultats de mes tirs.
  while (etat.journal.length > partie.journal.length) {
    const tir = lireTir(etat.journal[partie.journal.length]);
    if (!tir || tir.de !== partie.role || auTourDe(partie) !== partie.role) break;
    partie.journal.push(tir);
    change = true;
  }
  if (partie.enAttente && partie.journal.length > partie.enAttente.k) partie.enAttente = null;

  // Tir qui me vise.
  const vise = etat.enAttente;
  const adversaire = autre(partie.role);
  if (vise && enBataille(partie) && vise.k === partie.journal.length && auTourDe(partie) === adversaire
      && dansGrille(vise.x, vise.y) && !dejaTire(partie, adversaire, vise.x, vise.y)) {
    const recus = partie.journal.filter((t) => t.de === adversaire);
    partie.journal.push({ de: adversaire, x: vise.x, y: vise.y, ...resoudreTir(partie.flotte, recus, vise.x, vise.y) });
    change = true;
  }

  if (gagnant(partie)) partie.flotteAdverse = lireFlotte(etat.flotte) ?? partie.flotteAdverse;

  if (partie.revanche && partie.adversaireRevanche && gagnant(partie)) {
    nouvelleManche(partie, partie.manche + 1);
    change = true;
  }
  return change;
}
