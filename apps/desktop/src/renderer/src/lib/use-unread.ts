import { useQuery } from '@tanstack/react-query'
import { useAppStore } from '../store/app-store'

export function useUnreadCount(): number {
  const session = useAppStore((state) => state.session)
  const { data } = useQuery({
    queryKey: ['all-conversations'],
    queryFn: () => window.riftpilot.social.allConversations(),
    enabled: Boolean(session),
    refetchInterval: 30_000,
  })
  return (data ?? []).reduce((total, conversation) => total + conversation.unread, 0)
}
