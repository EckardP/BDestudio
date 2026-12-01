# Sistemas de Bases de Datos Federadas (FDBS)

> **Fuente original:** `Corte 1/Lecturas/Bases_de_Datos_Federadas_Documento_Tecnico.txt`

## Introducción y Diferencia con DDBS

- Los procesos tradicionales de **ETL** hacia un repositorio central presentan limitaciones de latencia, costos de almacenamiento, redundancia y gobernanza.
- Un **Sistema de Bases de Datos Federadas (FDBS)** ofrece interoperabilidad y acceso unificado a datos distribuidos conservando la autonomía operativa y de diseño de los sistemas locales participantes.
- **DDBS homogéneo vs. FDBS:**
  - Un **DDBS homogéneo** se diseña de arriba hacia abajo (*top-down*).
  - Un **FDBS** se construye de abajo hacia arriba (*bottom-up*), integrando bases de datos autónomas y preexistentes.

---

## Definición y Taxonomía de los Sistemas Multibase

Según **Sheth y Larson (1990)**, un FDBS es una colección de sistemas de bases de datos cooperativos y autónomos clasificados según dos dimensiones:
- **Autonomía:** grado en que cada base de datos opera independientemente sin control centralizado.
- **Heterogeneidad:** diversidad en modelos de datos, lenguajes de consulta, hardware, protocolos de red y semántica de dominios.

### Clasificación de sistemas multibase
1. **Sistemas No Federados:** los sistemas componentes desconocen la existencia de la federación y no existe un esquema global unificado; los usuarios emplean lenguajes de multidatos especializados.
2. **Sistemas Federados (FDBS):** existe cooperación formalizada mediante esquemas integrados/federados que ofrecen una interfaz transparente. Se subdividen en:
   - **Federación Estrechamente Acoplada (*Tightly Coupled*):** existe un único esquema federado global gestionado centralizadamente que consolida toda la información exportada.
   - **Federación Laxamente Acoplada (*Loosely Coupled*):** no hay un único esquema global; usuarios o administradores crean múltiples esquemas federados específicos por aplicación o dominio.

---

## Arquitectura de Referencia de Sheth y Larson (5 Niveles)

| Nivel | Esquema | Función |
| --- | --- | --- |
| **1** | **Esquema Local (LS — *Local Schema*)** | Esquema conceptual nativo de cada BD componente (ej. PostgreSQL, MongoDB, MySQL), sin modificaciones. |
| **2** | **Esquema de Componentes (CS — *Component Schema*)** | Traducción del Esquema Local a un **Modelo de Datos Canónico (CDM)** común (ej. Entidad-Relación Extendido o Relacional Estándar), eliminando diferencias sintácticas. |
| **3** | **Esquema Exportado (ES — *Export Schema*)** | Subconjunto del CS que cada sistema local decide exponer a la federación, incluyendo restricciones de acceso y políticas de privacidad locales. |
| **4** | **Esquema Federado (FS — *Federated Schema*)** | Integración global de múltiples Esquemas Exportados; resuelve conflictos semánticos, estructurales y de nombres (sinónimos, homónimos). |
| **5** | **Esquema Externo (XS — *External Schema*)** | Vistas personalizadas sobre el Esquema Federado orientadas a usuarios, aplicaciones o políticas de seguridad específicas. |

---

## Autonomía y Heterogeneidad

### Las cuatro dimensiones de la autonomía local
1. **Autonomía de Diseño (*Design Autonomy*):** libertad para modificar modelo de datos, índices, semántica y algoritmos sin aprobación federada.
2. **Autonomía de Ejecución (*Execution Autonomy*):** capacidad de decidir cuándo y cómo ejecutar transacciones locales frente a peticiones federadas, priorizando la carga local.
3. **Autonomía de Asociación (*Association Autonomy*):** facultad de decidir con quién compartir datos y qué porción exponer.
4. **Autonomía de Comunicación (*Communication Autonomy*):** capacidad de decidir si responde o no a mensajes o peticiones de coordinación externa.

### Clasificación de la heterogeneidad
1. **Heterogeneidad de Sistema:** diferencias en protocolos de red, sistemas operativos o hardware.
2. **Heterogeneidad de Modelo (Sintáctica):** distintos modelos de datos entre DBMS (Relacional, Documental, Grafo, Clave-Valor).
3. **Heterogeneidad Estructural y de Esquema:** tipos de datos, escalas, formatos (ej. precios en USD vs. EUR) o convenciones de nombres distintas para el mismo atributo.
4. **Heterogeneidad Semántica:** divergencias en el significado de las entidades:
   - **Homónimos:** mismo nombre, diferente concepto.
   - **Sinónimos:** diferente nombre, mismo concepto.
   - Requiere ontologías y mapeos semánticos avanzados.

---

## Procesamiento y Optimización de Consultas Federadas

El procesador de consultas traduce una consulta global sobre el Esquema Federado en subconsultas locales minimizando E/S local, CPU y, principalmente, latencia de red.

### Fases de procesamiento
1. **Parsing y Verificación:** análisis sintáctico y semántico contra el Esquema Federado.
2. **Reescritura y Descomposición:** traducción de nombres federados a esquemas exportados mediante reglas algebraicas y vistas de integración.
3. **Optimización Global:** evaluación de planes distribuidos comparando costo de transferencia por red frente a procesamiento local.
4. **Ejecución y Ensamble:** envío de subconsultas a conectores/*wrappers* locales, recolección de resultados parciales y combinación final (`JOIN`, `UNION`, `AGGREGATE`) en el coordinador.

### Técnicas de optimización heurística
Dado que el optimizador federado carece de estadísticas profundas de los motores locales (como histogramas), emplea:
- **Pushdown Optimization (Predicados y Proyecciones):** enviar filtros (`WHERE`) y selecciones de columnas (`SELECT`) directamente al motor local para reducir el volumen transferido por red.
- **Semi-Join Optimization:** filtrar filas remotas transmitiendo únicamente las claves primarias coincidentes obtenidas de la otra tabla.
- **Adaptive Query Processing:** mantener estadísticas dinámicas de costo de red y tiempo de respuesta en ejecución.

---

## Gestión de Transacciones Distribuidas

Garantizar ACID entre múltiples bases federadas es complejo porque la autonomía de ejecución impide controlar directamente los gestores de bloqueos locales.

### Protocolo de Compromiso en Dos Fases (2PC)
1. **Fase de Preparación (*Prepare Phase*):** el coordinador envía `PREPARE` a los nodos locales; cada nodo persiste en su WAL y responde `VOTE_COMMIT` o `VOTE_ABORT`.
2. **Fase de Compromiso (*Commit Phase*):** si todos votan favorablemente, el coordinador envía `GLOBAL_COMMIT`; si al menos uno falla o vota en contra, envía `GLOBAL_ABORT` y todos deshacen sus cambios.

### Patrón Saga (entornos asincrónicos)
Cuando 2PC es inviable por alto costo de bloqueo o falta de soporte en bases NoSQL, **Saga** descompone la transacción global en una secuencia de transacciones locales independientes; cada paso exitoso tiene asociada una **transacción compensatoria** en caso de fallo posterior.

---

## Cuadro Comparativo: Arquitecturas de Integración de Datos

| Criterio | Base de Datos Federada (FDBS) | Data Warehouse | Data Lake | Data Mesh |
| --- | --- | --- | --- | --- |
| **Ubicación de Datos** | Descentralizada (en origen) | Centralizada (almacén único) | Centralizada / Distribuida en Cloud | Descentralizada (Dominio) |
| **Latencia de Datos** | Tiempo Real / Bajo Demanda | Batch / Diferido (ETL) | Batch / Near Real-time | Near Real-time / Eventos |
| **Modelo de Datos** | Virtual / Mapeo Canónico | Esquema en Escritura (Star/Snowflake) | Esquema en Lectura (*Raw Data*) | Orientado a Productos de Datos |
| **Autonomía Local** | Muy Alta | Nula (datos copiados) | Nula (datos centralizados) | Alta (Gobernanza Federada) |

---

## Implementaciones y Motores Modernos

- **Trino (antes PrestoSQL) y PrestoDB:** motor SQL distribuido para analítica interactiva sobre fuentes heterogéneas (RDBMS, Hive, Cassandra, Iceberg, MongoDB) sin mover datos; arquitectura **Coordinador + Workers** con conectores optimizados y *pushdown* de predicados.
- **Foreign Data Wrappers (FDW) en PostgreSQL:** implementa el estándar **SQL/MED** (`ISO/IEC 9075-9`). Mediante `postgres_fdw` o conectores para MySQL, Oracle y MongoDB, permite consultar tablas externas como si fueran locales.
- **Plataformas de Virtualización de Datos (Denodo, Cisco Data Virtualization):** capa semántica empresarial con caché inteligente, seguridad basada en atributos (**ABAC**) y optimización en memoria.

---

## Seguridad, Gobernanza y Privacidad

- **Mapeo de Identidades y Autenticación:** traducir la identidad federada a credenciales locales respetando el principio de **menor privilegio**.
- **Cumplimiento Regulatorio:** cumplimiento de normativas (GDPR, CCPA, leyes locales) mediante **enmascaramiento dinámico de datos (*Dynamic Data Masking*)** y cifrado en tránsito.
- **Auditoría Distribuida:** consolidación de logs de los nodos locales para auditoría forense.

---

## Puntos clave y trampas frecuentes

- **Bottom-up vs. Top-down:** un FDBS integra sistemas preexistentes y autónomos (*bottom-up*), a diferencia de un DDBS homogéneo (*top-down*).
- **Orden y rol de los 5 esquemas de Sheth y Larson:** `LS -> CS (CDM) -> ES (privacidad/acceso) -> FS (resolución de conflictos) -> XS (vistas de usuario)`. Confundir CS con ES o FS es un error clásico.
- **Conflictos semánticos:** distinguir claramente **homónimos** (mismo nombre, distinto concepto) de **sinónimos** (distinto nombre, mismo concepto).
- **Por qué se usa Pushdown y Semi-Join:** el optimizador federado no tiene acceso a estadísticas internas (histogramas) de los motores locales, y la latencia de red es el factor de costo dominante.
- **Límites de 2PC en federación:** la autonomía de ejecución y la presencia de motores NoSQL hacen que 2PC sea costoso o inviable por bloqueos, motivando el uso del **Patrón Saga** con transacciones compensatorias.
