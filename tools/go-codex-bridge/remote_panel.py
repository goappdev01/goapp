"""A narrow owner panel behind Tailscale Serve. Legacy local APIs stay loopback-only."""
import hashlib
import hmac
from http import cookies
import json
from pathlib import Path
import re
import secrets
import time
import urllib.parse


def private_text(value):
    text=str(value)
    for pattern in (r"(?i)bearer\s+\S+",r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+",
                    r"https?://\S+",r"[\w.+-]+@[\w.-]+",r"(?<!\w)[+-]?\d{1,3}\.\d{3,}\s*,\s*[+-]?\d{1,3}\.\d{3,}",
                    r"(?<!\w)\+?\d[\d ()-]{8,}\d"):
        text=re.sub(pattern,"[dato privado]",text)
    return text[:2400]


class RemotePanel:
    REASON_MESSAGES={
        "FACTORY_JOB_FAILED":"La última tarjeta quedó bloqueada. Revisa el expediente y la autorización antes de continuar.",
        "WHEEL_CODEX_AUTH":"La sesión de Codex no está verificada.",
        "WHEEL_CODEX_QUOTA":"La cuota de Codex no está disponible.",
        "WHEEL_CODEX_IDENTITY_UNCERTAIN":"Comprobando la cuenta Codex antes de iniciar otro trabajo.",
        "WHEEL_CODEX_SESSION_CHANGED":"Cambió la cuenta Codex vinculada. Confirma la sesión por separado; la fábrica seguirá pausada.",
        "WHEEL_EXPIRY_INVALID":"La autorización del lote ha caducado.",
        "WHEEL_WORKSPACE_BUSY":"Hay un trabajo en curso o pendiente de conciliar.",
        "WHEEL_SUBJECT_CHANGED":"Cambió la cola o una instrucción desde su revisión.",
        "WHEEL_BATCH_ORDER_CHANGED":"El orden actual de Trello no coincide con el lote revisado.",
        "WHEEL_V2_ACTIVATION_REQUIRED":"El lote requiere una revisión de activación en el panel privado.",
        "WHEEL_REVIEW_REQUIRED":"El bloqueo requiere revisar el lote antes de reactivarlo.",
        "WHEEL_HEAD_DEPENDENCY_BLOCKED":"La alternativa de dependencia fue rechazada antes de iniciar el ejecutor. No se ejecutó otra tarjeta.",
        "FACTORY_METRO_OUTDATED":"La tarjeta se publicó en MAIN, pero Metro 8088 aún no confirmó el código servido. Se conserva la publicación para verificarla sin repetirla.",
        "PUBLICATION_UNVERIFIED":"MAIN avanzó desde la publicación de esta tarjeta y no se pudo verificar la procedencia de todos los cambios posteriores.",
        "OWNER_PAUSED":"La fábrica está pausada por el propietario.",
        "OWNER_STOPPED":"La fábrica está detenida. Pulsa GO para activar si la autorización sigue vigente.",
        "TRELLO_TEMPORARY_UNAVAILABLE":"Trello no respondió. La fábrica sigue activada y volverá a consultar la cola en 30 segundos.",
    }

    def __init__(self,bridge):
        self.b,self.f,self.w=bridge,bridge.factory,bridge.factory.wheel
        self.previews={}
        self.nonce=secrets.token_urlsafe(32)
        path=bridge.home/"estado"/"remote-panel.json"
        self.config=json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
        self.expo_links=None
        from device_probes import DeviceProbes
        self.device_probes=DeviceProbes(bridge,self.config)
        self.orbit_system_cache=None
        self.account_login=None
        from factory_schedule import FactorySchedule
        self.schedule=FactorySchedule(self)

    def orbit_owner(self):
        owner=self.config.get("owner_hash", "")
        if not owner:
            self.w.fail("REMOTE_OWNER_REQUIRED", "Falta la identidad verificada del propietario.")
        return owner

    def orbit_state(self):
        from orbit_v2 import OrbitV2, REGISTRY
        if not self.orbit_system_cache or time.time()-self.orbit_system_cache["checked_at"]>60:
            self.orbit_system_cache=OrbitV2(self.b).system_probe()
        return {"layout":OrbitV2(self.b).state(self.orbit_owner()),
                "registry":{key:{"name":name,"description":description}
                            for key,(name,description) in REGISTRY.items()},
                "operational":self.snapshot(),"system":self.orbit_system_cache}

    def orbit_move(self,body):
        from orbit_v2 import OrbitV2
        if set(body)!={"revision","module","orbit","position"}:
            self.w.fail("ORBIT_V2_INPUT", "Indica acceso y destino concretos.")
        try:
            return OrbitV2(self.b).move(self.orbit_owner(),body["revision"],body["module"],
                                        body["orbit"],body["position"])
        except ValueError as error:
            self.w.fail("ORBIT_V2_INPUT",str(error))

    def orbit_configure(self,body):
        from orbit_v2 import OrbitV2
        if set(body)!={"revision","module","label","remove"}:
            self.w.fail("ORBIT_V2_INPUT","Indica el acceso y su cambio concreto.")
        try:
            return OrbitV2(self.b).configure(self.orbit_owner(),body["revision"],body["module"],
                                             label=body["label"],remove=body["remove"])
        except ValueError as error:
            self.w.fail("ORBIT_V2_INPUT",str(error))

    def orbit_verify_metro(self,port):
        from orbit_v2 import OrbitV2
        import subprocess
        try:
            return OrbitV2(self.b).verify_metro(port)
        except (ValueError, OSError, subprocess.SubprocessError) as error:
            self.w.fail("ORBIT_V2_METRO_UNVERIFIED",str(error)[:180])

    def account_login_open(self):
        return self.account_login is not None and self.account_login.poll() is None

    def account_state(self):
        with self.f.lock:
            identity, detected = self.b.codex_account()
            login_open = self.account_login_open()
            with self.b.db() as db:
                db.execute("BEGIN IMMEDIATE")
                policy = self.w.live_policy(db)
                if not policy:
                    trial = self.w._latest_trial(db)
                    policy = trial[1] if trial else {}
                control = db.execute("SELECT enabled,reason,account_confirmation_required FROM wheel_control WHERE id=1").fetchone()
                expected = policy.get("codex_identity")
                if expected and identity and identity != expected:
                    confirmed, confirmed_label = self.b.codex_account()
                    if confirmed != identity:
                        identity, detected = (confirmed, confirmed_label) if confirmed == expected else (None, None)
                changed = bool(expected and identity and identity != expected)
                if changed and not control["account_confirmation_required"] and not control["enabled"]:
                    reason = control["reason"]
                    if control["enabled"] or reason in (None,"OWNER_PAUSED","OWNER_STOPPED","WHEEL_PAUSED"):
                        reason = "WHEEL_CODEX_SESSION_CHANGED"
                    db.execute("UPDATE wheel_control SET enabled=0,reason=?,retry_after=0,"
                               "account_confirmation_required=1 WHERE id=1",(reason,))
                    self.b.audit("wheel_account_change_detected",{},db)
                    control={**dict(control),"enabled":False,"reason":reason,"account_confirmation_required":1}
        linked = (policy or {}).get("codex_account_label")
        if identity and identity == expected:
            linked = detected
        pending = bool(control["account_confirmation_required"] or control["reason"]=="WHEEL_CODEX_SESSION_CHANGED")
        code = control["reason"]
        reason = None
        if login_open:
            state = "pending"
            reason = "Completa el inicio de sesión en la ventana de Codex de Windows."
        elif not identity:
            state = "blocked"
            reason = "No se pudo identificar la sesión de Codex. Inicia sesión y vuelve a comprobarla."
        elif not expected:
            state = "pending"
            reason = "La fábrica todavía no tiene una cuenta vinculada a una autorización vigente."
        elif changed:
            state = "pending" if control["enabled"] else "changed"
            reason = (self.REASON_MESSAGES["WHEEL_CODEX_IDENTITY_UNCERTAIN"] if control["enabled"]
                      else self.REASON_MESSAGES["WHEEL_CODEX_SESSION_CHANGED"])
        elif code=="WHEEL_CODEX_IDENTITY_UNCERTAIN" and control["enabled"]:
            state = "pending"
            reason = self.REASON_MESSAGES[code]
        elif pending:
            state = "pending"
            reason = "Confirma la sesión detectada antes de activar la fábrica."
        elif code not in (None,"OWNER_PAUSED","OWNER_STOPPED","WHEEL_PAUSED"):
            state = "blocked"
            reason = code + " · " + self.REASON_MESSAGES.get(code,"Revisa el bloqueo de la fábrica.")
        else:
            state = "linked"
        return {"linked":linked,"detected":detected,"state":state,"reason":reason,
                "can_bind":bool(expected and identity and (changed or pending)
                                and not control["enabled"] and not login_open),
                "can_change":bool(expected and not login_open)}

    def schedule_accounts(self):
        """Only a signed live binding or Codex's current authenticated account."""
        with self.f.lock:
            live=self.w.live_policy()
            detected_id,detected_label=self.b.codex_account()
        linked_id=live.get("codex_identity") if live else None
        accounts=[]
        if linked_id:
            label=(live.get("codex_account_label") or
                   (detected_label if detected_id==linked_id else "Cuenta vinculada · "+linked_id[:8]))
            accounts.append({"id":linked_id,"label":label,"authorized":True,
                             "session_active":detected_id==linked_id})
        if detected_id and detected_id!=linked_id:
            accounts.append({"id":detected_id,"label":detected_label or "Sesión Codex detectada",
                             "authorized":False,"session_active":True})
        return {"accounts":accounts}

    def change_account(self):
        if self.f.reservation.status()["selected_team"] == "PC2":
            self.w.fail("REMOTE_ACCOUNT_LOGIN_REQUIRED", "Inicia sesión en Codex del PC2 y confirma después la cuenta desde el panel.")
        import os
        import subprocess
        from codex_quota import worker_environment
        if os.name!="nt":
            self.w.fail("WHEEL_CODEX_LOGIN_UNAVAILABLE","Abre el inicio de sesión de Codex en el equipo donde se ejecuta el puente.")
        if not self.f.lock.acquire(blocking=False):
            self.w.fail("WHEEL_WORKSPACE_BUSY","Espera a que termine la operación en curso antes de cambiar de cuenta.")
        try:
            if self.account_login_open():
                self.w.fail("WHEEL_CODEX_LOGIN_IN_PROGRESS","Completa el inicio de sesión abierto en Windows.")
            with self.b.db() as db:
                db.execute("BEGIN IMMEDIATE")
                if not self.w.live_policy(db) and not self.w._latest_trial(db):
                    self.w.fail("WHEEL_PERMISSION_REQUIRED","Primero vincula la fábrica a una autorización vigente.")
                if (db.execute("SELECT 1 FROM jobs WHERE state IN ('running','detached')").fetchone()
                        or db.execute("SELECT 1 FROM operations WHERE state='sending'").fetchone()
                        or db.execute("SELECT 1 FROM wheel_stages s JOIN wheel_grants g ON s.grant_id=g.grant_id "
                                      "WHERE s.state='claimed' AND g.state='working'").fetchone()):
                    self.w.fail("WHEEL_WORKSPACE_BUSY","Hay trabajo en curso o pendiente de conciliación. Pausa la fábrica y espera a que se conserve.")
                db.execute("UPDATE wheel_control SET enabled=0,account_confirmation_required=1 WHERE id=1")
                self.b.audit("wheel_owner_account_change_requested",{},db)
            self.previews={key:value for key,value in self.previews.items() if value["action"]!="rebind"}
            try:
                self.account_login = subprocess.Popen([self.b.config["codex_executable"],"login"],
                    cwd=self.b.home,env=worker_environment(),creationflags=subprocess.CREATE_NEW_CONSOLE)
            except OSError:
                self.w.fail("WHEEL_CODEX_LOGIN_UNAVAILABLE","No se abrió la ventana de Codex. Ejecuta codex login en Windows y confirma la sesión aquí.")
        finally:
            self.f.lock.release()
        return {"message":"Completa el inicio de sesión en Windows. Después confirma la cuenta detectada aquí."}

    def require_login_finished(self):
        if self.account_login_open():
            self.w.fail("WHEEL_CODEX_LOGIN_IN_PROGRESS","Completa o cierra la ventana de inicio de sesión en Windows.")

    def orbit_control(self,action,body,principal):
        if action=="change-account" and not body:
            return self.change_account()
        if action=="schedule" and set(body)=={"due_utc","confirmation","account_id"}:
            return self.schedule.set(body["due_utc"],body["confirmation"],principal,body["account_id"])
        if action=="cancel-schedule" and set(body)=={"confirmation"}:
            return self.schedule.cancel(body["confirmation"])
        if action=="team" and set(body)=={"team"}:
            from factory_reservation import ReservationError
            try:
                return self.f.reservation.select(body["team"])
            except ReservationError as error:
                self.w.fail(error.code,str(error))
        if action=="reconcile-reservation" and body=={"confirmation":"CONCILIAR RESERVA"}:
            from factory_reservation import ReservationError
            try:
                with self.f.lock:
                    result=self.f.reservation.reconcile_stopped()
            except ReservationError as error:
                self.w.fail(error.code,str(error))
            self.b.audit("factory_reservation_owner_reconciled",{"principal_hash":self.b.sign({"tailnet_owner":principal}),
                                                             "generation":result["generation"]})
            return result
        if action=="power" and set(body)=={"enabled"} and type(body["enabled"]) is bool:
            if not body["enabled"]:
                self.f.reservation.missions.pause()
                if self.w.enabled():
                    self.w.pause("OWNER_PAUSED")
                self.schedule.cancel_on_pause()
                return {"enabled":False,"reason":self.w.status()["reason"]}
            if self.w.enabled():
                return {"enabled":True,"reason":self.w.status()["reason"]}
            live=self.w.live_policy()
            if not live:
                self.w.fail("WHEEL_PERMISSION_REQUIRED","No existe una autorización continua vigente para activar esta cola.")
            reason=self.w.status().get("reason")
            resumable={None,"OWNER_PAUSED","WHEEL_PAUSED","OWNER_STOPPED","WHEEL_CODEX_SESSION_CHANGED",
                       "WHEEL_CODEX_AUTH","WHEEL_CODEX_QUOTA","CREDIT_LIMIT",
                       "CREDIT_RECOVERY_REQUIRED"}
            if reason not in resumable:
                self.w.fail(reason or "WHEEL_REVIEW_REQUIRED",
                            "La cola tiene un bloqueo que requiere revisión. El botón no omitirá esa protección.")
            try:
                self.w._require_codex_identity(live["codex_identity"])
            except self.f.Error as error:
                self.w.activation_failed(error.code)
                raise
            try:
                return self.w.toggle(True)
            except self.f.Error as error:
                self.w.activation_failed(error.code)
                raise
        if action=="preview" and body in ({"action":"activate"},{"action":"rebind"}):
            return self.preview(body["action"],{},principal)
        if action=="decide" and set(body)=={"ticket","confirmation"}:
            return self.decide(body["ticket"],body["confirmation"],principal)
        if action in ("pause","stop"):
            word="PAUSAR FÁBRICA" if action=="pause" else "DETENER FÁBRICA"
            if body!={"confirmation":word}:
                self.w.fail("REMOTE_CONFIRMATION_REQUIRED","Confirma la operación exacta.")
            self.w.pause("OWNER_PAUSED" if action=="pause" else "OWNER_STOPPED")
            self.schedule.cancel_on_pause()
            return {"enabled":False,"reason":"OWNER_PAUSED" if action=="pause" else "OWNER_STOPPED"}
        self.w.fail("ORBIT_V2_ACTION_INVALID","La operación no está disponible en V2.")

    @classmethod
    def activation_button(cls,wheel,cards):
        """Build the button from server state, never from the last click."""
        reason=wheel.get("reason")
        batch_id=wheel.get("batch_id")
        batch_state=wheel.get("batch_state")
        active=bool(wheel.get("enabled"))
        # A preserved checkpoint can keep its grant in "working" while the
        # executor has finished. Only an actual live process blocks Play.
        in_flight=any(card.get("activity",{}).get("state") in ("running","detached")
                      for card in cards)
        completed=sum(card.get("state")=="closed" for card in cards)
        total=len(cards)
        if active and reason=="TRELLO_TEMPORARY_UNAVAILABLE":
            state,label,disabled="waiting","ESPERANDO TRELLO · REINTENTO AUTOMÁTICO",True
        elif active:
            state,label,disabled="active","FÁBRICA ACTIVADA",True
        elif batch_state=="completed":
            state,label,disabled="finished","FÁBRICA FINALIZADA",True
        elif not batch_id or batch_state!="active":
            state,label,disabled="inactive","FÁBRICA DESACTIVADA",True
        elif reason=="OWNER_STOPPED":
            state,label,disabled="stopped","FÁBRICA DETENIDA · REVISAR",in_flight
        else:
            state="blocked" if reason and reason not in ("OWNER_PAUSED","WHEEL_PAUSED") else "paused"
            label=("FÁBRICA BLOQUEADA · REVISAR" if state=="blocked" else
                   "FÁBRICA PAUSADA · REAUTORIZAR" if wheel.get("renewal_required") else "FÁBRICA PAUSADA · ACTIVAR")
            disabled=in_flight
        reason_detail=cls.REASON_MESSAGES.get(reason,"" if not reason else "La rueda registra un bloqueo. Revisa el lote antes de continuar.")
        reason_label=(reason+" · "+reason_detail) if state=="blocked" and reason else reason_detail
        if state=="waiting":
            progress=cls.REASON_MESSAGES[reason]
        elif active:
            current=next((card for card in cards if card.get("state")=="working"),None)
            progress=(f"ACTIVA — {current.get('title','Tarjeta actual')} · {current.get('index',0)}/{current.get('total',total)} · Fase {current.get('phase','—')}"
                      if current else f"ACTIVA — esperando una operación autorizada · {completed}/{total} tarjetas cerradas")
        elif state=="finished":
            progress=f"Lote finalizado · {completed}/{total} tarjetas cerradas"
        elif state in ("blocked","stopped"):
            detail=reason_label
            progress=("Activación confirmada; "+detail[0].lower()+detail[1:]) if wheel.get("activation_confirmed") else detail
        elif state=="paused":
            progress=f"Pausada · {completed}/{total} tarjetas cerradas"
        else:
            progress="No hay un lote activo autorizado para iniciar."
        current=next((card for card in cards if card.get("state")=="working"),None)
        working=bool(active and current and current.get("activity",{}).get("state")=="running")
        return {"state":state,"label":label,"disabled":disabled,"progress":progress,"working":working,
                "reason_message":reason_label}

    def authorize(self,handler,mutation=False):
        config=self.config
        authority=config.get("hostname","")
        origin="https://"+authority
        if (not authority or handler.client_address[0]!="127.0.0.1"
                or handler.headers.get("Host")!=authority or handler.headers.get("X-Forwarded-Proto")!="https"):
            self.w.fail("REMOTE_PROXY_REQUIRED","Este panel solo admite el proxy privado Tailscale configurado.")
        login=handler.headers.get("Tailscale-User-Login","").casefold()
        if not login or not hmac.compare_digest(self.b.sign({"tailnet_owner":login}),config.get("owner_hash","")):
            self.w.fail("REMOTE_OWNER_REQUIRED","El usuario Tailscale no está autorizado para este panel.")
        csrf=hmac.new(self.nonce.encode(),login.encode(),hashlib.sha256).hexdigest()
        if mutation:
            jar=cookies.SimpleCookie()
            jar.load(handler.headers.get("Cookie",""))
            if (handler.headers.get("Origin")!=origin or not jar.get("go_remote")
                    or not hmac.compare_digest(jar["go_remote"].value,csrf)
                    or not hmac.compare_digest(handler.headers.get("X-GO-CSRF",""),csrf)):
                self.w.fail("REMOTE_CSRF","Reabre el panel privado para confirmar la operación.")
        return login,csrf

    def activity(self,job):
        if not job:
            return {"state":"idle","events":[]}
        path=self.b.home/"ejecuciones"/job["id"]/"eventos.jsonl"
        events=[]
        if path.is_file():
            with path.open("rb") as stream:
                stream.seek(max(0,path.stat().st_size-48000))
                for line in stream:
                    try:event=json.loads(line)
                    except (ValueError,UnicodeError):continue
                    item=event.get("item") or {}
                    if event.get("type")=="item.completed":
                        events.append({"event":"item.completed","type":item.get("type"),"exit_code":item.get("exit_code")})
                    elif event.get("type") in ("thread.started","turn.completed","turn.failed","error"):
                        events.append({"event":event["type"]})
        result=job.get("result") or {}
        error=result.get("classification_reason","")
        if (result.get("reported_status")=="blocked" and not result.get("policy_errors")
                and "política" in str(error).casefold()):
            error="Codex terminó el diagnóstico y marcó la tarea como bloqueada; no se registraron errores de política. Consulta el informe para conocer el bloqueo funcional."
        return {"state":job["state"],"updated":job["updated"],"events":events[-18:],
                "commands":result.get("successful_commands"),"failed_commands":result.get("failed_commands"),
                "error":private_text(error),
                "response_live_supported":False}

    def snapshot(self):
        wheel=self.w.status()
        batch=wheel["frozen_batch"]
        live=self.w.live_policy()
        if live:
            preview=json.loads(self.f._control().get("queue_preview") or "[]")
            batch={"id":"owner-live-queue-v1","state":"active",
                   "cards":[{"card_id":item["card_id"],"title":item["title"]}
                            for item in preview]}
        cards=[]
        for index,item in enumerate((batch or {}).get("cards",[]),1):
            grant=next((g for g in wheel["grants"] if g["card_id"]==item["card_id"]),None)
            attempt=self.f._row(item["card_id"],grant["attempt"]) if grant else None
            job=self.b.job(attempt["job_id"]) if attempt and attempt.get("job_id") else None
            stages=grant.get("stages",[]) if grant else []
            published_operation=None
            if job:
                from wheel_effects import WheelEffects
                operations=WheelEffects(self.f)._publications(job["id"])
                published_operation=next((op for op in operations if op["state"]=="verified"),None)
            published_result=json.loads(published_operation["result"]) if published_operation and published_operation.get("result") else {}
            done={s["letter"] for s in stages if s["state"]=="verified"}
            phase=next((letter for letter in "ABCD" if letter not in done),"closed")
            cards.append({"card_id":item["card_id"],"title":item["title"],"index":index,"total":len(batch["cards"]),
                          "state":grant["state"] if grant else "queued" if live else "unapproved",
                          "reason":grant["reason"] if grant else item.get("blocker"),
                          "phase":phase,"work_kind":item.get("work_kind"),"activity":self.activity(job),
                          "published":next(((s.get("receipt") or {}).get("main_sha") for s in stages if s["letter"]=="B"),None) or published_result.get("main_sha"),
                          "publication_state":("published_waiting_metro" if published_operation and not any(
                              s["letter"]=="B" and s["state"]=="verified" for s in stages) else
                              next((s["state"] for s in stages if s["letter"]=="B"),"pending")),
                          "comment_state":next((s["state"] for s in stages if s["letter"]=="C"),"pending"),
                          "move_state":next((s["state"] for s in stages if s["letter"]=="D"),"pending")})
        pending=[]
        with self.b.db() as db:
            allowed={item["card_id"] for item in (batch or {}).get("cards",[])}
            for row in db.execute("SELECT * FROM factory_questions ORDER BY created"):
                doc=json.loads(row["document"])
                if doc["card_id"] not in allowed:continue
                pending.append({"id":row["id"],"card_id":doc["card_id"],"kind":doc["kind"],
                                "question":private_text(doc["question"]),"operation":private_text(doc["operation"]),
                                "state":row["state"]})
        enabled=wheel["enabled"]
        working=any(card["state"]=="working" and card["activity"]["state"] in ("running","detached") for card in cards)
        if enabled and wheel["reason"]=="TRELLO_TEMPORARY_UNAVAILABLE":
            state="esperando_trello"
        elif enabled:
            state="PROGRAMANDO" if working else "activada"
        elif batch and batch["state"]=="completed":
            state="terminada"
        elif wheel["reason"]=="OWNER_STOPPED":
            state="detenida"
        elif wheel["reason"] and wheel["reason"] not in ("OWNER_PAUSED","WHEEL_PAUSED"):
            state="bloqueada"
        else:
            state="pausada"
        from owner_expo import OwnerExpo
        owner=OwnerExpo(self.b)
        expo=owner.status()
        launches={'checked_at':0,'expires_at':0,'links':{}}
        document=owner.load()
        if document and self.config.get('hostname'):
            from expo_links import ExpoLinks
            if self.expo_links is None:
                owner_root=Path(document['workspace'])/'artifacts/go-app-mobile' if document.get('workspace') else None
                from expo_device_access import check
                self.expo_links=ExpoLinks(document['host'],self.config['hostname'],owner_root,
                    device_check=lambda:check(document['host'],self.config.get('expo_phone'),document['node']))
            launches=self.expo_links.status()
        if expo.get('sha') and expo.get('head')!=expo['sha']:
            owner_link=launches['links'].get('owner')
            if owner_link:
                owner_link.update(available=False,url=None,message='La carpeta no coincide con la versión fijada. No se abrirá otra versión.')
        # Also correct an already-open older panel, whose script reads expo.url.
        expo['url']=launches['links'].get('owner',{}).get('url')
        try:device_diagnostics=self.device_probes.latest()
        except Exception:device_diagnostics={'browser':None,'launch':None,'limits':'No se pudo leer el registro.'}
        activation_confirmed=False
        if live:
            activation_confirmed=True
        if batch and batch.get("policy")=="independent-v2":
            try:
                with self.b.db() as db:
                    row,doc=self.w._latest_trial(db)
                    self.w.continuity.verify_activation(row["id"],doc,db)
                activation_confirmed=True
            except (self.w.f.Error,TypeError,KeyError):
                pass
        wheel_view={"enabled":enabled,"state":state,"reason":wheel["reason"],"batch_id":(batch or {}).get("id"),
                    "batch_state":(batch or {}).get("state"),"activation_confirmed":activation_confirmed,
                    "live_queue_authorized":bool(live),
                    "account_rebind_required":bool(wheel["account_confirmation_required"] or
                                                   wheel["reason"]=="WHEEL_CODEX_SESSION_CHANGED"),
                    "renewal_required":any(grant["state"] in ("ready","working") and grant["expires_at"]<=time.time()
                        for grant in wheel["grants"] if grant["card_id"] in {item["card_id"] for item in (batch or {}).get("cards",[])}),
                    "current":next((card["title"] for card in cards if card["state"]=="working"
                                    and card["activity"]["state"] in ("running","detached")),None),
                    "next":wheel["next"]["title"] if wheel["next"] else None,
                    "next_action":wheel.get("next_action"),
                    "queue_checked":wheel.get("checked"),
                    "skipped":[{"card_id":item["card_id"],"title":item["title"],
                                "reason":item["reason"],"destination":"COLA"}
                               for item in wheel["skipped"]]}
        wheel_view["button"]=self.activation_button(wheel_view,cards)
        reservation=self.f.reservation.status()
        if reservation["state"] in ("stopping","recovery"):
            wheel_view["button"]={**wheel_view["button"],"state":"blocked","disabled":True,
                                  "label":"RESERVA RETENIDA · VERIFICAR DETENCIÓN","working":False}
        return {"version":__import__("puente").EXECUTOR_VERSION,"source_sha256":getattr(self.b,'loaded_code_sha256',None),"updated":self.f.utc(),
                "wheel":wheel_view,
                "reservation":reservation,
                "activation_schedule":self.schedule.status(),
                "mission_control":self.f.reservation.missions.status(),
                "cards":cards,"questions":pending,"quota":self.b.quota_status(),
                "expo":expo,"expo_launches":launches,"device_diagnostics":device_diagnostics,"chat":{"state":"PENDIENTE DE COMPROBACIÓN REAL",
                "note":"Las pruebas alojadas requieren dos sesiones de prueba autorizadas. La versión Expo comparte el backend existente."}}

    def preview(self,action,payload,principal):
        from owner_expo import OwnerExpo
        detected_account=None
        if action=="activate":
            live=self.w.live_policy()
            if live:
                self.w.f._identity();self.w.f._lists()
                try:
                    self.w._require_codex_identity(live["codex_identity"])
                except self.f.Error as error:
                    self.w.activation_failed(error.code)
                    raise
                else:
                    cards=list(self.w._available(self.w.f._cards()))
                    review={"live_queue":True,"consent_sha256":live["consent_sha256"],
                            "count":len(cards),"first":cards[0]["name"] if cards else None,
                            "account_changed":False,"renewals":[]}
            else:
                review=self.w.continuity.review_activation()
                if review.get('account_changed'):
                    self.w.fail('WHEEL_CODEX_SESSION_CHANGED','Confirma primero la cuenta con Vincular cuenta sin activar.')
        elif action=="rebind":
            self.require_login_finished()
            if self.w.live_policy():
                review=self.w.continuity.review_live_rebind()
                detected_account=review.get("detected_account")
            else:
                review=self.w.continuity.review_activation()
                identity,detected_account=self.b.codex_account()
                if not identity or self.f.digest(identity)!=review["current_codex_identity_sha256"]:
                    self.w.fail("WHEEL_CODEX_SESSION_CHANGED","La sesión cambió mientras se preparaba la confirmación.")
                review={**review,"binding_only":True}
        elif action in ("expo_select","expo_rollback"):
            review=OwnerExpo(self.b).review(action,payload)
        elif action=="recover":
            review=self.w.continuity.review_recovery(payload.get("card_id"))
        else:
            self.w.fail("REMOTE_ACTION_INVALID","Operación no admitida.")
        ticket=secrets.token_urlsafe(24)
        record={"action":action,"review":review,"principal":principal,"expires":time.time()+180}
        self.previews[ticket]=record
        self.previews={key:value for key,value in self.previews.items() if value["expires"]>time.time()}
        confirmation=self.confirmation(action,review)
        return {"ticket":ticket,"action":action,"review":review,"confirmation":confirmation,
                **({"detected_account":detected_account} if action=="rebind" else {})}

    @staticmethod
    def confirmation(action,review):
        if action=="activate":
            return RemotePanel.activation_confirmation(review)
        if action=="rebind" and review.get("live_queue_rebind"):
            return "VINCULAR CUENTA SIN ACTIVAR"
        if action=="rebind":
            return "VINCULAR CUENTA SIN ACTIVAR"
        return "CONFIRMAR OPERACIÓN"

    @staticmethod
    def activation_confirmation(review):
        if review.get("renewals"):
            return "REAUTORIZAR PENDIENTES Y ACTIVAR FÁBRICA"
        return "ACTIVAR FÁBRICA"

    def decide(self,ticket,confirmation,principal):
        record=self.previews.pop(ticket,None)
        if not record or record["principal"]!=principal or record["expires"]<=time.time():
            self.w.fail("REMOTE_PREVIEW_EXPIRED","La revisión caducó o ya fue utilizada.")
        action,review=record["action"],record["review"]
        expected=self.confirmation(action,review)
        if confirmation!=expected:
            self.w.fail("REMOTE_CONFIRMATION_REQUIRED","Falta la confirmación explícita de esta operación.")
        self.b.audit("remote_owner_decision",{"principal_hash":self.b.sign({"tailnet_owner":principal}),
                     "action":action,"review_sha":self.f.digest(self.f.canonical(review))})
        if action=="activate":
            try:
                if review.get("live_queue"):
                    live=self.w.live_policy()
                    if not live or live["consent_sha256"]!=review["consent_sha256"]:
                        self.w.fail("WHEEL_PERMISSION_REQUIRED","La autorización continua cambió durante la revisión.")
                    return self.w.toggle(True)
                return self.w.continuity.activate(review,principal)
            except self.w.f.Error as error:
                self.w.activation_failed(error.code)
                raise
        if action=="rebind":
            with self.f.lock:
                self.require_login_finished()
                if review.get("live_queue_rebind"):
                    return self.w.continuity.rebind_live_queue(review,principal)
                return self.w.continuity.rebind(review,principal)
        if action=="recover":
            return self.w.continuity.recover(review,principal)
        from owner_expo import OwnerExpo
        return OwnerExpo(self.b).select(review)

    def handle(self,handler,session,local_origin):
        path=urllib.parse.urlsplit(handler.path).path
        if path == "/remote/worker":
            from factory_remote import MAX_FRAME
            from factory_reservation import ReservationError
            self.authorize(handler, False)
            if handler.command != "POST":
                self.w.fail("WORKER_POST_REQUIRED", "El ejecutor requiere una solicitud autenticada.")
            length = int(handler.headers.get("Content-Length", "0"))
            if length < 2 or length > MAX_FRAME:
                self.w.fail("WORKER_FRAME_INVALID", "La solicitud excede el límite permitido.")
            body = json.loads(handler.rfile.read(length))
            try:
                self.b.workers.authenticate(handler.headers, body)
                result = self.b.workers.handle(body)
            except ReservationError as error:
                self.w.fail(error.code, str(error))
            self.send(handler, result)
            return
        mutation=handler.command=="POST"
        principal,csrf=self.authorize(handler,mutation)
        if not mutation:
            if path in ("/remote","/remote/"):
                data=(self.b.home/"orbit-v2.html").read_bytes().replace(
                    b'<script src="v2.js" defer></script>',
                    b'<script src="/remote/v2.js" defer></script>')
                self.send(handler,data,"text/html; charset=utf-8",csrf)
            elif path=="/remote/legacy":
                self.send(handler,(self.b.home/"remote.html").read_bytes(),"text/html; charset=utf-8",csrf)
            elif path=="/remote/panel.js":
                self.send(handler,(self.b.home/"remote.js").read_bytes(),"text/javascript; charset=utf-8")
            elif path=="/remote/v2":
                self.send(handler,(self.b.home/"orbit-v2.html").read_bytes(),"text/html; charset=utf-8",csrf)
            elif path=="/remote/v2.js":
                self.send(handler,(self.b.home/"orbit-v2.js").read_bytes(),"text/javascript; charset=utf-8")
            elif path=="/remote/v2/state":
                self.send(handler,{**self.orbit_state(),"csrf":csrf})
            elif path=="/remote/v2/account":
                self.send(handler,self.account_state())
            elif path=="/remote/v2/schedule-accounts":
                self.send(handler,self.schedule_accounts())
            elif path in ("/remote/v2/verify/8088","/remote/v2/verify/8089"):
                self.send(handler,self.orbit_verify_metro(int(path[-4:])))
            elif path=="/remote/status":
                self.send(handler,{**self.snapshot(),"csrf":csrf})
            else:self.w.fail("REMOTE_NOT_FOUND","Ruta remota no disponible.")
            return
        length=int(handler.headers.get("Content-Length","0"))
        if length<2 or length>16000:self.w.fail("REMOTE_BODY_INVALID","Solicitud no válida.")
        body=json.loads(handler.rfile.read(length))
        if not isinstance(body,dict):self.w.fail("REMOTE_BODY_INVALID","Solicitud no válida.")
        from device_probes import peer_from_headers
        peer=peer_from_headers(handler.headers)
        agent=handler.headers.get('User-Agent','')
        if path=="/remote/device-probe/start" and not body:
            result=self.device_probes.start(principal,peer,agent)
        elif path=="/remote/device-probe/report":
            result=self.device_probes.report(body,principal,peer,agent)
        elif path=="/remote/device-probe/launch":
            result=self.device_probes.launch(body,principal,peer,agent)
        elif path=="/remote/pause" and not body:
            self.w.pause("OWNER_PAUSED")
            self.schedule.cancel_on_pause()
            result={"paused":True}
        elif path=="/remote/stop" and not body:
            self.w.pause("OWNER_STOPPED")
            self.schedule.cancel_on_pause()
            result={"stopped":False,"stop_requested":True}
        elif path=="/remote/preview" and set(body)=={"action","payload"} and isinstance(body["payload"],dict):
            result=self.preview(body["action"],body["payload"],principal)
        elif path=="/remote/decide" and set(body)=={"ticket","confirmation"}:
            result=self.decide(body["ticket"],body["confirmation"],principal)
        elif path=="/remote/answer" and set(body)=={"id","decision","text"}:
            result=self.w.continuity.answer(body["id"],body["decision"],body["text"],principal)
        elif path=="/remote/quota" and not body:
            result=self.b.codex_quota()[0]
        elif path=="/remote/v2/move":
            result=self.orbit_move(body)
        elif path=="/remote/v2/configure":
            result=self.orbit_configure(body)
        elif path in ("/remote/v2/power","/remote/v2/team","/remote/v2/reconcile-reservation","/remote/v2/schedule","/remote/v2/cancel-schedule","/remote/v2/preview","/remote/v2/decide","/remote/v2/pause","/remote/v2/stop",
                      "/remote/v2/change-account"):
            result=self.orbit_control(path.rsplit('/',1)[-1],body,principal)
        else:self.w.fail("REMOTE_ACTION_INVALID","La operación no está admitida.")
        self.send(handler,result)

    @staticmethod
    def send(handler,data,content_type="application/json; charset=utf-8",csrf=None):
        raw=data if isinstance(data,bytes) else json.dumps(data,ensure_ascii=False).encode()
        handler.send_response(200)
        for key,value in {"Content-Type":content_type,"Content-Length":str(len(raw)),"Cache-Control":"no-store",
                          "Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff",
                          "Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}.items():
            handler.send_header(key,value)
        if csrf:handler.send_header("Set-Cookie","go_remote="+csrf+"; Secure; HttpOnly; SameSite=Strict; Path=/remote")
        handler.end_headers()
        handler.wfile.write(raw)
