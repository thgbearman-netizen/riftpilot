import type { AnalystReport } from '@riftpilot/shared'
import { answerAnalystQuestion, buildAnalystReport } from '@riftpilot/shared'
import type { RiotService } from '../riot/service.ts'
import { badRequest } from '../../lib/errors.ts'

export class AnalysisService {
  constructor(private readonly riot: RiotService) {}

  async report(userId: string, accountId: string, style: 'concise' | 'detailed' = 'detailed'): Promise<AnalystReport> {
    const { matches } = await this.riot.matches(userId, accountId, 10, 0)
    return buildAnalystReport(matches, style)
  }

  async ask(userId: string, accountId: string, question: string): Promise<{ answer: string }> {
    const trimmed = question.trim()
    if (!trimmed || trimmed.length > 500) throw badRequest('Ask a focused question up to 500 characters.')
    const { matches } = await this.riot.matches(userId, accountId, 10, 0)
    return { answer: answerAnalystQuestion(trimmed, matches) }
  }
}
