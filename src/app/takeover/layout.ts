/** Where a live picture lies on the page's stage: fitted, zoomed with two fingers, or moved out of a phone's keyboard's way. */

export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
/** The picture's scale on the stage, and where its top left corner is. */
export type View = { scale: number; x: number; y: number };

export const MAX_ZOOM = 4;
/** How far from the stage's edges the point in use stays. */
const MARGIN = 32;

/** The scale at which the whole picture fits the stage. */
export const fitScale = (full: Size, picture: Size) => Math.min(full.width / picture.width, full.height / picture.height);

/** The whole picture in the middle. `full` is the stage without a phone's keyboard, `focus` the point last tapped. */
export function fittedView(stage: Size, full: Size, picture: Size, focus: Point | null): View {
  const scale = fitScale(full, picture);
  const width = picture.width * scale,
    height = picture.height * scale;
  let y = (full.height - height) / 2;
  // The phone's keyboard took part of the stage: keep the point last tapped in sight.
  if (stage.height < full.height - 1 && focus) {
    const at = y + focus.y * scale,
      bottom = stage.height - MARGIN;
    if (at > bottom) y -= at - bottom;
    y = Math.max(Math.min(stage.height - height, 0), Math.min(y, Math.max(0, (full.height - height) / 2)));
  }
  return { scale, x: (stage.width - width) / 2, y };
}

/** A zoomed picture: it covers the stage where it can, and is in the middle where it is smaller. While a phone's
 * keyboard is open, `focus` stays in sight. */
export function zoomedView(zoom: View, stage: Size, full: Size, picture: Size, focus: Point | null): View {
  const { scale } = zoom;
  let { x, y } = zoom;
  if (stage.height < full.height - 1 && focus) {
    const near = (offset: number, at: number, length: number) => {
      const place = offset + at * scale;
      return offset + (place < MARGIN ? MARGIN - place : place > length - MARGIN ? length - MARGIN - place : 0);
    };
    x = near(x, focus.x, stage.width);
    y = near(y, focus.y, stage.height);
  }
  const inside = (offset: number, picture: number, stage: number) => (picture <= stage ? (stage - picture) / 2 : Math.min(0, Math.max(stage - picture, offset)));
  return { scale, x: inside(x, picture.width * scale, stage.width), y: inside(y, picture.height * scale, stage.height) };
}

/** The picture at `scale` with `focus` in the middle of the stage. */
export const zoomTo = (scale: number, focus: Point, stage: Size): View => ({ scale, x: stage.width / 2 - focus.x * scale, y: stage.height / 2 - focus.y * scale });
