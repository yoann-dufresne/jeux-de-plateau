// Regles de Toy Battle. Aucun acces a la page.
//
// Camps : 0 = Bleu, 1 = Rouge. Un etat est un objet JSON ; jouer() refuse toute action qui
// n'est pas permise. Chaque action est un objet { type, ... } :
//   piocher | poser { piece, lieu } | viser { lieu } | reprendre { force } | accepter | passer
//
// Apres une pose, l'effet de la troupe s'applique, puis celui de la base speciale. "etape"
// dit ce que le jeu attend du camp actif. Avec le Capitaine, toutes les troupes passent
// d'abord, puis les bases speciales dans l'ordre des poses ("aResoudre").

import { terrainDe } from './terrains.js';

export const JOKER = 8;
export const MAX_MAIN = 8;
const ECARTEES = 4;
const MAX_JOURNAL = 40;

// effet : voir appliquerTroupe().
export const TROUPES = {
  1: { nom: 'Squelette', effet: 'Vous pouvez piocher 2 troupes.' },
  2: { nom: 'Capitaine', effet: 'Vous pouvez poser une troupe de plus, avec son effet.' },
  3: { nom: 'Éléphant', effet: 'Vous pouvez défausser une troupe adverse visible, sur une base voisine.' },
  4: { nom: 'Parachutiste', effet: 'Se pose sur n\'importe quelle base, même non reliée à votre QG (mais pas sur le QG adverse).' },
  5: { nom: 'Robot', effet: 'Vous pouvez défausser au hasard une troupe du support adverse.' },
  6: { nom: 'Licorne', effet: 'Vous pouvez piocher 1 troupe.' },
  7: { nom: 'Tigre', effet: 'Pas d\'effet, mais seul le joker peut le recouvrir.' },
  [JOKER]: { nom: 'Canard', effet: 'Joker : recouvre toute troupe, mais toute troupe peut le recouvrir.' },
};

export const EFFETS = {
  rappel: 'Bases spéciales : vous pouvez reprendre sur votre support une autre de vos troupes visibles.',
  filtre: 'Bases et QG marqués : seules les forces indiquées (et le joker) peuvent s\'y poser.',
  pioche: 'Bases spéciales : vous pouvez piocher 1 troupe.',
  deplacement: 'Bases spéciales : vous pouvez déplacer une troupe adverse voisine vers une base voisine de la sienne.',
  retour: 'Bases spéciales : vous pouvez reprendre une de vos troupes défaussées.',
  brouillage: 'Bases spéciales : l\'effet de la troupe posée ne s\'applique pas.',
  gel: 'Bases spéciales : vous pouvez geler au hasard une troupe du support adverse. Elle est inutilisable à son prochain tour.',
};

export function melanger(liste, hasard = Math.random) {
  const m = [...liste];
  for (let i = m.length - 1; i > 0; i -= 1) {
    const j = Math.floor(hasard() * (i + 1));
    [m[i], m[j]] = [m[j], m[i]];
  }
  return m;
}

export const sommet = (piles, lieu) => piles[lieu]?.at(-1) ?? null;
const tient = (piles, lieu, camp) => sommet(piles, lieu)?.camp === camp;

// Lieux relies a un QG du camp : ses QG et les bases qu'il occupe de proche en proche.
function relies(terrain, piles, camp) {
  const vus = new Set(Object.keys(terrain.lieux).filter((l) => terrain.lieux[l].qg === camp));
  for (const lieu of vus) { // un Set se parcourt aussi sur ce qu'on y ajoute
    for (const voisin of terrain.lieux[lieu].voisins) if (tient(piles, voisin, camp)) vus.add(voisin);
  }
  return vus;
}

// Lieux ou le camp peut poser une troupe de cette force. Sert aussi a l'affichage.
export function posesPossibles({ terrain: id, speciales, piles }, camp, force) {
  const terrain = terrainDe(id);
  const acces = relies(terrain, piles, camp);
  return Object.keys(terrain.lieux).filter((nom) => {
    const lieu = terrain.lieux[nom];
    if (lieu.qg === camp) return false;
    if (speciales && lieu.filtre && force !== JOKER && !lieu.filtre.includes(force)) return false;
    const dessus = sommet(piles, nom);
    const plusForte = !dessus || dessus.camp === camp || force === JOKER || dessus.force === JOKER || dessus.force < force;
    if (!plusForte) return false;
    if (lieu.voisins.some((v) => acces.has(v))) return true;
    const brouille = speciales && terrain.effet === 'brouillage' && lieu.speciale;
    return force === 4 && lieu.qg === null && !brouille;
  });
}

export const peutPiocher = (main, reserve) => main < MAX_MAIN && reserve > 0;

const peutPoser = (etat, camp) => etat.mains[camp].some((p) => !p.gelee && posesPossibles(etat, camp, p.force).length);

function noter(etat, entree) {
  etat.journal.push({ camp: etat.actif, tour: etat.tour, ...entree });
  if (etat.journal.length > MAX_JOURNAL) etat.journal.shift();
}

function creer({ terrain = 'chateau', speciales = true } = {}, _manche = 1, hasard = Math.random) {
  const description = terrainDe(terrain) ?? terrainDe('chateau');
  const paquet = () => melanger(Object.keys(TROUPES).flatMap((f) => [f, f, f]).map(Number), hasard).slice(ECARTEES);
  const reserves = [paquet(), paquet()];
  const premier = hasard() < 0.5 ? 0 : 1;
  let id = 0;
  const mains = reserves.map((r, camp) => r.splice(0, camp === premier ? 3 : 4).map((force) => ({ id: (id += 1), force, gelee: false })));
  return {
    terrain: description.id,
    speciales: speciales === true,
    reserves, // troupes restantes, dans l'ordre de pioche : secret pour les deux camps
    mains, // supports : { id, force, gelee }
    prochainId: id + 1,
    defausses: [[], []],
    piles: {}, // base -> troupes { camp, force }, la derniere est au-dessus
    regions: description.regions.map((r) => r.medailles), // medailles encore en place
    medailles: [0, 0],
    actif: premier,
    tour: 1,
    etape: { type: 'tour' },
    aResoudre: [], // bases speciales a declencher apres les effets des troupes
    journal: [],
    fin: null,
  };
}

// ---------- Changements du terrain ----------

// A appeler apres chaque changement : qui tient une region entiere en prend les medailles,
// le camp actif d'abord.
function compterRegions(etat) {
  const terrain = terrainDe(etat.terrain);
  for (const camp of [etat.actif, 1 - etat.actif]) {
    let gain = 0;
    terrain.regions.forEach((region, i) => {
      if (etat.regions[i] && region.bases.every((b) => tient(etat.piles, b, camp))) {
        gain += etat.regions[i];
        etat.regions[i] = 0;
      }
    });
    if (gain) {
      etat.medailles[camp] += gain;
      noter(etat, { type: 'medailles', pour: camp, nombre: gain });
      if (etat.medailles[camp] >= terrain.objectif) {
        etat.fin = { gagnant: camp, raison: 'medailles' };
        return;
      }
    }
  }
}

function retirer(etat, lieu) {
  const troupe = etat.piles[lieu].pop();
  if (!etat.piles[lieu].length) delete etat.piles[lieu];
  return troupe;
}

function empiler(etat, lieu, troupe) {
  (etat.piles[lieu] ??= []).push(troupe);
}

function versMain(etat, camp, force) {
  etat.mains[camp].push({ id: etat.prochainId, force, gelee: false });
  etat.prochainId += 1;
}

function piocher(etat, camp, nombre) {
  let n = 0;
  while (n < nombre && peutPiocher(etat.mains[camp].length, etat.reserves[camp].length)) {
    versMain(etat, camp, etat.reserves[camp].shift());
    n += 1;
  }
  noter(etat, { type: 'pioche', nombre: n });
}

// ---------- Cibles ----------

// Lieux a montrer pour l'etape en cours. Fonctionne aussi sur une vue.
export function cibles({ terrain: id, piles, etape, actif }) {
  const { lieux } = terrainDe(id);
  const bases = (noms) => noms.filter((l) => lieux[l].qg === null);
  switch (etape?.type) {
    case 'viser': // Elephant, ou troupe a deplacer
    case 'deplacer':
      return bases(lieux[etape.depuis].voisins).filter((l) => tient(piles, l, 1 - actif));
    case 'destination':
      return bases(lieux[etape.depuis].voisins);
    case 'rappel':
      return bases(Object.keys(piles)).filter((l) => l !== etape.depuis && tient(piles, l, actif));
    default:
      return [];
  }
}

// ---------- Deroulement ----------

// Effet d'une troupe qu'on vient de poser : l'etape qui s'ouvre, ou null s'il n'y a rien a faire.
function etapeDeTroupe(etat, force, lieu) {
  const camp = etat.actif;
  const adverse = 1 - camp;
  const pioche = peutPiocher(etat.mains[camp].length, etat.reserves[camp].length);
  if (force === 1 && pioche) return { type: 'accepter', effet: 'piocher', nombre: 2 };
  if (force === 6 && pioche) return { type: 'accepter', effet: 'piocher', nombre: 1 };
  if (force === 5 && etat.mains[adverse].length) return { type: 'accepter', effet: 'voler' };
  if (force === 2 && peutPoser(etat, camp)) return { type: 'renfort' };
  if (force === 3) return avecCibles(etat, { type: 'viser', depuis: lieu });
  return null;
}

function etapeDeBase(etat, lieu) {
  const camp = etat.actif;
  const place = etat.mains[camp].length < MAX_MAIN;
  switch (terrainDe(etat.terrain).effet) {
    case 'rappel':
      return place ? avecCibles(etat, { type: 'rappel', depuis: lieu }) : null;
    case 'pioche':
      return place && etat.reserves[camp].length ? { type: 'accepter', effet: 'piocher', nombre: 1 } : null;
    case 'deplacement':
      return avecCibles(etat, { type: 'deplacer', depuis: lieu });
    case 'retour':
      return place && etat.defausses[camp].length ? { type: 'retour' } : null;
    case 'gel':
      return etat.mains[1 - camp].some((p) => !p.gelee) ? { type: 'accepter', effet: 'geler' } : null;
    default:
      return null;
  }
}

const avecCibles = (etat, etape) => (cibles({ ...etat, etape }).length ? etape : null);

// Ouvre l'etape suivante : une base speciale en attente, sinon la fin du tour.
function avancer(etat, etape = null) {
  while (!etat.fin) {
    if (etape) {
      etat.etape = etape;
      return;
    }
    if (!etat.aResoudre.length) {
      finirTour(etat);
      return;
    }
    etape = etapeDeBase(etat, etat.aResoudre.shift());
  }
  etat.etape = null;
}

function finirTour(etat) {
  for (const piece of etat.mains[etat.actif]) piece.gelee = false;
  etat.actif = 1 - etat.actif;
  etat.tour += 1;
  etat.etape = { type: 'tour' };
  const camp = etat.actif;
  if (peutPiocher(etat.mains[camp].length, etat.reserves[camp].length) || peutPoser(etat, camp)) return;
  // Plus rien a jouer : le plus de medailles gagne ; a egalite, celui qui est bloque perd.
  const gagnant = etat.medailles[camp] > etat.medailles[1 - camp] ? camp : 1 - camp;
  etat.fin = { gagnant, raison: 'bloque', bloque: camp };
  etat.etape = null;
}

function poser(etat, { piece, lieu }) {
  const main = etat.mains[etat.actif];
  const i = main.findIndex((p) => p.id === piece && !p.gelee);
  if (i < 0 || !posesPossibles(etat, etat.actif, main[i].force).includes(lieu)) return false;
  const [{ force }] = main.splice(i, 1);
  const terrain = terrainDe(etat.terrain);
  const { qg, speciale } = terrain.lieux[lieu];
  empiler(etat, lieu, { camp: etat.actif, force });
  noter(etat, { type: 'pose', force, lieu });
  if (qg !== null) {
    etat.fin = { gagnant: etat.actif, raison: 'qg' };
    etat.etape = null;
    return true;
  }
  compterRegions(etat);
  const active = speciale && etat.speciales;
  if (active) etat.aResoudre.push(lieu);
  const brouille = active && terrain.effet === 'brouillage';
  avancer(etat, etat.fin || brouille ? null : etapeDeTroupe(etat, force, lieu));
  return true;
}

function accepter(etat, { effet, nombre }, hasard) {
  const adverse = 1 - etat.actif;
  const main = etat.mains[adverse];
  if (effet === 'piocher') {
    piocher(etat, etat.actif, nombre);
  } else if (effet === 'voler') {
    const [{ force }] = main.splice(Math.floor(hasard() * main.length), 1);
    etat.defausses[adverse].push(force);
    noter(etat, { type: 'vol', force });
  } else {
    const libres = main.filter((p) => !p.gelee);
    libres[Math.floor(hasard() * libres.length)].gelee = true;
    noter(etat, { type: 'gel' });
  }
}

function jouer(etat, camp, action, hasard = Math.random) {
  if (etat.fin || etat.actif !== camp) return false;
  const { etape } = etat;
  const { type } = action;

  if (type === 'poser') return (etape.type === 'tour' || etape.type === 'renfort') && poser(etat, action);

  if (etape.type === 'tour') {
    if (type !== 'piocher' || !peutPiocher(etat.mains[camp].length, etat.reserves[camp].length)) return false;
    piocher(etat, camp, 2);
    finirTour(etat);
    return true;
  }

  // Tous les effets sont facultatifs. Une fois la troupe a deplacer choisie, on peut encore renoncer.
  if (type === 'passer') {
    avancer(etat);
    return true;
  }

  if (type === 'accepter' && etape.type === 'accepter') {
    accepter(etat, etape, hasard);
    avancer(etat);
    return true;
  }

  if (type === 'reprendre' && etape.type === 'retour') {
    const i = etat.defausses[camp].indexOf(action.force);
    if (i < 0) return false;
    etat.defausses[camp].splice(i, 1);
    versMain(etat, camp, action.force);
    noter(etat, { type: 'retour', force: action.force });
    avancer(etat);
    return true;
  }

  if (type !== 'viser' || !cibles(etat).includes(action.lieu)) return false;
  const { lieu } = action;
  if (etape.type === 'deplacer') {
    etat.etape = { type: 'destination', depuis: lieu };
    return true;
  }
  if (etape.type === 'viser') {
    const { force } = retirer(etat, lieu);
    etat.defausses[1 - camp].push(force);
    noter(etat, { type: 'defausse', force, lieu });
  } else if (etape.type === 'rappel') {
    const { force } = retirer(etat, lieu);
    versMain(etat, camp, force);
    noter(etat, { type: 'rappel', force, lieu });
  } else {
    const troupe = retirer(etat, etape.depuis);
    empiler(etat, lieu, troupe);
    noter(etat, { type: 'deplacement', force: troupe.force, depuis: etape.depuis, lieu });
  }
  compterRegions(etat);
  avancer(etat);
  return true;
}

// Ce que voit un camp : ni les reserves, ni le support adverse, ni laquelle est gelee.
function vue(etat, camp) {
  const { reserves, mains, aResoudre, prochainId, ...public_ } = etat;
  return structuredClone({
    ...public_,
    main: mains[camp],
    mains: mains.map((m) => m.length),
    gelees: mains.map((m) => m.filter((p) => p.gelee).length),
    reserves: reserves.map((r) => r.length),
  });
}

export const regles = {
  creer,
  jouer,
  vue,
  // Les joueurs echangent leurs couleurs a chaque manche.
  campHote: (manche) => (manche + 1) % 2,
};
