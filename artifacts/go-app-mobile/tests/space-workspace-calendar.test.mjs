import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectSpaceCalendarEvents, spaceCalendarEventColors, GO_SPACES_CALENDAR_COLOR } from '../components/espacios/spaceCalendarPresentation.ts';
import lifecycle from './helpers/react-lifecycle.cjs';
const { evaluate, React } = lifecycle;
const presentation = evaluate('components/espacios/spaceCalendarPresentation.ts');
const { SpaceCalendarModeControl } = evaluate('components/espacios/SpaceCalendarModeControl.tsx', {
 'react-native': { View:'View',Text:'Text' }, '@/components/ui/GoPressable':{GoPressable:'Button'},
 './SpaceChoicePicker':{SpaceChoicePicker:'Picker'},'./spaceCalendarPresentation':presentation,
});
test('personal and independent views share event identity, selected-space filter and a constant accent', () => {
 const events=[{id:'one',spaceDbId:'salon'},{id:'two',spaceDbId:'cocina'}];
 assert.strictEqual(selectSpaceCalendarEvents(events,null),events);
 assert.strictEqual(selectSpaceCalendarEvents(events,'salon')[0],events[0]);
 assert.equal(spaceCalendarEventColors('go-espacios').borderColor,GO_SPACES_CALENDAR_COLOR);
 assert.equal(spaceCalendarEventColors('other').borderColor,'#4A80BD');
 const calls=[];const panel=SpaceCalendarModeControl({scope:'spaces',spaceId:'salon',spaces:[{id:'salon',name:'SALÓN'}],onScope:value=>calls.push(value),onSpace:value=>calls.push(value)});
 const walk=node=>!node||typeof node!=='object'?[]:[node,...React.Children.toArray(node.props?.children).flatMap(walk)];
 const controls=walk(panel);for(const id of ['personal','spaces'])controls.find(n=>n.props?.testID==='space-calendar-scope-'+id).props.onPress();
 controls.find(n=>n.type==='Picker').props.onChange('');assert.deepEqual(calls,['personal','spaces',null]);
 const agenda=readFileSync('components/AgendaOperativa.tsx','utf8');
 assert.ok(agenda.includes('externalOnly ? [] : allGoLog'));assert.ok(agenda.includes('spaceCalendarEventColors(event.source)'));
 const root=readFileSync('app/index.tsx','utf8');assert.ok(root.includes("externalOnly={spaceCalendarOriginRef.current && spaceCalendarScope === 'spaces'}"));
 assert.ok(root.includes('selectSpaceCalendarEvents(spaceCalendarEvents'));
});
