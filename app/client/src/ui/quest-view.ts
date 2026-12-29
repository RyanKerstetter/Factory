import { getItem, goalCount, isQuestNext, openAreas, QUEST_AREAS, type Inventory, type Quest, type QuestArea, type QuestGoal } from '@factory/shared'
import { button, element } from './dom.ts'
import { dragToPan } from './drag-pan.ts'
import { itemImage } from './icons.ts'

// The quests (L), on a card like the map's: at its left the areas they are in (see quests.ts), each by its boss, one that
// is not open yet faint and not to be picked; and beside them the tree of the area picked. Each quest is a slot with its
// item's picture, with lines from those that lead to it: ticked once it is done, and faint until those that lead to it
// are. Clicking one opens a panel beside the card: what it asks for, and how much of that the player has. The tree opens
// at the one done last, and dragging with the left button looks around, as far as you like (a double click, or opening
// it again, brings it back).

// From one quest to the next (CSS pixels), and from the top of the card to the one it opens at (or from its bottom to
// the lowest).
const STEP = 96
const TOP = 64
const SVG = 'http://www.w3.org/2000/svg'

// `done`: the quests done and the goals met, by key, in the order they were.
export type QuestFrame = { done: ReadonlySet<string>; inventory: Inventory }

export type QuestView = {
  // Shows them or puts them away (nothing, if they already are).
  show(shown: boolean): void
  update(frame: QuestFrame): void
}

// An area's button and its tree, made once each.
type AreaView = {
  area: QuestArea
  tab: HTMLButtonElement
  tree: HTMLElement
  lines: SVGElement
  nodes: ReadonlyArray<{ quest: Quest; node: HTMLElement }>
  links: ReadonlyArray<{ before: string; line: SVGElement }>
  // Where the tree opens with none of it done (the middle of its top row), and its lowest row.
  start: Quest['at']
  bottom: number
}

export function createQuestView(container: HTMLElement): QuestView {
  const views = QUEST_AREAS.map((area) =>
    areaView(
      area,
      () => pickArea(area),
      (quest) => pick(quest),
    ),
  )
  const sidebar = element('div', 'quest-areas', ...views.map(({ tab }) => tab))
  const viewport = element('div', 'quest-window', ...views.map(({ tree }) => tree))
  const card = element('div', 'map-card quest-card', sidebar, element('div', 'quest-bar'), viewport)
  const title = element('h2', 'panel-title')
  const goals = element('div', 'quest-goals')
  const panel = element(
    'section',
    'panel quest-panel',
    element(
      'header',
      'panel-header',
      title,
      button('panel-close', '×', () => pick(undefined)),
    ),
    goals,
  )
  const root = element('div', 'map-overlay', card, panel)
  root.hidden = true
  container.append(root)

  let open = false
  let last: QuestFrame | undefined
  // The area shown, and how many were open when the quests were last: they open at a new one.
  let area = views[0]
  let areasOpen = 0
  // The quest whose panel is open, and what of it the panel shows now.
  let picked: Quest | undefined
  let shown = ''

  // The tree is placed with the quest done last in the middle of its viewport, near the top, so what it leads to is under
  // it (further down, where the tree would end above its bottom), and then moved by how far it has been dragged.
  let from = area.start
  let pan = { x: 0, y: 0 }
  const place = (): void => {
    const x = viewport.clientWidth / 2 - from.x * STEP
    const y = Math.min(TOP, Math.max(TOP - from.y * STEP, viewport.clientHeight - TOP - area.bottom * STEP))
    area.tree.style.transform = `translate(${Math.round(x + pan.x)}px, ${Math.round(y + pan.y)}px)`
  }
  const bringBack = (): void => {
    // (Goals met are kept among the quests done, and quests of other areas: passed over.)
    const latest = [...(last?.done ?? [])].reverse().flatMap((key) => area.area.quests.filter((quest) => quest.key === key))[0]
    from = latest?.at ?? area.start
    pan = { x: 0, y: 0 }
    place()
  }
  dragToPan(viewport, (dx, dy) => {
    pan = { x: pan.x + dx, y: pan.y + dy }
    place()
  })
  viewport.addEventListener('dblclick', (event) => {
    if (event.target instanceof Element && event.target.closest('.quest-node')) return
    bringBack()
  })

  const isOpen = (one: QuestArea): boolean => openAreas(QUEST_AREAS, last?.done ?? new Set()).includes(one)
  const pickArea = (one: QuestArea): void => {
    if (!isOpen(one)) return
    area = views.find((view) => view.area === one)!
    picked = undefined
    bringBack()
    draw()
  }

  const pick = (quest: Quest | undefined): void => {
    picked = quest
    draw()
  }

  const draw = (): void => {
    if (!last) return
    const { done, inventory } = last
    place()
    for (const view of views) {
      const locked = !isOpen(view.area)
      view.tree.hidden = view !== area
      view.tab.classList.toggle('is-ahead', locked)
      view.tab.setAttribute('aria-disabled', String(locked))
      view.tab.firstElementChild!.classList.toggle('is-selected', view === area)
      if (locked) view.tab.dataset.tip = `Locked until: ${lastBefore(view.area).name}`
      else delete view.tab.dataset.tip
    }
    for (const { quest, node } of area.nodes) {
      node.classList.toggle('is-done', done.has(quest.key))
      node.classList.toggle('is-ahead', !done.has(quest.key) && !isQuestNext(quest, done))
      node.classList.toggle('is-selected', quest === picked)
    }
    for (const { before, line } of area.links) {
      const lit = done.has(before)
      if (lit === line.classList.contains('is-done')) continue
      line.classList.toggle('is-done', lit)
      // Over the others, where they run together.
      if (lit) area.lines.append(line)
    }
    panel.hidden = picked === undefined
    if (!picked) return
    const isDone = done.has(picked.key)
    const amounts = picked.goals.map((goal) => (isDone || done.has(goal.key) ? 'Done' : `${Math.min(goal.count, goalCount(goal, inventory))} / ${goal.count}`))
    const showing = JSON.stringify([picked.key, amounts])
    if (showing === shown) return
    shown = showing
    const { name, icon } = picked
    title.textContent = name
    goals.replaceChildren(
      ...picked.goals.map(({ verb, match, count }, index) =>
        element(
          'div',
          'quest-goal',
          // (Any item with a tag: the quest's own picture, which is of one.)
          itemImage('slot-icon', typeof match === 'number' ? match : icon),
          element('div', '', `${verb} ${count} × ${goalName(match)}`, element('div', 'quest-goal-amount', amounts[index])),
        ),
      ),
    )
  }

  return {
    show(isShown) {
      if (isShown === open) return
      open = isShown
      root.hidden = !open
      picked = undefined
      if (!open) return
      const areas = openAreas(QUEST_AREAS, last?.done ?? new Set())
      if (areas.length !== areasOpen) area = views[areas.length - 1]
      areasOpen = areas.length
      bringBack()
      draw()
    },
    update(frame) {
      last = frame
      if (open) draw()
    },
  }
}

function areaView(area: QuestArea, onPick: () => void, onQuest: (quest: Quest) => void): AreaView {
  const { quests } = area
  const lines = document.createElementNS(SVG, 'svg')
  lines.classList.add('quest-lines')
  const nodes = quests.map((quest) => {
    const node = button('slot quest-node', '', () => onQuest(quest))
    node.append(itemImage('slot-icon', quest.icon))
    node.dataset.tip = quest.name
    node.style.left = `${quest.at.x * STEP}px`
    node.style.top = `${quest.at.y * STEP}px`
    return { quest, node }
  })
  // A line for each quest that leads to another, down to half a step above the one it leads to, across, and down to it
  // (straight there, if it is not above it). With another quest in the way down, it goes across half a step under the
  // one it starts from.
  const links = quests.flatMap((quest) =>
    quest.after.map((before) => {
      const { x, y } = quests.find(({ key }) => key === before)!.at
      const line = document.createElementNS(SVG, 'path')
      const inTheWay = quests.some(({ at }) => at.x === x && at.y > y && at.y < quest.at.y)
      const turn = inTheWay ? y + 0.5 : quest.at.y - 0.5
      const across = quest.at.y > y ? `V ${turn * STEP} H ${quest.at.x * STEP}` : ''
      line.setAttribute('d', `M ${x * STEP} ${y * STEP} ${across} L ${quest.at.x * STEP} ${quest.at.y * STEP}`)
      return { before, line }
    }),
  )
  lines.append(...links.map(({ line }) => line))
  const tree = element('div', 'quest-tree', lines, ...nodes.map(({ node }) => node))
  const tab = button('quest-area', '', onPick)
  tab.append(element('span', 'slot', itemImage('slot-icon', area.icon)), element('span', 'quest-area-name', area.name))
  const rows = quests.map(({ at }) => at.y)
  const [top, bottom] = [Math.min(...rows), Math.max(...rows)]
  const topRow = quests.filter(({ at }) => at.y === top).map(({ at }) => at.x)
  return { area, tab, tree, lines, nodes, links, start: { x: (Math.min(...topRow) + Math.max(...topRow)) / 2, y: top }, bottom }
}

// The quest an area opens with: the last of the area before it.
function lastBefore(area: QuestArea): Quest {
  const { quests, last } = QUEST_AREAS[QUEST_AREAS.indexOf(area) - 1]
  return quests.find(({ key }) => key === last)!
}

// What a goal asks for, by name: an item, or any with a tag.
function goalName(match: QuestGoal['match']): string {
  return typeof match === 'number' ? getItem(match).name : `Any ${match.slice(1)}`
}
