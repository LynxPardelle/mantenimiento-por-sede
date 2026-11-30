import {GetCommand,PutCommand} from '@aws-sdk/lib-dynamodb';
import {digest,fail,siteKey} from './common.mjs';
import {checkDecisionScope,decisionDraft,replayDecisionDraft,replayDecisionConfirmation} from './pilot-decision-model.mjs';

export function createDecisionRepository({client,tableName}){
  const key=scope=>({pk:siteKey(scope),sk:'PILOT#DECISION'});
  const getDecision=async scope=>(await client.send(new GetCommand({TableName:tableName,Key:key(scope),ConsistentRead:true}))).Item;
  const condition=revision=>revision===0?{ConditionExpression:'attribute_not_exists(pk)'}:{ConditionExpression:'#revision = :revision AND #status = :draft',ExpressionAttributeNames:{'#revision':'revision','#status':'status'},ExpressionAttributeValues:{':revision':revision,':draft':'draft'}};
  return {
    getDecision,
    async saveDecisionDraft(args){
      const {scope,enrollment,period,data,expectedRevision}=args;
      const current=await getDecision(scope);
      checkDecisionScope(current,enrollment,period);
      if(current?.status==='confirmed')fail(409,'pilot_decision_already_confirmed');
      const fingerprint=digest({data,period,code:enrollment.code});
      if((current?.revision??0)!==expectedRevision){
        if(replayDecisionDraft(current,expectedRevision,fingerprint))return current;
        fail(409,'pilot_decision_revision_conflict');
      }
      const record={...decisionDraft({...args,current,fingerprint}),...key(scope)};
      try{
        await client.send(new PutCommand({TableName:tableName,Item:record,...condition(expectedRevision)}));
        return record;
      }catch(error){
        if(error.name!=='ConditionalCheckFailedException')throw error;
        const winner=await getDecision(scope);
        checkDecisionScope(winner,enrollment,period);
        if(replayDecisionDraft(winner,expectedRevision,fingerprint))return winner;
        fail(409,'pilot_decision_revision_conflict');
      }
    },
    async confirmDecision({scope,enrollment,period,expectedRevision,record}){
      const current=await getDecision(scope);
      checkDecisionScope(current,enrollment,period);
      if(replayDecisionConfirmation(current,expectedRevision))return current;
      if(!current||current.status!=='draft'||current.revision!==expectedRevision)fail(409,'pilot_decision_revision_conflict');
      const item={...record,...key(scope)};
      try{
        await client.send(new PutCommand({TableName:tableName,Item:item,...condition(expectedRevision)}));
        return item;
      }catch(error){
        if(error.name!=='ConditionalCheckFailedException')throw error;
        const winner=await getDecision(scope);
        checkDecisionScope(winner,enrollment,period);
        if(replayDecisionConfirmation(winner,expectedRevision))return winner;
        fail(409,'pilot_decision_revision_conflict');
      }
    },
  };
}
