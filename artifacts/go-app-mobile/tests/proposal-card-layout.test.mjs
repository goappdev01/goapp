import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fixture, extractProposalCard, sampleProposal, nodes, byId, text, source } from './helpers/proposal-card-fixture.mjs';

const parts = extractProposalCard();
for (const estado of ['propuesta_pendiente', 'propuesto']) for (const category of ['COMIDA', 'DEPORTE', 'OTRA ACTIVIDAD']) {
  test(`${category}: ${estado} keeps the real status below its title and only two date rows in the frame`, () => {
    const f = fixture(parts), g = sampleProposal({ estado, intentLabel: category });
    const saved = JSON.stringify(g);
    for (const scale of [.8, 1, 1.25]) for (const handedness of ['left', 'right']) {
      const tree = f.render(g, { scale, handedness }), title = byId(tree, 'go-proposal-title-block-proposal');
      const status = byId(tree, 'go-proposal-substatus-proposal'), frame = byId(tree, 'go-proposal-dates-proposal');
      const label = estado === 'propuesta_pendiente' ? 'Esperando respuesta' : 'CAMBIO RECIBIDO';
      assert.ok(title && status && frame);
      assert.equal(title.children[0].props.testID, 'go-proposal-title-proposal');
      assert.equal(title.children[1], status, 'Status follows the title in the same column');
      assert.ok(text(status).includes(label));
      assert.equal(nodes(tree).filter(n => n.type === 'Text' && text(n) === label).length, 1);
      assert.equal(nodes(frame).includes(status), false);
      assert.equal(frame.children.filter(c => c && typeof c === 'object').length, 3, 'Two date rows and their divider only');
      assert.deepEqual(nodes(frame).filter(n => n.type === 'Text').map(text), ['RESERVA ACTUAL', '12/10/26 · 14:15', 'PROPUESTA DE CAMBIO', '13/10/26 · 18:28']);
      assert.equal(byId(tree, 'go-proposal-title-proposal').props.numberOfLines, undefined);
      assert.equal(Boolean(byId(tree, 'go-proposal-responses-proposal')), estado === 'propuesto');
    }
    assert.equal(JSON.stringify(g), saved);
  });
}

test('long names and notes remain complete; notes and response actions stay outside the frame', () => {
  const f = fixture(parts), note = 'Mantener esta nota completa al revisar la propuesta de cambio, sin perder los detalles del encuentro.';
  const g = sampleProposal({ estado: 'propuesto', notes: 'COMIDA · Reunión del equipo de coordinación', changeProposal: { ...sampleProposal().changeProposal, note } });
  const tree = f.render(g), frame = byId(tree, 'go-proposal-dates-proposal'), visibleNote = byId(tree, 'go-proposal-note-proposal');
  assert.equal(text(byId(tree, 'go-proposal-title-proposal')), g.notes);
  assert.equal(text(visibleNote), note);
  assert.equal(visibleNote.props.numberOfLines, undefined);
  assert.equal(nodes(frame).includes(visibleNote), false);
  assert.equal(nodes(frame).includes(byId(tree, 'go-proposal-responses-proposal')), false);
});

test('contact, indicator, orange button, opening, long press and swipe actions retain their own callbacks', () => {
  const f = fixture(parts), g = sampleProposal({ estado: 'propuesto' }), tree = f.render(g);
  let stopped = 0;
  const event = { stopPropagation() { stopped++; } };
  const contact = byId(tree, 'go-proposal-contact-proposal');
  assert.ok(contact.props.style.width >= 44 && contact.props.style.height >= 44);
  contact.props.onPress(event);
  assert.equal(stopped, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls)), [['contact', { name: g.contactName, phone: g.phone }], ['messages', true]]);
  f.calls.length = 0;
  nodes(tree).find(n => n.type === 'TouchableOpacity' && n.props.style?.backgroundColor === '#000000').props.onPress(event);
  assert.deepEqual(f.calls, [['expanded', g.id]]);
  f.calls.length = 0;
  nodes(tree).find(n => n.type === 'TouchableOpacity' && n.props.style?.backgroundColor === '#f97316').props.onPress(event);
  assert.deepEqual(f.calls, [['status', g.id]]);
  for (const [label, action] of [['Aceptar', 'accept'], ['Rechazar', 'reject']]) {
    f.calls.length = 0;
    nodes(tree).find(n => n.type === 'TouchableOpacity' && text(n).includes(label)).props.onPress(event);
    assert.deepEqual(f.calls, [[action, g.id]]);
  }
  f.calls.length = 0;
  const stopsBeforePropose = stopped;
  nodes(tree).find(n => n.type === 'TouchableOpacity' && text(n).includes('🟠 Proponer')).props.onPress(event);
  assert.equal(stopped, stopsBeforePropose + 1);
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls)), [['propose', { id: g.id, time: g.time, place: '' }]]);
  f.calls.length = 0;
  nodes(tree).find(n => n.type === 'Pressable').props.onPress();
  assert.deepEqual(f.calls, [['allExpanded', false], ['expanded', g.id]]);
  f.calls.length = 0;
  nodes(tree).find(n => n.type === 'TouchableOpacity' && n.props.delayLongPress === 420).props.onLongPress();
  assert.equal(f.calls[0][0], 'propose');
  f.calls.length = 0; tree.props.onSwipeRight(); assert.deepEqual(f.calls[0], ['cycle', g.id, 'advance']);
  f.calls.length = 0; tree.props.onSwipeLeft(); assert.deepEqual(f.calls[0], ['rejectGo', g.id]);
});

test('other states and trash do not acquire a waiting label or the compact proposal frame', () => {
  const f = fixture(parts);
  for (const estado of ['pendiente', 'aceptado', 'rechazado']) {
    const tree = f.render(sampleProposal({ estado }));
    assert.equal(byId(tree, 'go-proposal-substatus-proposal'), undefined);
    assert.equal(byId(tree, 'go-proposal-dates-proposal'), undefined);
    assert.equal(text(tree).includes('Esperando respuesta'), false);
  }
  assert.equal(byId(f.render(sampleProposal(), { trash: true }), 'go-proposal-substatus-proposal'), undefined);
});

test('visual report proves a real height reduction and no clipped or overlapping content', { skip: !process.env.GO_PROPOSAL_VISUAL_REPORT }, () => {
  const report = JSON.parse(readFileSync(process.env.GO_PROPOSAL_VISUAL_REPORT, 'utf8'));
  assert.equal(report.sourceHash, createHash('sha256').update(source()).digest('hex'), 'Visual report must match this exact source');
  assert.ok(report.cases.length >= 48);
  for (const row of report.cases) {
    assert.ok(row.beforeHeight > row.afterHeight, JSON.stringify(row));
    assert.equal(row.clipped, false, JSON.stringify(row));
    assert.equal(row.overlap, false, JSON.stringify(row));
    assert.ok(row.contactWidth >= 44 && row.contactHeight >= 44);
  }
});
