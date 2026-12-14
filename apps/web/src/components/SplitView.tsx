/** List on the left, the selected entry on the right: the layout of the list-style workshop editors. */
import type { ReactNode } from 'react'

export function SplitView({ list, children, aside }: { list: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <main className={`split-view${aside ? ' with-aside' : ''}`}>
      <section className="panel split-list">{list}</section>
      <div className="split-detail">{children}</div>
      {aside && <aside className="panel split-aside">{aside}</aside>}
    </main>
  )
}
