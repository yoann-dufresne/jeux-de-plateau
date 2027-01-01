import { test } from 'node:test';
import assert from 'node:assert/strict';

import { TERRAINS, terrainDe } from '../toy-battle/js/terrains.js';
import { centreRegion } from '../toy-battle/js/plateau.js';
import { JOKER, MAX_MAIN, cibles, peutPiocher, posesPossibles, regles, sommet } from '../toy-battle/js/regles.js';

const { creer, jouer, vue } = regles;

function generateur(graine) {
  let s = graine;
  return () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
}

// Partie montee a la main : Bleu joue. mains et reserves en forces, piles { lieu: 'B7 R1' } (le dernier au-dessus).
function situation({ terrain = 'chateau', speciales = true, mains = [[], []], reserves = [[7, 7], [7, 7]], defausses = [[], []], piles = {} }) {
  const etat = creer({ terrain, speciales }, 1, generateur(5));
  let id = 100;
  return Object.assign(etat, {
    actif: 0,
    mains: mains.map((m) => m.map((force) => ({ id: (id += 1), force, gelee: false }))),
    reserves,
    defausses,
    piles: Object.fromEntries(Object.entries(piles).map(([l, p]) => [l, p.split(' ').map((t) => ({ camp: t[0] === 'B' ? 0 : 1, force: Number(t[1]) }))])),
  });
}

const poser = (etat, force, lieu) => jouer(etat, etat.actif, { type: 'poser', piece: etat.mains[etat.actif].find((p) => p.force === force).id, lieu });
const forces = (etat, camp) => etat.mains[camp].map((p) => p.force).sort();
const permis = (etat, force, camp = 0) => posesPossibles(etat, camp, force).sort().join('');

// ---------- Terrains ----------

const croisent = ([a, b], [c, d]) => {
  const cote = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return cote(a, b, c) * cote(a, b, d) < 0 && cote(c, d, a) * cote(c, d, b) < 0;
};

// Zones fermees du dessin, chacune comme l'ensemble de ses lieux.
function zones({ lieux, chemins }) {
  const angle = (a, b) => Math.atan2(lieux[b].y - lieux[a].y, lieux[b].x - lieux[a].x);
  const tour = Object.fromEntries(Object.keys(lieux).map((l) => [l, [...lieux[l].voisins].sort((p, q) => angle(l, p) - angle(l, q))]));
  const vus = new Set();
  const trouvees = [];
  for (const [x, y] of chemins.flatMap(([a, b]) => [[a, b], [b, a]])) {
    const zone = [];
    let [a, b] = [x, y];
    while (!vus.has(a + b)) {
      vus.add(a + b);
      zone.push(a);
      const r = tour[b];
      [a, b] = [b, r[(r.indexOf(a) + r.length - 1) % r.length]];
    }
    if (zone.length) trouvees.push(new Set(zone));
  }
  return trouvees;
}

const ATTENDU = { // bases, speciales, medailles, objectif
  chateau: [15, 4, 14, 7], piscine: [13, 5, 12, 6], nuages: [14, 4, 16, 8], volcan: [13, 2, 14, 7],
  cimetiere: [15, 4, 14, 7], iles: [12, 0, 11, 5], station: [13, 3, 14, 7], tranchees: [14, 4, 16, 8],
};

for (const t of TERRAINS) {
  test(`terrain ${t.id} : contenu, chemins sans croisement, regions fermees`, () => {
    const noms = Object.keys(t.lieux);
    const bases = noms.filter((l) => t.lieux[l].qg === null);
    const medailles = t.regions.reduce((s, r) => s + r.medailles, 0);
    assert.deepEqual([bases.length, bases.filter((l) => t.lieux[l].speciale).length, medailles, t.objectif], ATTENDU[t.id]);
    assert.equal(t.objectif, Math.floor(medailles / 2));
    assert.equal(new Set(t.chemins.map((c) => [...c].sort().join())).size, t.chemins.length);
    const traits = t.chemins.map(([a, b]) => [t.lieux[a], t.lieux[b]]);
    for (const a of traits) for (const b of traits) assert.ok(!croisent(a, b));
    const fermees = zones(t).map((z) => [...z].filter((l) => t.lieux[l].qg === null).sort().join(''));
    for (const r of t.regions) assert.ok(fermees.includes([...r.bases].sort().join('')), `region ${r.bases.join('')}`);
    for (const l of noms) assert.ok(t.lieux[l].x > 8 && t.lieux[l].x < 92 && t.lieux[l].y > 8 && t.lieux[l].y < 152);
  });
}

test('tous les terrains sauf les iles sont symetriques par demi-tour', () => {
  for (const t of TERRAINS) {
    const image = {};
    for (const [nom, l] of Object.entries(t.lieux)) {
      image[nom] = Object.keys(t.lieux).find((m) => Math.hypot(t.lieux[m].x - 100 + l.x, t.lieux[m].y - 160 + l.y) < 6);
    }
    const liens = new Set(t.chemins.map((c) => [...c].sort().join()));
    const ok = t.chemins.every(([a, b]) => liens.has([image[a], image[b]].sort().join()))
      && Object.entries(t.lieux).every(([nom, l]) => String(t.lieux[image[nom]]?.filtre) === String(l.filtre));
    assert.equal(ok, t.id !== 'iles', t.id);
  }
});

test('les medailles sont dessinees dans leur region, sans toucher les bases', () => {
  for (const t of TERRAINS) {
    for (const r of t.regions) {
      const zone = zones(t).map((z) => [...z]).find((z) => z.filter((l) => t.lieux[l].qg === null).sort().join('') === [...r.bases].sort().join(''));
      const p = centreRegion(t, r);
      let dedans = false;
      zone.forEach((l, i) => {
        const a = t.lieux[l];
        const b = t.lieux[zone[(i + 1) % zone.length]];
        if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y)) dedans = !dedans;
      });
      assert.ok(dedans, `${t.id} ${r.bases.join('')}`);
      const ecart = Math.min(...Object.values(t.lieux).map((l) => Math.max(Math.abs(l.x - p.x), Math.abs(l.y - p.y))));
      assert.ok(ecart > 7, `${t.id} ${r.bases.join('')} trop pres d'une base (${ecart})`);
    }
  }
});

// ---------- Mise en place et pioche ----------

test('mise en place : 20 troupes par camp, 3 sur le support du premier, 4 pour l\'autre', () => {
  for (let g = 1; g < 20; g += 1) {
    const e = creer({ terrain: 'nuages' }, 1, generateur(g));
    assert.equal(e.mains[e.actif].length, 3);
    assert.equal(e.mains[1 - e.actif].length, 4);
    for (const camp of [0, 1]) {
      const toutes = [...forces(e, camp), ...e.reserves[camp]];
      assert.equal(toutes.length, 20);
      for (let f = 1; f <= JOKER; f += 1) assert.ok(toutes.filter((x) => x === f).length <= 3);
    }
  }
});

test('piocher : 2 troupes, 1 seule s\'il ne reste qu\'une place ou une troupe, interdit a 8', () => {
  let e = situation({ mains: [[7], [7]] });
  assert.ok(jouer(e, 0, { type: 'piocher' }));
  assert.equal(e.mains[0].length, 3);
  assert.equal(e.actif, 1);
  assert.equal(jouer(e, 0, { type: 'piocher' }), false);
  e = situation({ mains: [Array(7).fill(7), [7]] });
  assert.ok(jouer(e, 0, { type: 'piocher' }));
  assert.equal(e.mains[0].length, 8);
  e = situation({ mains: [[7], [7]], reserves: [[1], [7]] });
  assert.ok(jouer(e, 0, { type: 'piocher' }));
  assert.equal(e.mains[0].length, 2);
  e = situation({ mains: [Array(MAX_MAIN).fill(7), [7]] });
  assert.equal(jouer(e, 0, { type: 'piocher' }), false);
});

// ---------- Poses ----------

test('pose : reliee au QG par ses propres bases', () => {
  const e = situation({ piles: { n: 'B7', l: 'R1', j: 'B7' } });
  assert.equal(permis(e, 7), 'lno'); // j est a Bleu mais coupee du QG
  e.piles.l = [{ camp: 0, force: 1 }];
  assert.equal(permis(e, 7), 'ghjlno');
});

test('pose : force strictement superieure, joker, et ses propres troupes', () => {
  const sur = (troupe, force) => permis(situation({ piles: { n: troupe } }), force).includes('n');
  assert.ok(sur('R3', 7));
  assert.ok(!sur('R3', 3));
  assert.ok(!sur('R3', 1));
  assert.ok(sur('R7', JOKER));
  assert.ok(sur('R8', 1));
  assert.ok(sur('R8', JOKER));
  assert.ok(sur('B7', 1));
});

test('parachutiste : toute base prenable, jamais le QG sans liaison', () => {
  const e = situation({ piles: { a: 'R4', b: 'R3' } });
  assert.equal(permis(e, 4), 'bcdefghijklmno');
  e.piles = { n: [{ camp: 0, force: 7 }], l: [{ camp: 0, force: 7 }], g: [{ camp: 0, force: 7 }], c: [{ camp: 0, force: 7 }], a: [{ camp: 0, force: 7 }] };
  assert.ok(permis(e, 4).includes('R'));
  assert.ok(!permis(e, 4).includes('B'));
});

test('piscine : forces filtrees, le joker passe, et rien n\'est filtre sans bases speciales', () => {
  const piles = { l: 'B7', k: 'B7', m: 'B7', h: 'B7', j: 'B8' };
  const avec = (force, speciales = true) => permis(situation({ terrain: 'piscine', speciales, piles }), force);
  for (const [lieu, admises] of [['g', [6, 7, JOKER]], ['j', [1, 2, JOKER]], ['i', [3, 4, 5, JOKER]], ['e', [3, 4, 5, JOKER]]]) {
    for (let f = 1; f <= JOKER; f += 1) {
      assert.equal(avec(f).includes(lieu), admises.includes(f), `${f} en ${lieu}`);
      assert.ok(avec(f, false).includes(lieu));
    }
  }
});

test('prendre le QG adverse gagne aussitot', () => {
  const e = situation({ mains: [[1], [7]], piles: { n: 'B7', l: 'B7', g: 'B7', c: 'B7', a: 'B7' } });
  assert.ok(poser(e, 1, 'R'));
  assert.deepEqual(e.fin, { gagnant: 0, raison: 'qg' });
  assert.equal(jouer(e, 1, { type: 'piocher' }), false);
});

// ---------- Effets des troupes ----------

test('squelette et licorne : piocher est propose, et peut etre refuse', () => {
  let e = situation({ mains: [[1], [7]] });
  poser(e, 1, 'n');
  assert.deepEqual(e.etape, { type: 'accepter', effet: 'piocher', nombre: 2 });
  assert.equal(e.actif, 0);
  jouer(e, 0, { type: 'accepter' });
  assert.equal(e.mains[0].length, 2);
  assert.equal(e.actif, 1);
  e = situation({ mains: [[6], [7]] });
  poser(e, 6, 'n');
  jouer(e, 0, { type: 'passer' });
  assert.equal(e.mains[0].length, 0);
  assert.equal(e.actif, 1);
  e = situation({ mains: [[6], [7]], reserves: [[], [7]] });
  poser(e, 6, 'n');
  assert.equal(e.actif, 1, 'rien a piocher : pas de question');
});

test('elephant : defausse une troupe adverse voisine, celle du dessous reapparait', () => {
  const e = situation({ mains: [[3], [7]], piles: { l: 'B1 R7', g: 'R5' } });
  poser(e, 3, 'n');
  assert.deepEqual(cibles(e), ['l']);
  assert.equal(jouer(e, 0, { type: 'viser', lieu: 'g' }), false);
  assert.ok(jouer(e, 0, { type: 'viser', lieu: 'l' }));
  assert.deepEqual(sommet(e.piles, 'l'), { camp: 0, force: 1 });
  assert.deepEqual(e.defausses[1], [7]);
  assert.equal(e.actif, 1);
});

test('robot : une troupe adverse au hasard part a la defausse', () => {
  const e = situation({ mains: [[5], [2, 7]] });
  poser(e, 5, 'n');
  assert.ok(jouer(e, 0, { type: 'accepter' }, () => 0));
  assert.deepEqual(forces(e, 1), [7]);
  assert.deepEqual(e.defausses[1], [2]);
});

test('capitaine : pose de plus avec effet, puis les bases speciales dans l\'ordre', () => {
  const e = situation({ terrain: 'nuages', mains: [[2, 1], [7]], reserves: [[7, 7, 7, 7], [7]], piles: { m: 'B7' } });
  poser(e, 2, 'l'); // base speciale
  assert.equal(e.etape.type, 'renfort');
  assert.equal(jouer(e, 0, { type: 'piocher' }), false);
  poser(e, 1, 'n');
  assert.equal(e.etape.nombre, 2);
  jouer(e, 0, { type: 'accepter' });
  assert.deepEqual(e.etape, { type: 'accepter', effet: 'piocher', nombre: 1 });
  jouer(e, 0, { type: 'accepter' });
  assert.equal(e.mains[0].length, 3);
  assert.equal(e.actif, 1);
});

// ---------- Bases speciales ----------

test('chateau : reprendre une autre de ses troupes visibles', () => {
  const e = situation({ mains: [[7], [7]], piles: { n: 'B6', l: 'B5', c: 'R1' } });
  poser(e, 7, 'j');
  assert.equal(e.etape.type, 'rappel');
  assert.deepEqual(cibles(e).sort(), ['l', 'n']);
  jouer(e, 0, { type: 'viser', lieu: 'n' });
  assert.deepEqual(forces(e, 0), [6]);
  assert.equal(e.piles.n, undefined);
  const sans = situation({ speciales: false, mains: [[7], [7]], piles: { n: 'B6', l: 'B5' } });
  poser(sans, 7, 'j');
  assert.equal(sans.actif, 1);
});

test('volcan : deplacer une troupe adverse voisine, sans regle de pose, jamais sur un QG', () => {
  const e = situation({ terrain: 'volcan', mains: [[7], [7]], piles: { l: 'B7', m: 'B7', h: 'R7 R2', g: 'B7' } });
  poser(e, 7, 'k');
  assert.deepEqual(cibles(e), ['h']);
  jouer(e, 0, { type: 'viser', lieu: 'h' });
  assert.deepEqual(cibles(e).sort(), ['e', 'g', 'k']);
  jouer(e, 0, { type: 'viser', lieu: 'g' });
  assert.deepEqual(sommet(e.piles, 'g'), { camp: 1, force: 2 });
  assert.deepEqual(sommet(e.piles, 'h'), { camp: 1, force: 7 });
});

test('cimetiere : reprendre une troupe defaussee', () => {
  const e = situation({ terrain: 'cimetiere', mains: [[7], [7]], defausses: [[2, 5], [7]], piles: { m: 'B7' } });
  poser(e, 7, 'l');
  assert.equal(jouer(e, 0, { type: 'reprendre', force: 7 }), false);
  assert.ok(jouer(e, 0, { type: 'reprendre', force: 5 }));
  assert.deepEqual(forces(e, 0), [5]);
  assert.deepEqual(e.defausses[0], [2]);
});

test('station : effets annules sur les bases speciales, et le parachutiste doit y etre relie', () => {
  const e = situation({ terrain: 'station', mains: [[1], [7]], piles: { m: 'B7', i: 'B7' } });
  assert.ok(!permis(situation({ terrain: 'station' }), 4).match(/[fgh]/));
  assert.match(permis(e, 4), /fgh/);
  poser(e, 1, 'g');
  assert.equal(e.actif, 1);
});

test('tranchees : une troupe gelee ne sert pas au tour suivant, puis redevient libre', () => {
  const e = situation({ terrain: 'tranchees', mains: [[7], [6, 7]], piles: { m: 'B7', j: 'B7' } });
  poser(e, 7, 'k');
  jouer(e, 0, { type: 'accepter' }, () => 0);
  assert.equal(vue(e, 1).main.find((p) => p.force === 6).gelee, true);
  assert.deepEqual(vue(e, 0).gelees, [0, 1]);
  assert.equal(poser(e, 6, 'a'), false);
  jouer(e, 1, { type: 'piocher' });
  assert.ok(e.mains[1].every((p) => !p.gelee));
});

// ---------- Medailles et fin ----------

test('region : medailles gagnees une fois pour toutes, et victoire a l\'objectif', () => {
  const e = situation({ mains: [[7, 7], [7]], piles: { n: 'B7', o: 'B7', l: 'B7', m: 'B7' } });
  poser(e, 7, 'h');
  assert.deepEqual(e.medailles, [3, 0]);
  assert.equal(e.fin, null);
  e.actif = 0;
  e.medailles = [6, 0];
  poser(e, 7, 'j');
  e.etape && jouer(e, 0, { type: 'passer' });
  assert.deepEqual(e.medailles, [6, 0]);
  e.mains[0] = [{ id: 1, force: 7, gelee: false }];
  e.actif = 0;
  e.etape = { type: 'tour' };
  poser(e, 7, 'g');
  assert.deepEqual(e.fin, { gagnant: 0, raison: 'medailles' });
});

test('une troupe retiree peut donner une region a l\'adversaire', () => {
  const e = situation({ mains: [[3], [7]], piles: { n: 'B7', l: 'R1 B7', g: 'R7', j: 'R7' } });
  e.piles.m = [{ camp: 1, force: 1 }, { camp: 0, force: 7 }];
  e.piles.h = [{ camp: 0, force: 7 }];
  e.actif = 1; // Rouge defausse l, sous laquelle il y a une troupe rouge
  e.mains[1] = [{ id: 1, force: 3, gelee: false }];
  e.piles.c = [{ camp: 1, force: 1 }];
  e.piles.a = [{ camp: 1, force: 1 }];
  poser(e, 3, 'g');
  jouer(e, 1, { type: 'viser', lieu: 'l' });
  assert.equal(e.medailles[1], 1);
});

test('joueur bloque : le plus de medailles gagne, a egalite le bloque perd', () => {
  for (const [medailles, gagnant] of [[[1, 1], 0], [[1, 2], 1], [[2, 1], 0]]) {
    const e = situation({ mains: [[7], []], reserves: [[7], []] });
    e.medailles = medailles;
    poser(e, 7, 'n');
    assert.deepEqual(e.fin, { gagnant, raison: 'bloque', bloque: 1 });
  }
});

// ---------- Robustesse ----------

test('la vue d\'un camp ne contient aucun secret', () => {
  const e = creer({ terrain: 'chateau' }, 1, generateur(3));
  const v = vue(e, 0);
  assert.deepEqual(v.main, e.mains[0]);
  assert.deepEqual(v.reserves, e.reserves.map((r) => r.length));
  assert.ok(!JSON.stringify({ ...v, main: null }).includes('"force"'));
});

test('actions malformees refusees sans changer l\'etat', () => {
  const e = situation({ mains: [[7], [7]] });
  const avant = JSON.stringify(e);
  const { id } = e.mains[0][0];
  for (const a of [{}, { type: 'poser' }, { type: 'poser', piece: id, lieu: 'R' }, { type: 'poser', piece: id, lieu: '__proto__' },
    { type: 'viser', lieu: 'n' }, { type: 'passer' }, { type: 'accepter' }, { type: 'reprendre', force: 7 }]) {
    assert.equal(jouer(e, 0, a), false, JSON.stringify(a));
  }
  assert.equal(JSON.stringify(e), avant);
});

test('parties au hasard sur tous les terrains : elles finissent, rien ne se perd', () => {
  const raisons = new Set();
  for (const t of TERRAINS) {
    for (let g = 1; g <= 40; g += 1) {
      const hasard = generateur(g * 7919);
      const e = creer({ terrain: t.id, speciales: g % 4 !== 0 }, 1, hasard);
      const total = t.regions.reduce((s, r) => s + r.medailles, 0);
      let coups = 0;
      while (!e.fin && coups < 3000) {
        const camp = e.actif;
        const v = vue(e, camp);
        const actions = [];
        if (['tour', 'renfort'].includes(v.etape.type)) {
          for (const p of v.main) if (!p.gelee) for (const lieu of posesPossibles(v, camp, p.force)) actions.push({ type: 'poser', piece: p.id, lieu });
        }
        if (v.etape.type === 'tour' && peutPiocher(v.mains[camp], v.reserves[camp])) actions.push({ type: 'piocher' });
        if (v.etape.type !== 'tour') actions.push({ type: 'passer' });
        if (v.etape.type === 'accepter') actions.push({ type: 'accepter' });
        if (v.etape.type === 'retour') for (const force of v.defausses[camp]) actions.push({ type: 'reprendre', force });
        for (const lieu of cibles(v)) actions.push({ type: 'viser', lieu });
        const action = actions[Math.floor(hasard() * actions.length)];
        assert.ok(jouer(e, camp, action, hasard), `${t.id} ${JSON.stringify(action)}`);
        coups += 1;
        const posees = Object.values(e.piles).flat();
        for (const c of [0, 1]) {
          assert.equal(e.mains[c].length + e.reserves[c].length + e.defausses[c].length + posees.filter((p) => p.camp === c).length, 20);
          assert.ok(e.mains[c].length <= MAX_MAIN);
        }
        assert.equal(e.medailles[0] + e.medailles[1] + e.regions.reduce((a, b) => a + b, 0), total);
      }
      assert.ok(e.fin, `${t.id} ${g} ne finit pas`);
      raisons.add(e.fin.raison);
    }
  }
  assert.deepEqual([...raisons].sort(), ['bloque', 'medailles', 'qg']);
});

test('les couleurs s\'echangent a chaque manche', () => {
  assert.deepEqual([1, 2, 3].map(regles.campHote), [0, 1, 0]);
  assert.equal(terrainDe('inconnu'), undefined);
});
