import test from 'node:test';
import assert from 'node:assert/strict';
import {createPilotHandler} from '../functions/domain/pilot.mjs';
import {createMemoryPilotRepository} from '../functions/domain/pilot-memory.mjs';
import {HttpError} from '../functions/domain/common.mjs';

const path = '/api/v1/sites/north/pilot';
const req = (method, body, suffix='/decision', actor='coordinator') => ({
  rawPath:path+suffix,
  requestContext:{http:{method},authorizer:{jwt:{claims:{sub:actor,token_use:'access'}}}},
  ...(body===undefined?{}:{body:JSON.stringify(body)}),
});
const value = r => JSON.parse(r.body);
const empty = () => ({expectedRevision:0,outcome:null,rationale:'',nextAction:'',conditions:'',offer:null});
const decision = () => ({...empty(),outcome:'extend-evaluation',rationale:'Observaciones privadas insuficientes',nextAction:'Acordar otra evaluación',conditions:'Definir alcance y duración, sin renovación automática'});
const offer = () => ({version:'v1',availableScope:'Inventario y revisiones disponibles',unit:'sede activa',amountMinor:0,currency:'MXN',cadence:'monthly',terms:'Condiciones privadas',response:'pending',decisionMakerRole:'Dirección'});
async function app({zone='America/Mexico_City',stamp='2026-11-19T18:00:00.000Z',startDate='2026-11-20',baselineDate='2026-11-01'}={}) {
  const repository=createMemoryPilotRepository();
  let clock=new Date(stamp), timeZone=zone;
  const api=createPilotHandler({repository,environment:'production',now:()=>clock,authorize:async(identity,siteId)=>{
    if(identity.sub==='technician') throw new HttpError(403,'forbidden');
    if(siteId!=='north') throw new HttpError(404,'not_found');
    return {orgId:identity.sub==='other'?'org-b':'org-a',site:{id:'north',name:'North',role:'coordinator',timeZone},dataClass:'technical'};
  }});
  return {api,repository,at:v=>clock=new Date(v),zone:v=>timeZone=v,async enroll(){
    const body={expectedRevision:0,startDate,scope:{description:'Alcance privado',assetScope:'all-site-assets',coordinators:1,technicians:0},goals:{onTimeRateTarget:0.8,minimumDueInspections:5},baseline:{weekStartDate:baselineDate,historyProtocol:'Protocolo privado',historyAttempts:[{success:true,seconds:60}],effortMinutes:{preparation:10,recording:20,assistance:0},noteUsefulnessCriterion:'Criterio privado'}};
    assert.equal((await api(req('PUT',body,''))).statusCode,200);
    assert.equal((await api(req('POST',{expectedRevision:1,agreements:{realOperation:true,authority:true,measurement:true}},'/enrollment'))).statusCode,200);
  }};
}

test('decision context is private and derives 28 local days only from a confirmed enrollment',async()=>{
  const a=await app();
  const missing=await a.api(req('GET'));
  assert.equal(missing.statusCode,200);
  assert.equal(missing.headers['cache-control'],'no-store');
  assert.deepEqual(value(missing),{site:{id:'north',name:'North',timeZone:'America/Mexico_City',role:'coordinator'},enrollment:null,checkedAt:'2026-11-19T18:00:00.000Z',period:null,status:'not-enrolled',decision:null});
  assert.equal((await a.api(req('PUT',empty()))).statusCode,409);
  await a.enroll();
  const context=value(await a.api(req('GET')));
  assert.equal(context.status,'future');
  assert.deepEqual(context.period,{startDate:'2026-11-20',endDateExclusive:'2026-12-18',timeZone:'America/Mexico_City'});
  a.at('2026-11-20T06:00:00Z');
  assert.equal(value(await a.api(req('GET'))).status,'open');
});

test('decision drafts can be prepared before the start, replayed, reloaded and isolated',async()=>{
  const a=await app();await a.enroll();
  const saved=await a.api(req('PUT',decision()));assert.equal(saved.statusCode,200);
  assert.equal(value(saved).revision,1);assert.equal(value(saved).offer,null);
  a.at('2026-11-20T18:00:00Z');
  assert.deepEqual(value(await a.api(req('PUT',decision()))),value(saved));
  assert.equal((await a.api(req('PUT',{...decision(),rationale:'otra'}))).statusCode,409);
  assert.deepEqual(value(await a.api(req('GET'))).decision,value(saved));
  assert.equal(value(await a.api(req('GET',undefined,'/decision','other'))).decision,null);
  assert.equal((await a.api(req('PUT',decision(),'/decision','other'))).statusCode,409);
  const updated=await a.api(req('PUT',{...decision(),expectedRevision:1,conditions:'Sin condiciones adicionales'}));
  assert.equal(value(updated).revision,2);
});

test('decision confirmation waits for the exclusive local fourth-week end and stays immutable',async()=>{
  const a=await app();await a.enroll();
  const before=value(await a.api(req('GET',undefined,''))).enrollment;
  const exported=await a.repository.exportRegistry();
  await a.api(req('PUT',decision()));
  a.at('2026-12-18T05:59:59.999Z');
  assert.equal((await a.api(req('POST',{expectedRevision:1,attested:true},'/decision/confirmation'))).statusCode,409);
  a.at('2026-12-18T06:00:00.000Z');
  assert.equal((await a.api(req('POST',{expectedRevision:1,attested:false},'/decision/confirmation'))).statusCode,400);
  const confirmed=await a.api(req('POST',{expectedRevision:1,attested:true},'/decision/confirmation'));
  assert.equal(confirmed.statusCode,200);assert.equal(value(confirmed).status,'confirmed');
  assert.equal(value(confirmed).confirmedAt,'2026-12-18T06:00:00.000Z');
  assert.equal(value(confirmed).revision,2);
  a.at('2027-04-01T18:00:00Z');
  assert.deepEqual(value(await a.api(req('POST',{expectedRevision:1,attested:true},'/decision/confirmation'))),value(confirmed));
  assert.equal((await a.api(req('PUT',{...decision(),expectedRevision:2}))).statusCode,409);
  assert.equal((await a.api(req('POST',{expectedRevision:2,attested:true},'/decision/confirmation'))).statusCode,409);
  for(const key of ['createdBy','confirmedBy','confirmedFromRevision','lastFingerprint','lastExpectedRevision','code','classification','pk','sk','attested'])assert.ok(!Object.hasOwn(value(confirmed),key));
  assert.deepEqual(value(await a.api(req('GET',undefined,''))).enrollment,before);
  assert.deepEqual(await a.repository.exportRegistry(),exported);
});

test('decision offers preserve absence versus explicit zero and require complete final declarations',async()=>{
  const a=await app();await a.enroll();a.at('2026-12-18T06:00:00Z');
  assert.equal((await a.api(req('PUT',empty()))).statusCode,200);
  assert.equal((await a.api(req('POST',{expectedRevision:1,attested:true},'/decision/confirmation'))).statusCode,400);
  const absent={version:'',availableScope:'',unit:'',amountMinor:null,currency:null,cadence:null,terms:'',response:null,decisionMakerRole:''};
  const draft=await a.api(req('PUT',{...decision(),expectedRevision:1,offer:absent}));
  assert.equal(draft.statusCode,200);assert.equal(value(draft).offer.amountMinor,null);
  assert.equal((await a.api(req('POST',{expectedRevision:2,attested:true},'/decision/confirmation'))).statusCode,400);
  assert.equal((await a.api(req('PUT',{...decision(),expectedRevision:2,offer:offer()}))).statusCode,200);
  const confirmed=await a.api(req('POST',{expectedRevision:3,attested:true},'/decision/confirmation'));
  assert.equal(confirmed.statusCode,200);assert.equal(value(confirmed).offer.amountMinor,0);
  assert.equal(value(confirmed).offer.response,'pending');
  const exportText=JSON.stringify(await a.repository.exportRegistry());
  for(const secret of ['Condiciones privadas','Dirección','amountMinor','extend-evaluation'])assert.ok(!exportText.includes(secret));
});

test('decision rejects forged privileges, partial shapes, invalid offers and oversized text',async()=>{
  const a=await app();await a.enroll();
  for(const body of [
    {...decision(),orgId:'org-b'}, {...decision(),period:{}}, {...decision(),outcome:'paid'},
    {...decision(),rationale:'x'.repeat(1001)}, {...decision(),rationale:'\u0001'},
    {...decision(),offer:{}}, {...decision(),offer:{...offer(),price:100}},
    {...decision(),offer:{...offer(),amountMinor:-1}}, {...decision(),offer:{...offer(),amountMinor:1.5}},
    {...decision(),offer:{...offer(),amountMinor:'0'}}, {...decision(),offer:{...offer(),amountMinor:10000000001}},
    {...decision(),offer:{...offer(),currency:'JPY'}}, {...decision(),offer:{...offer(),response:'paid'}},
    {...decision(),expectedRevision:Number.MAX_SAFE_INTEGER},
  ])assert.equal((await a.api(req('PUT',body))).statusCode,400);
  assert.equal((await a.api(req('PUT',{expectedRevision:0}))).statusCode,400);
});

test('decision authorization and changed site context fail closed',async()=>{
  const a=await app();await a.enroll();
  assert.equal((await a.api(req('GET',undefined,'/decision','technician'))).statusCode,403);
  const bad=req('GET');delete bad.requestContext.authorizer;assert.equal((await a.api(bad)).statusCode,401);
  const idToken=req('GET');idToken.requestContext.authorizer.jwt.claims.token_use='id';assert.equal((await a.api(idToken)).statusCode,401);
  assert.equal((await a.api({...req('GET'),rawPath:'/api/v1/sites/foreign/pilot/decision'})).statusCode,404);
  await a.api(req('PUT',decision()));a.zone('UTC');
  assert.equal((await a.api(req('PUT',{...decision(),expectedRevision:1}))).statusCode,409);
  a.at('2027-01-01T00:00:00Z');
  assert.equal((await a.api(req('POST',{expectedRevision:1,attested:true},'/decision/confirmation'))).statusCode,409);
});

test('decision calendar follows the local DST boundary rather than 28 elapsed UTC days',async()=>{
  const a=await app({zone:'America/New_York',stamp:'2026-02-28T18:00:00Z',startDate:'2026-03-01',baselineDate:'2026-02-15'});
  await a.enroll();await a.api(req('PUT',decision()));
  assert.deepEqual(value(await a.api(req('GET'))).period,{startDate:'2026-03-01',endDateExclusive:'2026-03-29',timeZone:'America/New_York'});
  a.at('2026-03-29T03:59:59.999Z');assert.equal((await a.api(req('POST',{expectedRevision:1,attested:true},'/decision/confirmation'))).statusCode,409);
  a.at('2026-03-29T04:00:00.000Z');assert.equal((await a.api(req('POST',{expectedRevision:1,attested:true},'/decision/confirmation'))).statusCode,200);
});

test('decision stored scope and period must still match the immutable enrollment on read',async()=>{
  const a=await app();await a.enroll();await a.api(req('PUT',decision()));
  const original=a.repository.getDecision.bind(a.repository);
  a.repository.getDecision=async(...args)=>{const row=await original(...args);return row?{...row,period:{...row.period,endDateExclusive:'2026-12-19'}}:row;};
  assert.equal((await a.api(req('GET'))).statusCode,500);
});
