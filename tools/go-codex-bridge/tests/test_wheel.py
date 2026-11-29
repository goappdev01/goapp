"""The bare Git remote and Trello transport in these tests are disposable."""
import copy
import hashlib
import json
from pathlib import Path
import subprocess
import threading
import time
import unittest
from unittest.mock import patch

import test_bridge as fixtures
from factory import BOARD, QUEUE, CHECK, CHECK_V2, RECOVERY, NAMES, OWNER, INSTALL_CARDS
from puente import Bridge, BridgeError
from wheel_effects import WheelPublication, WheelEffects
from remote_panel import RemotePanel


TWO_STEPS = [
    "En «Reservas», abre la cita de prueba. Debe aparecer «Confirmar reserva».",
    "Pulsa «Cambiar hora». Debe abrirse el selector de horarios de esa cita.",
]
FIVE_STEPS = TWO_STEPS + [
    "Elige una franja disponible. La hora elegida debe aparecer seleccionada.",
    "Pulsa «Volver». La ficha debe mostrar la nueva hora y el mismo servicio.",
    "Cierra la ficha. Debe quedar visible el listado «Reservas».",
]
REAL_BATCH_IDS = (
    "6adf69637e874512e9bf216c",
    "6ae24a8eabdebf0d4b4f1910",
    "6ae29ecabe997961cb2afb79",
    "6ae2a09e067abd6d0ca70ed6",
    "6ae29ecd9c36cf72f5f8e389",
)
DIAGNOSTIC_TEXT = "Trabaja exclusivamente en modo inspección.\n- No modificar archivos.\n- No hacer commits ni publicaciones."


class WheelTests(unittest.TestCase):
    tearDown = fixtures.BridgeTests.tearDown

    def setUp(self):
        fixtures.BridgeTests.setUp(self)
        self.root = self.home/"sandbox"
        self.bare = self.home/"remote.git"
        self.files = ["artifacts/go-app-mobile/one.ts","artifacts/go-app-mobile/two.ts"]
        subprocess.run(["git","init","--bare",str(self.bare)],capture_output=True,check=True)
        self.git("init","-b","codex/test")
        self.git("config","user.name","Synthetic")
        self.git("config","user.email","test@example.invalid")
        self.git("config","core.autocrlf","false")
        for fname in self.files:
            path = self.root/fname
            path.parent.mkdir(exist_ok=True,parents=True)
            path.write_bytes(b"export default 0;\n")
        self.git("add",".")
        self.git("commit","-m","synthetic base")
        self.git("remote","add","origin",str(self.bare))
        self.git("push","origin","HEAD:main")
        self.cards = {}
        for i, digit in enumerate("ab",1):
            cid = digit*24
            self.cards[cid] = {"id":cid,"idBoard":BOARD,"idList":QUEUE,"name":f"A4 synthetic {digit}",
                               "shortLink":digit*8,"closed":False,"pos":i*1024,"desc":"","dateLastActivity":"initial",
                               "comments":[{"id":str(i)*24,"text":"Cambiar el archivo de prueba "+digit,"creatorId":OWNER}]}
        self.card_files = dict(zip(self.cards,self.files))
        self.changes=[]
        self.runs=[]
        self.prompts=[]
        self.lose_response=False
        self.lose_publication=False
        self.codex_state="available"
        self.codex_identity="synthetic-codex-account"
        self.confirmed_identity=None
        self.configure(self.bridge)

    def test_transient_trello_read_waits_without_conflicting_or_replaying(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("f"*64)
        with patch.object(wheel,"_check_card",side_effect=BridgeError("NETWORK_UNCERTAIN","Synthetic read failed")):
            outcome=wheel.tick()
        self.assertTrue(outcome.get("trello_retry"),outcome)
        self.assertTrue(wheel.enabled())
        self.assertFalse(self.runs or self.changes)

    def test_discordant_account_reads_wait_without_latching_session_change(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("f"*64)
        original=self.codex_identity
        self.codex_identity="transient-other-account"
        self.confirmed_identity=original
        outcome=wheel.tick()
        self.assertTrue(outcome.get("identity_retry"),outcome)
        self.assertTrue(wheel.enabled())
        self.assertFalse(self.runs or self.changes)
        self.codex_identity=original
        self.assertEqual(wheel._require_codex_identity(original),original)

    def test_two_matching_new_account_reads_keep_security_block(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("f"*64)
        self.codex_identity="new-account"
        self.confirmed_identity="new-account"
        outcome=wheel.tick()
        self.assertTrue(outcome.get("identity_retry"),outcome)
        self.assertTrue(wheel.enabled())
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_identity_observation SET first_seen=? WHERE id=1",(time.time()-31,))
            db.execute("UPDATE wheel_control SET retry_after=0 WHERE id=1")
        outcome=wheel.tick()
        self.assertEqual(outcome.get("paused"),"WHEEL_CODEX_SESSION_CHANGED")
        self.assertFalse(wheel.enabled())
        self.assertFalse(self.runs or self.changes)

    def test_short_matching_mismatch_recovers_without_rebinding(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("f"*64)
        original=self.codex_identity
        self.codex_identity=self.confirmed_identity="temporary-account"
        self.assertTrue(wheel.tick().get("identity_retry"))
        self.codex_identity=self.confirmed_identity=original
        self.assertEqual(wheel._require_codex_identity(original),original)
        with self.bridge.db() as db:
            self.assertFalse(db.execute("SELECT 1 FROM wheel_identity_observation WHERE id=1").fetchone())
        self.assertTrue(wheel.enabled())
        self.assertFalse(self.runs or self.changes)

    def git(self,*args):
        return subprocess.check_output(["git","-C",str(self.root),*args],text=True,stderr=subprocess.PIPE).strip()

    def configure(self,b):
        b.config["agents"]["4"]["sandbox"]="workspace-write"
        b.api=self.api
        b.read_card=lambda url,**kw:self.snapshot(url)
        b.owner_confirmation=lambda act,payload:self.prompts.append(act) is None
        b.git_state=lambda root,check_main=False: {"git":True,"head":self.git("rev-parse","HEAD"),
            "tracked_dirty":bool(self.git("status","--porcelain")),
            "origin_main":self.git("ls-remote","origin","refs/heads/main").split()[0]}
        b.run_codex=lambda payload:self.synthetic_codex(b,payload)
        b.codex_quota=lambda:({"state":self.codex_state},self.codex_identity)
        def fake_account():
            identity=self.codex_identity if self.confirmed_identity is None else self.confirmed_identity
            return identity,identity[:2]+"•••@e•••" if identity else None
        b.codex_account=fake_account
        launch=b.launch
        b.launch=lambda payload,approval:launch(payload,approval,background=False)
        b.factory._verify_metro=lambda sha,base,workspace,**kwargs: {"sha":sha,"checked_sources":2,"api":"fixture"}
        return b

    def api(self,path,params=None,method="GET",body=None,**kwargs):
        if path=="/1/members/me":return {"id":OWNER}
        if path.endswith("/lists"):return [{"id":k,"name":v} for k,v in NAMES.items()]
        if path=="/1/lists/"+QUEUE+"/cards":return [copy.deepcopy(c) for c in self.cards.values() if c["idList"]==QUEUE]
        if path=="/1/lists/"+CHECK+"/cards":return [copy.deepcopy(c) for c in self.cards.values() if c["idList"]==CHECK]
        if path=="/1/lists/"+CHECK_V2+"/cards":return [copy.deepcopy(c) for c in self.cards.values() if c["idList"]==CHECK_V2]
        if path=="/1/lists/"+RECOVERY+"/cards":return [copy.deepcopy(c) for c in self.cards.values() if c["idList"]==RECOVERY]
        if path.startswith("/1/actions/"):
            cid,text=next((c["id"],m["text"]) for c in self.cards.values() for m in c["comments"] if m["id"]==path.split("/")[-1])
            return {"data":{"card":{"id":cid},"text":text}}
        cid=path.split("/")[3]
        card=self.cards[cid]
        if method=="POST":
            self.changes.append((cid,"C"))
            comment={"id":hashlib.sha256((cid+":resultado").encode()).hexdigest()[:24],
                     "creatorId":OWNER,"text":body["text"]}
            card["comments"].append(comment)
            if self.lose_response:
                self.lose_response=False
                raise BridgeError("NETWORK_UNCERTAIN","Respuesta perdida")
            return comment
        if method=="PUT":
            self.changes.append((cid,"D"))
            card["idList"]=body["idList"]
            if body.get("pos")=="top":
                card["pos"]=min((item["pos"] for item in self.cards.values()
                                 if item["idList"]==body["idList"] and item["id"]!=cid),default=1024)-1
                self.cards=dict(sorted(self.cards.items(),key=lambda item:item[1]["pos"]))
            return copy.deepcopy(card)
        if path.endswith("/actions"):
            return [{"id":"9"*24,"type":"createCard","date":"2026-01-01","idMemberCreator":OWNER,"data":{"list":{"id":QUEUE}}}]
        return copy.deepcopy(card)

    def snapshot(self,url):
        card=copy.deepcopy(next(c for c in self.cards.values() if c["shortLink"]==url.split("/")[-1]))
        comments=card.pop("comments")
        return {"data":{"card":card,"comments":comments,"verification":{"stable_during_read":True,"pagination_exhausted":True}}}

    def synthetic_codex(self,b,payload):
        job=b.job(payload["job"])
        cid=job["data"]["source"]["card_id"]
        self.runs.append(cid)
        folder=b.home/"ejecuciones"/job["id"]
        folder.mkdir(exist_ok=True)
        if job["data"]["instruction"]==DIAGNOSTIC_TEXT:
            self.assertEqual(payload["sandbox"],"read-only")
            command, observed = "rg conversation", "conversation adapter found"
            report = {"working":"El adaptador de reservas está definido.",
                      "inactive":"El chat general requiere pruebas entre sesiones.",
                      "missing":"Falta verificar el envío entre dos cuentas.",
                      "changes":"Reutilizar el adaptador de transporte comprobado.",
                      "checks":[{"command":command,"observed":observed}]}
            item = {"type":"command_execution","status":"completed","exit_code":0,
                    "command":command,"aggregated_output":observed}
            (folder/"eventos.jsonl").write_text(json.dumps({"type":"item.completed","item":item})+"\n",encoding="utf-8")
            b.finish_job(job["id"],"completed",{"exit_code":0,"turn_completed":True,"file_change_events":0,
                "response":"GO_FACTORY_EVIDENCE: "+json.dumps({"validation":FIVE_STEPS})+
                           "\nGO_FACTORY_DIAGNOSIS: "+json.dumps(report)})
            return
        self.assertEqual(payload["sandbox"],"workspace-write")
        path=self.root/self.card_files[cid]
        path.write_bytes(b"export default 1;\n")
        lines = FIVE_STEPS if self.card_files[cid]==self.files[1] else TWO_STEPS
        state="awaiting_validation" if lines==FIVE_STEPS else "completed"
        b.finish_job(job["id"],state,{"exit_code":0,"failed_commands":1 if state=="awaiting_validation" else 0,
            "response":"GO_FACTORY_EVIDENCE: "+json.dumps({"validation":lines})})

    def decisions(self):
        rows=self.bridge.factory.wheel.review()["cards"]
        return [dict(card_id=c["card_id"],binding=c["binding"],allowed_files=[] if c.get("work_kind")=="diagnosis" else [self.files[i]],
                     test_files=[] if c.get("work_kind")=="diagnosis" else ["tests/sample.test.mjs"],backend_required=False,
                     operations=list("ACD" if c.get("work_kind")=="diagnosis" else "ABCD"),
                     expires_at=time.time()+3600,depends_on=[]) for i,c in enumerate(rows) if c["eligible"]]

    def test_two_consecutive_cycles_and_lost_comment_reply(self):
        decisions=self.decisions()
        decisions[1]["depends_on"]=[decisions[0]["card_id"]]
        wheel=self.bridge.factory.wheel
        wheel.approve(decisions)
        wheel.toggle(True)
        self.exercise_cycles(tuple(self.cards), expected_pause=None)

    def test_restart_preserves_pending_effects_and_never_resumes_automatically(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("6"*64)
        selected=wheel._live_selection({c["id"]:c for c in self.bridge.factory._cards()},wheel.live_policy())
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_grants SET state='working' WHERE grant_id=?",(selected["grant_id"],))
            db.execute("INSERT INTO wheel_stages(grant_id,letter,state,started) VALUES(?,'C','claimed','synthetic')",(selected["grant_id"],))
        before=(list(self.runs),list(self.changes))
        restored=Bridge(self.home,self.home/"private",fixtures.TestProtector(),actor=self.bridge.actor)
        restored=self.configure(restored)
        restored.factory.pause_on_startup()  # Same entrypoint as the real bridge server.
        wheel=restored.factory.wheel
        self.assertFalse(wheel.enabled())
        self.assertEqual(wheel.tick(),{"enabled":False})
        with self.assertRaises(BridgeError) as error: wheel.toggle(True)
        self.assertEqual(error.exception.code,"RECOVERY_PENDING")
        with restored.db() as db:
            self.assertEqual(db.execute("SELECT state FROM wheel_stages WHERE grant_id=?",(selected["grant_id"],)).fetchone()[0],"claimed")
        self.assertEqual((self.runs,self.changes),before)

    def exercise_cycles(self, ids, *, expected_pause, diagnosis_ids=()):
        wheel = self.bridge.factory.wheel
        self.lose_response=True
        self.lose_publication=True
        original=WheelPublication.git_command
        pushes=[]
        lose_next_read=False
        def git(operation,workspace,*args):
            nonlocal lose_next_read
            if args[:2]==("remote","get-url"):return "https://github.com/goappdev01/goapp.git\n"
            if args[:1]==("ls-remote",) and lose_next_read:
                lose_next_read=False
                raise BridgeError("REMOTE_MAIN_UNAVAILABLE","Synthetic lost push receipt")
            result=original(operation,workspace,*args)
            if args[:1]==("push",):
                pushes.append(args)
                if self.lose_publication:
                    self.lose_publication=False
                    lose_next_read=True
            return result
        def check(effect,row,grant,workspace):
            self.assertEqual((workspace/grant["allowed_files"][0]).read_text(),"export default 1;\n")
            return [{"check":"synthetic assertion","passed":True}]
        paused_between_cards=False
        with patch.object(WheelPublication,"git_command",git),patch.object(WheelEffects,"_dependencies"),patch.object(WheelEffects,"_tests",check):
            for _ in range(len(ids)*8):
                tick=wheel.tick()
                if tick.get("trello_retry"):
                    # Advance only the synthetic backoff; no wall-clock sleeps or live retries.
                    with self.bridge.db() as db:
                        db.execute("UPDATE wheel_control SET retry_after=0 WHERE id=1")
                self.assertFalse(tick.get("blocked") or tick.get("paused"),str(tick))
                if diagnosis_ids and tick.get("closed")==ids[0] and not paused_between_cards:
                    wheel.toggle(False)
                    self.assertEqual(wheel.tick(),{"enabled":False})
                    self.assertEqual(self.runs,[ids[0]])
                    wheel.toggle(True)
                    paused_between_cards=True
                if len(wheel.status()["grants"])==len(ids) and all(g["state"]=="closed" for g in wheel.status()["grants"]):
                    break
        self.assertEqual(self.prompts,["wheel-batch"])
        self.assertEqual(self.runs,list(ids))
        self.assertEqual(self.changes,[(cid,op) for cid in ids for op in "CD"])
        self.assertTrue(all(g["state"]=="closed" for g in wheel.status()["grants"]))
        for index,cid in enumerate(ids):
            card=self.cards[cid]
            steps=FIVE_STEPS if index==1 else TWO_STEPS
            self.assertEqual(card["idList"], CHECK)
            self.assertEqual(len(card["comments"]), 2)
            self.assertEqual(card["desc"], "")
            text = card["comments"][1]["text"]
            self.assertIn("COMPROBACIÓN RÁPIDA",text)
            self.assertIn("DÓNDE ENTRAR:",text)
            self.assertIn("QUÉ HACER:",text)
            self.assertIn("RESULTADO ESPERADO:",text)
            if cid in diagnosis_ids:
                self.assertIn("Cambios mínimos propuestos",text)
                self.assertIn(steps[0],text)
                self.assertNotIn("Publicación técnica correcta",text)
                grant=next(g for g in wheel.status()["grants"] if g["card_id"]==cid)
                self.assertEqual(grant["stages"][1]["receipt"]["publication"],"not_applicable")
                with self.bridge.db() as db:
                    self.assertIsNone(db.execute(
                        "SELECT approval_id FROM wheel_stages JOIN wheel_grants USING(grant_id) WHERE card_id=? AND letter='B'",(cid,)).fetchone()[0])
            else:
                self.assertIn(steps[0],text)
                self.assertIn("Validación física pendiente del propietario.",text)
        self.assertEqual(self.git("rev-list","--count","HEAD"),str(len(ids)-len(diagnosis_ids)+1))
        self.assertEqual(len(pushes),len(ids)-len(diagnosis_ids))
        self.assertEqual(self.git("ls-remote","origin","refs/heads/main").split()[0],self.git("rev-parse","HEAD"))
        if expected_pause:
            self.assertFalse(wheel.enabled())
            self.assertEqual(wheel.status()["reason"],expected_pause)
        if diagnosis_ids:
            self.assertTrue(paused_between_cards)

    def five_card_queue(self):
        self.bridge.config["protected_card_ids"]=[]
        self.cards.clear()
        for i,cid in enumerate(REAL_BATCH_IDS,1):
            self.cards[cid] = {"id":cid,"idBoard":BOARD,"idList":QUEUE,"name":f"A4 synthetic {i}",
                               "shortLink":cid[-8:],"closed":False,"pos":i*1024,"desc":"","dateLastActivity":"initial",
                               "comments":[{"id":str(i)*24,"text":f"Cambiar el archivo sintético {i}","creatorId":OWNER}]}
        self.files += [f"artifacts/go-app-mobile/{i}.ts" for i in range(3,6)]
        self.card_files = dict(zip(self.cards,self.files))
        for i in (6,7):
            cid = str(i)*24
            self.cards[cid] = {**self.cards[REAL_BATCH_IDS[-1]],"id":cid,"shortLink":cid[-8:],"idList":"v2",
                               "name":f"A4 synthetic V2 {i}","pos":i*1024}

    def test_five_frozen_cycles_stop_before_a_new_sixth_card(self):
        self.five_card_queue()
        self.cards[REAL_BATCH_IDS[1]]["comments"][0]["text"]=DIAGNOSTIC_TEXT
        wheel=self.bridge.factory.wheel
        wheel.pause("OWNER_PAUSED")
        batch=wheel.prepare_frozen_batch(list(REAL_BATCH_IDS))
        self.assertEqual([item["card_id"] for item in batch["cards"]],list(REAL_BATCH_IDS))
        self.assertEqual(batch["state"],"prepared")
        self.assertFalse(wheel.status()["grants"] or self.prompts or wheel.enabled())
        with self.assertRaises(BridgeError):wheel.toggle(True)
        with self.assertRaises(BridgeError):wheel.approve(self.decisions())
        decisions=self.decisions()
        with self.assertRaises(BridgeError):wheel.approve(decisions[::-1],start_frozen_batch=True)
        with self.assertRaises(BridgeError):wheel.approve(decisions[:-1],start_frozen_batch=True)
        old=self.cards[REAL_BATCH_IDS[0]]["comments"][0]
        old["text"]+="; instrucción cambiada"
        with self.assertRaises(BridgeError):wheel.approve(self.decisions(),start_frozen_batch=True)
        old["text"]=old["text"].split(";")[0]
        self.assertFalse(self.prompts or wheel.enabled())
        self.codex_state="limited"
        with self.assertRaisesRegex(BridgeError,"cuota"):wheel.approve(decisions,start_frozen_batch=True)
        self.assertFalse(self.prompts or wheel.enabled())
        self.codex_state="available"
        wheel.approve(decisions,start_frozen_batch=True)
        self.assertIsNone(wheel.status()["reason"])
        extra = "8"*24
        self.cards[extra] = {**self.cards["7"*24],"id":extra,"shortLink":extra[-8:],"idList":QUEUE,"pos":8192}
        self.exercise_cycles(REAL_BATCH_IDS,expected_pause="OWNER_FROZEN_BATCH_COMPLETE",diagnosis_ids=(REAL_BATCH_IDS[1],))
        self.assertEqual(self.cards[extra]["idList"],QUEUE)
        self.assertEqual([self.cards[str(i)*24]["idList"] for i in (6,7)],["v2","v2"])

    def test_four_card_draft_replaces_five_without_releasing_a_grant(self):
        self.five_card_queue()
        wheel=self.bridge.factory.wheel
        original=wheel.prepare_frozen_batch(list(REAL_BATCH_IDS))
        removed=REAL_BATCH_IDS[3]
        self.cards[removed]["idList"]="v2"
        ids=[card for card in REAL_BATCH_IDS if card!=removed]
        with self.assertRaises(BridgeError):
            wheel.prepare_frozen_batch(ids[::-1])
        prepared=wheel.prepare_frozen_batch(ids)
        self.assertNotEqual(prepared["id"],original["id"])
        self.assertEqual([card["card_id"] for card in prepared["cards"]],ids)
        self.assertEqual(prepared["state"],"prepared")
        self.assertFalse(wheel.status()["grants"] or self.prompts or wheel.enabled())

    def test_frozen_batch_keeps_reference_protected_and_diagnosis_read_only(self):
        self.five_card_queue()
        self.bridge.config["protected_card_ids"]=[REAL_BATCH_IDS[3]]
        self.cards[REAL_BATCH_IDS[1]]["comments"][0]["text"]=DIAGNOSTIC_TEXT
        wheel=self.bridge.factory.wheel
        batch=wheel.prepare_frozen_batch(list(REAL_BATCH_IDS))
        self.assertEqual([item["blocker"] for item in batch["cards"]],
                         [None,None,None,"REFERENCE_READ_ONLY",None])
        self.assertEqual(batch["cards"][1]["work_kind"],"diagnosis")
        self.assertEqual(wheel.prepare_frozen_batch(list(REAL_BATCH_IDS))["id"],batch["id"])
        decisions=[{"card_id":cid} for cid in REAL_BATCH_IDS]
        with self.assertRaises(BridgeError) as error:
            wheel.approve(decisions,start_frozen_batch=True)
        self.assertEqual(error.exception.code,"WHEEL_BATCH_BLOCKED")
        self.assertFalse(wheel.status()["grants"] or self.prompts or self.changes or self.runs)

    def test_frozen_batch_rechecks_session_quota_and_latest_instruction(self):
        self.five_card_queue()
        wheel=self.bridge.factory.wheel
        wheel.prepare_frozen_batch(list(REAL_BATCH_IDS))
        wheel.approve(self.decisions(),start_frozen_batch=True)
        wheel.toggle(False)
        account=self.codex_identity
        self.codex_identity="different-synthetic-account"
        with self.assertRaises(BridgeError) as error:
            wheel.toggle(True)
        self.assertEqual(error.exception.code,"WHEEL_CODEX_SESSION_CHANGED")
        self.codex_identity=None
        with self.assertRaises(BridgeError) as error:
            wheel.toggle(True)
        self.assertEqual(error.exception.code,"WHEEL_CODEX_AUTH")
        self.codex_identity=account
        self.codex_state="available"
        wheel.toggle(True)
        self.codex_state="limited"
        self.assertEqual(wheel.tick()["paused"],"WHEEL_CODEX_QUOTA")
        self.assertFalse(self.runs or self.changes)
        self.codex_state="available"
        wheel.toggle(True)
        self.cards[REAL_BATCH_IDS[0]]["comments"][0]["text"]+="; actualización que requiere nueva autorización"
        outcome=wheel.tick()
        self.assertEqual(outcome["card_blocked"],REAL_BATCH_IDS[0])
        self.assertEqual(outcome["reason"],"WHEEL_SUBJECT_CHANGED")
        self.assertTrue(wheel.enabled())
        self.assertFalse(self.runs or self.changes)

    def test_frozen_batch_continues_to_independent_card_after_diagnosis_error(self):
        self.five_card_queue()
        self.cards[REAL_BATCH_IDS[1]]["comments"][0]["text"]=DIAGNOSTIC_TEXT
        bridge=self.bridge
        wheel=bridge.factory.wheel
        wheel.prepare_frozen_batch(list(REAL_BATCH_IDS))
        wheel.approve(self.decisions(),start_frozen_batch=True)
        original=WheelPublication.git_command
        def git(pub,workspace,*args):
            if args[:2]==("remote","get-url"):return "https://github.com/goappdev01/goapp.git\n"
            return original(pub,workspace,*args)
        def execute(payload):
            cid=bridge.job(payload["job"])["data"]["source"]["card_id"]
            if cid==REAL_BATCH_IDS[0]:
                self.synthetic_codex(bridge,payload)
            else:
                self.runs.append(cid)
                bridge.finish_job(payload["job"],"completed",{"exit_code":0,"turn_completed":True,
                                                               "file_change_events":0,"response":"Informe sin comprobaciones."})
        bridge.run_codex=execute
        with patch.object(WheelPublication,"git_command",git),patch.object(WheelEffects,"_dependencies"),patch.object(WheelEffects,"_tests",return_value=[{"passed":True}]):
            for _ in range(40):
                wheel.tick()
                with self.bridge.db() as db:
                    diagnosis=db.execute("SELECT state FROM wheel_grants WHERE card_id=? ORDER BY attempt DESC LIMIT 1",
                                         (REAL_BATCH_IDS[1],)).fetchone()
                if diagnosis and diagnosis["state"]=="blocked":break
        self.assertTrue(wheel.enabled())
        self.assertEqual(diagnosis["state"],"blocked")
        self.assertEqual(wheel._trial_limit()["expected"],REAL_BATCH_IDS[2])
        self.assertEqual(self.runs,list(REAL_BATCH_IDS[:2]))
        self.assertEqual(self.changes,[(REAL_BATCH_IDS[0],op) for op in "CD"])

    def test_guide_requires_navigation_action_and_expected_result(self):
        effect = WheelEffects(self.bridge.factory)
        cases = (
            (["Pulsa el botón. Debe abrirse el selector."], False),
            (["Abre GO y pulsa el botón. Debe abrirse el selector."], False),
            (["En «Reservas», abre la ficha.", "Pulsa «Cambiar hora»."], False),
            (["En «Reservas» debe aparecer la hora."], False),
            (TWO_STEPS + ["Envía una credencial."], False),
            (TWO_STEPS, True),
            (FIVE_STEPS, True),
            (["Desde «Reservas», abre la cita. Debe aparecer el nombre del servicio."], True),
            (["Abre GO y entra en «Reservas». Debe aparecer la cita de prueba."], True),
        )
        for steps, accepted in cases:
            with self.subTest(steps=steps):
                job = {"id": "synthetic", "result": {"response":
                       "GO_FACTORY_EVIDENCE: " + json.dumps({"validation": steps})}}
                if accepted:
                    self.assertEqual(effect._validation(job), steps)
                else:
                    with self.assertRaises(BridgeError) as error:
                        effect._validation(job)
                    self.assertEqual(error.exception.code, "WHEEL_GUIDE_INVALID")

    def test_absent_or_declined_authorization_pauses_at_head(self):
        wheel=self.bridge.factory.wheel;wheel.toggle(True)
        self.assertEqual(wheel.tick()["paused"],"WHEEL_HEAD_PERMISSION_REQUIRED")
        ds=self.decisions();self.bridge.owner_confirmation=lambda *args:False
        with self.assertRaises(BridgeError):wheel.approve(ds)
        self.assertFalse(self.runs or self.changes)
        self.assertFalse(wheel.enabled())

    def test_tampered_grant_pauses_before_launch(self):
        wheel=self.bridge.factory.wheel
        wheel.approve(self.decisions())
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_grants SET terms=replace(terms,'one.ts','x.ts')")
        wheel.toggle(True)
        self.assertEqual(wheel.tick()["paused"],"WHEEL_GRANT_INTEGRITY")
        self.assertFalse(wheel.enabled() or self.runs)

    def test_self_installation_excluded_and_unknown_attempt_requires_review(self):
        f=self.bridge.factory
        for cid in INSTALL_CARDS:
            self.cards[cid]={**self.cards["a"*24],"id":cid,"pos":len(self.cards)*1024+1}
        with self.bridge.db() as db:
            db.execute("INSERT INTO factory_attempts(card_id,attempt,title,instruction_sha,state) VALUES(?,1,'prior','prior','running')",("a"*24,))
        reviewed=f.wheel.review()["cards"]
        self.assertEqual([r["card_id"] for r in reviewed],["a"*24,"b"*24])
        self.assertFalse(reviewed[0]["eligible"])
        self.assertTrue(reviewed[1]["eligible"])
        self.assertEqual(f._row("a"*24,1)["state"],"running")

    def test_terminal_block_reconciles_stale_running_attempt_without_losing_detail(self):
        wheel=self.bridge.factory.wheel
        decision=self.decisions()[0]
        wheel.approve([decision])
        with self.bridge.db() as db:
            grant=wheel._verified(db.execute("SELECT * FROM wheel_grants WHERE card_id=?",
                                             (decision["card_id"],)).fetchone())
            db.execute("INSERT INTO factory_attempts(card_id,attempt,title,instruction_sha,state,detail) "
                       "VALUES(?,1,'synthetic blocked attempt','sha','running','preserve-me')",
                       (decision["card_id"],))
        wheel._transition(grant,"blocked","FACTORY_JOB_FAILED")
        row=self.bridge.factory._row(decision["card_id"],1)
        self.assertEqual(row["state"],"blocked")
        self.assertIsNotNone(row["finished"])
        self.assertEqual(row["detail"],"preserve-me")
        wheel._transition(grant,"blocked","FACTORY_JOB_FAILED")
        with self.bridge.db() as db:
            reconciled=db.execute("SELECT count(*) FROM audit WHERE event='factory_attempt_reconciled'").fetchone()[0]
        self.assertEqual(reconciled,1)

    def test_expired_dependencies_and_pause(self):
        wheel=self.bridge.factory.wheel
        ds=self.decisions()
        ds[0]["depends_on"]=["b"*24]
        ds[1]["expires_at"]=time.time()+2
        wheel.approve(ds);wheel.toggle(True)
        with patch("wheel_queue.time.time",return_value=time.time()+5):
            self.assertEqual(wheel.tick()["paused"],"WHEEL_HEAD_DEPENDENCY_BLOCKED")
        wheel.toggle(False)
        self.assertFalse(wheel.tick()["enabled"] or self.runs)

    def test_credit_limit_suspends_and_does_not_repeat_the_previous_attempt(self):
        b=self.bridge; wheel=b.factory.wheel; wheel.approve(self.decisions());wheel.toggle(True)
        started=[]
        def quota(payload):
            started.append(payload["job"])
            (b.home/"ejecuciones"/payload["job"]).mkdir(exist_ok=True)
            b.finish_job(payload["job"],"failed",{"credit_limited":True,"quota_reset_at":time.time()+60})
        b.run_codex=quota
        with patch.object(WheelEffects,"_dependencies"):
            wheel.tick()
            self.assertEqual(wheel.tick()["blocked"],"CREDIT_LIMIT")
            self.assertFalse(wheel.enabled())
            wheel.resume_after_quota()
            self.assertFalse(wheel.enabled())
            with patch("wheel_queue.time.time",return_value=time.time()+120):
                wheel.resume_after_quota()
                self.assertFalse(wheel.enabled())
                wheel.tick()
        self.assertEqual(len(started),1)
        self.assertEqual(len(set(started)),1)

    def test_hosted_dependency_cannot_be_waived_and_infrastructure_needs_specific_review(self):
        wheel=self.bridge.factory.wheel
        self.cards["a"*24]["name"]="A4 Soporte real conectado"
        ds=self.decisions()
        with self.assertRaises(BridgeError) as err:wheel.approve(ds)
        self.assertEqual(err.exception.code,"WHEEL_HOSTED_PROOF_REQUIRED")
        ds[0]["backend_required"]=True
        ds[1]["allowed_files"]=["railway.json"]
        with self.assertRaises(BridgeError) as err:wheel.approve(ds)
        self.assertEqual(err.exception.code,"WHEEL_INFRASTRUCTURE_SCOPE")
        self.assertFalse(self.prompts)

    def test_private_pnpm_import_only_replaces_worktree_hard_link(self):
        import os
        shared=self.home/"package-cache"; shared.write_bytes(b"synthetic package")
        folder=self.root/"node_modules"/".pnpm"/"pkg@1"/"node_modules"/"pkg"
        folder.mkdir(parents=True)
        file=folder/"index.js";os.link(shared,file)
        effects=WheelEffects(self.bridge.factory)
        self.assertEqual(effects._private_import(self.root),1)
        self.assertEqual(shared.read_bytes(),file.read_bytes())
        self.assertFalse(os.path.samefile(shared,file))

    def test_missing_offline_tarball_uses_private_store_then_sandbox(self):
        from types import SimpleNamespace
        mobile=self.root/"artifacts/go-app-mobile"
        (mobile/"package.json").write_text('{"name":"synthetic"}',encoding="utf8")
        lock=self.root/"pnpm-lock.yaml"
        lock.write_text("lockfileVersion: '9.0'\n",encoding="utf8")
        cli=self.home/"bin/node_modules/pnpm/bin/pnpm.cjs"
        cli.parent.mkdir(parents=True)
        cli.write_text("",encoding="utf8")
        seen=[]

        def run(args,**kwargs):
            seen.append(args)
            if args[0]=="powershell.exe":
                return SimpleNamespace(returncode=0,stdout="0\n")
            if "fetch" in args:
                self.assertIn("--frozen-lockfile",args)
                self.assertIn("--ignore-scripts",args)
                self.assertEqual(args[args.index("--store-dir")+1],str(self.root/".cache/pnpm-store"))
                return SimpleNamespace(returncode=0)
            self.assertEqual(args[1],"sandbox")
            if "-e" in args:
                return SimpleNamespace(returncode=0)
            self.assertIn("--offline",args)
            self.assertIn("--config.package-import-method=copy",args)
            if len([call for call in seen if "install" in call])==1:
                kwargs["stdout"].write(b"ERR_PNPM_NO_OFFLINE_TARBALL\n")
                return SimpleNamespace(returncode=1)
            self.assertIn("--store-dir",args)
            for path in (mobile/"node_modules/typescript/bin/tsc",mobile/"node_modules/expo/bin/cli"):
                path.parent.mkdir(parents=True,exist_ok=True)
                path.write_text("synthetic",encoding="utf8")
            return SimpleNamespace(returncode=0)

        with patch("wheel_effects.shutil.which",side_effect=lambda name:str(self.home/"bin/pnpm.cmd") if name=="pnpm.cmd" else str(self.home/"bin/node.exe")),\
             patch("wheel_effects.subprocess.run",side_effect=run):
            WheelEffects(self.bridge.factory)._dependencies(self.root,"synthetic")
        self.assertEqual(["fetch" in args for args in seen],[False,False,True,False,False])
        self.assertEqual(lock.read_text(encoding="utf8"),"lockfileVersion: '9.0'\n")

    def test_private_fetch_timeout_is_individual_only_after_install_stops(self):
        from types import SimpleNamespace
        mobile=self.root/"artifacts/go-app-mobile"
        (mobile/"package.json").write_text('{"name":"synthetic"}',encoding="utf8")
        lock=self.root/"pnpm-lock.yaml"
        lock.write_text("lockfileVersion: '9.0'\n",encoding="utf8")
        cli=self.home/"bin/node_modules/pnpm/bin/pnpm.cjs"
        cli.parent.mkdir(parents=True)
        cli.write_text("",encoding="utf8")
        def run(args,**kwargs):
            if args[0]=="powershell.exe":
                return SimpleNamespace(returncode=0,stdout="0\n")
            if "fetch" in args:
                raise subprocess.TimeoutExpired(args,600)
            kwargs["stdout"].write(b"ERR_PNPM_NO_OFFLINE_TARBALL\n")
            return SimpleNamespace(returncode=1)
        for idle,code in ((True,"WHEEL_DEPENDENCIES"),(False,"WHEEL_INSTALL_UNCERTAIN")):
            with self.subTest(idle=idle), \
                 patch("wheel_effects.shutil.which",side_effect=lambda name:str(self.home/"bin/pnpm.cmd") if name=="pnpm.cmd" else str(self.home/"bin/node.exe")), \
                 patch("wheel_effects.subprocess.run",side_effect=run), \
                 patch.object(WheelEffects,"installation_idle",return_value=idle):
                with self.assertRaises(BridgeError) as error:
                    WheelEffects(self.bridge.factory)._dependencies(self.root,"synthetic")
                self.assertEqual(error.exception.code,code)
        self.assertEqual(lock.read_text(encoding="utf8"),"lockfileVersion: '9.0'\n")

    def test_readable_dependencies_are_reused_without_install(self):
        mobile=self.root/"artifacts/go-app-mobile"
        (mobile/"package.json").write_text('{"name":"synthetic"}',encoding="utf8")
        (self.root/"pnpm-lock.yaml").write_text("lockfileVersion: '9.0'\n",encoding="utf8")
        for relative in ("typescript/bin/tsc","expo/bin/cli"):
            path=mobile/"node_modules"/relative
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_text("synthetic",encoding="utf8")
        with patch.object(WheelEffects,"_readable_packages",return_value=True), \
             patch("wheel_effects.subprocess.run") as run:
            WheelEffects(self.bridge.factory)._dependencies(self.root,"synthetic")
        run.assert_not_called()

    def test_trello_read_failure_retries_without_disabling_or_repeating_writes(self):
        wheel=self.bridge.factory.wheel
        wheel.approve(self.decisions())
        wheel.toggle(True)
        reads=[]
        def unavailable():
            reads.append(True)
            raise BridgeError("NETWORK_UNCERTAIN","Synthetic Trello outage")
        with patch.object(self.bridge.factory,"_cards",side_effect=unavailable):
            result=wheel.tick()
            self.assertTrue(result["trello_retry"])
            self.assertGreaterEqual(result["retry_after"]-time.time(),29)
            self.assertLessEqual(result["retry_after"]-time.time(),31)
            self.assertTrue(wheel.enabled())
            self.assertEqual(len(reads),1)
            self.assertTrue(wheel.tick()["trello_retry"])
            self.assertEqual(len(reads),1)
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_control SET retry_after=0 WHERE id=1")
        with patch.object(self.bridge.factory,"_cards",side_effect=unavailable):
            self.assertTrue(wheel.tick()["trello_retry"])
        self.assertEqual(len(reads),2)
        self.assertEqual(self.changes,[])
        self.assertEqual(self.runs,[])
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_control SET retry_after=0 WHERE id=1")
        with patch.object(wheel,"_trial_limit",return_value={"waiting":"synthetic"}):
            self.assertEqual(wheel.tick()["waiting"],"synthetic")
        with self.bridge.db() as db:
            self.assertEqual(db.execute("SELECT reason,retry_after FROM wheel_control WHERE id=1").fetchone()[:],
                             (None,0))
        self.assertTrue(wheel.enabled())
        with patch.object(wheel,"_trial_limit",side_effect=BridgeError("NETWORK_UNCERTAIN","Synthetic mid-cycle read")):
            self.assertTrue(wheel.tick()["trello_retry"])
        self.assertTrue(wheel.enabled())

    def test_trello_failure_before_write_waits_then_resumes_same_card(self):
        self.cards.pop("b"*24)
        wheel=self.bridge.factory.wheel
        wheel.approve(self.decisions())
        wheel.toggle(True)
        original=WheelEffects.perform
        failures=[]
        def perform(effect,letter,row,grant,permit):
            if letter=="C" and not failures:
                failures.append(True)
                raise BridgeError("NETWORK_UNCERTAIN","Synthetic Trello outage before write")
            return original(effect,letter,row,grant,permit)
        original_git=WheelPublication.git_command
        def git(pub,workspace,*args):
            if args[:2]==("remote","get-url"):
                return "https://github.com/goappdev01/goapp.git\n"
            return original_git(pub,workspace,*args)
        with patch.object(wheel,"_preflight"),patch.object(WheelPublication,"git_command",git),\
             patch.object(WheelEffects,"_dependencies"),patch.object(WheelEffects,"_tests",return_value=[{"passed":True}]),\
             patch.object(WheelEffects,"perform",perform):
            for _ in range(12):
                result=wheel.tick()
                if result.get("trello_retry"):
                    break
            self.assertEqual(len(failures),1)
            self.assertTrue(result["trello_retry"])
            self.assertTrue(wheel.enabled())
            self.assertEqual(self.changes,[])
            with self.bridge.db() as db:
                db.execute("UPDATE wheel_control SET retry_after=0 WHERE id=1")
            for _ in range(8):
                result=wheel.tick()
                if result.get("closed"):
                    break
            self.assertEqual(result.get("closed"),"a"*24)
        self.assertEqual(self.changes,[("a"*24,"C"),("a"*24,"D")])
        self.assertEqual(self.runs,["a"*24])

    def test_lost_trello_comment_response_reconciles_without_duplicate(self):
        self.cards.pop("b"*24)
        self.lose_response=True
        wheel=self.bridge.factory.wheel
        wheel.approve(self.decisions())
        wheel.toggle(True)
        original_git=WheelPublication.git_command
        def git(pub,workspace,*args):
            if args[:2]==("remote","get-url"):
                return "https://github.com/goappdev01/goapp.git\n"
            return original_git(pub,workspace,*args)
        with patch.object(wheel,"_preflight"),patch.object(WheelPublication,"git_command",git),\
             patch.object(WheelEffects,"_dependencies"),patch.object(WheelEffects,"_tests",return_value=[{"passed":True}]):
            for _ in range(12):
                result=wheel.tick()
                if result.get("trello_retry"):
                    break
            self.assertTrue(result["trello_retry"])
            self.assertTrue(wheel.enabled())
            self.assertEqual(self.changes,[("a"*24,"C")])
            with self.bridge.db() as db:
                db.execute("UPDATE wheel_control SET retry_after=0 WHERE id=1")
            for _ in range(8):
                result=wheel.tick()
                if result.get("closed"):
                    break
            self.assertEqual(result.get("closed"),"a"*24)
        self.assertEqual(self.changes,[("a"*24,"C"),("a"*24,"D")])
        self.assertEqual(len(self.cards["a"*24]["comments"]),2)

    def test_a_known_failed_patch_is_preserved_and_queue_stops_at_head(self):
        wheel=self.bridge.factory.wheel
        wheel.approve(self.decisions());wheel.toggle(True)
        original_run=self.bridge.run_codex
        def fail_first(payload):
            original_run(payload)
            job=self.bridge.job(payload["job"])
            if job["data"]["source"]["card_id"].startswith("a"):
                self.bridge.finish_job(job["id"],"failed",job["result"])
        self.bridge.run_codex=fail_first
        original_git=WheelPublication.git_command
        def git(pub,workspace,*args):
            if args[:2]==("remote","get-url"):
                return "https://github.com/goappdev01/goapp.git\n"
            return original_git(pub,workspace,*args)
        with patch.object(WheelPublication,"git_command",git),patch.object(WheelEffects,"_dependencies"),patch.object(WheelEffects,"_tests",return_value=[{"passed":True}]):
            for _ in range(15):
                wheel.tick()
                if any(g["state"]=="closed" for g in wheel.status()["grants"]):
                    break
        row=self.bridge.factory._row("a"*24,1)
        review=json.loads(row["detail"])["local_review"]
        self.assertFalse(review["published"])
        self.assertTrue(self.git("show",review["checkpoint_sha"]+":"+self.files[0]).endswith("1;"))
        self.assertTrue((self.home/"ejecuciones"/row["job_id"]/"revision-local"/"cambio.patch").is_file())
        self.assertTrue(self.git("show","HEAD:"+self.files[0]).endswith("0;"))
        self.assertEqual(self.changes,[])
        self.assertEqual(self.cards["a"*24]["idList"],QUEUE)
        self.assertEqual(self.git("status","--porcelain"),"")

    def test_missing_hosted_verification_stops_entire_queue(self):
        wheel=self.bridge.factory.wheel
        decisions=self.decisions()
        decisions[0]["backend_required"]=True
        wheel.approve(decisions);wheel.toggle(True)
        outcome=wheel.tick()
        self.assertEqual(outcome["blocked"],"WHEEL_HOSTED_PROOF_REQUIRED")
        self.assertFalse(self.runs)
        self.assertEqual(self.git("status","--porcelain"),"")
        with patch.object(WheelEffects,"_dependencies"):
            self.assertEqual(wheel.tick(),{"enabled":False})
        self.assertEqual(self.runs,[])

    def test_state_changes_or_uncertain_execution_cannot_grant_another_launch(self):
        b=self.bridge;wheel=b.factory.wheel;decisions=self.decisions();wheel.approve(decisions);wheel.toggle(True)
        with patch.object(WheelEffects,"_dependencies",side_effect=BridgeError("WHEEL_DEPENDENCIES","unavailable")):
            self.assertEqual(wheel.tick()["blocked"],"WHEEL_DEPENDENCIES")
        self.assertEqual(wheel.status()["grants"][-1]["state"],"blocked")
        self.assertFalse(self.runs)
        with self.assertRaises(BridgeError):
            wheel.approve(decisions[:1])

    def test_changed_and_new_tests_join_initial_regressions_without_duplicates(self):
        base="artifacts/go-app-mobile/tests/"
        names=[base+"initial.test.mjs",base+"changed.test.mjs",base+"added.test.mjs"]
        for name in names[:2]:
            path=self.root/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_text("// original\n")
        self.git("add",".");self.git("commit","-m","synthetic tests")
        for name in names[1:]:
            (self.root/name).write_text("// modified or new\n")
        outside=self.root/"other/tests/outside.test.mjs"
        outside.parent.mkdir(parents=True);outside.write_text("// not approved\n")
        grant={"allowed_files":["artifacts/go-app-mobile/"],"test_files":[names[0],names[1]]}
        selected=WheelEffects(self.bridge.factory)._test_files(grant,self.root)
        self.assertEqual(selected,["tests/initial.test.mjs","tests/changed.test.mjs","tests/added.test.mjs"])

    def test_missing_initial_regressions_require_actual_new_tests_before_publication(self):
        effect=WheelEffects(self.bridge.factory)
        grant={"allowed_files":["artifacts/go-app-mobile/"],"test_files":[]}
        with self.assertRaises(BridgeError) as missing:
            effect._test_files(grant,self.root)
        self.assertEqual(missing.exception.code,"WHEEL_TEST_MISSING")
        path=self.root/"artifacts/go-app-mobile/tests/new.test.mjs"
        path.parent.mkdir(parents=True);path.write_text("// synthetic regression\n")
        self.assertEqual(effect._test_files(grant,self.root),["tests/new.test.mjs"])

    def test_review_suggests_service_and_landing_regressions_without_technical_entry(self):
        from wheel_queue import Wheel
        tracked=["artifacts/go-app-mobile/tests/booking-services.test.mjs",
                 "artifacts/go-app-mobile/tests/booking-assistant.test.mjs",
                 "artifacts/go-app-mobile/tests/action-completion.test.mjs"]
        service=Wheel._suggestions(tracked,"A4 Optimizar pantalla Servicios","Cambiar disposición visual")
        self.assertEqual(service["suggested_files"],["artifacts/go-app-mobile/"])
        self.assertEqual(service["suggested_test_files"],tracked[:2])
        landing=Wheel._suggestions(tracked,"A4 Landing","Cambiar disposición visual")
        self.assertEqual(landing["suggested_test_files"],tracked[2:])



    def test_preselected_later_card_never_jumps_unapproved_head(self):
        w=self.bridge.factory.wheel;w.approve(self.decisions()[1:]);w.toggle(True)
        self.assertEqual(w.tick()["card_id"],"a"*24)
        self.assertFalse(self.runs or self.changes)
        self.assertFalse(w.enabled())

    def test_incompatible_first_card_blocks_without_filtering_it_out(self):
        self.cards["a"*24]["name"]="A2 incompatible"
        review=self.bridge.factory.wheel.review()["cards"]
        self.assertEqual(review[0]["card_id"],"a"*24)
        self.assertFalse(review[0]["eligible"])
        self.bridge.factory.wheel.toggle(True)
        self.assertEqual(self.bridge.factory.wheel.tick()["card_id"],"a"*24)
        self.assertFalse(self.runs)

    def test_reorder_during_active_execution_finishes_only_that_card(self):
        w=self.bridge.factory.wheel;w.approve(self.decisions());w.toggle(True)
        original_git=WheelPublication.git_command
        def git(pub,workspace,*args):
            if args[:2]==("remote","get-url"):return "https://github.com/goappdev01/goapp.git\n"
            return original_git(pub,workspace,*args)
        with patch.object(WheelPublication,"git_command",git),patch.object(WheelEffects,"_dependencies"),patch.object(WheelEffects,"_tests",return_value=[{"passed":True}]):
            self.assertTrue(w.tick()["again"])
            self.cards["b"*24]["pos"]=512
            old_api=self.bridge.api
            def ordered(path,*args,**kwargs):
                result=old_api(path,*args,**kwargs)
                return sorted(result,key=lambda c:c["pos"]) if path=="/1/lists/"+QUEUE+"/cards" else result
            self.bridge.api=ordered
            # Reordering cannot change the original instruction or its destinations.
            for _ in range(10):
                result=w.tick()
                self.assertFalse(result.get("blocked") or result.get("paused"),str(result))
                if result.get("closed"):break
            self.assertEqual(self.runs,["a"*24])
            # The next grant's changed position requires fresh review, not an old selection.
            self.assertEqual(w.tick()["blocked"],"WHEEL_SUBJECT_CHANGED")
            self.assertEqual(self.runs,["a"*24])

    def test_credit_checkpoint_keeps_session_changes_and_unconsumed_permissions(self):
        b=self.bridge;w=b.factory.wheel;w.approve(self.decisions());w.toggle(True)
        def quota(payload):
            self.runs.append("a"*24)
            (self.root/self.files[0]).write_text("export default 2;\n")
            with b.db() as db:db.execute("UPDATE jobs SET session_id='exact-session' WHERE id=?",(payload["job"],))
            b.finish_job(payload["job"],"failed",{"credit_limited":True,"quota_reset_at":time.time()-1})
        b.run_codex=quota
        with patch.object(WheelEffects,"_dependencies"):
            w.tick();self.assertEqual(w.tick()["blocked"],"CREDIT_LIMIT")
        self.assertTrue((self.root/self.files[0]).read_text().endswith("2;\n"))
        with b.db() as db:
            snap=json.loads(db.execute("SELECT snapshot FROM wheel_checkpoints WHERE phase='CREDIT_LIMIT'").fetchone()[0])
            self.assertEqual(snap["job"]["session_id"],"exact-session")
            self.assertEqual(snap["authorization"]["operations"],list("ABCD"))
            self.assertEqual([s["letter"] for s in snap["stages"]],["A"])
        w.resume_after_quota();self.assertFalse(w.enabled())
        restarted=Bridge(self.home,self.home/"private",fixtures.TestProtector(),actor=self.bridge.actor);self.configure(restarted)
        self.assertFalse(restarted.factory.wheel.enabled())
        self.assertEqual(restarted.factory.wheel.tick(),{"enabled":False})
        self.assertEqual(self.runs,["a"*24]);self.assertFalse(self.changes)

    def trial(self):
        w=self.bridge.factory.wheel;ds=self.decisions();w.approve(ds)
        with self.bridge.db() as db:
            rows=db.execute("SELECT * FROM wheel_grants ORDER BY rowid").fetchall()
            cards=[{k:json.loads(r["terms"])[k] for k in ["card_id","grant_id","instruction_sha"]} for r in rows]
            doc={"maximum_cards":2,"actor":self.bridge.actor,"cards":cards,"expires_at":time.time()+3600}
            db.execute("INSERT INTO wheel_trials VALUES(?,?,?,?,?)",("two-only",json.dumps(doc),self.bridge.sign(doc),"active","now"))
        return w

    def test_two_cycle_trial_pauses_immediately_and_cannot_start_third(self):
        w=self.trial();w.toggle(True)
        original=WheelPublication.git_command
        def git(pub,workspace,*args):
            if args[:2]==("remote","get-url"):return "https://github.com/goappdev01/goapp.git\n"
            return original(pub,workspace,*args)
        with patch.object(WheelPublication,"git_command",git),patch.object(WheelEffects,"_dependencies"),patch.object(WheelEffects,"_tests",return_value=[{"passed":True}]):
            for _ in range(20):
                result=w.tick();self.assertFalse(result.get("blocked"),str(result))
                if not w.enabled():break
        self.assertEqual(self.runs,["a"*24,"b"*24]);self.assertEqual(len(self.changes),4)
        self.assertFalse(w.enabled());w.toggle(True)
        self.assertEqual(w.tick()["paused"],"OWNER_TWO_CARD_TRIAL_COMPLETE")
        self.assertEqual(self.runs,["a"*24,"b"*24])

    def test_two_cycle_trial_refuses_different_head(self):
        w=self.trial();self.cards["a"*24]["pos"]=2500
        self.cards={k:v for k,v in sorted(self.cards.items(),key=lambda pair:pair[1]["pos"])}
        w.toggle(True);self.assertEqual(w.tick()["paused"],"WHEEL_TRIAL_ORDER_CHANGED")
        self.assertFalse(self.runs or self.changes)

    def test_recovered_tests_are_reused_only_for_signed_identical_source_and_events(self):
        import hashlib
        job=self.bridge.prepare_text("Synthetic recovered instruction","4")
        data=self.bridge.job(job["id"])["data"]
        folder=self.home/"ejecuciones"/job["id"];(folder/"revision-local").mkdir(parents=True)
        events=folder/"eventos.jsonl";events.write_text('{"type":"synthetic"}\n')
        checks=[{"check":label,"passed":True} for label in ["test","typescript","ios"]]
        doc={"job":job["id"],"instruction_sha":data["instruction_sha256"],"base_sha":self.git("rev-parse","HEAD"),
             "patch_sha256":self.bridge.factory.digest(self.git("diff","--binary","HEAD")),
             "events_sha256":hashlib.sha256(events.read_bytes()).hexdigest(),
             "files":{self.files[0]:hashlib.sha256((self.root/self.files[0]).read_bytes()).hexdigest()},
             "tests":checks,"validation":TWO_STEPS}
        record={"receipt":doc,"mac":self.bridge.sign(doc)};receipt=folder/"revision-local/validacion-recuperada.json"
        receipt.write_text(json.dumps(record));effect=WheelEffects(self.bridge.factory)
        row={"job_id":job["id"],"before_sha":doc["base_sha"]};grant={"instruction_sha":doc["instruction_sha"]}
        with patch.object(effect,"_test_files",side_effect=AssertionError("Tests must not run again")):
            self.assertEqual(effect._tests(row,grant,self.root),checks)
        self.assertEqual(effect._validation(self.bridge.job(job["id"])),doc["validation"])
        (self.root/self.files[0]).write_text("changed")
        with self.assertRaises(BridgeError) as changed:effect._tests(row,grant,self.root)
        self.assertEqual(changed.exception.code,"WHEEL_RECOVERY_CHANGED")
        record["receipt"]["tests"][0]["passed"]=False;receipt.write_text(json.dumps(record))
        with self.assertRaises(BridgeError) as forged:effect._tests(row,grant,self.root)
        self.assertEqual(forged.exception.code,"WHEEL_RECOVERY_INVALID")

    def test_owner_live_queue_ignores_legacy_agent_title_and_materializes_once(self):
        first=self.cards["a"*24]
        first["name"]="A2 antigua etiqueta de agente"
        first["comments"].append({"id":"f"*24,"text":"Cambiar únicamente el archivo de prueba sintético.",
                                  "creatorId":OWNER,"date":"2026-11-16T14:00:00.000Z"})
        wheel=self.bridge.factory.wheel
        wheel.activate_live("e"*64)
        self.assertTrue(wheel.enabled())
        self.assertTrue(wheel.status()["live_queue_authorized"])
        cards={c["id"]:c for c in self.bridge.factory._cards()}
        selected=wheel._live_selection(cards,wheel.live_policy())
        self.assertEqual(selected["expected"],first["id"])
        with self.bridge.db() as db:
            rows=list(db.execute("SELECT * FROM wheel_grants WHERE card_id=?",(first["id"],)))
        self.assertEqual(len(rows),1)
        grant=wheel._verified(rows[0])
        self.assertEqual(grant["agent"],"4")
        self.assertEqual(grant["operations"],list("ABCD"))
        self.assertEqual(grant["comment_ids"],["f"*24])
        self.assertEqual(grant["instruction_sha"],self.bridge.factory.digest(first["comments"][-1]["text"]))
        wheel._live_selection(cards,wheel.live_policy())
        with self.bridge.db() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM wheel_grants WHERE card_id=?",
                                        (first["id"],)).fetchone()[0],1)
        wheel.revoke_live()
        self.assertFalse(wheel.enabled())

    def test_live_queue_skips_blocked_card_and_rechecks_new_order(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("d"*64)
        cards={c["id"]:c for c in self.bridge.factory._cards()}
        first=wheel._live_selection(cards,wheel.live_policy())
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_grants SET state='blocked',reason='WHEEL_TEST_FAILED' WHERE grant_id=?",
                       (first["grant_id"],))
        second=wheel._live_selection(cards,wheel.live_policy())
        self.assertEqual(second["expected"],"b"*24)
        self.cards["a"*24]["pos"]=3072
        self.cards=dict(sorted(self.cards.items(),key=lambda item:item[1]["pos"]))
        selected=wheel._live_selection({c["id"]:c for c in self.bridge.factory._cards()},wheel.live_policy())
        self.assertEqual(selected["expected"],"b"*24)

    def test_live_instruction_uses_latest_date_only_and_rejects_result_comment(self):
        first=self.cards["a"*24]
        old=first["comments"][0]
        old["date"]="2026-01-01T00:00:00.000Z"
        history=[{"id":f"{i:024x}","text":"Cambiar una versión histórica del archivo.",
                  "creatorId":OWNER,"date":f"2026-02-{i:02d}T00:00:00.000Z"} for i in range(1,20)]
        latest={"id":"0"*24,"text":"Cambiar únicamente la versión vigente del archivo.",
                "creatorId":OWNER,"date":"2026-11-16T15:00:00.000Z"}
        first["comments"]=[latest,*reversed(history),old]  # The API order is intentionally inverted.
        wheel=self.bridge.factory.wheel
        wheel.activate_live("f"*64)
        cards={c["id"]:c for c in self.bridge.factory._cards()}
        selected=wheel._live_selection(cards,wheel.live_policy())
        with self.bridge.db() as db:
            grant=wheel._verified(db.execute("SELECT * FROM wheel_grants WHERE grant_id=?",
                                     (selected["grant_id"],)).fetchone())
        self.assertEqual(grant["comment_ids"],[latest["id"]])
        self.assertEqual(wheel._subject(cards[first["id"]])[1]["instruction"],latest["text"])
        latest["text"]="Cambiar un archivo distinto al autorizado."
        with self.assertRaises(BridgeError) as changed:
            wheel._check_card(grant,first)
        self.assertEqual(changed.exception.code,"WHEEL_SUBJECT_CHANGED")
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_grants SET state='blocked' WHERE grant_id=?",(grant["grant_id"],))
        second=self.cards["b"*24]
        second["comments"].append({"id":"e"*24,"text":"RESULTADO: sin instrucción nueva.",
                                   "creatorId":OWNER,"date":"2026-11-16T16:00:00.000Z"})
        self.assertEqual(wheel._live_selection(cards,wheel.live_policy())["waiting"],"NO_SAFE_ELIGIBLE_CARD")
        self.assertFalse(self.runs or self.changes)

    def test_description_metadata_does_not_hide_latest_owner_instruction(self):
        first=self.cards["a"*24]
        first["desc"]="El prompt vigente está en el comentario; esta descripción es contexto."
        latest={"id":"f"*24,"text":"Corregir únicamente la calculadora vigente y comprobar el resultado.",
                "creatorId":OWNER,"date":"2026-11-16T15:00:00.000Z"}
        first["comments"].append(latest)
        wheel=self.bridge.factory.wheel
        wheel.activate_live("f"*64)
        cards={c["id"]:c for c in self.bridge.factory._cards()}
        selected=wheel._live_selection(cards,wheel.live_policy())
        self.assertEqual(selected["expected"],first["id"])
        with self.bridge.db() as db:
            grant=wheel._verified(db.execute("SELECT * FROM wheel_grants WHERE grant_id=?",
                                     (selected["grant_id"],)).fetchone())
        self.assertEqual(grant["comment_ids"],[latest["id"]])
        with patch.object(wheel,"_verified",return_value={**grant,"live_return":True}):
            subject,current=wheel._subject(cards[first["id"]])
        self.assertFalse(current["live_return"])
        self.assertTrue(subject["live_return"])
        WheelEffects(self.bridge.factory)._snapshot(first["id"])
        first["desc"]="Cambió la descripción durante la lectura."
        with self.assertRaises(BridgeError) as changed:
            wheel._subject(cards[first["id"]])
        self.assertEqual(changed.exception.code,"FACTORY_CARD_CHANGED")
        self.assertFalse(self.runs or self.changes)

    def test_unstarted_card_context_recovers_same_job_and_checkpoint(self):
        first=self.cards["a"*24]
        first["desc"]="La instrucción vigente está en el comentario."
        wheel=self.bridge.factory.wheel
        wheel.activate_live("f"*64)
        cards={c["id"]:c for c in self.bridge.factory._cards()}
        selected=wheel._live_selection(cards,wheel.live_policy())
        with self.bridge.db() as db:
            saved=db.execute("SELECT * FROM wheel_grants WHERE grant_id=?",(selected["grant_id"],)).fetchone()
            grant=wheel._verified(saved)
        spec=wheel._check_card(grant,cards[first["id"]])
        self.bridge.safety.card(first["id"])
        job=self.bridge.prepare_text(spec["instruction"],"4",{"source":"verified-queue",
            "card_id":first["id"],"attempt":1,"board_id":BOARD,"list_id":QUEUE,
            "comment_ids":spec["comment_ids"]})
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_grants SET state='working' WHERE grant_id=?",(grant["grant_id"],))
            db.execute("INSERT INTO factory_attempts(card_id,attempt,title,instruction_sha,state,job_id,detail) "
                       "VALUES(?,?,?,?,?,?,?)",(first["id"],1,first["name"],spec["instruction_sha"],
                       "blocked",job["id"],json.dumps({"blocked_reason":"CARD_CONTEXT_INVALID"})))
            db.execute("UPDATE jobs SET state='blocked',result=? WHERE id=?",
                       (json.dumps({"classification_reason":"CARD_CONTEXT_INVALID",
                                    "programming_started":False}),job["id"]))
            for letter in "AC":
                db.execute("INSERT INTO wheel_stages(grant_id,letter,state,started) VALUES(?,?,'claimed','now')",
                           (grant["grant_id"],letter))
            for phase in ("CARD_CONTEXT_INVALID","question-claimed:C"):
                db.execute("INSERT INTO wheel_checkpoints(grant_id,phase,created,snapshot) VALUES(?,?,'now','{}')",
                           (grant["grant_id"],phase))
        first["comments"].append({"id":"f"*24,"text":"Cambiar ahora otra instrucción completa.",
                                  "creatorId":OWNER,"date":"2026-11-16T23:00:00.000Z"})
        with self.assertRaises(BridgeError):
            wheel.reconcile_unstarted_card_context(saved,cards[first["id"]])
        self.assertEqual(self.bridge.job(job["id"])["state"],"blocked")
        first["comments"].pop()
        with self.bridge.db() as db:
            db.execute("INSERT INTO factory_questions(id,grant_id,document,signature,state,created) "
                       "VALUES(?,?, '{}','test','waiting','now')",("q"*24,grant["grant_id"]))
        self.assertFalse(wheel.reconcile_unstarted_card_context(saved,cards[first["id"]]))
        with self.bridge.db() as db:
            db.execute("DELETE FROM factory_questions WHERE grant_id=?",(grant["grant_id"],))
        self.assertTrue(wheel.reconcile_unstarted_card_context(saved,cards[first["id"]]))
        with self.bridge.db() as db:
            self.assertEqual(db.execute("SELECT state FROM jobs WHERE id=?",(job["id"],)).fetchone()[0],"prepared")
            self.assertEqual(db.execute("SELECT state FROM factory_attempts WHERE card_id=?",(first["id"],)).fetchone()[0],"prepared")
            self.assertFalse(db.execute("SELECT 1 FROM wheel_stages WHERE grant_id=?",(grant["grant_id"],)).fetchone())
            self.assertEqual([r[0] for r in db.execute("SELECT phase FROM wheel_checkpoints WHERE grant_id=? ORDER BY id",
                                                       (grant["grant_id"],))][-2:],
                             ["CARD_CONTEXT_INVALID","question-claimed:C"])
        self.assertEqual(wheel._live_selection(cards,wheel.live_policy())["expected"],first["id"])
        self.assertFalse(self.runs or self.changes)
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_grants SET state='blocked',reason='WHEEL_SUBJECT_CHANGED' WHERE grant_id=?",
                       (grant["grant_id"],))
            db.execute("UPDATE jobs SET state='blocked',result=? WHERE id=?",
                       (json.dumps({"classification_reason":"WHEEL_SUBJECT_CHANGED",
                                    "programming_started":False}),job["id"]))
            db.execute("UPDATE factory_attempts SET state='blocked',comment_operation=? WHERE card_id=?",
                       ("o"*24,first["id"]))
            db.execute("INSERT INTO operations(id,action,state,payload,created) VALUES(?,'comment','prepared','{}','now')",
                       ("o"*24,))
            for letter in "AC":
                db.execute("INSERT INTO wheel_stages(grant_id,letter,state,started) VALUES(?,?,'claimed','now')",
                           (grant["grant_id"],letter))
            for phase in ("WHEEL_SUBJECT_CHANGED","question-claimed:C"):
                db.execute("INSERT INTO wheel_checkpoints(grant_id,phase,created,snapshot) VALUES(?,?,'now','{}')",
                           (grant["grant_id"],phase))
            saved=db.execute("SELECT * FROM wheel_grants WHERE grant_id=?",(grant["grant_id"],)).fetchone()
        self.assertTrue(wheel.reconcile_unstarted_card_context(saved,cards[first["id"]]))
        with self.bridge.db() as db:
            self.assertEqual(db.execute("SELECT state FROM operations WHERE id=?",("o"*24,)).fetchone()[0],
                             "cancelled-before-release")
            self.assertEqual(db.execute("SELECT state FROM wheel_grants WHERE grant_id=?",
                                        (grant["grant_id"],)).fetchone()[0],"ready")
        self.assertFalse(self.runs or self.changes)

    def test_live_reorder_after_first_read_defers_start_and_selects_new_head(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("f"*64)
        original=self.bridge.factory._cards
        calls=[0]
        def reordered():
            result=original()
            calls[0]+=1
            if calls[0]==1:
                self.cards["b"*24]["pos"]=512
            return result
        with patch.object(self.bridge.factory,"_cards",side_effect=reordered),patch.object(wheel,"_advance") as advance:
            result=wheel.tick()
        self.assertTrue(result.get("queue_changed"),result)
        advance.assert_not_called()
        with patch.object(wheel,"_advance",return_value={"selected":"b"*24}) as advance:
            self.assertEqual(wheel.tick()["selected"],"b"*24)
        self.assertEqual(advance.call_args.args[0]["card_id"],"b"*24)
        self.assertFalse(self.runs or self.changes)

    def test_incomplete_newest_comment_is_recorded_without_stopping_next_card(self):
        first=self.cards["a"*24]
        first["comments"].append({"id":"f"*24,"text":"RESULTADO: pendiente de aclaración.",
                                  "creatorId":OWNER,"date":"2026-11-16T16:00:00.000Z"})
        wheel=self.bridge.factory.wheel
        wheel.activate_live("f"*64)
        cards={c["id"]:c for c in self.bridge.factory._cards()}
        selected=wheel._live_selection(cards,wheel.live_policy())
        self.assertEqual(selected["expected"],"b"*24)
        with self.bridge.db() as db:
            self.assertFalse(db.execute("SELECT 1 FROM wheel_grants WHERE card_id=?",(first["id"],)).fetchone())
            self.assertTrue(db.execute("SELECT 1 FROM audit WHERE event='wheel_live_card_rejected'").fetchone())
        self.assertTrue(wheel.enabled())
        self.assertFalse(self.runs or self.changes)

    def test_latest_status_without_an_action_does_not_reuse_older_instruction(self):
        first=self.cards["a"*24]
        first["comments"].append({"id":"f"*24,
                                  "text":"Objetivo pendiente de aclaración para esta tarjeta de la fábrica.",
                                  "creatorId":OWNER,"date":"2026-11-16T16:00:00.000Z"})
        wheel=self.bridge.factory.wheel
        wheel.activate_live("f"*64)
        cards={c["id"]:c for c in self.bridge.factory._cards()}
        self.assertEqual(wheel._live_selection(cards,wheel.live_policy())["expected"],"b"*24)
        with self.bridge.db() as db:
            self.assertFalse(db.execute("SELECT 1 FROM wheel_grants WHERE card_id=?",(first["id"],)).fetchone())
        self.assertFalse(self.runs or self.changes)

    def test_live_hosted_block_is_reported_and_moved_without_executing_codex(self):
        self.cards["a"*24]["comments"][0]["text"]="Preparar soporte real conectado al backend alojado."
        wheel=self.bridge.factory.wheel
        wheel.activate_live("c"*64)
        cards={c["id"]:c for c in self.bridge.factory._cards()}
        selection=wheel._live_selection(cards,wheel.live_policy())
        with self.bridge.db() as db:
            grant=wheel._verified(db.execute("SELECT * FROM wheel_grants WHERE grant_id=?",
                                             (selection["grant_id"],)).fetchone())
            db.execute("UPDATE wheel_grants SET state='working' WHERE grant_id=?",(selection["grant_id"],))
        self.assertTrue(grant["backend_required"])
        _,spec=wheel._subject(cards["a"*24])
        with patch.object(wheel,"_preflight"):
            with self.assertRaises(BridgeError) as blocked:
                wheel._prepare(grant,spec)
        self.assertEqual(blocked.exception.code,"WHEEL_HOSTED_PROOF_REQUIRED")
        result=wheel._finish_error(grant,blocked.exception.code)
        self.assertIn("card_blocked",result,str(result))
        self.assertEqual(result["card_blocked"],"a"*24)
        self.assertEqual(self.changes,[("a"*24,"C"),("a"*24,"D")])
        self.assertEqual(self.cards["a"*24]["idList"],RECOVERY)
        self.assertTrue(self.cards["a"*24]["comments"][-1]["text"].startswith("CONFLICTO — QUÉ FALTA"))
        self.assertFalse(self.runs)
        self.assertEqual(wheel._live_selection({c["id"]:c for c in self.bridge.factory._cards()},
                                               wheel.live_policy())["expected"],"b"*24)

    def test_live_queue_rejects_new_card_with_unverified_owner(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("b"*64)
        third="c"*24
        self.cards[third]={"id":third,"idBoard":BOARD,"idList":QUEUE,"name":"Nueva función",
                           "shortLink":"c"*8,"closed":False,"pos":512,"desc":"",
                           "dateLastActivity":"new","comments":[{"id":"c"*24,
                           "text":"Instrucción de tercero","creatorId":"0"*24}]}
        self.cards=dict(sorted(self.cards.items(),key=lambda item:item[1]["pos"]))
        chosen=wheel._live_selection({c["id"]:c for c in self.bridge.factory._cards()},wheel.live_policy())
        self.assertEqual(chosen["expected"],"a"*24)
        with self.bridge.db() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM wheel_grants WHERE card_id=?",
                                        (third,)).fetchone()[0],0)

    def test_live_queue_does_not_advance_declared_dependency(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("a"*64,{"b"*24:["a"*24]})
        cards={c["id"]:c for c in self.bridge.factory._cards()}
        first=wheel._live_selection(cards,wheel.live_policy())
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_grants SET state='blocked',reason='WHEEL_TEST_FAILED' WHERE grant_id=?",
                       (first["grant_id"],))
        selected=wheel._live_selection(cards,wheel.live_policy())
        self.assertEqual(selected["waiting"],"NO_SAFE_ELIGIBLE_CARD")
        with self.bridge.db() as db:
            saved=db.execute("SELECT * FROM wheel_grants WHERE card_id=?",("b"*24,)).fetchone()
        self.assertEqual(wheel._verified(saved)["depends_on"],["a"*24])

    def test_live_credit_wait_needs_original_session_and_checkpoint(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("9"*64)
        cards={c["id"]:c for c in self.bridge.factory._cards()}
        selected=wheel._live_selection(cards,wheel.live_policy())
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_grants SET state='credit_wait',reason='CREDIT_LIMIT' WHERE grant_id=?",
                       (selected["grant_id"],))
            db.execute("UPDATE wheel_control SET enabled=0,reason='CREDIT_LIMIT' WHERE id=1")
        self.assertFalse(wheel.resume_after_quota())
        self.assertFalse(wheel.enabled())
        self.assertFalse(self.runs)

    def test_live_quota_preflight_pause_recovers_failed_original_session(self):
        b=self.bridge; wheel=b.factory.wheel
        wheel.activate_live("7"*64)
        cards={c["id"]:c for c in self.bridge.factory._cards()}
        selected=wheel._live_selection(cards,wheel.live_policy())
        with b.db() as db:
            grant=wheel._verified(db.execute("SELECT * FROM wheel_grants WHERE grant_id=?",
                                              (selected["grant_id"],)).fetchone())
        card=self.cards[grant["card_id"]]
        _,spec=wheel._subject(card)
        job=b.prepare_text(spec["instruction"],"4",{"source":"verified-queue",
            "card_id":grant["card_id"],"attempt":grant["attempt"],"board_id":grant["board"],
            "list_id":grant["origin"],"comment_ids":grant["comment_ids"]})
        session="synthetic-codex-session"
        with b.db() as db:
            db.execute("INSERT INTO factory_attempts(card_id,attempt,title,instruction_sha,state,job_id,before_sha) "
                       "VALUES(?,?,?,?,?,?,?)",(grant["card_id"],grant["attempt"],spec["title"],
                       grant["instruction_sha"],"running",job["id"],self.git("rev-parse","HEAD")))
            db.execute("INSERT INTO wheel_stages(grant_id,letter,state,started,finished,receipt) "
                       "VALUES(?,'A','verified',?,?,?)",(grant["grant_id"],"started","finished",
                       json.dumps({"job":job["id"],"state":"running"})))
            db.execute("UPDATE wheel_grants SET state='working' WHERE grant_id=?",(grant["grant_id"],))
            db.execute("UPDATE jobs SET state='failed',pid=987654,session_id=?,result=? WHERE id=?",
                       (session,json.dumps({"credit_limited":True,"exit_code":1}),job["id"]))
            db.execute("UPDATE wheel_control SET enabled=0,reason='WHEEL_CODEX_QUOTA' WHERE id=1")

        self.codex_state="limited"
        self.assertFalse(wheel.resume_after_quota())
        with b.db() as db:
            saved=db.execute("SELECT state,reason FROM wheel_grants WHERE grant_id=?",(grant["grant_id"],)).fetchone()
            control=db.execute("SELECT enabled,reason FROM wheel_control WHERE id=1").fetchone()
            attempt=db.execute("SELECT state FROM factory_attempts WHERE job_id=?",(job["id"],)).fetchone()
            checkpoint=db.execute("SELECT snapshot FROM wheel_checkpoints WHERE grant_id=? AND phase='CREDIT_LIMIT' "
                                  "ORDER BY id DESC LIMIT 1",(grant["grant_id"],)).fetchone()
            stored=db.execute("SELECT state,session_id FROM jobs WHERE id=?",(job["id"],)).fetchone()
        self.assertEqual((saved["state"],saved["reason"]),("credit_wait","CREDIT_LIMIT"))
        self.assertEqual((control["enabled"],control["reason"]),(0,"CREDIT_LIMIT"))
        self.assertEqual(attempt["state"],"limit_pause")
        self.assertIsNotNone(checkpoint)
        self.assertEqual((stored["state"],stored["session_id"]),("failed",session))

        resumed=[]; started=threading.Event()
        b.run_codex=lambda payload,session_id=None:(resumed.append((payload["job"],session_id)),started.set())
        self.codex_state="available"
        self.assertTrue(wheel.resume_after_quota())
        self.assertTrue(started.wait(2))
        self.assertEqual(resumed,[(job["id"],session)])
        with b.db() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM jobs").fetchone()[0],1)
            self.assertEqual(db.execute("SELECT state FROM jobs WHERE id=?",(job["id"],)).fetchone()[0],"running")

    def test_owner_returned_correction_gets_new_attempt_without_replay(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("8"*64)
        first=self.cards["a"*24]
        selected=wheel._live_selection({c["id"]:c for c in self.bridge.factory._cards()},wheel.live_policy())
        subject,spec=wheel._subject(first)
        self.bridge.factory._start(spec)
        with self.bridge.db() as db:
            db.execute("UPDATE factory_attempts SET state='closed' WHERE card_id=?",(first["id"],))
            db.execute("UPDATE wheel_grants SET state='closed' WHERE grant_id=?",(selected["grant_id"],))
            db.execute("INSERT INTO wheel_stages(grant_id,letter,state,started,finished,receipt) "
                       "VALUES(?,'D','verified',?,?,?)",(selected["grant_id"],"now","now","{}"))
        first["comments"].append({"id":"8"*24,"text":"Corregir únicamente el archivo sintético autorizado",
                                  "creatorId":OWNER})
        old_api=self.bridge.api
        def returned_api(path,params=None,**kwargs):
            if path=="/1/cards/"+first["id"]+"/actions":
                return [{"id":"8"*24,"type":"updateCard","date":"2026-11-11",
                         "idMemberCreator":OWNER,"data":{"listAfter":{"id":QUEUE}}}]
            return old_api(path,params,**kwargs)
        self.bridge.api=returned_api
        chosen=wheel._live_selection({c["id"]:c for c in self.bridge.factory._cards()},wheel.live_policy())
        self.assertEqual(chosen["expected"],first["id"])
        with self.bridge.db() as db:
            rows=list(db.execute("SELECT attempt FROM wheel_grants WHERE card_id=? ORDER BY attempt",
                                 (first["id"],)))
        self.assertEqual([r["attempt"] for r in rows],[1,2])
        self.assertFalse(self.runs or self.changes)

    def test_live_tick_starts_first_verified_card_once(self):
        self.cards["a"*24]["name"]="A2 antigua etiqueta de agente"
        wheel=self.bridge.factory.wheel
        wheel.activate_live("7"*64)
        with patch.object(wheel,"_preflight"),patch.object(WheelEffects,"_dependencies"):
            result=wheel.tick()
        self.assertTrue(result.get("again"),str(result))
        self.assertEqual(self.runs,["a"*24])
        self.assertFalse(self.changes)

    def test_live_owner_panel_shows_queue_and_can_resume_after_pause(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("6"*64)
        panel=RemotePanel(self.bridge)
        state=panel.snapshot()
        self.assertEqual(state["wheel"]["batch_id"],"owner-live-queue-v1")
        self.assertEqual(len(state["cards"]),2)
        self.assertEqual(state["wheel"]["button"]["state"],"active")
        wheel.pause("OWNER_PAUSED")
        state=panel.snapshot()
        self.assertEqual(state["wheel"]["button"]["state"],"paused")
        ticket=panel.preview("activate",{},"synthetic-owner")
        panel.decide(ticket["ticket"],ticket["confirmation"],"synthetic-owner")
        self.assertTrue(wheel.enabled())
        self.assertFalse(self.runs or self.changes)

    def test_v2_activation_and_legacy_resume_share_paused_state_without_running_cards(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("6"*64)
        panel=RemotePanel(self.bridge)
        wheel.pause("OWNER_PAUSED")
        self.assertTrue(panel.orbit_control("power",{"enabled":True},"synthetic-owner")["enabled"])
        with self.bridge.db() as db:
            self.assertEqual(db.execute("SELECT enabled,reason FROM wheel_control WHERE id=1").fetchone()[:],(1,None))
        self.assertFalse(self.runs or self.changes)
        panel.orbit_control("pause",{"confirmation":"PAUSAR FÁBRICA"},"synthetic-owner")
        self.assertFalse(wheel.enabled())
        self.assertTrue(wheel.toggle(True)["enabled"])  # /legacy uses the same toggle.
        panel.orbit_control("stop",{"confirmation":"DETENER FÁBRICA"},"synthetic-owner")
        self.assertFalse(wheel.enabled())
        self.assertFalse(self.runs or self.changes)

    def test_paused_live_queue_rejects_unlinked_account_without_running_cards(self):
        wheel=self.bridge.factory.wheel
        wheel.activate_live("6"*64)
        wheel.pause("OWNER_PAUSED")
        self.codex_identity=self.confirmed_identity="different-synthetic-account"
        with self.assertRaises(BridgeError) as denied:
            RemotePanel(self.bridge).orbit_control("power",{"enabled":True},"synthetic-owner")
        self.assertEqual(denied.exception.code,"WHEEL_CODEX_SESSION_CHANGED")
        self.assertFalse(wheel.enabled())
        self.assertFalse(self.runs or self.changes)

    def test_legacy_agent_title_requires_a_signed_live_grant(self):
        first=self.cards["a"*24]
        first["name"]="A2 antigua etiqueta de agente"
        wheel=self.bridge.factory.wheel
        wheel.activate_live("5"*64)
        with self.assertRaises(BridgeError) as denied:
            self.bridge.safety.card(first["id"])
        self.assertEqual(denied.exception.code,"AGENT_NOT_AUTHORIZED")
        wheel._live_selection({c["id"]:c for c in self.bridge.factory._cards()},wheel.live_policy())
        self.assertEqual(self.bridge.safety.card(first["id"])["card"]["id"],first["id"])
