// L'interface de Toy Battle : reglages, support, boutons, messages.

import { $, el } from '../../commun/salon.js';
import { baisserRideau } from '../../commun/rideau.js';
import { ouvrirTable } from '../../commun/table.js';
import { installerPhotos, photoTerrain, photosTroupes } from './images.js';
import { FIGURINES, decrireLieu, dessinerPlateau, nomForce, nomTroupe } from './plateau.js';
import { EFFETS, TROUPES, cibles, peutPiocher, posesPossibles, regles } from './regles.js';
import { TERRAINS, terrainDe } from './terrains.js';

const NOMS = ['Bleu', 'Rouge'];

let choisie = null; // troupe du support choisie (son numero)
let info = ''; // ce que le joueur vient de toucher

const table = ouvrirTable({
  jeu: 'toy-battle',
  titre: 'Toy Battle',
  regles,
  secret: true,
  options: () => ({ terrain: $('terrain').value, speciales: $('speciales').checked }),
  modes: [{ id: 'duo', texte: 'À deux sur cet appareil' }],
  actualiser,
});

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

// ---------- Textes ----------

const ETAPES = {
  tour: 'À vous : piochez, ou posez une troupe.',
  renfort: `${TROUPES[2].nom} : posez une troupe de plus.`,
  viser: `${TROUPES[3].nom} : touchez la troupe adverse voisine à défausser.`,
  rappel: 'Base spéciale : touchez une de vos autres troupes pour la reprendre.',
  deplacer: 'Base spéciale : touchez la troupe adverse voisine à déplacer.',
  destination: 'Touchez la base où elle va.',
  retour: 'Base spéciale : choisissez une troupe défaussée à reprendre.',
};

function questionFacultative({ effet, nombre }) {
  if (effet === 'piocher') return `Piocher ${pluriel(nombre, 'troupe')} de plus ?`;
  return effet === 'voler' ? `${TROUPES[5].nom} : défausser au hasard une troupe adverse ?` : 'Base spéciale : geler au hasard une troupe adverse ?';
}

const RAISONS = {
  qg: () => 'quartier général capturé',
  medailles: () => 'objectif de médailles atteint',
  bloque: ({ bloque }) => `${NOMS[bloque]} ne peut plus jouer, on compare les médailles`,
};

function texte(vue) {
  const { camp } = table;
  const surPlace = table.mode === 'duo';
  if (vue.fin) {
    const raison = `${RAISONS[vue.fin.raison](vue.fin)}.`;
    if (surPlace) return `${NOMS[vue.fin.gagnant]} gagne : ${raison}`;
    const fin = `${vue.fin.gagnant === camp ? 'Victoire' : 'Défaite'} : ${raison}`;
    if (table.revanche.moi) return `${fin} En attente de l'adversaire pour la revanche.`;
    return table.revanche.autre ? `${fin} Votre adversaire propose une revanche.` : fin;
  }
  if (table.aPasser) return `${NOMS[camp]}, votre tour est fini.`;
  if (vue.actif !== camp) return `Au tour de ${NOMS[vue.actif]}...`;
  return vue.etape.type === 'accepter' ? questionFacultative(vue.etape) : ETAPES[vue.etape.type];
}

// Une ligne du journal, sans son sujet : "pose Roxy 7".
function phrase(e) {
  const autre = NOMS[1 - e.camp];
  switch (e.type) {
    case 'pioche': return `pioche ${pluriel(e.nombre, 'troupe')}`;
    case 'pose': return `pose ${nomTroupe(e.force)}`;
    case 'vol': return `défausse ${nomTroupe(e.force)} du support de ${autre}`;
    case 'gel': return `gèle une troupe de ${autre}`;
    case 'defausse': return `défausse ${nomTroupe(e.force)} de ${autre}`;
    case 'rappel': return `reprend ${nomTroupe(e.force)}`;
    case 'retour': return `récupère ${nomTroupe(e.force)} de sa défausse`;
    case 'deplacement': return `déplace ${nomTroupe(e.force)} de ${autre}`;
    case 'medailles':
      return e.pour === e.camp ? `gagne ${pluriel(e.nombre, 'médaille')}` : `donne ${pluriel(e.nombre, 'médaille')} à ${autre}`;
    default: return '';
  }
}

// Journal regroupe par tour, du plus recent au plus ancien.
function tours(journal) {
  const parTour = new Map();
  for (const e of journal) {
    if (!parTour.has(e.tour)) parTour.set(e.tour, []);
    parTour.get(e.tour).push(e);
  }
  return [...parTour.values()].reverse().map((entrees) => `${NOMS[entrees[0].camp]} ${entrees.map(phrase).join(', ')}.`);
}

// ---------- Actions ----------

const pieceChoisie = (vue) => vue.main.find((p) => p.id === choisie && !p.gelee) ?? null;
const peutPoser = (vue) => ['tour', 'renfort'].includes(vue.etape?.type);

function agir(action) {
  choisie = null;
  info = '';
  table.jouer(action);
}

function lieuxActifs(vue) {
  if (!table.aMoi) return [];
  if (!peutPoser(vue)) return cibles(vue);
  const piece = pieceChoisie(vue);
  return piece ? posesPossibles(vue, table.camp, piece.force) : [];
}

function toucherLieu(lieu) {
  const { vue } = table;
  if (lieuxActifs(vue).includes(lieu)) {
    agir(peutPoser(vue) ? { type: 'poser', piece: choisie, lieu } : { type: 'viser', lieu });
    return;
  }
  info = `${decrireLieu(terrainDe(vue.terrain), vue, lieu)}.`;
  actualiser();
}

function toucherPiece(piece) {
  choisie = choisie === piece.id ? null : piece.id;
  info = '';
  actualiser();
}

// ---------- Affichage ----------

function ligneCamp(element, vue, camp) {
  const { objectif } = terrainDe(vue.terrain);
  const surPlace = table.mode === 'duo';
  const qui = surPlace ? '' : (camp === table.camp ? ' (vous)' : ' (adversaire)');
  const gelees = vue.gelees[camp] ? `, ${pluriel(vue.gelees[camp], 'gelée')}` : '';
  const defausse = vue.defausses[camp].length ? [...vue.defausses[camp]].sort().map(nomForce).join(' ') : 'vide';
  element.className = `camp ${camp === 0 ? 'bleue' : 'rouge'}${!vue.fin && vue.actif === camp ? ' active' : ''}`;
  element.replaceChildren(
    el('strong', {}, `${NOMS[camp]}${qui}`),
    el('span', { className: 'medailles', title: 'Médailles gagnées / objectif' }, `★ ${vue.medailles[camp]}/${objectif}`),
    el('span', {}, `Support ${vue.mains[camp]}${gelees}`),
    el('span', {}, `Réserve ${vue.reserves[camp]}`),
    el('span', {}, `Défausse ${defausse}`),
    el('span', { title: 'Manches gagnées' }, `Manches ${table.scores[camp]}`),
  );
}

// Notre figurine, ou la photo du joueur.
const image = (force, photos = photosTroupes()) => el('img', { src: photos.get(Number(force)) ?? FIGURINES[force], alt: '' });

function dessinerSupport(vue) {
  const utile = table.aMoi && peutPoser(vue);
  $('support').className = table.camp === 0 ? 'bleue' : 'rouge';
  const photos = photosTroupes();
  $('support').replaceChildren(...[...vue.main].sort((a, b) => a.force - b.force || a.id - b.id).map((piece) => {
    const b = el('button', { type: 'button', className: 'piece', donnees: { force: piece.force, piece: piece.id } },
      el('span', { className: 'symbole' }, piece.gelee ? '❄' : image(piece.force, photos)),
      el('strong', {}, nomForce(piece.force)),
      el('span', { className: 'nom' }, TROUPES[piece.force].nom));
    b.setAttribute('aria-label', nomTroupe(piece.force) + (piece.gelee ? ', gelée pour ce tour' : ''));
    b.setAttribute('aria-pressed', String(piece.id === choisie));
    b.title = TROUPES[piece.force].effet;
    b.disabled = !utile || piece.gelee;
    b.addEventListener('click', () => toucherPiece(piece));
    return b;
  }));
}

function texteInfo(vue) {
  const piece = pieceChoisie(vue);
  if (info || !piece) return info;
  const debut = `${nomTroupe(piece.force)}. ${TROUPES[piece.force].effet}`;
  return posesPossibles(vue, table.camp, piece.force).length ? debut : `${debut} Aucune base possible pour l'instant.`;
}

function actualiser() {
  const { vue } = table;
  if (!table.ouverte) {
    choisie = null;
    info = '';
    table.afficher();
    return;
  }
  if (vue && !(table.aMoi && peutPoser(vue) && pieceChoisie(vue))) choisie = null;
  const lignes = vue ? tours(vue.journal) : [];
  table.afficher({
    texte: vue ? texte(vue) : 'Connexion à la partie...',
    detail: table.avis || lignes[0] || '',
    aMoi: table.aMoi,
  });
  $('table').hidden = !vue;
  if (!vue) return;

  const { camp, aMoi } = table;
  const terrain = terrainDe(vue.terrain);
  const etape = aMoi ? vue.etape : null;

  ligneCamp($('camp-adverse'), vue, 1 - camp);
  ligneCamp($('camp-mien'), vue, camp);
  dessinerPlateau($('plateau'), terrain, vue, {
    camp,
    actifs: lieuxActifs(vue),
    recents: vue.journal.filter((e) => e.lieu && e.camp !== camp && e.tour >= vue.tour - 1).map((e) => e.lieu),
    depuis: etape?.depuis ?? null,
    troupes: photosTroupes(),
    fond: photoTerrain(vue.terrain),
  });
  dessinerSupport(vue);
  $('info').textContent = texteInfo(vue);

  $('choix').hidden = etape?.type !== 'retour';
  $('choix').replaceChildren(...(etape?.type !== 'retour' ? [] : [...new Set(vue.defausses[camp])].sort().map((force) => {
    const b = el('button', { type: 'button', donnees: { force } }, image(force), nomTroupe(force));
    b.addEventListener('click', () => agir({ type: 'reprendre', force }));
    return b;
  })));

  const aPiocher = Math.min(2, vue.reserves[camp], 8 - vue.mains[camp]);
  $('piocher').hidden = etape?.type !== 'tour';
  $('piocher').disabled = !peutPiocher(vue.mains[camp], vue.reserves[camp]);
  $('piocher').textContent = $('piocher').disabled
    ? (vue.reserves[camp] ? 'Support plein' : 'Réserve vide')
    : `Piocher ${pluriel(aPiocher, 'troupe')}`;
  $('accepter').hidden = etape?.type !== 'accepter';
  $('accepter').textContent = { piocher: 'Piocher', voler: 'Défausser', geler: 'Geler' }[etape?.effet] ?? '';
  $('renoncer').hidden = !etape || etape.type === 'tour';
  $('passer').hidden = !table.aPasser;
  $('passer').textContent = `Passer l'appareil à ${NOMS[1 - camp]}`;
  $('rejouer').hidden = !vue.fin || Boolean(table.arret);
  $('rejouer').disabled = !table.peutRejouer;
  $('recommencer').hidden = table.mode !== 'duo' || Boolean(vue.fin);

  $('journal').replaceChildren(...lignes.slice(0, 12).map((l) => el('li', {}, l)));
  $('aide-terrain').textContent = `${terrain.nom} : ${pluriel(terrain.objectif, 'médaille')} pour gagner. ${effetTerrain(terrain, vue.speciales)}`;
}

// ---------- Accueil ----------

function effetTerrain({ effet }, speciales) {
  if (!effet) return 'Pas de base spéciale, mais Bleu a deux QG et Rouge un seul.';
  return speciales ? EFFETS[effet] : 'Les bases spéciales sont des bases ordinaires.';
}

function decrireReglages() {
  const terrain = terrainDe($('terrain').value);
  $('effet-terrain').textContent = `${pluriel(terrain.objectif, 'médaille')} pour gagner. ${effetTerrain(terrain, $('speciales').checked)}`;
}

$('terrain').append(...TERRAINS.map((t) => el('option', { value: t.id }, t.nom)));
$('terrain').addEventListener('change', decrireReglages);
$('speciales').addEventListener('change', decrireReglages);
decrireReglages();

$('aide-troupes').append(...Object.entries(TROUPES).map(([force, { nom, effet }]) =>
  el('li', {}, el('img', { src: FIGURINES[force], alt: '' }), el('strong', {}, `${nomForce(Number(force))} ${nom}`), ` : ${effet}`)));

// ---------- Branchements ----------

const lieuDe = (e) => e.target.closest('.lieu')?.dataset.lieu;
$('plateau').addEventListener('click', (e) => {
  const lieu = lieuDe(e);
  if (lieu) toucherLieu(lieu);
});
$('plateau').addEventListener('keydown', (e) => {
  const lieu = lieuDe(e);
  if (!lieu || (e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault();
  toucherLieu(lieu);
});
$('piocher').addEventListener('click', () => agir({ type: 'piocher' }));
$('accepter').addEventListener('click', () => agir({ type: 'accepter' }));
$('renoncer').addEventListener('click', () => agir({ type: 'passer' }));
$('passer').addEventListener('click', () => {
  info = '';
  baisserRideau(NOMS[1 - table.camp], () => table.passerAppareil());
});
$('rejouer').addEventListener('click', () => table.rejouer());
$('recommencer').addEventListener('click', () => {
  if (window.confirm('Abandonner la partie en cours et en commencer une autre ?')) table.recommencer();
});

installerPhotos(() => { if (table.ouverte) actualiser(); });
table.lancer();
