# Código de Referencia: Taller de Bodegas y Lagos de Datos (TiendaXpress)

> **Fuente original:** `Corte 3/taller_bodegas_lagos/README.txt` y `Corte 3/taller_bodegas_lagos/scripts/` (`00_ejecutar_todo.py` a `09_inmon_mart.py`, incluyendo `02_kimball_ddl.sql`).

---

## 1. Ejecución y orquestación (`README.txt` y `00_ejecutar_todo.py`)

- **Requisitos:** Python 3.10+, `pandas`, `matplotlib` (`pip install pandas matplotlib`).
- **Ejecución completa:** `python3 scripts/00_ejecutar_todo.py`.
- **Orden paso a paso:** `01 -> 03 -> 05 -> 06 -> 07 -> 08 -> 09 -> 04` (el paso `04` va al final porque modifica `fuente_tiendaxpress.db`).
- **Salidas:** `datos/` (bases SQLite y archivos CSV del lakehouse) y `salidas/` (reportes CSV y gráficos PNG).

```python
# 00_ejecutar_todo.py (núcleo de orquestación)
ORDEN = [
    "01_crear_fuente.py", "03_etl_kimball.py", "05_medallon_elt.py",
    "06_calidad_datos.py", "07_preguntas_negocio.py", "08_visualizacion.py",
    "09_inmon_mart.py", "04_demo_scd2.py"
]
for s in ORDEN:
    r = subprocess.run([sys.executable, os.path.join(AQUI, s)], cwd=AQUI)
    if r.returncode != 0:
        sys.exit(f"Fallo en {s}")
```

---

## 2. Generación de la fuente OLTP con errores sembrados (`01_crear_fuente.py`)

Utiliza `random.seed(2026)` para reproducibilidad, `PRAGMA foreign_keys = OFF;` para permitir huérfanos y genera 7 tablas en 3FN (`ciudad`, `categoria`, `producto`, `cliente`, `pedido`, `detalle_pedido`, `pago`) sobre `datos/fuente_tiendaxpress.db`.

### 2.1 DDL de la fuente OLTP (3FN)

```sql
PRAGMA foreign_keys = OFF;   -- OFF a proposito: el sistema fuente NO es perfecto

CREATE TABLE ciudad (id_ciudad INTEGER PRIMARY KEY, nombre TEXT NOT NULL, departamento TEXT NOT NULL);
CREATE TABLE categoria (id_categoria INTEGER PRIMARY KEY, nombre TEXT NOT NULL);
CREATE TABLE producto (id_producto INTEGER PRIMARY KEY, nombre TEXT NOT NULL, id_categoria INTEGER, precio_lista REAL, costo REAL);
CREATE TABLE cliente (id_cliente INTEGER PRIMARY KEY, nombre TEXT, email TEXT, id_ciudad INTEGER, segmento TEXT, fecha_registro TEXT);
CREATE TABLE pedido (id_pedido INTEGER PRIMARY KEY, id_cliente INTEGER, fecha_pedido TEXT, canal TEXT, estado TEXT);
CREATE TABLE detalle_pedido (id_detalle INTEGER PRIMARY KEY, id_pedido INTEGER, id_producto INTEGER, cantidad INTEGER, precio_unitario REAL, descuento REAL);
CREATE TABLE pago (id_pago INTEGER PRIMARY KEY, id_pedido INTEGER, medio TEXT, valor REAL);
```

### 2.2 Lógica de estacionalidad y sembrado de errores

```python
# Estacionalidad: más ventas en noviembre y diciembre (2024-2025)
while True:
    f = inicio + timedelta(days=random.randint(0, 729))
    if f.month in (11, 12) or random.random() < 0.55:
        break

# Errores sembrados en cliente (400 base + 10 duplicados = 410)
for i in random.sample(range(N_CLI), 12): clientes[i][2] = None
for i in random.sample(range(N_CLI), 8):  clientes[i][2] = "correo-invalido"
for i in random.sample(range(N_CLI), 6):  clientes[i][1] = clientes[i][1].upper() + "  "
for i in random.sample(range(N_CLI), 5):  clientes[i][3] = 99
for i in random.sample(range(N_CLI), 5):  clientes[i][4] = random.choice(["hogar", "PYME", "N/A"])
for k in range(10):
    d = list(clientes[k]); d[0] = N_CLI + 1 + k; d[2] = clientes[k][2]; clientes.append(d)

# Errores sembrados en pedido (6,000), detalle_pedido (10,830) y pago (6,000)
for i in random.sample(range(N_PED), 40): pedidos[i][2] = (date(2026,6,1)+timedelta(days=random.randint(0,200))).isoformat()
for i in random.sample(range(N_PED), 25): pedidos[i][2] = None
for i in random.sample(range(N_PED), 30): pedidos[i][1] = MAX_CLI + 500 + i
for i in random.sample(range(len(detalles)), 35): detalles[i][3] = -abs(detalles[i][3])
for i in random.sample(range(len(detalles)), 20): detalles[i][3] = 0
for i in random.sample(range(len(detalles)), 25): detalles[i][4] = None
for i in random.sample(range(len(detalles)), 15): detalles[i][5] = 1.5
for i in random.sample(range(len(detalles)), 20): detalles[i][2] = 777
for i in random.sample(range(len(detalles)), 30):
    d = list(detalles[i]); d[0] = id_det; id_det += 1; detalles.append(d)
for i in random.sample(range(N_PED), 30): pagos[i][3] = round(pagos[i][3] * 1.2, 2)
```

---

## 3. Bodega Kimball: DDL, ETL y SCD Tipo 2 (`02`, `03`, `04`)

### 3.1 DDL del esquema en estrella (`02_kimball_ddl.sql`)

```sql
CREATE TABLE dim_tiempo (
    sk_tiempo      INTEGER PRIMARY KEY,      -- yyyymmdd
    fecha          TEXT NOT NULL,
    anio           INTEGER NOT NULL,
    trimestre      INTEGER NOT NULL,
    mes            INTEGER NOT NULL,
    nombre_mes     TEXT NOT NULL,
    dia_semana     TEXT NOT NULL,
    es_fin_semana  INTEGER NOT NULL
);

CREATE TABLE dim_cliente (
    sk_cliente     INTEGER PRIMARY KEY AUTOINCREMENT,   -- llave sustituta
    id_cliente_nk  INTEGER NOT NULL,                    -- llave natural (del OLTP)
    nombre         TEXT NOT NULL,
    email          TEXT,
    ciudad         TEXT NOT NULL,
    departamento   TEXT NOT NULL,
    segmento       TEXT NOT NULL,
    fecha_inicio   TEXT NOT NULL,
    fecha_fin      TEXT NOT NULL DEFAULT '9999-12-31',
    vigente        INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX ix_dim_cliente_nk ON dim_cliente(id_cliente_nk, vigente);

CREATE TABLE dim_producto (
    sk_producto    INTEGER PRIMARY KEY AUTOINCREMENT,
    id_producto_nk INTEGER NOT NULL,
    nombre         TEXT NOT NULL,
    categoria      TEXT NOT NULL,
    precio_lista   REAL,
    costo          REAL,
    margen_pct     REAL
);

CREATE TABLE dim_canal (
    sk_canal       INTEGER PRIMARY KEY AUTOINCREMENT,
    canal          TEXT NOT NULL UNIQUE
);

CREATE TABLE fact_ventas (
    sk_tiempo       INTEGER NOT NULL REFERENCES dim_tiempo(sk_tiempo),
    sk_cliente      INTEGER NOT NULL REFERENCES dim_cliente(sk_cliente),
    sk_producto     INTEGER NOT NULL REFERENCES dim_producto(sk_producto),
    sk_canal        INTEGER NOT NULL REFERENCES dim_canal(sk_canal),
    id_pedido       INTEGER NOT NULL,                    -- dimension degenerada
    estado_pedido   TEXT NOT NULL,                       -- dimension degenerada
    cantidad        INTEGER NOT NULL,
    precio_unitario REAL NOT NULL,
    descuento_pct   REAL NOT NULL,
    venta_bruta     REAL NOT NULL,                       -- cantidad * precio
    venta_neta      REAL NOT NULL,                       -- bruta * (1 - descuento)
    costo_total     REAL NOT NULL,
    margen          REAL NOT NULL                        -- venta_neta - costo_total
);
CREATE INDEX ix_fact_tiempo   ON fact_ventas(sk_tiempo);
CREATE INDEX ix_fact_cliente  ON fact_ventas(sk_cliente);
CREATE INDEX ix_fact_producto ON fact_ventas(sk_producto);

CREATE TABLE rechazos_etl (
    id_rechazo     INTEGER PRIMARY KEY AUTOINCREMENT,
    tabla_origen   TEXT NOT NULL,
    id_origen      INTEGER,
    motivo         TEXT NOT NULL,
    fecha_carga    TEXT NOT NULL
);

-- Miembro "desconocido" (nunca dejar llaves nulas en el hecho)
INSERT INTO dim_cliente (sk_cliente,id_cliente_nk,nombre,email,ciudad,departamento,segmento,fecha_inicio)
VALUES (-1,-1,'Cliente no identificado',NULL,'Desconocida','Desconocido','Sin clasificar','1900-01-01');
```

### 3.2 Transformación y carga ETL (`03_etl_kimball.py`)

El script ejecuta en orden: `cargar_dim_tiempo` -> `cargar_dim_producto` -> `cargar_dim_canal` -> `cargar_dim_cliente_scd2` -> `cargar_fact_ventas`.

- **Limpieza y SCD Tipo 2 de `dim_cliente`:**
  - Normaliza `nombre` con `.str.strip().str.title()`, valida `email` con regex `^[^@\s]+@[^@\s]+\.[^@\s]+$` (inválidos quedan `NULL`), mapea `segmento` a `Hogar`/`Pyme`/`Corporativo` o `Sin clasificar`, resuelve ciudad huérfana a `Desconocida` y deduplica por `email` conservando el menor `id_cliente`.
  - Si cambia `segmento` o `ciudad` respecto a la versión vigente (`vigente=1 AND sk_cliente<>-1`), cierra la fila anterior (`UPDATE dim_cliente SET fecha_fin=?, vigente=0 WHERE sk_cliente=?`) e inserta una nueva con `fecha_inicio = HOY`.
- **Resolución de hechos y llaves sustitutas (`cargar_fact_ventas`):**
  - Filtra y registra en `rechazos_etl`: duplicados exactos, producto inexistente, `cantidad <= 0`, `precio_unitario IS NULL`, `descuento` fuera de `[0, 1]` y pedidos con fecha nula o `> '2025-12-31'`.
  - Para resolver `sk_cliente` con SCD Tipo 2 en la fecha del pedido:

```python
df = df.merge(dimcl, left_on="id_cliente", right_on="id_cliente_nk", how="left")
df["cubre"] = ((df["fecha_pedido"] >= df["fecha_inicio"]) & (df["fecha_pedido"] <= df["fecha_fin"])).astype(int)
# Preferir la versión que cubre la fecha del pedido; si ninguna, la más antigua
df = df.sort_values(["id_detalle", "cubre", "fecha_inicio"], ascending=[True, False, True]).drop_duplicates("id_detalle", keep="first")
df["sk_cliente"] = df["sk_cliente"].fillna(-1).astype(int)
df["sk_tiempo"] = df["fecha_pedido"].str.replace("-", "").astype(int)
```

### 3.3 Demostración SCD Tipo 2 (`04_demo_scd2.py`)

Actualiza `segmento='Corporativo'` para 15 clientes `'Hogar'` (`id_cliente <= 400`) en `fuente_tiendaxpress.db`, importa `03_etl_kimball` y ejecuta únicamente `etl.cargar_dim_cliente_scd2(dw)`, comprobando que para el mismo `id_cliente_nk` coexisten la fila cerrada (`vigente=0`) y la nueva (`vigente=1`, `fecha_fin='9999-12-31'`).

---

## 4. Lakehouse Medallón en ELT (`05_medallon_elt.py`)

1. **Bronce (ingesta cruda):** lee las 7 tablas OLTP, añade `_fuente = "oltp_tiendaxpress"` y `_ingesta_ts`, guarda CSV en `datos/lakehouse/bronce/` y crea tablas `bronce_*` en `lakehouse.db`. Registra función personalizada `initcap` en SQLite (`lh.create_function('initcap', 1, lambda x: x.strip().title() if x else x)`).
2. **Plata (transformación SQL en 3FN + cuarentena):**

```sql
-- Deduplicación de clientes con función de ventana
CREATE TABLE plata_cliente AS
WITH limpio AS (
  SELECT id_cliente, initcap(nombre) AS nombre_raw,
         CASE WHEN email LIKE '%_@_%._%' AND email NOT LIKE '% %' THEN LOWER(email) END AS email,
         CASE LOWER(TRIM(segmento)) WHEN 'hogar' THEN 'Hogar' WHEN 'pyme' THEN 'Pyme'
              WHEN 'corporativo' THEN 'Corporativo' ELSE 'Sin clasificar' END AS segmento,
         id_ciudad, fecha_registro
  FROM bronce_cliente),
ranked AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY COALESCE(email, 'sin-email-'||id_cliente) ORDER BY id_cliente) AS rn
  FROM limpio)
SELECT r.id_cliente, r.nombre_raw AS nombre, r.email, r.segmento,
       COALESCE(c.ciudad,'Desconocida') AS ciudad, COALESCE(c.departamento,'Desconocido') AS departamento,
       r.fecha_registro
FROM ranked r LEFT JOIN plata_ciudad c USING (id_ciudad)
WHERE rn = 1;

-- Pedidos válidos (cliente inexistente -> -1)
CREATE TABLE plata_pedido AS
SELECT id_pedido,
       CASE WHEN id_cliente IN (SELECT id_cliente FROM plata_cliente) THEN id_cliente ELSE -1 END AS id_cliente,
       fecha_pedido, canal, estado
FROM bronce_pedido
WHERE fecha_pedido IS NOT NULL AND fecha_pedido <= '2025-12-31';

-- Detalle válido y sin duplicados exactos
CREATE TABLE plata_detalle AS
SELECT MIN(d.id_detalle) AS id_detalle, d.id_pedido, d.id_producto, d.cantidad, d.precio_unitario, d.descuento
FROM bronce_detalle_pedido d
WHERE d.cantidad > 0 AND d.precio_unitario IS NOT NULL AND d.descuento BETWEEN 0 AND 1
  AND d.id_producto IN (SELECT id_producto FROM plata_producto)
  AND d.id_pedido  IN (SELECT id_pedido FROM plata_pedido)
GROUP BY d.id_pedido, d.id_producto, d.cantidad, d.precio_unitario, d.descuento;

-- Cuarentena con motivo explícito
CREATE TABLE plata_cuarentena AS
SELECT 'detalle_pedido' AS tabla, d.id_detalle AS id_origen,
  CASE WHEN d.cantidad <= 0 THEN 'Cantidad <= 0'
       WHEN d.precio_unitario IS NULL THEN 'Precio nulo'
       WHEN d.descuento NOT BETWEEN 0 AND 1 THEN 'Descuento fuera de rango'
       WHEN d.id_producto NOT IN (SELECT id_producto FROM plata_producto) THEN 'Producto inexistente'
       WHEN d.id_pedido NOT IN (SELECT id_pedido FROM plata_pedido) THEN 'Pedido invalido (fecha)'
       ELSE 'Detalle duplicado' END AS motivo
FROM bronce_detalle_pedido d
WHERE d.id_detalle NOT IN (SELECT id_detalle FROM plata_detalle);
```

3. **Oro (productos de datos):** crea `oro_ventas_detalle` (tabla ancha con `anio_mes`, `anio`, `venta_neta`, `costo_total`, `margen`), `oro_ventas_mensuales` (agregada excluyendo `CANCELADO`) y `oro_cliente_360` (perfil agregado por cliente con `primera_compra`, `ultima_compra`, `pedidos`, `valor_total`).

---

## 5. Calidad de datos, preguntas de negocio, gráficos e Inmon (`06`–`09`)

### 5.1 Calidad y conciliación (`06_calidad_datos.py`)

- Evalúa 25 reglas (14 en Fuente, 7 en Kimball, 4 en Plata) mediante `regla(con, capa, dimension, nombre, sql_malos, sql_total)` calculando `pct_ok = round(100*(1-malos/total), 2)` y exporta `salidas/reporte_calidad.csv`.
- **Regla de consistencia de pago en fuente:** compara `pago.valor` contra la suma de líneas válidas de `detalle_pedido` con tolerancia `ABS(p.valor - d.t) > 1`.
- **Conciliación:** compara `COUNT(*)`, `ROUND(SUM(venta_neta),2)` y `ROUND(SUM(margen),2)` entre `fact_ventas` (Kimball) y `oro_ventas_detalle` (Medallón), validando `abs(diferencia) < 1` y exportando `salidas/conciliacion.csv`.

### 5.2 Preguntas de negocio duales (`07_preguntas_negocio.py`)

Ejecuta las 8 consultas (P1–P8) sobre `dw_kimball.db` (filtrando `estado_pedido <> 'CANCELADO'`, salvo P7) y `lakehouse.db` (filtrando `estado <> 'CANCELADO'`, salvo P7), guardando `salidas/pn_P1.csv`..`pn_P8.csv` y comprobando `dk.reset_index(drop=True).equals(dl.reset_index(drop=True))`.
- En **P5** y **P8** sobre Medallón usa `COALESCE(segmento,'Sin clasificar')` y `COALESCE(ciudad,'Desconocida')` para igualar el comportamiento del miembro `-1` de Kimball cuando `LEFT JOIN plata_cliente` no encuentra cliente.
- En **P6** consulta `oro_cliente_360 WHERE id_cliente <> -1` en Medallón y `fact_ventas JOIN dim_cliente WHERE id_cliente_nk <> -1` en Kimball.

### 5.3 Visualización (`08_visualizacion.py`)

Usa `matplotlib.use("Agg")` (sin GUI) y genera 4 gráficos a 170 dpi en `salidas/`:
1. `graf_1_estacionalidad.png`: líneas 2024 vs. 2025 desde `fact_ventas JOIN dim_tiempo`.
2. `graf_2_margen_categoria.png`: barras horizontales de margen en valor con etiqueta directa de `% de margen` desde `oro_ventas_detalle`.
3. `graf_3_canal.png`: barras agrupadas por canal y año desde `oro_ventas_detalle`.
4. `graf_4_calidad.png`: barras horizontales de `% de incumplimiento` (`100 - pct_ok`) y conteo de filas fallidas en la Fuente a partir de `reporte_calidad.csv`.

### 5.4 Enfoque Inmon (`09_inmon_mart.py`)

Adjunta `lakehouse.db` (`ATTACH DATABASE ... AS lh`), materializa las tablas `edw_*` (3FN) copiando desde `lh.plata_*`, y deriva exclusivamente desde `edw_*` el data mart dependiente (`dm_dim_ciudad`, `dm_dim_categoria`, `dm_fact_ventas_ciudad_categoria`) usando `ROW_NUMBER() OVER (...)` para llaves sustitutas. Al final concilia `SUM(venta_neta)` contra `fact_ventas WHERE estado_pedido <> 'CANCELADO'` en `dw_kimball.db`.

---

## Puntos clave y trampas frecuentes

- **Unicidad de `email` con `NULL` en SQL (`05_medallon_elt.py`):** en `ROW_NUMBER() OVER (PARTITION BY COALESCE(email, 'sin-email-'||id_cliente) ORDER BY id_cliente)`, el truco `'sin-email-'||id_cliente` evita que todos los clientes con `email IS NULL` colisionen en la misma partición y se eliminen como duplicados.
- **`LEFT JOIN` vs. `INNER JOIN` en `oro_ventas_detalle` y `dm_fact_ventas_ciudad_categoria`:** al unir con `plata_cliente` o `edw_cliente`, se usa `LEFT JOIN` porque los pedidos de clientes inexistentes tienen `id_cliente = -1` (que no existe en `plata_cliente`), evitando perder ventas válidas.
- **Orden de prioridad en `CASE` de `plata_cuarentena`:** si una fila incumple varias reglas simultáneamente (p. ej., cantidad negativa y pedido inválido), queda clasificada bajo la primera condición verdadera del `CASE`.
- **Cálculo de trimestre en SQLite sin `dim_tiempo` (`07_preguntas_negocio.py`):** mientras Kimball lee directamente `t.trimestre`, Medallón debe calcular `((CAST(SUBSTR(anio_mes,6,2) AS INTEGER)-1)/3)+1`.
- **SQLite sin `INITCAP` nativo:** el script `05_medallon_elt.py` registra una UDF en Python (`lh.create_function('initcap', ...)`) para replicar el `.str.strip().str.title()` del ETL de Kimball.
- **Tolerancia numérica en punto flotante:** tanto en calidad (`ABS(margen-(venta_neta-costo_total)) > 0.01`) como en conciliación (`abs(diferencia) < 1`), se usan umbrales de tolerancia en lugar de igualdad exacta de `REAL`.
