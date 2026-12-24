# TECHNICAL CHANGE REQUEST

**Tipo:** Refinamiento técnico  
**Prioridad:** Baja

### 1. OBJETIVO
Mostrar al usuario con mayor claridad las cantidades pagadas por pagos (payments) y las cantidades pagadas con saldos a favor aplicados.

### 2. CONTEXTO
en src\features\orders\pages\OrderResumePage.tsx actualmente se le muestra al usuario Total pagado (MXN), este es la suma de todos los PAYMENTS a la orden + los saldos a favor aplicados (que tambien se muestran en la lista de pagos).
Tambien se tiene una seccion para generar una 'imagen del pedido' que tambien muestra el Total Pagado, con el mismo comportamiento.

### 3. CAMBIO SOLICITADO
- En Total pagado (MXN) ahora se debe mostrar la cantidad pagada con payments y a su derecha un chip que muestra 'con dinero' de color verde. Abajo del total pagado con dinero, se debe mostrar la cantidad pagada con saldo a favor aplicado y a su derecha un chip azul que muestre 'con saldo a favor'.


### 4. RESTRICCIONES
- No modificar funcionalidades ajenas al cambio.
- Mantener la arquitectura y convenciones existentes.
- Reutilizar componentes, funciones y lógica existentes cuando corresponda.
- Evitar duplicación de código.
- No agregar dependencias sin justificación.

### 5. CRITERIOS DE ACEPTACIÓN
- Se muestra correctamente ambos totales: total pagado con dinero, y total pagado con saldos a favor.
- Se muestran los chips correspondientes de 'con dinero' y 'con saldo a favor'.
- Se muestra tanto en el resumen de orden como en su imagen generada.

### 6. EJECUCIÓN
- Analiza primero el código relacionado.
- Implementa el cambio con el menor alcance posible.
- No modifiques archivos innecesarios.
- Verifica errores, tipos y posibles regresiones.
- No inventes implementaciones ni supongas estructuras inexistentes.

### 7. ENTREGA
Al finalizar, reporta:
- Archivos modificados.
- Resumen de los cambios.
- Decisiones técnicas relevantes.
- Problemas detectados o pendientes.
- Validaciones realizadas.