import { tilesOf, type Game } from './context.ts'

// Where a rope runs to from what is on it (an animal, a raft), in tiles: the player leading it, or the post of the
// fence it is tied to (`post`, if it is not 0). The other players are where they are drawn at `tick`.
export function ropeEnd(game: Game, leader: number, post: number, tick: number): { x: number; y: number } | undefined {
  if (post !== 0) {
    const fence = game.mirror.world.entity(post)
    return fence ? { x: fence.x + 0.5, y: fence.y + 0.5 } : undefined
  }
  if (leader === 0) return undefined
  if (leader === game.mirror.playerId) return tilesOf(game.local.position)
  const remote = game.remotes.positionOf(leader, tick)
  return remote ? tilesOf(remote) : undefined
}

// The fences with an animal or a raft tied to them (drawn with the rope wound round them; a right click unties it).
export function tiedFences(game: Game): Set<number> {
  const tied = new Set<number>()
  for (const info of game.animalTracks.info.values()) if (info.post) tied.add(info.post)
  for (const rope of game.raftTracks.ropes.values()) if (rope.post) tied.add(rope.post)
  return tied
}
