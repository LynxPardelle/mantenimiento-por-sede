import { pilotEnrollmentResponse } from '../pilot/pilot.response';
import { ReviewPeriod } from '../pilot-reviews/pilot-reviews.models';
import {
  cadences,
  currencies,
  DecisionContext,
  outcomes,
  PilotDecision,
  responses,
} from './pilot-decision.models';

const unavailable = (): never => {
  throw new Error('pilot_decision_response_unavailable');
};
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const keys = (v: Record<string, unknown>, required: string[], optional: string[] = []) =>
  required.every((k) => Object.hasOwn(v, k)) &&
  Object.keys(v).every((k) => required.includes(k) || optional.includes(k));
const instant = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));
const date = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  v >= '2000-01-01' &&
  Number.isFinite(Date.parse(v + 'T00:00:00Z')) &&
  new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const addDays = (v: string, n: number) =>
  new Date(Date.parse(v + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const zone = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^[A-Za-z][A-Za-z0-9._+-]*(?:\/[A-Za-z0-9._+-]+)*$/.test(v))
    return false;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: v }).format(new Date());
    return true;
  } catch {
    return false;
  }
};
const localDate = (v: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(v));
const text = (v: unknown, max: number, complete: boolean) =>
  typeof v === 'string' && v.length <= max && (!complete || !!v.trim());
const choice = (v: unknown, allowed: readonly string[], complete: boolean) =>
  v === null ? !complete : typeof v === 'string' && allowed.includes(v);
function periodResponse(v: unknown): ReviewPeriod {
  if (
    !object(v) ||
    !keys(v, ['startDate', 'endDateExclusive', 'timeZone']) ||
    !date(v['startDate']) ||
    !date(v['endDateExclusive']) ||
    !zone(v['timeZone']) ||
    addDays(v['startDate'], 28) !== v['endDateExclusive']
  )
    return unavailable();
  return v as unknown as ReviewPeriod;
}
export function pilotDecisionResponse(v: unknown): PilotDecision {
  if (
    !object(v) ||
    !keys(
      v,
      [
        'outcome',
        'rationale',
        'nextAction',
        'conditions',
        'offer',
        'status',
        'revision',
        'period',
        'createdAt',
        'updatedAt',
      ],
      ['confirmedAt'],
    ) ||
    !['draft', 'confirmed'].includes(String(v['status'])) ||
    !Number.isSafeInteger(v['revision']) ||
    Number(v['revision']) < 1 ||
    !instant(v['createdAt']) ||
    !instant(v['updatedAt']) ||
    Date.parse(v['updatedAt']) < Date.parse(v['createdAt'])
  )
    return unavailable();
  const complete = v['status'] === 'confirmed',
    period = periodResponse(v['period']);
  if (
    !choice(v['outcome'], outcomes, complete) ||
    ['rationale', 'nextAction', 'conditions'].some((k) => !text(v[k], 1000, complete))
  )
    return unavailable();
  const offer = v['offer'];
  if (offer !== null) {
    if (
      !object(offer) ||
      !keys(offer, [
        'version',
        'availableScope',
        'unit',
        'amountMinor',
        'currency',
        'cadence',
        'terms',
        'response',
        'decisionMakerRole',
      ])
    )
      return unavailable();
    if (
      ['version', 'unit', 'decisionMakerRole'].some((k) => !text(offer[k], 120, complete)) ||
      ['availableScope', 'terms'].some((k) => !text(offer[k], 1000, complete))
    )
      return unavailable();
    const amount = offer['amountMinor'];
    if (
      !(amount === null
        ? !complete
        : typeof amount === 'number' &&
          Number.isSafeInteger(amount) &&
          amount >= 0 &&
          amount <= 10000000000) ||
      !choice(offer['currency'], currencies, complete) ||
      !choice(offer['cadence'], cadences, complete) ||
      !choice(offer['response'], responses, complete)
    )
      return unavailable();
  }
  if (complete) {
    if (
      !instant(v['confirmedAt']) ||
      localDate(v['confirmedAt'], period.timeZone) < period.endDateExclusive ||
      Date.parse(v['confirmedAt']) > Date.parse(v['updatedAt']) ||
      Date.parse(v['confirmedAt']) < Date.parse(v['createdAt'])
    )
      return unavailable();
  } else if (Object.hasOwn(v, 'confirmedAt')) return unavailable();
  return v as unknown as PilotDecision;
}
export function decisionContextResponse(v: unknown, expectedSite: string): DecisionContext {
  if (
    !object(v) ||
    !keys(v, ['site', 'enrollment', 'checkedAt', 'period', 'status', 'decision']) ||
    !object(v['site']) ||
    !instant(v['checkedAt'])
  )
    return unavailable();
  const site = v['site'];
  if (
    !keys(site, ['id', 'name', 'timeZone', 'role']) ||
    site['id'] !== expectedSite ||
    site['role'] !== 'coordinator' ||
    !text(site['name'], 500, true) ||
    !zone(site['timeZone'])
  )
    return unavailable();
  let enrollment;
  try {
    enrollment = v['enrollment'] === null ? null : pilotEnrollmentResponse(v['enrollment']);
  } catch {
    return unavailable();
  }
  if (enrollment?.status !== 'enrolled') {
    if (v['status'] !== 'not-enrolled' || v['period'] !== null || v['decision'] !== null)
      return unavailable();
  } else {
    const period = periodResponse(v['period']);
    const enrollmentZone = object(v['enrollment'])
      ? (v['enrollment']['timeZone'] ?? site['timeZone'])
      : site['timeZone'];
    const today = localDate(v['checkedAt'], period.timeZone);
    if (
      period.startDate !== enrollment.startDate ||
      period.timeZone !== enrollmentZone ||
      v['status'] !==
        (today < period.startDate ? 'future' : today < period.endDateExclusive ? 'open' : 'closed')
    )
      return unavailable();
    if (v['decision'] !== null) {
      const decision = pilotDecisionResponse(v['decision']);
      if (
        decision.period.startDate !== period.startDate ||
        decision.period.endDateExclusive !== period.endDateExclusive ||
        decision.period.timeZone !== period.timeZone ||
        (decision.status === 'confirmed' && v['status'] !== 'closed')
      )
        return unavailable();
    }
  }
  return v as unknown as DecisionContext;
}
