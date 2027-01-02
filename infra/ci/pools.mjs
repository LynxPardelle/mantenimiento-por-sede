// Only the administrator bootstrap discovers IDs; deployment roles cannot widen their scope.
export function discoverUserPools(aws, { account, region = 'us-east-1' }) {
  const pools = {};
  for (const environment of ['development', 'testing', 'production']) {
    let resource;
    try {
      resource = aws(['cloudformation', 'describe-stack-resource', '--stack-name', `sedepulso-${environment}-platform`, '--logical-resource-id', 'UserPool', '--region', region]).StackResourceDetail;
    } catch (error) {
      if (/\bdoes not exist\b/.test(error.message)) continue;
      throw error;
    }
    const poolId = resource?.PhysicalResourceId;
    if (!new RegExp(`^${region}_[A-Za-z0-9]+$`).test(poolId || '')) throw new Error(`UserPool inválido en ${environment}.`);
    const arn = `arn:aws:cognito-idp:${region}:${account}:userpool/${poolId}`;
    const { UserPool } = aws(['cognito-idp', 'describe-user-pool', '--user-pool-id', poolId, '--region', region]);
    if (UserPool?.Arn !== arn || UserPool.UserPoolTags?.Product !== 'sedepulso' || UserPool.UserPoolTags?.Environment !== environment) throw new Error(`El UserPool de ${environment} no tiene el ARN y etiquetas esperados; se detuvo la actualización del stack compartido.`);
    pools[environment] = arn;
  }
  return pools;
}

export function isRoutingArn(arn, account, region) {
  return new RegExp(`^arn:aws:wafv2:${region}:${account}:regional/webacl/sedepulso-signup-routing/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$`).test(arn);
}

// Only the administrator bootstrap inspects existing stacks across environments. Keep the original
// deletion permissions in place until every environment has released its resources.
export function checkMigration(aws, { account, region = 'us-east-1' }) {
  const pools = Object.values(discoverUserPools(aws, { account, region }));
  if (new Set(pools).size !== pools.length) throw new Error('Cada ambiente debe tener su propio UserPool.');
  for (const env of ['development', 'testing', 'production']) {
    for (const service of ['platform', 'assets', 'inspections', 'pilot', 'frontend']) {
      const stack = `sedepulso-${env}-${service}`;
      let resources;
      try {
        resources = aws(['cloudformation', 'list-stack-resources', '--stack-name', stack, '--region', region]);
      } catch (error) {
        if (/\bdoes not exist\b/.test(error.message)) continue;
        throw error;
      }
      if (!Array.isArray(resources?.StackResourceSummaries) || resources.NextToken) throw new Error(`Inventario incompleto de ${stack}.`);
      if (resources.StackResourceSummaries.some(({ ResourceType }) =>
        ['AWS::WAFv2::WebACLAssociation', 'AWS::CloudWatch::Alarm'].includes(ResourceType))) {
        throw new Error(`Migra primero ${stack} antes de retirar la ACL y los permisos compartidos.`);
      }
    }
  }

  // Check the live ACL as well: an association made outside CloudFormation
  // would otherwise let us retire permissions while another resource still uses it.
  let shared;
  try {
    shared = aws(['cloudformation', 'describe-stacks', '--stack-name', 'sedepulso-ci-oidc', '--region', region]).Stacks[0];
  } catch (error) {
    if (/\bdoes not exist\b/.test(error.message)) return;
    throw error;
  }
  if (!Array.isArray(shared?.Outputs)) throw new Error('Inventario incompleto de sedepulso-ci-oidc.');
  const output = shared.Outputs.find(({ OutputKey }) => OutputKey === 'SignupWebAclArn');
  if (!output) return;
  if (!isRoutingArn(output.OutputValue, account, region)) throw new Error('ACL de registro inesperada.');
  const classes = [
    'COGNITO_USER_POOL', 'APPLICATION_LOAD_BALANCER', 'API_GATEWAY', 'APPSYNC',
    'APP_RUNNER_SERVICE', 'VERIFIED_ACCESS_INSTANCE', 'AMPLIFY', 'AGENTCORE_GATEWAY',
  ];
  for (const type of classes) {
    const linked = aws(['wafv2', 'list-resources-for-web-acl', '--web-acl-arn', output.OutputValue, '--resource-type', type, '--region', region]);
    if (!Array.isArray(linked?.ResourceArns) || linked.NextToken || linked.ResourceArns.length) {
      throw new Error(`No se ha confirmado que la ACL de registro esté libre de asociaciones de ${type}.`);
    }
  }
}
