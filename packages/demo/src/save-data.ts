export type SaveData = {
  version: 1;
  gameId: string;
  world: { blockChanges: Record<string, number | null> };
  player: {
    position: [number, number, number];
    rotation: number;
    health: number;
    inventory: Record<string, number>;
  };
  mobs: Record<
    string,
    { position: [number, number, number]; rotation: number; health: number }
  >;
  variables: Record<string, unknown>;
  playTimeSeconds: number;
};

export function createInitialSaveData(
  gameId: string,
  player: { position: [number, number, number]; rotation: number },
  mobs: Array<{
    id: string;
    position: [number, number, number];
    rotation: number;
  }>,
): SaveData {
  return {
    version: 1,
    gameId,
    world: { blockChanges: {} },
    player: { ...player, health: 100, inventory: {} },
    mobs: Object.fromEntries(
      mobs.map((mob) => [mob.id, { ...mob, health: 100 }]),
    ),
    variables: {},
    playTimeSeconds: 0,
  };
}

export function isSaveData(value: unknown, gameId: string): value is SaveData {
  if (!value || typeof value !== "object") return false;
  const save = value as Partial<SaveData>;
  return (
    save.version === 1 &&
    save.gameId === gameId &&
    !!save.player &&
    Array.isArray(save.player.position) &&
    save.player.position.length === 3 &&
    typeof save.player.rotation === "number" &&
    !!save.world &&
    typeof save.world.blockChanges === "object" &&
    !!save.mobs &&
    typeof save.mobs === "object" &&
    !!save.variables &&
    typeof save.variables === "object" &&
    typeof save.playTimeSeconds === "number"
  );
}
