require("dotenv").config();
const path = require("path");
const fs = require("fs");
const express = require("express");
const helmet = require("helmet");
const compression = require("compression");
const session = require("express-session");
const FileStoreFactory = require("session-file-store")(session);
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const Database = require("./lib/database");
const ExcelJS = require("exceljs");
const { z } = require("zod");

async function main() {
const app = express();
const PORT = Number(process.env.PORT || 3000);
const root = __dirname;
const dataDir = path.join(root, "data");
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = process.env.DB_FILE || path.join(dataDir, "servilink.sqlite");
fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
const db = await Database.open(dbPath);

db.exec(`
CREATE TABLE IF NOT EXISTS admins (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'admin',
 active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS service_categories (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, description TEXT DEFAULT '',
 active INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS services (
 id INTEGER PRIMARY KEY AUTOINCREMENT, category_id INTEGER NOT NULL,
 name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(category_id) REFERENCES service_categories(id)
);
CREATE TABLE IF NOT EXISTS professionals (
 id INTEGER PRIMARY KEY AUTOINCREMENT, full_name TEXT NOT NULL, phone TEXT NOT NULL,
 category_id INTEGER NOT NULL, specialisations TEXT DEFAULT '', region TEXT NOT NULL DEFAULT 'Greater Accra',
 city TEXT NOT NULL, community TEXT DEFAULT '', address TEXT DEFAULT '',
 latitude REAL, longitude REAL, service_areas TEXT DEFAULT '', experience_years INTEGER DEFAULT 0,
 verification_status TEXT NOT NULL DEFAULT 'pending', availability TEXT NOT NULL DEFAULT 'available',
 notes TEXT DEFAULT '', active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(category_id) REFERENCES service_categories(id)
);
CREATE TABLE IF NOT EXISTS requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT, reference TEXT NOT NULL UNIQUE,
 customer_name TEXT NOT NULL, phone TEXT NOT NULL, category_id INTEGER NOT NULL,
 service_id INTEGER, description TEXT NOT NULL, region TEXT NOT NULL,
 city TEXT NOT NULL, community TEXT NOT NULL, landmark TEXT DEFAULT '',
 latitude REAL, longitude REAL, preferred_date TEXT DEFAULT '', preferred_time TEXT DEFAULT '',
 photo_path TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'new',
 submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, callback_due_at TEXT NOT NULL,
 callback_at TEXT DEFAULT '', callback_outcome TEXT DEFAULT '', assigned_professional_id INTEGER,
 admin_notes TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(category_id) REFERENCES service_categories(id),
 FOREIGN KEY(service_id) REFERENCES services(id),
 FOREIGN KEY(assigned_professional_id) REFERENCES professionals(id)
);
CREATE TABLE IF NOT EXISTS request_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL, admin_id INTEGER,
 old_status TEXT, new_status TEXT NOT NULL, note TEXT DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(request_id) REFERENCES requests(id) ON DELETE CASCADE,
 FOREIGN KEY(admin_id) REFERENCES admins(id)
);
CREATE TABLE IF NOT EXISTS notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER,
 channel TEXT NOT NULL, recipient TEXT NOT NULL, message TEXT NOT NULL,
 status TEXT NOT NULL, provider_response TEXT DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(request_id) REFERENCES requests(id)
);
CREATE TABLE IF NOT EXISTS reviews (
 id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL UNIQUE,
 rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), comment TEXT DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(request_id) REFERENCES requests(id)
);
CREATE INDEX IF NOT EXISTS idx_requests_status ON requests(status);
CREATE INDEX IF NOT EXISTS idx_requests_submitted ON requests(submitted_at);
CREATE INDEX IF NOT EXISTS idx_professionals_skill_area ON professionals(category_id, region, city, active);
`);

const categorySeed = [
 ["Plumbing","Pipe repairs, leaks, drainage and water systems",1,["Pipe repairs","Leak detection","Toilet installation and repair","Drainage and blocked pipes","Water pump installation","Water tank installation"]],
 ["Electrical","Domestic and commercial electrical services",2,["House wiring","Electrical fault detection","Lighting and sockets","Generator connections","Electrical installations"]],
 ["Building & Construction","Building, finishing and renovation",3,["Masonry","Plastering","Tiling","Screeding","Renovations","Roofing","Ceiling installation"]],
 ["Welding & Metal Works","Metal fabrication and repairs",4,["Gate fabrication","Burglar-proofing","Metal doors and windows","Railings","General welding"]],
 ["Carpentry & Furniture","Woodwork, furniture and fittings",5,["Furniture repairs","Wardrobes and cabinets","Door repairs","Kitchen cabinets","Furniture assembly"]],
 ["Painting & Decoration","Painting and decorative finishes",6,["Interior painting","Exterior painting","Wallpaper installation","Wall finishes","POP decoration"]],
 ["AC & Refrigeration","Cooling and refrigeration services",7,["AC installation","AC servicing","AC repairs","Refrigerator repairs","Freezer repairs","Gas refilling"]],
 ["Cleaning","Home, office and post-construction cleaning",8,["House cleaning","Deep cleaning","Office cleaning","Post-construction cleaning","Compound cleaning"]],
 ["Pest Control","Pest inspection and treatment",9,["Fumigation","Termite control","Rodent control","General pest control"]],
 ["Security Systems","Home and business security installations",10,["CCTV installation","Alarm systems","Electric fencing","Access control"]],
 ["Technology & Connectivity","Home and office technology services",11,["Networking","Internet installation","Satellite installation","Computer setup"]],
 ["Appliance Repairs","Household appliance repair services",12,["Washing machine repairs","Television repairs","Microwave repairs","Cooker repairs","Fridge repairs"]],
 ["Gardening & Outdoor","Outdoor maintenance and landscaping",13,["Landscaping","Lawn mowing","Tree trimming","Garden maintenance"]],
 ["Moving & Relocation","Household and office relocation",14,["House moving","Packing services","Furniture transportation","Loading and unloading"]],
 ["Roofing & Gutters","Roof installation and maintenance",15,["Roof installation","Roof repairs","Gutter installation","Gutter cleaning"]],
 ["Glass & Aluminium","Glass, aluminium doors and windows",16,["Window installation","Aluminium doors","Glass partitions","Glass repairs"]],
 ["Water & Borehole Services","Water supply and borehole maintenance",17,["Water delivery","Borehole drilling","Borehole maintenance","Pump maintenance"]],
 ["Waste & Septic Services","Waste and sanitation services",18,["Waste collection","Septic tank emptying","Soakaway services","Drain cleaning"]],
 ["Generator Services","Generator installation and maintenance",19,["Generator installation","Generator servicing","Generator repairs"]],
 ["General Handyman","Small repairs and household maintenance",20,["Furniture assembly","Minor household repairs","Door and lock repairs","Mounting and installation"]]
];
const count = db.prepare("SELECT COUNT(*) n FROM service_categories").get().n;
if (!count) {
 const insertCat = db.prepare("INSERT INTO service_categories(name,description,sort_order) VALUES(?,?,?)");
 const insertSvc = db.prepare("INSERT INTO services(category_id,name) VALUES(?,?)");
 const tx = db.transaction(() => categorySeed.forEach(([name,desc,order,services]) => {
   const info = insertCat.run(name,desc,order); services.forEach(s => insertSvc.run(info.lastInsertRowid,s));
 }));
 tx();
}

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: { directives: {
 defaultSrc:["'self'"], scriptSrc:["'self'"], styleSrc:["'self'","https://fonts.googleapis.com"],
 fontSrc:["'self'","https://fonts.gstatic.com"], imgSrc:["'self'","data:"], connectSrc:["'self'"],
 objectSrc:["'none'"], upgradeInsecureRequests: null
}}}));
app.use(compression());
app.use(express.json({limit:"1mb"}));
app.use(express.urlencoded({extended:false,limit:"1mb"}));
app.use(session({
 name:"servilink.sid", secret:process.env.SESSION_SECRET || "development-only-change-this-secret",
 resave:false, saveUninitialized:false, store:new FileStoreFactory({path:path.join(dataDir,"sessions"),ttl:8*60*60}),
 cookie:{httpOnly:true,sameSite:"strict",secure:process.env.NODE_ENV==="production",maxAge:8*60*60*1000}
}));
app.use("/api/", rateLimit({windowMs:15*60*1000,limit:300,standardHeaders:true,legacyHeaders:false}));
app.use("/api/auth/login", rateLimit({windowMs:15*60*1000,limit:8,standardHeaders:true,legacyHeaders:false}));
app.use(express.static(path.join(root,"public")));

const asyncRoute = fn => (req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
const adminOnly = (req,res,next) => req.session.admin ? next() : res.status(401).json({error:"Please sign in as an administrator."});
const clean = v => String(v ?? "").trim();
const statuses = ["new","reviewing","finding_professional","ready_for_callback","customer_contacted","connected","in_progress","completed","cancelled","no_professional_found"];
function reference() {
 const d = new Date(); const y = d.getFullYear();
 const day = String(d.getDate()).padStart(2,"0");
 const rand = Math.floor(100000 + Math.random()*900000);
 return `SL-${y}${String(d.getMonth()+1).padStart(2,"0")}${day}-${rand}`;
}
function distanceKm(aLat,aLng,bLat,bLng) {
 if ([aLat,aLng,bLat,bLng].some(v=>v===null||v===undefined||!Number.isFinite(Number(v)))) return null;
 const R=6371, rad=x=>x*Math.PI/180, dLat=rad(bLat-aLat), dLng=rad(bLng-aLng);
 const x=Math.sin(dLat/2)**2+Math.cos(rad(aLat))*Math.cos(rad(bLat))*Math.sin(dLng/2)**2;
 return R*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
}
async function sendSms(to,message,requestId) {
 let status="not_configured", response="SMS provider is not configured.";
 try {
  if (process.env.SMS_PROVIDER==="hubtel" && process.env.HUBTEL_CLIENT_ID && process.env.HUBTEL_CLIENT_SECRET) {
   const auth=Buffer.from(`${process.env.HUBTEL_CLIENT_ID}:${process.env.HUBTEL_CLIENT_SECRET}`).toString("base64");
   const url="https://sms.hubtel.com/v1/messages/send";
   const params=new URLSearchParams({From:process.env.HUBTEL_SENDER_ID||"ServiLink",To:to,Content:message});
   const r=await fetch(`${url}?${params}`,{headers:{Authorization:`Basic ${auth}`}});
   response=await r.text(); status=r.ok?"sent":"failed";
  }
 } catch(e) { status="failed"; response=e.message; }
 db.prepare("INSERT INTO notifications(request_id,channel,recipient,message,status,provider_response) VALUES(?,?,?,?,?,?)")
   .run(requestId,"sms",to,message,status,response.slice(0,1000));
 return {status,response};
}
app.get("/api/health",(req,res)=>res.json({ok:true,service:"ServiLink Ghana",time:new Date().toISOString()}));
app.get("/api/services",(req,res)=>{
 const rows=db.prepare(`SELECT c.id category_id,c.name category,c.description,s.id service_id,s.name service
 FROM service_categories c LEFT JOIN services s ON s.category_id=c.id AND s.active=1
 WHERE c.active=1 ORDER BY c.sort_order,c.name,s.name`).all();
 const map=new Map();
 rows.forEach(r=>{if(!map.has(r.category_id))map.set(r.category_id,{id:r.category_id,name:r.category,description:r.description,services:[]});if(r.service_id)map.get(r.category_id).services.push({id:r.service_id,name:r.service});});
 res.json([...map.values()]);
});
const requestSchema=z.object({
 customerName:z.string().trim().min(2).max(100), phone:z.string().trim().min(7).max(25),
 categoryId:z.coerce.number().int().positive(), serviceId:z.union([z.coerce.number().int().positive(),z.literal(""),z.null()]).optional(),
 description:z.string().trim().min(5).max(1500), region:z.string().trim().min(2).max(80),
 city:z.string().trim().min(2).max(100), community:z.string().trim().min(2).max(100),
 landmark:z.string().trim().max(250).optional().default(""),
 preferredDate:z.string().max(20).optional().default(""),preferredTime:z.string().max(30).optional().default(""),
 latitude:z.preprocess(v=>v===""||v===null||v===undefined?undefined:Number(v),z.number().min(-90).max(90).optional()),
 longitude:z.preprocess(v=>v===""||v===null||v===undefined?undefined:Number(v),z.number().min(-180).max(180).optional()),
 consent:z.literal(true)
});
app.post("/api/requests",rateLimit({windowMs:60*60*1000,limit:10,standardHeaders:true,legacyHeaders:false}),asyncRoute(async(req,res)=>{
 const parsed=requestSchema.safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:"Please check the required fields.",details:parsed.error.issues.map(i=>({field:i.path.join("."),message:i.message}))});
 const v=parsed.data;
 const cat=db.prepare("SELECT id FROM service_categories WHERE id=? AND active=1").get(v.categoryId);
 if(!cat)return res.status(400).json({error:"Please select a valid service category."});
 const svc=v.serviceId?db.prepare("SELECT id FROM services WHERE id=? AND category_id=? AND active=1").get(Number(v.serviceId),v.categoryId):null;
 if(v.serviceId&&!svc)return res.status(400).json({error:"Please select a valid service."});
 const now=new Date(), due=new Date(now.getTime()+10*60*1000), ref=reference();
 const info=db.prepare(`INSERT INTO requests(reference,customer_name,phone,category_id,service_id,description,region,city,community,landmark,latitude,longitude,preferred_date,preferred_time,callback_due_at)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(ref,v.customerName,v.phone,v.categoryId,svc?svc.id:null,v.description,v.region,v.city,v.community,v.landmark||"",v.latitude??null,v.longitude??null,v.preferredDate||"",v.preferredTime||"",due.toISOString());
 const id=info.lastInsertRowid;
 db.prepare("INSERT INTO request_history(request_id,new_status,note) VALUES(?,?,?)").run(id,"new","Customer submitted request.");
 const catName=db.prepare("SELECT name FROM service_categories WHERE id=?").get(v.categoryId).name;
 const msg=`Hello ${v.customerName}, we have received your ${catName} request. Our team will call you within 10 minutes to connect you with a suitable nearby professional. Reference: ${ref}. Thank you for choosing ServiLink Ghana.`;
 const sms=await sendSms(v.phone,msg,id);
 res.status(201).json({ok:true,reference:ref,message:"Your request has been received. Our team will call you within 10 minutes.",smsStatus:sms.status});
}));
app.post("/api/auth/login",asyncRoute(async(req,res)=>{
 const email=clean(req.body.email).toLowerCase(), password=String(req.body.password||"");
 const admin=db.prepare("SELECT * FROM admins WHERE email=? AND active=1").get(email);
 if(!admin||!(await bcrypt.compare(password,admin.password_hash)))return res.status(401).json({error:"Incorrect email or password."});
 req.session.regenerate(err=>{if(err)return res.status(500).json({error:"Could not start session."});req.session.admin={id:admin.id,name:admin.name,email:admin.email,role:admin.role};res.json({ok:true,admin:req.session.admin});});
}));
app.post("/api/auth/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/auth/me",(req,res)=>res.json({admin:req.session.admin||null}));
app.get("/api/admin/dashboard",adminOnly,(req,res)=>{
 const total=db.prepare("SELECT COUNT(*) n FROM requests").get().n;
 const byStatus=db.prepare("SELECT status,COUNT(*) n FROM requests GROUP BY status").all();
 const pending=db.prepare("SELECT COUNT(*) n FROM requests WHERE status NOT IN ('completed','cancelled','customer_contacted','connected','in_progress')").get().n;
 const overdue=db.prepare("SELECT COUNT(*) n FROM requests WHERE callback_at='' AND callback_due_at < ? AND status NOT IN ('cancelled','completed')").get(new Date().toISOString()).n;
 const recent=db.prepare(`SELECT r.*,c.name category_name,s.name service_name,p.full_name professional_name
 FROM requests r JOIN service_categories c ON c.id=r.category_id LEFT JOIN services s ON s.id=r.service_id
 LEFT JOIN professionals p ON p.id=r.assigned_professional_id ORDER BY r.id DESC LIMIT 8`).all();
 res.json({total,pending,overdue,byStatus,recent});
});
app.get("/api/admin/requests",adminOnly,(req,res)=>{
 const status=clean(req.query.status), q=clean(req.query.q);
 let sql=`SELECT r.*,c.name category_name,s.name service_name,p.full_name professional_name FROM requests r
 JOIN service_categories c ON c.id=r.category_id LEFT JOIN services s ON s.id=r.service_id
 LEFT JOIN professionals p ON p.id=r.assigned_professional_id WHERE 1=1`;
 const args=[];
 if(status){sql+=" AND r.status=?";args.push(status);}
 if(q){sql+=" AND (r.reference LIKE ? OR r.customer_name LIKE ? OR r.phone LIKE ? OR r.community LIKE ? OR r.city LIKE ?)";args.push(...Array(5).fill(`%${q}%`));}
 sql+=" ORDER BY r.id DESC LIMIT 500";
 res.json(db.prepare(sql).all(...args));
});
app.get("/api/admin/requests/:id",adminOnly,(req,res)=>{
 const item=db.prepare(`SELECT r.*,c.name category_name,s.name service_name,p.full_name professional_name,p.phone professional_phone
 FROM requests r JOIN service_categories c ON c.id=r.category_id LEFT JOIN services s ON s.id=r.service_id
 LEFT JOIN professionals p ON p.id=r.assigned_professional_id WHERE r.id=?`).get(req.params.id);
 if(!item)return res.status(404).json({error:"Request not found."});
 const history=db.prepare("SELECT h.*,a.name admin_name FROM request_history h LEFT JOIN admins a ON a.id=h.admin_id WHERE request_id=? ORDER BY h.id DESC").all(item.id);
 res.json({item,history});
});
app.patch("/api/admin/requests/:id/status",adminOnly,(req,res)=>{
 const status=clean(req.body.status), note=clean(req.body.note);
 if(!statuses.includes(status))return res.status(400).json({error:"Invalid request status."});
 const old=db.prepare("SELECT status FROM requests WHERE id=?").get(req.params.id);
 if(!old)return res.status(404).json({error:"Request not found."});
 db.prepare("UPDATE requests SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(status,req.params.id);
 db.prepare("INSERT INTO request_history(request_id,admin_id,old_status,new_status,note) VALUES(?,?,?,?,?)").run(req.params.id,req.session.admin.id,old.status,status,note);
 res.json({ok:true});
});
app.post("/api/admin/requests/:id/callback",adminOnly,(req,res)=>{
 const outcome=clean(req.body.outcome)||"Customer contacted";
 const r=db.prepare("SELECT id,status FROM requests WHERE id=?").get(req.params.id);
 if(!r)return res.status(404).json({error:"Request not found."});
 db.prepare("UPDATE requests SET callback_at=?,callback_outcome=?,status='customer_contacted',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(new Date().toISOString(),outcome,req.params.id);
 db.prepare("INSERT INTO request_history(request_id,admin_id,old_status,new_status,note) VALUES(?,?,?,?,?)").run(req.params.id,req.session.admin.id,r.status,"customer_contacted",`Callback recorded: ${outcome}`);
 res.json({ok:true});
});
app.patch("/api/admin/requests/:id/notes",adminOnly,(req,res)=>{
 const note=clean(req.body.notes).slice(0,3000);
 const info=db.prepare("UPDATE requests SET admin_notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(note,req.params.id);
 if(!info.changes)return res.status(404).json({error:"Request not found."});
 res.json({ok:true});
});
app.get("/api/admin/professionals",adminOnly,(req,res)=>{
 const q=clean(req.query.q), category=clean(req.query.category);
 let sql=`SELECT p.*,c.name category_name FROM professionals p JOIN service_categories c ON c.id=p.category_id WHERE 1=1`,args=[];
 if(q){sql+=" AND (p.full_name LIKE ? OR p.phone LIKE ? OR p.city LIKE ? OR p.community LIKE ?)";args.push(...Array(4).fill(`%${q}%`));}
 if(category){sql+=" AND p.category_id=?";args.push(category);}
 sql+=" ORDER BY p.full_name LIMIT 500";res.json(db.prepare(sql).all(...args));
});
const proSchema=z.object({
 fullName:z.string().trim().min(2).max(100),phone:z.string().trim().min(7).max(25),
 categoryId:z.coerce.number().int().positive(),specialisations:z.string().max(500).optional().default(""),
 region:z.string().trim().min(2).max(80),city:z.string().trim().min(2).max(100),
 community:z.string().max(100).optional().default(""),address:z.string().max(250).optional().default(""),
 latitude:z.preprocess(v=>v===""||v===null||v===undefined?undefined:Number(v),z.number().min(-90).max(90).optional()),
 longitude:z.preprocess(v=>v===""||v===null||v===undefined?undefined:Number(v),z.number().min(-180).max(180).optional()),
 serviceAreas:z.string().max(500).optional().default(""),experienceYears:z.coerce.number().int().min(0).max(70).default(0),
 verificationStatus:z.enum(["pending","verified","rejected"]).default("pending"),
 availability:z.enum(["available","busy","unavailable"]).default("available"),notes:z.string().max(1000).optional().default("")
});
app.post("/api/admin/professionals",adminOnly,(req,res)=>{
 const parsed=proSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Check professional details.",details:parsed.error.issues});
 const v=parsed.data;if(!db.prepare("SELECT id FROM service_categories WHERE id=?").get(v.categoryId))return res.status(400).json({error:"Invalid service category."});
 const info=db.prepare(`INSERT INTO professionals(full_name,phone,category_id,specialisations,region,city,community,address,latitude,longitude,service_areas,experience_years,verification_status,availability,notes)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(v.fullName,v.phone,v.categoryId,v.specialisations,v.region,v.city,v.community,v.address,v.latitude??null,v.longitude??null,v.serviceAreas,v.experienceYears,v.verificationStatus,v.availability,v.notes);
 res.status(201).json({ok:true,id:info.lastInsertRowid});
});
app.put("/api/admin/professionals/:id",adminOnly,(req,res)=>{
 const parsed=proSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Check professional details.",details:parsed.error.issues});
 const v=parsed.data;const info=db.prepare(`UPDATE professionals SET full_name=?,phone=?,category_id=?,specialisations=?,region=?,city=?,community=?,address=?,latitude=?,longitude=?,service_areas=?,experience_years=?,verification_status=?,availability=?,notes=? WHERE id=?`).run(v.fullName,v.phone,v.categoryId,v.specialisations,v.region,v.city,v.community,v.address,v.latitude??null,v.longitude??null,v.serviceAreas,v.experienceYears,v.verificationStatus,v.availability,v.notes,req.params.id);
 if(!info.changes)return res.status(404).json({error:"Professional not found."});res.json({ok:true});
});
app.delete("/api/admin/professionals/:id",adminOnly,(req,res)=>{
 const info=db.prepare("UPDATE professionals SET active=0 WHERE id=?").run(req.params.id);
 if(!info.changes)return res.status(404).json({error:"Professional not found."});res.json({ok:true});
});
app.get("/api/admin/requests/:id/matches",adminOnly,(req,res)=>{
 const r=db.prepare("SELECT * FROM requests WHERE id=?").get(req.params.id);if(!r)return res.status(404).json({error:"Request not found."});
 const pros=db.prepare(`SELECT p.*,c.name category_name FROM professionals p JOIN service_categories c ON c.id=p.category_id
 WHERE p.category_id=? AND p.active=1 AND p.verification_status='verified' AND p.availability='available'
 AND p.region=? ORDER BY p.city,p.community`).all(r.category_id,r.region);
 const matches=pros.map(p=>({...p,distance_km:distanceKm(r.latitude,r.longitude,p.latitude,p.longitude)}))
 .sort((a,b)=>{if(a.distance_km===null)return 1;if(b.distance_km===null)return -1;return a.distance_km-b.distance_km;});
 res.json(matches);
});
app.post("/api/admin/requests/:id/assign",adminOnly,(req,res)=>{
 const proId=Number(req.body.professionalId),r=db.prepare("SELECT * FROM requests WHERE id=?").get(req.params.id);
 const p=db.prepare("SELECT * FROM professionals WHERE id=? AND active=1 AND verification_status='verified'").get(proId);
 if(!r)return res.status(404).json({error:"Request not found."});
 if(!p||p.category_id!==r.category_id)return res.status(400).json({error:"Select a verified professional with the required skill."});
 db.prepare("UPDATE requests SET assigned_professional_id=?,status='ready_for_callback',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(proId,r.id);
 db.prepare("INSERT INTO request_history(request_id,admin_id,old_status,new_status,note) VALUES(?,?,?,?,?)").run(r.id,req.session.admin.id,r.status,"ready_for_callback",`Manually selected professional: ${p.full_name}`);
 res.json({ok:true,professional:p.full_name});
});
app.get("/api/admin/categories",adminOnly,(req,res)=>res.json(db.prepare("SELECT * FROM service_categories ORDER BY sort_order,name").all()));
app.get("/api/admin/export/requests",adminOnly,asyncRoute(async(req,res)=>{
 const rows=db.prepare(`SELECT r.reference,r.customer_name,r.phone,c.name category,s.name service,r.description,r.region,r.city,r.community,r.landmark,r.status,r.submitted_at,r.callback_due_at,r.callback_at,r.callback_outcome,p.full_name professional,r.admin_notes
 FROM requests r JOIN service_categories c ON c.id=r.category_id LEFT JOIN services s ON s.id=r.service_id LEFT JOIN professionals p ON p.id=r.assigned_professional_id ORDER BY r.id DESC`).all();
 const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet("Service Requests");
 ws.columns=Object.keys(rows[0]||{reference:"",customer_name:"",phone:"",category:"",service:"",description:"",region:"",city:"",community:"",landmark:"",status:"",submitted_at:"",callback_due_at:"",callback_at:"",callback_outcome:"",professional:"",admin_notes:""}).map(k=>({header:k.replaceAll("_"," ").toUpperCase(),key:k,width:22}));
 ws.addRows(rows);ws.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};ws.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF123B35"}};
 ws.views=[{state:"frozen",ySplit:1}];res.setHeader("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");res.setHeader("Content-Disposition",'attachment; filename="servilink-requests.xlsx"');await wb.xlsx.write(res);res.end();
}));
app.get("/api/admin/export/professionals",adminOnly,asyncRoute(async(req,res)=>{
 const rows=db.prepare(`SELECT p.full_name,p.phone,c.name profession,p.specialisations,p.region,p.city,p.community,p.address,p.service_areas,p.experience_years,p.verification_status,p.availability FROM professionals p JOIN service_categories c ON c.id=p.category_id WHERE p.active=1`).all();
 const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet("Professionals");
 ws.columns=Object.keys(rows[0]||{full_name:"",phone:"",profession:"",specialisations:"",region:"",city:"",community:"",address:"",service_areas:"",experience_years:"",verification_status:"",availability:""}).map(k=>({header:k.replaceAll("_"," ").toUpperCase(),key:k,width:22}));
 ws.addRows(rows);ws.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};ws.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF123B35"}};
 res.setHeader("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");res.setHeader("Content-Disposition",'attachment; filename="servilink-professionals.xlsx"');await wb.xlsx.write(res);res.end();
}));
app.get("/admin",(req,res)=>res.sendFile(path.join(root,"public","admin.html")));
app.get("*",(req,res)=>res.sendFile(path.join(root,"public","index.html")));
app.use((err,req,res,next)=>{console.error(err);res.status(500).json({error:"Something went wrong. Please try again."});});

app.listen(PORT,()=>{
 console.log(`ServiLink Ghana running at http://localhost:${PORT}`);
 console.log(`Database: ${path.resolve(dbPath)}`);
});
}

main().catch(error => { console.error("ServiLink startup failed:", error); process.exit(1); });
