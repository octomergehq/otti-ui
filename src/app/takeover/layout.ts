/** Where a live picture lies on the page's stage: fitted, zoomed with two fingers, or moved out of a phone's keyboard's way. */

export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
export type Area = Point & Size;
/** The point of the picture in use, and the window around it that takes the typing, where the source tells it. */
export type Focus = Point & { area?: Area };
/** The picture's scale on the stage, and where its top left corner is. */
export type View = { scale: number; x: number; y: number };

/** An area by its value, for what changes with it. */
export const areaKey = (area: Area | null | undefined) => (area ? `${area.x} ${area.y} ${area.width} ${area.height}` : "");
export const contains = (area: Area, { x, y }: Point) => x >= area.x && y >= area.y && x <= area.x + area.width && y <= area.y + area.height;
/** Whether the stage shows all of a part of the picture. */
export const showsAll = ({ scale, x, y }: View, stage: Size, area: Area) =>
  x + area.x * scale >= 0 && y + area.y * scale >= 0 && x + (area.x + area.width) * scale <= stage.width && y + (area.y + area.height) * scale <= stage.height;

export const MAX_ZOOM = 4;
/** How far from the stage's edges the point in use stays, and the window around it. */
const MARGIN = 32;
const AREA_MARGIN = 8;

/** One direction of what is in use: its point, and its window's edges. */
type Span = { at: number; from: number; to: number };
const across = ({ x, area }: Focus): Span => ({ at: x, from: area?.x ?? x, to: area ? area.x + area.width : x });
const down = ({ y, area }: Focus): Span => ({ at: y, from: area?.y ?? y, to: area ? area.y + area.height : y });
/** Whether all of the window is seen at once at this scale, which may have been worked out from its size. */
const fits = ({ from, to }: Span, scale: number, length: number) => to > from && (to - from) * scale + 2 * AREA_MARGIN < length + 0.5;

/** The offset of the picture that keeps what is in use in the first `length` pixels of the stage: all of its window where
 * that fits, else its point, with less around it near the window's edge. */
function inSight(offset: number, scale: number, span: Span, length: number): number {
  const { at, from, to } = span, whole = fits(span, scale, length);
  const around = (edge: number) => (to > from ? Math.min(MARGIN, Math.abs(at - edge) * scale + AREA_MARGIN) : MARGIN);
  const start = offset + (whole ? from * scale - AREA_MARGIN : at * scale - around(from)), end = offset + (whole ? to * scale + AREA_MARGIN : at * scale + around(to));
  return offset + (start < 0 ? -start : end > length ? length - end : 0);
}

/** The scale at which the whole picture fits the stage. */
export const fitScale = (full: Size, picture: Size) => Math.min(full.width / picture.width, full.height / picture.height);

/** The whole picture in the middle. `full` is the stage without a phone's keyboard, `focus` what is in use. */
export function fittedView(stage: Size, full: Size, picture: Size, focus: Focus | null): View {
  const scale = fitScale(full, picture);
  const width = picture.width * scale,
    height = picture.height * scale;
  let y = (full.height - height) / 2;
  // The phone's keyboard took part of the stage: keep what is in use in sight.
  if (stage.height < full.height - 1 && focus) y = Math.max(Math.min(stage.height - height, 0), Math.min(inSight(y, scale, down(focus), stage.height), Math.max(0, (full.height - height) / 2)));
  return { scale, x: (stage.width - width) / 2, y };
}

/** A zoomed picture: it covers the stage where it can, and is in the middle where it is smaller. While a phone's
 * keyboard is open, `focus` stays in sight. */
export function zoomedView(zoom: View, stage: Size, full: Size, picture: Size, focus: Focus | null): View {
  const { scale } = zoom;
  let { x, y } = zoom;
  if (stage.height < full.height - 1 && focus) {
    x = inSight(x, scale, across(focus), stage.width);
    y = inSight(y, scale, down(focus), stage.height);
  }
  const inside = (offset: number, picture: number, stage: number) => (picture <= stage ? (stage - picture) / 2 : Math.min(0, Math.max(stage - picture, offset)));
  return { scale, x: inside(x, picture.width * scale, stage.width), y: inside(y, picture.height * scale, stage.height) };
}

/** How much smaller than `readable` text may be, and how much larger a window is shown where there is room. */
export const SMALLEST = 0.8;
const LARGEST = 1.5;
/** The view a person types in, on the stage that a phone's keyboard leaves: all of the window that takes the typing where
 * its text stays readable, such as a dialog, else the part of it around the point in use. `readable`: the scale at which
 * text is. */
export function typingView(focus: Focus, stage: Size, readable: number): View {
  const { area } = focus;
  const whole = area ? Math.min((stage.width - 2 * AREA_MARGIN) / area.width, (stage.height - 2 * AREA_MARGIN) / area.height) : 0;
  const scale = whole < readable * SMALLEST ? readable : Math.min(whole, readable * LARGEST);
  /** What comes to the middle of the stage: the point, but nothing beyond the window's edge that needn't be seen. */
  const middle = ({ at, from, to }: Span, length: number) => {
    const half = (length / 2 - AREA_MARGIN) / scale;
    return area ? Math.min(Math.max(at, from + half), Math.max(to - half, from + half)) : at;
  };
  const x = across(focus), y = down(focus);
  // Text begins at the left, so there is more to see there than on the other side of the point.
  const sideways = fits(x, scale, stage.width) ? (x.from + x.to) / 2 : middle(area ? { ...x, at: x.at - stage.width / 4 / scale } : x, stage.width);
  // A window that grows while one types, as a list of results does, grows downwards: its top stays where it is.
  const upright = middle(fits(y, scale, stage.height) ? { ...y, at: y.from } : y, stage.height);
  return { scale, x: stage.width / 2 - sideways * scale, y: stage.height / 2 - upright * scale };
}
