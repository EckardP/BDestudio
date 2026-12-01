# Lectura Técnica: Marco Teórico de Bodegas y Lagos de Datos (Inmon, Kimball, Data Vault y Medallón)

> **Fuente original:** `Corte 3/Lectura_Bodegas_y_Lagos_de_Datos.txt` (Documento de lectura · Bodegas y lagos de datos — Bases de Datos Avanzadas, Versión 1.0 · 2026).

---

## 1. Sistemas transaccionales (OLTP) y analíticos (OLAP)

### 1.1 OLTP vs. OLAP

- **OLTP (*Online Transaction Processing*):** soporta operaciones diarias mediante muchas transacciones cortas sobre pocos registros, esquema normalizado (3FN) y propiedades **ACID** (atomicidad, consistencia, aislamiento, durabilidad) (Silberschatz et al., 2020).
- **OLAP (*Online Analytical Processing*):** popularizado por Codd, Codd y Salley (1993) y revisado por Chaudhuri y Dayal (1997), soporta toma de decisiones con consultas largas y agregadas sobre grandes volúmenes históricos.

| Característica | OLTP | OLAP |
| :--- | :--- | :--- |
| **Propósito** | Operar el negocio | Analizar el negocio |
| **Patrón de acceso** | Muchas transacciones cortas | Pocas consultas largas y agregadas |
| **Datos** | Actuales, detallados | Históricos, integrados, a menudo resumidos |
| **Modelo** | Normalizado (3FN) | Dimensional o desnormalizado |
| **Usuarios** | Operarios, aplicaciones | Analistas, directivos, científicos de datos |
| **Optimización** | Escrituras rápidas y concurrencia | Lecturas masivas y agregaciones |
| **Volumen típico** | Gigabytes a terabytes | Terabytes a petabytes |

- Ejecutar consultas analíticas pesadas sobre un OLTP degrada la operación y produce resultados inconsistentes porque los datos cambian durante la lectura y cada sistema fuente define conceptos («cliente», «venta») de manera distinta.

### 1.2 Bodega de datos y componentes

Según **Inmon (2005)**, una bodega de datos es una colección de datos **orientada a temas**, **integrada**, **no volátil** y **variable en el tiempo** en apoyo de las decisiones de la gerencia.

- **Componentes principales:** Fuentes (OLTP, archivos, APIs, externos), Área de preparación (*staging*, temporal y no consultada por usuarios), ODS (*Operational Data Store*, opcional para consultas operativas del día), Bodega empresarial (EDW, central en Inmon), Data marts (dependientes si salen del EDW; independientes si salen directo de fuentes), Metadatos (técnicos, de negocio, linaje) y Herramientas de acceso (BI, tableros, consulta *ad hoc*, minería).

---

## 2. Modelado dimensional (Kimball y Ross, 2013)

### 2.1 Tipos de tablas de hechos y aditividad de medidas

| Tipo de tabla de hechos | Qué representa | Ejemplo en TiendaXpress |
| :--- | :--- | :--- |
| **Transaccional** | Un evento en el momento en que ocurre (una fila por evento) | Una línea de pedido |
| **Instantánea periódica** | Estado de algo a intervalos regulares | Inventario al cierre de cada día |
| **Instantánea acumulativa** | Ciclo de vida de un proceso con hitos (una fila por instancia que se actualiza) | Pedido: fechas de compra, pago, despacho y entrega |
| **Sin hechos (*factless*)** | Registra que algo ocurrió o es posible, sin medidas numéricas | Cliente inscrito en una promoción |

- **Clasificación de medidas por aditividad:**
  - **Aditivas:** pueden sumarse por cualquier dimensión (`cantidad`, `venta_neta`).
  - **Semiaditivas:** pueden sumarse por algunas dimensiones pero **no por el tiempo** (p. ej., saldo de inventario).
  - **No aditivas:** no deben sumarse (porcentajes, precios unitarios); se recalculan a partir de componentes aditivos (p. ej., almacenar `venta_neta` y `costo_total`, y calcular el margen porcentual en consulta como razón de sumas).

### 2.2 Técnicas de diseño de dimensiones

- **Llaves sustitutas (*surrogate keys*):** identificadores enteros generados por la bodega, independientes de las llaves naturales del OLTP; protegen ante reutilización o cambios de códigos y permiten versionar filas.
- **Dimensiones degeneradas:** identificadores de transacción (p. ej., `id_pedido`) guardados directamente en la tabla de hechos sin dimensión propia, útiles para agrupar líneas de una misma transacción.
- **Dimensiones de rol (*role-playing*):** una misma dimensión usada con varios significados (p. ej., `dim_tiempo` para fecha de pedido y fecha de entrega).
- **Dimensiones basura (*junk*):** agrupan indicadores y banderas de baja cardinalidad en una sola dimensión.
- **Jerarquías:** relaciones de nivel dentro de una dimensión (día -> mes -> trimestre -> año; producto -> categoría).
- **Esquemas:** **estrella** (preferida por Kimball por simplicidad y rendimiento), **copo de nieve** (dimensiones normalizadas en subtablas, ahorra espacio a costa de más uniones) y **constelación de hechos** (varias tablas de hechos compartiendo dimensiones conformadas).

### 2.3 Dimensiones de cambio lento (SCD Tipos 0, 1, 2, 3, 4 y 6)

| Tipo | Técnica | Efecto sobre la historia | Uso típico |
| :--- | :--- | :--- | :--- |
| **0** | Retener el valor original | Nunca cambia | Fecha de nacimiento, fecha de primera compra |
| **1** | Sobrescribir | Se pierde | Corrección de errores |
| **2** | Nueva fila con vigencia (`fecha_inicio`, `fecha_fin`, `vigente`) | Se conserva completa | Segmento, ciudad, categoría |
| **3** | Columna con el valor anterior | Solo un cambio previo | Reorganizaciones con comparación antes/después |
| **4** | Mini-dimensión separada para atributos volátiles | Se conserva en otra tabla | Atributos que cambian rápido (rango de ingresos) |
| **6** | Híbrido 1 + 2 + 3 | Completa, con valor actual en todas las filas | Reportes con vista histórica y actual a la vez |

### 2.4 Dimensiones conformadas y matriz del bus

Una **dimensión conformada** tiene el mismo significado y contenido en todos los data marts que la utilizan (o es un subconjunto exacto). Permite consultas ***drill-across*** (combinar hechos de distintos procesos, como ventas y entregas, en un mismo informe). La **matriz del bus** cruza procesos de negocio (filas) con dimensiones (columnas) para planificar qué dimensiones deben conformarse.

---

## 3. Arquitecturas de bodega de datos

### 3.1 Inmon, Kimball, Data Vault y otras variantes

- **Inmon (*Corporate Information Factory* / *Hub-and-spoke*):** EDW normalizado (3FN) como centro y data marts dependientes como radios.
- **Kimball (Bus dimensional):** la bodega es la unión de data marts dimensionales atómicos integrados por dimensiones conformadas; el *staging* es solo espacio de trabajo.
- **Data Vault 2.0 (Linstedt y Olschimke, 2015):** modelo para la capa integrada basado en **hubs** (llaves de negocio), **links** (relaciones) y **satélites** (atributos descriptivos con historia, fecha de carga y fuente). Destaca por trazabilidad completa, extensibilidad (agregar fuentes añadiendo satélites sin reescribir lo existente) y cargas paralelas. Requiere vistas o *information marts* dimensionales para consumo.
- **Otras variantes:** Bus de bodegas con ODS (baja latencia); Arquitectura federada (bodegas/marts autónomos coordinados por estándares comunes, frecuente tras fusiones).

### 3.2 Tabla comparativa

| Dimensión de análisis | Inmon | Kimball | Data Vault |
| :--- | :--- | :--- | :--- |
| **Orientación** | Corporativa, integración primero | Procesos de negocio, valor rápido | Historia y auditoría |
| **Modelo de la capa central** | 3FN | Dimensional atómico | Hubs, links, satélites |
| **Primer entregable** | Meses | Semanas | Semanas a meses |
| **Exigencia de modelado** | Alta (modelo empresarial) | Media (conformidad de dimensiones) | Alta (disciplina del patrón) |
| **Sensibilidad al cambio de fuente** | Baja | Media | Muy baja |
| **Redundancia** | Baja en EDW; alta en marts | Alta (desnormalizado) | Media |
| **Fortaleza principal** | Integración consistente | Usabilidad y rendimiento de consulta | Auditabilidad y agilidad ante cambios |
| **Debilidad principal** | Tiempo y costo iniciales | Riesgo de silos | Complejidad y necesidad de capa de presentación |

---

## 4. Integración de datos: ETL, ELT, carga incremental y CDC

| Criterio | ETL | ELT |
| :--- | :--- | :--- |
| **Lugar de la transformación** | Motor intermedio | Motor del destino |
| **Dato crudo en el destino** | No | Sí |
| **Reprocesamiento** | Requiere volver a extraer | Se rehace desde el crudo |
| **Privacidad** | Permite excluir datos sensibles antes de cargar | Los datos sensibles llegan al destino y deben protegerse allí |
| **Latencia y escala** | Limitada por el motor intermedio | Aprovecha el escalado del destino |
| **Madurez de herramientas** | Muy alta | Alta y creciente |

- **Carga completa vs. incremental:** la completa reemplaza todo en cada ejecución; la incremental procesa solo registros nuevos/modificados mediante marcas de tiempo, números de versión o **CDC** (*Change Data Capture*, que lee el registro de transacciones de la base fuente).
- **Idempotencia:** ejecutar el mismo proceso varias veces produce el mismo resultado, permitiendo reintentos seguros ante fallos.
- **Orden en ETL (Kimball):** siempre entregar/cargar las **dimensiones antes que los hechos**.

---

## 5. Lago de datos, Lakehouse, Medallón, Data Mesh y Data Fabric

### 5.1 Formatos de archivo

La representación columnar anidada de Parquet se inspira en **Dremel** (Melnik et al., 2010), permitiendo leer solo columnas necesarias, comprimir por tipo y descartar bloques mediante estadísticas.

| Formato | Orientación | Esquema | Compresión | Uso típico |
| :--- | :--- | :--- | :--- | :--- |
| **CSV** | Filas | Ninguno explícito | Baja | Intercambio simple, cargas iniciales |
| **JSON** | Filas | Flexible, repetitivo | Baja | APIs, eventos, logs |
| **Avro** | Filas | Incluido en el archivo | Media | Mensajería y flujos |
| **Parquet** | Columnar | Incluido, tipado | Alta | Analítica en lagos y lakehouses |
| **ORC** | Columnar | Incluido, tipado | Alta | Ecosistema Hadoop/Hive |

### 5.2 Limitaciones del lago puro y arquitectura de dos niveles

- **Lago puro (*Data Swamp*):** carece de transacciones, aplicación de esquema, control de versiones y optimizaciones SQL (índices, estadísticas, disposición física).
- **Arquitectura de dos niveles (Lago + Bodega separados):** según Armbrust et al. (2021), presenta cuatro problemas:
  1. **Confiabilidad:** mantener consistentes lago y bodega es costoso y frágil.
  2. **Obsolescencia:** la bodega queda desfasada respecto al lago.
  3. **Soporte limitado para analítica avanzada:** los modelos de ML necesitan acceso directo a formatos abiertos, no solo SQL.
  4. **Costo total de propiedad:** almacenamiento y mantenimiento de copias duplicadas.

### 5.3 Lakehouse y Delta Lake (Armbrust et al., 2020, 2021)

El **lakehouse** une almacenamiento abierto de bajo costo con una capa de metadatos transaccional y optimizaciones SQL. **Delta Lake** (junto con alternativas como **Apache Iceberg** y **Apache Hudi**) implementa:
- **Registro de transacciones (*log*):** secuencia ordenada de acciones (agregar/eliminar archivos, cambios de metadatos) en el mismo almacenamiento; el estado de la tabla resulta de reproducir el log.
- **Control de concurrencia optimista:** valida escrituras concurrentes al confirmar; si hay conflicto, reintenta.
- **Atomicidad:** los cambios son visibles solo al confirmarse en el log; las escrituras fallidas nunca contaminan la tabla.
- **Viaje en el tiempo (*time travel*):** consulta o restauración de versiones anteriores.
- **Puntos de control (*checkpoints*):** resúmenes periódicos del log para acelerar la lectura del estado.
- **Optimizaciones:** compactación de archivos pequeños y ordenamiento multidimensional para saltar archivos irrelevantes.

### 5.4 Principios de diseño de la arquitectura Medallón

1. **Inmutabilidad de bronce:** nunca modificar el dato crudo (base de reprocesamiento).
2. **Flujo unidireccional:** cada capa se construye desde la anterior (Bronce -> Plata -> Oro).
3. **Idempotencia:** mismas entradas -> mismas salidas al reejecutar.
4. **Calidad explícita:** reglas en código y registros rechazados conservados en cuarentena con motivo.
5. **Linaje y metadatos:** origen, fecha de carga y versión del proceso.
6. **Capas, no silos:** cada capa alimenta múltiples productos de datos sin duplicar limpieza.

### 5.5 Data Mesh y Data Fabric

- **Data Mesh (Dehghani, 2022):** enfoque sociotécnico con cuatro principios: (1) propiedad de datos orientada al dominio, (2) datos como producto (calidad, documentación, SLA), (3) plataforma de autoservicio y (4) gobierno federado computacional.
- **Data Fabric:** capa de integración basada en metadatos activos que conecta fuentes distribuidas.
- Son **complementarios** a las arquitecturas de almacenamiento (un producto de datos de un dominio puede construirse con Medallón y publicarse como data mart dimensional).

---

## 6. Calidad de datos, gobierno y privacidad

### 6.1 Categorías de calidad (Wang y Strong, 1996)

| Categoría | Dimensiones |
| :--- | :--- |
| **Intrínseca** | Exactitud, objetividad, credibilidad, reputación |
| **Contextual** | Valor agregado, relevancia, oportunidad, completitud, cantidad apropiada |
| **Representacional** | Interpretabilidad, facilidad de comprensión, consistencia de la representación, representación concisa |
| **Acceso** | Accesibilidad, seguridad de acceso |

- En ingeniería se operacionalizan por reglas: **completitud, unicidad, validez, integridad referencial, consistencia y oportunidad** (respaldadas por la familia **ISO 8000** y **DAMA-DMBOK**).
- Cada regla tiene tres componentes: **condición verificable**, **umbral de aceptación** y **acción ante incumplimiento**.

### 6.2 Riesgos de los tratamientos de registros defectuosos

| Tratamiento | Cuándo aplica | Riesgo si se aplica mal |
| :--- | :--- | :--- |
| **Corrección determinista** | Valor correcto deducible sin ambigüedad (mayúsculas, espacios) | Corregir de más y alterar datos válidos |
| **Valor por defecto / miembro «desconocido»** | Falta una referencia, pero el hecho es válido | Ocultar un problema crónico de la fuente |
| **Cuarentena** | Registro no utilizable pero merece revisión | Acumular cuarentena sin que nadie la revise |
| **Detención de la carga** | Falla masiva de una regla crítica | Retrasos operativos si el umbral es demasiado estricto |

### 6.3 Gobierno, metadatos y privacidad (Ley 1581 de 2012)

- **Tipos de metadatos:** técnicos (esquemas, tipos), de negocio (definiciones) y operativos (cargas, volúmenes).
- **Privacidad en Colombia (Ley Estatutaria 1581 de 2012):** reconoce el derecho de los titulares a conocer, actualizar y rectificar sus datos personales. En ELT con bronce crudo exige:
  - **Clasificación de sensibilidad** (bronce y catálogo).
  - **Control de acceso por rol** (todas las capas, más estricto en bronce).
  - **Enmascaramiento o seudonimización** (plata y oro).
  - **Retención y eliminación** (bronce y plata).
  - **Auditoría de acceso** (toda la plataforma).

---

## 7. Visualización de datos y selección arquitectónica

### 7.1 Fundamentos perceptuales

- **Cleveland y McGill (1984) — Jerarquía de precisión perceptual (de mayor a menor):**
  1. Posición sobre una escala común (barras, líneas).
  2. Posición en escalas no alineadas.
  3. Longitud.
  4. Ángulo y pendiente.
  5. Área.
  6. Volumen y color (saturación o matiz).
- **Tufte (2001):** maximizar la **razón datos-tinta** (eliminar decoración innecesaria). Evitar tortas con más de 5 porciones, gráficos 3D, ejes dobles y barras que no inician en cero.

### 7.2 Matriz de selección arquitectónica

| Contexto | Arquitectura recomendada | Razón |
| :--- | :--- | :--- |
| Equipo pequeño, pocas fuentes estructuradas, urgencia | Kimball (data marts dimensionales) | Valor rápido; modelo comprensible |
| Muchas fuentes heterogéneas, fusiones, integración corporativa | Inmon o capa integrada Data Vault, con marts derivados | Integración profunda; resiliencia al cambio |
| Entorno regulado con auditoría de historia completa | Data Vault como capa integrada | Trazabilidad por diseño |
| Datos semiestructurados, texto, imágenes y analítica avanzada | Lago o lakehouse con Medallón | Flexibilidad y acceso a datos crudos |
| BI confiable y ciencia de datos con una sola copia | Lakehouse con oro dimensional | Evita la arquitectura de dos niveles |
| Organización grande con muchos dominios autónomos | Data mesh sobre capas Medallón | Escala organizacional |

### 7.3 Estrella Kimball vs. Tabla ancha de Oro (misma consulta)

```sql
-- Arquitectura KIMBALL: estrella (hechos + dimensión)
SELECT p.categoria, ROUND(SUM(f.margen),0) AS margen
FROM fact_ventas f
JOIN dim_producto p USING (sk_producto)
WHERE f.estado_pedido <> 'CANCELADO'
GROUP BY p.categoria ORDER BY margen DESC;

-- Arquitectura MEDALLON: capa oro (tabla ancha ya integrada)
SELECT categoria, ROUND(SUM(margen),0) AS margen
FROM oro_ventas_detalle
WHERE estado <> 'CANCELADO'
GROUP BY categoria ORDER BY margen DESC;
```

| Aspecto | Estrella Kimball | Tabla de oro (ancha) |
| :--- | :--- | :--- |
| **Uniones por consulta** | Una por dimensión usada | Ninguna |
| **Reutilización** | Alta (dimensiones conformadas) | Media (depende de cada tabla) |
| **Riesgo de definiciones divergentes** | Bajo (con dimensiones conformadas) | Mayor si proliferan tablas de oro sin capa semántica |
| **Historia de atributos (SCD)** | Natural con SCD tipo 2 | Debe resolverse al construir la tabla |
| **Rendimiento para usuario final** | Muy bueno | Excelente (precalculado) |

### 7.4 Tendencias y contratos de datos

- Consolidación de formatos de tabla abiertos (Delta Lake, Iceberg, Hudi), convergencia entre motores de bodega y lago, metadatos activos y catálogos abiertos, IA para preparación y consulta en lenguaje natural, y **contratos de datos** (acuerdos explícitos entre productor y consumidor sobre esquema, semántica, frecuencia y niveles de calidad).

---

## Puntos clave y trampas frecuentes

- **Tres confusiones recurrentes a evitar:** (a) creer que lago y bodega son sustitutos; (b) creer que Kimball, Inmon y Medallón compiten al mismo nivel; (c) dejar la calidad y el gobierno para el final.
- **No sumar medidas no aditivas ni semiaditivas sobre el tiempo:** porcentajes y precios unitarios deben recalcularse como razón de sumas de medidas aditivas; saldos de inventario no se suman entre fechas.
- **Diferencia semántica SCD Tipo 2 vs. valor actual:** si se actualizan atributos en la fuente (p. ej., segmento de cliente) y se reconstruye un lakehouse sin SCD 2, los reportes históricos diferirán de la bodega Kimball. No es necesariamente un bug, sino una diferencia semántica que debe documentarse.
- **Sobrearquitectar vs. subarquitectar:** dos errores igual de costosos son montar un lakehouse con gobierno federado para tres tablas, o crear un lago sin catálogo ni dueños para toda una empresa.
- **Riesgos frecuentes en proyectos reales:** modelar sin preguntas de negocio (tablas sin uso), granularidad mal declarada (cifras que no cuadran al agregar), cuarentenas acumuladas sin revisión y dependencia de proveedor en servicios gestionados/catálogos aunque los archivos sean abiertos.
