# Arquitecturas y Tipos de Replicación en Bases de Datos

> **Fuente original:** `Corte 1/Lecturas/Lectura de repliación.txt`

## Fundamentos y Objetivos Arquitectónicos

La **replicación de datos** consiste en mantener copias continuas y actualizadas de una base de datos en múltiples nodos físicos o virtuales interconectados por red.

### Objetivos principales
- **Alta Disponibilidad (HA) y Tolerancia a Fallos:** elimina puntos únicos de fallo ante averías de hardware, SO o energía.
- **Escalabilidad Horizontal de Lectura (*Read Scaling*):** distribuye consultas `SELECT` entre múltiples réplicas secundarias, incrementando los **QPS** (*Queries Per Second*) globales.
- **Reducción de Latencia Geográfica:** acerca las réplicas a los usuarios en distintos centros de datos para reducir el **RTT** (*Round-Trip Time*) de lectura.
- **Recuperación ante Desastres (*Disaster Recovery - DR*):** preserva los datos mediante réplicas en zonas de disponibilidad independientes.

### Compromiso teórico: Teoremas CAP, PACELC y RPO/RTO
- **Teorema CAP (Brewer, 2000):** ante una partición de red ($P$), un sistema distribuido debe elegir entre **Consistencia ($C$)** o **Disponibilidad ($A$)**. Como las particiones son inevitables en redes reales, los sistemas se diseñan como **CP** o **AP**.
- **Teorema PACELC (Abadi, 2012):** extiende CAP a operación normal (sin particiones):
  $$\text{Si hay Partición (P)} \rightarrow [\text{A vs C}] \quad ; \quad \text{Else (E)} \rightarrow [\text{Latencia (L) vs C}]$$
  En operación normal se elige entre menor latencia o mayor consistencia.
- **Principio RPO / RTO:**
  - **RPO (*Recovery Point Objective*):** cantidad máxima de datos que se permite perder.
  - **RTO (*Recovery Time Objective*):** tiempo máximo aceptable de inactividad del sistema.

---

## Clasificación según la Sincronización Temporal

Depende del momento en que se confirma (`COMMIT`) la transacción al cliente respecto a la propagación del cambio a las réplicas.

### 1. Replicación Sincrónica (*Synchronous Replication*)
Secuencia operativa:
1. El cliente envía `INSERT`/`UPDATE` al nodo Primario.
2. El Primario procesa la transacción en su log local.
3. El Primario transmite el cambio a la Réplica Secundaria.
4. La Secundaria aplica/persiste el cambio y envía acuse de recibo (`ACK`).
5. El Primario recibe el `ACK` y confirma (`COMMIT`) al cliente.

- **Ventajas:** consistencia fuerte, cero pérdida de datos ($RPO = 0$), transparencia de lectura en cualquier nodo.
- **Desventajas:** latencia elevada (tiempo local + RTT de la réplica más lenta); disponibilidad reducida (si una réplica falla o cae la red, se bloquean las escrituras).

### 2. Replicación Asincrónica (*Asynchronous Replication*)
El Primario confirma (`COMMIT`) localmente al cliente y encola los cambios para enviarlos a las réplicas en segundo plano.
- **Ventajas:** rendimiento máximo (latencia limitada al disco local del primario) y alta disponibilidad (caída de una réplica no detiene al primario).
- **Desventajas:** pérdida potencial de datos ($RPO > 0$) si cae el primario antes de transmitir la cola; inconsistencia temporal por **lag de replicación (*Replication Lag*)** (consistencia eventual).

### 3. Replicación Semisincrónica (*Semi-synchronous Replication*)
Modelo híbrido: el Primario espera a que **al menos una réplica** reciba y escriba la transacción en su **Relay Log** y devuelva `ACK` antes de responder al cliente (sin exigir que todas las réplicas respondan ni que hayan ejecutado completamente la consulta).
- Garantiza que el dato exista en al menos dos ubicaciones físicas distintas antes del `COMMIT`, logrando $RPO \approx 0$ sin esperar a todas las réplicas.

---

## Clasificación según la Topología

1. **Primario-Secundario / Maestro-Esclavo (*Single-Master*):**
   - Escrituras (`INSERT`, `UPDATE`, `DELETE`, DDL) exclusivamente en el Primario; lecturas (`SELECT`) en Primario o Secundarios.
   - **Failover:** un monitoreo (*Heartbeat*) detecta la caída del primario, se selecciona y promociona una réplica secundaria por votación o configuración, y las aplicaciones redirigen sus escrituras.
2. **Multi-Maestro / Activo-Activo (*Multi-Master / Active-Active*):**
   - Todos los nodos aceptan lecturas y escrituras, propagando cambios bidireccionalmente.
   - **Ventaja:** sin punto único de fallo en escrituras ni necesidad de conmutación de roles.
   - **Desafío:** **conflictos de escritura (*Write Conflicts*)** cuando dos nodos modifican el mismo registro simultáneamente.
3. **Par a Par (*Peer-to-Peer / Distributed Quorum*):**
   - Inspirada en Amazon Dynamo; arquitectura simétrica sin maestros ni esclavos.
   - Cualquier nodo actúa como **Nodo Coordinador** y replica la operación a nodos vecinos según una función de **Hash Consistente**.

---

## Clasificación según el Formato de Transmisión

- **Basada en Sentencias (SBR — *Statement-Based Replication*):**
  - Transmite el SQL exacto (ej. `UPDATE producto SET stock = stock - 1 WHERE id = 100`).
  - **Ventaja:** consumo mínimo de ancho de banda incluso en borrados/actualizaciones masivas.
  - **Desventaja severa:** inconsistencia ante funciones no deterministas (`NOW()`, `RAND()`, `UUID()`, autoincrementales).
- **Basada en Filas (RBR — *Row-Based Replication*):**
  - Transmite los cambios exactos a nivel de bytes por fila (*Before and After Image*).
  - **Ventaja:** consistencia determinista; inmune a funciones dinámicas y *triggers*.
  - **Desventaja:** alto consumo de ancho de banda cuando una consulta modifica millones de filas.
- **Replicación Física (*Physical Log Shipping*) vs. Lógica:**
  - **Física:** envía bloques de disco o entradas del **WAL** (*Write-Ahead Log*); rápida y transparente, pero exige copias idénticas en motor y arquitectura de hardware.
  - **Lógica:** decodifica el log en eventos DML; permite replicar entre distintas versiones del motor, replicar solo tablas específicas o alimentar Data Warehouses.

---

## Algoritmos de Consenso, Quórum y Resolución de Conflictos

### Algoritmos de consenso: Paxos y Raft
Garantizan acuerdo sobre un valor o secuencia de comandos tolerando hasta $f$ fallos sobre un total de $2f + 1$ nodos.
- **Paxos (Leslie Lamport):** formal y robusto, pero conceptualmente complejo de implementar.
- **Raft (Ongaro y Ousterhout, 2014):** diseñado para ser comprensible; divide el consenso en **Elección de Líder** y **Replicación de Logs**.

### Quórum distribuido (sistemas P2P / Dynamo)
Variables: $N$ (factor de replicación total), $W$ (quórum de escritura) y $R$ (quórum de lectura).
- **Ecuación de consistencia estricta de quórum:**
  $$W + R > N$$
  Garantiza que el conjunto de nodos escritos y el de nodos leídos se solapan en al menos un nodo, asegurando la lectura del dato más reciente.

### Resolución de conflictos en Multi-Master
- **Last-Write-Wins (LWW):** prevalece el cambio con la marca de tiempo más reciente; alto riesgo ante desvíos de reloj (*Clock Drift*).
- **CRDTs (*Conflict-free Replicated Data Types*):** estructuras diseñadas matemáticamente para converger sin conflictos sin importar el orden de llegada (ej. contadores *PN-Counters*).
- **Vector Clocks:** listas de relojes lógicos por nodo para detectar escrituras concurrentes y exponerlas a la aplicación.

---

## Matriz Comparativa de Modelos de Replicación

| Modelo / Criterio | Garantía de Consistencia | RPO Potencial | Impacto en Latencia | Casos de Uso Ideales |
| --- | --- | --- | --- | --- |
| **Sincrónica** | Estricta (Fuerte) | $RPO = 0$ (Sin pérdida) | Alto (depende de la red) | Sistemas financieros, núcleo bancario |
| **Asincrónica** | Eventual | $RPO > 0$ (Pérdida riesgosa) | Muy bajo (local) | Reporting, BI, redes sociales |
| **Semisincrónica** | Equilibrada | $RPO \approx 0$ (Casi nulo) | Moderado | E-commerce, sistemas OLTP generales |
| **Multi-Maestro** | Eventual / Conflictos | $RPO > 0$ | Bajo local / Alto global | Sistemas multi-datacenter activos |
| **P2P Quórum** | Sintonizable ($W + R > N$) | Configurable | Ajustable según $W$ y $R$ | Bases de datos NoSQL, escala global |

---

## Implementación en Motores Reales

- **PostgreSQL:**
  - *Streaming Replication* (física, WAL byte a byte, sincrónica o asincrónica).
  - *Logical Replication* (modelo Publicación/Suscripción, tablas parciales, entre distintas versiones).
- **MySQL / MariaDB:** replicación asincrónica y semisincrónica vía `binlog`; **MySQL Group Replication (MGR)** con consenso basado en Paxos (Single-Master y Multi-Master con detección de conflictos).
- **Oracle Data Guard:**
  - *Maximum Protection:* sincrónico estricto.
  - *Maximum Availability:* semisincrónico (degrada temporalmente a asincrónico si falla la red hacia el standby para no detener producción).
  - *Maximum Performance:* asincrónico sin impacto en el primario.
- **MongoDB (Replica Sets):** arquitectura Primary-Secondary mediante **Oplog**, elección automática de líder con variante de Raft, consistencia configurable mediante *Read Concern* y *Write Concern* (ej. `w: "majority"`).
- **Apache Cassandra (Dynamo-Style):** arquitectura Peer-to-Peer sin maestro; consistencia configurable por consulta (`LOCAL_QUORUM`, `ONE`, `ALL`) combinada con *Hinted Handoff*, *Read Repair* y *Anti-Entropy Nodetool Repair*.

---

## Puntos clave y trampas frecuentes

- **PACELC completa a CAP:** incluso sin fallos de red ($E$), sigue existiendo el dilema entre **Latencia ($L$)** y **Consistencia ($C$)**.
- **Funciones no deterministas en SBR:** usar `NOW()`, `RAND()`, `UUID()` o autoincrementales en *Statement-Based Replication* genera divergencia de datos entre primario y réplicas.
- **Física vs. Lógica:** la replicación física (WAL) no permite replicar solo un subconjunto de tablas ni operar entre versiones distintas del motor; para eso se requiere replicación lógica.
- **Tolerancia a fallos en consenso:** para tolerar $f$ nodos caídos en Paxos/Raft se necesitan $2f + 1$ nodos.
- **Condición de consistencia en quórum:** $W + R > N$ es la regla exacta para evitar lecturas obsoletas por falta de intersección.
- **Clock Drift en LWW:** depender de marcas de tiempo en Multi-Master sin relojes sincronizados (NTP) provoca pérdida silenciosa de escrituras; preferir CRDTs o *Vector Clocks*.
- **Selección por dominio:** aplicaciones financieras exigen replicación sincrónica o semisincrónica con quórum mayoritario; el escalado masivo de lecturas web utiliza replicación asincrónica o lógica con balanceo en réplicas secundarias.
