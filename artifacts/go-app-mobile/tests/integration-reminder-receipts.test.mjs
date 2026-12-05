import test from 'node:test';
import assert from 'node:assert/strict';
import {alarmFixture,alarmScope} from './helpers/alarm-reliability-fixture.mjs';
test('current scheduler receipts activate only a confirmed matching alarm and retain four-field compatibility',async()=>{
 const f=alarmFixture();await f.start();const entry=(await f.store.readGoLog())[0];
 const reports=f.runtime.getNativeReminderReports(alarmScope);assert.equal(reports.length,1);assert.equal(reports[0].status,'scheduled');
 const signature=JSON.parse(reports[0].signature);assert.equal(signature.length,6);
 assert.equal(f.reminders.describeReminders(entry,reports),'Alarma activa');
 assert.equal(f.reminders.describeReminders(entry,[{...reports[0],signature:JSON.stringify(signature.slice(0,4))}]),'Alarma activa');
 for(const invalid of [[...signature.slice(0,4),'true','standard'],[...signature.slice(0,5),'unknown'],signature.slice(0,5)])
  assert.equal(f.reminders.describeReminders(entry,[{...reports[0],signature:JSON.stringify(invalid)}]),'Alarma no activada');
 assert.equal(f.reminders.describeReminders({...entry,notes:'Changed'},reports),'Alarma no activada');
 assert.equal(f.reminders.describeReminders(entry,[]),'Alarma no activada');
 await f.runtime.suspendNativeTaskReminders();
});
