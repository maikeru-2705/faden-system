/** Status line of the workshop editors: a saved/failed message, with the server's list of problems if there is one. */
import { ApiError } from '../../lib/api.ts'

export type Notice = { text: string; problems?: string[]; good?: boolean } | null

/** Message for a failed request; validation errors of the server come with their problem list. */
export const errorNotice = (err: unknown): NonNullable<Notice> => ({
  text: (err as Error).message,
  problems: err instanceof ApiError ? err.problemList : undefined,
})

export function NoticeView({ notice }: { notice: Notice }) {
  if (!notice) return null
  return (
    <div className={notice.good ? 'hint' : 'warn'} role="status">
      {notice.text}
      {notice.problems?.length ? (
        <ul className="rules">
          {notice.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
