"""Disposable PostgreSQL test. No production connection permitted."""
from pathlib import Path
import concurrent.futures, os, subprocess, tempfile, time, secrets, socket
pg_bin=Path(os.environ["TURN_QA_PG_BIN"]).resolve()
schema=Path(__file__).resolve().parents[2]/"supabase/staging/cloudflare_turn_issuance_pilot.sql"
owner="10000000-0000-4000-8000-000000000001"
other="20000000-0000-4000-8000-000000000001"
third="30000000-0000-4000-8000-000000000001"
def rand_call(n): return "40000000-0000-4000-8000-"+str(n).zfill(12)
def run(args,**kw):
 return subprocess.run([str(pg_bin/args[0]),*args[1:]],text=True,capture_output=True,check=True,**kw)
with tempfile.TemporaryDirectory(prefix="gyste-cf-pg-") as work:
 p=Path(work);d=p/"data";password=secrets.token_urlsafe(34);pw=p/"pw";pw.write_text(password)
 with socket.socket() as sock:
  sock.bind(("127.0.0.1",0));port=str(sock.getsockname()[1])
 cli=["psql","-X","-v","ON_ERROR_STOP=1","-h","127.0.0.1","-p",port,"-U","postgres","-d","postgres"]
 client_env={**os.environ,"PGPASSWORD":password}
 run(["initdb","-D", str(d),"-A","scram-sha-256","--pwfile",str(pw),"-U","postgres","--no-locale","--encoding=UTF8"])
 # Bound only to loopback; ephemeral credentials and no external network.
 try:
  run(["pg_ctl","-D",str(d),"-l",str(p/"pg.log"),"-o",f"-h 127.0.0.1 -k '' -p {port}", "-w","start"])
 except subprocess.CalledProcessError:
  print((p/"pg.log").read_text())
  raise
 def sql(q):
  return run([*cli,"-Atq","-c",q],env=client_env).stdout.strip()
 def reserve(u,c):
  return sql(f"SET ROLE service_role; SELECT public.gyste_turn_cf_reserve_v1('{u}','{c}');")
 def add_c(n,u=owner,state="pending",delta="45 seconds"):
  sql(f"INSERT INTO public.gyste_call_invites VALUES ('{rand_call(n)}','{u}','{other}','{state}', now(), now()+interval '{delta}')")
 try:
  sql("""CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
    CREATE TABLE public.gyste_call_invites(call_id uuid PRIMARY KEY,caller_id uuid NOT NULL,recipient_id uuid NOT NULL,
     status text NOT NULL,created_at timestamptz NOT NULL,expires_at timestamptz NOT NULL);""")
  run([*cli,"-f",str(schema)],env=client_env)
  assert sql("SELECT current_setting('server_version')").startswith("17")
  for i in range(1,7):add_c(i)
  for i in range(7,11):add_c(i,third)
  add_c(11,state="cancelled");add_c(12,delta="-1 second")
  assert sql("SELECT has_function_privilege('authenticated','public.gyste_turn_cf_reserve_v1(uuid,uuid)','EXECUTE')")=="f"
  assert sql("SELECT has_function_privilege('anon','public.gyste_turn_cf_reserve_v1(uuid,uuid)','EXECUTE')")=="f"
  assert sql("SELECT has_function_privilege('service_role','public.gyste_turn_cf_reserve_v1(uuid,uuid)','EXECUTE')")=="t"
  assert sql("SELECT has_table_privilege('authenticated','gyste_private.turn_cf_issuance_v1','SELECT')")=="f"
  assert reserve(third,rand_call(1))=="f"
  assert reserve(owner,rand_call(11))=="f"
  assert reserve(owner,rand_call(12))=="f"
  q=f"BEGIN ISOLATION LEVEL REPEATABLE READ; SET ROLE service_role; SELECT public.gyste_turn_cf_reserve_v1('{owner}','{rand_call(1)}'); ROLLBACK;"
  assert sql(q)=="f"
  print("Permissions and not-eligible cases PASS")
  with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
   first=pool.submit(sql,f"BEGIN; SET ROLE service_role; SELECT public.gyste_turn_cf_reserve_v1('{owner}','{rand_call(1)}'); SELECT pg_sleep(3); COMMIT;")
   for _ in range(50):
    if sql("SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND classid=1689856021 AND objid=770348122")=="1":break
    time.sleep(.025)
   else: raise AssertionError("Reservation lock did not appear.")
   contenders=list(pool.map(lambda n: reserve(owner,rand_call(n)),[2,3,4,5,6]*2))
   assert contenders==["f"]*10,contenders
   assert first.result().split()[0]=="t"
  assert reserve(owner,rand_call(1))=="f"
  assert reserve(owner,rand_call(2))=="t"
  assert reserve(owner,rand_call(3))=="f"
  assert reserve(third,rand_call(7))=="t"
  assert reserve(third,rand_call(8))=="t"
  assert reserve(other,rand_call(9))=="f"
  assert sql("SELECT count(*) FROM gyste_private.turn_cf_issuance_v1")=="4"
  print("10 concurrent claims blocked; anti-duplicate, per-user/min and global active limits PASS")
  # Age only synthetic rows to verify quota persists beyond active lease expiry.
  sql("UPDATE gyste_private.turn_cf_issuance_v1 SET issued_at=now()-interval '10 minutes', lease_expires_at=now()-interval '4 minutes';"
      f"INSERT INTO gyste_private.turn_cf_issuance_v1(account_id,call_id,issued_at,lease_expires_at) "
      f"SELECT '{owner}','{rand_call(4)}',now()-interval '10 minutes',now()-interval '4 minutes' FROM generate_series(1,8);")
  assert reserve(other,rand_call(9))=="f"
  assert sql("SELECT count(*) FROM gyste_private.turn_cf_issuance_v1")=="12"
  sql("UPDATE gyste_private.turn_cf_issuance_v1 SET issued_at=now()-interval '25 hours', lease_expires_at=now()-interval '24 hours'")
  assert reserve(other,rand_call(9))=="t"
  print("Durable 12-per-24-hour budget and rolling re-opening PASS")
 finally:
  run(["pg_ctl","-D",str(d),"-m","immediate","-w","stop"])
