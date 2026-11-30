import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse} from 'yaml';
import {createPilotRepository} from '../functions/domain/pilot-repository.mjs';

const scope={orgId:'org-a',siteId:'north'};
const enrollment={code:'pilot-'+'a'.repeat(24),classification:'technical'};
const period={startDate:'2026-11-01',endDateExclusive:'2026-11-29',timeZone:'UTC'};
const data={outcome:'stop',rationale:'Evidencia privada insuficiente',nextAction:'Conservar los registros',conditions:'Sin condiciones adicionales',offer:null};
const args=()=>({scope,enrollment,period,data,actor:'private-actor',expectedRevision:0,now:'2026-11-01T00:00:00.000Z'});
const key=value=>value.pk+'|'+value.sk;
function storage(){
  const rows=new Map(),calls=[];
  let failure;
  const client={send:async command=>{
    calls.push(command);const input=command.input;
    if(command.constructor.name==='GetCommand')return {Item:structuredClone(rows.get(key(input.Key)))};
    if(command.constructor.name!=='PutCommand')throw new Error('Decision must not use registry, scans or other domain actions');
    if(failure)throw failure;
    const current=rows.get(key(input.Item));
    const allowed=input.ConditionExpression==='attribute_not_exists(pk)'?!current:current?.revision===input.ExpressionAttributeValues[':revision']&&current?.status===input.ExpressionAttributeValues[':draft'];
    if(!allowed)throw Object.assign(Error('conditional'),{name:'ConditionalCheckFailedException'});
    rows.set(key(input.Item),structuredClone(input.Item));return {};
  }};
  return {rows,calls,repo:createPilotRepository({client,tableName:'pilot-table'}),failWith:error=>failure=error};
}
const confirmation=(draft,actor='first-actor')=>({...draft,status:'confirmed',revision:draft.revision+1,confirmedFromRevision:draft.revision,confirmedBy:actor,confirmedAt:'2026-11-29T00:00:00.000Z',updatedAt:'2026-11-29T00:00:00.000Z',attested:true});

test('Dynamo decision drafts use one private row, strong reads and conditional concurrent replay',async()=>{
  const s=storage();
  const [first,second]=await Promise.all([s.repo.saveDecisionDraft(args()),s.repo.saveDecisionDraft({...args(),actor:'second-actor'})]);
  assert.deepEqual(first,second);
  assert.equal(first.pk,'ORG#org-a#SITE#north');assert.equal(first.sk,'PILOT#DECISION');
  assert.equal(first.classification,'technical');assert.equal(first.code,enrollment.code);
  assert.equal(first.createdBy,'private-actor');assert.equal(s.rows.size,1);
  await assert.rejects(s.repo.saveDecisionDraft({...args(),data:{...data,rationale:'otro'}}),e=>e.statusCode===409);
  const updated=await s.repo.saveDecisionDraft({...args(),expectedRevision:1,actor:'other-coordinator',now:'2026-11-02T00:00:00Z',data:{...data,conditions:'Nuevas condiciones'}});
  assert.equal(updated.revision,2);assert.equal(updated.createdBy,'private-actor');assert.equal(updated.createdAt,args().now);
  assert.ok(s.calls.filter(c=>c.constructor.name==='GetCommand').every(c=>c.input.ConsistentRead===true));
  assert.ok(s.calls.every(c=>(c.input.Key??c.input.Item).sk==='PILOT#DECISION'));
  assert.equal(await s.repo.getDecision({...scope,orgId:'org-b'}),undefined);
});

test('Dynamo decision confirmations preserve the concurrent first winner and cannot edit afterward',async()=>{
  const s=storage();const draft=await s.repo.saveDecisionDraft(args());
  const input={scope,enrollment,period,expectedRevision:1};
  const [first,second]=await Promise.all([
    s.repo.confirmDecision({...input,record:confirmation(draft)}),
    s.repo.confirmDecision({...input,record:confirmation(draft,'second-actor')}),
  ]);
  assert.deepEqual(first,second);assert.equal(first.confirmedBy,'first-actor');
  assert.deepEqual(await s.repo.confirmDecision({...input,record:confirmation(draft,'third-actor')}),first);
  await assert.rejects(s.repo.saveDecisionDraft({...args(),expectedRevision:2}),e=>e.statusCode===409);
  await assert.rejects(s.repo.confirmDecision({...input,expectedRevision:2,record:first}),e=>e.statusCode===409);
  assert.equal(s.rows.size,1);
});

test('Dynamo decision write failures do not overwrite drafts and are not disguised as conflicts',async()=>{
  const s=storage();const draft=await s.repo.saveDecisionDraft(args());
  const unavailable=Object.assign(Error('unavailable'),{name:'ProvisionedThroughputExceededException'});s.failWith(unavailable);
  await assert.rejects(s.repo.confirmDecision({scope,enrollment,period,expectedRevision:1,record:confirmation(draft)}),e=>e===unavailable);
  assert.deepEqual(await s.repo.getDecision(scope),draft);
});

test('Dynamo decision writes reject records from a different enrollment or altered period',async()=>{
  const s=storage();const draft=await s.repo.saveDecisionDraft(args());
  const wrong={...draft,period:{...period,endDateExclusive:'2026-11-30'}};
  s.rows.set(key(draft),wrong);
  await assert.rejects(s.repo.saveDecisionDraft({...args(),expectedRevision:1}),/scope mismatch/);
  await assert.rejects(s.repo.confirmDecision({scope,enrollment,period,expectedRevision:1,record:confirmation(draft)}),/scope mismatch/);
  assert.deepEqual(await s.repo.getDecision(scope),wrong);
});

test('decision HTTP routes keep JWT authorization and the existing Pilot integration',()=>{
  const source=readFileSync(new URL('../services/pilot.yaml',import.meta.url),'utf8');
  const template=parse(source.replace(/!(?:Ref|Sub|GetAtt)\s+/g,''));
  const routes=Object.values(template.Resources).filter(r=>r.Type==='AWS::ApiGatewayV2::Route');
  for(const route of ['GET /api/v1/sites/{siteId}/pilot/decision','PUT /api/v1/sites/{siteId}/pilot/decision','POST /api/v1/sites/{siteId}/pilot/decision/confirmation']){
    const resource=routes.find(r=>r.Properties.RouteKey===route);
    assert.ok(resource,'Missing decision route: '+route);
    assert.equal(resource.Properties.AuthorizationType,'JWT');
    assert.equal(resource.Properties.AuthorizerId,'AuthorizerId');
    assert.equal(resource.Properties.Target,'integrations/${Integration}');
  }
  const actions=template.Resources.PilotFunction.Properties.Policies.flatMap(p=>p.Statement).flatMap(s=>s.Action);
  assert.ok(!actions.some(action=>action==='dynamodb:Scan'||action==='dynamodb:Query'));
});
