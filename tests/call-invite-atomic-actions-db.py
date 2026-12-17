"""Isolated race/deadline acceptance. Refuses any non-loopback PostgreSQL target."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import os, time, uuid
from urllib.parse import urlparse
import psycopg

dsn = os.environ.get("GYSTE_CALL_FIXTURE_DATABASE", "")
uri = urlparse(dsn)
assert uri.hostname == "127.0.0.1" and uri.path == "/gyste_call_fixture" and uri.port == 55439
assert os.environ.get("GYSTE_DISPOSABLE_FIXTURE") == "1"
base = Path(__file__).parent
a, b, outsider = [str(uuid.uuid4()) for _ in range(3)]

def actor(conn, user, role="authenticated"):
    conn.execute("SET LOCAL ROLE " + role)
    conn.execute("SELECT set_config('request.jwt.claim.sub', %s, true)", (user,))

def action(conn, operation, call_id):
    return conn.execute(f"SELECT status, updated_at FROM public.gyste_call_invite_{operation}(%s)",(call_id,)).fetchone()

def status(owner, call_id):
    return owner.execute("SELECT status FROM public.gyste_call_invites WHERE call_id=%s",(call_id,)).fetchone()[0]

def update_count(owner, call_id):
    return owner.execute("SELECT count(*) FROM public.fixture_updates WHERE call_id=%s",(call_id,)).fetchone()[0]

def make(owner, ttl=20, caller=a, recipient=b):
    call = str(uuid.uuid4())
    owner.execute("""WITH notice AS (INSERT INTO public.gyste_notifications DEFAULT VALUES RETURNING id)
      INSERT INTO public.gyste_call_invites(notification_id,call_id,caller_id,recipient_id,expires_at)
      SELECT id,%s,%s,%s,clock_timestamp()+(%s*interval '1 second') FROM notice""", (call,caller,recipient,ttl))
    # Keep one pending per pair in every independent case; terminal cases don't need cleanup.
    return call

def expect(conn, code, statement):
    try:
        statement()
    except psycopg.Error as error:
        assert error.sqlstate == code, (error.sqlstate, str(error), code)
    else:
        raise AssertionError(f"Expected {code}")
    finally:
        conn.rollback()

def await_lock(owner, pid):
    until = time.monotonic() + 2
    while time.monotonic() < until:
        if owner.execute("SELECT wait_event_type FROM pg_stat_activity WHERE pid=%s",(pid,)).fetchone()==("Lock",):
            return
        time.sleep(.025)
    raise AssertionError("Expected waiter to be blocked on invitation")

with psycopg.connect(dsn, autocommit=True) as owner:
    owner.execute((base / "fixtures" / "call-invite-baseline.sql").read_text())
    owner.execute((base.parent / "supabase" / "migrations" / "20261217163730_gyste_call_invite_atomic_actions.sql").read_text())
    with psycopg.connect(dsn) as first, psycopg.connect(dsn) as second, ThreadPoolExecutor() as pool:
        first_id = first.info.backend_pid
        second_id = second.info.backend_pid
        # The winner has executed but not committed; the loser demonstrably waits.
        call = make(owner)
        actor(first,b)
        assert action(first,"accept",call)[0] == "accepted"
        actor(second,a)
        losing = pool.submit(action,second,"cancel",call)
        await_lock(owner,second_id)
        first.commit()
        expect(second,"23514",lambda: losing.result(timeout=3))
        assert status(owner,call) == "accepted"
        assert update_count(owner,call) == 1
        actor(first,b)
        initial = action(first,"accept",call)
        first.commit()
        actor(second,b)
        assert action(second,"accept",call) == initial
        second.commit()
        assert update_count(owner,call) == 1, "same action must not notify a second time"
        print("PASS: simultaneous accept vs cancel, bounded authorized replay, no extra transition")

        call = make(owner)
        actor(first,a)
        assert action(first,"cancel",call)[0] == "cancelled"
        actor(second,b)
        losing = pool.submit(action,second,"reject",call)
        await_lock(owner,second_id)
        first.commit()
        expect(second,"23514",lambda: losing.result(timeout=3))
        assert status(owner,call) == "cancelled" and update_count(owner,call)==1
        call = make(owner)
        actor(first,b)
        assert action(first,"reject",call)[0] == "rejected"
        first.commit()
        assert status(owner,call) == "rejected"
        print("PASS: simultaneous cancel vs reject and independent reject")

        call = make(owner,1.3, str(uuid.uuid4()), b)
        first.execute("SELECT 1 FROM public.gyste_call_invites WHERE call_id=%s FOR UPDATE",(call,))
        actor(second,b)
        losing = pool.submit(action,second,"accept",call)
        await_lock(owner,second_id)
        time.sleep(1.4)
        first.rollback()
        expect(second,"23514",lambda: losing.result(timeout=3))
        assert status(owner,call) == "pending" and update_count(owner,call)==0
        print("PASS: expires while waiting; no acceptance or pending modification")

        expired = make(owner,-1)
        actor(first,b)
        expect(first,"23514",lambda: action(first,"reject",expired))
        actor(first,a)
        created = first.execute("SELECT call_id,status FROM public.gyste_call_invite_create(%s,false)", (b,)).fetchone()
        first.commit()
        assert created[1]=="pending" and status(owner,expired)=="expired"
        assert update_count(owner,expired)==1
        current = created[0]
        actor(first,outsider)
        expect(first,"42501",lambda: action(first,"accept",current))
        actor(first,a)
        expect(first,"42501",lambda: action(first,"accept",current))
        actor(first,b)
        expect(first,"42501",lambda: action(first,"cancel",current))
        actor(first,b,"anon")
        expect(first,"42501",lambda: action(first,"accept",current))
        actor(first,b)
        expect(first,"42501",lambda: first.execute(
            "SELECT gyste_private.gyste_call_invite_transition(%s,'accepted')",(current,)))
        actor(first,a)
        expect(first,"42501",lambda: first.execute(
            "UPDATE public.gyste_call_invites SET status='cancelled' WHERE call_id=%s",(current,)))
        actor(first,"")
        expect(first,"42501",lambda: action(first,"cancel",current))
        actor(first,b)
        expect(first,"P0002",lambda: action(first,"accept",str(uuid.uuid4())))
        assert status(owner,current)=="pending"
        print("PASS: lazy expiry + create, missing call, wrong actor, anonymous, helper and UPDATE access")

        # Native versioned entry is available only to an authenticated recipient.
        def native_reject(conn, call_id):
            return conn.execute(
                "SELECT status, updated_at FROM public.gyste_native_call_invite_reject_v1(%s)",
                (call_id,)).fetchone()

        native_call = make(owner, caller=str(uuid.uuid4()), recipient=b)
        for role, uid in (("anon", b), ("service_role", b), ("authenticated", outsider),
                          ("authenticated", ""), ("authenticated", a)):
            actor(first, uid, role)
            expect(first, "42501", lambda: native_reject(first,native_call))
        auth, anon, service, definer = owner.execute("""
            SELECT has_function_privilege('authenticated', p.oid, 'EXECUTE'),
                   has_function_privilege('anon', p.oid, 'EXECUTE'),
                   has_function_privilege('service_role', p.oid, 'EXECUTE'),
                   p.prosecdef
            FROM pg_proc p
            WHERE p.oid = 'public.gyste_native_call_invite_reject_v1(uuid)'::regprocedure
        """).fetchone()
        assert (auth, anon, service, definer) == (True, False, False, False)
        actor(first,b)
        assert action(first,"accept",native_call)[0] == "accepted"
        actor(second,b)
        losing = pool.submit(native_reject, second, native_call)
        await_lock(owner, second_id)
        first.commit()
        expect(second,"23514",lambda: losing.result(timeout=3))
        assert status(owner,native_call) == "accepted" and update_count(owner,native_call) == 1

        native_call = make(owner, caller=str(uuid.uuid4()), recipient=b)
        actor(first,b)
        rejected = native_reject(first,native_call)
        first.commit()
        actor(second,b)
        assert native_reject(second,native_call) == rejected and rejected[0] == "rejected"
        second.commit()
        assert update_count(owner,native_call) == 1
        print("PASS: native reject ACL, losing reject vs accept, and idempotent native retry")
