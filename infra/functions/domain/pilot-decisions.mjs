import {fail,jsonBody,response} from './common.mjs';
import {pilotRevision,publicPilot} from './pilot-model.mjs';
import {checkDecisionScope,decisionFields,decisionWindow,normalizeDecision,publicDecision} from './pilot-decision-model.mjs';

export async function pilotDecisions({event,method,suffix,scope,authorization,identity,repository,now}){
  const enrollment=await repository.get(scope);
  const enrolled=enrollment?.status==='enrolled';
  const window=enrolled?decisionWindow(enrollment,now):{period:null,status:'not-enrolled'};
  if(method==='GET'&&suffix==='/decision'){
    const {id,name,timeZone,role}=authorization.site;
    const decision=enrolled?await repository.getDecision(scope):undefined;
    if(enrolled)checkDecisionScope(decision,enrollment,window.period);
    return response(200,{site:{id,name,timeZone,role},enrollment:publicPilot(enrollment),checkedAt:now.toISOString(),...window,decision:publicDecision(decision)});
  }
  if(!enrolled)fail(409,'pilot_enrollment_required');
  if(enrollment.timeZone!==authorization.site.timeZone)fail(409,'pilot_site_context_changed');
  if(method==='PUT'&&suffix==='/decision'){
    const body=jsonBody(event,['expectedRevision',...decisionFields]);
    const expectedRevision=pilotRevision(body.expectedRevision);
    const {expectedRevision:ignored,...fields}=body;
    const data=normalizeDecision(fields);
    return response(200,publicDecision(await repository.saveDecisionDraft({scope,enrollment,period:window.period,actor:identity.sub,expectedRevision,data,now:now.toISOString()})));
  }
  if(method!=='POST'||suffix!=='/decision/confirmation')fail(405,'method_not_allowed');
  const body=jsonBody(event,['expectedRevision','attested']);
  const expectedRevision=pilotRevision(body.expectedRevision);
  if(body.attested!==true)fail(400,'decision_attestation_required');
  const current=await repository.getDecision(scope);
  checkDecisionScope(current,enrollment,window.period);
  if(current?.status==='confirmed'){
    if(current.confirmedFromRevision===expectedRevision)return response(200,publicDecision(current));
    fail(409,'pilot_decision_already_confirmed');
  }
  if(window.status!=='closed')fail(409,'pilot_decision_period_open');
  if(!current||current.revision!==expectedRevision)fail(409,'pilot_decision_revision_conflict');
  const data=normalizeDecision(Object.fromEntries(decisionFields.map(k=>[k,current[k]])),{complete:true});
  const record={...current,...data,status:'confirmed',revision:current.revision+1,updatedAt:now.toISOString(),confirmedAt:now.toISOString(),confirmedBy:identity.sub,confirmedFromRevision:current.revision,attested:true};
  return response(200,publicDecision(await repository.confirmDecision({scope,enrollment,period:window.period,expectedRevision,record})));
}
