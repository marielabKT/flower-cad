import { projectToScreen, type Vec3 } from '../../domain/space';

/*
 * The phone's AR system (WebXR, backed by Google's ARCore on Android) tracks the room through
 * the camera and can say where in the room the middle of the screen is pointing. This file is
 * the only place that talks to it. The types below describe just the parts used here.
 */
interface XrPose {
  transform: { position: Vec3; inverse: { matrix: Float32Array } };
}
interface XrFrame {
  getHitTestResults(source: unknown): { getPose(space: unknown): XrPose | null }[];
  getViewerPose(space: unknown): { views: { projectionMatrix: Float32Array; transform: XrPose['transform'] }[] } | null;
}
interface XrSession {
  requestReferenceSpace(type: string): Promise<unknown>;
  requestHitTestSource(options: { space: unknown }): Promise<{ cancel(): void }>;
  updateRenderState(state: { baseLayer: unknown }): void;
  requestAnimationFrame(callback: (time: number, frame: XrFrame) => void): number;
  addEventListener(type: 'end', listener: () => void): void;
  end(): Promise<void>;
  renderState: { baseLayer?: { framebuffer: WebGLFramebuffer | null } };
}
interface XrSystem {
  isSessionSupported(mode: string): Promise<boolean>;
  requestSession(mode: string, options: object): Promise<XrSession>;
}

const xr = (): XrSystem | undefined => (navigator as unknown as { xr?: XrSystem }).xr;

/** Whether this phone and browser can measure with the camera. */
export async function isArSupported(): Promise<boolean> {
  try {
    return (await xr()?.isSessionSupported('immersive-ar')) === true;
  } catch {
    return false;
  }
}

export interface ArFrame {
  /** The spot in the room that the middle of the screen is pointing at, if a surface was found there. */
  hit: Vec3 | null;
  /** Where a spot in the room appears on screen, as fractions of its width and height. */
  toScreen: (point: Vec3) => { x: number; y: number } | null;
}

/**
 * Starts the camera in AR. `overlay` is the element shown on top of the camera picture.
 * `onFrame` is called many times a second. Must be called from a tap, or the browser refuses.
 * Returns a function that stops it.
 */
export async function startArRuler(
  overlay: HTMLElement,
  onFrame: (frame: ArFrame) => void,
  onEnd: () => void,
): Promise<() => void> {
  const system = xr();
  if (!system) throw new Error('unsupported');

  // The AR system needs a drawing surface even though nothing is drawn on it: the dots and the
  // line are ordinary page elements placed over the camera picture.
  const gl = document.createElement('canvas').getContext('webgl', { xrCompatible: true });
  const Layer = (window as unknown as { XRWebGLLayer?: new (session: XrSession, gl: WebGLRenderingContext) => unknown })
    .XRWebGLLayer;
  if (!gl || !Layer) throw new Error('unsupported');

  const session = await system.requestSession('immersive-ar', {
    requiredFeatures: ['hit-test', 'dom-overlay'],
    domOverlay: { root: overlay },
  });
  let running = true;
  session.addEventListener('end', () => {
    running = false;
    onEnd();
  });

  try {
    session.updateRenderState({ baseLayer: new Layer(session, gl) });
    const room = await session.requestReferenceSpace('local');
    const viewer = await session.requestReferenceSpace('viewer');
    const hitSource = await session.requestHitTestSource({ space: viewer });

    const loop = (_time: number, frame: XrFrame) => {
      if (!running) return;
      session.requestAnimationFrame(loop);
      // Keep the drawing surface clear so the camera picture shows through.
      gl.bindFramebuffer(gl.FRAMEBUFFER, session.renderState.baseLayer?.framebuffer ?? null);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const hitPose = frame.getHitTestResults(hitSource)[0]?.getPose(room);
      const view = frame.getViewerPose(room)?.views[0];
      const position = hitPose?.transform.position;
      onFrame({
        hit: position ? { x: position.x, y: position.y, z: position.z } : null,
        toScreen: (point) =>
          view ? projectToScreen(point, view.transform.inverse.matrix, view.projectionMatrix) : null,
      });
    };
    session.requestAnimationFrame(loop);
  } catch (problem) {
    await session.end().catch(() => {});
    throw problem;
  }

  return () => {
    if (running) void session.end().catch(() => {});
  };
}
