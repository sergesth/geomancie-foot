import {assertSharePermission,buildForecastRequest,buildResultSyncRequest,SHARED_CONSENT_VERSION} from "./protocol.mjs";

const config=window.GF_SUPABASE_CONFIG||{};
const statusNode=document.getElementById("sharedTrainingStatus");
const authArea=document.getElementById("sharedAuthArea");
const consentArea=document.getElementById("sharedConsentArea");
const emailInput=document.getElementById("sharedEmail");
const signInButton=document.getElementById("btnSharedSignIn");
const signOutButton=document.getElementById("btnSharedSignOut");
const accountStatus=document.getElementById("sharedAccountStatus");
const consentCheck=document.getElementById("sharedConsentCheck");
const consentButton=document.getElementById("btnSharedConsent");
const withdrawButton=document.getElementById("btnSharedWithdraw");
let client=null;
let currentSession=null;
let savedConsent=false;
let collectionEnabled=false;

function setStatus(message){if(statusNode)statusNode.textContent=message;}
function localRecord(recordId){
  if(typeof window.GFGetSharedRecord!=="function")throw new Error("Les données locales du match ne sont pas disponibles.");
  const record=window.GFGetSharedRecord(recordId);
  if(!record)throw new Error("Cette prédiction n’existe plus dans l’historique local.");
  return record;
}
function serviceRoleLike(key){
  if(/^sb_secret_/i.test(key)||/^sb_service_role_/i.test(key))return true;
  const token=key.split(".")[1];
  if(!token)return false;
  try{
    const normalized=token.replace(/-/g,"+").replace(/_/g,"/");
    const payload=JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length/4)*4,"=")));
    return payload&&payload.role==="service_role";
  }catch(_){return false;}
}
async function functionCall(body){
  const {data,error}=await client.functions.invoke(config.functionName||"shared-training",{body});
  if(!error)return data;
  let message=error.message||"La fonction partagée a refusé la requête.";
  let code="";
  const context=error.context;
  if(context&&typeof context.clone==="function"){
    try{
      const payload=await context.clone().json();
      if(payload&&typeof payload.message==="string")message=payload.message;
      if(payload&&typeof payload.error==="string")code=payload.error;
    }catch(_){}
  }
  const failure=new Error(message);
  failure.code=code;
  throw failure;
}
function setSessionUI(session){
  const previousUserId=currentSession?.user?.id||null;
  currentSession=session||null;
  const currentUserId=currentSession?.user?.id||null;
  if(previousUserId!==currentUserId){
    savedConsent=false;
    collectionEnabled=false;
    if(consentCheck)consentCheck.checked=false;
    updateConsentButtons();
  }
  if(!authArea)return;
  authArea.classList.remove("hidden");
  const signedIn=!!currentSession;
  signInButton.classList.toggle("hidden",signedIn);
  signOutButton.classList.toggle("hidden",!signedIn);
  emailInput.disabled=signedIn;
  if(signedIn){
    emailInput.value=currentSession.user?.email||emailInput.value;
    consentArea.classList.remove("hidden");
    if(accountStatus)accountStatus.textContent=`Connecté : ${currentSession.user?.email||"compte Supabase"}. Le partage d’un match reste une action séparée et manuelle.`;
  }else{
    consentArea.classList.add("hidden");
    savedConsent=false;
    collectionEnabled=false;
    if(consentCheck)consentCheck.checked=false;
  }
}
function updateConsentButtons(){
  if(consentButton){
    consentButton.disabled=savedConsent||!collectionEnabled||!consentCheck?.checked;
    consentButton.title=!collectionEnabled?"La collecte est désactivée côté serveur.":savedConsent?"Consentement déjà enregistré.":"Coche la case avant d’enregistrer le consentement.";
  }
  if(withdrawButton)withdrawButton.disabled=!savedConsent;
}
async function refreshConsentStatus(){
  if(!currentSession)return;
  const userId=currentSession.user?.id;
  try{
    const data=await functionCall({action:"consent-status"});
    if(currentSession?.user?.id!==userId)return;
    savedConsent=data?.consented===true;
    collectionEnabled=data?.collectionEnabled===true;
    if(consentCheck)consentCheck.checked=savedConsent;
    updateConsentButtons();
    if(!collectionEnabled){
      setStatus("Collecte désactivée côté serveur. Aucun consentement ni envoi ne peut être activé pour l’instant.");
    }else if(savedConsent){
      setStatus("Consentement enregistré. Rien n’est envoyé automatiquement : choisis un match API-Football dans l’historique.");
    }else{
      setStatus("Connecté, mais aucun consentement de partage n’est enregistré.");
    }
  }catch(error){
    if(currentSession?.user?.id!==userId)return;
    savedConsent=false;
    collectionEnabled=false;
    if(consentCheck)consentCheck.checked=false;
    updateConsentButtons();
    setStatus(`Impossible de vérifier le consentement côté serveur : ${error.message}`);
  }
}
async function withButton(button, action){
  if(!button)return;
  button.disabled=true;
  try{await action();}
  finally{button.disabled=false;updateConsentButtons();}
}
async function signIn(){
  const email=String(emailInput?.value||"").trim();
  if(!email){setStatus("Saisis une adresse e-mail valide.");return;}
  const redirectTo=window.location.origin+window.location.pathname;
  const {error}=await client.auth.signInWithOtp({email,options:{emailRedirectTo:redirectTo,shouldCreateUser:true}});
  if(error)throw error;
  setStatus("Lien de connexion envoyé si l’adresse peut recevoir l’e-mail. Ouvre-le dans ce navigateur pour continuer.");
}
async function acceptConsent(){
  if(!consentCheck?.checked){setStatus("Coche la case de consentement avant de continuer.");return;}
  const userId=currentSession?.user?.id;
  if(typeof userId!=="string")throw new Error("Session d’authentification absente.");
  const data=await functionCall({action:"consent",accept:true,consentVersion:SHARED_CONSENT_VERSION});
  if(currentSession?.user?.id!==userId){setStatus("La session a changé; le nouvel état de consentement sera vérifié.");return;}
  if(data?.status!=="consented")throw new Error("Le serveur n’a pas confirmé le consentement.");
  savedConsent=true;
  updateConsentButtons();
  setStatus("Consentement enregistré. Aucun match n’a été envoyé; partage uniquement depuis le bouton d’un match choisi.");
}
async function withdraw(){
  if(!window.confirm("Retirer le consentement et supprimer tes prévisions partagées et observations communautaires ? Les résultats publics vérifiés par API-Football et les matchs communs restent dans la base."))return;
  const userId=currentSession?.user?.id;
  if(typeof userId!=="string")throw new Error("Session d’authentification absente.");
  const data=await functionCall({action:"withdraw"});
  if(currentSession?.user?.id!==userId){setStatus("La session a changé; le nouvel état de consentement sera vérifié.");return;}
  if(data?.status!=="withdrawn")throw new Error("Le serveur n’a pas confirmé le retrait.");
  savedConsent=false;
  if(consentCheck)consentCheck.checked=false;
  updateConsentButtons();
  setStatus(data?.status==="withdrawn"?"Retrait effectué. Les contributions supprimables de ce compte ont été retirées.":"Retrait demandé.");
}
function requireSharingPermission(){
  assertSharePermission({authenticated:typeof currentSession?.user?.id==="string",collectionEnabled,consented:savedConsent});
}
async function shareForecast(recordId){
  requireSharingPermission();
  const record=localRecord(recordId);
  const data=await functionCall(buildForecastRequest(record));
  setStatus(data?.status==="created"
    ?"Prévision de référence partagée. Le serveur a recalculé les valeurs; l’apprentissage local n’a pas été envoyé."
    :"Réponse reçue du serveur.");
  return data;
}
async function syncResult(recordId){
  requireSharingPermission();
  const record=localRecord(recordId);
  const data=await functionCall(buildResultSyncRequest(record));
  setStatus(data?.status==="created"||data?.status==="duplicate"
    ?`Résultat API-Football vérifié (${data.status}).`
    :"Réponse reçue du serveur.");
  return data;
}
function setRecordStatus(recordId,message){
  const node=document.querySelector(`[data-shared-status="${String(recordId).replace(/[^0-9-]/g,"")}"]`);
  if(node)node.textContent=message;
  setStatus(message);
}

(async()=>{
  try{
    const url=new URL(String(config.url||""));
    if(url.protocol!=="https:"&&!(url.protocol==="http:"&&["localhost","127.0.0.1"].includes(url.hostname))){
      throw new Error("L’URL Supabase doit utiliser HTTPS (sauf localhost pour les tests).");
    }
    const publishableKey=String(config.publishableKey||"").trim();
    if(!publishableKey)throw new Error("La clé publique Supabase manque dans supabase/browser-config.js.");
    if(serviceRoleLike(publishableKey))throw new Error("Une clé secrète/service_role a été placée dans la configuration navigateur; elle a été bloquée. N’expose jamais cette clé.");
    authArea.classList.remove("hidden");
    setStatus("Connexion sécurisée au service de partage…");
    const {createClient}=await import("https://esm.sh/@supabase/supabase-js@2.121.0?bundle");
    client=createClient(url.toString().replace(/\/$/,""),publishableKey,{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:"pkce"}
    });
    client.auth.onAuthStateChange((_event,session)=>{
      setSessionUI(session);
      if(session)queueMicrotask(()=>refreshConsentStatus());
      else setStatus("Déconnecté. L’historique et l’apprentissage restent sur cet appareil.");
    });
    const {data,error}=await client.auth.getSession();
    if(error)throw error;
    setSessionUI(data.session);
    if(data.session)await refreshConsentStatus();
    else setStatus("Supabase prêt. Connecte-toi; le partage reste facultatif et inactif sans opt-in.");

    signInButton.addEventListener("click",()=>withButton(signInButton,signIn).catch(error=>setStatus(`Connexion impossible : ${error.message}`)));
    signOutButton.addEventListener("click",()=>withButton(signOutButton,async()=>{
      const {error}=await client.auth.signOut();if(error)throw error;
      setSessionUI(null);setStatus("Déconnecté. Tes données locales n’ont pas été modifiées.");
    }).catch(error=>setStatus(`Déconnexion impossible : ${error.message}`)));
    consentCheck.addEventListener("change",()=>updateConsentButtons());
    consentButton.addEventListener("click",()=>withButton(consentButton,acceptConsent).catch(error=>setStatus(`Consentement non enregistré : ${error.message}`)));
    withdrawButton.addEventListener("click",()=>withButton(withdrawButton,withdraw).catch(error=>setStatus(`Retrait impossible : ${error.message}`)));

    document.addEventListener("click",async event=>{
      const shareButton=event.target.closest("[data-share-forecast]");
      const resultButton=event.target.closest("[data-sync-shared-result]");
      const button=shareButton||resultButton;
      if(!button)return;
      const recordId=button.dataset.shareForecast||button.dataset.syncSharedResult;
      button.disabled=true;
      try{
        const data=shareButton?await shareForecast(recordId):await syncResult(recordId);
        setRecordStatus(recordId,shareButton
          ?(data?.status==="created"?"Partagé (profil de référence).":"Réponse reçue.")
          :(data?.status==="duplicate"?"Résultat déjà synchronisé.":"Résultat vérifié synchronisé."));
      }catch(error){
        const message=error.code==="DUPLICATE_FORECAST"?"Cette prévision existe déjà pour ce compte et cette version.":error.message;
        setRecordStatus(recordId,`Échec : ${message}`);
      }finally{button.disabled=false;}
    });
  }catch(error){
    setStatus(`Partage indisponible : ${error.message}. L’application locale continue de fonctionner.`);
  }
})();
