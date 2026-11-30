import { Site } from '../maintenance/maintenance.models';
import { PilotEnrollment } from '../pilot/pilot.models';
import { ReviewPeriod } from '../pilot-reviews/pilot-reviews.models';

export const outcomes = [
  'continue-pilot',
  'build-capability',
  'extend-evaluation',
  'stop',
] as const;
export const currencies = ['MXN', 'USD', 'EUR'] as const;
export const cadences = ['monthly', 'annual', 'one-time'] as const;
export const responses = ['pending', 'interested', 'declined', 'changes-requested'] as const;
export type DecisionOutcome = (typeof outcomes)[number];
export interface DecisionOffer {
  version: string;
  availableScope: string;
  unit: string;
  amountMinor: number | null;
  currency: (typeof currencies)[number] | null;
  cadence: (typeof cadences)[number] | null;
  terms: string;
  response: (typeof responses)[number] | null;
  decisionMakerRole: string;
}
export interface DecisionDraft {
  outcome: DecisionOutcome | null;
  rationale: string;
  nextAction: string;
  conditions: string;
  offer: DecisionOffer | null;
}
export interface PilotDecision extends DecisionDraft {
  status: 'draft' | 'confirmed';
  revision: number;
  period: ReviewPeriod;
  createdAt: string;
  updatedAt: string;
  confirmedAt?: string;
}
export interface DecisionContext {
  site: Site;
  enrollment: PilotEnrollment | null;
  checkedAt: string;
  period: ReviewPeriod | null;
  status: 'not-enrolled' | 'future' | 'open' | 'closed';
  decision: PilotDecision | null;
}
export interface DecisionFormModel {
  outcome: DecisionOutcome | '';
  rationale: string;
  nextAction: string;
  conditions: string;
  offerIncluded: boolean;
  offerVersion: string;
  availableScope: string;
  unit: string;
  amount: string;
  currency: (typeof currencies)[number] | '';
  cadence: (typeof cadences)[number] | '';
  terms: string;
  response: (typeof responses)[number] | '';
  decisionMakerRole: string;
}
export const emptyDecisionModel = (): DecisionFormModel => ({
  outcome: '',
  rationale: '',
  nextAction: '',
  conditions: '',
  offerIncluded: false,
  offerVersion: '',
  availableScope: '',
  unit: '',
  amount: '',
  currency: '',
  cadence: '',
  terms: '',
  response: '',
  decisionMakerRole: '',
});
export function decisionPayload(model: DecisionFormModel): DecisionDraft {
  const amount = model.amount.trim();
  const [whole, fraction = ''] = amount.split('.');
  return {
    outcome: model.outcome || null,
    rationale: model.rationale.trim(),
    nextAction: model.nextAction.trim(),
    conditions: model.conditions.trim(),
    offer: model.offerIncluded
      ? {
          version: model.offerVersion.trim(),
          availableScope: model.availableScope.trim(),
          unit: model.unit.trim(),
          amountMinor: amount === '' ? null : Number(whole) * 100 + Number(fraction.padEnd(2, '0')),
          currency: model.currency || null,
          cadence: model.cadence || null,
          terms: model.terms.trim(),
          response: model.response || null,
          decisionMakerRole: model.decisionMakerRole.trim(),
        }
      : null,
  };
}
export function decisionFormModel(record: DecisionDraft): DecisionFormModel {
  const offer = record.offer;
  return {
    outcome: record.outcome || '',
    rationale: record.rationale,
    nextAction: record.nextAction,
    conditions: record.conditions,
    offerIncluded: offer !== null,
    offerVersion: offer?.version || '',
    availableScope: offer?.availableScope || '',
    unit: offer?.unit || '',
    amount:
      offer?.amountMinor === null || offer?.amountMinor === undefined
        ? ''
        : (offer.amountMinor / 100).toFixed(2),
    currency: offer?.currency || '',
    cadence: offer?.cadence || '',
    terms: offer?.terms || '',
    response: offer?.response || '',
    decisionMakerRole: offer?.decisionMakerRole || '',
  };
}
export function decisionIssues(model: DecisionFormModel, complete = false): string[] {
  const issues: string[] = [];
  const text = (value: string, label: string, max: number) => {
    if (complete && !value.trim()) issues.push('Completa ' + label + '.');
    if (value.trim().length > max) issues.push(label + ': máximo ' + max + ' caracteres.');
  };
  if (complete && !model.outcome) issues.push('Elige una decisión para el piloto.');
  for (const [key, label] of [
    ['rationale', 'los motivos'],
    ['nextAction', 'el siguiente paso'],
    ['conditions', 'las condiciones'],
  ] as const)
    text(model[key], label, 1000);
  if (model.offerIncluded) {
    for (const [key, label, max] of [
      ['offerVersion', 'la versión de la oferta', 120],
      ['availableScope', 'el alcance disponible', 1000],
      ['unit', 'la unidad de cobro propuesta', 120],
      ['terms', 'las condiciones de la oferta', 1000],
      ['decisionMakerRole', 'el rol decisor', 120],
    ] as const)
      text(model[key], label, max);
    const amount = model.amount.trim();
    if (complete && amount === '') issues.push('Completa el importe de la oferta.');
    if (
      amount !== '' &&
      (!/^\d+(?:\.\d{1,2})?$/.test(amount) ||
        !Number.isFinite(Number(amount)) ||
        Number(amount) > 100000000)
    )
      issues.push('Importe: usa entre 0 y 100000000, con hasta dos decimales.');
    if (complete && !model.currency) issues.push('Elige la moneda de la oferta.');
    if (complete && !model.cadence) issues.push('Elige la periodicidad de la oferta.');
    if (complete && !model.response)
      issues.push('Indica la respuesta a la oferta, incluso si está pendiente.');
  }
  return issues;
}
