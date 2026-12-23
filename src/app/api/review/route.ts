import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/server/db';
import { isSameOriginRequest, isTrustedAppHost } from '@/lib/server/request-guard';
import { LOCAL_USER_ID, ReviewError, createUser, syncCards, startSession, sessionSheet, answerCard, stopSession, updateBudget, markUnfamiliar, markStudied, updateCaps, currentSession } from '@/lib/server/review/service.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const id=z.string().uuid();
const answer=z.object({
 reading:z.string().max(500).optional(),
 meaning:z.string().max(2000).optional(),
 response:z.string().max(2000).optional(),
 choiceId:z.string().min(8).max(40).optional(),
 choiceFingerprint:z.string().regex(/^[a-f0-9]{8,32}$/).optional(),
}).strict();
const response={sessionId:id,cardId:id,stateVersion:z.number().int().nonnegative(),clientEventId:id,answer};
const caps=z.object({vocabulary:z.number().int().min(0).max(300),kanji:z.number().int().min(0).max(300),grammar:z.number().int().min(0).max(300)}).strict();
const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('start'),reviewMore:z.boolean().optional()}).strict(),
 z.object({action:z.literal('answer'),...response}).strict(),
 z.object({action:z.literal('stop'),sessionId:id}).strict(),
 z.object({action:z.literal('budget'),minutes:z.number().int().min(5).max(60)}).strict(),
 z.object({action:z.literal('attention'),itemId:id}).strict(),
 z.object({action:z.literal('studied'),itemId:id}).strict(),
 z.object({action:z.literal('caps'),values:caps}).strict(),
]);
function send(value:unknown,status=200){return NextResponse.json(value,{status,headers:{'Cache-Control':'no-store'}});}
function failure(error:unknown){
 if(error instanceof ReviewError)return send({error:error.message},error.status);
 if(error instanceof z.ZodError)return send({error:'Invalid review request'},400);
 // Database diagnostics must never include learner responses or secrets in the HTTP payload/log.
 return send({error:'Review could not be saved. Your committed response is retained; retry or resume.'},500);
}
export async function GET(request:NextRequest){
 if(!isTrustedAppHost(request)||request.headers.get('sec-fetch-site')==='cross-site')return send({error:'Trusted host required'},403);
 try {
  const id=await currentSession(db,LOCAL_USER_ID);
  return send(id?await sessionSheet(db,LOCAL_USER_ID,id):null);
 }catch(error){return failure(error);}
}
export async function POST(request:NextRequest){
 if(!isTrustedAppHost(request)||!isSameOriginRequest(request))return send({error:'Same-origin request required'},403);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return send({error:'JSON required'},415);
 if(Number(request.headers.get('content-length')||0)>10000)return send({error:'Request too large'},413);
 try {
  const body=await request.text();if(body.length>10000)return send({error:'Request too large'},413);
  let raw;try{raw=JSON.parse(body);}catch{return send({error:'Invalid JSON'},400);}
  const data=input.parse(raw);
  if(data.action==='start'){
   await createUser(db);
   const pool=await syncCards(db,LOCAL_USER_ID);
   const session=await startSession(db,LOCAL_USER_ID,{reviewMore:data.reviewMore});
   if(!session.id)return send({empty:true});
   return send({...await sessionSheet(db,LOCAL_USER_ID,session.id),contentGaps:pool.gaps.length});
  }
  if(data.action==='budget'){await createUser(db);return send(await updateBudget(db,LOCAL_USER_ID,data.minutes));}
  if(data.action==='attention'){await createUser(db);return send(await markUnfamiliar(db,LOCAL_USER_ID,data.itemId));}
  if(data.action==='studied'){await createUser(db);return send(await markStudied(db,LOCAL_USER_ID,data.itemId));}
  if(data.action==='caps'){await createUser(db);return send(await updateCaps(db,LOCAL_USER_ID,data.values));}
  if(data.action==='stop')return send(await stopSession(db,LOCAL_USER_ID,data.sessionId));
  return send(await answerCard(db,LOCAL_USER_ID,{sessionId:data.sessionId,cardId:data.cardId,stateVersion:data.stateVersion,clientEventId:data.clientEventId,answer:data.answer}));
 }catch(error){return failure(error);}
}
