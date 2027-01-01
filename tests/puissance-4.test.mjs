import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLS, ROWS, createBoard, dropRow, index, isFull, winningCells } from '../puissance-4/js/game.js';
import { regles } from '../puissance-4/js/regles.js';
import { LEVELS, chooseMove } from '../puissance-4/js/ai.js';

/** Joue les colonnes en alternant, rouge (1) d'abord. */
function position(moves) {
  const board = createBoard();
  moves.forEach((col, n) => {
    board[index(col, dropRow(board, col))] = (n % 2) + 1;
  });
  return board;
}

test('un jeton tombe en bas, puis s\'empile jusqu\'a remplir la colonne', () => {
  assert.equal(dropRow(createBoard(), 0), 0);
  assert.equal(dropRow(position([0, 0, 0]), 0), 3);
  assert.equal(dropRow(position([0, 0, 0, 0, 0, 0]), 0), -1);
});

for (const [name, cells] of Object.entries({
  horizontal: [[0, 0], [1, 0], [2, 0], [3, 0]],
  vertical: [[6, 2], [6, 3], [6, 4], [6, 5]],
  'diagonale montante': [[0, 0], [1, 1], [2, 2], [3, 3]],
  'diagonale descendante': [[3, 5], [4, 4], [5, 3], [6, 2]],
})) {
  test(`alignement ${name} reconnu depuis chacune de ses cases`, () => {
    const board = createBoard();
    for (const [c, r] of cells) board[index(c, r)] = 1;
    const expected = cells.map(([c, r]) => index(c, r)).sort((a, b) => a - b);
    for (const [c, r] of cells) {
      assert.deepEqual(winningCells(board, c, r).sort((a, b) => a - b), expected);
    }
  });
}

test('trois jetons, ou un alignement coupe par le bord, ne gagnent pas', () => {
  assert.deepEqual(winningCells(position([0, 6, 1, 6, 2]), 2, 0), []);
  const board = createBoard();
  for (const i of [5, 6, 7, 8]) board[i] = 1;
  assert.deepEqual(winningCells(board, 6, 0), []);
});

test('grille pleine', () => {
  const board = createBoard().fill(1);
  assert.ok(isFull(board));
  assert.equal(chooseMove(board, 2), -1);
  assert.ok(!isFull(createBoard()));
});

for (const level of Object.keys(LEVELS)) {
  test(`${level} : saisit un coup gagnant`, () => {
    const board = position([0, 6, 1, 6, 2]);
    board[index(6, 2)] = 2; // jaune a trois jetons en colonne 6, rouge trois en ligne
    assert.equal(chooseMove(board, 2, level, () => 0.99), 6);
    assert.equal(chooseMove(board, 1, level, () => 0), 3);
  });
}

for (const level of ['moyen', 'difficile']) {
  test(`${level} : bloque une menace adverse`, () => {
    assert.equal(chooseMove(position([0, 0, 1, 1, 2]), 2, level), 3);
    assert.equal(chooseMove(position([4, 0, 4, 1, 4]), 2, level), 4);
  });
}

test('des parties entieres ne jouent que des coups valides, sans modifier la grille', () => {
  for (const level of Object.keys(LEVELS)) {
    const board = createBoard();
    for (let n = 0, player = 1; n < COLS * ROWS; n++, player = 3 - player) {
      const before = board.slice();
      const col = chooseMove(board, player, level);
      assert.deepEqual(board, before);
      const row = dropRow(board, col);
      assert.ok(col >= 0 && row >= 0, `coup invalide ${col}`);
      board[index(col, row)] = player;
      if (winningCells(board, col, row).length) break;
    }
  }
});

test('difficile bat un joueur au hasard', () => {
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let game = 0; game < 4; game++) {
    const board = createBoard();
    let winner = 0;
    for (let player = 1; !winner && !isFull(board); player = 3 - player) {
      const free = [...Array(COLS).keys()].filter((c) => dropRow(board, c) >= 0);
      const col = player === 1
        ? free[Math.floor(random() * free.length)]
        : chooseMove(board, player, 'difficile', random);
      const row = dropRow(board, col);
      board[index(col, row)] = player;
      if (winningCells(board, col, row).length) winner = player;
    }
    assert.equal(winner, 2);
  }
});

test('table commune : chacun son tour, coups invalides refuses, victoire, manche suivante', () => {
  const etat = regles.creer({}, 1);
  assert.equal(etat.actif, 0);
  assert.equal(regles.jouer(etat, 1, { col: 0 }), false);
  for (const col of [-1, 7, 1.5, '1', undefined]) assert.equal(regles.jouer(etat, 0, { col }), false);
  [0, 1, 0, 1, 0, 1, 0].forEach((col, n) => assert.ok(regles.jouer(etat, n % 2, { col })));
  assert.deepEqual(etat.fin, { gagnant: 0 });
  assert.equal(etat.ligne.length, 4);
  assert.equal(regles.jouer(etat, 1, { col: 2 }), false);
  assert.equal(regles.creer({}, 2).actif, 1);
});
