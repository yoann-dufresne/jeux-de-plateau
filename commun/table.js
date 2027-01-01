// Table de jeu commune : meme code de jeu pour jouer sur place ou a distance.
//
// L'etat complet de la partie n'existe qu'a un endroit : la page de l'hote (ou l'appareil
// partage). L'invite envoie ses actions et recoit une "vue" : ce que son camp a le droit de
// savoir. L'hote verifie chaque action avec les regles du jeu.
//
// Rattrapage des coupures : l'hote renvoie la vue a chaque reconnexion ; chaque action porte
// le numero de l'etat auquel elle s'applique. Une action perdue est donc renvoyee, et une
// action deja jouee n'est pas rejouee.
//
// Un jeu fournit ses "regles" :
//   creer(options, manche) -> etat (JSON)
//   jouer(etat, camp, action) -> true si l'action etait permise (et l'etat est modifie)
//   vue(etat, camp) -> ce que voit le camp (0 ou 1), avec au moins { actif, fin }
//     fin : null, ou { gagnant: 0, 1 ou null si nul }
//   campHote(manche) -> camp de l'hote (ou du joueur 1), facultatif, 0 par defaut

import { ouvrirSalon } from './salon.js';

/**
 * secret : vrai si les joueurs se cachent des choses ; sur un seul appareil, la vue reste
 * alors celle du meme joueur jusqu'a passerAppareil().
 * options() : reglages choisis a l'accueil, pour les modes qui creent une partie.
 */
export function ouvrirTable({ jeu, titre, regles, secret = false, options = () => ({}), modes, actualiser }) {
  const campHote = (manche) => regles.campHote?.(manche) ?? 0;

  function nouvelle(mode, reglages) {
    const manche = 1;
    const etat = regles.creer(reglages, manche);
    return {
      mode, // 'distance', ou un mode local du jeu ('duo', 'ordinateur')
      options: reglages,
      manche,
      n: 0, // actions jouees dans la manche
      etat,
      vu: etat.actif, // sur un seul appareil : camp qui regarde l'ecran
      scores: [0, 0], // manches gagnees par l'hote et l'invite (ou les joueurs 1 et 2)
      revanche: [false, false],
      avis: '',
    };
  }

  const salon = ouvrirSalon({
    jeu,
    titre,
    modes: modes.map(({ id, texte, reglages }) => ({
      id, texte, action: () => salon.demarrerLocal(nouvelle(id, { ...options(), ...reglages })),
    })),
    neuve: (role) => (role === 'h' ? nouvelle('distance', options()) : { mode: 'distance', recu: null, attente: null }),
    enCours: () => table.vue !== null && !table.vue.fin && (partie().n ?? partie().recu.n) > 0,
    surRelie({ nouveau }) {
      if (salon.session.role !== 'h') return;
      partie().avis = '';
      // Un autre joueur prend la place en cours de partie : on repart de zero.
      if (nouveau && partie().n) {
        repartir();
        partie().avis = 'Un nouvel adversaire a rejoint : nouvelle partie.';
      }
      envoyerVue();
    },
    surDepart() {
      repartir();
      partie().avis = 'Votre adversaire a quitté la partie. Le même lien permet d\'en inviter un autre.';
    },
    surMessage(m) {
      if (salon.session.role === 'h') recevoirAction(m);
      else recevoirVue(m);
    },
    actualiser,
  });

  const partie = () => salon.session.partie;
  const estInvite = () => salon.session.role === 'g';

  // ---------- Cote hote ----------

  function repartir() {
    Object.assign(partie(), nouvelle(partie().mode, partie().options));
  }

  function ouvrirManche(numero) {
    const p = partie();
    p.manche = numero;
    p.n = 0;
    p.etat = regles.creer(p.options, p.manche);
    p.vu = p.etat.actif;
    p.revanche = [false, false];
    p.avis = '';
  }

  function envoyerVue(refus = false) {
    const p = partie();
    const camp = 1 - campHote(p.manche);
    salon.envoyer({
      type: 'vue', manche: p.manche, n: p.n, camp, refus, vue: regles.vue(p.etat, camp), scores: p.scores, revanche: p.revanche,
    });
  }

  function appliquer(camp, action) {
    const p = partie();
    if (!regles.jouer(p.etat, camp, action)) return false;
    p.n += 1;
    p.avis = '';
    const { fin } = regles.vue(p.etat, camp);
    if (fin && fin.gagnant !== null) p.scores[fin.gagnant === campHote(p.manche) ? 0 : 1] += 1;
    return true;
  }

  function voterRevanche(joueur) {
    const p = partie();
    if (!regles.vue(p.etat, 0).fin) return;
    p.revanche[joueur] = true;
    if (p.mode !== 'distance' || (p.revanche[0] && p.revanche[1])) ouvrirManche(p.manche + 1);
  }

  // Ce qui arrive de l'invite n'est pas sur : les regles refusent tout ce qui n'est pas permis.
  function recevoirAction(m) {
    const p = partie();
    let refus = false;
    if (m.manche === p.manche) {
      if (m.type === 'revanche') voterRevanche(1);
      else if (m.type === 'action' && m.n === p.n) {
        refus = !m.action || typeof m.action !== 'object' || !appliquer(1 - campHote(p.manche), m.action);
      }
    }
    salon.sauver();
    envoyerVue(refus);
  }

  // ---------- Cote invite ----------

  function recevoirVue(m) {
    if (m.type !== 'vue' || !m.vue || !Number.isInteger(m.n) || ![0, 1].includes(m.camp)) return;
    const p = partie();
    p.recu = { manche: m.manche, n: m.n, camp: m.camp, vue: m.vue, scores: m.scores, revanche: m.revanche };
    if (p.attente) {
      const perdue = p.attente.manche === m.manche && p.attente.n === m.n && !m.refus;
      if (perdue) salon.envoyer(p.attente);
      else p.attente = null;
    }
    salon.sauver();
  }

  // ---------- Ce que voit le jeu ----------

  const table = {
    get ouverte() { return salon.session !== null; },
    get mode() { return salon.session ? partie().mode : null; },
    get options() { return partie().options; },
    get arret() { return salon.arret; },
    get avis() { return partie().avis ?? ''; },
    get camp() {
      if (estInvite()) return partie().recu?.camp ?? 1;
      if (partie().mode === 'distance') return campHote(partie().manche);
      if (partie().mode === 'duo') return secret ? partie().vu : partie().etat.actif;
      return campHote(partie().manche);
    },
    get vue() {
      if (!salon.session) return null;
      return estInvite() ? partie().recu?.vue ?? null : regles.vue(partie().etat, table.camp);
    },
    get aMoi() {
      const { vue } = table;
      return salon.peutJouer && vue !== null && !vue.fin && vue.actif === table.camp && !(estInvite() && partie().attente);
    },
    // Sur un seul appareil avec des secrets : le tour est fini, l'autre joueur doit prendre l'appareil.
    get aPasser() {
      return secret && table.mode === 'duo' && !table.vue.fin && table.vue.actif !== table.camp;
    },
    // Victoires, dans l'ordre des camps.
    get scores() {
      const { scores, manche } = estInvite() ? partie().recu ?? { scores: [0, 0], manche: 1 } : partie();
      return campHote(manche) === 0 ? scores : [scores[1], scores[0]];
    },
    get revanche() {
      const votes = (estInvite() ? partie().recu?.revanche : partie().revanche) ?? [false, false];
      const moi = estInvite() ? 1 : 0;
      return { moi: votes[moi], autre: votes[1 - moi] };
    },
    get peutRejouer() { return salon.peutJouer && Boolean(table.vue?.fin) && !table.revanche.moi; },

    jouer(action, camp = table.camp) {
      if (!salon.peutJouer || !table.vue || table.vue.fin) return false;
      if (estInvite()) {
        if (!table.aMoi) return false;
        const { manche, n } = partie().recu;
        partie().attente = { type: 'action', manche, n, action };
        salon.envoyer(partie().attente);
      } else {
        if (!appliquer(camp, action)) return false;
        if (partie().mode === 'distance') envoyerVue();
      }
      salon.sauver();
      actualiser();
      return true;
    },
    passerAppareil() {
      partie().vu = partie().etat.actif;
      salon.sauver();
      actualiser();
    },
    rejouer() {
      if (estInvite()) {
        const { manche } = partie().recu;
        salon.envoyer({ type: 'revanche', manche });
      } else {
        voterRevanche(0);
        if (partie().mode === 'distance') envoyerVue();
      }
      salon.sauver();
      actualiser();
    },
    // Sur cet appareil seulement : abandonner la manche et en commencer une autre.
    recommencer() {
      ouvrirManche(partie().manche);
      salon.sauver();
      actualiser();
    },
    afficher: salon.afficher,
    lancer: salon.lancer,
  };
  return table;
}
