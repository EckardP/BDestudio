# Taller Práctico: Bodegas y Lagos de Datos (Kimball, Medallón e Inmon — Caso TiendaXpress)

> **Fuente original:** `Corte 3/Taller_Bodegas_y_Lagos_de_Datos.txt` (Taller práctico · Bodegas y lagos de datos — Bases de Datos Avanzadas, Versión 1.0 · 2026).

---

## 1. Arquitectura general y requisitos técnicos

El taller construye tres rutas analíticas independientes a partir de una misma fuente OLTP con errores sembrados (semilla fija `random.seed(2026)` para reproducibilidad exacta):

| Arquitectura | Rol en el taller | Patrón de migración | Scripts |
| :--- | :--- | :--- | :--- |
| **Kimball** | Bodega dimensional (esquema estrella, llaves sustitutas, SCD tipo 2) | **ETL** (Python + SQL) | `02_kimball_ddl.sql`, `03_etl_kimball.py`, `04_demo_scd2.py` |
| **Medallón** | Lakehouse con capas Bronce, Plata y Oro | **ELT** (carga cruda + SQL en motor) | `05_medallon_elt.py` |
| **Inmon** | EDW normalizado (3FN desde Plata) + data mart dependiente | SQL desde el EDW | `09_inmon_mart.py` |

### 1.1 Requisitos y entorno

- **Python** 3.10+ (`pandas` 2.x, `matplotlib` 3.x) y **SQLite** 3.35+ (requiere soporte de funciones de ventana como `ROW_NUMBER() OVER (...)`).
- Instalación: `pip install pandas matplotlib`.
- **Decisión técnica:** SQLite y archivos CSV reemplazan motores/formatos pesados (PostgreSQL/Snowflake/Delta Lake/Parquet) manteniendo idénticos los conceptos arquitectónicos.

### 1.2 Orden estricto de ejecución y flujo de artefactos

```text
01_crear_fuente.py       -> escribe datos/fuente_tiendaxpress.db
03_etl_kimball.py        -> lee fuente + 02_kimball_ddl.sql -> escribe datos/dw_kimball.db
05_medallon_elt.py       -> lee fuente -> escribe datos/lakehouse/{bronce,plata,oro}/*.csv y datos/lakehouse.db
06_calidad_datos.py      -> lee fuente, Kimball, lakehouse -> escribe salidas/reporte_calidad.csv, conciliacion.csv
07_preguntas_negocio.py  -> lee Kimball, lakehouse -> escribe salidas/pn_P1..P8.csv
08_visualizacion.py      -> lee Kimball, lakehouse, reporte_calidad -> escribe salidas/graf_*.png
09_inmon_mart.py         -> lee lakehouse (plata), Kimball -> escribe datos/inmon_dw.db
04_demo_scd2.py          -> lee/MODIFICA fuente y actualiza dim_cliente en dw_kimball.db (siempre al final)
```

---

## 2. Base de datos fuente (OLTP) y perfilado

### 2.1 Modelo relacional (3FN) sin llaves foráneas activas

Se ejecuta con `PRAGMA foreign_keys = OFF;` para simular sistemas heredados que permiten inconsistencias.

```text
ciudad 1---* cliente 1---* pedido 1---* detalle_pedido *---1 producto *---1 categoria
                                  |
                                  1---1 pago
```

| Tabla | Descripción | Filas exactas | Llave |
| :--- | :--- | ---: | :--- |
| `ciudad` | Ciudades y departamentos | 6 | `id_ciudad` |
| `categoria` | Categorías de producto | 5 | `id_categoria` |
| `producto` | Catálogo con precio de lista y costo | 18 | `id_producto` |
| `cliente` | Clientes con segmento y ciudad | 410 | `id_cliente` |
| `pedido` | Encabezado: cliente, fecha (2024–2025, estacionalidad nov–dic), canal, estado | 6,000 | `id_pedido` |
| `detalle_pedido` | Líneas: producto, cantidad, precio, descuento | 10,830 | `id_detalle` |
| `pago` | Medio (`Tarjeta`, `PSE`, `Efectivo`) y valor por pedido | 6,000 | `id_pago` |

### 2.2 Errores de calidad sembrados

| Tabla | Error sembrado | Dimensión de calidad | Cantidad |
| :--- | :--- | :--- | :--- |
| `cliente` | Correo nulo | Completitud | 12 |
| `cliente` | Correo sin formato válido (`correo-invalido`) | Validez | 8 (9 al contar duplicados) |
| `cliente` | Nombre en mayúsculas y con espacios | Validez / consistencia | 6 |
| `cliente` | Ciudad inexistente (`id_ciudad = 99`) | Integridad referencial | 5 |
| `cliente` | Segmento mal escrito o `N/A` (`hogar`, `PYME`, `N/A`) | Validez | 5 |
| `cliente` | Cliente duplicado (mismo correo, otro id) | Unicidad | 10 |
| `pedido` | Fecha posterior al corte `2025-12-31` (futura) | Oportunidad / validez | 40 |
| `pedido` | Fecha nula | Completitud | 25 |
| `pedido` | Cliente inexistente | Integridad referencial | 30 |
| `detalle_pedido` | Cantidad negativa | Validez | 35 |
| `detalle_pedido` | Cantidad cero | Validez | 20 |
| `detalle_pedido` | Precio nulo | Completitud | 25 |
| `detalle_pedido` | Descuento mayor al 100 % (`1.5`) | Validez | 15 |
| `detalle_pedido` | Producto inexistente (`777`) | Integridad referencial | 20 |
| `detalle_pedido` | Línea duplicada exacta (doble carga) | Unicidad | 30 |
| `pago` | Valor 20 % mayor que el pedido | Consistencia | 30 |

### 2.3 Consultas SQL de perfilado

```sql
-- 1. Nulos por columna importante
SELECT SUM(email IS NULL) AS email_nulo FROM cliente;
SELECT SUM(fecha_pedido IS NULL) AS fecha_nula FROM pedido;
SELECT SUM(precio_unitario IS NULL) AS precio_nulo FROM detalle_pedido;

-- 2. Valores distintos de columna categórica
SELECT segmento, COUNT(*) FROM cliente GROUP BY segmento ORDER BY 2 DESC;

-- 3. Rangos sospechosos
SELECT MIN(cantidad), MAX(cantidad), MIN(descuento), MAX(descuento) FROM detalle_pedido;
SELECT MIN(fecha_pedido), MAX(fecha_pedido) FROM pedido;

-- 4. Huérfanos (integridad referencial)
SELECT COUNT(*) FROM cliente WHERE id_ciudad NOT IN (SELECT id_ciudad FROM ciudad);
SELECT COUNT(*) FROM pedido WHERE id_cliente NOT IN (SELECT id_cliente FROM cliente);

-- 5. Duplicados
SELECT email, COUNT(*) FROM cliente WHERE email IS NOT NULL GROUP BY email HAVING COUNT(*) > 1;
```

---

## 3. Arquitectura 1: Bodega Kimball (ETL)

### 3.1 Diseño dimensional en cuatro pasos

1. **Proceso de negocio:** Ventas en línea.
2. **Granularidad:** Una línea de pedido.
3. **Dimensiones:** `dim_tiempo`, `dim_cliente` (SCD Tipo 2), `dim_producto`, `dim_canal`; más `id_pedido` y `estado_pedido` como **dimensiones degeneradas** en `fact_ventas`.
4. **Hechos:** `cantidad`, `precio_unitario`, `descuento_pct`, `venta_bruta`, `venta_neta`, `costo_total`, `margen`.

- **Decisiones clave del DDL (`02_kimball_ddl.sql`):**
  - Llaves sustitutas autoincrementales (`sk_cliente`, `sk_producto`, `sk_canal`) y llave entera `yyyymmdd` (`sk_tiempo`).
  - Columnas de vigencia en `dim_cliente`: `fecha_inicio`, `fecha_fin DEFAULT '9999-12-31'`, `vigente DEFAULT 1`.
  - **Miembro «Desconocido» (`sk_cliente = -1`)** preinsertado para evitar llaves nulas en `fact_ventas`.
  - Tabla de auditoría `rechazos_etl` para registrar cada fila descartada con su motivo y fecha.

### 3.2 Reglas de calidad en el ETL (`03_etl_kimball.py`)

| Regla de calidad | Tratamiento | Tabla afectada |
| :--- | :--- | :--- |
| Detalle duplicado exacto | Rechazar (conservar el primero) | `fact_ventas` |
| Producto inexistente | Rechazar | `fact_ventas` |
| Cantidad <= 0 | Rechazar | `fact_ventas` |
| Precio nulo | Rechazar | `fact_ventas` |
| Descuento fuera de `[0, 1]` | Rechazar | `fact_ventas` |
| Pedido con fecha nula o futura (`> 2025-12-31`) | Rechazar pedido y sus líneas | `fact_ventas` |
| Cliente inexistente en el pedido | Asignar miembro `-1` y auditar | `fact_ventas` |
| Correo con formato inválido | Dejar `NULL` (no inventar el dato) | `dim_cliente` |
| Nombre en mayúsculas o con espacios | Corregir (`strip` y `title`) | `dim_cliente` |
| Segmento mal escrito | Normalizar a catálogo; no reconocido -> `Sin clasificar` | `dim_cliente` |
| Ciudad inexistente | Asignar `Desconocida` | `dim_cliente` |
| Cliente duplicado (mismo correo) | Rechazar el de mayor `id_cliente` | `dim_cliente` |

### 3.3 Resultados esperados del ETL y demostración SCD Tipo 2

- **`03_etl_kimball.py`:** `dim_cliente` carga **401 nuevos** (más el miembro `-1` = 402 filas vigentes), `fact_ventas` carga **10,579 filas** de 10,830 líneas fuente. Auditoría en `rechazos_etl`:
  - Fecha nula o futura: 65 (pedidos)
  - Cantidad <= 0: 55
  - Detalle duplicado: 30
  - Cliente inexistente -> mapeado a `-1`: 29 (pedidos)
  - Precio nulo: 25
  - Producto inexistente: 20
  - Descuento fuera de rango: 15
  - Cliente duplicado (mismo email): 9
- **`04_demo_scd2.py`:** cambia `segmento` de `'Hogar'` a `'Corporativo'` a 15 clientes en la fuente y reejecuta `cargar_dim_cliente_scd2`. Cierra la versión anterior (`fecha_fin = HOY`, `vigente = 0`) e inserta una nueva fila (`fecha_inicio = HOY`, `fecha_fin = '9999-12-31'`, `vigente = 1`). Las ventas históricas en `fact_ventas` permanecen ligadas a la llave sustituta antigua (`Hogar`).

---

## 4. Arquitectura 2: Lakehouse Medallón (ELT)

El pipeline (`05_medallon_elt.py`) implementa **ELT**: carga los datos crudos tal cual en Bronce y ejecuta todas las transformaciones en SQL dentro del motor (`lakehouse.db`), exportando cada capa también a CSV en `datos/lakehouse/{bronce,plata,oro}/`.

| Capa | Tablas generadas | Filas esperadas | Regla principal |
| :--- | :--- | :--- | :--- |
| **Bronce** | `bronce_{ciudad,categoria,producto,cliente,pedido,detalle_pedido,pago}` | 6 / 5 / 18 / 410 / 6,000 / 10,830 / 6,000 | Copia fiel sin corregir + metadatos de linaje `_fuente` y `_ingesta_ts` |
| **Plata** | `plata_cliente`, `plata_producto`, `plata_pedido`, `plata_detalle`, `plata_cuarentena` | 401 / 18 / 5,935 / 10,579 / 251 | Depurada, normalizada (3FN); cada línea rechazada queda en `plata_cuarentena` con su motivo |
| **Oro** | `oro_ventas_detalle`, `oro_ventas_mensuales`, `oro_cliente_360` | 10,579 / 360 / 401 | Tablas listas para negocio (ancha, agregada mensual y perfil de cliente) |

- **Cuarentena (251 líneas):** corresponde a `10,830 - 10,579 = 251` líneas (incluye líneas rechazadas por reglas propias más las arrastradas por los 65 pedidos con fecha inválida).
- **Ventaja del ELT:** si cambia una regla de negocio (p. ej., límite de descuento), se reprocesa desde Bronce hacia Plata y Oro sin volver a extraer de la fuente OLTP.

---

## 5. Arquitectura 3: Enfoque Inmon (EDW + Data Mart dependiente)

El script `09_inmon_mart.py` usa la capa **Plata** (normalizada en 3FN y depurada) como equivalente conceptual del **EDW** corporativo (`edw_ciudad`, `edw_cliente`, `edw_producto`, `edw_pedido`, `edw_detalle`) y deriva exclusivamente desde el EDW un data mart dependiente (`dm_dim_ciudad`, `dm_dim_categoria`, `dm_fact_ventas_ciudad_categoria` con **819 filas**).

- **Conciliación Inmon vs. Kimball (excluyendo cancelados):** `venta_neta = 6,245,705,350.00` en ambos -> `cuadra: True`.

| Pregunta | Kimball | Inmon |
| :--- | :--- | :--- |
| **¿Qué se construyó primero?** | Data marts dimensionales | EDW normalizado (3FN) |
| **¿De dónde se alimentan los marts?** | Directamente del *staging*, con dimensiones conformadas | Solo del EDW |
| **¿Dónde se aplican las reglas de calidad?** | En el ETL, antes de cargar la estrella | Una sola vez al construir el EDW; los marts heredan datos limpios |
| **¿Cómo se agrega un segundo mart?** | Reutilizando dimensiones conformadas | Derivando otro mart del mismo EDW sin tocar fuentes ni reescribir reglas |

---

## 6. Preguntas de negocio, calidad, conciliación y visualización

### 6.1 Ocho preguntas de negocio (`07_preguntas_negocio.py`)

Todas excluyen pedidos con estado `'CANCELADO'`, excepto **P7**. Ambas arquitecturas (Kimball y Medallón Oro) devuelven resultados idénticos (`Kimball == Medallon: True`):

| N.º | Pregunta | Resultados clave (COP) |
| :--- | :--- | :--- |
| **P1** | Venta neta y margen por año y trimestre | Picos en Q4: 2024 Q4 (`1,023,378,750` venta / `252,929,750` margen) y 2025 Q4 (`994,344,650` / `249,566,650`) |
| **P2** | Margen y margen % por categoría | Tecnología lidera en valor (`683,290,000`, `19.7%`); **Moda** lidera en porcentaje (`43.2%`, `253,698,000`); Hogar (`30.9%`), Supermercado (`30.0%`), Deportes (`26.2%`) |
| **P3** | Estacionalidad mensual de ventas | Fuerte pico estacional en noviembre y diciembre en 2024 y 2025 |
| **P4** | Participación por canal | Web `42.9%` (`2,678,983,250`), App `33.8%` (`2,113,426,950`), Tienda `23.3%` (`1,453,295,150`) |
| **P5** | Ticket promedio por segmento | Hogar `1,157,998` (3,096 pedidos), Pyme `1,110,927` (1,854), Corporativo `1,110,148` (488), Sin clasificar `923,966` (64) |
| **P6** | Top 10 clientes por valor de compra | Excluye miembro desconocido (`-1`); exportado a `pn_P6.csv` |
| **P7** | Tasa de cancelación por canal | Web `7.6%` (2,565 pedidos), App `6.5%` (1,933), Tienda `5.6%` (1,403) |
| **P8** | Ventas por ciudad | Bucaramanga (`1,177,257,800`), Bogotá (`1,054,363,950`), Cartagena (`1,040,651,150`), Barranquilla (`1,006,691,250`), Cali (`942,420,200`), Medellín (`901,663,450`), **Desconocida** (`122,657,550`) |

### 6.2 Reporte de calidad (25 reglas) y conciliación (`06_calidad_datos.py`)

- **Fuente (14 reglas):** presenta fallas en todas las reglas (entre `95.85%` y `99.86%` OK). Destacan dos matices:
  - `pago = total del pedido` arroja **139 fallas** (superando las 30 sembradas) debido al **efecto en cascada** de los errores sembrados en `detalle_pedido`.
- **Kimball (7 reglas) y Plata (4 reglas):** **0 fallas (100 % OK)** en todas las reglas de validez, integridad referencial, unicidad y consistencia.
  - Excepción intencional en Kimball: `dim_cliente.email no nulo` tiene **21 fallas (`94.76%` OK)** porque el ETL deja `NULL` los correos inválidos en lugar de inventar valores.
- **Conciliación total (incluyendo todos los estados en `fact_ventas` vs. `oro_ventas_detalle`):**

| Métrica | Kimball | Medallón (Oro) | Diferencia | ¿Cuadra? |
| :--- | ---: | ---: | ---: | :---: |
| Líneas de venta | 10,579 | 10,579 | 0.0 | Sí |
| Venta neta total | 6,678,050,000 | 6,678,050,000 | 0.0 | Sí |
| Margen total | 1,673,219,000 | 1,673,219,000 | 0.0 | Sí |

### 6.3 Visualizaciones generadas (`08_visualizacion.py`)

Genera 4 gráficos PNG (`graf_1_estacionalidad.png`, `graf_2_margen_categoria.png`, `graf_3_canal.png`, `graf_4_calidad.png`) con paleta apta para daltonismo (azul `#2a78d6`, naranja `#eb6834`, aqua `#1baf7a`), un solo eje vertical, barras desde cero, etiquetas directas y títulos con la conclusión.

---

## Puntos clave y trampas frecuentes

- **Orden de ejecución crítico:** ejecutar `06`, `07` o `09` antes que `05` produce error `no such table: lakehouse...`. Ejecutar `04_demo_scd2.py` antes del resto altera `fuente_tiendaxpress.db` y rompe la coincidencia exacta de cifras con el taller.
- **Diferencia en P5 tras ejecutar `04` y reejecutar `05`:** al actualizar 15 clientes en la fuente y reconstruir Medallón sin SCD 2, P5 diferirá entre Kimball (segmento histórico de la época) y Oro (segmento actual). No es un error técnico, sino el efecto esperado de SCD Tipo 2 frente a valor actual.
- **Efecto en cascada de errores de calidad:** un error en `detalle_pedido` provoca fallas en `pago = total del pedido` (139 fallas vs. 30 sembradas), y 65 pedidos con fecha inválida arrastran sus líneas hacia `plata_cuarentena` (251 líneas en total, ~2.32 % de las 10,830 líneas fuente).
- **No ocultar datos de baja calidad:** filas como `Sin clasificar` (P5) o `Desconocida` (`122.6M COP` en P8) deben reportarse explícitamente a la gerencia para evidenciar impacto de la calidad en origen, no filtrarse silenciosamente.
- **Compatibilidad de SQLite:** versiones de SQLite anteriores a 3.25 fallan con `near "(": syntax error` al ejecutar funciones de ventana (`ROW_NUMBER() OVER (...)`).
- **No inventar datos al limpiar:** dejar `NULL` un correo inválido en `dim_cliente` es preferible a fabricar un valor falso; por eso la completitud de `email` en Kimball es `94.76%` y no `100%`.
