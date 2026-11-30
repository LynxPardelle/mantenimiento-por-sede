# SedePulso: cierre y decisión privada del piloto

TASK-023 está publicada y verificada por development → testing → main. Completa la captura del recorrido de TASK-006 sin declarar terminado el piloto comercial. Stripe permanece deshabilitado.

## Comportamiento entregado

La coordinación abre `/app/piloto/cierre` desde la inscripción o las revisiones. Consulta las cuatro ventanas y las comparaciones de revisiones confirmadas, con conteos, origen declarado y faltantes. Puede conservar una decisión, motivos, siguiente paso y condiciones como borrador. Si se presentó una oferta, registra su versión, alcance, unidad, importe, moneda, periodicidad, condiciones y respuesta del rol decisor; no hay precio o respuesta predeterminados.

El servidor fija identidad y periodo y exige el fin exclusivo local de la cuarta semana para confirmar. La primera confirmación permanece inmutable y los reintentos recuperan el mismo resultado. La decisión usa una fila separada de Pilot con revisión optimista; no modifica inscripción, revisiones, snapshots, derechos, planes o fechas. Decidir continuar o ampliar sólo conserva una propuesta, sin renovación o cobro. El [contrato](../contracts/pilot-decision.md) define DTO, límites y errores.

## Publicación por ambiente

La implementación se integró mediante [PR #50](https://github.com/LynxPardelle/mantenimiento-por-sede/pull/50), [#51](https://github.com/LynxPardelle/mantenimiento-por-sede/pull/51) y [#52](https://github.com/LynxPardelle/mantenimiento-por-sede/pull/52). Cada promoción esperó al despliegue, smokes y lectura independiente del ambiente anterior. No se omitieron protecciones.

| Ambiente | Commit de runtime | CI/deploy aprobado |
| --- | --- | --- |
| development | `6ac55f36e84c6a5dea42ee571fbc8c1bbcc94b53` | [46505713781](https://github.com/LynxPardelle/mantenimiento-por-sede/actions/runs/46505713781) |
| testing | `cecfaf2de63e9f6607f5a0c555c4ad620280fe61` | [46507571417](https://github.com/LynxPardelle/mantenimiento-por-sede/actions/runs/46507571417) |
| production | `7a4ab511eff591f0efeab3e9100c5343bf887087` | [46509310957](https://github.com/LynxPardelle/mantenimiento-por-sede/actions/runs/46509310957) |

Los tres manifiestos limpios identifican release `f92c425233a7dc5a`. Cada ambiente aprobó 82 comprobaciones de dominio, cinco de registro, web HTTPS/orígenes privados y observación con persistencia privada. La lectura posterior del reporte coincidió en SHA, run e intento y confirmó cifrado/versionado. La comprobación administrativa independiente encontró cinco stacks completos, once alarmas OK, health `ok`, registro habilitado y `billingEnabled=false`. Los [recibos saneados](2026-11-30-cierre-piloto-evidence.json) contienen únicamente metadata técnica y hashes.

## Verificación y privacidad

Pasaron 254 pruebas locales: 101 backend, 62 CI/métricas y 91 Angular; build SSR sin advertencias y lint de los cinco templates de aplicación y el bootstrap CI. TDD observó los fallos antes de implementar API, rutas, pantalla y guardas de limpieza. La revisión independiente no dejó hallazgos pendientes; se corrigió el enlace de salto bajo el base href raíz.

El navegador local comprobó escritorio y móvil de 390 px, guardado/recarga, oferta incompleta, importe cero explícito, confirmación conservada al recargar, separación de sedes y teclado con foco en main. No hubo desbordamiento horizontal ni errores/advertencias de consola. Los datos estaban sólo en memoria y eran sintéticos.

Los smokes de nube usan el namespace técnico existente, sin reloj HTTP ni cuentas reales. La maduración administrativa rechaza un fixture ya decidido antes de escribir; la limpieza valida siete claves y condiciona la decisión a clasificación, código, estado y revisión. Se comprobó la eliminación de tres identidades y la cuenta de registro por ambiente. El exportador, observador y artefactos públicos no incluyen decisiones, ofertas, actores o textos privados.

## Pendiente real

TASK-006 sigue pendiente de una operación participante y observaciones reales durante cuatro semanas, con línea base, evidencia suficiente y respuesta a una oferta explícita. Los calendarios y decisiones técnicas de los tests no acreditan esos resultados. Operación y Red siguen siendo propuestas; esta captura no los convierte en planes contratables y no activa Stripe.
