#!/usr/bin/env python3
"""Sogatira Sim v1.7 — campamento, calzado TWIF, quiebre mental, contraataque y lesiones propias."""
import os, sys, time, subprocess
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = '/workspace/tug-of-war-sim-shots'
os.makedirs(SHOTS, exist_ok=True)
fails = []

def check(c, m):
    print(('OK   ' if c else 'FAIL ') + m, flush=True)
    if not c:
        fails.append(m)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8837'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary', locale='es-ES')
        pg = ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pg.on('dialog', lambda d: d.accept())
        pg.goto('http://127.0.0.1:8837/')
        pg.wait_for_timeout(900)

        ver = pg.locator('.ver').inner_text()
        check('v1.7' in ver, 'versión visible v1.7 (' + ver + ')')
        hscroll = pg.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(hscroll <= 1, 'sin scroll horizontal')

        prot = pg.evaluate("""() => ({
          alba: TEngine.isProtectedName('Alba'),
          albuchis: TEngine.isProtectedName('ALBUCHIS'),
          other: TEngine.isProtectedName('Alberto'),
          cAlba: TCareer.isProtectedName('Alba'),
          cAlb: TCareer.isProtectedName('albuchis')
        })""")
        check(prot['alba'] and prot['albuchis'] and prot['cAlba'] and prot['cAlb'] and not prot['other'], 'Alba y ALBUCHIS protegidos')

        eng = pg.evaluate("""() => {
          const E = TEngine;
          const mk = (name, extra) => Object.assign({name, sex:'M', height:180, weight:88, age:31, grip:6, legs:6, back:6, exp:5}, extra||{});
          const campP = mk('Campista', {grip:4, legs:7, back:6, age:32});
          campP.career = {wins:0, losses:0, pullsWon:0, pullsLost:0, dqWins:0, dqLosses:0, streak:0, bestStreak:0, peakForceKgf:0, damage:0, lastHealTs:Date.now(), lastMatchTs:Date.now()-10*86400000, injuriesLog:[]};
          const before = E.anthro(campP).peakPullKgf;
          const log1 = E.runTrainingCamp([campP], Date.now());
          const after = E.anthro(campP).peakPullKgf;
          const trained = campP.career.train;
          const rusty = mk('Oxidado', {grip:4, legs:7, back:6});
          rusty.career = {lastMatchTs: Date.now()-120*86400000, train:{grip:1.2, legs:0.4, back:0.3}, injuriesLog:[]};
          const rustLog = E.runTrainingCamp([rusty], Date.now());
          const age = {y: E.careerAgeFactor(20), p: E.careerAgeFactor(31), o: E.careerAgeFactor(46)};

          function scan(team) {
            let pulls=0, breaks=0, holds=0, counters=0, changes=0, dq=0;
            const kinds = {};
            let persons = 0;
            for (let s=1; s<=220; s++) {
              const m = team
                ? E.simulateTeamMatch({name:'Club Rojo', members:[0,1,2,3].map(i=>mk('Rojo'+i, {boot: i%3===0?'flat':'short'}))}, {name:'Club Azul', members:[0,1,2,3].map(i=>mk('Azul'+i, {boot: i%3===0?'flat':'short'}))}, {seed:s, surface:'grass'})
                : E.simulateMatch(mk('Uno', {boot:'flat', temple:4}), mk('Dos', {boot:'long', temple:8}), {seed:s, surface:'grass'});
              for (const pull of m.pulls) {
                pulls++;
                breaks += (pull.mentalBreaksA||0)+(pull.mentalBreaksB||0);
                counters += (pull.countersA||0)+(pull.countersB||0);
                holds += pull.events.filter(e => e.type==='mental_hold').length;
                if (pull.bootInspection) { changes += pull.bootInspection.changes; if (pull.bootInspection.dq) dq++; }
              }
              const meds = team ? m.teamMedical.flat() : [m.medical[0], m.medical[1]];
              meds.forEach(med => { persons++; (med.injuries||[]).forEach(inj => { if (inj.kind) kinds[inj.kind]=(kinds[inj.kind]||0)+1; }); });
            }
            return {pulls, breaks, holds, counters, changes, dq, kinds, persons};
          }
          const one = scan(false);
          const team = scan(true);
          const fr = {
            longMud: E.bootFriction('long','grass','mud'),
            flatMud: E.bootFriction('flat','grass','mud'),
            flatIn: E.bootFriction('flat','indoor','dry'),
            longIn: E.bootFriction('long','indoor','dry')
          };
          const reviewLeak = [];
          for (let s=1; s<=80; s++) {
            const m = E.simulateMatch(mk('Uno', {boot:'flat'}), mk('Dos', {boot:'short'}), {seed:s});
            m.pulls.forEach(pull => {
              if (!pull.review) return;
              const blob = JSON.stringify(pull.review);
              if (/Quemadura|Luxación|Hernia|Esguince de rodilla|parte médico/i.test(blob)) reviewLeak.push(blob);
            });
          }
          return {log1, trained, after, before, rustLog, rust: rusty.career.rust, age, one, team, fr, reviewLeak, templeAuto: E.normalize(mk('SinTemple')).temple};
        }""")

        check(eng['trained'] and eng['trained']['grip'] > 0, 'campamento entrena el punto débil (agarre)')
        check(eng['after'] >= eng['before'], 'la ganancia de campamento entra en la fuerza')
        check(any('Campamento' in t for t in eng['log1']), 'el campamento deja registro en el log')
        check(eng['rust'] and eng['rust'] > 0 and any('óxido' in t for t in eng['rustLog']), 'óxido tras parón largo')
        check(eng['age']['p'] == 1 and eng['age']['y'] < 1 and eng['age']['o'] < eng['age']['p'], 'curva de edad: plenitud 28–35 y declive posterior')
        check(1 <= eng['templeAuto'] <= 10, 'temple autogenerado si falta')
        check(eng['fr']['longMud'] > eng['fr']['flatMud'] and eng['fr']['flatIn'] > eng['fr']['longIn'], 'el calzado cambia la fricción según terreno y clima')
        check(eng['one']['changes'] > 0 and eng['team']['changes'] > 0, 'inspección TWIF obliga a cambiar calzado en 1v1 y equipos')
        check(eng['one']['dq'] / max(1, eng['one']['pulls']) < 0.03, 'la DQ por calzado es rara en 1v1')
        check(eng['team']['dq'] / max(1, eng['team']['pulls']) < 0.04, 'la DQ por calzado es rara en equipos')
        check(eng['one']['breaks'] > 0 and eng['team']['breaks'] > 0, 'quiebre mental en 1v1 y equipos')
        check(eng['one']['counters'] > 0 and eng['team']['counters'] > 0, 'contraataque en el reajuste en 1v1 y equipos')
        check('rope_burn' in eng['one']['kinds'] and 'knee_sprain' in eng['one']['kinds'], 'lesiones propias aparecen en 1v1')
        check('knee_sprain' in eng['team']['kinds'], 'esguince de rodilla aparece en equipos')
        check(len(eng['reviewLeak']) == 0, 'la revisión arbitral no revela lesiones')
        print('RATES', eng['one'], eng['team'], flush=True)

        pg.click('[data-view=setup]')
        pg.fill('#bulk-text', 'Ismael Pons Ferrer;1,81;84;39\nLuis Lozano Rubio;1,78;79;30\nMarta Díaz;F;1,68;64;28\nPedro Sosa;1,80;92;44\nAlba;F;1,70;66;26\nALBUCHIS;1,76;80;33')
        pg.click('#btn-bulk-add')
        pg.wait_for_timeout(600)
        names = pg.evaluate("() => __TOW_APP__.state.profiles.map(p => ({name:p.name, protected:!!p.protected}))")
        print('NAMES', names, flush=True)
        check(any(x['name']=='Alba' and x['protected'] for x in names), 'Alba queda protegida')
        check(any(x['name'].upper()=='ALBUCHIS' and x['protected'] for x in names), 'ALBUCHIS queda protegido')

        pg.click('[data-view=tourney]')
        pg.click('#btn-create-tourney')
        pg.wait_for_timeout(400)
        pg.click('#btn-create-tourney')
        pg.wait_for_timeout(500)
        msg = pg.locator('#tourney-msg').inner_text()
        check('Campamento' in msg, 'el log del torneo muestra el campamento: ' + msg[:220])
        camps = pg.evaluate("() => __TOW_APP__.state.profiles.filter(p => p.career && p.career.camps).length")
        check(camps >= 2, 'el campamento queda guardado en los perfiles (' + str(camps) + ')')
        pg.locator('#tourney-msg').scroll_into_view_if_needed()
        pg.screenshot(path=SHOTS + '/v17-2-log-campamento.png')
        pg.reload()
        pg.wait_for_timeout(900)
        camps2 = pg.evaluate("() => __TOW_APP__.state.profiles.filter(p => p.career && p.career.camps).length")
        check(camps2 >= 2, 'las ganancias de campamento persisten en IndexedDB')

        pg.click('[data-view=setup]')
        pg.locator('[data-profile-name]').first.click()
        pg.wait_for_timeout(400)
        card = pg.locator('#profile-modal').inner_text()
        check('Campamento' in card and 'Calzado' in card and 'Temple' in card, 'la ficha muestra campamento, calzado y temple')
        pg.screenshot(path=SHOTS + '/v17-1-ficha-campamento.png')
        pg.evaluate("() => { const m=document.querySelector('#profile-modal'); if (m) m.classList.add('hidden'); }")


        pg.click('[data-view=combat]')
        pg.wait_for_timeout(300)
        started = pg.evaluate("""() => {
          const ids = ['#btn-fight','#btn-start','#btn-sim','#btn-pull','#btn-start-match'];
          for (const id of ids) { const el = document.querySelector(id); if (el) { el.click(); return id; } }
          return [...document.querySelectorAll('button')].map(b => b.id + ':' + b.textContent.trim()).slice(0, 40);
        }""")
        print('START', started, flush=True)
        pg.wait_for_timeout(12000)
        pg.locator('#live-log').scroll_into_view_if_needed()
        pg.screenshot(path=SHOTS + '/v17-3-combate-1v1.png')
        logtxt = pg.locator('#live-log').inner_text()
        print('LOG', logtxt[:800], flush=True)

        pg.evaluate("async () => { await __TOW_APP__.setView('medical'); }")
        pg.wait_for_timeout(400)
        pg.screenshot(path=SHOTS + '/v17-4-medico.png')

        check(len(errors) == 0, 'sin errores JS: ' + ' | '.join(errors[:4]))
        b.close()
finally:
    srv.terminate()

print('FAILS', len(fails))
sys.exit(1 if fails else 0)
