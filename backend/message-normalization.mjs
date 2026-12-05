import {normalizeText} from './text-match.mjs';
// Executable text keeps accents, names, numbers, signs, URLs and quoted values.
// The intent key is separate and must never be used as operation parameters.
export function normalizeUserMessage(value){
 const original=String(value??'');
 const text=original.normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/\r\n?/g,'\n').trim();
 const routingText=text.replace(/^(?:(?:emma|por favor)\s*[,.:!]?\s+)+/i,'');
 const intent=normalizeText(routingText).replace(/^(?:emma|por favor)\s+/,'').replace(/\s+por favor$/,'');
 return {original,text,routingText,intent,changed:text!==original};
}
export const normalizeIntent=value=>normalizeUserMessage(value).intent;
export const looksLikeSkillRequest=value=>/^(?:quiero|quisiera|necesito|podrias|podrias ayudarme|podes|puedes|me podes|me puedes|me ayudas|me ayudarias|ayudame|me gustaria|poneme|ponelo|metelo|dejame|haceme|hacelo|sacalo|anotame|guardame|recordame|organizame|arma(?:me)?|lleva(?:me)?|dejalo)\b/.test(normalizeIntent(value));
