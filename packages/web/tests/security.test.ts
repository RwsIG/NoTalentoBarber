/** Isolated integration suite. Copies schema only; never writes to the real database. */
import { createClient } from '@libsql/client';
import { writeFileSync } from 'node:fs';
const source = createClient({url: process.env.DATABASE_URL!, authToken: process.env.DATABASE_AUTH_TOKEN});
const ddl = (await source.execute("SELECT name, type, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE WHEN type='table' THEN 0 ELSE 1 END")).rows;
const counts: Record<string,number> = {};
for (const row of ddl.filter(r => r.type === 'table')) counts[String(row.name)] = Number((await source.execute(`SELECT count(*) n FROM "${row.name}"`)).rows[0].n);
writeFileSync('/home/user/alerhand-tests/real-counts-before.json', JSON.stringify(counts));
const file = '/home/user/alerhand-tests/security-fixture.db';
await Bun.write(file, '');
const fixture = createClient({url:`file:${file}`});
for (const row of ddl) await fixture.execute(String(row.sql));
source.close();
process.env.DATABASE_URL=`file:${file}`;
process.env.DATABASE_AUTH_TOKEN='';
process.env.NODE_ENV='production';
process.env.RESEND_API_KEY='';
process.env.ZEROBOUNCE_API_KEY='';
process.env.SETUP_TOKEN=crypto.randomUUID()+crypto.randomUUID();
const origin = new URL(process.env.WEBSITE_URL!).origin;
const app = (await import('../src/api')).default;
let passed = 0;
function check(ok: unknown, name: string) {
 if (!ok) throw Error('FAIL: '+name);
 passed++; console.log('PASS',name);
}
async function req(path:string, input:any = {}, token='', ip='10.0.0.1', extras:Record<string,string>={}) {
 const auth=path.startsWith('auth/');
 const r=await app.fetch(new Request(origin+'/api/'+(auth?path:'rpc/'+path),{
  method:'POST', headers:{'content-type':'application/json',origin,host:new URL(origin).host,'cf-connecting-ip':ip,...(token?{authorization:`Bearer ${token}`} :{}),...extras},
  body:JSON.stringify(auth?input:{json:input})
 }));
 const raw=await r.text();let data;try {data=JSON.parse(raw)} catch {throw Error(`Non JSON ${path}: ${r.status}: ${raw.slice(0,100)}`)}
 return {r, data:data.json??data};
}
const owner={shopName:'Barbearia Teste Seguro',name:'Dono Teste',email:'Owner.Mixed@gmail.com',phone:'11900000001',password:'Teste123'};
check((await req('staff/needsSetup')).data.needsSetup,'first access enabled in isolated fixture');
check((await req('staff/setupOwner',owner)).r.status===403,'setup without token blocked');
check((await req('staff/setupOwner',{...owner,setupToken:'incorrect'})).r.status===403,'setup wrong token blocked');
check((await req('staff/setupOwner',{...owner,password:'abcdefghijk',setupToken:process.env.SETUP_TOKEN})).r.status===400,'weak password blocked');
check((await req('staff/setupOwner',{...owner,password:'Teste12',setupToken:process.env.SETUP_TOKEN})).r.status===400,'setup password below eight characters blocked');
const setup=await Promise.all([1,2].map(i=>req('staff/setupOwner',{...owner,setupToken:process.env.SETUP_TOKEN},'',`10.0.1.${i}`)));
check(setup.filter(x=>x.r.ok).length===1 && setup.some(x=>x.r.status===403),'simultaneous setup accepts eight-character password and creates only one owner');
const ownerId=setup.find(x=>x.r.ok)!.data.id;
check(!(await req('staff/needsSetup')).data.needsSetup,'setup closes after owner creation');
check((await req('shop/info')).data.settings.shopName===owner.shopName,'configured shop name persists');
check((await req('auth/sign-in/email',{email:owner.email.toLowerCase(),password:owner.password})).r.status===401,'email case enforced');
const login=await req('auth/sign-in/email',{email:owner.email,password:owner.password},'', '10.0.2.1');
check(login.r.status===200,'correct exact email/password login');
const ownerToken=login.data.token;
const cookies=login.r.headers.getSetCookie().join(';');
check(cookies.includes('Secure')&&cookies.includes('HttpOnly')&&cookies.toLowerCase().includes('samesite=lax'),'Secure HttpOnly SameSite cookies');
check((await req('auth/sign-up/email',{email:'anon@gmail.com',password:owner.password,name:'Anon'})).r.status===403,'public auth signup blocked');
const attempts=[];
for(let i=0;i<6;i++) attempts.push((await req('auth/sign-in/email',{email:'ghost-login@gmail.com',password:'wrongPassword123'},'', '10.0.3.1')).r.status);
check(attempts.slice(0,5).every(s=>s===401)&&attempts[5]===429,'login sixth error blocked');
check((await req('auth/sign-in/email/',{email:'ghost-login@gmail.com',password:'wrongPassword123'},'', '10.0.3.1')).r.status===429,'trailing slash cannot bypass login limit');
check((await req('auth/sign-in%2Femail',{email:owner.email.toLowerCase(),password:owner.password},'','10.0.4.1')).r.status===400,'encoded auth path refused');
const parallelLogin = await Promise.all(Array.from({length:10},()=>req('auth/sign-in/email',{email:'parallel-ghost@gmail.com',password:'WrongPass12345'},'','10.0.4.10')));
check(parallelLogin.filter(x=>x.r.status===401).length===5 && parallelLogin.filter(x=>x.r.status===429).length===5,'parallel wrong-password attempts cannot bypass limit');
check((await req('clients/list',{},ownerToken,'10.0.4.2',{origin:'https://evil.example'})).r.status===403,'foreign origin blocked even with valid login');
const noOrigin = await app.fetch(new Request(origin+'/api/rpc/clients/list',{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'cross-site',authorization:`Bearer ${ownerToken}`},body:JSON.stringify({json:{}})}));
check(noOrigin.status===403 && noOrigin.headers.get('cache-control')==='no-store','origin-less cross-site mutation blocked and not cached');
check((await req('staff/list')).r.status===401,'staff contacts require login');
check((await req('clients/list')).r.status===401,'client list requires login');
check((await req('services/list')).r.status===401,'inactive services list private');
check((await req('shop/settings')).r.status===401,'settings require login');
const barber=await req('staff/create',{name:'Barbeiro Teste',email:'Barber.Test@gmail.com',password:owner.password,phone:'11900000002',commissionPct:20},ownerToken);
check(barber.r.ok,'owner creates barber');const barberId=barber.data.id;
const barberLogin=await req('auth/sign-in/email',{email:'Barber.Test@gmail.com',password:owner.password},'','10.0.5.1');
check(barberLogin.r.ok,'barber logs in');const barberToken=barberLogin.data.token;
check((await req('staff/update',{id:ownerId,photoUrl:'/images/hero.jpg',name:'Dono Teste',role:'owner',active:true},ownerToken)).r.ok,'owner saves own profile photo with unchanged role');
check((await req('staff/me',{},ownerToken)).r.ok,'owner session stays active after photo edit');
check((await req('staff/update',{id:barberId,photoUrl:'/images/hero.jpg',role:'barber',active:true},ownerToken)).r.ok,'owner edits barber profile with unchanged role');
check((await req('staff/me',{},barberToken)).r.ok,'barber session stays active after profile edit');
check((await req('staff/update',{id:ownerId,email:owner.email,role:'owner',active:true,bio:'Perfil atualizado'},ownerToken)).r.ok,'unchanged email and permissions accepted in profile edit');
check((await req('staff/me',{},ownerToken)).r.ok,'unchanged credentials do not revoke owner session');
const members=(await req('staff/list',{},barberToken)).data;
check(members.find((x:any)=>x.id===ownerId).email==='' && members.find((x:any)=>x.id===ownerId).userId==='', 'barber cannot read owner email or internal account ID');
const publicStaff=(await req('staff/barbers')).data;
check(publicStaff.every((x:any)=>!('phone' in x)&&!('email' in x)&&!('userId' in x)), 'public staff API has no phone or email');
check((await req('staff/update',{id:ownerId,name:'Attacker'},barberToken)).r.status===403,'barber cannot edit owner');
check((await req('staff/update',{id:ownerId,role:'barber'},ownerToken)).r.status===400,'owner cannot demote self');
check((await req('uploads/presign',{filename:'a.png',contentType:'image/png',sizeBytes:100,folder:'logo'},barberToken)).r.status===403,'public site photos owner-only');
check((await req('uploads/presign',{filename:'a.svg',contentType:'image/svg+xml',sizeBytes:100,folder:'logo'},ownerToken)).r.status===400,'SVG upload blocked');
check((await req('uploads/presign',{filename:'a.png',contentType:'image/png',sizeBytes:9*1024*1024,folder:'logo'},ownerToken)).r.status===400,'oversized image upload blocked');
const upload=await req('uploads/presign',{filename:'a.png',contentType:'image/png',sizeBytes:100,folder:'logo'},ownerToken);
check(upload.r.ok && upload.data.url.includes('content-length') && upload.data.url.includes('content-type'), 'signed upload binds size and content type');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII=','base64');
const actualUpload=await req('uploads/presign',{filename:'security-check.png',contentType:'image/png',sizeBytes:png.length,folder:'site'},ownerToken);
const {s3,S3_BUCKET}=await import('../src/api/lib/s3');
const {DeleteObjectCommand}=await import('@aws-sdk/client-s3');
try {
 const wrong=await fetch(actualUpload.data.url,{method:'PUT',headers:{'content-type':'image/svg+xml'},body:png});
 check(!wrong.ok,'storage rejects signed URL with wrong MIME type');
 const wrongSize=await fetch(actualUpload.data.url,{method:'PUT',headers:{'content-type':'image/png'},body:Buffer.concat([png,Buffer.from('extra')])});
 check(!wrongSize.ok,'storage rejects signed URL with wrong content length');
 const sent=await fetch(actualUpload.data.url,{method:'PUT',headers:{'content-type':'image/png'},body:png});
 check(sent.ok,'actual signed PNG upload accepted by storage');
 const media=await app.fetch(new Request(origin+actualUpload.data.publicUrl));
 check(media.ok && media.headers.get('content-type')==='image/png' && (await media.arrayBuffer()).byteLength===png.length,'uploaded PNG served with safe type and exact size');
} finally {
 await s3.send(new DeleteObjectCommand({Bucket:S3_BUCKET,Key:actualUpload.data.key}));
}
check((await req('gallery/add',{key:'logo/private.png',filename:'x'},barberToken)).r.status===400,'gallery cannot register arbitrary object keys');
check((await req('gallery/add',{key:`galeria/${Date.now()}-${'0'.repeat(24)}.png`,filename:'x'},barberToken)).r.status===400,'gallery rejects nonexistent upload even with valid key shape');
for(const path of ['galeria/1234-photo.jpg','logo/evil.svg','../.env']) {
 const r=await app.fetch(new Request(origin+'/api/media/'+path)); check(r.status===400||r.status===404,'public media refuses '+path);
}
check((await req('shop/updateSettings',{shopName:'X',logoUrl:'javascript:alert(1)',gapMin:10,slotStepMin:15,minLeadMin:15,maxAdvanceDays:60},ownerToken)).r.status===400,'malicious image URL blocked');
const services=(await req('services/active')).data;
const service=services.find((s:any)=>s.durationMin===10)??services[0];
const time=(await req('shop/now')).data;
const {addDays}=await import('../src/api/lib/time');
const dates:string[]=[];
for(let i=2;dates.length<8 && i<20;i++) {
 const date=addDays(time.date,i);
 const a=await req('appointments/availability',{staffId:ownerId,date,serviceIds:[service.id]});
 if(a.data.slots?.length>6) dates.push(date);
}
check(dates.length>=6,'future free slots available');
const slots=(await req('appointments/availability',{staffId:ownerId,date:dates[0],serviceIds:[service.id]})).data.slots;
const basic={staffId:ownerId,date:dates[0],startTime:slots[0],serviceIds:[service.id],clientName:'Cliente Seguro',clientPhone:'11900000111'};
const race=await Promise.all(Array.from({length:6},(_,i)=>req('appointments/create',{...basic,clientPhone:`1190000012${i}`},'',`10.0.10.${i}`)));
check(race.filter(x=>x.r.ok).length===1 && race.filter(x=>x.r.status===409).length===5,'six simultaneous same-slot requests: exactly one success');
const first=race.find(x=>x.r.ok)!.data;
check(first.code.length===8,'new appointment code has eight characters');
const range={from:dates[0],to:dates[7],staffId:null};
const ownerCalendar=await req('appointments/calendar',range,ownerToken);
check(ownerCalendar.r.ok && ownerCalendar.data.barbers.length===2 && ownerCalendar.data.days.some((d:any)=>d.agenda.some((b:any)=>b.appointments.some((a:any)=>a.id===first.id))),'owner calendar includes team and real appointment');
const privateCalendar=await req('appointments/calendar',{...range,staffId:ownerId},barberToken);
check(privateCalendar.r.ok && privateCalendar.data.barbers.every((b:any)=>b.id===barberId) && privateCalendar.data.days.every((d:any)=>d.agenda.every((b:any)=>b.barber.id===barberId)),'barber calendar cannot access owner agenda by changing filter');
check((await req('appointments/calendar',range)).r.status===401,'calendar requires authentication');
check((await req('appointments/calendar',{...range,to:addDays(range.from,42)},ownerToken)).r.status===400,'calendar rejects ranges longer than 42 days');
check((await req('appointments/calendar',{...range,to:addDays(range.from,-1)},ownerToken)).r.status===400,'calendar rejects reversed range');
const monthRace=await Promise.all(dates.slice(1,7).map((date,i)=>req('appointments/create',{...basic,staffId:i%2?barberId:ownerId,date,startTime:'09:00',clientPhone:i%2?'+55 11 90000-0111':'(11) 90000-0111'},'',`10.0.11.${i}`)));
check(monthRace.filter(x=>x.r.ok).length===4 && monthRace.filter(x=>x.r.status===429).length===2,'parallel requests across barbers enforce four bookings per phone/month');
check((await req('appointments/create',{...basic,date:dates[1],serviceIds:[service.id,service.id],clientPhone:'11900000444'},'','10.0.12.1')).r.status===400,'duplicate service selection blocked');
check((await req('appointments/create',{...basic,clientName:'A'.repeat(5000)},'','10.0.12.2')).r.status===400,'huge client name rejected');
check((await req('appointments/create',{...basic,notes:'A'.repeat(200000)},'','10.0.12.3')).r.status===400,'huge notes rejected');
const lookup=(await req('appointments/lookup',{phone:first.clientPhone,code:first.code}));
check(lookup.r.ok, 'appointment lookup with correct phone/code');
const guesses=[];
for(let i=0;i<7;i++) guesses.push((await req('appointments/lookup',{phone:'11900000999',code:'XXXXXXXX'},'','10.0.13.1')).r.status);
check(guesses.slice(0,6).every(s=>s===404) && guesses[6]===429,'seventh incorrect appointment-code attempt blocked');
check((await req('appointments/cancelByClient',{phone:'11900000999',code:'XXXXXXXX'},'','10.0.13.1')).r.status===429,'cancel shares brute-force block');
const done=monthRace.find(x=>x.r.ok)!.data;
const completes=await Promise.all([1,2].map(i=>req('appointments/complete',{id:done.id,extras:[{name:'Extra',priceCents:1000}]},ownerToken,`10.0.14.${i}`)));
check(completes.filter(x=>x.r.ok).length===1 && completes.some(x=>x.r.status===409),'double complete cannot duplicate extras');
check((await req('appointments/cancelByStaff',{id:first.id},ownerToken)).r.ok,'owner cancels appointment');
check((await req('appointments/setStatus',{id:first.id,status:'confirmed'},ownerToken)).r.status===409,'cancelled booking cannot reopen over a sold slot');
check((await req('staff/update',{id:barberId,password:'Nova123'},ownerToken)).r.status===400,'password update below eight characters blocked');
check((await req('staff/update',{id:barberId,password:'Nova1234'},ownerToken)).r.ok,'owner changes barber password to exactly eight characters');
check((await req('staff/me',{},barberToken)).r.status===401,'old session invalid after password change');
const newBarberLogin=await req('auth/sign-in/email',{email:'Barber.Test@gmail.com',password:'Nova1234'},'','10.0.15.1');
check(newBarberLogin.r.ok,'login succeeds after eight-character password update');
check((await req('staff/update',{id:barberId,role:'owner'},ownerToken)).r.ok,'real permission change still allowed to owner');
check((await req('staff/me',{},newBarberLogin.data.token)).r.status===401,'real permission change still revokes previous session');
const large=await app.fetch(new Request(origin+'/api/rpc/appointments/create',{method:'POST',headers:{origin,host:new URL(origin).host,'content-type':'application/json'},body:'x'.repeat(1024*1024+100)}));
check(large.status===413,'API body over 1 MB rejected');
const errs=await req('clients/list');check(errs.r.headers.get('cache-control')==='no-store'&&errs.r.headers.get('x-content-type-options')==='nosniff','API private caching disabled and security headers present');
writeFileSync('/home/user/alerhand-tests/security-results.json',JSON.stringify({passed,allPassed:true},null,2));
console.log('TOTAL PASSED:',passed);
fixture.close();process.exit(0);
