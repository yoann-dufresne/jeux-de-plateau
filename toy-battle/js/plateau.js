// Dessin du terrain en SVG. Tout est trace ici : aucune image.

import { JOKER, TROUPES, sommet } from './regles.js';

const LARGEUR = 100;
const HAUTEUR = 160;
const BASE = 13; // cote d'une base
const COULEURS = ['bleue', 'rouge'];

export const SYMBOLES = { 1: '💀', 2: '🧭', 3: '🐘', 4: '🪂', 5: '🤖', 6: '🦄', 7: '🐯', [JOKER]: '🦆' };
const SIGNES = { rappel: '↩', pioche: '+1', deplacement: '⇄', retour: '♻', brouillage: '⊘', gel: '❄' };

export const nomForce = (force) => (force === JOKER ? 'J' : String(force));
export const nomTroupe = (force) => `${TROUPES[force].nom} ${force === JOKER ? '(joker)' : force}`;

function forme(balise, attributs = {}, texte = null) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', balise);
  for (const [nom, valeur] of Object.entries(attributs)) e.setAttribute(nom, valeur);
  if (texte !== null) e.textContent = texte;
  return e;
}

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

const MEDAILLES = { 1: [[0, 0]], 2: [[-2.7, 0], [2.7, 0]], 3: [[-2.7, 2.3], [2.7, 2.3], [0, -2.3]] };

// Le camp se lit a la couleur et a la forme : rond pour Bleu, carre pour Rouge.
function jeton(x, y, { camp, force }, hauteur) {
  const g = forme('g', { class: `troupe ${COULEURS[camp]}` });
  const c = BASE + 1;
  g.append(
    forme('rect', { x: x - c / 2, y: y - c / 2, width: c, height: c, rx: camp === 0 ? c / 2 : 1.5 }),
    forme('text', { x, y: y - 0.8, class: 'symbole' }, SYMBOLES[force]),
    forme('text', { x, y: y + 5.4, class: 'force' }, nomForce(force)),
  );
  if (hauteur > 1) {
    g.append(
      forme('circle', { cx: x + 6.3, cy: y - 6.3, r: 2.7, class: 'pile' }),
      forme('text', { x: x + 6.3, y: y - 5.1, class: 'compte' }, hauteur),
    );
  }
  return g;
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
 * depuis : lieu d'ou part l'effet en cours.
 */
export function dessinerPlateau(svg, terrain, vue, { camp, actifs, recents, depuis }) {
  const placer = ({ x, y }) => (camp === 0 ? { x, y } : { x: LARGEUR - x, y: HAUTEUR - y });
  const focus = document.activeElement?.closest?.('.lieu')?.dataset.lieu;
  svg.replaceChildren();
  svg.setAttribute('class', `terrain-${terrain.id}`);
  svg.append(forme('rect', { x: -1, y: -1, width: LARGEUR + 2, height: HAUTEUR + 5, rx: 4, class: 'sol' }));

  for (const classe of ['bord-chemin', 'chemin']) {
    for (const [a, b] of terrain.chemins) {
      const p = placer(terrain.lieux[a]);
      const q = placer(terrain.lieux[b]);
      svg.append(forme('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: classe }));
    }
  }

  terrain.regions.forEach((region, i) => {
    const { x, y } = placer(centreRegion(terrain, region));
    for (const [dx, dy] of MEDAILLES[region.medailles]) {
      svg.append(forme('circle', { cx: x + dx, cy: y + dy, r: 2.3, class: vue.regions[i] ? 'medaille' : 'medaille prise' }));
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
    if (lieu.qg !== null) {
      g.append(
        forme('path', { d: `M${x - 9} ${y + 8}v-13l3 0v3h3v-3h6v3h3v-3h3v13z`, class: `qg ${COULEURS[lieu.qg]}` }),
        forme('text', { x, y: y + 5.6, class: 'nom-qg' }, 'QG'),
      );
    } else {
      g.append(forme('rect', {
        x: x - BASE / 2, y: y - BASE / 2, width: BASE, height: BASE, rx: 2.5, class: speciale ? 'base speciale' : 'base',
      }));
    }
    if (speciale && lieu.filtre) {
      const bas = lieu.qg !== null ? y + 12.5 : y + BASE / 2 + 4.6;
      g.append(forme('text', { x, y: bas, class: 'filtre' }, lieu.filtre.join(' ')));
    } else if (speciale && !dessus) {
      g.append(forme('text', { x, y: y + 2.4, class: 'signe' }, SIGNES[terrain.effet]));
    }
    if (dessus) g.append(jeton(x, y, dessus, vue.piles[nom].length));
    // Une base speciale occupee reste reconnaissable a son cadre.
    if (speciale && dessus && !lieu.filtre) g.append(forme('text', { x: x - 6.4, y: y - 4.6, class: 'rappel-signe' }, SIGNES[terrain.effet]));
    g.append(forme('circle', { cx: x, cy: y, r: 9.6, class: 'halo' }));
    svg.append(g);
  }
  if (focus) svg.querySelector(`[data-lieu="${focus}"]`)?.focus();
}
