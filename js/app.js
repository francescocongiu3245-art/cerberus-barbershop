/* ============================================================
   CERBERUS BARBERSHOP — LOGICA DEL SITO
   Fase 1: le prenotazioni vengono salvate in localStorage
   (demo). In fase 2 le funzioni leggiPrenotazioni() e
   salvaPrenotazione() verranno collegate a un database vero.

   Forma di una prenotazione salvata:
   { id, stato: "attiva"|"cancellata", servizio, barbiere,
     data: "AAAA-MM-GG", inizio, fine, nome, telefono, creato }
   inizio e fine sono minuti dalla mezzanotte.
   ============================================================ */

/* ---------- Archivio prenotazioni (demo locale) ---------- */

const CHIAVE_ARCHIVIO = "cerberus_bookings";

/* Identificativo univoco di una prenotazione.
   crypto.randomUUID() esiste solo in contesti sicuri (https o localhost):
   altrove ripieghiamo su tempo + casuale, più che sufficiente qui. */
function nuovoId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    try { return crypto.randomUUID(); } catch { /* contesto non sicuro */ }
  }
  return "p-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

function leggiPrenotazioni() {
  try {
    return JSON.parse(localStorage.getItem(CHIAVE_ARCHIVIO)) || [];
  } catch {
    return [];
  }
}

function scriviPrenotazioni(tutte) {
  localStorage.setItem(CHIAVE_ARCHIVIO, JSON.stringify(tutte));
}

/* Ogni prenotazione salvata ha sempre un id e uno stato.
   Se chi chiama li fornisce già, i suoi valori hanno la precedenza. */
function salvaPrenotazione(p) {
  const completa = { id: nuovoId(), stato: "attiva", ...p };
  const tutte = leggiPrenotazioni();
  tutte.push(completa);
  scriviPrenotazioni(tutte);
  return completa;
}

/* Retrocompatibilità: le prenotazioni salvate prima dell'introduzione
   di id e stato vengono completate una volta sola, all'avvio. */
function migraArchivio() {
  const tutte = leggiPrenotazioni();
  let cambiato = false;
  for (const p of tutte) {
    if (!p.id) { p.id = nuovoId(); cambiato = true; }
    if (!p.stato) { p.stato = "attiva"; cambiato = true; }
  }
  if (cambiato) scriviPrenotazioni(tutte);
}

/* ---------- Utilità date e orari ---------- */

const GIORNI_SETTIMANA = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

function chiaveData(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function formatoOra(minuti) {
  return String(Math.floor(minuti / 60)).padStart(2, "0") + ":" + String(minuti % 60).padStart(2, "0");
}

function dataLeggibile(iso) {
  const [y, m, g] = iso.split("-").map(Number);
  const d = new Date(y, m - 1, g);
  return GIORNI_SETTIMANA[d.getDay()] + " " + g + " " + MESI[m - 1];
}

/* Giorni prenotabili: i prossimi N giorni in cui il negozio è aperto */
function giorniDisponibili() {
  const giorni = [];
  const oggi = new Date();
  for (let i = 0; i < GIORNI_PRENOTABILI + 7 && giorni.length < GIORNI_PRENOTABILI; i++) {
    const d = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() + i);
    if ((ORARI[d.getDay()] || []).length === 0) continue;
    if (i === 0 && slotDelGiorno(d, 30).length === 0) continue; // oggi ma ormai chiuso
    giorni.push(d);
  }
  return giorni;
}

/* Aggiorna la pillola "Aperto ora / Chiuso ora" confrontando l'orario attuale con ORARI */
function aggiornaStatoAperto() {
  const pill = $("#stato-aperto");
  if (!pill) return;
  const adesso = new Date();
  const minuti = adesso.getHours() * 60 + adesso.getMinutes();
  const aperto = (ORARI[adesso.getDay()] || []).some(([apre, chiude]) => minuti >= apre && minuti < chiude);
  pill.classList.toggle("aperto", aperto);
  $("#stato-testo").textContent = aperto ? "Aperto ora" : "Chiuso ora";
}

/* Tutti gli orari di partenza possibili in un giorno, per una durata */
function slotDelGiorno(dataObj, durata) {
  const fasce = ORARI[dataObj.getDay()] || [];
  const slots = [];
  const oggi = new Date();
  const eOggi = chiaveData(dataObj) === chiaveData(oggi);
  const adessoMin = oggi.getHours() * 60 + oggi.getMinutes();
  for (const [apre, chiude] of fasce) {
    for (let t = apre; t + durata <= chiude; t += PASSO_SLOT) {
      if (eOggi && t < adessoMin + 30) continue; // niente prenotazioni all'ultimo minuto
      slots.push(t);
    }
  }
  return slots;
}

/* Un barbiere è libero se nessuna sua prenotazione attiva si sovrappone.
   Le prenotazioni cancellate liberano di nuovo lo slot; quelle vecchie
   senza campo stato valgono come attive. */
function barbiereLibero(barbiereId, dataIso, inizio, fine) {
  return !leggiPrenotazioni().some(p =>
    p.stato !== "cancellata" &&
    p.barbiere === barbiereId &&
    p.data === dataIso &&
    inizio < p.fine && fine > p.inizio
  );
}

/* Chi può prendere questo slot? Ritorna l'id del barbiere o null */
function assegnaBarbiere(scelta, dataIso, inizio, fine) {
  if (scelta !== "any") {
    return barbiereLibero(scelta, dataIso, inizio, fine) ? scelta : null;
  }
  const libero = BARBIERI.find(b => barbiereLibero(b.id, dataIso, inizio, fine));
  return libero ? libero.id : null;
}

/* ---------- Stato del wizard ---------- */

const stato = { servizio: null, barbiere: null, data: null, ora: null };
let passoCorrente = 1;

const $ = sel => document.querySelector(sel);

/* ---------- Toast (avvisi momentanei) ---------- */

function mostraToast(messaggio) {
  const contenitore = $("#toast-contenitore");
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.innerHTML = `<span class="toast-messaggio">${messaggio}</span><button type="button" class="toast-chiudi" aria-label="Chiudi avviso">&times;</button>`;
  contenitore.appendChild(toast);

  requestAnimationFrame(() => requestAnimationFrame(() => toast.classList.add("mostra")));

  let chiuso = false;
  function chiudi() {
    if (chiuso) return;
    chiuso = true;
    toast.classList.remove("mostra");
    toast.classList.add("esce");
    toast.addEventListener("transitionend", () => toast.remove(), { once: true });
  }
  toast.querySelector(".toast-chiudi").addEventListener("click", chiudi);
  setTimeout(chiudi, 4500);
}

function servizioScelto() { return SERVIZI.find(s => s.id === stato.servizio); }
function barbiereScelto() { return BARBIERI.find(b => b.id === stato.barbiere); }

/* ---------- Vetrina dei lavori del barbiere ---------- */

/* Gli ascoltatori di trascinamento vivono sul palco, che è un elemento
   permanente: senza questo controllore ogni apertura ne aggiungerebbe
   un altro set, agganciato alle carte della sessione precedente. */
let controlloreLavori = null;

function apriLavori(barbiereId) {
  const b = BARBIERI.find(x => x.id === barbiereId);
  if (!b) return;
  if (!b.lavori?.length) {
    mostraToast(`Galleria in arrivo: le foto di ${b.nome} non sono ancora online.`);
    return;
  }

  $("#lavori-nome").textContent = b.nome;
  $("#lavori-prenota").onclick = () => { chiudiLavori(); apriWizard(null, b.id); };

  const palco = $("#ventaglio-palco");
  const puntini = $("#ventaglio-puntini");
  const controlli = $(".ventaglio-controlli");
  palco.innerHTML = b.lavori.map(src => `<div class="ventaglio-carta"><img src="${src}" alt="Lavoro di ${b.nome}" loading="lazy"></div>`).join("");
  puntini.innerHTML = b.lavori.map(() => `<span></span>`).join("");
  controlli.style.visibility = b.lavori.length > 1 ? "visible" : "hidden";

  const carte = [...palco.querySelectorAll(".ventaglio-carta")];
  const punti = [...puntini.querySelectorAll("span")];
  let corrente = 0;

  /* Sfondo ambientale: due strati sovrapposti che si dissolvono
     l'uno nell'altro, così la scena "cambia luce" seguendo la foto. */
  const strati = [$("#sfondo-strato-a"), $("#sfondo-strato-b")];
  let stratoAttivo = 0;
  function aggiornaSfondo(src) {
    const prossimo = stratoAttivo === 0 ? 1 : 0;
    strati[prossimo].style.backgroundImage = `url("${src}")`;
    strati[prossimo].classList.add("attivo");
    strati[stratoAttivo].classList.remove("attivo");
    stratoAttivo = prossimo;
  }

  const SOGLIA_SWIPE = 45;
  const largo = window.innerWidth >= 720;
  const spaziatura = largo ? 130 : 78;
  const scartoY = largo ? 30 : 18;
  let trascinando = false;
  let haTrascinato = false;
  let inizioX = 0;
  let scartoTrascina = 0;

  function disegna() {
    const n = carte.length;
    carte.forEach((el, i) => {
      let scarto = i - corrente;
      if (scarto > n / 2) scarto -= n;
      if (scarto < -n / 2) scarto += n;
      const assoluto = Math.abs(scarto);
      const angolo = scarto * 14;
      const x = scarto * spaziatura + scartoTrascina;
      const y = assoluto * scartoY;
      const scala = Math.max(1 - assoluto * 0.14, 0.55);
      const opacita = assoluto > 3 ? 0 : Math.max(1 - assoluto * 0.22, 0.35);
      el.style.transform = `translateX(${x}px) translateY(${y}px) rotate(${angolo}deg) scale(${scala})`;
      el.style.opacity = opacita;
      el.style.zIndex = String(100 - assoluto);
      el.style.filter = assoluto === 0 ? "none" : `brightness(${1 - assoluto * 0.08})`;
    });
    punti.forEach((p, i) => p.classList.toggle("attivo", i === corrente));
  }

  function vaiA(i) {
    const n = carte.length;
    corrente = ((i % n) + n) % n;
    disegna();
    aggiornaSfondo(b.lavori[corrente]);
  }

  carte.forEach((el, i) => el.addEventListener("click", () => {
    if (haTrascinato) return;
    if (i === corrente) {
      apriZoom(b.lavori, corrente, b.nome, nuovoIndice => {
        corrente = nuovoIndice;
        disegna();
        aggiornaSfondo(b.lavori[corrente]);
      });
    } else vaiA(i);
  }));
  punti.forEach((p, i) => p.addEventListener("click", () => vaiA(i)));
  $("#ventaglio-prec").onclick = () => vaiA(corrente - 1);
  $("#ventaglio-succ").onclick = () => vaiA(corrente + 1);

  function inizioTrascina(e) {
    if (carte.length < 2) return;
    trascinando = true;
    haTrascinato = false;
    inizioX = e.clientX;
    scartoTrascina = 0;
    palco.classList.add("trascina");
    try { palco.setPointerCapture(e.pointerId); } catch { /* alcuni browser non hanno un puntatore attivo da catturare */ }
  }
  function muoviTrascina(e) {
    if (!trascinando) return;
    scartoTrascina = e.clientX - inizioX;
    if (Math.abs(scartoTrascina) > 5) haTrascinato = true;
    disegna();
  }
  function fineTrascina() {
    if (!trascinando) return;
    trascinando = false;
    palco.classList.remove("trascina");
    if (scartoTrascina < -SOGLIA_SWIPE) vaiA(corrente + 1);
    else if (scartoTrascina > SOGLIA_SWIPE) vaiA(corrente - 1);
    scartoTrascina = 0;
    disegna();
  }
  /* Stacca gli ascoltatori dell'apertura precedente prima di attaccare i nuovi */
  if (controlloreLavori) controlloreLavori.abort();
  controlloreLavori = new AbortController();
  const opzioni = { signal: controlloreLavori.signal };
  palco.addEventListener("pointerdown", inizioTrascina, opzioni);
  palco.addEventListener("pointermove", muoviTrascina, opzioni);
  palco.addEventListener("pointerup", fineTrascina, opzioni);
  palco.addEventListener("pointercancel", fineTrascina, opzioni);
  palco.addEventListener("pointerleave", () => { if (trascinando) fineTrascina(); }, opzioni);

  disegna();
  aggiornaSfondo(b.lavori[corrente]);
  $("#lavori").hidden = false;
  document.body.style.overflow = "hidden";
}

/* Stato della foto ingrandita: un mini-carosello indipendente,
   sincronizzato col ventaglio tramite zoomOnCambio. */
let zoomLavori = [];
let zoomIndice = 0;
let zoomNome = "";
let zoomOnCambio = null;

function disegnaZoom() {
  const img = $("#foto-zoom-img");
  img.src = zoomLavori[zoomIndice];
  img.alt = `Lavoro di ${zoomNome} ingrandito`;
  img.style.transform = "";
}

function vaiAZoom(i) {
  const n = zoomLavori.length;
  zoomIndice = ((i % n) + n) % n;
  disegnaZoom();
  if (zoomOnCambio) zoomOnCambio(zoomIndice);
}

function apriZoom(lavori, indice, nomeBarbiere, onCambio) {
  zoomLavori = lavori;
  zoomIndice = indice;
  zoomNome = nomeBarbiere;
  zoomOnCambio = onCambio;
  disegnaZoom();
  $("#foto-zoom").hidden = false;
}

function chiudiZoom() {
  $("#foto-zoom").hidden = true;
  zoomOnCambio = null;
}

function chiudiLavori() {
  $("#lavori").hidden = true;
  chiudiZoom();
  document.body.style.overflow = "";
}

/* ---------- Apertura / chiusura wizard ---------- */

function apriWizard(servizioId, barbiereId) {
  stato.servizio = servizioId || null;
  stato.barbiere = barbiereId || null;
  stato.data = null;
  stato.ora = null;
  $(".progresso").hidden = false;
  $("#passo-successo").hidden = true;
  $("#wizard").hidden = false;
  document.body.style.overflow = "hidden";
  mostraPasso(!servizioId ? 1 : (stato.barbiere ? 3 : 2));
}

function chiudiWizard() {
  $("#wizard").hidden = true;
  document.body.style.overflow = "";
}

/* ---------- Navigazione tra i passi ---------- */

function mostraPasso(n) {
  passoCorrente = n;
  document.querySelectorAll(".passo").forEach(p => { p.hidden = true; });
  $("#passo-" + n).hidden = false;
  document.querySelectorAll(".progresso i").forEach((el, i) => {
    el.classList.toggle("fatto", i < n);
    el.classList.toggle("attivo", i === n - 1);
  });
  $("#wizard-indietro").style.visibility = n === 1 ? "hidden" : "visible";
  const rendi = { 1: rendiServizi, 2: rendiBarbieri, 3: rendiGiorniOre, 4: rendiRiepilogo };
  rendi[n]();
  $("#wizard .wizard-corpo").scrollTop = 0;
}

function passoIndietro() {
  if (passoCorrente > 1) mostraPasso(passoCorrente - 1);
}

/* ---------- Passo 1: servizio ---------- */

function rendiServizi() {
  creaSceltaConPrezzo($("#lista-servizi-wizard"), {
    servizioIniziale: stato.servizio,
    testoBottone: "Avanti",
    alConfermare: id => {
      stato.servizio = id;
      stato.ora = null;
      mostraPasso(stato.barbiere ? 3 : 2);
    },
  });
}

/* ---------- Passo 2: barbiere ---------- */

function rendiBarbieri() {
  const card = b => `
    <button type="button" class="scelta scelta-barbiere ${stato.barbiere === b.id ? "selezionata" : ""}" data-id="${b.id}">
      <img src="${b.foto}" alt="" width="64" height="64">
      <span class="scelta-testo">
        <strong>${b.nome}</strong>
        <small>@${b.instagram}</small>
      </span>
    </button>`;
  $("#lista-barbieri-wizard").innerHTML =
    BARBIERI.map(card).join("") + `
    <button type="button" class="scelta scelta-barbiere ${stato.barbiere === "any" ? "selezionata" : ""}" data-id="any">
      <span class="avatar-tre" aria-hidden="true">///</span>
      <span class="scelta-testo">
        <strong>Primo disponibile</strong>
        <small>Una delle tre teste, la prima libera</small>
      </span>
    </button>`;
  document.querySelectorAll("#lista-barbieri-wizard .scelta").forEach(el => {
    el.addEventListener("click", () => {
      stato.barbiere = el.dataset.id;
      stato.ora = null;
      mostraPasso(3);
    });
  });
}

/* ---------- Passo 3: data e ora ---------- */

function rendiGiorniOre() {
  const giorni = giorniDisponibili();
  if (!stato.data || !giorni.some(d => chiaveData(d) === stato.data)) {
    stato.data = chiaveData(giorni[0]);
  }
  const nomeBarbiere = stato.barbiere !== "any" ? barbiereScelto().nome : null;
  $("#sottotitolo-quando").textContent = nomeBarbiere
    ? `Vedi solo gli orari davvero liberi di ${nomeBarbiere}.`
    : "Vedi solo gli orari davvero liberi.";
  $("#lista-giorni").innerHTML = giorni.map(d => {
    const iso = chiaveData(d);
    return `
    <button type="button" class="giorno ${stato.data === iso ? "selezionata" : ""}" data-iso="${iso}">
      <small>${GIORNI_SETTIMANA[d.getDay()]}</small>
      <strong class="mono">${d.getDate()}</strong>
      <small>${MESI[d.getMonth()]}</small>
    </button>`;
  }).join("");
  document.querySelectorAll("#lista-giorni .giorno").forEach(el => {
    el.addEventListener("click", () => {
      stato.data = el.dataset.iso;
      stato.ora = null;
      rendiGiorniOre();
    });
  });
  rendiOre();
}

const ICONA_VUOTO = `<svg class="vuoto-icona" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3.2 2"></path></svg>`;

function rendiOre() {
  const s = servizioScelto();
  const [y, m, g] = stato.data.split("-").map(Number);
  const tutti = slotDelGiorno(new Date(y, m - 1, g), s.durata);
  const slot = tutti.map(t => ({ t, libero: assegnaBarbiere(stato.barbiere, stato.data, t, t + s.durata) !== null }));
  const liberi = slot.filter(o => o.libero);

  if (tutti.length === 0) {
    $("#lista-ore").innerHTML = `<div class="vuoto">${ICONA_VUOTO}<p>Chiuso in questo giorno.<br>Prova un altro giorno qui sopra.</p></div>`;
    $("#avanti-3").disabled = true;
    return;
  }
  if (liberi.length === 0) {
    const nomeBarbiere = stato.barbiere !== "any" ? barbiereScelto().nome : null;
    $("#lista-ore").innerHTML = `<div class="vuoto">${ICONA_VUOTO}<p>${nomeBarbiere ? `${nomeBarbiere} non ha` : "Non ci sono"} orari liberi in questo giorno.<br>Prova un altro giorno${nomeBarbiere ? " o un'altra testa" : ""}.</p></div>`;
    $("#avanti-3").disabled = true;
    return;
  }

  $("#lista-ore").innerHTML = slot.map(o => `
    <button type="button" class="ora mono ${stato.ora === o.t ? "selezionata" : ""}" data-min="${o.t}" ${o.libero ? "" : "disabled"}>${formatoOra(o.t)}</button>
  `).join("");
  document.querySelectorAll("#lista-ore .ora:not(:disabled)").forEach(el => {
    el.addEventListener("click", () => {
      stato.ora = Number(el.dataset.min);
      document.querySelectorAll("#lista-ore .ora").forEach(o => o.classList.remove("selezionata"));
      el.classList.add("selezionata");
      $("#avanti-3").disabled = false;
    });
  });
  $("#avanti-3").disabled = stato.ora === null;
}

/* ---------- Passo 4: dati e conferma ---------- */

function rendiRiepilogo() {
  const s = servizioScelto();
  let b = barbiereScelto()?.nome;
  if (stato.barbiere === "any") {
    const assegnatoId = assegnaBarbiere("any", stato.data, stato.ora, stato.ora + s.durata);
    const assegnato = BARBIERI.find(x => x.id === assegnatoId);
    b = assegnato ? `${assegnato.nome} · primo libero` : "Primo disponibile";
  }
  $("#riepilogo").innerHTML = `
    <div class="riga-riepilogo"><span>Servizio</span><span class="mono">${s.nome} · ${s.prezzo}€</span></div>
    <div class="riga-riepilogo"><span>Barbiere</span><span class="mono">${b}</span></div>
    <div class="riga-riepilogo"><span>Quando</span><span class="mono">${dataLeggibile(stato.data)} · ${formatoOra(stato.ora)}</span></div>
    <div class="riga-riepilogo"><span>Durata</span><span class="mono">${s.durata} min</span></div>`;
  $("#errore-form").textContent = "";
}

function confermaPrenotazione(ev) {
  ev.preventDefault();
  const nome = $("#campo-nome").value.trim();
  const telefono = $("#campo-telefono").value.replace(/\s/g, "");
  const errore = $("#errore-form");
  if (nome.length < 2) {
    errore.textContent = "Scrivi il tuo nome per completare la prenotazione.";
    $("#campo-nome").focus();
    return;
  }
  if (!/^\+?\d{9,13}$/.test(telefono)) {
    errore.textContent = "Il numero di telefono non sembra completo: controlla le cifre.";
    $("#campo-telefono").focus();
    return;
  }
  const s = servizioScelto();
  const fine = stato.ora + s.durata;
  const assegnato = assegnaBarbiere(stato.barbiere, stato.data, stato.ora, fine);
  if (!assegnato) {
    mostraToast("Questo orario è stato appena occupato: scegline un altro.");
    stato.ora = null;
    mostraPasso(3);
    return;
  }
  salvaPrenotazione({
    servizio: s.id, barbiere: assegnato, data: stato.data,
    inizio: stato.ora, fine, nome, telefono, creato: Date.now(),
  });
  const b = BARBIERI.find(x => x.id === assegnato);
  $("#successo-dettagli").innerHTML = `
    <span class="mono">${s.nome} con ${b.nome}</span><br>
    <span class="mono grande">${dataLeggibile(stato.data)} · ore ${formatoOra(stato.ora)}</span>`;
  document.querySelectorAll(".passo").forEach(p => { p.hidden = true; });
  $("#passo-successo").hidden = false;
  $(".progresso").hidden = true;
  $("#wizard-indietro").style.visibility = "hidden";
}

/* ---------- Selettore a pillole del servizio (condiviso: listino + passo 1 del wizard) ---------- */

const GRUPPI_SERVIZIO = [
  { chiave: "taglio", etichetta: "Taglio", opzioni: ["taglio", "taglio-shampoo"] },
  { chiave: "barba", etichetta: "Barba", opzioni: ["barba", "taglio-barba"] },
];

function creaSelettoreServizio(contenitore, servizioIniziale, alCambiare) {
  const iconaNulla = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><line x1="6" y1="18" x2="18" y2="6"></line></svg>`;

  contenitore.innerHTML = `
    <div class="config-gruppi">
      ${GRUPPI_SERVIZIO.map(g => `
        <div class="config-gruppo">
          <div class="config-testa">
            <span class="config-etichetta mono">${g.etichetta}</span>
            <button type="button" class="config-reset" data-gruppo="${g.chiave}" aria-label="Nessuna scelta per ${g.etichetta.toLowerCase()}" title="Nessuna scelta">${iconaNulla}</button>
          </div>
          <div class="config-pillola" data-gruppo="${g.chiave}" role="radiogroup" aria-label="${g.etichetta}">
            ${g.opzioni.map(id => {
              const s = SERVIZI.find(x => x.id === id);
              return `<button type="button" class="config-opzione" data-valore="${id}" aria-pressed="false">${s.nome}</button>`;
            }).join("")}
          </div>
        </div>`).join("")}
    </div>`;

  const scelte = { taglio: "", barba: "" };
  const gruppoDi = id => GRUPPI_SERVIZIO.find(g => g.opzioni.includes(id))?.chiave;

  function selezionaNulla(gruppoChiave) {
    scelte[gruppoChiave] = "";
    contenitore.querySelector(`.config-pillola[data-gruppo="${gruppoChiave}"]`)
      .querySelectorAll(".config-opzione").forEach(b => {
        b.classList.remove("attiva");
        b.setAttribute("aria-pressed", "false");
      });
    contenitore.querySelector(`.config-reset[data-gruppo="${gruppoChiave}"]`).classList.add("attivo");
  }

  function seleziona(gruppoChiave, valore) {
    Object.keys(scelte).filter(g => g !== gruppoChiave).forEach(selezionaNulla);
    contenitore.querySelector(`.config-pillola[data-gruppo="${gruppoChiave}"]`)
      .querySelectorAll(".config-opzione").forEach(b => {
        const attiva = b.dataset.valore === valore;
        b.classList.toggle("attiva", attiva);
        b.setAttribute("aria-pressed", String(attiva));
      });
    contenitore.querySelector(`.config-reset[data-gruppo="${gruppoChiave}"]`).classList.remove("attivo");
    scelte[gruppoChiave] = valore;
  }

  Object.keys(scelte).forEach(selezionaNulla);
  if (servizioIniziale && gruppoDi(servizioIniziale)) {
    seleziona(gruppoDi(servizioIniziale), servizioIniziale);
  }

  contenitore.querySelectorAll(".config-reset").forEach(btn => {
    btn.addEventListener("click", () => {
      selezionaNulla(btn.dataset.gruppo);
      alCambiare("");
    });
  });

  contenitore.querySelectorAll(".config-opzione").forEach(btn => {
    btn.addEventListener("click", () => {
      const gruppoChiave = btn.closest(".config-pillola").dataset.gruppo;
      seleziona(gruppoChiave, btn.dataset.valore);
      alCambiare(btn.dataset.valore);
    });
  });
}

/* ---------- Selettore a pillole + prezzo + bottone di conferma (condiviso) ---------- */

function creaSceltaConPrezzo(contenitore, { servizioIniziale = "", testoBottone, alConfermare }) {
  contenitore.innerHTML = `
    <div class="config-selettore"></div>
    <div class="config-risultato">
      <div class="config-riga">
        <div>
          <div class="config-prezzo-riga">
            <span class="config-prezzo mono">—</span>
            <span class="config-provvisorio mono" hidden>da confermare</span>
          </div>
          <p class="config-dettagli">Scegli un servizio qui sopra</p>
        </div>
        <button type="button" class="btn-ghost config-conferma" disabled>${testoBottone}<span class="btn-freccia" aria-hidden="true"><svg viewBox="0 0 24 24"><line x1="4" y1="12" x2="19" y2="12"></line><polyline points="13 6 19 12 13 18"></polyline></svg></span></button>
      </div>
    </div>`;

  const prezzoEl = contenitore.querySelector(".config-prezzo");
  const provvisorioEl = contenitore.querySelector(".config-provvisorio");
  const dettagliEl = contenitore.querySelector(".config-dettagli");
  const confermaBtn = contenitore.querySelector(".config-conferma");
  let prezzoAttuale = 0;
  let servizioAttuale = "";

  function animaPrezzo(obiettivo) {
    const da = prezzoAttuale;
    prezzoAttuale = obiettivo;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      prezzoEl.textContent = obiettivo > 0 ? obiettivo + "€" : "—";
      return;
    }
    const inizio = performance.now();
    const durata = 400;
    (function passo(ora) {
      const p = Math.min(1, (ora - inizio) / durata);
      const valore = Math.round(da + (obiettivo - da) * p);
      prezzoEl.textContent = valore > 0 ? valore + "€" : "—";
      if (p < 1) requestAnimationFrame(passo);
    })(inizio);
  }

  function aggiorna(id) {
    servizioAttuale = id;
    if (!id) {
      dettagliEl.textContent = "Scegli un servizio qui sopra";
      provvisorioEl.hidden = true;
      confermaBtn.disabled = true;
      animaPrezzo(0);
      return;
    }
    const s = SERVIZI.find(x => x.id === id);
    dettagliEl.textContent = `${s.desc} · ${s.durata} min`;
    provvisorioEl.hidden = !s.provvisorio;
    confermaBtn.disabled = false;
    animaPrezzo(s.prezzo);
  }

  creaSelettoreServizio(contenitore.querySelector(".config-selettore"), servizioIniziale, aggiorna);
  if (servizioIniziale) aggiorna(servizioIniziale);

  confermaBtn.addEventListener("click", () => {
    if (servizioAttuale) alConfermare(servizioAttuale);
  });
}

/* ---------- Listino ---------- */

function avviaBolleListino() {
  const contenitore = $("#listino-punti");
  contenitore.innerHTML = `
    <div class="listino-bolla lb-1"></div>
    <div class="listino-bolla lb-2"></div>
    <div class="listino-bolla lb-3"></div>
    <div class="listino-bolla lb-4"></div>`;

  const bolle = [
    { el: contenitore.querySelector(".lb-1"), ax: 30, ay: 22, fx: 0.5, fy: 0.65, px: 0, py: 1.4 },
    { el: contenitore.querySelector(".lb-2"), ax: 34, ay: 26, fx: 0.38, fy: 0.48, px: 2.0, py: 0 },
    { el: contenitore.querySelector(".lb-3"), ax: 26, ay: 30, fx: 0.55, fy: 0.32, px: 1.0, py: 3.0 },
    { el: contenitore.querySelector(".lb-4"), ax: 28, ay: 20, fx: 0.42, fy: 0.55, px: 3.2, py: 1.7 },
  ];

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  let inVista = true, paginaVisibile = !document.hidden;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(voci => { inVista = voci[0].isIntersecting; }, { threshold: 0 }).observe(contenitore);
  }
  document.addEventListener("visibilitychange", () => { paginaVisibile = !document.hidden; });

  let inizio = null;
  function ciclo(ts) {
    if (inizio === null) inizio = ts;
    if (inVista && paginaVisibile) {
      const t = (ts - inizio) / 1000;
      for (const b of bolle) {
        const x = Math.sin(t * b.fx + b.px) * b.ax;
        const y = Math.cos(t * b.fy + b.py) * b.ay;
        b.el.style.transform = `translate(calc(-50% + ${x}%), calc(-50% + ${y}%))`;
      }
    }
    requestAnimationFrame(ciclo);
  }
  requestAnimationFrame(ciclo);
}

function rendiListinoConfig() {
  avviaBolleListino();
  creaSceltaConPrezzo($("#listino-config"), {
    testoBottone: "Prenota",
    alConfermare: id => apriWizard(id),
  });
}

/* ---------- Landing: sezioni generate dai dati ---------- */

function rendiLanding() {
  rendiListinoConfig();

  $("#lista-barbieri").innerHTML = BARBIERI.map((b, i) => `
    <article class="profilo rivela" data-vedi="${b.id}" style="--zoom:${b.zoom || 1}; --fuoco:${b.fuoco || "50% 50%"};">
      <img src="${b.foto}" alt="Foto di ${b.nome}" loading="lazy">
      <div class="profilo-contenuto">
        <span class="profilo-numero mono">${"/".repeat(i + 1)} 0${i + 1}</span>
        <h3>${b.nome}</h3>
        <a class="profilo-ig" href="https://instagram.com/${b.instagram}" target="_blank" rel="noopener">@${b.instagram}</a>
        <button type="button" class="btn btn-largo" data-prenota="${b.id}">Prenota con ${b.nome}</button>
      </div>
    </article>`).join("");

  document.querySelectorAll("[data-vedi]").forEach(el => {
    el.addEventListener("click", e => {
      if (e.target.closest("[data-prenota], .profilo-ig")) return;
      apriLavori(el.dataset.vedi);
    });
  });
  document.querySelectorAll("[data-prenota]").forEach(el => {
    el.addEventListener("click", () => apriWizard(null, el.dataset.prenota));
  });

  const righe = [2, 3, 4, 5, 6, 0, 1].map(g => {
    const nomi = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
    const fasce = ORARI[g];
    const testo = fasce.length === 0
      ? "Chiuso"
      : fasce.map(([a, c]) => `<span class="fascia">${formatoOra(a)} – ${formatoOra(c)}</span>`).join("");
    const oggi = new Date().getDay() === g;
    return `<tr class="${oggi ? "oggi" : ""}"><td>${nomi[g]}${oggi ? '<span class="badge-oggi">oggi</span>' : ""}</td><td class="mono">${testo}</td></tr>`;
  }).join("");
  $("#tabella-orari").innerHTML = righe;
  aggiornaStatoAperto();
}

/* ---------- Avvio ---------- */

document.addEventListener("DOMContentLoaded", () => {
  migraArchivio();
  rendiLanding();
  setInterval(aggiornaStatoAperto, 60000);

  /* Il link "sito.it/#prenota" (es. dalla bio Instagram) apre subito la prenotazione */
  if (location.hash === "#prenota") apriWizard(null);

  /* Aiuti per le anteprime di sviluppo (si attivano solo con #flat o #test1..4) */
  if (location.hash === "#flat") {
    const st = document.createElement("style");
    st.textContent = ".hero{min-height:480px!important}";
    document.head.appendChild(st);
    document.querySelectorAll(".rivela").forEach(el => el.classList.add("visibile"));
  }
  if (/^#test[1-4]$/.test(location.hash)) {
    apriWizard("taglio");
    stato.barbiere = "yosef";
    const n = Number(location.hash.slice(5));
    if (n >= 3) stato.data = chiaveData(giorniDisponibili()[1]);
    if (n >= 4) stato.ora = 600;
    mostraPasso(n);
  }


  document.querySelectorAll(".apri-wizard").forEach(el =>
    el.addEventListener("click", () => apriWizard(null)));
  $("#wizard-chiudi").addEventListener("click", chiudiWizard);
  $("#wizard-indietro").addEventListener("click", passoIndietro);
  $("#avanti-3").addEventListener("click", () => mostraPasso(4));
  $("#form-dati").addEventListener("submit", confermaPrenotazione);
  $("#successo-chiudi").addEventListener("click", () => {
    chiudiWizard();
    $(".progresso").hidden = false;
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (!$("#foto-zoom").hidden) chiudiZoom();
    else if (!$("#wizard").hidden) chiudiWizard();
    else if (!$("#lavori").hidden) chiudiLavori();
  });

  $("#lavori-chiudi").addEventListener("click", chiudiLavori);
  $("#lavori").addEventListener("click", e => {
    if (e.target.closest(".ventaglio-palco, .ventaglio-controlli, .ventaglio-puntini, #lavori-chiudi, #lavori-prenota, .foto-zoom")) return;
    chiudiLavori();
  });

  /* Foto ingrandita: si trascina come un mini-carosello a sé stante */
  (function () {
    const zoomEl = $("#foto-zoom");
    const img = $("#foto-zoom-img");
    const SOGLIA_ZOOM = 50;
    let trascinando = false;
    let haTrascinato = false;
    let inizioX = 0;

    function inizio(e) {
      if (zoomLavori.length < 2) return;
      trascinando = true;
      haTrascinato = false;
      inizioX = e.clientX;
      img.classList.add("trascina");
      try { img.setPointerCapture(e.pointerId); } catch { /* alcuni browser non hanno un puntatore attivo da catturare */ }
    }
    function muovi(e) {
      if (!trascinando) return;
      const scarto = e.clientX - inizioX;
      if (Math.abs(scarto) > 5) haTrascinato = true;
      img.style.transform = `translateX(${scarto}px)`;
    }
    function fine(e) {
      if (!trascinando) return;
      trascinando = false;
      img.classList.remove("trascina");
      const scarto = e.clientX - inizioX;
      if (scarto < -SOGLIA_ZOOM) vaiAZoom(zoomIndice + 1);
      else if (scarto > SOGLIA_ZOOM) vaiAZoom(zoomIndice - 1);
      else img.style.transform = "";
    }
    img.addEventListener("pointerdown", inizio);
    img.addEventListener("pointermove", muovi);
    img.addEventListener("pointerup", fine);
    img.addEventListener("pointercancel", fine);

    zoomEl.addEventListener("click", () => {
      if (haTrascinato) { haTrascinato = false; return; }
      chiudiZoom();
    });
  })();

  /* Comparsa dolce delle sezioni allo scorrimento */
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window) {
    const oss = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (e.isIntersecting) { e.target.classList.add("visibile"); oss.unobserve(e.target); }
      });
    }, { threshold: 0.15 });
    document.querySelectorAll(".rivela").forEach(el => oss.observe(el));
  } else {
    document.querySelectorAll(".rivela").forEach(el => el.classList.add("visibile"));
  }
});
