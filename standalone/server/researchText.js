// Bounded text selection only; fetched HTML is never executed or trusted.
export function researchText(html,url,limit=12000){
  let source=String(html),selection='body',fragmentFound=false;
  let fragment='';try{fragment=decodeURIComponent(new URL(url).hash.slice(1));}catch{}
  if(fragment&&fragment.length<=200){
    const escaped=fragment.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const anchor=new RegExp(`<[^>]+\\bid\\s*=\\s*(["'])${escaped}\\1[^>]*>`,'i').exec(source);
    if(anchor){source=source.slice(anchor.index);selection='fragment';fragmentFound=true;}
  }
  if(!fragmentFound){
    const main=/<(?:main|article)\b[^>]*>([\s\S]*?)<\/(?:main|article)\s*>/i.exec(source);
    if(main){source=main[1];selection='main';}
  }
  const text=source.replace(/<(script|style|head|nav|footer|aside)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<[^>]*>/g,' ')
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(_,entity)=>{
      if(entity.startsWith('#')){const n=entity[1].toLowerCase()==='x'?parseInt(entity.slice(2),16):parseInt(entity.slice(1),10);return n>31&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' ';}
      return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[entity.toLowerCase()];
    }).replace(/\s+/g,' ').trim();
  return {text:text.slice(0,limit),selection,fragmentFound,truncated:text.length>limit};
}
