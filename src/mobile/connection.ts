import {CapacitorHttp,registerPlugin} from '@capacitor/core';
const store=registerPlugin<{get():Promise<{value:string}>;set(options:{value:string}):Promise<void>;clear():Promise<void>}>('PairStore');
export interface Pairing {version:1;url:string;token:string;}
export function parsePairing(code:string):Pairing {
 if(!/^TM1\.[A-Za-z0-9_-]{50,1500}$/.test(code))throw new Error('Қосу коды жарамсыз. Компьютерден толық көшіріңіз.');
 let value:Pairing;try{value=JSON.parse(atob(code.slice(4).replace(/-/g,'+').replace(/_/g,'/')));}catch{throw new Error('Қосу коды жарамсыз.');}
 if(value?.version!==1||!/^https:\/\/[a-z0-9]+(?:-[a-z0-9]+)*\.trycloudflare\.com$/.test(value.url)||!/^[A-Za-z0-9_-]{43}$/.test(value.token))throw new Error('Қосу мекенжайы немесе кілті жарамсыз.');
 return value;
}
export async function savedPairing():Promise<Pairing|null>{try{const {value}=await store.get();return value?parsePairing(value):null;}catch{return null;}}
async function request(pair:Pairing,path:string,method:string,data?:unknown){
 if(!['/v1/status','/v1/accounts','/v1/control'].includes(path))throw new Error('Белгісіз сұрау');
 const response=await CapacitorHttp.request({url:pair.url+path,method,headers:{Authorization:'Bearer '+pair.token,'Content-Type':'application/json'},data,connectTimeout:10000,readTimeout:20000,disableRedirects:true,responseType:'json'});
 if(response.status===401)throw new Error('Қосу коды ескірді. Компьютерден жаңа код алыңыз.');
 if(response.status!==200)throw new Error('Компьютер қолжетімсіз. TraderApp пен телефон байланысы қосулы екенін тексеріңіз.');
 return response.data;
}
export async function connectDesktop(code:string){const pair=parsePairing(code.trim());const value=await request(pair,'/v1/status','GET');if(!value?.paper||!Array.isArray(value.scans)||!Array.isArray(value.signals))throw new Error('TraderApp жауабы жарамсыз');await store.set({value:code.trim()});}
export async function disconnectDesktop(){await store.clear();}
export async function desktopRequest(path:string,method='GET',data?:unknown):Promise<unknown>{const pair=await savedPairing();if(!pair)throw new Error('Алдымен Баптаулар → Компьютерге қосылу бөлімінде қосу кодын енгізіңіз.');return request(pair,path,method,data);}
