/* Resume Data Extractor — browser parser. Pure JS, no network, Node-testable.
   Port of resume_extractor/parser.py heuristics (name + applied-post scoring). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ResumeParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
  const PHONE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,4}\)?[\s.-]?){2,4}\d{3,4}/g;
  const LINKEDIN = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w-]+/i;
  const YEARS = /(\d{1,2})\+?\s*(?:years?|yrs?)\s+(?:of\s+)?experience/i;
  const SKILLS = ["python","javascript","typescript","react","node.js","java","php","laravel","wordpress","sql","mysql","postgresql","excel","power bi","tableau","seo","digital marketing","social media","content writing","graphic design","ui/ux","figma","photoshop","illustrator","video editing","recruitment","talent acquisition","human resources","hr operations","payroll","sales","b2b sales","business development","customer service","customer support","accounting","finance","bookkeeping","quickbooks","project management","operations","administration","data analysis","machine learning","aws","azure","docker","kubernetes","qa","testing","sqa","mern",".net","c#","flutter","react native"];
  const ROLES = [
    ["Human Resources",["human resources","hr manager","hr executive","hr officer","recruiter","talent acquisition","people operations"]],
    ["Sales & Business Development",["sales","business development","account executive","sdr","bdr","appointment setter"]],
    ["Software Engineering",["software engineer","developer","frontend","backend","full stack","mern","node.js","php developer","wordpress developer","react native",".net developer"]],
    ["Design",["ui/ux","graphic designer","product designer","video editor"]],
    ["Marketing",["marketing","seo","social media","content writer","digital marketing"]],
    ["Finance & Accounting",["finance","accountant","accounting","bookkeeper"]],
    ["Customer Support",["customer service","customer support","csr","call center"]],
    ["Operations & Admin",["operations","admin","administrative","office manager","scheduler","records"]],
    ["Data",["data analyst","data scientist","business analyst"]],
    ["Quality Assurance",["qa engineer","sqa","quality assurance","tester"]]];
  const LOCATIONS = ["lahore","karachi","islamabad","rawalpindi","faisalabad","multan","peshawar","quetta","dubai","abu dhabi","riyadh","london","new york","texas","california","florida","toronto","remote"];
  const NON_NAME_PHRASES = new Set("curriculum vitae|resume|cv|profile|professional profile|summary|professional summary|executive summary|personal information|personal details|personal profile|contact|contact information|contact details|experience|work experience|professional experience|employment history|education|educational background|skills|core skills|technical skills|key skills|objective|career objective|about me|about|references|languages|certifications|projects|achievements|accomplishments|interests|hobbies|cover letter|application|job application|candidate profile|portfolio|work history|career history|qualifications|training|publications|personal statement|career summary|areas of expertise|core competencies".split("|"));
  const NON_NAME_WORDS = new Set("curriculum vitae resume profile summary personal information details contact experience education skills objective references languages certifications projects achievements portfolio qualifications expertise competencies history background statement application candidate phone email mobile address linkedin github website location nationality gender marital status date birth age religion pakistan india bangladesh university college school institute company limited ltd pvt inc llc group solutions technologies january february march april may june july august september october november december present current available immediate".split(" "));
  const TITLE_WORDS = new Set("manager executive specialist officer engineer developer designer analyst consultant lead head director recruiter headhunter administrator coordinator supervisor associate assistant intern architect scientist accountant bookkeeper marketer writer editor representative agent clerk technician operator founder owner setter telecaller caller closer handler nurse teacher lecturer driver chef pharmacist president chief senior junior principal staff freelancer hr sdr bdr qa sqa seo ui ux".split(" "));
  const SKILL_WORDS = new Set("marketing strategy strategic planning management sales development business digital social media content writing design graphic customer service services support operations administration finance financial accounting recruitment talent acquisition human resources data analysis analytics project product brand branding advertising communication communications leadership teamwork negotiation research technical software growth performance campaign campaigns market client clients relations public quality assurance testing training coaching consulting generation retention engagement optimization optimisation automation reporting budgeting forecasting procurement logistics supply chain inventory payroll bookkeeping auditing compliance governance security network database cloud web mobile seo sem crm b2b b2c ppc email cold calling closing pipeline funnel conversion onboarding sourcing screening interviewing hiring staffing workforce compensation benefits employee employer organizational organisation organization administrative clerical creative visual video photo photography editing production engineering mechanical electrical civil chemical industrial healthcare medical clinical legal paralegal teaching education hospitality retail wholesale manufacturing construction real estate insurance banking investment trading vendor account accounts key core advanced proficient expertise skilled skill tools microsoft office excel word powerpoint google facebook instagram linkedin twitter youtube tiktok wordpress shopify scheduling coordination supervision monitoring evaluation assessment documentation presentation problem solving critical thinking attention detail time multitasking adaptability flexibility".split(" "));
  const GENERIC_LOCAL = new Set("info hr careers career admin contact hello support sales recruitment jobs job mail email office team noreply no-reply".split(" "));
  const PARTICLES = new Set(["van","von","de","der","den","al","bin","ibn","da","di","le","la"]);
  const TITLE_HINTS = ROLES.flatMap(r=>r[1]).concat(["manager","executive","specialist","officer","engineer","developer","designer","analyst","consultant","lead","head of"]);
  const POST_REJECT = new Set("skill skills competency competencies proficiency proficiencies expertise strength strengths ability abilities knowledge tools tool languages language hobbies interests studies study course courses certification certifications degree diploma excellence good strong excellent proficient fluent native teams teamwork leadership communication communications".split(" "));
  const KNOWN_POSTS = new Set(["human resources","business development","customer service","customer support","digital marketing","social media marketing","talent acquisition","appointment setting","software engineering","graphic design","content writing","data analysis","project management","operations management","sales executive","marketing executive","hr executive","business analyst","quality assurance","call center agent","customer care","office administration","real estate agent"]);
  const SECTIONS = {"skills":"skills","core skills":"skills","technical skills":"skills","key skills":"skills","areas of expertise":"skills","core competencies":"skills","languages":"skills","education":"education","educational background":"education","academic data":"education","academic background":"education","certifications":"education","projects":"other","references":"other","interests":"other","hobbies":"other","achievements":"other","experience":"experience","work experience":"experience","professional experience":"experience","employment history":"experience","work history":"experience","career history":"experience","summary":"summary","professional summary":"summary","about me":"summary","about":"summary","objective":"summary","career objective":"summary","profile":"summary","professional profile":"summary","contact":"contact","contact information":"contact","contact details":"contact"};

  function normalizeBucket(post, skills, text) {
    const hay = `${post||''} ${(skills||[]).join(' ')} ${(text||'').slice(0,2000)}`.toLowerCase();
    let best='Unsorted', score=0;
    for (const [bucket,keys] of ROLES) {
      let s=0; for (const k of keys) if (hay.includes(k)) s += (post||'').toLowerCase().includes(k)?3:1;
      if (s>score){score=s;best=bucket;}
    } return best;
  }
  function cleanPhone(p){ p=p.replace(/\s+/g,' ').trim().replace(/^[ .-]+|[ .-]+$/g,''); const d=p.replace(/\D/g,''); return (d.length>=7&&d.length<=15)?p:''; }
  function normName(words){ return words.map((w,i)=>{ w=w.replace(/^[.,;:()[\]{}<>"'`]+|[.,;:()[\]{}<>"'`]+$/g,''); if(!w)return w;
    if(w.length===1||(w.length===2&&w[1]==='.'))return w[0].toUpperCase()+'.';
    if(PARTICLES.has(w.toLowerCase())&&i>0)return w.toLowerCase();
    return w.split(/([-'])/).map(x=>x==="'"||x==='-'?x:(x[0].toUpperCase()+(x===x.toUpperCase()||x===x.toLowerCase()?x.slice(1).toLowerCase():x.slice(1)))).join('');}).filter(Boolean).join(' '); }
  function nameWords(segment, allowSkill){
    let seg=String(segment||'').replace(/\b(?:mr|mrs|ms|miss|dr|engr)\.?\s+/i,'').trim().replace(/^[ \t|•·\-–—:;,.]+|[ \t|•·\-–—:;,.]+$/g,'');
    if(!seg||seg.includes('@')||/http/i.test(seg)||/\d/.test(seg)||seg.length>55)return null;
    const words=seg.split(/\s+/); if(words.length<2||words.length>5)return null;
    const low=words.map(w=>w.replace(/[.,]/g,'').toLowerCase());
    if(NON_NAME_PHRASES.has(low.join(' ')))return null;
    if(low.some(w=>NON_NAME_WORDS.has(w)||TITLE_WORDS.has(w)))return null;
    if(!allowSkill&&low.some(w=>SKILL_WORDS.has(w)))return null;
    if(!allowSkill&&SKILLS.includes(low.join(' ')))return null;
    if(low.some(w=>LOCATIONS.includes(w)))return null;
    for(const w of words){const c=w.replace(/[.,]/g,''); if(c.length===1)continue;
      if(c.length<2||!/^[A-Za-zÀ-ÖØ-öø-ÿ'’.-]+$/.test(c))return null;
      if(c===c.toUpperCase()&&c.length>12)return null;}
    if(words.filter(w=>w.replace('.','').length>=2).length<2)return null;
    return words;
  }
  function segments(line){
    line=String(line).replace(EMAIL,' ').replace(LINKEDIN,' ').replace(/(?:\+?\d[\d\s().-]{6,}\d)/g,' ');
    return line.split(/\s*[|•·/]\s*|\s+[-–—]\s+|\s*,\s*/).map(s=>s.trim()).filter(Boolean);
  }
  function prefixBeforeTitle(segment){
    const words=segment.split(/\s+/), low=words.map(w=>w.replace(/[.,|]/g,'').toLowerCase());
    const two=new Set(["human resources","business development","customer service","customer support","talent acquisition","digital marketing","graphic designer","software engineer","project manager","data analyst"]);
    for(let i=0;i<low.length;i++){ if(TITLE_WORDS.has(low[i])&&i>=2)return words.slice(0,i).join(' ');
      if(i>=2&&two.has(low.slice(i,i+2).join(' ')))return words.slice(0,i).join(' '); }
    return null;
  }
  function filenameName(source){
    if(!source)return '';
    let stem=String(source).split(/[\\/]/).pop().replace(/\.[A-Za-z0-9]+$/,'')
      .replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[()[\]{}]+/g,' ').replace(/[_\-.]+/g,' ')
      .replace(/\b(cv|resume|final|updated|update|new|latest|copy|profile|application|for|the|v\d+|\d+)\b/gi,' ')
      .replace(/\s+/g,' ').trim();
    const w=nameWords(stem); return w?normName(w):'';
  }
  function extractName(lines,email,linkedin,source){
    for(const l of lines.slice(0,25)){
      const m=l.match(/^(?:full\s+)?(?:candidate\s+)?name\s*[:\-]\s*(.+)/i);
      if(m){const seg=segments(m[1])[0]||m[1]; const w=nameWords(seg,true)||nameWords(prefixBeforeTitle(seg)||'',true);
        if(w)return{name:normName(w),confidence:0.98,source:'label'};}
    }
    const cands=[]; const fname=filenameName(source);
    const ftoks=new Set(fname?fname.toLowerCase().replace(/\./g,'').split(' '):[]);
    if(fname)cands.push([0.80,fname,'filename']);
    lines.slice(0,15).forEach((line,idx)=>{
      const clean=line.replace(/^[ \t#*•·\-–—]+/,'').trim();
      if(NON_NAME_PHRASES.has(clean.toLowerCase().replace(/:$/,'')))return;
      const segs=segments(clean); const variants=[];
      for(const seg of segs){variants.push(seg); const pre=prefixBeforeTitle(seg); if(pre)variants.push(pre);}
      for(const seg of variants){
        const w=nameWords(seg); if(!w)continue;
        let score=0.55+Math.max(0,0.22-idx*0.018);
        if(w.length===2||w.length===3)score+=0.08;
        if(seg===seg.toUpperCase()||seg===seg.replace(/\b\w/g,c=>c.toUpperCase()))score+=0.07;
        if(seg===seg.toLowerCase())score-=0.04;
        const nxt=(lines[idx+1]||'').toLowerCase();
        if(TITLE_HINTS.some(h=>nxt.includes(h))||nxt.includes('@'))score+=0.08;
        if(idx>0&&NON_NAME_PHRASES.has(lines[idx-1].toLowerCase().replace(/:$/,'')))score+=0.05;
        if(segs.length>1)score+=0.03;
        const hay=[email?email.split('@')[0]:'',linkedin?linkedin.replace(/\/$/,'').split('/').pop():'',source||''].join(' ').toLowerCase();
        const hits=normName(w).toLowerCase().replace(/\./g,'').split(' ').filter(x=>x.length>=3&&hay.includes(x)).length;
        if(hits)score+=Math.min(0.35,0.18*hits);
        if(ftoks.size&&![...ftoks].some(t=>w.map(x=>x.toLowerCase().replace('.','')).includes(t)))score-=0.12;
        cands.push([Math.min(score,0.97),normName(w),'text']);
      }
    });
    cands.sort((a,b)=>b[0]-a[0]);
    if(cands.length&&cands[0][0]>=0.55)return{name:cands[0][1],confidence:Math.round(cands[0][0]*100)/100,source:cands[0][2]};
    if(fname)return{name:fname,confidence:0.55,source:'filename'};
    for(const [raw,conf,src] of [[linkedin?linkedin.replace(/\/$/,'').split('/').pop():'',0.5,'linkedin'],[email?email.split('@')[0]:'',0.45,'email']]){
      if(!raw)continue; const stem=raw.replace(/\d+/g,' ').replace(/[._-]+/g,' ').trim();
      if(GENERIC_LOCAL.has(stem.toLowerCase()))continue;
      const w=nameWords(stem); if(w)return{name:normName(w),confidence:conf,source:src};
    }
    return{name:'',confidence:0,source:''};
  }
  function cleanPost(seg){
    seg=String(seg).replace(/\s+/g,' ').trim().replace(/^[ \t|•·\-–—:;,.]+|[ \t|•·\-–—:;,.]+$/g,'')
      .replace(/\s+(?:at|@)\s+.*$/i,'');
    if(seg===seg.toUpperCase()||seg===seg.toLowerCase())
      seg=seg.split(' ').map(w=>['hr','seo','sdr','bdr','qa','sqa','ui','ux','it','b2b','b2c','crm','php','mern','net'].includes(w.toLowerCase().replace('.',''))?w.toUpperCase():w[0].toUpperCase()+w.slice(1).toLowerCase()).join(' ');
    return seg.slice(0,80);
  }
  function postCandidate(seg,idx,section,name,nameIdx,lines,sameLine){
    const raw=String(seg).trim();
    if(!raw||raw.includes('@')||/http/i.test(raw)||raw.includes(':')||raw.length>60)return null;
    const words=raw.replace(/[.,]/g,'').split(/\s+/); if(words.length<1||words.length>6)return null;
    const low=words.map(w=>w.replace(/[.,()]/g,'').toLowerCase()), phrase=low.join(' ');
    if(NON_NAME_PHRASES.has(phrase)||SECTIONS[phrase])return null;
    if(low.some(w=>POST_REJECT.has(w)||NON_NAME_WORDS.has(w)))return null;
    if(name&&phrase===name.toLowerCase())return null;
    if(low.some(w=>['university','college','school','institute','ltd','llc','inc','pvt'].includes(w)))return null;
    if(section==='skills'||section==='education')return null;
    const hasTitle=low.some(w=>TITLE_WORDS.has(w)), known=KNOWN_POSTS.has(phrase);
    const roleKw=ROLES.some(([,ks])=>ks.some(k=>phrase.includes(k)));
    const adjacent=sameLine||(nameIdx!==null&&idx===nameIdx+1);
    if(!hasTitle&&!known&&!(adjacent&&roleKw&&words.length<=3))return null;
    if(!hasTitle&&low.every(w=>SKILL_WORDS.has(w))&&!adjacent)return null;
    let score=0.35+(hasTitle?0.25:0)+(known?0.15:0);
    if(adjacent)score+=0.35; else if(nameIdx!==null&&Math.abs(idx-nameIdx)<=3)score+=0.12;
    if(idx<3)score+=0.20; else if(idx<8)score+=0.12; else if(idx<15)score+=0.05;
    if(section==='experience')score+=0.15; if(section==='summary')score-=0.25;
    if(/^[-•*]/.test(raw))score-=0.30;
    const nxt=lines[idx+1]||'';
    if(/\|.*(?:19|20)\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:19|20)\d{2}/i.test(nxt))score+=0.12;
    const repeats=lines.filter(l=>l.trim().toLowerCase()===phrase).length;
    if(repeats>1)score+=Math.min(0.20,0.10*(repeats-1));
    return score;
  }
  function extractPost(lines,name){
    for(const l of lines.slice(0,25)){
      const m=l.match(/^(?:applied (?:for|post)|position|role|job title|title)\s*[:\-]\s*(.+)/i);
      if(m)for(const seg of segments(m[1]))
        if(postCandidate(seg,0,'',name,null,lines,true)!==null)return cleanPost(seg);
    }
    const ntoks=new Set(name?name.toLowerCase().replace(/\./g,'').split(' '):[]);
    let nameIdx=null;
    lines.slice(0,20).forEach((l,i)=>{ if(nameIdx!==null)return;
      const toks=new Set(l.split(/\s+/).map(w=>w.replace(/[.,|]/g,'').toLowerCase()));
      if(ntoks.size&&[...ntoks].every(t=>toks.has(t)))nameIdx=i; });
    const cands=[]; let section='';
    lines.slice(0,60).forEach((line,idx)=>{
      const head=line.trim().toLowerCase().replace(/:$/,'');
      if(SECTIONS[head]){section=SECTIONS[head];return;}
      for(const seg of segments(line)){
        const variants=[seg]; const pre=prefixBeforeTitle(seg);
        if(pre&&nameWords(pre))variants.push(seg.slice(pre.length).replace(/^[ |,-]+/,''));
        for(const v of variants){
          const same=ntoks.size&&[...ntoks].every(t=>line.toLowerCase().includes(t))&&v.toLowerCase()!==name.toLowerCase();
          const sc=postCandidate(v,idx,section,name,nameIdx,lines,same);
          if(sc!==null&&sc>=0.55)cands.push([sc,-idx,cleanPost(v)]);
        }
      }
    });
    cands.sort((a,b)=>b[0]-a[0]||b[1]-a[1]);
    return cands.length?cands[0][2]:'';
  }
  function parseText(text, sourceFile){
    text=String(text||''); sourceFile=sourceFile||'';
    const lines=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean), low=text.toLowerCase();
    const email=(text.match(EMAIL)||[''])[0].toLowerCase();
    let phone=''; for(const m of text.matchAll(PHONE)){const ph=cleanPhone(m[0]);
      if(ph&&(/[+\-() ]/.test(ph)||ph.startsWith('0'))){phone=ph;break;}}
    const linkedin=(text.match(LINKEDIN)||[''])[0];
    const exp=(text.match(YEARS)||[])[1]||'';
    const skills=[...new Set(SKILLS.filter(s=>low.includes(s))
      .map(s=>s.length>3?s.replace(/\b\w/g,c=>c.toUpperCase()):s.toUpperCase()))].sort();
    let location=''; for(const loc of LOCATIONS)
      if(new RegExp('\\b'+loc.replace(/ /g,'\\s+')+'\\b').test(low)){location=loc.replace(/\b\w/g,c=>c.toUpperCase());break;}
    const n=extractName(lines,email,linkedin,sourceFile);
    const post=extractPost(lines,n.name);
    return {name:n.name,email,phone,applied_post:post,bucket:normalizeBucket(post,skills,text),
      skills,experience_years:exp,location,linkedin,source_file:sourceFile,
      name_confidence:n.confidence,name_source:n.source};
  }
  return {parseText,normalizeBucket,filenameName,SKILLS,ROLES};
});
