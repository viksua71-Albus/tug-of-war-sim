#!/usr/bin/env python3
"""Headless Playwright verification for Sogatira Sim 1v1 v1.0 (1440x900, Atlantic/Canary)."""
import os
import threading
import functools
from http.server import HTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright

ROOT = "/workspace/tug-of-war-sim"
SHOTS = "/workspace/tug-of-war-sim-shots"
os.makedirs(SHOTS, exist_ok=True)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=ROOT)
    srv = HTTPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, port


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

        # 1. Check hscroll == 0 and starts empty on Combate
        hscroll = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert hscroll <= 0, f"Horizontal scroll detected: {hscroll}"
        assert page.locator("#view-combat").is_visible(), "Should open on Combate tab"
        assert page.locator("#combat-empty").is_visible(), "Should start with 0 pre-populated competitors"

        # 2. Bulk import + Alba protection test
        page.click('button[data-view="setup"]')
        sample_list = "\n".join([
            "1. Ismael Pons Ferrer · 39 años · 25,5 P · 1,81 m · 84 kg",
            "2. Alba Mendoza Ruiz · 28 años · 22,0 P · 1,68 m · 64 kg · F",
            "3. Héctor Morales Vega · 33 años · 27,4 P · 1,88 m · 102 kg",
            "4. Adrián Cortés Fuentes · 44 años · 24,9 M · 1,76 m · 82 kg",
            "5. Marcos Serrano Gil · 31 años · 26,1 P · 1,84 m · 93 kg",
            "6. Clara Navarro León · 26 años · 21,5 P · 1,72 m · 67 kg · F",
        ])
        page.fill("#bulk-text", sample_list)
        page.click("#btn-bulk-add")
        page.wait_for_timeout(250)
        assert page.locator("#roster-count").inner_text() == "6", "Expected 6 imported competitors"

        # Test Borrar todo respects 🔒 Alba
        page.click("#btn-clear-roster")
        page.wait_for_timeout(250)
        assert page.locator("#roster-count").inner_text() == "1", "Alba must survive Borrar todo"
        assert "Alba" in page.locator("#roster-list").inner_text(), "Alba must remain in roster"

        # Replace list (respects 🔒 Alba)
        page.fill("#bulk-text", sample_list)
        page.click("#btn-bulk-replace")
        page.wait_for_timeout(250)
        assert page.locator("#roster-count").inner_text() == "6", "Replace should keep Alba + 5 others = 6"

        # 3. Verify IndexedDB persistence across reload
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(300)
        count_after_reload = page.evaluate("window.__TOW_APP__.state.profiles.length")
        assert count_after_reload == 6, f"Expected 6 persisted profiles, got {count_after_reload}"

        # 4. Combate: test no-spoiler live playback + 100-duel lab + telemetry
        page.click('button[data-view="combat"]')
        page.wait_for_timeout(200)
        page.select_option("#sel-speed", "1")
        page.click("#btn-start-match")
        page.wait_for_timeout(350)
        verdict_mid = page.locator("#verdict-box").inner_text()
        assert "Duelo en curso" in verdict_mid and "GANA " not in verdict_mid, f"Spoiler detected mid-match: {verdict_mid}"

        page.click("#btn-skip-match")
        page.wait_for_timeout(300)
        verdict_end = page.locator("#verdict-box").inner_text()
        assert "GANA " in verdict_end, f"Expected final verdict after skip: {verdict_end}"

        # Run 100-duel Lab
        page.click("#btn-run-lab")
        page.wait_for_timeout(300)
        assert "victorias" in page.locator("#lab-output").inner_text(), "Lab output missing"

        # 5. Capture the 3 visual arena states cleanly
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(150)
        # Shot 1: Center (0.0 m)
        page.evaluate("""() => {
            const st = window.__TOW_APP__.state;
            const pA = st.profiles.find(p => p.name.includes('Ismael')) || st.profiles[0];
            const pB = st.profiles.find(p => p.name.includes('Héctor')) || st.profiles[1];
            window.__TOW_APP__.renderArenaPreview({
                profA: pA, profB: pB, pos: 0.0, fA: 118, fB: 116,
                leanA: -17, leanB: 17, tacA: 'grind', tacB: 'grind', surface: 'grass', winner: null,
                fatA: { grip: 88, quads: 86, back: 90 }, fatB: { grip: 87, quads: 89, back: 88 },
                history: [
                    { t: 0, pos: 0, fA: 90, fB: 92 }, { t: 2, pos: -0.15, fA: 112, fB: 108 },
                    { t: 4, pos: 0.12, fA: 109, fB: 115 }, { t: 6, pos: 0.0, fA: 118, fB: 116 }
                ]
            });
        }""")
        page.wait_for_timeout(150)
        page.screenshot(path=f"{SHOTS}/v10-1-center.png")

        # Shot 2: Red pulling at -2.5 m
        page.evaluate("""() => {
            const st = window.__TOW_APP__.state;
            const pA = st.profiles.find(p => p.name.includes('Ismael')) || st.profiles[0];
            const pB = st.profiles.find(p => p.name.includes('Héctor')) || st.profiles[1];
            window.__TOW_APP__.renderArenaPreview({
                profA: pA, profB: pB, pos: -2.50, fA: 142, fB: 98,
                leanA: -26, leanB: -4, tacA: 'surge', tacB: 'anchor', surface: 'grass', winner: null,
                fatA: { grip: 68, quads: 64, back: 72 }, fatB: { grip: 44, quads: 39, back: 51 },
                history: [
                    { t: 0, pos: 0, fA: 95, fB: 94 }, { t: 3, pos: -0.6, fA: 124, fB: 112 },
                    { t: 6, pos: -1.4, fA: 136, fB: 106 }, { t: 9, pos: -2.5, fA: 142, fB: 98 }
                ]
            });
        }""")
        page.wait_for_timeout(150)
        page.screenshot(path=f"{SHOTS}/v10-2-red-pulling.png")

        # Shot 3: Blue win at +4.0 m
        page.evaluate("""() => {
            const st = window.__TOW_APP__.state;
            const pA = st.profiles.find(p => p.name.includes('Ismael')) || st.profiles[0];
            const pB = st.profiles.find(p => p.name.includes('Héctor')) || st.profiles[1];
            window.__TOW_APP__.renderArenaPreview({
                profA: pA, profB: pB, pos: 4.00, fA: 72, fB: 148,
                leanA: 8, leanB: 28, tacA: 'anchor', tacB: 'surge', surface: 'indoor', winner: 1,
                fatA: { grip: 22, quads: 18, back: 31 }, fatB: { grip: 61, quads: 58, back: 66 },
                history: [
                    { t: 0, pos: 0, fA: 105, fB: 108 }, { t: 4, pos: 1.1, fA: 102, fB: 126 },
                    { t: 8, pos: 2.6, fA: 88, fB: 139 }, { t: 12, pos: 4.0, fA: 72, fB: 148 }
                ]
            });
        }""")
        page.wait_for_timeout(150)
        page.screenshot(path=f"{SHOTS}/v10-3-blue-win.png")

        # 6. Tournament tab: create Double Elimination bracket & capture screenshot
        page.click('button[data-view="tourney"]')
        page.wait_for_timeout(200)
        page.click("#btn-create-tourney")
        page.wait_for_timeout(250)
        assert page.locator("#tourney-active").is_visible(), "Tournament bracket should be visible"
        page.screenshot(path=f"{SHOTS}/v10-4-tournament.png")

        # Also simulate whole tournament and verify HoF + Medical tabs have 0 errors
        page.click("#btn-t-sim-all")
        page.wait_for_timeout(400)
        assert "Campeón" in page.locator("#tourney-podium").inner_text(), "Podium should show champion"

        for tab in ["medical", "career", "hof"]:
            page.click(f'button[data-view="{tab}"]')
            page.wait_for_timeout(150)
            hs = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            assert hs <= 0, f"hscroll on {tab}: {hs}"

        browser.close()

    srv.shutdown()
    assert len(errors) == 0, f"JS/Console errors found: {errors}"
    print("ALL TESTS PASSED: 0 JS errors, hscroll: 0, 4 screenshots saved.")


if __name__ == "__main__":
    main()
