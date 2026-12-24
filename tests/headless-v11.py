#!/usr/bin/env python3
"""Headless Playwright verification for Sogatira Sim 1v1 v1.1 (1440x900, Atlantic/Canary)."""
import os, threading, functools
from http.server import HTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright

ROOT = "/workspace/tug-of-war-sim"
SHOTS = "/workspace/tug-of-war-sim-shots"
os.makedirs(SHOTS, exist_ok=True)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_server():
    srv = HTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def check_common(page, label):
    hs = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert hs <= 0, f"hscroll on {label}: {hs}"


def main():
    srv, port = start_server()
    url = f"http://127.0.0.1:{port}/index.html"
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Atlantic/Canary")
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: errors.append(f"console.error: {m.text}") if m.type == "error" else None)
        page.goto(url, wait_until="networkidle")
        page.wait_for_timeout(300)
        assert "v1.1" in page.locator(".ver").inner_text(), "badge v1.1"
        check_common(page, "combat")

        # Roster
        page.click('button[data-view="setup"]')
        page.fill("#bulk-text", "\n".join([
            "1. Ismael Pons Ferrer · 39 años · 25,5 P · 1,81 m · 84 kg",
            "2. Alba Mendoza Ruiz · 28 años · 22,0 P · 1,68 m · 64 kg · F",
            "3. Héctor Morales Vega · 33 años · 27,4 P · 1,88 m · 102 kg",
            "4. Ligero Prueba Caída · 24 años · 20,9 P · 1,68 m · 62 kg",
            "5. Fuerte Prueba Ancla · 31 años · 31,9 P · 1,90 m · 115 kg",
        ]))
        page.click("#btn-bulk-add")
        page.wait_for_timeout(250)
        page.click("#btn-clear-roster")
        page.wait_for_timeout(200)
        assert "Alba" in page.locator("#roster-list").inner_text()
        page.fill("#bulk-text", "\n".join([
            "1. Ismael Pons Ferrer · 39 años · 25,5 P · 1,81 m · 84 kg",
            "3. Héctor Morales Vega · 33 años · 27,4 P · 1,88 m · 102 kg",
            "4. Ligero Prueba Caída · 24 años · 20,9 P · 1,68 m · 62 kg",
            "5. Fuerte Prueba Ancla · 31 años · 31,9 P · 1,90 m · 115 kg",
        ]))
        page.click("#btn-bulk-replace")
        page.wait_for_timeout(250)

        # ---- Countdown scheduler ----
        page.click('button[data-view="tourney"]')
        page.wait_for_timeout(300)
        assert page.locator("#btn-ppv-schedule").is_visible(), "scheduler button missing"
        assert page.locator("#btn-ppv-clear").is_visible(), "clear button missing"
        # Fresh state: no automatic +2h
        status0 = page.locator("#ppv-status").inner_text()
        print("initial status:", status0)

        conv = page.evaluate("""() => ({
            winter: new Date(window.TCountdown.madridToUtcTs('2027-01-15', '21:30')).toISOString(),
            summer: new Date(window.TCountdown.madridToUtcTs('2027-07-15', '21:30')).toISOString()
        })""")
        assert conv["winter"] == "2027-01-15T20:30:00.000Z", conv
        assert conv["summer"] == "2027-07-15T19:30:00.000Z", conv

        page.fill("#ppv-in-title", "VELADA PPV · NOCHE DE SOGATIRA CANARIA")
        page.fill("#ppv-in-date", "2027-01-15")
        page.fill("#ppv-in-time", "21:30")
        page.click("#btn-ppv-schedule")
        page.wait_for_timeout(300)
        cd = page.evaluate("window.__TOW_APP__.state.countdown")
        assert cd["scheduled"] is True
        assert cd["targetTs"] == 1800045000000, cd  # 2027-01-15 20:30 UTC
        assert "NOCHE DE SOGATIRA" in page.locator("#ppv-title-txt").inner_text()
        digits = page.locator("#ppv-status").inner_text()
        print("digits:", digits.replace("\n", " "))
        assert page.locator("#ppv-d").count() == 1
        d1 = page.locator("#ppv-s").inner_text()
        page.wait_for_timeout(1300)
        d2 = page.locator("#ppv-s").inner_text()
        assert d1 != d2, f"seconds should tick: {d1} {d2}"
        sub = page.locator("#ppv-sub-txt").inner_text()
        assert "21:30" in sub and "CET" in sub, sub

        # Persistence after reload
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(400)
        page.click('button[data-view="tourney"]')
        page.wait_for_timeout(300)
        cd2 = page.evaluate("window.__TOW_APP__.state.countdown")
        assert cd2["targetTs"] == 1800045000000 and cd2["scheduled"] is True, cd2
        assert page.locator("#ppv-in-date").input_value() == "2027-01-15"
        assert page.locator("#ppv-in-time").input_value() == "21:30"
        assert "NOCHE DE SOGATIRA" in page.locator("#ppv-in-title").input_value()
        check_common(page, "tourney")
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=f"{SHOTS}/v11-3-countdown-scheduler.png")

        # Export contains countdown
        exported = page.evaluate("window.TDb.exportAll()")
        assert exported["meta"]["countdown"]["targetTs"] == 1800045000000

        # Clear
        page.click("#btn-ppv-clear")
        page.wait_for_timeout(200)
        assert "Sin velada programada" in page.locator("#ppv-status").inner_text()
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(300)
        page.click('button[data-view="tourney"]')
        page.wait_for_timeout(200)
        assert "Sin velada programada" in page.locator("#ppv-status").inner_text(), "clear must persist"
        # restore schedule for nicer state
        page.fill("#ppv-in-date", "2027-01-15")
        page.fill("#ppv-in-time", "21:30")
        page.click("#btn-ppv-schedule")
        page.wait_for_timeout(200)

        # ---- Unequal combat: real fall in engine, reflected in SVG during live playback ----
        page.click('button[data-view="combat"]')
        page.wait_for_timeout(200)
        ids = page.evaluate("""() => {
            const ps = window.__TOW_APP__.state.profiles;
            return { lig: ps.find(p => p.name.includes('Ligero')).id, fue: ps.find(p => p.name.includes('Fuerte')).id };
        }""")
        page.select_option("#sel-a", ids["lig"])
        page.select_option("#sel-b", ids["fue"])
        page.select_option("#sel-bestof", "1")
        page.select_option("#sel-speed", "1")
        page.click("#btn-start-match")

        seen = {"stumbling": None, "fallen": None}
        for i in range(400):
            page.wait_for_timeout(60)
            info = page.evaluate("""() => {
                const am = window.__TOW_APP__.state.activeMatch;
                if (!am) return null;
                const fr = am.flatSteps[Math.max(0, am.ptr - 1)];
                return { committed: am.committed, pA: fr && fr.step.postureA, svgFall: !!document.querySelector('#arena-wrap [data-posture="fallen"]'),
                         svgStum: !!document.querySelector('#arena-wrap [data-posture="stumbling"]'),
                         label: document.querySelector('#arena-wrap .posture-label text') ? document.querySelector('#arena-wrap .posture-label text').textContent : '' };
            }""")
            if not info:
                continue
            if info["pA"] == "stumbling" and info["svgStum"] and seen["stumbling"] is None:
                seen["stumbling"] = info
                page.evaluate("window.scrollTo(0, 0)")
                page.screenshot(path=f"{SHOTS}/v11-2-stumbling.png")
            if info["pA"] == "fallen" and info["svgFall"] and seen["fallen"] is None:
                seen["fallen"] = info
                page.evaluate("window.scrollTo(0, 0)")
                page.screenshot(path=f"{SHOTS}/v11-1-fallen-drag.png")
            if info["committed"]:
                break
        print("seen:", seen)
        assert seen["stumbling"], "stumbling not observed live"
        assert seen["fallen"], "fallen not observed live"
        assert "ARRASTRADO" in seen["fallen"]["label"]
        page.wait_for_timeout(300)
        verdict = page.locator("#verdict-box").inner_text()
        assert "GANA" in verdict and "Caídas al suelo" in verdict, verdict
        log = page.locator("#live-log").inner_text()
        assert "CAE AL SUELO" in log, log
        falls = page.evaluate("window.__TOW_APP__.state.activeMatch.res.summary.fallsA")
        assert falls >= 1, falls
        check_common(page, "combat-after")

        for tab in ["medical", "career", "hof", "setup"]:
            page.click(f'button[data-view="{tab}"]')
            page.wait_for_timeout(150)
            check_common(page, tab)
        browser.close()
    srv.shutdown()
    assert not errors, f"JS errors: {errors}"
    print("V11 TESTS PASSED")


if __name__ == "__main__":
    main()
