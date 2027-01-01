import { test } from 'node:test';
import assert from 'node:assert/strict';

import { NAVIRES, cases, flotteAleatoire, flotteComplete, navireEn, nomCase, peutPlacer, resoudreTir } from '../bataille-navale/js/regles.js';
import {
  auTourDe, creerPartie, declarerPret, demanderRevanche, etatPublic, gagnant, premier, recevoir, tirer,
} from '../bataille-navale/js/partie.js';

test('placement : ni hors de la grille, ni chevauchement ; se toucher est permis', () => {
  const flotte = { 'porte-avions': { x: 0, y: 0, horizontal: true } };
  assert.equal(peutPlacer({}, 'porte-avions', { x: 6, y: 0, horizontal: true }), false);
  assert.equal(peutPlacer({}, 'porte-avions', { x: 0, y: 6, horizontal: false }), false);
  assert.equal(peutPlacer(flotte, 'croiseur', { x: 2, y: 0, horizontal: false }), false);
  assert.equal(peutPlacer(flotte, 'croiseur', { x: 0, y: 1, horizontal: true }), true);
  assert.equal(nomCase(1, 6), 'B7');
});

test('placement au hasard : toujours une flotte complete et valide', () => {
  for (let i = 0; i < 500; i += 1) {
    const flotte = flotteAleatoire();
    assert.ok(flotteComplete(flotte));
    const occupees = Object.keys(flotte).flatMap((id) => cases(id, flotte[id]));
    assert.equal(new Set(occupees.map(String)).size, 17);
    for (const [x, y] of occupees) {
      assert.ok(navireEn(flotte, x, y));
      assert.ok(x >= 0 && x < 10 && y >= 0 && y < 10);
    }
  }
});

test('tirs : eau, touche, coule, puis fin', () => {
  const flotte = { torpilleur: { x: 0, y: 0, horizontal: true } };
  assert.deepEqual(resoudreTir(flotte, [], 5, 5), { res: 'eau' });
  assert.deepEqual(resoudreTir(flotte, [], 0, 0), { res: 'touche' });
  const dernier = resoudreTir(flotte, [{ x: 0, y: 0 }], 1, 0);
  assert.equal(dernier.res, 'coule');
  assert.equal(dernier.fin, true);
});

// Deux parties reliees par un canal qui peut perdre des messages.
function duo() {
  const h = creerPartie('h', 'ABC234');
  const g = creerPartie('g', 'ABC234');
  const parties = { h, g };
  const autre = (p) => (p === h ? g : h);
  const passer = (etat) => JSON.parse(JSON.stringify(etat));
  // Envoie l'etat de "p", puis les reponses, jusqu'au calme.
  const envoyer = (p) => {
    if (recevoir(autre(p), passer(etatPublic(p)))) envoyer(autre(p));
  };
  const reconnecter = () => {
    const eh = passer(etatPublic(h));
    const eg = passer(etatPublic(g));
    if (recevoir(g, eh)) envoyer(g);
    if (recevoir(h, eg)) envoyer(h);
  };
  return { h, g, parties, autre, envoyer, reconnecter };
}

function preparer({ h, g, envoyer }) {
  for (const p of [h, g]) {
    p.flotte = flotteAleatoire();
    assert.ok(declarerPret(p));
    envoyer(p);
  }
}

const casesDe = (p) => Object.keys(p.flotte).flatMap((id) => cases(id, p.flotte[id]));

test('une partie complete puis la revanche', () => {
  const jeu = duo();
  const { h, g, parties, autre, envoyer } = jeu;
  preparer(jeu);
  const cibles = { h: casesDe(g), g: casesDe(h) };
  const commence = premier(h);
  while (!gagnant(h)) {
    const tireur = parties[auTourDe(h)];
    assert.equal(tirer(autre(tireur), 0, 0), false, 'pas son tour');
    assert.ok(tirer(tireur, ...cibles[tireur.role].shift()));
    envoyer(tireur);
    assert.deepEqual(h.journal, g.journal);
    assert.equal(tireur.enAttente, null);
  }
  assert.equal(gagnant(g), commence, 'qui commence et ne rate jamais gagne');
  assert.equal(h.journal.filter((t) => t.res === 'coule' && t.de === commence).length, NAVIRES.length);
  assert.deepEqual(h.flotteAdverse, g.flotte);
  assert.deepEqual(g.flotteAdverse, h.flotte);

  demanderRevanche(h);
  envoyer(h);
  demanderRevanche(g);
  envoyer(g);
  assert.equal(h.manche, 2);
  assert.equal(g.manche, 2);
  assert.deepEqual([h.journal, g.journal, h.pret, g.pret, h.flotteAdverse], [[], [], false, false, null]);
  assert.notEqual(premier(h), commence);
});

test('tir perdu en route : renvoye a la reconnexion', () => {
  const jeu = duo();
  const { h, parties, autre, reconnecter } = jeu;
  preparer(jeu);
  const tireur = parties[auTourDe(h)];
  assert.ok(tirer(tireur, 3, 3));
  reconnecter(); // le premier envoi n'est jamais parti
  assert.equal(tireur.journal.length, 1);
  assert.equal(autre(tireur).journal.length, 1);
  assert.equal(tireur.enAttente, null);
});

test('resultat perdu en route : rattrape sans jouer le tir deux fois', () => {
  const jeu = duo();
  const { h, parties, autre, reconnecter } = jeu;
  preparer(jeu);
  const tireur = parties[auTourDe(h)];
  assert.ok(tirer(tireur, 3, 3));
  assert.ok(recevoir(autre(tireur), etatPublic(tireur))); // la reponse se perd
  assert.equal(tireur.journal.length, 0);
  reconnecter();
  reconnecter();
  assert.equal(tireur.journal.length, 1);
  assert.equal(autre(tireur).journal.length, 1);
  assert.equal(tireur.enAttente, null);
});

test('manche en retard : le placement deja fait est garde si rien n\'etait joue', () => {
  const g = creerPartie('g', 'ABC234');
  g.flotte = flotteAleatoire();
  declarerPret(g);
  const flotte = g.flotte;
  assert.ok(recevoir(g, etatPublic(creerPartie('h', 'ABC234', 3))));
  assert.deepEqual([g.manche, g.flotte, g.pret], [3, flotte, true]);
});

test('messages malformes ou hors tour : ignores', () => {
  const jeu = duo();
  const { h, g, parties, autre } = jeu;
  preparer(jeu);
  const tireur = parties[auTourDe(h)];
  const cible = autre(tireur);
  const base = etatPublic(cible);
  for (const journal of [
    [null],
    [{ de: tireur.role, x: 99, y: 0, res: 'eau' }],
    [{ de: tireur.role, x: 0, y: 0, res: 'coule', navire: '<img>', cases: [] }],
    [{ de: cible.role, x: 0, y: 0, res: 'eau' }],
  ]) {
    assert.equal(recevoir(tireur, { ...base, journal }), false);
    assert.equal(tireur.journal.length, 0);
  }
  // Un tir envoye par celui dont ce n'est pas le tour n'est pas pris.
  assert.equal(recevoir(tireur, { ...base, enAttente: { k: 0, x: 0, y: 0 } }), false);
  assert.equal(recevoir(g, { manche: 'x' }), false);
});
