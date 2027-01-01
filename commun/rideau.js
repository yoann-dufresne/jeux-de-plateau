// A deux sur un seul appareil, quand chacun a des secrets : un ecran opaque cache le jeu
// pendant que l'appareil change de mains.

import { el } from './salon.js';

export function baisserRideau(nom, suite) {
  const bouton = el('button', { type: 'button', id: 'lever', className: 'principal' }, `Je suis ${nom}, continuer`);
  const rideau = el('div', { id: 'rideau' },
    el('p', {}, `Passez l'appareil à ${nom}.`),
    el('p', { className: 'note' }, 'L\'autre joueur ne regarde pas l\'écran.'),
    bouton);
  rideau.setAttribute('role', 'dialog');
  rideau.setAttribute('aria-modal', 'true');
  rideau.setAttribute('aria-label', 'Changement de joueur');
  const jeu = document.querySelectorAll('header, main');
  jeu.forEach((e) => { e.inert = true; });
  bouton.addEventListener('click', () => {
    jeu.forEach((e) => { e.inert = false; });
    rideau.remove();
    suite();
  });
  document.body.append(rideau);
  bouton.focus();
}
