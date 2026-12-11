# Valigia

App per i viaggi di famiglia (PWA per Android, ospitata gratis su GitHub Pages).

## Stato
- Tappa 0: app vuota installabile ✅
- Tappa 1: viaggi e partecipanti (crea, modifica, elimina), dati salvati sul telefono (IndexedDB), backup in un file da esportare e importare ✅
- Tappa 2: spese e budget ✅
- Tappa 3: prenotazioni (voli, alloggi, trasporti, biglietti) con foto/PDF del biglietto apribili offline ✅ (usa pdf.js, licenza Apache 2.0, in vendor/pdfjs)
- Tappa 4: itinerario giorno per giorno (tappe con orari, riordino trascinando, spostamento tra giorni, prenotazioni nel giorno giusto) e schermata Oggi con la prossima tappa ✅
- Tappa 5: mappa delle tappe (giorno per giorno o tutto il viaggio), indirizzi con suggerimenti, "Scegli sulla mappa", luoghi vicini da aggiungere all'itinerario ✅ (MapLibre GL JS, licenza BSD-3, in vendor/maplibre; mappe OpenFreeMap © OpenStreetMap; ricerca Geoapify con chiave gratuita incollata nelle Impostazioni dell'app)
- Tappa 6: tempi e distanze tra una tappa e l'altra (a piedi, in auto o coi mezzi, salvati per l'offline) e "Portami qui" con il mezzo scelto ✅ (Geoapify Routing)
- Idee extra (v0.7.1): più tipi di luoghi (spiagge, parchi divertimento, bancomat, bagni, ospedali, stazioni), alloggio 🏨 sulla mappa, "Vicino a me", ricerca per nome, orari e sito dei luoghi, meteo dei prossimi giorni nella schermata Oggi ✅ (meteo [Open-Meteo.com](https://open-meteo.com/), gratis senza chiave, licenza CC BY 4.0)
- Tappa 7: questionario di 9 domande (dopo la creazione del viaggio e da Impostazioni viaggio) e scheda Esplora con 4 categorie, luoghi ordinati secondo le risposte con il motivo, lista o mappa, zona (alloggio, tappa, centro, vicino a me), filtri sul cibo, "Da vedere" e aggiunta a un giorno con un tocco ✅

Per installarla: apri il sito con Chrome sul telefono → menu ⋮ → "Installa app" (o "Aggiungi a schermata Home").
