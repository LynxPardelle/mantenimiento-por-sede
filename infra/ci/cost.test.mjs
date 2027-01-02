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

test('steady-state stacks and CI roles cannot create, reattach or modify a WAF', () => {
  assert.doesNotMatch(JSON.stringify([...stacks, bootstrap]), /AWS::WAF|wafv2:|WebACL/i);
});

test('the same public app client supports native, admin, refresh and in-flight code flows', () => {
  const { UserPool, AppClient, UserPoolDomain } = stacks[0].Resources;
  assert.equal(UserPool.DeletionPolicy, 'Retain');
  assert.equal(UserPool.UpdateReplacePolicy, 'Retain');
  assert.equal(UserPool.Properties.AdminCreateUserConfig.AllowAdminCreateUserOnly, false);
  assert.deepEqual(UserPool.Properties.AutoVerifiedAttributes, ['email']);
  const verification = UserPool.Properties.VerificationMessageTemplate;
  assert.equal(verification.EmailSubject, 'Confirma tu correo de SedePulso');
  assert.match(verification.EmailMessage, /\{####\}/);
  assert.doesNotMatch(verification.EmailMessage, /registro/);
  assert.equal(UserPoolDomain.Properties.UserPoolId, 'UserPool');
  const client = AppClient.Properties;
  assert.equal(client.UserPoolId, 'UserPool');
  assert.equal(client.GenerateSecret, false);
  assert.deepEqual(client.ExplicitAuthFlows.sort(), ['ALLOW_ADMIN_USER_PASSWORD_AUTH', 'ALLOW_REFRESH_TOKEN_AUTH', 'ALLOW_USER_PASSWORD_AUTH']);
  assert.equal(client.PreventUserExistenceErrors, 'ENABLED');
  assert.equal(client.EnableTokenRevocation, true);
  assert.equal(client.AllowedOAuthFlowsUserPoolClient, true);
  assert.deepEqual(client.AllowedOAuthFlows, ['code']);
  assert.deepEqual(client.CallbackURLs, ['https://${AppHost}/auth/callback']);
});
