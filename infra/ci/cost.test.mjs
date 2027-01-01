import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseDocument } from 'yaml';
import { buildCiTemplate } from './template.mjs';

const stacks = ['template', 'services/assets', 'services/inspections', 'services/pilot', 'frontend']
  .map(name => {
    const doc = parseDocument(readFileSync(new URL('../' + name + '.yaml', import.meta.url), 'utf8'));
    assert.deepEqual(doc.errors, []);
    return doc.toJS();
  });
const bootstrap = buildCiTemplate({ account: '123456789012', providerArn: 'provider', hostedZoneId: 'Z123456' });

test('stacks and roles cannot redeploy alarms or billed custom metrics', () => {
  assert.doesNotMatch(JSON.stringify([...stacks, bootstrap]), /AWS::CloudWatch::|AWS::Logs::MetricFilter|cloudwatch:/i);
  const groups = stacks.flatMap(stack => Object.values(stack.Resources).filter(resource => resource.Type === 'AWS::Logs::LogGroup'));
  assert.equal(groups.length, 11);
  assert.ok(groups.every(group => group.Properties.RetentionInDays === 14));
});

test('signup stays on the existing verified Cognito flow without WAF or legacy workflow switches', () => {
  assert.doesNotMatch(JSON.stringify([...stacks, bootstrap]), /AWS::WAF|wafv2:|WebACL/i);
  for (const script of ['../../.github/workflows/ci.yml', '../tools/deploy.mjs', '../tools/configure-ci.mjs']) {
    assert.doesNotMatch(readFileSync(new URL(script, import.meta.url), 'utf8'), /COGNITO_WAF_POOL_READY|SIGNUP_WEB_ACL_ARN|SignupWebAclArn/i);
  }
  const { UserPool, AppClient, PreSignUpFunction } = stacks[0].Resources;
  assert.equal(UserPool.Properties.AdminCreateUserConfig.AllowAdminCreateUserOnly, false);
  assert.deepEqual(UserPool.Properties.AutoVerifiedAttributes, ['email']);
  assert.equal(UserPool.Properties.LambdaConfig.PreSignUp, 'PreSignUpFunction.Arn');
  assert.equal(PreSignUpFunction.Properties.Environment.Variables.REGISTRATION_HOST, 'AppHost');
  assert.deepEqual(AppClient.Properties.AllowedOAuthFlows, ['code']);
});
