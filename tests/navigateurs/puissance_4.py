"""Puissance 4 : contre l'ordinateur, a deux sur l'appareil, a distance."""

import sys
import time

from outils import (ARGS_CHROMIUM, PREFS_FIREFOX, attendre, bilan, capture, creer, etape, expect, message, ouvrir,
                    relie, sans_debord, servir, session, sync_playwright)


def jetons(page):
    return page.locator(".cell.p1, .cell.p2")


def appuyer(page, col, tactile=False):
    colonne = page.locator(".column").nth(col)
    colonne.tap() if tactile else colonne.click()


def sur_place(navigateur, url, nom, options):
    etape(f"{nom} : ordinateur, puis a deux")
    page = ouvrir(navigateur, nom, url, **options)
    tactile = bool(options.get("has_touch"))
    sans_debord(page)

    for niveau in ("facile", "moyen", "difficile"):
        page.select_option("#niveau", niveau)
        page.click("#ordinateur")
        expect(jetons(page)).to_have_count(0)
        grille = page.locator("#board").bounding_box()
        bas = grille["y"] + grille["height"]
        assert bas <= page.viewport_size["height"], f"{nom} : grille coupee ({bas})"
        debut = time.time()
        appuyer(page, 3, tactile)
        expect(jetons(page)).to_have_count(2)
        message(page, "À vous de jouer")
        print(f"    {niveau} : reponse en {time.time() - debut:.1f} s", flush=True)
        # Recommencer pendant que l'ordinateur reflechit : son coup ne doit pas arriver.
        appuyer(page, 2, tactile)
        page.click("#recommencer")
        page.wait_for_timeout(1200)
        expect(jetons(page)).to_have_count(0)
        page.click("#quitter")

    # Jusqu'au bout ; a la partie suivante, l'ordinateur commence.
    page.select_option("#niveau", "moyen")
    page.click("#ordinateur")
    for _ in range(30):
        attendre(lambda: page.locator("#board.over").count() or "À vous" in page.locator("#message").inner_text(), page)
        if page.locator("#board.over").count():
            break
        libre = next(i for i in range(7) if page.locator(".column").nth(i).locator(".cell:not(.p1):not(.p2)").count())
        appuyer(page, libre, tactile)
    message(page, "Touchez la grille pour rejouer")
    page.click("#rejouer")
    expect(page.locator(".cell.p2")).to_have_count(1)
    page.once("dialog", lambda d: d.accept())
    page.click("#quitter")

    page.click("#duo")
    for col in (0, 1, 0, 1, 0, 1, 0):
        appuyer(page, col, tactile)
    message(page, "Rouge gagne")
    expect(page.locator(".cell.win")).to_have_count(4)
    expect(page.locator("#score-1")).to_have_text("1")
    page.wait_for_timeout(500)
    capture(page, f"puissance4-{nom}")
    appuyer(page, 4, tactile)  # toucher la grille relance
    expect(jetons(page)).to_have_count(0)
    message(page, "Au tour de Jaune")
    for _ in range(7):  # colonne pleine : un coup de plus est ignore
        appuyer(page, 5, tactile)
    expect(jetons(page)).to_have_count(6)
    page.keyboard.press("1")
    expect(jetons(page)).to_have_count(7)
    page.keyboard.press("ArrowRight")
    page.keyboard.press("Enter")
    expect(jetons(page)).to_have_count(8)
    page.reload()  # la partie survit
    expect(jetons(page)).to_have_count(8)
    page.context.close()


def a_distance(chrome, autre, url):
    etape("a distance : partie, rechargements, revanche, scores, depart")
    hote = ouvrir(chrome, "hote", url)
    lien = creer(hote)
    invite = ouvrir(autre, "invite", lien)
    relie(hote, invite)

    def jouer(coups, premier, second):
        for n, col in enumerate(coups):
            page = (premier, second)[n % 2]
            message(page, "À vous de jouer")
            avant = jetons(page).count()
            appuyer(page, col)
            for p in (hote, invite):
                expect(jetons(p)).to_have_count(avant + 1)

    jouer((3, 3, 4), hote, invite)
    appuyer(hote, 0)  # pas son tour : ignore
    for page in (invite, hote):
        page.reload()
        relie(hote, invite)
        for p in (hote, invite):
            expect(jetons(p)).to_have_count(3)
    jouer((3, 5, 3, 2), invite, hote)
    message(hote, "Vous avez gagné")
    message(invite, "Votre adversaire gagne")
    capture(invite, "puissance4-distance")
    invite.click("#rejouer")
    message(hote, "propose une revanche")
    hote.click("#rejouer")
    for p in (hote, invite):
        expect(jetons(p)).to_have_count(0)
        expect(p.locator("#score-1")).to_have_text("1")
    jouer((0,), invite, hote)  # l'invite commence la deuxieme manche
    assert session(hote, "puissance-4")["partie"]["manche"] == 2
    invite.once("dialog", lambda d: d.accept())
    invite.click("#quitter")
    message(hote, "En attente d'un adversaire")
    expect(hote.locator("#avis")).to_contain_text("a quitté")
    hote.context.close()
    invite.context.close()


def main():
    url = servir() + "puissance-4/"
    parties = sys.argv[1:] or ["bureau", "telephones", "distance"]
    with sync_playwright() as p:
        telephone = dict(p.devices["iPhone 13"])
        telephone.pop("default_browser_type")
        if "bureau" in parties:
            sur_place(p.chromium.launch(), url, "ordinateur", {"viewport": {"width": 1280, "height": 800}})
            sur_place(p.firefox.launch(), url, "firefox", {"viewport": {"width": 1024, "height": 768}})
        if "telephones" in parties:
            chrome = p.chromium.launch()
            sur_place(chrome, url, "petit-telephone",
                      {"viewport": {"width": 320, "height": 568}, "has_touch": True, "is_mobile": True})
            sur_place(chrome, url, "telephone-couche", {"viewport": {"width": 844, "height": 390}, "has_touch": True})
            sur_place(p.webkit.launch(), url, "iphone-webkit", telephone)
        if "distance" in parties:
            a_distance(p.chromium.launch(args=ARGS_CHROMIUM), p.firefox.launch(firefox_user_prefs=PREFS_FIREFOX), url)
    bilan()


main()
