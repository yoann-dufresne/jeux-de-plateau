// Le sol et le decor des terrains. Les objets du decor sont nos dessins (../dessins/), semes
// a l'ecart des bases, des chemins et des medailles, toujours au meme endroit pour un terrain.

const OBJETS = {
  chateau: ['arbre', 'buisson', 'sapin', 'arbre', 'rocher'],
  piscine: ['bouee', 'ballon', 'voilier', 'bouee'],
  nuages: ['nuage', 'montgolfiere', 'nuage', 'nuage'],
  volcan: ['lave', 'basalte', 'fougere', 'lave'],
  cimetiere: ['tombe', 'arbremort', 'tombe', 'citrouille', 'sapin'],
  iles: ['palmier', 'voilier', 'palmier', 'rocher'],
  station: ['planete', 'fusee', 'lune', 'soucoupe'],
  tranchees: ['sacs', 'cactus', 'caisse', 'rocher'],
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

// ---------- La matiere du sol ----------

const HERBE = [['path', { d: 'M3 7l1-3l1 3M5 7l1.5-2.5M13 16l1-3l1 3M13 16l-1.5-2.5', class: 'trait' }]];
const EAU = [['path', { d: 'M1 5q2.5-2 5 0t5 0M9 15q2.5-2 5 0t5 0', class: 'trait' }]];
const TERRE = [
  ['circle', { cx: 4, cy: 5, r: 0.9, class: 'grain' }],
  ['circle', { cx: 15, cy: 13, r: 0.6, class: 'grain' }],
  ['path', { d: 'M8 12l3 2l1 3M16 3l-2 3', class: 'trait' }],
];
const MATIERES = {
  chateau: HERBE,
  cimetiere: HERBE,
  piscine: [['path', { d: 'M0 0H20M0 10H20M0 0V20M10 0V20', class: 'trait' }]], // carrelage
  iles: EAU,
  nuages: [['circle', { cx: 5, cy: 5, r: 3.5, class: 'grain' }], ['circle', { cx: 14, cy: 15, r: 2.5, class: 'grain' }]],
  volcan: TERRE,
  tranchees: TERRE,
  station: [ // plaques de metal rivetees
    ['path', { d: 'M0 0H20M0 0V20', class: 'trait' }],
    ...[[2.5, 2.5], [17.5, 2.5], [2.5, 17.5], [17.5, 17.5]].map(([cx, cy]) => ['circle', { cx, cy, r: 0.7, class: 'grain' }]),
  ],
};

export function matiere(id, nom) {
  const motif = forme('pattern', { id: nom, width: 20, height: 20, patternUnits: 'userSpaceOnUse' });
  for (const [balise, attributs] of MATIERES[id] ?? []) motif.append(forme(balise, attributs));
  return motif;
}

// ---------- Les objets ----------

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

/** libre(x, y, r) : vrai si rien du jeu n'est a moins de r. Rend [{ objet, x, y, taille }]. */
export function semer(id, libre) {
  if (semis.has(id)) return semis.get(id);
  const hasard = suite([...id].reduce((s, c) => s * 31 + c.charCodeAt(0), 7));
  const objets = OBJETS[id] ?? [];
  const poses = [];
  // Les grands d'abord, puis les petits dans les trous.
  for (const taille of [15, 11.5, 8.5]) {
    for (let essai = 0; essai < 700 && objets.length; essai += 1) {
      const x = 2 + hasard() * 96;
      const y = 3 + hasard() * 155;
      if (!libre(x, y, taille / 2) || poses.some((p) => Math.hypot(x - p.x, y - p.y) < (taille + p.taille) / 2 + 1)) continue;
      poses.push({ objet: objets[poses.length % objets.length], x, y, taille });
    }
  }
  poses.sort((a, b) => a.y - b.y); // ceux du bas passent devant
  semis.set(id, poses);
  return poses;
}

export const dessin = (nom, x, y, largeur, hauteur = largeur) => forme('image', {
  href: `dessins/${nom}.svg`, x: x - largeur / 2, y: y - hauteur / 2, width: largeur, height: hauteur,
});
