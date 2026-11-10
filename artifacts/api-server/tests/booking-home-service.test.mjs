import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFile, readdir } from "node:fs/promises";

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [owner, customer, outsider, company, other, cut, wash, style, foreign, professional, second] =
  Array.from({ length: 11 }, (_, index) => id(index + 1));
const day = "2090-01-10";
const at = hour => `${day}T${hour}:00Z`;
const drafts = [
  "booking_multi_service_v2", "booking_negotiation_v1", "booking_verification_v1", "booking_timeline_v1",
  "booking_phase_wait_v1", "booking_gap_policy_v1", "booking_calendar_exceptions_v1", "catalog_associations_v1",
  "catalog_voluntary_v1", "booking_discounts_v1", "booking_home_service_v1",
];

test("home service rules are owner-scoped and internal planning uses real catalogue and timeline functions", async () => {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role;
      create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;grant usage on schema auth to authenticated,anon;`);
    for (const file of (await readdir("supabase/migrations")).filter(name => name.endsWith(".sql")).sort()) {
      await db.exec(await readFile(`supabase/migrations/${file}`, "utf8"));
    }
    for (const file of drafts) await db.exec(await readFile(`supabase/drafts/${file}.sql`, "utf8"));
    await db.query("insert into auth.users(id) values($1),($2),($3)", [owner, customer, outsider]);
    await db.query(`insert into public.businesses(id,owner_id,name,verified,booking_enabled,timezone)
      values($1,$2,'First',true,true,'UTC'),($3,$4,'Other',true,true,'UTC')`, [company, owner, other, outsider]);
    await db.query(`insert into public.services(id,business_id,name,duration_minutes,price,currency)
      values($1,$2,'Cut',20,20,'EUR'),($3,$2,'Wash',10,10,'EUR'),($4,$2,'Style',30,30.05,'EUR'),
      ($5,$6,'Other service',10,10,'EUR')`, [cut, company, wash, style, foreign, other]);
    await db.query(`insert into public.staff(id,business_id,display_name,ui_metadata)
      values($1,$2,'Ana',jsonb_build_object('serviceIds',$4::jsonb)),($3,$2,'Bea',jsonb_build_object('serviceIds',$4::jsonb))`,
    [professional, company, second, JSON.stringify([cut, wash, style])]);
    await db.query(`insert into public.availability(business_id,staff_id,weekday,start_time,end_time,timezone)
      select $1,ids.staff_id,day,'09:00','19:00','UTC'
      from (values (null::uuid),($2::uuid),($3::uuid)) ids(staff_id) cross join generate_series(0,6) day`,
    [company, professional, second]);

    const as = async (actor, run, internal = false) => {
      await db.exec(internal ? "begin" : "begin;set local role authenticated");
      try {
        await db.query("select set_config('request.jwt.claim.sub',$1,true)", [actor]);
        const result = await run();
        await db.exec("commit");
        return result;
      } catch (error) {
        await db.exec("rollback");
        throw error;
      }
    };
    const single = async (sql, args) => (await db.query(sql, args)).rows[0].result;
    const manage = (actor, rules, revision, business = company) => as(actor, () =>
      single("select public.go_booking_home_settings($1,$2::jsonb,$3) result", [business, rules && JSON.stringify(rules), revision]));
    const quote = ({ hour = "11:00", metres = 5000, staff = professional, services = [cut, style], out = 601, back = 541,
      actor = customer, internal = true } = {}) => as(actor, () => single(
      "select go_booking_home_private.quote($1,$2::uuid[],'{}'::uuid[],$3,$4,$5,$6,$7) result",
      [company, services, staff, at(hour), metres, out, back]), internal);
    const band = (fromMeters, toMeters, basisPoints, serviceRates = {}) => ({ fromMeters, toMeters, basisPoints, serviceRates });
    const rules = {
      enabled: true, origin: { latitude: 38.2, longitude: -1.5 },
      serviceIds: [cut, wash, style], staffIds: [professional],
      bands: [band(0, 5000, 1000, { [style]: 2500 }), band(5000, 20000, 2000), band(25000, 40000, 0)],
    };
    assert.equal((await manage(owner, null, null)).rules, null);
    assert.equal((await manage(outsider, null, null, other)).revision, 0);
    await assert.rejects(() => manage(customer, null, null), /CATALOG_FORBIDDEN/);
    await assert.rejects(() => manage(outsider, rules, 0), /CATALOG_FORBIDDEN/);
    await assert.rejects(() => manage(owner, { ...rules, serviceIds: [foreign] }, 0), /BOOKING_HOME_INVALID_SELECTION/);
    await assert.rejects(() => manage(owner, { ...rules, origin: null }, 0), /BOOKING_HOME_INCOMPLETE/);
    await assert.rejects(() => manage(owner, { ...rules, bands: [band(0, 5000, 1000), band(4900, 6000, 500)] }, 0), /INVALID_BAND/);
    await assert.rejects(() => manage(owner, { ...rules, bands: [band(0, 5000, -1)] }, 0), /INVALID_BAND/);
    const saved = await manage(owner, rules, 0);
    assert.equal(saved.revision, 1);
    assert.equal(saved.routingAvailable, false);
    assert.deepEqual((await manage(owner, null, null)).rules, rules);
    await assert.rejects(() => manage(owner, rules, 0), /BOOKING_HOME_STALE/);
    await assert.rejects(() => quote({ internal: false }), /permission denied/);
    await assert.rejects(() => quote({ staff: second }), /BOOKING_HOME_UNAVAILABLE/);
    await assert.rejects(() => quote({ out: null }), /BOOKING_HOME_ROUTE_REQUIRED/);
    await assert.rejects(() => quote({ metres: 22000 }), /BOOKING_HOME_OUTSIDE_COVERAGE/);
    await assert.rejects(() => quote({ hour: "09:00" }), /BOOKING_HOME_TRAVEL_UNAVAILABLE/);
    await as(owner, () => single("select public.go_catalog_associations($1,'create',$2) result",
      [company, JSON.stringify({ sourceId: cut, targetId: wash, mode: "included" })]));
    const included = await quote();
    assert.equal(included.basePrice, 50.05);
    assert.equal(included.lines.find(line => line.itemId === wash).surcharge, 0);
    assert.equal(included.lines.find(line => line.itemId === style).surchargeBasisPoints, 2500);
    assert.equal(included.surcharge, 9.51);
    assert.equal(included.totalPrice, 59.56);
    assert.equal(included.outboundMinutes, 11);
    assert.equal(included.returnMinutes, 10);
    assert.equal(included.plan.totalDurationMinutes, 60);
    assert.equal((await quote({ metres: 5001 })).surcharge, 10.01);
    assert.equal((await quote({ metres: 30000 })).surcharge, 0);

    const normalQuote = await as(customer, () => single("select public.go_catalog_quote($1,$2::uuid[],'{}'::uuid[]) result", [company, [cut]]));
    const booked = await as(customer, () => single(
      "select public.go_create_catalog_booking($1,$2::uuid[],'{}'::uuid[],$3,$4,$5,$6::jsonb) result",
      [company, [cut], at("10:30"), professional, "home-regression-normal", JSON.stringify(normalQuote)]));
    assert.equal(booked.total_price, 20);
    await assert.rejects(() => quote(), /BOOKING_HOME_TRAVEL_UNAVAILABLE/);
    assert.equal((await db.query("select count(*)::int as count from public.bookings")).rows[0].count, 1);
    assert.equal((await manage(owner, { ...rules, enabled: false }, 1)).revision, 2);
    await assert.rejects(() => quote({ hour: "14:00" }), /BOOKING_HOME_UNAVAILABLE/);
  } finally {
    await db.close();
  }
});
