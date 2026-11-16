import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./helpers/calendar-fixture.mjs";

const date = "2027-01-01";
const task = {
  id: "drag-task", type: "TAREA_INTERNA", kind: "sent", intentKey: "accion_generica",
  intentLabel: "Revisar", dateISO: date, date, time: "13:00", duration: "30", estado: "pendiente",
};
const find = (node, predicate) => {
  if (!node || typeof node !== "object") return;
  if (predicate(node)) return node;
  for (const child of node.children ?? []) {
    const match = find(child, predicate);
    if (match) return match;
  }
};
const layout = (x, y, width, height) => ({ nativeEvent: { layout: { x, y, width, height } } });
const finger = (x, y) => ({ absoluteX: x, absoluteY: y, x: 20, y: 15, velocityX: 0 });
const scrollEvent = contentOffset => ({ nativeEvent: { contentOffset } });
const style = value => Object.assign({}, ...[value].flat(Infinity).filter(Boolean));

function setup({ viewMode = "semana", density = "30min", width = 390, fontScale = 1, handedness = "right",
  overlay, entry = task, initialY = 640, onDropBooking, height = 844, metrics = {} } = {}) {
  const measured = { boardY: 80, columnsY: 44, columnsHeight: 510, columnY: 0, scrollY: 58, scrollHeight: 420, ...metrics };
  const app = fixture({ now: date + "T12:00:00", platform: "ios", viewport: { width, height, fontScale },
    insets: { top: 44, bottom: 34, left: 0, right: 0 } });
  const { AgendaBoard } = app.load("components/AgendaOperativa.tsx");
  const moves = [], horizontal = [];
  const props = {
    goLog: [entry], viewMode, density, handedness, selectedDateISO: date, calViewMonth: "2027-01",
    onMoveItem: (...args) => moves.push(args), onDropBooking,
    dragOverlayRef: overlay ? { current: { measureInWindow: callback => callback(...overlay) } } : undefined,
  };
  const render = () => app.render(AgendaBoard, props);
  let tree = render();
  tree.props.ref.current = { measureInWindow: callback => callback(0, measured.boardY) };
  tree.props.onLayout(layout(0, 0, width, 560));
  const rowScroll = find(tree, n => n.type === "GHScrollView" && n.props.horizontal);
  rowScroll.props.ref.current = { scrollTo: command => horizontal.push(command),
    measureInWindow: callback => callback(...(measured.columnsWindow ?? [0, measured.boardY + measured.columnsY, width, measured.columnsHeight])) };
  rowScroll.props.onLayout(layout(0, measured.columnsY, width, measured.columnsHeight));
  rowScroll.props.onContentSizeChange(viewMode === "dia" ? width : 1400);
  const geometry = new Map();
  const pan = () => find(render(), n => n.type === "GestureDetector" && n.props.key === entry.id).props.gesture;
  const attachDay = (id, iso, x, dayWidth, nativeOffset = 0) => {
    tree = render();
    const column = find(tree, n => n.props.key === id && n.props.onLayout);
    assert.equal(dayWidth, style(column.props.style).width === "100%" ? dayWidth : style(column.props.style).width);
    column.props.onLayout(layout(x, measured.columnY, dayWidth, measured.columnsHeight - measured.columnY));
    const scroll = find(column, n => n.props.testID === "calendar-day-scroll-" + id);
    const commands = [], measurements = [];
    const top = () => measured.dayWindowTop ?? (measured.columnsWindow?.[1] ?? measured.boardY + measured.columnsY) + measured.columnY + measured.scrollY;
    const native = { scrollTo: command => commands.push(command), measureInWindow: callback => {
      if (measured.deferMeasurements) measurements.push(callback);
      else callback(x, top(), dayWidth, measured.scrollHeight);
    } };
    scroll.props.ref(native);
    const interval = density === "15min" ? 15 : density === "30min" ? 30 : 60;
    let contentHeight = 0;
    const rows = [];
    for (let minute = 0; minute < 1440; minute += interval) {
      const label = String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
      const row = find(scroll, n => n.props.testID === "calendar-drop-slot-" + iso + "-" + label);
      const rowH = measured.realRows ? style(row.props.style).minHeight ?? 128 : 40;
      rows.push({ start: minute, y: contentHeight, h: rowH });
      row.props.onLayout(layout(0, contentHeight, dayWidth, rowH));
      contentHeight += rowH;
    }
    contentHeight += 12;
    const viewportHeight = measured.scrollHeight;
    if (nativeOffset !== null) scroll.props.onScroll(scrollEvent({ y: nativeOffset }));
    scroll.props.onLayout(layout(0, measured.scrollY, dayWidth, viewportHeight));
    scroll.props.onContentSizeChange(dayWidth, contentHeight);
    geometry.set(id, { scroll, commands, measurements, native, rows, contentHeight, top: top(), height: viewportHeight, max: contentHeight - viewportHeight });
    return geometry.get(id);
  };
  const day = attachDay("day_" + date, date, 10, viewMode === "dia" ? width - 24 : 176, initialY);
  const clock = () => find(render(), n => n.props.testID === "calendar-drop-time")?.children[0];
  const preview = () => find(render(), n => n.props.testID === "calendar-drag-day-preview");
  return { app, props, day, pan, clock, preview, render, moves, horizontal, rowScroll, attachDay, measured };
}

for (const viewMode of ["semana", "dia"]) for (const direction of [-1, 1]) {
  test(viewMode + ": a finger just beyond the " + (direction < 0 ? "upper" : "lower") + " hour edge keeps scrolling and the clock", () => {
    const { app, day, pan, clock, moves } = setup({ viewMode });
    const gesture = pan(), edge = finger(105, direction < 0 ? 176 : 608);
    gesture._onStart(finger(105, 380));
    gesture._onUpdate(edge);
    assert.equal(app.frameCount(), 1, "six points beyond the hour viewport must still activate vertical scroll");
    const before = clock();
    assert.ok(before, "keep the destination clock at the nearest visible hour");
    app.runFrame(0); app.runFrame(16);
    assert.ok(Math.abs(day.commands.at(-1).y - 640 - direction * 1.92) < .001);
    for (let ms = 32; ms <= 3200; ms += 16) app.runFrame(ms);
    assert.notEqual(clock(), before, "a stationary finger sees new hours as the content moves");
    assert.equal(moves.length, 0);
    gesture._onUpdate(finger(105, 380));
    assert.equal(app.frameCount(), 0);
    const target = clock();
    gesture._onFinalize(finger(105, 380), true);
    assert.deepEqual(moves, [[task.id, date, target]]);
  });
}

for (const viewMode of ["semana", "dia"]) for (const [density, width, fontScale, handedness] of [
  ["auto", 390, 1, "right"], ["1h", 375, 1.4, "left"], ["30min", 390, 1, "right"], ["15min", 430, 1.3, "left"],
]) {
  test(viewMode + " " + density + ": both edges use one speed and scroll under a stationary finger until the exact slot can be released", () => {
    const initialY = density === "auto" || density === "1h" ? 300 : 640;
    const { app, day, pan, clock, moves } = setup({ viewMode, density, width, fontScale, handedness, initialY });
    const gesture = pan(), pickup = finger(105, 380);
    gesture._onStart(pickup);
    gesture._onUpdate(pickup);
    assert.equal(app.frameCount(), 0);
    const lower = finger(105, 565);
    gesture._onUpdate(lower);
    app.runFrame(0); app.runFrame(16);
    const first = day.commands.at(-1).y;
    assert.ok(Math.abs(first - initialY - 1.92) < .001);
    day.scroll.props.onScroll(scrollEvent({ y: initialY })); // delayed native echo
    gesture._onUpdate(finger(105, 599));
    app.runFrame(32);
    const second = day.commands.at(-1).y;
    assert.ok(Math.abs(second - first - 1.92) < .001, "closer to the edge never accelerates");
    for (let ms = 48; ms <= 480; ms += 16) app.runFrame(ms);
    const later = day.commands.at(-1).y;
    const laterSlot = clock();
    assert.ok(later > second + 40);
    assert.ok(laterSlot);
    assert.equal(moves.length, 0);
    const central = finger(105, 405);
    gesture._onUpdate(central);
    assert.equal(app.frameCount(), 0);
    app.runFrame(496);
    assert.equal(day.commands.at(-1).y, later);
    gesture._onUpdate(finger(105, 189));
    app.runFrame(512); app.runFrame(528);
    assert.ok(Math.abs(day.commands.at(-1).y - later + 1.92) < .001);
    gesture._onUpdate(central);
    const interval = density === "15min" ? 15 : density === "30min" ? 30 : 60;
    const minute = Math.floor((central.absoluteY - 182 + day.commands.at(-1).y) / 40) * interval;
    const target = String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
    assert.equal(clock(), target);
    gesture._onFinalize(central, true);
    assert.equal(app.frameCount(), 0);
    assert.deepEqual(moves, [[task.id, date, target]]);
    assert.equal(task.duration, "30");
    assert.equal(day.scroll.props.scrollEnabled, true);
  });
}

// Native adapters exercise window coordinates and the production row sizes.
// These are regression cases, not a claim that an iPhone or the owner's photo was measured here.
for (const viewMode of ["semana", "dia"]) for (const density of ["auto", "1h", "30min", "15min"]) {
  test(viewMode + " " + density + ": measured short columns scroll continuously in both directions at constant speed", () => {
    const interval = density === "15min" ? 15 : density === "30min" ? 30 : 60;
    const rowHeight = interval === 60 ? 50 : interval === 30 ? 36 : 28;
    const initialY = 780 / interval * rowHeight - 50;
    const f = setup({ viewMode, density, initialY, metrics: {
      columnsHeight: 280, columnY: 10, scrollY: 62, scrollHeight: 150,
      columnsWindow: [0, 204, 390, 280], dayWindowTop: 282, realRows: true,
    } });
    const { app, day, pan, clock, moves, render } = f;
    assert.equal(day.rows[0].h, rowHeight);
    assert.equal(day.rows.find(row => row.start === 780).h, 128, "occupied rows have their measured card height");
    assert.ok(day.max > initialY, "the actual content is taller than the native viewport");
    const gesture = pan(), center = finger(105, day.top + 75);
    gesture._onStart(center);
    let time = 0;
    const tick = () => {
      app.runFrame(time += 16);
      const y = day.commands.at(-1)?.y;
      if (y !== undefined) {
        assert.ok(y >= 0 && y <= day.max);
        day.scroll.props.onScroll({ nativeEvent: { contentOffset: { y },
          layoutMeasurement: { height: day.height }, contentSize: { height: day.contentHeight } } });
      }
    };
    for (const [direction, duration] of [[-1, 2000], [1, 3008]]) {
      const edge = finger(105, direction < 0 ? day.top + 2 : day.top + day.height - 2);
      gesture._onUpdate(edge);
      assert.equal(app.frameCount(), 1, "use the measured hour edge, not the sum of ancestor onLayout offsets");
      const firstClock = clock();
      assert.ok(firstClock);
      const float = () => style(find(render(), n => n.type === "ReAnimated.View" && n.props.pointerEvents === "none").props.style);
      const anchor = { left: float().left, top: float().top };
      tick(); // first frame establishes the clock; it does not catch up after a pause
      for (let held = 0; held < duration; held += 16) {
        const before = day.commands.at(-1)?.y ?? initialY;
        tick();
        assert.ok(Math.abs(day.commands.at(-1).y - before - direction * 1.92) < .001,
          "native echoes, elapsed hold time and edge proximity never change speed");
      }
      assert.notEqual(clock(), firstClock, "hidden hours progressively enter under a stationary finger");
      assert.deepEqual({ left: float().left, top: float().top }, anchor, "the same card stays anchored to the finger");
      assert.equal(moves.length, 0);
      gesture._onUpdate(center);
      assert.equal(app.frameCount(), 0);
      const stopped = day.commands.at(-1).y;
      tick();
      assert.equal(day.commands.at(-1).y, stopped, "moving away stops immediately");
    }
    const target = clock();
    assert.ok(target && target !== task.time);
    gesture._onFinalize(center, true);
    gesture._onFinalize(center, true);
    assert.deepEqual(moves, [[task.id, date, target]]);
    assert.equal(app.frameCount(), 0);
    assert.equal(task.time, "13:00");
  });
}

for (const viewMode of ["semana", "dia"]) {
  test(viewMode + ": late native geometry re-arms the stationary edge, stale measurements and navigation cannot restart it", () => {
    const { app, day, pan, clock, moves, props, render } = setup({ viewMode, metrics: {
      scrollHeight: 180, dayWindowTop: 350, deferMeasurements: true, realRows: true,
    } });
    const gesture = pan(), edge = finger(105, 525);
    gesture._onStart(finger(105, 430));
    gesture._onUpdate(edge);
    assert.equal(app.frameCount(), 0, "the provisional local geometry does not contain the native edge");
    assert.ok(day.measurements.length >= 2, "measure on layout and again at long-press activation");
    const latest = day.measurements.at(-1);
    latest(10, 350, 176, 180);
    assert.equal(app.frameCount(), 1, "native measurements start the loop without another touch update");
    const target = clock();
    day.measurements[0](10, 100, 176, 180);
    assert.equal(clock(), target, "out-of-order measurements cannot replace current window geometry");
    app.runFrame(0); app.runFrame(16);
    assert.ok(day.commands.at(-1).y > 640);
    props.selectedDateISO = "2027-01-02";
    render();
    assert.equal(app.frameCount(), 0);
    latest(10, 350, 176, 180);
    gesture._onFinalize(edge, true);
    assert.equal(app.frameCount(), 0);
    assert.deepEqual(moves, []);
  });

  test(viewMode + ": content and native scroll metrics start or stop the loop without moving the finger", () => {
    const { app, day, pan, moves } = setup({ viewMode, initialY: 0 });
    day.scroll.props.onContentSizeChange(176, day.height);
    const gesture = pan(), edge = finger(105, day.top + day.height - 2);
    gesture._onStart(finger(105, 380));
    gesture._onUpdate(edge);
    assert.equal(app.frameCount(), 0, "a column with no scroll range must not schedule frames");
    day.scroll.props.onContentSizeChange(176, day.contentHeight);
    assert.equal(app.frameCount(), 1, "late content creates a real scroll range and re-arms the existing gesture");
    app.runFrame(0); app.runFrame(16);
    assert.equal(day.commands.at(-1).y, 1.92);
    day.scroll.props.onScroll({ nativeEvent: { contentOffset: { y: 0 },
      layoutMeasurement: { height: day.height }, contentSize: { height: day.height } } });
    assert.equal(app.frameCount(), 0, "native content metrics remove the range even before a content-layout callback");
    day.scroll.props.onScroll({ nativeEvent: { contentOffset: { y: 1.92 },
      layoutMeasurement: { height: day.height }, contentSize: { height: day.contentHeight } } });
    assert.equal(app.frameCount(), 1);
    gesture._onFinalize(edge, false);
    assert.equal(app.frameCount(), 0);
    assert.equal(day.commands.at(-1).y, 0);
    assert.deepEqual(moves, []);
  });

  test(viewMode + ": overshoot is limited, respects floating controls and safe areas, and cannot commit outside the grid", () => {
    const { app, day, pan, clock, moves } = setup({ viewMode, overlay: [60, 585, 100, 40] });
    const gesture = pan();
    gesture._onStart(finger(105, 380));
    gesture._onUpdate(finger(105, day.top - 6));
    app.runFrame(0); app.runFrame(16);
    assert.ok(clock());
    gesture._onUpdate(finger(105, day.top - 20));
    assert.equal(app.frameCount(), 0, "the whole header does not become a scroll band");
    assert.equal(clock(), undefined);
    gesture._onUpdate(finger(105, day.top + day.height + 6));
    assert.equal(app.frameCount(), 0, "floating controls block the overshoot too");
    gesture._onUpdate(finger(40, day.top + day.height + 6));
    assert.equal(app.frameCount(), 1, "the unobstructed part of the same column still scrolls");
    gesture._onUpdate(finger(40, day.top + day.height + 20));
    assert.equal(app.frameCount(), 0);
    gesture._onFinalize(finger(40, day.top + day.height + 6), true);
    assert.deepEqual(moves, [], "overshoot previews hours but never persists an out-of-grid drop");
    assert.equal(day.commands.at(-1).y, 640);

    const safe = setup({ viewMode, metrics: { boardY: 0, columnsY: 0, columnsHeight: 844, scrollY: 20, scrollHeight: 824 } });
    const safeGesture = safe.pan();
    safeGesture._onStart(finger(105, 380));
    for (const y of [48, 804]) {
      safeGesture._onUpdate(finger(105, y));
      assert.equal(safe.app.frameCount(), 1);
    }
    for (const y of [40, 812]) {
      safeGesture._onUpdate(finger(105, y));
      assert.equal(safe.app.frameCount(), 0, "safe areas cannot become scroll targets");
    }
    safeGesture._onFinalize(finger(105, 812), false);
    assert.deepEqual(safe.moves, []);
  });

  test(viewMode + ": measured 00:00 and 24:00 limits stop frames, cancel restores, and only a valid release moves once", () => {
    const { app, day, pan, moves, clock } = setup({ viewMode, density: "1h", initialY: 3,
      metrics: { columnY: 10, scrollHeight: 220, realRows: true } });
    let gesture = pan();
    const center = finger(105, day.top + 110);
    gesture._onStart(center); gesture._onUpdate(finger(105, day.top + 2));
    for (const ms of [0, 16, 32, 48]) app.runFrame(ms);
    assert.equal(day.commands.at(-1).y, 0);
    assert.equal(app.frameCount(), 0);
    assert.equal(clock(), "00:00");
    gesture._onFinalize(center, false);
    assert.equal(day.commands.at(-1).y, 3);
    assert.deepEqual(moves, []);

    day.scroll.props.onScroll(scrollEvent({ y: day.max - 3 }));
    gesture = pan();
    gesture._onStart(center); gesture._onUpdate(finger(105, day.top + day.height - 2));
    for (const ms of [64, 80, 96, 112]) app.runFrame(ms);
    assert.equal(day.commands.at(-1).y, day.max);
    assert.equal(app.frameCount(), 0);
    assert.equal(clock(), "23:00");
    assert.ok(day.commands.every(({ y, animated }) => y >= 0 && y <= day.max && animated === false));
    const release = finger(105, day.top + day.height - 20);
    gesture._onUpdate(release);
    gesture._onFinalize(release, true); gesture._onFinalize(release, true);
    assert.deepEqual(moves, [[task.id, date, "23:00"]]);
    assert.equal(app.frameCount(), 0);
  });
}

test("vertical limits stop at midnight without changing days, and overlays, background and close stop the drag", () => {
  const { app, day, pan, preview, moves, props, render } = setup({ viewMode: "dia", initialY: 3,
    overlay: [135, 568, 105, 35] });
  const start = finger(180, 355);
  let gesture = pan();
  gesture._onStart(start); gesture._onUpdate(finger(180, 193));
  for (const ms of [0, 16, 32, 48]) app.runFrame(ms);
  assert.equal(day.commands.at(-1).y, 0);
  assert.equal(app.frameCount(), 0);
  assert.equal(preview(), undefined);
  gesture._onUpdate(finger(180, 594));
  assert.equal(app.frameCount(), 0, "floating controls are outside the drag targets");
  gesture._onFinalize(finger(180, 594), true);
  assert.deepEqual(moves, []);
  assert.equal(day.commands.at(-1).y, 3, "invalid release restores the original scroll");

  day.scroll.props.onScroll(scrollEvent({ y: day.max - 3 }));
  gesture = pan();
  gesture._onStart(start); gesture._onUpdate(finger(260, 594));
  for (const ms of [64, 80, 96, 112]) app.runFrame(ms);
  assert.equal(day.commands.at(-1).y, day.max);
  assert.equal(app.frameCount(), 0);
  assert.equal(preview(), undefined);
  gesture._onUpdate(finger(260, 190));
  assert.equal(app.frameCount(), 1);
  app.setAppState("background");
  assert.equal(app.frameCount(), 0);
  gesture._onFinalize(finger(260, 190), true);
  assert.deepEqual(moves, []);

  gesture = pan();
  gesture._onStart(start); gesture._onUpdate(finger(260, 190));
  assert.equal(app.frameCount(), 1);
  props.dragEnabled = false;
  render();
  assert.equal(app.frameCount(), 0);
  assert.deepEqual(moves, []);
});

test("Day deliberately previews a neighboring date with the source mounted and sends only the exact booking proposal on release", () => {
  const proposals = [];
  const booking = { ...task, kind: "received", type: "GO_BOOKING", customerBooking: true,
    reservationId: "11111111-1111-4111-8111-111111111111",
    businessId: "22222222-2222-4222-8222-222222222222", estado: "aceptado", bookingStatus: "confirmada" };
  const { app, attachDay, pan, preview, clock, render, moves } = setup({ viewMode: "dia", entry: booking,
    onDropBooking: (entry, destination) => proposals.push([entry.id, destination.dateISO, destination.time]) });
  const gesture = pan(), start = finger(180, 340), left = finger(22, 378);
  gesture._onStart(start); gesture._onUpdate(left);
  for (let time = 0; time <= 528; time += 16) app.runFrame(time);
  assert.equal(preview(), undefined);
  app.runFrame(560);
  assert.ok(preview());
  assert.ok(find(render(), n => n.props.key === booking.id), "origin is still mounted");
  assert.equal(app.frameCount(), 0, "holding one arrow advances only one date");
  const previous = "2026-12-31";
  const target = attachDay("drag-day_" + previous, previous, 10, 366, null);
  assert.equal(target.commands.at(-1).y, 640, "keeps the nearby hours when switching dates");
  assert.deepEqual(proposals, []);
  const slot = finger(190, 380);
  gesture._onUpdate(slot);
  const expected = clock();
  assert.equal(expected, "10:00");
  gesture._onFinalize(slot, true);
  gesture._onFinalize(slot, true);
  assert.deepEqual(proposals, [[booking.id, previous, expected]]);
  assert.deepEqual(moves, []);
  assert.equal(preview(), undefined);
  assert.equal(app.frameCount(), 0);
  assert.equal(booking.dateISO, date);

  const second = pan();
  second._onStart(start);
  const right = finger(368, 378);
  second._onUpdate(right);
  app.runFrame(600); app.runFrame(1160);
  assert.ok(preview());
  second._onFinalize(right, false);
  assert.equal(preview(), undefined);
  assert.equal(proposals.length, 1);
});

test("week keeps horizontal edge navigation, rejects stale entries and releases to the visible right-edge column", () => {
  const { app, attachDay, pan, moves, props, render, horizontal, rowScroll } = setup();
  const nextDate = "2027-01-02";
  attachDay("day_" + nextDate, nextDate, 270, 176, 640);
  const gesture = pan();
  const nearRight = finger(370, 378);
  gesture._onStart(finger(100, 378)); gesture._onUpdate(nearRight);
  app.runFrame(0); app.runFrame(16);
  assert.equal(horizontal.at(-1).x, 9.6);
  gesture._onFinalize(nearRight, true);
  assert.equal(app.frameCount(), 0);
  assert.equal(moves[0][1], nextDate);

  rowScroll.props.onScroll(scrollEvent({ x: 50 }));
  const stale = pan();
  stale._onStart(finger(100, 378)); stale._onUpdate(finger(25, 378));
  app.runFrame(32); app.runFrame(48);
  assert.equal(horizontal.at(-1).x, 40.4);
  props.goLog = [];
  render();
  stale._onFinalize(nearRight, true);
  assert.equal(moves.length, 1);
  assert.equal(app.frameCount(), 0);
});
