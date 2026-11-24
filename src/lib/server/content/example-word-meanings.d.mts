import type { PrismaClient } from '@prisma/client';
export function exampleWordKey(word:string,reading:string):string;
export function exampleGloss(value:unknown):string;
export function exampleMeaningSupplement<T extends {kind:string;status:string;successor?:unknown;payloadJson:unknown}>(word:string,reading:string,references:T[]):T|null;
export function exampleWordMeanings(db:PrismaClient,examples:{word:string;reading:string}[]):Promise<Record<string,string>>;
