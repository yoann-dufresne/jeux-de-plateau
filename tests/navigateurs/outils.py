"""Outils communs aux essais dans de vrais navigateurs.

Lancer avec tests/lancer.sh (conteneur Playwright). Il faut Internet : la mise en relation
passe par le courtier public de PeerJS, comme en vrai.
"""

import functools
import http.server
import json
import os
import pathlib
import tempfile
import threading
import time

from playwright.sync_api import expect, sync_playwright  # noqa: F401 (reexportes)

RACINE = pathlib.Path(__file__).resolve().parent.parent.parent
CAPTURES = os.environ.get("CAPTURES")
DELAI = 45_000
expect.set_options(timeout=DELAI)
erreurs = []

# Dans un conteneur sans mDNS, les adresses locales masquees (.local) ne se resolvent pas.
PREFS_FIREFOX = {"media.peerconnection.ice.obfuscate_host_addresses": False}
ARGS_CHROMIUM = ["--disable-features=WebRtcHideLocalIpsWithMdns"]


class Silencieux(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def servir():
    """Sert le depot sous /jeux-de-plateau/, comme GitHub Pages."""
    dossier = tempfile.mkdtemp()
    os.symlink(RACINE, os.path.join(dossier, "jeux-de-plateau"))
    serveur = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Silencieux, directory=dossier))
    threading.Thread(target=serveur.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{serveur.server_port}/jeux-de-plateau/"


def etape(texte):
    print(f"- {texte}", flush=True)


def ouvrir(navigateur, nom, url, script=None, **options):
    """script : a executer dans la page avant les siens."""
    contexte = navigateur.new_context(**options)
    if script:
        contexte.add_init_script(script)
    page = contexte.new_page()
    page.on("pageerror", lambda e: erreurs.append(f"{nom} : {e}"))
    page.on("console", lambda m: m.type == "error" and erreurs.append(f"{nom} : {m.text}"))
    page.on("response", lambda r: r.status >= 400 and erreurs.append(f"{nom} : {r.status} {r.url}"))
    page.goto(url)
    return page


def message(page, texte):
    expect(page.locator("#message")).to_contain_text(texte)


def relie(*pages):
    for page in pages:
        expect(page.locator("#liaison")).to_have_text("Relié à l'adversaire")


def session(page, jeu):
    return json.loads(page.evaluate(f"sessionStorage.getItem('jeux-de-plateau/{jeu}')"))


def attendre(condition, page):
    # Pas de wait_for_function : la politique de securite de la page interdit eval.
    fin = time.time() + DELAI / 1000
    while not condition():
        assert time.time() < fin, "delai depasse : " + page.locator("#message").inner_text()
        page.wait_for_timeout(30)


def creer(page):
    page.click("#creer")
    message(page, "En attente d'un adversaire")
    return page.input_value("#lien")


def sans_debord(*pages):
    for page in pages:
        debord = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert debord <= 0, f"la page deborde de {debord} px"


def capture(page, nom):
    if not CAPTURES:
        return
    avant = len(erreurs)
    page.screenshot(path=f"{CAPTURES}/{nom}.png", full_page=True)
    # Pour photographier, Playwright injecte un style que la politique de la page refuse
    # (WebKit le signale en erreur) : on n'ignore que celui-la, et seulement ici.
    page.wait_for_timeout(200)
    erreurs[avant:] = [e for e in erreurs[avant:] if "Refused to apply a stylesheet" not in e]


def bilan():
    graves = [e for e in erreurs if "peer-unavailable" not in e and "Could not connect to peer" not in e]
    for e in graves:
        print("ERREUR CONSOLE :", e)
    if graves:
        raise SystemExit(1)
    print("Tout est bon.")
