// Dessin du terrain en SVG. Les images sont nos figurines et objets (../dessins/), ou les
// photos que le joueur a ajoutees lui-meme (voir images.js).

import { dessin, etoile, forme, matiere, semer } from './decor.js';
import { JOKER, TROUPES, sommet } from './regles.js';

const LARGEUR = 100;
const HAUTEUR = 160;
const BASE = 15; // cote d'une base
const JETON = 17;
const COULEURS = ['bleue', 'rouge'];

export const FIGURINES = Object.fromEntries(
  Object.entries({
    1: 'squelette', 2: 'capitaine', 3: 'elephant', 4: 'parachutiste', 5: 'robot', 6: 'licorne', 7: 'tigre', [JOKER]: 'canard',
  }).map(([force, nom]) => [force, `dessins/${nom}.svg`]),
);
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
  const demi = region.medailles > 1 ? 3.3 : 0;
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

const MEDAILLES = { 1: [[0, 0]], 2: [[-3.3, 0], [3.3, 0]], 3: [[-3.3, 2.8], [3.3, 2.8], [0, -2.8]] };

// Le camp se lit a la couleur et a la forme : rond pour Bleu, carre pour Rouge.
function jeton(x, y, { camp, force }, hauteur, { photo, decoupe }) {
  const g = forme('g', { class: `troupe ${COULEURS[camp]}` });
  const plaque = (cote, classe, dy = 0) => forme('rect', {
    x: x - cote / 2, y: y - cote / 2 + dy, width: cote, height: cote,
    rx: camp === 0 ? cote / 2 : cote / 7, class: classe,
  });
  g.append(plaque(JETON, 'ombre', 1.6), plaque(JETON, 'socle-jeton'), plaque(JETON - 3, 'fond-jeton'));
  if (photo) {
    const d = JETON - 3;
    g.append(forme('image', {
      href: photo, x: x - d / 2, y: y - d / 2, width: d, height: d,
      preserveAspectRatio: 'xMidYMid slice', 'clip-path': `url(#${decoupe}-${COULEURS[camp]})`,
    }));
  } else {
    // La figurine deborde un peu de son socle, comme un jouet pose dessus.
    const d = camp === 0 ? JETON - 1.4 : JETON - 0.6;
    g.append(forme('image', { href: FIGURINES[force], x: x - d / 2, y: y - d / 2 - 0.8, width: d, height: d }));
  }
  g.append(
    forme('circle', { cx: x + 6.2, cy: y + 5.8, r: 4, class: 'pastille' }),
    forme('text', { x: x + 6.2, y: y + 8, class: 'force' }, nomForce(force)),
  );
  if (hauteur > 1) {
    g.append(
      forme('circle', { cx: x + 7.2, cy: y - 7.2, r: 3, class: 'pile' }),
      forme('text', { x: x + 7.2, y: y - 5.8, class: 'compte' }, hauteur),
    );
  }
  return g;
}

// Une dalle de pierre ; une base speciale est une estrade de bois cerclee d'or.
function socle(x, y, speciale) {
  const carre = (cote, classe, dy = 0) => forme('rect', {
    x: x - cote / 2, y: y - cote / 2 + dy, width: cote, height: cote, rx: 3, class: classe,
  });
  const traits = speciale
    ? `M${x - 6} ${y - 2.5}h12M${x - 6} ${y + 2.5}h12`
    : `M${x - 7} ${y - 1}l4 1l2 -3l1 -4M${x - 3} ${y}l1 4l-3 3M${x - 2} ${y + 4}l5 -1l4 2M${x + 3} ${y + 3}l1 -5l3 -2M${x - 1} ${y - 3}l5 1`;
  return [
    carre(BASE, 'ombre', 1.8),
    carre(BASE, speciale ? 'base speciale' : 'base'),
    forme('path', { d: traits, class: 'joints' }),
    carre(BASE - 2.4, 'biseau'),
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
  const grain = `sol-${svg.id}`;
  svg.append(matiere(terrain.id, grain));
  const cadre = { x: -1, y: -1, width: LARGEUR + 2, height: HAUTEUR + 5, rx: 4 };
  svg.append(forme('rect', { ...cadre, class: 'sol' }), forme('rect', { ...cadre, fill: `url(#${grain})` }));

  const traits = terrain.chemins.map(([a, b]) => [terrain.lieux[a], terrain.lieux[b]]);
  const medailles = terrain.regions.map((r) => centreRegion(terrain, r));
  const libre = (x, y, r) => Object.values(terrain.lieux).every((l) => Math.hypot(x - l.x, y - l.y) > r + (l.qg === null ? 8.5 : 11))
    && medailles.every((m) => Math.hypot(x - m.x, y - m.y) > r + 5)
    && traits.every(([a, b]) => distanceChemin(x, y, a, b) > r + 1.5);
  for (const { objet, x, y, taille } of semer(terrain.id, libre)) {
    const p = placer({ x, y });
    svg.append(dessin(objet, p.x, p.y, taille));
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
      const g = forme('g', { class: vue.regions[i] ? 'medaille' : 'medaille prise' });
      g.append(
        forme('circle', { cx: x + dx, cy: y + dy, r: 3.2 }),
        forme('polygon', { points: etoile(x + dx, y + dy, 2.4) }),
      );
      svg.append(g);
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
    if (fond) {
      // La photo montre deja bases et QG : il ne reste qu'une zone a toucher.
      g.append(forme('rect', { x: x - BASE / 2, y: y - BASE / 2, width: BASE, height: BASE, rx: 2.5, class: 'zone' }));
    } else if (lieu.qg !== null) {
      g.append(dessin(`qg-${lieu.qg === 0 ? 'bleu' : 'rouge'}`, x, y - 1.2, 22, 19.7));
    } else {
      g.append(...socle(x, y, speciale));
    }
    if (!fond && speciale && lieu.filtre) {
      const bas = y + 13.8; // sous la pastille d'une troupe
      g.append(forme('text', { x, y: bas, class: 'filtre' }, lieu.filtre.join(' ')));
    } else if (!fond && speciale && !dessus) {
      g.append(
        forme('circle', { cx: x, cy: y, r: 4.8, class: 'enseigne' }),
        forme('text', { x, y: y + 2.4, class: 'signe' }, SIGNES[terrain.effet]),
      );
    }
    if (dessus) g.append(jeton(x, y, dessus, vue.piles[nom].length, { photo: troupes.get(dessus.force), decoupe }));
    // Une base speciale occupee reste reconnaissable a son cadre.
    if (speciale && dessus && !lieu.filtre) g.append(forme('text', { x: x - 7.4, y: y - 5.4, class: 'rappel-signe' }, SIGNES[terrain.effet]));
    g.append(forme('circle', { cx: x, cy: y, r: 11, class: 'halo' }));
    svg.append(g);
  }
  if (focus) svg.querySelector(`[data-lieu="${focus}"]`)?.focus();
}
