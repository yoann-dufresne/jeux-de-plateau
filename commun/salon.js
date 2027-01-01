// Salon commun a tous les jeux : accueil (jouer sur place, creer, rejoindre), lien
// d'invitation, etat de la liaison, sauvegarde de la partie dans l'onglet.
//
// Le salon ne connait rien du jeu. Il garde une "session" :
//   { role, code, jeton, invite, dejaRelie, partie }
// role : 'local' (tout sur cet appareil), 'h' (hote, a cree la partie) ou 'g' (invite).
// partie : donnees du jeu, en JSON, que le salon sauvegarde sans les lire.

import { ouvrirLiaison } from './liaison.js';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans les signes qui se confondent
const LONGUEUR_CODE = 6;

export const $ = (id) => document.getElementById(id);

// Cree un element : proprietes, puis enfants (elements ou textes).
export function el(balise, proprietes = {}, ...enfants) {
  const { donnees = {}, ...reste } = proprietes;
  const e = Object.assign(document.createElement(balise), reste);
  Object.assign(e.dataset, donnees);
  e.append(...enfants);
  return e;
}

const hasard = (n) => [...crypto.getRandomValues(new Uint32Array(n))];
const nouveauCode = () => hasard(LONGUEUR_CODE).map((v) => ALPHABET[v % ALPHABET.length]).join('');
const nouveauJeton = () => hasard(4).map((v) => v.toString(36)).join('');

// Accepte un code seul ou un lien d'invitation entier.
function lireCode(texte) {
  const brut = texte.trim().split('#partie=').pop().toUpperCase().replace(/[\s-]/g, '');
  const valide = brut.length === LONGUEUR_CODE && [...brut].every((c) => ALPHABET.includes(c));
  return valide ? brut : null;
}

/**
 * jeu : identifiant (stockage et courtier) ; titre : pour le partage.
 * modes : boutons pour jouer sans liaison, [{ id, texte, action }].
 * neuve(role, code) : partie vierge. surRelie({ nouveau }) : adversaire relie ("nouveau" : un
 * autre joueur a pris la place). surMessage(m). surDepart() : l'invite a quitte, l'hote repart
 * de zero. enCours() : vrai si quitter merite une confirmation. actualiser() : redessiner.
 */
export function ouvrirSalon({
  jeu, titre, modes = [], neuve, surRelie, surMessage, surDepart, enCours, actualiser,
}) {
  const CLE = `jeux-de-plateau/${jeu}`; // sessionStorage : survit au rechargement, propre a l'onglet
  let session = null;
  let liaison = null;
  let relie = false;
  let probleme = null;
  let arret = null; // 'complet' ou 'hote-parti' : la partie ne peut plus continuer

  // ---------- Elements communs ----------

  const saisie = el('input', { id: 'saisie', autocomplete: 'off', spellcheck: false, placeholder: 'ABC234' });
  saisie.setAttribute('autocapitalize', 'characters');
  const erreur = el('p', { id: 'erreur-code' });
  erreur.setAttribute('role', 'alert');
  const formulaire = el('form', { id: 'rejoindre' },
    el('label', { htmlFor: 'saisie' }, 'Ou rejoignez une partie avec son code'),
    el('div', { className: 'rangee' }, saisie, el('button', { type: 'submit' }, 'Rejoindre')),
    erreur);

  const boutonCreer = el('button', { type: 'button', id: 'creer', className: 'principal' }, 'À distance : créer une partie');
  $('accueil').append(
    el('div', { className: 'modes' },
      ...modes.map(({ id, texte, action }) => {
        const b = el('button', { type: 'button', id }, texte);
        b.addEventListener('click', action);
        return b;
      }),
      boutonCreer),
    formulaire,
    el('p', { className: 'note' },
      'À distance, la liaison entre les deux joueurs est directe (WebRTC) : chacun peut connaître l\'adresse IP de l\'autre. Jouez avec des personnes de confiance.'));

  const lien = el('input', { id: 'lien', readOnly: true });
  const code = el('strong', { id: 'code' });
  const copier = el('button', { type: 'button', id: 'copier' }, 'Copier');
  const partager = el('button', { type: 'button', id: 'partager', hidden: !navigator.share }, 'Partager');
  const voyant = el('p', { id: 'liaison' });
  const message = el('p', { id: 'message' });
  const avis = el('p', { id: 'avis' });
  message.setAttribute('role', 'status');
  avis.setAttribute('role', 'status');
  const invitation = el('section', { id: 'invitation', hidden: true },
    el('label', { htmlFor: 'lien' }, 'Lien d\'invitation (code ', code, ')'),
    el('div', { className: 'rangee' }, lien, copier, partager));
  $('entete').append(voyant, message, avis, invitation);

  // ---------- Session ----------

  function sauver() {
    if (session && !arret) sessionStorage.setItem(CLE, JSON.stringify(session));
  }

  function sauvegarde() {
    try {
      return JSON.parse(sessionStorage.getItem(CLE));
    } catch {
      return null;
    }
  }

  function demarrer(nouvelle) {
    session = nouvelle;
    relie = false;
    probleme = null;
    arret = null;
    sauver();
    if (session.role === 'local') {
      history.replaceState(null, '', location.pathname);
      actualiser();
      return;
    }
    history.replaceState(null, '', `#partie=${session.code}`);
    liaison = ouvrirLiaison({
      prefixe: `jeux-de-plateau-v1-${jeu}-`,
      role: session.role,
      code: session.code,
      jeton: session.jeton,
      invite: session.invite,
      options: window.ESSAIS_PEER, // pour les essais
      surRelie({ invite, nouveau }) {
        relie = true;
        session.invite = invite;
        session.dejaRelie = true;
        surRelie({ nouveau });
        sauver();
        actualiser();
      },
      surPerdu() {
        relie = false;
        actualiser();
      },
      surMessage(m) {
        if (m.type === 'complet') arreter('complet');
        else if (m.type === 'quitter') adversaireParti();
        else surMessage(m);
        actualiser();
      },
      surProbleme(p) {
        probleme = p;
        actualiser();
      },
    });
    actualiser();
  }

  function adversaireParti() {
    if (session.role === 'g') {
      arreter('hote-parti');
      return;
    }
    relie = false;
    liaison.oublierInvite();
    session.invite = null;
    session.dejaRelie = false;
    surDepart();
    sauver();
  }

  function arreter(raison) {
    arret = raison;
    relie = false;
    liaison.fermer();
    sessionStorage.removeItem(CLE);
  }

  function quitter() {
    liaison?.fermer({ type: 'quitter' });
    liaison = null;
    session = null;
    relie = false;
    arret = null;
    sessionStorage.removeItem(CLE);
    history.replaceState(null, '', location.pathname);
    actualiser();
  }

  function rejoindre(c) {
    demarrer({ role: 'g', code: c, jeton: nouveauJeton(), invite: null, dejaRelie: false, partie: neuve('g', c) });
  }

  // Ce qui empeche de jouer, ou null si tout va bien.
  function empechement() {
    if (session.role === 'local') return null;
    if (arret === 'complet') return 'Cette partie a déjà deux joueurs.';
    if (arret === 'hote-parti') return 'Votre adversaire a quitté la partie.';
    if (probleme === 'incompatible') return 'Ce navigateur ne permet pas la liaison WebRTC.';
    if (relie) return null;
    if (probleme === 'courtier') return 'Service de mise en relation injoignable, nouvel essai...';
    if (probleme === 'occupe') return 'Ce code est encore occupé (partie ouverte dans un autre onglet ?), nouvel essai...';
    if (probleme === 'bloque') {
      return 'La liaison directe n\'aboutit pas, nouvel essai... Certains réseaux (entreprise, université, mobile) la bloquent : essayez-en un autre.';
    }
    if (session.dejaRelie) {
      return session.role === 'h'
        ? 'Adversaire déconnecté. La partie est gardée, on attend son retour.'
        : 'Adversaire déconnecté. La partie est gardée, reconnexion en cours...';
    }
    if (session.role === 'h') return 'En attente d\'un adversaire : envoyez-lui le lien ci-dessous.';
    return probleme === 'introuvable'
      ? 'Partie introuvable : vérifiez le code, et que votre adversaire a toujours la page ouverte. Nouvel essai...'
      : 'Connexion à la partie...';
  }

  // ---------- Affichage ----------

  // Dessine la partie commune. "texte" et "detail" viennent du jeu ; "aMoi" : c'est mon tour.
  function afficher({ texte = '', detail = '', aMoi = false } = {}) {
    $('accueil').hidden = session !== null;
    $('partie').hidden = session === null;
    if (!session) return;
    const local = session.role === 'local';
    const bloque = empechement();
    message.textContent = bloque ?? texte;
    message.className = bloque ? 'alerte' : (aMoi ? 'a-moi' : '');
    avis.textContent = detail;
    voyant.hidden = local;
    voyant.textContent = relie ? 'Relié à l\'adversaire' : 'Non relié';
    voyant.className = relie ? 'ok' : 'ko';
    invitation.hidden = !(session.role === 'h' && !relie && !arret);
    lien.value = `${location.origin}${location.pathname}#partie=${session.code}`;
    code.textContent = session.code ?? '';
    $('quitter').textContent = arret ? 'Retour à l\'accueil du jeu' : 'Quitter la partie';
  }

  // ---------- Branchements ----------

  boutonCreer.addEventListener('click', () => {
    const c = nouveauCode();
    demarrer({ role: 'h', code: c, jeton: nouveauJeton(), invite: null, dejaRelie: false, partie: neuve('h', c) });
  });

  formulaire.addEventListener('submit', (e) => {
    e.preventDefault();
    const c = lireCode(saisie.value);
    erreur.textContent = c ? '' : 'Code invalide : 6 lettres ou chiffres.';
    if (c) rejoindre(c);
  });

  copier.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(lien.value);
      copier.textContent = 'Copié';
    } catch {
      lien.select();
      copier.textContent = 'Copiez le lien';
    }
    setTimeout(() => { copier.textContent = 'Copier'; }, 2000);
  });

  partager.addEventListener('click', () => {
    navigator.share({ title: titre, url: lien.value }).catch(() => {});
  });

  $('quitter').addEventListener('click', () => {
    const risque = !arret && (session.role === 'local' || relie) && enCours();
    if (!risque || window.confirm('Abandonner la partie en cours ?')) quitter();
  });

  // Un autre lien d'invitation ouvert dans ce meme onglet.
  window.addEventListener('hashchange', () => location.reload());

  return {
    get session() { return session; },
    get relie() { return relie; },
    get arret() { return arret; },
    get local() { return session?.role === 'local'; },
    get peutJouer() { return session !== null && !arret && (relie || session.role === 'local'); },
    sauver,
    afficher,
    envoyer: (m) => liaison?.envoyer(m),
    demarrerLocal: (partie) => demarrer({ role: 'local', code: null, partie }),
    // A appeler une fois la page prete : reprend la partie de l'onglet ou suit le lien.
    lancer() {
      const demande = location.hash.startsWith('#partie=') ? lireCode(location.hash) : null;
      const gardee = sauvegarde();
      if (gardee && (!demande || gardee.code === demande)) demarrer(gardee);
      else if (demande) rejoindre(demande);
      else actualiser();
    },
  };
}
