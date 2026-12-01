# Guía de Aprendizaje: Bodegas y Lagos de Datos (De Inmon y Kimball a Medallón y el Lakehouse)

> **Fuente original:** `Corte 3/Guia_Bodega_de_Datos_y_Data_Lake.txt` (Guía de Aprendizaje · Bodegas y lagos de datos — Bases de Datos Avanzadas, Versión 1.0 · 2026).

---

## 1. Evolución: de la bodega al lago y al lakehouse

### 1.1 Limitaciones que motivan la evolución (caso TiendaXpress)

Cuando una organización necesita analizar clics de aplicaciones, opiniones en texto libre, imágenes de productos, registros de entregas y eventos de pagos en formatos heterogéneos y distintas velocidades, la bodega dimensional tradicional presenta tres tensiones:
1. Exige definir el esquema antes de cargar (*schema-on-write*), incluso para datos cuya utilidad aún no es segura.
2. Los datos no estructurados no encajan en un modelo relacional dimensional.
3. Ciencia de datos requiere acceso a datos crudos para entrenar modelos, mientras la bodega solo conserva versiones limpias y resumidas.

### 1.2 Las tres generaciones del almacenamiento analítico

| Generación | Idea central | Fortaleza | Limitación que motivó la siguiente |
| :--- | :--- | :--- | :--- |
| **1. Bodega de datos** (años 90) | Integrar datos de varios sistemas en un repositorio limpio y modelado para análisis | Datos confiables, SQL rápido, modelo comprensible para el negocio | Costosa de escalar; solo datos estructurados; el modelo debe definirse antes de cargar |
| **2. Lago de datos** (2010 en adelante) | Almacenar todo en su forma original en almacenamiento barato y dar estructura al leer | Flexible, barato, admite texto, imágenes, logs y datos semiestructurados | Sin disciplina se vuelve un «pantano»: sin transacciones, sin calidad, sin catálogo |
| **3. Lakehouse** (2020 en adelante) | Un solo almacenamiento abierto con capas de calidad y transacciones sobre el lago | Una copia de los datos para BI y ciencia de datos; gobierno unificado | Tecnología joven; requiere madurez de equipo y herramientas |

### 1.3 Comparación directa: bodega, lago y lakehouse

| Criterio | Bodega de datos | Lago de datos | Lakehouse |
| :--- | :--- | :--- | :--- |
| **Tipo de datos** | Estructurados | Cualquiera: estructurados, semiestructurados, no estructurados | Cualquiera |
| **Esquema** | *Schema-on-write* (se define antes de escribir) | *Schema-on-read* (se interpreta al leer) | Ambos, según la capa |
| **Usuarios típicos** | Analistas de negocio, gerentes | Científicos e ingenieros de datos | Todos, con el mismo almacenamiento |
| **Costo de almacenamiento** | Alto | Bajo (almacenamiento de objetos) | Bajo |
| **Transacciones ACID** | Sí | No por defecto | Sí, mediante formatos de tabla (p. ej., Delta Lake) |
| **Calidad y gobierno** | Fuertes, desde el diseño | Débiles si no se gestionan | Fuertes por capas |
| **Riesgo principal** | Rigidez y costo | Pantano de datos | Complejidad de adopción |

- **Schema-on-write vs. Schema-on-read:** *schema-on-write* exige cumplir el esquema al escribir (favorece confiabilidad); *schema-on-read* guarda los datos tal cual y aplica el esquema al consultar (favorece agilidad).
- **Metáfora de la biblioteca:** Bodega = sala de lectura con libros catalogados; Lago = depósito con cajas sin abrir; Lakehouse = biblioteca con depósito (**bronce**), sala de proceso (**plata**) y sala de lectura (**oro**) sin perder nunca la caja original.

---

## 2. El lago de datos en profundidad

### 2.1 Origen y definición

Acuñado por **James Dixon** (Pentaho, 2010): un *data mart* es como agua embotellada (limpia y empaquetada), mientras un *data lake* es una gran masa de agua en estado natural a la que múltiples usuarios acuden para sumergirse, tomar muestras o pescar.

### 2.2 Componentes de un lago de datos

| Componente | Función | Ejemplos de tecnología |
| :--- | :--- | :--- |
| **Almacenamiento de objetos** | Guarda archivos de cualquier tipo a bajo costo y gran escala | Amazon S3, Azure Data Lake Storage, Google Cloud Storage, HDFS |
| **Formatos de archivo** | Definen cómo se codifican los datos | CSV, JSON, Avro, Parquet, ORC |
| **Formatos de tabla** | Añaden transacciones, versiones y esquema sobre los archivos | Delta Lake, Apache Iceberg, Apache Hudi |
| **Motor de procesamiento** | Transforma y consulta los datos | Apache Spark, Trino, DuckDB, motores SQL en la nube |
| **Catálogo y metadatos** | Describe qué hay, dónde está y quién es su dueño | Hive Metastore, Unity Catalog, AWS Glue, DataHub |
| **Gobierno y seguridad** | Controla accesos, linaje y cumplimiento | Políticas de acceso, enmascaramiento, auditoría |

### 2.3 Formatos de archivo: filas vs. columnas (Parquet)

- **Por filas (CSV, JSON, Avro):** guardan cada registro completo de forma contigua; cómodos para escritura y lectura de registros individuales.
- **Columnares (Parquet, ORC):** guardan juntos todos los valores de cada columna; permiten leer solo las columnas necesarias, comprimen mucho mejor y aceleran agregaciones analíticas sobre millones de filas.
  - *Caso TiendaXpress:* migrar 120 millones de filas de clics de CSV a Parquet redujo el espacio a menos de la quinta parte y bajó consultas de dos columnas de minutos a segundos.

### 2.4 Zonas del lago y el pantano de datos (*Data Swamp*)

Los lagos bien gestionados se dividen en zonas (aterrizaje -> depurada -> consumo) con flujo unidireccional y reglas de acceso/retención. Sin gobierno, el lago degenera en un **pantano de datos** (*data swamp*).

- **Síntomas de un pantano:** carpetas como `final`, `final_v2`, `final_definitivo`; dos reportes de ventas con cifras distintas sin saber cuál es correcta; archivos que nadie se atreve a borrar; datos personales sin control de acceso.
- **Cinco medidas para evitar el pantano:**
  1. **Catálogo obligatorio:** ningún dataset entra sin descripción, dueño y clasificación de sensibilidad.
  2. **Capas de calidad:** separar crudo, limpio y consumo (Medallón).
  3. **Metadatos de linaje:** registrar origen y fecha de carga de cada tabla.
  4. **Formatos de tabla transaccionales:** evitar archivos sueltos modificables sin control.
  5. **Políticas de retención y acceso:** definir cuánto tiempo se conserva y quién puede ver qué.

---

## 3. Arquitecturas de bodega de datos: Inmon, Kimball y Data Vault

### 3.1 Inmon: Fábrica Corporativa de Información (*top-down*)

Construye primero un **EDW** (*Enterprise Data Warehouse*) normalizado en **3FN** que integra toda la organización y luego deriva data marts departamentales (generalmente dimensionales).

```text
Fuentes OLTP  ->  Staging  ->  EDW normalizado (3FN)  ->  Data marts dimensionales  ->  BI
 (ventas,          (copia       (fuente única de la        (ventas, finanzas,
  logística,        cruda)       verdad corporativa)         logística)
  pagos)
```

### 3.2 Kimball: el bus dimensional (*bottom-up*)

Construye primero data marts dimensionales por proceso de negocio, integrados mediante **dimensiones conformadas** (mismo significado y mismas llaves) y coordinados con la **matriz del bus**.

```text
Fuentes OLTP  ->  Staging  ->  Data mart de VENTAS      \
                               Data mart de ENTREGAS     --> Dimensiones conformadas
                               Data mart de INVENTARIO  /     (tiempo, cliente, producto)
                                                   |
                                                   v   BI y analítica
```

### 3.3 Data Vault (Dan Linstedt)

Modelo diseñado para integrar muchas fuentes cambiantes con **trazabilidad total**. Divide la información en tres tipos de tablas:
- **Hubs:** llaves de negocio únicas (cliente, producto, pedido).
- **Links:** relaciones entre hubs (un pedido contiene productos).
- **Satélites:** atributos descriptivos y su historia, con fecha de carga y fuente.

No está pensado para consulta directa por analistas; actúa como capa integrada e histórica de la que se derivan data marts dimensionales.

### 3.4 Comparación de Inmon, Kimball y Data Vault

| Criterio | Inmon | Kimball | Data Vault |
| :--- | :--- | :--- | :--- |
| **Enfoque** | *Top-down*: EDW primero | *Bottom-up*: marts primero | Núcleo histórico auditable |
| **Modelo central** | 3FN normalizado | Dimensional (estrella) | Hubs, links y satélites |
| **Usuario directo** | Poco; consulta vía marts | Analistas de negocio | Ingenieros; los marts consumen |
| **Tiempo al primer valor** | Largo | Corto | Medio |
| **Manejo de cambios en fuentes** | Bueno | Regular | Muy bueno |
| **Auditoría e historia** | Buena | Con SCD tipo 2 | Excelente por diseño |
| **Mejor para** | Corporaciones con integración compleja | Equipos que necesitan resultados ágiles | Entornos regulados con muchas fuentes |

- **Combinación práctica:** capa de integración normalizada o Data Vault (espíritu Inmon) + capa de consumo dimensional (espíritu Kimball).

---

## 4. Lakehouse y arquitectura Medallón

### 4.1 Del lago al lakehouse

Para compensar la falta de transacciones y calidad del lago puro, muchas empresas adoptaron una **arquitectura de dos niveles** (lago para crudos + bodega separada para BI, unidos por ETL), lo que duplicaba datos, elevaba costos y retrasaba la información.

El **lakehouse** (Armbrust et al., 2021) propone un **sistema de nivel único**: almacenamiento abierto de bajo costo (p. ej., Parquet en almacenamiento de objetos) + una **capa de metadatos transaccional** (Delta Lake, Apache Iceberg, Apache Hudi).

| Capacidad | Cómo la aporta el lakehouse |
| :--- | :--- |
| **Transacciones ACID** | Registro de transacciones (*log*) que confirma o descarta cada escritura de forma atómica |
| **Aplicación de esquema** | La tabla rechaza escrituras que no cumplen el esquema definido |
| **Viaje en el tiempo (*time travel*)** | Conserva versiones de la tabla para consultar o restaurar estados anteriores |
| **Soporte BI y ciencia de datos** | Los mismos archivos sirven consultas SQL y entrenamiento de modelos |
| **Gobierno unificado** | Un solo catálogo y un solo conjunto de permisos |

### 4.2 Arquitectura Medallón (Bronce, Plata, Oro)

Organiza los datos del lakehouse en tres capas de calidad creciente con flujo unidireccional:

```text
  FUENTES            BRONCE                 PLATA                   ORO
 (OLTP, APIs,   ->  datos crudos,      ->  datos limpios,      ->  productos de datos
  archivos,         tal como llegan,       validados,              para el negocio:
  eventos)          historial completo     deduplicados,           agregados, marts,
                    + metadatos            conformados             indicadores
                    (fuente, fecha)        (cuarentena aparte)
```

| Capa | Qué contiene | Reglas | Quién la usa |
| :--- | :--- | :--- | :--- |
| **Bronce** | Copia fiel de la fuente, sin transformar, con metadatos de ingesta (`_fuente`, `_ingesta_ts`, archivo) | Solo se añade; **nunca se corrige**. Permite reprocesar todo | Ingenieros de datos; auditoría |
| **Plata** | Datos depurados: tipos corregidos, duplicados eliminados, referencias validadas, entidades conformadas. Inválidos van a **cuarentena** | Reglas de calidad explícitas; modelo cercano al de la empresa (a menudo normalizado) | Analistas avanzados, científicos de datos |
| **Oro** | Tablas listas para consumo: agregados, vistas por proceso, data marts, métricas | Modelo orientado a la pregunta de negocio (a menudo dimensional); alto rendimiento | Directivos, BI, aplicaciones |

### 4.3 Relación entre Medallón y las arquitecturas clásicas

Medallón **no reemplaza** a Inmon ni a Kimball: responde a otra pregunta. Inmon y Kimball definen **cómo se modela** la información; Medallón define **cómo se organizan por calidad las capas físicas**.

| Capa Medallón | Equivalente conceptual | Modelo habitual |
| :--- | :--- | :--- |
| **Bronce** | Zona de aterrizaje o *staging* de Inmon/Kimball | Copia de las fuentes |
| **Plata** | Bodega empresarial integrada (Inmon) o núcleo Data Vault | Normalizado o Data Vault |
| **Oro** | Data marts dimensionales (Kimball) | Estrella / copo de nieve |

### 4.4 Procesamiento por lotes y en tiempo real

- **Arquitectura Lambda:** mantiene dos rutas, una por lotes (precisa, lenta) y otra en tiempo real (rápida, aproximada), y las combina al consultar.
- **Arquitectura Kappa:** usa una sola ruta de flujo continuo, reprocesando el histórico desde el registro de eventos cuando hace falta.
- **Lakehouse con Medallón:** trata cada capa como tabla alimentada por lotes o por flujo, simplificando ambos patrones.

---

## 5. Construcción de un data mart paso a paso

### 5.1 Los cuatro pasos del diseño dimensional (Kimball y Ross, 2013)

1. **Elegir el proceso de negocio:** p. ej., venta en línea.
2. **Declarar la granularidad:** qué representa exactamente una fila de la tabla de hechos (p. ej., una línea de pedido). **Regla de oro:** declararla antes de elegir dimensiones y hechos, al nivel más fino posible.
3. **Identificar las dimensiones:** tiempo, cliente, producto, canal.
4. **Identificar los hechos:** cantidad, precio, descuento, venta neta, costo, margen.

### 5.2 La matriz del bus

Cruza procesos de negocio (filas) con dimensiones (columnas) para identificar **dimensiones conformadas** (marcadas en varias filas):

| Proceso de negocio | Tiempo | Cliente | Producto | Canal | Transportador | Almacén |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Ventas (mart 1)** | ✔ | ✔ | ✔ | ✔ | | |
| **Entregas (mart 2)** | ✔ | ✔ | ✔ | | ✔ | ✔ |
| **Inventario (mart 3)** | ✔ | | ✔ | | | ✔ |
| **Devoluciones (mart 4)** | ✔ | ✔ | ✔ | ✔ | ✔ | |

### 5.3 Esquema estrella de ventas (TiendaXpress)

```text
dim_tiempo ---------\
dim_cliente --------- fact_ventas  (grano: una línea de pedido)
dim_producto ------- /     sk_tiempo, sk_cliente, sk_producto, sk_canal   <- llaves sustitutas
dim_canal ---------/       id_pedido, estado_pedido                       <- dimensiones degeneradas
                           cantidad, precio_unitario, descuento_pct
                           venta_bruta, venta_neta, costo_total, margen   <- hechos
```

- **Llaves sustitutas:** enteros generados por la bodega para independizarse de las llaves del OLTP y soportar versionado.
- **`dim_tiempo`:** se genera con un calendario, no viene de la fuente.
- **Hechos aditivos:** `cantidad`, `venta_neta`, `margen` pueden sumarse por cualquier dimensión.

### 5.4 Dimensiones de cambio lento (SCD)

| Tipo | Qué hace | Cuándo usarlo | Ejemplo |
| :--- | :--- | :--- | :--- |
| **Tipo 1** | Sobrescribe el valor | Correcciones; no importa la historia | Corregir ortografía del nombre |
| **Tipo 2** | Crea una nueva fila con fechas de vigencia | El análisis histórico debe reflejar el valor de la época | Cliente pasa de «Hogar» a «Corporativo» |
| **Tipo 3** | Guarda el valor anterior en otra columna | Solo interesa el valor previo inmediato | Columna `segmento_anterior` |

### 5.5 ETL vs. ELT y orden de carga

| Aspecto | ETL (*Extraer–Transformar–Cargar*) | ELT (*Extraer–Cargar–Transformar*) |
| :--- | :--- | :--- |
| **Dónde se transforma** | Motor intermedio, antes de cargar | Dentro del almacén o lakehouse, después de cargar |
| **Qué se guarda en destino** | Solo datos ya limpios | Primero el dato crudo, luego el transformado |
| **Flexibilidad** | Menor: lo no cargado se pierde | Mayor: siempre puede reprocesarse desde el crudo |
| **Tecnología típica** | Herramientas ETL, bodegas locales | Lagos, lakehouses, bodegas en la nube |
| **Asociación en el curso** | Kimball (taller, pasos 3 y 4) | Medallón (taller, paso 5) |

- **Orden obligatorio de un ETL dimensional:**
  1. Cargar las **dimensiones primero** (tiempo, producto, canal, cliente), porque el hecho requiere sus llaves sustitutas.
  2. Extraer líneas de pedido.
  3. Validar reglas de calidad (fallidos -> tabla de rechazos o cuarentena).
  4. Resolver llaves sustitutas; si falta una referencia (p. ej., cliente inexistente), asignar el **miembro «Desconocido» (llave `-1`)** en lugar de `NULL`.
  5. Calcular hechos derivados (`venta_neta`, `costo_total`, `margen`).
  6. Cargar la tabla de hechos y conciliar totales con la fuente.

---

## 6. Calidad de datos, gobierno y conciliación

### 6.1 Dimensiones medibles de la calidad de datos (Wang y Strong, 1996)

| Dimensión | Pregunta que responde | Ejemplo en TiendaXpress | Regla SQL de ejemplo |
| :--- | :--- | :--- | :--- |
| **Completitud** | ¿Están todos los datos requeridos? | 12 clientes sin correo | `email IS NOT NULL` |
| **Unicidad** | ¿Hay duplicados? | Mismo cliente con dos IDs | `COUNT(*) = COUNT(DISTINCT email)` |
| **Validez** | ¿Cumple formato, rango y catálogo? | Cantidad negativa; descuento de 150 % | `cantidad > 0`, `descuento BETWEEN 0 AND 1` |
| **Integridad referencial** | ¿Las referencias existen? | Pedido de un cliente inexistente | `id_cliente IN (SELECT ...)` |
| **Consistencia** | ¿Concuerdan las cifras entre sí? | Pago ≠ total del pedido | `ABS(pago - total) < 1` |
| **Oportunidad** | ¿Están al día? | Fecha de pedido futura | `fecha <= fecha_corte` |
| **Exactitud** | ¿Reflejan la realidad? | Precio distinto al de lista | Contraste con fuente autorizada |

### 6.2 Ciclo de gestión de calidad y tratamiento de defectos

- **Ciclo (6 etapas):** 1. Perfilar -> 2. Definir reglas -> 3. Medir (% de cumplimiento) -> 4. Corregir o aislar -> 5. Monitorear (umbrales en cada carga) -> 6. Atacar la causa raíz en el sistema fuente.
- **Cuatro tratamientos posibles ante un registro defectuoso:**
  1. **Corregir:** regla determinista (p. ej., `PYME` -> `Pyme`, recortar espacios).
  2. **Asignar valor por defecto:** miembro «desconocido» (ciudad inexistente -> `Desconocida`; cliente inexistente -> `-1`).
  3. **Rechazar a cuarentena:** apartar con motivo registrado para revisión (cantidad negativa, precio nulo).
  4. **Detener la carga:** interrumpir el proceso si se supera un umbral crítico (p. ej., > 2 % o > 5 % de fallas).

### 6.3 Gobierno de datos (DAMA-DMBOK) y conciliación

- **Cuatro elementos imprescindibles de gobierno:**
  - **Dueño de datos (*data owner*):** responsable del negocio sobre un conjunto de datos.
  - **Catálogo de datos:** inventario con definiciones de negocio, clasificación y linaje.
  - **Linaje:** trazabilidad del origen y transformaciones del dato (p. ej., columnas `_fuente` y `_ingesta_ts` en bronce).
  - **Seguridad y privacidad:** control de acceso, enmascaramiento de datos personales y auditoría.
- **Conciliación:** calcular el mismo indicador por dos caminos independientes (p. ej., ETL Kimball en Python vs. ELT Medallón en SQL) y comprobar coincidencia exacta. Si difieren, hay un error lógico o una diferencia semántica por documentar.

---

## 7. Visualización, consumo y capa semántica

### 7.1 Selección del gráfico según la pregunta

| Pregunta de negocio | Tipo de gráfico | Justificación |
| :--- | :--- | :--- |
| ¿Cómo evolucionan las ventas en el tiempo? | Líneas | El ojo sigue bien tendencia y estacionalidad |
| ¿Qué categoría aporta más margen? | Barras horizontales ordenadas | Comparar longitudes es la tarea visual más precisa |
| ¿Qué participación tiene cada canal? | Barras (3–5 porciones; evitar tortas con muchas partes) | Áreas y ángulos se comparan mal |
| ¿Cómo se relacionan descuento y margen? | Dispersión | Muestra correlación y atípicos |
| ¿Cuál es el valor actual de un indicador? | Número destacado (*stat tile*) | Un gráfico no añade información |

### 7.2 Principios para gráficos honestos y capa semántica

- **Principios:** una pregunta y un mensaje (título con conclusión, no solo tema); un solo eje vertical (evitar ejes dobles); barras iniciando en cero; color con función (no único portador de significado); tinta mínima; accesibilidad (contraste y paletas aptas para daltonismo).
- **Capa semántica:** capa intermedia entre el data mart y los tableros que centraliza definiciones únicas de métricas (`venta neta`, `ticket promedio`) para evitar cifras divergentes entre reportes (Power BI, Tableau, Looker, Apache Superset; o vistas SQL documentadas).

---

## Puntos clave y trampas frecuentes

- **No confundir categorías arquitectónicas:** Inmon, Kimball y Data Vault definen *cómo modelar*; Medallón define *cómo organizar capas físicas por calidad*. No compiten, se combinan.
- **Nunca corregir la capa Bronce:** debe permanecer inmutable (solo anexar) con metadatos de ingesta (`_fuente`, `_ingesta_ts`) para permitir auditoría y reprocesamiento completo.
- **Nunca dejar llaves nulas en la tabla de hechos:** las consultas con `JOIN` pierden filas silenciosamente. Usar siempre un miembro «Desconocido» (p. ej., `sk_cliente = -1`).
- **Orden de carga en ETL:** siempre cargar las dimensiones **antes** que la tabla de hechos, porque los hechos requieren las llaves sustitutas.
- **Nunca borrar silenciosamente registros inválidos:** aislarlos en una tabla de rechazos o cuarentena con el motivo explícito.
- **ELT y privacidad:** en ELT los datos sensibles llegan al destino en la capa cruda (bronce); si una norma prohíbe almacenar datos sin consentimiento, ETL facilita excluirlos antes de cargar, mientras ELT exige controles estrictos en bronce.
- **Margen en valor vs. margen porcentual:** la categoría con mayor margen en valor absoluto (Tecnología) no es necesariamente la de mayor margen porcentual (Moda); hay que distinguir ambos indicadores.
