# Sogatira Sim 1v1 (v1.6.3)

Simulador web estático (PWA para PC, español de España, sin micrófono) de **Sogatira 1 contra 1 (Tug of War)** con motor biomecánico real de tracción, agarre y fricción por superficie.

## Características principales
- **Motor biomecánico real (`engine.js`):** posición continua de la cinta central de `-4,0 m` (victoria Rojo) a `+4,0 m` (victoria Azul), fuerza de tracción `kgf`, 3 superficies (**Indoor/Tarima**, **Césped oficial TWIF**, **Tierra/Arena**), 3 fatigas musculares independientes en vivo (**Agarre**, **Cuádriceps**, **Espalda baja**), táctica automática por fases (*Anclaje defensivo*, *Tirón explosivo*, *Ritmo de desgaste*) y faltas oficiales TWIF (*Sitting*, *Grounding*, *Locking*; 3 avisos = `DQ`).
- **Escenario SVG proporcionado y telemetría en vivo (`arena.js`):** competidores de cuerpo completo con cinemática inversa de 2 huesos, inclinación dinámica realista, marcas de deslizamiento, bandera central, líneas de victoria iluminadas y gráfica dual de posición y tensión `kgf`.
- **Torneos y PPV:** Doble Eliminación oficial con *Bracket Reset*, Eliminación Directa, Modo Liga + Playoffs Top 4, divisiones de peso + Open, cuenta atrás PPV (`Europe/Madrid`) con pantalla completa y descarga de póster PNG `1200×675`.
- **Persistencia, parte médico real y Salón de la Fama:** IndexedDB + Exportar/Importar JSON, curación progresiva real (curva exponencial de 21 días), bajas médicas con cuenta atrás real, protección permanente de 🔒 Alba, ELO permanente, Comparador Radar de 6 ejes y Laboratorio de 100 duelos.

## Demo en vivo
https://viksua71-albus.github.io/tug-of-war-sim/

## Novedades v1.2
- **Programador manual de la cuenta atrás PPV** (pestaña Torneo): título, fecha y hora peninsular (`Europe/Madrid`, CET/CEST real), botón «📅 Programar», accesos rápidos y «✖ Quitar / Sin fecha». Persistente en IndexedDB y en Exportar/Importar JSON, sin parpadeos.
- **Estabilidad y caída al suelo**: `balance` 0–100 y postura `standing` / `stumbling` / `fallen`. Si el rival supera claramente la resistencia del defensor, este tropieza (rodilla al suelo, −45 % de tracción) y puede caer y ser arrastrado (−75 % de tracción), con posible falta TWIF por seguir en el suelo, registro en directo, `fallsA`/`fallsB` y riesgo de contusión/abrasión en el parte médico.

## Novedades v1.2
- **Protocolo arbitral de salida y salidas en falso:** secuencia oficial `¡COJAN CUERDA! → ¡TENSEN! → ¡TIREN!`, salidas en falso como aviso TWIF (3 = DQ) e impulso inicial por mejor reacción.
- **Deslizamiento de cuerda (*Rope Slip*) y desgaste de palma (`palmWear`):** pérdida brusca de `0,30–0,75 m`, efecto visual de fricción en manos, desgaste de palma persistente entre tirones (barra «✋ Palma» en HUD) y riesgo real de abrasión palmar.
- **Colapso muscular (*Burnout*):** al caer cualquier fatiga por debajo del 20 %, fuerza cambio a *Anclaje defensivo* (y en cuádriceps provoca pérdida de estabilidad).
- **Revisión arbitral en directo sin spoilers (`📺 REVISIÓN ARBITRAL EN CURSO`):** en finales milimétricos o 3.er aviso TWIF dudoso, bloquea marcador, veredicto y parte médico hasta el dictamen oficial.
- **Clima/Terreno (`Seco` / `Lluvia` / `Barro intenso`) y Replay a cámara lenta (`0,25×` / `0,5×`):** modifica la fricción `μ` y el escenario SVG, con repetición en vivo de los últimos segundos decisivos sin alterar el resultado.

### Novedades v1.3
- **Huella y desgaste real del terreno (*Ground Rutting*):** excavación de huellas de talones (`rutDepth` 0–100 %) en césped/tierra/barro con bonus de fricción estática (+12 % a +16 %), penalización de −15 % si el rival te arranca fuera de la huella y surcos visibles en el SVG persistentes entre tirones de `Bo3`/`Bo5`.
- **Tensión elástica y efecto látigo (*Rope Whip*):** onda elástica real en la cuerda SVG y desestabilización del atacante cuando cede la tensión de golpe.
- **Estilos reales de tiro por antropometría y superficie:** `⚓ Anclaje bajo`, `📐 Tiro alto de espalda` y `⚡ Arranque corto explosivo` con modificadores reales y pills en el HUD y ficha.
- **Estrategia real de Supermatch (*Frescura Supermatch* en Bo3/Bo5):** fatiga residual proporcional entre tirones diferenciando `⚡ Relámpago` (<6 s) vs `🔥 Guerra` (>20 s).
- **Fatiga láctica crítica (>45 s) + Límite oficial opcional de 90 s:** `🔥 ZONA LÁCTICA` y cuenta atrás `⏱️ ÚLTIMOS 15 s · DESEMPATE POR METROS`.

### Novedades v1.4
- **Ángulo real de inclinación corporal y falta por «Sentarse» (*Lean Angle & Sitting Foul*, `📐 Inclinación`):** ángulo dinámico de `48°` a `18°` reflejado en la pose SVG y en el HUD; tumbarse multiplica la tracción, pero caer por debajo de `20°` al patinar o soltar tensión provoca falta TWIF real por *Sitting*.
- **Falta oficial de «Bloqueo de cuerda» (*Rope Lock*):** cuando el agarre o la palma están al límite en *Anclaje*, riesgo real de bloqueo ilegal contra brazo/axila (`🪢 Bloqueo de cuerda`), integrado en faltas/revisión arbitral sin spoilers y con carga médica sobre hombro/antebrazo.
- **Cadencia de pasos atrás vs tirones bruscos (*Step-Back Cadence*):** alternancia automática entre `👣 Pasos coordinados` (estabilidad en lluvia/barro) y `💥 Tirones agresivos` (mayor arranque de huella a costa de desgaste y resbalón).
- **Reincorporación tras caída (*Scramble Recovery*):** intento real de levantarse sobre la marcha (`🔄 REINCORPORACIÓN`) si cae lejos de la derrota (`< 2,6 m`) conservando piernas/espalda, cediendo terreno real o fallando en barro intenso.
- **Calambre o tirón agudo en mitad de la tirada (*In-Match Muscle Cramp*):** en *Zona Láctica* o Supermatch con baja frescura, `⚡ CALAMBRE EN CUÁDRICEPS` / `⚡ TIRÓN EN ESPALDA BAJA` en directo que desploma la tracción temporalmente y se traslada al parte médico oficial con días de baja reales.

### Novedades v1.5 — Competición por Equipos (2v2, 4v4 y 8v8 TWIF)
- **Selector de modalidad en Combate (`1v1`, `2v2`, `4v4`, `8v8 TWIF`):** alineaciones completas con auto-reparto equilibrado por peso/OVR, colocación automática del **Ancla (`⚓`)**, nombres editables, suma oficial de pesos TWIF y completado de huecos de prueba en 1 clic sin tocar nunca a 🔒 Alba ni a la plantilla existente.
- **Motor físico real de equipos:** rol de `⚓ Ancla` atrás (mayor estabilidad/frenado a costa de carga lumbar/hombro), `🤝 Sincronización colectiva` (0–100 %) que multiplica la tracción al tirar en bloque y cae ante resbalones/caídas/calambres individuales, faltas colectivas TWIF (`X/3`) con revisión arbitral sin spoilers y parte médico individualizado del equipo.
- **Arena SVG multi-tirador:** fila completa de 2, 4 u 8 tiradores por lado con proporciones humanas limpias, distintivo `⚓` y cuerda sobre el hombro del Ancla, caídas/calambres por miembro y HUD de peso total + sincronización.
- **Torneo por Equipos:** alterna en Torneo entre `1v1` y `2v2` / `4v4` / `8v8 TWIF` con cuadros de Doble Eliminación, Eliminación Directa o Liga por equipos sin corromper el Salón de la Fama individual.

## Corrección v1.6.1
- Recuperación nocturna progresiva: los tiradores conservan desgaste visible y pérdida de fuerza entre cruces.
- La revisión médica del torneo retira principalmente por lesiones graves reales. Las lesiones leves o moderadas surgidas durante la velada reciben tratamiento y permiten continuar con penalización; las bajas médicas en tiempo real se mantienen en el resumen médico.
- Tratamiento ampliado antes de la Gran Final para que un W.O. en ese cruce sea excepcional.
- Equipos: corregidos el arrastre del cansancio nocturno y el cálculo del límite TWIF previo al cruce; prioridad a reservas legales y cambios entre tiradas respetando siempre el peso de la categoría.

## Corrección v1.6.2

- Carga masiva tolerante: detecta cada campo por su contenido, descarta el índice inicial y acepta coma, punto y coma, tabulador, · y |, con decimales españoles y avisos para datos opcionales ausentes.

## Corrección v1.6.3

- La superpelea contra 🔒 Alba es una exhibición y no modifica el cinturón, los títulos ni las defensas. El ganador del torneo recibe siempre el cinturón. Los datos anteriores se corrigen al cargar o importar.
