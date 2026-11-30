---
goal: 'SedePulso: registrar y completar una inspección por sede con microservicios AWS y Angular SSR en Lambda'
date_created: 2026-11-17
date_updated: 2026-11-30
status: 'In Progress'
tags: ['feature', 'angular', 'aws-sam', 'microservices', 'ssr']
---

# Plan de la primera funcionalidad de SedePulso

El producto adopta **SedePulso** y `sedepulso.lynxpardelle.com`. Carpeta, repositorio y archivo del plan conservan sus identificadores históricos. La [arquitectura vigente](../docs/architecture/ARCHITECTURE.md) separa plataforma/Access, Pilot, Assets, Inspections y frontend en stacks con datos e IAM propios.

El recorrido es iniciar sesión → elegir sede asignada → registrar equipo → programar inspección → consultar pendientes → cerrar → comprobar historial persistido. La entrega técnica y el observador privado están publicados y verificados en los tres ambientes; el piloto comercial de cuatro semanas sigue pendiente. Su guía, métricas y seguimiento están operativos, sin participante o aceptación inventados.

## 1. Requisitos

- **REQ-001** Una persona coordinadora registra equipos y programa inspecciones en sedes asignadas.
- **REQ-002** Una persona técnica consulta pendientes, cierra y confirma el resultado persistido.
- **REQ-003** Historial con fecha, resultado, nota y autor del primer cierre. Autor proviene del access token verificado; hora UTC, del servidor.
- **REQ-004** Angular 22 y NgRx SignalStore; SSR desde Lambda Node.js 24 ARM64, estáticos S3 privado y CloudFront OAC. `/api/*` usa HTTP API.
- **REQ-005** Access, Assets, Inspections y Piloto tienen funciones, roles, tablas y stacks propios. Sólo Access lee membresías. Las llamadas entre servicios usan IAM. Piloto incorpora un exportador separado de lectura para que el observador no pueda invocar su API de escritura.
- **REQ-006** Ambientes aislados en `sedepulso-development.lynxpardelle.com`, `sedepulso-testing.lynxpardelle.com` y `sedepulso.lynxpardelle.com`.
- **SEC-001** HTTP API verifica JWT; backend exige `token_use=access`. Organización, pertenencia y rol se resuelven por `sub` en Access, nunca por datos elegidos por el cliente.
- **SEC-002** Token inválido o ausente: `401`; sede ajena: `404`; rol insuficiente en sede propia: `403`.
- **SEC-003** Cognito authorization code con PKCE, cliente sin secreto y autorregistro con correo verificado. El servidor crea una organización y sede inicial propias y asigna el rol coordinador; el navegador no elige organización interna ni privilegios. SSR sin DynamoDB; S3 y Function URL privados por OAC.
- **CON-001** Vencimiento local a sede, separado de instante UTC del cierre.
- **CON-002** Altas y programación idempotentes por actor, operación y sede con `Idempotency-Key` y retención mínima de siete días, prolongada hasta el borrado eventual de TTL. Misma clave con contenido distinto: `409`.
- **CON-003** Cierre condicional: repetición idéntica conserva original; distintos cierres generan un cierre y un `409`. Confirmación por registro primario.
- **CON-004** Promoción development → testing → main. Conservar trabajo y ramas de otros productos.

## 2. Tareas y aceptación

La evidencia de implementación y verificación se registra por ambiente. La promoción development → testing → main terminó con verificaciones propias; publicar el producto no completa el piloto comercial de TASK-006.

| Tarea | Entrega | Aceptación | Estado al 2026-11-19 |
| --- | --- | --- | --- |
| TASK-000 | Marca SedePulso en interfaz, metadatos, paquetes y documentación. | Títulos nuevos consistentes; referencias históricas explicadas y conservadas. | Implementada y verificada en los tres ambientes |
| TASK-001 | Plataforma Cognito/JWT, Access/membresías, sedes y configuración pública. | Token inválido o de uso incorrecto rechazado; sede ajena `404`; rol insuficiente `403`; contexto resuelto por membresía. | Implementada y verificada por API en los tres ambientes |
| TASK-002 | Stack Assets con tabla, alta transaccional e inventario paginado. | Reintento no duplica; cursor no cruza sede; IAM no permite leer tablas de otros servicios. | Implementada y verificada por API en los tres ambientes |
| TASK-003 | Stack Inspections con programación, pendientes, historial y cierre. | Valida equipo por Assets; idempotencia y concurrencia correctas; elimina índice pendiente y confirma registro. | Implementada y verificada por API en los tres ambientes |
| TASK-004 | Sección Angular diferida, sede, inventario, programación y SignalStore. | Alta y programación completas; error de red conserva formulario y permite reintento sin duplicar. | Implementada y probada; publicada en los tres ambientes |
| TASK-005 | Resultado e historial accesibles en móvil. | Cierre y consulta tras recarga; etiquetas, teclado y señal de éxito accesible. | Angular probado y demo recorrida; landing/registro móvil verificados |
| TASK-006 | Recorrido técnico de dos organizaciones/sedes y piloto de cuatro semanas. | Aislamiento/reintentos en nube; operación real participante; métricas con periodo y denominadores. | Recorrido técnico y observador OIDC aprobados en tres ambientes; seguimiento diario activo; piloto real pendiente |
| TASK-007 | SSR Lambda, Function URL IAM, CloudFront/OAC, S3, ACM y DNS. | HTML/hidratación, estáticos, HTTPS, rechazo de acceso directo y API sin caché operativa. | Implementada y verificada en los tres ambientes |
| TASK-008 | Empaquetado y orquestador de cinco stacks. | Orden correcto y actualización de un servicio sin redesplegar los demás con contrato estable. | Cinco stacks publicados y verificados en tres ambientes, incluido Pilot |
| TASK-009 | CI de pruebas/build/lint y deploy condicional OIDC. | Checks pasan, rol y `AWS_DEPLOY_ROLE_ARN` configurados; promoción por PR permitido. | OIDC, publicación y promoción aprobados en tres ambientes |
| TASK-010 | Aprovisionamiento técnico y smoke real de development. | Usuarios/membresías aislados sin exponer secretos; recorrido persistido y cleanup comprobados. | Smoke real aprobado: 24 comprobaciones; 3 identidades efímeras eliminadas |

## 3. Secuencia

1. Alinear marca, contratos, límites de servicios y arquitectura.
2. Implementar y probar Access, Assets e Inspections.
3. Implementar recorrido Angular y demostración aislada en localhost.
4. Compilar SSR y preparar CloudFront, OAC, S3, certificado, DNS y stacks.
5. Ejecutar pruebas, build y lint; registrar resultados exactos.
6. Desplegar development y verificar Cognito, IAM, DynamoDB, aislamiento y dominio.
7. Integrar en development y promover por PR a testing y después main.
8. Ejecutar el piloto de una operación real y decidir continuación y precio.

Los pasos técnicos que no requieren información del comprador pueden avanzar de forma autónoma. No inventar aceptación comercial, asignaciones del cliente, métricas o renovación.

## 4. Pruebas

| Prueba | Alcance |
| --- | --- |
| TEST-001 | Token inválido/ausente, ID token usado como autorización, rol insuficiente y sede ajena. |
| TEST-002 | Dos organizaciones con identificadores locales coincidentes: lecturas, escrituras y cursores aislados. |
| TEST-003 | Alta y programación repetidas, misma clave con distinto cuerpo y respuesta perdida. |
| TEST-004 | Cierres iguales y distintos concurrentes; autor/hora inmutables; eliminación de claves del GSI. |
| TEST-005 | Alta, programación, cierre e historial Angular; red caída, reintento y recarga. |
| TEST-006 | SSR inicial, hidratación, estáticos, privacidad de caché y acceso directo a orígenes denegado. |
| TEST-007 | Templates válidos, IAM por servicio, despliegue en orden y actualización independiente. |
| TEST-008 | Smoke en development real; demostración localhost no sustituye Cognito/IAM/DynamoDB. |

## 5. Archivos y dependencias

- `infra/template.yaml`: plataforma, identidad, Access y recursos transversales.
- `infra/services/assets.yaml` e `infra/services/inspections.yaml`: stacks de servicios.
- `infra/frontend.yaml`: SSR, distribución, estáticos y dominio.
- `infra/functions/`: handlers, contratos y persistencia.
- `infra/tools/`: demostración, empaquetado, despliegue, smoke y aprovisionamiento.
- `frontend/src/app/maintenance/`: interfaz, HTTP y estado.
- Lockfiles frontend e infra para versiones reproducibles.
- DNS de `lynxpardelle.com`, sesión AWS y certificado ACM `us-east-1`.
- Rol OIDC y `AWS_DEPLOY_ROLE_ARN` para publicar desde CI.
- Operación real, sedes y usuarios autorizados para piloto comercial.

## 6. Evidencia de ejecución

La evidencia de esa entrega corresponde a los runs finales de development `31cc927`, testing `5d50187` y production `328f7f1`, todos SUCCESS con manifiesto limpio y verificaciones propias. Los enlaces, artefactos, capturas y límites están en el [cierre de entrega del 2026-11-19](../docs/releases/2026-11-19-sedepulso.md). Las filas de primera entrega conservan su contexto histórico; las ampliaciones de TASK-006 y TASK-020 registran debajo sus propias publicaciones.

| Comprobación | Resultado |
| --- | --- |
| Punto de partida | Salud, Angular y SignalStore; commit inicial `3fbd4162e8e811cca0bfcccd18c362fbfd4bacef`. |
| Revisión de arquitectura y nombre | SedePulso y microservicios documentados el 2026-11-19. |
| Pruebas/build de la primera entrega | 2026-11-19: 20/20 Node, 12/12 Angular; build SSR sin warnings; cfn-lint de cuatro templates y diff --check aprobados. Recorrido real en navegador local con recarga de historial, consola limpia y vista móvil sin desbordamiento. |
| Primera publicación development y DNS | Cuatro stacks completos en us-east-1. HTTPS verificado en https://sedepulso-development.lynxpardelle.com; CloudFront ECQSEKLOPMF1Q. Releases iniciales frontend/full 6165448df2efdb91 y backend c66e9d4f286e0523; los actuales se identifican por los manifiestos CI. |
| Smoke Cognito/IAM/DynamoDB | 2026-11-19 13:05 America/Mexico_City: 24 comprobaciones aprobadas con usuarios Cognito y persistencia DynamoDB; 3 identidades temporales y sus datos eliminados. |
| CI con rol OIDC | Bootstrap y variables por ambiente configurados; asunción, deploy y tres smokes propios aprobados en cada ambiente. |
| Testing y producción | Publicados y verificados; correo/confirmación propios y limpieza aprobados. Producción también completó PKCE/callback, sede, recarga, logout y guardia de sesión en navegador. |
| Piloto real | Pendiente de operación participante, usuarios/sedes autorizados, cuatro semanas de métricas y decisión de renovación. Sin demanda validada. |

### Evidencia y límites de esta entrega

- Base Git histórica: `3fbd4162e8e811cca0bfcccd18c362fbfd4bacef`; rama de implementación conservada `feature/sedepulso-serverless`. La base se publicó en GitHub en `c54b955`, registro/OIDC en `2045774` y recuperación en `f503e6c`. Sólo los artefactos de la primera entrega anterior al commit registraban `dirty=true`; los manifiestos actuales de CI tienen commit/rama exactos y `dirty=false`. El [cierre de entrega](../docs/releases/2026-11-19-sedepulso.md) identifica los tres commits de runtime verificados y sus artefactos.
- Stacks: `sedepulso-development-platform`, `sedepulso-development-assets`, `sedepulso-development-inspections` y `sedepulso-development-frontend`.
- El navegador completó alta, programación, cierre e historial tras recargar contra la demostración local. La API real de los tres ambientes verificó persistencia y aislamiento con JWT. En producción el navegador completó correo, login PKCE S256/callback, sede coordinadora, recarga, logout y rechazo de `/app` sin sesión; los tokens de los smokes API se obtuvieron mediante autenticación administrativa de identidades efímeras. El registro y la landing también se verificaron en móvil. No se presenta todo el CRUD UI como recorrido manual ejecutado en cada ambiente.
- HTTPS, HTML SSR y JavaScript devolvieron `200`; acceso anónimo directo a Function URL y objeto S3 devolvió `403`.
- Reportes locales ignorados: `infra/.artifacts/smoke-development.json`, `web-development.json`, `manifest.json` y `development.json`. Capturas: `test-results/sedepulso-public.jpg` y `sedepulso-mobile.jpg`.
- Templates empaquetados y manifiesto se archivaron en el bucket privado versionado por ambiente/release/servicio. El despliegue verifica hashes antes de publicar.
- La ampliación se integra y promueve mediante PR y GitHub Actions. Las verificaciones por ambiente y pendientes actuales se registran a continuación; el piloto comercial y el canal de avisos permanecen como decisiones de operación.

## 7. Riesgos y decisiones posteriores

- GSI eventual: confirmar cierre desde registro primario.
- Access es dependencia síncrona; un fallo no abre autorización.
- Inspections depende de contrato Assets; cambios incompatibles requieren migración.
- CDN y SSR no deben reutilizar datos autenticados entre usuarios.
- Tablas y backups pueden sobrevivir al stack: comprobar recuperación antes del piloto.
- Logs retienen 14 días; alarmas requieren canal y destinatario para entrega de avisos.
- Recordatorios, fotografías, sensores, correctivo y operación sin conexión quedan fuera.
- Precio, disposición de pago y utilidad de evidencia textual requieren comprador real.

## 8. Documentación relacionada

[Producto](../PRODUCTO.md) · [Arquitectura](../docs/architecture/ARCHITECTURE.md) · [ADR](../docs/architecture/adr/0002-microservicios-y-angular-ssr.md) · [Marca](../docs/branding.md) · [Promoción](../docs/promocion.md) · [Runbook](../docs/runbooks/despliegue.md)

## Ampliación de registro, planes y promoción (2026-11-19)

| Tarea | Entrega | Evidencia/estado |
| --- | --- | --- |
| TASK-011 | Landing comercial con propuesta, casos de uso, FAQ y planes. | Publicada y verificada en los tres ambientes; capturas de producción y móvil. |
| TASK-012 | Registro, confirmación/reenvío y aprovisionamiento aislado. | Onboarding, formularios y cliente Cognito probados. Correo real confirmado en development 21:18:51, testing 22:42:07 y production 23:04:54 UTC; sede coordinadora automática y cleanup comprobados. Login/logout browser producción 23:06:43 UTC. |
| TASK-013 | OIDC real y roles por ambiente, sin claves de larga duración. | Completada: los tres runs finales pasaron verify/deploy/smokes con roles por ambiente, boundaries conservadas y WAF sobre pools exactos. Evidencia en runbook OIDC y cierre de entrega. |
| TASK-014 | Recuperación de Access mediante backup/restauración aislada. | Aprobada: marcador comparado, tabla/backup/marcador temporales eliminados. Ocho pruebas de guardas y linaje; alcance en runbook. |
| TASK-015 | Propuesta Piloto, Operación y Red. | Documentada; sólo Piloto habilitado. Sin Stripe, precios, pagos ni conversión automática. |
| TASK-016 | Promoción development → testing → main con verificaciones. | Completada: PR #10/#15/#17 hacia testing y PR #18 hacia main, con publicación y comprobaciones propias por ambiente, sin bypass de protecciones. |
| TASK-017 | Resolver observaciones de PR #10 antes de promover. | Completada: serialización de cargas/escrituras, bucket de bootstrap privado/versionado y alarma HTTP 5xx. Regresiones reproducidas/corregidas; cuatro hilos respondidos y resueltos. |
| TASK-018 | Verificar primera creación con roles OIDC. | Completada: TagResource de Stage demostrado con STS y en CREATE real de testing/production. Excepción W3037 limitada a su managedpolicy; temporales retirados y ambas tablas huérfanas vacías eliminadas con guardias, conservando tabla activa. |
| TASK-019 | Permitir configuración de access logs en primera creación. | Completada: siete acciones finitas de configuración en us-east-1, sin lectura global de eventos; 17/17 CI y lint aprobados. Stage+logging y recepción real de health200 verificados, temporales retirados y policy compartida preservada en pruebas. |

Fuentes de ejecución remota: [PR #8](https://github.com/LynxPardelle/mantenimiento-por-sede/pull/8), [Actions](https://github.com/LynxPardelle/mantenimiento-por-sede/actions/workflows/ci.yml) y artefactos JSON por ambiente. Un check de promoción valida el origen de la rama; la aceptación del ambiente exige el job de despliegue y sus tres comprobaciones.

El ejercicio de recuperación del 2026-11-19 verificó un marcador en una copia de Access y terminó su limpieza a las 20:55:37 UTC; no acredita todavía recuperación coordinada de todos los dominios ni un RTO/RPO comercial.

Verificación final: 41/41 pruebas backend, 17/17 de CI y 31/31 de Angular, build SSR y lint aprobados. Cada ambiente pasó 24 comprobaciones de dominio, cinco de alta aislada y web/orígenes privados; tres reportes y manifiesto descargados/comprobados por run. Las capturas y commits exactos están en el [cierre de entrega](../docs/releases/2026-11-19-sedepulso.md). El buzón autorizado sólo se usó para cuentas de prueba eliminadas; no se versionan dirección, código, contraseña, tokens o datos personales.

La [guía operativa del piloto](../docs/producto/piloto-operativo.md) prepara semanas 0–4, métricas y decisión de continuidad; no acredita participante, aceptación ni precio.

## TASK-006: instrumentación y seguimiento del piloto

El 2026-11-19 se implementó un recolector operacional de sólo lectura, separado de las Lambdas del producto. Consulta únicamente Assets e Inspections para cohortes explícitas; no lee nombres, texto de notas o valores de autor. Los informes guardan agregados por código en un bucket privado, versionado y cifrado, con retención definida para reportes. La [guía de operación](../docs/runbooks/piloto-metricas.md) permite retomarlo desde remoto.

- Observación en GitHub Actions a las 07:17 y 15:57 GMT-6; revisión de Codex en este chat a las 08:00. La frescura del reporte y del último `schedule` exitoso se comprueban por separado, con señal de atraso después de 26 horas. El corte de respaldo es diario, aunque el primero tenga éxito.
- Semanas 1–4 por calendario local: puntualidad con numerador/denominador, pendientes incluidos, cierres, resultados, inventario y evidencia estructural. Tasas sin denominador son nulas. Los cortes semanales se crean una sola vez y se reutilizan al calcular los totales posteriores.
- Fechas `createdAt` del servidor para nuevas altas y programaciones, estables al reintentar. No se reconstruyen fechas ausentes en registros anteriores.
- Registro privado inicial vacío: `awaiting-participant`, `pilotWeek=null`. Las pruebas técnicas no inscriben un participante ni demuestran demanda.
- Línea base puntual de producción 23:23:06–17 UTC: Access, Assets e Inspections sin registros. Nueve alarmas propias en OK, sin canal de notificación. Los metadatos aproximados del observador no equivalen a un conteo de clientes.
- Historial comparado con la línea base, esfuerzo humano, utilidad semántica de las notas, coste atribuible y aceptación de oferta requieren evidencia real. No se asignan ceros ficticios ni se activa Stripe.

Verificación final: 43 pruebas backend, 19 CI/IAM, 27 del piloto y 31 Angular aprobadas, build SSR y lint de los cuatro templates y del bootstrap aprobados. La primera comprobación OIDC encontró que `DescribeAlarms` por prefijo requiere alcance global; se reprodujo con STS y se corrigió consultando los nombres exactos descubiertos en stacks propios, sin ampliar el ARN de CloudWatch.

Las promociones por PR #22/#23 → #24 → #25 terminaron con CI/deploy completos: development `00ce03a`, run `44640475740`; testing `1c0f1b3`, run `44641440002`; producción `e1dae94`, run `44642357476`. Cada ambiente pasó 26 comprobaciones de dominio, cinco de registro y verificación web, con datos temporales limpiados, además de observación con su rol OIDC separado. Los tres informes se leyeron desde S3 y coincidieron con commit/run, AES256, versionado, nueve alarmas OK y facturación deshabilitada.

El workflow independiente del observador también pasó en producción, run `44643237388`, con lectura posterior del reporte. En ese cierre del 19 de noviembre el cron de las 07:17 GMT-6 estaba configurado y aún no se había observado su ejecución; TASK-022 conserva la comprobación posterior de eventos programados. El heartbeat local está activo a las 08:00 GMT-6. El corte administrativo posterior al smoke, 2026-11-20 00:07:15–27 UTC (19 de noviembre 18:07 GMT-6), confirmó las tres tablas sin registros persistidos; no mide visitantes ni cuentas Cognito sin espacio aprovisionado.

El [cierre de TASK-006](../docs/releases/2026-11-19-piloto.md) y sus [recibos técnicos](../docs/releases/2026-11-19-piloto-evidence.json) permiten continuar desde remoto. TASK-006 sigue abierto únicamente por la operación real, su línea base, cuatro semanas observadas y decisión comercial: `awaiting-participant`, `pilotWeek=null`. Stripe permanece deshabilitado.

## TASK-020: onboarding del piloto desde la app

Entrega que habilita TASK-006: coordinación accede a `/app/piloto`, delimita toda una sede, elige inicio entre mañana y 90 días en su zona, fija objetivos y registra línea base de siete días locales completos. Un borrador incompleto conserva faltantes explícitos; confirmar exige la semana medida, consultas de historial con duración/resultado, esfuerzo, criterio de nota útil y tres acuerdos sin preseleccionar. La app guarda la revisión actual antes de confirmar. Conflictos conservan los datos locales y los reintentos mantienen el primer acuerdo; una inscripción confirmada no se modifica ni renueva.

Piloto tiene tabla y stack propios. La confirmación persiste el acuerdo privado y su registro mínimo en una transacción. El exportador separado sólo consulta su partición de registro y entrega cohortes canónicas/agregados; el observador combina esa fuente con el registro administrativo conservado, rechazando conflictos. No exporta descripción, protocolo, criterio textual o actor. La línea base declarada no acredita mejora, calidad de notas o uso posterior.

La clasificación la fija el servidor: development/testing son técnicos y las identidades de smoke conservan procedencia técnica también en producción. Una operación autorizada de producción puede inscribirse como real tras confirmar. No se activa Stripe ni se asignan personas o permisos desde los conteos del formulario.

Verificación local: 66 pruebas backend, 19 CI/IAM, 34 del observador/piloto y 50 Angular aprobadas; build SSR sin advertencias y lint de los cinco templates y bootstrap aprobados. Navegador local: borrador recuperado tras recarga, confirmación explícita, semana base y resumen conservados tras recarga, separación entre sedes y móvil 390 px sin desbordamiento. La recarga con el contrato final no produjo errores de consola; una respuesta API incompleta se rechaza antes de mostrar el formulario. Capturas técnicas en `docs/screenshots/pilot-enrolled-local.jpg` y `pilot-onboarding-mobile.jpg`.

La promoción PR #29 → #30 → #31 completó CI y publicación: development `78f0b796198f47030765cd8a749d06036e3cdc60`, run `44650212548`; testing `ef20a405d4e218a3fc7fb76f0c435aa814c500a4`, run `44651351713`; production `716b20aaf375b31bcd88a5532aff17085c05c5f7`, run `44652383418`. Cada ambiente aprobó 41 comprobaciones de dominio, cinco de registro y web/orígenes privados; limpió sus tres identidades técnicas y registros de prueba. Los informes privados coincidieron con commit/run, cifrado AES256, versionado, cinco stacks completos, once alarmas OK y facturación deshabilitada.

El observador independiente de producción también aprobó, run `44653445316`, con lectura privada posterior. El corte administrativo de sólo conteos entre `2026-11-20T01:24:53.271Z` y `01:25:04.688Z` encontró las cuatro tablas sin registros persistidos, incluida Pilot; no mide visitantes ni cuentas Cognito sin espacio. El [cierre de onboarding](../docs/releases/2026-11-19-onboarding-piloto.md) y los [recibos saneados](../docs/releases/2026-11-19-onboarding-piloto-evidence.json) conservan la evidencia. TASK-020 está entregada; TASK-006 mantiene pendientes la operación real, las cuatro semanas observadas y la evaluación comercial. Stripe sigue deshabilitado.

## TASK-021: revisiones semanales y comparación desde la app

Extiende TASK-006 con cuatro ventanas de siete días derivadas del inicio y la zona inscrita. Coordinación guarda borradores desde el inicio de cada semana y confirma después de su fin exclusivo local; cada revisión queda inmutable y tiene versión y reintentos propios. Se capturan hallazgos/siguiente acción y, cuando se observaron, consultas de historial, esfuerzo por categoría y notas evaluadas/útiles. Se conserva null frente a cero y no se exige inventar mediciones para una revisión cualitativa.

La comparación declarada exige el mismo alcance/método para calcular variaciones de mediana, tasa y minutos. Porcentajes con base cero y tasas sin denominador son nulos. La exportación contiene sólo agregados confirmados; hallazgos, siguiente acción, intentos individuales y actores permanecen privados. El observador incorpora las revisiones fuera de los snapshots operacionales congelados; no convierte una declaración tardía en una modificación de su corte original.

Implementación y revisión local terminadas: 84 pruebas backend, 19 CI/IAM, 41 del observador y 70 Angular aprobadas; build SSR sin advertencias y template Pilot aceptado por ValidateTemplate de CloudFormation. CI ejecutará también cfn-lint de los cinco templates y bootstrap. Se probaron límites locales/DST, ausencia/ceros, autorización, concurrencia e idempotencia, whitelist, capturas tardías y snapshots conservados. Navegador local: borrador y confirmación recuperables, declaración obligatoria, comparación y revisión cualitativa sin ceros inventados, protección de cambios, separación de sedes y móvil 390 px sin desbordamiento horizontal; consola sin errores/advertencias. Capturas técnicas `pilot-weekly-comparison-local.jpg` y `pilot-weekly-mobile.jpg` en `docs/screenshots/`.

La promoción PR #35 → #36 → #37 completó CI y publicación: development `b643ab4194227172a0f0486fc91ce069befa2d7d`, run `44677711753`; testing `2c7ca232a3e60f0d81f716b64eeef1bc3598af4d`, run `44678686785`; production `10951a88fa50c62c0a84226a712b0fdf61c16ca5`, run `44679642195`. Los tres aprobaron 60 comprobaciones de dominio, cinco de registro y web/orígenes privados, con tres identidades técnicas y sus registros limpiados. Cada informe privado coincidió con commit/run, AES256, versionado, cinco stacks completos, once alarmas OK, integración semanal y facturación deshabilitada.

El observador independiente de producción aprobó el run `44680685706`, con lectura posterior del informe del `2026-11-20T05:23:25.983Z`. El corte administrativo de sólo conteos entre `05:23:12.990Z` y `05:23:24.302Z` encontró las cuatro tablas sin registros persistidos tras las pruebas; no cuenta visitantes o cuentas Cognito sin espacio ni representa una transacción entre tablas. El heartbeat existente se actualizó a cinco stacks, once alarmas y `weeklyReviews`, manteniendo las 08:00 GMT-6 y este chat.

TASK-021 está entregada. TASK-006 conserva pendientes una operación real, sus semanas observadas y evaluación comercial; los calendarios simulados no son semanas reales y Stripe sigue deshabilitado. El [cierre de revisiones](../docs/releases/2026-11-19-revisiones-piloto.md), los [recibos saneados](../docs/releases/2026-11-19-revisiones-piloto-evidence.json) y el [contrato](../docs/contracts/pilot-weekly-reviews.md) permiten continuar desde remoto.

## TASK-022: programación y procedencia del observador

La inspección inicial del 20 de noviembre encontró tres runs manuales y ninguno `schedule`, con `main` predeterminada, Actions y workflow activos y cron publicado antes del corte. Durante la revisión apareció el run programado `44818232242`, creado a las `21:12:23 UTC` y exitoso a las `21:12:52 UTC`, desde `e1694db73850de6209241b52a309368000f6d806`. Su reporte privado de `21:12:32.373 UTC` coincidió con SHA/run/intento, cinco stacks completos, once alarmas OK, AES256, versionado y facturación deshabilitada.

Ese commit anterior sólo contenía el cron `13:17 UTC`; la creación del evento fue casi ocho horas posterior al horario definido. Es compatible con una entrega tardía del tick del mismo día; GitHub no expone el motivo interno. El run precedió al cambio, por lo que no se atribuye su recuperación al nuevo cron ni se inventa un fallo OIDC/AWS.

La mejora conserva el corte de las 07:17 GMT-6 y añade otro diario a las 15:57 GMT-6. Registra sólo tipo de evento y expresión cron; mantiene rol observador separado, guardas de `main`/ambiente y serialización sin cancelación. El heartbeat existente conserva las 08:00 GMT-6 y revisa por separado el último `schedule` exitoso y la frescura del reporte: una ejecución manual reciente no oculta una ausencia programada mayor de 26 horas.

La promoción PR #41 → #42 → #43 verificó development `cf61cb7bf0116554c65235c968fc9efa13a6b0d3`, run `44818569583`; testing `7e8a74c03abdf10da024e909f83f38d232b832c1`, run `44819681853`; production `1c977584fc55b2b41aa492644162cfed57d04e9c`, run `44820926265`. Los tres aprobaron 216 pruebas, build SSR, lint, 60 comprobaciones de dominio, cinco de registro y web/orígenes privados. Limpiaron sus tres identidades técnicas por ambiente y sus informes privados coincidieron con SHA/run/intento, AES256, versionado, cinco stacks completos, once alarmas OK y facturación deshabilitada.

La ejecución programada real solicitada queda acreditada por `44818232242`; su código de cálculo/persistencia coincide con el publicado. El respaldo nuevo seguía sin run visible a las `22:13:34 UTC` y se conserva `not-yet-observed`, sin atribuirle la primera recuperación ni declarar resuelta la puntualidad interna de GitHub. El [cierre de programación](../docs/releases/2026-11-20-observador-programado.md) y sus [recibos saneados](../docs/releases/2026-11-20-observador-programado-evidence.json) conservan ambas situaciones. TASK-006 continúa pendiente de operación real y observación comercial; Stripe sigue deshabilitado.

Seguimiento del 21 de noviembre: el respaldo `44858427495` y el principal `44944669245` terminaron con `event=schedule`, expresiones explícitas `57 21 * * *` y `17 13 * * *`, y SHA publicado `0755774a7ce91030a993920886fec1b24ff47b02`. Se leyeron sus reportes privados con coincidencia de SHA/run/intento, AES256, versionado, cinco stacks completos, once alarmas OK y guardas de facturación deshabilitada. La salud actual volvió a comprobar los cinco stacks, once alarmas y HTTPS/configuración de los tres ambientes; el informe más reciente estaba dentro de 26 horas. El [nuevo cierre](../docs/releases/2026-11-21-observador-programado.md) y sus [recibos técnicos](../docs/releases/2026-11-21-observador-programado-evidence.json) cierran el pendiente de observar el respaldo sin reescribir evidencia previa. Ambas ejecuciones fueron tardías respecto al corte previo: se acredita entrega, no puntualidad ni reparación de una causa interna de GitHub. Esta comprobación no acredita avance comercial del piloto y mantiene Stripe deshabilitado.

## TASK-023: cierre privado y decisión del piloto

Ampliación del recorrido de TASK-006 conforme a la guía de semana cuatro. El contrato docs/contracts/pilot-decision.md define el balance declarado, borrador privado, decisión y condiciones, con oferta opcional y respuesta del rol decisor. No introduce precios, respuestas, mediciones o participantes predeterminados.

Pilot conserva una fila de decisión por organización/sede, con revisión optimista, reintentos e inmutabilidad al confirmar. El servidor deriva sus 28 días locales y sólo permite confirmación después del fin exclusivo de la cuarta semana. Continúa el aislamiento coordinador/sede, sin ampliar IAM. Oferta, textos y actores no se incorporan al exportador ni al observador.

Angular muestra las cuatro ventanas y las comparaciones confirmadas disponibles, señalando revisiones y mediciones faltantes. Decidir continuar o ampliar registra una propuesta y no cambia la inscripción, fechas, permisos, planes, cobros o acceso. Stripe sigue deshabilitado. Los smokes amplían únicamente el fixture técnico marcado y su limpieza condicional de siete claves; no acreditan cuatro semanas de una operación real.

Estado de entrega: implementación y verificación local aprobadas (101 pruebas backend, 62 CI/métricas y 91 Angular; build SSR y lint de seis templates sin errores). Recorrido local de escritorio/móvil, borrador, recarga, confirmación, sede y teclado verificados con datos sintéticos. Publicación y verificación completadas mediante PR #50 → #51 → #52: development 46505713781, testing 46507571417 y producción 46509310957; 82 comprobaciones de dominio, cinco de registro, cinco stacks completos, once alarmas OK y facturación deshabilitada por ambiente. El [cierre de entrega](../docs/releases/2026-11-30-cierre-piloto.md) conserva los commits, recibos y límites. TASK-006 comercial continúa abierto hasta la inscripción, observación y decisión de una operación real.
