#!/usr/bin/env python3
"""Sogatira Sim v1.6.3 — superpelea de exhibición contra Alba."""
import os,sys,time,subprocess,json,copy
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails=[]
def check(c,m):
 print(('OK   ' if c else 'FAIL ')+m,flush=True)
 if not c:fails.append(m)
srv=subprocess.Popen([sys.executable,'-m','http.server','8825'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
try:
 with sync_playwright() as p:
  b=p.chromium.launch()
  for mode in ['alba','champion']:
   ctx=b.new_context(viewport={'width':1440,'height':900},timezone_id='Atlantic/Canary',locale='es-ES')
   pg=ctx.new_page();errors=[]
   pg.on('pageerror',lambda e:errors.append(str(e)))
   pg.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
   pg.on('dialog',lambda d:d.accept())
   pg.goto('http://127.0.0.1:8825/');pg.wait_for_timeout(800)
   pg.click('[data-view=setup]')
   pg.fill('#bulk-text','Ismael Pons Ferrer;1,81;84;39\nLuis Lozano Rubio;1,78;79;30\nAlba;F;1,70;66;26')
   pg.click('#btn-bulk-add');pg.wait_for_timeout(500)
   pg.evaluate("""async()=>{
    const s=__TOW_APP__.state;
    s.tourney=TTourney.create(s.profiles.filter(p=>p.name!=='Alba'),{format:'single',edition:1});
    await __TOW_APP__.setView('tourney');
   }""")
   pg.locator('#btn-t-sim-all').dispatch_event('click')
   pg.wait_for_function("() => __TOW_APP__.state.tourney.finished && __TOW_APP__.state.tourney.hofRecorded")
   pg.wait_for_timeout(500)
   before=pg.evaluate("""() => {
    const s=__TOW_APP__.state;
    return JSON.parse(JSON.stringify({belt:s.belt,champ:TTourney.nameOf(s.tourney,s.tourney.champion),titles:s.hof.titlesByName,fights:s.fights.length}));
   }""")
   champ=before['champ']
   check(before['belt'] and before['belt']['holder']==champ,mode+': el torneo entrega el cinturón')
   winner='Alba' if mode=='alba' else champ
   pg.evaluate("""winner=>{
    const orig=TEngine.simulateMatch;
    TEngine.simulateMatch=function(a,b,o){
      const r=orig(a,b,o);
      if(o&&o.isAlbaChallenge){
       const i=a.name===winner?0:1;
       r.summary.winner=i;r.summary.winnerName=[a,b][i].name;r.summary.loserName=[a,b][1-i].name;
      }
      return r;
    };
   }""",winner)
   pg.evaluate("async()=>await __TOW_APP__.setView('tourney')")
   pg.locator('#btn-alba-challenge').dispatch_event('click')
   check('no se juega el cinturón' in pg.inner_text('#live-log'),mode+': combate indica exhibición')
   pg.locator('#btn-skip-match').dispatch_event('click')
   pg.wait_for_function("n=>__TOW_APP__.state.fights.length===n+1",arg=before['fights'])
   pg.wait_for_timeout(700)
   after=pg.evaluate("""() => {
    const s=__TOW_APP__.state;
    return JSON.parse(JSON.stringify({belt:s.belt,titles:s.hof.titlesByName,winner:s.fights[0].winnerName,challenges:s.hof.albaChallenges}));
   }""")
   check(after['winner']==winner,mode+': resultado registrado')
   check(after['belt']==before['belt'],mode+': cinturón y defensas sin cambios')
   check(after['titles']==before['titles'] and len(after['challenges'])==1,mode+': títulos sin cambios y desafío registrado')

   clean=pg.evaluate("async()=>await TDb.exportAll()")
   old=copy.deepcopy(clean);m=old['meta']
   m['belt']={'holder':'Alba','defenses':2,'sinceTs':1,'lastReason':'Duelo 1v1','surface':'grass'}
   for c in m['hof']['albaChallenges']:c.pop('exhibition',None)
   m['tourney']['albaChallenge'].pop('exhibition',None)
   for f in old['fights']:
    if f.get('isAlbaChallenge'):
     for k in ['isAlbaChallenge','exhibition','context']:f.pop(k,None)

   pg.evaluate("async d=>await TDb.importAll(d)",old)
   pg.reload();pg.wait_for_timeout(900)
   mig=pg.evaluate("""async()=>{
    const s=__TOW_APP__.state;
    return {belt:s.belt,stored:await TDb.getMeta('belt'),alba:s.profiles.some(p=>p.name==='Alba'),fights:s.fights.length,
      exhibition:s.fights.filter(f=>f.exhibition).length};
   }""")
   check(mig['belt'] and mig['belt']['holder']==champ and mig['belt']['defenses']==0,mode+': cargar migra el cinturón')
   check(mig['stored']==mig['belt'] and mig['alba'] and mig['fights']==len(old['fights']) and mig['exhibition']==1,mode+': migración guardada conservando Alba y combates')

   pg.set_input_files('#inp-import-json',{'name':'legacy.json','mimeType':'application/json','buffer':json.dumps(old).encode()})
   pg.wait_for_timeout(900)
   check(pg.evaluate("()=>__TOW_APP__.state.belt.holder")==champ,mode+': importar JSON migra el cinturón')
   hs=pg.evaluate('document.documentElement.scrollWidth-window.innerWidth')
   check(hs<=0,f'{mode}: hscroll {hs}')
   check(not errors,f'{mode}: 0 errores JS {errors}')
   ctx.close()
  b.close()
finally:
 srv.terminate()
print('FALLOS:',len(fails))
sys.exit(1 if fails else 0)
