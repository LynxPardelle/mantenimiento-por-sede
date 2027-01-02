import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseDocument } from 'yaml';
import { existingRouting, retainRouting, verifyRelease } from '../tools/native-transition.mjs';

const context = { stack: 'sedepulso-development-platform', region: 'us-east-1', account: '123456789012' };
const arn = `arn:aws:wafv2:us-east-1:${context.account}:regional/webacl/sedepulso-signup-routing/12345678-1234-1234-1234-123456789abc`;
const binding = { LogicalResourceId: 'SignupWebAclAssociation', ResourceType: 'AWS::WAFv2::WebACLAssociation', ResourceStatus: 'CREATE_COMPLETE' };
const discovery = (value, resources, status = 'UPDATE_COMPLETE') => ([service, action, ...args]) => {
  assert.equal(service, 'cloudformation');
  assert.deepEqual(args, ['--stack-name', context.stack, '--region', context.region]);
  if (action === 'describe-stacks') return { Stacks: [{ StackStatus: status, Parameters: [{ ParameterKey: 'SignupWebAclArn', ParameterValue: value }] }] };
  assert.equal(action, 'list-stack-resources');
  return { StackResourceSummaries: resources };
};

test('new or migrated stacks never receive routing, and inconsistent discovery aborts', () => {
  assert.equal(existingRouting(() => { throw new Error('Stack does not exist'); }, context), undefined);
  assert.equal(existingRouting(discovery(undefined, []), context), undefined);
  assert.equal(existingRouting(discovery(arn, [binding]), context), arn);
  assert.throws(() => existingRouting(() => { throw new Error('AccessDenied'); }, context), /AccessDenied/);
  for (const lookup of [
    discovery(arn, []), discovery('', [binding]), discovery(arn, [binding, binding]),
    discovery(arn.replace(context.account, '999999999999'), [binding]),
    discovery(arn.replace('sedepulso-signup-routing', 'other'), [binding]),
    discovery(arn, [{ ...binding, ResourceStatus: 'DELETE_FAILED' }]),
    discovery(arn, [binding], 'UPDATE_IN_PROGRESS'), discovery(arn),
  ]) assert.throws(() => existingRouting(lookup, context));
});

test('the first phase preserves only the exact old association, with native auth already enabled', () => {
  const original = readFileSync(new URL('../template.yaml', import.meta.url), 'utf8');
  const transition = retainRouting(original);
  const doc = parseDocument(transition);
  assert.deepEqual(doc.errors, []);
  const staged = doc.toJS();
  assert.deepEqual(staged.Resources.SignupWebAclAssociation, {
    Type: 'AWS::WAFv2::WebACLAssociation', Condition: 'HasSignupWebAcl',
    Properties: { ResourceArn: { 'Fn::GetAtt': ['UserPool', 'Arn'] }, WebACLArn: { Ref: 'SignupWebAclArn' } },
  });
  assert.deepEqual(staged.Conditions, { HasSignupWebAcl: { 'Fn::Not': [{ 'Fn::Equals': [{ Ref: 'SignupWebAclArn' }, ''] }] } });
  assert.equal(staged.Parameters.SignupWebAclArn.Default, '');
  delete staged.Resources.SignupWebAclAssociation;
  delete staged.Parameters.SignupWebAclArn;
  delete staged.Conditions;
  assert.deepEqual(staged, parseDocument(original).toJS());
  assert.throws(() => retainRouting(transition));
});

test('CI deploys native registration only after PR verification and runs all smokes before detaching', async () => {
  const workflow = parseDocument(readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8')).toJS();
  const deploy = workflow.jobs.deploy;
  assert.match(deploy.if, /github.event_name == 'push'/);
  assert.match(deploy.if, /needs.verify.result == 'success'/);
  assert.ok(deploy.steps.some(step => step.run?.includes('infra/tools/deploy.mjs --environment "$DEPLOY_ENV" --verify')));
  const checks = ['smoke-cloud', 'provision-signup-smoke', 'verify-web'];
  for (const failure of checks) {
    let detached = false;
    await assert.rejects(verifyRelease(async name => {
      if (name === failure) throw new Error('failed');
    }, () => { detached = true; }), /failed/);
    assert.equal(detached, false);
  }
  const order = [];
  await verifyRelease(name => order.push(name), () => order.push('detach'));
  assert.deepEqual(order, [...checks, 'detach']);
});
