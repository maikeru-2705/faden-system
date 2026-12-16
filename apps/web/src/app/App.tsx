/**
 * Entry point and the few addresses of the app:
 *   /                     setup (no account yet), login or the lobby
 *   /c/<campaign>         the game of a campaign; /c/<campaign>/<view>/<sub> is a view inside it (lib/router.ts)
 *   /join/<token>         joining through an invitation (also /invite/ and /einladung/ from older links)
 *   /signup/<token>       a new account through an admin sign-up link
 */
import { useEffect, useState } from 'react'
import { TouchHints } from '../components/TouchHints.tsx'
import { enterCampaign, platform, type Session } from '../lib/api.ts'
import { parseCampaignPath } from '../lib/router.ts'
import { CampaignShell } from './CampaignShell.tsx'
import { useGame } from '../lib/useGame.ts'
import { JoinPage, LoginPage, SetupPage, SignupPage } from '../features/platform/AuthPages.tsx'
import { Lobby } from '../features/platform/Lobby.tsx'

type Route = { page: 'home' } | { page: 'campaign'; id: string } | { page: 'join'; token: string } | { page: 'signup'; token: string }

const TOKEN = '([A-Za-z0-9_-]{20,100})'
function route(path: string): Route {
  const join = path.match(new RegExp(`^/(?:join|invite|einladung)/${TOKEN}$`))?.[1]
  if (join) return { page: 'join', token: join }
  const signup = path.match(new RegExp(`^/signup/${TOKEN}$`))?.[1]
  if (signup) return { page: 'signup', token: signup }
  const campaign = parseCampaignPath(path)
  if (campaign) return { page: 'campaign', id: campaign.id }
  return { page: 'home' }
}

/** Where to go after logging in (only paths of this app). */
const nextPath = () => {
  const next = new URLSearchParams(location.search).get('next')
  return next && /^\/[A-Za-z0-9/_-]*$/.test(next) ? next : '/'
}

interface Loaded {
  setupNeeded: boolean
  starter: boolean
  session: Session | null
}

export function App() {
  return (
    <>
      <AppPages />
      <TouchHints />
    </>
  )
}

function AppPages() {
  const [here] = useState(() => route(location.pathname))
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([platform.status(), platform.session()])
      .then(([status, session]) => setLoaded({ ...status, session }))
      .catch((err: Error) => setError(err.message))
  }, [])

  if (error) return <div className="center warn">Server nicht erreichbar: {error}</div>
  if (!loaded) return <div className="center">Lade …</div>
  if (loaded.setupNeeded) return <SetupPage />
  if (here.page === 'join') return <JoinPage token={here.token} session={loaded.session} />
  if (here.page === 'signup') return <SignupPage token={here.token} />
  if (!loaded.session) return <LoginPage next={here.page === 'campaign' ? location.pathname : nextPath()} />
  if (here.page === 'campaign') {
    const campaign = loaded.session.campaigns.find((c) => c.id === here.id)
    if (!campaign) return <Lobby session={loaded.session} starter={loaded.starter} notice="Diese Kampagne gibt es nicht, oder du gehörst nicht dazu." />
    enterCampaign(campaign.id, campaign.name)
    return <GamePage />
  }
  return <Lobby session={loaded.session} starter={loaded.starter} />
}

function GamePage() {
  const game = useGame()
  // Only once the server has sent the state including the log: otherwise the UI would take the whole
  // log for "just happened" and play all old fights as scenes.
  if (!game.me) return <div className="center">Verbinde …</div>
  return <CampaignShell game={game} />
}
