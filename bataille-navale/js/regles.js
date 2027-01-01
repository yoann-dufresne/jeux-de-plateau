// Regles de la bataille navale : grille, flotte, placement et tirs. Aucun acces a la page.

export const TAILLE = 10;

export const NAVIRES = [
  { id: 'porte-avions', nom: 'Porte-avions', taille: 5 },
  { id: 'croiseur', nom: 'Croiseur', taille: 4 },
  { id: 'contre-torpilleur', nom: 'Contre-torpilleur', taille: 3 },
  { id: 'sous-marin', nom: 'Sous-marin', taille: 3 },
  { id: 'torpilleur', nom: 'Torpilleur', taille: 2 },
];

export const navire = (id) => NAVIRES.find((n) => n.id === id);

export function dansGrille(x, y) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < TAILLE && y >= 0 && y < TAILLE;
}

// "A1" en haut a gauche : la lettre donne la colonne, le nombre la ligne.
export const nomCase = (x, y) => 'ABCDEFGHIJ'[x] + (y + 1);

// Cases d'un navire pose en (x, y), vers la droite si horizontal, sinon vers le bas.
export function cases(id, { x, y, horizontal }) {
  return Array.from({ length: navire(id).taille }, (_, i) =>
    horizontal ? [x + i, y] : [x, y + i]);
}

export function navireEn(flotte, x, y) {
  return Object.keys(flotte).find((id) => cases(id, flotte[id]).some(([a, b]) => a === x && b === y));
}

// Les navires peuvent se toucher, pas se chevaucher ni sortir de la grille.
export function peutPlacer(flotte, id, position) {
  return cases(id, position).every(([x, y]) => {
    const occupant = navireEn(flotte, x, y);
    return dansGrille(x, y) && (occupant === undefined || occupant === id);
  });
}

export const flotteComplete = (flotte) => NAVIRES.every((n) => flotte[n.id]);

export function flotteAleatoire(hasard = Math.random) {
  const flotte = {};
  for (const n of NAVIRES) {
    let position;
    do {
      position = {
        x: Math.floor(hasard() * TAILLE),
        y: Math.floor(hasard() * TAILLE),
        horizontal: hasard() < 0.5,
      };
    } while (!peutPlacer(flotte, n.id, position));
    flotte[n.id] = position;
  }
  return flotte;
}

// Resultat d'un tir en (x, y) sur "flotte", "tirs" etant les tirs deja recus.
export function resoudreTir(flotte, tirs, x, y) {
  const id = navireEn(flotte, x, y);
  if (!id) return { res: 'eau' };
  const touchees = new Set(tirs.map((t) => `${t.x},${t.y}`)).add(`${x},${y}`);
  const coule = (n) => cases(n, flotte[n]).every(([a, b]) => touchees.has(`${a},${b}`));
  if (!coule(id)) return { res: 'touche' };
  return { res: 'coule', navire: id, cases: cases(id, flotte[id]), fin: Object.keys(flotte).every(coule) };
}
