import { parseDocument } from 'yaml';
import { isRoutingArn } from '../ci/pools.mjs';

// No input from a GitHub variable can provision or re-attach a routing ACL.
// Only preserve an existing association managed by this exact platform stack.
export function existingRouting(aws, { stack, account, region }) {
  const options = ['--stack-name', stack, '--region', region];
  let current;
  try {
    current = aws(['cloudformation', 'describe-stacks', ...options]).Stacks[0];
  } catch (error) {
    if (/\bdoes not exist\b/.test(error.message)) return;
    throw error;
  }
  if (!['CREATE_COMPLETE', 'UPDATE_COMPLETE', 'UPDATE_ROLLBACK_COMPLETE'].includes(current?.StackStatus)) {
    throw new Error(`La plataforma ${stack} no está estable.`);
  }
  const result = aws(['cloudformation', 'list-stack-resources', ...options]);
  if (!Array.isArray(result?.StackResourceSummaries) || result.NextToken) throw new Error(`Inventario incompleto de ${stack}.`);
  const bindings = result.StackResourceSummaries.filter(item => item.ResourceType === 'AWS::WAFv2::WebACLAssociation');
  const arn = current.Parameters?.find(p => p.ParameterKey === 'SignupWebAclArn')?.ParameterValue;
  if (!bindings.length && !arn) return;
  if (bindings.length !== 1 || bindings[0].LogicalResourceId !== 'SignupWebAclAssociation' ||
      !['CREATE_COMPLETE', 'UPDATE_COMPLETE'].includes(bindings[0].ResourceStatus) ||
      !isRoutingArn(arn, account, region)) {
    throw new Error(`Asociación de registro inesperada o incompleta en ${stack}.`);
  }
  return arn;
}

// The normal packaged template is the final state. This temporary copy is
// deployed only on stacks that already have the legacy routing resource.
export function retainRouting(packaged) {
  const doc = parseDocument(packaged);
  if (doc.errors.length || doc.hasIn(['Resources', 'SignupWebAclAssociation']) || !doc.hasIn(['Resources', 'UserPool'])) {
    throw new Error('Plantilla de transición inválida.');
  }
  doc.setIn(['Parameters', 'SignupWebAclArn'], {
    Type: 'String', Default: '', Description: 'ACL regional de SedePulso que dirige el registro Hosted UI a la aplicación.',
  });
  doc.setIn(['Conditions', 'HasSignupWebAcl'], { 'Fn::Not': [{ 'Fn::Equals': [{ Ref: 'SignupWebAclArn' }, ''] }] });
  doc.setIn(['Resources', 'SignupWebAclAssociation'], {
    Type: 'AWS::WAFv2::WebACLAssociation', Condition: 'HasSignupWebAcl',
    Properties: { ResourceArn: { 'Fn::GetAtt': ['UserPool', 'Arn'] }, WebACLArn: { Ref: 'SignupWebAclArn' } },
  });
  return doc.toString({ lineWidth: 0 });
}

export async function verifyRelease(runSmoke, finishTransition) {
  for (const smoke of ['smoke-cloud', 'provision-signup-smoke', 'verify-web']) await runSmoke(smoke);
  if (finishTransition) await finishTransition();
}
