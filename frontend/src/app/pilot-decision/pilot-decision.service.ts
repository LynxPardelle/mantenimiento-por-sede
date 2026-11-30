import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DecisionContext, DecisionDraft, PilotDecision } from './pilot-decision.models';
import { decisionContextResponse, pilotDecisionResponse } from './pilot-decision.response';

@Injectable({ providedIn: 'root' })
export class PilotDecisionService {
  private readonly http = inject(HttpClient);
  private readonly options = { timeout: 10000, transferCache: false as const };
  private path(site: string) {
    return '/api/v1/sites/' + encodeURIComponent(site) + '/pilot/decision';
  }
  async context(site: string): Promise<DecisionContext> {
    return decisionContextResponse(
      await firstValueFrom(this.http.get<unknown>(this.path(site), this.options)),
      site,
    );
  }
  async save(site: string, expectedRevision: number, input: DecisionDraft): Promise<PilotDecision> {
    return pilotDecisionResponse(
      await firstValueFrom(
        this.http.put<unknown>(this.path(site), { expectedRevision, ...input }, this.options),
      ),
    );
  }
  async confirm(site: string, expectedRevision: number): Promise<PilotDecision> {
    return pilotDecisionResponse(
      await firstValueFrom(
        this.http.post<unknown>(
          this.path(site) + '/confirmation',
          { expectedRevision, attested: true },
          this.options,
        ),
      ),
    );
  }
}
