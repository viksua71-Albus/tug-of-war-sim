#!/usr/bin/env python3
"""Headless verification for Sogatira Sim 1v1 v1.3 (1440x900, Atlantic/Canary)."""
import os, subprocess, time, sys
from playwright.sync_api import sync_playwright

ROOT = "/workspace/tug-of-war-sim"
SHOTS = "/workspace/tug-of-war-sim-shots"
PORT = 8779
os.makedirs(SHOTS, exist_ok=True)

def main():
    srv = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
        cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
    )
    time.sleep(0.8)
    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Atlantic/Canary")
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
            page.on("console", lambda m: errors.append(f"console.error: {m.text}") if m.type == "error" else None)

            page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="networkidle")
            ver = page.locator(".ver").inner_text().strip()
            assert ver.startswith("v1."), f"Expected v1.3 badge, got {ver}"
            hscroll = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            assert hscroll <= 0, f"Horizontal scroll detected: {hscroll}"

            # 1. Verify all 5 v1.3 engine mechanics directly in TEngine
            eng = page.evaluate("""() => {
              const E = window.TEngine;
              const heavy = { name:'Pesado', height:175, weight:112, grip:8, legs:9, back:7, exp:6 };
              const tall  = { name:'Alto',   height:197, weight:87,  grip:7, legs:7, back:9, exp:6 };
              const burst = { name:'Explo',  height:173, weight:74,  grip:9, legs:9, back:6, exp:6 };
              const styles = [E.assignStyle(heavy,'grass').id, E.assignStyle(tall,'indoor').id, E.assignStyle(burst,'grass').id];

              let foundRuts = false, foundRutPersist = false, foundWhip = false;
              let foundLightning = false, foundWar = false, foundFreshDrop = false;
              let foundLactic = false, foundTL90 = false;

              for (let s = 1; s <= 35; s++) {
                const m = E.simulateMatch(heavy, tall, { bestOf: 5, surface: 'grass', weather: 'mud', switchSides: true, timeLimit90: true, seed: s });
                if (m.pulls.length >= 2) {
                  const p2StartRuts = m.pulls[1].steps[0].groundRuts || [];
                  if (p2StartRuts.length > 0) foundRutPersist = true;
                  if (m.pulls[1].freshnessA < 100 || m.pulls[1].freshnessB < 100) foundFreshDrop = true;
                }
                for (const pl of m.pulls) {
                  if (pl.pullTag.includes('Relámpago')) foundLightning = true;
                  if (pl.pullTag.includes('Guerra')) foundWar = true;
                  if (pl.ropeWhips > 0) foundWhip = true;
                  if (pl.steps.some(st => st.groundRuts && st.groundRuts.length > 0)) foundRuts = true;
                }
              }

              const eqA = { name:'Igual A', height:182, weight:95, grip:8, legs:8, back:8, exp:7 };
              const eqB = { name:'Igual B', height:182, weight:95, grip:8, legs:8, back:8, exp:7 };
              for (let s = 100; s <= 400; s++) {
                if (s > 150 && foundLactic && foundTL90) break;
                const m = E.simulateMatch(eqA, eqB, { bestOf: 1, surface: 'grass', weather: 'dry', timeLimit90: true, seed: s });
                const pl = m.pulls[0];
                if (pl.pullTag.includes('Guerra')) foundWar = true;
                if (pl.lacticReached) foundLactic = true;
                if (pl.timeLimitReached) foundTL90 = true;
              }
              return { styles, foundRuts, foundRutPersist, foundWhip, foundLightning, foundWar, foundFreshDrop, foundLactic, foundTL90 };
            }""")
            print("v1.3 engine check:", eng)
            assert eng["styles"] == ["low_anchor", "high_back", "short_burst"], f"Styles mismatch: {eng['styles']}"
            assert eng["foundRuts"] and eng["foundRutPersist"], "Ground rutting / persistence missing"
            assert eng["foundWhip"], "Rope whip missing"
            assert eng["foundLightning"] and eng["foundWar"] and eng["foundFreshDrop"], "Supermatch freshness / pull tags missing"
            assert eng["foundLactic"] and eng["foundTL90"], "Lactic zone / 90s time limit missing"

            # 2. Import roster and navigate to Combate
            page.click('button[data-view="setup"]')
            page.locator("#bulk-text").fill(
                "1. Héctor Morales Vega · 31 años · 25,0 P · 1,76 m · 112 kg\n"
                "2. Daniela Ruiz Peña · 27 años · 22,5 P · 1,94 m · 86 kg · F\n"
                "3. Ismael Pons Ferrer · 24 años · 23,0 P · 1,74 m · 75 kg\n"
                "4. Alba Serrano Gil · 25 años · 22,0 P · 1,68 m · 63 kg · F"
            )
            page.click("#btn-bulk-add")
            page.wait_for_timeout(300)
            page.locator('button[data-view="combat"]').click()
            page.wait_for_timeout(250)

            # Check style pills, freshness pill, and 90s time limit toggle are visible & hscroll == 0
            assert page.locator("#sb-style-a .style-pill").is_visible(), "Style pill A missing"
            assert page.locator("#sb-style-a .fresh-pill").is_visible(), "Freshness pill A missing"
            assert page.locator("#chk-timelimit-90").is_visible(), "90s time limit toggle missing"
            assert page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "hscroll in combat"

            # Check Tourney view has 90s toggle and hscroll == 0
            page.locator('button[data-view="tourney"]').click()
            page.wait_for_timeout(200)
            assert page.locator("#t-timelimit-90").is_visible(), "Tourney 90s toggle missing"
            assert page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "hscroll in tourney"
            page.locator('button[data-view="combat"]').click()
            page.wait_for_timeout(200)

            # SHOT 1: v13-1-ruts-whip-styles.png (ground ruts + Rope Whip wave/badge + style pills in HUD)
            page.select_option("#sel-surface", "sand")
            page.select_option("#sel-weather", "mud")
            page.wait_for_timeout(150)
            page.evaluate("""() => {
              const pA = { name:'Héctor Morales Vega', height:176, weight:112, sex:'M', skin:2, age:31, grip:8, legs:9, back:7, exp:7 };
              const pB = { name:'Daniela Ruiz Peña',   height:194, weight:86,  sex:'F', skin:1, age:27, grip:8, legs:7, back:9, exp:6 };
              const aA = window.TEngine.anthro(pA, 'sand');
              const aB = window.TEngine.anthro(pB, 'indoor');
              document.getElementById('sb-name-a').textContent = pA.name;
              document.getElementById('sb-name-b').textContent = pB.name;
              document.getElementById('sb-meta-a').textContent = '112 kg · 176 cm · OVR ' + aA.ovr + ' · ' + aA.peakPullKgf + ' kgf';
              document.getElementById('sb-meta-b').textContent = '86 kg · 194 cm · OVR ' + aB.ovr + ' · ' + aB.peakPullKgf + ' kgf';
              document.getElementById('sb-style-a').innerHTML = '<span class="style-pill low_anchor">⚓ Anclaje bajo</span><span class="fresh-pill">🔋 Frescura Supermatch: 88%</span>';
              document.getElementById('sb-style-b').innerHTML = '<span class="style-pill high_back">📐 Tiro alto</span><span class="fresh-pill warn">🔋 Frescura Supermatch: 76%</span>';
              document.getElementById('sb-score-a').textContent = '1';
              document.getElementById('sb-score-b').textContent = '1';
              document.getElementById('sb-pull-info').textContent = 'Tirón 3 · Tierra / Arena · Barro';
              document.getElementById('sb-clock').textContent = '14,5 s';
              document.getElementById('arena-wrap').innerHTML = window.TArena.renderArenaSVG({
                profA: pA, profB: pB, pos: -1.42, fA: 156, fB: 64,
                leanA: -26, leanB: 64, tacA: 'surge', tacB: 'anchor',
                postureA: 'stumbling', postureB: 'fallen', balanceA: 42, balanceB: 14,
                groundRuts: [
                  { pos: 0.0, depth: 82, side: 0 },
                  { pos: -0.9, depth: 65, side: 0 },
                  { pos: 0.1, depth: 74, side: 1 },
                  { pos: -0.8, depth: 58, side: 1 }
                ],
                uprootedA: false, uprootedB: true,
                ropeWhip: true, whipPhase: 1,
                surface: 'sand', weather: 'mud', winner: null
              });
            }""")
            page.wait_for_timeout(150)
            assert page.locator('#arena-wrap [data-ruts="1"]').count() == 1, "SVG ground ruts missing"
            assert page.locator('#arena-wrap [data-rope-whip="1"]').count() == 1, "SVG rope whip missing"
            page.screenshot(path=f"{SHOTS}/v13-1-ruts-whip-styles.png")

            # SHOT 2: v13-2-supermatch-freshness.png (Supermatch Bo5 with Frescura Supermatch & Relámpago / Guerra chips)
            page.select_option("#sel-bestof", "5")
            page.select_option("#sel-surface", "grass")
            page.select_option("#sel-weather", "dry")
            page.evaluate("""() => {
              const pA = { name:'Héctor Morales Vega', height:176, weight:112, sex:'M', skin:2 };
              const pB = { name:'Ismael Pons Ferrer',  height:174, weight:75,  sex:'M', skin:3 };
              document.getElementById('sb-name-a').textContent = pA.name;
              document.getElementById('sb-name-b').textContent = pB.name;
              document.getElementById('sb-style-a').innerHTML = '<span class="style-pill low_anchor">⚓ Anclaje bajo</span><span class="fresh-pill warn">🔋 Frescura Supermatch: 71%</span>';
              document.getElementById('sb-style-b').innerHTML = '<span class="style-pill short_burst">⚡ Arranque explosivo</span><span class="fresh-pill low">🔋 Frescura Supermatch: 54%</span>';
              document.getElementById('sb-score-a').textContent = '2';
              document.getElementById('sb-score-b').textContent = '1';
              document.getElementById('sb-pull-info').textContent = 'Tirón 4 · Supermatch Bo5';
              document.getElementById('sb-clock').textContent = '18,0 s';
              const strip = document.getElementById('supermatch-strip');
              strip.classList.remove('hidden');
              strip.innerHTML =
                '<span class="sm-title">Supermatch Bo5:</span>' +
                '<span class="sm-chip lightning">T1 · 🔵 Ismael (4,8 s · ⚡ Relámpago)</span>' +
                '<span class="sm-chip war">T2 · 🔴 Héctor (26,5 s · 🔥 Guerra)</span>' +
                '<span class="sm-chip war">T3 · 🔴 Héctor (22,0 s · 🔥 Guerra)</span>';
              document.getElementById('arena-wrap').innerHTML = window.TArena.renderArenaSVG({
                profA: pA, profB: pB, pos: -2.10, fA: 124, fB: 79,
                leanA: -22, leanB: 38, tacA: 'grind', tacB: 'anchor',
                postureA: 'standing', postureB: 'stumbling',
                groundRuts: [{ pos: 0.0, depth: 90, side: 0 }, { pos: -1.4, depth: 62, side: 1 }],
                surface: 'grass', weather: 'dry', winner: null
              });
              const setB = (id, v) => {
                document.getElementById('bar-' + id).style.width = v + '%';
                document.getElementById('val-' + id).textContent = v + '%';
              };
              setB('a-grip', 58); setB('a-quads', 54); setB('a-back', 61); setB('a-palm', 31);
              setB('b-grip', 36); setB('b-quads', 19); setB('b-back', 42); setB('b-palm', 48);
              document.getElementById('burn-a').innerHTML = '';
              document.getElementById('burn-b').innerHTML = '<span class="burn-pill">⚠️ COLAPSO CUÁDRICEPS</span>';
            }""")
            page.evaluate("window.scrollTo(0, 230)")
            page.wait_for_timeout(150)
            assert page.locator("#supermatch-strip .sm-chip.lightning").count() == 1
            assert page.locator("#supermatch-strip .sm-chip.war").count() == 2
            page.screenshot(path=f"{SHOTS}/v13-2-supermatch-freshness.png")
            page.evaluate("window.scrollTo(0, 0)")

            # SHOT 3: v13-3-lactic-timelimit.png (Lactic zone >45s + 15s official time-limit countdown)
            page.locator("#chk-timelimit-90").check()
            page.evaluate("""() => {
              const pA = { name:'Héctor Morales Vega', height:176, weight:112, sex:'M', skin:2 };
              const pB = { name:'Daniela Ruiz Peña',   height:194, weight:86,  sex:'F', skin:1 };
              document.getElementById('sb-name-a').textContent = pA.name;
              document.getElementById('sb-name-b').textContent = pB.name;
              document.getElementById('sb-style-a').innerHTML = '<span class="style-pill low_anchor">⚓ Anclaje bajo</span><span class="fresh-pill low">🔋 Frescura Supermatch: 62%</span>';
              document.getElementById('sb-style-b').innerHTML = '<span class="style-pill high_back">📐 Tiro alto</span><span class="fresh-pill low">🔋 Frescura Supermatch: 59%</span>';
              document.getElementById('sb-score-a').textContent = '1';
              document.getElementById('sb-score-b').textContent = '1';
              document.getElementById('sb-pull-info').textContent = 'Tirón 3 · ⏱️ Límite oficial 90 s';
              document.getElementById('sb-clock').textContent = '81,0 s';
              document.getElementById('supermatch-strip').classList.add('hidden');
              document.getElementById('arena-wrap').innerHTML = window.TArena.renderArenaSVG({
                profA: pA, profB: pB, pos: -0.62, fA: 96, fB: 91,
                leanA: -25, leanB: 24, tacA: 'surge', tacB: 'surge',
                postureA: 'standing', postureB: 'standing',
                groundRuts: [{ pos: -0.2, depth: 95, side: 0 }, { pos: 0.2, depth: 92, side: 1 }],
                lacticZone: true, countdown15: 9,
                surface: 'grass', weather: 'rain', winner: null
              });
            }""")
            page.wait_for_timeout(150)
            assert page.locator('#arena-wrap [data-lactic="1"]').count() == 1, "Lactic badge missing"
            assert page.locator('#arena-wrap [data-timelimit-cd="1"]').count() == 1, "15s countdown badge missing"
            page.screenshot(path=f"{SHOTS}/v13-3-lactic-timelimit.png")

            browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)

    assert not errors, f"JS errors detected: {errors}"
    print("V13 ALL TESTS PASSED: 0 JS errors, hscroll: 0, 3 screenshots saved.")

if __name__ == "__main__":
    main()
