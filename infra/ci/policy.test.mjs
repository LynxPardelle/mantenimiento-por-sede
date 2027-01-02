import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCiTemplate } from './template.mjs';

const template = buildCiTemplate({ account: '123456789012', providerArn: 'arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com', hostedZoneId: 'Z123456' });
const cfnStatements = (id) => template.Resources[id + 'CloudFormationRole'].Properties.ManagedPolicyArns.flatMap(({ Ref }) => template.Resources[Ref].Properties.PolicyDocument.Statement);

test('HTTP API logging enables documented delivery configuration without granting global log-data access', () => {
  for (const environment of ['development', 'testing', 'production']) {
    const id = environment[0].toUpperCase() + environment.slice(1);
    const permission = cfnStatements(id).find(({ Sid }) => Sid === 'EnableHttpApiLogDelivery');
    assert.ok(permission, 'AccessLogSettings requires the dependent CloudWatch log-delivery permissions');
    assert.equal(permission.Resource, '*');
    assert.deepEqual(permission.Condition, { StringEquals: { 'aws:RequestedRegion': 'us-east-1' } });
    assert.deepEqual(permission.Action, ['logs:CreateLogDelivery', 'logs:GetLogDelivery', 'logs:UpdateLogDelivery', 'logs:DeleteLogDelivery', 'logs:ListLogDeliveries', 'logs:PutResourcePolicy', 'logs:DescribeResourcePolicies']);
    assert.ok(!cfnStatements(id).some(({ Action, Resource }) => Resource === '*' && [Action].flat().some(action => ['logs:GetLogEvents', 'logs:FilterLogEvents', 'logs:CreateLogGroup', 'logs:DeleteLogGroup'].includes(action))));
    const runtime = template.Resources[id + 'RuntimeBoundary'].Properties.PolicyDocument.Statement;
    assert.ok(!runtime.some(({ Action }) => [Action].flat().includes('logs:PutResourcePolicy')));
  }
});

test('HTTP API stage creation receives only its demonstrated literal tagging permission', () => {
  for (const environment of ['development', 'testing', 'production']) {
    const id = environment[0].toUpperCase() + environment.slice(1);
    const stagePolicy = template.Resources[id + 'ApiStageTaggingPolicy'];
    assert.ok(stagePolicy, 'The HTTP API V2 CreateStage permission is required by the live provider');
    assert.deepEqual(stagePolicy.Properties.PolicyDocument.Statement[0].Action, ['apigateway:TagResource']);
    assert.deepEqual(stagePolicy.Properties.PolicyDocument.Statement[0].Resource, ['arn:aws:apigateway:us-east-1::/apis/*/stages', 'arn:aws:apigateway:us-east-1::/apis/*/stages/*']);
    assert.deepEqual(stagePolicy.Metadata['cfn-lint'].config.ignore_checks, ['W3037']);
    assert.ok(template.Resources[id + 'CloudFormationRole'].Properties.ManagedPolicyArns.some(({ Ref }) => Ref === id + 'ApiStageTaggingPolicy'));
  }
  assert.ok(!template.Metadata, 'The lint exception must never be global');
});

test('OIDC trust is exact for repository, environment and STS audience', () => {
  for (const environment of ['development', 'testing', 'production']) {
    const id = environment[0].toUpperCase() + environment.slice(1);
    const trust = template.Resources[id + 'GitHubRole'].Properties.AssumeRolePolicyDocument.Statement;
    assert.equal(trust.length, 1);
    assert.deepEqual(trust[0].Condition.StringEquals, {
      'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
      'token.actions.githubusercontent.com:sub': `repo:LynxPardelle/mantenimiento-por-sede:environment:${environment}`,
    });
  }
});
test('immutable subject includes repository and owner identifiers without weakening trust', () => {
  const prefix = 'repo:LynxPardelle@74871143/mantenimiento-por-sede@1461766091';
  const immutable = buildCiTemplate({ account: '123456789012', providerArn: 'arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com', hostedZoneId: 'Z123456', subjectPrefix: prefix });
  assert.equal(immutable.Resources.ProductionGitHubRole.Properties.AssumeRolePolicyDocument.Statement[0].Condition.StringEquals['token.actions.githubusercontent.com:sub'], prefix + ':environment:production');
  assert.throws(() => buildCiTemplate({ account: '123456789012', providerArn: 'provider', hostedZoneId: 'Z123456', subjectPrefix: 'repo:another/repo' }), /subject OIDC/);
});
test('deployment cannot create unbounded runtime roles or edit the CI roles', () => {
  for (const environment of ['development', 'testing', 'production']) {
    const id = environment[0].toUpperCase() + environment.slice(1);
    const statements = cfnStatements(id);
    const create = statements.find(({ Sid }) => Sid === 'CreateBoundedRuntimeRoles');
    assert.equal(create.Condition.StringEquals['iam:PermissionsBoundary'], `arn:aws:iam::123456789012:policy/sedepulso-${environment}-runtime-boundary`);
    assert.equal(create.Resource, `arn:aws:iam::123456789012:role/sedepulso-${environment}-*`);
    assert.ok(!statements.some(({ Action }) => [Action].flat().includes('iam:CreatePolicy')));
    const boundary = template.Resources[id + 'RuntimeBoundary'].Properties.PolicyDocument;
    assert.ok(boundary.Statement.every(({ Action }) => [Action].flat().every((action) => !action.startsWith('iam:') && action !== '*')));
  }
});
test('OIDC deploy is restricted to own stacks, role and artifact prefix', () => {
  for (const environment of ['development', 'testing', 'production']) {
    const id = environment[0].toUpperCase() + environment.slice(1);
    const statements = template.Resources[id + 'GitHubRole'].Properties.Policies[0].PolicyDocument.Statement;
    const create = statements.find(({ Sid }) => Sid === 'CreateOwnChangeSets');
    assert.equal(create.Resource.length, 5);
    assert.ok(create.Resource.every((arn) => arn.includes(`:stack/sedepulso-${environment}-`)));
    const pass = statements.find(({ Sid }) => Sid === 'PassOwnCloudFormationRole');
    assert.equal(pass.Resource, `arn:aws:iam::123456789012:role/sedepulso-ci-${environment}-cloudformation`);
    const artifacts = statements.find(({ Sid }) => Sid === 'EnvironmentArtifacts');
    assert.ok(artifacts.Resource.endsWith(`/${environment}/*`));
  }
});
