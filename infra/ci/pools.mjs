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

// Only the administrator bootstrap inspects existing stacks. Keep the original
// deletion permissions in place until every environment has released its resources.
export function checkMigration(aws, { account, region = 'us-east-1' }) {
  discoverUserPools(aws, { account, region });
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
}
