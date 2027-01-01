"""Toy Battle et page d'accueil : tous les terrains sur place, puis a distance avec coupures."""

import random
import sys

from outils import (ARGS_CHROMIUM, PREFS_FIREFOX, attendre, bilan, capture, creer, etape, expect, message, ouvrir,
                    relie, sans_debord, servir, session, sync_playwright)

TERRAINS = ["chateau", "piscine", "nuages", "volcan", "cimetiere", "iles", "station", "tranchees"]

# Permet de perdre les messages de la page : window.coupe = true.
COUPURE = """
const { send } = RTCDataChannel.prototype;
RTCDataChannel.prototype.send = function (...a) { if (!window.coupe) send.apply(this, a); };
"""


def agir(page, hasard):
    """Joue un coup permis, choisi au hasard parmi ce que la page propose. Prefere poser et accepter."""
    if page.locator("#accepter").is_visible():
        page.click("#accepter")
        return
    if page.locator("#choix button").count():
        page.locator("#choix button").first.click()
        return
    actifs = page.locator(".lieu.actif")
    if not actifs.count():
        pieces = page.locator(".piece:enabled")
        ordre = list(range(pieces.count()))
        hasard.shuffle(ordre)
        for i in ordre:
            pieces.nth(i).click()
            if actifs.count():
                break
        else:
            for bouton in ("#renoncer", "#piocher:enabled"):
                if page.locator(bouton).is_visible():
                    page.click(bouton)
                    return
            raise AssertionError("aucun coup propose : " + page.locator("#message").inner_text())
    actifs.nth(hasard.randrange(actifs.count())).dispatch_event("click")


def fini(page):
    return " : " in page.locator("#message").inner_text() and page.locator("#rejouer").is_visible()


def accueil(chrome, url):
    etape("accueil du site : les trois jeux s'ouvrent et reviennent a l'accueil")
    page = ouvrir(chrome, "accueil", url, viewport={"width": 390, "height": 844})
    capture(page, "accueil")
    sans_debord(page)
    expect(page.locator(".jeux a")).to_have_count(3)
    for titre in ("Bataille navale", "Puissance 4", "Toy Battle"):
        page.click(f"text={titre}")
        expect(page.locator("h1")).to_have_text(titre)
        expect(page.locator("#creer")).to_be_visible()
        page.click("text=Tous les jeux")
        expect(page.locator("h1")).to_have_text("Jeux de plateau")
    page.context.close()


def sur_place(navigateur, url, terrains, options, prefixe):
    for n, terrain in enumerate(terrains):
        hasard = random.Random(n + 1)
        page = ouvrir(navigateur, f"sur place {terrain}", url, **options)
        page.select_option("#terrain", terrain)
        if n == 0:
            capture(page, f"toy-{prefixe}-accueil")
        page.click("#duo")
        coups = 0
        while not fini(page) and coups < 400:
            if page.locator("#passer").is_visible():
                page.click("#passer")
                expect(page.locator("#rideau")).to_be_visible()
                page.click("#lever")
            agir(page, hasard)
            coups += 1
            if coups == 24:
                capture(page, f"toy-{prefixe}-{terrain}")
                avant = session(page, "toy-battle")["partie"]
                page.reload()
                assert session(page, "toy-battle")["partie"] == avant
                sans_debord(page)
        assert fini(page), "partie trop longue"
        etape(f"{terrain} : {coups} coups, {page.locator('#message').inner_text()}")
        page.click("#rejouer")
        message(page, "À vous")
        expect(page.locator(".troupe")).to_have_count(0)
        page.context.close()


def photos(navigateur, url, options):
    etape("photos du joueur : une troupe et un terrain, gardes apres rechargement, puis retires")
    page = ouvrir(navigateur, "photos", url, **options)
    page.click("#mes-images summary")

    # Faute d'exemplaire, les "photos" sont des copies d'ecran de nos propres dessins.
    page.click("#duo")
    plateau = page.locator("#plateau").screenshot()
    support = page.locator(".piece").first.screenshot()
    page.click("#quitter")  # rien n'est joue : pas de confirmation

    page.locator("#photo-7").set_input_files({"name": "sept.png", "mimeType": "image/png", "buffer": support})
    expect(page.locator('#mes-images .apercu img[src^="data:"]')).to_have_count(1)
    page.locator("#photo-1").set_input_files({"name": "faux.png", "mimeType": "image/png", "buffer": b"pas une image"})
    expect(page.locator("#etat-photos")).to_contain_text("Impossible")

    photo = {"name": "plateau.png", "mimeType": "image/png", "buffer": plateau}
    page.locator("#photo-terrain").set_input_files(photo)
    page.click("#abandonner")
    expect(page.locator("#reperage")).to_have_count(0)
    expect(page.locator("#retirer-terrain")).to_be_hidden()

    page.locator("#photo-terrain").set_input_files(photo)
    expect(page.locator("#schema .lieu.actif")).to_have_count(1)  # la photo est lue en differe
    total = page.locator("#schema .lieu").count()
    attendus = {}
    for n in range(total):
        expect(page.locator("#consigne")).to_contain_text(f"({n + 1} sur {total})")
        entoure = page.locator("#schema .lieu.actif")
        nom = entoure.get_attribute("data-lieu")
        halo = entoure.locator(".halo")
        x, y = float(halo.get_attribute("cx")), float(halo.get_attribute("cy"))
        attendus[nom] = ((x + 1) * 100 / 102, (y + 1) * 100 / 102)
        # Le meme endroit sur la "photo" (le plateau, de -1 a 101) que sur le schema.
        ou = page.locator("#releve").evaluate("""(svg, [x, y]) => {
            const { width, height } = svg.viewBox.baseVal;
            const p = new DOMPoint((x + 1) / 102 * width, (y + 1) / 165 * height).matrixTransform(svg.getScreenCTM());
            return [p.x, p.y];
        }""", [x, y])
        page.mouse.click(*ou)
        if n == 2:
            capture(page, "toy-photos-reperage")
            page.click("#annuler-point")
            expect(page.locator("#consigne")).to_contain_text(f"({n + 1} sur {total})")
            page.mouse.click(*ou)
    expect(page.locator("#reperage")).to_have_count(0)
    expect(page.locator("#retirer-terrain")).to_be_visible()
    capture(page, "toy-photos-accueil")
    sans_debord(page)

    page.reload()
    page.click("#mes-images summary")
    expect(page.locator('#mes-images .apercu img[src^="data:"]')).to_have_count(1)
    expect(page.locator("#retirer-terrain")).to_be_visible()
    page.click("#duo")
    expect(page.locator("#plateau.photo > image")).to_have_count(1)
    tourne = "rouge" in page.locator("#camp-mien").get_attribute("class")  # terrain vu de l'autre cote
    for nom, (x, y) in attendus.items():
        if tourne:
            x, y = 100 - x, 100 * 165 / 102 - y
        zone = page.locator(f'#plateau [data-lieu="{nom}"] .halo')
        ecart = abs(float(zone.get_attribute("cx")) - x) + abs(float(zone.get_attribute("cy")) - y)
        assert ecart < 2, f"lieu {nom} mal place sur la photo : {ecart:.1f}"
    hasard = random.Random(5)
    for coup in range(40):
        if fini(page):
            break
        if page.locator("#passer").is_visible():
            page.click("#passer")
            page.click("#lever")
        agir(page, hasard)
    capture(page, "toy-photos-partie")
    sans_debord(page)

    page.once("dialog", lambda d: d.accept())
    page.click("#quitter")
    page.once("dialog", lambda d: d.accept())
    page.click("#tout-retirer")
    expect(page.locator('#mes-images .apercu img[src^="data:"]')).to_have_count(0)
    expect(page.locator("#retirer-terrain")).to_be_hidden()
    page.click("#duo")
    expect(page.locator("#plateau.photo")).to_have_count(0)
    page.context.close()


def a_distance(chrome, autre, url, options_hote, options_invite, prefixe):
    etape(f"a distance ({prefixe}) : partie entiere, rechargements, action perdue, revanche")
    hasard = random.Random(4)
    hote = ouvrir(chrome, "hote", url, **options_hote)
    hote.select_option("#terrain", "nuages")
    invite = ouvrir(autre, "invite", creer(hote), script=COUPURE, **options_invite)
    pages = (hote, invite)
    relie(*pages)

    def numero(page):
        p = session(page, "toy-battle")["partie"]
        return (p["manche"], p["n"]) if "etat" in p else (p["recu"]["manche"], p["recu"]["n"])

    def ensemble():
        attendre(lambda: numero(hote) == numero(invite), invite)

    def au_trait():
        return next((p for p in pages if "a-moi" in (p.locator("#message").get_attribute("class") or "")), None)

    def jouer(coups):
        for _ in range(coups):
            ensemble()
            if fini(hote):
                return
            attendre(lambda: au_trait() is not None, hote)
            page = au_trait()
            avant = numero(page)
            agir(page, hasard)
            attendre(lambda: numero(page) != avant, page)

    ensemble()
    assert set(session(invite, "toy-battle")["partie"]) == {"mode", "recu", "attente"}, "l'invite en sait trop"
    jouer(10)
    for page in (invite, hote):
        page.reload()
        relie(*pages)
        jouer(4)

    etape("    une action de l'invite perdue en route est renvoyee a la reconnexion")
    while au_trait() is not invite:
        jouer(1)
    ensemble()
    avant = numero(hote)
    invite.evaluate("window.coupe = true")
    agir(invite, hasard)
    assert session(invite, "toy-battle")["partie"]["attente"], "aucune action en attente"
    invite.wait_for_timeout(500)
    assert numero(hote) == avant, "l'action n'a pas ete perdue"
    invite.evaluate("window.coupe = false")
    hote.reload()
    relie(*pages)
    attendre(lambda: numero(hote) == (avant[0], avant[1] + 1) == numero(invite), invite)
    assert session(invite, "toy-battle")["partie"]["attente"] is None

    etape("    l'hote disparait puis revient")
    lien = hote.url
    hote.goto("about:blank")
    message(invite, "Adversaire déconnecté")
    hote.goto(lien)
    relie(*pages)
    jouer(3)
    for nom, page in (("hote", hote), ("invite", invite)):
        capture(page, f"toy-{prefixe}-{nom}")
    jouer(400)
    resultats = {p.locator("#message").inner_text().split(" : ")[0] for p in pages}
    assert resultats == {"Victoire", "Défaite"}, resultats
    print("    ", hote.locator("#message").inner_text())

    invite.click("#rejouer")
    message(hote, "propose une revanche")
    hote.click("#rejouer")
    attendre(lambda: numero(invite) == (2, 0), invite)
    expect(hote.locator("#camp-mien")).to_contain_text("Rouge")  # les couleurs s'echangent
    expect(invite.locator("#camp-mien")).to_contain_text("Bleu")
    jouer(6)
    sans_debord(*pages)
    hote.once("dialog", lambda d: d.accept())
    hote.click("#quitter")
    message(invite, "a quitté la partie")
    for page in pages:
        page.context.close()


def main():
    racine = servir()
    url = racine + "toy-battle/"
    parties = sys.argv[1:] or ["accueil", "photos", "terrains-1", "terrains-2", "distance"]
    bureau = {"viewport": {"width": 1280, "height": 800}}
    with sync_playwright() as p:
        pixel, iphone = (dict(p.devices[d]) for d in ("Pixel 5", "iPhone 12"))
        chrome = p.chromium.launch(args=ARGS_CHROMIUM)
        if "accueil" in parties:
            accueil(chrome, racine)
        if "photos" in parties:
            photos(chrome, url, bureau)
        if "terrains-1" in parties:
            sur_place(chrome, url, TERRAINS[:4], bureau, "bureau")
        if "terrains-2" in parties:
            pixel.pop("default_browser_type")
            sur_place(chrome, url, TERRAINS[4:], pixel, "telephone")
        if "distance" in parties:
            a_distance(chrome, p.firefox.launch(firefox_user_prefs=PREFS_FIREFOX), url, bureau, bureau, "firefox")
        if "distance-webkit" in parties:
            iphone.pop("default_browser_type")
            a_distance(chrome, p.webkit.launch(), url, bureau, iphone, "iphone")
    bilan()


main()
