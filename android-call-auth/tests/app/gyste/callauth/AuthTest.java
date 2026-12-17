package app.gyste.callauth;

import app.gyste.callauth.NativeAuthController.VerifiedSession;
import app.gyste.callenrollment.*;
import java.util.UUID;
import java.net.URI;
import java.net.URL;
import java.io.*;
import java.time.*;
import java.security.cert.Certificate;
import java.util.ArrayList;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

public final class AuthTest {
    static final UUID A=UUID.fromString("10000000-0000-4000-8000-000000000001");
    static final UUID B=UUID.fromString("10000000-0000-4000-8000-000000000002");
    static final Instant NOW=Instant.parse("2026-12-17T14:00:00Z");
    static final Clock CLOCK=Clock.fixed(NOW,ZoneOffset.UTC);
    static final URI ORIGIN=URI.create("https://abcdefghijklmnopqrst.supabase.co/");
    static final String PUB="sb_publishable_fake";
    static final String ACCESS="fake.test.access", NEW="fake.test.new";
    static int checks;
    static String user(UUID id, String role, boolean anon) {
        return "{\"id\":\""+id+"\",\"role\":\""+role+"\",\"is_anonymous\":"+anon+"}";
    }
    static String auth(UUID id) {
        return "{\"access_token\":\""+ACCESS+"\",\"refresh_token\":\"refresh-old\",\"expires_in\":1800,\"token_type\":\"bearer\",\"user\":"+user(id,"authenticated",false)+"}";
    }
    static final class Connection extends HttpsURLConnection {
        final ByteArrayOutputStream body = new ByteArrayOutputStream();
        int response=200;
        String reply;
        boolean closed;
        Connection(URL url, String reply) { super(url); this.reply=reply; }
        @Override public int getResponseCode(){return response;}
        @Override public OutputStream getOutputStream(){return body;}
        @Override public InputStream getInputStream(){return new ByteArrayInputStream(reply.getBytes(java.nio.charset.StandardCharsets.UTF_8));}
        @Override public String getContentType(){return "application/json; charset=utf-8";}
        @Override public void connect(){}
        @Override public void disconnect(){closed=true;}
        @Override public boolean usingProxy(){return false;}
        @Override public String getCipherSuite(){return "test";}
        @Override public Certificate[] getLocalCertificates(){return null;}
        @Override public Certificate[] getServerCertificates(){return null;}
    }
    static class Disk implements NativeCallLeaseStore.PrivateRecord {
        NativeCallLeaseStore.Record record;
        @Override public NativeCallLeaseStore.Record load(){return record;}
        @Override public void save(UUID uid, UUID id, String bearer, Instant expiry){record=new NativeCallLeaseStore.Record(uid,id,bearer,expiry);}
        @Override public void clear(){record=null;}
    }
    static final class Registry implements DeviceEnrollment.UserScopedRegistry {
        int revocations;
        @Override public void register(String bearer, UUID id, String token){}
        @Override public void revoke(String bearer, UUID id){revocations++;}
    }
    static void ok(boolean b,String description) {
        checks++;
        if(!b)throw new AssertionError(description);
    }
    @FunctionalInterface interface Action{void run()throws Exception;}
    static void rejected(Action action,String d)throws Exception{
        try{action.run();}catch(IOException e){ok("Native sign-in could not be verified".equals(e.getMessage()) && e.getCause()==null,d);return;}
        throw new AssertionError(d);
    }
    static void http()throws Exception{
        ArrayList<Connection> seen=new ArrayList<>();
        String[] token={auth(A)}, profile={user(A,"authenticated",false)};
        int[] response={200};
        SupabaseNativeAuth source=new SupabaseNativeAuth(ORIGIN,PUB,CLOCK,url->{
            boolean exchange=url.getPath().endsWith("/token");
            Connection c=new Connection(url,exchange?token[0]:profile[0]);
            c.response=exchange?response[0]:200;seen.add(c);return c;
        });
        char[] testPassword={'p','"','ñ','\\'};
        var validated=source.password("sample@example.invalid",testPassword);
        ok(A.equals(validated.account) && ACCESS.equals(validated.bearer) && "refresh-old".equals(validated.refresh),"only verified user accepted");
        ok(NOW.plusSeconds(1800).equals(validated.expiresAt),"relative expiry bounded");
        ok(seen.get(0).getURL().toString().equals(ORIGIN+"auth/v1/token?grant_type=password") && "POST".equals(seen.get(0).getRequestMethod()),"exact first-party password endpoint");
        ok(new JSONObject(seen.get(0).body.toString(java.nio.charset.StandardCharsets.UTF_8)).getString("password").equals(new String(testPassword)),"JSON safely escapes password");
        ok(seen.get(0).getRequestProperty("Authorization")==null && PUB.equals(seen.get(0).getRequestProperty("apikey")),"no authorization on credential exchange");
        ok(seen.get(1).getURL().toString().equals(ORIGIN+"auth/v1/user") && "GET".equals(seen.get(1).getRequestMethod()),"user verified separately");
        ok(("Bearer "+ACCESS).equals(seen.get(1).getRequestProperty("Authorization")) && seen.get(1).body.size()==0,"validated user request scoped to access token");
        ok(seen.stream().allMatch(c->c.closed && !c.getInstanceFollowRedirects() && c.getConnectTimeout()==2000 && c.getReadTimeout()==2500),"connections bounded and closed without redirects");
        source.refresh("refresh-old");
        ok(seen.get(2).getURL().toString().contains("grant_type=refresh_token"),"exact refresh endpoint");
        ok(new JSONObject(seen.get(2).body.toString()).length()==1,"refresh never sends password or user identity");
        profile[0]=user(B,"authenticated",false);rejected(()->source.refresh("refresh-old"),"account mismatch fails closed");
        profile[0]=user(A,"authenticated",true);rejected(()->source.refresh("refresh-old"),"anonymous fails closed");
        profile[0]=user(A,"service_role",false);rejected(()->source.refresh("refresh-old"),"admin role fails closed");
        profile[0]=user(A,"authenticated",false)+" extra";rejected(()->source.refresh("refresh-old"),"trailing JSON rejected");
        profile[0]=user(A,"authenticated",false);
        token[0]=auth(A).replace("1800","9000");rejected(()->source.refresh("refresh-old"),"TTL must be bounded");
        token[0]=auth(A).replace("1800","1800.5");rejected(()->source.refresh("refresh-old"),"TTL must be integer");
        token[0]=auth(A)+" ".repeat(33000);rejected(()->source.refresh("refresh-old"),"oversize response rejected");
        token[0]=auth(A);response[0]=302;rejected(()->source.refresh("refresh-old"),"redirect rejected without exposing body");
        int prev=seen.size();
        rejected(()->source.password("a@b\n",testPassword),"invalid email rejected");
        rejected(()->source.refresh("bad replay \""),"invalid token rejected");
        ok(seen.size()==prev,"no I/O for preflight failure");
        try{new SupabaseNativeAuth(URI.create("https://abcdefghijklmnopqrst.supabase.co.bad.example"),PUB,CLOCK);throw new AssertionError("lookalike origin");}
        catch(IllegalArgumentException expected){ok(true,"lookalike origin rejected");}
        try{new SupabaseNativeAuth(ORIGIN,"sb_secret_never",CLOCK);throw new AssertionError("privilege");}
        catch(IllegalArgumentException expected){ok(true,"service key rejected");}
    }
    static void controller()throws Exception{
        var store=new NativeCallLeaseStore(new Disk(),CLOCK);
        var registry=new Registry();
        var devices=new DeviceEnrollment(store,registry);
        var visible=new AtomicBoolean(true);
        var hideDuringPassword=new AtomicBoolean(false);
        var began=new CountDownLatch(1);
        var unblocked=new CountDownLatch(1);
        var blockPassword=new AtomicBoolean(false);
        var wrongRefresh=new AtomicBoolean(false);
        var controller=new NativeAuthController(store,devices,new NativeAuthController.AuthSource(){
            @Override public VerifiedSession password(String email,char[] input)throws IOException{
                if(blockPassword.get()){
                    began.countDown();
                    try{if(!unblocked.await(2,TimeUnit.SECONDS))throw new IOException("test timeout");}
                    catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException("test interrupted");}
                }
                if(hideDuringPassword.get())visible.set(false);
                return new VerifiedSession(A,ACCESS,"refresh-old",NOW.plusSeconds(1800));
            }
            @Override public VerifiedSession refresh(String token){
                return new VerifiedSession(wrongRefresh.get()?B:A,NEW,"refresh-new",NOW.plusSeconds(1800));
            }
        });
        char[] chars={'t','e','s','t'};
        visible.set(false);
        ok(!controller.signIn(visible::get,"sample@example.invalid",chars) && chars[0]=='\0' && store.currentSession()==null,"background sign-in cannot install credentials");
        visible.set(true);
        chars=new char[]{'t','e','s','t'};
        ok(controller.signIn(visible::get,"sample@example.invalid",chars) && chars[0]=='\0',"foreground sign-in and password buffer cleared");
        var first=store.currentSession();
        ok(first!=null && A.equals(first.account()),"validated account reaches actual lease store");
        ok(controller.refresh(first) && first==store.currentSession() && NEW.equals(first.accessToken()),"refresh keeps expected account and lease identity");
        wrongRefresh.set(true);
        ok(!controller.refresh(first) && NEW.equals(first.accessToken()),"mismatched rotation is not installed");
        ok(!controller.refresh(first),"failed rotation cannot be replayed automatically");
        controller.signOut();
        ok(store.currentSession()==null && registry.revocations==1,"sign-out clears lease and revokes installation");
        ok(!controller.refresh(first),"stale refresh rejected after sign-out");
        hideDuringPassword.set(true);
        ok(!controller.signIn(visible::get,"sample@example.invalid",new char[]{'x'}) && store.currentSession()==null,
                "reply cannot install after the Activity goes into background");
        hideDuringPassword.set(false);
        visible.set(true);
        blockPassword.set(true);
        ExecutorService executor=Executors.newSingleThreadExecutor();
        try{
            Future<Boolean> login=executor.submit(()->controller.signIn(visible::get,"sample@example.invalid",new char[]{'x'}));
            ok(began.await(2,TimeUnit.SECONDS),"outstanding authentication");
            controller.signOut();
            unblocked.countDown();
            ok(!login.get(2,TimeUnit.SECONDS) && store.currentSession()==null,"late sign-in cannot revive signed-out account");
        }finally{executor.shutdownNow();}
    }
    public static void main(String[] args)throws Exception{
        http();controller();
        System.out.println("GYSTE native authentication: " + checks + " synthetic checks passed");
    }
}
