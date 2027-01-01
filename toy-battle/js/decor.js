// Decor des terrains : de petites formes a nous, semees a l'ecart des bases, des chemins et
// des medailles. Toujours au meme endroit pour un terrain donne.

const MOTIFS = {
  chateau: ['arbre', 'arbre', 'fleur'],
  piscine: ['vague', 'vague', 'bouee'],
  nuages: ['nuage'],
  volcan: ['rocher', 'braise', 'braise'],
  cimetiere: ['tombe', 'rocher', 'arbre'],
  iles: ['vague', 'vague', 'ilot'],
  station: ['etoile', 'point', 'point'],
  tranchees: ['caillou', 'sac'],
};

export function forme(balise, attributs = {}, texte = null) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', balise);
  for (const [nom, valeur] of Object.entries(attributs)) e.setAttribute(nom, valeur);
  if (texte !== null) e.textContent = texte;
  return e;
}

// Points d'une etoile a cinq branches.
export function etoile(x, y, rayon) {
  return Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? rayon * 0.48 : rayon;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    return `${(x + r * Math.cos(a)).toFixed(2)},${(y + r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
}

const rond = (cx, cy, r, classe) => forme('circle', { cx, cy, r, class: classe });

const DESSINS = {
  arbre: (x, y) => [rond(x, y, 3.4, 'feuillage'), rond(x - 0.9, y - 1, 1.9, 'feuillage clair')],
  fleur: (x, y) => [[-1.1, 0], [1.1, 0], [0, -1.1], [0, 1.1]].map(([dx, dy]) => rond(x + dx, y + dy, 0.8, 'petale'))
    .concat(rond(x, y, 0.7, 'coeur')),
  vague: (x, y) => [forme('path', { d: `M${x - 3.6} ${y}q1.8 -2 3.6 0t3.6 0`, class: 'vague' })],
  bouee: (x, y) => [rond(x, y, 2.6, 'bouee'), rond(x, y, 2.6, 'bouee bandes')],
  nuage: (x, y) => [rond(x - 2.4, y + 0.6, 2.2, 'nuage'), rond(x + 2.4, y + 0.6, 2.2, 'nuage'), rond(x, y - 0.6, 3, 'nuage')],
  rocher: (x, y) => [forme('path', { d: `M${x - 3} ${y + 2}l1.2 -3.6l2.4 -1l2.2 2.2l.4 2.4z`, class: 'rocher' })],
  braise: (x, y) => [rond(x, y, 1.3, 'braise'), rond(x + 1.8, y - 1.9, 0.6, 'braise')],
  tombe: (x, y) => [
    forme('path', { d: `M${x - 2.2} ${y + 3}v-4a2.2 2.2 0 0 1 4.4 0v4z`, class: 'tombe' }),
    forme('path', { d: `M${x} ${y - 1.8}v2.8M${x - 1.1} ${y - 0.8}h2.2`, class: 'gravure' }),
  ],
  ilot: (x, y) => [forme('ellipse', { cx: x, cy: y + 1, rx: 4, ry: 2.4, class: 'sable' }), rond(x - 0.4, y - 0.4, 1.8, 'feuillage')],
  etoile: (x, y) => [forme('polygon', { points: etoile(x, y, 1.9), class: 'astre' })],
  point: (x, y) => [rond(x, y, 0.55, 'astre')],
  caillou: (x, y) => [forme('ellipse', { cx: x, cy: y, rx: 2, ry: 1.3, class: 'rocher' })],
  sac: (x, y) => [
    forme('rect', { x: x - 3.4, y: y - 1.4, width: 6.8, height: 2.8, rx: 1.4, class: 'sac' }),
    forme('path', { d: `M${x - 1} ${y - 1.4}v2.8`, class: 'gravure' }),
  ],
};

// Suite pseudo-aleatoire reproductible (mulberry32).
function suite(graine) {
  let a = graine;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const semis = new Map();

/** libre(x, y) : vrai si rien du jeu n'est a cet endroit. Rend [{ motif, x, y }]. */
export function semer(id, libre) {
  if (semis.has(id)) return semis.get(id);
  const hasard = suite([...id].reduce((s, c) => s * 31 + c.charCodeAt(0), 7));
  const motifs = MOTIFS[id] ?? [];
  const poses = [];
  for (let essai = 0; essai < 900 && poses.length < 34 && motifs.length; essai += 1) {
    const x = 4 + hasard() * 92;
    const y = 4 + hasard() * 152;
    if (!libre(x, y) || poses.some((p) => Math.hypot(x - p.x, y - p.y) < 10)) continue;
    poses.push({ motif: motifs[poses.length % motifs.length], x, y });
  }
  semis.set(id, poses);
  return poses;
}

export const dessinerMotif = (motif, x, y) => DESSINS[motif](x, y);
