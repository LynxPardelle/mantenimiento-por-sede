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
