import Phaser from 'phaser';

/**
 * Resolves true once the scene runs: at once, or when a pause of it ends. False when it has shut
 * down (the player left). A reward of an ad waits here instead of being dropped on a paused scene
 * (Р6a).
 */
export function untilSceneRuns(scene: Phaser.Scene): Promise<boolean> {
  if (scene.sys.isActive()) return Promise.resolve(true);
  if (!scene.sys.isPaused()) return Promise.resolve(false);
  return new Promise((resolve) => {
    const settle = (running: boolean): void => {
      scene.events.off(Phaser.Scenes.Events.RESUME, onResume);
      scene.events.off(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
      resolve(running);
    };
    const onResume = (): void => settle(true);
    const onShutdown = (): void => settle(false);
    scene.events.once(Phaser.Scenes.Events.RESUME, onResume);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
  });
}
