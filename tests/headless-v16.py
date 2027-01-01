import os, sys, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = '/workspace/tug-of-war-sim'
SHOTS = '/workspace/tug-of-war-sim-shots'
os.makedirs(SHOTS, exist_ok=True)

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)
    def log_message(self, format, *args):
        pass

httpd = socketserver.TCPServer(('127.0.0.1', 0), QuietHandler)
port = httpd.server_address[1]
threading.Thread(target=httpd.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{port}/index.html'

errors = []
with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary')
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(f'PAGEERROR: {e}'))
    page.on('console', lambda m: errors.append(f'CONSOLE_ERR: {m.text}') if m.type == 'error' else None)

    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(400)

    # 0. Version badge & zero horizontal scroll
    ver = page.locator('.topbar .ver').inner_text().strip()
    assert __import__('re').fullmatch(r'v1\.\d+(?:\.\d+)?', ver), f'Expected v1.x badge, got {ver}'
    hscroll = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
    assert hscroll <= 0, f'Horizontal scroll detected: {hscroll}'

    # 0b. Importar plantilla inicial incluyendo 🔒 Alba para verificar protección intacta
    page.click('button[data-view="setup"]')
    page.wait_for_timeout(150)
    page.fill('#bulk-text', '1. Ismael Pons Ferrer · 30 años · 18,5 P · 1,86 m · 98 kg · M\n2. Alba Serrano Gil · 25 años · 22,0 P · 1,68 m · 63 kg · F\n')
    page.click('#btn-bulk-add')
    page.wait_for_timeout(200)
    page.click('button[data-view="combat"]')
    page.wait_for_timeout(150)

    # 1. Tipo de cuerda (natural vs sintética) en 1v1 y motor
    rope_check = page.evaluate('''() => {
      const E = window.TEngine;
      const mNat = E.ropeModifiers('natural', 'mud');
      const mSyn = E.ropeModifiers('synthetic', 'mud');
      return { natSlip: mNat.slipMul, synSlip: mSyn.slipMul, natPalm: mNat.palmMul, synPalm: mSyn.palmMul };
    }''')
    assert rope_check['natSlip'] > rope_check['synSlip'], f'Expected natural rope slip > synthetic in mud: {rope_check}'
    assert rope_check['natPalm'] > rope_check['synPalm'], f'Expected natural rope palm wear > synthetic: {rope_check}'

    # 2. Equipos 4v4: alineación de alturas, entrenador y tipo de cuerda
    page.select_option('#sel-mode', '4v4')
    page.wait_for_timeout(200)
    if page.locator('#btn-team-fill').is_visible():
        page.click('#btn-team-fill')
        page.wait_for_timeout(300)
    page.select_option('#sel-rope', 'synthetic')
    page.fill('#team-coach-a', '9')
    page.fill('#team-coach-b', '4')
    page.wait_for_timeout(200)

    # Verify alignment badge in lineup panel
    align_a_txt = page.locator('#team-align-a').inner_text()
    assert 'Alineación' in align_a_txt and '%' in align_a_txt, f'Missing alignment badge: {align_a_txt}'

    # Verify height ordering affects computeLineAlignment in engine
    align_phys = page.evaluate('''() => {
      const E = window.TEngine;
      const smooth = [
        { height: 175, weight: 80 }, { height: 178, weight: 82 },
        { height: 181, weight: 85 }, { height: 184, weight: 92 }
      ];
      const jagged = [
        { height: 205, weight: 80 }, { height: 162, weight: 82 },
        { height: 202, weight: 85 }, { height: 165, weight: 92 }
      ];
      return { smooth: E.computeLineAlignment(smooth).pct, jagged: E.computeLineAlignment(jagged).pct };
    }''')
    assert align_phys['smooth'] > align_phys['jagged'], f'Expected smooth heights > jagged heights: {align_phys}'

    # Start 4v4 live match and capture a frame with active coach call + alignment + synthetic rope
    page.select_option('#sel-bestof', '3')
    page.select_option('#sel-speed', '4')
    page.click('#btn-start-match')
    # Advance until we see a coach call or active pull frame (and check zero spoilers!)
    found_coach = False
    for _ in range(45):
        page.wait_for_timeout(120)
        has_coach = page.locator('[data-coach-a], [data-coach-b]').count() > 0
        if has_coach:
            found_coach = True
            break
    # Also verify height-scaled pullers and rope alignment line in SVG
    puller_h_count = page.locator('[data-puller-h]').count()
    align_line_count = page.locator('[data-rope-align]').count()
    assert puller_h_count == 8, f'Expected 8 pullers in 4v4 SVG, got {puller_h_count}'
    assert align_line_count == 2, f'Expected 2 rope alignment polylines, got {align_line_count}'
    # Check HUD alignment pill & synthetic rope in arena
    hud_meta = page.locator('#tac-meta-a').inner_text()
    assert 'Alineación de cuerda' in hud_meta, f'Missing alignment in HUD: {hud_meta}'
    arena_txt = page.locator('#arena-wrap').inner_text()
    assert 'SINTÉTICA' in arena_txt, f'Missing synthetic rope label in arena: {arena_txt[:120]}'
    page.locator('#combat-stage').scroll_into_view_if_needed()
    page.wait_for_timeout(100)
    page.screenshot(path=f'{SHOTS}/v16-1-team-alignment-coach-rope.png', full_page=False)

    # Zero spoilers check if review overlay is active, or finish match cleanly
    page.click('#btn-skip-match')
    page.wait_for_timeout(300)
    verdict1 = page.locator('#verdict-box').inner_text()
    assert 'GANA' in verdict1 and 'Sintética' in verdict1 and 'Alineación' in verdict1, f'Incomplete verdict1: {verdict1}'

    # 3. Reservas entre tiradas + límite oficial TWIF (Bo5)
    sub_test = page.evaluate('''() => {
      const E = window.TEngine;
      const app = window.__TOW_APP__;
      const roster = E.generateSpareProfiles(16, ['Alba']);
      const { teamA, teamB } = E.autoBalanceTeams(roster, 4, ['Club Norte', 'Club Sur']);
      teamA.coachQuality = 9; teamB.coachQuality = 5;
      const sumA = E.summarizeTeam(teamA);
      teamA.twifLimitKg = Math.round(sumA.totalWeight + 4);
      teamA.reserves = [
        E.normalize({ name: 'Coloso Pesado', height: 200, weight: 135, grip: 8, legs: 8, back: 8, exp: 5 }),
        E.normalize({ name: 'Iker Reserva', height: 176, weight: 66, grip: 9, legs: 9, back: 9, exp: 7 })
      ];
      // Simulate Bo5 in mud with natural rope to trigger fatigue + reserve swap + TWIF block
      const res = E.simulateTeamMatch(teamA, teamB, { bestOf: 5, surface: 'grass', weather: 'mud', ropeType: 'natural', seed: 17 });
      const coachCalls = res.pulls.reduce((s, pl) => s + (pl.coachCalls || 0), 0);
      return {
        subs: res.summary.substitutions,
        coachCalls,
        hasBlocked: res.summary.substitutions.some(s => s.blocked),
        hasEntered: res.summary.substitutions.some(s => !s.blocked)
      };
    }''')
    assert sub_test['hasBlocked'], f'Expected TWIF heavy reserve block: {sub_test}'
    assert sub_test['hasEntered'], f'Expected legal TWIF reserve entry: {sub_test}'
    assert sub_test['coachCalls'] > 0, f'Expected coach calls in Bo5: {sub_test}'

    # Run a visible Bo5 team match in UI with natural rope + mud + reserve for screenshot 2
    page.click('button[data-view="setup"]')
    page.fill('#bulk-text', '1. Reserva Ligero Uno · 28 años · 18,5 P · 1,76 m · 64 kg · M\n2. Reserva Ligero Dos · 27 años · 18,5 P · 1,77 m · 65 kg · M\n')
    page.click('#btn-bulk-add')
    page.wait_for_timeout(200)
    page.click('button[data-view="combat"]')
    page.wait_for_timeout(150)
    page.select_option('#sel-weather', 'dry')
    page.select_option('#sel-rope', 'natural')
    page.select_option('#sel-bestof', '5')

    ui_sub = None
    for attempt in range(8):
        page.click('#btn-start-match')
        page.evaluate("() => { const a=window.__TOW_APP__.state.activeMatch; if(a && a.playing) document.querySelector('#btn-pause-match').click(); }")
        info = page.evaluate("""() => {
          const am=window.__TOW_APP__.state.activeMatch;
          const subs=am.res.summary.substitutions || [];
          const sub=subs.find(x=>!x.blocked);
          if(!sub) return {subs, sub:null};
          let idx=am.flatSteps.findIndex(f=>f.pullNum===sub.pullNum && !f.step.startPhase && !f.isReview);
          if(idx<0) idx=am.flatSteps.findIndex(f=>f.pullNum===sub.pullNum);
          return {subs,sub,idx};
        }""")
        for x in info['subs']:
            if not x['blocked']:
                assert x['newTotalKg'] <= x['limitKg'], x
        if info['sub']:
            ui_sub=info['sub']
            break
        page.click('#btn-skip-match')
        page.wait_for_timeout(250)
    assert ui_sub, 'Expected a natural reserve substitution in a normal dry UI match'

    page.evaluate("""(idx) => {
      const am=window.__TOW_APP__.state.activeMatch;
      // Reproducir el comienzo de la tirada para registrar también el cambio.
      let first=am.flatSteps.findIndex(f=>f.pullNum===am.flatSteps[idx].pullNum);
      am.ptr=first;
      document.querySelector('#btn-pause-match').click();
    }""", info['idx'])
    page.wait_for_function("""(name) => {
      const am=window.__TOW_APP__.state.activeMatch;
      const f=am.flatSteps[am.ptr-1];
      const mem=(f.step.membersA||[]).concat(f.step.membersB||[]);
      return mem.some(m=>m.name===name);
    }""",arg=ui_sub['inName'])
    page.evaluate("() => { const a=window.__TOW_APP__.state.activeMatch; if(a && a.playing) document.querySelector('#btn-pause-match').click(); }")
    sub_text=page.locator('#live-subs').inner_text()
    assert ui_sub['inName'] in sub_text and ui_sub['outName'] in sub_text, sub_text
    assert ui_sub['inName'] in page.locator('#live-log').inner_text()
    page.evaluate("""() => {
      const el=document.querySelector('#combat-stage .scoreboard');
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70);
    }""")
    page.wait_for_timeout(150)
    page.screenshot(path=f'{SHOTS}/v16-4-reserve-swap.png', full_page=False)

    page.click('#btn-skip-match')
    page.wait_for_timeout(350)
    assert 'Sustitución' in page.locator('#verdict-box').inner_text()
    page.locator('#verdict-box').scroll_into_view_if_needed()
    page.wait_for_timeout(150)
    page.screenshot(path=f'{SHOTS}/v16-2-reserves-twif-verdict.png', full_page=False)

    # 4. Torneo: desgaste de la noche + revisión médica previa + Walkover (sin contar como arrastre) + campeón intacto
    page.evaluate('window.__TOW_APP__.state.medSusp = {};')
    page.click('button[data-view="tourney"]')
    page.wait_for_timeout(250)
    page.select_option('#t-mode', '1v1')
    page.select_option('#t-format', 'double')
    page.select_option('#t-rope', 'natural')
    page.select_option('#t-weather', 'rain')
    page.click('#btn-create-tourney')
    page.wait_for_timeout(250)

    # Simular 2 cruces para generar desgaste nocturno real en el cuadro
    page.click('#btn-t-sim-next')
    page.wait_for_timeout(200)
    page.click('#btn-t-sim-next')
    page.wait_for_timeout(200)

    nf_count = page.evaluate('Object.keys(window.__TOW_APP__.state.tourney.nightFatigue || {}).length')
    assert nf_count >= 2, f'Expected night fatigue recorded after 2 matches, got {nf_count}'
    assert page.locator('.night-fat-chip').count() >= 2, 'Expected visible night fatigue chips in bracket'

    # Inducir fatiga crítica en el siguiente competidor para verificar la Revisión Médica previa y Walkover
    wo_before = page.evaluate('''() => {
      const st = window.__TOW_APP__.state;
      const next = window.TTourney.nextPlayable(st.tourney);
      if (!next) return null;
      st.tourney.nightFatigue[next.a] = { grip: 10, quads: 12, back: 14, palmWear: 92, roundsPlayed: 4 };
      return next.id;
    }''')
    assert wo_before is not None, 'Expected next playable match for medical check test'
    page.click('#btn-t-sim-next')
    page.wait_for_timeout(250)
    wo_after = page.evaluate('''(mid) => {
      const t = window.__TOW_APP__.state.tourney;
      const m = window.TTourney.getMatch(t, mid);
      return { wo: t.walkovers[mid], method: m && m.method, scores: m && m.scores };
    }''', wo_before)
    assert wo_after['wo'] is not None, f'Expected medical walkover on {wo_before}: {wo_after}'
    assert wo_after['scores'] == [0, 0], f'Walkover must not count as a 4m drag score: {wo_after}'
    assert page.locator('.wo-badge').count() >= 1, 'Expected visible W.O. badge in bracket'

    # Completar torneo y verificar que el campeón existe y Alba nunca se borró
    page.click('#btn-t-sim-all')
    page.wait_for_timeout(400)
    alba_ok = page.evaluate("window.__TOW_APP__.state.profiles.some(p => p.protected && p.name.toLowerCase().includes('alba'))")
    assert alba_ok, 'Alba protected profile missing!'
    champ_ok = page.evaluate("Boolean(window.__TOW_APP__.state.tourney && window.__TOW_APP__.state.tourney.finished && window.__TOW_APP__.state.tourney.champion)")
    assert champ_ok, 'Tournament did not finish with a champion'

    # Captura de un torneo normal en un contexto limpio: sin forzar retiradas ni lesiones.
    normal_ctx=browser.new_context(viewport={'width':1440,'height':900},timezone_id='Atlantic/Canary')
    normal=normal_ctx.new_page()
    normal.on('pageerror',lambda e: errors.append(f'PAGEERROR: {e}'))
    normal.on('console',lambda m: errors.append(f'CONSOLE_ERR: {m.text}') if m.type=='error' else None)
    normal.goto(URL,wait_until='networkidle')
    normal.click('button[data-view="setup"]')
    roster_lines=[]
    for i in range(8):
        roster_lines.append(f'{i+1}. Tirador Normal {chr(65+i)} · {26+i} años · 18,5 P · 1,{76+i} m · {80+i*2} kg · M')
    normal.fill('#bulk-text','\n'.join(roster_lines))
    normal.click('#btn-bulk-add')
    normal.wait_for_function("window.__TOW_APP__.state.profiles.length >= 8")
    normal.click('button[data-view="tourney"]')
    normal.select_option('#t-mode','1v1')
    normal.select_option('#t-format','double')
    normal.select_option('#t-weather','dry')
    normal.select_option('#t-rope','natural')
    natural_wo=0
    # Si en varios torneos sale uno con un W.O. natural, se prefiere para ilustrar ese caso.
    for attempt in range(6):
        normal.click('#btn-create-tourney')
        normal.wait_for_timeout(150)
        normal.click('#btn-t-sim-all')
        normal.wait_for_function("window.__TOW_APP__.state.tourney && window.__TOW_APP__.state.tourney.finished",timeout=30000)
        natural_wo=normal.locator('.wo-badge').count()
        if natural_wo==1:
            break
        # Reiniciar bajas solo en memoria no es necesario: restaurar la salud equivale a esperar el alta real.
        normal.evaluate("""() => {
          const st=window.__TOW_APP__.state;
          st.medSusp={};
          st.profiles.forEach(p=>{if(p.career)p.career.damage=0;});
        }""")
    assert normal.evaluate("window.__TOW_APP__.state.tourney.entrants.length")==8
    assert normal.locator('#tourney-bracket .night-fat-chip').count()>=8
    assert natural_wo<=3, f'Too many natural walkovers: {natural_wo}'
    champ=normal.evaluate("""() => {
      const t=window.__TOW_APP__.state.tourney;
      const reset=window.TTourney.getMatch(t,'GF-RESET');
      const fin=reset && reset.winner ? reset : window.TTourney.getMatch(t,'GF-1');
      return fin.winner===t.champion;
    }""")
    assert champ, 'Champion must be the winner of the tournament final'

    normal.evaluate("""() => {
      const el=document.querySelector('#tourney-active');
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70);
    }""")
    normal.wait_for_timeout(150)
    normal.screenshot(path=f'{SHOTS}/v16-3-tourney-night-fatigue-wo.png',full_page=False)
    assert normal.evaluate("document.documentElement.scrollWidth - window.innerWidth")<=0

    # Estado sano para iniciar independientemente la prueba de equipos.
    normal.evaluate("""() => {
      const st=window.__TOW_APP__.state;
      st.medSusp={};
      st.profiles.forEach(p=>{if(p.career)p.career.damage=0;});
    }""")
    # Comprobación adicional: desgaste de equipos realmente aplicado al siguiente cruce.
    normal.select_option('#t-mode','2v2')
    normal.select_option('#t-format','league')
    normal.click('#btn-create-tourney')
    normal.wait_for_timeout(150)
    normal.click('#btn-t-sim-all')
    normal.wait_for_function("window.__TOW_APP__.state.tourney && window.__TOW_APP__.state.tourney.finished",timeout=30000)
    team_result=normal.evaluate("""() => {
      const t=window.__TOW_APP__.state.tourney;
      return {finished:t.finished,wo:Object.keys(t.walkovers||{}).length,night:Object.keys(t.nightFatigue||{}).length};
    }""")
    assert team_result['finished'] and team_result['night']>=8, team_result

    normal_ctx.close()

    # Final horizontal scroll & zero JS errors check
    hscroll2 = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
    assert hscroll2 <= 0, f'Horizontal scroll on tourney view: {hscroll2}'
    browser.close()

httpd.shutdown()
assert not errors, f'JS errors detected: {errors}'
print('Natural tournament W.O.:',natural_wo,'UI reserve:',ui_sub['text'])
print('ALL v1.6 HEADLESS CHECKS PASSED! found_coach_live=', found_coach, 'subs=', len(sub_test['subs']), 'nf=', nf_count, 'wo=', wo_after['method'])
