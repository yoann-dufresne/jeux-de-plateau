// Liaison WebRTC entre les deux joueurs, avec PeerJS.
//
// Le courtier public de PeerJS sert seulement a mettre les deux navigateurs en relation
// (echange des offres et reponses WebRTC). Les messages du jeu passent ensuite
// directement de l'un a l'autre.
//
// Une boucle surveille la liaison toutes les 2 s et repare ce qui est tombe : connexion
// au courtier, puis liaison avec l'adversaire (c'est l'invite qui rappelle l'hote).

/* global Peer */

const PERIODE = 2000;
const DELAI_PERTE = 8000; // silence au-dela duquel l'adversaire est considere comme parti
const DELAI_ESSAI = 10000;
const DELAI_COURTIER = 10000; // sans reponse du courtier au-dela, on le dit au joueur

// STUN : chaque navigateur y apprend son adresse publique. PeerJS ajoute par defaut des
// relais (TURN) qui n'existent plus ; sans relais, certains reseaux bloquent la liaison.
const SERVEURS_ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];

// "prefixe" distingue les jeux chez le courtier : un code ne vaut que pour un jeu.
export function ouvrirLiaison({ prefixe, role, code, jeton, invite = null, options = {}, surRelie, surPerdu, surMessage, surProbleme }) {
  const idHote = prefixe + code.toLowerCase();
  const reglages = { config: { iceServers: SERVEURS_ICE }, ...options };
  let peer = null;
  let liaison = null; // connexion en service
  let essai = null; // invite : connexion en cours d'ouverture
  let essaiDepuis = 0;
  let echecs = 0;
  let vu = 0; // dernier message recu
  let dernierTic = Date.now();
  let courtierVu = Date.now();
  let jetonInvite = invite; // hote : jeton du joueur qui occupe la place
  let ferme = false;

  function envoyer(message) {
    if (liaison?.open) liaison.send(message);
  }

  function perdre(c) {
    if (c !== liaison) return;
    liaison = null;
    c.close();
    if (!ferme) surPerdu();
  }

  function recevoir(c, message) {
    if (c !== liaison || ferme || !message) return;
    vu = Date.now();
    if (message.type === 'adieu') perdre(c);
    else if (message.type !== 'ping') surMessage(message);
  }

  function ecouter(c) {
    c.on('data', (m) => recevoir(c, m));
    c.on('close', () => perdre(c));
    c.on('error', () => perdre(c));
  }

  function adopter(c, nouveau) {
    const ancienne = liaison;
    liaison = c;
    ancienne?.close();
    vu = Date.now();
    echecs = 0;
    surProbleme(null);
    surRelie({ invite: jetonInvite, nouveau });
  }

  // Hote : un joueur se presente.
  function accueillir(c) {
    ecouter(c);
    c.on('open', () => {
      const j = c.metadata?.jeton;
      if (typeof j !== 'string' || ferme) return c.close();
      if (jetonInvite && j !== jetonInvite && liaison) {
        c.send({ type: 'complet' });
        setTimeout(() => c.close(), 1000);
        return undefined;
      }
      const nouveau = jetonInvite !== null && j !== jetonInvite;
      jetonInvite = j;
      return adopter(c, nouveau);
    });
  }

  // Invite : appeler l'hote.
  function appeler() {
    const c = peer.connect(idHote, { reliable: true, serialization: 'json', metadata: { jeton } });
    essai = c;
    essaiDepuis = Date.now();
    ecouter(c);
    c.on('open', () => {
      if (essai !== c || ferme) return c.close();
      essai = null;
      return adopter(c, false);
    });
  }

  function creerPeer() {
    // Le jeton de l'hote lui permet de reprendre son identifiant apres un rechargement.
    const p = role === 'h' ? new Peer(idHote, { ...reglages, token: jeton }) : new Peer({ ...reglages });
    peer = p;
    essai = null;
    p.on('open', () => {
      surProbleme(null);
      tic();
    });
    p.on('connection', (c) => (role === 'h' ? accueillir(c) : c.close()));
    p.on('error', (erreur) => {
      if (p !== peer || ferme) return;
      if (erreur.type === 'peer-unavailable') {
        essai?.close(); // sans quoi les essais rates s'accumulent
        essai = null;
        surProbleme('introuvable');
      } else if (erreur.type === 'browser-incompatible') {
        surProbleme('incompatible');
      } else if (erreur.type === 'unavailable-id') {
        surProbleme('occupe');
        p.destroy();
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(erreur.type)) {
        surProbleme('courtier');
      }
    });
  }

  function tic() {
    if (ferme) return;
    const maintenant = Date.now();
    // L'onglet a dormi (telephone en veille) : laisser a l'autre le temps de se manifester.
    if (maintenant - dernierTic > 5000) vu = maintenant;
    dernierTic = maintenant;

    if (liaison) {
      if (maintenant - vu > DELAI_PERTE) perdre(liaison);
      else envoyer({ type: 'ping' });
    }
    // Une connexion au courtier peut rester en suspens sans jamais signaler d'erreur.
    if (peer?.open) courtierVu = maintenant;
    else if (!liaison && maintenant - courtierVu > DELAI_COURTIER) surProbleme('courtier');

    if (!peer || peer.destroyed) creerPeer();
    else if (peer.disconnected) peer.reconnect();
    else if (role === 'g' && !liaison && peer.open) {
      if (essai && maintenant - essaiDepuis > DELAI_ESSAI) {
        essai.close();
        essai = null;
        echecs += 1;
        if (echecs >= 2) surProbleme('bloque');
      }
      if (!essai) appeler();
    }
  }

  // Au retour sur l'onglet ou sur le reseau, la connexion au courtier est peut-etre morte
  // sans le savoir : on la refait tant qu'on n'est pas relie.
  function rafraichir() {
    if (ferme || document.visibilityState !== 'visible') return;
    if (!liaison && peer?.open) peer.disconnect();
    tic();
  }

  const adieu = () => envoyer({ type: 'adieu' });

  document.addEventListener('visibilitychange', rafraichir);
  window.addEventListener('online', rafraichir);
  window.addEventListener('pagehide', adieu);
  const boucle = setInterval(tic, PERIODE);
  creerPeer();

  return {
    envoyer,
    oublierInvite() {
      jetonInvite = null;
      const c = liaison;
      liaison = null;
      setTimeout(() => c?.close(), 300);
    },
    fermer(dernierMessage) {
      if (ferme) return;
      if (dernierMessage) envoyer(dernierMessage);
      ferme = true;
      clearInterval(boucle);
      document.removeEventListener('visibilitychange', rafraichir);
      window.removeEventListener('online', rafraichir);
      window.removeEventListener('pagehide', adieu);
      const p = peer;
      setTimeout(() => p?.destroy(), 300); // laisse partir le dernier message
    },
  };
}
