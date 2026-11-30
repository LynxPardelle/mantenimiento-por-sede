import {fail,text} from './common.mjs';
import {reviewPeriod} from './pilot-review-metrics.mjs';

export const decisionFields=['outcome','rationale','nextAction','conditions','offer'];
const outcomes=['continue-pilot','build-capability','extend-evaluation','stop'];
const offerFields=['version','availableScope','unit','amountMinor','currency','cadence','terms','response','decisionMakerRole'];
const object=(value,fields,error)=>{
  if(!value||typeof value!=='object'||Array.isArray(value)||fields.some(k=>!Object.hasOwn(value,k))||Object.keys(value).some(k=>!fields.includes(k)))fail(400,error);
  return value;
};
const choice=(value,allowed,complete,error)=>{
  if(value===null&&!complete)return null;
  if(!allowed.includes(value))fail(400,error);
  return value;
};
export function normalizeDecision(input,{complete=false}={}){
  object(input,decisionFields,'invalid_decision');
  let offer=null;
  if(input.offer!==null){
    object(input.offer,offerFields,'invalid_decision_offer');
    const v=input.offer;
    if(!(v.amountMinor===null&&!complete)&&(!Number.isSafeInteger(v.amountMinor)||v.amountMinor<0||v.amountMinor>10000000000))fail(400,'invalid_decision_offer_amount');
    offer={
      version:text(v.version,'decision_offer_version',120,{optional:!complete}),
      availableScope:text(v.availableScope,'decision_offer_scope',1000,{optional:!complete}),
      unit:text(v.unit,'decision_offer_unit',120,{optional:!complete}),
      amountMinor:v.amountMinor,
      currency:choice(v.currency,['MXN','USD','EUR'],complete,'invalid_decision_offer_currency'),
      cadence:choice(v.cadence,['monthly','annual','one-time'],complete,'invalid_decision_offer_cadence'),
      terms:text(v.terms,'decision_offer_terms',1000,{optional:!complete}),
      response:choice(v.response,['pending','interested','declined','changes-requested'],complete,'invalid_decision_offer_response'),
      decisionMakerRole:text(v.decisionMakerRole,'decision_maker_role',120,{optional:!complete}),
    };
  }
  return {
    outcome:choice(input.outcome,outcomes,complete,'invalid_decision_outcome'),
    rationale:text(input.rationale,'decision_rationale',1000,{optional:!complete}),
    nextAction:text(input.nextAction,'decision_next_action',1000,{optional:!complete}),
    conditions:text(input.conditions,'decision_conditions',1000,{optional:!complete}),
    offer,
  };
}
export function decisionWindow(enrollment,now){
  const first=reviewPeriod(enrollment,1,now),last=reviewPeriod(enrollment,4,now);
  return {period:{startDate:first.period.startDate,endDateExclusive:last.period.endDateExclusive,timeZone:enrollment.timeZone},status:first.status==='future'?'future':last.status==='closed'?'closed':'open'};
}
export function checkDecisionScope(record,enrollment,period){
  if(record&&(record.code!==enrollment.code||record.classification!==enrollment.classification||!['draft','confirmed'].includes(record.status)||!Number.isSafeInteger(record.revision)||record.revision<1||Object.keys(period).some(k=>record.period?.[k]!==period[k])))throw new Error('Decision scope mismatch');
}
export const replayDecisionDraft=(r,v,f)=>r?.status==='draft'&&r.revision===v+1&&r.lastExpectedRevision===v&&r.lastFingerprint===f;
export const replayDecisionConfirmation=(r,v)=>r?.status==='confirmed'&&r.confirmedFromRevision===v;
export function decisionDraft({current,enrollment,period,data,actor,expectedRevision,fingerprint,now}){
  return {...structuredClone(data),code:enrollment.code,classification:enrollment.classification,period:structuredClone(period),status:'draft',revision:expectedRevision+1,createdAt:current?.createdAt??now,updatedAt:now,createdBy:current?.createdBy??actor,lastExpectedRevision:expectedRevision,lastFingerprint:fingerprint};
}
export function publicDecision(record){
  if(!record)return null;
  return Object.fromEntries([...decisionFields,'status','revision','createdAt','updatedAt','confirmedAt','period'].filter(k=>Object.hasOwn(record,k)).map(k=>[k,structuredClone(record[k])]));
}
