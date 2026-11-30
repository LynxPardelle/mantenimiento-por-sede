import test from 'node:test';
import assert from 'node:assert/strict';
import {createPilotHandler} from '../functions/domain/pilot.mjs';
import {createMemoryPilotRepository} from '../functions/domain/pilot-memory.mjs';
import {HttpError} from '../functions/domain/common.mjs';
const smoke=await import('../tools/decision-smoke.mjs').catch(()=>({}));

test('the deployment decision smoke exercises the real handler and preserves enrollment and private exports',async()=>{
  assert.equal(typeof smoke.verifyPilotDecision,'function');
  const repository=createMemoryPilotRepository();
  let clock=new Date('2026-11-01T18:00:00Z');
  const handler=createPilotHandler({repository,environment:'development',now:()=>clock,authorize:async(identity,siteId)=>{
    if(identity.sub==='technician')throw new HttpError(403,'forbidden');
    if(siteId!=='north')throw new HttpError(404,'not_found');
    return {orgId:identity.sub==='other'?'smoke-b-1234abcd':'smoke-a-1234abcd',dataClass:'technical',site:{id:'north',name:'Norte',role:'coordinator',timeZone:'America/Mexico_City'}};
  }});
  const api=async(path,{token,method='GET',body}={})=>{
    const result=await handler({rawPath:path,requestContext:{http:{method},...(token?{authorizer:{jwt:{claims:{sub:token,token_use:'access'}}}}:{})},...(body?{body:JSON.stringify(body)}:{})});
    return {status:result.statusCode,value:JSON.parse(result.body),headers:result.headers};
  };
  const enrollment={expectedRevision:0,startDate:'2026-11-02',scope:{description:'Synthetic test scope',assetScope:'all-site-assets',coordinators:1,technicians:0},goals:{onTimeRateTarget:0.8,minimumDueInspections:5},baseline:{weekStartDate:'2026-10-20',historyProtocol:'Synthetic repeatable protocol',historyAttempts:[{success:true,seconds:60}],effortMinutes:{preparation:10,recording:5,assistance:0},noteUsefulnessCriterion:'Synthetic criterion'}};
  assert.equal((await api('/api/v1/sites/north/pilot',{token:'coordinator',method:'PUT',body:enrollment})).status,200);
  assert.equal((await api('/api/v1/sites/north/pilot/enrollment',{token:'coordinator',method:'POST',body:{expectedRevision:1,agreements:{realOperation:true,authority:true,measurement:true}}})).status,200);
  clock=new Date('2026-12-01T18:00:00Z');
  const before=await repository.exportRegistry();
  const checks=[];
  await smoke.verifyPilotDecision({api,expect:(response,status,label)=>{assert.equal(response.status,status,label);checks.push(label);return response.value;},coordinator:{token:'coordinator'},technician:{token:'technician'},other:{token:'other'},exportRegistry:()=>repository.exportRegistry()});
  assert.ok(checks.length>=18);
  assert.deepEqual(await repository.exportRegistry(),before);
  assert.equal((await repository.getDecision({orgId:'smoke-a-1234abcd',siteId:'north'})).status,'confirmed');
});
