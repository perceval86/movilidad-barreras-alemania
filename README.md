# Quién queda fuera de la movilidad

Visualización interactiva de las barreras percibidas para desplazarse en Alemania (encuesta de 2024, 3.692 personas, siete medios de transporte), según género, limitación de movilidad, renta, origen, idioma, lugar de residencia, cuidados, edad y carnet de conducir.

Proyecto de la **Práctica final** de *Visualización de datos* (Máster de Ciencia de Datos, UOC).

- **Visualización en línea:** https://perceval86.github.io/movilidad-barreras-alemania/
- **Repositorio:** https://github.com/perceval86/movilidad-barreras-alemania

## Qué contiene

| Sección | Pregunta que responde |
|---|---|
| 1. Panorama | ¿Qué tipo de barreras pesa más y para quién? Mapa de calor con vista de diferencias |
| 2. Brecha | ¿Cuánto separa a dos grupos, y es una diferencia fiable? Medias con IC 95 % |
| 3. Cruces | ¿Qué pasa cuando se suman condiciones (p. ej. género × limitación)? |
| 4. Afirmaciones | ¿Qué barreras concretas explican la brecha? |
| 5. Hipótesis | Seis hipótesis contrastadas con regla previa y veredicto honesto |
| 6. Comentarios | Lo que el cuestionario cerrado no recoge (texto libre, codificación aproximada) |

Accesibilidad: HTML semántico, navegación con teclado (flechas dentro de los mapas), tooltips al enfocar, vista de tabla en cada gráfico, tema claro/oscuro, paleta validada para daltonismo, trama en grupos pequeños y respeto a `prefers-reduced-motion`.

## Ejecutar en local

No hay nada que instalar ni servidor que levantar: D3 y los datos van incluidos en `js/`. Basta con abrir `index.html` en el navegador (doble clic).

Si prefieres servirlo: `python -m http.server 8000` y abrir http://localhost:8000.

## Publicar (sin registro para quien lo visita)

**GitHub Pages:** el repositorio es público y Pages está activado desde la rama `main`, carpeta `/ (root)`. La web está en https://perceval86.github.io/movilidad-barreras-alemania/. Para replicarlo en otro repositorio: subir todos los ficheros y, en *Settings → Pages*, elegir esa rama y carpeta.

**Surge.sh:** `npm install -g surge && surge .`

## Reproducir los datos

Descargar el ZIP del conjunto original desde Zenodo y ejecutar:

```bash
pip install pandas numpy
python scripts/preparar_datos.py <ruta al zip> --salida data
```

Genera `personas.csv`, `cubo.csv`, `items.csv`, `comentarios.csv`, `hipotesis.json` y `meta.json`. Para que la página los use sin servidor se empaquetan en `js/datos.js`:

```bash
python scripts/empaquetar_datos.py data js/datos.js
```

El contraste de hipótesis usa *bootstrap* (2.000 remuestreos, semilla fija).

## Método y límites

- Cada bloque de barreras lo contestan solo quienes decidieron **no** usar ese medio la última semana.
- Medida: % medio de afirmaciones con acuerdo (4 o 5 de 5), tras invertir las favorables; también la media de 1 a 5.
- Tipos de factor y polaridad de cada afirmación: clasificación propia. Textos traducidos del alemán.
- No hay ponderación: describe la muestra, no la población alemana. Las diferencias son asociaciones, no causas.
- Grupos con menos de 30 personas se muestran con trama y no deben interpretarse.

## Licencias

Código: MIT (`LICENSE`). Datos originales: CC BY 4.0, Jäntsch et al. (2026), doi:10.5281/zenodo.18682045. Ver `NOTICE.md`.
