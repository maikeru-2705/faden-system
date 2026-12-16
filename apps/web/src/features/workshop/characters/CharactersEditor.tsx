/**
 * Characters view of the GM (E-122, E-135, E-136): all characters and enemy templates in one place, by the GM's categories.
 * Characters (heirs, companions, NPCs) and templates are stored in the database like their categories (E-141). The player characters are at the top (creation, approval, sheet).
 *
 * Layout: the list on the left, the entry in sections in the middle (tabs instead of one long page),
 * on the right a card with the result (stats, weapons, abilities). Abilities and combat arts are chosen as
 * small cards with search. The draft is validated while typing with the same rules as on save.
 * Heirs additionally have “In game”: the sheet in the running game (occupy slots, grant, revoke).
 */
import { useImages } from '../../../lib/gameContext.tsx'
import { useEffect, useRef, useState } from 'react'
import { CharacterSchema, EnemySchema, type Character, type Enemy, type Category } from '@faden/content'
import type { GameState } from '@faden/game'
import type { Me } from '../../../lib/api.ts'
import { PlayerCharacterView } from '../../characters/Characters.tsx'
import { Creation } from '../../characters/Creation.tsx'
import { api } from '../../../lib/api.ts'
import { content, contentFor, useContentVersion } from '../../../lib/content.ts'
import { useDirty } from '../../../lib/dirty.ts'
import { HeirSheet } from '../../characters/HeirSheet.tsx'
import { idFromName } from '../maps/mapTools.ts'
import { characterImageKey } from '@faden/shared'
import { Kind, Section, emptyCharacter, emptyEnemy, HEIR_SECTIONS, ENEMY_SECTIONS } from './model.ts'
import { EnemyPreview, HeirPreview } from './previews.tsx'
import { HeirForm } from './HeirForm.tsx'
import { EnemyForm } from './EnemyForm.tsx'
import { CharacterList } from './CharacterList.tsx'
import { SideList } from '../../../components/SideList.tsx'
import { EntryHeader, ValidationList } from './EntryHeader.tsx'
import { useDraftValidation } from './useDraftValidation.ts'
import { errorNotice, NoticeView, type Notice } from '../Notice.tsx'
import { Help } from '../../../components/Help.tsx'
import { EmptyState } from '../../../components/EmptyState.tsx'

export function CharactersEditor({ state: gameState, me, playerNames }: { state: GameState; me: Me; playerNames: Record<string, string> }) {
  const contentVersion = useContentVersion()
  const images = useImages()
  const [kind, setKind] = useState<Kind>('characters')
  /** Selected player character (instead of a content entry) or a new player character. */
  const [player, setPlayer] = useState<string | null>(null)
  const [newPlayer, setNewPlayer] = useState(false)
  const [id, setId] = useState<string | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [character, setCharacter] = useState<Character | null>(null)
  const [enemy, setEnemy] = useState<Enemy | null>(null)
  const [saved, setSaved] = useState('')
  const [message, setMessage] = useState<Notice>(null)
  const [currentSection, setCurrentSection] = useState<Section>('base')

  const current = player || newPlayer ? null : kind === 'characters' ? character : enemy
  const changed = isNew || (!!current && JSON.stringify(current) !== saved)
  useDirty(changed)

  // Load the entry; if only new content arrives (e.g. a category was saved), an unsaved draft is kept
  const loaded = useRef<string | null>(null)
  useEffect(() => {
    if (isNew) return
    const key = `${kind}:${id}`
    const x = id ? (kind === 'characters' ? content.characters.get(id) : content.enemies.get(id)) : undefined
    // Same entry, unchanged on the server, but a draft is open: leave it
    if (loaded.current === key && changed && JSON.stringify(x ?? null) === saved) return
    loaded.current = key
    const copy = x ? structuredClone(x) : null
    if (kind === 'characters') setCharacter(copy as Character | null)
    else setEnemy(copy as Enemy | null)
    setSaved(JSON.stringify(copy))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNew, kind, contentVersion])

  const problemList = useDraftValidation(kind, current, changed)

  const choose = (a: Kind, x: string) => {
    if (a !== kind) setCurrentSection('base')
    setKind(a)
    setPlayer(null)
    setNewPlayer(false)
    setIsNew(false)
    setId(x)
    setMessage(null)
  }
  const choosePlayer = (x: string | null) => {
    setPlayer(x)
    setNewPlayer(x === null)
    setIsNew(false)
    setMessage(null)
  }
  /** New in a category: empty template of the matching kind. */
  const create = (k: Category) => {
    const a: Kind = k.kind === 'character' ? 'characters' : 'enemies'
    setKind(a)
    setPlayer(null)
    setNewPlayer(false)
    if (a === 'characters') setCharacter(emptyCharacter(k))
    else setEnemy(emptyEnemy(k))
    setIsNew(true)
    setCurrentSection('base')
    setMessage({ text: `Neu in „${k.name}“ – Namen eingeben, anpassen und speichern.`, good: true })
  }
  const copyItem = () => {
    if (!current) return
    const copy = structuredClone(current) as Character & Enemy
    copy.id = ''
    copy.name = `${current.name} (Kopie)`
    if (kind === 'characters') setCharacter(copy)
    else setEnemy(copy)
    setIsNew(true)
    setCurrentSection('base')
    setMessage({ text: 'Kopie – Namen ändern und speichern.', good: true })
  }
  const save = async () => {
    if (!current) return
    if (!current.name.trim()) return setMessage({ text: 'Bitte einen Namen eingeben.' })
    const assigned = [...content.characters.keys(), ...content.enemies.keys()]
    const nid = isNew ? idFromName(current.name, assigned) : current.id
    const schema = kind === 'characters' ? CharacterSchema : EnemySchema
    const checked = schema.safeParse({ ...current, id: nid })
    if (!checked.success)
      return setMessage({ text: 'Die Eingaben passen noch nicht.', problems: checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) })
    try {
      await api.saveContent([{ kind, id: nid, data: checked.data }])
      setIsNew(false)
      setId(nid)
      setMessage({ text: `Gespeichert („${nid}“). Gilt ab der nächsten Begegnung.`, good: true })
    } catch (err) {
      setMessage(errorNotice(err))
    }
  }
  const discard = () => {
    if (isNew) {
      setIsNew(false)
      setMessage(null)
    } else if (kind === 'characters') setCharacter(JSON.parse(saved))
    else setEnemy(JSON.parse(saved))
  }
  const remove = async () => {
    if (!current) return
    try {
      await api.saveContent([{ kind, id: current.id, data: null }])
      setId(null)
      setMessage({ text: `„${current.name}“ gelöscht.`, good: true })
    } catch (err) {
      setMessage(errorNotice(err))
    }
  }

  const category = current ? content.categories.get(current.category) : undefined
  const sections =
    kind === 'characters'
      ? HEIR_SECTIONS.filter((a) => a.id !== 'game' || (!isNew && !!character && content.characters.has(character.id) && !gameState.characters[character.id]))
      : ENEMY_SECTIONS
  const shown: Section = sections.some((a) => a.id === currentSection) ? currentSection : 'base'

  return (
    <main className="characters-workshop">
      <SideList name="characters" label="Figurenliste">
        {(collapseButton) => (
          <CharacterList
            collapseButton={collapseButton}
            state={gameState}
            playerNames={playerNames}
            kind={kind}
            id={id}
            isNew={isNew}
            player={player}
            newPlayer={newPlayer}
            changed={changed}
            choose={choose}
            choosePlayer={choosePlayer}
            create={create}
            setMessage={setMessage}
          />
        )}
      </SideList>

      {player || newPlayer ? (
        <section className="characters-workshop-player">
          {newPlayer ? (
            <Creation done={(newId) => (newId ? choosePlayer(newId) : setNewPlayer(false))} />
          ) : gameState.characters[player!] ? (
            <PlayerCharacterView key={player} f={gameState.characters[player!]!} state={gameState} me={me} />
          ) : (
            <p className="hint panel">Diese Spielerfigur gibt es nicht mehr.</p>
          )}
        </section>
      ) : !current ? (
        <section className="panel characters-workshop-empty">
          <EmptyState icon="characters">
            Links eine Figur oder Gegnervorlage wählen, oder mit <strong>+</strong> neben einer Kategorie etwas Neues anlegen.{' '}
            <Help>
              <strong>Figuren</strong> ({content.terms.heir.many}, {content.terms.companion.many}, NSCs) sind einzelne Personen mit fester Stufe und Inventar.{' '}
              <strong>Gegnervorlagen</strong> wachsen mit der Stufe und können beliebig oft in Begegnungen stehen. Kategorien legst du unten mit „+ Kategorie“
              an; das Zahnrad ändert Name, Farbe und Reihenfolge.
            </Help>
          </EmptyState>
        </section>
      ) : (
        <>
          <section className="panel characters-workshop-form">
            <EntryHeader
              kind={kind}
              current={current}
              category={category}
              isNew={isNew}
              changed={changed}
              problemList={problemList}
              sections={sections}
              shown={shown}
              setCurrentSection={setCurrentSection}
              image={kind === 'characters' && character?.id ? images[characterImageKey(character.id)] : undefined}
              discard={discard}
              copyItem={copyItem}
              remove={remove}
              save={save}
            />
            <NoticeView notice={message} />
            <ValidationList kind={kind} problemList={problemList} setCurrentSection={setCurrentSection} />
            {kind === 'characters' && character && shown !== 'game' && <HeirForm f={character} setF={setCharacter} section={shown} go={setCurrentSection} />}
            {kind === 'characters' && character && shown === 'game' && (
              <div className="workshop-in-game">
                <Help align="start">
                  Der Bogen im laufenden Spiel: Hier belegst du Fähigkeiten und Techniken (im Lager), verleihst und entziehst. Änderungen gelten sofort, ohne
                  Speichern.
                  {changed && ' Ungespeicherte Änderungen oben gelten hier noch nicht.'}
                </Help>
                <HeirSheet
                  key={character.id}
                  c={contentFor(gameState)}
                  state={gameState}
                  id={character.id}
                  isGm
                  playing={false}
                  playerName={gameState.assignment[character.id] ? (playerNames[gameState.assignment[character.id]!] ?? 'ein Spieler') : null}
                  {...(images[characterImageKey(character.id)] ? { image: images[characterImageKey(character.id)] } : {})}
                />
              </div>
            )}
            {kind === 'enemies' && enemy && <EnemyForm g={enemy} setG={setEnemy} section={shown} state={gameState} />}
          </section>
          <aside className="panel characters-workshop-preview">
            {kind === 'characters' && character && (
              <HeirPreview f={{ ...character, id: character.id || '__neu' }} image={character.id ? images[characterImageKey(character.id)] : undefined} />
            )}
            {kind === 'enemies' && enemy && <EnemyPreview g={{ ...enemy, id: enemy.id || '__neu' }} />}
          </aside>
        </>
      )}
    </main>
  )
}
