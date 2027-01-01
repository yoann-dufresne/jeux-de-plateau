// Le Puissance 4 vu par la table commune. Camp 0 : Rouge, camp 1 : Jaune.
// Les regles elles-memes sont dans game.js, ou les joueurs sont numerotes 1 et 2.

import { COLS, createBoard, dropRow, index, isFull, winningCells } from './game.js';

export const regles = {
  // Chacun commence a son tour, d'une manche a l'autre.
  creer: (_options, manche) => ({
    grille: createBoard(), actif: (manche + 1) % 2, dernier: null, ligne: [], fin: null,
  }),

  jouer(etat, camp, { col }) {
    if (etat.fin || etat.actif !== camp || !Number.isInteger(col) || col < 0 || col >= COLS) return false;
    const row = dropRow(etat.grille, col);
    if (row < 0) return false;
    etat.grille[index(col, row)] = camp + 1;
    etat.dernier = index(col, row);
    etat.ligne = winningCells(etat.grille, col, row);
    if (etat.ligne.length) etat.fin = { gagnant: camp };
    else if (isFull(etat.grille)) etat.fin = { gagnant: null };
    else etat.actif = 1 - camp;
    return true;
  },

  vue: (etat) => etat, // rien de cache
};
