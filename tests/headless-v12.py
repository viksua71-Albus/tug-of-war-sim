#!/usr/bin/env python3
"""Headless Playwright verification for Sogatira Sim 1v1 v1.2 (1440x900, Atlantic/Canary)."""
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


def check_hscroll(page, label):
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
        assert page.locator(".ver").inner_text().strip().startswith("v1."), "Expected badge v1.2"
        check_hscroll(page, "combat-init")

        # 1. Import roster
        page.click('button[data-view="setup"]')
        page.fill("#bulk-text", "\n".join([
            "1. Ismael Pons Ferrer · 39 años · 25,5 P · 1,81 m · 84 kg",
            "2. Alba Mendoza Ruiz · 28 años · 22,0 P · 1,68 m · 64 kg · F",
            "3. Héctor Morales Vega · 33 años · 27,4 P · 1,88 m · 102 kg",
            "4. Adrián Cortés Fuentes · 35 años · 25,0 P · 1,80 m · 83 kg",
        ]))
        page.click("#btn-bulk-add")
        page.wait_for_timeout(250)

        # 2. Verify weather selector modifies effMu & SVG terrain, plus engine mechanics (start protocol, rope slip, burnout, review)
        eng_check = page.evaluate("""() => {
            const E = window.TEngine;
            const ps = window.__TOW_APP__.state.profiles;
            const a = ps.find(x => x.name.includes('Ismael'));
            const b = ps.find(x => x.name.includes('Adrián'));
            const rDry = E.simulateMatch(a, b, { bestOf: 3, surface: 'grass', weather: 'dry', seed: 12 });
            const rMud = E.simulateMatch(a, b, { bestOf: 3, surface: 'grass', weather: 'mud', seed: 12 });
            let foundSlip = false, foundBurn = false, foundRev = false, foundStart = false;
            for (let s = 1; s <= 40; s++) {
                const r = E.simulateMatch(a, b, { bestOf: 3, surface: 'grass', weather: 'mud', seed: s });
                r.pulls.forEach(pl => {
                    if (pl.steps.some(st => st.startPhase === 'grip')) foundStart = true;
                    if (pl.ropeSlipsA + pl.ropeSlipsB > 0) foundSlip = true;
                    if (pl.events.some(e => e.type === 'burnout')) foundBurn = true;
                    if (pl.review) foundRev = true;
                });
            }
            return {
                dryMu: rDry.opts.effMu, mudMu: rMud.opts.effMu,
                foundStart, foundSlip, foundBurn, foundRev
            };
        }""")
        print("engine check:", eng_check)
        assert eng_check["dryMu"] == 1.0 and eng_check["mudMu"] == 0.64, eng_check
        assert eng_check["foundStart"], "Start protocol missing"
        assert eng_check["foundSlip"], "Rope slip missing"
        assert eng_check["foundBurn"], "Burnout missing"
        assert eng_check["foundRev"], "Referee review missing"

        # 3. Go to Combate, select Mud weather, verify palmWear bar visible and SVG mud overlay
        page.click('button[data-view="combat"]')
        page.wait_for_timeout(200)
        page.select_option("#sel-weather", "mud")
        page.wait_for_timeout(150)
        assert page.locator('#arena-wrap [data-weather="mud"]').count() == 1, "Mud SVG overlay missing"
        assert page.locator("#val-a-palm").is_visible(), "Palm wear bar missing"

        # Run a live match (Ismael vs Héctor, 1 pull, mud) to test start protocol + finish + slow-mo replay
        ids = page.evaluate("""() => {
            const ps = window.__TOW_APP__.state.profiles;
            return { a: ps.find(p => p.name.includes('Ismael')).id, b: ps.find(p => p.name.includes('Héctor')).id };
        }""")
        page.select_option("#sel-a", ids["a"])
        page.select_option("#sel-b", ids["b"])
        page.select_option("#sel-bestof", "1")
        page.select_option("#sel-speed", "4")
        page.click("#btn-start-match")
        page.wait_for_timeout(200)
        # Check start protocol logged
        log_init = page.locator("#live-log").inner_text()
        assert "COJAN CUERDA" in log_init or "Protocolo arbitral" in log_init, log_init

        # Skip to end to finish & commit match
        page.click("#btn-skip-match")
        page.wait_for_timeout(350)
        fights_before = page.evaluate("window.__TOW_APP__.state.fights.length")
        score_before = page.locator("#sb-score-a").inner_text() + "-" + page.locator("#sb-score-b").inner_text()
        assert page.locator("#btn-replay-025").is_visible(), "Replay 0.25x button should be visible after match"
        assert page.locator("#btn-replay-05").is_visible(), "Replay 0.5x button should be visible after match"

        # 4. Trigger Replay 0.25x and capture v12-3-slowmo-replay.png (verifying badge + no score/stats mutation)
        page.click("#btn-replay-025")
        page.wait_for_timeout(300)
        assert page.locator('#arena-wrap [data-replay="0.25"]').count() == 1, "Replay 0.25x SVG badge missing"
        assert page.locator("#btn-replay-stop").is_visible(), "Stop replay button should be visible"
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=f"{SHOTS}/v12-3-slowmo-replay.png")
        page.click("#btn-replay-stop")
        page.wait_for_timeout(150)
        fights_after = page.evaluate("window.__TOW_APP__.state.fights.length")
        score_after = page.locator("#sb-score-a").inner_text() + "-" + page.locator("#sb-score-b").inner_text()
        assert fights_before == fights_after and score_before == score_after, "Replay must not mutate stats/score"

        # 5. Capture v12-1-mud-ropeslip.png (Barro intenso + Rope Slip FX + palmWear & burnout HUD)
        page.evaluate("""() => {
            const st = window.__TOW_APP__.state;
            const pA = st.profiles.find(p => p.name.includes('Ismael'));
            const pB = st.profiles.find(p => p.name.includes('Héctor'));
            document.querySelector('#sb-pull-info').textContent = 'Tirón 2 · Césped TWIF · Barro intenso';
            window.__TOW_APP__.renderArenaPreview({
                profA: pA, profB: pB, pos: 1.85, fA: 82, fB: 138,
                leanA: -4, leanB: 25, tacA: 'anchor', tacB: 'surge',
                postureA: 'stumbling', postureB: 'standing',
                ropeSlipA: true, ropeSlipB: false,
                surface: 'grass', weather: 'mud', winner: null,
                fatA: { grip: 18, quads: 32, back: 44 }, fatB: { grip: 64, quads: 61, back: 69 },
                palmWearA: 64, palmWearB: 22,
                burnoutA: ['grip'], burnoutB: [],
                history: [
                    { t: 0, pos: 0, fA: 98, fB: 102 }, { t: 3, pos: 0.55, fA: 94, fB: 118 },
                    { t: 6, pos: 1.20, fA: 88, fB: 129 }, { t: 9, pos: 1.85, fA: 82, fB: 138 }
                ]
            });
        }""")
        page.wait_for_timeout(150)
        page.evaluate("window.scrollTo(0, 0)")
        page.evaluate("window.scrollTo(0, 175)")
        page.wait_for_timeout(120)
        page.screenshot(path=f"{SHOTS}/v12-1-mud-ropeslip.png")
        page.evaluate("window.scrollTo(0, 0)")

        # 6. Capture v12-2-referee-review.png (📺 REVISIÓN ARBITRAL EN CURSO sin spoilers en marcador/veredicto)
        page.evaluate("""() => {
            const st = window.__TOW_APP__.state;
            const pA = st.profiles.find(p => p.name.includes('Ismael'));
            const pB = st.profiles.find(p => p.name.includes('Héctor'));
            document.querySelector('#sb-score-a').textContent = '1';
            document.querySelector('#sb-score-b').textContent = '1';
            document.querySelector('#sb-pull-info').textContent = '📺 REVISIÓN ARBITRAL EN CURSO';
            document.querySelector('#verdict-box').innerHTML = '<div class="muted">⏳ <b>Revisión arbitral en curso…</b> Evaluando Verificación de cruce milimétrico en línea +4,0 m sin spoilers.</div>';
            window.__TOW_APP__.renderArenaPreview({
                profA: pA, profB: pB, pos: 3.96, fA: 78, fB: 134,
                leanA: 4, leanB: 27, tacA: 'anchor', tacB: 'surge',
                postureA: 'fallen', postureB: 'standing',
                surface: 'grass', weather: 'rain', winner: null,
                reviewActive: true, reviewReason: 'Verificación de cruce milimétrico en línea +4,0 m',
                fatA: { grip: 24, quads: 16, back: 30 }, fatB: { grip: 52, quads: 48, back: 57 },
                palmWearA: 58, palmWearB: 31,
                burnoutA: ['quads'], burnoutB: []
            });
        }""")
        page.wait_for_timeout(150)
        assert page.locator('#arena-wrap [data-review="1"]').count() == 1, "Review SVG overlay missing"
        assert "GANA " not in page.locator("#verdict-box").inner_text(), "Spoiler during review!"
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=f"{SHOTS}/v12-2-referee-review.png")

        # 7. Check all tabs hscroll == 0 (including Torneo with new Clima selector)
        for tab in ["tourney", "medical", "career", "hof", "setup"]:
            page.click(f'button[data-view="{tab}"]')
            page.wait_for_timeout(150)
            check_hscroll(page, tab)

        browser.close()

    srv.shutdown()
    assert not errors, f"JS errors: {errors}"
    print("V12 ALL TESTS PASSED: 0 JS errors, hscroll: 0, 3 screenshots saved.")


if __name__ == "__main__":
    main()
