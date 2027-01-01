// Les photos que le joueur prend de son propre exemplaire : troupes et terrains. Elles restent
// dans ce navigateur (IndexedDB) : rien n'est envoye, l'adversaire ne les voit pas.
//
// Photo d'un terrain : le joueur touche un a un les lieux sur sa photo, et le jeu s'y cale.

import { $, el } from '../../commun/salon.js';
import { forme } from './decor.js';
import { SYMBOLES, dessinerPlateau, nomTroupe } from './plateau.js';
import { TROUPES } from './regles.js';
import { terrainDe } from './terrains.js';

const MAGASIN = 'photos'; // cles : 'troupe-<force>' et 'terrain-<id>'
const photos = new Map();
const FORCES = Object.keys(TROUPES).map(Number);

// ---------- Stockage ----------

const attendre = (demande) => new Promise((oui, non) => {
  demande.onsuccess = () => oui(demande.result);
  demande.onerror = () => non(demande.error);
});

let base = null;
function ouvrirBase() {
  if (!base) {
    const demande = indexedDB.open('jeux-de-plateau/toy-battle', 1);
    demande.onupgradeneeded = () => demande.result.createObjectStore(MAGASIN);
    base = attendre(demande);
  }
  return base;
}

const magasin = async (mode) => (await ouvrirBase()).transaction(MAGASIN, mode).objectStore(MAGASIN);

async function charger() {
  const m = await magasin('readonly');
  const [cles, valeurs] = await Promise.all([attendre(m.getAllKeys()), attendre(m.getAll())]);
  cles.forEach((cle, i) => photos.set(cle, valeurs[i]));
}

async function garder(cle, valeur) {
  await attendre((await magasin('readwrite')).put(valeur, cle));
  photos.set(cle, valeur);
}

async function retirer(cle) {
  await attendre((await magasin('readwrite')).delete(cle));
  photos.delete(cle);
}

// ---------- Ce que le dessin utilise ----------

export const photosTroupes = () => new Map(FORCES.filter((f) => photos.has(`troupe-${f}`)).map((f) => [f, photos.get(`troupe-${f}`)]));

// Une photo relevee sur une autre version du terrain (lieux differents) est ignoree.
export function photoTerrain(id) {
  const photo = photos.get(`terrain-${id}`);
  const complete = photo && Object.keys(terrainDe(id).lieux).every((l) => photo.points[l]);
  return complete ? photo : null;
}

// ---------- Lecture des fichiers ----------

// Reduit la photo ; "carre" : on n'en garde que le centre.
async function reduire(fichier, { max, carre, type }) {
  const image = await createImageBitmap(fichier);
  const cote = Math.min(image.width, image.height);
  const [l, h] = carre ? [cote, cote] : [image.width, image.height];
  const echelle = Math.min(1, max / Math.max(l, h));
  const toile = el('canvas', { width: Math.round(l * echelle), height: Math.round(h * echelle) });
  toile.getContext('2d').drawImage(image, (image.width - l) / 2, (image.height - h) / 2, l, h, 0, 0, toile.width, toile.height);
  image.close();
  return { src: toile.toDataURL(type, 0.85), largeur: toile.width, hauteur: toile.height };
}

// ---------- Reperage d'un terrain ----------

// Rend les positions touchees { lieu: [x, y] } (photo large de 100), ou null si on abandonne.
function reperer(terrain, photo) {
  // Le QG bleu d'abord, puis de bas en haut.
  const noms = Object.keys(terrain.lieux).sort((a, b) => terrain.lieux[b].y - terrain.lieux[a].y || terrain.lieux[a].x - terrain.lieux[b].x);
  const points = [];
  const consigne = el('p', { id: 'consigne' });
  consigne.setAttribute('role', 'status');
  const schema = forme('svg', { id: 'schema', role: 'img', 'aria-label': 'Schéma : le lieu à toucher est entouré' });
  const releve = forme('svg', { id: 'releve', viewBox: `0 0 ${photo.largeur} ${photo.hauteur}`, role: 'img', 'aria-label': 'Votre photo' });
  const annuler = el('button', { type: 'button', id: 'annuler-point' }, 'Annuler le dernier');
  const abandonner = el('button', { type: 'button', id: 'abandonner' }, 'Abandonner');
  const ecran = el('div', { id: 'reperage' },
    consigne,
    el('div', { className: 'reperage-vues' }, schema, releve),
    el('div', { className: 'rangee' }, annuler, abandonner));
  ecran.setAttribute('role', 'dialog');
  ecran.setAttribute('aria-modal', 'true');
  ecran.setAttribute('aria-label', 'Repérage du terrain sur votre photo');

  const dessiner = () => {
    const courant = noms[points.length];
    consigne.textContent = `Touchez sur votre photo le lieu entouré sur le schéma (${points.length + 1} sur ${noms.length}).`;
    dessinerPlateau(schema, terrain, { piles: {}, regions: terrain.regions.map(() => true), speciales: true },
      { camp: 0, actifs: [courant], recents: [], depuis: null });
    releve.replaceChildren(
      forme('image', { href: photo.src, width: photo.largeur, height: photo.hauteur }),
      ...points.map(([x, y]) => forme('circle', { cx: x, cy: y, r: photo.largeur / 60 })),
    );
    annuler.disabled = !points.length;
  };

  return new Promise((finir) => {
    const derriere = document.querySelectorAll('header, main');
    const fermer = (resultat) => {
      derriere.forEach((e) => { e.inert = false; });
      ecran.remove();
      finir(resultat);
    };
    releve.addEventListener('click', (e) => {
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(releve.getScreenCTM().inverse());
      if (p.x < 0 || p.y < 0 || p.x > photo.largeur || p.y > photo.hauteur) return;
      points.push([p.x, p.y]);
      if (points.length < noms.length) {
        dessiner();
        return;
      }
      const echelle = 100 / photo.largeur;
      fermer(Object.fromEntries(noms.map((nom, i) => [nom, points[i].map((v) => v * echelle)])));
    });
    annuler.addEventListener('click', () => {
      points.pop();
      dessiner();
    });
    abandonner.addEventListener('click', () => fermer(null));
    derriere.forEach((e) => { e.inert = true; });
    document.body.append(ecran);
    dessiner();
    abandonner.focus();
  });
}

// ---------- Panneau de l'accueil ----------

function choisirPhoto(id, texte, suite) {
  const champ = el('input', { type: 'file', id, accept: 'image/*' });
  champ.addEventListener('change', async () => {
    const [fichier] = champ.files;
    champ.value = '';
    if (fichier) await suite(fichier);
  });
  return el('label', { className: 'choisir' }, texte, champ);
}

/** changement() : appele quand les photos ont change, pour redessiner la partie. */
export function installerPhotos(changement) {
  const liste = el('ul');
  const etat = el('p', { className: 'note', id: 'etat-photos' });
  etat.setAttribute('role', 'status');
  const titreTerrain = el('span', { className: 'titre' });
  const retirerTerrain = el('button', { type: 'button', id: 'retirer-terrain' }, 'Retirer');
  const terrainChoisi = () => terrainDe($('terrain').value);

  function afficher() {
    liste.replaceChildren(...FORCES.map((force) => {
      const cle = `troupe-${force}`;
      const photo = photos.get(cle);
      const enlever = el('button', { type: 'button', hidden: !photo }, 'Retirer');
      enlever.addEventListener('click', () => essayer(() => retirer(cle)));
      return el('li', {},
        el('span', { className: 'apercu' }, photo ? el('img', { src: photo, alt: '' }) : SYMBOLES[force]),
        el('span', { className: 'titre' }, nomTroupe(force)),
        choisirPhoto(`photo-${force}`, photo ? 'Changer' : 'Ajouter une photo',
          (f) => essayer(async () => garder(cle, (await reduire(f, { max: 240, carre: true, type: 'image/png' })).src))),
        enlever);
    }));
    const pose = photoTerrain(terrainChoisi().id);
    titreTerrain.textContent = `Terrain « ${terrainChoisi().nom} » : ${pose ? 'votre photo' : 'notre dessin'}`;
    retirerTerrain.hidden = !pose;
  }

  async function essayer(action) {
    etat.textContent = '';
    try {
      await action();
    } catch {
      etat.textContent = 'Impossible de lire ou de garder cette image (format non reconnu, ou navigation privée).';
    }
    afficher();
    changement();
  }

  const ajouterTerrain = choisirPhoto('photo-terrain', 'Ajouter une photo', (fichier) => essayer(async () => {
    const terrain = terrainChoisi();
    const photo = await reduire(fichier, { max: 1600, carre: false, type: 'image/jpeg' });
    const points = await reperer(terrain, photo);
    if (points) await garder(`terrain-${terrain.id}`, { ...photo, points });
  }));
  retirerTerrain.addEventListener('click', () => essayer(() => retirer(`terrain-${terrainChoisi().id}`)));

  const toutRetirer = el('button', { type: 'button', id: 'tout-retirer' }, 'Tout retirer');
  toutRetirer.addEventListener('click', () => {
    if (!window.confirm('Retirer toutes vos photos de ce navigateur ?')) return;
    essayer(async () => {
      for (const cle of [...photos.keys()]) await retirer(cle);
    });
  });

  $('accueil').append(el('details', { id: 'mes-images' },
    el('summary', {}, 'Mes photos du jeu'),
    el('p', { className: 'note' }, 'Photographiez les pièces et les plateaux de votre exemplaire pour jouer avec leur apparence. Les photos restent dans ce navigateur : rien n\'est envoyé, et votre adversaire ne les voit pas.'),
    liste,
    el('div', { className: 'photo-terrain' }, titreTerrain, ajouterTerrain, retirerTerrain),
    el('p', { className: 'note' }, 'Plateau : photo bien à plat, QG bleu en bas, puis touchez chaque lieu demandé.'),
    etat,
    el('div', { className: 'rangee' }, toutRetirer)));

  $('terrain').addEventListener('change', afficher);
  afficher();
  essayer(charger); // sans stockage, on joue avec nos dessins
}
