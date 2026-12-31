(() => {
  const $=id=>document.getElementById(id);
  const notice=$("adminRecoveryStatus"), panel=$("recoveryAdmin"), form=$("adminRecoveryForm");
  const input=()=>({order:$("merchantOrder").value.trim(),trade:$("tradeNo").value.trim(),matchId:$("recoveryMatchId").value.trim(),amount:Number($("recoveryAmount").value)});
  let verifiedFingerprint="";
  const fingerprint=()=>JSON.stringify(input());
  function say(text){notice.textContent=text;}
  function clearIssued(){ $("issuedRecovery").hidden=true;$("issuedCode").value="";$("issuedGrant").value="";$("issuedExpiry").textContent=""; }
  async function call(body){
    const r=await fetch("/api/purchase-recovery",{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify(body)});
    if(r.status===401){say("管理員登入已失效，請重新登入。");panel.hidden=true;return null;}
    if(!r.ok){say(r.status===503?"此環境未啟用購買權益找回服務。":"未通過核對或輸入不完整，未變更任何原始付款資料。");return null;}
    return r.json();
  }
  async function init(){
    try{const r=await fetch("/api/admin-session",{cache:"no-store",credentials:"same-origin"});
      const d=await r.json();
      if(d.configured&&d.authenticated){panel.hidden=false;say("已驗證原 KEL 管理員權限。");}
      else {say("請先以原 KEL 管理員帳號登入；測試站不開放正式訂單管理。");const a=document.createElement("a");a.href="admin-login.html";a.textContent=" 管理員登入";notice.append(a);}
    }catch{say("暫時無法確認管理員權限。");}
  }
  form.addEventListener("input",event=>{if(["merchantOrder","tradeNo","recoveryMatchId","recoveryAmount"].includes(event.target.id)){verifiedFingerprint="";$("proofVerified").checked=false;}});
  $("validateOrder").addEventListener("click",async()=>{
    verifiedFingerprint="";$("proofVerified").checked=false;clearIssued();
    const b=$("validateOrder");b.disabled=true;
    try{const d=await call({action:"check",...input()});if(d?.ok){verifiedFingerprint=fingerprint();say("正式已付款訂單資料吻合。此結果不能證明申請人身分；請先核驗付款方證明。");}}catch{say("無法確認訂單。");}finally{b.disabled=false;}
  });
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    if(verifiedFingerprint!==fingerprint()||!$("proofVerified").checked){say("請先核對訂單並獨立驗證購買者證明。");return;}
    clearIssued();const b=$("issueRecovery");b.disabled=true;
    try{const d=await call({action:"issue",...input(),reference:$("supportReference").value.trim(),proofVerified:true});
      if(d?.ok){$("issuedCode").value=d.code;$("issuedGrant").value=d.grantId;$("issuedExpiry").textContent="有效至："+new Date(d.expiresAt).toLocaleString("zh-TW",{timeZone:"Asia/Taipei"});$("issuedRecovery").hidden=false;say("已核發找回碼；未更動原付款或原憑證。");verifiedFingerprint="";$("proofVerified").checked=false;}
    }catch{say("核發未完成；請從客服案件重新確認，不要重複發送。");}finally{b.disabled=false;}
  });
  $("clearIssued").addEventListener("click",clearIssued);
  $("revokeForm").addEventListener("submit",async e=>{
    e.preventDefault();if(!window.confirm("確認撤銷此找回憑證？原付款和原購買憑證不受影響。"))return;
    try{const d=await call({action:"revoke",grantId:$("revokeGrant").value.trim()});if(d?.ok)say("已撤銷指定找回憑證。");}catch{say("撤銷未完成。");}
  });
  init();
})();
