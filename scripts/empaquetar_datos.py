import json
import sys
from pathlib import Path

carpeta = Path(sys.argv[1] if len(sys.argv) > 1 else "data")
salida = Path(sys.argv[2] if len(sys.argv) > 2 else "js/datos.js")
piezas = {}
for nombre in ["personas", "cubo", "items", "comentarios"]:
    piezas[nombre] = (carpeta / f"{nombre}.csv").read_text(encoding="utf-8")
for nombre in ["hipotesis", "meta"]:
    piezas[nombre] = json.loads((carpeta / f"{nombre}.json").read_text(encoding="utf-8"))
salida.write_text("window.DATOS = " + json.dumps(piezas, ensure_ascii=False) + ";\n", encoding="utf-8")
print("escrito", salida, round(salida.stat().st_size / 1e6, 2), "MB")
