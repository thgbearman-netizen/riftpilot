import { useQuery } from '@tanstack/react-query'

export function useChampionInsights(accountId: string | null | undefined, championId: string | null | undefined) {
  return useQuery({
    queryKey: ['champion-insights', accountId, championId],
    queryFn: () => window.riftpilot.riot.championInsights(accountId!, championId!),
    enabled: Boolean(accountId && championId),
    staleTime: 60_000,
  })
}
