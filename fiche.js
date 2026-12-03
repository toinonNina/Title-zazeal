/* Générateur de fiche de personnage : brouillon écrit par l'IA, au format du forum.
   Utilise les réglages IA enregistrés sur les autres pages (même navigateur). */
(() => {
"use strict";
const APP_VERSION = "10";
const CFG = window.APP_CONFIG || {};
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
let toastT;
function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2600); }

const DEF = { groq: CFG.GROQ_MODEL || "openai/gpt-oss-120b", claude: CFG.CLAUDE_MODEL || "claude-haiku-5-5" };
const ai = { provider: store.get("tt-provider", CFG.AI_PROVIDER === "claude" ? "claude" : "groq"), keys: store.get("tt-keys", {}), models: store.get("tt-models", {}) };
const key = () => ai.provider === "local" ? (ai.keys.local || "") : (ai.keys[ai.provider] || "").trim();
const model = () => ai.models[ai.provider] || DEF[ai.provider] || "";

async function aiCall(system, user) {
  const maxTok = 4000;
  let r, claude = ai.provider === "claude";
  try {
    if (ai.provider === "local") {
      const base = String(ai.keys.local || "").trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
      r = await fetch(base + "/chat/completions", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: model(), messages: [{ role: "system", content: system }, { role: "user", content: user }], temperature: 0.9, max_tokens: maxTok, stream: false }) });
    } else if (claude) {
      r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
        headers: { "x-api-key": key(), "anthropic-version": "2023-06-01", "content-type": "application/json", "anthropic-dangerous-direct-browser-access": "true" },
        body: JSON.stringify({ model: model(), max_tokens: maxTok, system, messages: [{ role: "user", content: user }] }) });
    } else {
      r = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: "POST",
        headers: { "Authorization": "Bearer " + key(), "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({ model: model(), temperature: 0.9, messages: [{ role: "system", content: system }, { role: "user", content: user }] },
          /gpt-oss/.test(model()) ? { max_completion_tokens: maxTok + 2000, reasoning_effort: "low", include_reasoning: false } : { max_completion_tokens: maxTok })) });
    }
  } catch (e) { throw new Error("Impossible de joindre l'IA (réseau ou bloqueur de pub)."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = d.error ? (typeof d.error === "string" ? d.error : d.error.message) : "HTTP " + r.status;
    throw new Error(r.status === 401 ? "Clé API refusée : vérifie-la dans « Réglages IA » (page Titres)." : r.status === 429 ? "Limite de l'IA atteinte : réessaie dans une minute." : "Erreur de l'IA : " + msg);
  }
  const t = claude ? (d.content || []).filter(c => c.type === "text").map(c => c.text).join("") : (d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || "";
  return t.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

const FIELDS = ["fUniv", "fNom", "fFaction", "fIdee", "fAvatar", "fModele"];
const saved = store.get("tf-fiche", {});
FIELDS.forEach(id => { if (saved[id]) $(id).value = saved[id]; $(id).addEventListener("input", save); });
function save() { const o = {}; FIELDS.forEach(id => o[id] = $(id).value); store.set("tf-fiche", o); }
if (!$("fModele").value.trim()) fetch("fiche-modele.html").then(r => r.ok ? r.text() : "").then(t => { if (t && !$("fModele").value.trim()) { $("fModele").value = t.trim(); save(); } }).catch(() => {});

function engine() {
  const lbl = { groq: "Groq", claude: "Claude", local: "IA locale" }[ai.provider] || ai.provider;
  $("fEngine").innerHTML = key() ? `IA : ${model()} (${lbl}).` : 'Aucune clé d\'IA dans ce navigateur : ajoute-la dans <a href="./">Réglages IA, sur la page Titres</a> (Groq est gratuit).';
}

function cleanHtml(t) {
  let s = t.replace(/^```(?:html)?\s*/i, "").replace(/```\s*$/, "").trim();
  const i = s.indexOf("<"); if (i > 0) s = s.slice(i);
  const j = s.lastIndexOf(">"); if (j >= 0) s = s.slice(0, j + 1);
  return s;
}

let busy = false;
async function generate(again) {
  if (busy) return;
  if (!key()) { engine(); toast("Ajoute d'abord une clé d'IA (page Titres)"); return; }
  const modele = $("fModele").value.trim();
  if (!modele) { toast("Le modèle de fiche est vide"); return; }
  busy = true; $("fGo").disabled = true; $("fAgain").disabled = true; $("fGo").textContent = "Écriture en cours…";
  const system = [
    "Tu aides un joueur de forum RPG francophone à écrire le brouillon de la fiche de son personnage.",
    "Tu reçois le modèle HTML de la fiche du forum. Tu le remplis en gardant EXACTEMENT la même structure : mêmes balises, mêmes classes, même ordre, aucune balise ajoutée ou supprimée.",
    "Remplace chaque texte d'exemple ou consigne par un vrai contenu, en français, vivant et cohérent avec l'univers et les idées du joueur. Respecte les longueurs minimales demandées dans le modèle.",
    "Si la première balise a une classe de faction (ex. « pf-fiche peintres »), mets la classe de la faction choisie, en minuscules et sans accent.",
    "Laisse tel quel le lien d'avatar (LIEN_DE_TON_AVATAR…) et la partie hors-jeu « Derrière l'écran », que le joueur remplit lui-même.",
    "Pas de contenu choquant. Réponds uniquement avec le HTML, sans explication et sans bloc de code."
  ].join("\n");
  const user = [
    "UNIVERS DU FORUM :\n" + ($("fUniv").value.trim() || "(non précisé)"),
    "NOM : " + ($("fNom").value.trim() || "à inventer"),
    "FACTION : " + ($("fFaction").value.trim() || "à choisir selon les idées"),
    "IDÉES DU JOUEUR : " + ($("fIdee").value.trim() || "aucune, propose un personnage original"),
    "AVATAR : " + ($("fAvatar").value.trim() || "à proposer"),
    again ? "Propose une version différente de la précédente, avec d'autres détails." : "",
    "MODÈLE HTML À REMPLIR :\n" + modele
  ].filter(Boolean).join("\n\n");
  try {
    const out = cleanHtml(await aiCall(system, user));
    if (!out.includes("<")) throw new Error("L'IA n'a pas renvoyé de fiche. Réessaie.");
    $("fOut").value = out; toast("Ta fiche est prête");
  } catch (e) { toast(e.message); $("fEngine").textContent = e.message; }
  finally { busy = false; $("fGo").disabled = false; $("fAgain").disabled = false; $("fGo").textContent = "Écrire ma fiche"; }
}
$("fForm").addEventListener("submit", e => { e.preventDefault(); generate(false); });
$("fAgain").addEventListener("click", () => generate(true));
$("fCopy").addEventListener("click", async () => {
  if (!$("fOut").value) return;
  try { await navigator.clipboard.writeText($("fOut").value); toast("Fiche copiée"); } catch (e) { $("fOut").select(); toast("Sélectionnée : fais Ctrl + C"); }
});
$("ver").textContent = "Version " + APP_VERSION;
engine();
})();
