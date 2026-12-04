import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spaceOrbitLayout, spaceOrbitPositions, spaceOrbitLabelLines, SPACE_ORBIT_ACTIONS } from '../components/espacios/spaceOrbit.ts';

test('the GO face is prominent on iPhone widths without covering any of the eight orbits', () => {
  for (const width of [280, 320, 390, 430]) {
    const layout = spaceOrbitLayout(width, 600);
    const oldSize = Math.min(116, Math.max(86, width * 0.28));
    assert.ok(layout.goDiameter >= oldSize * 1.25, `${width}px GO centre must visibly grow`);
    assert.ok(layout.goDiameter > layout.diameter, `${width}px GO centre must lead the hierarchy`);
    assert.ok(layout.goDiameter <= 196);
    for (const orbit of spaceOrbitPositions(width, 600)) {
      const separation = Math.hypot(orbit.x - layout.centerX, orbit.y - layout.centerY);
      assert.ok(separation + 1e-6 >= (layout.goDiameter + layout.diameter) / 2 + 2,
        `${width}px GO must leave ${orbit.label} clear and touchable`);
    }
    const stations = spaceOrbitPositions(width,600);
    for(let i=0;i<stations.length;i++)for(let j=i+1;j<stations.length;j++)
      assert.ok(Math.hypot(stations[i].x-stations[j].x,stations[i].y-stations[j].y) >= layout.diameter+5.9);
    assert.ok(stations.every(station=>station.x-layout.diameter/2>=0 && station.x+layout.diameter/2<=width));
  }
});
test('GO and its eight satellites keep a circular orbit at every viewport size', () => {
  for (const width of [280, 320, 390, 430, 768]) for (const height of [420, 600, 900]) {
    const layout = spaceOrbitLayout(width, height), stations = spaceOrbitPositions(width, height);
    for (const station of stations) assert.ok(Math.abs(Math.hypot(station.x - layout.centerX,
      station.y - layout.centerY) - layout.radius) < 1e-6, 'each satellite has the same radius');
    assert.ok(Math.abs((stations[4].y - stations[0].y) - (stations[2].x - stations[6].x)) < 1e-6,
      'vertical and horizontal diameters must match');
  }
  const wheel = readFileSync(new URL('../components/espacios/SpaceOrbitWheel.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(wheel, /scaleX|scaleY|verticalRadius/, 'the circle must never be stretched into an oval');
});
test('orbit labels use complete words on deliberate lines and Calendar has its own short name',()=>{
  assert.equal(SPACE_ORBIT_ACTIONS.find(action=>action.id==='calendar').label,'Calendario');
  for(const action of SPACE_ORBIT_ACTIONS){const lines=spaceOrbitLabelLines(action.label);
    assert.equal(lines.join(' '),action.label);assert.ok(lines.length<=2);assert.ok(lines.every(line=>!line.includes(' ')||line.startsWith('/ ')));}
});
test('the original simple circle stays at the lower floor and each orbit remains usable beside either floating pair',()=>{
  for(const width of [320,390,430])for(const height of [420,600,900]){
    const layout=spaceOrbitLayout(width,height),floor=Math.max(height,layout.minHeight);
    assert.ok(Math.abs(Math.max(...spaceOrbitPositions(width,height).map(p=>p.y+layout.diameter/2))-(floor-16))<1e-6,'restore the original lower placement without a full-width exclusion strip');
    for(const side of ['left','right']){
      const rect={x:side==='left'?8:width-72,y:floor-138,width:64,height:138};
      for(const station of spaceOrbitPositions(width,height)){
        const radius=layout.diameter/2;
        const freeWidth=station.y<rect.y||station.y>rect.y+rect.height?layout.diameter:
          side==='right'?Math.min(layout.diameter,rect.x-(station.x-radius)):
            Math.min(layout.diameter,station.x+radius-(rect.x+rect.width));
        assert.ok(freeWidth>=44,`${width}px ${side}: ${station.label} retains a 44px horizontal touch span`);
      }
    }
  }
});
