(() => {
  const $=id=>document.getElementById(id);
  const form=$("recoveryForm"), status=$("recoveryStatus"), read=$("recoveryRead"), code=$("recoveryCode");
  let recovered=null;
  function save() {
    if (!recovered) return;
    try {
      let old={};
      try{const parsed=JSON.parse(localStorage.getItem("kel_purchases_v1")||"{}");if(parsed&&typeof parsed==="object"&&!Array.isArray(parsed))old=parsed;}catch{}
      old[recovered.matchId]={order:recovered.order,token:recovered.token};
      localStorage.setItem("kel_purchases_v1",JSON.stringify(old));
      read.href="match.html?id="+encodeURIComponent(recovered.matchId);
      read.hidden=false;
      status.textContent="已恢復閱讀權限。請開啟原購買文章。";
      form.hidden=true; recovered=null;
    } catch {
      status.textContent="此瀏覽器無法保存閱讀權限。請允許網站儲存資料，再按下方按鈕重試；不要關閉本頁。";
      form.querySelector("button").textContent="重試保存閱讀權限";
    }
  }
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    if(recovered){save();return;}
    const value=code.value.trim(), button=form.querySelector("button");
    if(!/^kc1_[A-Za-z0-9_-]{43}$/.test(value)){status.textContent="請確認找回碼格式。";return;}
    try {
      // Confirm browser storage is available before consuming single-use code.
      localStorage.setItem("kel_recovery_storage_check","1");localStorage.removeItem("kel_recovery_storage_check");
    } catch {status.textContent="請先允許瀏覽器儲存網站資料，找回碼尚未使用。";return;}
    button.disabled=true;read.hidden=true;status.textContent="正在確認找回碼…";
    try {
      const res=await fetch("/api/purchase-recovery",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({action:"redeem",code:value})});
      if(!res.ok){status.textContent=res.status===503?"此環境尚未開放找回服務，請聯絡客服。":"找回碼無效、已到期或已使用，請聯絡客服。";return;}
      const data=await res.json();
      if(!data.ok||typeof data.matchId!=="string"||typeof data.order!=="string"||!/^kr1_[A-Za-z0-9_-]{43}$/.test(data.token))throw Error("invalid");
      recovered=data;code.value="";code.required=false;code.disabled=true;
      save();
    }catch{status.textContent="連線未完成；若找回碼已使用而未取得閱讀權限，請聯絡客服重新核發。";}
    finally{button.disabled=false;}
  });
})();
