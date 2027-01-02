import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverUserPools, checkMigration } from './pools.mjs';

const account = '123456789012';
const arn = `arn:aws:cognito-idp:us-east-1:${account}:userpool/us-east-1_Dev123`;
const fakeAws = (tags = { Product: 'sedepulso', Environment: 'development' }) => (args) => {
  if (args[0] === 'cloudformation') {
    if (args.includes('sedepulso-development-platform')) return { StackResourceDetail: { PhysicalResourceId: 'us-east-1_Dev123' } };
    throw new Error('Stack does not exist');
  }
  return { UserPool: { Arn: arn, UserPoolTags: tags } };
};

test('bootstrap discovers only the expected tagged stack pool; absent environments have no pool', () => {
  assert.deepEqual(discoverUserPools(fakeAws(), { account }), { development: arn });
});

test('bootstrap refuses an existing pool from a different product or environment', () => {
  for (const tags of [{ Product: 'other', Environment: 'development' }, { Product: 'sedepulso', Environment: 'production' }, {}]) {
    assert.throws(() => discoverUserPools(fakeAws(tags), { account }), /no tiene el ARN y etiquetas/);
  }
});

test('bootstrap propagates denied discovery instead of replacing scope with a wildcard', () => {
  assert.throws(() => discoverUserPools(() => { throw new Error('AccessDenied'); }, { account }), /AccessDenied/);
});

test('shared roles and routing remain in place until every stack has migrated', () => {
  const inventory = extra => args => {
    if (args[1] !== 'list-stack-resources') return fakeAws()(args);
    return args.includes('sedepulso-production-frontend') ? extra : { StackResourceSummaries: [] };
  };
  for (const ResourceType of ['AWS::WAFv2::WebACLAssociation', 'AWS::CloudWatch::Alarm']) {
    assert.throws(() => checkMigration(inventory({ StackResourceSummaries: [{ ResourceType }] }), { account }), /Migra primero/);
  }
  assert.throws(() => checkMigration(inventory({ StackResourceSummaries: [], NextToken: 'more' }), { account }), /incompleto/);
  assert.doesNotThrow(() => checkMigration(inventory({ StackResourceSummaries: [{ ResourceType: 'AWS::Lambda::Function' }] }), { account }));
});

test('bootstrap checks all regional resource types on the shared ACL, including out-of-band changes', () => {
  const acl = `arn:aws:wafv2:us-east-1:${account}:regional/webacl/sedepulso-signup-routing/12345678-1234-1234-1234-123456789abc`;
  const requested = new Set();
  const inventory = (live, resource = acl) => args => {
    if (args[1] === 'list-stack-resources') return { StackResourceSummaries: [] };
    if (args[1] === 'describe-stacks') return { Stacks: [{ Outputs: [{ OutputKey: 'SignupWebAclArn', OutputValue: resource }] }] };
    if (args[0] !== 'wafv2') return fakeAws()(args);
    const type = args[5];
    requested.add(type);
    assert.deepEqual(args, ['wafv2', 'list-resources-for-web-acl', '--web-acl-arn', acl, '--resource-type', type, '--region', 'us-east-1']);
    return typeof live === 'function' ? live(type) : live;
  };
  for (const state of [{}, { ResourceArns: [arn] }, { ResourceArns: [], NextToken: 'next' }]) {
    assert.throws(() => checkMigration(inventory(state), { account }), /asociaciones de COGNITO_USER_POOL/);
  }
  assert.throws(() => checkMigration(inventory({}, acl.replace(account, '999999999999')), { account }), /ACL de registro inesperada/);
  assert.throws(() => checkMigration(inventory(type => ({ ResourceArns: type === 'APPSYNC' ? ['other'] : [] })), { account }), /asociaciones de APPSYNC/);
  requested.clear();
  assert.doesNotThrow(() => checkMigration(inventory({ ResourceArns: [] }), { account }));
  assert.deepEqual(requested, new Set([
    'APPLICATION_LOAD_BALANCER', 'API_GATEWAY', 'APPSYNC', 'COGNITO_USER_POOL',
    'APP_RUNNER_SERVICE', 'VERIFIED_ACCESS_INSTANCE', 'AMPLIFY', 'AGENTCORE_GATEWAY',
  ]));
});
