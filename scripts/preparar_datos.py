import argparse, json, re, sys, tempfile, warnings, zipfile
warnings.filterwarnings("ignore", message=".*has match groups.*")
from pathlib import Path
import numpy as np, pandas as pd
sys.path.insert(0, str(Path(__file__).parent))
from catalogo import CAT, MODOS, TIPOS

LIKERT = {"Stimme überhaupt nicht zu": 1, "Stimme eher nicht zu": 2, "Weder noch": 3, "Stimme eher zu": 4, "Stimme voll und ganz zu": 5}
SEXO = {"Weiblich": "mujer", "Männlich": "hombre", "Inter": "diverso"}
GEN = {"Feminin/Weiblich": "mujer", "Maskulin/Männlich": "hombre"}
MUNI = {"Großstadt": "gran ciudad", "Mittel-/Kleinstadt": "ciudad pequeña o mediana", "Vorstadt": "periferia", "Dorf": "pueblo"}
SINO = {"Ja": "sí", "Nein": "no", "Keine Angabe": "sin respuesta"}
RENTA = {"Niedriger als 850€": "< 850 €", "850-1.700€": "850-1.700 €", "1.700-2.800€": "1.700-2.800 €",
         "2.800-4.000€": "2.800-4.000 €", "4.000-6.000€": "4.000-6.000 €", "höher als 6.000€": "> 6.000 €"}
SIN_DATO = "sin dato"
DIMS = {
    "genero": ("Género", ["mujer", "hombre", "diverso"]),
    "limitacion": ("Limitación de movilidad", ["sí", "no"]),
    "renta": ("Renta mensual del hogar", list(RENTA.values())),
    "municipio": ("Tipo de municipio", ["gran ciudad", "ciudad pequeña o mediana", "periferia", "pueblo"]),
    "migracion": ("Origen migrante", ["sí", "no"]),
    "idioma": ("Dificultades con el idioma", ["sí", "no"]),
    "cuidados": ("Cuidados como ocupación principal", ["sí", "no"]),
    "edad": ("Edad", ["18-29", "30-44", "45-59", "60+"]),
    "carnet": ("Carnet de conducir", ["sí", "no"]),
}
W_MODO = {"AMMIVW": "coche", "AMOEVW": "transporte público local", "AMFRW": "bicicleta", "AMZFW": "a pie",
          "AMZFLW": "avión", "AMTAXW": "taxi/VTC", "AMSMW": "bici/patinete compartido"}

TEMAS = {
    "coste": r"teuer|\bkosten|kostet|preis|\bgeld|bezahl|finanz|leisten|gebühr|spritpreis|benzin|bürgergeld|euro",
    "tiempo, horarios y fiabilidad": r"\bzeit\b|zeitaufwand|fahrzeit|reisezeit|pünktlich|verspät|ausfall|takt|fahrplan|zuverlässig|dauert|wartezeit|umsteig|schneller|langsam|verbindung|streik",
    "seguridad y comportamiento de otros": r"\bsicherheit|unsicher|\bangst|gefahr|überfall|belästig|krimin|dunkel|rowdy|aggress|unfall|drogen|betrunken|gewalt|rücksicht|asozial|vorfälle",
    "salud, edad o discapacidad": r"krank|gesundheit|gesundheitlich|behinder|\bälter|rollstuhl|gehbehind|schmerz|operation|handicap|beeinträcht|rücken|\bknie|schlecht sehen|sehschwäche|\bblind|herz|atem",
    "infraestructura y oferta": r"radweg|gehweg|fahrradweg|straße|strasse|infrastruktur|baustell|ausbau|bahnhof|haltestelle|ländlich|auf dem land|kein angebot|angebot|parkplatz|parkgebühr|stau\b|ampel|flughafen",
    "medio ambiente": r"umwelt|klima\b|co2|nachhaltig|emission|abgase|lärm",
    "comodidad, equipaje o niños": r"kinder|gepäck|einkauf|bequem|komfort|\bhund|überfüllt|\bvoll\b|\benge?\b|dreckig|schmutz|\blastenrad|mitnehmen",
    "clima y estaciones": r"wetter|\bregen|\bkalt|hitze|\bheiß|winter|schnee|\bwind\b|sommer",
    "preferencia o hábito": r"\blieber\b|gewohn|bevorzug|\bspaß|gerne|\bgern\b|freiheit|unabhängig|flexibel|keine lust|brauche (ich )?(nicht|kein)|kein führerschein|keinen führerschein|kein auto|kein fahrrad|fahre (grundsätzlich )?kein",
}
NADA = re.compile(r"^\W*(nein|nö|nee|nix|nichts|keine?|keinen|keiner|gut|super|sehr gut|alles gut|ja|-+|\.+|x+|none|n/?a|nicht|nein danke|keine weiteren.*|passt|ok|okay)?\W*$", re.I)

def leer_etiquetas(ruta_r, columnas):
    src = Path(ruta_r).read_text(encoding="utf-8", errors="ignore")
    lab = {int(m.group(1)): m.group(2) for m in re.finditer(r'variable\.labels\[(\d+)\]\s*<-\s*"(.*)"\s*$', src, re.M)}
    return {columnas[i - 1]: t for i, t in lab.items() if 0 < i <= len(columnas)}

def personas(d):
    p = pd.DataFrame({"id": d["id"]})
    nac = pd.to_datetime(d["SDEM01"], errors="coerce").dt.year
    edad = 2024 - nac
    p["edad"] = pd.cut(edad, [17, 29, 44, 59, 120], labels=["18-29", "30-44", "45-59", "60+"]).astype(object)
    g = d["SDEM03"].map(GEN).where(d["SDEM03"].isna() | d["SDEM03"].isin(GEN), "diverso")
    g = g.where(d["SDEM03"].notna(), d["SDEM02"].map(SEXO))
    p["genero"] = g
    p["limitacion"] = d["MB04"].map({"Ja": "sí", "Nein": "no"})
    p["renta"] = d["SDEM09a"].map(RENTA)
    p["municipio"] = d["SDEM04"].map(MUNI)
    p["migracion"] = d["MIG01"].map({"Ja": "sí", "Nein": "no"})
    p["idioma"] = d["MIG08"].map({"Ja": "sí", "Nein": "no"})
    p["cuidados"] = d["SDEM06_4"].map({"Ja": "sí", "Nicht Gewählt": "no"})
    p["carnet"] = d["MB01"].map({"Ja": "sí", "Nein": "no"})
    return p.fillna(SIN_DATO)

def tabla_larga(d):
    partes = []
    for code, (es, tipo, pol) in CAT.items():
        if code not in d.columns:
            print("AVISO: falta", code, file=sys.stderr); continue
        s = d[["id", code]].dropna()
        s = s[s[code].isin(LIKERT)]
        s = pd.DataFrame({"id": s["id"], "item": code, "v": s[code].map(LIKERT)})
        partes.append(s)
    L = pd.concat(partes, ignore_index=True)
    L["modo"] = L["item"].str.extract(r"^(AM[A-Z]+)5")[0].map(MODOS)
    L["tipo"] = L["item"].map(lambda c: TIPOS[CAT[c][1]]); L["pol"] = L["item"].map(lambda c: CAT[c][2])
    L = L[L["pol"] != "n"].copy()
    L["score"] = np.where(L["pol"] == "b", L["v"], 6 - L["v"])
    L["acu"] = (L["score"] >= 4).astype(float)
    return L

def cubo(L):
    g = L.groupby(["id", "modo", "tipo"]).agg(pct=("acu", "mean"), media=("score", "mean"), k=("acu", "size")).reset_index()
    t = L.groupby(["id", "modo"]).agg(pct=("acu", "mean"), media=("score", "mean"), k=("acu", "size")).reset_index()
    t["tipo"] = "todas las barreras"
    c = pd.concat([g, t], ignore_index=True)
    c["pct"] = (100 * c["pct"]).round(1); c["media"] = c["media"].round(2)
    return c[["id", "modo", "tipo", "pct", "media", "k"]]

def items(L, p):
    M = L.merge(p, on="id")
    filas = []
    for dim in DIMS:
        a = M.groupby(["modo", "item", dim]).agg(n=("acu", "size"), pct=("acu", "mean")).reset_index()
        a = a.rename(columns={dim: "grupo"}); a.insert(0, "dim", dim)
        filas.append(a)
    A = pd.concat(filas, ignore_index=True)
    A = A[A["grupo"] != SIN_DATO]
    A["pct"] = (100 * A["pct"]).round(1)
    A["texto"] = A["item"].map(lambda c: CAT[c][0] if CAT[c][2] == "b" else "En desacuerdo con: " + CAT[c][0])
    A["tipo"] = A["item"].map(lambda c: TIPOS[CAT[c][1]])
    return A[["dim", "modo", "item", "texto", "tipo", "grupo", "n", "pct"]]

def comentarios(d, p):
    filas, tot = [], []
    for col, modo in W_MODO.items():
        s = d[["id", col]].dropna(); s[col] = s[col].astype(str).str.strip()
        sust = s[(s[col].str.len() > 12) & ~s[col].str.match(NADA)]
        tot.append(dict(modo=modo, comentarios=len(s), sustantivos=len(sust)))
        for tema, rx in TEMAS.items():
            hit = sust[sust[col].str.contains(rx, case=False, regex=True)]
            filas.append(dict(modo=modo, tema=tema, n=int(len(hit))))
        cod = sust[col].apply(lambda t: any(re.search(rx, t, re.I) for rx in TEMAS.values()))
        filas.append(dict(modo=modo, tema="sin tema asignado", n=int((~cod).sum())))
    return pd.DataFrame(filas), pd.DataFrame(tot)

RNG = np.random.default_rng(2024)

def boot_diff(a, b, B=2000):

    a, b = np.asarray(a, float), np.asarray(b, float)
    if len(a) < 30 or len(b) < 30:
        return None
    da = RNG.choice(a, (B, len(a))).mean(1) - RNG.choice(b, (B, len(b))).mean(1)
    return dict(diff=float(a.mean() - b.mean()), lo=float(np.percentile(da, 2.5)), hi=float(np.percentile(da, 97.5)), na=int(len(a)), nb=int(len(b)))

def boot_did(a1, b1, a0, b0, B=2000):

    arrs = [np.asarray(x, float) for x in (a1, b1, a0, b0)]
    if min(len(x) for x in arrs) < 30:
        return None
    m = [RNG.choice(x, (B, len(x))).mean(1) for x in arrs]
    dd = (m[0] - m[1]) - (m[2] - m[3])
    return dict(diff=float((arrs[0].mean() - arrs[1].mean()) - (arrs[2].mean() - arrs[3].mean())),
                lo=float(np.percentile(dd, 2.5)), hi=float(np.percentile(dd, 97.5)), n=[int(len(x)) for x in arrs])

def hipotesis(C, p, L):
    P = p.set_index("id")
    def vec(modo, tipo, mask=None, col="pct"):
        s = C[(C["modo"] == modo) & (C["tipo"] == tipo)].set_index("id")[col]
        s = s.join(P)
        if mask is not None:
            s = s[mask(s)]
        return s
    def pool(modo, tipos, mask):

        s = L[(L["modo"] == modo) & (L["tipo"].isin(tipos))].groupby("id")["acu"].mean() * 100
        s = s.to_frame("pct").join(P)
        return s[mask(s)]["pct"]
    H = {}
    ok = lambda r: r is not None
    pos = lambda r: ok(r) and r["lo"] > 0

    T1 = {}
    for modo in ["transporte público local", "a pie"]:
        psi = ("psicológica (seguridad, miedo)",); cos = ("coste",)
        f = lambda gen: (lambda s: s["genero"] == gen)
        dpsi = boot_diff(pool(modo, psi, f("mujer")), pool(modo, psi, f("hombre")))
        dcos = boot_diff(pool(modo, cos, f("mujer")), pool(modo, cos, f("hombre"))) if modo != "a pie" else None
        T1[modo] = dict(psicologica=dpsi, coste=dcos)
    ver1 = [pos(v["psicologica"]) for v in T1.values()]
    H["H1"] = dict(titulo="Género y tipo de factor", datos=T1,
                   regla="La brecha mujer-hombre en factores psicológicos es positiva (IC95 % > 0) en transporte público y a pie, y mayor que la de coste.",
                   veredicto="apoyada" if all(ver1) else ("parcial" if any(ver1) else "no apoyada"))

    T2 = {}
    for modo in ["transporte público local", "bicicleta", "coche"]:
        tp = ("infraestructura y servicio", "capacidad")
        T2[modo] = boot_diff(pool(modo, tp, lambda s: s["limitacion"] == "sí"), pool(modo, tp, lambda s: s["limitacion"] == "no"))
    v2 = [pos(T2[m]) for m in ["transporte público local", "bicicleta"]]
    mayor = all(ok(T2[m]) and ok(T2["coche"]) and T2[m]["diff"] > T2["coche"]["diff"] for m in ["transporte público local", "bicicleta"])
    H["H2"] = dict(titulo="Limitación de movilidad y medio de transporte", datos=T2,
                   regla="La diferencia con limitación - sin limitación en infraestructura y capacidad es positiva (IC95 % > 0) en transporte público y bicicleta, y mayor que en coche.",
                   veredicto="apoyada" if all(v2) and mayor else ("parcial" if any(v2) else "no apoyada"))

    T3 = {}
    for modo in MODOS.values():
        a = lambda g, l: pool(modo, tuple(TIPOS.values()), lambda s: (s["genero"] == g) & (s["limitacion"] == l))
        T3[modo] = boot_did(a("mujer", "sí"), a("mujer", "no"), a("hombre", "sí"), a("hombre", "no"))
    n_pos = sum(pos(v) for v in T3.values()); n_ok = sum(ok(v) for v in T3.values())
    H["H3"] = dict(titulo="Género y limitación combinados", datos=T3,
                   regla="El efecto de la limitación (con - sin) es mayor en mujeres que en hombres (diferencia de diferencias con IC95 % > 0).",
                   veredicto="apoyada" if n_pos >= 0.6 * n_ok and n_ok else ("parcial" if n_pos else "no apoyada"))

    T4 = {}
    bajo = lambda s: s["renta"].isin(["< 850 €", "850-1.700 €"]); alto = lambda s: s["renta"].isin(["4.000-6.000 €", "> 6.000 €"])
    for modo in ["coche", "transporte público local", "bicicleta"]:
        c = ("coste",)
        T4[modo] = dict(
            base=boot_diff(pool(modo, c, bajo), pool(modo, c, alto)),
            con_limitacion=boot_did(pool(modo, c, lambda s: bajo(s) & (s["limitacion"] == "sí")), pool(modo, c, lambda s: alto(s) & (s["limitacion"] == "sí")),
                                    pool(modo, c, lambda s: bajo(s) & (s["limitacion"] == "no")), pool(modo, c, lambda s: alto(s) & (s["limitacion"] == "no"))))
    v4 = [pos(v["base"]) for v in T4.values()]
    H["H4"] = dict(titulo="Renta y coste", datos=T4,
                   regla="La diferencia renta baja (< 1.700 €) - renta alta (>= 4.000 €) en factores de coste es positiva (IC95 % > 0); y mayor con limitación de movilidad.",
                   veredicto="apoyada" if all(v4) and all(pos(v["con_limitacion"]) for v in T4.values()) else ("parcial" if any(v4) else "no apoyada"))

    c = ("infraestructura y servicio",); mo = "transporte público local"
    rural = lambda s: s["municipio"].isin(["pueblo", "periferia"]); urb = lambda s: s["municipio"] == "gran ciudad"
    T5 = dict(base=boot_diff(pool(mo, c, rural), pool(mo, c, urb)),
              sin_carnet=boot_diff(pool(mo, c, lambda s: rural(s) & (s["carnet"] == "no")), pool(mo, c, lambda s: urb(s) & (s["carnet"] == "no"))),
              con_carnet=boot_diff(pool(mo, c, lambda s: rural(s) & (s["carnet"] == "sí")), pool(mo, c, lambda s: urb(s) & (s["carnet"] == "sí"))))
    sc, cc = T5["sin_carnet"], T5["con_carnet"]
    H["H5"] = dict(titulo="Lugar de residencia y carnet de conducir", datos=T5,
                   regla="En transporte público, la diferencia pueblo o periferia - gran ciudad en infraestructura y servicio es positiva (IC95 % > 0) y mayor entre quienes no tienen carnet.",
                   veredicto=("apoyada" if pos(T5["base"]) and ok(sc) and ok(cc) and sc["diff"] > cc["diff"] else ("parcial" if pos(T5["base"]) else "no apoyada")))

    t = ("tecnológica e información",)
    grp = lambda s: (s["migracion"] == "sí") & (s["idioma"] == "sí")
    resto = lambda s: ~grp(s) & (s["migracion"] != SIN_DATO)
    T6 = dict(tecnologica=boot_diff(pool(mo, t, grp), pool(mo, t, resto)))
    H["H6"] = dict(titulo="Origen migrante e idioma", datos=T6,
                   regla="En transporte público, las personas de origen migrante con dificultades de idioma puntúan más alto en barreras tecnológicas y de información que el resto (IC95 % > 0).",
                   veredicto="apoyada" if pos(T6["tecnologica"]) else ("no concluyente" if not ok(T6["tecnologica"]) else "no apoyada"))
    return H

def fmt(r, signo=True):

    if r is None:
        return "sin datos suficientes (grupo con menos de 30 personas)"
    n = lambda x: f"{x:+.1f}".replace(".", ",") if signo else f"{x:.1f}".replace(".", ",")
    return f"{n(r['diff'])} pp (IC95 % {r['lo']:.1f} a {r['hi']:.1f})".replace(".", ",")

def lecturas(H):
    h = H["H1"]["datos"]; tp, ap = h["transporte público local"], h["a pie"]
    H["H1"]["lectura"] = (f"En transporte público las mujeres puntúan más que los hombres en factores psicológicos: {fmt(tp['psicologica'])}; "
        f"en coste la diferencia es menor y su intervalo incluye el cero: {fmt(tp['coste'])}. Al caminar no hay diferencia: {fmt(ap['psicologica'])}.")
    h = H["H2"]["datos"]
    H["H2"]["lectura"] = (f"Las personas con limitación puntúan más alto en infraestructura y capacidad en los tres modos: transporte público {fmt(h['transporte público local'])}, "
        f"bicicleta {fmt(h['bicicleta'])} y coche {fmt(h['coche'])}. La diferencia no es mayor en transporte público que en coche.")
    h = H["H3"]["datos"]; neg = [m for m, v in h.items() if v and v["hi"] < 0]
    H["H3"]["lectura"] = (f"No se cumple, y en algunos modos ocurre lo contrario: el efecto de la limitación es menor en mujeres que en hombres en {len(neg)} de {len(h)} modos "
        f"({', '.join(neg)}); en el resto no hay diferencia clara. Es una asociación en la muestra, no una explicación.")
    h = H["H4"]["datos"]
    H["H4"]["lectura"] = (f"Los hogares de renta baja puntúan más en factores de coste que los de renta alta: coche {fmt(h['coche']['base'])}, transporte público {fmt(h['transporte público local']['base'])} "
        f"y bicicleta {fmt(h['bicicleta']['base'])}. Pero la brecha no crece con la limitación de movilidad: en coche y bicicleta es menor.")
    h = H["H5"]["datos"]
    H["H5"]["lectura"] = (f"En transporte público, pueblos y periferias puntúan más que las grandes ciudades en infraestructura y servicio: {fmt(h['base'])}. "
        f"La diferencia no es mayor sin carnet ({fmt(h['sin_carnet'])}, grupo pequeño) que con carnet ({fmt(h['con_carnet'])}).")
    h = H["H6"]["datos"]["tecnologica"]
    H["H6"]["lectura"] = (f"Las personas de origen migrante con dificultades de idioma puntúan más en barreras tecnológicas y de información del transporte público: {fmt(h)}, con solo {h['na'] if h else 0} personas en el grupo.")

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("entrada"); ap.add_argument("--salida", default="data")
    a = ap.parse_args(); ent = Path(a.entrada)
    if ent.suffix == ".zip":
        tmp = tempfile.mkdtemp(); zipfile.ZipFile(ent).extractall(tmp); ent = Path(tmp)
    clean = next(ent.rglob("responses_clean.csv")); raw = next(ent.rglob("responses_raw.csv")); rs = next(ent.rglob("Loading and filtering dataset.R"))
    d = pd.read_csv(clean, low_memory=False)
    out = Path(a.salida); out.mkdir(parents=True, exist_ok=True)
    p = personas(d); L = tabla_larga(d); C = cubo(L); I = items(L, p)
    com, tot = comentarios(d, p)
    H = hipotesis(C, p, L); lecturas(H)
    p.to_csv(out / "personas.csv", index=False, encoding="utf-8")
    C.to_csv(out / "cubo.csv", index=False, encoding="utf-8")
    I.to_csv(out / "items.csv", index=False, encoding="utf-8")
    com.merge(tot, on="modo").to_csv(out / "comentarios.csv", index=False, encoding="utf-8")
    json.dump(H, open(out / "hipotesis.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    base = {m: int(L[L["modo"] == m]["id"].nunique()) for m in MODOS.values()}
    json.dump(dict(personas=int(len(p)), n_modo=base, dims={k: dict(etiqueta=v[0], grupos=v[1]) for k, v in DIMS.items()},
                   tipos=list(TIPOS.values()), modos=list(MODOS.values()),
                   n_afirmaciones=int(len([1 for c in CAT.values() if c[2] != "n"]))), open(out / "meta.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("personas", p.shape, "| cubo", C.shape, "| items", I.shape, "| comentarios", com.shape)
    for k, v in H.items():
        print(k, v["titulo"], "->", v["veredicto"])

if __name__ == "__main__":
    main()
