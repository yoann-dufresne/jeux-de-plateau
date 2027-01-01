// Les 8 terrains : bases, chemins, regions a medailles. Aucun acces a la page.
//
// Chaque terrain tient dans un cadre de 100 x 160, quartier general (QG) bleu en bas.
// bases : "nom x y", suivi de "*" pour une base speciale ou des forces admises ("12", "345").
// qg : "nom x y", avec les memes forces admises si le QG est filtre.
// chemins : "a-b". regions : "medailles:bases qui l'entourent".
// Les positions sont les notres ; seuls comptent pour le jeu les liens entre les bases.

const DESCRIPTIONS = [
  {
    id: 'chateau',
    nom: 'Le château',
    effet: 'rappel',
    objectif: 7,
    qg: [['B 50 150'], ['R 50 10']],
    bases: `a 16 12, b 84 12, c 38 36, d 62 36, e 14 50 *, f 86 50 *, g 18 80, h 50 80, i 82 80,
      j 14 110 *, k 86 110 *, l 38 124, m 62 124, n 16 148, o 84 148`,
    chemins: `R-a R-b a-c b-d c-e d-f e-g f-i c-g c-h d-h d-i
      g-l h-l h-m i-m g-j i-k j-l k-m l-n m-o n-B o-B`,
    regions: '3:abcdh 1:ceg 1:dfi 2:cghl 2:dhim 1:gjl 1:ikm 3:hlmno',
  },
  {
    id: 'piscine',
    nom: 'La piscine',
    effet: 'filtre',
    objectif: 6,
    qg: [['B 14 148', 'C 86 148 67'], ['R 86 12', 'S 14 12 67']],
    bases: `a 50 14, b 16 40, c 50 42, d 84 40 12, e 16 68 345, f 84 65, g 50 80 67, h 16 95, i 84 92 345,
      j 16 120 12, k 50 118, l 84 120, m 50 146`,
    chemins: `R-a S-c a-c a-d b-c c-d b-e b-g c-g d-f f-g e-h g-h g-k g-l f-i i-l h-j j-k k-l j-m k-m m-B k-C`,
    regions: '1:acd 1:bcg 2:cdfg 2:begh 2:fgil 2:ghjk 1:gkl 1:jkm',
  },
  {
    id: 'nuages',
    nom: 'La cité des nuages',
    effet: 'pioche',
    objectif: 8,
    qg: [['B 50 150'], ['R 50 10']],
    bases: `a 12 22, b 88 22, c 50 37 *, d 12 51, e 88 51, f 50 66 *, g 12 80, h 88 80, i 50 94 *,
      j 12 109, k 88 109, l 50 123 *, m 12 138, n 88 138`,
    chemins: `R-a R-b a-c b-c a-d b-e c-d c-e d-f e-f d-g e-h f-g f-h g-i h-i g-j h-k i-j i-k j-l k-l j-m k-n
      l-m l-n m-B n-B`,
    regions: '1:abc 1:acd 1:bce 2:cdef 1:dfg 1:efh 2:fghi 1:gij 1:hik 2:ijkl 1:jlm 1:kln 1:lmn',
  },
  {
    id: 'volcan',
    nom: 'La jungle du volcan',
    effet: 'deplacement',
    objectif: 7,
    qg: [['B 14 146'], ['R 86 14']],
    bases: `a 16 14, b 51 14, c 13 47 *, d 51 47, e 84 47, f 14 80, g 50 80, h 86 80, i 16 113, j 49 113, k 87 113 *,
      l 49 146, m 84 146`,
    chemins: 'a-b b-R a-c b-d b-e R-e c-d c-f d-g e-h f-g g-h f-i g-j h-k j-k i-B i-l j-l k-m B-l l-m',
    regions: '2:abcd 2:cdfg 3:bdegh 3:fgijl 2:ghjk 2:jklm',
  },
  {
    id: 'cimetiere',
    nom: 'Le cimetière hanté',
    effet: 'retour',
    objectif: 7,
    qg: [['B 16 148'], ['R 84 12']],
    bases: `a 30 14, b 14 36 *, c 54 36, d 86 36 *, e 32 57, f 68 57, g 12 80, h 50 80, i 88 80, j 32 103, k 68 103,
      l 14 124 *, m 46 124, n 86 124 *, o 70 146`,
    chemins: `R-a R-c a-b a-c a-e b-e c-d c-f d-f e-f e-g e-h f-h f-i g-j h-j h-k i-k j-k j-l j-m k-n k-o l-m m-o n-o
      m-B o-B`,
    regions: '1:abe 2:acef 1:cdf 1:efh 2:eghj 2:fhik 1:hjk 1:jlm 2:jkmo 1:kno',
  },
  {
    id: 'iles',
    nom: 'La mer des îles',
    effet: null,
    objectif: 5,
    qg: [['B 16 146', 'C 88 146'], ['R 50 14']],
    bases: `a 16 18, b 78 30, c 16 48, d 50 48, e 86 62, f 16 80, g 50 80, h 86 100, i 16 110, j 42 110, k 66 119, l 50 146`,
    chemins: 'R-a R-d a-c b-d b-e b-k c-d c-f d-g e-h f-g f-j g-k h-k h-C i-j i-B j-l k-l l-B',
    regions: '1:acd 2:cdfg 2:bdgk 2:behk 3:fgjkl 1:ijl',
  },
  {
    id: 'station',
    nom: 'La station spatiale',
    effet: 'brouillage',
    objectif: 7,
    qg: [['B 12 148'], ['R 88 12']],
    bases: `a 12 12, b 57 26, c 12 47, d 88 47, e 50 56, f 29 80 *, g 50 80 *, h 71 80 *, i 50 104, j 12 113, k 88 113,
      l 43 134, m 88 148`,
    chemins: `R-a R-b a-c a-e b-d b-e c-e c-f d-e d-h e-f e-g e-h f-g g-h f-i f-j g-i h-i h-k i-j i-k i-l i-m j-l k-m
      l-B m-B`,
    regions: '1:abe 1:ace 1:bde 1:cef 1:deh 1:efg 1:egh 1:fgi 1:ghi 1:fij 1:hik 1:ijl 1:ikm 1:ilm',
  },
  {
    id: 'tranchees',
    nom: 'Les tranchées de sable',
    effet: 'gel',
    objectif: 8,
    qg: [['B 50 148'], ['R 50 12']],
    bases: `a 20 12, b 80 12, c 20 41, d 50 41 *, e 80 41, f 11 80 *, g 37 80, h 63 80, i 89 80 *, j 20 119, k 50 119 *,
      l 80 119, m 20 148, n 80 148`,
    chemins: `R-a R-b a-c b-e c-d d-e c-f c-g d-g d-h e-h e-i f-j g-j g-k h-k h-l i-l j-k k-l j-m l-n m-B n-B`,
    regions: '3:abcde 1:cdg 1:deh 2:cfgj 2:dghk 2:ehil 1:gjk 1:hkl 3:jklmn',
  },
];

const mots = (texte) => texte.trim().split(/\s+/);

// Forces admises : "67" -> [6, 7]. Le joker passe partout.
const lireFiltre = (marque) => (/^\d+$/.test(marque ?? '') ? [...marque].map(Number) : null);

function lireTerrain({ qg, bases, chemins, regions, ...reste }) {
  const lieux = {}; // nom -> { x, y, qg : camp ou null, speciale, filtre, voisins }
  const ajouter = (ligne, camp) => {
    const [nom, x, y, marque] = mots(ligne);
    lieux[nom] = { x: Number(x), y: Number(y), qg: camp, speciale: marque !== undefined, filtre: lireFiltre(marque), voisins: [] };
  };
  bases.split(',').forEach((ligne) => ajouter(ligne, null));
  qg.forEach((lignes, camp) => lignes.forEach((ligne) => ajouter(ligne, camp)));
  const liens = mots(chemins).map((c) => c.split('-'));
  for (const [a, b] of liens) {
    lieux[a].voisins.push(b);
    lieux[b].voisins.push(a);
  }
  return {
    ...reste,
    lieux,
    chemins: liens,
    regions: mots(regions).map((r) => {
      const [medailles, autour] = r.split(':');
      return { medailles: Number(medailles), bases: [...autour] };
    }),
  };
}

export const TERRAINS = DESCRIPTIONS.map(lireTerrain);

export const terrainDe = (id) => TERRAINS.find((t) => t.id === id);
