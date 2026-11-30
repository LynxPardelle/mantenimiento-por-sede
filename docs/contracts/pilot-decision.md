# Cierre y decisión privada del piloto

Diseño y aceptación de TASK-023, ampliación de TASK-006. Implementar el registro final no acredita una operación real, uso, ahorro, demanda o pago. Stripe permanece deshabilitado. No modifica la inscripción, su calendario, las revisiones ni los snapshots del observador.

## Alcance elegido

La guía del piloto exige revisar la evidencia de semana cuatro y registrar decisión y condiciones. Se añade ese registro privado al servicio Pilot existente. La alternativa de colaboración requiere ampliar identidad y asignaciones; la recuperación coordinada de dominios es una tarea operativa distinta. El cierre completa la captura del recorrido actual sin incorporar dichas capacidades.

## HTTP y autorización

Rutas relativas a `/api/v1/sites/{siteId}`. JWT de acceso y coordinación de la sede resueltos por Access; organización, actor, periodo y clasificación nunca proceden del cuerpo. Sede ajena 404, rol insuficiente 403, token inválido 401. Respuestas privadas sin caché.

- `GET /pilot/decision`: `{site,enrollment,checkedAt,period,status,decision}`. Site usa `{id,name,timeZone,role}`; enrollment conserva el DTO actual o null. Period es null sin inscripción confirmada o `{startDate,endDateExclusive,timeZone}` de sus 28 días locales. Status es `not-enrolled|future|open|closed`. Decision es null o el DTO privado.
- `PUT /pilot/decision`: `{expectedRevision,outcome,rationale,nextAction,conditions,offer}` guarda un borrador después de la inscripción, incluso antes del inicio. Revisión inicial 0, posterior entero seguro. El servidor conserva código y periodo; un cambio de zona bloquea escrituras con 409.
- `POST /pilot/decision/confirmation`: `{expectedRevision,attested:true}` confirma exclusivamente desde el fin exclusivo local de la cuarta semana. Un reintento de la misma revisión devuelve la primera confirmación aunque cambie el día; una decisión confirmada no se edita.

## Campos

Outcome admite null en borrador o `continue-pilot|build-capability|extend-evaluation|stop`. Rationale, nextAction y conditions son textos privados de hasta 1000 caracteres; confirmar exige los tres no vacíos y outcome válido. Condiciones pueden declarar expresamente que no se acordaron adicionales.

Offer es null si no se presentó una oferta. Si existe, sólo contiene `{version,availableScope,unit,amountMinor,currency,cadence,terms,response,decisionMakerRole}`. Version, unit y decisionMakerRole: hasta 120 caracteres. AvailableScope y terms: hasta 1000. AmountMinor es null o entero entre 0 y 10000000000; cero sólo si se capturó explícitamente. Currency es null o MXN, USD, EUR, todas con dos decimales. Cadence es null o monthly, annual, one-time. Response es null o pending, interested, declined, changes-requested. Borradores permiten campos incompletos; confirmar exige todos completos. Interested expresa disposición declarada, nunca venta, suscripción o aceptación contractual verificada. No hay precios ni respuestas por defecto.

DTO: campos anteriores más `{status:draft|confirmed,revision,createdAt,updatedAt,confirmedAt?,period}`. No expone actor, claves, huellas ni confirmedFromRevision. Guardado con revisión optimista y huella; repetir contenido y revisión tras respuesta perdida recupera el mismo registro. Confirmar conserva actor/hora originales. Datos en una fila separada `PILOT#DECISION` de la partición de sede; no actualiza el registro exportable.

## Interfaz

Pantalla privada diferida con selección de sedes coordinadas. Consulta el contexto de decisión y el contexto existente de revisiones para mostrar las cuatro ventanas, estado de revisión y comparaciones confirmadas. Etiqueta su origen declarado y lo no medido; no convierte vacíos en ceros ni suma medianas o presenta diferencias como ahorro causal. No muestra borradores semanales como evidencia confirmada.

Permite guardar/recargar borrador, recuperar conflictos y conservar datos ante error de red. Confirmación explícita tras el cierre del periodo; conserva el primer resultado. Oferta opcional con campos vacíos al activarla. Explica que decidir continuar o extender sólo registra una propuesta: no renueva fechas, crea derechos, contrata planes, cobra o borra información. Datos y oferta permanecen fuera de SSR, exportador, observador y artefactos públicos.

## Verificación y entrega

Pruebas antes de implementación: autorización/aislamiento, periodo local y DST, borrador/recarga, validación, ausencia versus cero, reintentos, conflictos e inmutabilidad; persistencia DynamoDB condicional y repositorio de demostración. Angular prueba captura, estados, comparación disponible y navegación protegida. Smoke de nube usa únicamente el fixture técnico existente y cleanup de las siete claves conocidas; no altera calendarios o cuentas reales. Ejecutar pruebas, build SSR y lint; publicar y verificar development → testing → main. TASK-006 comercial permanece abierto hasta contar con observaciones y decisiones reales.
