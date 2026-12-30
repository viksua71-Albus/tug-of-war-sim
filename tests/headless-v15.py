#!/usr/bin/env python3
"""Headless verification for Sogatira Sim v1.5 — Team Mode (2v2, 4v4, 8v8 TWIF) & Team Tournaments."""
import os, subprocess, time, sys
from playwright.sync_api import sync_playwright

ROOT = "/workspace/tug-of-war-sim"
SHOTS = "/workspace/tug-of-war-sim-shots"
PORT = 8781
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
            assert ver.startswith("v1."), f"Expected v1.5 badge, got {ver}"
            assert page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "hscroll on load"

            # 1. Verify 2v2, 4v4, and 8v8 TWIF engine mechanics directly in TEngine
            eng = page.evaluate("""() => {
              const E = window.TEngine;
              const roster = E.generateSpareProfiles(16, ['Alba']);
              const out = {};
              for (const sz of [2, 4, 8]) {
                const { teamA, teamB } = E.autoBalanceTeams(roster, sz, ['Rojo ' + sz, 'Azul ' + sz]);
                const res = E.simulateTeamMatch(teamA, teamB, { bestOf: 3, surface: 'grass', weather: 'mud', timeLimit90: true, seed: 30 + sz });
                let minSync = 100, hasReview = false;
                for (const pl of res.pulls) {
                  if (pl.review) hasReview = true;
                  for (const st of pl.steps) {
                    if (st.syncA < minSync) minSync = st.syncA;
                    if (st.syncB < minSync) minSync = st.syncB;
                  }
                }
                out[sz + 'v' + sz] = {
                  sizeA: res.teamA.size, sizeB: res.teamB.size,
                  kgA: res.summary.totalWeightA, kgB: res.summary.totalWeightB,
                  twifClass: res.summary.weightClassA,
                  anchorA: res.teamA.anchor.name,
                  minSync, medCountA: res.teamMedical[0].length, hasReview
                };
              }
              return out;
            }""")
            print("v1.5 team engine check:", eng)
            for k, sz in [("2v2", 2), ("4v4", 4), ("8v8", 8)]:
                assert eng[k]["sizeA"] == sz and eng[k]["sizeB"] == sz, eng[k]
                assert eng[k]["medCountA"] == sz, eng[k]
                assert eng[k]["minSync"] < 100, eng[k]
            assert "TWIF" in eng["8v8"]["twifClass"], eng["8v8"]

            # 2. Import initial roster including 🔒 Alba, switch to 8v8, fill spares 1-click, verify Alba intact
            page.click('button[data-view="setup"]')
            page.locator("#bulk-text").fill(
                "1. Héctor Morales Vega · 31 años · 25,0 P · 1,76 m · 108 kg\n"
                "2. Alba Serrano Gil · 25 años · 22,0 P · 1,68 m · 63 kg · F\n"
                "3. Daniela Ruiz Peña · 27 años · 22,5 P · 1,92 m · 88 kg · F\n"
                "4. Ismael Pons Ferrer · 24 años · 23,0 P · 1,74 m · 76 kg"
            )
            page.click("#btn-bulk-add")
            page.wait_for_timeout(200)
            page.click('button[data-view="combat"]')
            page.wait_for_timeout(200)

            page.select_option("#sel-mode", "8v8")
            page.wait_for_timeout(200)
            assert page.locator("#team-lineup-panel").is_visible(), "Team lineup panel not visible"
            assert page.locator("#btn-team-fill").is_visible(), "Fill spares button should be visible for 8v8 with 4 profiles"
            page.click("#btn-team-fill")
            page.wait_for_timeout(300)
            assert page.locator("#team-slots-a .team-slot-row").count() == 8, "Expected 8 slots for Red"
            assert page.locator("#team-slots-b .team-slot-row").count() == 8, "Expected 8 slots for Blue"
            assert "ANCLA" in page.locator("#team-slots-a .team-slot-row.anchor").inner_text(), "Anchor slot missing"
            # Verify Alba is still protected in roster
            page.click('button[data-view="setup"]')
            assert "Alba Serrano Gil" in page.locator("#roster-list").inner_text(), "Alba must stay protected!"
            page.click('button[data-view="combat"]')
            page.wait_for_timeout(200)
            assert page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "hscroll in 8v8 combat"

            # SHOT 1: v15-1-team-8v8-arena.png (Live 8v8 TWIF multi-puller SVG arena with Anchors & Sync)
            page.select_option("#sel-surface", "grass")
            page.select_option("#sel-weather", "rain")
            page.select_option("#sel-speed", "4")
            page.click("#btn-start-match")
            page.wait_for_timeout(650)
            page.click("#btn-pause-match")
            page.wait_for_timeout(150)
            assert page.locator('#arena-wrap [data-team-side="0"][data-team-size="8"]').count() == 1, "8v8 Red team line missing"
            assert page.locator('#arena-wrap [data-team-side="1"][data-team-size="8"]').count() == 1, "8v8 Blue team line missing"
            assert page.locator('#arena-wrap [data-anchor="0"]').count() == 1, "Red Anchor badge missing"
            assert page.locator('#arena-wrap [data-anchor="1"]').count() == 1, "Blue Anchor badge missing"
            assert page.locator("#tac-meta-a .sync-pill").is_visible(), "Sync pill missing"
            page.evaluate("window.scrollTo(0, 380)")
            page.wait_for_timeout(120)
            page.screenshot(path=f"{SHOTS}/v15-1-team-8v8-arena.png")

            # SHOT 2: v15-2-team-review-medical.png (Finish 8v8 match & inspect Team Verdict + Individual Medical Report)
            page.click("#btn-skip-match")
            page.wait_for_timeout(350)
            vtxt = page.locator("#verdict-box").inner_text()
            assert "GANA" in vtxt and "8v8" in vtxt, f"Unexpected team verdict: {vtxt}"
            page.evaluate("window.scrollTo(0, 1020)")
            page.wait_for_timeout(150)
            page.screenshot(path=f"{SHOTS}/v15-2-team-review-medical.png")
            page.evaluate("window.scrollTo(0, 0)")

            # SHOT 3: v15-3-team-tourney.png (Team Tournament 4v4 Double Elimination -> simulate all -> Champion)
            page.click('button[data-view="tourney"]')
            page.wait_for_timeout(200)
            page.select_option("#t-mode", "4v4")
            page.select_option("#t-format", "double")
            page.click("#btn-create-tourney")
            page.wait_for_timeout(300)
            assert page.locator("#tourney-teams-preview .t-team-card").count() >= 4, "Expected >=4 teams of 4 in preview"
            assert page.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "hscroll in team tourney"
            page.click("#btn-t-sim-all")
            page.wait_for_timeout(500)
            pod = page.locator("#tourney-podium").inner_text()
            assert "Campeón:" in pod, f"Team tourney champion missing: {pod}"
            page.screenshot(path=f"{SHOTS}/v15-3-team-tourney.png")

            browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)

    assert not errors, f"JS errors detected: {errors}"
    print("V15 ALL TESTS PASSED: 0 JS errors, hscroll: 0, 3 screenshots saved.")

if __name__ == "__main__":
    main()
