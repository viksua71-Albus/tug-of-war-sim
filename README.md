# Sogatira Sim 1v1 (v1.1)

Simulador web estático (PWA para PC, español de España, sin micrófono) de **Sogatira 1 contra 1 (Tug of War)** con motor biomecánico real de tracción, agarre y fricción por superficie.

## Características principales
- **Motor biomecánico real (`engine.js`):** posición continua de la cinta central de `-4,0 m` (victoria Rojo) a `+4,0 m` (victoria Azul), fuerza de tracción `kgf`, 3 superficies (**Indoor/Tarima**, **Césped oficial TWIF**, **Tierra/Arena**), 3 fatigas musculares independientes en vivo (**Agarre**, **Cuádriceps**, **Espalda baja**), táctica automática por fases (*Anclaje defensivo*, *Tirón explosivo*, *Ritmo de desgaste*) y faltas oficiales TWIF (*Sitting*, *Grounding*, *Locking*; 3 avisos = `DQ`).
- **Escenario SVG proporcionado y telemetría en vivo (`arena.js`):** competidores de cuerpo completo con cinemática inversa de 2 huesos, inclinación dinámica realista, marcas de deslizamiento, bandera central, líneas de victoria iluminadas y gráfica dual de posición y tensión `kgf`.
- **Torneos y PPV:** Doble Eliminación oficial con *Bracket Reset*, Eliminación Directa, Modo Liga + Playoffs Top 4, divisiones de peso + Open, cuenta atrás PPV (`Europe/Madrid`) con pantalla completa y descarga de póster PNG `1200×675`.
- **Persistencia, parte médico real y Salón de la Fama:** IndexedDB + Exportar/Importar JSON, curación progresiva real (curva exponencial de 21 días), bajas médicas con cuenta atrás real, protección permanente de 🔒 Alba, ELO permanente, Comparador Radar de 6 ejes y Laboratorio de 100 duelos.

## Demo en vivo
https://viksua71-albus.github.io/tug-of-war-sim/

## Novedades v1.1
- **Programador manual de la cuenta atrás PPV** (pestaña Torneo): título, fecha y hora peninsular (`Europe/Madrid`, CET/CEST real), botón «📅 Programar», accesos rápidos y «✖ Quitar / Sin fecha». Persistente en IndexedDB y en Exportar/Importar JSON, sin parpadeos.
- **Estabilidad y caída al suelo**: `balance` 0–100 y postura `standing` / `stumbling` / `fallen`. Si el rival supera claramente la resistencia del defensor, este tropieza (rodilla al suelo, −45 % de tracción) y puede caer y ser arrastrado (−75 % de tracción), con posible falta TWIF por seguir en el suelo, registro en directo, `fallsA`/`fallsB` y riesgo de contusión/abrasión en el parte médico.
