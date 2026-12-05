/// <reference types="vite/client" />

import type { RiftPilotApi } from '@shared/api'

declare global {
  interface Window {
    riftpilot: RiftPilotApi
  }
}

export {}
