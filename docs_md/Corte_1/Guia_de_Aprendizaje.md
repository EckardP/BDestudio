# Guía de Aprendizaje: Bases de Datos Avanzadas

> **Fuente original:** `Corte 1/Guia/Guia de Aprendizaje.txt` (también idéntico a `raw/Guia de Aprendizaje (3).pdf`)

## Evolución Arquitectural — Caso Transversal: GlobalPay Inc.

La progresión de técnicas de escalabilidad y gestión de datos se estructura en cinco fases sobre un caso financiero que escala desde un monolito hasta más de 100 millones de transacciones diarias:

| Fase | Escenario / Problema | Solución |
| --- | --- | --- |
| **Fase 1: Monolito local** | Base de datos única con consultas lentas | **Indexación** |
| **Fase 2: Crecimiento masivo de datos** | Tablas gigantescas con problemas de mantenimiento | **Fragmentación** |
| **Fase 3: Caídas del servidor y alta demanda** | Riesgo de *downtime* y problemas de disponibilidad | **Replicación** |
| **Fase 4: Adquisiciones y sistemas diversos** | Bases de datos heterogéneas aisladas | **Federación** |
| **Fase 5: Saturación de hardware (límite vertical)** | Escrituras masivas globales y cuello de botella en un solo servidor | **Sharding** (escalado horizontal) |

---

## 1. Indexación — Búsqueda Eficiente

### Problema y fundamentos
- Sin índices, el motor realiza un **Full Table Scan** (escaneo completo de la tabla), leyendo cada página del disco de principio a fin con complejidad $O(N)$. Al pasar de 100,000 a 15 millones de registros, esto provoca *timeouts*.
- Un **índice** es una estructura de datos auxiliar ($O(\log N)$ o $O(1)$) que almacena punteros a las filas físicas de una tabla ($O(N)$).

### Estructuras principales
1. **Árboles B / B+ (B-Trees / B+Trees)**
   - Estructura por excelencia en motores relacionales (PostgreSQL, MySQL, Oracle, SQL Server).
   - **Balanceado:** la distancia desde la raíz hasta cualquier hoja es siempre la misma.
   - **Eficiencia:** buscar entre 10,000,000 de registros requiere aproximadamente 3 o 4 lecturas de bloque de disco frente a millones en un escaneo completo.
   - **Complejidad temporal de búsqueda:**
     $$\text{Complejidad} = O(\log_B N)$$
     donde $B$ es el factor de ramificación (hijos por nodo) y $N$ el número total de registros.
2. **Índices Hash**
   - Aplican una función Hash sobre la clave para calcular la dirección de memoria.
   - **Uso:** únicamente búsquedas de igualdad exacta (`WHERE id = 500`).
   - **Complejidad:** $O(1)$ en promedio.
   - **Limitación:** no sirven para búsquedas por rango (`WHERE fecha >= '2026-01-01'`).
3. **Índices invertidos (GIN / GiST)**
   - Utilizados para texto completo (*Full-Text Search*) o tipos de datos complejos como `JSONB` y datos geoespaciales (`PostGIS`).

### Costo oculto de la indexación (Trade-Off)
- **Espacio en disco:** cada índice es una estructura física adicional que consume almacenamiento.
- **Overhead de escritura (`INSERT`, `UPDATE`, `DELETE`):** cada modificación en la tabla obliga al motor a actualizar tanto la tabla física como todos los índices asociados.

---

## 2. Fragmentación — Dividir para Conquistar

### Problema
Cuando una tabla alcanza cientos de millones de registros (ej. 200 millones), las tareas de mantenimiento (*backups*, reconstrucción de índices, borrado de históricos) congelan la base de datos y los accesos presentan patrones regionales diferenciados.

### Tipos de fragmentación
- **Fragmentación Horizontal (*Horizontal Partitioning*):** divide la tabla por filas (tuplas) según un predicado lógico $P$.
  - **Horizontal Primaria:** se basa en atributos de la misma tabla (ej. `pais_origen = 'MX'`).
  - **Horizontal Derivada:** se basa en la relación con otra tabla previamente fragmentada (ej. fragmentar `detalles_pago` según la fragmentación de `facturas`).
- **Fragmentación Vertical (*Vertical Partitioning*):** divide la tabla por columnas (atributos).
  - La **clave primaria (*Primary Key*)** debe incluirse obligatoriamente en todos los fragmentos para permitir la reconstrucción.
  - **Uso común:** separar columnas de acceso frecuente (*Hot Data*) de columnas pesadas o de acceso esporádico (*Cold Data*, como `TEXT` largos o `BLOB`s), o aislar datos confidenciales.
- **Fragmentación Híbrida / Mixta:** combina ambas técnicas (primero vertical y luego horizontal sobre cada fragmento, o viceversa).

### Reglas de correctitud de Codd y Date
Para garantizar la integridad, toda fragmentación válida debe cumplir tres reglas:

1. **Exhaustividad (*Completeness*):** todo elemento $d \in R$ debe pertenecer al menos a un fragmento $R_i$ (no se pierden datos).
   $$\bigcup R_i = R$$
2. **Reconstrucción (*Reconstruction*):** debe existir un operador relacional que reconstruya exactamente la relación original $R$:
   - Horizontal (Unión): $R = R_1 \cup R_2 \cup \dots \cup R_n$
   - Vertical (Join): $R = R_1 \bowtie R_2 \bowtie \dots \bowtie R_n$
3. **Disyunción (*Disjointness*):** si un dato $d$ aparece en $R_i$, no debe aparecer en ningún otro fragmento $R_j$ (excepto las claves primarias en fragmentación vertical).
   $$R_i \cap R_j = \emptyset$$

---

## 3. Replicación — Alta Disponibilidad y Resiliencia

### Problema
Un único servidor representa un **Punto Único de Fallo (*Single Point of Failure - SPOF*)**: un fallo de hardware (RAM/disco) deja la plataforma fuera de línea.

### Topologías de replicación
- **Primario-Secundario (*Master-Slave / Leader-Follower*):**
  - Un único nodo (**Primario**) procesa escrituras (`INSERT`, `UPDATE`, `DELETE`).
  - Las réplicas (**Secundarios**) reciben el flujo de datos y procesan únicamente lecturas (`SELECT`).
  - **Ventaja:** escala la capacidad de lectura de forma casi ilimitada.
- **Multi-Primario (*Multi-Master / Active-Active*):**
  - Cualquier nodo del clúster acepta lecturas y escrituras.
  - **Desafío:** requiere algoritmos de resolución de conflictos cuando dos nodos modifican el mismo registro simultáneamente (ej. *vector clocks*, *Last-Write-Wins*).

### Modos de sincronización

| Modo de Sincronización | Mecanismo de Funcionamiento | Ventajas | Desventajas |
| --- | --- | --- | --- |
| **Sincrónico** | El primario espera a que la réplica confirme la escritura en disco antes de responder al cliente. | Cero pérdida de datos ($RPO = 0$). Garantía de consistencia fuerte. | Alta latencia. Si la réplica falla, las escrituras se bloquean. |
| **Asincrónico** | El primario confirma la escritura al cliente y envía los datos a la réplica en segundo plano. | Latencia mínima. Si la réplica cae, el primario sigue operando. | Riesgo de pérdida de datos si el primario cae antes de sincronizar. |
| **Semisincrónico** | El primario espera la confirmación de al menos una réplica antes de responder. | Balance óptimo entre velocidad y seguridad de datos. | Complejidad moderada de configuración. |

### Teorema CAP y consistencia eventual
Formulado por Eric Brewer, establece que en un sistema distribuido es imposible garantizar simultáneamente las tres propiedades:
- **Consistencia (C):** todos los nodos ven exactamente los mismos datos al mismo tiempo.
- **Disponibilidad (A):** cada petición recibe una respuesta (éxito o fallo), sin garantía de que contenga el dato más reciente.
- **Tolerancia al Particionamiento (P):** el sistema sigue funcionando pese a fallos de red entre nodos.

> **Regla de Oro:** En redes distribuidas modernas, los fallos de red ($P$) son inevitables; por lo tanto, el diseño arquitectónico siempre exige elegir entre **Consistencia (CP)** o **Disponibilidad (AP)**.

---

## 4. Federación — Integración en Entornos Heterogéneos

### Problema
Integrar en tiempo real datos dispersos en múltiples motores distintos (ej. PostgreSQL, Oracle y MongoDB tras adquisiciones) sin migrar todo a un único repositorio.

### Características fundamentales de las BD Federadas (FDBMS)
1. **Autonomía:** las bases de datos locales no modifican sus esquemas ni su administración para integrarse en la federación.
2. **Heterogeneidad:** integra motores de distintos fabricantes (SQL Server, MySQL, PostgreSQL) y distintos modelos de datos (Relacional, Documental, Grafo).
3. **Distribución Implícita:** para el usuario final, el sistema se comporta como una única base de datos centralizada.

---

## 5. Sharding — Escalabilidad Horizontal Masiva

### Problema
Cuando el **Escalado Vertical (*Scale-Up*)** alcanza el límite físico de CPU, RAM e I/O del servidor más potente disponible, es necesario dividir tanto lecturas como escrituras entre múltiples servidores independientes (**Escalado Horizontal / *Scale-Out***).

### Estrategias de distribución
1. **Sharding basado en rangos (*Range-Based Sharding*):**
   - Divide claves por rangos contiguos (ej. IDs 1–1,000,000 al Shard 1; 1,000,001–2,000,000 al Shard 2).
   - **Riesgo:** generación de **Hotspots** (puntos calientes). Con IDs correlativos, el último shard recibe el 100% de las escrituras nuevas mientras los demás quedan ociosos.
2. **Sharding basado en Hash (*Hash-Based Sharding*):**
   - Aplica una función Hash al *Shard Key*:
     $$\text{Número de Shard} = \text{Hash}(\text{Shard Key}) \pmod N$$
     donde $N$ es el número total de shards.
   - **Ventaja:** distribución uniforme de carga.
   - **Desventaja:** reorganizar datos al añadir un nuevo shard ($N + 1$) es muy costoso, salvo que se use *Consistent Hashing*.
3. **Hashing Consistente (*Consistent Hashing*):**
   - Asigna nodos y claves a un anillo conceptual de tamaño $2^{32}$.
   - Minimiza la reubicación de datos al agregar o quitar servidores: solo se mueve $\frac{1}{k}$ de las claves, donde $k$ es el número de shards.

### Retos críticos del Sharding
1. **Cross-Shard Joins:** un `JOIN` entre tablas en shards físicamente distintos exige transferir millones de filas por la red, destruyendo el rendimiento.
2. **Transacciones Distribuidas (*Two-Phase Commit - 2PC*):** garantizar ACID entre múltiples shards requiere coordinación en dos fases:
   - **Fase de Preparación (*Prepare Phase*):** el coordinador pregunta a todos los shards si están listos para escribir.
   - **Fase de Compromiso (*Commit Phase*):** si todos responden positivamente, se ordena confirmar la escritura.

---

## 6. Matriz Comparativa e Integradora de Decisiones

| Criterio | Indexación | Fragmentación | Replicación | Federación | Sharding |
| --- | --- | --- | --- | --- | --- |
| **Objetivo Principal** | Acelerar lectura local ($O(\log N)$) | Organizar lógicamente grandes volúmenes | Alta disponibilidad y escalabilidad de lectura | Integrar bases de datos heterogéneas existentes | Escalabilidad horizontal masiva de lectura y escritura |
| **Nivel de Aplicación** | Estructura interna de tabla (Disco/Memoria) | Lógico (un motor de BD) | Red / Capa de infraestructura | Capa Middleware / Wrapper (FDW) | Arquitectura distribuida / Proxy |
| **Impacto en Escritura** | Negativo: actualiza el árbol de índice | Neutro: ligero overhead de enrutamiento interno | Variable: depende de si es sincrónica o asincrónica | Dependiente: de los permisos del sistema externo | Positivo: reparte escrituras entre múltiples discos/CPUs |
| **¿Requiere Hardware Adicional?** | No | No necesariamente | Sí: múltiples servidores | Sí: uniones entre servidores distintos | Sí: clúster de servidores independientes |
| **Escenario Ideal** | Consultas lentas por escaneo de tablas | Tablas históricas de cientos de millones de filas | Tolerancia a fallos y alta carga de `SELECT` | Integrar *legacy systems* sin migración de datos | Saturación total de I/O, CPU o RAM en el servidor primario |

---

## 7. Escenario de Diseño y Preguntas de Autoevaluación

### Escenario práctico (ShopWorld)
- **Requisitos:** 50 millones de compras anuales; *uptime* exigido del 99.99%; analistas de BI consultando datos de MySQL desde PostgreSQL; escrituras que saturan la capacidad del servidor AWS RDS más potente disponible.
- **Reto:** definir en qué capa aplicar Indexación, Fragmentación, Replicación, Federación y Sharding.

### Preguntas clave de autoevaluación
1. ¿Por qué un índice B-Tree no es adecuado para realizar búsquedas por rango sobre datos de geolocalización (Latitud, Longitud)?
2. Si una tabla se fragmenta verticalmente en dos partes, ¿qué requisito indispensable debe cumplirse para no violar la regla de Reconstrucción de Codd?
3. ¿Cuál es la diferencia técnica fundamental entre Fragmentación Horizontal y Sharding?
4. En un sistema con réplicas asincrónicas, un usuario actualiza su foto de perfil y recarga la página inmediatamente, pero sigue viendo la foto vieja. ¿Cómo se denomina este fenómeno y cómo se mitiga?

---

## Puntos clave y trampas frecuentes

- **No indexar todas las columnas:** cada índice añade costo de disco y penaliza cada `INSERT`, `UPDATE` y `DELETE`.
- **Índices Hash vs. rangos:** los índices Hash son $O(1)$ solo para igualdad exacta (`=`); no sirven para rangos (`>=`, `BETWEEN`, etc.).
- **Clave primaria en fragmentación vertical:** es la única excepción a la regla de Disyunción ($R_i \cap R_j = \emptyset$) y es obligatoria en todos los fragmentos para no violar la regla de Reconstrucción mediante `JOIN`.
- **Teorema CAP en la práctica:** $P$ (particiones de red) no se elige ni se evita; la decisión real es **CP** o **AP**.
- **Hotspots en Sharding por rangos:** usar IDs autoincrementales en *Range-Based Sharding* concentra el 100% de las escrituras en el último shard.
- **Rehash en Sharding por Hash simple:** añadir un nodo cambia $\pmod N$ a $\pmod{N+1}$ y obliga a reubicar casi todos los datos; *Consistent Hashing* reduce el movimiento a $\frac{1}{k}$.
- **Cross-Shard Joins y 2PC:** son los dos mayores cuellos de botella de rendimiento y coordinación al implementar Sharding.
