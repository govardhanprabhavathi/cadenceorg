export interface PricingPlan {
  name: string
  title: string
  price: [number, number]
  note: [string, string]
  features: string[]
  action: string
  opens?: 'signin' | 'upgrade'
  pro?: boolean
}

export const PRICING_PLANS: PricingPlan[] = [
  {
    name: 'Sandbox',
    title: 'Jump straight in',
    price: [0, 0],
    note: ['Instant access', 'Instant access'],
    features: [
      'No account needed',
      'Bring your own visuals',
      'Runs locally in WebGL',
      'Saved in your browser',
      '720p MP4 renders, 10 a month',
    ],
    action: 'Launch cadence',
  },
  {
    name: 'Starter',
    title: 'Sync everywhere',
    price: [0, 0],
    note: ['Free workspace', 'Free workspace'],
    features: [
      'Synced cloud scenes',
      'Cross-device handoff',
      '1 GB asset storage',
      '720p MP4 renders, 10 a month',
    ],
    action: 'Create free account',
    opens: 'signin',
  },
  {
    name: 'Studio Pro',
    title: 'Unlock full output',
    price: [15, 10],
    note: ['Billed monthly', '$120 billed yearly'],
    features: [
      '50 GB asset storage',
      'Unlimited renders',
      'Up to 4K, MP4 and WebM',
      'AI agent bridge (MCP)',
    ],
    action: 'Go Studio Pro',
    opens: 'upgrade',
    pro: true,
  },
]
