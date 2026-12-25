"""Tests the real SQL migrations (RLS, payment-locked delivery) on an embedded PostgreSQL.
Supabase's auth/storage schemas are stubbed minimally. Run: pip install pgserver psycopg2-binary && python tests/rls_test.py"""
import tempfile, uuid, pgserver, psycopg2, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
ADMIN, A, B, C = (str(uuid.uuid4()) for _ in range(4))
srv = pgserver.get_server(tempfile.mkdtemp())
con = psycopg2.connect(srv.get_uri()); con.autocommit = True; cur = con.cursor()
cur.execute(f"""
create role anon nologin; create role authenticated nologin;
create schema auth; create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create schema storage; create table storage.buckets(id text primary key, name text, public boolean);
create table storage.objects(id serial primary key, bucket_id text, name text); alter table storage.objects enable row level security;
insert into auth.users values ('{A}','a@x.co'),('{B}','b@x.co'),('{C}','c@x.co');""")
cur.execute((ROOT / "supabase/migrations/001_v3_base.sql").read_text().replace("YOUR-ADMIN-UUID", ADMIN))
cur.execute((ROOT / "supabase/migrations/002_v4_clients_payments_delivery.sql").read_text())
cur.execute("grant usage on schema public, storage, auth to anon, authenticated; grant all on all tables in schema public, storage to anon, authenticated; grant all on all sequences in schema public to anon, authenticated; grant select on auth.users to anon, authenticated")
cur.execute("""insert into clients(id,name,email) values ('00000000-0000-0000-0000-00000000000a','Asha','a@x.co'),('00000000-0000-0000-0000-00000000000b','Ram','b@x.co');
insert into projects(client_id,title,agreed_price) values ('00000000-0000-0000-0000-00000000000a','Site A',10000),('00000000-0000-0000-0000-00000000000b','Site B',5000);
insert into deliveries(project_id,file_path,max_downloads) values (1,'1/a.zip',2),(2,'2/b.zip',2);
insert into storage.objects(bucket_id,name) values ('deliveries','1/a.zip'),('deliveries','2/b.zip');""")

def run(uid, sql, args=None, role="authenticated"):
    cur.execute("begin"); cur.execute(f"set local role {role}")
    if uid: cur.execute("select set_config('request.jwt.claim.sub',%s,true)", (uid,))
    try:
        cur.execute(sql, args); r = cur.fetchall() if cur.description else cur.rowcount; return r
    except psycopg2.Error as e: return type(e).__name__
    finally: cur.execute("rollback")
def admin(sql):  # persistent changes as the owner
    cur.execute(sql)
fails = []
def check(name, cond): print(("PASS " if cond else "FAIL ") + name); cond or fails.append(name)
denied = lambda r: isinstance(r, str)

check("anon sees no clients/projects/payments", all(run(None, f"select * from {t}", role="anon") in ([], "InsufficientPrivilege") for t in ("clients", "projects", "payments")))
check("anon cannot call claim_client", denied(run(None, "select claim_client()", role="anon")))
check("client A claims own record", run(A, "select claim_client()") != [(None,)])
admin(f"update clients set user_id='{A}' where email='a@x.co'; update clients set user_id='{B}' where email='b@x.co'")
check("a user with another email cannot claim a record", run(C, "select claim_client()") == [(None,)])
check("client A sees only own project", run(A, "select title from projects") == [("Site A",)])
check("client A cannot see client B's client row", run(A, "select count(*) from clients where email='b@x.co'") == [(0,)])
ins = "insert into payments(project_id,amount,method,reference,status,note) values (%s,%s,'esewa',%s,%s,%s)"
check("client can submit a payment claim", run(A, ins, (1, 5000, "REF-001", "submitted", None)) == 1)
check("client cannot insert a VERIFIED payment", denied(run(A, ins, (1, 10000, "REF-002", "verified", None))))
check("client cannot insert with an admin note", denied(run(A, ins, (1, 100, "REF-003", "submitted", "ok"))))
check("client cannot pay into someone else's project", denied(run(A, ins, (2, 100, "REF-004", "submitted", None))))
check("client cannot update a payment to verified", run(A, "update payments set status='verified'") in (0, "InsufficientPrivilege"))
admin(f"insert into payments(project_id,amount,method,reference) values (1,5000,'esewa','DUP-1')")
check("duplicate transaction reference blocked (case-insensitive)", denied(run(A, ins, (1, 5000, "dup-1", "submitted", None))))
check("non-admin cannot create clients/projects", denied(run(A, "insert into clients(name,email) values ('x','x@x.co')")) and denied(run(A, "insert into projects(client_id,title) values ('00000000-0000-0000-0000-00000000000a','x')")))

ok = lambda uid, d: run(uid, "select delivery_ok(%s)", (d,))
check("delivery locked with no verified payment", ok(A, 1) == [(False,)])
admin("update payments set status='verified' where reference='DUP-1'")
check("delivery locked with partial verified payment", ok(A, 1) == [(False,)])
admin("insert into payments(project_id,amount,method,reference,status) values (1,5000,'khalti','K-1','submitted')")
check("submitted (unverified) payment does not unlock", ok(A, 1) == [(False,)])
check("client A cannot see object while locked", run(A, "select name from storage.objects") == [])
admin("update payments set status='verified' where reference='K-1'")
check("fully verified payment unlocks delivery", ok(A, 1) == [(True,)])
check("client A sees only own unlocked object", run(A, "select name from storage.objects") == [("1/a.zip",)])
check("client B cannot see A's object", run(B, "select name from storage.objects") == [])
check("client can log a download", run(A, "insert into download_logs(delivery_id,user_id) values (1,%s)", (A,)) == 1)
check("client cannot log as another user", denied(run(A, "insert into download_logs(delivery_id,user_id) values (1,%s)", (B,))))
check("client cannot log a download for another client's delivery", denied(run(B, "insert into download_logs(delivery_id,user_id) values (1,%s)", (B,))))
admin(f"insert into download_logs(delivery_id,user_id) values (1,'{A}'),(1,'{A}')")
check("download limit locks the file", ok(A, 1) == [(False,)] and run(A, "select name from storage.objects") == [])
admin("update deliveries set max_downloads=10 where id=1; update deliveries set revoked=true where id=1")
check("revoked delivery is locked", ok(A, 1) == [(False,)])
admin("update deliveries set revoked=false, expires_at=now()-interval '1 day' where id=1")
check("expired delivery is locked", ok(A, 1) == [(False,)])
admin("update deliveries set expires_at=null where id=1")
check("restored delivery unlocks again", ok(A, 1) == [(True,)])
check("project B unpaid: locked, unless admin override", ok(B, 2) == [(False,)])
admin("update deliveries set override=true where id=2")
check("admin override unlocks unpaid project", ok(B, 2) == [(True,)])
check("admin sees everything", run(ADMIN, "select count(*) from payments") == [(2,)] and run(ADMIN, "select count(*) from clients") == [(2,)])
print(f"\n{len(fails)} failed" if fails else "\nAll access-rule tests passed"); raise SystemExit(1 if fails else 0)
