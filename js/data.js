/* ============================================================
   CERBERUS BARBERSHOP — DATI DEL NEGOZIO
   Questo è l'unico file da modificare per cambiare
   prezzi, durate, orari, barbieri e contatti.
   ============================================================ */

const SHOP = {
  nome: "Cerberus Barbershop 710",
  indirizzo: "Via Enrico Costa, 35 — 07100 Sassari",
  telefono: "324 624 3254",
  telefonoLink: "+393246243254",
  mapsUrl: "https://www.google.com/maps/search/?api=1&query=Cerberus+Barbershop+Via+Enrico+Costa+35+Sassari",
};

/* Prezzi in euro, durate in minuti.
   ⚠ PROVVISORIO = prezzo da confermare (solo il Taglio a 17€ è certo). */
const SERVIZI = [
  { id: "taglio",         nome: "Taglio",           prezzo: 17, durata: 30, desc: "Taglio su misura, sfumature e definizione" },
  { id: "barba",          nome: "Barba",            prezzo: 10, durata: 30, desc: "Regolazione e definizione della barba", provvisorio: true },
  { id: "taglio-barba",   nome: "Taglio + Barba",   prezzo: 25, durata: 60, desc: "Il servizio completo, testa e barba", provvisorio: true },
  { id: "taglio-shampoo", nome: "Taglio + Shampoo", prezzo: 22, durata: 30, desc: "Taglio con lavaggio e styling finale", provvisorio: true },
];

const BARBIERI = [
  { id: "yosef",  nome: "Yosef",  foto: "assets/img/yosef.jpg",  instagram: "yosef_01_",   lavori: ["assets/img/yosef-lavoro-1.png", "assets/img/yosef-lavoro-3.png", "assets/img/yosef-lavoro-4.png", "assets/img/yosef-lavoro-5.png", "assets/img/yosef-lavoro-6.png"] },
  { id: "simone", nome: "Simone", foto: "assets/img/simone.jpg", instagram: "simonecartaa", lavori: ["assets/img/simone-lavoro-1.png", "assets/img/simone-lavoro-3.png", "assets/img/simone-lavoro-4.png", "assets/img/simone-lavoro-5.png", "assets/img/simone-lavoro-6.png"], zoom: 1.4, fuoco: "46% 42%" },
  { id: "andrea", nome: "Andrea", foto: "assets/img/andrea.jpg", instagram: "andreauras_",  lavori: [] },
];

/* Orari di apertura per giorno della settimana.
   0 = domenica, 1 = lunedì, ... 6 = sabato.
   Ogni fascia è [apertura, chiusura] in minuti dalla mezzanotte.
   8:30 = 510, 13:00 = 780, 13:30 = 810, 15:00 = 900, 19:30 = 1170. */
const ORARI = {
  0: [],                            // domenica: chiuso
  1: [],                            // lunedì: chiuso
  2: [[510, 780], [900, 1170]],     // martedì
  3: [[510, 780], [900, 1170]],     // mercoledì
  4: [[510, 780], [900, 1170]],     // giovedì
  5: [[510, 780], [900, 1170]],     // venerdì
  6: [[510, 810]],                  // sabato: 8:30 – 13:30
};

/* Ogni quanti minuti parte un possibile appuntamento */
const PASSO_SLOT = 30;

/* Quanti giorni in avanti si può prenotare */
const GIORNI_PRENOTABILI = 14;
