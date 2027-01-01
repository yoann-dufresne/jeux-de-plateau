// Dessin du terrain en SVG. Tout est trace ici ; les seules images sont les photos que le
// joueur a ajoutees lui-meme (voir images.js).

import { dessinerMotif, etoile, forme, semer } from './decor.js';
import { JOKER, TROUPES, sommet } from './regles.js';

const LARGEUR = 100;
const HAUTEUR = 160;
const BASE = 13; // cote d'une base
const COULEURS = ['bleue', 'rouge'];

export const SYMBOLES = { 1: '💀', 2: '🧭', 3: '🐘', 4: '🪂', 5: '🤖', 6: '🦄', 7: '🐯', [JOKER]: '🦆' };
const SIGNES = { rappel: '↩', pioche: '+1', deplacement: '⇄', retour: '♻', brouillage: '⊘', gel: '❄' };

export const nomForce = (force) => (force === JOKER ? 'J' : String(force));
export const nomTroupe = (force) => `${TROUPES[force].nom} ${force === JOKER ? '(joker)' : force}`;

function distanceChemin(px, py, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - a.x - t * dx, py - a.y - t * dy);
}

const cote = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const croise = (p, q, a, b) => cote(p, q, a) * cote(p, q, b) < 0 && cote(a, b, p) * cote(a, b, q) < 0;

// Ou poser les medailles d'une region : sans franchir un chemin depuis le milieu de ses bases,
// et loin des bases et des chemins.
const placeMedailles = new Map();
export function centreRegion(terrain, region) {
  if (placeMedailles.has(region)) return placeMedailles.get(region);
  const autour = region.bases.map((b) => terrain.lieux[b]);
  const mx = autour.reduce((s, l) => s + l.x, 0) / autour.length;
  const my = autour.reduce((s, l) => s + l.y, 0) / autour.length;
  const demi = region.medailles > 1 ? 2.7 : 0;
  const traits = terrain.chemins.map(([a, b]) => [terrain.lieux[a], terrain.lieux[b]]);
  let meilleur = { x: mx, y: my };
  let note = -Infinity;
  for (let x = mx - 12; x <= mx + 12; x += 1) {
    for (let y = my - 12; y <= my + 12; y += 1) {
      if (traits.some(([a, b]) => croise({ x: mx, y: my }, { x, y }, a, b))) continue;
      let marge = Infinity;
      for (const px of [x - demi, x + demi]) {
        for (const l of Object.values(terrain.lieux)) marge = Math.min(marge, Math.hypot(px - l.x, y - l.y) - BASE * 0.72);
        for (const [a, b] of traits) marge = Math.min(marge, distanceChemin(px, y, a, b) - 1.5);
      }
      const n = Math.min(marge, 4) - Math.hypot(x - mx, y - my) * 0.12;
      if (n > note) {
        note = n;
        meilleur = { x, y };
      }
    }
  }
  placeMedailles.set(region, meilleur);
  return meilleur;
}

const MEDAILLES = { 1: [[0, 0]], 2: [[-2.9, 0], [2.9, 0]], 3: [[-2.9, 2.4], [2.9, 2.4], [0, -2.4]] };

// Le camp se lit a la couleur et a la forme : rond pour Bleu, carre pour Rouge.
function jeton(x, y, { camp, force }, hauteur, { image, decoupe }) {
  const g = forme('g', { class: `troupe ${COULEURS[camp]}` });
  const c = BASE + 1.4;
  const contour = { x: x - c / 2, y: y - c / 2, width: c, height: c, rx: camp === 0 ? c / 2 : 2 };
  g.append(
    forme('rect', { ...contour, y: contour.y + 1.4, class: 'ombre' }),
    forme('rect', { ...contour, class: 'socle-jeton' }),
  );
  if (image) {
    const d = c - 2.2;
    g.append(forme('image', {
      href: image, x: x - d / 2, y: y - d / 2, width: d, height: d,
      preserveAspectRatio: 'xMidYMid slice', 'clip-path': `url(#${decoupe}-${COULEURS[camp]})`,
    }));
  } else {
    g.append(forme('text', { x: x - 0.6, y: y + 2, class: 'symbole' }, SYMBOLES[force]));
  }
  g.append(
    forme('circle', { cx: x + 4.9, cy: y + 4.7, r: 3.9, class: 'pastille' }),
    forme('text', { x: x + 4.9, y: y + 6.8, class: 'force' }, nomForce(force)),
  );
  if (hauteur > 1) {
    g.append(
      forme('circle', { cx: x + 6.3, cy: y - 6.3, r: 2.9, class: 'pile' }),
      forme('text', { x: x + 6.3, y: y - 5, class: 'compte' }, hauteur),
    );
  }
  return g;
}

function quartierGeneral(x, y, camp) {
  return [
    forme('path', { d: `M${x} ${y - 4}v-7`, class: 'mat' }),
    forme('path', { d: `M${x} ${y - 11}l6.5 2.2l-6.5 2.2z`, class: `drapeau ${COULEURS[camp]}` }),
    forme('path', { d: `M${x - 9.5} ${y + 8}v-13h3.8v3h3.8v-3h3.8v3h3.8v-3h3.8v13z`, class: `qg ${COULEURS[camp]}` }),
    forme('text', { x, y: y + 5, class: 'nom-qg' }, 'QG'),
  ];
}

// Decoupes des photos de troupes, aux formes des deux camps.
function decoupes(prefixe) {
  const defs = forme('defs');
  for (const [camp, rx] of [['bleue', 0.5], ['rouge', 0.12]]) {
    const d = forme('clipPath', { id: `${prefixe}-${camp}`, clipPathUnits: 'objectBoundingBox' });
    d.append(forme('rect', { x: 0, y: 0, width: 1, height: 1, rx, ry: rx }));
    defs.append(d);
  }
  return defs;
}

// Le terrain avec les positions relevees sur la photo du joueur.
const surPhoto = new WeakMap();
function terrainPhoto(terrain, fond) {
  if (!surPhoto.has(fond)) {
    const lieux = Object.fromEntries(Object.entries(terrain.lieux).map(([nom, lieu]) => {
      const [x, y] = fond.points[nom];
      return [nom, { ...lieu, x, y }];
    }));
    surPhoto.set(fond, { ...terrain, lieux, regions: terrain.regions.map((r) => ({ ...r })) });
  }
  return surPhoto.get(fond);
}

function dessinerSol(svg, terrain, placer) {
  svg.append(forme('rect', { x: -1, y: -1, width: LARGEUR + 2, height: HAUTEUR + 5, rx: 4, class: 'sol' }));

  const traits = terrain.chemins.map(([a, b]) => [terrain.lieux[a], terrain.lieux[b]]);
  const medailles = terrain.regions.map((r) => centreRegion(terrain, r));
  const libre = (x, y) => Object.values(terrain.lieux).every((l) => Math.hypot(x - l.x, y - l.y) > 12)
    && medailles.every((m) => Math.hypot(x - m.x, y - m.y) > 9)
    && traits.every(([a, b]) => distanceChemin(x, y, a, b) > 5.5);
  for (const { motif, x, y } of semer(terrain.id, libre)) {
    const p = placer({ x, y });
    svg.append(...dessinerMotif(motif, p.x, p.y));
  }

  for (const classe of ['bord-chemin', 'chemin', 'pointilles']) {
    for (const [a, b] of terrain.chemins) {
      const p = placer(terrain.lieux[a]);
      const q = placer(terrain.lieux[b]);
      svg.append(forme('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: classe }));
    }
  }
}

export function decrireLieu(terrain, vue, nom) {
  const lieu = terrain.lieux[nom];
  const filtre = lieu.filtre && vue.speciales ? ` (forces ${lieu.filtre.join(', ')} et joker)` : '';
  if (lieu.qg !== null) return `QG ${lieu.qg === 0 ? 'bleu' : 'rouge'}${filtre}`;
  const type = lieu.speciale && vue.speciales ? `Base spéciale${filtre}` : 'Base';
  const pile = vue.piles[nom] ?? [];
  if (!pile.length) return `${type} vide`;
  const troupes = pile.map((t) => `${nomTroupe(t.force)} ${t.camp === 0 ? 'bleu' : 'rouge'}`).reverse();
  return `${type} : ${troupes.join(', sur ')}`;
}

/**
 * Redessine tout le terrain. camp : celui qui regarde, son QG est en bas.
 * actifs : lieux que l'on peut toucher pour agir ; recents : lieux touches au dernier tour ;
 * depuis : lieu d'ou part l'effet en cours. troupes : photos des troupes par force ;
 * fond : photo du terrain, { src, largeur, hauteur, points }.
 */
export function dessinerPlateau(svg, modele, vue, { camp, actifs, recents, depuis, troupes = new Map(), fond = null }) {
  const terrain = fond ? terrainPhoto(modele, fond) : modele;
  const hauteur = fond ? (LARGEUR * fond.hauteur) / fond.largeur : HAUTEUR;
  const placer = ({ x, y }) => (camp === 0 ? { x, y } : { x: LARGEUR - x, y: hauteur - y });
  const focus = svg.contains(document.activeElement) ? document.activeElement.closest('.lieu')?.dataset.lieu : null;
  const decoupe = `decoupe-${svg.id}`;
  svg.replaceChildren(decoupes(decoupe));
  svg.setAttribute('class', `terrain-${terrain.id}${fond ? ' photo' : ''}`);
  svg.setAttribute('viewBox', fond ? `-2 -2 ${LARGEUR + 4} ${hauteur + 4}` : `-1 -1 ${LARGEUR + 2} ${HAUTEUR + 5}`);

  if (fond) {
    svg.append(forme('image', {
      href: fond.src, x: 0, y: 0, width: LARGEUR, height: hauteur, preserveAspectRatio: 'none',
      ...(camp === 0 ? {} : { transform: `rotate(180 ${LARGEUR / 2} ${hauteur / 2})` }),
    }));
  } else {
    dessinerSol(svg, terrain, placer);
  }

  terrain.regions.forEach((region, i) => {
    const { x, y } = placer(centreRegion(terrain, region));
    for (const [dx, dy] of MEDAILLES[region.medailles]) {
      svg.append(forme('polygon', { points: etoile(x + dx, y + dy, 3), class: vue.regions[i] ? 'medaille' : 'medaille prise' }));
    }
  });

  for (const [nom, lieu] of Object.entries(terrain.lieux)) {
    const { x, y } = placer(lieu);
    const classes = ['lieu'];
    if (actifs.includes(nom)) classes.push('actif');
    if (recents.includes(nom)) classes.push('recent');
    if (nom === depuis) classes.push('depuis');
    const g = forme('g', { class: classes.join(' '), 'data-lieu': nom, tabindex: 0, role: 'button' });
    g.setAttribute('aria-label', decrireLieu(terrain, vue, nom) + (actifs.includes(nom) ? ', possible' : ''));
    const speciale = lieu.speciale && vue.speciales;
    const dessus = sommet(vue.piles, nom);
    const carre = { x: x - BASE / 2, y: y - BASE / 2, width: BASE, height: BASE, rx: 2.5 };
    if (fond) {
      // La photo montre deja bases et QG : il ne reste qu'une zone a toucher.
      g.append(forme('rect', { ...carre, class: 'zone' }));
    } else if (lieu.qg !== null) {
      g.append(...quartierGeneral(x, y, lieu.qg));
    } else {
      g.append(
        forme('rect', { ...carre, y: carre.y + 1.4, class: 'ombre' }),
        forme('rect', { ...carre, class: speciale ? 'base speciale' : 'base' }),
      );
    }
    if (!fond && speciale && lieu.filtre) {
      const bas = y + 12.8; // sous la pastille d'une troupe
      g.append(forme('text', { x, y: bas, class: 'filtre' }, lieu.filtre.join(' ')));
    } else if (!fond && speciale && !dessus) {
      g.append(forme('text', { x, y: y + 2.4, class: 'signe' }, SIGNES[terrain.effet]));
    }
    if (dessus) g.append(jeton(x, y, dessus, vue.piles[nom].length, { image: troupes.get(dessus.force), decoupe }));
    // Une base speciale occupee reste reconnaissable a son cadre.
    if (speciale && dessus && !lieu.filtre) g.append(forme('text', { x: x - 6.4, y: y - 4.6, class: 'rappel-signe' }, SIGNES[terrain.effet]));
    g.append(forme('circle', { cx: x, cy: y, r: 9.8, class: 'halo' }));
    svg.append(g);
  }
  if (focus) svg.querySelector(`[data-lieu="${focus}"]`)?.focus();
}
