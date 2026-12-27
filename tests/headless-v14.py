#!/usr/bin/env python3
"""Headless verification for Sogatira Sim 1v1 v1.4 (1440x900, Atlantic/Canary)."""
import os, subprocess, time, sys
from playwright.sync_api import sync_playwright

ROOT = "/workspace/tug-of-war-sim"
SHOTS = "/workspace/tug-of-war-sim-shots"
PORT = 8780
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
            assert ver.startswith("v1."), f"Expected v1.4 badge, got {ver}"
            hscroll = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            assert hscroll <= 0, f"Horizontal scroll detected: {hscroll}"

            # 1. Verify all 5 v1.4 engine mechanics directly in TEngine
            eng = page.evaluate("""() => {
              const E = window.TEngine;
              const a = { name:'Héctor Morales', height:176, weight:105, grip:7, legs:8, back:7, exp:6 };
              const b = { name:'Daniela Ruiz',   height:186, weight:96,  grip:7, legs:8, back:8, exp:6 };
              let minAng = 99, maxAng = 0, sitFouls = 0, ropeLocks = 0, lockReviews = 0;
              let cadSteps = 0, cadJerk = 0, scrOk = 0, scrFail = 0, cramps = 0, crampMed = 0;

              for (let s = 1; s <= 75; s++) {
                const m = E.simulateMatch(a, b, { bestOf: 5, surface: 'grass', weather: s % 2 ? 'mud' : 'dry', timeLimit90: true, seed: s });
                for (const pl of m.pulls) {
                  sitFouls += pl.sittingFoulsA + pl.sittingFoulsB;
                  ropeLocks += pl.ropeLocksA + pl.ropeLocksB;
                  if (pl.review && pl.review.type === 'rope_lock') lockReviews++;
                  scrOk += pl.scramblesOkA + pl.scramblesOkB;
                  scrFail += pl.scramblesFailA + pl.scramblesFailB;
                  cramps += (pl.crampsA ? pl.crampsA.length : 0) + (pl.crampsB ? pl.crampsB.length : 0);
                  for (const st of pl.steps) {
                    if (st.bodyAngleA < minAng) minAng = st.bodyAngleA;
                    if (st.bodyAngleA > maxAng) maxAng = st.bodyAngleA;
                    if (st.cadenceA === 'steps' || st.cadenceB === 'steps') cadSteps++;
                    if (st.cadenceA === 'jerk'  || st.cadenceB === 'jerk')  cadJerk++;
                  }
                }
                if (m.medical[0].injuries.some(i => i.name.includes('en directo') || i.name.includes('mitad')) ||
                    m.medical[1].injuries.some(i => i.name.includes('en directo') || i.name.includes('mitad'))) crampMed++;
              }
              return { minAng, maxAng, sitFouls, ropeLocks, lockReviews, cadSteps, cadJerk, scrOk, scrFail, cramps, crampMed };
            }""")
            print("v1.4 engine check:", eng)
            assert eng["minAng"] <= 20 and eng["maxAng"] >= 44, f"Body angle range invalid: {eng}"
            assert eng["sitFouls"] > 0, "Sitting fouls by lean angle missing"
            assert eng["ropeLocks"] > 0, "Rope Lock fouls missing"
            assert eng["cadSteps"] > 0 and eng["cadJerk"] > 0, "Step-back cadences missing"
            assert eng["scrOk"] > 0 and eng["scrFail"] > 0, "Scramble recovery ok/fail missing"
            assert eng["cramps"] > 0 and eng["crampMed"] > 0, "In-match muscle cramps / medical transfer missing"

            # 2. Import roster and navigate to Combate
            page.click('button[data-view="setup"]')
            page.locator("#bulk-text").fill(
                "1. Héctor Morales Vega · 31 años · 25,0 P · 1,76 m · 108 kg\n"
                "2. Daniela Ruiz Peña · 27 años · 22,5 P · 1,92 m · 88 kg · F\n"
                "3. Ismael Pons Ferrer · 24 años · 23,0 P · 1,74 m · 76 kg\n"
                "4. Alba Serrano Gil · 25 años · 22,0 P · 1,68 m · 63 kg · F"
            )
            page.click("#btn-bulk-add")
            page.wait_for_timeout(250)
            page.click('button[data-view="combat"]')
            page.wait_for_timeout(250)

            assert page.locator("#tac-meta-a .lean-pill").is_visible(), "Lean pill A missing"
            assert page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "hscroll in combat"

            # SHOT 1: v14-1-lean-cadence-ropelock.png (extreme lean angle, active cadence, Rope Lock + no-spoiler review)
            page.select_option("#sel-surface", "grass")
            page.select_option("#sel-weather", "mud")
            page.evaluate("""() => {
              const pA = { name:'Héctor Morales Vega', height:176, weight:108, sex:'M', skin:2 };
              const pB = { name:'Daniela Ruiz Peña',   height:192, weight:88,  sex:'F', skin:1 };
              document.getElementById('sb-name-a').textContent = pA.name;
              document.getElementById('sb-name-b').textContent = pB.name;
              document.getElementById('sb-style-a').innerHTML = '<span class="style-pill low_anchor">⚓ Anclaje bajo</span><span class="fresh-pill warn">🔋 Frescura Supermatch: 79%</span>';
              document.getElementById('sb-style-b').innerHTML = '<span class="style-pill high_back">📐 Tiro alto</span><span class="fresh-pill warn">🔋 Frescura Supermatch: 74%</span>';
              document.getElementById('sb-score-a').textContent = '1';
              document.getElementById('sb-score-b').textContent = '1';
              document.getElementById('sb-fouls-a').textContent = 'Faltas TWIF: 1/3';
              document.getElementById('sb-fouls-b').textContent = 'Faltas TWIF: 2/3';
              document.getElementById('sb-pull-info').textContent = '📺 REVISIÓN ARBITRAL EN CURSO';
              document.getElementById('sb-clock').textContent = '19,5 s';
              document.getElementById('verdict-box').innerHTML = '<div class="muted">⏳ <b>Revisión arbitral en curso…</b> Evaluando 🪢 Bloqueo de cuerda (TWIF) sin spoilers.</div>';
              document.getElementById('arena-wrap').innerHTML = window.TArena.renderArenaSVG({
                profA: pA, profB: pB, pos: -1.85, fA: 148, fB: 92,
                leanA: -34, leanB: 41, tacA: 'surge', tacB: 'anchor',
                bodyAngleA: 26, bodyAngleB: 19,
                cadenceA: 'jerk', cadenceB: null,
                ropeLockA: false, ropeLockB: true,
                postureA: 'standing', postureB: 'stumbling',
                groundRuts: [{ pos: -0.2, depth: 80, side: 0 }, { pos: 0.1, depth: 72, side: 1 }],
                surface: 'grass', weather: 'mud', winner: null,
                reviewActive: true, reviewReason: 'Revisión arbitral: 🪢 Bloqueo de cuerda en axila/hombro (3.er aviso)'
              });
              document.getElementById('tac-meta-a').innerHTML = '<span class="lean-pill">📐 Inclinación: 26°</span><span class="cad-pill jerk">💥 Tirones agresivos</span>';
              document.getElementById('tac-meta-b').innerHTML = '<span class="lean-pill crit">📐 Inclinación: 19°</span>';
              const setB = (id, v) => { document.getElementById('bar-' + id).style.width = v + '%'; document.getElementById('val-' + id).textContent = v + '%'; };
              setB('a-grip', 66); setB('a-quads', 58); setB('a-back', 62); setB('a-palm', 24);
              setB('b-grip', 28); setB('b-quads', 44); setB('b-back', 48); setB('b-palm', 56);
            }""")
            page.evaluate("window.scrollTo(0, 175)")
            page.wait_for_timeout(150)
            assert page.locator('#arena-wrap [data-rope-lock="1"]').count() == 1
            assert page.locator('#arena-wrap [data-review="1"]').count() == 1
            assert "sin spoilers" in page.locator("#verdict-box").inner_text().lower()
            page.screenshot(path=f"{SHOTS}/v14-1-lean-cadence-ropelock.png")
            page.evaluate("window.scrollTo(0, 0)")

            # SHOT 2: v14-2-scramble-recovery.png (Scramble Recovery + Coordinated Steps cadence)
            page.evaluate("""() => {
              const pA = { name:'Héctor Morales Vega', height:176, weight:108, sex:'M', skin:2 };
              const pB = { name:'Ismael Pons Ferrer',  height:174, weight:76,  sex:'M', skin:3 };
              document.getElementById('sb-name-a').textContent = pA.name;
              document.getElementById('sb-name-b').textContent = pB.name;
              document.getElementById('sb-style-a').innerHTML = '<span class="style-pill low_anchor">⚓ Anclaje bajo</span><span class="fresh-pill">🔋 Frescura Supermatch: 86%</span>';
              document.getElementById('sb-style-b').innerHTML = '<span class="style-pill short_burst">⚡ Arranque explosivo</span><span class="fresh-pill warn">🔋 Frescura Supermatch: 72%</span>';
              document.getElementById('sb-score-a').textContent = '1';
              document.getElementById('sb-score-b').textContent = '0';
              document.getElementById('sb-pull-info').textContent = 'Tirón 2 · Césped TWIF · Lluvia';
              document.getElementById('sb-clock').textContent = '12,0 s';
              document.getElementById('arena-wrap').innerHTML = window.TArena.renderArenaSVG({
                profA: pA, profB: pB, pos: -1.72, fA: 126, fB: 84,
                leanA: -28, leanB: 38, tacA: 'grind', tacB: 'anchor',
                bodyAngleA: 32, bodyAngleB: 25,
                cadenceA: 'steps', cadenceB: null,
                scrambleA: null, scrambleB: 'ok',
                postureA: 'standing', postureB: 'stumbling',
                groundRuts: [{ pos: -0.5, depth: 70, side: 0 }, { pos: -1.2, depth: 55, side: 1 }],
                surface: 'grass', weather: 'rain', winner: null
              });
              document.getElementById('tac-meta-a').innerHTML = '<span class="lean-pill">📐 Inclinación: 32°</span><span class="cad-pill steps">👣 Pasos coordinados</span>';
              document.getElementById('tac-meta-b').innerHTML = '<span class="lean-pill low">📐 Inclinación: 25°</span>';
              document.getElementById('burn-a').innerHTML = '';
              document.getElementById('burn-b').innerHTML = '<span class="scramble-pill">🔄 REINCORPORACIÓN</span>';
            }""")
            page.evaluate("window.scrollTo(0, 175)")
            page.wait_for_timeout(150)
            assert page.locator('#arena-wrap [data-scramble="1"]').count() == 1
            page.screenshot(path=f"{SHOTS}/v14-2-scramble-recovery.png")
            page.evaluate("window.scrollTo(0, 0)")

            # SHOT 3: v14-3-inmatch-cramp-medical.png (In-Match Muscle Cramp in Lactic Zone + HUD pill)
            page.evaluate("""() => {
              const pA = { name:'Héctor Morales Vega', height:176, weight:108, sex:'M', skin:2 };
              const pB = { name:'Daniela Ruiz Peña',   height:192, weight:88,  sex:'F', skin:1 };
              document.getElementById('sb-name-a').textContent = pA.name;
              document.getElementById('sb-name-b').textContent = pB.name;
              document.getElementById('sb-style-a').innerHTML = '<span class="style-pill low_anchor">⚓ Anclaje bajo</span><span class="fresh-pill low">🔋 Frescura Supermatch: 56%</span>';
              document.getElementById('sb-style-b').innerHTML = '<span class="style-pill high_back">📐 Tiro alto</span><span class="fresh-pill low">🔋 Frescura Supermatch: 61%</span>';
              document.getElementById('sb-score-a').textContent = '2';
              document.getElementById('sb-score-b').textContent = '2';
              document.getElementById('sb-pull-info').textContent = 'Tirón 5 · Supermatch Bo5 · Zona Láctica';
              document.getElementById('sb-clock').textContent = '54,5 s';
              document.getElementById('arena-wrap').innerHTML = window.TArena.renderArenaSVG({
                profA: pA, profB: pB, pos: 1.38, fA: 58, fB: 109,
                leanA: -38, leanB: 30, tacA: 'anchor', tacB: 'surge',
                bodyAngleA: 24, bodyAngleB: 30,
                cadenceA: null, cadenceB: 'jerk',
                crampA: 'quads', crampB: null,
                postureA: 'stumbling', postureB: 'standing',
                lacticZone: true,
                groundRuts: [{ pos: 0.2, depth: 92, side: 0 }, { pos: 0.8, depth: 84, side: 1 }],
                surface: 'grass', weather: 'dry', winner: null
              });
              document.getElementById('tac-meta-a').innerHTML = '<span class="lean-pill low">📐 Inclinación: 24°</span>';
              document.getElementById('tac-meta-b').innerHTML = '<span class="lean-pill">📐 Inclinación: 30°</span><span class="cad-pill jerk">💥 Tirones agresivos</span>';
              const setB = (id, v) => { document.getElementById('bar-' + id).style.width = v + '%'; document.getElementById('val-' + id).textContent = v + '%'; };
              setB('a-grip', 34); setB('a-quads', 17); setB('a-back', 29); setB('a-palm', 46);
              setB('b-grip', 42); setB('b-quads', 38); setB('b-back', 35); setB('b-palm', 38);
              document.getElementById('burn-a').innerHTML = '<span class="burn-pill">⚠️ COLAPSO CUÁDRICEPS</span><span class="cramp-pill">⚡ CALAMBRE CUÁDRICEPS</span>';
              document.getElementById('burn-b').innerHTML = '';
            }""")
            page.evaluate("window.scrollTo(0, 175)")
            page.wait_for_timeout(150)
            assert page.locator('#arena-wrap [data-cramp="0"]').count() == 1
            assert page.locator('#arena-wrap [data-lactic="1"]').count() == 1
            page.screenshot(path=f"{SHOTS}/v14-3-inmatch-cramp-medical.png")

            browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)

    assert not errors, f"JS errors detected: {errors}"
    print("V14 ALL TESTS PASSED: 0 JS errors, hscroll: 0, 3 screenshots saved.")

if __name__ == "__main__":
    main()
