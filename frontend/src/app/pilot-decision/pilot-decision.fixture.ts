import {
  testEnrollment,
  reviewSite,
  testReviewsContext,
} from '../pilot-reviews/pilot-reviews.fixture';
import { DecisionContext, PilotDecision } from './pilot-decision.models';

export const testDecisionContext = (): DecisionContext => ({
  site: { ...reviewSite },
  enrollment: testEnrollment(),
  checkedAt: '2026-11-30T12:00:00.000Z',
  period: { startDate: '2026-11-01', endDateExclusive: '2026-11-29', timeZone: 'UTC' },
  status: 'closed',
  decision: null,
});
export const testDecision = (status: 'draft' | 'confirmed' = 'draft'): PilotDecision => ({
  outcome: 'continue-pilot',
  rationale: 'Revisamos las mediciones disponibles.',
  nextAction: 'Acordar el siguiente alcance.',
  conditions: 'Sin condiciones adicionales acordadas.',
  offer: null,
  status,
  revision: status === 'draft' ? 1 : 2,
  period: testDecisionContext().period!,
  createdAt: '2026-11-30T12:00:00.000Z',
  updatedAt: '2026-11-30T12:00:00.000Z',
  ...(status === 'confirmed' ? { confirmedAt: '2026-11-30T12:00:00.000Z' } : {}),
});
export const closedReviewsContext = () => ({
  ...testReviewsContext(),
  checkedAt: '2026-11-30T12:00:00.000Z',
  weeks: testReviewsContext().weeks.map((w) => ({ ...w, status: 'closed' as const })),
});
