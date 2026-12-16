/** What the platform API (accounts and campaigns) sends to the browser; the server builds it, the browser reads it. */

export interface Account {
  id: string
  name: string
  isAdmin: boolean
}

export interface CampaignEntry {
  id: string
  name: string
  description: string
  role: 'gm' | 'player'
  archived: boolean
}

/** Who is logged in and where they play. */
export interface Session {
  account: Account
  campaigns: CampaignEntry[]
}

/** The template choice in "new campaign" (the request body; the server turns it into its own CampaignSeed). */
export type CampaignPreset = { preset: 'empty' } | { preset: 'starter' } | { preset: 'copy'; from: string }
