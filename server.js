import express from "express";
import dotenv from "dotenv";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({limit:"1mb"}));

const PORT = Number(process.env.PORT || 3000);
const PUBLIC = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/,"");
const isLive = process.env.DARAJA_ENV === "production";
const DARAJA = isLive ? "https://api.safaricom.co.ke" : "https://sandbox.safaricom.co.ke";
const DB = path.join(__dirname,"data","payments.json");
const PLANS = {
  "5h":{label:"5 hours",amount:50,seconds:5*3600},
  "10h":{label:"10 hours",amount:100,seconds:10*3600},
  "24h":{label:"24 hours",amount:200,seconds:24*3600},
  "2d":{label:"2 days",amount:300,seconds:2*86400},
  "7d":{label:"1 week",amount:500,seconds:7*86400},
  "life":{label:"Lifetime",amount:800,seconds:null}
};
const SITES = ["1win","Betika","SportyBet","Melbet","Other"];

await fs.mkdir(path.dirname(DB),{recursive:true});
async function readDB(){try{return JSON.parse(await fs.readFile(DB,"utf8"))}catch{return {payments:{}}}}
async function writeDB(db){await fs.writeFile(DB,JSON.stringify(db,null,2),"utf8")}
function normalizePhone(value){
  let p=String(value||"").replace(/[^\d+]/g,"");
  if(p.startsWith("+"))p=p.slice(1);
  if(p.startsWith("0"))p="254"+p.slice(1);
  if(p.startsWith("7")||p.startsWith("1"))p="254"+p;
  if(!/^254[17]\d{8}$/.test(p))throw new Error("Enter a valid Kenyan Safaricom number, e.g. 0712345678.");
  return p;
}
function timestamp(){const d=new Date();return d.getFullYear()+String(d.getMonth()+1).padStart(2,"0")+String(d.getDate()).padStart(2,"0")+String(d.getHours()).padStart(2,"0")+String(d.getMinutes()).padStart(2,"0")+String(d.getSeconds()).padStart(2,"0")}
function base64(s){return Buffer.from(s).toString("base64")}
async function darajaToken(){
  const key=process.env.DARAJA_CONSUMER_KEY, secret=process.env.DARAJA_CONSUMER_SECRET;
  if(!key||!secret)throw new Error("Daraja credentials are not configured on the server.");
  const auth=Buffer.from(`${key}:${secret}`).toString("base64");
  const r=await fetch(`${DARAJA}/oauth/v1/generate?grant_type=client_credentials`,{headers:{Authorization:`Basic ${auth}`}});
  const data=await r.json();
  if(!r.ok||!data.access_token)throw new Error(data.errorMessage||"Could not authenticate with Daraja.");
  return data.access_token;
}
function sign(value){return crypto.createHmac("sha256",process.env.DARAJA_CALLBACK_SECRET||"change-this-secret").update(value).digest("hex")}
function cookieOptions(){return `Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=31536000`}
async function getPayment(id){const db=await readDB();return db.payments[id]}
async function savePayment(p){const db=await readDB();db.payments[p.id]=p;await writeDB(db)}
function hasValidAccess(req,payment){
  const raw=(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("aviator_access="))?.slice("aviator_access=".length);
  if(!raw)return false;
  const [id,token,sig]=raw.split(".");
  if(!id||!token||!sig)return false;
  const supplied=Buffer.from(sig), expected=Buffer.from(sign(`${id}.${token}`));
  if(supplied.length!==expected.length||!crypto.timingSafeEqual(supplied,expected))return false;
  return payment && payment.id===id && payment.sessionToken===token && payment.status==="paid" && (!payment.paidUntil||payment.paidUntil>Date.now());
}
app.get("/api/plans",(req,res)=>res.json({plans:PLANS,sites:SITES}));
app.post("/api/payments",(req,res)=>createPayment(req,res));
async function createPayment(req,res){
  try{
    if(!PUBLIC.startsWith("https://"))return res.status(500).json({error:"Set PUBLIC_BASE_URL to your public HTTPS website URL before accepting payments."});
    const {planId,site}=req.body||{}, plan=PLANS[planId];
    if(!plan)return res.status(400).json({error:"Choose a valid access plan."});
    if(!SITES.includes(site))return res.status(400).json({error:"Choose a valid betting site."});
    const phone=normalizePhone(req.body.phone);
    const token=await darajaToken(), time=timestamp(), shortcode=process.env.DARAJA_SHORTCODE, passkey=process.env.DARAJA_PASSKEY;
    if(!shortcode||!passkey)throw new Error("Daraja shortcode and passkey must be configured.");
    const password=base64(`${shortcode}${passkey}${time}`);
    const id=crypto.randomUUID();
    const payload={BusinessShortCode:shortcode,Password:password,Timestamp:time,TransactionType:process.env.DARAJA_TRANSACTION_TYPE||"CustomerPayBillOnline",Amount:plan.amount,PartyA:phone,PartyB:shortcode,PhoneNumber:phone,CallBackURL:`${PUBLIC}/api/mpesa/callback`,AccountReference:"AVIATORPRO",TransactionDesc:`${plan.label} access - ${site}`};
    const response=await fetch(`${DARAJA}/mpesa/stkpush/v1/processrequest`,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify(payload)});
    const data=await response.json();
    if(!response.ok||data.ResponseCode!=="0")return res.status(502).json({error:data.errorMessage||data.ResponseDescription||"Safaricom did not accept the STK request."});
    await savePayment({id,checkoutRequestId:data.CheckoutRequestID,merchantRequestId:data.MerchantRequestID,phone,site,planId,amount:plan.amount,status:"pending",createdAt:Date.now(),sessionToken:crypto.randomBytes(32).toString("hex"),paidUntil:null,receipt:null});
    res.json({paymentId:id,checkoutRequestId:data.CheckoutRequestID,message:"STK Push sent. Enter your M-PESA PIN on your phone."});
  }catch(e){res.status(400).json({error:e.message||"Unable to start payment."})}
}
app.post("/api/mpesa/callback",async(req,res)=>{
  try{
    const cb=req.body?.Body?.stkCallback;
    if(!cb?.CheckoutRequestID)return res.json({ResultCode:0,ResultDesc:"Accepted"});
    const db=await readDB();
    const p=Object.values(db.payments).find(x=>x.checkoutRequestId===cb.CheckoutRequestID);
    if(!p)return res.json({ResultCode:0,ResultDesc:"Unknown checkout acknowledged"});
    if(Number(cb.ResultCode)===0){
      const items=cb.CallbackMetadata?.Item||[];
      const value=(name)=>items.find(x=>x.Name===name)?.Value;
      const receipt=value("MpesaReceiptNumber")||null;
      const plan=PLANS[p.planId];
      p.status="paid";p.receipt=receipt;p.paidAt=Date.now();
      p.paidUntil=plan.seconds===null?null:Date.now()+plan.seconds*1000;
    }else{p.status="failed";p.failureReason=cb.ResultDesc||"Payment was not completed";}
    db.payments[p.id]=p;await writeDB(db);
    res.json({ResultCode:0,ResultDesc:"Callback processed"});
  }catch(e){res.status(500).json({ResultCode:1,ResultDesc:"Callback processing error"})}
});
app.get("/api/payments/:id",async(req,res)=>{
  const p=await getPayment(req.params.id);
  if(!p)return res.status(404).json({error:"Payment not found."});
  if(p.status==="paid"){
    const sig=sign(`${p.id}.${p.sessionToken}`);
    res.setHeader("Set-Cookie",`aviator_access=${p.id}.${p.sessionToken}.${sig}; ${cookieOptions()}`);
  }
  res.json({status:p.status,paidUntil:p.paidUntil,receipt:p.receipt,failureReason:p.failureReason||null});
});
app.get("/legacy.html",async(req,res)=>{
  const cookie=(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("aviator_access="))?.slice("aviator_access=".length)||"";
  const [id]=cookie.split(".");
  const p=id?await getPayment(id):null;
  if(!hasValidAccess(req,p))return res.status(403).send("Access required. Please complete M-PESA payment first.");
  res.sendFile(path.join(__dirname,"public","legacy.html"));
});
app.use("/assets",express.static(path.join(__dirname,"public","assets")));
app.use(express.static(path.join(__dirname,"public"),{index:"index.html"}));
app.listen(PORT,()=>console.log(`Aviator payment server running on port ${PORT}`));
