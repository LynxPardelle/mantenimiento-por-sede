import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

async function readExport(aws,exporter){
  const file=join(tmpdir(),'sedepulso-decision-export-'+randomUUID()+'.json');
  try{
    const result=aws(['lambda','invoke','--function-name',exporter,'--region','us-east-1','--payload',JSON.stringify({internalAction:'exportPilotRegistry'}),'--cli-binary-format','raw-in-base64-out',file]);
    assert.ok(!result.FunctionError);
    const envelope=JSON.parse(await readFile(file,'utf8'));
    assert.equal(envelope.statusCode,200);
    return JSON.parse(envelope.body);
  }finally{await rm(file,{force:true});}
}

// Run only after the existing guarded weekly fixture has matured its technical enrollment.
// No clocks, source classes, dates, privileges or organization identifiers enter the API body.
export async function verifyPilotDecision({aws,api,expect,coordinator,technician,other,exporter,exportRegistry}){
  const path='/api/v1/sites/north/pilot/decision';
  const call=(method,body,token=coordinator.token)=>api(path,{token,method,...(body?{body}:{})});
  const confirm=body=>api(path+'/confirmation',{token:coordinator.token,method:'POST',body});
  expect(await api(path),401,'cierre exige token de acceso');
  expect(await call('GET',undefined,technician.token),403,'cierre exige coordinación de sede');
  expect(await api('/api/v1/sites/south/pilot/decision',{token:other.token}),404,'cierre rechaza sede no asignada');
  const unrelated=expect(await call('GET',undefined,other.token),200,'contexto de cierre aislado por organización');
  assert.equal(unrelated.decision,null);
  assert.equal(unrelated.status,'not-enrolled');
  const blank={outcome:null,rationale:'',nextAction:'',conditions:'',offer:null};
  expect(await call('PUT',{expectedRevision:0,...blank},other.token),409,'sin inscripción no se guarda cierre');
  const contextResponse=await call('GET');
  const context=expect(contextResponse,200,'cierre usa periodo local de la inscripción técnica');
  assert.equal(context.status,'closed');
  assert.equal(context.enrollment.classification,'technical');
  assert.equal(context.decision,null);
  assert.equal(contextResponse.headers?.get?.('cache-control')??contextResponse.headers?.['cache-control'],'no-store');
  const first=expect(await call('PUT',{expectedRevision:0,...blank}),200,'borrador de cierre conserva faltantes');
  assert.equal(first.outcome,null);assert.equal(first.offer,null);
  expect(await confirm({expectedRevision:first.revision,attested:true}),400,'cierre incompleto no confirma');
  const complete={outcome:'extend-evaluation',rationale:'Hallazgo privado técnico '+context.enrollment.code,nextAction:'Revisar una evaluación técnica posterior',conditions:'Sólo acuerdo propuesto; no renueva fechas ni acceso',offer:null};
  const saved=expect(await call('PUT',{expectedRevision:first.revision,...complete}),200,'decisión y condiciones guardadas privadamente');
  assert.deepEqual(expect(await call('PUT',{expectedRevision:first.revision,...complete}),200,'reintento de cierre recupera mismo borrador'),saved);
  expect(await call('PUT',{expectedRevision:0,...complete}),409,'cierre rechaza revisión desactualizada');
  expect(await confirm({expectedRevision:saved.revision,attested:false}),400,'cierre requiere declaración explícita');
  const partialOffer={version:'technical-v1',availableScope:'Recorrido implementado de prueba',unit:'sede de prueba',amountMinor:null,currency:null,cadence:null,terms:'Evaluación sintética sin contratación',response:null,decisionMakerRole:''};
  const partial=expect(await call('PUT',{expectedRevision:saved.revision,...complete,offer:partialOffer}),200,'oferta incompleta permanece en borrador');
  assert.equal(partial.offer.amountMinor,null);
  expect(await confirm({expectedRevision:partial.revision,attested:true}),400,'oferta incompleta no acredita respuesta comercial');
  const offer={...partialOffer,amountMinor:0,currency:'MXN',cadence:'monthly',response:'pending',decisionMakerRole:'Coordinación técnica de prueba'};
  const offered=expect(await call('PUT',{expectedRevision:partial.revision,...complete,offer}),200,'oferta técnica conserva cero explícito y respuesta pendiente');
  assert.equal(offered.offer.amountMinor,0);
  const body={expectedRevision:offered.revision,attested:true};
  const confirmed=expect(await confirm(body),200,'cierre técnico confirmado después del fin local');
  assert.equal(confirmed.status,'confirmed');
  assert.deepEqual(expect(await confirm(body),200,'reintento conserva primera confirmación del cierre'),confirmed);
  expect(await call('PUT',{expectedRevision:confirmed.revision,...complete}),409,'cierre confirmado permanece inmutable');
  const restored=expect(await call('GET'),200,'cierre confirmado recuperado desde API');
  assert.deepEqual(restored.decision,confirmed);
  assert.deepEqual(restored.enrollment,context.enrollment);
  assert.deepEqual(restored.period,context.period);
  assert.equal(expect(await call('GET',undefined,other.token),200,'otra organización no observa decisión ni oferta').decision,null);
  const original=expect(await api('/api/v1/sites/north/pilot',{token:coordinator.token}),200,'decidir continuar no renueva inscripción ni acceso');
  assert.deepEqual(original.enrollment,context.enrollment);
  const exported=await (exportRegistry?exportRegistry():readExport(aws,exporter));
  const serialized=JSON.stringify(exported);
  assert.ok(!serialized.includes(complete.rationale));
  assert.ok(!serialized.includes('"offer"'));
  assert.ok(!serialized.includes('"decision"'));
  expect({status:200,value:{}},200,'decisión y oferta permanecen fuera del exportador');
}
