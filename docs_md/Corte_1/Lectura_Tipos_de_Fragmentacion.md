# Tipos de Fragmentación en Bases de Datos Relacionales Distribuidas (DDBMS)

> **Fuente original:** `Corte 1/Lecturas/Tipos_de_Fragmentacion_Bases_de_Datos.txt`

## Fundamentos de las Bases de Datos Distribuidas

- Una **Base de Datos Distribuida (DDB)** es una colección de múltiples bases de datos lógicamente interrelacionadas, repartidas sobre distintos nodos físicos de una red sin memoria ni hardware compartidos, gestionada por un **DDBMS**.
- **Causas del particionamiento:** cuellos de botella de E/S y red, competencia por recursos (CPU/disco entre consultas masivas y OLTP) y punto único de fallo (*Single Point of Failure*).
- **Principio de Localidad de Referencia:** almacenar los fragmentos en los nodos donde se acceden con mayor frecuencia para minimizar transferencias por red y maximizar la ejecución paralela. La fragmentación no es duplicación arbitraria, sino una descomposición sintáctica y relacional guiada por las consultas y transacciones del sistema.

---

## Reglas Fundamentales de Correctitud (Ceri y Pelagatti, 1984)

Todo esquema de fragmentación relacional válido debe cumplir axiomáticamente:

1. **Compleitud (*Completeness*):** todo elemento de datos (tupla o atributo) de la relación global $R$ debe estar en al menos un fragmento $R_i$ (sin pérdida de datos):
   $$\forall x \in R, \; \exists i \mid x \in R_i$$
2. **Reconstrucción (*Reconstruction*):** debe existir un operador relacional $\nabla$ que reensamble exactamente $R$ a partir de sus fragmentos:
   $$R = \nabla_{i=1..n}(R_i)$$
   - **Horizontal:** Unión relacional ($\cup$).
   - **Vertical:** Join natural ($\bowtie$) sobre la Clave Primaria.
   - **Híbrida:** combinación ordenada de Uniones y Joins naturales.
3. **Disyunción (*Disjointness*):** los fragmentos deben ser mutuamente excluyentes para evitar duplicación no controlada:
   $$\text{Si } d \in R_i \Rightarrow d \notin R_j \quad (\forall i \neq j)$$
   - **Excepción en fragmentación vertical:** la **Clave Primaria (PK)** se replica obligatoriamente en todos los fragmentos verticales para posibilitar el `JOIN` de reconstrucción.

---

## 1. Fragmentación Horizontal

Divide las tuplas (filas) de $R$ en subconjuntos disjuntos manteniendo todas las columnas. En álgebra relacional se define mediante **Selección ($\sigma$)**:
$$R_i = \sigma_{P_i}(R)$$

### Fragmentación Horizontal Primaria (PHF)
Aplica predicados de selección sobre atributos de la propia tabla.
- **Algoritmo de Predicados Minitérminos:** dado un conjunto de predicados simples $Pr = \{pr_1, pr_2, \dots, pr_m\}$, se generan predicados minitérminos $M = \{m_1, \dots, m_z\}$ como conjunciones de predicados en forma verdadera o negada:
  $$m_k = \bigwedge_{pr_j \in Pr} pr_j^* \quad (\text{donde } pr_j^* \text{ es } pr_j \text{ o } \neg pr_j)$$
- **Ejemplo (`CUENTA_BANCARIA`):**
  - `F_NORTE` $= \sigma_{\text{Sucursal\_Ubicacion} = \text{'Norte'}}(\text{CUENTA\_BANCARIA})$
  - `F_CENTRO` $= \sigma_{\text{Sucursal\_Ubicacion} = \text{'Centro'}}(\text{CUENTA\_BANCARIA})$
  - `F_SUR` $= \sigma_{\text{Sucursal\_Ubicacion} = \text{'Sur'}}(\text{CUENTA\_BANCARIA})$
  - **Reconstrucción:** $\text{CUENTA\_BANCARIA} = F_{\text{NORTE}} \cup F_{\text{CENTRO}} \cup F_{\text{SUR}}$

### Fragmentación Horizontal Derivada (DHF)
Fragmenta una tabla secundaria/hija ($R$) basándose en la fragmentación previa de una tabla primaria/padre ($S$) vinculada por **clave foránea**. Se formula mediante **Semi-Join ($\ltimes$)**:
$$R_i = R \ltimes_{\text{Clave\_Foranea}} S_i = \pi_{\text{Atributos}(R)}(R \bowtie_{\text{Clave\_Foranea}} S_i)$$
- **Ejemplo (`CLIENTE` y `PEDIDO`):**
  - `P_NORTE` $= \text{PEDIDO} \ltimes_{\text{ID\_Cliente}} C_{\text{NORTE}}$
  - `P_SUR` $= \text{PEDIDO} \ltimes_{\text{ID\_Cliente}} C_{\text{SUR}}$
  - **Beneficio:** co-ubica clientes y sus pedidos en el mismo nodo, evitando transferencias costosas de red en los `JOIN`.

---

## 2. Fragmentación Vertical

Divide los atributos (columnas) de $R$ manteniendo la totalidad de las filas. En álgebra relacional usa **Proyección ($\pi$)**:
$$R_i = \pi_{A_i}(R)$$
donde la clave primaria $PK \subseteq A_i$ para todo fragmento $i$.

### Algoritmo de Afinidad de Atributos y BEA
El agrupamiento de columnas se basa en patrones reales de acceso:
1. **Matriz de Uso de Atributos (AUM):** matriz binaria que indica qué consultas acceden a qué atributos.
2. **Matriz de Afinidad de Atributos (AAM):** mide con qué frecuencia se acceden conjuntamente pares de atributos $(A_i, A_j)$.
3. **Algoritmo de Energía de Enlace (BEA — *Bond Energy Algorithm*):** reordena filas y columnas de la AAM para formar bloques densos de atributos altamente correlacionados.

### Ejemplo (`EMPLEADO_CORPORATIVO`)
- `F_PERFIL` $= \pi_{\text{ID\_Emp, Nombre, Cargo, Departamento}}(\text{EMPLEADO\_CORPORATIVO})$ *(servidor web público)*
- `F_NOMINA` $= \pi_{\text{ID\_Emp, Num\_Cuenta\_Bancaria, Salario\_Base, Evaluacion\_Desempeno}}(\text{EMPLEADO\_CORPORATIVO})$ *(servidor financiero seguro)*
- **Reconstrucción:** $\text{EMPLEADO\_CORPORATIVO} = F_{\text{PERFIL}} \bowtie_{\text{ID\_Emp}} F_{\text{NOMINA}}$

---

## 3. Fragmentación Híbrida o Mixta

Combina anidación de fragmentación horizontal y vertical sobre la misma relación, formando un **Árbol de Fragmentación** (con $R$ en la raíz):
- **Vertical-Horizontal:** primero proyección por columnas, luego selección por tuplas en cada fragmento vertical.
- **Horizontal-Vertical:** primero selección por tuplas, luego proyección por columnas en cada subconjunto de filas.

### Ejemplo ERP (`PACIENTE`)
1. **Paso 1 (Vertical por seguridad/rendimiento):**
   - `F_MEDICO` $= \pi_{\text{ID\_Paciente, Nombre, Diagnostico, Medico\_Asignado, Sede\_Hospital}}(\text{PACIENTE})$
   - `F_FACTURACION` $= \pi_{\text{ID\_Paciente, Tarjeta\_Credito, Historial\_Pagos, Sede\_Hospital}}(\text{PACIENTE})$
2. **Paso 2 (Horizontal por `Sede_Hospital`):**
   - `F_MEDICO_MADRID`, `F_MEDICO_BARCELONA`, `F_FACT_MADRID`, `F_FACT_BARCELONA`.
3. **Reconstrucción total:**
   $$\text{PACIENTE} = (F_{\text{MEDICO\_MADRID}} \cup F_{\text{MEDICO\_BARCELONA}}) \bowtie_{\text{ID\_Paciente}} (F_{\text{FACT\_MADRID}} \cup F_{\text{FACT\_BARCELONA}})$$

---

## Transparencia de Datos y Estrategias de Asignación

### Niveles de transparencia de fragmentación
1. **Transparencia de Fragmentación (Nivel máximo):** el usuario consulta el esquema global (`SELECT * FROM CLIENTE`) ignorando la existencia de fragmentos; el optimizador reescribe y enruta.
2. **Transparencia de Localización:** el usuario conoce los nombres de los fragmentos (`C_NORTE`, `C_SUR`), pero desconoce en qué nodos físicos residen.
3. **Transparencia de Mapeo / Local (Nivel mínimo):** el usuario debe especificar explícitamente el fragmento y el nodo/IP ejecutor (ej. `SELECT * FROM C_NORTE@Nodo_Bogota`).

### Problema de Asignación (*Allocation Problem*)
1. **Sin Replicación (Disjunto):** cada fragmento reside en un único nodo. Mínimo costo de almacenamiento y escritura, pero el fallo del nodo indisponibiliza el fragmento.
2. **Replicación Total:** todos los fragmentos en todos los nodos. Máxima velocidad de lectura y tolerancia a fallos, pero encarece escrituras y consistencia.
3. **Replicación Parcial:** solo se replican fragmentos críticos o de alta lectura en nodos estratégicos. Modelo más usado en la práctica industrial.

---

## Matriz Comparativa de Tipos de Fragmentación

| Criterio / Tipo | H. Primaria | H. Derivada | Vertical | Híbrida |
| --- | --- | --- | --- | --- |
| **Eje de división** | Filas (Tuplas) | Filas (Tuplas) | Columnas (Campos) | Filas y Columnas |
| **Operador de división** | Selección ($\sigma$) | Semi-Join ($\ltimes$) | Proyección ($\pi$) | $\sigma$ y $\pi$ combinados |
| **Operador de reconstrucción** | Unión ($\cup$) | Unión ($\cup$) | Join Natural ($\bowtie$) | $\bowtie$ y $\cup$ combinados |
| **Requisito clave** | Predicados disjuntos | Clave foránea activa | Clave primaria en todo fragmento | Árbol sintáctico coherente |

---

## Implementaciones Comerciales y Modernas

- **PostgreSQL + Citus Data:** fragmentación horizontal mediante *Distributed Tables* usando una *Distribution Column* (*Sharding Key*) con función Hash sobre múltiples *workers*.
- **Oracle Partitioning & Oracle Sharding:** particionamiento horizontal nativo en instancia única y sharding geográfico distribuido; soporta **Rango, Lista, Hash e Híbrido** (*Composite Partitioning*).
- **Google Cloud Spanner y CockroachDB (NewSQL):** dividen automáticamente tablas en rangos continuos ordenados por clave primaria llamados **Splits** o **Ranges** (fragmentación horizontal dinámica), reequilibrados con consenso **Raft** o **Paxos**.

---

## Puntos clave y trampas frecuentes

- **Requisito inviolable en fragmentación vertical:** omitir la Clave Primaria en cualquiera de los fragmentos verticales viola la regla de **Reconstrucción** e impide volver a asociar las columnas mediante `JOIN`.
- **Operadores exactos de álgebra relacional:** no confundir el operador de división de H. Primaria ($\sigma$), H. Derivada (Semi-Join $\ltimes$) y Vertical ($\pi$), ni sus operadores inversos de reconstrucción ($\cup$ vs. $\bowtie$).
- **Auditoría de las 3 reglas de Ceri y Pelagatti:** si los predicados horizontales no son mutuamente excluyentes se viola **Disyunción**; si un valor queda fuera de todos los predicados se viola **Compleitud**.
- **Orden en reconstrucción híbrida:** debe respetar la estructura del Árbol de Fragmentación (reconstruir primero las uniones horizontales por rama vertical y luego aplicar el `JOIN` sobre la clave primaria, según el orden en que se fragmentó).
- **Criterio práctico de elección:** H. Primaria para particionamiento geográfico/temporal; H. Derivada para tablas de detalle/hijas que hacen `JOIN` frecuente con la padre; Híbrida para sistemas globales complejos con requisitos simultáneos de seguridad por columnas y distribución geográfica.
