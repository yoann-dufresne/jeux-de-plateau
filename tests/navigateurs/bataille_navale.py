"""Bataille navale : parties completes, deconnexions, et a deux sur un seul appareil."""

import os
import pathlib
import signal
import sys
import time

from outils import (ARGS_CHROMIUM, DELAI, PREFS_FIREFOX, attendre, bilan, capture, creer, etape, expect, message,
                    ouvrir, relie, sans_debord, servir, session, sync_playwright)

NAVIRES = {"porte-avions": 5, "croiseur": 4, "contre-torpilleur": 3, "sous-marin": 3, "torpilleur": 2}


def partie(page):
    return session(page, "bataille-navale")["partie"]


def cases_de(page):
    """Cases occupees par la flotte d'un joueur, lues dans sa page."""
    resultat = []
    for nom, p in partie(page)["flotte"].items():
        for i in range(NAVIRES[nom]):
            resultat.append((p["x"] + i, p["y"]) if p["horizontal"] else (p["x"], p["y"] + i))
    return resultat


def nom_case(x, y):
    return "ABCDEFGHIJ"[x] + str(y + 1)


def vides(occupees):
    return [(x, y) for y in range(10) for x in range(10) if (x, y) not in occupees]


def tireur(a, b):
    """Attend que l'un des deux ait la main et le renvoie avec l'autre."""
    fin = time.time() + DELAI / 1000
    while time.time() < fin:
        for page, autre in ((a, b), (b, a)):
            if page.locator("#message").inner_text() == "À vous de tirer !":
                return page, autre
        a.wait_for_timeout(50)
    raise AssertionError("personne n'a la main")


def cliquer(page, case):
    page.click(f'#grille-adverse button[data-case="{nom_case(*case)}"]')


def tirer(page, autre, case):
    avant = len(partie(page)["journal"])
    cliquer(page, case)
    for p in (page, autre):
        attendre(lambda: len(partie(p)["journal"]) > avant, p)


def preparer(a, b):
    for page in (a, b):
        page.click("#aleatoire")
        page.click("#pret")


def jouer(a, b, cibles, coups=None):
    """Joue "coups" tirs (ou jusqu'a la fin). cibles : page -> cases a viser."""
    joues = 0
    while coups is None or joues < coups:
        if any("Victoire" in p.locator("#message").inner_text() for p in (a, b)):
            return
        page, autre = tireur(a, b)
        tirer(page, autre, cibles[page].pop(0))
        joues += 1


def memes_journaux(a, b):
    assert partie(a)["journal"] == partie(b)["journal"], "journaux differents"


def partie_complete(chrome, firefox, url):
    etape("partie complete Chromium (hote) contre Firefox (invite, depuis le lien)")
    hote = ouvrir(chrome, "hote", url)
    capture(hote, "bataille-1-accueil")
    lien = creer(hote)
    assert lien.startswith(url + "#partie="), lien
    invite = ouvrir(firefox, "invite", lien)
    relie(hote, invite)

    etape("placement a la main chez l'hote (rotation, reprise d'un navire), au hasard chez l'invite")
    for y, _ in enumerate(NAVIRES):
        hote.click(f'#ma-grille button[data-case="J{2 * y + 1}"]')  # ramene dans la grille
    expect(hote.locator("#pret")).to_be_enabled()
    hote.click('#ma-grille button[data-case="J1"]')  # reprend le porte-avions
    expect(hote.locator("#pret")).to_be_disabled()
    hote.keyboard.press("r")
    expect(hote.locator("#tourner")).to_have_text("Sens : vertical")
    hote.click('#ma-grille button[data-case="A1"]')
    expect(hote.locator("#pret")).to_be_enabled()
    hote.click("#pret")
    message(hote, "Vous êtes prêt")
    message(invite, "Votre adversaire est prêt")
    invite.click("#aleatoire")
    invite.click("#pret")

    cibles = {hote: cases_de(invite), invite: vides(cases_de(hote))[:3] + cases_de(hote)}
    jouer(hote, invite, cibles, coups=12)
    memes_journaux(hote, invite)
    capture(hote, "bataille-2-bataille")
    jouer(hote, invite, cibles)

    message(hote, "Victoire") if len(cibles[hote]) == 0 else message(invite, "Victoire")
    gagne, perd = (hote, invite) if "Victoire" in hote.locator("#message").inner_text() else (invite, hote)
    message(perd, "Défaite")
    memes_journaux(hote, invite)
    expect(gagne.locator("#navires-adverses .perdu")).to_have_count(5)
    expect(perd.locator("#mes-navires .perdu")).to_have_count(5)
    expect(gagne.locator("#grille-adverse button.coule")).to_have_count(17)
    expect(perd.locator("#grille-adverse button.revele").first).to_be_visible()
    capture(perd, "bataille-3-fin")

    etape("revanche")
    hote.click("#revanche")
    message(invite, "propose une revanche")
    invite.click("#revanche")
    for page in (hote, invite):
        message(page, "Placez vos navires")
        expect(page.locator("#ma-grille button.navire")).to_have_count(0)
    preparer(hote, invite)
    jouer(hote, invite, {hote: cases_de(invite), invite: cases_de(hote)})
    memes_journaux(hote, invite)
    hote.context.close()
    invite.context.close()


def deconnexions(chrome, firefox, url, playwright):
    etape("deconnexions : rechargement de l'invite puis de l'hote en pleine partie")
    hote = ouvrir(chrome, "hote", url)
    lien = creer(hote)
    autre_navigateur = playwright.firefox.launch(firefox_user_prefs=PREFS_FIREFOX)
    invite = ouvrir(autre_navigateur, "invite", url)
    invite.fill("#saisie", lien.split("=")[1].lower())  # par le code, pas par le lien
    invite.click("#rejoindre button")
    relie(hote, invite)
    preparer(hote, invite)
    cibles = {hote: cases_de(invite), invite: vides(cases_de(hote))}
    jouer(hote, invite, cibles, coups=6)

    for page, temoin, qui in ((invite, hote, "invite"), (hote, invite, "hote")):
        avant = partie(page)
        page.reload()
        relie(hote, invite)
        apres = partie(page)
        assert (apres["flotte"], apres["journal"]) == (avant["flotte"], avant["journal"]), qui
        jouer(hote, invite, cibles, coups=4)
        memes_journaux(hote, invite)

    etape("coupure silencieuse : le navigateur de l'invite est gele (SIGSTOP), puis repart")
    while tireur(hote, invite)[0] is not hote:
        jouer(hote, invite, cibles, coups=1)
    gele = processus("firefox", invite)
    for pid in gele:
        os.kill(pid, signal.SIGSTOP)
    try:
        debut = time.time()
        cliquer(hote, cibles[hote].pop(0))  # tir parti pendant la coupure
        message(hote, "Adversaire déconnecté")
        print(f"    coupure vue par l'hote en {time.time() - debut:.0f} s", flush=True)
        expect(hote.locator("#grille-adverse button:enabled")).to_have_count(0)
        capture(hote, "bataille-4-deconnecte")
    finally:
        for pid in gele:
            os.kill(pid, signal.SIGCONT)
    relie(hote, invite)
    expect(hote.locator("#grille-adverse button.attente")).to_have_count(0)
    memes_journaux(hote, invite)
    jouer(hote, invite, cibles, coups=4)

    etape("un troisieme joueur est refuse sans gener la partie")
    intrus = ouvrir(chrome, "intrus", lien)
    message(intrus, "déjà deux joueurs")
    relie(hote, invite)
    jouer(hote, invite, cibles, coups=2)
    intrus.context.close()

    etape("l'invite ferme son onglet, puis rouvre le lien")
    invite.close(run_before_unload=True)
    message(hote, "Adversaire déconnecté")
    revenu = ouvrir(autre_navigateur, "invite revenu", lien)
    relie(hote, revenu)
    expect(hote.locator("#avis")).to_contain_text("nouvelle partie")
    message(hote, "Placez vos navires")
    preparer(hote, revenu)
    jouer(hote, revenu, {hote: cases_de(revenu), revenu: cases_de(hote)}, coups=3)

    etape("l'invite quitte : l'hote peut en inviter un autre avec le meme lien")
    revenu.on("dialog", lambda d: d.accept())
    revenu.click("#quitter")
    expect(revenu.locator("#creer")).to_be_visible()
    message(hote, "En attente d'un adversaire")
    expect(hote.locator("#avis")).to_contain_text("a quitté")
    suivant = ouvrir(autre_navigateur, "suivant", lien)
    relie(hote, suivant)

    etape("l'hote quitte : l'invite en est averti")
    hote.click("#quitter")
    message(suivant, "a quitté la partie")

    etape("code inexistant et code mal forme")
    perdu = ouvrir(chrome, "perdu", url)
    perdu.fill("#saisie", "abc")
    perdu.click("#rejoindre button")
    expect(perdu.locator("#erreur-code")).to_contain_text("Code invalide")
    perdu.fill("#saisie", "ZZZZZZ")
    perdu.click("#rejoindre button")
    message(perdu, "Partie introuvable")
    autre_navigateur.close()


def absence(chrome, firefox, url):
    etape("retour sur l'onglet avant l'arrivee de l'adversaire (telephone), puis hote absent longtemps")
    hote = ouvrir(chrome, "hote", url)
    lien = creer(hote)
    hote.wait_for_timeout(2000)
    for _ in range(3):  # ce que fait le navigateur quand on revient de la messagerie
        hote.evaluate("document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('online'))")
        hote.wait_for_timeout(1500)
    invite = ouvrir(firefox, "invite", lien)
    relie(hote, invite)

    garde = hote.evaluate("sessionStorage.getItem('jeux-de-plateau/bataille-navale')")
    hote.goto("about:blank")  # l'hote n'est plus la du tout
    message(invite, "Adversaire déconnecté")
    invite.wait_for_timeout(25_000)
    hote.goto(lien)  # meme onglet : la session est toujours la
    assert hote.evaluate("sessionStorage.getItem('jeux-de-plateau/bataille-navale')") == garde
    relie(hote, invite)
    preparer(hote, invite)
    jouer(hote, invite, {hote: cases_de(invite), invite: cases_de(hote)}, coups=2)
    hote.context.close()
    invite.context.close()


def pannes(chrome, url):
    etape("service de mise en relation injoignable : message clair")
    # Deux facons d'echouer : la tentative reste en suspens (bloquee par la politique de la
    # page), ou elle est refusee franchement (politique levee, personne n'ecoute).
    for lever_politique in (False, True):
        contexte = chrome.new_context(bypass_csp=lever_politique)
        contexte.add_init_script("window.ESSAIS_PEER = { host: '127.0.0.1', port: 1, secure: false }")
        seul = contexte.new_page()
        seul.goto(url)
        seul.click("#creer")
        message(seul, "injoignable")
        contexte.close()

    etape("reseau qui bloque la liaison directe : l'invite en est averti")
    hote = ouvrir(chrome, "hote", url)
    lien = creer(hote)
    contexte = chrome.new_context()
    # N'accepter que des relais, sans en donner aucun : aucune liaison ne peut aboutir.
    contexte.add_init_script(
        "window.ESSAIS_PEER = { config: { iceTransportPolicy: 'relay', iceServers: [] } }")
    bloque = contexte.new_page()
    bloque.goto(lien)
    message(bloque, "La liaison directe n'aboutit pas")
    contexte.close()
    hote.context.close()


def processus(nom, page):
    """PID du navigateur lance par le second Playwright Firefox : les plus recents."""
    trouves = {}
    for d in pathlib.Path("/proc").iterdir():
        if not d.name.isdigit():
            continue
        try:
            commande = (d / "cmdline").read_bytes().split(b"\0")
            parent = int((d / "stat").read_text().rsplit(") ", 1)[1].split()[1])
        except (OSError, IndexError):
            continue
        if commande and nom.encode() in commande[0]:
            trouves[int(d.name)] = parent
    racines = sorted(p for p, parent in trouves.items() if parent not in trouves)
    assert len(racines) == 2, racines
    famille = {racines[-1]}
    while True:
        enfants = {p for p, parent in trouves.items() if parent in famille} - famille
        if not enfants:
            return sorted(famille)
        famille |= enfants


def telephones(chrome, webkit, url, playwright):
    etape("deux telephones emules (Chromium et WebKit) : affichage et premiers tirs")
    hote = ouvrir(chrome, "tel hote", url, **playwright.devices["Pixel 5"])
    lien = creer(hote)
    capture(hote, "bataille-5-telephone-invitation")
    invite = ouvrir(webkit, "tel invite", lien, **playwright.devices["iPhone 12"])
    relie(hote, invite)
    preparer(hote, invite)
    jouer(hote, invite, {hote: cases_de(invite), invite: vides(cases_de(hote))}, coups=6)
    sans_debord(hote, invite)
    capture(invite, "bataille-6-telephone-bataille")
    hote.context.close()
    invite.context.close()


def sur_place(chrome, url):
    etape("a deux sur un seul appareil : rideau, secrets caches, rechargement, victoire, revanche")
    page = ouvrir(chrome, "sur place", url, viewport={"width": 390, "height": 844})
    page.click("#duo")
    for joueur in ("Joueur 1", "Joueur 2"):
        message(page, f"{joueur}, placez vos navires")
        expect(page.locator("#ma-grille button.navire")).to_have_count(0)
        page.click("#aleatoire")
        page.click("#pret")
        if joueur == "Joueur 1":
            page.click("#passer")
            expect(page.locator("#rideau")).to_contain_text("Joueur 2")
            capture(page, "bataille-rideau")
            page.click("#lever")
    flottes = partie(page)["duo"]

    def occupees(role):
        cases = []
        for nom, p in flottes[role]["flotte"].items():
            cases += [(p["x"] + i, p["y"]) if p["horizontal"] else (p["x"], p["y"] + i) for i in range(NAVIRES[nom])]
        return cases

    cibles = {"h": occupees("g"), "g": vides(occupees("h"))}
    for tour in range(60):
        if "gagne" in page.locator("#message").inner_text():
            break
        if page.locator("#passer").is_visible():
            page.click("#passer")
            page.click("#lever")
        cliquer(page, cibles[partie(page)["vu"]].pop(0))
        if tour == 6:
            capture(page, "bataille-sur-place")
            page.reload()
    message(page, "Joueur 1 gagne")
    page.click("#revanche")
    message(page, "Joueur 1, placez vos navires")
    sans_debord(page)
    page.context.close()


def main():
    url = servir() + "bataille-navale/"
    parties = sys.argv[1:] or ["complete", "deconnexions", "absence", "pannes", "telephones", "sur-place"]
    with sync_playwright() as p:
        chrome = p.chromium.launch(args=ARGS_CHROMIUM)
        firefox = p.firefox.launch(firefox_user_prefs=PREFS_FIREFOX)
        if "complete" in parties:
            partie_complete(chrome, firefox, url)
        if "deconnexions" in parties:
            deconnexions(chrome, firefox, url, p)
        if "absence" in parties:
            absence(chrome, firefox, url)
        if "pannes" in parties:
            pannes(chrome, url)
        if "telephones" in parties:
            telephones(chrome, p.webkit.launch(), url, p)
        if "sur-place" in parties:
            sur_place(chrome, url)
    bilan()


main()
